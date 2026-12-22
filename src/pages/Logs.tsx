import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Download,
  Info,
  RefreshCw,
  Search,
  SearchX,
  TriangleAlert,
  X,
} from 'lucide-react';
import { AgentAvatar } from '../components/AgentAvatar';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../state';
import { useToast } from '../toast';
import type { LogEntry, LogLevel } from '../types';
import {
  cn,
  downloadTextFile,
  formatDuration,
  localDateKey,
  relativeTime,
  truncate,
} from '../utils';

const LEVEL_META: Record<LogLevel, { label: string; icon: typeof Info }> = {
  success: { label: '成功', icon: CircleCheck },
  info: { label: '信息', icon: Info },
  warn: { label: '警告', icon: TriangleAlert },
  error: { label: '错误', icon: CircleAlert },
};

const PAGE_SIZE = 8;

function logTime(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function LogsPage() {
  const { state, refresh } = useApp();
  const { toast } = useToast();
  const [level, setLevel] = useState<'all' | LogLevel>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);

  if (!state) return null;
  const { logs, agents, settings } = state;

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: logs.length, success: 0, info: 0, warn: 0, error: 0 };
    logs.forEach((log) => {
      result[log.level] = (result[log.level] || 0) + 1;
    });
    return result;
  }, [logs]);

  const agentMap = useMemo(() => new Map(agents.map((agent) => [agent.id, agent])), [agents]);

  const filteredLogs = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (level !== 'all' && log.level !== level) return false;
      if (!needle) return true;
      const agentName = log.agentId ? agentMap.get(log.agentId)?.name || '' : '';
      return `${log.event} ${log.message} ${agentName}`.toLowerCase().includes(needle);
    });
  }, [agentMap, level, logs, query]);

  useEffect(() => {
    setPage(1);
  }, [level, query]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageLogs = filteredLogs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    await refresh(true);
    setRefreshing(false);
    toast('运行日志已同步到最新状态', 'info');
  };

  const exportLogs = () => {
    const payload = {
      workspace: settings.workspaceName,
      exportedAt: new Date().toISOString(),
      filter: { level, query },
      total: filteredLogs.length,
      logs: filteredLogs.map((log) => ({
        ...log,
        agentName: log.agentId ? agentMap.get(log.agentId)?.name || null : null,
      })),
    };
    downloadTextFile(`agent-bot-logs-${localDateKey()}.json`, JSON.stringify(payload, null, 2));
    toast(`已导出 ${filteredLogs.length} 条日志`, 'success');
  };

  const clearFilters = () => {
    setLevel('all');
    setQuery('');
  };

  return (
    <div className="page logs-page">
      <PageHeader
        eyebrow="OPERATIONS LOG"
        title="运行日志"
        subtitle="每一次对话、任务推进与配置变更，都在这里留下清晰、可追溯的记录。"
      >
        <button type="button" className="btn btn-secondary" onClick={() => void handleRefresh()} disabled={refreshing}>
          <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
          {refreshing ? '同步中…' : '刷新'}
        </button>
        <button type="button" className="btn btn-primary" onClick={exportLogs}>
          <Download size={15} />
          导出日志
        </button>
      </PageHeader>

      <div className="log-toolbar">
        <div className="log-level-tabs" role="tablist" aria-label="按日志级别筛选">
          {(
            [
              ['all', '全部'],
              ['success', '成功'],
              ['info', '信息'],
              ['warn', '警告'],
              ['error', '错误'],
            ] as const
          ).map(([key, label]) => {
            const meta = key === 'all' ? null : LEVEL_META[key];
            const Icon = meta?.icon;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={level === key}
                className={cn(level === key && 'is-active', key !== 'all' && `level-${key}`)}
                onClick={() => setLevel(key)}
              >
                {Icon && <Icon size={14} />}
                {label}
                <span>{counts[key] || 0}</span>
              </button>
            );
          })}
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索事件、说明或智能体…"
            aria-label="搜索运行日志"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
              <X size={14} />
            </button>
          )}
        </label>
      </div>

      <div className="log-card">
        {pageLogs.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="没有找到匹配的日志"
            description="调整一下筛选条件或关键词，看看其他运行记录。"
            action={
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                清除筛选
              </button>
            }
          />
        ) : (
          <>
            <div className="log-table-wrap">
              <table className="log-table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>级别</th>
                    <th>事件与说明</th>
                    <th>智能体</th>
                    <th className="num-col">耗时</th>
                  </tr>
                </thead>
                <tbody>
                  {pageLogs.map((log, index) => {
                    const meta = LEVEL_META[log.level] || LEVEL_META.info;
                    const LevelIcon = meta.icon;
                    const agent = log.agentId ? agentMap.get(log.agentId) : null;
                    return (
                      <tr key={log.id} style={{ animationDelay: `${index * 28}ms` }}>
                        <td className="log-time-cell">
                          <strong>{logTime(log.createdAt)}</strong>
                          <small>{relativeTime(log.createdAt)}</small>
                        </td>
                        <td>
                          <span className={`log-level-badge level-${log.level}`}>
                            <LevelIcon size={13} />
                            {meta.label}
                          </span>
                        </td>
                        <td className="log-message-cell">
                          <strong>{log.event}</strong>
                          <p>{log.message}</p>
                        </td>
                        <td>
                          {agent ? (
                            <span className="log-agent-cell">
                              <AgentAvatar agent={agent} size="xs" />
                              <span>{agent.name}</span>
                            </span>
                          ) : (
                            <span className="log-agent-cell is-system">
                              <span className="system-mini-icon">S</span>
                              系统
                            </span>
                          )}
                        </td>
                        <td className="num-col log-duration">{formatDuration(log.duration)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <footer className="log-foot">
              <span>
                显示第 {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredLogs.length)} 条，共{' '}
                {filteredLogs.length} 条{filteredLogs.length !== logs.length ? `（全部 ${logs.length} 条）` : ''}
              </span>
              <div className="pagination">
                <button
                  type="button"
                  className="icon-btn subtle"
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  disabled={safePage <= 1}
                  aria-label="上一页"
                >
                  <ChevronLeft size={17} />
                </button>
                <span>
                  <strong>{safePage}</strong> / {totalPages}
                </span>
                <button
                  type="button"
                  className="icon-btn subtle"
                  onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                  disabled={safePage >= totalPages}
                  aria-label="下一页"
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </footer>
          </>
        )}
      </div>

      <div className="log-note-row">
        <span>
          <Info size={14} />
          运行日志最多保留最近 300 条，保存在本地数据文件中。
        </span>
        <span>数据仅用于当前工作区的运行追溯。</span>
      </div>
    </div>
  );
}
