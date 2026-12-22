import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  CircleCheck,
  CircleAlert,
  CircleDot,
  Clock3,
  FileText,
  ListTodo,
  MessageSquarePlus,
  Plus,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  WandSparkles,
  Info,
} from 'lucide-react';
import { useApp } from '../state';
import { useStartChat } from '../hooks';
import { AgentAvatar } from '../components/AgentAvatar';
import { Sparkline } from '../components/Sparkline';
import { getToolIcon } from '../icons';
import {
  cn,
  formatDueDate,
  formatFullDate,
  formatNumber,
  localDateKey,
  relativeTime,
  shiftDateKey,
} from '../utils';
import type { LogEntry, TaskItem } from '../types';

function dateShort(key: string): string {
  const [, month, day] = key.split('-');
  return `${Number(month)}/${Number(day)}`;
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: { date: string; runs: number } }> }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <span>{point.date}</span>
      <strong>{formatNumber(point.runs)} <small>次运行</small></strong>
    </div>
  );
}

const LOG_ICONS: Record<string, typeof Info> = {
  success: CircleCheck,
  info: Info,
  warn: TriangleAlert,
  error: CircleAlert,
};

function ActivityIcon({ log }: { log: LogEntry }) {
  const Icon = LOG_ICONS[log.level] || Info;
  return (
    <span className={`activity-icon level-${log.level}`}>
      <Icon size={15} />
    </span>
  );
}

function priorityRank(task: TaskItem): number {
  const p = task.priority === 'high' ? 0 : task.priority === 'medium' ? 1 : 2;
  return p + (task.status === 'progress' ? -0.5 : 0);
}

