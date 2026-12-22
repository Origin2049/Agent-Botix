import {
  useEffect,
  useMemo,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  Check,
  ChevronDown,
  CircleCheck,
  Clock3,
  GripVertical,
  ListTodo,
  LoaderCircle,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { AgentAvatar } from '../components/AgentAvatar';
import { ConfirmDialog, Drawer } from '../components/Overlays';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../state';
import { useToast } from '../toast';
import {
  PRIORITY_LABELS,
  TASK_COLUMNS,
  type Agent,
  type AppState,
  type TaskItem,
  type TaskPriority,
  type TaskStatus,
} from '../types';
import {
  cn,
  formatDueDate,
  relativeTime,
  shiftDateKey,
  truncate,
} from '../utils';

interface TaskFormState {
  title: string;
  description: string;
  agentId: string;
  status: TaskStatus;
  priority: TaskPriority;
  due: string;
  tags: string;
  progress: number;
}

function blankTaskForm(status: TaskStatus, agents: Agent[], defaultAgentId?: string): TaskFormState {
  const firstOnline = agents.find((agent) => agent.status === 'online') || agents[0];
  return {
    title: '',
    description: '',
    agentId: defaultAgentId || firstOnline?.id || '',
    status,
    priority: 'medium',
    due: shiftDateKey(2),
    tags: '',
    progress: status === 'done' ? 100 : status === 'progress' ? 25 : 0,
  };
}

function formFromTask(task: TaskItem): TaskFormState {
  return {
    title: task.title,
    description: task.description,
    agentId: task.agentId || '',
    status: task.status,
    priority: task.priority,
    due: task.due,
    tags: task.tags.join('，'),
    progress: task.progress,
  };
}

function parseTags(raw: string): string[] {
  return raw
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 5);
}

