import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { apply, API_PREFIX } from '../dsh/host.js';
import { buildCapabilityPromptSection } from '../server/capabilities.js';
import { buildMessages } from '../server/provider.js';
import {
  chunkDocumentContent,
  knowledgeQueryTerms,
  retrieveKnowledge,
} from '../server/knowledge-retrieval.js';
import {
  extractProposedTeamRoles,
  maybeHandleManagerCommand,
  parseManagerCommand,
  parseRoleList,
} from '../server/team-manager.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-bot-dsh-host-'));
let route;
const effects = [];
const ctx = {
  webServer: {
    register(r) {
      route = r;
      return () => {};
    },
  },
  effect(fn) {
    const disposer = fn();
    effects.push(disposer);
    return disposer;
  },
  logger: { info: (message) => console.log('[host]', message) },
  get(name) {
    if (name !== 'pluginManager') return undefined;
    return {
      listBundles: async () => [
        {
          name: 'agent-bot-workbench',
          version: '1.11.1',
          description: 'Workbench bundle',
          enabled: true,
          installed: true,
          official: false,
          meta: { title: { zh: 'Agent Bot 工作台' }, description: { zh: '本地工作台' } },
          rows: [{ rowId: 'agent-bot-workbench' }],
        },
        {
          name: '@deepseek-ai/dsh-base',
          version: '0.3.0-rc.4',
          enabled: true,
          installed: false,
          official: false,
          meta: { title: 'DSH Base' },
          rows: [],
        },
        {
          name: 'disabled-extra',
          enabled: false,
          installed: true,
          official: false,
          error: { code: 'incompatible-version', diagnostic: 'version mismatch' },
          rows: [],
        },
      ],
    };
  },
};

apply(ctx, { dataDir: tmp });
console.log('route', route.kind, route.path, 'auth', route.auth || '(default required)', 'db exists', fs.existsSync(path.join(tmp, 'db.json')));

const server = http.createServer((req, res) => route.handler(req, res));
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}${API_PREFIX}`;
const json = async (method, url, body) => {
  const response = await fetch(`${base}${url}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // Some content routes are not JSON; callers use fetch directly for those.
  }
  return { status: response.status, payload };
};

const state = (await json('GET', '/api/state')).payload;
console.log('production state', state.agents.length, state.tasks.length, state.documents.length, state.settings.demoMode, state.artifactSpaces.length);
if (state.agents.length !== 1 || state.agents[0].kind !== 'assistant' || state.tasks.length !== 0 || state.documents.length !== 0) {
  throw new Error('Expected the blank production workspace.');
}
if (state.settings.demoMode !== false) throw new Error('Production workspace should not start in demo mode.');

const hostPlugins = (await json('GET', '/api/host/plugins')).payload;
console.log(
  'host plugins',
  hostPlugins.available,
  hostPlugins.plugins.map((plugin) => `${plugin.title}:${plugin.enabled ? 'on' : 'off'}`).join(' / '),
);

const outside = await fetch(`http://127.0.0.1:${port}/outside`);
console.log('outside', outside.status, await outside.text());

const docResponse = await json('POST', '/api/documents', {
  title: '交付手册',
  category: '项目',
  content: '生产知识基线：QUANTUM_RELEASE_CHECKLIST_2026。所有交付都必须检查此清单。',
});
const documentId = docResponse.payload.id;
console.log('document created', docResponse.status, Boolean(documentId));

const incomplete = await json('POST', '/api/agents', {
  name: '小满',
  role: '内容策划',
  systemPrompt: '你是一名内容策划，输出清晰、可执行的方案。',
  tools: ['file-reader'],
  plugins: [],
  knowledgeIds: [],
});
console.log('agent requires knowledge', incomplete.status, incomplete.payload?.error);
if (incomplete.status !== 400) throw new Error('Expected hard requirement validation to reject missing knowledge.');