export function OverviewPage() {
  const { state } = useApp();
  const [range, setRange] = useState<7 | 14>(7);
  const { startChat, creatingAgentId } = useStartChat();
  if (!state) return null;

  const { agents, tasks, logs, metrics, settings, tools, documents } = state;
  const now = new Date();
  const onlineAgents = agents.filter((agent) => agent.status === 'online');
  const openTasks = tasks.filter((task) => task.status !== 'done');
  const progressTasks = tasks.filter((task) => task.status === 'progress');
  const doneTasks = tasks.filter((task) => task.status === 'done');
  const avgSuccess =
    agents.length > 0
      ? agents.reduce((sum, agent) => sum + (agent.stats?.successRate || 0), 0) / agents.length
      : 0;
  const avgResponse =
    agents.length > 0
      ? agents.reduce((sum, agent) => sum + (agent.stats?.avgResponse || 0), 0) / agents.length
      : 0;

  const daily = metrics?.daily || [];
  const chartData = useMemo(
    () => daily.slice(-range).map((item) => ({ ...item, short: dateShort(item.date) })),
    [daily, range],
  );
  const rangeTotal = chartData.reduce((sum, item) => sum + item.runs, 0);
  const previous = daily.slice(-range * 2, -range);
  const previousTotal = previous.reduce((sum, item) => sum + item.runs, 0);
  const hasComparison = previous.length === range && previousTotal > 0;
  const growth = hasComparison ? ((rangeTotal - previousTotal) / previousTotal) * 100 : null;

  const todayKey = localDateKey();
  const todayRuns = daily.find((item) => item.date === todayKey)?.runs || 0;
  const yesterdayRuns = daily.find((item) => item.date === shiftDateKey(-1))?.runs || 0;
  const todayGrowth = yesterdayRuns > 0 ? ((todayRuns - yesterdayRuns) / yesterdayRuns) * 100 : null;
  const sparkRuns = chartData.map((item) => item.runs);

  const featuredAgents = useMemo(
    () =>
      [...agents]
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'online' ? -1 : 1;
          return (b.stats?.conversations || 0) - (a.stats?.conversations || 0);
        })
        .slice(0, 3),
    [agents],
  );

  const focusTasks = useMemo(
    () => [...openTasks].sort((a, b) => priorityRank(a) - priorityRank(b)).slice(0, 4),
    [openTasks],
  );
  const enabledDocs = documents.filter((doc) => doc.enabled).length;
  const enabledTools = tools.filter((tool) => tool.enabled).length;
  const toolMap = new Map(tools.map((tool) => [tool.id, tool]));

  return (
    <div className="page overview-page">
      <section className="overview-hero">
        <div className="hero-grid-bg" aria-hidden="true" />
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-copy">
          <div className="hero-meta">
            <span className="hero-live">
              <i />
              工作台实时在线
            </span>
            <span className="hero-date">{formatFullDate(now)}</span>
          </div>
          <h1>
            欢迎回来，{settings.ownerName}。
            <br />
            <span>今天想把什么交给 AI？</span>
          </h1>
          <p>
            {onlineAgents.length} 个智能体已就位，{progressTasks.length} 个任务正在推进。
            {' '}
            {settings.workspaceTagline}
          </p>
          <div className="hero-actions">
            <Link to="/chat" className="btn btn-lime">
              打开对话控制台
              <ArrowUpRight size={17} />
            </Link>
            <Link to="/tasks?new=1" className="btn btn-hero-ghost">
              <Plus size={16} />
              布置新任务
            </Link>
          </div>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit-core">
            <Bot size={34} strokeWidth={1.9} />
            <i />
          </div>
          {onlineAgents.slice(0, 6).map((agent, index) => {
            const positions = [
              { top: '6%', left: '28%' },
              { top: '22%', left: '76%' },
              { top: '62%', left: '89%' },
              { top: '85%', left: '42%' },
              { top: '66%', left: '1%' },
              { top: '19%', left: '2%' },
            ];
            return (
              <div
                key={agent.id}
                className="orbit-agent"
                style={{ ...positions[index % positions.length], animationDelay: `${index * 0.5}s` }}
              >
                <AgentAvatar agent={agent} size="md" variant="solid" />
              </div>
            );
          })}
          <div className="hero-float-card card-status">
            <span className="mini-live-dot" />
            <div>
              <small>运行状态</small>
              <strong>一切顺畅</strong>
            </div>
          </div>
          <div className="hero-float-card card-tasks">
            <span className="float-icon">
              <WandSparkles size={15} />
            </span>
            <div>
              <small>正在推进</small>
              <strong>{progressTasks.length} 个任务</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="kpi-grid" aria-label="工作台关键指标">
        <article className="kpi-card kpi-lime">
          <div className="kpi-head">
            <span className="kpi-label">在线智能体</span>
            <span className="kpi-icon tone-lime">
              <Bot size={18} />
            </span>
          </div>
          <div className="kpi-value">
            {onlineAgents.length}
            <small>/ {agents.length}</small>
          </div>
          <div className="kpi-foot">
            <span className="kpi-note">
              <i className="dot-green" />
              {onlineAgents.length} 个在线 · {agents.length - onlineAgents.length} 个已暂停
            </span>
            <div className="kpi-avatar-stack">
              {onlineAgents.slice(0, 3).map((agent) => (
                <AgentAvatar key={agent.id} agent={agent} size="xs" variant="solid" />
              ))}
            </div>
          </div>
        </article>

        <article className="kpi-card kpi-amber">
          <div className="kpi-head">
            <span className="kpi-label">待推进任务</span>
            <span className="kpi-icon tone-amber">
              <ListTodo size={18} />
            </span>
          </div>
          <div className="kpi-value">
            {openTasks.length}
            <small>项</small>
          </div>
          <div className="kpi-foot">
            <span className="kpi-note">
              <Clock3 size={13} />
              {progressTasks.length} 项进行中 · {doneTasks.length} 项已完成
            </span>
            <div className="kpi-progress-dots" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((dot) => (
                <i key={dot} className={dot < Math.min(6, progressTasks.length + 1) ? 'is-on' : ''} />
              ))}
            </div>
          </div>
        </article>

        <article className="kpi-card kpi-blue">
          <div className="kpi-head">
            <span className="kpi-label">今日运行次数</span>
            <span className="kpi-icon tone-blue">
              <Sparkles size={18} />
            </span>
          </div>
          <div className="kpi-value">{formatNumber(todayRuns)}</div>
          <div className="kpi-foot">
            <span className={cn('kpi-trend', todayGrowth !== null && todayGrowth < 0 && 'is-down')}>
              {todayGrowth !== null && todayGrowth < 0 ? <TrendingDown size={13} /> : <TrendingUp size={13} />}
              {todayGrowth === null ? '保持稳定' : `${todayGrowth >= 0 ? '+' : ''}${todayGrowth.toFixed(1)}%`}
              <small>较昨日</small>
            </span>
            <Sparkline data={sparkRuns} color="#496F8C" width={78} height={30} />
          </div>
        </article>

        <article className="kpi-card kpi-violet">
          <div className="kpi-head">
            <span className="kpi-label">平均成功率</span>
            <span className="kpi-icon tone-violet">
              <ShieldCheck size={18} />
            </span>
          </div>
          <div className="kpi-value">
            {avgSuccess.toFixed(1)}
            <small>%</small>
          </div>
          <div className="kpi-foot">
            <span className="kpi-note">
              <TrendingUp size={13} />
              平均响应 {avgResponse.toFixed(1)}s
            </span>
            <Sparkline
              data={agents.map((agent) => agent.stats?.successRate || 0).slice(-7)}
              color="#7B69C7"
              width={78}
              height={30}
            />
          </div>
        </article>
      </section>

      <div className="overview-top-grid">
        <section className="card chart-card">
          <div className="card-head">
            <div>
              <span className="card-kicker">运行脉搏</span>
              <h2>工作台运行趋势</h2>
            </div>
            <div className="segmented" role="tablist" aria-label="统计范围">
              {[7, 14].map((days) => (
                <button
                  key={days}
                  type="button"
                  role="tab"
                  aria-selected={range === days}
                  className={range === days ? 'is-active' : ''}
                  onClick={() => setRange(days as 7 | 14)}
                >
                  近 {days} 天
                </button>
              ))}
            </div>
          </div>
          <div className="chart-summary">
            <div className="chart-total">
              <strong>{formatNumber(rangeTotal)}</strong>
              <span>次运行</span>
            </div>
            {growth !== null ? (
              <span className={cn('chart-delta', growth < 0 && 'is-down')}>
                {growth >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                {growth >= 0 ? '+' : ''}
                {growth.toFixed(1)}% <small>较上一个 {range} 天</small>
              </span>
            ) : (
              <span className="chart-delta is-neutral">{range} 天累计运行</span>
            )}
            <span className="chart-legend">
              <i />
              智能体运行次数
            </span>
          </div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height={238}>
              <AreaChart data={chartData} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="runsArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#B8E765" stopOpacity={0.6} />
                    <stop offset="65%" stopColor="#D7F1A5" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="#F4F8EC" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 6" vertical={false} stroke="#E8EDE4" />
                <XAxis
                  dataKey="short"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11.5, fill: '#839087', fontWeight: 600 }}
                  dy={10}
                  interval="preserveStartEnd"
                  minTickGap={16}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tick={{ fontSize: 11.5, fill: '#8A968E', fontWeight: 500 }}
                  tickCount={4}
                  allowDecimals={false}
                />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: '#7C9E4A', strokeWidth: 1, strokeDasharray: '4 4' }} />
                <Area
                  type="monotone"
                  dataKey="runs"
                  stroke="#385438"
                  strokeWidth={2.6}
                  fill="url(#runsArea)"
                  dot={false}
                  activeDot={{ r: 5, fill: '#C6F16D', stroke: '#203C2F', strokeWidth: 2.5 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-foot">
            <span><i className="legend-dot legend-lime" /> 演示模式与真实对话均计入运行次数</span>
            <span>数据实时更新</span>
          </div>
        </section>

        <section className="card activity-card">
          <div className="card-head">
            <div>
              <span className="card-kicker">LIVE FEED</span>
              <h2>实时动态</h2>
            </div>
            <Link to="/logs" className="text-link">
              全部日志
              <ArrowRight size={14} />
            </Link>
          </div>
          <div className="activity-list">
            {logs.slice(0, 5).map((log) => (
              <article key={log.id} className="activity-item">
                <ActivityIcon log={log} />
                <div className="activity-copy">
                  <div className="activity-title">
                    <strong>{log.event}</strong>
                    <time>{relativeTime(log.createdAt)}</time>
                  </div>
                  <p>{log.message}</p>
                </div>
              </article>
            ))}
          </div>
          <div className="activity-foot">
            <span className="activity-pulse">
              <i />
              系统已自动记录 {logs.length} 条运行事件
            </span>
          </div>
        </section>
      </div>

      <section className="squad-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">YOUR AI SQUAD</span>
            <h2>你的智能体小队</h2>
            <p>每位搭档都有自己的专长、工具与工作准则。</p>
          </div>
          <Link to="/agents" className="text-link">
            管理全部 {agents.length} 个
            <ArrowRight size={15} />
          </Link>
        </div>
        <div className="overview-agent-grid">
          {featuredAgents.map((agent) => {
            const availableTools = agent.tools
              .map((id) => toolMap.get(id))
              .filter((tool) => tool && tool.enabled)
              .slice(0, 3);
            return (
              <article
                key={agent.id}
                className="overview-agent-card"
                style={{ ['--agent-color' as string]: agent.color }}
              >
                <div className="overview-agent-top">
                  <AgentAvatar agent={agent} size="lg" showStatus />
                  <div className="overview-agent-id">
                    <div className="overview-agent-name">
                      <h3>{agent.name}</h3>
                      <span className={cn('status-pill', agent.status === 'online' ? 'is-online' : 'is-paused')}>
                        <i />
                        {agent.status === 'online' ? '在线' : '已暂停'}
                      </span>
                    </div>
                    <p>{agent.role}</p>
                  </div>
                  <span className="overview-agent-arrow">
                    <ArrowUpRight size={18} />
                  </span>
                </div>
                <p className="overview-agent-desc">{agent.description}</p>
                <div className="overview-agent-tools">
                  {availableTools.length > 0 ? (
                    availableTools.map((tool) => {
                      const Icon = getToolIcon(tool!.icon);
                      return (
                        <span key={tool!.id} className="tool-chip">
                          <Icon size={13} />
                          {tool!.name}
                        </span>
                      );
                    })
                  ) : (
                    <span className="tool-chip is-muted">暂无可用工具</span>
                  )}
                  {agent.tools.length > availableTools.length && (
                    <span className="tool-chip is-more">+{agent.tools.length - availableTools.length}</span>
                  )}
                </div>
                <div className="overview-agent-foot">
                  <div className="overview-agent-stats">
                    <span>
                      <strong>{agent.stats.conversations}</strong> 次对话
                    </span>
                    <i />
                    <span>
                      <strong>{agent.stats.successRate}%</strong> 成功率
                    </span>
                  </div>
                  <button
                    type="button"
                    className="agent-chat-btn"
                    disabled={agent.status !== 'online' || creatingAgentId === agent.id}
                    onClick={() => void startChat(agent.id)}
                  >
                    <MessageSquarePlus size={15} />
                    {creatingAgentId === agent.id ? '正在开启…' : '发起对话'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="overview-bottom-grid">
        <section className="card focus-card">
          <div className="card-head">
            <div>
              <span className="card-kicker">FOCUS</span>
              <h2>任务聚焦</h2>
            </div>
            <Link to="/tasks" className="text-link">
              打开任务看板
              <ArrowRight size={14} />
            </Link>
          </div>
          <div className="focus-list">
            {focusTasks.map((task) => {
              const agent = agents.find((item) => item.id === task.agentId);
              const due = formatDueDate(task.due);
              return (
                <Link key={task.id} to={`/tasks?task=${task.id}`} className="focus-row">
                  <span className={`focus-lead ${task.status === 'progress' ? 'is-progress' : ''}`}>
                    {task.status === 'progress' ? <CircleDot size={17} /> : <span className="focus-open-ring" />}
                  </span>
                  <div className="focus-main">
                    <div className="focus-title-line">
                      <strong>{task.title}</strong>
                      <span className={cn('priority-tag', `priority-${task.priority}`)}>
                        {task.priority === 'high' ? '高' : task.priority === 'medium' ? '中' : '低'}
                      </span>
                    </div>
                    <div className="focus-meta">
                      {agent ? (
                        <span className="focus-agent">
                          <AgentAvatar agent={agent} size="xs" />
                          {agent.name}
                        </span>
                      ) : (
                        <span className="focus-agent is-unassigned">未分配</span>
                      )}
                      <span className={cn('focus-due', (due.tone === 'urgent' || due.tone === 'overdue') && 'is-urgent')}>
                        <Clock3 size={12} />
                        {due.label}
                      </span>
                    </div>
                  </div>
                  <div className="focus-progress">
                    <div className="focus-progress-label">
                      <span>{task.status === 'progress' ? '进行中' : '待处理'}</span>
                      <strong>{task.progress}%</strong>
                    </div>
                    <div className="progress-track">
                      <span style={{ width: `${task.progress}%` }} />
                    </div>
                  </div>
                  <ArrowRight size={16} className="focus-arrow" />
                </Link>
              );
            })}
            {focusTasks.length === 0 && (
              <div className="focus-empty">
                <CircleCheck size={22} />
                <p>太棒了，所有任务都已交付。新的想法可以随时交给智能体。</p>
              </div>
            )}
          </div>
        </section>

        <section className="launchpad">
          <div className="launchpad-glow" aria-hidden="true" />
          <div className="launchpad-head">
            <span className="launchpad-kicker">
              <WandSparkles size={15} />
              QUICK LAUNCH
            </span>
            <h2>让下一次协作<br />更顺手一点。</h2>
            <p>已启用 {enabledTools} 项工具，{enabledDocs} 篇知识随时待命。</p>
          </div>
          <div className="launchpad-links">
            <Link to="/agents?new=1" className="launchpad-link">
              <span className="launchpad-icon"><Bot size={17} /></span>
              <span><strong>创建新智能体</strong><small>给团队添一位新搭档</small></span>
              <ArrowUpRight size={16} />
            </Link>
            <Link to="/knowledge?new=1" className="launchpad-link">
              <span className="launchpad-icon"><FileText size={17} /></span>
              <span><strong>沉淀一份知识</strong><small>让回答更懂你的业务</small></span>
              <ArrowUpRight size={16} />
            </Link>
            <Link to="/tasks?new=1" className="launchpad-link">
              <span className="launchpad-icon"><ListTodo size={17} /></span>
              <span><strong>布置一个新任务</strong><small>把想法变成交付物</small></span>
              <ArrowUpRight size={16} />
            </Link>
          </div>
          <div className="launchpad-foot">
            <ShieldCheck size={14} />
            本地优先 · 数据保存在你的工作区
          </div>
        </section>
      </div>
    </div>
  );
}
