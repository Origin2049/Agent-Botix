const ROLE_DOCS = {
  'agent-data': ['doc-interview'],
  'agent-content': ['doc-brand', 'doc-calendar'],
  'agent-research': ['doc-interview', 'doc-brand'],
  'agent-code': ['doc-faq'],
  'agent-cs': ['doc-faq'],
  'agent-ops': ['doc-calendar', 'doc-faq'],
};

function cleanTopic(query) {
  const compact = query.replace(/\s+/g, ' ').trim().replace(/^(请|麻烦|帮我|帮忙|我想|我们想|能不能|可以|想要)/, '');
  return compact.length > 34 ? `${compact.slice(0, 34)}…` : compact.replace(/[。.!！]+$/, '');
}

function pickDocs(agent, query, documents) {
  const enabled = (documents || []).filter((doc) => doc.enabled);
  if (!enabled.length) return [];
  const preferred = ROLE_DOCS[agent.id] || [];
  const keywords = ['访谈', '留存', '品牌', '语调', '内容', '排期', '帮助', '模型', '导出', '邀请', '暂停', '团队'];
  const matched = enabled.filter((doc) => {
    if (preferred.includes(doc.id)) return true;
    if (keywords.some((word) => query.includes(word)) && doc.content.includes(query.slice(0, 2))) return true;
    return doc.title.split(/[与和·\s]/).some((part) => part.length >= 2 && query.includes(part));
  });
  const list = matched.length ? matched : enabled.filter((doc) => preferred.includes(doc.id));
  return list.slice(0, 2);
}

function docFooter(agent, query, documents) {
  const docs = pickDocs(agent, query, documents);
  if (!docs.length) return '';
  return `\n\n---\n**已结合工作区知识：** ${docs.map((doc) => `《${doc.title}》`).join('、')}`;
}

function greeting(agent) {
  return `你好，我是${agent.name}，你的${agent.role}。我已经就位。无论是从一个小问题开始，还是把一个完整任务交给我，我们都可以先把目标说清楚，再一起拆成可执行的下一步。你现在最想推进哪件事？`;
}

function dataReply(agent, query, documents) {
  const topic = cleanTopic(query);
  const wantsThreePoints = /三点|3\s*点|三个|3\s*个/.test(query);
  const wantsValidation = /验证|实验|方案/.test(query);
  const steps = wantsThreePoints
    ? [
        '**对齐口径，写下假设。** 确认时间范围、统计对象和去重规则，再把你最想验证的那个原因写成一句可被证伪的话。',
        '**分群定位变化点。** 至少按来源渠道与用户阶段分组，把产品变更、投放节奏与触达频次放到同一条时间轴上，找出贡献了大部分变化的那一小群人。',
        '**用最小实验做验证。** 只改变一个关键变量，提前定义成功标准；先在小切片里看清楚，再决定是否扩大范围。',
      ]
    : [
        '**先对齐口径。** 确认时间范围、统计对象和去重规则，尤其是「成功」「活跃」这类词在团队里是否只有一种定义。',
        '**拆开来看。** 至少按来源渠道与用户阶段分群。如果整体指标在下降，通常能找到贡献了大部分降幅的那一小群人。',
        '**定位变化点。** 把产品变更、投放节奏、触达频次放到同一条时间轴上，优先找发生在下滑前的共同变化。',
        '**做一次小验证。** 先用最小切片验证你的假设，再决定要不要扩大分析范围，避免一开始就陷进大而全的报表。',
      ];
  const validationPlan = wantsValidation
    ? `

### 一个 7 天就能跑的最小验证方案

- **样本**：从变化最大的一个渠道里取最近 14 天的新用户，分成实验组与对照组，每组至少 100 人；不足就先延长观察窗口。
- **唯一变量**：实验组在注册后收到一次关键动作引导，对照组保持现状，其他触达完全一致。
- **观察指标**：主指标看第 7 日留存，辅助指标看首次关键动作完成率与引导点击率。
- **判定标准**：实验组 7 日留存提升至少 3 个百分点，且完成率达到对照组的 1.2 倍，才进入更大范围测试；否则复盘引导内容或时机。
- **执行提醒**：在开始前锁定口径与样本名单，中途不要更换指标或随意加减样本。`
    : '';
  return `我先给一个判断：关于「${topic}」，值得先别急着下结论。把问题拆成 **口径 → 分群 → 归因 → 验证**，结论会更稳，也更容易推动下一步。

### 一条可执行的分析路径

${steps.map((step, index) => `${index + 1}. ${step}`).join('\n')}${validationPlan}

### 你可以先补这三条信息

- 观察窗口与对比窗口（例如最近 14 天 vs 前 14 天）；
- 可用的维度字段：渠道、注册日期、团队规模、关键行为；
- 你已经怀疑过的两个原因，以及支持的证据。

把字段说明或一小段聚合结果发给我，我可以接着把假设整理成一份可执行的验证清单。${docFooter(agent, query, documents)}`;
}

