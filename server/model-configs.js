import crypto from 'node:crypto';

export const MAX_MODEL_CONFIGS = 20;

export const MODEL_MODALITIES = Object.freeze(['text', 'image', 'video']);
export const MODEL_MODALITY_META = Object.freeze({
  text: {
    label: '文本模型',
    protocol: 'openai-chat',
    apiLabel: 'Chat Completions',
    path: '/chat/completions',
  },
  image: {
    label: '图片模型',
    protocol: 'openai-images',
    apiLabel: 'Images',
    path: '/images/generations',
  },
  video: {
    label: '视频模型',
    protocol: 'openai-video',
    apiLabel: 'Videos',
    path: '/videos',
  },
});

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

function normalizeModality(value) {
  const modality = String(value ?? '').trim().toLowerCase();
  return MODEL_MODALITIES.includes(modality) ? modality : null;
}

export function modelModalityOf(config) {
  return normalizeModality(config?.modality) || 'text';
}

function readModality(input = {}, fallback = 'text') {
  const raw = input.modality ?? input.modelType ?? input.type;
  if (raw === undefined || raw === null || raw === '') return fallback;
  const modality = normalizeModality(raw);
  if (!modality) throw new ModelConfigError('模型类型必须是文本模型、图片模型或视频模型。');
  return modality;
}

export function publicModelConfig(config) {
  const { apiKey = '', ...rest } = config || {};
  const modality = modelModalityOf(config);
  return {
    ...rest,
    modality,
    apiProtocol: MODEL_MODALITY_META[modality].protocol,
    hasApiKey: Boolean(apiKey),
    apiKeyHint: apiKey ? apiKey.slice(-4) : '',
  };
}

export function getDefaultModelConfig(settings, modality = 'text') {
  const target = normalizeModality(modality) || 'text';
  if (!settings || !Array.isArray(settings.modelConfigs) || !settings.modelConfigs.length) return null;
  const configs = settings.modelConfigs.filter((config) => modelModalityOf(config) === target);
  if (!configs.length) return null;
  const defaultId = settings.defaultModelConfigIds?.[target] || (target === 'text' ? settings.defaultModelConfigId : null);
  return configs.find((config) => config.id === defaultId) || configs[0] || null;
}

export function getModelConfig(settings, id) {
  if (!settings || !id) return null;
  return (settings.modelConfigs || []).find((config) => config.id === id) || null;
}

export function resolveModelConfigForAgent(settings, agent, modality = 'text') {
  const target = normalizeModality(modality) || 'text';
  const boundId =
    target === 'text'
      ? agent?.modelConfigId
      : target === 'image'
        ? agent?.imageModelConfigId
        : agent?.videoModelConfigId;
  const bound = getModelConfig(settings, boundId);
  if (bound && modelModalityOf(bound) === target) return bound;
  // Text has a workspace default. Image and video are opt-in capabilities:
  // a Bot only receives them after one of these paths was explicitly enabled
  // in its own configuration.
  return target === 'text' ? getDefaultModelConfig(settings, target) : null;
}

function reconcileDefaultModelConfigIds(settings) {
  let changed = false;
  if (
    !settings.defaultModelConfigIds ||
    typeof settings.defaultModelConfigIds !== 'object' ||
    Array.isArray(settings.defaultModelConfigIds)
  ) {
    settings.defaultModelConfigIds = { text: null, image: null, video: null };
    changed = true;
  }
  for (const modality of MODEL_MODALITIES) {
    const configs = (settings.modelConfigs || []).filter((config) => modelModalityOf(config) === modality);
    const current = settings.defaultModelConfigIds[modality];
    const next = configs.find((config) => config.id === current)?.id || configs[0]?.id || null;
    if (settings.defaultModelConfigIds[modality] !== next) {
      settings.defaultModelConfigIds[modality] = next;
      changed = true;
    }
  }
  const textDefault = settings.defaultModelConfigIds.text || null;
  if ((settings.defaultModelConfigId || null) !== textDefault) {
    settings.defaultModelConfigId = textDefault;
    changed = true;
  }
  return changed;
}

