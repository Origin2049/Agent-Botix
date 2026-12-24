import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  CircleAlert,
  CircleCheck,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  LoaderCircle,
  MessageSquareText,
  Pencil,
  PlugZap,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Video,
  Waves,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api } from '../api';
import { ConfirmDialog, Drawer } from './Overlays';
import { Switch } from './Switch';
import { useApp } from '../state';
import { useToast } from '../toast';
import { MODEL_LABELS, PROVIDER_PRESETS, type ModelConfig, type ModelModality } from '../types';
import { cn } from '../utils';

type ProviderKey = ModelConfig['provider'];
type Feedback = { tone: 'success' | 'error' | 'info'; message: string } | null;

const MODALITY_ORDER: ModelModality[] = ['text', 'image', 'video'];

const MODALITY_META: Record<
  ModelModality,
  {
    label: string;
    shortLabel: string;
    hint: string;
    api: string;
    path: string;
    placeholder: string;
    Icon: LucideIcon;
  }
> = {
  text: {
    label: '文本模型',
    shortLabel: '文本',
    hint: '对话、分析与推理',
    api: 'Chat Completions',
    path: '/chat/completions',
    placeholder: 'deepseek-chat',
    Icon: MessageSquareText,
  },
  image: {
    label: '图片模型',
    shortLabel: '图片',
    hint: '文生图与图片编辑',
    api: 'Images',
    path: '/images/generations',
    placeholder: 'gpt-image-1',
    Icon: ImageIcon,
  },
  video: {
    label: '视频模型',
    shortLabel: '视频',
    hint: '文生视频与图生视频',
    api: 'Videos',
    path: '/videos',
    placeholder: 'sora-2',
    Icon: Video,
  },
};

const PROVIDER_ICONS: Record<ProviderKey, LucideIcon> = {
  deepseek: Waves,
  openai: Sparkles,
  custom: PlugZap,
};

const PROVIDER_TONES: Record<ProviderKey, string> = {
  deepseek: '#5B8FF9',
  openai: '#20A88A',
  custom: '#8E7CF6',
};

interface ModelFormState {
  name: string;
  modality: ModelModality;
  provider: ProviderKey;
  baseUrl: string;
  model: string;
  apiKey: string;
}

function newModelForm(modality: ModelModality = 'text'): ModelFormState {
  const preset = PROVIDER_PRESETS.deepseek;
  return { name: '', modality, provider: 'deepseek', baseUrl: preset.baseUrl, model: preset.model, apiKey: '' };
}

