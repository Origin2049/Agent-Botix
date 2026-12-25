import express from 'express';
import fs from 'node:fs';
import {
  addLog,
  bumpToday,
  findAgent,
  findSession,
  getDb,
  getStorageInfo,
  newId,
  nowIso,
  publicState,
  resetDb,
  saveDb,
} from './store.js';
import { generateDemoReply } from './demo.js';
import { ProviderError, streamFromProvider, testProvider } from './provider.js';
import { maybeHandleManagerCommand } from './team-manager.js';
import {
  WorkgroupError,
  advanceWorkgroup,
  approveWorkgroup,
  createWorkgroup,
  finishWorkgroup,
} from './workgroups.js';
import {
  DocumentImportError,
  decodeImportData,
  extractDocument,
  importTitleFromName,
} from './document-import.js';
import {
  KnowledgeFolderError,
  disconnectKnowledgeFolder,
  syncKnowledgeFolder,
  syncKnowledgeFolderIfNeeded,
} from './knowledge-folder.js';
import {
  buildRetrievalQuery,
  knowledgeCitations,
  retrieveKnowledge,
} from './knowledge-retrieval.js';
import {
  CapabilityImportError,
  importSkillsAndPluginsFromGitHub,
  importSkillsAndPluginsFromZip,
} from './capabilities.js';
import {
  ArtifactError,
  addArtifact,
  artifactFilePath,
  contentDisposition,
  createArtifactSpace,
  deleteArtifact,
  deleteArtifactSpace,
  findArtifact,
  findArtifactSpace,
  updateArtifactSpace,
} from './artifacts.js';
import {
  ModelConfigError,
  MODEL_MODALITY_META,
  createModelConfig,
  deleteModelConfig,
  ensureModelConfigState,
  getDefaultModelConfig,
  getModelConfig,
  modelModalityOf,
  modelCandidateFromInput,
  setDefaultModelConfig,
  updateModelConfig,
} from './model-configs.js';

export function createApiApp(options = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '40mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

function replyState(res, extra = {}) {
  res.json({ ...publicState(), ...extra });
}

function fail(res, status, message) {
  res.status(status).json({ error: message });
}

function cleanText(value, maxLength = 4000) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, maxLength);
}

function toNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function dayKeyOffset(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function makeSessionTitle(text) {
  const compact = String(text).replace(/\s+/g, ' ').trim();
  return compact.length > 22 ? `${compact.slice(0, 22)}…` : compact || '新对话';
}

function clampTemperature(value, fallback = 0.6) {
  const n = toNumber(value, fallback);
  return Math.min(1.5, Math.max(0, Math.round(n * 100) / 100));
}

function uniqueStringIds(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item) => typeof item === 'string'))];
}

/**
 * A production Bot must have the three hard requirements configured:
 * role setting, toolbox (any Skill and/or plugin), and knowledge base.
 */
function validateAgentRequirements(db, candidate) {
  if (!cleanText(candidate.role, 40)) return '请先填写角色设定：这个 Bot 的岗位与职责。';
  if (!cleanText(candidate.systemPrompt, 6000)) return '请填写角色设定中的 System Prompt。';
  if (!Array.isArray(candidate.tools) || !Array.isArray(candidate.plugins)) return '工具箱配置格式不正确。';
  if (candidate.tools.length + candidate.plugins.length === 0) {
    return '硬性配置未完成：请在「工具箱配置」中至少选择一个 Skill 或插件。';
  }
  const skillIds = new Set((db.tools || []).map((tool) => tool.id));
  const pluginIds = new Set((db.managedPlugins || []).map((plugin) => plugin.id));
  const invalidSkill = candidate.tools.find((id) => !skillIds.has(id));
  if (invalidSkill) return `工具箱中有已不存在的 Skill：${invalidSkill}。请重新选择。`;
  const invalidPlugin = candidate.plugins.find((id) => !pluginIds.has(id));
  if (invalidPlugin) return `工具箱中有已不存在的插件：${invalidPlugin}。请重新选择。`;
  const documentIds = new Set((db.documents || []).map((document) => document.id));
  if (candidate.knowledgeScope === 'all') {
    if (documentIds.size === 0) {
      return '硬性配置未完成：知识库还没有文档，无法开启「通读全部知识库」。';
    }
    if (!(db.documents || []).some((document) => document.enabled)) {
      return '知识库中还没有已启用的知识文档，请先启用至少一篇再开启「通读全部知识库」。';
    }
    return '';
  }
  if (!Array.isArray(candidate.knowledgeIds) || candidate.knowledgeIds.length === 0) {
    return '硬性配置未完成：请在「知识库配置」中至少选择一篇知识文档，或改为「通读全部知识库」。';
  }
  const invalidDocument = candidate.knowledgeIds.find((id) => !documentIds.has(id));
  if (invalidDocument) return `知识库配置中有已不存在的文档：${invalidDocument}。请重新选择。`;
  return '';
}

function writeEvent(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function demoChunks(text) {
  const chunks = [];
  let cursor = 0;
  let size = 3;
  while (cursor < text.length) {
    chunks.push(text.slice(cursor, cursor + size));
    cursor += size;
    size = size >= 12 ? 8 : size + 1;
  }
  return chunks;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: nowIso(), storage: getStorageInfo().dbPath });
});

app.get('/api/state', async (_req, res) => {
  const db = getDb();
  try {
    const synced = await syncKnowledgeFolderIfNeeded(db);
    if (synced.changed) {
      addLog(
        'info',
        '知识库文件夹',
        `已自动同步文件夹知识库：新增 ${synced.added} 篇、更新 ${synced.updated} 篇、移除 ${synced.removed} 篇。`,
        { duration: 0.2 },
      );
      saveDb();
    } else if (synced.error || synced.recovered) {
      saveDb();
    }
  } catch (error) {
    console.error('[knowledge folder auto sync error]', error);
  }
  res.json(publicState());
});

app.get('/api/host/plugins', async (_req, res) => {
  if (typeof options.hostPlugins !== 'function') {
    res.json({
      available: false,
      reason: '当前是独立 Web 运行模式。插件管理列表来自 DSH 的插件管理器，请在 DSH 中打开 Agent Bot 工作台。',
      plugins: [],
    });
    return;
  }
  try {
    res.json(await options.hostPlugins());
  } catch (error) {
    console.error('[host plugins error]', error);
    fail(res, 500, '无法读取 DSH 插件列表，请稍后重试。');
  }
});

// ───────────────────────────── Agents ─────────────────────────────

function resolveAgentModelBinding(db, rawId, modality) {
  const id = cleanText(rawId, 80);
  if (!id) return { id: '' };
  const config = getModelConfig(db.settings, id);
  if (!config) return { error: '所选的模型配置不存在，请重新选择。' };
  if (modelModalityOf(config) !== modality) {
    return {
      error: `「${config.name}」不是${MODEL_MODALITY_META[modality]?.label || modality}，不能用作这个模型位置。`,
    };
  }
  return { id: config.id, config };
}

