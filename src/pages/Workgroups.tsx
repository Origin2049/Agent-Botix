import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, MessagesSquare, Search } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { WorkgroupCard } from '../components/WorkgroupCard';
import { useApp } from '../state';
import type { WorkGroup } from '../types';
import { cn } from '../utils';

type WorkgroupFilter = 'all' | WorkGroup['status'];

export function WorkgroupsPage() {
  const { state } = useApp();
  const [filter, setFilter] = useState<WorkgroupFilter>('all');
  const [query, setQuery] = useState('');

  const groups = useMemo(
    () => [...(state?.workgroups || [])].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
    [state?.workgroups],
  );

  if (!state) return null;
  const counts: Record<WorkgroupFilter, number> = {
    all: groups.length,
    working: groups.filter((group) => group.status === 'working').length,
    awaiting_approval: groups.filter((group) => group.status === 'awaiting_approval').length,
    completed: groups.filter((group) => group.status === 'completed').length,
  };
  const needle = query.trim().toLowerCase();
  const visibleGroups = groups.filter((group) => {
    if (filter !== 'all' && group.status !== filter) return false;
    if (!needle) return true;
    return `${group.title} ${group.brief}`.toLowerCase().includes(needle);
  });
  const filters: Array<[WorkgroupFilter, string]> = [
    ['all', '全部协作组'],
    ['working', '协作中'],
    ['awaiting_approval', '待你批准'],
    ['completed', '已完成'],
  ];

  return (
    <div className="page workgroups-page">
      <PageHeader
        eyebrow="TEAM WORKGROUPS"
        title="协作组"
        subtitle="由团队助手检查目标、匹配成员后拉起的 Bot 群组。每 10 轮提交与检查后，助手会停下来等待你的批准。"
      >
        <Link to="/agents" className="btn btn-secondary">
          <ArrowLeft size={16} />
          返回团队创建
        </Link>
      </PageHeader>

      <div className="workgroups-toolbar">
        <div className="filter-tabs" role="tablist" aria-label="按协作状态筛选">
          {filters.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              className={filter === id ? 'is-active' : ''}
              onClick={() => setFilter(id)}
            >
              {label}
              <span>{counts[id]}</span>
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索协作组…"
            aria-label="搜索协作组"
          />
        </label>
      </div>

      {visibleGroups.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={MessagesSquare}
            title={groups.length === 0 ? '还没有协作组' : '没有符合条件的协作组'}
            description={
              groups.length === 0
                ? '在团队创建页点「发起团队协作」，把工作交给团队助手，它会检查目标并拉起合适的 Bot 成员。'
                : '换一个筛选条件或关键词，或者回到团队创建页发起新的协作。'
            }
            action={
              groups.length === 0 ? (
                <Link to="/agents" className="btn btn-primary">
                  去团队创建
                </Link>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setFilter('all');
                    setQuery('');
                  }}
                >
                  清除筛选
                </button>
              )
            }
          />
        </div>
      ) : (
        <div className={cn('workgroup-grid', 'workgroup-grid-list')}>
          {visibleGroups.map((group) => (
            <WorkgroupCard key={group.id} group={group} agents={state.agents} />
          ))}
        </div>
      )}
    </div>
  );
}