export function ModelConfigManager() {
  const { state, applyState } = useApp();
  const { toast } = useToast();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ModelConfig | null>(null);
  const [form, setForm] = useState<ModelFormState | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [clearApiKey, setClearApiKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [deleteTarget, setDeleteTarget] = useState<ModelConfig | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [defaultingId, setDefaultingId] = useState<string | null>(null);
  const [demoSaving, setDemoSaving] = useState(false);

  if (!state) return null;
  const { settings } = state;
  const configs = settings.modelConfigs || [];
  const defaultIds = settings.defaultModelConfigIds || {
    text: settings.defaultModelConfigId,
    image: null,
    video: null,
  };
  const isDefaultModel = (config: ModelConfig) =>
    config.id === (defaultIds[config.modality] || (config.modality === 'text' ? settings.defaultModelConfigId : null));
  const configGroups = MODALITY_ORDER.map((modality) => ({
    modality,
    configs: configs.filter((config) => config.modality === modality),
  })).filter((group) => group.configs.length > 0);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...newModelForm(),
      name: configs.length ? `模型配置 ${configs.length + 1}` : '默认模型',
    });
    setShowKey(false);
    setClearApiKey(false);
    setError('');
    setFeedback(null);
    setEditorOpen(true);
  };

  const openEdit = (config: ModelConfig) => {
    setEditing(config);
    setForm({
      name: config.name,
      modality: config.modality || 'text',
      provider: config.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      apiKey: '',
    });
    setShowKey(false);
    setClearApiKey(false);
    setError('');
    setFeedback(null);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    if (saving || testing) return;
    setEditorOpen(false);
    setEditing(null);
    setForm(null);
    setError('');
    setFeedback(null);
    setShowKey(false);
    setClearApiKey(false);
  };

  const selectProvider = (provider: ProviderKey) => {
    const preset = PROVIDER_PRESETS[provider];
    setForm((current) =>
      current
        ? {
            ...current,
            provider,
            baseUrl: preset.baseUrl,
            model: preset.model || current.model || 'your-model',
          }
        : current,
    );
    setFeedback(null);
    setError('');
  };

  const selectModality = (modality: ModelModality) => {
    setForm((current) => {
      if (!current) return current;
      const starter = current.provider === MODALITY_STARTERS[current.modality].provider &&
        current.baseUrl === MODALITY_STARTERS[current.modality].baseUrl &&
        current.model === MODALITY_STARTERS[current.modality].model;
      return {
        ...current,
        modality,
        ...(starter ? MODALITY_STARTERS[modality] : {}),
      };
    });
    setFeedback(null);
    setError('');
  };

  const validateForm = (): string | null => {
    if (!form) return '模型配置表单不可用。';
    if (!form.name.trim()) return '请给这个模型配置起一个名称，例如「DeepSeek 主力模型」。';
    if (!form.baseUrl.trim()) return '请填写 API Base URL。';
    if (!/^https?:\/\//i.test(form.baseUrl.trim())) return 'API Base URL 需要以 http:// 或 https:// 开头。';
    if (!form.model.trim()) return '请填写这个配置要调用的模型名称。';
    return null;
  };

  const saveModelConfig = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    setError('');
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        modality: form.modality,
        provider: form.provider,
        baseUrl: form.baseUrl.trim().replace(/\/+$/, ''),
        model: form.model.trim(),
      };
      if (form.apiKey.trim()) payload.apiKey = form.apiKey.trim();
      if (editing && clearApiKey) payload.clearApiKey = true;
      const response = editing
        ? await api.updateModelConfig(editing.id, payload)
        : await api.createModelConfig(payload);
      applyState(response);
      toast(editing ? `已保存模型配置「${form.name.trim()}」` : `已添加模型配置「${form.name.trim()}」`);
      setSaving(false);
      setEditorOpen(false);
      setEditing(null);
      setForm(null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '保存模型配置失败，请重试。');
      setSaving(false);
  }
};