const agentResponse = await json('POST', '/api/agents', {
  name: '小满',
  role: '内容策划',
  systemPrompt: '你是一名内容策划，输出清晰、可执行的方案。',
  tools: ['file-reader'],
  plugins: [],
  knowledgeIds: [documentId],
});
const agentId = agentResponse.payload.id;
const createdAgent = agentResponse.payload.agents.find((agent) => agent.id === agentId);
console.log('agent created', agentResponse.status, createdAgent?.name, createdAgent?.knowledgeIds.length);
if (agentResponse.status !== 200 || !createdAgent) throw new Error('Could not create configured agent.');
console.log(
  'agent text only by default',
  Boolean(createdAgent.imageModelConfigId) === false,
  Boolean(createdAgent.videoModelConfigId) === false,
);

await json('PUT', '/api/settings', { demoMode: true });
const sessionResponse = await json('POST', '/api/sessions', { agentId });
const sessionId = sessionResponse.payload.id;
console.log('created session', sessionId, Array.isArray(sessionResponse.payload.agents));

const chatResponse = await fetch(`${base}/api/chat`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ sessionId, agentId, content: '你好' }),
});
const raw = await chatResponse.text();
const events = [...raw.matchAll(/^event: (.+)$/gm)].map((match) => match[1]);
console.log('chat', chatResponse.status, 'events', [...new Set(events)].join(','), 'has greeting', raw.includes('我是小满'));

const after = (await json('GET', '/api/state')).payload;
const selectedAgentForPrompt = after.agents.find((agent) => agent.id === agentId);
const selectedRetrieval = retrieveKnowledge(
  selectedAgentForPrompt,
  after,
  'QUANTUM_RELEASE_CHECKLIST_2026',
);
const prompt = buildMessages(
  selectedAgentForPrompt,
  { messages: [{ role: 'user', content: '请告诉我 QUANTUM_RELEASE_CHECKLIST_2026 的要求' }] },
  after,
)[0].content;
console.log(
  'agent knowledge RAG selected',
  selectedRetrieval.hits.length > 0,
  selectedRetrieval.totalDocuments === 1,
  prompt.includes('QUANTUM_RELEASE_CHECKLIST_2026'),
  prompt.includes('知识库检索'),
);
if (
  selectedRetrieval.hits.length === 0 ||
  selectedRetrieval.totalDocuments !== 1 ||
  !prompt.includes('QUANTUM_RELEASE_CHECKLIST_2026')
) {
  throw new Error('Selected-scope RAG did not retrieve the configured knowledge document.');
}

const ragChatResponse = await fetch(`${base}/api/chat`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    sessionId,
    agentId,
    content: '请告诉我 QUANTUM_RELEASE_CHECKLIST_2026 的要求',
  }),
});
const ragRaw = await ragChatResponse.text();
const ragState = (await json('GET', '/api/state')).payload;
const ragAssistant = [...ragState.sessions.find((item) => item.id === sessionId).messages]
  .reverse()
  .find((message) => message.role === 'assistant' && message.citations?.length);
console.log(
  'rag chat citations',
  ragChatResponse.status,
  ragRaw.includes('event: sources'),
  ragAssistant?.citations?.some((citation) => citation.documentId === documentId),
);
if (
  ragChatResponse.status !== 200 ||
  !ragRaw.includes('event: sources') ||
  !ragAssistant?.citations?.some((citation) => citation.documentId === documentId)
) {
  throw new Error('RAG chat did not emit/persist its source citations.');
}

const groupResponse = await json('POST', '/api/workgroups', {
  title: '协作流程测试',
  brief: '为一次新品发布梳理目标用户、内容与渠道安排，并检查交付节点与验收标准。',
});
const groupId = groupResponse.payload.id;
for (let round = 0; round < 10; round += 1) {
  await fetch(`${base}/api/workgroups/${groupId}/advance`, { method: 'POST' });
}
const waitingState = (await json('GET', '/api/state')).payload;
let waitingGroup = waitingState.workgroups.find((group) => group.id === groupId);
const autoProjectSpace = waitingState.artifactSpaces.find(
  (space) => space.id === waitingGroup.artifactSpaceId,
);
const autoRoundArtifacts =
  autoProjectSpace?.artifacts.filter(
    (artifact) => artifact.source === 'workgroup' && artifact.createdByAgentId === agentId,
  ) || [];
