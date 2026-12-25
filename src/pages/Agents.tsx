import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  FileText,
  LoaderCircle,
  MessageSquarePlus,
  Plus,
  Puzzle,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { AgentAvatar } from '../components/AgentAvatar';
import { EmptyState } from '../components/EmptyState';
import { ConfirmDialog, Drawer } from '../components/Overlays';
import { PageHeader } from '../components/PageHeader';
import { Switch } from '../components/Switch';
import { TeamCollaborationPanel } from '../components/TeamCollaboration';
import { useStartChat } from '../hooks';
import { AGENT_COLORS, agentIconOptions, getToolIcon } from '../icons';
import { useApp } from '../state';
import { useToast } from '../toast';
import {
  MODEL_LABELS,
  type Agent,
  type AgentStatus,
  type KnowledgeScope,
  type ToolItem,
} from '../types';
import { cn } from '../utils';
import {
  knowledgeQueryTerms,
  searchKnowledgeDocuments,
  splitKnowledgeHighlight,
} from '../knowledgeSearch';

interface AgentFormState {
  name: string;
  role: string;
  description: string;
  systemPrompt: string;
  modelConfigId: string;
  imageModelConfigId: string;
  videoModelConfigId: string;
  color: string;
  icon: string;
  tools: string[];
  plugins: string[];
  knowledgeIds: string[];
  knowledgeScope: KnowledgeScope;
  temperature: number;
}

const DEFAULT_PROMPT =
  '你是一位专业、可靠的团队搭档。先理解用户的目标与上下文，再给出清晰、可执行的回答。回答时先给结论，再说明依据与下一步；不确定时明确说明，不编造事实。';

function createBlankForm(agentCount: number): AgentFormState {
  return {
    name: '',
    role: '',
    description: '',
    systemPrompt: '',
    modelConfigId: '',
    imageModelConfigId: '',
    videoModelConfigId: '',
    color: AGENT_COLORS[agentCount % AGENT_COLORS.length],
    icon: 'sparkles',
    tools: [],
    plugins: [],
    knowledgeIds: [],
    knowledgeScope: 'selected',
    temperature: 0.6,
  };
}

function formFromAgent(agent: Agent): AgentFormState {
  return {
    name: agent.name,
    role: agent.role,
    description: agent.description,
    systemPrompt: agent.systemPrompt,
    modelConfigId: agent.modelConfigId || '',
    imageModelConfigId: agent.imageModelConfigId || '',
    videoModelConfigId: agent.videoModelConfigId || '',
    color: agent.color,
    icon: agent.icon,
    tools: [...agent.tools],
    plugins: [...(agent.plugins || [])],
    knowledgeIds: [...(agent.knowledgeIds || [])],
    knowledgeScope: agent.knowledgeScope === 'all' ? 'all' : 'selected',
    temperature: agent.temperature,
  };
}

