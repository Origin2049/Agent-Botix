import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Blocks,
  Check,
  CircleAlert,
  LoaderCircle,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../api';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { Switch } from '../components/Switch';
import { getToolIcon } from '../icons';
import { useApp } from '../state';
import { useToast } from '../toast';
import { cn, formatNumber } from '../utils';

const TOOL_CATEGORY_LABELS: Record<string, string> = {
  research: '信息获取',
  data: '数据与代码',
  creative: '创作生成',
  productivity: '效率协作',
  automation: '自动化',
  system: '基础能力',
};

const TOOL_CATEGORY_OPTIONS = [
  { id: 'all', label: '全部 Skill' },
  { id: 'research', label: '信息获取' },
  { id: 'data', label: '数据与代码' },
  { id: 'creative', label: '创作生成' },
  { id: 'productivity', label: '效率协作' },
  { id: 'automation', label: '自动化' },
  { id: 'system', label: '基础能力' },
];

export function ToolsPage() {
  const { state, applyState } = useApp();
  const { toast } = useToast();
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  if (!state) return null;
  const { tools, agents, settings } = state;

  const enabledCount = tools.filter((tool) => tool.enabled).length;
  const totalCalls = tools.reduce((sum, tool) => sum + tool.calls, 0);
  const activeAgents = agents.filter((agent) => agent.status === 'online').length;
  const toolUsageByAgent = agents.filter((agent) =>
    agent.tools.some((id) => tools.find((tool) => tool.id === id)?.enabled),
  ).length;

  const visibleTools = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return tools.filter((tool) => {
      if (category !== 'all' && tool.category !== category) return false;
      if (!needle) return true;
      return `${tool.name} ${tool.description} ${TOOL_CATEGORY_LABELS[tool.category] || ''}`
        .toLowerCase()
        .includes(needle);
    });
  }, [category, query, tools]);

  const toggleTool = async (toolId: string, enabled: boolean) => {
    if (togglingId) return;
    const tool = tools.find((item) => item.id === toolId);
    if (!tool) return;
    const affected = agents.filter((agent) => agent.tools.includes(toolId)).length;
    setTogglingId(toolId);
    try {
      const response = await api.updateTool(toolId, { enabled });
      applyState(response);
      toast(
        enabled
          ? `已启用「${tool.name}」，可在智能体配置中为它授权`
          : `已停用「${tool.name}」${affected ? `，${affected} 个智能体将暂时无法使用` : ''}`,
        enabled ? 'success' : 'info',
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Skill 状态更新失败，请重试。', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const clearFilters = () => {
    setQuery('');
    setCategory('all');
  };

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { all: tools.length };
    tools.forEach((tool) => {
      map[tool.category] = (map[tool.category] || 0) + 1;
    });
    return map;
  }, [tools]);

  return (
    <div className="page tools-page">
      <PageHeader
        eyebrow="SKILL LIBRARY"
        title="Skill 管理"
        subtitle="给智能体更趁手的能力。按需启用 Skill，它们会出现在每位 Bot 的配置里。"
      />

      <div className="tool-stat-grid">
        <article className="tool-stat-card">
          <span className="tool-stat-icon tone-lime">
            <Blocks size={20} />
          </span>
          <div>
            <strong>
              {enabledCount}
              <small>/ {tools.length}</small>
            </strong>
            <span>已启用 Skill</span>
          </div>
          <span className="tool-stat-note">工作区能力池</span>
        </article>
        <article className="tool-stat-card">
          <span className="tool-stat-icon tone-blue">
            <Activity size={20} />
          </span>
          <div>
            <strong>{formatNumber(totalCalls)}</strong>
            <span>本月 Skill 调用</span>
          </div>
          <span className="tool-stat-note">所有智能体合计</span>
        </article>
        <article className="tool-stat-card">
          <span className="tool-stat-icon tone-amber">
            <Sparkles size={20} />
          </span>
          <div>
            <strong>
              {toolUsageByAgent}
              <small>/ {agents.length}</small>
            </strong>
            <span>已配置 Skill 的智能体</span>
          </div>
          <span className="tool-stat-note">{activeAgents} 个智能体在线</span>
        </article>
      </div>

      <div className="tool-toolbar">
        <div className="tool-category-tabs" role="tablist" aria-label="按分类筛选 Skill">
          {TOOL_CATEGORY_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={category === option.id}
              className={category === option.id ? 'is-active' : ''}
              onClick={() => setCategory(option.id)}
            >
              {option.label}
              <span>{categoryCounts[option.id] || 0}</span>
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索 Skill…"
            aria-label="搜索 Skill"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
              <X size={14} />
            </button>
          )}
        </label>
      </div>

      {visibleTools.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Search}
          title="没有找到匹配的 Skill"
          description="换一个关键词，或者清除筛选查看所有 Skill。"
            action={
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                清除筛选
              </button>
            }
          />
        </div>
      ) : (
        <div className="tool-grid">
          {visibleTools.map((tool) => {
            const ToolIcon = getToolIcon(tool.icon);
            const affected = agents.filter((agent) => agent.tools.includes(tool.id)).length;
            const busy = togglingId === tool.id;
            return (
              <article
                key={tool.id}
                className={cn('tool-card', !tool.enabled && 'is-off')}
                style={{ '--tool-accent': tool.accent } as React.CSSProperties}
              >
                <div className="tool-card-top">
                  <span className="tool-card-icon" style={{ color: tool.accent, background: `${tool.accent}18` }}>
                    <ToolIcon size={23} />
                  </span>
                  <span className="tool-category-pill">
                    {TOOL_CATEGORY_LABELS[tool.category] || tool.category}
                  </span>
                  <div className="tool-switch-wrap">
                    {busy && <LoaderCircle size={14} className="spin" />}
                    <Switch
                      checked={tool.enabled}
                      onChange={(checked) => void toggleTool(tool.id, checked)}
                      label={`${tool.name} 启用状态`}
                      disabled={busy}
                    />
                  </div>
                </div>
                <h3>{tool.name}</h3>
                <p className="tool-description">{tool.description}</p>
                {affected > 0 && (
                  <div className="tool-agent-sharing">
                    <div className="tool-avatar-stack">
                      {agents
                        .filter((agent) => agent.tools.includes(tool.id))
                        .slice(0, 4)
                        .map((agent) => (
                          <span
                            key={agent.id}
                            className="tool-agent-dot"
                            style={{ background: agent.color }}
                            title={`${agent.name} · ${agent.role}`}
                          >
                            {agent.name.slice(0, 1)}
                          </span>
                        ))}
                    </div>
                    <span>{affected} 个智能体已选用</span>
                  </div>
                )}
                <div className="tool-card-foot">
                  <span className="tool-calls">
                    本月调用 <strong>{formatNumber(tool.calls)}</strong> 次
                  </span>
                  <span className={cn('tool-status-label', tool.enabled ? 'is-on' : 'is-off')}>
                    <i />
                    {tool.enabled ? '已启用' : '已停用'}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="tool-info-banner">
        <span className="tool-info-icon">
          <ShieldCheck size={21} />
        </span>
        <div>
          <strong>Skill 权限由你掌控</strong>
          <p>
            启用 Skill 只代表它进入工作区的能力池；每位 Bot 还需要在配置中单独勾选才能使用。停用后，所有 Bot 会立即失去该能力，历史记录不受影响。
          </p>
        </div>
        <Link to="/agents" className="text-link">
          管理智能体权限
          <ArrowRight size={15} />
        </Link>
      </div>
    </div>
  );
}
