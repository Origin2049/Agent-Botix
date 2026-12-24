import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Layout } from './components/Layout';
import { ChatPage } from './pages/Chat';
import { AgentsPage } from './pages/Agents';
import { ArtifactSpaceDetailPage } from './pages/ArtifactSpaceDetail';
import { ArtifactsPage } from './pages/Artifacts';
import { KnowledgePage } from './pages/Knowledge';
import { LogsPage } from './pages/Logs';
import { BattleDashboardPage } from './pages/BattleDashboard';
import { PluginsPage } from './pages/Plugins';
import { SettingsPage } from './pages/Settings';
import { TasksPage } from './pages/Tasks';
import { ToolsPage } from './pages/Tools';
import { WorkgroupDetailPage } from './pages/WorkgroupDetail';
import { WorkgroupsPage } from './pages/Workgroups';

function NotFoundPage() {
  return (
    <div className="not-found-page">
      <div className="not-found-icon">
        <Compass size={30} strokeWidth={1.7} />
      </div>
      <span className="eyebrow">404 · LOST IN WORKSPACE</span>
      <h1>这条路径还没有被探索过。</h1>
      <p>你访问的页面不存在，可能是链接写错了，或者它已经搬到了别处。</p>
      <Link to="/" className="btn btn-primary">
        <ArrowLeft size={16} />
        回到作战大屏
      </Link>
    </div>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<BattleDashboardPage />} />
        <Route path="agents" element={<AgentsPage />} />
        <Route path="chat" element={<ChatPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="workgroups" element={<WorkgroupsPage />} />
        <Route path="workgroups/:groupId" element={<WorkgroupDetailPage />} />
        <Route path="tools" element={<ToolsPage />} />
        <Route path="plugins" element={<PluginsPage />} />
        <Route path="knowledge" element={<KnowledgePage />} />
        <Route path="artifacts" element={<ArtifactsPage />} />
        <Route path="artifacts/:spaceId" element={<ArtifactSpaceDetailPage />} />
        <Route path="logs" element={<LogsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