console.log(
  'workgroup auto project artifacts',
  Boolean(waitingGroup.artifactSpaceId),
  autoProjectSpace?.name === '协作流程测试',
  autoRoundArtifacts.length,
  autoProjectSpace?.artifacts.some((artifact) => artifact.fileName === '00-项目简报.md'),
);
const blocked = await fetch(`${base}/api/workgroups/${groupId}/advance`, { method: 'POST' });
console.log(
  'workgroup gate',
  waitingGroup.status,
  waitingGroup.roundInBatch,
  waitingGroup.reports.length,
  'blocked=' + blocked.status,
);
await fetch(`${base}/api/workgroups/${groupId}/approve`, { method: 'POST' });
const resumedState = (await json('GET', '/api/state')).payload;
waitingGroup = resumedState.workgroups.find((group) => group.id === groupId);
console.log(
  'workgroup approved',
  waitingGroup.status,
  waitingGroup.roundInBatch,
  waitingGroup.batchesApproved,
  waitingGroup.rounds.at(-1).batch,
);
const finished = await json('POST', `/api/workgroups/${groupId}/complete`, {});
const finishedGroup = finished.payload.workgroups.find((group) => group.id === groupId);
const finishedSpace = finished.payload.artifactSpaces.find(
  (space) => space.id === finishedGroup.artifactSpaceId,
);
console.log(
  'workgroup delivery archive',
  finished.status,
  finishedGroup.status,
  finishedSpace?.artifacts.some((artifact) => artifact.fileName === '99-项目交付总结.md'),
);

const capabilityZip = new JSZip();
capabilityZip.file(
  'weekly-digest/SKILL.md',
  '---\nname: weekly-digest\ndescription: 生成团队周报。\n---\n\n# Weekly digest\n\n只输出可核对的结论与行动项。',
);
capabilityZip.file('weekly-digest/reference.md', '周报模板');
capabilityZip.file(
  'demo-toolkit/package.json',
  JSON.stringify({
    name: 'demo-toolkit',
    version: '1.0.0',
    description: 'Demo workspace plugin',
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }),
);
capabilityZip.file('demo-toolkit/cordis.patch.yml', '- insert: []\n');
capabilityZip.file('demo-toolkit/locale/zh.json', JSON.stringify({ meta: { title: '演示工具箱', description: '受插件管理控制' } }));
const capabilityBuffer = await capabilityZip.generateAsync({ type: 'nodebuffer' });
const importResponse = await json('POST', '/api/capabilities/import', {
  source: 'zip',
  fileName: 'demo-pack.zip',
  data: capabilityBuffer.toString('base64'),
});
const imported = importResponse.payload;
const importedSkill = imported.tools.find((tool) => tool.id === 'skill-weekly-digest');
const importedPlugin = imported.managedPlugins.find((plugin) => plugin.id === 'plugin-demo-toolkit');
console.log(
  'capability import',
  importResponse.status,
  imported.import?.skills.length,
  imported.import?.plugins.length,
  importedSkill?.name,
  importedPlugin?.title,
);
const withoutToolbox = { ...imported.agents.find((agent) => agent.id === agentId), tools: [], plugins: [] };
const withToolbox = { ...withoutToolbox, tools: [importedSkill.id], plugins: [importedPlugin.id] };
console.log(
  'capability allow-list',
  buildCapabilityPromptSection(imported, withToolbox).includes('只输出可核对的结论与行动项'),
  buildCapabilityPromptSection(imported, withoutToolbox).includes('只输出可核对的结论与行动项') === false,
  buildCapabilityPromptSection(imported, withToolbox).includes('演示工具箱'),
);
await json('PUT', `/api/managed-plugins/${importedPlugin.id}`, { enabled: false });
const afterPluginOff = (await json('GET', '/api/state')).payload;
console.log(
  'capability plugin off',
  buildCapabilityPromptSection(afterPluginOff, withToolbox).includes('演示工具箱') === false,
);

