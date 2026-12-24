import crypto from 'node:crypto';

export const MAX_MODEL_CONFIGS = 20;

const PROVIDERS = ['deepseek', 'openai', 'custom'];
const PROVIDER_LABELS = {
  deepseek: 'DeepSeek',
  openai: 'OpenAI',
  custom: '自定义接口',
};

export class ModelConfigError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'ModelConfigError';
    this.status = status;
  }
}

function clean(value, maxLength) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function nowIso() {
  return new Date().toISOString();
}

function defaultName(provider, model) {
  return `${PROVIDER_LABELS[provider] || '模型'} · ${model}`;
}

export function publicModelConfig(config) {
  const { apiKey = '', ...rest } = config || {};
  return {
    ...rest,
    hasApiKey: Boolean(apiKey),
    apiKeyHint: apiKey ? apiKey.slice(-4) : '',
  };
}

export function getDefaultModelConfig(settings) {
  if (!settings || !Array.isArray(settings.modelConfigs) || !settings.modelConfigs.length) return null;
  return (
    settings.modelConfigs.find((config) => config.id === settings.defaultModelConfigId) ||
    settings.modelConfigs[0] ||
    null
  );
}

export function getModelConfig(settings, id) {
  if (!settings || !id) return null;
  return (settings.modelConfigs || []).find((config) => config.id === id) || null;
}

export function resolveModelConfigForAgent(settings, agent) {
  return getModelConfig(settings, agent?.modelConfigId) || getDefaultModelConfig(settings);
}

function syncLegacyModelFields(settings) {
  const defaultConfig = getDefaultModelConfig(settings);
  if (!defaultConfig) {
    settings.apiKey = '';
    return;
  }
  settings.provider = defaultConfig.provider;
  settings.baseUrl = defaultConfig.baseUrl;
  settings.model = defaultConfig.model;
  // Keep the legacy fields for old consumers; publicState strips this secret
  // and exposes only hasApiKey/apiKeyHint plus masked per-model metadata.
  settings.apiKey = defaultConfig.apiKey || '';
}

/**
 * Upgrade the old single-model settings into a model-config list. Also keeps
 * the default config mirrors in sync for legacy code paths.
 */