export function AgentsPage() {
  const { state, applyState, refresh } = useApp();
  const { toast } = useToast();
  const { startChat, creatingAgentId } = useStartChat();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | AgentStatus>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Agent | null>(null);
  const [form, setForm] = useState<AgentFormState | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Agent | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [knowledgeQuery, setKnowledgeQuery] = useState('');
  const [knowledgeOnlyEnabled, setKnowledgeOnlyEnabled] = useState(false);

  if (!state) return null;
  const { agents, tools, settings, managedPlugins, documents } = state;

  const openCreate = () => {
    setEditing(null);
    setForm(createBlankForm(agents.length));
    setFormError('');
    setKnowledgeQuery('');
    setKnowledgeOnlyEnabled(false);
    setDrawerOpen(true);
  };

  const openEdit = (agent: Agent) => {
    setEditing(agent);
    setForm(formFromAgent(agent));
    setFormError('');
    setKnowledgeQuery('');
    setKnowledgeOnlyEnabled(false);
    setDrawerOpen(true);
  };

  useEffect(() => {
    if (!state) return;
    const wantsNew = searchParams.get('new') === '1';
    const editId = searchParams.get('edit');
    if (!wantsNew && !editId) return;
    if (wantsNew) {
      openCreate();
    } else if (editId) {
      const target = state.agents.find((agent) => agent.id === editId);
      if (target) openEdit(target);
      else toast('这个智能体可能已被删除。', 'info');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    next.delete('edit');
    setSearchParams(next, { replace: true });
    // openCreate/openEdit intentionally use the latest snapshot for this navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, state?.agents]);

  const closeDrawer = () => {
    if (saving) return;
    setDrawerOpen(false);
    setEditing(null);
    setForm(null);
    setFormError('');
    setKnowledgeQuery('');
    setKnowledgeOnlyEnabled(false);
  };

  const visibleAgents = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return agents.filter((agent) => {
      if (filter !== 'all' && agent.status !== filter) return false;
      if (!needle) return true;
      const modelConfigName = settings.modelConfigs.find((config) => config.id === agent.modelConfigId)?.name || '';
      return `${agent.name} ${agent.role} ${agent.description} ${agent.model} ${modelConfigName}`
        .toLowerCase()
        .includes(needle);
    });
  }, [agents, filter, query, settings.modelConfigs]);

  const enabledKnowledgeCount = documents.filter((document) => document.enabled).length;
  const knowledgeTerms = useMemo(() => knowledgeQueryTerms(knowledgeQuery), [knowledgeQuery]);
  const knowledgeSearchPool = useMemo(
    () => (knowledgeOnlyEnabled ? documents.filter((document) => document.enabled) : documents),
    [documents, knowledgeOnlyEnabled],
  );
  const knowledgeResults = useMemo(
    () =>
      form?.knowledgeScope === 'all'
        ? []
        : searchKnowledgeDocuments(knowledgeSearchPool, knowledgeQuery),
    [form?.knowledgeScope, knowledgeQuery, knowledgeSearchPool],
  );
  const visibleKnowledgeResults = knowledgeResults.slice(0, 80);

  const counts = {
    all: agents.length,
    online: agents.filter((agent) => agent.status === 'online').length,
    paused: agents.filter((agent) => agent.status === 'paused').length,
  };

  const toggleStatus = async (agent: Agent, nextOnline: boolean) => {
    if (togglingId) return;
    setTogglingId(agent.id);
    try {
      const response = await api.updateAgent(agent.id, { status: nextOnline ? 'online' : 'paused' });
      applyState(response);
      toast(nextOnline ? `「${agent.name}」已恢复在线` : `「${agent.name}」已暂停`, nextOnline ? 'success' : 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : '状态更新失败，请重试。', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const saveAgent = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    const name = form.name.trim();
    const role = form.role.trim();
    if (!name) {
      setFormError('请先给这位搭档起一个名字。');
      return;
    }
    if (!role) {
      setFormError('请填写它的角色，例如「内容策划」。');
      return;
    }
    if (editing?.kind !== 'assistant') {
      if (!form.systemPrompt.trim()) {
        setFormError('硬性配置未完成：请填写「角色设定」中的 System Prompt。');
        return;
      }
      if (form.tools.length + form.plugins.length === 0) {
        setFormError('硬性配置未完成：请在「工具箱配置」中至少选择一个 Skill 或插件。');
        return;
      }
      if (form.knowledgeScope === 'all' && !documents.some((document) => document.enabled)) {
        setFormError('硬性配置未完成：知识库中没有已启用的文档，请先启用至少一篇，或改为「精准选择」。');
        return;
      }
      if (form.knowledgeScope !== 'all' && form.knowledgeIds.length === 0) {
        setFormError('硬性配置未完成：请在「知识库配置」中至少选择一篇知识文档，或改为「通读全部知识库」。');
        return;
      }
    }
    setSaving(true);
    setFormError('');
    try {
      const payload: Record<string, unknown> = {
        name,
        role,
        description: form.description.trim(),
        systemPrompt: form.systemPrompt.trim() || DEFAULT_PROMPT,
        modelConfigId: form.modelConfigId,
        imageModelConfigId: form.imageModelConfigId,
        videoModelConfigId: form.videoModelConfigId,
        color: form.color,
        icon: form.icon,
        tools: form.tools,
        plugins: form.plugins,
        knowledgeIds: form.knowledgeIds,
        knowledgeScope: form.knowledgeScope,
        temperature: form.temperature,
      };
      const response = editing
        ? await api.updateAgent(editing.id, payload)
        : await api.createAgent(payload);
      applyState(response);
      toast(editing ? `「${name}」的配置已保存` : `智能体「${name}」已创建，可以开始对话了`);
      setSaving(false);
      setDrawerOpen(false);
      setEditing(null);
      setForm(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '保存失败，请稍后重试。');
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const response = await api.deleteAgent(deleteTarget.id);
      applyState(response);
      toast(`已删除智能体「${deleteTarget.name}」`, 'info');
      setDeleteTarget(null);
      setDrawerOpen(false);
      setEditing(null);
      setForm(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : '删除失败，请重试。', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const updateForm = <K extends keyof AgentFormState>(key: K, value: AgentFormState[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    if (formError) setFormError('');
  };

  const textModelConfigs = settings.modelConfigs.filter((config) => (config.modality || 'text') === 'text');
  const imageModelConfigs = settings.modelConfigs.filter((config) => config.modality === 'image');
  const videoModelConfigs = settings.modelConfigs.filter((config) => config.modality === 'video');
  const defaultModelConfig =
    textModelConfigs.find(
      (config) => config.id === (settings.defaultModelConfigIds?.text || settings.defaultModelConfigId),
    ) ||
    textModelConfigs[0] ||
    null;
  return (
    <div className="page agents-page">
      <PageHeader
        eyebrow="TEAM BUILDER"
        title="团队创建"
        subtitle="为每个 Bot 完成角色设定、工具箱配置与知识库配置，组建能真正进入生产的 AI 团队。"
      >
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={17} />
          添加 Bot 成员
        </button>
      </PageHeader>

      <TeamCollaborationPanel />

      <div className="agent-toolbar">
        <div className="filter-tabs" role="tablist" aria-label="按状态筛选">
          {(
            [
              ['all', '全部', counts.all],
              ['online', '在线', counts.online],
              ['paused', '已暂停', counts.paused],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              className={filter === key ? 'is-active' : ''}
              onClick={() => setFilter(key)}
            >
              {label}
              <span>{count}</span>
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索名称、角色或模型…"
            aria-label="搜索智能体"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
              <X size={14} />
            </button>
          )}
        </label>
      </div>

      {visibleAgents.length === 0 && agents.length > 0 ? (
        <div className="card">
          <EmptyState
            icon={Search}
            title="没有找到匹配的智能体"
            description="试试更换关键词，或者暂时切回「全部」看看。"
            action={
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
              >
                清除筛选
              </button>
            }
          />
        </div>
      ) : agents.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Bot}
            title="还没有智能体"
            description="创建第一位 AI 搭档，为它配置角色设定、工具箱与知识库。"
            action={
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Plus size={16} />
                创建第一个智能体
              </button>
            }
          />
        </div>
      ) : (
        <div className="agent-grid">
          {visibleAgents.map((agent) => {
            const modelConfig = settings.modelConfigs.find((config) => config.id === agent.modelConfigId);
            const activeTools = agent.tools
              .map((id) => tools.find((tool) => tool.id === id))
              .filter((tool): tool is ToolItem => Boolean(tool && tool.enabled));
            return (
              <article
                key={agent.id}
                className={cn('agent-card', agent.status === 'paused' && 'is-paused')}
                style={{ '--agent-color': agent.color } as React.CSSProperties}
              >
                <div className="agent-card-glow" aria-hidden="true" />
                <div className="agent-card-top">
                  <AgentAvatar agent={agent} size="xl" />
                  <div className="agent-card-id">
                    <div className="agent-name-row">
                      <h3>{agent.name}</h3>
                      {agent.kind === 'assistant' && <span className="assistant-badge">系统 Bot</span>}
                      <span className={cn('status-pill', agent.status === 'online' ? 'is-online' : 'is-paused')}>
                        <i />
                        {agent.status === 'online' ? '在线' : '已暂停'}
                      </span>
                    </div>
                    <p className="agent-role">{agent.role}</p>
                  </div>
                  <Switch
                    checked={agent.status === 'online'}
                    onChange={(checked) => void toggleStatus(agent, checked)}
                    label={`${agent.name} 在线状态`}
                    disabled={togglingId === agent.id}
                  />
                </div>

                <p className="agent-description">{agent.description}</p>

                <div className="agent-model-line">
                  <span className="model-pill">
                    <Sparkles size={13} />
                    {MODEL_LABELS[agent.model] || agent.model}
                  </span>
                  <span className="temperature-note">
                    {modelConfig ? `对话模型 · ${modelConfig.name}` : '默认文本模型'} · 温度 {agent.temperature.toFixed(2)}
                  </span>
                </div>

                <div className="agent-tool-chips">
                  {activeTools.length > 0 ? (
                    activeTools.slice(0, 3).map((tool) => {
                      const ToolIcon = getToolIcon(tool.icon);
                      return (
                        <span key={tool.id} className="tool-chip">
                          <ToolIcon size={13} />
                          {tool.name}
                        </span>
                      );
                    })
                  ) : (
                    <span className="tool-chip is-muted">暂无启用 Skill</span>
                  )}
                  {activeTools.length > 3 && <span className="tool-chip is-more">+{activeTools.length - 3}</span>}
                  {activeTools.length < agent.tools.length && (
                    <span className="tool-chip is-muted" title="有 Skill 已被全局停用">
                      {agent.tools.length - activeTools.length} 项已停用
                    </span>
                  )}
                </div>

                <div className="agent-stats-row">
                  <div>
                    <strong>{agent.stats.conversations}</strong>
                    <span>累计对话</span>
                  </div>
                  <div>
                    <strong>{agent.stats.successRate}%</strong>
                    <span>成功率</span>
                  </div>
                  <div>
                    <strong>{agent.stats.avgResponse}s</strong>
                    <span>平均响应</span>
                  </div>
                </div>

                <div className="agent-card-foot">
                  <button
                    type="button"
                    className="btn btn-primary btn-grow"
                    disabled={agent.status !== 'online' || creatingAgentId === agent.id}
                    title={agent.status !== 'online' ? '智能体已暂停，恢复在线后即可对话' : undefined}
                    onClick={() => void startChat(agent.id)}
                  >
                    {creatingAgentId === agent.id ? (
                      <LoaderCircle size={16} className="spin" />
                    ) : (
                      <MessageSquarePlus size={16} />
                    )}
                    {agent.status === 'online' ? '发起对话' : '已暂停'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => openEdit(agent)}
                    aria-label={`配置 ${agent.name}`}
                  >
                    <Settings2 size={16} />
                    配置
                  </button>
                </div>
              </article>
            );
          })}

          {filter === 'all' && !query.trim() && (
            <button type="button" className="agent-add-card" onClick={openCreate}>
              <span className="agent-add-icon">
                <Plus size={24} />
              </span>
              <strong>创建新智能体</strong>
              <span>给团队再添一位专属搭档</span>
            </button>
          )}
        </div>
      )}

      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        title={editing ? '编辑智能体' : '创建智能体'}
        subtitle="角色设定、工具箱配置、知识库配置为硬性必填项；完成这三项后，Bot 才能开始工作。"
        width="lg"
        footer={
          <div className="drawer-footer-row">
            <div>
              {editing && editing.kind !== 'assistant' && (
                <button
                  type="button"
                  className="btn btn-text-danger"
                  onClick={() => setDeleteTarget(editing)}
                  disabled={saving}
                >
                  <Trash2 size={15} />
                  删除智能体
                </button>
              )}
            </div>
            <div className="drawer-footer-actions">
              <button type="button" className="btn btn-secondary" onClick={closeDrawer} disabled={saving}>
                取消
              </button>
              <button type="submit" form="agent-form" className="btn btn-primary" disabled={saving || !form}>
                {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
                {saving ? '正在保存…' : editing ? '保存修改' : '创建智能体'}
              </button>
            </div>
          </div>
        }
      >
        {form && (
          <form id="agent-form" className="form-stack" onSubmit={saveAgent}>
            <div className="agent-form-preview" style={{ '--agent-color': form.color } as React.CSSProperties}>
              <AgentAvatar color={form.color} icon={form.icon} name={form.name || '新智能体'} size="xl" />
              <div>
                <span className="form-preview-kicker">智能体预览</span>
                <h3>{form.name.trim() || '未命名搭档'}</h3>
                <p>{form.role.trim() || '为它设定一个清晰的角色'}</p>
              </div>
              <span className="preview-online-dot">
                <i />
                {editing
                  ? editing.status === 'online'
                    ? '当前在线'
                    : '当前已暂停'
                  : '创建后在线'}
              </span>
            </div>

            <div className="form-section">
              <div className="form-section-title">
                <span>01</span>
                基本信息
              </div>
              <label className="field">
                <span className="field-label">名称 <i>*</i></span>
                <input
                  value={form.name}
                  onChange={(event) => updateForm('name', event.target.value)}
                  placeholder="例如：小满"
                  maxLength={40}
                  autoFocus
                />
              </label>
              <label className="field">
                <span className="field-label">一句话介绍</span>
                <input
                  value={form.description}
                  onChange={(event) => updateForm('description', event.target.value)}
                  placeholder="用一句话描述它最擅长帮团队解决什么"
                  maxLength={240}
                />
              </label>
              <div className="field">
                <span className="field-label">头像标识</span>
                <div className="icon-picker" role="group" aria-label="选择头像图标">
                  {agentIconOptions.map((option) => {
                    const previewAgent = { name: '', color: form.color, icon: option.id };
                    return (
                      <button
                        key={option.id}
                        type="button"
                        className={cn('icon-choice', form.icon === option.id && 'is-active')}
                        onClick={() => updateForm('icon', option.id)}
                        title={option.label}
                        aria-label={`${option.label}图标`}
                        aria-pressed={form.icon === option.id}
                      >
                        <AgentAvatar agent={previewAgent as Pick<Agent, 'name' | 'color' | 'icon'>} size="md" />
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="field">
                <span className="field-label">主题色</span>
                <div className="color-picker" role="group" aria-label="选择主题色">
                  {AGENT_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={cn('color-choice', form.color === color && 'is-active')}
                      style={{ background: color }}
                      onClick={() => updateForm('color', color)}
                      aria-label={`主题色 ${color}`}
                      aria-pressed={form.color === color}
                    >
                      {form.color === color && <Check size={14} />}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="form-section">
              <div className="form-section-title">
                <span>02</span>
                角色设定
                <em className="required-badge">必填</em>
              </div>
              <label className="field">
                <span className="field-label">
                  角色 <i>*</i>
                  <small>这个 Bot 的岗位与职责</small>
                </span>
                <input
                  value={form.role}
                  onChange={(event) => updateForm('role', event.target.value)}
                  placeholder="例如：用户研究负责人"
                  maxLength={40}
                />
              </label>
              <label className="field">
                <span className="field-label">
                  System Prompt <i>*</i>
                  <small>定义角色视角、语气、输出结构与边界</small>
                </span>
                <textarea
                  value={form.systemPrompt}
                  onChange={(event) => updateForm('systemPrompt', event.target.value)}
                  placeholder={DEFAULT_PROMPT}
                  rows={6}
                />
              </label>
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">
                    对话模型
                    <small>文本模型</small>
                  </span>
                  <span className="select-wrap">
                    <select
                      value={form.modelConfigId}
                      onChange={(event) => updateForm('modelConfigId', event.target.value)}
                      disabled={textModelConfigs.length === 0}
                    >
                      <option value="">
                        {defaultModelConfig
                          ? `跟随默认 · ${defaultModelConfig.name}`
                          : '跟随默认（尚未配置模型）'}
                      </option>
                      {textModelConfigs.map((config) => (
                        <option key={config.id} value={config.id}>
                          {config.name}
                          {config.id === (settings.defaultModelConfigIds?.text || settings.defaultModelConfigId)
                            ? '（默认）'
                            : ''}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={15} />
                  </span>
                  <span className="field-help">
                    可在「设置 → 模型服务」配置多个文本模型；这里为该 Bot 的对话指定专属模型。
                  </span>
                </label>
                <label className="field">
                  <span className="field-label">
                    创造性 <b>{form.temperature.toFixed(2)}</b>
                  </span>
                  <input
                    className="range-input"
                    type="range"
                    min="0"
                    max="1.2"
                    step="0.05"
                    value={form.temperature}
                    onChange={(event) => updateForm('temperature', Number(event.target.value))}
                    style={{
                      background: `linear-gradient(to right, ${form.color} 0%, ${form.color} ${(form.temperature / 1.2) * 100}%, #E4E9E1 ${(form.temperature / 1.2) * 100}%, #E4E9E1 100%)`,
                    }}
                  />
                  <span className="range-scale"><span>更稳定</span><span>更灵活</span></span>
                </label>
              </div>
              <div className="form-grid-2 agent-media-models">
                <label className="field">
                  <span className="field-label">
                    图片模型 <small>按需开启 · 默认关闭</small>
                  </span>
                  <span className="select-wrap">
                    <select
                      value={form.imageModelConfigId}
                      onChange={(event) => updateForm('imageModelConfigId', event.target.value)}
                      disabled={imageModelConfigs.length === 0}
                    >
                      <option value="">未开启 · 仅使用文本模型</option>
                      {imageModelConfigs.map((config) => (
                        <option key={config.id} value={config.id}>
                          {config.name}
                          {config.id === settings.defaultModelConfigIds?.image ? '（默认）' : ''}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={15} />
                  </span>
                  <span className="field-help">
                    {imageModelConfigs.length === 0
                      ? '尚未配置图片模型，请先到「设置 → 模型服务」添加。'
                      : form.imageModelConfigId
                        ? '图片模型路径已开启：这个 Bot 可以用它生成图片，也能用文本模型写提示词。'
                        : '默认关闭。只有在这里选中图片模型后，这个 Bot 才获得图片生成能力。'}
                  </span>
                </label>
                <label className="field">
                  <span className="field-label">
                    视频模型 <small>按需开启 · 默认关闭</small>
                  </span>
                  <span className="select-wrap">
                    <select
                      value={form.videoModelConfigId}
                      onChange={(event) => updateForm('videoModelConfigId', event.target.value)}
                      disabled={videoModelConfigs.length === 0}
                    >
                      <option value="">未开启 · 仅使用文本模型</option>
                      {videoModelConfigs.map((config) => (
                        <option key={config.id} value={config.id}>
                          {config.name}
                          {config.id === settings.defaultModelConfigIds?.video ? '（默认）' : ''}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={15} />
                  </span>
                  <span className="field-help">
                    {videoModelConfigs.length === 0
                      ? '尚未配置视频模型，请先到「设置 → 模型服务」添加。'
                      : form.videoModelConfigId
                        ? '视频模型路径已开启：这个 Bot 可以用它生成视频，也能用文本模型写提示词。'
                        : '默认关闭。只有在这里选中视频模型后，这个 Bot 才获得视频生成能力。'}
                  </span>
                </label>
              </div>
            </div>

            <div className="form-section">
              <div className="form-section-title">
                <span>03</span>
                工具箱配置
                <em className="required-badge">必填</em>
                <small>已选 {form.tools.length + form.plugins.length} 项</small>
              </div>
              <div className="toolbox-subhead">
                <div>
                  <strong>Skill</strong>
                  <span>已选 {form.tools.length} 项</span>
                </div>
                <Link to="/tools" className="text-link">
                  管理 Skill →
                </Link>
              </div>
              {tools.length === 0 && (
                <div className="form-empty-note">
                  <Sparkles size={17} />
                  <span>还没有 Skill。请先到 Skill 管理导入 ZIP 或 GitHub 项目。</span>
                  <Link to="/tools" className="text-link">
                    去导入 →
                  </Link>
                </div>
              )}
              <div className="tool-check-grid">
                {tools.map((tool) => {
                  const ToolIcon = getToolIcon(tool.icon);
                  const selected = form.tools.includes(tool.id);
                  return (
                    <label
                      key={tool.id}
                      className={cn('tool-check', selected && 'is-selected', !tool.enabled && 'is-disabled-global')}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          updateForm(
                            'tools',
                            checked ? [...form.tools, tool.id] : form.tools.filter((id) => id !== tool.id),
                          );
                        }}
                      />
                      <span className="tool-check-icon" style={{ color: tool.accent, background: `${tool.accent}18` }}>
                        <ToolIcon size={16} />
                      </span>
                      <span className="tool-check-copy">
                        <strong>{tool.name}</strong>
                        <small>{tool.enabled ? '工作区已启用' : '工作区已停用'}</small>
                      </span>
                      <span className="tool-check-box">{selected && <Check size={13} />}</span>
                    </label>
                  );
                })}
              </div>
              <div className="toolbox-subhead">
                <div>
                  <strong>插件</strong>
                  <span>已选 {form.plugins.length} 项</span>
                </div>
                <Link to="/plugins" className="text-link">
                  管理插件 →
                </Link>
              </div>
              {managedPlugins.length === 0 ? (
                <div className="form-empty-note">
                  <Puzzle size={17} />
                  <span>还没有工作区插件。可到插件管理用 ZIP 或 GitHub 项目导入。</span>
                  <Link to="/plugins" className="text-link">
                    去导入 →
                  </Link>
                </div>
              ) : (
                <div className="tool-check-grid">
                  {managedPlugins.map((plugin) => {
                    const accent = plugin.accent || '#5B8FF9';
                    const selected = form.plugins.includes(plugin.id);
                    return (
                      <label
                        key={plugin.id}
                        className={cn('tool-check', selected && 'is-selected', !plugin.enabled && 'is-disabled-global')}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            updateForm(
                              'plugins',
                              checked
                                ? [...form.plugins, plugin.id]
                                : form.plugins.filter((id) => id !== plugin.id),
                            );
                          }}
                        />
                        <span className="tool-check-icon" style={{ color: accent, background: `${accent}18` }}>
                          <Puzzle size={16} />
                        </span>
                        <span className="tool-check-copy">
                          <strong>{plugin.title}</strong>
                          <small>{plugin.enabled ? '已导入插件 · 已启用' : '已导入插件 · 工作区已停用'}</small>
                        </span>
                        <span className="tool-check-box">{selected && <Check size={13} />}</span>
                      </label>
                    );
                  })}
                </div>
              )}
              <p className="form-hint">
                工具箱可同时配置 Skill 与插件，至少选择 1 项。只有工作区中也已启用的项才会生效；停用后 Bot 会立即失去该能力。
              </p>
            </div>

            <div className="form-section">
              <div className="form-section-title">
                <span>04</span>
                知识库配置
                <em className="required-badge">必填</em>
                <small>
                  {form.knowledgeScope === 'all'
                    ? `全库 ${enabledKnowledgeCount} 篇已启用`
                    : `已选 ${form.knowledgeIds.length} 篇`}
                </small>
              </div>

              <div className="knowledge-scope-switch" role="radiogroup" aria-label="知识库读取方式">
                <button
                  type="button"
                  role="radio"
                  aria-checked={form.knowledgeScope === 'all'}
                  className={cn('knowledge-scope-option', form.knowledgeScope === 'all' && 'is-active')}
                  onClick={() => updateForm('knowledgeScope', 'all')}
                  disabled={documents.length === 0}
                >
                  <span className="knowledge-scope-icon">
                    <BookOpen size={17} />
                  </span>
                  <span>
                    <strong>通读全部知识库</strong>
                    <small>自动把全部已启用文档纳入检索范围；知识库以后新增的文档也会自动生效。</small>
                  </span>
                  {form.knowledgeScope === 'all' && <Check size={15} />}
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={form.knowledgeScope === 'selected'}
                  className={cn('knowledge-scope-option', form.knowledgeScope === 'selected' && 'is-active')}
                  onClick={() => updateForm('knowledgeScope', 'selected')}
                  disabled={documents.length === 0}
                >
                  <span className="knowledge-scope-icon">
                    <Search size={17} />
                  </span>
                  <span>
                    <strong>精准搜索并选择</strong>
                    <small>输入关键词筛选并勾选文档，对话时只从这些文档里检索相关片段。</small>
                  </span>
                  {form.knowledgeScope === 'selected' && <Check size={15} />}
                </button>
              </div>

              {documents.length === 0 ? (
                <div className="form-empty-note">
                  <FileText size={17} />
                  <span>还没有知识文档。要配置 Bot，请先创建或导入至少一篇知识文档。</span>
                  <Link to="/knowledge?new=1" className="text-link">
                    去创建 →
                  </Link>
                </div>
              ) : form.knowledgeScope === 'all' ? (
                <div className="knowledge-all-panel">
                  <span className="knowledge-all-panel-icon">
                    <BookOpen size={20} />
                  </span>
                  <div>
                    <strong>
                      {enabledKnowledgeCount > 0
                        ? `${enabledKnowledgeCount} 篇已启用的知识文档会全部纳入这个 Bot。`
                        : '知识库里目前没有已启用的文档。'}
                    </strong>
                    <p>
                      不需要逐个勾选。这里设置的是 RAG 的知识检索范围：每次都按当前问题找最相关的片段。
                      之后知识库新增或停用的文档会实时生效；停用的文档不会被读取。
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="knowledge-picker-tools">
                    <label className="search-field knowledge-picker-search">
                      <Search size={15} />
                      <input
                        value={knowledgeQuery}
                        onChange={(event) => setKnowledgeQuery(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') event.preventDefault();
                        }}
                        placeholder="搜索标题、正文、分类… 例如：分镜 提示词"
                        aria-label="搜索知识文档以选择"
                      />
                      {knowledgeQuery && (
                        <button
                          type="button"
                          onClick={() => setKnowledgeQuery('')}
                          aria-label="清空知识搜索"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </label>
                    <label className="knowledge-enabled-filter">
                      <input
                        type="checkbox"
                        checked={knowledgeOnlyEnabled}
                        onChange={(event) => setKnowledgeOnlyEnabled(event.target.checked)}
                      />
                      仅看已启用
                    </label>
                  </div>

                  <div className="knowledge-result-bar">
                    <span aria-live="polite">
                      {knowledgeQuery.trim() ? `找到 ${knowledgeResults.length} 篇` : `共 ${knowledgeResults.length} 篇`}
                      {knowledgeTerms.length > 0 && (
                        <small>匹配词：{knowledgeTerms.join(' · ')}</small>
                      )}
                      {knowledgeResults.length > visibleKnowledgeResults.length && (
                        <small>先显示前 {visibleKnowledgeResults.length} 篇</small>
                      )}
                    </span>
                    <span className="knowledge-bulk-actions">
                      <button
                        type="button"
                        onClick={() => {
                          const resultIds = knowledgeResults.map((result) => result.document.id);
                          updateForm('knowledgeIds', [...new Set([...form.knowledgeIds, ...resultIds])]);
                        }}
                        disabled={knowledgeResults.length === 0}
                      >
                        全选当前结果
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const resultIds = new Set(knowledgeResults.map((result) => result.document.id));
                          updateForm(
                            'knowledgeIds',
                            form.knowledgeIds.filter((id) => !resultIds.has(id)),
                          );
                        }}
                        disabled={knowledgeResults.length === 0}
                      >
                        取消当前结果
                      </button>
                    </span>
                  </div>

                  {knowledgeResults.length === 0 ? (
                    <div className="knowledge-no-results">
                      没有找到包含这些关键词的知识文档。可以换个关键词、减少关键词，或关闭「仅看已启用」。
                    </div>
                  ) : (
                    <div className="tool-check-grid knowledge-check-grid">
                      {visibleKnowledgeResults.map(({ document, snippet, matchedTerms, titleMatched }) => {
                        const selected = form.knowledgeIds.includes(document.id);
                        return (
                          <label
                            key={document.id}
                            className={cn(
                              'tool-check',
                              selected && 'is-selected',
                              !document.enabled && 'is-disabled-global',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={(event) => {
                                const checked = event.target.checked;
                                updateForm(
                                  'knowledgeIds',
                                  checked
                                    ? [...form.knowledgeIds, document.id]
                                    : form.knowledgeIds.filter((id) => id !== document.id),
                                );
                              }}
                            />
                            <span
                              className="tool-check-icon"
                              style={{ color: '#5F805A', background: '#edf5e3' }}
                            >
                              <FileText size={16} />
                            </span>
                            <span className="tool-check-copy">
                              <strong className="knowledge-result-title">
                                {splitKnowledgeHighlight(document.title, matchedTerms).map((part, index) =>
                                  part.match ? (
                                    <mark key={`${index}-${part.text}`}>{part.text}</mark>
                                  ) : (
                                    <span key={`${index}-${part.text}`}>{part.text}</span>
                                  ),
                                )}
                              </strong>
                              <small>
                                {document.category || '未分类'} · {document.enabled ? '已启用' : '已停用'} ·{' '}
                                {document.source === 'import'
                                  ? '导入文档'
                                  : document.source === 'folder'
                                    ? '文件夹同步'
                                    : '手动创建'}
                                {matchedTerms.length > 0 && (titleMatched ? ' · 标题命中' : ' · 内容命中')}
                              </small>
                              <small className="knowledge-result-snippet">
                                {splitKnowledgeHighlight(snippet, matchedTerms).map((part, index) =>
                                  part.match ? (
                                    <mark key={`${index}-${part.text}`}>{part.text}</mark>
                                  ) : (
                                    <span key={`${index}-${part.text}`}>{part.text}</span>
                                  ),
                                )}
                              </small>
                            </span>
                            <span className="tool-check-box">{selected && <Check size={13} />}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
              <p className="form-hint">
                {form.knowledgeScope === 'all'
                  ? `已开启全库 RAG：每次回答都会从全部 ${enabledKnowledgeCount} 篇已启用文档中检索相关片段；后续知识库变化不需要回来重新勾选。`
                  : 'RAG 只会从已勾选且已启用的文档中检索相关片段；搜索只用于筛选，勾选后才生效。'}
                {' '}每次最多选取最相关的几段，不会把整库全文塞给模型。
              </p>
            </div>

            {formError && <div className="form-error-banner">{formError}</div>}
          </form>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`删除「${deleteTarget?.name || ''}」？`}
        description="删除后，这位智能体的配置与历史对话会被移除，分配给它的任务会转为未分配。这个操作无法撤销。"
        confirmLabel={deleting ? '正在删除…' : '删除智能体'}
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