const spaceResponse = await json('POST', '/api/artifact-spaces', { name: '官网改版', description: '官网改版项目的交付产物' });
const spaceId = spaceResponse.payload.id;
const uploaded = await json('POST', `/api/artifact-spaces/${spaceId}/artifacts`, {
  fileName: 'delivery.md',
  data: Buffer.from('# 交付说明\n\n验收完成。').toString('base64'),
});
const artifactState = (await json('GET', '/api/state')).payload;
const artifact = artifactState.artifactSpaces.find((space) => space.id === spaceId)?.artifacts[0];
const contentResponse = await fetch(`${base}/api/artifacts/${artifact.id}/content`);
console.log(
  'artifact space',
  spaceResponse.status,
  uploaded.status,
  artifact.type,
  artifact.name,
  contentResponse.status,
  (await contentResponse.text()).includes('验收完成'),
);

const modelState = (await json('GET', '/api/state')).payload;
console.log(
  'model configs initial',
  modelState.settings.modelConfigs.length,
  modelState.settings.modelConfigs[0]?.hasApiKey,
  modelState.settings.defaultModelConfigId === modelState.settings.modelConfigs[0]?.id,
);
const secondModel = await json('POST', '/api/model-configs', {
  name: '备用推理模型',
  provider: 'deepseek',
  baseUrl: 'https://example.invalid/v1',
  model: 'deepseek-reasoner',
  apiKey: 'test-key-not-real-123456',
});
const secondModelId = secondModel.payload.id;
const maskedModelPayload = JSON.stringify(secondModel.payload);
console.log(
  'model config create',
  secondModel.status,
  secondModel.payload.settings.modelConfigs.length,
  secondModel.payload.settings.modelConfigs.find((config) => config.id === secondModelId)?.hasApiKey,
  secondModel.payload.settings.modelConfigs.find((config) => config.id === secondModelId)?.apiKeyHint,
  'raw key leaked=' + maskedModelPayload.includes('test-key-not-real-123456'),
);
const defaultValue = await json('POST', `/api/model-configs/${secondModelId}/default`);
console.log(
  'model config default',
  defaultValue.status,
  defaultValue.payload.settings.defaultModelConfigId === secondModelId,
);
const assignedModel = await json('PUT', `/api/agents/${agentId}`, { modelConfigId: secondModelId });
const assignedAgent = assignedModel.payload.agents.find((agent) => agent.id === agentId);
console.log(
  'agent dedicated model',
  assignedModel.status,
  assignedAgent.modelConfigId === secondModelId,
  assignedAgent.model,
);

const imageModel = await json('POST', '/api/model-configs', {
  name: '图片生成模型',
  modality: 'image',
  provider: 'openai',
  baseUrl: 'https://image.example.invalid/v1',
  model: 'gpt-image-1',
  apiKey: 'test-image-key-not-real-7777',
});
const imageModelId = imageModel.payload.id;
const imageState = imageModel.payload.settings;
console.log(
  'image model config',
  imageModel.status,
  imageState.modelConfigs.find((config) => config.id === imageModelId)?.modality,
  imageState.defaultModelConfigIds.image === imageModelId,
  imageState.defaultModelConfigIds.text === secondModelId,
  imageState.defaultModelConfigId === secondModelId,
);
const videoModel = await json('POST', '/api/model-configs', {
  name: '视频生成模型',
  modality: 'video',
  provider: 'openai',
  baseUrl: 'https://video.example.invalid/v1',
  model: 'sora-2',
  apiKey: 'test-video-key-not-real-8888',
});
const videoModelId = videoModel.payload.id;
const videoState = videoModel.payload.settings;
console.log(
  'video model config',
  videoModel.status,
  videoState.modelConfigs.find((config) => config.id === videoModelId)?.modality,
  videoState.defaultModelConfigIds.video === videoModelId,
  videoState.defaultModelConfigIds.text === secondModelId,
);
const mediaAssigned = await json('PUT', `/api/agents/${agentId}`, {
  imageModelConfigId: imageModelId,
  videoModelConfigId: videoModelId,
});
const mediaAgent = mediaAssigned.payload.agents.find((agent) => agent.id === agentId);
console.log(
  'agent media models',
  mediaAssigned.status,
  mediaAgent.imageModelConfigId === imageModelId,
  mediaAgent.videoModelConfigId === videoModelId,
  mediaAgent.modelConfigId === secondModelId,
);
const wrongModality = await json('PUT', `/api/agents/${agentId}`, { modelConfigId: imageModelId });
console.log(
  'wrong modality rejected',
  wrongModality.status === 400,
  String(wrongModality.payload?.error || '').includes('文本模型'),
);

