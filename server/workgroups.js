import crypto from 'node:crypto';
import { addArtifact, createArtifactSpace } from './artifacts.js';

export const WORKGROUP_BATCH_SIZE = 10;
export const ASSISTANT_AGENT_ID = 'agent-assistant';

const STAGES = [
  {
    name: '目标对齐与验收标准',
    short: '目标对齐',
    deliver: '把目标转成可检查的验收标准，标出范围、边界与关键假设',
    evidence: '已逐条核对目标、交付对象和完成条件，补充了范围边界与关键假设。',
    question: '成功标准是否以「可验收的完整交付」为第一优先级？',
  },
  {
    name: '资料与事实盘点',
    short: '资料盘点',
    deliver: '列出已有资料、事实依据、信息缺口与待验证假设',
    evidence: '已对现有资料分类，区分事实、推测和仍需验证的来源。',
    question: '是否还有未共享的客户反馈或历史数据需要纳入？',
  },
  {
    name: '方案与路径设计',
    short: '方案设计',
    deliver: '给出两条可选路径，说明收益、成本与取舍',
    evidence: '已按「交付确定性、成本、可逆性」比较方案，并给出优先推荐。',
    question: '是否接受先做小范围验证，再决定是否扩大投入？',
  },
  {
    name: '任务细化与责任分工',
    short: '分工细化',
    deliver: '把选定的方案拆成可执行的步骤、负责人和交付格式',
    evidence: '已把工作拆成可检查的步骤，标注了输入、输出与主责人。',
    question: '是否有新的截止时间或资源限制需要加入？',
  },
  {
    name: '核心内容与产物制作',
    short: '核心产出',
    deliver: '按既定分工完成本轮核心交付物',
    evidence: '已产出可直接进入检查的初版成果，并标注了引用与关键假设。',
    question: '哪一部分需要更详细或更简洁？',
  },
  {
    name: '交叉检查与风险校验',
    short: '交叉检查',
    deliver: '从不同角色视角检查逻辑、数据、风险与遗漏',
    evidence: '已从反方视角找出薄弱点，并补充了修正建议和优先级。',
    question: '按影响与概率排序后的风险顺序，是否接受？',
  },
  {
    name: '修订与质量提升',
    short: '修订完善',
    deliver: '根据检查意见修订，补齐证据与表达细节',
    evidence: '已完成关键修订，补齐来源、边界说明和表达细节。',
    question: '是否还有必须统一的口径或品牌措辞？',
  },
  {
    name: '验收标准核对',
    short: '验收核对',
    deliver: '逐项对照验收标准验证，记录未通过项与原因',
    evidence: '已逐项核对验收标准，列出通过项与仍需确认的例外。',
    question: '未通过项是继续返工，还是作为已知限制记录？',
  },
  {
    name: '成果整合与交付准备',
    short: '成果整合',
    deliver: '整合各成员产出，形成交付版本与使用说明',
    evidence: '已将各视角产出合并为统一版本，并整理好交付说明。',
    question: '交付对象最关心的是结论、过程，还是可直接复用的模板？',
  },
  {
    name: '最终交付与阶段复盘',
    short: '复盘交付',
    deliver: '确认最终交付物，复盘协作效果并列出后续选项',
    evidence: '已完成最终检查与复盘，列出可复用成果和下一阶段建议。',
    question: '是否批准进入下一批 10 轮，继续深化或扩展？',
  },
];

const ROLE_KEYWORDS = {
  'agent-data': ['数据', '指标', '分析', '报表', '表格', '数字', '预算', '统计', '成本', '趋势', '留存', '转化'],
  'agent-content': ['文案', '内容', '文章', '公众号', '小红书', '品牌', '宣传', '策划', '稿', '标题', '海报', '推广'],
  'agent-research': ['调研', '研究', '访谈', '竞品', '市场', '资料', '信息', '用户', '洞察', '验证', '事实'],
  'agent-code': ['代码', '开发', '接口', '程序', '系统', '前端', '后端', '修复', 'bug', '技术', '页面', '网站', '部署'],
  'agent-cs': ['客户', '服务', '反馈', '欢迎', '客服', '体验', '沟通', '邮件'],
  'agent-ops': ['流程', '自动化', '排期', '计划', '安排', '汇总', '归档', '复盘', '会议', '负责人'],
};

