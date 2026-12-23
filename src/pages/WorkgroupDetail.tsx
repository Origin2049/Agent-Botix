import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Clock3,
  LoaderCircle,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from 'lucide-react';
import { api } from '../api';
import { AgentAvatar } from '../components/AgentAvatar';
import { EmptyState } from '../components/EmptyState';
import { Markdown } from '../components/Markdown';
import { PageHeader } from '../components/PageHeader';
import { Switch } from '../components/Switch';
import { WORKGROUP_STATUS } from '../components/WorkgroupCard';
import { useApp } from '../state';
import { useToast } from '../toast';
import type { Agent, WorkgroupMessage } from '../types';
import { cn, formatNumber, relativeTime } from '../utils';

function messageAuthor(
  message: WorkgroupMessage,
  agents: Agent[],
  assistant: Agent | undefined,
  ownerName: string,
): { name: string; note: string; agent?: Agent; isUser?: boolean } {
  if (message.role === 'user') {
    return { name: ownerName || '你', note: '你的决定', isUser: true };
  }
  if (message.role === 'assistant') {
    const agent = assistant || agents.find((item) => item.id === message.authorId);
    return { name: agent?.name || '助手 Bot', note: '团队助手', agent };
  }
  if (message.role === 'member') {
    const agent = agents.find((item) => item.id === message.authorId);
    return { name: agent?.name || 'Bot 成员', note: agent?.role || '团队成员', agent };
  }
  return { name: '系统', note: '协作记录' };
}

