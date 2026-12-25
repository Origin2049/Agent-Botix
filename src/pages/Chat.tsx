import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleAlert,
  CirclePlus,
  Copy,
  History,
  LoaderCircle,
  MessageSquarePlus,
  PanelRight,
  Plus,
  Send,
  Settings2,
  Sparkles,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { api, streamChat } from '../api';
import { AgentAvatar } from '../components/AgentAvatar';
import { Markdown } from '../components/Markdown';
import { ConfirmDialog, Modal } from '../components/Overlays';
import { useApp } from '../state';
import { useToast } from '../toast';
import { useStartChat } from '../hooks';
import { getToolIcon } from '../icons';
import {
  MODEL_LABELS,
  type Agent,
  type AppState,
  type ChatMessage,
  type ChatSession,
  type KnowledgeCitation,
  type ToolItem,
} from '../types';
import {
  cn,
  formatClock,
  formatDateTime,
  formatNumber,
  localDateKey,
  relativeTime,
  truncate,
} from '../utils';

const SUGGESTED_PROMPTS: Record<string, string[]> = {
  'agent-data': [
    '帮我设计一份留存下滑的排查清单',
    '把一份周报改写成三个关键结论',
    '应该如何拆解渠道转化指标？',
  ],
  'agent-content': [
    '围绕年末复盘，给我 5 个选题角度',
    '帮我写一段更有温度的开篇',
    '设计一个 5 天的内容排期',
  ],
  'agent-research': [
    '梳理 AI 工作台类产品的竞品版图',
    '帮我设计一份用户访谈提纲',
    '如何验证这个市场假设？',
  ],
  'agent-code': [
    '帮我排查接口超时的排查思路',
    '用 TypeScript 写一个重试函数',
    '这段 SQL 的留存口径应该怎么改？',
  ],
  'agent-cs': [
    '帮我回复一封客户投诉邮件',
    '设计一套新客欢迎邮件序列',
    '怎么写出更耐心的客服回复？',
  ],
  'agent-ops': [
    '把每周数据同步设计成自动化流程',
    '梳理一个审批流程的异常处理',
    '如何给自动发布流程加上人工确认？',
  ],
  'agent-assistant': [
    '帮我创建一个内容策划的 Bot',
    '帮我组建团队：内容策划、视觉设计师、数据分析师',
    '创建一个数据分析师 Bot，负责留存分析',
  ],
};

const GENERIC_PROMPTS = [
  '帮我把这个想法拆成可执行步骤',
  '给我一些推进建议',
  '我们一起梳理一下这个问题',
];

interface StreamState {
  sessionId: string;
  userContent: string;
  userMessageId?: string;
  assistantContent: string;
  assistantId?: string;
  status: string;
  done: boolean;
  hasError: boolean;
  errorMessage?: string;
  citations: KnowledgeCitation[];
}

function dayLabel(iso: string): string {
  const key = localDateKey(new Date(iso));
  const today = localDateKey();
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  if (key === today) return '今天';
  if (key === localDateKey(yesterdayDate)) return '昨天';
  const date = new Date(iso);
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function MessageBubble({
  message,
  agent,
  ownerName,
  copied,
  onCopy,
  showAvatar = true,
}: {
  message: ChatMessage;
  agent: Agent | null;
  ownerName: string;
  copied?: boolean;
  onCopy?: (message: ChatMessage) => void;
  showAvatar?: boolean;
}) {
  const isUser = message.role === 'user';
  return (
    <div className={cn('msg-row', isUser ? 'is-user' : 'is-assistant')}>
      {!isUser && showAvatar && agent && <AgentAvatar agent={agent} size="sm" />}
      {!isUser && !showAvatar && <span className="msg-avatar-spacer" />}
      <div className="msg-main">
        <div className="msg-meta">
          <strong>{isUser ? ownerName : agent?.name || '智能体'}</strong>
          <time>{formatClock(message.createdAt)}</time>
          {message.demo && <span className="msg-tag demo-tag">演示生成</span>}
          {message.error && <span className="msg-tag error-tag">调用失败</span>}
        </div>
        <div className={cn('msg-bubble', isUser ? 'user-bubble' : 'assistant-bubble', message.error && 'is-error')}>
          {isUser ? <p>{message.content}</p> : <Markdown content={message.content} />}
        </div>
        {!isUser && <KnowledgeCitationList citations={message.citations} />}
        {!isUser && onCopy && (
          <div className="msg-actions">
            <button type="button" className="msg-copy-btn" onClick={() => onCopy(message)}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? '已复制' : '复制'}
            </button>
          </div>
        )}
      </div>
      {isUser && <span className="user-avatar">{ownerName.slice(0, 1)}</span>}
    </div>
  );
}