const ROLE_FOCUS = {
  'agent-data': '重点核对数据口径、样本范围和可验证指标。',
  'agent-content': '重点确保表达清晰、贴合受众并保留可复用的文案结构。',
  'agent-research': '重点区分事实与假设，并标出还需要查证的来源。',
  'agent-code': '重点检查实现路径、边界条件与可验证的检查点。',
  'agent-cs': '重点从客户体验出发，检查响应是否真正解决了问题。',
  'agent-ops': '重点补齐流程步骤、负责人、依赖与异常处理。',
};

export class WorkgroupError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'WorkgroupError';
    this.status = status;
  }
}

function makeId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function nowIso() {
  return new Date().toISOString();
}

function artifactNamePart(value) {
  return compactText(value).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || '未命名';
}

function addWorkgroupArtifact(db, space, dataDir, { fileName, content, description, agentId, workgroupId }) {
  if (!space || !dataDir) return null;
  try {
    return addArtifact(
      db,
      space.id,
      {
        fileName,
        data: Buffer.from(content, 'utf8').toString('base64'),
        description,
        createdByAgentId: agentId,
        workgroupId,
        source: 'workgroup',
      },
      dataDir,
    );
  } catch (error) {
    console.error('[workgroup artifact]', error);
    return null;
  }
}

function ensureWorkgroupArtifactSpace(db, group, dataDir) {
  let space = group.artifactSpaceId
    ? (db.artifactSpaces || []).find((item) => item.id === group.artifactSpaceId)
    : null;
  if (!space) {
    space = (db.artifactSpaces || []).find((item) => item.workgroupId === group.id) || null;
  }
  if (!space) {
    space = createArtifactSpace(db, {
      name: group.title,
      description: `由总经理小序为协作项目「${group.title}」自动创建。工作目标：${group.brief}`,
    });
    space.workgroupId = group.id;
  }
  group.artifactSpaceId = space.id;
  if (dataDir && !space.artifacts.some((artifact) => artifact.fileName === '00-项目简报.md')) {
    const memberLines = group.memberIds
      .map((id) => {
        const agent = db.agents.find((item) => item.id === id);
        return `- ${agent?.name || '成员'} · ${agent?.role || '团队成员'}`;
      })
      .join('\n');
    addWorkgroupArtifact(db, space, dataDir, {
      fileName: '00-项目简报.md',
      description: `协作项目《${group.title}》启动简报。`,
      agentId: group.assistantId,
      workgroupId: group.id,
      content: [
        `# ${group.title}`,
        '',
        '## 工作目标',
        '',
        group.brief,
        '',
        '## 团队分工',
        '',
        memberLines || '- 待分配',
        '',
        '## 协作规则',
        '',
        '- 每轮由成员提交阶段成果，总经理检查后安排下一轮。',
        '- 每完成 10 轮停下汇报，获得明确批准后才继续下一批。',
        '- 每轮提交会自动归档为本项目产物；负责人可将新增文件补充到此产物空间。',
        '',
        '> 本文件由总经理小序在拉起协作组时自动生成。项目空间与作品记录由团队协作自动维护。',
      ].join('\n'),
    });
  }
  return space;
}

export const ASSISTANT_ROLE = '总经理';
export const ASSISTANT_DESCRIPTION =
  '作为团队总经理，根据你的想法创建不同岗位的 Bot，规划分工、安排协作、检查交付并跟进每轮进度。';
export const ASSISTANT_SYSTEM_PROMPT =
  '你是团队总经理小序。你的职责是理解用户的想法，规划需要哪些岗位与成员，并在用户要求时创建对应岗位的 Bot；新成员要配置角色设定、工具箱和知识库。团队成员到位后，把目标拆成阶段任务，选择最合适的成员组成协作组并分配第一轮任务。每轮收到成员提交后先检查，再安排下一轮；每完成 10 轮必须停下来向用户汇报并等待批准，未获批准不得继续。用简洁、可执行的语言给出计划与结论，不编造事实。';

export function createAssistantAgent(now = new Date()) {
  return {
    id: ASSISTANT_AGENT_ID,
    name: '小序',
    role: ASSISTANT_ROLE,
    kind: 'assistant',
    description: ASSISTANT_DESCRIPTION,
    systemPrompt: ASSISTANT_SYSTEM_PROMPT,
    model: 'deepseek-chat',
    color: '#D6A046',
    icon: 'workflow',
    status: 'online',
    tools: ['file-reader', 'data-analysis', 'memory'],
    plugins: [],
    knowledgeIds: [],
    temperature: 0.35,
    createdAt: now.toISOString(),
    stats: { conversations: 0, successRate: 100, avgResponse: 0.8, tokens: 0 },
  };
}

