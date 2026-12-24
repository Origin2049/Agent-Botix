import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Bot, CircleAlert, RefreshCw } from 'lucide-react';
import { useApp } from '../state';
import { cn } from '../utils';
import { isEmbedded } from '../runtime';
import { CommandPalette } from './CommandPalette';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

function LoadingScreen() {
  return (
    <div className="boot-screen">
      <div className="boot-glow" />
      <div className="boot-brand">
        <span className="brand-mark boot-mark">
          <Bot size={26} strokeWidth={2.3} />
          <i className="brand-spark" />
        </span>
        <div>
          <strong>Agent Bot</strong>
          <small>WORKBENCH</small>
        </div>
      </div>
      <div className="boot-line">
        <span />
      </div>
      <p>正在装配你的工作台…</p>
    </div>
  );
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="boot-screen">
      <div className="boot-error-card">
        <span className="boot-error-icon">
          <CircleAlert size={26} />
        </span>
        <h1>暂时无法载入工作台</h1>
        <p>{message}</p>
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          <RefreshCw size={16} />
          重新加载
        </button>
      </div>
    </div>
  );
}

export function Layout() {
  const { state, loading, error, refresh } = useApp();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setSidebarOpen(false);
    if (!location.pathname.startsWith('/chat')) {
      if (isEmbedded()) mainRef.current?.scrollTo({ top: 0 });
      else window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [location.pathname]);

  useEffect(() => {
    if (isEmbedded()) return;
    const labels: Array<[string, string]> = [
      ['/', '作战大屏'],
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
    const current = labels.find(([prefix]) =>
      prefix === '/' ? location.pathname === '/' : location.pathname.startsWith(prefix),
    );
    document.title = current
      ? `${current[1]} · Agent Bot 工作台`
      : '页面未找到 · Agent Bot 工作台';
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (loading && !state) return <LoadingScreen />;
  if (error && !state) return <ErrorScreen message={error} onRetry={() => void refresh()} />;
  if (!state) return <LoadingScreen />;

  const isChat = location.pathname.startsWith('/chat');

  return (
    <div className="app-shell">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      {sidebarOpen && (
        <button
          type="button"
          className="sidebar-scrim"
          aria-label="关闭导航"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <div className="app-main">
        <Topbar onOpenMenu={() => setSidebarOpen(true)} onOpenSearch={() => setSearchOpen(true)} />
        <main ref={mainRef} className={cn('page-content', isChat && 'chat-content')}>
          <Outlet />
        </main>
      </div>
      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
