import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { apply, API_PREFIX } from '../dsh/host.js';
import { buildCapabilityPromptSection } from '../server/capabilities.js';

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
          version: '1.1.0',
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

const state = await (await fetch(`${base}/api/state`)).json();
console.log('state', state.agents.length, state.tasks.length, state.settings.workspaceName);

const hostPlugins = await (await fetch(`${base}/api/host/plugins`)).json();
console.log(
  'host plugins',
  hostPlugins.available,
  hostPlugins.plugins.map((plugin) => `${plugin.title}:${plugin.enabled ? 'on' : 'off'}`).join(' / '),
);

const outside = await fetch(`http://127.0.0.1:${port}/outside`);
console.log('outside', outside.status, await outside.text());

const sessionResponse = await fetch(`${base}/api/sessions`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ agentId: 'agent-content' }),
});
const sessionState = await sessionResponse.json();
console.log('created session', sessionState.id, Array.isArray(sessionState.agents));

const chatResponse = await fetch(`${base}/api/chat`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ sessionId: sessionState.id, agentId: 'agent-content', content: '你好' }),
});
const raw = await chatResponse.text();
const events = [...raw.matchAll(/^event: (.+)$/gm)].map((match) => match[1]);
console.log('chat', chatResponse.status, 'events', [...new Set(events)].join(','), 'has greeting', raw.includes('我是小满'));

const after = await (await fetch(`${base}/api/state`)).json();
console.log('session messages', after.sessions.find((session) => session.id === sessionState.id).messages.length);

const groupResponse = await fetch(`${base}/api/workgroups`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    title: '协作流程测试',
    brief: '为一次新品发布梳理目标用户、内容与渠道安排，并检查交付节点与验收标准。',
  }),
});
const groupState = await groupResponse.json();
const groupId = groupState.id;
for (let round = 0; round < 10; round += 1) {
  await fetch(`${base}/api/workgroups/${groupId}/advance`, { method: 'POST' });
}
const waitingState = await (await fetch(`${base}/api/state`)).json();
let waitingGroup = waitingState.workgroups.find((group) => group.id === groupId);
const blocked = await fetch(`${base}/api/workgroups/${groupId}/advance`, { method: 'POST' });
console.log(
  'workgroup gate',
  waitingGroup.status,
  waitingGroup.roundInBatch,
  waitingGroup.reports.length,
  'blocked=' + blocked.status,
);
await fetch(`${base}/api/workgroups/${groupId}/approve`, { method: 'POST' });
const resumedState = await (await fetch(`${base}/api/state`)).json();
waitingGroup = resumedState.workgroups.find((group) => group.id === groupId);
console.log(
  'workgroup approved',
  waitingGroup.status,
  waitingGroup.roundInBatch,
  waitingGroup.batchesApproved,
  waitingGroup.rounds.at(-1).batch,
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
const importResponse = await fetch(`${base}/api/capabilities/import`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ source: 'zip', fileName: 'demo-pack.zip', data: capabilityBuffer.toString('base64') }),
});
const imported = await importResponse.json();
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
const noSkillAgent = { ...imported.agents.find((agent) => agent.id === 'agent-content'), tools: [] };
const withSkillAgent = { ...noSkillAgent, tools: [importedSkill.id] };
console.log(
  'capability allow-list',
  buildCapabilityPromptSection(imported, withSkillAgent).includes('只输出可核对的结论与行动项'),
  buildCapabilityPromptSection(imported, noSkillAgent).includes('只输出可核对的结论与行动项') === false,
  buildCapabilityPromptSection(imported, withSkillAgent).includes('演示工具箱'),
);
await fetch(`${base}/api/managed-plugins/${importedPlugin.id}`, {
  method: 'PUT',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ enabled: false }),
});
const afterPluginOff = await (await fetch(`${base}/api/state`)).json();
console.log(
  'capability plugin off',
  buildCapabilityPromptSection(afterPluginOff, withSkillAgent).includes('演示工具箱') === false,
);

await new Promise((resolve) => server.close(resolve));
for (const disposer of effects) if (typeof disposer === 'function') disposer();
fs.rmSync(tmp, { recursive: true, force: true });
console.log('HOST_PLUGIN_OK');