export function ensureModelConfigState(db) {
  const settings = db?.settings;
  if (!settings) return false;
  let changed = false;

  if (!Array.isArray(settings.modelConfigs)) {
    settings.modelConfigs = [];
    const legacyModel = clean(settings.model, 100);
    if (legacyModel) {
      const provider = PROVIDERS.includes(settings.provider) ? settings.provider : 'custom';
      const timestamp = nowIso();
      settings.modelConfigs.push({
        id: 'model-default',
        name: defaultName(provider, legacyModel),
        provider,
        baseUrl: clean(settings.baseUrl, 300),
        model: legacyModel,
        apiKey: typeof settings.apiKey === 'string' ? settings.apiKey : '',
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      settings.defaultModelConfigId = 'model-default';
    } else {
      settings.defaultModelConfigId = null;
    }
    changed = true;
  }

  for (const config of settings.modelConfigs) {
    if (typeof config.apiKey !== 'string') {
      config.apiKey = '';
      changed = true;
    }
  }

  if (!settings.modelConfigs.some((config) => config.id === settings.defaultModelConfigId)) {
    settings.defaultModelConfigId = settings.modelConfigs[0]?.id || null;
    changed = true;
  }
  syncLegacyModelFields(settings);
  return changed;
}

function validateModelFields({ provider, baseUrl, model }) {
  if (!PROVIDERS.includes(provider)) throw new ModelConfigError('模型服务商不正确。');
  const normalizedBaseUrl = clean(baseUrl, 300).replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(normalizedBaseUrl)) {
    throw new ModelConfigError('API Base URL 需要以 http:// 或 https:// 开头。');
  }
  const normalizedModel = clean(model, 100);
  if (!normalizedModel) throw new ModelConfigError('请填写模型名称。');
  return { provider, baseUrl: normalizedBaseUrl, model: normalizedModel };
}

export function createModelConfig(db, input = {}) {
  ensureModelConfigState(db);
  const settings = db.settings;
  if (settings.modelConfigs.length >= MAX_MODEL_CONFIGS) {
    throw new ModelConfigError(`最多保存 ${MAX_MODEL_CONFIGS} 个模型配置，请先删除不再使用的配置。`);
  }
  const fields = validateModelFields({
    provider: PROVIDERS.includes(input.provider) ? input.provider : 'custom',
    baseUrl: input.baseUrl,
    model: input.model,
  });
  const name = clean(input.name, 60) || defaultName(fields.provider, fields.model).slice(0, 60);
  if (settings.modelConfigs.some((config) => config.name.toLowerCase() === name.toLowerCase())) {
    throw new ModelConfigError(`已经有名为「${name}」的模型配置，请换一个名称。`);
  }
  const timestamp = nowIso();
  const config = {
    id: `model-${crypto.randomUUID().slice(0, 8)}`,
    name,
    ...fields,
    apiKey: typeof input.apiKey === 'string' ? input.apiKey.trim().slice(0, 500) : '',
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const previousDefault = getDefaultModelConfig(settings);
  settings.modelConfigs.push(config);
  if (
    !settings.defaultModelConfigId ||
    (config.apiKey && previousDefault && !previousDefault.apiKey)
  ) {
    // If the old default is still unconfigured, the first usable model should
    // become the default so new Bot chats work without another manual step.
    settings.defaultModelConfigId = config.id;
  }
  syncLegacyModelFields(settings);
  return config;
}

export function updateModelConfig(db, id, input = {}) {
  ensureModelConfigState(db);
  const settings = db.settings;
  const config = getModelConfig(settings, id);
  if (!config) throw new ModelConfigError('没有找到这个模型配置。', 404);
  const fields = validateModelFields({
    provider: input.provider !== undefined ? input.provider : config.provider,
    baseUrl: input.baseUrl !== undefined ? input.baseUrl : config.baseUrl,
    model: input.model !== undefined ? input.model : config.model,
  });
  if (input.name !== undefined) {
    const name = clean(input.name, 60);
    if (!name) throw new ModelConfigError('请填写模型配置名称。');
    if (
      settings.modelConfigs.some(
        (item) => item.id !== config.id && item.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      throw new ModelConfigError(`已经有名为「${name}」的模型配置，请换一个名称。`);
    }
    config.name = name;
  }
  Object.assign(config, fields);
  if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    config.apiKey = input.apiKey.trim().slice(0, 500);
  } else if (input.clearApiKey === true) {
    config.apiKey = '';
  }
  config.updatedAt = nowIso();
  syncLegacyModelFields(settings);
  return config;
}

export function setDefaultModelConfig(db, id) {
  ensureModelConfigState(db);
  const settings = db.settings;
  const config = getModelConfig(settings, id);
  if (!config) throw new ModelConfigError('没有找到这个模型配置。', 404);
  settings.defaultModelConfigId = config.id;
  syncLegacyModelFields(settings);
  return config;
}

export function deleteModelConfig(db, id) {
  ensureModelConfigState(db);
  const settings = db.settings;
  const config = getModelConfig(settings, id);
  if (!config) throw new ModelConfigError('没有找到这个模型配置。', 404);
  settings.modelConfigs = settings.modelConfigs.filter((item) => item.id !== id);
  if (settings.defaultModelConfigId === id) {
    settings.defaultModelConfigId = settings.modelConfigs[0]?.id || null;
  }
  const fallback = getDefaultModelConfig(settings);
  for (const agent of db.agents || []) {
    if (agent.modelConfigId === id) {
      agent.modelConfigId = undefined;
      if (fallback) agent.model = fallback.model;
    }
  }
  syncLegacyModelFields(settings);
  return config;
}

/** Resolve a shape the provider can use for a connection test. */
export function modelCandidateFromInput(settings, input = {}) {
  const existing = input.id ? getModelConfig(settings, input.id) : null;
  const provider = PROVIDERS.includes(input.provider) ? input.provider : existing?.provider || 'custom';
  const baseUrl = clean(input.baseUrl || existing?.baseUrl || '', 300).replace(/\/+$/, '');
  const model = clean(input.model || existing?.model || '', 100);
  const apiKey =
    typeof input.apiKey === 'string' && input.apiKey.trim()
      ? input.apiKey.trim()
      : input.clearApiKey === true
        ? ''
        : existing?.apiKey || '';
  return { provider, baseUrl, model, apiKey };
}
