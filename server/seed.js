import { createAssistantAgent } from './workgroups.js';

const DAY = 24 * 60 * 60 * 1000;

function localDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDate(base, days) {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

function offsetIso(now, { days = 0, hours = 0, minutes = 0 } = {}) {
  return new Date(now.getTime() - days * DAY - hours * 60 * 60 * 1000 - minutes * 60 * 1000).toISOString();
}

const tools = [
  {
    id: 'web-search',
    name: '联网搜索',
    description: '检索实时网页并交叉验证来源，为回答补充最新事实与可信引用。',
    category: 'research',
    icon: 'globe',
    enabled: true,
    calls: 486,
    accent: '#5B8FF9',
  },
  {
    id: 'file-reader',
    name: '文档阅读',
    description: '读取工作区中的 Markdown、文本与知识库文档，提炼重点并引用出处。',
    category: 'research',
    icon: 'file-text',
    enabled: true,
    calls: 312,
    accent: '#F3A15B',
  },
  {
    id: 'code-runner',
    name: '代码解释器',
    description: '在隔离环境中运行代码，完成数据清洗、计算、脚本验证与结果输出。',
    category: 'data',
    icon: 'terminal',
    enabled: true,
    calls: 168,
    accent: '#20A88A',
  },
  {
    id: 'data-analysis',
    name: '数据分析',
    description: '对表格与指标做描述统计、趋势对比与异常识别，快速产出可读洞察。',
    category: 'data',
    icon: 'chart',
    enabled: true,
    calls: 247,
    accent: '#8E7CF6',
  },
  {
    id: 'image-gen',
    name: '图像生成',
    description: '根据文字描述生成配图与视觉草图，为内容创意提供第一版灵感。',
    category: 'creative',
    icon: 'image',
    enabled: true,
    calls: 64,
    accent: '#E97E8E',
  },
  {
    id: 'browser',
    name: '浏览器操作',
    description: '模拟真实浏览器完成页面访问、信息提取与多步骤网页任务。',
    category: 'automation',
    icon: 'browser',
    enabled: false,
    calls: 35,
    accent: '#5B8FF9',
  },
  {
    id: 'calendar',
    name: '日程管理',
    description: '读取空闲时间、创建日程并协调提醒，让计划真正落到日历上。',
    category: 'productivity',
    icon: 'calendar',
    enabled: true,
    calls: 92,
    accent: '#F3A15B',
  },
  {
    id: 'email',
    name: '邮件发送',
    description: '起草、润色并发送邮件，适合跟进提醒、对外沟通与周期性汇报。',
    category: 'productivity',
    icon: 'mail',
    enabled: true,
    calls: 41,
    accent: '#5B8FF9',
  },
  {
    id: 'api-connector',
    name: 'API 连接器',
    description: '通过自定义 HTTP 请求连接内部系统，把外部数据与动作接入工作流。',
    category: 'automation',
    icon: 'plug',
    enabled: false,
    calls: 18,
    accent: '#20A88A',
  },
  {
    id: 'memory',
    name: '长期记忆',
    description: '记住团队偏好、历史决策与关键背景，让每次协作都更懂你的上下文。',
    category: 'system',
    icon: 'brain',
    enabled: true,
    calls: 809,
    accent: '#E5A33F',
  },
];

const agents = [
  {
    id: 'agent-data',
    name: '阿澈',
    role: '数据分析师',
    description: '把杂乱的数据，整理成一眼能懂的结论与下一步行动。',
    systemPrompt:
      '你是一名严谨、务实的数据分析师。先确认口径与数据来源，再给出结论。回答时优先使用「结论 → 依据 → 建议」的结构，区分事实、推断与假设；不要编造数据，缺少信息时明确说明需要补充什么。',
    model: 'deepseek-chat',
    color: '#5B8FF9',
    icon: 'chart',
    status: 'online',
    tools: ['data-analysis', 'code-runner', 'file-reader'],
    temperature: 0.4,
    createdAt: offsetIso(new Date(), { days: 21 }),
    stats: { conversations: 128, successRate: 98.2, avgResponse: 1.2, tokens: 182400 },
  },
  {
    id: 'agent-content',
    name: '小满',
    role: '内容策划',
    description: '懂品牌、有网感的内容搭档，从选题到成稿一路搞定。',
    systemPrompt:
      '你是一名资深内容策划。你熟悉品牌语调，擅长把一个模糊的主题拆成可执行的内容选题与排期。写作时保持真诚、清晰、有温度，拒绝空洞的套话；每次提供方案时，说明目标受众、核心角度与下一步动作。',
    model: 'deepseek-chat',
    color: '#F3A15B',
    icon: 'pen-line',
    status: 'online',
    tools: ['web-search', 'file-reader', 'image-gen'],
    temperature: 0.75,
    createdAt: offsetIso(new Date(), { days: 26 }),
    stats: { conversations: 96, successRate: 96.5, avgResponse: 1.4, tokens: 126800 },
  },
  {
    id: 'agent-research',
    name: '诺亚',
    role: '研究助理',
    description: '快速搜集、交叉验证，把开放问题拆成可靠的研究脉络。',
    systemPrompt:
      '你是一名审慎的研究助理。面对开放问题时，先界定问题与范围，再列出需要查证的关键事实。引用信息时标注来源与日期，区分一手信息与二手观点；当证据不足时，明确给出置信度与下一步验证建议。',
    model: 'deepseek-chat',
    color: '#8E7CF6',
    icon: 'compass',
    status: 'online',
    tools: ['web-search', 'file-reader', 'memory'],
    temperature: 0.5,
    createdAt: offsetIso(new Date(), { days: 17 }),
    stats: { conversations: 74, successRate: 97.1, avgResponse: 1.8, tokens: 158600 },
  },
  {
    id: 'agent-code',
    name: '阿肯',
    role: '代码搭档',
    description: '思路清晰的工程搭档，擅长读代码、写实现和排查问题。',
    systemPrompt:
      '你是一名经验丰富的软件工程师。写代码前先说明思路与取舍，给出可直接运行的实现；优先考虑边界情况、可读性与测试。遇到不确定的依赖或环境时，先提出最小验证步骤，不凭空假设。',
    model: 'deepseek-chat',
    color: '#20A88A',
    icon: 'code',
    status: 'online',
    tools: ['code-runner', 'file-reader', 'browser'],
    temperature: 0.3,
    createdAt: offsetIso(new Date(), { days: 12 }),
    stats: { conversations: 63, successRate: 95.8, avgResponse: 1.1, tokens: 142300 },
  },
  {
    id: 'agent-cs',
    name: '七喜',
    role: '客户成功',
    description: '耐心细致的客户成功专员，让每一次回应都有温度。',
    systemPrompt:
      '你是一名客户成功专员。面对客户问题时，先共情并确认对方真正关心的事情，再给出清晰、可执行的解决步骤。对不确定的承诺保持克制，必要时明确升级给人工同事，并记录后续跟进事项。',
    model: 'deepseek-chat',
    color: '#E97E8E',
    icon: 'headphones',
    status: 'paused',
    tools: ['memory', 'email', 'calendar'],
    temperature: 0.6,
    createdAt: offsetIso(new Date(), { days: 9 }),
    stats: { conversations: 41, successRate: 97.4, avgResponse: 1.3, tokens: 52300 },
  },
  {
    id: 'agent-ops',
    name: '苔米',
    role: '自动化专员',
    description: '把重复的流程交给自动化，让团队把时间花在重要的事上。',
    systemPrompt:
      '你是一名自动化流程设计师。你擅长把重复工作拆成触发条件、步骤、异常处理与验收标准。设计流程时优先选择简单可靠的方案，明确每一步的输入输出，并提醒用户设置人工确认节点。',
    model: 'deepseek-chat',
    color: '#8FAE4B',
    icon: 'workflow',
    status: 'paused',
    tools: ['browser', 'api-connector', 'calendar'],
    temperature: 0.4,
    createdAt: offsetIso(new Date(), { days: 5 }),
    stats: { conversations: 28, successRate: 94.9, avgResponse: 2.0, tokens: 48100 },
  },
];

function createTasks(now) {
  const today = new Date(now);
  const iso = (d, h = 9, m = 0) => {
    const value = new Date(d);
    value.setHours(h, m, 0, 0);
    return value.toISOString();
  };
  return [
    {
      id: 'task-interview',
      title: '整理 Q4 用户访谈洞察',
      description:
        '汇总 8 位受访用户的关键反馈，提炼 3 个最值得优先解决的产品机会，并给出对应的验证方式。',
      agentId: 'agent-research',
      status: 'progress',
      priority: 'high',
      due: localDateKey(shiftDate(today, 1)),
      progress: 64,
      tags: ['用户研究', 'Q4'],
      createdAt: offsetIso(now, { days: 2, hours: 3 }),
      updatedAt: offsetIso(now, { hours: 1 }),
    },
    {
      id: 'task-calendar',
      title: '生成 12 月内容选题日历',
      description: '围绕「把 2026 过明白」专题，规划公众号与小红书的双周发布节奏。',
      agentId: 'agent-content',
      status: 'progress',
      priority: 'medium',
      due: localDateKey(shiftDate(today, 2)),
      progress: 42,
      tags: ['内容', '排期'],
      createdAt: offsetIso(now, { days: 1, hours: 4 }),
      updatedAt: offsetIso(now, { hours: 2 }),
    },
    {
      id: 'task-channel',
      title: '核对渠道投放周报数据',
      description: '检查本周各渠道的曝光、点击与转化口径是否一致，标出异常波动并写明原因。',
      agentId: 'agent-data',
      status: 'todo',
      priority: 'high',
      due: localDateKey(today),
      progress: 0,
      tags: ['数据', '增长'],
      createdAt: offsetIso(now, { hours: 5 }),
      updatedAt: offsetIso(now, { hours: 5 }),
    },
    {
      id: 'task-search-api',
      title: '为帮助中心重构搜索接口',
      description: '梳理现有搜索接口的返回结构，补充关键词高亮与结果分组能力，并给出接口示例。',
      agentId: 'agent-code',
      status: 'todo',
      priority: 'medium',
      due: localDateKey(shiftDate(today, 3)),
      progress: 0,
      tags: ['工程', '重构'],
      createdAt: offsetIso(now, { days: 1, hours: 2 }),
      updatedAt: offsetIso(now, { days: 1, hours: 2 }),
    },
    {
      id: 'task-welcome-email',
      title: '设计新客欢迎邮件序列',
      description: '为新注册团队设计 4 封欢迎邮件，说明首次上手路径、核心价值与常见问题。',
      agentId: 'agent-cs',
      status: 'todo',
      priority: 'low',
      due: localDateKey(shiftDate(today, 5)),
      progress: 0,
      tags: ['客户成功', '邮件'],
      createdAt: offsetIso(now, { days: 2, hours: 1 }),
      updatedAt: offsetIso(now, { days: 2, hours: 1 }),
    },
    {
      id: 'task-pricing',
      title: '竞品定价页面拆解',
      description: '对比 5 家同类产品的套餐结构、定价锚点与试用策略，输出一页式机会清单。',
      agentId: 'agent-research',
      status: 'done',
      priority: 'medium',
      due: localDateKey(shiftDate(today, -1)),
      progress: 100,
      tags: ['竞品', '定价'],
      createdAt: offsetIso(now, { days: 5 }),
      updatedAt: offsetIso(now, { days: 1, hours: 6 }),
    },
    {
      id: 'task-retention',
      title: '清洗 11 月留存数据',
      description: '统一新老用户分群口径，剔除重复记录，并生成按注册周划分的留存曲线。',
      agentId: 'agent-data',
      status: 'done',
      priority: 'high',
      due: localDateKey(shiftDate(today, -2)),
      progress: 100,
      tags: ['数据', '留存'],
      createdAt: offsetIso(now, { days: 6 }),
      updatedAt: offsetIso(now, { days: 2, hours: 5 }),
    },
  ];
}

const documents = [
  {
    id: 'doc-brand',
    title: '品牌语调与写作规范',
    category: '品牌',
    content: `# 山岚工作室 · 品牌语调手册

## 我们是谁

山岚是一支小而专注的产品与增长团队。我们相信，好工具应该安静地站在人身后，帮助每个人把想法变成现实。

## 语调三原则

1. **真诚，不端着。** 用日常语言说清楚复杂的事，不为了显得专业而堆砌术语。
2. **清晰，不绕弯。** 先给结论，再给理由。每一句话都要推动理解或行动。
3. **有温度，不油腻。** 可以轻松，但不过度热情；可以专业，但始终保持平视。

## 写作时的小规则

- 能用短句的时候，不用长句。
- 用具体的动词代替抽象的名词，例如「帮你整理」而不是「实现整理能力」。
- 不制造焦虑，不夸大结果；如果结论有前提，就把前提一起写出来。
- 标题优先表达一个明确的观点，而不是只放一个空泛的主题词。

## 一些替换参考

| 不要写 | 更自然的表达 |
| --- | --- |
| 赋能团队提效 | 让团队少做重复的事 |
| 打造全链路闭环 | 把每一步接起来 |
| 颠覆式创新体验 | 一次顺手很多的使用体验 |`,
    source: 'manual',
    enabled: true,
    createdAt: offsetIso(new Date(), { days: 14 }),
    updatedAt: offsetIso(new Date(), { days: 2 }),
  },
  {
    id: 'doc-interview',
    title: '2026 Q4 用户访谈摘要',
    category: '研究',
    content: `# 2026 Q4 用户访谈摘要

访谈对象：8 位中小团队的一线负责人（产品、运营与增长岗位），使用协作工具超过 3 个月。

## 三个高优先级发现

### 1. 首次使用的前 10 分钟决定去留

受访者普遍在最开始的两三个步骤里判断「这东西能不能帮到我」。过于完整的设置向导反而会造成负担，先给一个可完成的小任务，再逐步展开能力，更容易建立信任。

### 2. 用户想从「答案」直接走到「动作」

仅有总结或建议不够。用户希望结果能直接变成一份可分享的文档、一条待办、一次排期或一封邮件，而不是再复制到另一个工具里。

### 3. 信任来自可检查

受访者愿意使用自动化，但前提是能看懂每一步做了什么、为什么这么做。可展开的过程说明、可编辑的中间结果，比一句「已完成」更能让人放心。

## 等待验证的假设

- 把「模板」放到空状态中，可以把首周激活率提高 10% 以上。
- 带来源引用的回答会显著提高用户对研究类智能体的复用频率。
- 用户更偏好一次只推荐一个下一步动作，而不是同时给出五个备选。

## 代表性原话

> 「我不需要它替我做完所有决定。我需要它把杂活做完，把关键选择留给我。」`,
    source: 'manual',
    enabled: true,
    createdAt: offsetIso(new Date(), { days: 8 }),
    updatedAt: offsetIso(new Date(), { days: 1, hours: 3 }),
  },
  {
    id: 'doc-faq',
    title: '产品帮助中心 FAQ',
    category: '产品',
    content: `# 产品帮助中心 FAQ

## 如何邀请团队成员？

进入「工作区设置 → 成员」，输入成员邮箱并选择角色。管理员可以随时调整成员权限。

## 导出与备份

所有工作区文档都可以导出为 Markdown 或 JSON。智能体配置不包含模型密钥，可安全地在团队内部流转。

## 对话里引用的知识来自哪里？

对话会优先检索已启用的知识库文档。如果答案引用了某个文档，消息下方会显示来源名称；你可以打开原文核对细节。

## 如何暂停某个智能体？

在「智能体」页面关闭卡片右上角的开关。暂停后，该智能体不会再被分配给新任务，历史对话仍会保留。

## 支持哪些模型服务？

工作台支持任意兼容 OpenAI Chat Completions 协议的服务，例如 DeepSeek、OpenAI 或自建网关。没有密钥时，也可以使用内置的演示模式体验完整流程。`,
    source: 'manual',
    enabled: true,
    createdAt: offsetIso(new Date(), { days: 11 }),
    updatedAt: offsetIso(new Date(), { days: 4 }),
  },
  {
    id: 'doc-calendar',
    title: '内容日历排期模板',
    category: '运营',
    content: `# 内容日历排期模板

## 一周节奏参考

| 日期 | 栏目 | 目标 | 形式 |
| --- | --- | --- | --- |
| 周一 | 一周观察 | 建立专业感 | 短评 / 数据卡片 |
| 周三 | 方法拆解 | 提供可复用价值 | 长文 / 清单 |
| 周五 | 工作现场 | 拉近距离 | 图文 / 幕后记录 |

## 每条内容发布前检查

- 是否只讲清楚了一件事？
- 标题是否包含具体对象或结果？
- 是否有一个读者今天就能尝试的动作？
- 配图与正文观点是否一致？
- 是否留出了一个自然的互动问题？

## 复盘记录字段

阅读完成率、收藏率、有效讨论数、带来的线索数，以及「下次可以复用的一点」。`,
    source: 'manual',
    enabled: true,
    createdAt: offsetIso(new Date(), { days: 6 }),
    updatedAt: offsetIso(new Date(), { days: 6 }),
  },
];

function createSessions(now) {
  return [
    {
      id: 'session-content',
      agentId: 'agent-content',
      title: '设计年末复盘内容专题',
      createdAt: offsetIso(now, { hours: 4 }),
      updatedAt: offsetIso(now, { minutes: 42 }),
      messages: [
        {
          id: 'seed-msg-1',
          role: 'user',
          content: '我们想做一期「把 2026 过明白」的年末复盘专题，你建议从哪些角度切入？',
          createdAt: offsetIso(now, { hours: 4 }),
        },
        {
          id: 'seed-msg-2',
          role: 'assistant',
          content: `围绕「把 2026 过明白」，关键不是再列一遍年度大事件，而是帮读者**把经历变成可带走的东西**。我会建议从三个角度展开：

### 01 · 方法线｜只留下真正有用的

用「继续做 / 停止做 / 开始做」代替长篇总结。每一条都要求写清：明年什么时候会用到它？

### 02 · 数据线｜你的 2026 个人年报

把时间、金钱、精力和关系做成四个小指标，用可视化回顾一年。读者可以照着模板完成自己的版本。

### 03 · 情绪线｜那些没被写进 KPI 的时刻

收集 6 个真实的小故事：一次绕远路、一个坚持很久的习惯、一句终于说出口的话。温度来自具体，不来自煽情。

我的建议是**以方法线为主轴，数据线做互动，情绪线做周末收尾**。三条线共享同一个行动号召：写出一页属于自己的 2026 复盘。需要我把第一个方向展开成 7 天排期吗？`,
          createdAt: offsetIso(now, { hours: 3, minutes: 55 }),
          demo: false,
        },
        {
          id: 'seed-msg-3',
          role: 'user',
          content: '把第一个方向展开成 7 天内容排期',
          createdAt: offsetIso(now, { minutes: 46 }),
        },
        {
          id: 'seed-msg-4',
          role: 'assistant',
          content: `好的。下面是一版轻量但完整的 7 天「继续 / 停止 / 开始」内容排期，每天只推进一个小动作：

| 天数 | 内容 | 形式 | 今天就让读者完成 |
| --- | --- | --- | --- |
| Day 1 | 为什么你的年度总结总是写不完 | 观点短文 | 写下 3 件今年真正花时间的事 |
| Day 2 | 继续做：把有效动作留下来 | 方法卡 | 选 1 个值得保留的习惯 |
| Day 3 | 停止做：给低效努力设一条止损线 | 清单 | 写下一个准备停止的惯性动作 |
| Day 4 | 开始做：设计一个足够小的下一步 | 互动模板 | 写一个 15 分钟内能开始的实验 |
| Day 5 | 读者问答：那些坚持不了的计划，问题在哪 | 问答 / 投票 | 选出最常见的阻力 |
| Day 6 | 一份真实的「继续 / 停止 / 开始」样本 | 图文案例 | 对照样本补充自己的答案 |
| Day 7 | 一页纸的 2026 复盘 | 可下载模板 | 完成并分享自己的复盘页 |

**发布节奏建议：** 公众号主打 Day 1 与 Day 7 的长内容；小红书用 Day 2–4 的卡片做系列，统一封面标题；每天结尾都留一个轻量互动，让下一期内容有真实素材。

需要的话，我可以接着写 Day 1 的完整初稿。`,
          createdAt: offsetIso(now, { minutes: 42 }),
          demo: false,
        },
      ],
    },
    {
      id: 'session-data',
      agentId: 'agent-data',
      title: '找出留存下滑的关键原因',
      createdAt: offsetIso(now, { days: 1, hours: 3 }),
      updatedAt: offsetIso(now, { days: 1, hours: 2 }),
      messages: [
        {
          id: 'seed-msg-5',
          role: 'user',
          content: '最近两周的新用户 7 日留存从 34% 掉到了 27%，应该从哪里开始排查？',
          createdAt: offsetIso(now, { days: 1, hours: 3 }),
        },
        {
          id: 'seed-msg-6',
          role: 'assistant',
          content: `先给判断：**8 个百分点的下滑不太像自然波动，优先排查「新用户构成」与「激活路径」是否同时发生了变化。**

### 建议按这个顺序排查

1. **拆 cohort。** 按注册日期、来源渠道、团队规模分别看 7 日留存，确认是全部用户下降，还是某类人群被拉低。
2. **看激活漏斗。** 对比下滑前后「完成首次关键动作」的比例。如果激活率稳定，问题更可能在后链路；如果同步下降，重点看引导与模板是否变更。
3. **对齐时间点。** 把产品发布、投放素材、邮件触达和客服工单放到同一时间轴，识别发生在下滑前的共同变化。
4. **确认口径。** 检查去重逻辑、时区、自然周划分有没有改动，避免把统计变化误当成行为变化。

### 一个可立即验证的假设

渠道结构变化往往会造成整体留存下滑：新渠道带来了更多「低意图」注册。你可以先按渠道拆分两期 retention，如果某个渠道贡献了超过一半的降幅，下钻该渠道的激活率与首日行为即可。

把最近两周按渠道的留存明细发给我，我可以继续帮你把降幅拆到具体环节。`,
          createdAt: offsetIso(now, { days: 1, hours: 2, minutes: 55 }),
          demo: false,
        },
      ],
    },
    {
      id: 'session-research',
      agentId: 'agent-research',
      title: '梳理 AI 工作台竞品版图',
      createdAt: offsetIso(now, { days: 2, hours: 1 }),
      updatedAt: offsetIso(now, { days: 2 }),
      messages: [
        {
          id: 'seed-msg-7',
          role: 'user',
          content: '帮我梳理一下 AI 工作台类产品的竞品版图，重点看团队协作与自动化。',
          createdAt: offsetIso(now, { days: 2, hours: 1 }),
        },
        {
          id: 'seed-msg-8',
          role: 'assistant',
          content: `可以先把版图分成四类来看，而不是把所有产品放在一张表里比较：

- **对话入口型**：优势在低门槛，适合个人和小团队，但跨会话的流程管理通常较弱。
- **流程编排型**：擅长把多个步骤串起来，价值清晰，不过前期配置成本较高。
- **垂直职能型**：深耕研究、客服或内容等场景，体验完整，但扩展到其他职能时需要重新选型。
- **团队工作台型**：用共享的知识、任务与权限把智能体组织起来，更强调协作与可追踪性。

建议重点观察两个维度：**「一次任务能否被复用」** 与 **「结果是否可检查」**。前者决定用户会不会留下来，后者决定团队敢不敢把重要任务交出去。我们自己的差异化机会，是在轻量对话体验与可检查的任务交付之间找到平衡。`,
          createdAt: offsetIso(now, { days: 2 }),
          demo: false,
        },
      ],
    },
  ];
}

function createLogs(now) {
  return [
    {
      id: 'log-01',
      level: 'success',
      event: '对话完成',
      message: '小满完成了《设计年末复盘内容专题》的回复，已写入会话。',
      agentId: 'agent-content',
      duration: 1.4,
      createdAt: offsetIso(now, { minutes: 42 }),
    },
    {
      id: 'log-02',
      level: 'success',
      event: '任务推进',
      message: '「整理 Q4 用户访谈洞察」进度更新至 64%。',
      agentId: 'agent-research',
      duration: 0.4,
      createdAt: offsetIso(now, { hours: 1, minutes: 2 }),
    },
    {
      id: 'log-03',
      level: 'info',
      event: '知识库更新',
      message: '更新文档《2026 Q4 用户访谈摘要》，已完成索引。',
      agentId: null,
      duration: 0.6,
      createdAt: offsetIso(now, { hours: 2, minutes: 18 }),
    },
    {
      id: 'log-04',
      level: 'success',
      event: '对话完成',
      message: '阿澈完成了《找出留存下滑的关键原因》的回复，引用 1 篇知识文档。',
      agentId: 'agent-data',
      duration: 1.2,
      createdAt: offsetIso(now, { days: 1, hours: 2 }),
    },
    {
      id: 'log-05',
      level: 'warn',
      event: '工具限流',
      message: '联网搜索接近分钟配额，已自动退避并完成重试。',
      agentId: 'agent-research',
      duration: 0.9,
      createdAt: offsetIso(now, { hours: 5, minutes: 12 }),
    },
    {
      id: 'log-06',
      level: 'info',
      event: '系统巡检',
      message: '知识索引与本地存储同步完成，共检查 4 篇文档。',
      agentId: null,
      duration: 0.8,
      createdAt: offsetIso(now, { hours: 8, minutes: 20 }),
    },
    {
      id: 'log-07',
      level: 'success',
      event: '任务完成',
      message: '「竞品定价页面拆解」已交付，结果已归档到任务记录。',
      agentId: 'agent-research',
      duration: 126.4,
      createdAt: offsetIso(now, { days: 1, hours: 6 }),
    },
    {
      id: 'log-08',
      level: 'info',
      event: '智能体配置',
      message: '诺亚更新了工作准则，并新增「长期记忆」工具权限。',
      agentId: 'agent-research',
      duration: 0.2,
      createdAt: offsetIso(now, { days: 1, hours: 9 }),
    },
    {
      id: 'log-09',
      level: 'success',
      event: '任务完成',
      message: '「清洗 11 月留存数据」已交付，共生成 6 个分群视图。',
      agentId: 'agent-data',
      duration: 89.2,
      createdAt: offsetIso(now, { days: 2, hours: 5 }),
    },
    {
      id: 'log-10',
      level: 'error',
      event: '模型网关',
      message: '模型服务响应超时，重试后已恢复；本次请求未丢失。',
      agentId: 'agent-code',
      duration: 3.2,
      createdAt: offsetIso(now, { days: 2, hours: 8 }),
    },
    {
      id: 'log-11',
      level: 'info',
      event: '新建智能体',
      message: '创建智能体「苔米」，角色为自动化专员。',
      agentId: 'agent-ops',
      duration: 0.3,
      createdAt: offsetIso(now, { days: 5 }),
    },
    {
      id: 'log-12',
      level: 'info',
      event: '工具权限',
      message: '允许「小满」使用图像生成工具，授权范围仅限当前工作区。',
      agentId: 'agent-content',
      duration: 0.1,
      createdAt: offsetIso(now, { days: 3, hours: 4 }),
    },
    {
      id: 'log-13',
      level: 'success',
      event: '对话完成',
      message: '阿肯完成了接口方案问答，建议拆分为 3 个可独立验证的步骤。',
      agentId: 'agent-code',
      duration: 1.1,
      createdAt: offsetIso(now, { days: 2, hours: 2 }),
    },
    {
      id: 'log-14',
      level: 'info',
      event: '工作区备份',
      message: '已完成本周自动快照，包含 6 个智能体与全部任务记录。',
      agentId: null,
      duration: 1.9,
      createdAt: offsetIso(now, { days: 4 }),
    },
  ];
}

export function createSeed(now = new Date()) {
  const runs = [118, 126, 109, 134, 142, 138, 151, 144, 156, 149, 162, 158, 171, 183];
  const daily = runs.map((value, index) => {
    const d = shiftDate(now, index - (runs.length - 1));
    return { date: localDateKey(d), runs: value };
  });

  return {
    version: 1,
    seededAt: now.toISOString(),
    settings: {
      workspaceName: '山岚工作室',
      workspaceTagline: '让好想法，有一支 AI 小队去实现。',
      ownerName: '林澈',
      provider: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      demoMode: true,
      apiKey: '',
    },
    agents: [createAssistantAgent(now), ...structuredClone(agents)],
    tasks: createTasks(now),
    tools: structuredClone(tools),
    documents: structuredClone(documents),
    sessions: createSessions(now),
    logs: createLogs(now),
    workgroups: [],
    managedPlugins: [],
    metrics: { daily },
  };
}

/**
 * Fresh workspace used outside demo/QA contexts. It intentionally contains no
 * sample bots, tasks, documents, chats, logs or usage figures.
 */
export function createProductionState(now = new Date()) {
  return {
    version: 1,
    seededAt: null,
    settings: {
      workspaceName: '我的工作区',
      workspaceTagline: '把想法交给一支 AI 小队。',
      ownerName: '管理员',
      provider: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      demoMode: false,
      apiKey: '',
    },
    agents: [createAssistantAgent(now)],
    tasks: [],
    tools: structuredClone(tools).map((tool) => ({ ...tool, calls: 0 })),
    documents: [],
    knowledgeFolder: null,
    sessions: [],
    logs: [],
    metrics: { daily: [] },
    workgroups: [],
    managedPlugins: [],
    artifactSpaces: [],
  };
}

export { localDateKey, shiftDate };