const upstreamHits = [];
const upstream = http.createServer((req, res) => {
  upstreamHits.push(`${req.method} ${req.url}`);
  const sendJson = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.method === 'POST' && req.url?.endsWith('/images/generations')) {
    return sendJson(200, { data: [{ b64_json: 'x' }] });
  }
  if (req.method === 'GET' && req.url?.endsWith('/models')) {
    return sendJson(200, { data: [{ id: 'sora-2' }, { id: 'chat-test' }] });
  }
  if (req.method === 'POST' && req.url?.endsWith('/chat/completions')) {
    return sendJson(200, { choices: [{ message: { content: 'ok' } }] });
  }
  sendJson(404, { error: { message: 'not found' } });
});
await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
const upstreamBase = `http://127.0.0.1:${upstream.address().port}/v1`;
const textProbe = await json('POST', '/api/model-configs/test', {
  modality: 'text',
  provider: 'openai',
  baseUrl: upstreamBase,
  model: 'chat-test',
  apiKey: 'test-text-key',
});
const imageProbe = await json('POST', '/api/model-configs/test', {
  modality: 'image',
  provider: 'openai',
  baseUrl: upstreamBase,
  model: 'gpt-image-1',
  apiKey: 'test-image-key',
});
const videoProbe = await json('POST', '/api/model-configs/test', {
  modality: 'video',
  provider: 'openai',
  baseUrl: upstreamBase,
  model: 'sora-2',
  apiKey: 'test-video-key',
});
console.log(
  'modality probe routing',
  textProbe.status,
  imageProbe.status,
  videoProbe.status,
  upstreamHits.join(' | '),
);
await new Promise((resolve) => upstream.close(resolve));

const assistantSession = await json('POST', '/api/sessions', { agentId: 'agent-assistant' });
const assistantSessionId = assistantSession.payload.id;
const managerChat = await fetch(`${base}/api/chat`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    sessionId: assistantSessionId,
    agentId: 'agent-assistant',
    content: '帮我创建一个视觉设计师 Bot',
  }),
});
const managerText = await managerChat.text();
const managerState = (await json('GET', '/api/state')).payload;
const designer = managerState.agents.find((agent) => agent.role === '视觉设计师');
console.log(
  'general manager chat creation',
  managerChat.status,
  managerText.includes('已按照你的想法完成团队组建'),
  designer?.name,
  designer?.tools.length,
  designer?.knowledgeIds.length,
  managerState.documents.length,
);
console.log(
  'manager Bot defaults to text only',
  Boolean(designer?.imageModelConfigId) === false,
  Boolean(designer?.videoModelConfigId) === false,
);
const shortDramaCommand = parseManagerCommand('帮我组建一个短剧生成团队，每个Bot要有责任分工');
console.log(
  'short drama team template',
  shortDramaCommand?.roles.join('、') === '制片助理、脚本编剧、分镜设计师、图片生成师、视频生成师',
);