app.post('/api/agents', (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const name = cleanText(body.name, 40);
  const role = cleanText(body.role, 40);
  if (!name) return fail(res, 400, '请填写智能体名称。');
  if (
    (body.tools !== undefined && !Array.isArray(body.tools)) ||
    (body.plugins !== undefined && !Array.isArray(body.plugins)) ||
    (body.knowledgeIds !== undefined && !Array.isArray(body.knowledgeIds))
  ) {
    return fail(res, 400, '工具与知识库配置格式不正确。');
  }
  if (body.knowledgeScope !== undefined && !['selected', 'all'].includes(body.knowledgeScope)) {
    return fail(res, 400, '知识库读取模式不正确。');
  }
  const systemPrompt = cleanText(body.systemPrompt, 6000);
  const tools = uniqueStringIds(body.tools);
  const plugins = uniqueStringIds(body.plugins);
  const knowledgeIds = uniqueStringIds(body.knowledgeIds);
  const knowledgeScope = body.knowledgeScope === 'all' ? 'all' : 'selected';
  const requirement = validateAgentRequirements(db, {
    role,
    systemPrompt,
    tools,
    plugins,
    knowledgeIds,
    knowledgeScope,
  });
  if (requirement) return fail(res, 400, requirement);
  const defaultModelConfig = getDefaultModelConfig(db.settings, 'text');
  let modelConfigId;
  let model = cleanText(body.model, 100) || defaultModelConfig?.model || db.settings.model;
  if (body.modelConfigId !== undefined) {
    const binding = resolveAgentModelBinding(db, body.modelConfigId, 'text');
    if (binding.error) return fail(res, 400, binding.error);
    if (binding.id) {
      modelConfigId = binding.id;
      model = binding.config.model;
    } else {
      model = defaultModelConfig?.model || db.settings.model;
    }
  }
  const imageBinding =
    body.imageModelConfigId !== undefined
      ? resolveAgentModelBinding(db, body.imageModelConfigId, 'image')
      : { id: '' };
  if (imageBinding.error) return fail(res, 400, imageBinding.error);
  const videoBinding =
    body.videoModelConfigId !== undefined
      ? resolveAgentModelBinding(db, body.videoModelConfigId, 'video')
      : { id: '' };
  if (videoBinding.error) return fail(res, 400, videoBinding.error);
  const agent = {
    id: newId('agent'),
    name,
    role,
    description: cleanText(body.description, 240) || `专注${role}工作的智能搭档。`,
    systemPrompt,
    model,
    ...(modelConfigId ? { modelConfigId } : {}),
    ...(imageBinding.id ? { imageModelConfigId: imageBinding.id } : {}),
    ...(videoBinding.id ? { videoModelConfigId: videoBinding.id } : {}),
    color: /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : '#5B8FF9',
    icon: cleanText(body.icon, 40) || 'sparkles',
    status: 'online',
    tools,
    plugins,
    knowledgeIds,
    knowledgeScope,
    temperature: clampTemperature(body.temperature),
    createdAt: nowIso(),
    stats: { conversations: 0, successRate: 100, avgResponse: 1.2, tokens: 0 },
  };
  db.agents.push(agent);
  addLog('info', '新建智能体', `创建智能体「${name}」，已配置角色设定、工具箱与知识库。`, {
    agentId: agent.id,
    duration: 0.3,
  });
  saveDb();
  replyState(res, { id: agent.id });
});

