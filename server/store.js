import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createProductionState, localDateKey } from './seed.js';
import { ensureCollaborationState } from './workgroups.js';
import { ensureCapabilityState } from './capabilities.js';
import { ensureArtifactState } from './artifacts.js';
import { ensureModelConfigState, publicModelConfig } from './model-configs.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.join(__dirname, '..', 'data');
let dataDir = process.env.AGENT_BOT_DATA_DIR
  ? path.resolve(process.env.AGENT_BOT_DATA_DIR)
  : DEFAULT_DATA_DIR;
let dbPath = path.join(dataDir, 'db.json');
let db = null;
// The host recomposes this module when the linked bundle reloads; reloading
// the module also refreshes the cached JSON snapshot from disk.

function loadDb() {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(dbPath)) {
    const seed = createProductionState();
    fs.writeFileSync(dbPath, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    if (!parsed || !Array.isArray(parsed.agents)) throw new Error('Invalid database shape');
    return parsed;
  } catch (error) {
    const backup = path.join(dataDir, `db.recover-${Date.now()}.json`);
    try {
      fs.copyFileSync(dbPath, backup);
    } catch {
      // Ignore backup failures; the workspace can always be re-seeded.
    }
    const seed = createProductionState();
    fs.writeFileSync(dbPath, JSON.stringify(seed, null, 2), 'utf8');
    console.warn(`[store] 数据文件无法读取，已备份并重新初始化：${error.message}`);
    return seed;
  }
}

function ensureDb() {
  if (!db) db = loadDb();
  return db;
}

/**
 * Select where this process keeps the workbench data. Standalone keeps using
 * `data/db.json` (or AGENT_BOT_DATA_DIR); the DSH Host plugin calls this once
 * with its own per-user data directory before serving any request.
 */
export function configureStore({ dataDir: nextDir } = {}) {
  const next = nextDir
    ? path.resolve(nextDir)
    : process.env.AGENT_BOT_DATA_DIR
      ? path.resolve(process.env.AGENT_BOT_DATA_DIR)
      : DEFAULT_DATA_DIR;
  if (db && next === dataDir) return getStorageInfo();
  dataDir = next;
  dbPath = path.join(dataDir, 'db.json');
  db = loadDb();
  handleMissingDbField();
  return getStorageInfo();
}

export function getStorageInfo() {
  if (!db) db = loadDb();
  return { dataDir, dbPath };
}

export function getDb() {
  return ensureDb();
}

export function saveDb() {
  const current = ensureDb();
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(dbPath, JSON.stringify(current, null, 2), 'utf8');
}

export function resetDb({ preserveSettings = true } = {}) {
  const previousSettings = preserveSettings ? ensureDb()?.settings : null;
  db = createProductionState();
  if (previousSettings) db.settings = { ...db.settings, ...previousSettings, demoMode: false };
  ensureModelConfigState(db);
  saveDb();
  return db;
}

export function newId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function publicState() {
  const current = ensureDb();
  if (ensureCollaborationState(current)) saveDb();
  if (ensureCapabilityState(current)) saveDb();
  if (ensureArtifactState(current)) saveDb();
  if (ensureAgentConfigFields(current)) saveDb();
  if (ensureModelConfigState(current)) saveDb();
  if (!Object.prototype.hasOwnProperty.call(current, 'knowledgeFolder')) {
    current.knowledgeFolder = null;
    saveDb();
  }
  const { apiKey = '', modelConfigs = [], ...settings } = current.settings || {};
  return {
    settings: {
      ...settings,
      modelConfigs: (modelConfigs || []).map(publicModelConfig),
      hasApiKey: Boolean(apiKey),
      apiKeyHint: apiKey ? apiKey.slice(-4) : '',
    },
    agents: current.agents,
    tasks: current.tasks,
    tools: current.tools,
    managedPlugins: current.managedPlugins || [],
    documents: current.documents,
    knowledgeFolder: current.knowledgeFolder || null,
    sessions: current.sessions,
    logs: current.logs,
    workgroups: current.workgroups || [],
    artifactSpaces: current.artifactSpaces || [],
    metrics: current.metrics,
    seededAt: current.seededAt || null,
  };
}

export function addLog(level, event, message, options = {}) {
  const current = ensureDb();
  const log = {
    id: newId('log'),
    level,
    event,
    message,
    agentId: options.agentId || null,
    duration: typeof options.duration === 'number' ? options.duration : 0.2,
    createdAt: options.createdAt || nowIso(),
  };
  current.logs.unshift(log);
  if (current.logs.length > 300) current.logs.length = 300;
  return log;
}

export function bumpToday(delta = 1) {
  const current = ensureDb();
  if (!current.metrics) current.metrics = { daily: [] };
  if (!Array.isArray(current.metrics.daily)) current.metrics.daily = [];
  const key = localDateKey(new Date());
  let point = current.metrics.daily.find((item) => item.date === key);
  if (!point) {
    point = { date: key, runs: 0 };
    current.metrics.daily.push(point);
    current.metrics.daily.sort((a, b) => a.date.localeCompare(b.date));
    if (current.metrics.daily.length > 60) current.metrics.daily.shift();
  }
  point.runs = Math.max(0, Number(point.runs || 0) + delta);
  return point;
}

export function findAgent(agentId) {
  return ensureDb().agents.find((agent) => agent.id === agentId) || null;
}

export function findSession(sessionId) {
  return ensureDb().sessions.find((session) => session.id === sessionId) || null;
}

export function handleMissingDbField() {
  const current = ensureDb();
  if (!Array.isArray(current.metrics?.daily)) {
    current.metrics = { daily: [] };
    saveDb();
  }
  if (ensureCollaborationState(current)) saveDb();
  if (ensureCapabilityState(current)) saveDb();
  if (ensureArtifactState(current)) saveDb();
  if (ensureAgentConfigFields(current)) saveDb();
  if (ensureModelConfigState(current)) saveDb();
}

export function ensureAgentConfigFields(db) {
  let changed = false;
  for (const agent of db.agents || []) {
    if (!Array.isArray(agent.tools)) {
      agent.tools = [];
      changed = true;
    }
    if (!Array.isArray(agent.plugins)) {
      agent.plugins = [];
      changed = true;
    }
    if (!Array.isArray(agent.knowledgeIds)) {
      agent.knowledgeIds = [];
      changed = true;
    }
    if (agent.knowledgeScope !== 'all' && agent.knowledgeScope !== 'selected') {
      agent.knowledgeScope = 'selected';
      changed = true;
    }
  }
  return changed;
}
