import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Code2,
  Crosshair,
  FileText,
  FolderKanban,
  Image as ImageIcon,
  Layers3,
  ListTodo,
  MessageSquareText,
  Radar,
  Swords,
  Users,
  Video as VideoIcon,
} from 'lucide-react';
import { AgentAvatar } from '../components/AgentAvatar';
import { ARTIFACT_TYPE_LABELS, ARTIFACT_TYPE_ORDER } from '../artifactMeta';
import { useApp } from '../state';
import type { ArtifactItem, ArtifactSpace, ArtifactType, Agent, WorkGroup } from '../types';
import { cn, relativeTime } from '../utils';

const ROUNDS_PER_BATCH = 10;

const ARTIFACT_ICONS: Record<ArtifactType, typeof FileText> = {
  document: FileText,
  code: Code2,
  image: ImageIcon,
  video: VideoIcon,
};

const MODALITY_LABELS = { text: '文本', image: '图片', video: '视频' } as const;
const MODALITY_ICONS = { text: MessageSquareText, image: ImageIcon, video: VideoIcon } as const;
const GROUP_STATUS_LABELS: Record<WorkGroup['status'], string> = {
  working: '协作进行中',
  awaiting_approval: '等待批准',
  completed: '已结束',
};

function sortNewest(artifacts: Array<{ artifact: ArtifactItem; space: ArtifactSpace }>) {
  return [...artifacts].sort((left, right) =>
    right.artifact.createdAt.localeCompare(left.artifact.createdAt),
  );
}

function projectArtifactCounts(space: ArtifactSpace): Record<ArtifactType, number> {
  const counts: Record<ArtifactType, number> = { document: 0, code: 0, image: 0, video: 0 };
  for (const artifact of space.artifacts || []) {
    if (Object.prototype.hasOwnProperty.call(counts, artifact.type)) counts[artifact.type] += 1;
  }
  return counts;
}

