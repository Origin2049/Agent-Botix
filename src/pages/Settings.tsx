import {
  useEffect,
  useState,
  type FormEvent,
} from 'react';
import {
  Bot,
  Check,
  CircleAlert,
  CircleCheck,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  PlugZap,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  Waves,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api } from '../api';
import { ModelConfigManager } from '../components/ModelConfigManager';
import { ConfirmDialog } from '../components/Overlays';
import { PageHeader } from '../components/PageHeader';
import { Switch } from '../components/Switch';
import { useApp } from '../state';
import { useToast } from '../toast';
import {
  MODEL_LABELS,
  PROVIDER_PRESETS,
  type Settings,
} from '../types';
import {
  cn,
  downloadTextFile,
  formatNumber,
  localDateKey,
} from '../utils';

type ProviderKey = Settings['provider'];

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

interface ServiceFormState {
  provider: ProviderKey;
  baseUrl: string;
  model: string;
  demoMode: boolean;
  apiKey: string;
}

function serviceFormFromSettings(settings: Settings): ServiceFormState {
  return {
    provider: settings.provider,
    baseUrl: settings.baseUrl,
    model: settings.model,
    demoMode: settings.demoMode,
    apiKey: '',
  };
}

type Feedback = { tone: 'success' | 'error' | 'info'; message: string } | null;

export function SettingsPage() {
  const { state, applyState } = useApp();
  const { toast } = useToast();

  if (!state) return null;
  const { settings, agents, tasks, documents, logs } = state;

  return (
    <SettingsInner
      state={state}
      applyState={applyState}
      toast={toast}
    />
  );
}