const multiTurnDb = structuredClone(managerState);
multiTurnDb.agents = multiTurnDb.agents.filter((agent) => agent.kind === 'assistant');
const multiTurnAssistant = multiTurnDb.agents[0];
const bareRoles = parseRoleList('内容策划、视觉设计师、数据分析师');
const roleListSession = {
  messages: [
    { role: 'assistant', content: '可以，请告诉我需要哪些岗位，例如：「帮我创建一个内容策划 Bot」。' },
    { role: 'user', content: '内容策划、视觉设计师、数据分析师' },
  ],
};
const roleListReply = maybeHandleManagerCommand(
  multiTurnDb,
  multiTurnAssistant,
  '内容策划、视觉设计师、数据分析师',
  roleListSession,
);
console.log(
  'manager bare role list creates Bots',
  bareRoles.length === 3,
  roleListReply?.created.map((item) => item.agent.role).join('、') === '内容策划、视觉设计师、数据分析师',
  multiTurnDb.agents.length === 4,
);
if (
  bareRoles.length !== 3 ||
  roleListReply?.created.length !== 3 ||
  multiTurnDb.agents.length !== 4
) {
  throw new Error('The manager did not create Bots from a bare role list after asking for roles.');
}

const proposedPlan = [
  '## 团队方案',
  '',
  '| Bot | 角色设定要点 | 工具箱 |',
  '| --- | --- | --- |',
  '| **内容策划** | 选题与脚本 | 联网搜索 |',
  '| 视觉设计师 | 封面与配图 | 图像生成 |',
  '| 数据分析师 | 指标与归因 | 数据分析 |',
  '| 视频制作 | 分镜与字幕 | 文档阅读 |',
].join('\n');
const proposedRoles = extractProposedTeamRoles(proposedPlan);
const confirmationSession = {
  messages: [
    { role: 'assistant', content: proposedPlan },
    { role: 'user', content: '先按照你推荐的来。不合格的，我们后期再做调整。' },
  ],
};
const confirmationReply = maybeHandleManagerCommand(
  multiTurnDb,
  multiTurnAssistant,
  '先按照你推荐的来。不合格的，我们后期再做调整。',
  confirmationSession,
);
console.log(
  'manager confirmation creates missing Bot',
  proposedRoles.join('、') === '内容策划、视觉设计师、数据分析师、视频制作',
  confirmationReply?.created.length === 1,
  confirmationReply?.created[0]?.agent.role === '视频制作',
);
if (
  proposedRoles.length !== 4 ||
  confirmationReply?.created.length !== 1 ||
  confirmationReply.created[0].agent.role !== '视频制作'
) {
  throw new Error('The manager did not execute a confirmed team proposal.');
}

const complaintReply = maybeHandleManagerCommand(
  multiTurnDb,
  multiTurnAssistant,
  '并没有看见你创建的团队。',
  confirmationSession,
);
console.log(
  'manager complaint tells the actual team state',
  parseManagerCommand('并没有看见你创建的团队。') === null,
  complaintReply?.created.length === 0,
  complaintReply?.reply.includes('我查过当前团队了'),
);
if (!complaintReply?.reply.includes('我查过当前团队了')) {
  throw new Error('A creation complaint was not answered from the real team state.');
}

const recoveryDb = structuredClone(managerState);
recoveryDb.agents = recoveryDb.agents.filter((agent) => agent.kind === 'assistant');
const recoveryReply = maybeHandleManagerCommand(
  recoveryDb,
  multiTurnAssistant,
  '前面跟你说的，你并没有创建Bot团队。',
  {
    messages: [
      { role: 'assistant', content: proposedPlan },
      { role: 'user', content: '前面跟你说的，你并没有创建Bot团队。' },
    ],
  },
);
console.log(
  'manager complaint recovers approved team plan',
  recoveryReply?.created.length === 4,
  recoveryDb.agents.length === 5,
  recoveryReply?.reply.includes('现在已按之前确认的方案补建'),
);
if (recoveryReply?.created.length !== 4 || recoveryDb.agents.length !== 5) {
  throw new Error('The manager did not recover the previously approved team plan.');
}

