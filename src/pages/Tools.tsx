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
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api';
import { CapabilityImportDrawer } from '../components/CapabilityImportDrawer';
import { EmptyState } from '../components/EmptyState';
import { ConfirmDialog } from '../components/Overlays';
import { PageHeader } from '../components/PageHeader';
import { Switch } from '../components/Switch';
import { getToolIcon } from '../icons';
import { useApp } from '../state';
import { useToast } from '../toast';
import { cn, formatNumber, relativeTime } from '../utils';

const TOOL_CATEGORY_LABELS: Record<string, string> = {
  research: '信息获取',
  data: '数据与代码',
  creative: '创作生成',
  productivity: '效率协作',
  automation: '自动化',
  system: '基础能力',
  imported: '导入 Skill',
};

const TOOL_CATEGORY_OPTIONS = [
  { id: 'all', label: '全部 Skill' },
  { id: 'research', label: '信息获取' },
  { id: 'data', label: '数据与代码' },
  { id: 'creative', label: '创作生成' },
  { id: 'productivity', label: '效率协作' },
  { id: 'automation', label: '自动化' },
  { id: 'system', label: '基础能力' },
  { id: 'imported', label: '导入 Skill' },
];

export function ToolsPage() {
  const { state, applyState } = useApp();
  const { toast } = useToast();
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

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

  const removeImportedTool = async () => {
    if (!removeTarget || removing) return;
    setRemoving(true);
    try {
      const response = await api.deleteCapability(removeTarget);
      applyState(response);
      setRemoveTarget(null);
      toast('已移除导入的 Skill，相关 Bot 不再拥有该能力', 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : '移除 Skill 失败，请重试。', 'error');
    } finally {
      setRemoving(false);
    }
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
        subtitle="导入或启用 Skill，并按 Bot 授权使用。只有登记在这里且已授权的能力会进入 Bot 的调用范围。"
      >
        <button type="button" className="btn btn-primary" onClick={() => setImportOpen(true)}>
          <Upload size={16} />
          导入 Skill
        </button>
      </PageHeader>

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
                {tool.source && (
                  <div className="tool-import-source">
                    <span className="tool-source-kind">{tool.source === 'github' ? 'GitHub' : '压缩包'}</span>
                    {tool.sourceUrl ? (
                      <a href={tool.sourceUrl} target="_blank" rel="noreferrer noopener" title={tool.sourceLabel}>
                        {tool.sourceLabel}
                      </a>
                    ) : (
                      <span title={tool.sourceLabel}>{tool.sourceLabel}</span>
                    )}
                    {tool.importedAt && <small>{relativeTime(tool.importedAt)}导入</small>}
                    <button
                      type="button"
                      className="tool-remove-link"
                      onClick={() => setRemoveTarget(tool.id)}
                    >
                      移除
                    </button>
                  </div>
                )}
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
                {tool.source && affected === 0 && (
                  <div className="tool-agent-sharing is-unassigned">
                    <span>尚未授权给 Bot</span>
                    <Link to="/agents" className="text-link">
                      去配置 →
                    </Link>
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
          <strong>调用白名单已生效：只有这里登记并启用的 Skill 才能被 Bot 使用</strong>
          <p>
            每位 Bot 只能看到「已在 Bot 配置中选用 + Skill 管理已启用」的交集。导入的 Skill 默认启用，但仍需到 Bot
            配置里勾选授权；停用或移除后，Bot 会立即失去该能力。未登记的外部 Skill 不会进入提示词，也无法被调用。
          </p>
        </div>
        <Link to="/agents" className="text-link">
          管理智能体权限
          <ArrowRight size={15} />
        </Link>
      </div>

      <CapabilityImportDrawer
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(summary) => {
          if (summary.skills.length) {
            setCategory('imported');
            setQuery('');
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="移除导入的 Skill？"
        description="移除后，它会从 Skill 管理和所有 Bot 的授权中消失。已生成的历史对话不会受影响。"
        confirmLabel={removing ? '正在移除…' : '移除 Skill'}
        loading={removing}
        onConfirm={() => void removeImportedTool()}
        onClose={() => {
          if (!removing) setRemoveTarget(null);
        }}
      />
    </div>
  );
}