/**
 * Make old workbench databases collaboration-ready. Keeps this migration
 * idempotent so it can be called after loading any profile data.
 */
export function ensureCollaborationState(db) {
  let changed = false;
  if (!db || typeof db !== 'object') return false;
  if (!Array.isArray(db.workgroups)) {
    db.workgroups = [];
    changed = true;
  }
  if (Array.isArray(db.agents)) {
    let assistant = db.agents.find((agent) => agent?.kind === 'assistant');
    if (!assistant) {
      assistant = createAssistantAgent(new Date());
      db.agents.unshift(assistant);
      changed = true;
    } else {
      if (assistant.role !== ASSISTANT_ROLE) {
        assistant.role = ASSISTANT_ROLE;
        changed = true;
      }
      if (assistant.description !== ASSISTANT_DESCRIPTION) {
        assistant.description = ASSISTANT_DESCRIPTION;
        changed = true;
      }
      if (assistant.systemPrompt !== ASSISTANT_SYSTEM_PROMPT) {
        assistant.systemPrompt = ASSISTANT_SYSTEM_PROMPT;
        changed = true;
      }
    }
  }
  return changed;
}

function compactText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function deriveTitle(brief) {
  const text = compactText(brief).replace(/[。.!！?？]+$/, '');
  if (!text) return '团队协作任务';
  return text.length > 26 ? `${text.slice(0, 26)}…` : text;
}

function getAssistant(db) {
  const assistant = db.agents.find((agent) => agent?.kind === 'assistant');
  if (!assistant) throw new WorkgroupError('总经理尚未准备好，请刷新后重试。', 409);
  return assistant;
}

function memberCandidates(db, brief) {
  const assistants = new Set();
  for (const agent of db.agents) if (agent?.kind === 'assistant') assistants.add(agent.id);
  const allMembers = db.agents.filter((agent) => agent && !assistants.has(agent.id));
  const online = allMembers.filter((agent) => agent.status === 'online');
  const pool = online.length >= 2 ? online : allMembers;
  const text = compactText(brief).toLowerCase();
  const scored = pool.map((agent, index) => {
    let score = 0;
    if (text.includes(String(agent.name || '').toLowerCase())) score += 20;
    for (const keyword of ROLE_KEYWORDS[agent.id] || []) {
      if (text.includes(keyword)) score += 3;
    }
    for (const word of String(agent.role || '').split(/[，,、/\s]+/)) {
      if (word.length >= 2 && text.includes(word)) score += 2;
    }
    if (String(agent.role || '').includes('助手')) score += 1;
    return { agent, score, index };
  });
  scored.sort(
    (left, right) =>
      right.score - left.score ||
      (right.agent.stats?.successRate || 0) - (left.agent.stats?.successRate || 0) ||
      left.index - right.index,
  );
  const chosen = scored.filter((item) => item.score > 0).slice(0, 3).map((item) => item.agent);
  if (chosen.length === 0) {
    for (const item of scored) {
      if (chosen.length >= Math.min(3, scored.length)) break;
      chosen.push(item.agent);
    }
  }
  if (chosen.length < 2) {
    for (const item of scored) {
      if (chosen.length >= Math.min(2, scored.length)) break;
      if (!chosen.some((agent) => agent.id === item.agent.id)) chosen.push(item.agent);
    }
  }
  return chosen;
}

function pushMessage(group, role, content, extra = {}) {
  const message = {
    id: makeId('wgmsg'),
    role,
    content,
    ...(extra.authorId ? { authorId: extra.authorId } : {}),
    ...(extra.kind ? { kind: extra.kind } : {}),
    ...(typeof extra.round === 'number' ? { round: extra.round } : {}),
    createdAt: extra.createdAt || nowIso(),
  };
  group.messages.push(message);
  group.updatedAt = message.createdAt;
  return message;
}

function assignmentText(group, assignment, agent) {
  const stage = STAGES[(assignment.indexInBatch - 1) % STAGES.length];
  return `第 ${assignment.indexInBatch}/10 轮 · ${stage.name}（${agent.role}）\n${assignment.instruction}`;
}

