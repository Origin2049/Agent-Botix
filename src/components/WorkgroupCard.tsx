import { Link } from 'react-router-dom';
import { Clock3 } from 'lucide-react';
import { AgentAvatar } from './AgentAvatar';
import type { Agent, WorkGroup } from '../types';
import { cn, relativeTime, truncate } from '../utils';

export const WORKGROUP_STATUS: Record<
  WorkGroup['status'],
  { label: string; short: string }
> = {
  working: { label: '协作中', short: '自动推进中' },
  awaiting_approval: { label: '待你批准', short: '等待批准后继续' },
  completed: { label: '已完成', short: '协作已结束' },
};

interface WorkgroupCardProps {
  group: WorkGroup;
  agents: Agent[];
}

export function WorkgroupCard({ group, agents }: WorkgroupCardProps) {
  const assistant = agents.find((agent) => agent.id === group.assistantId);
  const members = group.memberIds
    .map((id) => agents.find((agent) => agent.id === id))
    .filter((agent): agent is Agent => Boolean(agent));
  const status = WORKGROUP_STATUS[group.status];
  const currentRound =
    group.status === 'completed'
      ? `共 ${group.totalRounds} 轮`
      : group.status === 'awaiting_approval'
        ? '10 / 10 轮已完成'
        : `第 ${Math.min(group.roundInBatch + 1, 10)} / 10 轮`;

  return (
    <Link
      to={`/workgroups/${group.id}`}
      className={cn('workgroup-card', `is-${group.status}`)}
      aria-label={`打开协作组：${group.title}`}
    >
      <div className="workgroup-card-top">
        <span className="workgroup-status">
          <i />
          {status.label}
        </span>
        <span className="workgroup-round">{currentRound}</span>
      </div>
      <h3>{group.title}</h3>
      <p className="workgroup-card-brief">{truncate(group.brief, 110)}</p>
      <div className="workgroup-card-team">
        {assistant && (
          <span className="workgroup-card-assistant" title={`${assistant.name} · 团队助手`}>
            <AgentAvatar agent={assistant} size="xs" />
            助手 {assistant.name}
          </span>
        )}
        <span className="workgroup-card-members">
          {members.slice(0, 3).map((agent) => (
            <AgentAvatar key={agent.id} agent={agent} size="xs" className="workgroup-card-avatar" />
          ))}
          <span>{members.length} 位成员</span>
        </span>
      </div>
      <div className="workgroup-card-foot">
        <span>
          <Clock3 size={12} />
          {relativeTime(group.updatedAt)}更新
        </span>
        <span>{status.short}</span>
      </div>
    </Link>
  );
}