function SettingsInner({
  state,
  applyState,
  toast,
}: {
  state: NonNullable<ReturnType<typeof useApp>['state']>;
  applyState: ReturnType<typeof useApp>['applyState'];
  toast: ReturnType<typeof useToast>['toast'];
}) {
  const { settings, agents, tasks, documents, logs } = state;

  const [workspaceForm, setWorkspaceForm] = useState({
    workspaceName: settings.workspaceName,
    ownerName: settings.ownerName,
    workspaceTagline: settings.workspaceTagline,
  });
  const [workspaceSaving, setWorkspaceSaving] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');

  const [serviceForm, setServiceForm] = useState<ServiceFormState>(() => serviceFormFromSettings(settings));
  const [clearApiKey, setClearApiKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [serviceSaving, setServiceSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [serviceError, setServiceError] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const syncFromSettings = (next: Settings) => {
    setWorkspaceForm({
      workspaceName: next.workspaceName,
      ownerName: next.ownerName,
      workspaceTagline: next.workspaceTagline,
    });
    setServiceForm(serviceFormFromSettings(next));
    setClearApiKey(false);
    setServiceError('');
  };

  const saveWorkspace = async (event: FormEvent) => {
    event.preventDefault();
    if (workspaceSaving) return;
    const name = workspaceForm.workspaceName.trim();
    const owner = workspaceForm.ownerName.trim();
    if (!name) {
      setWorkspaceError('工作区名称不能为空。');
      return;
    }
    if (!owner) {
      setWorkspaceError('请填写管理员称呼。');
      return;
    }
    setWorkspaceSaving(true);
    setWorkspaceError('');
    try {
      const response = await api.updateSettings({
        workspaceName: name,
        ownerName: owner,
        workspaceTagline: workspaceForm.workspaceTagline.trim(),
      });
      applyState(response);
      setWorkspaceForm({
        workspaceName: response.settings.workspaceName,
        ownerName: response.settings.ownerName,
        workspaceTagline: response.settings.workspaceTagline,
      });
      toast('工作区信息已保存');
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : '保存失败，请稍后重试。');
    } finally {
      setWorkspaceSaving(false);
    }
  };

  const selectProvider = (provider: ProviderKey) => {
    const preset = PROVIDER_PRESETS[provider];
    setServiceForm((current) => ({
      ...current,
      provider,
      baseUrl: preset.baseUrl,
      model: preset.model || current.model || 'your-model',
    }));
    setFeedback(null);
    setServiceError('');
  };

  const keyAvailableAfterSave = Boolean(
    serviceForm.apiKey.trim() || (settings.hasApiKey && !clearApiKey),
  );

  const validateService = (): string | null => {
    if (!serviceForm.baseUrl.trim()) return '请填写模型服务的 API 地址。';
    if (!/^https?:\/\//i.test(serviceForm.baseUrl.trim())) return 'API 地址需要以 http:// 或 https:// 开头。';
    if (!serviceForm.model.trim()) return '请填写默认模型名称。';
    if (!serviceForm.demoMode && !keyAvailableAfterSave) {
      return '关闭演示模式前需要填写 API Key，或者保持演示模式。';
    }
    return null;
  };

  const saveService = async (event: FormEvent) => {
    event.preventDefault();
    if (serviceSaving) return;
    const error = validateService();
    if (error) {
      setServiceError(error);
      return;
    }
    setServiceSaving(true);
    setServiceError('');
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        provider: serviceForm.provider,
        baseUrl: serviceForm.baseUrl.trim().replace(/\/+$/, ''),
        model: serviceForm.model.trim(),
        demoMode: serviceForm.demoMode,
        clearApiKey,
      };
      if (serviceForm.apiKey.trim()) payload.apiKey = serviceForm.apiKey.trim();
      const response = await api.updateSettings(payload);
      applyState(response);
      setServiceForm(serviceFormFromSettings(response.settings));
      setClearApiKey(false);
      setServiceError('');
      setFeedback(null);
      toast(
        serviceForm.demoMode
          ? '模型配置已保存，当前使用演示模式'
          : '模型配置已保存，下一次对话会调用真实模型',
      );
    } catch (error) {
      setServiceError(error instanceof Error ? error.message : '保存失败，请稍后重试。');
    } finally {
      setServiceSaving(false);
    }
  };

  const testConnection = async () => {
    if (testing || serviceSaving) return;
    if (!serviceForm.demoMode && !keyAvailableAfterSave) {
      setFeedback({ tone: 'error', message: '请先填写 API Key，或者开启演示模式。' });
      return;
    }
    if (serviceForm.baseUrl.trim() && !/^https?:\/\//i.test(serviceForm.baseUrl.trim())) {
      setFeedback({ tone: 'error', message: 'API 地址需要以 http:// 或 https:// 开头。' });
      return;
    }
    setTesting(true);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        provider: serviceForm.provider,
        baseUrl: serviceForm.baseUrl.trim().replace(/\/+$/, ''),
        model: serviceForm.model.trim(),
        demoMode: serviceForm.demoMode,
        clearApiKey,
      };
      if (serviceForm.apiKey.trim()) payload.apiKey = serviceForm.apiKey.trim();
      const result = await api.testSettings(payload);
      setFeedback({
        tone: 'success',
        message: result.demo
          ? result.message
          : `${result.message} 延迟 ${result.latency} ms${serviceForm.demoMode ? '' : '。记得保存配置。'}`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message: error instanceof Error ? error.message : '连接测试失败，请稍后重试。',
      });
    } finally {
      setTesting(false);
    }
  };

  const resetDemoData = async () => {
    if (resetting) return;
    setResetting(true);
    try {
      const response = await api.reset();
      applyState(response);
      syncFromSettings(response.settings);
      setFeedback(null);
      setResetOpen(false);
      toast('工作区已清空为生产初始状态，模型服务配置保持不变');
    } catch (error) {
      toast(error instanceof Error ? error.message : '重置失败，请稍后重试。', 'error');
    } finally {
      setResetting(false);
    }
  };

  const exportWorkspace = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      application: 'Agent Bot Workbench',
      version: '1.10.0',
      state,
    };
    downloadTextFile(`agent-bot-workspace-${localDateKey()}.json`, JSON.stringify(payload, null, 2));
    toast('工作区数据已导出为 JSON 文件');
  };

  const totalTokens = agents.reduce((sum, agent) => sum + (agent.stats?.tokens || 0), 0);
  const usingDemo = settings.demoMode;
  const textModelConfigs = settings.modelConfigs.filter((config) => (config.modality || 'text') === 'text');
  const defaultModelConfig =
    textModelConfigs.find(
      (config) => config.id === (settings.defaultModelConfigIds?.text || settings.defaultModelConfigId),
    ) ||
    textModelConfigs[0] ||
    null;
  const activeProviderKey = defaultModelConfig?.provider || settings.provider;
  const modelServiceReady = Boolean(defaultModelConfig?.hasApiKey) && !settings.demoMode;
  const ActiveProviderIcon = PROVIDER_ICONS[activeProviderKey];
  const activeProvider = PROVIDER_PRESETS[activeProviderKey];
  const workspaceDirty =
    workspaceForm.workspaceName !== settings.workspaceName ||
    workspaceForm.ownerName !== settings.ownerName ||
    workspaceForm.workspaceTagline !== settings.workspaceTagline;

  return (
    <div className="page settings-page">
      <PageHeader
        eyebrow="WORKSPACE SETTINGS"
        title="设置"
        subtitle="管理你的工作区、模型服务与本地数据。所有偏好都会保存在这台电脑上。"
      />

      <div className="settings-layout">
        <div className="settings-main">
          <section className="settings-card">
            <header className="settings-card-head">
              <span className="settings-card-icon tone-lime">
                <UserRound size={19} />
              </span>
              <div>
                <h2>工作区信息</h2>
                <p>这些信息会出现在侧边栏与欢迎语中，只对当前工作区生效。</p>
              </div>
            </header>
            <form className="form-stack" onSubmit={saveWorkspace}>
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">工作区名称</span>
                  <input
                    value={workspaceForm.workspaceName}
                    onChange={(event) => {
                      setWorkspaceForm({ ...workspaceForm, workspaceName: event.target.value });
                      if (workspaceError) setWorkspaceError('');
                    }}
                    placeholder="例如：山岚工作室"
                    maxLength={30}
                  />
                </label>
                <label className="field">
                  <span className="field-label">管理员称呼</span>
                  <input
                    value={workspaceForm.ownerName}
                    onChange={(event) => {
                      setWorkspaceForm({ ...workspaceForm, ownerName: event.target.value });
                      if (workspaceError) setWorkspaceError('');
                    }}
                    placeholder="例如：林澈"
                    maxLength={20}
                  />
                </label>
              </div>
              <label className="field">
                <span className="field-label">团队信条 <small>一句话描述你希望工作台带来的改变</small></span>
                <input
                  value={workspaceForm.workspaceTagline}
                  onChange={(event) => setWorkspaceForm({ ...workspaceForm, workspaceTagline: event.target.value })}
                  placeholder="让好想法，有一支 AI 小队去实现。"
                  maxLength={80}
                />
              </label>
              {workspaceError && <div className="form-error-banner">{workspaceError}</div>}
              <div className="settings-form-foot">
                <span className={cn('unsaved-hint', !workspaceDirty && 'is-clean')}>
                  {workspaceDirty ? '有未保存的修改' : '所有更改已保存'}
                </span>
                <button type="submit" className="btn btn-primary" disabled={workspaceSaving || !workspaceDirty}>
                  {workspaceSaving ? <LoaderCircle size={16} className="spin" /> : <Save size={15} />}
                  {workspaceSaving ? '正在保存…' : '保存工作区'}
                </button>
              </div>
            </form>
          </section>

          <ModelConfigManager />

          <section className="settings-card">
            <header className="settings-card-head">
              <span className="settings-card-icon tone-amber">
                <RotateCcw size={19} />
              </span>
              <div>
                <h2>本地数据</h2>
                <p>工作区数据保存在本机的 JSON 文件中。你可以导出备份，或清空数据后从空白生产工作区重新开始。</p>
              </div>
            </header>
            <div className="data-actions-row">
              <div className="data-action-card">
                <span className="data-action-icon">
                  <Download size={19} />
                </span>
                <div>
                  <strong>导出工作区数据</strong>
                  <p>包含智能体、任务、对话、知识文档和运行日志，不会包含模型密钥。</p>
                </div>
                <button type="button" className="btn btn-secondary" onClick={exportWorkspace}>
                  <Download size={15} />
                  导出 JSON
                </button>
              </div>
              <div className="data-action-card is-danger">
                <span className="data-action-icon">
                  <Trash2 size={19} />
                </span>
                <div>
                  <strong>清空工作区数据</strong>
                  <p>清空 Bot、任务、知识文档、对话、协作组、产物空间与日志，从空白生产工作区重新开始。总经理会重置，模型配置会保留。</p>
                </div>
                <button type="button" className="btn btn-danger-outline" onClick={() => setResetOpen(true)}>
                  <RotateCcw size={15} />
                  重置工作区
                </button>
              </div>
            </div>
          </section>

          <div className="settings-version-row">
            <span>Agent Bot Workbench</span>
            <span>v1.10.0</span>
            <span>本地优先 · 数据由你掌控</span>
          </div>
        </div>

        <aside className="settings-side">
          <div className="settings-active-card">
            <span className="eyebrow">ACTIVE SETUP</span>
            <div className="active-provider-head">
              <span
                className="active-provider-icon"
                style={{ color: activeProvider ? activeProvider.label === 'DeepSeek' ? '#9AC5FF' : '#B9DBA0' : '#fff' }}
              >
                <ActiveProviderIcon size={26} />
              </span>
              <span className={cn('service-state-chip', modelServiceReady ? 'is-live' : 'is-demo')}>
                <i />
                {usingDemo ? '演示模式' : modelServiceReady ? '模型服务已接入' : '等待配置 API Key'}
              </span>
            </div>
            <h3>{activeProvider?.label || '模型服务'}</h3>
            <p className="active-model-name">
              {defaultModelConfig?.name || MODEL_LABELS[settings.model] || settings.model}
            </p>
            <p className="active-provider-desc">
              {usingDemo
                ? '回复由本地模板生成，适合先体验工作流。'
                : modelServiceReady
                  ? `${settings.modelConfigs.length} 个模型配置，文本 / 图片 / 视频分开管理；新 Bot 的对话默认使用这里的文本模型。`
                  : '为默认文本模型填写 API Key 并保存后，新 Bot 才会开始真实对话。'}
            </p>
            <div className="active-detail-list">
              <div>
                <span>工作区</span>
                <strong>{settings.workspaceName}</strong>
              </div>
              <div>
                <span>默认文本模型</span>
                <strong>
                  {defaultModelConfig?.hasApiKey
                    ? `已配置 ••••${defaultModelConfig.apiKeyHint}`
                    : '未配置 API Key'}
                </strong>
              </div>
              <div>
                <span>模型配置</span>
                <strong>{settings.modelConfigs.length} 个</strong>
              </div>
              <div>
                <span>智能体</span>
                <strong>{agents.length} 位</strong>
              </div>
              <div>
                <span>累计 Token</span>
                <strong>{formatNumber(totalTokens)}</strong>
              </div>
            </div>
          </div>

          <div className="settings-safety-card">
            <div className="safety-title">
              <ShieldCheck size={18} />
              <strong>数据与隐私</strong>
            </div>
            <ul>
              <li>工作区数据保存在本机，不依赖云端账户。</li>
              <li>演示模式完全离线，不会发送任何外部请求。</li>
              <li>接入真实模型时，只有对话上下文与已启用的知识会发送给所配置的服务商。</li>
              <li>API Key 不会出现在导出的工作区数据中。</li>
            </ul>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={resetOpen}
        title="清空工作区数据？"
        description="当前工作区中的 Bot、任务、对话、知识文档、协作组、产物空间与运行日志都会被清空，只保留总经理和模型服务配置，并回到空白生产工作区。此操作无法撤销，建议先导出备份。"
        confirmLabel={resetting ? '正在清空…' : '清空工作区'}
        loading={resetting}
        onConfirm={() => void resetDemoData()}
        onClose={() => {
          if (!resetting) setResetOpen(false);
        }}
      />
    </div>
  );
}