function createRound(group, db, indexInBatch) {
  const stage = STAGES[(indexInBatch - 1) % STAGES.length];
  const roundNo = group.rounds.length + 1;
  const batch = Math.floor((roundNo - 1) / WORKGROUP_BATCH_SIZE) + 1;
  const createdAt = nowIso();
  const assignments = group.memberIds.map((agentId) => {
    const agent = db.agents.find((item) => item.id === agentId);
    const role = agent?.role || '团队成员';
    return {
      id: makeId('wgassign'),
      agentId,
      title: `${stage.short} · ${role}`,
      instruction: `${stage.deliver}。请从「${role}」的视角推进「${group.title}」，并提交本轮产出、检查依据与待确认问题。`,
      status: 'assigned',
    };
  });
  const round = {
    id: makeId('wg-round'),
    number: roundNo,
    batch,
    indexInBatch,
    stage: stage.name,
    assignments,
    createdAt,
    completedAt: null,
  };
  group.rounds.push(round);

  const assigneeLines = assignments.map((assignment) => {
    const agent = db.agents.find((item) => item.id === assignment.agentId);
    return `• @${agent?.name || '成员'}（${agent?.role || '团队成员'}）：${assignment.instruction}`;
  });
  pushMessage(
    group,
    'assistant',
    `第 ${indexInBatch}/10 轮 · ${stage.name}\n${assigneeLines.join('\n')}\n\n${indexInBatch === 10 ? '这是本批最后一轮；提交并检查后，我会停下来向你汇报。' : '请成员完成后直接向我提交；我会检查并安排下一轮。'}`,
    { authorId: group.assistantId, kind: 'assignment', round: roundNo, createdAt },
  );
  return round;
}

function submissionText(agent, stage, indexInBatch, assistantName) {
  return (
    `已向 @${assistantName} 提交第 ${indexInBatch} 轮结果（${agent.role}）：\n` +
    `• 本轮产出：${stage.deliver}。\n` +
    `• 检查依据：${stage.evidence}\n` +
    `• 视角补充：${ROLE_FOCUS[agent.id] || `从${agent.role}的专业视角补充了关键判断。`}\n` +
    `• 待确认：${stage.question}`
  );
}

function reviewText(group, db, round) {
  const members = group.memberIds.map((id) => db.agents.find((agent) => agent.id === id)?.name || '成员');
  const stage = STAGES[(round.indexInBatch - 1) % STAGES.length];
  const boundary = round.indexInBatch === WORKGROUP_BATCH_SIZE;
  return (
    `已检查第 ${round.indexInBatch} 轮 ${members.length} 份提交（${stage.name}）：` +
    `${stage.evidence} 本轮检查通过，成果已计入第 ${round.batch} 批。` +
    (boundary
      ? '按约定，第 10 轮后我暂停派发任务，并马上向你提交本批汇报。'
      : '下一轮分工已发出，我会继续跟进提交质量。')
  );
}

function buildReport(group, db) {
  const batch = Math.ceil(group.totalRounds / WORKGROUP_BATCH_SIZE);
  const lastRound = group.rounds[group.rounds.length - 1];
  const lastStage = STAGES[((lastRound?.indexInBatch || 1) - 1) % STAGES.length];
  const members = group.memberIds
    .map((id) => db.agents.find((agent) => agent.id === id))
    .filter(Boolean);
  const names = members.map((agent) => agent.name).join('、') || '团队成员';
  const submissions = group.rounds
    .filter((round) => round.batch === batch)
    .reduce((sum, round) => sum + round.assignments.length, 0);
  const report = {
    id: makeId('wg-report'),
    batch,
    afterRound: group.totalRounds,
    title: `第 ${batch} 批协作汇报`,
    summary: `《${group.title}》第 ${batch} 批 10 轮协作已经完成。${names} 共提交 ${submissions} 份阶段成果，助手已逐轮检查。当前完成到「${lastStage.name}」，按约定先停下来向你汇报，等待你的批准后再发送下一批任务。`,
    highlights: [
      `已完成第 ${batch} 批 10 轮「成员提交 → 助手检查 → 下一轮分工」闭环。`,
      `参与成员：${names}。`,
      `阶段成果：${lastStage.evidence}`,
    ],
    nextFocus: [
      `批准后将开启第 ${batch + 1} 批 10 轮，继续由 ${names} 推进并跟进。`,
      '新一批仍会在第 10 轮结束后停下，向你汇报并再次等待批准。',
    ],
    createdAt: nowIso(),
  };
  group.reports.push(report);
  return report;
}

