import type { CSSProperties } from 'react';
import { getAgentIcon } from '../icons';
import type { Agent } from '../types';
import { cn } from '../utils';

interface AgentAvatarProps {
  agent?: (Pick<Agent, 'name' | 'color' | 'icon'> & { status?: Agent['status'] }) | null;
  color?: string;
  icon?: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  variant?: 'soft' | 'solid';
  showStatus?: boolean;
  className?: string;
}

const SIZES: Record<NonNullable<AgentAvatarProps['size']>, number> = {
  xs: 22,
  sm: 30,
  md: 42,
  lg: 52,
  xl: 72,
  '2xl': 96,
};

export function AgentAvatar({
  agent,
  color = '#5B8FF9',
  icon = 'sparkles',
  name = '',
  size = 'md',
  variant = 'soft',
  showStatus = false,
  className,
}: AgentAvatarProps) {
  const Icon = getAgentIcon(agent?.icon ?? icon);
  const actualColor = agent?.color || color;
  const isPaused = agent?.status === 'paused';
  const px = SIZES[size];
  const style = {
    '--agent-color': actualColor,
    width: px,
    height: px,
    borderRadius: Math.max(8, Math.round(px * 0.3)),
  } as CSSProperties;

  return (
    <span
      className={cn(
        'agent-avatar',
        `agent-avatar-${variant}`,
        showStatus && 'has-status',
        isPaused && 'is-paused',
        className,
      )}
      style={style}
      role="img"
      aria-label={agent?.name || name || '智能体头像'}
    >
      <Icon size={Math.round(px * 0.48)} strokeWidth={2.15} aria-hidden="true" />
      {showStatus && <i className="agent-avatar-status" />}
    </span>
  );
}