function KnowledgeCitationList({ citations }: { citations?: KnowledgeCitation[] }) {
  if (!citations?.length) return null;
  return (
    <div className="msg-citations" aria-label="知识库引用">
      <span className="msg-citations-label">
        <BookOpen size={12} />
        RAG 引用
      </span>
      {citations.map((citation) => (
        <Link
          key={`${citation.documentId}-${citation.chunkIndex}`}
          to={`/knowledge?doc=${encodeURIComponent(citation.documentId)}`}
          className="msg-citation"
          title={citation.excerpt}
        >
          <span>{citation.title}</span>
          <small>片段 {citation.chunkIndex + 1}</small>
        </Link>
      ))}
    </div>
  );
}

function SessionList({
  sessions,
  agents,
  activeSessionId,
  onSelect,
  onNew,
  onDelete,
}: {
  sessions: ChatSession[];
  agents: Agent[];
  activeSessionId: string | null;
  onSelect: (session: ChatSession) => void;
  onNew: () => void;
  onDelete: (session: ChatSession) => void;
}) {
  const sorted = useMemo(
    () => [...sessions].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [sessions],
  );
  const todayKey = localDateKey();
  const today = sorted.filter((session) => localDateKey(new Date(session.updatedAt)) === todayKey);
  const earlier = sorted.filter((session) => localDateKey(new Date(session.updatedAt)) !== todayKey);

  const renderGroup = (label: string, list: ChatSession[]) => {
    if (!list.length) return null;
    return (
      <div className="session-group">
        <div className="session-group-label">{label}</div>
        {list.map((session) => {
          const agent = agents.find((item) => item.id === session.agentId);
          const isActive = session.id === activeSessionId;
          return (
            <div key={session.id} className={cn('session-item', isActive && 'is-active')}>
              <button type="button" className="session-main" onClick={() => onSelect(session)}>
                {agent ? (
                  <AgentAvatar agent={agent} size="sm" />
                ) : (
                  <span className="session-avatar-fallback"><Sparkles size={15} /></span>
                )}
                <span className="session-copy">
                  <strong>{session.title}</strong>
                  <small>
                    {agent?.name || '未知智能体'} · {relativeTime(session.updatedAt)}
                  </small>
                </span>
              </button>
              <button
                type="button"
                className="session-delete"
                aria-label={`删除对话 ${session.title}`}
                title="删除对话"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete(session);
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="chat-left">
      <div className="chat-left-head">
        <div>
          <span className="chat-panel-kicker">CONVERSATIONS</span>
          <h2>对话记录</h2>
        </div>
        <button type="button" className="icon-btn chat-new-btn" onClick={onNew} aria-label="开始新对话" title="开始新对话">
          <SquarePen size={17} />
        </button>
      </div>
      <button type="button" className="new-chat-full-btn" onClick={onNew}>
        <Plus size={16} />
        开始新对话
      </button>
      <div className="session-scroll">
        {sorted.length === 0 ? (
          <div className="session-empty">
            <MessageSquarePlus size={24} strokeWidth={1.7} />
            <p>还没有对话</p>
            <span>选一位在线智能体，从第一句话开始。</span>
          </div>
        ) : (
          <>
            {renderGroup('今天', today)}
            {renderGroup('更早', earlier)}
          </>
        )}
      </div>
      <div className="chat-left-foot">
        <span className="chat-foot-dot" />
        对话会保存在当前工作区
      </div>
    </div>
  );
}

function ChatPageInner({ state }: { state: AppState }) {
  const { applyState, refresh } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { startChat, creatingAgentId } = useStartChat();
  const [searchParams, setSearchParams] = useSearchParams();

  const [input, setInput] = useState('');
  const [stream, setStream] = useState<StreamState | null>(null);
  const [contextOpen, setContextOpen] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mobileSessionsOpen, setMobileSessionsOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ChatSession | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const skipFirstAutoScroll = useRef(true);
  const requestedAgentRef = useRef<string | null>(null);

  const { sessions, agents, tools, documents, settings, tools: allTools } = state;
  const rawSessionId = searchParams.get('session');
  const requestedAgentId = searchParams.get('agent');
  const sortedSessions = useMemo(
    () => [...sessions].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [sessions],
  );
  const activeSession =
    sortedSessions.find((session) => session.id === rawSessionId) ||
    (!rawSessionId
      ? requestedAgentId
        ? sortedSessions.find((session) => session.agentId === requestedAgentId) || null
        : sortedSessions[0] || null
      : null);
  const activeAgent = activeSession ? agents.find((agent) => agent.id === activeSession.agentId) || null : null;

  useEffect(() => {
    if (!requestedAgentId) requestedAgentRef.current = null;
    if (!rawSessionId && requestedAgentId) {
      const target = agents.find((agent) => agent.id === requestedAgentId);
      if (!target) {
        const next = new URLSearchParams(searchParams);
        next.delete('agent');
        setSearchParams(next, { replace: true });
        return;
      }
      const latest = sortedSessions.find((session) => session.agentId === requestedAgentId);
      if (latest) {
        const next = new URLSearchParams(searchParams);
        next.set('session', latest.id);
        next.delete('agent');
        setSearchParams(next, { replace: true });
        return;
      }
      if (requestedAgentRef.current === requestedAgentId) return;
      requestedAgentRef.current = requestedAgentId;
      void startChat(requestedAgentId);
      return;
    }
    if (!rawSessionId && sortedSessions[0]) {
      const next = new URLSearchParams(searchParams);
      next.set('session', sortedSessions[0].id);
      setSearchParams(next, { replace: true });
    } else if (rawSessionId && !sessions.some((session) => session.id === rawSessionId)) {
      const next = new URLSearchParams(searchParams);
      if (sortedSessions[0]) next.set('session', sortedSessions[0].id);
      else next.delete('session');
      setSearchParams(next, { replace: true });
    }
  }, [
    agents,
    creatingAgentId,
    rawSessionId,
    requestedAgentId,
    searchParams,
    sessions,
    setSearchParams,
    sortedSessions,
    startChat,
  ]);

  useEffect(() => {
    if (!activeSession) {
      setInput('');
    }
  }, [activeSession?.id]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(160, Math.max(26, el.scrollHeight))}px`;
  }, [input]);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => scrollToBottom(false));
    return () => window.cancelAnimationFrame(raf);
  }, [activeSession?.id, scrollToBottom]);

  useEffect(() => {
    if (skipFirstAutoScroll.current) {
      skipFirstAutoScroll.current = false;
      return;
    }
    const raf = window.requestAnimationFrame(() => scrollToBottom(true));
    return () => window.cancelAnimationFrame(raf);
  }, [activeSession?.messages.length, stream?.assistantContent, stream?.status, scrollToBottom]);

  const selectSession = (session: ChatSession) => {
    const next = new URLSearchParams(searchParams);
    next.set('session', session.id);
    next.delete('agent');
    setSearchParams(next);
    setMobileSessionsOpen(false);
    setCopiedId(null);
  };

  const confirmDeleteSession = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const response = await api.deleteSession(deleteTarget.id);
      applyState(response);
      toast('对话已删除', 'info');
      setDeleteTarget(null);
      if (deleteTarget.id === activeSession?.id) {
        const remaining = [...response.sessions].sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        );
        const next = new URLSearchParams(searchParams);
        next.delete('agent');
        if (remaining[0]) next.set('session', remaining[0].id);
        else next.delete('session');
        setSearchParams(next, { replace: true });
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : '删除对话失败，请重试。', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const sendMessage = async (preset?: string) => {
    const content = (preset ?? input).trim();
    if (!content || !activeSession || !activeAgent || stream) return;
    if (activeAgent.status !== 'online') {
      toast(`「${activeAgent.name}」已暂停，请先恢复在线后再对话。`, 'info');
      return;
    }
    if (content.length > 8000) {
      toast('单条消息最多 8000 个字符，请精简后再发送。', 'error');
      return;
    }

    const sessionId = activeSession.id;
    const agentId = activeAgent.id;
    setInput('');
    setStream({
      sessionId,
      userContent: content,
      assistantContent: '',
      status: '正在整理上下文…',
      done: false,
      hasError: false,
      citations: [],
    });

    let streamError: string | null = null;
    try {
      await streamChat(
        { sessionId, agentId, content },
        {
          onMeta: (data) => {
            setStream((current) =>
              current && current.sessionId === sessionId
                ? { ...current, userMessageId: data.userMessage.id }
                : current,
            );
          },
          onStatus: (data) => {
            setStream((current) =>
              current && current.sessionId === sessionId ? { ...current, status: data.text } : current,
            );
          },
          onSources: (data) => {
            setStream((current) =>
              current && current.sessionId === sessionId
                ? { ...current, citations: data.citations }
                : current,
            );
          },
          onDelta: (data) => {
            setStream((current) =>
              current && current.sessionId === sessionId
                ? {
                    ...current,
                    status: '',
                    assistantContent: current.assistantContent + data.content,
                  }
                : current,
            );
          },
          onDone: (data) => {
            setStream((current) =>
              current && current.sessionId === sessionId
                ? {
                    ...current,
                    assistantId: data.message.id,
                    assistantContent: data.message.content,
                    status: '',
                    done: true,
                    citations: data.message.citations || current.citations,
                  }
                : current,
            );
          },
          onError: (data) => {
            streamError = data.message;
            setStream((current) =>
              current && current.sessionId === sessionId
                ? {
                    ...current,
                    assistantId: data.messageRecord?.id,
                    assistantContent: data.messageRecord?.content || current.assistantContent,
                    status: '',
                    done: true,
                    hasError: true,
                    errorMessage: data.message,
                    citations: data.messageRecord?.citations || current.citations,
                  }
                : current,
            );
          },
        },
      );
      await refresh(true);
      if (streamError) toast(`模型调用失败：${streamError}`, 'error');
    } catch (error) {
      toast(error instanceof Error ? error.message : '发送失败，请稍后重试。', 'error');
      await refresh(true).catch(() => undefined);
    } finally {
      setStream((current) => (current?.sessionId === sessionId ? null : current));
    }
  };

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage();
    }
  };

  const copyMessage = async (message: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      window.setTimeout(() => setCopiedId((current) => (current === message.id ? null : current)), 1600);
    } catch {
      toast('无法访问剪贴板，请手动选择文本复制。', 'error');
    }
  };

  const composerDisabled = !activeAgent || !activeSession || activeAgent.status !== 'online' || Boolean(stream);
  const toolMap = new Map(tools.map((tool) => [tool.id, tool]));
  const activeTools = (activeAgent?.tools || [])
    .map((id) => toolMap.get(id))
    .filter((tool): tool is ToolItem => Boolean(tool && tool.enabled));
  const selectedKnowledgeIds = new Set(activeAgent?.knowledgeIds || []);
  const readsAllKnowledge = activeAgent?.knowledgeScope === 'all';
  const enabledDocs = documents.filter(
    (document) => document.enabled && (readsAllKnowledge || selectedKnowledgeIds.has(document.id)),
  );
  const usingDemo = settings.demoMode;
  const textModelConfigs = settings.modelConfigs.filter((config) => (config.modality || 'text') === 'text');
  const activeModelConfig = activeAgent
    ? textModelConfigs.find((config) => config.id === activeAgent.modelConfigId) ||
      textModelConfigs.find(
        (config) => config.id === (settings.defaultModelConfigIds?.text || settings.defaultModelConfigId),
      ) ||
      textModelConfigs[0] ||
      null
    : null;
  const prompts = activeAgent ? SUGGESTED_PROMPTS[activeAgent.id] || GENERIC_PROMPTS : GENERIC_PROMPTS;

  const sortedOnlineAgents = useMemo(
    () => [...agents].sort((a, b) => (a.status === b.status ? 0 : a.status === 'online' ? -1 : 1)),
    [agents],
  );

  const messages = activeSession?.messages || [];
  const showPendingUser =
    Boolean(stream) &&
    stream?.sessionId === activeSession?.id &&
    !messages.some((message) => message.id === stream?.userMessageId);
  const showPendingAssistant =
    Boolean(stream) &&
    stream?.sessionId === activeSession?.id &&
    !(stream?.assistantId && messages.some((message) => message.id === stream?.assistantId));
  const hasContext = Boolean(contextOpen && activeAgent);
  const isOtherStreaming = Boolean(stream && activeSession && stream.sessionId !== activeSession.id);

  let previousDay = '';

  return (
    <div className={cn('chat-shell', !hasContext && 'without-context')}>
      <aside className="chat-left-aside">
        <SessionList
          sessions={sessions}
          agents={agents}
          activeSessionId={activeSession?.id || null}
          onSelect={selectSession}
          onNew={() => setPickerOpen(true)}
          onDelete={(session) => setDeleteTarget(session)}
        />
      </aside>

      <section className="chat-stage">
        {activeSession && activeAgent ? (
          <>
            <header className="chat-stage-head">
              <div className="chat-stage-agent">
                <button
                  type="button"
                  className="chat-history-mobile icon-btn subtle"
                  onClick={() => setMobileSessionsOpen(true)}
                  aria-label="打开对话列表"
                >
                  <History size={18} />
                </button>
                <AgentAvatar agent={activeAgent} size="md" showStatus />
                <div className="chat-stage-agent-copy">
                  <div className="chat-stage-name-row">
                    <strong>{activeAgent.name}</strong>
                    <span className="chat-stage-role">{activeAgent.role}</span>
                    <span className={cn('status-pill small', activeAgent.status === 'online' ? 'is-online' : 'is-paused')}>
                      <i />
                      {activeAgent.status === 'online' ? '在线' : '已暂停'}
                    </span>
                  </div>
                  <p className="chat-stage-session-title">
                    <span>会话</span>
                    {activeSession.title}
                  </p>
                </div>
              </div>
              <div className="chat-stage-actions">
                <button
                  type="button"
                  className={cn('icon-btn subtle', contextOpen && 'is-toggled')}
                  onClick={() => setContextOpen((value) => !value)}
                  aria-label={contextOpen ? '隐藏智能体上下文' : '显示智能体上下文'}
                  aria-pressed={contextOpen}
                  title="智能体上下文"
                >
                  <PanelRight size={18} />
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPickerOpen(true)}>
                  <Plus size={15} />
                  新对话
                </button>
              </div>
            </header>

            {usingDemo && (
              <div className="demo-mode-banner">
                <Sparkles size={14} />
                <span>当前为演示模式，回复由本地模板生成，不会调用外部模型。</span>
                <Link to="/settings">
                  接入真实模型
                  <ArrowUpRight size={13} />
                </Link>
              </div>
            )}

            <div className="chat-messages" ref={scrollRef}>
              <div className="chat-messages-inner">
                {messages.length === 0 && !stream && (
                  <div className="chat-onscreen-welcome">
                    <AgentAvatar agent={activeAgent} size="2xl" />
                    <span className="eyebrow">A FRESH CONVERSATION</span>
                    <h2>
                      你好，我是{activeAgent.name}。
                      <br />
                      今天想一起推进什么？
                    </h2>
                    <p>{activeAgent.description}</p>
                    <div className="prompt-suggestions">
                      {prompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          className="prompt-suggestion"
                          onClick={() => void sendMessage(prompt)}
                        >
                          <span>{prompt}</span>
                          <ArrowUpRight size={15} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((message) => {
                  const label = dayLabel(message.createdAt);
                  const showSeparator = label !== previousDay;
                  previousDay = label;
                  return (
                    <div key={message.id}>
                      {showSeparator && (
                        <div className="chat-day-divider">
                          <span>{label}</span>
                        </div>
                      )}
                      <MessageBubble
                        message={message}
                        agent={activeAgent}
                        ownerName={settings.ownerName}
                        copied={copiedId === message.id}
                        onCopy={copyMessage}
                      />
                    </div>
                  );
                })}

                {showPendingUser && stream && (
                  <>
                    {dayLabel(new Date().toISOString()) !== previousDay && (
                      <div className="chat-day-divider">
                        <span>{dayLabel(new Date().toISOString())}</span>
                      </div>
                    )}
                    <MessageBubble
                      message={{
                        id: 'pending-user',
                        role: 'user',
                        content: stream.userContent,
                        createdAt: new Date().toISOString(),
                      }}
                      agent={activeAgent}
                      ownerName={settings.ownerName}
                    />
                  </>
                )}

                {showPendingAssistant && stream && (
                  <div className="msg-row is-assistant is-streaming">
                    <AgentAvatar agent={activeAgent} size="sm" />
                    <div className="msg-main">
                      <div className="msg-meta">
                        <strong>{activeAgent.name}</strong>
                        <time>正在回复</time>
                        {usingDemo && <span className="msg-tag demo-tag">演示生成</span>}
                      </div>
                      <div className={cn('msg-bubble assistant-bubble', stream.hasError && 'is-error')}>
                        {stream.assistantContent ? (
                          <>
                            <Markdown content={stream.assistantContent} />
                            {!stream.done && <span className="stream-cursor" aria-hidden="true" />}
                          </>
                        ) : (
                          <div className="typing-indicator">
                            <span />
                            <span />
                            <span />
                            <em>{stream.status || '正在思考…'}</em>
                          </div>
                        )}
                      </div>
                      <KnowledgeCitationList citations={stream.citations} />
                    </div>
                  </div>
                )}

                {messages.length === 0 && !stream && prompts.length > 0 && (
                  <div className="chat-suggestion-footer">
                    <span>你也可以直接输入问题，或试试上面的推荐</span>
                  </div>
                )}
              </div>
            </div>

            <div className="chat-composer-area">
              {activeAgent.status !== 'online' ? (
                <div className="chat-paused-banner">
                  <CircleAlert size={16} />
                  <span>{activeAgent.name} 已暂停，恢复在线后才能继续对话。</span>
                  <button type="button" className="link-btn" onClick={() => navigate(`/agents?edit=${activeAgent.id}`)}>
                    前往恢复
                  </button>
                </div>
              ) : isOtherStreaming ? (
                <div className="chat-paused-banner is-info">
                  <LoaderCircle size={15} className="spin" />
                  <span>另一段对话正在生成回复，完成后就可以在这里继续发送。</span>
                </div>
              ) : (
                <div className="chat-composer">
                  <textarea
                    ref={textareaRef}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={onComposerKeyDown}
                    placeholder={`给 ${activeAgent.name} 发消息…`}
                    rows={1}
                    maxLength={8000}
                    disabled={composerDisabled}
                    aria-label="输入消息"
                  />
                  <div className="composer-row">
                    <div className="composer-tools">
                      {activeTools.length > 0 ? (
                        <>
                          <span className="composer-tool-label">
                            <Sparkles size={13} />
                            可用工具
                          </span>
                          {activeTools.slice(0, 3).map((tool) => (
                            <span key={tool.id} className="composer-tool-chip">
                              {tool.name}
                            </span>
                          ))}
                        </>
                      ) : (
                        <span className="composer-tool-label is-muted">未启用工具</span>
                      )}
                    </div>
                    <div className="composer-send-area">
                      <span className="composer-hint">Enter 发送 · Shift + Enter 换行</span>
                      <button
                        type="button"
                        className="send-btn"
                        aria-label="发送消息"
                        disabled={composerDisabled || !input.trim()}
                        onClick={() => void sendMessage()}
                      >
                        {stream ? <LoaderCircle size={17} className="spin" /> : <Send size={16} />}
                      </button>
                    </div>
                  </div>
                </div>
              )}
              <p className="composer-disclaimer">
                内容由 AI 生成，请核对关键事实。对话记录仅保存在当前工作区。
              </p>
            </div>
          </>
        ) : (
          <div className="chat-browse">
            <button
              type="button"
              className="chat-history-mobile icon-btn subtle"
              onClick={() => setMobileSessionsOpen(true)}
              aria-label="打开对话列表"
            >
              <History size={18} />
            </button>
            <div className="chat-browse-inner">
              <span className="browse-orb">
                <Sparkles size={25} />
              </span>
              <span className="eyebrow">START A CONVERSATION</span>
              <h1>想和哪位智能体聊聊？</h1>
              <p>选一位在线搭档，它会带着自己的角色、工具与知识加入对话。</p>
              <div className="browse-agent-grid">
                {sortedOnlineAgents.slice(0, 4).map((agent) => (
                  <button
                    key={agent.id}
                    type="button"
                    className="browse-agent-card"
                    disabled={agent.status !== 'online' || creatingAgentId === agent.id}
                    onClick={() => void startChat(agent.id)}
                  >
                    <AgentAvatar agent={agent} size="lg" showStatus />
                    <div>
                      <strong>{agent.name}</strong>
                      <span>{agent.role}</span>
                      <p>{agent.description}</p>
                    </div>
                    {creatingAgentId === agent.id ? (
                      <LoaderCircle size={17} className="spin" />
                    ) : (
                      <ArrowUpRight size={17} />
                    )}
                  </button>
                ))}
              </div>
              {agents.length === 0 && (
                <Link to="/agents?new=1" className="btn btn-primary">
                  <Plus size={16} />
                  创建第一位智能体
                </Link>
              )}
            </div>
          </div>
        )}
      </section>

      {hasContext && activeAgent && activeSession && (
        <aside className="chat-context">
          <div className="context-head">
            <span>智能体上下文</span>
            <button
              type="button"
              className="icon-btn subtle context-close"
              aria-label="隐藏智能体上下文"
              onClick={() => setContextOpen(false)}
            >
              <X size={16} />
            </button>
          </div>
          <div className="context-scroll">
            <div className="context-profile">
              <AgentAvatar agent={activeAgent} size="xl" showStatus />
              <h3>{activeAgent.name}</h3>
              <p>{activeAgent.role}</p>
              <span className={cn('status-pill', activeAgent.status === 'online' ? 'is-online' : 'is-paused')}>
                <i />
                {activeAgent.status === 'online' ? '在线 · 可以对话' : '已暂停'}
              </span>
            </div>

            <div className="context-stats">
              <div>
                <strong>{formatNumber(activeAgent.stats.conversations)}</strong>
                <span>累计对话</span>
              </div>
              <div>
                <strong>{activeAgent.stats.successRate}%</strong>
                <span>成功率</span>
              </div>
              <div>
                <strong>{activeAgent.stats.avgResponse}s</strong>
                <span>平均响应</span>
              </div>
            </div>

            <div className="context-section">
              <div className="context-section-title">
                <h4>工作准则</h4>
                <button
                  type="button"
                  className="context-edit-btn"
                  onClick={() => navigate(`/agents?edit=${activeAgent.id}`)}
                >
                  <Settings2 size={13} />
                  调整
                </button>
              </div>
              <p className="context-prompt">{truncate(activeAgent.systemPrompt, 196)}</p>
            </div>

            <div className="context-section">
              <div className="context-section-title">
                <h4>可用工具</h4>
                <span className="context-count">{activeTools.length}</span>
              </div>
              <div className="context-tool-list">
                {activeTools.length > 0 ? (
                  activeTools.map((tool) => {
                    const ToolIcon = getToolIcon(tool.icon);
                    return (
                      <span key={tool.id} className="context-tool">
                        <span className="context-tool-icon" style={{ color: tool.accent, background: `${tool.accent}18` }}>
                          <ToolIcon size={14} />
                        </span>
                        {tool.name}
                      </span>
                    );
                  })
                ) : (
                  <span className="context-empty-line">暂无启用的工具</span>
                )}
              </div>
            </div>

            <div className="context-section">
              <div className="context-section-title">
                <h4>知识检索范围</h4>
                <span className="context-count">{enabledDocs.length}</span>
              </div>
              {readsAllKnowledge ? (
                <div className="context-scope-card">
                  <BookOpen size={15} />
                  <span>
                    <strong>全库 RAG</strong>
                    <small>
                      {enabledDocs.length > 0
                        ? `从全部 ${enabledDocs.length} 篇已启用文档中按问题检索相关片段`
                        : '知识库还没有已启用的文档'}
                    </small>
                  </span>
                </div>
              ) : (
                <div className="context-doc-list">
                  {enabledDocs.slice(0, 3).map((document) => (
                    <Link key={document.id} to={`/knowledge?doc=${document.id}`} className="context-doc">
                      <BookOpen size={14} />
                      <span>{document.title}</span>
                      <ChevronRight size={13} />
                    </Link>
                  ))}
                  {enabledDocs.length === 0 && (
                    <span className="context-empty-line">这个 Bot 还没有选中的知识文档</span>
                  )}
                </div>
              )}
              <p className="context-note">
                对话时会按当前问题检索最相关的知识片段（RAG），不会把整库内容一次塞给模型。
              </p>
            </div>
          </div>
          <div className="context-foot">
            <span className={cn('service-chip', usingDemo && 'is-demo')}>
              <i />
              {usingDemo
                ? '演示模式 · 本地生成'
                : activeModelConfig
                  ? activeModelConfig.name
                  : '未配置模型服务'}
            </span>
          </div>
        </aside>
      )}

      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="开始新对话"
        description="选择一位在线的智能体，它会带着自己的角色、工具与知识加入对话。"
        size="lg"
      >
        <div className="picker-agent-grid">
          {[...agents]
            .sort((a, b) => (a.status === b.status ? 0 : a.status === 'online' ? -1 : 1))
            .map((agent) => (
              <button
                key={agent.id}
                type="button"
                className="picker-agent"
                disabled={agent.status !== 'online' || creatingAgentId === agent.id}
                onClick={() => {
                  setPickerOpen(false);
                  void startChat(agent.id);
                }}
              >
                <AgentAvatar agent={agent} size="lg" />
                <span className="picker-agent-copy">
                  <span className="picker-agent-name">
                    <strong>{agent.name}</strong>
                    <em>{agent.role}</em>
                  </span>
                  <span>{truncate(agent.description, 56)}</span>
                  <small>
                    {agent.status === 'online' ? `${MODEL_LABELS[agent.model] || agent.model}` : '已暂停 · 恢复后可以对话'}
                  </small>
                </span>
                {creatingAgentId === agent.id ? (
                  <LoaderCircle size={17} className="spin" />
                ) : (
                  <CirclePlus size={18} />
                )}
              </button>
            ))}
          {agents.length === 0 && (
            <div className="picker-empty">
              <p>还没有智能体，去创建一位新搭档吧。</p>
              <Link to="/agents?new=1" className="btn btn-primary" onClick={() => setPickerOpen(false)}>
                <Plus size={16} />
                新建智能体
              </Link>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={mobileSessionsOpen}
        onClose={() => setMobileSessionsOpen(false)}
        title="对话记录"
        size="sm"
        className="mobile-sessions-modal"
      >
        <div className="modal-session-list">
          <button
            type="button"
            className="new-chat-full-btn"
            onClick={() => {
              setMobileSessionsOpen(false);
              setPickerOpen(true);
            }}
          >
            <Plus size={16} />
            开始新对话
          </button>
          {sortedSessions.map((session) => {
            const agent = agents.find((item) => item.id === session.agentId);
            return (
              <button
                key={session.id}
                type="button"
                className={cn('modal-session-item', session.id === activeSession?.id && 'is-active')}
                onClick={() => selectSession(session)}
              >
                {agent && <AgentAvatar agent={agent} size="sm" />}
                <span>
                  <strong>{session.title}</strong>
                  <small>{relativeTime(session.updatedAt)} · {session.messages.length} 条消息</small>
                </span>
              </button>
            );
          })}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除这段对话？"
        description={`「${deleteTarget?.title || ''}」及其消息记录将被永久移除，智能体本身不会受到影响。`}
        confirmLabel={deleting ? '正在删除…' : '删除对话'}
        loading={deleting}
        onConfirm={() => void confirmDeleteSession()}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}

export function ChatPage() {
  const { state } = useApp();
  if (!state) return null;
  return <ChatPageInner state={state} />;
}