function syncLegacyModelFields(settings) {
  const defaultConfig = getDefaultModelConfig(settings, 'text');
  settings.defaultModelConfigId = settings.defaultModelConfigIds?.text || null;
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
 * per-modality defaults and legacy text-model mirrors in sync.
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
        modality: 'text',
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
    if (!normalizeModality(config.modality)) {
      config.modality = 'text';
      changed = true;
    }
    if (typeof config.apiKey !== 'string') {
      config.apiKey = '';
      changed = true;
    }
  }

  if (!settings.defaultModelConfigIds || typeof settings.defaultModelConfigIds !== 'object') {
    settings.defaultModelConfigIds = { text: null, image: null, video: null };
    const previousDefault = getModelConfig(settings, settings.defaultModelConfigId);
    if (previousDefault && modelModalityOf(previousDefault) === 'text') {
      settings.defaultModelConfigIds.text = previousDefault.id;
    }
    changed = true;
  }

  if (reconcileDefaultModelConfigIds(settings)) changed = true;
  syncLegacyModelFields(settings);
  return changed;
}

function validateModelFields({ modality, provider, baseUrl, model }) {
  if (!MODEL_MODALITIES.includes(modality)) throw new ModelConfigError('模型类型不正确。');
  if (!PROVIDERS.includes(provider)) throw new ModelConfigError('模型服务商不正确。');
  const normalizedBaseUrl = clean(baseUrl, 300).replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(normalizedBaseUrl)) {
    throw new ModelConfigError('API Base URL 需要以 http:// 或 https:// 开头。');
  }
  const normalizedModel = clean(model, 100);
  if (!normalizedModel) throw new ModelConfigError('请填写模型名称。');
  return { modality, provider, baseUrl: normalizedBaseUrl, model: normalizedModel };
}

function assertModelNameAvailable(settings, name, exceptId) {
  if (
    settings.modelConfigs.some(
      (item) => item.id !== exceptId && item.name.toLowerCase() === name.toLowerCase(),
    )
  ) {
    throw new ModelConfigError(`已经有名为「${name}」的模型配置，请换一个名称。`);
  }
}

export function createModelConfig(db, input = {}) {
  ensureModelConfigState(db);
  const settings = db.settings;
  if (settings.modelConfigs.length >= MAX_MODEL_CONFIGS) {
    throw new ModelConfigError(`最多保存 ${MAX_MODEL_CONFIGS} 个模型配置，请先删除不再使用的配置。`);
  }
  const reason = readModality(input, 'text');
  const fields = validateModelFields({
    modality: reason,
    provider: PROVIDERS.includes(input.provider) ? input.provider : 'custom',
    baseUrl: input.baseUrl,
    model: input.model,
  });
  const name = clean(input.name, 60) || defaultName(fields.provider, fields.model).slice(0, 60);
  assertModelNameAvailable(settings, name, null);
  const timestamp = nowIso();
  const config = {
    id: `model-${crypto.randomUUID().slice(0, 8)}`,
    name,
    ...fields,
    apiKey: typeof input.apiKey === 'string' ? input.apiKey.trim().slice(0, 500) : '',
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const previousDefault = getDefaultModelConfig(settings, fields.modality);
  settings.modelConfigs.push(config);
  if (
    !settings.defaultModelConfigIds[fields.modality] ||
    (config.apiKey &&
      previousDefault &&
      previousDefault.id === settings.defaultModelConfigIds[fields.modality] &&
      !previousDefault.apiKey)
  ) {
    // If the previous default for this modality is still unconfigured, the first
    // usable model should become the default for that modality.
    settings.defaultModelConfigIds[fields.modality] = config.id;
  }
  reconcileDefaultModelConfigIds(settings);
  syncLegacyModelFields(settings);
  return config;
}

function agentUsingModelConfig(db, configId, modality) {
  if (modality === 'text') return (db.agents || []).find((agent) => agent.modelConfigId === configId) || null;
  if (modality === 'image') return (db.agents || []).find((agent) => agent.imageModelConfigId === configId) || null;
  return (db.agents || []).find((agent) => agent.videoModelConfigId === configId) || null;
}

export function updateModelConfig(db, id, input = {}) {
  ensureModelConfigState(db);
  const settings = db.settings;
  const config = getModelConfig(settings, id);
  if (!config) throw new ModelConfigError('没有找到这个模型配置。', 404);
  const previousModality = modelModalityOf(config);
  const nextModality = readModality(input, previousModality);
  const fields = validateModelFields({
    modality: nextModality,
    provider: input.provider !== undefined ? input.provider : config.provider,
    baseUrl: input.baseUrl !== undefined ? input.baseUrl : config.baseUrl,
    model: input.model !== undefined ? input.model : config.model,
  });
  if (fields.modality !== previousModality) {
    const inUse = agentUsingModelConfig(db, config.id, previousModality);
    if (inUse) {
      throw new ModelConfigError(
        `「${config.name}」正在被「${inUse.name}」使用，不能修改模型类型。请先为该 Bot 改选模型。`,
      );
    }
    if (settings.defaultModelConfigIds[previousModality] === config.id) {
      settings.defaultModelConfigIds[previousModality] = null;
    }
  }
  if (input.name !== undefined) {
    const name = clean(input.name, 60);
    if (!name) throw new ModelConfigError('请填写模型配置名称。');
    assertModelNameAvailable(settings, name, config.id);
    config.name = name;
  }
  Object.assign(config, fields);
  if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    config.apiKey = input.apiKey.trim().slice(0, 500);
  } else if (input.clearApiKey === true) {
    config.apiKey = '';
  }
  if (fields.modality !== previousModality && !settings.defaultModelConfigIds[fields.modality]) {
    settings.defaultModelConfigIds[fields.modality] = config.id;
  }
  config.updatedAt = nowIso();
  reconcileDefaultModelConfigIds(settings);
  syncLegacyModelFields(settings);
  return config;
}