function contentReply(agent, query, documents) {
  const topic = cleanTopic(query);
  if (/标题|起名|题目/.test(query)) {
    return `围绕「${topic}」，先定一个原则：**标题要说出一个具体的好处或观点，而不是只丢出一个主题词。** 这里有 5 个不同方向的标题，可以直接改成你的版本：

1. **观点型**｜别再从头规划明年了，先做好这一页复盘
2. **利益型**｜把 2026 过明白的 7 天小练习，今天就能开始
3. **方法型**｜一套「继续 / 停止 / 开始」模板，帮你少做无用功
4. **清单型**｜年末复盘只问这 5 个问题，答案比总结更有用
5. **互动型**｜如果 2026 只能留下一件事，你会选哪一件？

我的推荐是 **第 1 个做公众号主标题，第 3 个做小红书封面**：前者有态度，后者有立刻可得的价值。你更想强调「观点」还是「实用」？我可以顺着那个方向再收一版。${docFooter(agent, query, documents)}`;
  }
  if (/文案|初稿|开头|写一段|正文/.test(query)) {
    return `先给你一版可以直接修改的初稿，整体语调保持**真诚、清晰、有温度**：

> 每一年快结束的时候，我们总会想写点什么。但打开文档，写了三行，又关掉了。
>
> 不是因为这一年没事可说，而是我们习惯把「总结」写成一份给别人的答卷：做成了什么，错过了什么，明年一定要怎样。
>
> 今年，不妨换个问题：**哪些事值得继续，哪些事可以停下，哪些事其实可以更早开始？**
>
> 这篇文章不会替你规划一整年。它只想陪你把过去这一年，整理成一页自己能看懂的纸。然后带着它，轻一点走进 2027。

接下来可以自然带出三步方法，再在结尾放一个行动邀请：写下你的一页复盘。若你告诉我发布渠道和字数，我可以再调整成更紧凑的版本。${docFooter(agent, query, documents)}`;
  }
  return `围绕「${topic}」，我建议先把它收敛成一句明确的内容承诺，再展开选题。读者要的不是「很多信息」，而是「看完之后能带走什么」。

### 建议的三个内容支点

- **观点支点｜先替读者说出一句心里话。** 用一个反常识但站得住脚的判断作为开场，例如「年度总结写不完，往往是因为你把它当成了交卷」。
- **方法支点｜给一个今天就能做完的小练习。** 用「继续 / 停止 / 开始」三个格子，让读者 15 分钟内得到第一版结果。
- **真实支点｜用一个具体的人或片段收尾。** 比起宏大总结，一个有细节的小故事更容易被记住，也更容易引发评论。

### 一版 5 天排期

| 天 | 内容 | 形式 |
| --- | --- | --- |
| 1 | 为什么你的年度总结总写不完 | 观点短文 |
| 2 | 继续做：把真正有效的留下来 | 方法卡 |
| 3 | 停止做：给低效惯性划一条止线 | 互动清单 |
| 4 | 读者问答：大多数计划卡在哪里 | 问答 / 投票 |
| 5 | 一页纸复盘模板发布 | 可下载模板 |

发布节奏上，建议长内容负责建立信任，轻卡片负责传播与收集反馈。你先告诉我这次的主阵地是公众号、小红书还是社群，我可以继续细化每一篇的标题和开头。${docFooter(agent, query, documents)}`;
}