export function BattleDashboardPage() {
  const { state } = useApp();
  if (!state) return null;

  const { agents, tasks, settings } = state;
  const workgroups = state.workgroups || [];
  const artifactSpaces = state.artifactSpaces || [];

  const artifactEntries = sortNewest(
    artifactSpaces.flatMap((space) =>
      (space.artifacts || []).map((artifact) => ({ artifact, space })),
    ),
  );
  const agentById = new Map(agents.map((agent) => [agent.id, agent]));
  const workingGroups = workgroups.filter((group) => group.status === 'working');
  const awaitingGroups = workgroups.filter((group) => group.status === 'awaiting_approval');
  const onlineAgents = agents.filter((agent) => agent.status === 'online');

  const activeAssignments = workingGroups.flatMap((group) => {
    const round = group.rounds[group.rounds.length - 1];
    if (!round) return [];
    return round.assignments
      .filter((assignment) => assignment.status === 'assigned')
      .map((assignment) => ({ group, round, assignment }));
  });

  const botRows = agents
    .map((agent) => {
      const activeTasks = tasks.filter(
        (task) => task.agentId === agent.id && task.status !== 'done',
      );
      const assignments = activeAssignments.filter(
        (entry) => entry.assignment.agentId === agent.id,
      );
      const outputs = artifactEntries.filter(
        ({ artifact }) => artifact.createdByAgentId === agent.id,
      );
      const submitted = workgroups.reduce(
        (sum, group) =>
          sum +
          group.rounds.reduce(
            (roundSum, round) =>
              roundSum +
              round.assignments.filter(
                (assignment) =>
                  assignment.agentId === agent.id && assignment.status === 'submitted',
              ).length,
            0,
          ),
        0,
      );
      const projectIds = new Set(outputs.map(({ space }) => space.id));
      for (const entry of assignments) {
        if (entry.group.artifactSpaceId) projectIds.add(entry.group.artifactSpaceId);
      }
      return {
        agent,
        activeTasks,
        assignments,
        outputs,
        submitted,
        projectCount: projectIds.size,
        activeCount: assignments.length + activeTasks.length,
      };
    })
    .sort((left, right) => {
      if (left.agent.kind === 'assistant' && right.agent.kind !== 'assistant') return -1;
      if (right.agent.kind === 'assistant' && left.agent.kind !== 'assistant') return 1;
      return right.activeCount - left.activeCount;
    });

  const totalActive = botRows.reduce((sum, row) => sum + row.activeCount, 0);

  const projectRows = artifactSpaces
    .map((space) => {
      const group = workgroups.find((item) => item.artifactSpaceId === space.id) || null;
      const counts = projectArtifactCounts(space);
      const latest = [...(space.artifacts || [])].sort((left, right) =>
        right.createdAt.localeCompare(left.createdAt),
      )[0] || null;
      return { space, group, counts, latest };
    })
    .sort((left, right) => right.space.updatedAt.localeCompare(left.space.updatedAt));

  const resolveModelForAgent = (agent: Agent, modality: 'text' | 'image' | 'video') => {
    const boundId =
      modality === 'text'
        ? agent.modelConfigId
        : modality === 'image'
          ? agent.imageModelConfigId
          : agent.videoModelConfigId;
    const bound = settings.modelConfigs.find(
      (config) => config.id === boundId && (config.modality || 'text') === modality,
    );
    if (bound) return bound;
    if (modality !== 'text') return null;
    return (
      settings.modelConfigs.find(
        (config) => config.id === (settings.defaultModelConfigIds?.text || settings.defaultModelConfigId),
      ) ||
      settings.modelConfigs.find((config) => (config.modality || 'text') === 'text') ||
      null
    );
  };

  return (
    <div className="page battle-page">
      <section className="battle-hero">
        <div className="battle-hero-grid" aria-hidden="true" />
        <div className="battle-hero-glow" aria-hidden="true" />
        <div className="battle-hero-copy">
          <span className="battle-kicker">
            <Radar size={14} />
            OPERATION COMMAND
            <i />
            LIVE
          </span>
          <h1>
            作战<span>大屏</span>
          </h1>
          <p>
            看清每一支 Bot 兵力：谁在处理什么、承担什么分工、交出了哪些作品。项目启动后，
            产物空间会自动建立，每轮提交都会沉淀为可点击查看的项目作品。
          </p>
          <div className="battle-hero-actions">
            <Link to="/workgroups" className="battle-cta">
              <Crosshair size={16} />
              发起团队协作
            </Link>
            <Link to="/artifacts" className="battle-cta battle-cta-ghost">
              查看全部项目
              <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>

        <div className="battle-radar" aria-hidden="true">
          <div className="battle-radar-ring ring-one" />
          <div className="battle-radar-ring ring-two" />
          <div className="battle-radar-ring ring-three" />
          <div className="battle-radar-sweep" />
          <div className="battle-radar-core">
            <Swords size={30} />
          </div>
          <span className="battle-radar-blip blip-one" />
          <span className="battle-radar-blip blip-two" />
          <span className="battle-radar-blip blip-three" />
          <span className="battle-radar-readout">BOT 编队 · {onlineAgents.length} 在线</span>
        </div>

        <div className="battle-hero-metrics">
          <div className="battle-metric">
            <span className="battle-metric-label">
              <Users size={13} />
              在线 Bot
            </span>
            <strong>
              {onlineAgents.length}
              <small> / {agents.length}</small>
            </strong>
            <span className="battle-metric-hint">作战编队就位</span>
          </div>
          <div className="battle-metric">
            <span className="battle-metric-label">
              <ListTodo size={13} />
              在办工作
            </span>
            <strong>{totalActive}</strong>
            <span className="battle-metric-hint">任务 + 协作轮次</span>
          </div>
          <div className="battle-metric">
            <span className="battle-metric-label">
              <Boxes size={13} />
              已归档作品
            </span>
            <strong>{artifactEntries.length}</strong>
            <span className="battle-metric-hint">可点击直达项目</span>
          </div>
          <div className="battle-metric">
            <span className="battle-metric-label">
              <FolderKanban size={13} />
              作战项目
            </span>
            <strong>{artifactSpaces.length}</strong>
            <span className="battle-metric-hint">{awaitingGroups.length ? `${awaitingGroups.length} 个等待批准` : '自动产物空间'}</span>
          </div>
        </div>
      </section>

      {awaitingGroups.length > 0 && (
        <Link to={`/workgroups/${awaitingGroups[0].id}`} className="battle-alert">
          <span className="battle-alert-icon">
            <Clock3 size={17} />
          </span>
          <span>
            <strong>
              {awaitingGroups.length > 1
                ? `${awaitingGroups.length} 个协作组正在等你批准`
                : `《${awaitingGroups[0].title}》正在等你批准`}
            </strong>
            <small>第 10 轮后已自动停下来，批准后才会继续下一批工作。</small>
          </span>
          <span className="battle-alert-link">
            去批准
            <ChevronRight size={15} />
          </span>
        </Link>
      )}

      <div className="battle-main-grid">
        <section className="battle-panel battle-squad-panel">
          <header className="battle-panel-head">
            <div>
              <span className="battle-panel-eyebrow">SQUAD ROSTER</span>
              <h2>作战编队</h2>
            </div>
            <Link to="/agents" className="battle-text-link">
              管理成员
              <ChevronRight size={14} />
            </Link>
          </header>

          <div className="battle-bot-grid">
            {botRows.map((row) => {
              const { agent, activeTasks, assignments, outputs, activeCount, submitted } = row;
              return (
                <article
                  key={agent.id}
                  className={cn(
                    'battle-bot-card',
                    agent.kind === 'assistant' && 'is-manager',
                    agent.status === 'paused' && 'is-paused',
                  )}
                >
                  <div className="battle-bot-head">
                    <AgentAvatar agent={agent} size="lg" showStatus />
                    <div className="battle-bot-identity">
                      <div className="battle-bot-name-row">
                        <h3>{agent.name}</h3>
                        <span className="battle-bot-role">{agent.role}</span>
                        {agent.kind === 'assistant' && <span className="battle-bot-manager-tag">总经理</span>}
                      </div>
                      <p>{agent.description || '随时待命，等待新的作战分工。'}</p>
                    </div>
                    <div className="battle-bot-load" aria-label={`在办 ${activeCount} 项`}>
                      <strong>{activeCount}</strong>
                      <span>在办</span>
                    </div>
                  </div>

                  <div className="battle-bot-stats">
                    <span>
                      <ListTodo size={13} />
                      在办 <b>{activeCount}</b>
                    </span>
                    <span>
                      <CheckCircle2 size={13} />
                      已提交 <b>{submitted}</b>
                    </span>
                    <span>
                      <Layers3 size={13} />
                      作品 <b>{outputs.length}</b>
                    </span>
                    <span>
                      <FolderKanban size={13} />
                      项目 <b>{row.projectCount}</b>
                    </span>
                  </div>

                  <div className="battle-bot-section">
                    <span className="battle-bot-section-label">
                      <Crosshair size={12} />
                      当前分工
                    </span>
                    {activeCount > 0 ? (
                      <ul className="battle-task-list">
                        {assignments.slice(0, 2).map(({ group, round, assignment }) => (
                          <li key={assignment.id}>
                            <span className="battle-task-kind">协作</span>
                            <span>
                              {group.title} · {round.stage}
                            </span>
                          </li>
                        ))}
                        {activeTasks.slice(0, 2).map((task) => (
                          <li key={task.id}>
                            <span className="battle-task-kind is-task">任务</span>
                            <span>{task.title}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="battle-standby">待命中，等待分配新的作战任务。</p>
                    )}
                  </div>

                  <div className="battle-bot-section">
                    <span className="battle-bot-section-label">
                      <Boxes size={12} />
                      代表作品
                      {outputs.length > 0 && <small>{outputs.length} 件已归档</small>}
                    </span>
                    {outputs.length > 0 ? (
                      <div className="battle-work-list">
                        {outputs.slice(0, 2).map(({ artifact, space }) => (
                          <Link
                            key={artifact.id}
                            to={`/artifacts/${space.id}?artifact=${artifact.id}`}
                            className="battle-work-link"
                            title={`进入项目「${space.name}」查看《${artifact.name}》`}
                          >
                            <span className={cn('battle-work-type', `is-${artifact.type}`)}>
                              {ARTIFACT_TYPE_LABELS[artifact.type]}
                            </span>
                            <span className="battle-work-copy">
                              <strong>{artifact.name}</strong>
                              <small>{space.name}</small>
                            </span>
                            <ChevronRight size={13} />
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <p className="battle-standby">还没有归档作品，完成一轮协作后将在这里出现。</p>
                    )}
                  </div>

                  <div className="battle-bot-foot">
                    <div className="battle-model-loadout" aria-label="已启用模型">
                      {(['text', 'image', 'video'] as const).map((modality) => {
                        const config = resolveModelForAgent(agent, modality);
                        if (!config) return null;
                        const Icon = MODALITY_ICONS[modality];
                        return (
                          <span
                            key={modality}
                            className={cn('battle-model-chip', `is-${modality}`)}
                            title={`${MODALITY_LABELS[modality]}模型：${config.name}`}
                          >
                            <Icon size={11} />
                            {config.name}
                          </span>
                        );
                      })}
                    </div>
                    <Link to={`/chat?agent=${agent.id}`} className="battle-bot-action">
                      安排工作
                      <ArrowUpRight size={13} />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <aside className="battle-panel battle-feed-panel">
          <header className="battle-panel-head">
            <div>
              <span className="battle-panel-eyebrow">LATEST OUTPUTS</span>
              <h2>最新作品</h2>
            </div>
            <Link to="/artifacts" className="battle-text-link">
              全部
              <ChevronRight size={14} />
            </Link>
          </header>

          {artifactEntries.length === 0 ? (
            <div className="battle-feed-empty">
              <span>
                <Boxes size={22} />
              </span>
              <strong>作品还没有归档</strong>
              <p>发起一次团队协作，成员的每轮提交会自动进入项目产物空间。</p>
              <Link to="/workgroups" className="battle-text-link">
                去发起协作 <ArrowUpRight size={13} />
              </Link>
            </div>
          ) : (
            <div className="battle-feed-list">
              {artifactEntries.slice(0, 6).map(({ artifact, space }) => {
                const author = artifact.createdByAgentId
                  ? agentById.get(artifact.createdByAgentId)
                  : undefined;
                const Icon = ARTIFACT_ICONS[artifact.type] || FileText;
                return (
                  <Link
                    key={artifact.id}
                    to={`/artifacts/${space.id}?artifact=${artifact.id}`}
                    className="battle-feed-item"
                  >
                    <span className={cn('battle-feed-icon', `is-${artifact.type}`)}>
                      <Icon size={16} />
                    </span>
                    <span className="battle-feed-copy">
                      <span className="battle-feed-meta">
                        {ARTIFACT_TYPE_LABELS[artifact.type]} · {relativeTime(artifact.createdAt)}
                      </span>
                      <strong>{artifact.name}</strong>
                      <small>
                        {author ? `${author.name} · ${author.role}` : '项目成员'} · {space.name}
                      </small>
                    </span>
                    <ChevronRight size={14} />
                  </Link>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      <section className="battle-panel battle-projects-panel">
        <header className="battle-panel-head">
          <div>
            <span className="battle-panel-eyebrow">PROJECT ARENAS · AUTO FILED</span>
            <h2>项目战场</h2>
          </div>
          <span className="battle-projects-hint">
            <FolderKanban size={13} />
            协作项目自动建立产物空间
          </span>
        </header>

        {projectRows.length === 0 ? (
          <div className="battle-projects-empty">
            <span className="battle-projects-empty-icon">
              <FolderKanban size={25} />
            </span>
            <div>
              <strong>项目产物空间还没有建立</strong>
              <p>
                在「团队创建」发起一次团队协作，总经理小序会自动为项目建一个产物空间，
                并把项目简报和每轮成员提交归档进去。
              </p>
            </div>
            <Link to="/workgroups" className="battle-cta battle-cta-small">
              <Crosshair size={15} />
              发起团队协作
            </Link>
          </div>
        ) : (
          <div className="battle-project-grid">
            {projectRows.map(({ space, group, counts, latest }) => (
              <Link
                key={space.id}
                to={`/artifacts/${space.id}`}
                className="battle-project-card"
              >
                <div className="battle-project-top">
                  <span className="battle-project-icon">
                    <FolderKanban size={20} />
                  </span>
                  <span
                    className={cn(
                      'battle-project-state',
                      group ? `is-${group.status}` : 'is-manual',
                    )}
                  >
                    {group ? GROUP_STATUS_LABELS[group.status] : '手动产物空间'}
                  </span>
                </div>
                <h3>{space.name}</h3>
                <p>{space.description || '这个项目还没有说明。'}</p>
                <div className="battle-project-types">
                  {ARTIFACT_TYPE_ORDER.filter((type) => counts[type] > 0).map((type) => {
                    const Icon = ARTIFACT_ICONS[type];
                    return (
                      <span key={type} className={cn(`is-${type}`)}>
                        <Icon size={12} />
                        {ARTIFACT_TYPE_LABELS[type]} {counts[type]}
                      </span>
                    );
                  })}
                  {space.artifacts.length === 0 && <span className="is-empty">等待第一件作品</span>}
                </div>
                {group && (
                  <div className="battle-project-progress">
                    <div>
                      <span style={{ width: `${Math.min(100, (group.roundInBatch / ROUNDS_PER_BATCH) * 100)}%` }} />
                    </div>
                    <small>
                      第 {Math.min(ROUNDS_PER_BATCH, group.roundInBatch || (group.status === 'working' ? 1 : 0))}/10 轮 · 累计 {group.totalRounds} 轮
                    </small>
                  </div>
                )}
                <div className="battle-project-foot">
                  <span>{latest ? `最新：${latest.name}` : '项目已就绪，等待产出'}</span>
                  <span>
                    进入项目
                    <ChevronRight size={14} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
