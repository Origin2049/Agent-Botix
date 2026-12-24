import crypto from 'node:crypto';
import { getDefaultModelConfig, getModelConfig, modelModalityOf } from './model-configs.js';

const ACTION_PATTERN = /(?:创建|新建|组建|招聘|新增|添加|搭建|招一个|招个|招人|招|配置一个|配一个|配置)/;
const TARGET_PATTERN = /bot|智能体|机器人|成员|岗位|角色|团队/i;

const DOMAIN_ROLES = [
  [/^(?:内容|新媒体|文案|写作|编辑)$/, '内容策划'],
  [/^(?:设计|视觉|ui|ux|美工)$/, '视觉设计师'],
  [/^(?:视觉设计|平面设计|品牌设计)$/, '视觉设计师'],
  [/^(?:数据|数据分析|数据分析师)$/, '数据分析师'],
  [/^(?:技术|研发|开发|编程|前端|后端)$/, '软件工程师'],
  [/^(?:运营)$/, '运营专员'],
  [/^(?:市场)$/, '市场专员'],
  [/^(?:客服|客户服务)$/, '客服专员'],
  [/^(?:产品)$/, '产品经理'],
  [/^(?:人力|人事|hr)$/, '人力资源专员'],
  [/^(?:助理|制片|统筹)$/, '制片助理'],
  [/^(?:编剧|脚本|剧本)$/, '脚本编剧'],
  [/^(?:分镜|分镜设计)$/, '分镜设计师'],
  [/^(?:图片|图片生成|图像生成|生图|绘图)$/, '图片生成师'],
  [/^(?:视频|视频生成|短片|影片)$/, '视频生成师'],
];

const TEAM_TEMPLATES = [
  {
    pattern: /短剧|微短剧/i,
    roles: ['制片助理', '脚本编剧', '分镜设计师', '图片生成师', '视频生成师'],
  },
];

const ROLE_SKILL_HINTS = [
  [/数据|分析|统计|报表|指标/, ['data-analysis', 'code-runner', 'file-reader']],
  [/内容|文案|写作|编辑|新媒体|品牌|策划/, ['web-search', 'file-reader', 'image-gen', 'memory']],
  [/设计|视觉|图像|海报|ui|ux/i, ['image-gen', 'web-search', 'file-reader']],
  [/研究|调研|市场|竞品|洞察|趋势/, ['web-search', 'file-reader', 'memory']],
  [/代码|开发|工程|前端|后端|技术|程序|测试|运维/, ['code-runner', 'file-reader', 'web-search']],
  [/客户|客服|服务|社群|用户/, ['file-reader', 'memory', 'email']],
  [/自动化|流程|运营|项目|计划|排期/, ['calendar', 'file-reader', 'memory']],
  [/推广|营销|增长|渠道/, ['web-search', 'image-gen', 'file-reader']],
];

const ROLE_STYLE = [
  [/数据|分析|统计|报表/, { icon: 'chart', color: '#5B8FF9' }],
  [/内容|文案|写作|编辑|新媒体|品牌|策划/, { icon: 'pen-line', color: '#F3A15B' }],
  [/设计|视觉|图像|海报|ui|ux/i, { icon: 'sparkles', color: '#E78CA5' }],
  [/研究|调研|市场|竞品|洞察|趋势/, { icon: 'compass', color: '#8E7CF6' }],
  [/代码|开发|工程|前端|后端|技术|程序|测试|运维/, { icon: 'code', color: '#20A88A' }],
  [/客户|客服|服务|社群|用户/, { icon: 'headphones', color: '#E97E8E' }],
  [/自动化|流程|运营|项目|计划|排期/, { icon: 'workflow', color: '#8FAE4B' }],
  [/推广|营销|增长|渠道/, { icon: 'megaphone', color: '#D98A2B' }],
];

