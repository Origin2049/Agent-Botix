import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Blocks,
  CircleAlert,
  LoaderCircle,
  Puzzle,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api';
import { CapabilityImportDrawer } from '../components/CapabilityImportDrawer';
import { EmptyState } from '../components/EmptyState';
import { ConfirmDialog } from '../components/Overlays';
import { PageHeader } from '../components/PageHeader';
import { Switch } from '../components/Switch';
import { useApp } from '../state';
import { useToast } from '../toast';
import type { HostPluginInfo, HostPluginsResponse, ManagedPlugin } from '../types';
import { cn, formatNumber, relativeTime } from '../utils';

type PluginFilter = 'all' | 'enabled' | 'disabled';

const PLUGIN_ACCENTS = ['#5B8FF9', '#E69C42', '#38A278', '#8E7CF6', '#20A88A', '#D98262'];

function pluginGlyph(name: string) {
  if (name.includes('inspector')) return Search;
  if (name.includes('agent-bot')) return Puzzle;
  return Blocks;
}

export function PluginsPage() {
  const { state, applyState } = useApp();
  const { toast } = useToast();
  const [data, setData] = useState<HostPluginsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PluginFilter>('all');
  const [importOpen, setImportOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<ManagedPlugin | null>(null);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await api.getHostPlugins());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '无法读取 DSH 插件列表。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const plugins = data?.plugins ?? [];
  const managedPlugins = state?.managedPlugins ?? [];
  const enabledManagedCount = managedPlugins.filter((plugin) => plugin.enabled).length;

  const toggleManagedPlugin = async (plugin: ManagedPlugin, enabled: boolean) => {
    if (togglingId) return;
    setTogglingId(plugin.id);
    try {
      const response = await api.updateManagedPlugin(plugin.id, { enabled });
      applyState(response);
      toast(
        enabled
          ? `已允许「${plugin.title}」向 Bot 提供能力`
          : `已停止「${plugin.title}」，Bot 不再看到它的能力`,
        enabled ? 'success' : 'info',
      );
    } catch (toggleError) {
      toast(toggleError instanceof Error ? toggleError.message : '插件权限更新失败，请重试。', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const removeManagedPlugin = async () => {
    if (!removeTarget || removing) return;
    setRemoving(true);
    try {
      const response = await api.deleteCapability(removeTarget.id);
      applyState(response);
      setRemoveTarget(null);
      toast('已移除导入的插件，Bot 不再看到它的能力', 'info');
    } catch (removeError) {
      toast(removeError instanceof Error ? removeError.message : '移除插件失败，请重试。', 'error');
    } finally {
      setRemoving(false);
    }
  };
  const counts = useMemo(() => {
    const enabled = plugins.filter((plugin) => plugin.enabled).length;
    return {
      all: plugins.length,
      enabled,
      disabled: plugins.length - enabled,
      installed: plugins.filter((plugin) => plugin.installed).length,
      issues: plugins.filter((plugin) => Boolean(plugin.error)).length,
      rows: plugins.reduce((sum, plugin) => sum + (plugin.rowCount || 0), 0),
    };
  }, [plugins]);

  const visiblePlugins = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return plugins.filter((plugin) => {
      if (filter === 'enabled' && !plugin.enabled) return false;
      if (filter === 'disabled' && plugin.enabled) return false;
      if (!needle) return true;
      return `${plugin.title} ${plugin.name} ${plugin.description}`.toLowerCase().includes(needle);
    });
  }, [filter, plugins, query]);

  const filters: Array<[PluginFilter, string, number]> = [
    ['all', '全部插件', counts.all],
    ['enabled', '已启用', counts.enabled],
    ['disabled', '已停用', counts.disabled],
  ];

  const renderCard = (plugin: HostPluginInfo, index: number) => {
    const accent = PLUGIN_ACCENTS[index % PLUGIN_ACCENTS.length];
    const PluginIcon = pluginGlyph(plugin.name);
    return (
      <article
        key={plugin.name}
        className={cn('tool-card plugin-card', !plugin.enabled && 'is-off')}
        style={{ '--tool-accent': accent } as React.CSSProperties}
      >
        <div className="tool-card-top">
          <span className="tool-card-icon" style={{ color: accent, background: `${accent}18` }}>
            <PluginIcon size={22} />
          </span>
          <span className="tool-category-pill">{plugin.installed ? '已安装' : 'DSH 内置'}</span>
          <div className="tool-switch-wrap">
            <span className={cn('tool-status-label', plugin.enabled ? 'is-on' : 'is-off')}>
              <i />
              {plugin.enabled ? '已启用' : '已停用'}
            </span>
          </div>
        </div>
        <h3>{plugin.title}</h3>
        <p className="tool-description">{plugin.description || '这个插件没有提供描述。'}</p>
        {plugin.error && (
          <p className="plugin-error">
            <CircleAlert size={13} />
            {plugin.error}
          </p>
        )}
        <div className="tool-card-foot">
          <span className="tool-calls">{plugin.version ? `v${plugin.version}` : '版本信息不可用'}</span>
          <span className="plugin-package-name" title={plugin.name}>
            {plugin.name}
          </span>
        </div>
      </article>
    );
  };

  const renderManagedCard = (plugin: ManagedPlugin) => {
    const accent = plugin.accent || PLUGIN_ACCENTS[0];
    const busy = togglingId === plugin.id;
    return (
      <article
        key={plugin.id}
        className={cn('tool-card plugin-card managed-plugin-card', !plugin.enabled && 'is-off')}
        style={{ '--tool-accent': accent } as React.CSSProperties}
      >
        <div className="tool-card-top">
          <span className="tool-card-icon" style={{ color: accent, background: `${accent}18` }}>
            <Puzzle size={22} />
          </span>
          <span className="tool-category-pill">
            {plugin.format === 'dsh-bundle' ? '已导入 · DSH Bundle' : '已导入 · 插件'}
          </span>
          <div className="tool-switch-wrap">
            {busy && <LoaderCircle size={14} className="spin" />}
            <Switch
              checked={plugin.enabled}
              onChange={(checked) => void toggleManagedPlugin(plugin, checked)}
              label={`${plugin.title} 允许 Bot 调用`}
              disabled={busy}
            />
          </div>
        </div>
        <h3>{plugin.title}</h3>
        <p className="tool-description">{plugin.description}</p>
        <div className="tool-import-source">
          <span className="tool-source-kind">{plugin.source === 'github' ? 'GitHub' : '压缩包'}</span>
          {plugin.sourceUrl ? (
            <a href={plugin.sourceUrl} target="_blank" rel="noreferrer noopener" title={plugin.sourceLabel}>
              {plugin.sourceLabel}
            </a>
          ) : (
            <span title={plugin.sourceLabel}>{plugin.sourceLabel}</span>
          )}
          {plugin.importedAt && <small>{relativeTime(plugin.importedAt)}导入</small>}
          <button type="button" className="tool-remove-link" onClick={() => setRemoveTarget(plugin)}>
            移除
          </button>
        </div>
        <div className="tool-card-foot">
          <span className="tool-calls">{plugin.version ? `v${plugin.version}` : '版本未声明'}</span>
          <span className="plugin-package-name" title={plugin.packageName}>
            {plugin.packageName}
          </span>
        </div>
      </article>
    );
  };

  return (
    <div className="page plugins-page">
      <PageHeader
        eyebrow="CAPABILITY CONTROL"
        title="插件管理"
        subtitle="导入、启用并授权可给 Bot 使用的插件。只有登记在这里的启用插件会进入调用白名单；DSH 宿主插件仅作只读状态参考。"
      >
        <button type="button" className="btn btn-primary" onClick={() => setImportOpen(true)}>
          <Upload size={16} />
          导入插件
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}>
          {loading ? <LoaderCircle size={16} className="spin" /> : <RefreshCw size={16} />}
          {loading ? '读取中…' : '刷新列表'}
        </button>
      </PageHeader>

      <section id="managed-plugins" className="managed-plugins-section">
        <div className="capability-section-head">
          <div>
            <span className="eyebrow">WORKSPACE CAPABILITIES</span>
            <h2>已导入的工作区插件</h2>
            <p>
              通过 ZIP 或 GitHub 项目导入，自动识别项目里的 Skill 与插件。启用的插件会纳入 Bot 调用白名单；
              停用或移除后，Bot 不再看到它的能力。
            </p>
          </div>
          <span className="capability-allow-count">
            <i />
            {enabledManagedCount} / {managedPlugins.length} 个允许调用
          </span>
        </div>
        {managedPlugins.length === 0 ? (
          <div className="managed-plugin-empty">
            <span className="managed-plugin-empty-icon">
              <Puzzle size={25} />
            </span>
            <div>
              <strong>还没有导入工作区插件</strong>
              <p>上传 ZIP 压缩包或粘贴 GitHub 项目链接，自动识别其中的 Skill 与插件。</p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} />
              导入项目
            </button>
          </div>
        ) : (
          <div className="tool-grid">{managedPlugins.map((plugin) => renderManagedCard(plugin))}</div>
        )}
        <div className="capability-policy-strip">
          <ShieldCheck size={15} />
          <span>调用白名单已生效：这里未启用或未登记的插件不会进入 Bot 的上下文，也无法被 Bot 调用。</span>
          <Link to="/tools" className="text-link">
            管理 Skill 授权 →
          </Link>
        </div>
      </section>

      <div className="capability-host-heading">
        <div>
          <span className="eyebrow">DSH HOST EXTENSIONS</span>
          <h2>DSH 宿主插件</h2>
          <p>来自 DSH profile 的插件与运行状态，只读展示；它们不会自动进入 Bot 的调用白名单。</p>
        </div>
      </div>

      {error && (
        <div className="plugin-error plugin-error-banner" role="alert">
          <CircleAlert size={15} />
          <span>{error}</span>
          <button type="button" className="text-link" onClick={() => void load()}>
            重试
          </button>
        </div>
      )}

      {!data && loading && (
        <div className="card">
          <EmptyState icon={LoaderCircle} title="正在读取插件列表…" description="正在从 DSH 插件管理器获取当前工作区的插件信息。" />
        </div>
      )}

      {!loading && data && !data.available && (
        <div className="card">
          <EmptyState
            icon={Puzzle}
            title="插件管理仅在 DSH 中可用"
            description={data.reason || '当前运行环境没有可用的 DSH 插件管理器。'}
          />
        </div>
      )}

      {data?.available && (
        <>
          <div className="tool-stat-grid">
            <article className="tool-stat-card">
              <span className="tool-stat-icon tone-lime">
                <Blocks size={20} />
              </span>
              <div>
                <strong>
                  {counts.enabled}
                  <small> / {counts.all}</small>
                </strong>
                <span>已启用插件</span>
              </div>
              <span className="tool-stat-note">当前工作台</span>
            </article>
            <article className="tool-stat-card">
              <span className="tool-stat-icon tone-blue">
                <Puzzle size={20} />
              </span>
              <div>
                <strong>{formatNumber(counts.installed)}</strong>
                <span>来自 profile 的插件</span>
              </div>
              <span className="tool-stat-note">独立安装</span>
            </article>
            <article className="tool-stat-card">
              <span className="tool-stat-icon tone-amber">
                <ShieldCheck size={20} />
              </span>
              <div>
                <strong>{counts.issues ? counts.issues : '正常'}</strong>
                <span>{counts.issues ? '个插件需要关注' : '插件状态正常'}</span>
              </div>
              <span className="tool-stat-note">{formatNumber(counts.rows)} 个插件行</span>
            </article>
          </div>

          <div className="tool-toolbar">
            <div className="tool-category-tabs" role="tablist" aria-label="按状态筛选插件">
              {filters.map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={filter === id}
                  className={filter === id ? 'is-active' : ''}
                  onClick={() => setFilter(id)}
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
                placeholder="搜索插件…"
                aria-label="搜索插件"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
                  <X size={14} />
                </button>
              )}
            </label>
          </div>

          {visiblePlugins.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={Puzzle}
                title="没有找到匹配的插件"
                description="换一个关键词，或者清除筛选查看所有插件。"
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
          ) : (
            <div className="tool-grid">
              {visiblePlugins.map((plugin, index) => renderCard(plugin, index))}
            </div>
          )}

          <div className="tool-info-banner">
            <span className="tool-info-icon">
              <ShieldCheck size={21} />
            </span>
            <div>
              <strong>DSH 宿主插件由 DSH 插件管理器统一管理</strong>
              <p>
                这里的宿主插件列表仅用于查看当前 DSH 环境，不会自动进入 Bot 的调用白名单。要在工作区中配置可供 Bot
                使用的能力，请使用上方的「导入插件」；宿主插件的安装、启用或卸载仍由 DSH 插件页面负责。
              </p>
            </div>
          </div>
        </>
      )}

      <CapabilityImportDrawer
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          setQuery('');
          setFilter('all');
        }}
      />
      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="移除导入的工作区插件？"
        description="移除后，它会从插件管理和所有 Bot 的调用白名单中消失。历史对话不会受影响。"
        confirmLabel={removing ? '正在移除…' : '移除插件'}
        loading={removing}
        onConfirm={() => void removeManagedPlugin()}
        onClose={() => {
          if (!removing) setRemoveTarget(null);
        }}
      />
    </div>
  );
}
