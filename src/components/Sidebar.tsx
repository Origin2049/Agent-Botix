import { NavLink, Link } from 'react-router-dom';
import {
  Blocks,
  BookOpen,
  Bot,
  ChevronRight,
  ChevronsUpDown,
  ListTodo,
  Puzzle,
  Sparkles,
  UsersRound,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useApp } from '../state';
import { cn, formatNumber } from '../utils';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

interface NavItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  badge?: string | number;
  onNavigate?: () => void;
}

function NavItem({ to, label, icon: Icon, end, badge, onNavigate }: NavItemProps) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) => cn('nav-item', isActive && 'active')}
      onClick={onNavigate}
      title={label}
    >
      <span className="nav-icon">
        <Icon size={19} strokeWidth={2} />
      </span>
      <span className="nav-label">{label}</span>
      {badge !== undefined && <span className="nav-badge">{badge}</span>}
    </NavLink>
  );
}

export function Sidebar({ open, onClose }: SidebarProps) {
  const { state } = useApp();
  if (!state) return null;
  const { settings, agents, tasks } = state;

  const openTasks = tasks.filter((task) => task.status !== 'done').length;
  const totalTokens = agents.reduce((sum, agent) => sum + (agent.stats?.tokens || 0), 0);
  const tokenLimit = 1_500_000;
  const usage = Math.max(2, Math.min(100, Math.round((totalTokens / tokenLimit) * 100)));

  return (
    <aside className={cn('sidebar', open && 'is-open')}>
      <div className="sidebar-top">
        <Link to="/" className="brand" onClick={onClose} aria-label="Agent Bot 工作台首页">
          <span className="brand-mark" aria-hidden="true">
            <Bot size={22} strokeWidth={2.35} />
            <i className="brand-spark" />
          </span>
          <span className="brand-type">
            <strong>Agent Bot</strong>
            <em>WORKBENCH</em>
          </span>
        </Link>
        <button type="button" className="icon-btn sidebar-close" onClick={onClose} aria-label="关闭导航">
          <X size={18} />
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="主导航">
        <div className="nav-group">
          <NavItem to="/agents" label="团队创建" icon={Sparkles} onNavigate={onClose} />
          <NavItem
            to="/tasks"
            label="任务中心"
            icon={ListTodo}
            badge={openTasks || undefined}
            onNavigate={onClose}
          />
          <NavItem to="/tools" label="Skill 管理" icon={Blocks} onNavigate={onClose} />
          <NavItem to="/plugins" label="插件管理" icon={Puzzle} onNavigate={onClose} />
          <NavItem to="/knowledge" label="知识库" icon={BookOpen} badge={state.documents.length} onNavigate={onClose} />
          <NavLink
            to="/settings"
            className={({ isActive }) => cn('nav-item team-switch-item', isActive && 'active')}
            onClick={onClose}
            title={`团队切换 · ${settings.workspaceName}`}
          >
            <span className="nav-icon">
              <UsersRound size={19} strokeWidth={2} />
            </span>
            <span className="nav-label">团队切换</span>
            <ChevronsUpDown className="nav-trailing" size={15} aria-hidden="true" />
          </NavLink>
        </div>
      </nav>

      <section className="sidebar-members" aria-label="Bot 成员展示">
        <div className="sidebar-members-head">
          <span>Bot 成员</span>
          <span className="sidebar-members-count">
            <i className="status-dot is-live" />
            {agents.filter((agent) => agent.status === 'online').length} 在线
          </span>
        </div>
        <div className="sidebar-members-list">
          {agents.map((agent) => (
            <Link
              key={agent.id}
              to={`/chat?agent=${encodeURIComponent(agent.id)}`}
              className="sidebar-member"
              onClick={onClose}
              title={`和 ${agent.name} · ${agent.role} 聊天`}
              aria-label={`和 ${agent.name} · ${agent.role} 聊天`}
            >
              <span
                className="sidebar-member-avatar"
                style={{ color: agent.color, background: `${agent.color}24` }}
                aria-hidden="true"
              >
                {agent.name.slice(0, 1)}
              </span>
              <span className="sidebar-member-copy">
                <strong>{agent.name}</strong>
                <small>{agent.role}</small>
              </span>
              <span
                className={cn('sidebar-member-state', agent.status === 'online' && 'is-online')}
                title={agent.status === 'online' ? '在线' : '已暂停'}
              />
            </Link>
          ))}
          {agents.length === 0 && (
            <Link to="/agents?new=1" className="sidebar-member sidebar-member-empty" onClick={onClose}>
              <span>还没有 Bot 成员，去团队创建添加一位 →</span>
            </Link>
          )}
        </div>
        <Link to="/agents" className="sidebar-members-more" onClick={onClose}>
          查看全部成员
          <ChevronRight size={12} aria-hidden="true" />
        </Link>
      </section>

      <div className="usage-card">
        <div className="usage-top">
          <span className="usage-label">Token 实时消耗</span>
          <span className="usage-value">{usage}%</span>
        </div>
        <div className="usage-bar" aria-hidden="true">
          <span style={{ width: `${usage}%` }} />
        </div>
        <div className="usage-foot">
          <span>{formatNumber(totalTokens)} / 1.5M</span>
          <Link to="/settings" onClick={onClose}>
            查看设置
          </Link>
        </div>
      </div>
    </aside>
  );
}