function canonicalRole(raw) {
  let value = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^[“”‘’"'《》【】()（）]+|[“”‘’"'《》【】()（）]+$/g, '')
    .trim();
  if (!value) return '';
  const lower = value.toLowerCase();
  for (const [pattern, role] of DOMAIN_ROLES) {
    if (pattern.test(lower)) return role;
  }
  return value.slice(0, 30);
}

function cleanRolePart(raw) {
  let value = String(raw ?? '').trim();
  value = value.replace(
    /^(?:并且|还有|以及|加上|包括|包含|需要|然后|另外|再|还|一个|一名|一位|几个|个|名|位|支|组|和|与|及)\s*/g,
    '',
  );
  value = value.replace(
    /(?:的)?\s*(?:bot|机器人|智能体|成员|岗位|角色)\s*(?:工作群|工作团队|团队|小组|群)?$/i,
    '',
  ).trim();
  value = value.replace(/(?:工作群|工作团队|工作小组|团队|小组|群)$/, '').trim();
  value = value.replace(/^叫(?:做)?[^的]{1,10}的?/, '').trim();
  value = value.replace(/^(?:的|做|担任|来当)/, '').trim();
  if (!value || value.length < 2 || value.length > 28) return '';
  if (
    /(?:什么|哪些|哪个|多少|怎样|怎么|如何|负责|用于|用来|主要|需要|希望|可以|能否|一下|这个|那个|这种|那种|每个|要有|责任|分工|顺便|拉个|群聊)/.test(
      value,
    )
  ) {
    return '';
  }
  return canonicalRole(value);
}

/**
 * Recognises ordinary Chinese requests to a general manager to add team
 * members. It intentionally returns null for normal questions so those can
 * go through the configured model. The action never depends on an API key.
 */
export function parseManagerCommand(content) {
  const text = String(content ?? '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const hasTalentTarget =
    TARGET_PATTERN.test(text) ||
    /(?:招一个|招个|招人|招聘)/.test(text) ||
    (/(?:新增|添加|创建|新建|组建|配一个|配置一个)/.test(text) &&
      /(?:师|员|经理|主管|总监|助理|顾问|专员|工程师|设计师|策划|运营|开发|编辑|研究)/.test(text));
  if (!hasTalentTarget) return null;
  if (!ACTION_PATTERN.test(text)) return null;
  if (/^(?:怎么|如何|怎样|为什么|什么是|请问)/.test(text)) return null;
  if (
    /(?:如何|怎么|怎样).{0,12}(?:创建|新建|组建|招聘|搭建)/.test(text) &&
    !/(?:帮我|麻烦|请你|能不能|可以帮)/.test(text)
  ) {
    return null;
  }
  if (
    /(?:模型|api\s*key|密钥)/i.test(text) &&
    /(?:配置|设置|更换|选择|绑定)/.test(text) &&
    !/(?:创建|组建|招聘|招一个|招个|新增|添加).{0,6}(?:bot|智能体|机器人|成员)/i.test(text)
  ) {
    return null;
  }

  const actionMatch = text.match(ACTION_PATTERN);
  if (!actionMatch) return null;
  let tail = text.slice(actionMatch.index + actionMatch[0].length).trim();
  tail = tail
    .replace(/^(?:一下|一个|一名|一位|几个|几|一组|一支|个|名|位|支|组)\s*/g, '')
    .replace(/[\s。.!！?？~～]+$/g, '')
    .replace(/(?:吗|呢|吧|呗|啊|呀|哦)$/g, '')
    .trim();

  let explicitName = '';
  const nameMatch = tail.match(/^(?:名字叫|名字是|名叫|取名叫|叫做|叫)\s*([^\s，,。的]{1,12})(?:的)?/);
  if (nameMatch) {
    explicitName = nameMatch[1];
    tail = tail.slice(nameMatch[0].length).trim();
  }

  let listText = tail;
  const demandMatch = tail.match(/(?:需要|包括|包含|设有|岗位有|成员有|团队有)\s*[:：]?\s*(.+)$/);
  if (demandMatch) {
    listText = demandMatch[1];
  } else {
    const colon = tail.search(/[：:]/);
    if (colon >= 0 && /(?:团队|成员|岗位|角色)/.test(tail.slice(0, colon))) {
      listText = tail.slice(colon + 1);
    }
  }
  listText = listText.replace(/[，,]\s*(?:负责|用于|用来|主要|专注|帮助|协助|管理|做).*$/g, '');
  listText = listText.split(/[。！？!?\n]/)[0].replace(/[\s。.!！?？~～]+$/g, '');
  const parts = listText
    .split(/[、，,；;]|以及|还有|和|与|及/)
    .map((part) => cleanRolePart(part))
    .filter(Boolean);
  let roles = [...new Set(parts)].slice(0, 8);
  if (/(?:团队|工作群|群|小组|组队)/.test(text)) {
    const template = TEAM_TEMPLATES.find((item) => item.pattern.test(text));
    const onlyTemplateNoise = roles.every((role) => /短剧|生成|制作|工作群|团队|分工|责任/.test(role));
    if (template && (roles.length === 0 || onlyTemplateNoise)) roles = [...template.roles];
  }
  return { roles, explicitName: explicitName.slice(0, 20) };
}

function nowIso() {
  return new Date().toISOString();
}

function styleForRole(role) {
  for (const [pattern, style] of ROLE_STYLE) if (pattern.test(role)) return style;
  return { icon: 'sparkles', color: '#5A96A8' };
}

function skillsForRole(db, role, request) {
  const wanted = new Set();
  for (const tool of db.tools || []) {
    if (
      tool.enabled &&
      tool.name &&
      [`用${tool.name}`, `使用${tool.name}`, `带上${tool.name}`, `启用${tool.name}`].some((phrase) =>
        request.includes(phrase),
      )
    ) {
      wanted.add(tool.id);
    }
  }
  for (const [pattern, ids] of ROLE_SKILL_HINTS) {
    if (pattern.test(role)) for (const id of ids) wanted.add(id);
  }
  for (const id of ['file-reader', 'memory']) wanted.add(id);
  const enabled = new Set((db.tools || []).filter((tool) => tool.enabled).map((tool) => tool.id));
  let chosen = [...wanted].filter((id) => enabled.has(id));
  if (!chosen.length) chosen = (db.tools || []).filter((tool) => tool.enabled).slice(0, 1).map((tool) => tool.id);
  if (!chosen.length && db.tools?.[0]) chosen = [db.tools[0].id];
  return chosen;
}

function pluginsForRole(db, role, request) {
  const plugins = (db.managedPlugins || []).filter((plugin) => plugin.enabled);
  const chosen = plugins.filter(
    (plugin) =>
      (plugin.title && request.includes(plugin.title)) ||
      (plugin.name && request.includes(plugin.name)) ||
      (plugin.description && role && plugin.description.includes(role.slice(0, 2))),
  );
  return [...new Set(chosen.map((plugin) => plugin.id))];
}

function knowledgeForRole(db, role, availableDocs) {
  const docs = availableDocs.filter((doc) => doc.enabled);
  const scored = docs
    .map((doc) => {
      const text = `${doc.title || ''} ${doc.content || ''}`;
      let score = 0;
      for (let index = 0; index < role.length - 1; index += 1) {
        const pair = role.slice(index, index + 2);
        if (pair.length === 2 && text.includes(pair)) score += doc.title?.includes(pair) ? 3 : 1;
      }
      return { doc, score };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score);
  if (scored.length) return { ids: scored.slice(0, 2).map((item) => item.doc.id), created: null };

  const title = `${role}岗位工作说明`;
  let doc = docs.find((item) => item.title === title);
  let created = false;
  if (!doc) {
    const timestamp = nowIso();
    doc = {
      id: `doc-${crypto.randomUUID().slice(0, 8)}`,
      title,
      category: '岗位',
      content:
        `# ${role}岗位工作说明\n\n` +
        `- 所属团队：${db.settings.workspaceName}\n` +
        `- 岗位：${role}\n` +
        `- 加入方式：由总经理小序根据用户的想法组建。\n` +
        `- 工作原则：先确认目标、边界和验收标准；结论先行，区分事实与假设；不编造数据；交付可检查的成果并说明待确认事项。`,
      source: 'manual',
      enabled: true,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    db.documents.unshift(doc);
    created = true;
  }
  return { ids: [doc.id], created: created ? doc : null };
}

function uniqueAgentName(db, requested, role) {
  const base = (requested || `${role}助手`).trim().slice(0, 40) || `${role}助手`;
  const taken = new Set((db.agents || []).map((agent) => agent.name));
  if (!taken.has(base)) return base;
  for (let index = 2; index < 100; index += 1) {
    const candidate = `${base} ${index}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base} ${crypto.randomUUID().slice(0, 4)}`;
}

const IMAGE_ROLE_RE = /图片|图像|视觉|设计|分镜|画师|插画|海报|封面|摄影|美术|生图|绘图|文生图|导演/;
const VIDEO_ROLE_RE = /视频|影片|短片|短剧|影视|动画|剪辑|导演|摄像|运镜|文生视频/;

function pickModelForModality(db, request, modality) {
  const configs = (db.settings.modelConfigs || []).filter(
    (config) => modelModalityOf(config) === modality,
  );
  const matched = configs
    .filter((config) => config.name && request.includes(config.name))
    .sort((left, right) => right.name.length - left.name.length)[0];
  if (matched) return getModelConfig(db.settings, matched.id) || null;
  return getDefaultModelConfig(db.settings, modality);
}

function pickModelBindings(db, role, request) {
  const text = pickModelForModality(db, request, 'text');
  const image = pickModelForModality(db, request, 'image');
  const video = pickModelForModality(db, request, 'video');
  const wantsAll = /(?:三个模型|三模型|三套模型|全套模型|全部模型|所有模型)/.test(request);
  const needsImage = wantsAll || IMAGE_ROLE_RE.test(role);
  const needsVideo = wantsAll || VIDEO_ROLE_RE.test(role);
  const defaultText = getDefaultModelConfig(db.settings, 'text');
  return {
    text,
    image: needsImage ? image : null,
    video: needsVideo ? video : null,
    modelConfigId: text && text.id !== defaultText?.id ? text.id : undefined,
  };
}

export function maybeHandleManagerCommand(db, assistant, content) {
  if (!assistant || assistant.kind !== 'assistant') return null;
  const command = parseManagerCommand(content);
  if (!command) return null;

  if (!command.roles.length) {
    return {
      reply:
        '可以，我是总经理小序，会按你的想法组建团队。请告诉我需要哪些岗位，例如：\n\n' +
        '- 「帮我创建一个内容策划 Bot」\n' +
        '- 「组建团队：内容策划、视觉设计师、数据分析师」\n\n' +
        '收到岗位后，我会直接创建对应的 Bot，并完成角色设定、工具箱与知识库配置。',
      created: [],
      skipped: [],
      createdDocuments: [],
    };
  }

  const created = [];
  const skipped = [];
  const createdDocuments = [];
  const sourceDocuments = [...(db.documents || [])];
  const existingRoles = new Map(
    (db.agents || [])
      .filter((agent) => agent.kind !== 'assistant')
      .map((agent) => [String(agent.role || '').trim().toLowerCase(), agent]),
  );
  for (const role of command.roles) {
    const existing = existingRoles.get(role.toLowerCase());
    if (existing) {
      skipped.push({ role, name: existing.name });
      continue;
    }
    const name = uniqueAgentName(db, command.roles.length === 1 ? command.explicitName : '', role);
    const style = styleForRole(role);
    const skillIds = skillsForRole(db, role, content);
    const pluginIds = pluginsForRole(db, role, content);
    const knowledge = knowledgeForRole(db, role, sourceDocuments);
    if (knowledge.created) createdDocuments.push(knowledge.created);
    const models = pickModelBindings(db, role, content);
    const timestamp = nowIso();
    const agent = {
      id: `agent-${crypto.randomUUID().slice(0, 8)}`,
      name,
      role,
      description: `由总经理小序根据你的想法组建的${role}。`,
      systemPrompt:
        `你是${name}，在团队中担任${role}。你由总经理小序根据用户的想法组建。\n\n` +
        `工作方式：先确认目标、边界与验收标准；结论先行，再给依据与下一步；区分事实、推断与假设，不编造数据；` +
        `交付必须可检查、可执行。遇到不确定的信息先说明缺什么，完成后向总经理小序提交可核对的成果。\n\n` +
        `用户的原始要求：${content}`,
      model: models.text?.model || db.settings.model || '',
      ...(models.modelConfigId ? { modelConfigId: models.modelConfigId } : {}),
      ...(models.image ? { imageModelConfigId: models.image.id } : {}),
      ...(models.video ? { videoModelConfigId: models.video.id } : {}),
      color: style.color,
      icon: style.icon,
      status: 'online',
      tools: skillIds,
      plugins: pluginIds,
      knowledgeIds: knowledge.ids,
      temperature: 0.6,
      createdAt: timestamp,
      stats: { conversations: 0, successRate: 100, avgResponse: 1.2, tokens: 0 },
      createdBy: 'agent-assistant',
    };
    db.agents.push(agent);
    existingRoles.set(role.toLowerCase(), agent);
    const skillNames = skillIds
      .map((id) => db.tools.find((tool) => tool.id === id)?.name)
      .filter(Boolean);
    const knowledgeTitles = knowledge.ids
      .map((id) => db.documents.find((doc) => doc.id === id)?.title)
      .filter(Boolean);
    created.push({ agent, skillNames, knowledgeTitles, pluginCount: pluginIds.length, models });
  }

  if (!created.length) {
    return {
      reply:
        `这些岗位在团队里已经有人担任了：${skipped.map((item) => `「${item.name}」(${item.role})`).join('、')}。\n\n` +
        '如果你想要另一个同岗位的成员，可以在「团队创建」里手动添加，避免重复创建。',
      created: [],
      skipped,
      createdDocuments: [],
    };
  }

  const lines = ['收到，我已按照你的想法完成团队组建。', ''];
  for (const item of created) {
    lines.push(`- **${item.agent.name}** · ${item.agent.role}`);
    lines.push(`  - 工具箱：${item.skillNames.join('、') || '已配置工作区 Skill'}${item.pluginCount ? `，并选择了 ${item.pluginCount} 个插件` : ''}`);
    lines.push(`  - 知识库：${item.knowledgeTitles.join('、') || '已配置'}`);
    const modelParts = [
      item.models?.text ? `文本「${item.models.text.name}」` : '',
      item.models?.image ? `图片「${item.models.image.name}」` : '',
      item.models?.video ? `视频「${item.models.video.name}」` : '',
    ].filter(Boolean);
    if (modelParts.length) lines.push(`  - 模型：${modelParts.join(' · ')}`);
  }
  if (createdDocuments.length) {
    lines.push('', `已为${createdDocuments.length === 1 ? '这个岗位' : '这些岗位'}建立岗位工作说明并加入知识库：${createdDocuments.map((doc) => `《${doc.title}》`).join('、')}。`);
  }
  if (skipped.length) {
    lines.push('', `已有成员担任的岗位没有重复创建：${skipped.map((item) => `${item.role}（${item.name}）`).join('、')}。`);
  }
  lines.push(
    '',
    '每位新成员都已完成角色设定、工具箱配置和知识库配置，可以开始工作。你可以继续给我目标，让我安排分工和协作；也可以到「团队创建」查看和调整他们的模型与配置。',
  );
  return { reply: lines.join('\n'), created, skipped, createdDocuments };
}
