import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bell,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Info,
  Menu,
  Search,
  TriangleAlert,
} from 'lucide-react';
import { useApp } from '../state';
import { relativeTime } from '../utils';

interface TopbarProps {
  onOpenMenu: () => void;
  onOpenSearch: () => void;
}

const PAGE_LABELS: Array<[string, string]> = [
  ['/agents', '团队创建'],
  ['/chat', '对话测试'],
  ['/tasks', '任务中心'],
  ['/workgroups', '协作组'],
  ['/tools', 'Skill 管理'],
  ['/plugins', '插件管理'],
  ['/knowledge', '知识库'],
  ['/artifacts', '产物空间'],
  ['/logs', '运行日志'],
  ['/settings', '设置'],
];

function getCurrentLabel(pathname: string): string {
  const match = PAGE_LABELS.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return match ? match[1] : '作战大屏';
}

export function Topbar({ onOpenMenu, onOpenSearch }: TopbarProps) {
  const { state } = useApp();
  const location = useLocation();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [seen, setSeen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNotificationsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!notificationsOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotificationsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [notificationsOpen]);

  if (!state) return null;
  const { settings, logs, agents } = state;
  const recentLogs = logs.slice(0, 5);
  const currentLabel = getCurrentLabel(location.pathname);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="icon-btn mobile-menu-btn" onClick={onOpenMenu} aria-label="打开导航菜单">
          <Menu size={20} />
        </button>
        <div className="topbar-crumbs" aria-label="当前位置">
          <Link to="/" className="crumb-root">
            {settings.workspaceName}
          </Link>
          <ChevronRight size={14} className="crumb-sep" aria-hidden="true" />
          <span className="crumb-current">{currentLabel}</span>
        </div>
      </div>

      <div className="topbar-right">
        <button type="button" className="search-trigger" onClick={onOpenSearch} aria-label="打开命令面板">
          <Search size={16} />
          <span>搜索智能体、任务…</span>
          <kbd>Ctrl K</kbd>
        </button>

        <div className="notif-wrap" ref={notifRef}>
          <button
            type="button"
            className="icon-btn topbar-icon-btn"
            aria-label={notificationsOpen ? '关闭通知' : '查看通知'}
            aria-expanded={notificationsOpen}
            onClick={() => {
              setNotificationsOpen((value) => !value);
              setSeen(true);
            }}
          >
            <Bell size={18} />
            {!seen && <span className="notif-dot" />}
          </button>
          {notificationsOpen && (
            <div className="notif-popover" role="dialog" aria-label="最近动态">
                <div className="notif-head">
                  <strong>最近动态</strong>
                  <span>{logs.length} 条记录</span>
                </div>
                <div className="notif-list">
                  {recentLogs.map((log) => {
                    const Icon =
                      log.level === 'success'
                        ? CircleCheck
                        : log.level === 'error'
                          ? CircleAlert
                          : log.level === 'warn'
                            ? TriangleAlert
                            : Info;
                    return (
                      <Link
                        key={log.id}
                        to="/logs"
                        className="notif-item"
                        onClick={() => setNotificationsOpen(false)}
                      >
                        <span className={`notif-glyph level-${log.level}`}>
                          <Icon size={15} />
                        </span>
                        <span className="notif-copy">
                          <strong>{log.event}</strong>
                          <span>{log.message}</span>
                          <small>{relativeTime(log.createdAt)}</small>
                        </span>
                      </Link>
                    );
                  })}
                </div>
                <Link to="/logs" className="notif-foot" onClick={() => setNotificationsOpen(false)}>
                  查看全部运行日志
                  <ChevronRight size={14} />
                </Link>
            </div>
          )}
        </div>

        <Link to="/settings" className="topbar-profile" title="打开工作区设置" aria-label="打开工作区设置">
          <span className="topbar-avatar">{settings.ownerName.slice(0, 1)}</span>
          <span className="topbar-profile-copy">
            <strong>{settings.ownerName}</strong>
            <small>{agents.filter((agent) => agent.status === 'online').length} 个智能体在线</small>
          </span>
        </Link>
      </div>
    </header>
  );
}