const MODALITY_STARTERS: Record<ModelModality, Pick<ModelFormState, 'provider' | 'baseUrl' | 'model'>> = {
  text: {
    provider: 'deepseek',
    baseUrl: PROVIDER_PRESETS.deepseek.baseUrl,
    model: PROVIDER_PRESETS.deepseek.model,
  },
  image: {
    provider: 'openai',
    baseUrl: PROVIDER_PRESETS.openai.baseUrl,
    model: 'gpt-image-1',
  },
  video: {
    provider: 'openai',
    baseUrl: PROVIDER_PRESETS.openai.baseUrl,
    model: 'sora-2',
  },
};

  const testConnection = async () => {
    if (!form || testing || saving) return;
    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }
    setTesting(true);
    setError('');
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        id: editing?.id,
        modality: form.modality,
        provider: form.provider,
        baseUrl: form.baseUrl.trim().replace(/\/+$/, ''),
        model: form.model.trim(),
        apiKey: form.apiKey.trim(),
        clearApiKey,
      };
      const result = await api.testModelConfig(payload);
      setFeedback({
        tone: 'success',
        message: result.demo ? result.message : `${result.message} 延迟 ${result.latency} ms。记得保存配置。`,
      });
    } catch (testError) {
      setFeedback({
        tone: 'error',
        message: testError instanceof Error ? testError.message : '连接测试失败，请稍后重试。',
      });
    } finally {
      setTesting(false);
    }
  };

  const makeDefault = async (config: ModelConfig) => {
    if (defaultingId) return;
    setDefaultingId(config.id);
    try {
      const response = await api.setDefaultModelConfig(config.id);
      applyState(response);
      toast(`已将「${config.name}」设为默认${MODALITY_META[config.modality].label}`);
    } catch (defaultError) {
      toast(defaultError instanceof Error ? defaultError.message : '设为默认失败，请重试。', 'error');
    } finally {
      setDefaultingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const response = await api.deleteModelConfig(deleteTarget.id);
      applyState(response);
      toast(`已删除模型配置「${deleteTarget.name}」`, 'info');
      if (editing?.id === deleteTarget.id) {
        setEditorOpen(false);
        setEditing(null);
        setForm(null);
      }
      setDeleteTarget(null);
    } catch (deleteError) {
      toast(deleteError instanceof Error ? deleteError.message : '删除模型配置失败，请重试。', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const toggleDemoMode = async (checked: boolean) => {
    if (demoSaving) return;
    setDemoSaving(true);
    try {
      const response = await api.updateSettings({ demoMode: checked });
      applyState(response);
      toast(checked ? '已开启演示模式，回复将由本地模板生成' : '已关闭演示模式，对话将使用真实模型配置', 'info');
    } catch (demoError) {
      toast(demoError instanceof Error ? demoError.message : '更新演示模式失败，请重试。', 'error');
    } finally {
      setDemoSaving(false);
    }
  };

  return (
    <>
      <section className="settings-card">
        <header className="settings-card-head">
          <span className="settings-card-icon tone-blue">
            <Sparkles size={19} />
          </span>
          <div>
            <h2>模型服务</h2>
            <p>文本、图片、视频模型分开管理。Bot 默认只使用文本模型；只有在 Bot 配置中手动开启图片 / 视频模型路径后，它才可以使用对应的多模态模型。</p>
          </div>
        </header>

        <div className={cn('demo-mode-row', settings.demoMode && 'is-on')}>
          <span className="demo-mode-icon">
            <Sparkles size={18} />
          </span>
          <div>
            <strong>演示模式</strong>
            <p>仅用于调试流程：开启后回复由本地模板生成，不调用外部接口。生产使用请保持关闭并配置真实模型。</p>
          </div>
          <Switch
            checked={settings.demoMode}
            onChange={(checked) => void toggleDemoMode(checked)}
            label="演示模式"
            disabled={demoSaving}
          />
        </div>

        {configs.length === 0 ? (
          <div className="model-config-empty">
            <span>
              <Sparkles size={22} />
            </span>
            <div>
              <strong>还没有模型配置</strong>
              <p>添加文本模型、图片模型或视频模型，并填写对应的 API Key。</p>
            </div>
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={15} />
              添加模型配置
            </button>
          </div>
        ) : (
          <div className="model-config-groups">
            {configGroups.map(({ modality, configs: groupConfigs }) => {
              const modalityMeta = MODALITY_META[modality];
              const ModalityIcon = modalityMeta.Icon;
              return (
                <div key={modality} className={cn('model-modality-group', 'is-' + modality)}>
                  <div className="model-modality-heading">
                    <span className="model-modality-heading-icon">
                      <ModalityIcon size={15} />
                    </span>
                    <strong>{modalityMeta.label}</strong>
                    <span>{modalityMeta.hint}</span>
                    <em>{modalityMeta.api}</em>
                  </div>
                  <div className="model-config-list">
                    {groupConfigs.map((config) => {
                      const Icon = PROVIDER_ICONS[config.provider] || Sparkles;
                      const tone = PROVIDER_TONES[config.provider] || '#5B8FF9';
                      const isDefault = isDefaultModel(config);
                      const providerLabel = PROVIDER_PRESETS[config.provider]?.label || config.provider;
                      const isSettingDefault = defaultingId === config.id;
                      const configModality = MODALITY_META[config.modality || 'text'];
                      return (
                        <article key={config.id} className={cn('model-config-card', isDefault && 'is-default')}>
                          <span className="model-config-icon" style={{ color: tone, background: tone + '18' }}>
                            <Icon size={20} />
                          </span>
                          <div className="model-config-main">
                            <div className="model-config-title-row">
                              <h3>{config.name}</h3>
                              <span className={cn('model-modality-tag', 'is-' + config.modality)}>
                                {configModality.label}
                              </span>
                              {isDefault && <span className="model-default-badge">默认</span>}
                              <span className="model-provider-tag">{providerLabel}</span>
                            </div>
                            <p className="model-config-model">
                              {MODEL_LABELS[config.model] || config.model}
                              <span>{config.baseUrl}</span>
                            </p>
                            <div className="model-config-meta">
                              <span className={cn('model-key-state', config.hasApiKey ? 'is-ready' : 'is-missing')}>
                                <ShieldCheck size={12} />
                                {config.hasApiKey ? 'API Key 已配置 ••••' + config.apiKeyHint : '尚未配置 API Key'}
                              </span>
                              {isDefault && <span>默认{configModality.label}</span>}
                            </div>
                          </div>
                          <div className="model-config-actions">
                            {!isDefault && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => void makeDefault(config)}
                                disabled={Boolean(defaultingId)}
                              >
                                {isSettingDefault ? <LoaderCircle size={13} className="spin" /> : <Star size={13} />}
                                设为默认{configModality.shortLabel}
                              </button>
                            )}
                            <button type="button" className="btn btn-secondary" onClick={() => openEdit(config)}>
                              <Pencil size={13} />
                              编辑
                            </button>
                            <button
                              type="button"
                              className="icon-btn subtle model-config-delete"
                              onClick={() => setDeleteTarget(config)}
                              aria-label={'删除模型配置 ' + config.name}
                              title="删除模型配置"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="model-config-footer">
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={15} />
            添加模型配置
          </button>
          <Link to="/agents" className="text-link">
            为 Bot 分配模型 →
          </Link>
        </div>

        <div className="tool-info-banner model-config-tip">
          <span className="tool-info-icon">
            <ShieldCheck size={21} />
          </span>
          <div>
            <strong>默认只开文本路径，多模型按 Bot 手动开启</strong>
            <p>
              文本模型用于对话与推理；图片模型和视频模型分别走自己的生成接口。每种类型可以保存一个默认项，方便在 Bot 配置里开启时选用，
              但默认项不会自动下发给 Bot。只有到「团队创建 → 配置」为该 Bot 选中图片 / 视频模型，才会开启对应能力。
              API Key 仅保存在本机数据文件，前端只显示末尾四位。
            </p>
          </div>
        </div>
      </section>

      <Drawer
        open={editorOpen}
        onClose={closeEditor}
        title={editing ? '编辑模型配置' : '添加模型配置'}
        subtitle="按模型类型选择对应接口：文本走 Chat Completions、图片走 Images、视频走 Videos。每种类型可设默认项；Bot 的图片 / 视频路径仍需在 Bot 配置里单独开启。"
        width="lg"
        footer={
          <div className="drawer-footer-row">
            <div>
              {editing && (
                <button
                  type="button"
                  className="btn btn-text-danger"
                  onClick={() => setDeleteTarget(editing)}
                  disabled={saving || testing}
                >
                  <Trash2 size={15} />
                  删除配置
                </button>
              )}
            </div>
            <div className="drawer-footer-actions">
              <button type="button" className="btn btn-secondary" onClick={closeEditor} disabled={saving || testing}>
                取消
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => void testConnection()} disabled={saving || testing}>
                {testing ? <LoaderCircle size={15} className="spin" /> : <Waves size={15} />}
                {testing ? '正在测试…' : '测试连接'}
              </button>
              <button type="submit" form="model-config-form" className="btn btn-primary" disabled={saving || testing}>
                {saving ? <LoaderCircle size={16} className="spin" /> : <Save size={15} />}
                {saving ? '正在保存…' : editing ? '保存配置' : '添加配置'}
              </button>
            </div>
          </div>
        }
      >
        {form && (
          <form id="model-config-form" className="form-stack" onSubmit={saveModelConfig}>
            <div className="field">
              <span className="field-label">
                模型类型 <i>*</i>
                <small>按能力分流到对应 API 接口</small>
              </span>
              <div className="modality-picker" role="group" aria-label="选择模型类型">
                {MODALITY_ORDER.map((modality) => {
                  const meta = MODALITY_META[modality];
                  const Icon = meta.Icon;
                  const active = form.modality === modality;
                  return (
                    <button
                      key={modality}
                      type="button"
                      className={cn('modality-choice', 'is-' + modality, active && 'is-active')}
                      onClick={() => selectModality(modality)}
                      aria-pressed={active}
                    >
                      <span className="modality-choice-icon">
                        <Icon size={18} />
                      </span>
                      <span>
                        <strong>{meta.label}</strong>
                        <small>{meta.hint}</small>
                      </span>
                      <span className="modality-choice-mark">{active && <CircleCheck size={14} />}</span>
                    </button>
                  );
                })}
              </div>
              <span className="field-help">
                当前类型的接口：<code>{MODALITY_META[form.modality].api}</code> ·{' '}
                <code>{MODALITY_META[form.modality].path}</code>
              </span>
            </div>

            <label className="field">
              <span className="field-label">
                配置名称 <i>*</i>
                <small>用于在 Bot 配置里区分模型</small>
              </span>
              <input
                value={form.name}
                onChange={(event) => {
                  setForm({ ...form, name: event.target.value });
                  if (error) setError('');
                }}
                placeholder="例如：DeepSeek 主力模型"
                maxLength={60}
                autoFocus
              />
            </label>

            <div className="field">
              <span className="field-label">服务商</span>
              <div className="provider-picker" role="group" aria-label="选择模型服务商">
                {(Object.keys(PROVIDER_PRESETS) as ProviderKey[]).map((key) => {
                  const preset = PROVIDER_PRESETS[key];
                  const Icon = PROVIDER_ICONS[key];
                  const tone = PROVIDER_TONES[key];
                  const active = form.provider === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={cn('provider-choice', active && 'is-active')}
                      onClick={() => selectProvider(key)}
                      aria-pressed={active}
                    >
                      <span className="provider-choice-icon" style={{ color: tone, background: `${tone}18` }}>
                        <Icon size={20} />
                      </span>
                      <span className="provider-choice-copy">
                        <strong>{preset.label}</strong>
                        <small>
                          {form.modality === 'text'
                            ? preset.description
                            : `使用 ${MODALITY_META[form.modality].api} 接口，请确认该服务商支持此协议`}
                        </small>
                      </span>
                      <span className="provider-radio">{active && <CircleCheck size={12} />}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="form-grid-2">
              <label className="field">
                <span className="field-label">API Base URL</span>
                <input
                  value={form.baseUrl}
                  onChange={(event) => {
                    setForm({ ...form, baseUrl: event.target.value });
                    if (error) setError('');
                  }}
                  placeholder="https://api.deepseek.com"
                  spellCheck={false}
                  autoComplete="off"
                />
                <span className="field-help">
                  兼容 OpenAI {MODALITY_META[form.modality].api} 协议的 Base URL，自动补全
                  {MODALITY_META[form.modality].path}
                </span>
              </label>
              <label className="field">
                <span className="field-label">模型名称</span>
                <input
                  value={form.model}
                  onChange={(event) => {
                    setForm({ ...form, model: event.target.value });
                    if (error) setError('');
                  }}
                  placeholder={MODALITY_META[form.modality].placeholder}
                  spellCheck={false}
                  autoComplete="off"
                />
                <span className="field-help">调用服务商时使用的真实 model id</span>
              </label>
            </div>

            <label className="field">
              <span className="field-label">
                API Key
                {editing?.hasApiKey && !clearApiKey && (
                  <span className="saved-key-hint">
                    <ShieldCheck size={13} />
                    已保存 ••••{editing.apiKeyHint}
                  </span>
                )}
                {clearApiKey && <span className="clearing-key-hint">保存后将清除已保存的密钥</span>}
              </span>
              <span className="secret-input-wrap">
                <KeyRound size={15} />
                <input
                  type={showKey ? 'text' : 'password'}
                  value={form.apiKey}
                  onChange={(event) => {
                    setForm({ ...form, apiKey: event.target.value });
                    if (event.target.value) setClearApiKey(false);
                    if (error) setError('');
                  }}
                  placeholder={
                    editing?.hasApiKey ? `留空则保留已保存的密钥（••••${editing.apiKeyHint}）` : 'sk-…'
                  }
                  autoComplete="new-password"
                  spellCheck={false}
                  disabled={clearApiKey}
                />
                <button
                  type="button"
                  className="secret-eye-btn"
                  onClick={() => setShowKey((value) => !value)}
                  aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                  disabled={clearApiKey}
                >
                  {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
              <span className="field-help">
                密钥只保存在本机数据文件中，前端仅显示末尾四位。
                {editing?.hasApiKey && !clearApiKey && !form.apiKey && (
                  <>
                    {' '}
                    <button
                      type="button"
                      className="inline-danger-link"
                      onClick={() => {
                        setClearApiKey(true);
                        setForm({ ...form, apiKey: '' });
                        setFeedback(null);
                        if (error) setError('');
                      }}
                    >
                      移除已保存的密钥
                    </button>
                  </>
                )}
              </span>
            </label>

            <p className="model-test-note">
              连接测试：文本模型发送一次最短对话；图片模型发起一次最小图片生成；视频模型只查询模型列表，
              不发起实际视频生成。
            </p>

            {feedback && (
              <div className={cn('connection-feedback', `is-${feedback.tone}`)} role="status">
                {feedback.tone === 'success' ? <CircleCheck size={17} /> : <CircleAlert size={17} />}
                <span>{feedback.message}</span>
              </div>
            )}
            {error && <div className="form-error-banner">{error}</div>}
          </form>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除这个模型配置？"
        description={`删除「${deleteTarget?.name || ''}」后，使用它的 Bot 将改为跟随该类型的默认模型；这个操作不会删除 Bot。`}
        confirmLabel={deleting ? '正在删除…' : '删除模型配置'}
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </>
  );
}