function researchReply(agent, query, documents) {
  const topic = cleanTopic(query);
  const isCompetitor = /竞品|竞争|市场/.test(query);
  if (isCompetitor) {
    return `关于「${topic}」，建议不要从一张大而全的功能对比表开始，而是先固定一个观察框架：

### 竞品拆解框架

1. **服务对象与核心场景**：它为哪类团队、解决哪一个高频问题？这决定了产品取舍。
2. **价值主张与交付物**：用户最终拿走的是答案、文档、自动化流程，还是一次决策依据？
3. **关键体验差异**：从首次使用、完成任务到复用，哪一步最顺？哪一步最容易流失？
4. **商业模式**：定价锚点、计费方式与团队席位的扩张路径。

### 建议优先覆盖的样本

- 2 个直接竞品：同一场景、同一决策人；
- 1 个替代方案：用户现在可能用「表格 + 人工」或通用助手解决；
- 1 个标杆产品：体验或交付标准值得参考，即使不直接竞争。

每个样本用同一页模板记录事实、原话和判断，并标上查证日期。先做 5 个样本的窄扫描，再决定是否扩大范围，通常比一次性铺开更可靠。${docFooter(agent, query, documents)}`;
  }
  return `关于「${topic}」，我会先把它整理成一个可验证的小型研究简报，而不是直接堆叠信息。

### 问题界定

先把核心问题改写成一句可回答的话：**我们在什么范围内，想弄清楚哪一个选择或现象？** 然后列出 3–5 个真正影响决策的研究问题。

### 建议的研究路径

1. **桌面研究**：先查内部文档与公开资料，确认已知事实，避免重复劳动。
2. **关键访谈**：找 3–5 位有直接经验的人，只问真实发生过的行为，而不是「你觉得好不好」。
3. **交叉验证**：把访谈里的重复主题，与数据或公开材料互相印证，并标记证据强度。
4. **一页结论**：交付「发现 → 证据 → 置信度 → 下一步」四栏，让团队可以直接讨论和决策。

### 需要提前说明的边界

目前我还没有拿到你的内部资料，因此以上是研究设计，不是结论。把要研究的具体对象、决策期限和已有材料发给我，我可以把这些要点改成一份能直接执行的访谈提纲或调研计划。${docFooter(agent, query, documents)}`;
}

function codeReply(agent, query, documents) {
  const topic = cleanTopic(query);
  if (/sql|数据库|查询/i.test(query)) {
    return `关于「${topic}」，我会先把查询拆成「口径 → 明细 → 聚合 → 校验」四步，避免一上来就把逻辑揉进一条很长的 SQL。

\`\`\`sql
WITH cohort AS (
  SELECT
    user_id,
    DATE_TRUNC('week', registered_at) AS signup_week,
    channel
  FROM users
  WHERE registered_at >= CURRENT_DATE - INTERVAL '56 days'
),
activity AS (
  SELECT DISTINCT user_id, activity_date
  FROM events
  WHERE event_name = 'key_action'
)
SELECT
  c.signup_week,
  c.channel,
  COUNT(DISTINCT c.user_id) AS users,
  COUNT(DISTINCT a.user_id) AS active_users
FROM cohort c
LEFT JOIN activity a
  ON a.user_id = c.user_id
 AND a.activity_date BETWEEN DATE '2026-01-01' AND CURRENT_DATE
GROUP BY 1, 2
ORDER BY 1, 2;
\`\`\`

注意把日期范围、活跃定义和渠道字段替换为你的实际结构。运行前先抽样 20 条明细核对口径；聚合后加一次总数校验，确认没有因为 JOIN 放大行数。如果你把表结构发给我，我可以把这段改写成可直接运行的版本。${docFooter(agent, query, documents)}`;
  }
  if (/python|脚本|清洗|csv|excel/i.test(query)) {
    return `可以把这件事写成一个**先校验、再处理、最后留痕**的小脚本，方便重复运行：

\`\`\`python
from collections.abc import Iterable

def normalize_rows(rows: Iterable[dict], required: set[str]) -> list[dict]:
    cleaned: list[dict] = []
    seen: set[str] = set()
    for index, raw in enumerate(rows, start=1):
        missing = required - raw.keys()
        if missing:
            raise ValueError(f"第 {index} 行缺少字段：{', '.join(sorted(missing))}")
        row = {k: v.strip() if isinstance(v, str) else v for k, v in raw.items()}
        key = str(row.get("id", ""))
        if key and key in seen:
            continue
        seen.add(key)
        cleaned.append(row)
    return cleaned
\`\`\`

接下来只需把输入输出接到你的表格读取逻辑上，并补充一条测试：**相同 id 的重复行只保留一条，空字段按约定处理。** 把样例数据或原始脚本贴给我，我可以继续补全并一起检查边界情况。${docFooter(agent, query, documents)}`;
  }
  return `我先给一个排查原则：关于「${topic}」，**先用最小复现锁定问题，再改代码**，通常比直接尝试多种修复更快。

### 建议步骤

1. **固定输入与期望。** 用一条最小数据写出「实际输出」和「期望输出」，确认我们讨论的是同一个问题。
2. **缩小范围。** 从入口到出错点逐层打印或断点，优先确认是数据、状态还是异步时序的问题。
3. **只改一处。** 每一次修改只验证一个假设，避免同时改动后不知道是哪一步生效。
4. **补一个回归测试。** 测试名称直接描述这次修复保护的行为，后续重构时才不会再次踩坑。

如果还没有实现，可以先把接口定小：

\`\`\`ts
export async function runTask(input: string): Promise<{ ok: boolean; result: string }> {
  if (!input.trim()) return { ok: false, result: '输入不能为空' };
  const result = await performTask(input.trim());
  return { ok: true, result };
}
\`\`\`

把相关代码、报错信息或期望行为发给我，我可以直接给出修改版。${docFooter(agent, query, documents)}`;
}

