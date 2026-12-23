import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  LoaderCircle,
  Plus,
  Sparkles,
  UsersRound,
  Workflow,
} from 'lucide-react';
import { api } from '../api';
import { AgentAvatar } from './AgentAvatar';
import { Drawer } from './Overlays';
import { WorkgroupCard } from './WorkgroupCard';
import { useApp } from '../state';
import { useToast } from '../toast';

const WORKGROUP_SUGGESTIONS = [
  {
    title: '新品发布筹备',
    brief: '为新品发布做一套两周的筹备计划：梳理目标用户与核心信息，设计内容和渠道安排，检查交付节点，并输出可执行的发布清单。',
  },
  {
    title: '用户访谈洞察整理',
    brief: '整理最近的用户访谈记录，提炼最值得优先解决的三个问题，给出证据、机会判断和下一步验证方式。',
  },
  {
    title: '帮助中心 FAQ 优化',
    brief: '优化帮助中心的常见问题：梳理用户最常问的十个问题，统一回答口径，检查步骤是否清晰可执行，并给出最终发布稿。',
  },
];

export function TeamCollaborationPanel() {
  const { state, applyState } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const sortedGroups = useMemo(
    () => [...(state?.workgroups || [])].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
    [state?.workgroups],
  );

  if (!state) return null;
  const assistant = state.agents.find((agent) => agent.kind === 'assistant');
  const pending = sortedGroups.filter((group) => group.status === 'awaiting_approval').length;
  const preview = sortedGroups.slice(0, 3);

  const openComposer = () => {
    setTitle('');
    setBrief('');
    setError('');
    setOpen(true);
  };

  const closeComposer = () => {
    if (saving) return;
    setOpen(false);
    setError('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const cleanBrief = brief.trim();
    if (cleanBrief.length < 8) {
      setError('请把工作目标写得更具体一些（至少 8 个字），助手 Bot 才能准确检查与分工。');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await api.createWorkgroup({ title: title.trim(), brief: cleanBrief });
      applyState(response);
      setSaving(false);
      setOpen(false);
      toast('助手 Bot 已检查任务并拉起协作组');
      navigate(`/workgroups/${response.id}`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '发起协作失败，请稍后重试。');
      setSaving(false);
    }
  };

  return (
    <>
      <section className="team-assistant-card">
        <div className="team-assistant-avatar">
          {assistant ? (
            <AgentAvatar agent={assistant} size="xl" showStatus />
          ) : (
            <span className="team-assistant-placeholder">
              <Workflow size={28} />
            </span>
          )}
        </div>
        <div className="team-assistant-copy">
          <span className="team-assistant-kicker">
            <Sparkles size={12} />
            TEAM ASSISTANT
          </span>
          <h2>{assistant ? `${assistant.name} · ${assistant.role}` : '团队助手尚未就位'}</h2>
          <p>
            {assistant?.description ||
              '助手 Bot 会把你的目标拆成分工，拉起合适的成员组队，逐轮检查提交并安排下一步。'}
          </p>
          <div className="team-assistant-rules">
            <span>
              <b>1</b> 检查目标与分工
            </span>
            <span>
              <b>2</b> 拉起 Bot 协作组
            </span>
            <span>
              <b>3</b> 逐轮提交与检查
            </span>
            <span>
              <b>4</b> 每 10 轮停下汇报
            </span>
          </div>
        </div>
        <div className="team-assistant-actions">
          <button type="button" className="btn btn-primary" onClick={openComposer}>
            <Plus size={16} />
            发起团队协作
          </button>
          {sortedGroups.length > 0 && (
            <Link to="/workgroups" className="text-link">
              <UsersRound size={14} />
              协作组 {sortedGroups.length}
            </Link>
          )}
          {pending > 0 && (
            <Link to="/workgroups" className="team-assistant-pending">
              <i />
              {pending} 个协作组等待你批准
            </Link>
          )}
        </div>
      </section>

      {preview.length > 0 && (
        <section className="workgroup-preview" aria-label="最近协作组">
          <div className="workgroup-preview-head">
            <div>
              <span className="eyebrow">WORKGROUPS</span>
              <h2>协作组</h2>
            </div>
            <Link to="/workgroups" className="text-link">
              查看全部
              <ArrowRight size={14} />
            </Link>
          </div>
          <div className="workgroup-grid">
            {preview.map((group) => (
              <WorkgroupCard key={group.id} group={group} agents={state.agents} />
            ))}
          </div>
        </section>
      )}

      <Drawer
        open={open}
        onClose={closeComposer}
        title="发起团队协作"
        subtitle="告诉助手 Bot 你要完成什么，它会检查目标、选择成员、拉起协作组并跟进每一轮。"
        width="lg"
        footer={
          <div className="drawer-footer-row">
            <div />
            <div className="drawer-footer-actions">
              <button type="button" className="btn btn-secondary" onClick={closeComposer} disabled={saving}>
                取消
              </button>
              <button type="submit" form="workgroup-form" className="btn btn-primary" disabled={saving}>
                {saving ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}
                {saving ? '助手正在分工…' : '交给助手 Bot'}
              </button>
            </div>
          </div>
        }
      >
        <form id="workgroup-form" className="form-stack" onSubmit={submit}>
          <div className="workgroup-composer-flow">
            <span>检查目标</span>
            <i>→</i>
            <span>分工检查组队</span>
            <i>→</i>
            <span>逐轮检查</span>
            <i>→</i>
            <span>10 轮后汇报待批</span>
          </div>
          <label className="field">
            <span className="field-label">
              工作标题 <small>可选，不填则由目标自动生成</small>
            </span>
            <input
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (error) setError('');
              }}
              placeholder="例如：新品发布筹备"
              maxLength={60}
              autoFocus
            />
          </label>
          <label className="field">
            <span className="field-label">
              工作目标 <i>*</i>
              <small>助手会据此选人和拆分第一轮任务</small>
            </span>
            <textarea
              value={brief}
              onChange={(event) => {
                setBrief(event.target.value);
                if (error) setError('');
              }}
              placeholder="例如：为新品发布做两周筹备计划，梳理目标用户与核心信息，输出内容与渠道安排、验收标准和可执行清单。"
              rows={6}
              maxLength={4000}
            />
            <span className="field-help">{brief.trim().length} / 4000 字</span>
          </label>
          <div className="workgroup-suggestions">
            <span>试试示例：</span>
            {WORKGROUP_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion.title}
                type="button"
                onClick={() => {
                  setTitle(suggestion.title);
                  setBrief(suggestion.brief);
                  setError('');
                }}
              >
                {suggestion.title}
              </button>
            ))}
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="workgroup-composer-note">
            <Check size={15} />
            <span>
              助手 Bot 会自动选择最合适的在线成员组队。每完成 10 轮，它都会停下向你汇报并等待批准，不会自动开启下一批。
            </span>
          </div>
        </form>
      </Drawer>
    </>
  );
}
