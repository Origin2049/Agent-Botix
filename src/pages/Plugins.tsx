import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Blocks,
  CircleAlert,
  LoaderCircle,
  Puzzle,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api } from '../api';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import type { HostPluginInfo, HostPluginsResponse } from '../types';
import { cn, formatNumber } from '../utils';

type PluginFilter = 'all' | 'enabled' | 'disabled';

const PLUGIN_ACCENTS = ['#5B8FF9', '#E69C42', '#38A278', '#8E7CF6', '#20A88A', '#D98262'];

function pluginGlyph(name: string) {
  if (name.includes('inspector')) return Search;
  if (name.includes('agent-bot')) return Puzzle;
  return Blocks;
}

export function PluginsPage() {
  const [data, setData] = useState<HostPluginsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PluginFilter>('all');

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

  return (
    <div className="page plugins-page">
      <PageHeader
        eyebrow="DSH EXTENSIONS"
        title="插件管理"
        subtitle="查看当前 DSH 工作台已启用或已安装的插件，了解它们为工作台带来的能力。"
      >
        <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}>
          {loading ? <LoaderCircle size={16} className="spin" /> : <RefreshCw size={16} />}
          {loading ? '读取中…' : '刷新列表'}
        </button>
      </PageHeader>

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
              <strong>插件由 DSH 插件管理器统一管理</strong>
              <p>
                这里展示当前已启用或已安装的插件及其运行状态。安装、启用、停用或卸载插件，请使用 DSH 的插件页面；此页不会修改宿主配置。
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