function TaskCard({
  task,
  agent,
  dragging,
  onOpen,
  onAction,
  onDragStart,
  onDragEnd,
}: {
  task: TaskItem;
  agent: Agent | null | undefined;
  dragging: boolean;
  onOpen: (task: TaskItem) => void;
  onAction: (task: TaskItem) => void;
  onDragStart: (event: DragEvent<HTMLElement>, task: TaskItem) => void;
  onDragEnd: () => void;
}) {
  const due = formatDueDate(task.due);
  const isDone = task.status === 'done';
  return (
    <article
      className={cn('task-card', `priority-${task.priority}`, isDone && 'is-done', dragging && 'is-dragging')}
      draggable
      onDragStart={(event) => onDragStart(event, task)}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(task)}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(task);
        }
      }}
      aria-label={`任务：${task.title}`}
    >
      <div className="task-card-top">
        <span className={cn('priority-tag', `priority-${task.priority}`)}>
          <i />
          {PRIORITY_LABELS[task.priority]}
        </span>
        <span className="task-drag-indicator" aria-hidden="true">
          <GripVertical size={15} />
        </span>
      </div>
      <h3 className="task-title">{task.title}</h3>
      {task.description && <p className="task-description">{truncate(task.description, 86)}</p>}
      {task.tags.length > 0 && (
        <div className="task-tags">
          {task.tags.map((tag) => (
            <span key={tag} className="task-tag">
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="task-agent-line">
        {agent ? (
          <span className="task-agent">
            <AgentAvatar agent={agent} size="xs" />
            {agent.name}
          </span>
        ) : (
          <span className="task-agent is-unassigned">
            <span className="unassigned-dot">?</span>
            未分配
          </span>
        )}
        <span className={cn('task-due', (due.tone === 'urgent' || due.tone === 'overdue') && 'is-urgent')}>
          <CalendarDays size={12} />
          {isDone ? '已完成' : due.label}
        </span>
      </div>

      <div className="task-progress-area">
        <div className="task-progress-label">
          <span>{isDone ? '已交付' : task.status === 'progress' ? '执行进度' : '等待开始'}</span>
          <strong>{task.progress}%</strong>
        </div>
        <div className="progress-track">
          <span style={{ width: `${task.progress}%` }} />
        </div>
      </div>

      <div className="task-card-foot">
        <button
          type="button"
          className={cn('task-action-btn', isDone && 'is-reopen')}
          onClick={(event) => {
            event.stopPropagation();
            onAction(task);
          }}
        >
          {isDone ? (
            <>
              <RotateCcw size={13} />
              重新打开
            </>
          ) : task.status === 'progress' ? (
            <>
              <Check size={14} />
              标记完成
            </>
          ) : (
            <>
              <Play size={13} />
              开始执行
            </>
          )}
        </button>
        <span className="task-updated">{relativeTime(task.updatedAt)}</span>
      </div>
    </article>
  );
}

function TasksInner({ state }: { state: AppState }) {
  const { applyState } = useApp();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { tasks, agents } = state;

  const [query, setQuery] = useState('');
  const [agentFilter, setAgentFilter] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [form, setForm] = useState<TaskFormState | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

  const openNew = (status: TaskStatus = 'todo') => {
    setEditingTask(null);
    setForm(blankTaskForm(status, agents, agentFilter !== 'all' && agentFilter !== 'unassigned' ? agentFilter : undefined));
    setFormError('');
    setDrawerOpen(true);
  };

  const openEdit = (task: TaskItem) => {
    setEditingTask(task);
    setForm(formFromTask(task));
    setFormError('');
    setDrawerOpen(true);
  };

  useEffect(() => {
    const wantsNew = searchParams.get('new') === '1';
    const taskId = searchParams.get('task');
    if (!wantsNew && !taskId) return;
    if (wantsNew) openNew('todo');
    else if (taskId) {
      const target = tasks.find((task) => task.id === taskId);
      if (target) openEdit(target);
      else toast('这个任务可能已被删除。', 'info');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    next.delete('task');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, tasks]);

  const closeDrawer = () => {
    if (saving) return;
    setDrawerOpen(false);
    setEditingTask(null);
    setForm(null);
    setFormError('');
  };

  const visibleTasks = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (agentFilter === 'unassigned') {
        if (task.agentId !== null) return false;
      } else if (agentFilter !== 'all' && task.agentId !== agentFilter) return false;
      if (!needle) return true;
      return `${task.title} ${task.description} ${task.tags.join(' ')}`.toLowerCase().includes(needle);
    });
  }, [agentFilter, query, tasks]);

  const doneCount = tasks.filter((task) => task.status === 'done').length;
  const completionRate = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

  const updateForm = <K extends keyof TaskFormState>(key: K, value: TaskFormState[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    if (formError) setFormError('');
  };

  const changeStatusInForm = (next: TaskStatus) => {
    if (!form) return;
    let progress = form.progress;
    if (next === 'todo') progress = 0;
    else if (next === 'done') progress = 100;
    else if (next === 'progress') progress = form.status === 'progress' ? form.progress || 25 : 25;
    setForm({ ...form, status: next, progress });
  };

  const saveTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    const title = form.title.trim();
    if (!title) {
      setFormError('请给任务起一个清晰的标题。');
      return;
    }
    if (!form.due) {
      setFormError('请选择截止日期。');
      return;
    }
    setSaving(true);
    setFormError('');
    const payload = {
      title,
      description: form.description.trim(),
      agentId: form.agentId || null,
      status: form.status,
      priority: form.priority,
      due: form.due,
      tags: parseTags(form.tags),
      progress: form.progress,
    };
    try {
      const response = editingTask
        ? await api.updateTask(editingTask.id, payload)
        : await api.createTask(payload);
      applyState(response);
      toast(editingTask ? '任务已保存' : '任务已创建，可以开始推进了');
      setSaving(false);
      setDrawerOpen(false);
      setEditingTask(null);
      setForm(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '保存失败，请稍后重试。');
      setSaving(false);
    }
  };

  const moveTask = async (task: TaskItem, status: TaskStatus) => {
    if (task.status === status) return;
    try {
      const payload: Record<string, unknown> = { status };
      const response = await api.updateTask(task.id, payload);
      applyState(response);
      if (status === 'progress') toast(`「${task.title}」已开始执行`, 'success');
      else if (status === 'done') toast(`「${task.title}」已完成，干得漂亮`);
      else toast(`已重新打开任务「${task.title}」`, 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : '状态更新失败，请重试。', 'error');
    }
  };

  const handleAction = (task: TaskItem) => {
    if (task.status === 'todo') void moveTask(task, 'progress');
    else if (task.status === 'progress') void moveTask(task, 'done');
    else void moveTask(task, 'todo');
  };

  const handleDragStart = (event: DragEvent<HTMLElement>, task: TaskItem) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', task.id);
    setDragTaskId(task.id);
    window.setTimeout(() => {
      // Let the browser capture a ghost image before the card becomes translucent.
    }, 0);
  };

  const handleDrop = (event: DragEvent<HTMLElement>, status: TaskStatus) => {
    event.preventDefault();
    const taskId = event.dataTransfer.getData('text/plain') || dragTaskId;
    setDragOverColumn(null);
    setDragTaskId(null);
    if (!taskId) return;
    const task = tasks.find((item) => item.id === taskId);
    if (task) void moveTask(task, status);
  };

  const confirmDelete = async () => {
    if (!editingTask || deleting) return;
    setDeleting(true);
    try {
      const response = await api.deleteTask(editingTask.id);
      applyState(response);
      toast(`已删除任务「${editingTask.title}」`, 'info');
      setDeleteOpen(false);
      setDrawerOpen(false);
      setEditingTask(null);
      setForm(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : '删除任务失败，请重试。', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page tasks-page">
      <PageHeader
        eyebrow="TASK ORCHESTRATION"
        title="任务中心"
        subtitle="把目标写清楚，把任务交给对的搭档，然后看着它一步步发生。"
      >
        <button type="button" className="btn btn-primary" onClick={() => openNew('todo')}>
          <Plus size={17} />
          新建任务
        </button>
      </PageHeader>

      <div className="task-toolbar">
        <div className="task-summary">
          <span className="task-summary-icon">
            <ListTodo size={19} />
          </span>
          <div>
            <strong>{tasks.length} 个任务</strong>
            <small>
              {doneCount} 个已交付 · 整体完成率 {completionRate}%
            </small>
          </div>
        </div>
        <div className="task-toolbar-right">
          <label className="search-field">
            <Search size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索任务、描述或标签…"
              aria-label="搜索任务"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
                <X size={14} />
              </button>
            )}
          </label>
          <label className="select-filter">
            <SlidersHorizontal size={15} />
            <select value={agentFilter} onChange={(event) => setAgentFilter(event.target.value)} aria-label="按负责人筛选">
              <option value="all">全部智能体</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name} · {agent.role}
                </option>
              ))}
              <option value="unassigned">未分配</option>
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
      </div>

      <div className="task-board">
        {TASK_COLUMNS.map((column) => {
          const columnTasks = visibleTasks.filter((task) => task.status === column.id);
          return (
            <section
              key={column.id}
              className={cn('task-column', `task-column-${column.id}`, dragOverColumn === column.id && 'is-dragover')}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (dragOverColumn !== column.id) setDragOverColumn(column.id);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setDragOverColumn((current) => (current === column.id ? null : current));
                }
              }}
              onDrop={(event) => handleDrop(event, column.id)}
            >
              <header className="task-column-head">
                <div className="task-column-title">
                  <i style={{ background: column.color }} />
                  <h2>{column.label}</h2>
                  <span className="column-count">{columnTasks.length}</span>
                </div>
                <button
                  type="button"
                  className="column-add-btn"
                  onClick={() => openNew(column.id)}
                  aria-label={`在「${column.label}」中新建任务`}
                >
                  <Plus size={16} />
                </button>
              </header>
              <p className="task-column-hint">{column.hint}</p>
              <div className="task-column-list">
                {columnTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    agent={agents.find((agent) => agent.id === task.agentId)}
                    dragging={dragTaskId === task.id}
                    onOpen={openEdit}
                    onAction={handleAction}
                    onDragStart={handleDragStart}
                    onDragEnd={() => {
                      setDragTaskId(null);
                      setDragOverColumn(null);
                    }}
                  />
                ))}
                {columnTasks.length === 0 && (
                  <div className="task-column-empty">
                    {column.id === 'done' ? <CircleCheck size={21} /> : <Sparkles size={21} />}
                    <p>{query || agentFilter !== 'all' ? '没有符合条件的任务' : column.id === 'todo' ? '新的想法，就从这里开始' : column.id === 'progress' ? '还没有正在推进的任务' : '完成的任务会出现在这里'}</p>
                    {!query && agentFilter === 'all' && (
                      <button type="button" className="link-btn" onClick={() => openNew(column.id)}>
                        添加一个任务
                      </button>
                    )}
                  </div>
                )}
                {dragOverColumn === column.id && dragTaskId && (
                  <div className="task-drop-hint">松手移到这里</div>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <p className="task-board-tip">
        <GripVertical size={13} />
        拖动卡片可以快速切换状态；点击卡片可编辑详情、调整负责人或删除任务。
      </p>

      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        title={editingTask ? '任务详情' : '新建任务'}
        subtitle={editingTask ? '补充上下文与截止时间，让执行更顺畅。' : '把目标写具体一点，智能体会更容易交付你想要的结果。'}
        footer={
          <div className="drawer-footer-row">
            <div>
              {editingTask && (
                <button
                  type="button"
                  className="btn btn-text-danger"
                  onClick={() => setDeleteOpen(true)}
                  disabled={saving}
                >
                  <Trash2 size={15} />
                  删除任务
                </button>
              )}
            </div>
            <div className="drawer-footer-actions">
              <button type="button" className="btn btn-secondary" onClick={closeDrawer} disabled={saving}>
                取消
              </button>
              <button type="submit" form="task-form" className="btn btn-primary" disabled={saving || !form}>
                {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
                {saving ? '正在保存…' : editingTask ? '保存修改' : '创建任务'}
              </button>
            </div>
          </div>
        }
      >
        {form && (
          <form id="task-form" className="form-stack" onSubmit={saveTask}>
            <div className="task-form-status-strip">
              {TASK_COLUMNS.map((column) => (
                <button
                  key={column.id}
                  type="button"
                  className={cn('status-step', form.status === column.id && 'is-active')}
                  onClick={() => changeStatusInForm(column.id)}
                >
                  <span style={{ background: column.color }} />
                  {column.label}
                </button>
              ))}
            </div>

            <label className="field">
              <span className="field-label">任务标题 <i>*</i></span>
              <input
                value={form.title}
                onChange={(event) => updateForm('title', event.target.value)}
                placeholder="例如：整理本周用户反馈，提炼三个优先改进点"
                maxLength={120}
                autoFocus
              />
            </label>

            <label className="field">
              <span className="field-label">任务描述 <small>说明背景、期望产出与验收标准</small></span>
              <textarea
                value={form.description}
                onChange={(event) => updateForm('description', event.target.value)}
                placeholder="补充一些上下文，帮助智能体更准确地理解目标…"
                rows={5}
              />
            </label>

            <div className="form-grid-2">
              <label className="field">
                <span className="field-label">负责智能体</span>
                <span className="select-wrap">
                  <select value={form.agentId} onChange={(event) => updateForm('agentId', event.target.value)}>
                    <option value="">暂不分配</option>
                    {agents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.name} · {agent.role}
                        {agent.status === 'paused' ? '（已暂停）' : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </span>
              </label>
              <label className="field">
                <span className="field-label">截止日期</span>
                <span className="input-icon-wrap">
                  <CalendarDays size={15} />
                  <input
                    type="date"
                    value={form.due}
                    onChange={(event) => updateForm('due', event.target.value)}
                  />
                </span>
              </label>
            </div>

            <div className="field">
              <span className="field-label">优先级</span>
              <div className="priority-picker" role="group" aria-label="选择优先级">
                {(['high', 'medium', 'low'] as TaskPriority[]).map((priority) => (
                  <button
                    key={priority}
                    type="button"
                    className={cn('priority-choice', `priority-${priority}`, form.priority === priority && 'is-active')}
                    onClick={() => updateForm('priority', priority)}
                  >
                    <i />
                    {PRIORITY_LABELS[priority]}
                  </button>
                ))}
              </div>
            </div>

            {form.status === 'progress' && (
              <label className="field">
                <span className="field-label">
                  执行进度 <b>{form.progress}%</b>
                </span>
                <input
                  className="range-input"
                  type="range"
                  min="1"
                  max="99"
                  step="1"
                  value={form.progress}
                  onChange={(event) => updateForm('progress', Number(event.target.value))}
                  style={{
                    background: `linear-gradient(to right, #F3A15B 0%, #F3A15B ${form.progress}%, #E4E9E1 ${form.progress}%, #E4E9E1 100%)`,
                  }}
                />
                <span className="range-scale"><span>刚刚开始</span><span>接近交付</span></span>
              </label>
            )}

            <label className="field">
              <span className="field-label">标签 <small>用逗号分隔，最多 5 个</small></span>
              <input
                value={form.tags}
                onChange={(event) => updateForm('tags', event.target.value)}
                placeholder="例如：增长，Q4，用户研究"
              />
              {parseTags(form.tags).length > 0 && (
                <div className="task-tags task-tags-form">
                  {parseTags(form.tags).map((tag) => (
                    <span key={tag} className="task-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </label>

            {editingTask && (
              <div className="task-meta-card">
                <div>
                  <Clock3 size={14} />
                  创建于 {new Date(editingTask.createdAt).toLocaleDateString('zh-CN')}
                </div>
                <div>最近更新 {relativeTime(editingTask.updatedAt)}</div>
              </div>
            )}

            {formError && <div className="form-error-banner">{formError}</div>}
          </form>
        )}
      </Drawer>

      <ConfirmDialog
        open={deleteOpen}
        title="删除这个任务？"
        description={`「${editingTask?.title || ''}」及其进度记录将被永久移除，这个操作无法撤销。`}
        confirmLabel={deleting ? '正在删除…' : '删除任务'}
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => {
          if (!deleting) setDeleteOpen(false);
        }}
      />
    </div>
  );
}

export function TasksPage() {
  const { state } = useApp();
  if (!state) return null;
  return <TasksInner state={state} />;
}