export function WorkgroupDetailPage() {
  const { groupId } = useParams();
  const { state, applyState } = useApp();
  const { toast } = useToast();
  const [auto, setAuto] = useState(true);
  const [advanceError, setAdvanceError] = useState('');
  const [busyAction, setBusyAction] = useState<'approve' | 'complete' | null>(null);
  const advancing = useRef(false);
  const feedRef = useRef<HTMLDivElement>(null);

  const group = state?.workgroups.find((item) => item.id === groupId) || null;
  const assistant = state?.agents.find((agent) => agent.id === group?.assistantId) ||
    state?.agents.find((agent) => agent.kind === 'assistant');
  const members = useMemo(
    () =>
      (group?.memberIds || [])
        .map((id) => state?.agents.find((agent) => agent.id === id))
        .filter((agent): agent is Agent => Boolean(agent)),
    [group?.memberIds, state?.agents],
  );

  useEffect(() => {
    setAuto(true);
    setAdvanceError('');
    setBusyAction(null);
  }, [groupId]);

  const advance = useCallback(async () => {
    if (!group || group.status !== 'working' || advancing.current) return;
    advancing.current = true;
    try {
      const response = await api.advanceWorkgroup(group.id);
      applyState(response);
      setAdvanceError('');
    } catch (error) {
      setAdvanceError(error instanceof Error ? error.message : '推进协作时出现错误，请稍后重试。');
      setAuto(false);
    } finally {
      advancing.current = false;
    }
  }, [applyState, group]);

  useEffect(() => {
    if (!group || group.status !== 'working' || !auto) return;
    const timer = window.setTimeout(() => {
      void advance();
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [advance, auto, group]);

  useEffect(() => {
    if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [group?.messages.length]);

  const approve = async () => {
    if (!group || busyAction) return;
    setBusyAction('approve');
    setAdvanceError('');
    try {
      const response = await api.approveWorkgroup(group.id);
      applyState(response);
      setAuto(true);
      toast('已批准继续，助手将开启下一批 10 轮协作');
    } catch (error) {
      setAdvanceError(error instanceof Error ? error.message : '批准失败，请稍后重试。');
    } finally {
      setBusyAction(null);
    }
  };

  const complete = async () => {
    if (!group || busyAction) return;
    setBusyAction('complete');
    try {
      const response = await api.completeWorkgroup(group.id);
      applyState(response);
      setAuto(false);
      toast('这次协作已结束，已有成果保留在协作记录中');
    } catch (error) {
      setAdvanceError(error instanceof Error ? error.message : '结束协作失败，请稍后重试。');
    } finally {
      setBusyAction(null);
    }
  };

  if (!state) return null;
  if (!group) {
    return (
      <div className="page workgroup-detail-page">
        <div className="card">
          <EmptyState
            icon={UsersRound}
            title="找不到这个协作组"
            description="它可能已经被删除，或者链接不正确。请返回协作组列表重新选择。"
            action={
              <Link to="/workgroups" className="btn btn-primary">
                返回协作组
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const status = WORKGROUP_STATUS[group.status];
  const currentRound = group.rounds[group.rounds.length - 1] || null;
  const pendingReport = group.reports[group.reports.length - 1] || null;
  const currentBatch = group.batchesApproved + 1;
  const currentRoundIndex = Math.min(group.roundInBatch + 1, 10);
  const lastAuthor = (message: WorkgroupMessage) =>
    messageAuthor(message, state.agents, assistant, state.settings.ownerName);

  return (
    <div className="page workgroup-detail-page">
      <Link to="/workgroups" className="back-link">
        <ArrowLeft size={15} />
        所有协作组
      </Link>
      <PageHeader
        eyebrow={`TEAM WORKGROUP · 第 ${currentBatch} 批`}
        title={group.title}
        subtitle={group.brief}
      >
        <span className={cn('workgroup-status workgroup-detail-status', `is-${group.status}`)}>
          <i />
          {status.label}
        </span>
      </PageHeader>

      <div className="workgroup-members-bar">
        <div className="workgroup-assistant-chip">
          {assistant && <AgentAvatar agent={assistant} size="sm" showStatus />}
          <span>
            <strong>{assistant?.name || '助手 Bot'} · 团队助手</strong>
            <small>检查目标、分工、每轮验收并跟进汇报</small>
          </span>
        </div>
        <span className="workgroup-plus" aria-hidden="true">
          +
        </span>
        <div className="workgroup-member-chips">
          {members.map((agent) => (
            <span className="workgroup-member-chip" key={agent.id}>
              <AgentAvatar agent={agent} size="xs" />
              {agent.name}
            </span>
          ))}
        </div>
        <span className="workgroup-member-count">{members.length} 位协作成员</span>
      </div>

      {group.status === 'awaiting_approval' && pendingReport && (
        <section className="workgroup-approval" aria-label="等待你的批准">
          <span className="workgroup-approval-icon">
            <ShieldCheck size={24} />
          </span>
          <div className="workgroup-approval-copy">
            <span className="workgroup-approval-kicker">10 / 10 轮已完成 · 等待你的批准</span>
            <h2>{pendingReport.title}</h2>
            <p>{pendingReport.summary}</p>
            <ul>
              {pendingReport.highlights.map((highlight) => (
                <li key={highlight}>{highlight}</li>
              ))}
            </ul>
            <div className="workgroup-approval-next">
              <strong>批准后才会继续</strong>
              {pendingReport.nextFocus.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </div>
          </div>
          <div className="workgroup-approval-actions">
            <button type="button" className="btn btn-primary" onClick={() => void approve()} disabled={Boolean(busyAction)}>
              {busyAction === 'approve' ? <LoaderCircle size={16} className="spin" /> : <ShieldCheck size={16} />}
              {busyAction === 'approve' ? '正在批准…' : '批准并继续下一批'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void complete()}
              disabled={Boolean(busyAction)}
            >
              {busyAction === 'complete' ? <LoaderCircle size={16} className="spin" /> : '结束协作'}
            </button>
            <small>批准后开启第 {currentBatch + 1} 批；仍是 10 轮一批。</small>
          </div>
        </section>
      )}

      {group.status === 'completed' && (
        <section className="workgroup-complete-banner">
          <CheckCircle2 size={20} />
          <div>
            <strong>这次协作已结束</strong>
            <span>已有 {group.totalRounds} 轮记录与 {formatNumber(group.reports.length)} 次阶段汇报保留在下方。</span>
          </div>
          <Link to="/workgroups" className="text-link">
            查看其他协作组
          </Link>
        </section>
      )}

      {advanceError && (
        <div className="workgroup-error-banner" role="alert">
          <CircleAlert size={15} />
          <span>{advanceError}</span>
          <button type="button" className="text-link" onClick={() => void advance()}>
            重试
          </button>
        </div>
      )}

      <div className="workgroup-detail-grid">
        <section className="card workgroup-chat">
          <header className="workgroup-chat-head">
            <div>
              <span className="eyebrow">GROUP LOG</span>
              <h2>协作记录</h2>
            </div>
            <span className="workgroup-chat-count">
              <MessageSquareText size={14} />
              {group.messages.length} 条消息
            </span>
          </header>
          <div className="workgroup-message-list" ref={feedRef}>
            {group.messages.map((message) => {
              const author = lastAuthor(message);
              return (
                <article
                  key={message.id}
                  className={cn('workgroup-message', `is-${message.role}`, message.kind && `kind-${message.kind}`)}
                >
                  {author.agent ? (
                    <AgentAvatar agent={author.agent} size="sm" />
                  ) : (
                    <span className={cn('workgroup-message-avatar', author.isUser && 'is-user')}>
                      {author.name.slice(0, 1)}
                    </span>
                  )}
                  <div className="workgroup-message-main">
                    <div className="workgroup-message-meta">
                      <strong>{author.name}</strong>
                      <span>{author.note}</span>
                      {typeof message.round === 'number' && <span>第 {message.round} 轮</span>}
                      <time dateTime={message.createdAt}>{relativeTime(message.createdAt)}</time>
                    </div>
                    <div className="workgroup-message-bubble">
                      <Markdown content={message.content} />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          <footer className="workgroup-chat-foot">
            <Sparkles size={13} />
            当前协作内容由本地协作引擎按演示模式生成，不会调用外部模型。
          </footer>
        </section>

        <aside className="workgroup-side">
          <section className="card workgroup-progress-card">
            <div className="workgroup-progress-head">
              <div>
                <span className="eyebrow">PROGRESS</span>
                <h2>第 {currentBatch} 批协作</h2>
              </div>
              <strong>{group.status === 'completed' ? '已结束' : group.roundInBatch === 10 ? '10 / 10' : `${currentRoundIndex} / 10`}</strong>
            </div>
            <div className="workgroup-progress-dots" aria-hidden="true">
              {Array.from({ length: 10 }, (_, index) => {
                const number = index + 1;
                const completed = number <= group.roundInBatch;
                const current = group.status === 'working' && number === currentRoundIndex && !completed;
                return (
                  <span
                    key={number}
                    className={cn(completed && 'is-complete', current && 'is-current')}
                    title={completed ? `第 ${number} 轮已完成` : current ? `第 ${number} 轮进行中` : `第 ${number} 轮待开始`}
                  />
                );
              })}
            </div>
            <p className="workgroup-progress-note">
              {group.status === 'awaiting_approval'
                ? '本批 10 轮已经结束。助手已停止派发任务，正在等待你的批准。'
                : group.status === 'completed'
                  ? '协作已经结束，记录与汇报会继续保留。'
                  : `${group.roundInBatch === 0 ? '第 1 轮任务已发出' : `第 ${currentRoundIndex} 轮任务已发出`}；成员提交后，助手会先检查，再分配下一轮。`}
            </p>
            <div className="workgroup-progress-meta">
              <span>累计完成 {group.totalRounds} 轮</span>
              <span>已批准 {group.batchesApproved} 次</span>
            </div>
            {group.status === 'working' && (
              <div className="workgroup-auto-row">
                <div>
                  <strong>自动推进</strong>
                  <small>{auto ? '成员会提交，助手检查后继续下一轮' : '已暂停；可手动推进下一轮'}</small>
                </div>
                <Switch checked={auto} onChange={setAuto} label="自动推进协作" />
              </div>
            )}
            {group.status === 'working' && (
              <button
                type="button"
                className="btn btn-secondary workgroup-next-btn"
                onClick={() => void advance()}
                disabled={busyAction !== null}
              >
                <Clock3 size={15} />
                推进下一轮
              </button>
            )}
          </section>

          {currentRound && (
            <section className="card workgroup-round-card">
              <header>
                <div>
                  <span className="eyebrow">CURRENT ROUND</span>
                  <h2>{group.status === 'awaiting_approval' ? '本批最后一轮' : `第 ${currentRound.indexInBatch} / 10 轮`}</h2>
                </div>
                <span className="workgroup-stage-pill">{currentRound.stage}</span>
              </header>
              <div className="workgroup-assignments">
                {currentRound.assignments.map((assignment) => {
                  const agent = state.agents.find((item) => item.id === assignment.agentId);
                  const submitted = assignment.status === 'submitted';
                  return (
                    <article
                      key={assignment.id}
                      className={cn('workgroup-assignment', submitted && 'is-submitted')}
                    >
                      <div className="workgroup-assignment-head">
                        {agent && <AgentAvatar agent={agent} size="xs" />}
                        <div>
                          <strong>{agent?.name || 'Bot 成员'}</strong>
                          <span>{assignment.title}</span>
                        </div>
                        <span className={cn('workgroup-assignment-status', submitted && 'is-submitted')}>
                          {submitted ? '已提交' : '进行中'}
                        </span>
                      </div>
                      <p>{assignment.instruction}</p>
                      {assignment.submission && (
                        <details className="workgroup-submission">
                          <summary>查看本轮提交</summary>
                          <p>{assignment.submission}</p>
                        </details>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