app.put('/api/agents/:id', (req, res) => {
  const db = getDb();
  const agent = findAgent(req.params.id);
  if (!agent) return fail(res, 404, '没有找到这个智能体。');
  const body = req.body || {};
  const previousStatus = agent.status;

  if (
    (body.tools !== undefined && !Array.isArray(body.tools)) ||
    (body.plugins !== undefined && !Array.isArray(body.plugins)) ||
    (body.knowledgeIds !== undefined && !Array.isArray(body.knowledgeIds))
  ) {
    return fail(res, 400, '工具与知识库配置格式不正确。');
  }
  if (body.knowledgeScope !== undefined && !['selected', 'all'].includes(body.knowledgeScope)) {
    return fail(res, 400, '知识库读取模式不正确。');
  }
  const nextKnowledgeScope =
    body.knowledgeScope !== undefined
      ? body.knowledgeScope
      : agent.knowledgeScope === 'all'
        ? 'all'
        : 'selected';
  const requirementTouched = ['role', 'systemPrompt', 'tools', 'plugins', 'knowledgeIds', 'knowledgeScope'].some(
    (key) => body[key] !== undefined,
  );
  if (requirementTouched && agent.kind !== 'assistant') {
    const candidate = {
      role: body.role !== undefined ? cleanText(body.role, 40) : agent.role,
      systemPrompt: body.systemPrompt !== undefined ? cleanText(body.systemPrompt, 6000) : agent.systemPrompt,
      tools: body.tools !== undefined ? uniqueStringIds(body.tools) : agent.tools,
      plugins: body.plugins !== undefined ? uniqueStringIds(body.plugins) : agent.plugins,
      knowledgeIds: body.knowledgeIds !== undefined ? uniqueStringIds(body.knowledgeIds) : agent.knowledgeIds,
      knowledgeScope: nextKnowledgeScope,
    };
    const requirement = validateAgentRequirements(db, candidate);
    if (requirement) return fail(res, 400, requirement);
  }

  if (body.name !== undefined) {
    const name = cleanText(body.name, 40);
    if (!name) return fail(res, 400, '智能体名称不能为空。');
    agent.name = name;
  }
  if (body.role !== undefined) {
    const role = cleanText(body.role, 40);
    if (!role) return fail(res, 400, '智能体角色不能为空。');
    agent.role = role;
  }
  if (body.description !== undefined) agent.description = cleanText(body.description, 240);
  if (body.systemPrompt !== undefined) agent.systemPrompt = cleanText(body.systemPrompt, 6000);
  if (body.modelConfigId !== undefined) {
    const binding = resolveAgentModelBinding(db, body.modelConfigId, 'text');
    if (binding.error) return fail(res, 400, binding.error);
    if (binding.id) {
      agent.modelConfigId = binding.id;
      agent.model = binding.config.model;
    } else {
      delete agent.modelConfigId;
      agent.model = getDefaultModelConfig(db.settings, 'text')?.model || db.settings.model || agent.model;
    }
  } else if (body.model !== undefined) {
    agent.model = cleanText(body.model, 100) || db.settings.model;
  }
  if (body.imageModelConfigId !== undefined) {
    const binding = resolveAgentModelBinding(db, body.imageModelConfigId, 'image');
    if (binding.error) return fail(res, 400, binding.error);
    if (binding.id) agent.imageModelConfigId = binding.id;
    else delete agent.imageModelConfigId;
  }
  if (body.videoModelConfigId !== undefined) {
    const binding = resolveAgentModelBinding(db, body.videoModelConfigId, 'video');
    if (binding.error) return fail(res, 400, binding.error);
    if (binding.id) agent.videoModelConfigId = binding.id;
    else delete agent.videoModelConfigId;
  }
  if (body.color !== undefined && /^#[0-9a-fA-F]{6}$/.test(body.color)) agent.color = body.color;
  if (body.icon !== undefined) agent.icon = cleanText(body.icon, 40) || 'sparkles';
  if (body.temperature !== undefined) agent.temperature = clampTemperature(body.temperature, agent.temperature);
  if (body.tools !== undefined) {
    agent.tools = uniqueStringIds(body.tools);
  }
  if (body.plugins !== undefined) agent.plugins = uniqueStringIds(body.plugins);
  if (body.knowledgeIds !== undefined) agent.knowledgeIds = uniqueStringIds(body.knowledgeIds);
  if (body.knowledgeScope !== undefined) agent.knowledgeScope = nextKnowledgeScope;
  if (body.status !== undefined) {
    if (!['online', 'paused'].includes(body.status)) return fail(res, 400, '智能体状态不正确。');
    agent.status = body.status;
  }
  if (body.status !== undefined && body.status !== previousStatus) {
    if (agent.status === 'online') {
      addLog('success', '智能体上线', `「${agent.name}」已恢复在线，可以继续分配任务。`, { agentId: agent.id });
    } else {
      addLog('warn', '智能体暂停', `「${agent.name}」已暂停，历史对话仍然保留。`, { agentId: agent.id });
    }
  } else {
    addLog('info', '智能体配置', `${agent.name} 的配置已更新。`, { agentId: agent.id });
  }
  saveDb();
  replyState(res);
});

app.delete('/api/agents/:id', (req, res) => {
  const db = getDb();
  const agent = findAgent(req.params.id);
  if (!agent) return fail(res, 404, '没有找到这个智能体。');
  if (agent.kind === 'assistant') return fail(res, 400, '总经理负责分工与协作跟进，不能删除。');
  db.agents = db.agents.filter((item) => item.id !== agent.id);
  db.tasks.forEach((task) => {
    if (task.agentId === agent.id) task.agentId = null;
  });
  db.sessions = db.sessions.filter((session) => session.agentId !== agent.id);
  addLog('warn', '删除智能体', `已删除智能体「${agent.name}」，相关任务已转为未分配。`);
  saveDb();
  replyState(res);
});

// ───────────────────────────── Tasks ─────────────────────────────

const TASK_STATUSES = ['todo', 'progress', 'done'];
const TASK_PRIORITIES = ['high', 'medium', 'low'];

function normalizeTaskStatus(value, fallback = 'todo') {
  return TASK_STATUSES.includes(value) ? value : fallback;
}

function applyTaskStatus(task, nextStatus, bodyProgress) {
  const previous = task.status;
  task.status = nextStatus;
  if (nextStatus === 'todo') task.progress = 0;
  else if (nextStatus === 'done') task.progress = 100;
  else if (bodyProgress !== undefined) task.progress = Math.min(99, Math.max(1, Math.round(toNumber(bodyProgress, 30))));
  else if (previous !== 'progress') task.progress = Math.max(25, Math.min(60, task.progress || 25));
  return previous !== nextStatus;
}

app.post('/api/tasks', (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const title = cleanText(body.title, 120);
  if (!title) return fail(res, 400, '请填写任务标题。');
  let agentId = body.agentId || null;
  if (agentId && !findAgent(agentId)) return fail(res, 400, '所选智能体不存在。');
  const status = normalizeTaskStatus(body.status, 'todo');
  const priority = TASK_PRIORITIES.includes(body.priority) ? body.priority : 'medium';
  const now = nowIso();
  const task = {
    id: newId('task'),
    title,
    description: cleanText(body.description, 1200),
    agentId,
    status,
    priority,
    due: /^\d{4}-\d{2}-\d{2}$/.test(body.due || '') ? body.due : dayKeyOffset(2),
    progress: status === 'done' ? 100 : status === 'progress' ? 30 : 0,
    tags: Array.isArray(body.tags)
      ? body.tags
          .map((tag) => cleanText(tag, 20))
          .filter(Boolean)
          .slice(0, 5)
      : [],
    createdAt: now,
    updatedAt: now,
  };
  db.tasks.unshift(task);
  addLog('info', '新建任务', `已创建任务「${title}」。`, { agentId, duration: 0.2 });
  saveDb();
  replyState(res, { id: task.id });
});

app.put('/api/tasks/:id', (req, res) => {
  const db = getDb();
  const task = db.tasks.find((item) => item.id === req.params.id);
  if (!task) return fail(res, 404, '没有找到这个任务。');
  const body = req.body || {};

  if (body.title !== undefined) {
    const title = cleanText(body.title, 120);
    if (!title) return fail(res, 400, '任务标题不能为空。');
    task.title = title;
  }
  if (body.description !== undefined) task.description = cleanText(body.description, 1200);
  if (body.agentId !== undefined) {
    if (body.agentId && !findAgent(body.agentId)) return fail(res, 400, '所选智能体不存在。');
    task.agentId = body.agentId || null;
  }
  if (body.priority !== undefined && TASK_PRIORITIES.includes(body.priority)) task.priority = body.priority;
  if (body.due !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(body.due)) task.due = body.due;
  if (body.tags !== undefined && Array.isArray(body.tags)) {
    task.tags = body.tags
      .map((tag) => cleanText(tag, 20))
      .filter(Boolean)
      .slice(0, 5);
  }
  let statusChanged = false;
  if (body.status !== undefined) {
    const next = normalizeTaskStatus(body.status, task.status);
    statusChanged = applyTaskStatus(task, next, body.progress);
  } else if (body.progress !== undefined && task.status === 'progress') {
    task.progress = Math.min(99, Math.max(1, Math.round(toNumber(body.progress, task.progress))));
  }
  task.updatedAt = nowIso();

  const agent = task.agentId ? findAgent(task.agentId) : null;
  if (statusChanged) {
    if (task.status === 'done') {
      addLog('success', '任务完成', `「${task.title}」已交付。`, { agentId: task.agentId, duration: 0.3 });
      bumpToday(1);
    } else if (task.status === 'progress') {
      addLog('info', '任务推进', `「${task.title}」进度更新至 ${task.progress}%。`, {
        agentId: task.agentId,
        duration: 0.3,
      });
      bumpToday(1);
    } else {
      addLog('info', '任务重开', `「${task.title}」已移回待处理。`, { agentId: task.agentId, duration: 0.2 });
    }
  } else {
    addLog('info', '任务更新', `已更新任务「${task.title}」${agent ? `，负责人为${agent.name}` : ''}。`, {
      agentId: task.agentId,
      duration: 0.2,
    });
  }
  saveDb();
  replyState(res);
});

app.delete('/api/tasks/:id', (req, res) => {
  const db = getDb();
  const task = db.tasks.find((item) => item.id === req.params.id);
  if (!task) return fail(res, 404, '没有找到这个任务。');
  db.tasks = db.tasks.filter((item) => item.id !== task.id);
  addLog('info', '删除任务', `已删除任务「${task.title}」。`, { agentId: task.agentId, duration: 0.1 });
  saveDb();
  replyState(res);
});

// ───────────────────────────── Tools ─────────────────────────────

app.put('/api/tools/:id', (req, res) => {
  const db = getDb();
  const tool = db.tools.find((item) => item.id === req.params.id);
  if (!tool) return fail(res, 404, '没有找到这个工具。');
  if (typeof req.body?.enabled !== 'boolean') return fail(res, 400, '缺少 enabled 状态。');
  tool.enabled = req.body.enabled;
  addLog(
    tool.enabled ? 'info' : 'warn',
    '工具权限',
    `${tool.enabled ? '已启用' : '已停用'}「${tool.name}」工具，所有智能体的可用范围已同步更新。`,
    { duration: 0.2 },
  );
  saveDb();
  replyState(res);
});

// ───────────────────────────── Capability imports ─────────────────────────────

app.post('/api/capabilities/import', async (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const source = body.source;
  try {
    let result;
    if (source === 'zip') {
      result = await importSkillsAndPluginsFromZip(
        db,
        { data: body.data, fileName: cleanText(body.fileName, 260) },
        getStorageInfo().dataDir,
      );
    } else if (source === 'github') {
      result = await importSkillsAndPluginsFromGitHub(
        db,
        { url: body.url, ref: body.ref },
        getStorageInfo().dataDir,
      );
    } else {
      return fail(res, 400, '请选择上传 ZIP 压缩包或粘贴 GitHub 项目链接。');
    }
    const parts = [];
    if (result.skills.length) parts.push(`${result.skills.length} 个 Skill`);
    if (result.plugins.length) parts.push(`${result.plugins.length} 个插件`);
    addLog(
      'success',
      '能力导入',
      `已从${source === 'github' ? ' GitHub 项目' : '压缩包'}「${result.sourceLabel}」导入 ${parts.join('、')}，并纳入工作区调用白名单。`,
      { duration: 0.8 },
    );
    saveDb();
    replyState(res, { import: result });
  } catch (error) {
    if (error instanceof CapabilityImportError) return fail(res, error.status, error.message);
    console.error('[capability import error]', error);
    fail(res, 500, '导入能力失败，请稍后重试。');
  }
});

app.put('/api/managed-plugins/:id', (req, res) => {
  const db = getDb();
  const plugin = (db.managedPlugins || []).find((item) => item.id === req.params.id);
  if (!plugin) return fail(res, 404, '没有找到这个工作区插件。');
  if (typeof req.body?.enabled !== 'boolean') return fail(res, 400, '缺少 enabled 状态。');
  plugin.enabled = req.body.enabled;
  addLog(
    plugin.enabled ? 'info' : 'warn',
    '插件权限',
    `${plugin.enabled ? '已允许' : '已停止'}工作区插件「${plugin.title}」向 Bot 提供能力。`,
    { duration: 0.2 },
  );
  saveDb();
  replyState(res);
});

app.delete('/api/capabilities/:id', (req, res) => {
  const db = getDb();
  const tool = db.tools.find((item) => item.id === req.params.id && item.source);
  if (tool) {
    db.tools = db.tools.filter((item) => item.id !== tool.id);
    db.agents.forEach((agent) => {
      if (Array.isArray(agent.tools)) agent.tools = agent.tools.filter((id) => id !== tool.id);
    });
    addLog('info', '移除导入 Skill', `已移除导入的 Skill「${tool.name}」，所有 Bot 已失去该能力。`, {
      duration: 0.2,
    });
    saveDb();
    replyState(res);
    return;
  }
  const plugin = (db.managedPlugins || []).find((item) => item.id === req.params.id);
  if (plugin) {
    db.managedPlugins = db.managedPlugins.filter((item) => item.id !== plugin.id);
    addLog('info', '移除导入插件', `已移除导入的插件「${plugin.title}」，Bot 不再看到它的能力。`, {
      duration: 0.2,
    });
    saveDb();
    replyState(res);
    return;
  }
  fail(res, 404, '没有找到这个导入项目。');
});

// ───────────────────────────── Artifact spaces ─────────────────────────────

const ARTIFACT_TYPE_LABELS = { document: '文档', code: '代码', image: '图片', video: '视频' };

app.post('/api/artifact-spaces', (req, res) => {
  const db = getDb();
  try {
    const space = createArtifactSpace(db, req.body || {});
    addLog('info', '产物空间', `已按项目创建产物空间「${space.name}」。`, { duration: 0.3 });
    saveDb();
    replyState(res, { id: space.id });
  } catch (error) {
    if (error instanceof ArtifactError) return fail(res, error.status, error.message);
    throw error;
  }
});

app.put('/api/artifact-spaces/:id', (req, res) => {
  const db = getDb();
  const space = findArtifactSpace(db, req.params.id);
  if (!space) return fail(res, 404, '没有找到这个产物空间。');
  try {
    updateArtifactSpace(db, space, req.body || {});
    saveDb();
    replyState(res);
  } catch (error) {
    if (error instanceof ArtifactError) return fail(res, error.status, error.message);
    throw error;
  }
});

app.delete('/api/artifact-spaces/:id', (req, res) => {
  const db = getDb();
  const space = findArtifactSpace(db, req.params.id);
  if (!space) return fail(res, 404, '没有找到这个产物空间。');
  try {
    const removed = deleteArtifactSpace(db, space.id, getStorageInfo().dataDir);
    for (const group of db.workgroups || []) {
      if (group.artifactSpaceId === removed.id) delete group.artifactSpaceId;
    }
    addLog('info', '产物空间', `已删除产物空间「${removed.name}」及其中的 ${removed.artifacts.length} 个产物。`);
    saveDb();
    replyState(res);
  } catch (error) {
    if (error instanceof ArtifactError) return fail(res, error.status, error.message);
    throw error;
  }
});

app.post('/api/artifact-spaces/:id/artifacts', (req, res) => {
  const db = getDb();
  const space = findArtifactSpace(db, req.params.id);
  if (!space) return fail(res, 404, '没有找到这个产物空间。');
  try {
    const body = req.body || {};
    const artifact = addArtifact(
      db,
      space.id,
      { fileName: body.fileName, data: body.data, description: body.description },
      getStorageInfo().dataDir,
    );
    addLog(
      'info',
      '添加产物',
      `产物空间「${space.name}」新增${ARTIFACT_TYPE_LABELS[artifact.type] || '产物'}《${artifact.name}》（${Math.max(1, Math.round(artifact.size / 1024))} KB）。`,
      { duration: 0.3 },
    );
    saveDb();
    replyState(res, { id: artifact.id, spaceId: space.id });
  } catch (error) {
    if (error instanceof ArtifactError) return fail(res, error.status, error.message);
    console.error('[artifact upload error]', error);
    return fail(res, 500, '保存产物失败，请稍后重试。');
  }
});

app.delete('/api/artifacts/:id', (req, res) => {
  const db = getDb();
  try {
    const { space, artifact } = deleteArtifact(db, req.params.id, getStorageInfo().dataDir);
    addLog('info', '移除产物', `已从产物空间「${space.name}」移除《${artifact.name}》。`, { duration: 0.2 });
    saveDb();
    replyState(res);
  } catch (error) {
    if (error instanceof ArtifactError) return fail(res, error.status, error.message);
    throw error;
  }
});

app.get('/api/artifacts/:id/content', (req, res) => {
  const db = getDb();
  const found = findArtifact(db, req.params.id);
  if (!found) return fail(res, 404, '没有找到这个产物。');
  const filePath = artifactFilePath(getStorageInfo().dataDir, found.space.id, found.artifact);
  if (!fs.existsSync(filePath)) return fail(res, 404, '这个产物的文件已经丢失。');
  const download = req.query.download === '1' || req.query.download === 'true';
  res.setHeader('Content-Type', found.artifact.mime || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    contentDisposition(download ? 'attachment' : 'inline', found.artifact.fileName || found.artifact.name),
  );
  res.setHeader('Cache-Control', 'private, max-age=60');
  res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'unsafe-inline'");
  res.sendFile(filePath, (error) => {
    if (error && !res.headersSent) fail(res, 404, '无法读取这个产物的文件。');
  });
});

// ───────────────────────────── Documents ─────────────────────────────

app.post('/api/documents', (req, res) => {
  const db = getDb();
  if (db.knowledgeFolder?.path) {
    return fail(
      res,
      409,
      '知识库当前由文件夹同步管理。请修改文件夹里的源文件，或在知识库页面同步该文件夹。',
    );
  }
  const body = req.body || {};
  const title = cleanText(body.title, 100);
  if (!title) return fail(res, 400, '请填写文档标题。');
  const now = nowIso();
  const document = {
    id: newId('doc'),
    title,
    category: cleanText(body.category, 20) || '其他',
    content: cleanText(body.content, 200000),
    source: body.source === 'import' ? 'import' : 'manual',
    enabled: body.enabled !== false,
    createdAt: now,
    updatedAt: now,
  };
  db.documents.unshift(document);
  addLog('info', '知识库更新', `新增文档《${title}》，已完成本地索引。`, { duration: 0.4 });
  saveDb();
  replyState(res, { id: document.id });
});

app.post('/api/documents/import', async (req, res) => {
  try {
    const db = getDb();
    if (db.knowledgeFolder?.path) {
      return fail(
        res,
        409,
        '知识库当前由文件夹同步管理。请把要导入的文件放进已连接的文件夹，系统会自动读取。',
      );
    }
    const body = req.body || {};
    const fileName = cleanText(body.name, 260);
    if (!fileName) return fail(res, 400, '缺少文件名，请重新选择文件。');
    const buffer = decodeImportData(body.data);
    const extracted = await extractDocument(fileName, buffer);
    const title = cleanText(importTitleFromName(fileName), 100) || '导入的文档';
    const now = nowIso();
    const document = {
      id: newId('doc'),
      title,
      category: cleanText(body.category, 20) || '其他',
      content: extracted.content,
      source: 'import',
      importFormat: extracted.label,
      enabled: true,
      createdAt: now,
      updatedAt: now,
    };
    db.documents.unshift(document);
    const detail = extracted.pages
      ? `，共 ${extracted.pages} 页`
      : extracted.sheets
        ? `，共 ${extracted.sheets} 个工作表`
        : '';
    addLog(
      'info',
      '导入知识文档',
      `已导入 ${extracted.label} 文档《${title}》（${extracted.content.length} 字${detail}）${extracted.truncated ? '，超出 20 万字上限的内容已截断' : ''}。`,
      { duration: 0.6 },
    );
    saveDb();
    replyState(res, {
      id: document.id,
      import: {
        title,
        label: extracted.label,
        chars: extracted.content.length,
        truncated: extracted.truncated,
        ...(extracted.pages ? { pages: extracted.pages } : {}),
        ...(extracted.sheets ? { sheets: extracted.sheets } : {}),
      },
    });
  } catch (error) {
    if (error instanceof DocumentImportError) return fail(res, error.status, error.message);
    console.error('[document import error]', error);
    return fail(res, 500, '导入文档失败，请稍后重试。');
  }
});

app.put('/api/documents/:id', (req, res) => {
  const db = getDb();
  const document = db.documents.find((item) => item.id === req.params.id);
  if (!document) return fail(res, 404, '没有找到这份文档。');
  const body = req.body || {};
  if (db.knowledgeFolder?.path) {
    const keys = Object.keys(body).filter((key) => body[key] !== undefined);
    if (keys.length === 0 || keys.some((key) => key !== 'enabled')) {
      return fail(
        res,
        409,
        '这份文档由知识库文件夹自动同步，内容不能在这里修改。请修改源文件后重新同步；仍可单独启用或停用它。',
      );
    }
  }
  if (body.title !== undefined) {
    const title = cleanText(body.title, 100);
    if (!title) return fail(res, 400, '文档标题不能为空。');
    document.title = title;
  }
  if (body.category !== undefined) document.category = cleanText(body.category, 20) || '其他';
  if (body.content !== undefined) document.content = cleanText(body.content, 200000);
  if (typeof body.enabled === 'boolean') document.enabled = body.enabled;
  document.updatedAt = nowIso();
  addLog('info', '知识库更新', `更新文档《${document.title}》，已完成本地索引。`, { duration: 0.5 });
  saveDb();
  replyState(res);
});

app.delete('/api/documents/:id', (req, res) => {
  const db = getDb();
  const document = db.documents.find((item) => item.id === req.params.id);
  if (!document) return fail(res, 404, '没有找到这份文档。');
  if (db.knowledgeFolder?.path) {
    return fail(
      res,
      409,
      '这份文档来自已连接的知识库文件夹，不能单独删除。请从文件夹中移除源文件后同步。',
    );
  }
  db.documents = db.documents.filter((item) => item.id !== document.id);
  addLog('warn', '删除文档', `已从知识库移除《${document.title}》。`, { duration: 0.2 });
  saveDb();
  replyState(res);
});

// ───────────────────────────── Folder knowledge source ─────────────────────────────

function failKnowledgeFolder(res, error) {
  if (error instanceof KnowledgeFolderError) return fail(res, error.status, error.message);
  if (error instanceof DocumentImportError) return fail(res, error.status, error.message);
  console.error('[knowledge folder error]', error);
  return fail(res, 500, '同步知识库文件夹失败，请检查路径和文件后重试。');
}

app.post('/api/knowledge-folder', async (req, res) => {
  const db = getDb();
  const requestedPath = req.body?.path;
  if (typeof requestedPath !== 'string' || !requestedPath.trim()) {
    return fail(res, 400, '请填写知识库文件夹的路径。');
  }
  try {
    const previousCount = (db.documents || []).length;
    const result = await syncKnowledgeFolder(db, requestedPath, { force: true });
    const skipped = result.failures.length;
    addLog(
      'info',
      '知识库文件夹',
      `已连接知识库文件夹「${result.folder.path}」，同步 ${result.fileCount} 篇文档${skipped ? `，跳过 ${skipped} 个文件` : ''}；当前知识库全部从该文件夹读取。`,
      { duration: 1.2 },
    );
    saveDb();
    replyState(res, {
      knowledgeFolderSync: {
        added: result.added,
        updated: result.updated,
        removed: result.removed,
        fileCount: result.fileCount,
        skipped,
        replaced: previousCount,
      },
    });
  } catch (error) {
    failKnowledgeFolder(res, error);
  }
});

app.post('/api/knowledge-folder/sync', async (req, res) => {
  const db = getDb();
  if (!db.knowledgeFolder?.path) return fail(res, 400, '还没有连接知识库文件夹。');
  try {
    const result = await syncKnowledgeFolder(db, db.knowledgeFolder.path, { force: true });
    if (result.changed) {
      addLog(
        'info',
        '知识库文件夹',
        `已同步知识库文件夹：新增 ${result.added} 篇、更新 ${result.updated} 篇、移除 ${result.removed} 篇。`,
        { duration: 0.8 },
      );
    }
    saveDb();
    replyState(res, {
      knowledgeFolderSync: {
        added: result.added,
        updated: result.updated,
        removed: result.removed,
        fileCount: result.fileCount,
        skipped: result.failures.length,
      },
    });
  } catch (error) {
    if (db.knowledgeFolder) {
      db.knowledgeFolder.lastError = error.message || '同步失败';
      saveDb();
    }
    failKnowledgeFolder(res, error);
  }
});

app.delete('/api/knowledge-folder', (req, res) => {
  const db = getDb();
  if (!db.knowledgeFolder) return fail(res, 404, '还没有连接知识库文件夹。');
  const previous = disconnectKnowledgeFolder(db);
  addLog(
    'warn',
    '知识库文件夹',
    `已断开知识库文件夹「${previous.path}」。已同步的 ${db.documents.length} 篇文档保留为当前知识库快照。`,
    { duration: 0.2 },
  );
  saveDb();
  replyState(res);
});

// ───────────────────────────── Team collaboration ─────────────────────────────

function failWorkgroup(res, error) {
  if (error instanceof WorkgroupError) return fail(res, error.status, error.message);
  console.error('[workgroup error]', error);
  return fail(res, 500, '团队协作操作失败，请稍后重试。');
}

app.post('/api/workgroups', (req, res) => {
  const db = getDb();
  const body = req.body || {};
  if (typeof body.brief !== 'string') return fail(res, 400, '请把工作目标写具体一些。');
  try {
    const group = createWorkgroup(db, {
      brief: body.brief,
      title: cleanText(body.title, 60),
      dataDir: getStorageInfo().dataDir,
    });
    const assistant = db.agents.find((agent) => agent.id === group.assistantId);
    const memberNames = group.memberIds
      .map((id) => db.agents.find((agent) => agent.id === id)?.name)
      .filter(Boolean)
      .join('、');
    addLog(
      'info',
      '团队协作',
      `助手「${assistant?.name || '小序'}」已检查工作并拉起协作组《${group.title}》，成员：${memberNames}。已自动建立项目产物空间，后续成员提交会归档为项目作品。`,
      { agentId: group.assistantId, duration: 0.8 },
    );
    saveDb();
    replyState(res, { id: group.id });
  } catch (error) {
    failWorkgroup(res, error);
  }
});

app.post('/api/workgroups/:id/advance', (req, res) => {
  const db = getDb();
  const group = db.workgroups.find((item) => item.id === req.params.id);
  if (!group) return fail(res, 404, '没有找到这个协作组。');
  try {
    const beforeArtifacts = db.artifactSpaces.reduce((sum, space) => sum + (space.artifacts?.length || 0), 0);
    advanceWorkgroup(db, group, getStorageInfo().dataDir);
    const afterArtifacts = db.artifactSpaces.reduce((sum, space) => sum + (space.artifacts?.length || 0), 0);
    if (afterArtifacts > beforeArtifacts) {
      addLog(
        'info',
        '协作产出归档',
        `《${group.title}》第 ${group.totalRounds} 轮的 ${afterArtifacts - beforeArtifacts} 份成员提交已归档到项目产物空间。`,
        { agentId: group.assistantId, duration: 0.2 },
      );
    }
    if (group.status === 'awaiting_approval') {
      addLog(
        'info',
        '协作组待你批准',
        `《${group.title}》已完成第 ${Math.ceil(group.totalRounds / 10)} 批 10 轮协作，助手正在等待你的批准。`,
        { agentId: group.assistantId, duration: 0.3 },
      );
    }
    saveDb();
    replyState(res);
  } catch (error) {
    failWorkgroup(res, error);
  }
});

app.post('/api/workgroups/:id/approve', (req, res) => {
  const db = getDb();
  const group = db.workgroups.find((item) => item.id === req.params.id);
  if (!group) return fail(res, 404, '没有找到这个协作组。');
  try {
    approveWorkgroup(db, group);
    addLog(
      'success',
      '协作组继续',
      `你批准了《${group.title}》继续协作，助手将开启第 ${group.batchesApproved + 1} 批 10 轮。`,
      { agentId: group.assistantId, duration: 0.3 },
    );
    saveDb();
    replyState(res);
  } catch (error) {
    failWorkgroup(res, error);
  }
});

app.post('/api/workgroups/:id/complete', (req, res) => {
  const db = getDb();
  const group = db.workgroups.find((item) => item.id === req.params.id);
  if (!group) return fail(res, 404, '没有找到这个协作组。');
  try {
    finishWorkgroup(db, group, getStorageInfo().dataDir);
    addLog('info', '协作组已结束', `你结束了《${group.title}》的协作，成果记录已保留。`, {
      agentId: group.assistantId,
      duration: 0.2,
    });
    saveDb();
    replyState(res);
  } catch (error) {
    failWorkgroup(res, error);
  }
});

// ───────────────────────────── Sessions & chat ─────────────────────────────

app.post('/api/sessions', (req, res) => {
  const db = getDb();
  const agent = findAgent(req.body?.agentId);
  if (!agent) return fail(res, 400, '请选择一个存在的智能体。');
  const now = nowIso();
  const session = {
    id: newId('session'),
    agentId: agent.id,
    title: cleanText(req.body?.title, 80) || '新对话',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  db.sessions.push(session);
  addLog('info', '新建对话', `与${agent.name}开启了一段新对话。`, { agentId: agent.id, duration: 0.2 });
  saveDb();
  replyState(res, { id: session.id });
});

app.put('/api/sessions/:id', (req, res) => {
  const db = getDb();
  const session = findSession(req.params.id);
  if (!session) return fail(res, 404, '没有找到这段对话。');
  if (req.body?.title !== undefined) {
    const title = cleanText(req.body.title, 80);
    if (!title) return fail(res, 400, '对话标题不能为空。');
    session.title = title;
  }
  if (req.body?.agentId !== undefined && findAgent(req.body.agentId)) {
    session.agentId = req.body.agentId;
  }
  session.updatedAt = nowIso();
  saveDb();
  replyState(res);
});

app.delete('/api/sessions/:id', (req, res) => {
  const db = getDb();
  const session = findSession(req.params.id);
  if (!session) return fail(res, 404, '没有找到这段对话。');
  db.sessions = db.sessions.filter((item) => item.id !== session.id);
  addLog('info', '删除对话', `已删除对话「${session.title}」。`, { agentId: session.agentId, duration: 0.1 });
  saveDb();
  replyState(res);
});

app.post('/api/chat', async (req, res) => {
  const db = getDb();
  const session = findSession(req.body?.sessionId);
  if (!session) return fail(res, 404, '没有找到这段对话，请新建对话后重试。');
  const agent = findAgent(req.body?.agentId || session.agentId);
  if (!agent) return fail(res, 404, '这个智能体不存在，可能已被删除。');
  const content = cleanText(req.body?.content, 8000);
  if (!content) return fail(res, 400, '请输入要发送的内容。');
  if (agent.status === 'paused') {
    return fail(res, 400, `「${agent.name}」当前已暂停，请先在智能体页面恢复在线。`);
  }
  try {
    const synced = await syncKnowledgeFolderIfNeeded(db);
    if (synced.changed) {
      addLog(
        'info',
        '知识库文件夹',
        `发送消息前已自动同步文件夹知识库：新增 ${synced.added} 篇、更新 ${synced.updated} 篇、移除 ${synced.removed} 篇。`,
        { agentId: agent.id, duration: 0.2 },
      );
      saveDb();
    } else if (synced.error || synced.recovered) {
      saveDb();
    }
  } catch (error) {
    console.error('[knowledge folder pre-chat sync error]', error);
  }

  const now = nowIso();
  const userMessage = { id: newId('msg'), role: 'user', content, createdAt: now };
  session.agentId = agent.id;
  session.messages.push(userMessage);
  session.updatedAt = now;
  if (!session.title || session.title === '新对话') session.title = makeSessionTitle(content);
  bumpToday(1);
  saveDb();

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  writeEvent(res, 'meta', {
    sessionId: session.id,
    agentId: agent.id,
    title: session.title,
    userMessage,
  });

  const startedAt = Date.now();
  const settings = db.settings || {};
  const demo = Boolean(settings.demoMode);

  const managerResult =
    agent.kind === 'assistant' ? maybeHandleManagerCommand(db, agent, content, session) : null;
  if (managerResult) {
    writeEvent(res, 'status', {
      text: managerResult.created.length ? '总经理小序正在按你的想法组建团队…' : '总经理小序正在整理团队计划…',
    });
    for (const item of managerResult.created) {
      addLog(
        'success',
        '新建智能体',
        `总经理小序在对话中创建了「${item.agent.name}」担任${item.agent.role}，已完成角色设定、工具箱与知识库配置。`,
        { agentId: item.agent.id, duration: 0.4 },
      );
    }
    for (const doc of managerResult.createdDocuments) {
      addLog('info', '知识库更新', `总经理小序为岗位创建了知识文档《${doc.title}》。`, { duration: 0.3 });
    }
    saveDb();
    if (managerResult.created.length) {
      writeEvent(res, 'status', { text: '新成员已创建，正在整理汇报…' });
    }
    await sleep(240);
    for (const chunk of demoChunks(managerResult.reply)) {
      if (res.destroyed) break;
      writeEvent(res, 'delta', { content: chunk });
      await sleep(9);
    }
    if (!res.destroyed) {
      const assistantMessage = {
        id: newId('msg'),
        role: 'assistant',
        content: managerResult.reply,
        createdAt: nowIso(),
        demo,
      };
      session.messages.push(assistantMessage);
      session.updatedAt = nowIso();
      agent.stats.conversations = (agent.stats.conversations || 0) + 1;
      agent.stats.tokens = (agent.stats.tokens || 0) + Math.max(1, Math.round(managerResult.reply.length * 1.2));
      addLog('success', '对话完成', `${agent.name}回应了团队组建需求。`, {
        agentId: agent.id,
        duration: Math.max(0.1, Math.round(((Date.now() - startedAt) / 1000) * 10) / 10),
      });
      saveDb();
      writeEvent(res, 'done', { message: assistantMessage, title: session.title });
      res.end();
      return;
    }
    res.end();
    return;
  }

  let knowledgeRetrieval;
  try {
    knowledgeRetrieval = retrieveKnowledge(agent, db, buildRetrievalQuery(session));
  } catch (error) {
    console.error('[knowledge retrieval error]', error);
    knowledgeRetrieval = {
      query: content,
      scope: agent.knowledgeScope === 'all' ? 'all' : 'selected',
      totalDocuments: 0,
      totalChunks: 0,
      terms: [],
      hits: [],
    };
  }
  const citations = knowledgeCitations(knowledgeRetrieval);
  if (citations.length) {
    writeEvent(res, 'sources', {
      citations,
      scope: knowledgeRetrieval.scope,
      totalDocuments: knowledgeRetrieval.totalDocuments,
    });
  }

  if (demo) {
    try {
      writeEvent(res, 'status', { text: '正在梳理上下文与知识库…' });
      await sleep(420);
      const demoDocuments = knowledgeRetrieval.hits.map((hit) => ({
        id: hit.documentId,
        title: hit.title,
        content: hit.text,
        enabled: true,
      }));
      const reply = generateDemoReply(agent, content, demoDocuments);
      for (const chunk of demoChunks(reply)) {
        if (res.destroyed) break;
        writeEvent(res, 'delta', { content: chunk });
        await sleep(12);
      }
      if (!res.destroyed) {
        const assistantMessage = {
          id: newId('msg'),
          role: 'assistant',
          content: reply,
          createdAt: nowIso(),
          demo: true,
          ...(citations.length ? { citations } : {}),
        };
        session.messages.push(assistantMessage);
        session.updatedAt = nowIso();
        const duration = Math.max(0.1, Math.round(((Date.now() - startedAt) / 1000) * 10) / 10);
        agent.stats.conversations = (agent.stats.conversations || 0) + 1;
        agent.stats.tokens = (agent.stats.tokens || 0) + Math.max(1, Math.round(reply.length * 1.2));
        addLog('success', '对话完成', `${agent.name}完成了《${session.title}》的回复。`, {
          agentId: agent.id,
          duration,
        });
        saveDb();
        writeEvent(res, 'done', { message: assistantMessage, title: session.title });
        res.end();
        return;
      }
      res.end();
      return;
    } catch (error) {
      console.error('[demo chat error]', error);
      if (!res.headersSent) return;
      writeEvent(res, 'error', { message: '生成回复时出现了一点问题，请重试。' });
      res.end();
      return;
    }
  }

  let partial = '';
  try {
    writeEvent(res, 'status', {
      text: citations.length
        ? `已检索到 ${citations.length} 段相关知识，正在生成回答…`
        : '正在连接模型服务…',
    });
    const reply = await streamFromProvider({
      agent,
      session,
      db,
      retrieval: knowledgeRetrieval,
      onDelta(delta) {
        partial += delta;
        writeEvent(res, 'delta', { content: delta });
      },
    });
    const assistantMessage = {
      id: newId('msg'),
      role: 'assistant',
      content: reply,
      createdAt: nowIso(),
      demo: false,
      ...(citations.length ? { citations } : {}),
    };
    session.messages.push(assistantMessage);
    session.updatedAt = nowIso();
    agent.stats.conversations = (agent.stats.conversations || 0) + 1;
    const duration = Math.max(0.1, Math.round(((Date.now() - startedAt) / 1000) * 10) / 10);
    agent.stats.avgResponse = Math.round(((agent.stats.avgResponse || 1) * 0.8 + duration * 0.2) * 10) / 10;
    agent.stats.tokens = (agent.stats.tokens || 0) + Math.max(1, Math.round(reply.length * 1.2));
    addLog('success', '对话完成', `${agent.name}完成了《${session.title}》的回复，本次由模型服务实时生成。`, {
      agentId: agent.id,
      duration,
    });
    saveDb();
    writeEvent(res, 'done', { message: assistantMessage, title: session.title });
    res.end();
  } catch (error) {
    const message = error instanceof ProviderError ? error.message : error?.message || '模型服务暂时不可用。';
    const duration = Math.max(0.1, Math.round(((Date.now() - startedAt) / 1000) * 10) / 10);
    const fallbackText = partial.trim()
      ? `${partial}\n\n> 回复生成中断：${message}`
      : `模型服务调用失败：${message}`;
    const assistantMessage = {
      id: newId('msg'),
      role: 'assistant',
      content: fallbackText,
      createdAt: nowIso(),
      demo: false,
      error: true,
      ...(citations.length ? { citations } : {}),
    };
    session.messages.push(assistantMessage);
    session.updatedAt = nowIso();
    addLog('error', '模型调用失败', `${agent.name} · ${session.title}：${message}`, {
      agentId: agent.id,
      duration,
    });
    saveDb();
    writeEvent(res, 'error', { message, messageRecord: assistantMessage });
    res.end();
  }
});

// ───────────────────────────── Model configurations ─────────────────────────────

function failModelConfig(res, error) {
  if (error instanceof ModelConfigError) return fail(res, error.status, error.message);
  console.error('[model config error]', error);
  return fail(res, 500, '模型配置操作失败，请稍后重试。');
}

app.post('/api/model-configs', (req, res) => {
  const db = getDb();
  try {
    ensureModelConfigState(db);
    const config = createModelConfig(db, req.body || {});
    addLog('success', '模型配置', `已添加模型配置「${config.name}」。`, { duration: 0.2 });
    saveDb();
    replyState(res, { id: config.id });
  } catch (error) {
    failModelConfig(res, error);
  }
});

app.post('/api/model-configs/test', async (req, res) => {
  const db = getDb();
  ensureModelConfigState(db);
  const body = req.body || {};
  if (!['deepseek', 'openai', 'custom'].includes(body.provider)) {
    return fail(res, 400, '模型服务商不正确。');
  }
  let candidate;
  try {
    candidate = modelCandidateFromInput(db.settings, body);
  } catch (error) {
    return failModelConfig(res, error);
  }
  if (!/^https?:\/\//i.test(candidate.baseUrl)) {
    return fail(res, 400, 'API Base URL 需要以 http:// 或 https:// 开头。');
  }
  if (!candidate.model) return fail(res, 400, '请填写模型名称。');
  try {
    const result = await testProvider({
      ...candidate,
      demoMode: false,
    });
    res.json(result);
  } catch (error) {
    if (error instanceof ProviderError) return fail(res, error.status || 502, error.message);
    console.error('[model config test error]', error);
    fail(res, 500, '连接测试失败，请稍后重试。');
  }
});

app.put('/api/model-configs/:id', (req, res) => {
  const db = getDb();
  try {
    ensureModelConfigState(db);
    const config = updateModelConfig(db, req.params.id, req.body || {});
    addLog('info', '模型配置', `已更新模型配置「${config.name}」。`, { duration: 0.2 });
    saveDb();
    replyState(res);
  } catch (error) {
    failModelConfig(res, error);
  }
});

app.post('/api/model-configs/:id/default', (req, res) => {
  const db = getDb();
  try {
    ensureModelConfigState(db);
    const config = setDefaultModelConfig(db, req.params.id);
    addLog(
      'info',
      '模型配置',
      `已将「${config.name}」设为默认${MODEL_MODALITY_META[modelModalityOf(config)]?.label || '模型'}。`,
      { duration: 0.2 },
    );
    saveDb();
    replyState(res);
  } catch (error) {
    failModelConfig(res, error);
  }
});

app.delete('/api/model-configs/:id', (req, res) => {
  const db = getDb();
  try {
    ensureModelConfigState(db);
    const config = deleteModelConfig(db, req.params.id);
    addLog('info', '模型配置', `已删除模型配置「${config.name}」。`, { duration: 0.2 });
    saveDb();
    replyState(res);
  } catch (error) {
    failModelConfig(res, error);
  }
});

// ───────────────────────────── Settings & maintenance ─────────────────────────────

app.put('/api/settings', (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const settings = db.settings;
  ensureModelConfigState(db);
  const previousDemo = settings.demoMode;
  if (body.workspaceName !== undefined) {
    const value = cleanText(body.workspaceName, 30);
    if (!value) return fail(res, 400, '工作区名称不能为空。');
    settings.workspaceName = value;
  }
  if (body.workspaceTagline !== undefined) settings.workspaceTagline = cleanText(body.workspaceTagline, 80);
  if (body.ownerName !== undefined) settings.ownerName = cleanText(body.ownerName, 20) || '管理员';
  if (typeof body.demoMode === 'boolean') settings.demoMode = body.demoMode;

  const serviceChanged = settings.demoMode !== previousDemo;
  addLog(
    'info',
    '工作区设置',
    serviceChanged ? '已更新模型服务与运行设置。' : '已更新工作区基础信息。',
    { duration: 0.2 },
  );
  saveDb();
  replyState(res);
});

app.post('/api/settings/test', async (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const current = db.settings;
  const candidate = {
    ...current,
    provider: ['deepseek', 'openai', 'custom'].includes(body.provider) ? body.provider : current.provider,
    baseUrl: cleanText(body.baseUrl, 300) || current.baseUrl,
    model: cleanText(body.model, 100) || current.model,
    demoMode: typeof body.demoMode === 'boolean' ? body.demoMode : current.demoMode,
    apiKey: typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : current.apiKey,
  };
  if (body.clearApiKey === true && !(typeof body.apiKey === 'string' && body.apiKey.trim())) candidate.apiKey = '';
  try {
    const result = await testProvider(candidate);
    res.json(result);
  } catch (error) {
    if (error instanceof ProviderError) return fail(res, error.status || 502, error.message);
    console.error('[settings test error]', error);
    return fail(res, 500, '连接测试失败，请稍后重试。');
  }
});

app.post('/api/reset', (_req, res) => {
  const db = resetDb({ preserveSettings: true });
  addLog('info', '工作区重置', '工作区已清空为生产初始状态，模型服务配置保持不变。', { duration: 0.4 });
  saveDb();
  replyState(res);
});

app.use('/api', (_req, res) => {
  fail(res, 404, '接口不存在。');
});

  app.use((error, _req, res, _next) => {
    if (error?.type === 'entity.parse.failed') {
      return fail(res, 400, '请求数据格式不正确。');
    }
    if (error?.type === 'entity.too.large') {
      return fail(res, 413, '提交的内容太大了，请缩减后再试。');
    }
    console.error('[server error]', error);
    if (res.headersSent) return res.end();
    return fail(res, 500, '服务暂时不可用，请稍后重试。');
  });

  return app;
}