function csReply(agent, query, documents) {
  const topic = cleanTopic(query);
  return `关于「${topic}」，建议先接住对方的感受，再进入解决步骤。下面是一版可以直接调整的回复框架：

> 你好，谢谢你花时间告诉我们这件事。你遇到的「${topic}」确实会影响使用体验，我们很重视。
>
> 为了尽快帮你确认原因，想再和你核对两点：① 发生问题的大致时间；② 你当时操作到的页面或步骤。收到后我们会给出明确的处理方案和预计时间；如果涉及账户等敏感信息，请通过私信提供，不要在公开渠道发送。
>
> 给你带来不便非常抱歉。你反馈的问题我们已经记录，后续结果会及时同步给你。

### 回复时记住三件事

- **不做超出权限的承诺。** 能立刻解决就给出时间点，需要升级就说明由谁接手。
- **只问必要的信息。** 一次最多问两点，降低用户继续沟通的负担。
- **留下跟进记录。** 把问题、上下文和下一步写进任务，避免用户重复描述。

如果这是投诉或续费相关对话，语气可以更克制，先倾听再给选择。把完整的上下文贴给我，我可以帮你改成一封更贴合情境的回复。${docFooter(agent, query, documents)}`;
}

function opsReply(agent, query, documents) {
  const topic = cleanTopic(query);
  return `把「${topic}」交给自动化之前，建议先画出四个节点：**触发 → 处理 → 检查 → 交付**。一张简单的流程表就能避免大部分返工。

| 节点 | 要回答的问题 | 建议 |
| --- | --- | --- |
| 触发 | 什么时候开始？ | 用明确事件或固定时间触发，避免「看情况」 |
| 处理 | 每一步输入和输出是什么？ | 先保留一份结构化中间结果 |
| 检查 | 怎么知道做对了？ | 至少设置一条可验证的验收规则 |
| 交付 | 结果交给谁、存在哪？ | 明确落点，并保留人工确认入口 |

### 第一版先这样切

先只自动化最稳定、最重复的一小段，保留人工确认节点；连续跑通 3 次后，再把下一步接进来。遇到失败时，把「哪一步失败、输入是什么、已重试几次」记录清楚，后续才能判断应该重试、跳过，还是转人工。

你告诉我现在用的工具、每天大概处理多少条，以及哪一步最容易出错，我可以继续把流程细化成可执行步骤。${docFooter(agent, query, documents)}`;
}

function genericReply(agent, query, documents) {
  const topic = cleanTopic(query);
  return `收到。关于「${topic}」，我先按一个简单结构给出可推进的建议：

1. **先说清目标。** 用一句话描述你希望拿到的结果，以及什么情况下算完成。
2. **拆成三个小步。** 优先找出今天就能做、能带来新信息的动作，而不是一次把所有事情做完。
3. **留下一个检查点。** 做完第一步后停下来看看：哪些假设被验证了？下一步需要调整什么？

如果你希望我直接产出具体内容（例如一份提纲、一段代码、一份计划），再补充一下使用场景和期望格式，我会照着交付。${docFooter(agent, query, documents)}`;
}

export function generateDemoReply(agent, query, documents = []) {
  const text = String(query || '').trim();
  if (!text) return greeting(agent);
  if (/^(你好|您好|嗨|hi|hello|在吗|早上好|下午好|晚上好)[!！。. ,，]*$/i.test(text)) {
    return greeting(agent);
  }

  if (agent.id === 'agent-data' || /数据|指标|留存|转化|分析|报表|增长|漏斗/.test(text)) {
    return dataReply(agent, text, documents);
  }
  if (agent.id === 'agent-content' || /内容|文案|选题|文章|排期|标题|小红书|公众号|专题|复盘/.test(text)) {
    return contentReply(agent, text, documents);
  }
  if (agent.id === 'agent-research' || /调研|研究|竞品|市场|用户访谈|洞察/.test(text)) {
    return researchReply(agent, text, documents);
  }
  if (agent.id === 'agent-code' || /代码|接口|函数|脚本|报错|bug|重构|数据库|sql|python|react|typescript|前端|后端|api/i.test(text)) {
    return codeReply(agent, text, documents);
  }
  if (agent.id === 'agent-cs' || /客户|邮件|客服|投诉|欢迎|回信/.test(text)) {
    return csReply(agent, text, documents);
  }
  if (agent.id === 'agent-ops' || /自动化|流程|工作流|定时|同步|审批|集成/.test(text)) {
    return opsReply(agent, text, documents);
  }
  return genericReply(agent, text, documents);
}