function reportMessage(report) {
  return (
    `## ${report.title}\n\n${report.summary}\n\n` +
    `### 本批进展\n${report.highlights.map((line) => `- ${line}`).join('\n')}\n\n` +
    `### 下一批计划\n${report.nextFocus.map((line) => `- ${line}`).join('\n')}\n\n` +
    `**等待你的批准：** 只有你批准后，我才会向成员发送下一批任务；如果不批准，本次协作会保持暂停。`
  );
}

export function createWorkgroup(db, { brief, title, dataDir } = {}) {
  ensureCollaborationState(db);
  const cleanBrief = compactText(brief);
  if (cleanBrief.length < 8) {
    throw new WorkgroupError('请把工作目标写得更具体一些（至少 8 个字），我才能检查和分工。');
  }
  if (cleanBrief.length > 4000) throw new WorkgroupError('工作目标太长了，请控制在 4000 字以内。');
  const assistant = getAssistant(db);
  const members = memberCandidates(db, cleanBrief);
  if (members.length === 0) {
    throw new WorkgroupError('当前没有可以加入协作组的 Bot 成员，请先在团队创建页添加成员。', 409);
  }
  const groupTitle = compactText(title).slice(0, 60) || deriveTitle(cleanBrief);
  const timestamp = nowIso();
  const group = {
    id: makeId('workgroup'),
    title: groupTitle,
    brief: cleanBrief,
    assistantId: assistant.id,
    memberIds: members.map((agent) => agent.id),
    status: 'working',
    roundInBatch: 0,
    totalRounds: 0,
    batchesApproved: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
    rounds: [],
    messages: [],
    reports: [],
  };
  const memberLine = members.map((agent) => `${agent.name}（${agent.role}）`).join('、');
  pushMessage(
    group,
    'assistant',
    `我已检查目标与边界，会把《${groupTitle}》按 10 轮一批推进。\n\n` +
      `协作组成员：${memberLine}。\n\n` +
      `推进节奏：${STAGES.map((stage) => stage.short).join(' → ')}。\n\n` +
      `第 1 轮分工已发出。每完成 10 轮，我会暂停并向你汇报；只有得到你的批准，才会继续下一批 10 轮。`,
    { authorId: assistant.id, kind: 'plan', createdAt: timestamp },
  );
  createRound(group, db, 1);
  group.updatedAt = nowIso();
  db.workgroups.unshift(group);
  ensureWorkgroupArtifactSpace(db, group, dataDir);
  return group;
}

export function advanceWorkgroup(db, group, dataDir) {
  if (group.status !== 'working') {
    throw new WorkgroupError(
      group.status === 'awaiting_approval'
        ? '总经理正在等待你的批准，批准后才会继续发送任务。'
        : '这次协作已经结束，不能再推进。',
      409,
    );
  }
  const round = group.rounds[group.rounds.length - 1];
  if (!round) throw new WorkgroupError('协作组还没有分配任务。', 409);
  if (round.completedAt) throw new WorkgroupError('本轮已提交，正在等待助手检查。', 409);
  const timestamp = nowIso();
  const assistant = getAssistant(db);
  const projectSpace = ensureWorkgroupArtifactSpace(db, group, dataDir);
  for (const assignment of round.assignments) {
    const agent = db.agents.find((item) => item.id === assignment.agentId);
    if (!agent) continue;
    const stage = STAGES[(round.indexInBatch - 1) % STAGES.length];
    assignment.status = 'submitted';
    assignment.submission = submissionText(agent, stage, round.indexInBatch, assistant.name);
    assignment.submittedAt = timestamp;
    pushMessage(group, 'member', assignment.submission, {
      authorId: agent.id,
      kind: 'submission',
      round: round.number,
      createdAt: timestamp,
    });
  }
  for (const assignment of round.assignments) {
    const agent = db.agents.find((item) => item.id === assignment.agentId);
    if (!agent) continue;
    const stage = STAGES[(round.indexInBatch - 1) % STAGES.length];
    addWorkgroupArtifact(db, projectSpace, dataDir, {
      fileName: `第${String(round.number).padStart(2, '0')}轮-${stage.short}-${artifactNamePart(agent.name)}.md`,
      description: `《${group.title}》第 ${round.number} 轮 · ${stage.name} · ${agent.name}（${agent.role}）的交付物。`,
      agentId: agent.id,
      workgroupId: group.id,
      content: [
        `# ${group.title} · 第 ${round.number} 轮阶段成果`,
        '',
        `- 阶段：${stage.name}`,
        `- 负责人：${agent.name}（${agent.role}）`,
        `- 批次：第 ${round.batch} 批 · 本批第 ${round.indexInBatch} 轮`,
        `- 提交时间：${timestamp}`,
        '',
        '## 本轮提交',
        '',
        assignment.submission || '',
        '',
        '## 检查依据',
        '',
        stage.evidence,
      ].join('\n'),
    });
  }
  round.completedAt = timestamp;
  group.totalRounds += 1;
  group.roundInBatch += 1;
  group.updatedAt = timestamp;
  pushMessage(group, 'assistant', reviewText(group, db, round), {
    authorId: assistant.id,
    kind: 'review',
    round: round.number,
    createdAt: timestamp,
  });

  if (group.roundInBatch >= WORKGROUP_BATCH_SIZE) {
    group.status = 'awaiting_approval';
    const report = buildReport(group, db);
    pushMessage(group, 'assistant', reportMessage(report), {
      authorId: assistant.id,
      kind: 'report',
      round: round.number,
      createdAt: report.createdAt,
    });
  } else {
    createRound(group, db, group.roundInBatch + 1);
  }
  group.updatedAt = nowIso();
  return group;
}