export function setDefaultModelConfig(db, id) {
  ensureModelConfigState(db);
  const settings = db.settings;
  const config = getModelConfig(settings, id);
  if (!config) throw new ModelConfigError('没有找到这个模型配置。', 404);
  settings.defaultModelConfigIds[modelModalityOf(config)] = config.id;
  syncLegacyModelFields(settings);
  return config;
}

export function deleteModelConfig(db, id) {
  ensureModelConfigState(db);
  const settings = db.settings;
  const config = getModelConfig(settings, id);
  if (!config) throw new ModelConfigError('没有找到这个模型配置。', 404);
  const modality = modelModalityOf(config);
  settings.modelConfigs = settings.modelConfigs.filter((item) => item.id !== id);
  if (settings.defaultModelConfigIds[modality] === id) {
    settings.defaultModelConfigIds[modality] = null;
  }
  reconcileDefaultModelConfigIds(settings);
  syncLegacyModelFields(settings);
  const textFallback = getDefaultModelConfig(settings, 'text');
  for (const agent of db.agents || []) {
    if (agent.modelConfigId === id) {
      agent.modelConfigId = undefined;
      if (textFallback) agent.model = textFallback.model;
    }
    if (agent.imageModelConfigId === id) delete agent.imageModelConfigId;
    if (agent.videoModelConfigId === id) delete agent.videoModelConfigId;
  }
  return config;
}

/** Resolve a shape the provider can use for a type-aware connection test. */
export function modelCandidateFromInput(settings, input = {}) {
  const existing = input.id ? getModelConfig(settings, input.id) : null;
  const modality = readModality(input, existing ? modelModalityOf(existing) : 'text');
  const provider = PROVIDERS.includes(input.provider) ? input.provider : existing?.provider || 'custom';
  const baseUrl = clean(input.baseUrl || existing?.baseUrl || '', 300).replace(/\/+$/, '');
  const model = clean(input.model || existing?.model || '', 100);
  const apiKey =
    typeof input.apiKey === 'string' && input.apiKey.trim()
      ? input.apiKey.trim()
      : input.clearApiKey === true
        ? ''
        : existing?.apiKey || '';
  return { modality, provider, baseUrl, model, apiKey };
}