const allScopeUpdate = await json('PUT', `/api/agents/${agentId}`, {
  knowledgeIds: [],
  knowledgeScope: 'all',
});
const allScopeState = allScopeUpdate.payload;
const allScopeAgent = allScopeState.agents.find((agent) => agent.id === agentId);
const allScopePrompt = buildMessages(
  allScopeAgent,
  { messages: [{ role: 'user', content: '请说明 QUANTUM_RELEASE_CHECKLIST_2026 的要求' }] },
  allScopeState,
)[0].content;
const allScopeDocResponse = await json('POST', '/api/documents', {
  title: '全库动态文档',
  content: '全库动态知识标记 ALL_SCOPE_DYNAMIC_2026。',
});
const allScopeState2 = allScopeDocResponse.payload;
const allScopePrompt2 = buildMessages(
  allScopeState2.agents.find((agent) => agent.id === agentId),
  { messages: [{ role: 'user', content: 'ALL_SCOPE_DYNAMIC_2026 是什么？' }] },
  allScopeState2,
)[0].content;
const selectedScopeLeakCheck = retrieveKnowledge(
  { ...allScopeState2.agents.find((agent) => agent.id === agentId), knowledgeScope: 'selected', knowledgeIds: [documentId] },
  allScopeState2,
  'ALL_SCOPE_DYNAMIC_2026',
);
const invalidScopeResponse = await json('PUT', `/api/agents/${agentId}`, {
  knowledgeScope: 'invalid-scope',
});
console.log(
  'knowledge all scope',
  allScopeUpdate.status === 200,
  allScopeAgent?.knowledgeScope === 'all',
  allScopeAgent?.knowledgeIds.length === 0,
  allScopePrompt.includes('QUANTUM_RELEASE_CHECKLIST_2026'),
  allScopePrompt2.includes('ALL_SCOPE_DYNAMIC_2026'),
  selectedScopeLeakCheck.totalDocuments === 1,
  selectedScopeLeakCheck.hits.length === 0,
  invalidScopeResponse.status === 400,
);
if (
  allScopeUpdate.status !== 200 ||
  allScopeAgent?.knowledgeScope !== 'all' ||
  allScopeAgent.knowledgeIds.length !== 0 ||
  !allScopePrompt2.includes('ALL_SCOPE_DYNAMIC_2026') ||
  selectedScopeLeakCheck.hits.length !== 0 ||
  invalidScopeResponse.status !== 400
) {
  throw new Error('Knowledge all scope did not include all enabled documents dynamically.');
}

const knowledgeFolderRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-bot-knowledge-folder-'));
fs.mkdirSync(path.join(knowledgeFolderRoot, '子目录'), { recursive: true });
fs.writeFileSync(path.join(knowledgeFolderRoot, '项目规范.md'), '# 项目规范\n\n短剧项目的第一版知识内容。', 'utf8');
fs.writeFileSync(path.join(knowledgeFolderRoot, '子目录', '提示词.txt'), '给图片生成师的提示词约定。', 'utf8');
fs.writeFileSync(path.join(knowledgeFolderRoot, '忽略图片.png'), 'not a supported knowledge format', 'utf8');
const folderConnectResponse = await json('POST', '/api/knowledge-folder', { path: knowledgeFolderRoot });
const connectedFolderState = folderConnectResponse.payload;
const folderDocA = connectedFolderState.documents.find((doc) => doc.folderRelativePath === '项目规范.md');
console.log(
  'knowledge folder connected',
  folderConnectResponse.status,
  connectedFolderState.knowledgeFolder?.path === knowledgeFolderRoot,
  connectedFolderState.documents.length,
  connectedFolderState.documents.every((doc) => doc.source === 'folder'),
  Boolean(folderDocA?.id),
);
if (
  folderConnectResponse.status !== 200 ||
  connectedFolderState.knowledgeFolder?.path !== knowledgeFolderRoot ||
  connectedFolderState.documents.length !== 2 ||
  !folderDocA
) {
  throw new Error('Knowledge folder connection did not import the expected files.');
}
const folderDocAId = folderDocA.id;
await new Promise((resolve) => setTimeout(resolve, 120));
fs.writeFileSync(path.join(knowledgeFolderRoot, '项目规范.md'), '# 项目规范\n\n已更新的知识内容，应当自动同步到知识库。', 'utf8');
fs.writeFileSync(path.join(knowledgeFolderRoot, '新增条目.md'), '# 新增条目\n\n来自文件夹的新知识。', 'utf8');
fs.rmSync(path.join(knowledgeFolderRoot, '子目录', '提示词.txt'));
const afterFolderAutoState = (await json('GET', '/api/state')).payload;
const updatedFolderDocA = afterFolderAutoState.documents.find((doc) => doc.folderRelativePath === '项目规范.md');
console.log(
  'knowledge folder auto sync',
  afterFolderAutoState.documents.length === 2,
  updatedFolderDocA?.id === folderDocAId,
  updatedFolderDocA?.content.includes('已更新的知识内容'),
  afterFolderAutoState.documents.some((doc) => doc.folderRelativePath === '新增条目.md'),
  afterFolderAutoState.documents.some((doc) => doc.folderRelativePath === '子目录/提示词.txt') === false,
);
if (
  afterFolderAutoState.documents.length !== 2 ||
  updatedFolderDocA?.id !== folderDocAId ||
  !updatedFolderDocA.content.includes('已更新的知识内容')
) {
  throw new Error('Knowledge folder automatic sync did not update the folder-backed documents.');
}
const blockedManualDocument = await json('POST', '/api/documents', {
  title: '手动文档',
  content: '文件夹模式下不应被创建。',
});
console.log('knowledge folder blocks manual writes', blockedManualDocument.status === 409);
const manualFolderSync = await json('POST', '/api/knowledge-folder/sync', {});
console.log(
  'knowledge folder manual sync',
  manualFolderSync.status,
  manualFolderSync.payload.knowledgeFolderSync?.fileCount === 2,
);
const disconnectedFolder = await json('DELETE', '/api/knowledge-folder', {});
console.log(
  'knowledge folder disconnected',
  disconnectedFolder.status,
  disconnectedFolder.payload.knowledgeFolder === null,
  disconnectedFolder.payload.documents.length === 2,
);
if (
  blockedManualDocument.status !== 409 ||
  manualFolderSync.status !== 200 ||
  disconnectedFolder.status !== 200 ||
  disconnectedFolder.payload.knowledgeFolder !== null
) {
  throw new Error('Knowledge folder source did not enforce its source-of-truth behavior.');
}
fs.rmSync(knowledgeFolderRoot, { recursive: true, force: true });

const largeKnowledgeFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-bot-knowledge-large-'));
for (let index = 1; index <= 501; index += 1) {
  const number = String(index).padStart(3, '0');
  fs.writeFileSync(
    path.join(largeKnowledgeFolder, `资料-${number}.md`),
    `# 资料 ${number}\n\n第 ${index} 条知识内容，用于验证超过 500 篇的文件夹可以一次导入。`,
    'utf8',
  );
}
const largeFolderConnect = await json('POST', '/api/knowledge-folder', { path: largeKnowledgeFolder });
const largeFolderState = largeFolderConnect.payload;
console.log(
  'knowledge folder supports more than 500 files',
  largeFolderConnect.status,
  largeFolderState.knowledgeFolder?.fileCount === 501,
  largeFolderState.documents.length === 501,
  largeFolderState.knowledgeFolder?.maxFiles === 5000,
);
if (
  largeFolderConnect.status !== 200 ||
  largeFolderState.knowledgeFolder?.fileCount !== 501 ||
  largeFolderState.documents.length !== 501
) {
  throw new Error('Knowledge folder still rejects a folder with more than 500 files.');
}
await json('DELETE', '/api/knowledge-folder', {});
fs.rmSync(largeKnowledgeFolder, { recursive: true, force: true });

await new Promise((resolve) => server.close(resolve));
for (const disposer of effects) if (typeof disposer === 'function') disposer();
fs.rmSync(tmp, { recursive: true, force: true });
console.log('HOST_PLUGIN_OK');