export function approveWorkgroup(db, group) {
  if (group.status !== 'awaiting_approval') {
    throw new WorkgroupError('当前没有等待批准的第 10 轮汇报。', 409);
  }
  const timestamp = nowIso();
  const assistant = getAssistant(db);
  group.batchesApproved += 1;
  group.status = 'working';
  group.roundInBatch = 0;
  group.updatedAt = timestamp;
  pushMessage(group, 'user', '批准继续。下一批仍然完成 10 轮后再向我汇报。', {
    kind: 'approval',
    createdAt: timestamp,
  });
  pushMessage(
    group,
    'assistant',
    `已收到你的批准（第 ${group.batchesApproved} 次）。第 ${group.batchesApproved + 1} 批协作现在开始，我会重新从第 1 轮计数，并在第 10 轮后再次停下来汇报。`,
    { authorId: assistant.id, kind: 'approval', createdAt: timestamp },
  );
  createRound(group, db, 1);
  group.updatedAt = nowIso();
  return group;
}

export function finishWorkgroup(db, group, dataDir) {
  if (group.status === 'completed') return group;
  const timestamp = nowIso();
  const assistant = getAssistant(db);
  group.status = 'completed';
  group.updatedAt = timestamp;
  pushMessage(group, 'user', '结束这次协作，保留已经产出的成果。', { kind: 'approval', createdAt: timestamp });
  pushMessage(group, 'assistant', '好的，这次协作已结束。已有的分工、提交和汇报会继续保留在协作记录里。', {
    authorId: assistant.id,
    kind: 'status',
    createdAt: timestamp,
  });
  const projectSpace = ensureWorkgroupArtifactSpace(db, group, dataDir);
  if (projectSpace && dataDir && !projectSpace.artifacts.some((artifact) => artifact.fileName === '99-项目交付总结.md')) {
    const members = group.memberIds
      .map((id) => db.agents.find((agent) => agent.id === id))
      .filter(Boolean)
      .map((agent) => `- ${agent.name} · ${agent.role}`)
      .join('\n');
    const reportLines = group.reports
      .map((report) => `### ${report.title}\n\n${report.summary}`)
      .join('\n\n');
    addWorkgroupArtifact(db, projectSpace, dataDir, {
      fileName: '99-项目交付总结.md',
      description: `协作项目《${group.title}》的最终交付总结。`,
      agentId: group.assistantId,
      workgroupId: group.id,
      content: [
        `# ${group.title} · 项目交付总结`,
        '',
        '## 工作目标',
        '',
        group.brief,
        '',
        `## 协作结果`,
        '',
        `- 共完成 ${group.totalRounds} 轮协作，批准 ${group.batchesApproved} 个批次。`,
        `- 最终状态：${group.status === 'completed' ? '已结束' : group.status}。`,
        '',
        '## 团队成员',
        '',
        members || '- 待补充',
        '',
        '## 阶段汇报',
        '',
        reportLines || '暂无批次汇报，全部阶段成果已逐轮归档到本项目产物空间。',
        '',
        '> 本总结由总经理小序在结束协作时自动生成，完整过程记录保留在协作组中。',
      ].join('\n'),
    });
  }
  group.updatedAt = nowIso();
  return group;
}
