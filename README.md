# Agent Bot 工作台

> 把想法交给一支 AI 小队。

一个**本地优先的多智能体协作与运营控制台**：在同一个工作区里创建智能体、测试对话、分配任务、沉淀知识，并查看每一次运行记录。界面使用中文，桌面端与移动端均已适配。

同一份代码支持两种形态：**DSH 主面板插件**（`agent-bot-workbench` bundle）与**独立本地 Web 应用**。插件形态复用 DSH 的运行中 Web 服务，不需要另起端口。

![Agent Bot 工作台概览](docs/screenshots/overview.png)

## 核心能力

- **工作台布局**：左侧栏依次为「团队创建」「任务中心」「Skill 管理」「插件管理」「知识库」「产物空间」，其下展示 Bot 成员列表，底部为 Token 实时消耗。点击左侧任意 Bot 成员会直接进入与它的对话：有历史对话时打开最近一段，没有则自动新建。也可从 Bot 成员卡片的「发起对话」进入；运行日志与设置仍可通过顶部通知、头像与命令面板打开。
- **作战大屏（首页）**：进入工作台第一眼是作战大屏。顶部汇总在线 Bot、在办工作、已归档作品和作战项目；「作战编队」逐个显示 Bot 的在办工作数、角色分工、当前任务、已提交轮次、代表作品与该 Bot 已启用的模型；「最新作品」和「项目战场」可以直接进入对应项目。点击任意作品会打开其所在项目并定位到该作品预览。
- **团队创建**：创建、编辑、暂停和删除 Bot 成员；**角色设定、工具箱配置、知识库配置**为硬性必填项，服务端会拒绝缺少任一项的配置。工具箱可同时选择任意已登记的 Skill 与插件；知识库可按「通读全部知识库」或「精准搜索并选择」两种模式配置；**Bot 默认只启用文本模型**，图片 / 视频模型必须在 Bot 配置中显式开路径并选择模型。
- **总经理小序**：小序的岗位是团队总经理。在跟小序的聊天中直接说「帮我创建一个内容策划 Bot」或「帮我组建团队：内容策划、视觉设计师、数据分析师」，它会按照你的想法创建岗位 Bot、配置角色设定 / 工具箱 / 知识库，并把新成员加入「团队创建」。
- **团队协作**：总经理「小序」接管用户提交的工作，按目标检查并挑出 2–3 位 Bot 成员组成协作组，逐轮下发任务、检查提交；每 10 轮暂停并提交汇报，得到用户批准后才开始下一批 10 轮。发起协作时会自动建立项目产物空间与《项目简报》，每轮成员提交自动归档为项目作品。
- **对话测试**：多会话管理、流式输出、Markdown 渲染（含表格与代码块）、上下文面板与知识引用；生产工作区默认使用真实模型服务。
- **任务中心**：待处理 / 进行中 / 已完成看板，支持拖拽换列、优先级、截止日期、标签、执行进度与智能体分配。
- **Skill 管理**：按分类管理 Skill 启用状态，并可查看哪些 Bot 已授权使用；支持上传 ZIP 或粘贴 GitHub 项目链接，自动识别并导入 `SKILL.md`。
- **插件管理**：支持从 ZIP / GitHub 项目导入工作区插件，启用或移除插件；同时只读展示 DSH 当前插件列表与状态。Bot 只会看到已登记并启用的插件能力。
- **知识库**：新建 / 编辑 / 删除 / 启用知识文档，支持直接导入 Markdown（`.md` / `.markdown`）、纯文本（`.txt`）、Word（`.docx`）、PDF 和 Excel（`.xlsx` / `.xls`）；也可以直接设置本机文件夹路径，让知识库全部从该文件夹读取并自动同步。
- **运行日志**：按级别与关键词筛选、分页、刷新和导出 JSON。
- **产物空间**：替代原左侧「团队切换」入口。按项目创建产物空间，集中存放并在线预览项目的文档、代码、图片与视频，可筛选、搜索、上传、下载、移除。团队协作的项目空间和成员作品完全自动归档，手动上传的文件也可与自动归档作品共存。
- **设置**：工作区信息、多个按类型管理的文本 / 图片 / 视频模型配置（新增 / 编辑 / 设为默认 / 测试 / 删除）、演示模式、数据导出、清空工作区数据。
- **全局体验**：`Ctrl / ⌘ + K` 命令面板、通知浮层、Toast 反馈、表单校验、空状态与响应式导航。

## 界面预览

| 作战大屏 · 首页 | 项目战场 · 自动归档 |
| --- | --- |
| ![作战大屏 · 首页](docs/screenshots/battle-dashboard.png) | ![项目战场 · 自动归档](docs/screenshots/battle-projects.png) |
| **从作品进入项目并打开预览** | **团队创建** |
| ![从作品进入项目并打开预览](docs/screenshots/battle-artifact-preview.png) | ![团队创建](docs/screenshots/agents.png) |
| **任务中心** | **知识库** |
| ![任务中心](docs/screenshots/tasks.png) | ![知识库](docs/screenshots/knowledge.png) |
| **知识库 · 连接本机文件夹** | **文件夹文档 · 只读同步** |
| ![知识库 · 连接本机文件夹](docs/screenshots/knowledge-folder.png) | ![文件夹文档 · 只读同步](docs/screenshots/knowledge-folder-readonly.png) |
| **团队创建（含总经理）** | **协作组 · 待你批准** |
| ![团队创建（含总经理）](docs/screenshots/agents.png) | ![协作组 · 待你批准](docs/screenshots/collaboration.png) |
| **导入 Skill 与插件** | **插件管理 · 已导入工作区插件** |
| ![导入 Skill 与插件](docs/screenshots/capability-import.png) | ![插件管理 · 已导入工作区插件](docs/screenshots/plugins-import.png) |
| **产物空间 · 文档 / 代码 / 图片 / 视频** | **Bot 的硬性配置** |
| ![产物空间](docs/screenshots/artifact-space.png) | ![Bot 的硬性配置](docs/screenshots/agent-required-config.png) |
| **总经理小序 · 对话中组建团队** | **多模型配置与默认模型** |
| ![总经理小序 · 对话中组建团队](docs/screenshots/general-manager-chat.png) | ![多模型配置与默认模型](docs/screenshots/settings-models.png) |
| **模型配置按类型分流** | **为 Bot 分配文本 / 图片 / 视频模型** |
| ![模型配置按类型分流](docs/screenshots/model-modality-picker.png) | ![为 Bot 分配文本 / 图片 / 视频模型](docs/screenshots/agent-media-models.png) |
| **智能体知识库 · 关键词模糊筛选** | **智能体知识库 · 通读全部** |
| ![智能体知识库 · 关键词模糊筛选](docs/screenshots/agent-knowledge-search.png) | ![智能体知识库 · 通读全部](docs/screenshots/agent-knowledge-all.png) |
| **RAG 对话 · 来源引用** | **知识库范围决定检索候选** |
| ![RAG 对话 · 来源引用](docs/screenshots/rag-citation.png) | 聊天只带命中的片段与来源，不把整库全文塞给模型。 |

## Skill 与插件导入（调用白名单）

「Skill 管理」和「插件管理」都提供「导入 Skill / 导入插件」入口。上传一个 ZIP 压缩包，或粘贴一个 GitHub 项目链接，系统会自动识别项目里的 Skill 与插件，并分别配置到对应管理页。

### 导入方式

- **上传压缩包**：支持 `.zip`，最大 20MB。可以拖入文件，也可以点击选择文件。系统会安全解压并解析内容。
- **GitHub 项目链接**：粘贴 `https://github.com/owner/repo`，默认读取默认分支；也可以粘贴 `https://github.com/owner/repo/tree/<分支>/<子目录>` 只导入子目录，或另外填写分支/标签。目前支持**公开仓库**，使用匿名 GitHub API，受 GitHub 匿名访问限额影响。
- **自动识别 Skill**：项目里任意包含 `SKILL.md` 的目录会成为一个 Skill。读取 frontmatter 的 `name`、`description`，并将 `SKILL.md` 正文作为 Skill 指令保存。重名 Skill 会自动加 `(2)` 等后缀继续导入。
- **自动识别插件**：识别带 `dsh` 标记的 `package.json`（例如声明了 `dsh.bundle.patch` 的 DSH 插件包）、同目录带 `cordis.patch.yml` 的包，以及 `plugin.json` / `dsh-plugin.json`。会读取 `locale/zh.json` 或 `locale/en.json` 中的 `meta.title` 与 `meta.description`。
- 一个压缩包/仓库可以同时导入 Skill 和插件，结果页会分别列出数量与名称；导入完成后可继续导入。

### 调用白名单（服务端生效）

- **Skill**：只有同时满足「在 Skill 管理中」「已启用」「当前 Bot 的配置里已勾选」的 Skill 才会进入该 Bot 的系统提示；导入 Skill 默认启用，但仍需到对应 Bot 的配置里勾选，卡片会提示「尚未授权给 Bot」。未登记、已停用、未勾选或未知的 Skill id 都会被忽略，不会被写进模型上下文。
- **插件**：只有「插件管理 → 已导入的工作区插件」中处于启用状态，并且当前 Bot 的「工具箱配置」里已选中的插件才会进入它的已授权能力清单；停用、从工具箱取消或移除后，Bot 不再看到它。顶部「DSH 宿主插件」只是环境只读信息，不会自动进入调用白名单。
- **实际效果**：已授权 Skill 的名称、描述与指令正文会交给模型；普通内置 Skill 提供名称与描述。调用白名单由服务端 `buildCapabilityPromptSection()` 统一生成，界面只展示服务端注册过的能力，不接受任意外部 Skill/插件 id。
- **管理动作**：导入的 Skill 和插件都支持停用/启用与「移除」；移除 Skill 会同步清理所有 Bot 的授权。Skill 管理页右上角的「导入 Skill」与插件管理页的「导入插件」共用同一导入器，自动路由到对应的管理页。

### 安全与当前边界

- 只接受 `github.com` 的 GitHub 项目链接；ZIP 会检查路径穿越、符号链接、文件数量（不超过 3000 个）与解压后总大小（不超过 48MB），忽略 `.git`、`node_modules`、`__MACOSX`、`.DS_Store` 等目录或文件。一次最多导入 100 个 Skill、30 个插件。
- 解压后的文件保存在工作区数据目录的 `capabilities/packages/<batchId>/` 中，元数据和授权状态保存在数据库里。导入过程只做解析与配置，**不会执行**压缩包或仓库里的代码。
- 当前工作台**没有通用工具 / 插件执行器**：导入的 Skill 通过系统提示指令生效，插件登记其名称与描述进入白名单，不会自动执行第三方插件代码，也不会修改 DSH 宿主的 profile 插件配置。

## Bot 的硬性配置

在「团队创建」里新建或编辑普通 Bot 时，以下三项是硬性必填。界面会用「必填」标记，服务端 `POST /api/agents` / `PUT /api/agents/:id` 也会校验，缺少任意一项会返回 400，不能靠绕过前端保存。

1. **角色设定**：`role` 与 `systemPrompt` 都必须有值。System Prompt 用来定义岗位视角、语气、输出结构与边界。
2. **工具箱配置**：可同时选择任意 Skill 与插件，至少选择 1 项。工具箱写回该 Bot 的 `tools` 与 `plugins`；只能使用当前工作区注册过的 id。能力还要在 Skill / 插件管理中处于启用状态，且插件必须被当前 Bot 选中，才会进入它的上下文。
3. **知识库配置**：二选一——开启 `knowledgeScope: 'all'` 的「通读全部知识库」（自动使用所有已启用文档，`knowledgeIds` 可以为空），或使用 `knowledgeScope: 'selected'` 并在关键词搜索结果里勾选至少 1 篇文档（`knowledgeIds`）。对话时只会注入该模式下已启用的文档。没有文档时，表单会提示先到「知识库」创建或导入。

总经理「小序」是系统预置的协作总控，不套用普通 Bot 的硬性校验，因此可以在空白生产工作区中直接使用。创建普通 Bot 前，建议先准备至少一篇知识文档；如果需要插件或导入的 Skill，可先在对应管理页导入。

### Bot 知识范围与 RAG 检索

Bot 编辑抽屉的「04 知识库配置」提供两种互斥模式：

- **通读全部知识库**（`knowledgeScope: 'all'`）：不需要逐篇勾选。该 Bot 的 RAG 候选范围覆盖知识库中全部**已启用**的文档；之后知识库新增文档、启用 / 停用文档或把文件夹同步进新资料，都会直接反映到这个知识范围，不用重新保存 Bot。已停用的文档仍不会被读取。编辑其它字段时保留原来的 `knowledgeIds`，切回精准选择不会丢失之前的勾选。
- **精准搜索并选择**（`knowledgeScope: 'selected'`）：在当前弹窗内提供关键词搜索，默认搜索**标题、分类、正文全文**。可用空格、逗号、分号拆成多个关键词（需同时命中）；支持字符顺序的模糊匹配（例如「分提」可命中「分镜提示词」）。命中后用黄色高亮标题/上下文片段，并显示属于标题命中还是内容命中，便于快速做精准勾选。提供「仅看已启用」「全选当前结果」「取消当前结果」；为保持流畅，界面最多先渲染前 80 条，但「全选当前结果」会对**全部命中结果**生效，并明确显示命中数量，输入关键词可缩小范围。按 Enter 不会误提交 Bot 表单。

**每次对话时不再按文档顺序截取前 8,000 字，而是按当前问题做本地 RAG 检索**：

- 检索范围就是上面两种模式之一；`all` 覆盖全库已启用文档，`selected` 只查勾选且启用的文档。RAG 已是知识库进入实际对话的主路径。
- 实现为**本地 BM25 分块检索**，不需要额外的 embedding API 或向量数据库密钥。文档切成约 900 字的片段（150 字重叠）；查询使用中文分词、相邻单字合并、英文 / 编号标识符切词；标题命中加权并做完整短语加权。最近两次用户提问会一起作为检索依据，便于追问。
- 每次最多取 6 段，每篇文档最多 3 段，片段原文预算 6,200 字；每个片段带有《文档标题》和第 N 段信息。命中片段会作为“知识库检索”提示词交给模型，并要求在相关结论后标注《文档标题》；未命中时会明确提示模型当前知识范围内没有检索到相关片段，不要编造。
- 命中来源会作为 SSE `sources` 事件实时发到前端，并保存在 assistant 消息的 `citations` 字段（`documentId`、`title`、`chunkIndex`、`excerpt`、`score`）。聊天消息下方会显示「RAG 引用」标签，点击可打开对应知识文档。
- 当前版本的 RAG 是词法 / 关键词检索（BM25），不是 embedding 语义向量检索；也没有额外的 rerank 模型。无命中、片段超过预算或跨文档需综合时，模型应说明知识不足。

## 总经理小序：在对话中组建团队

小序（`agent-assistant` / `kind: 'assistant'`）的内置岗位是 **总经理**。成员卡片、Bot 成员列表、协作组记录和聊天上下文里的岗位文案都是「总经理」。它既可以接管一项工作、组织协作组，也可以在聊天里直接按你的想法招聘其他岗位的 Bot。

### 在聊天里创建 Bot

1. 点击左侧的「小序」进入与总经理的聊天（或从团队创建页的「小序 · 总经理」卡片进入）。
2. 直接输入你的团队需求，例如：
   - `帮我创建一个内容策划的 Bot`
   - `帮我组建团队：内容策划、视觉设计师、数据分析师`
   - `创建一个叫小美的视觉设计师 Bot`
   - `帮我组建一个短剧生成团队，每个Bot要有责任分工`
3. 小序会解析岗位，直接创建对应的 Bot，并在聊天里回报成员名称、工具箱与知识库配置。新成员立即出现在「团队创建」和侧栏 Bot 成员列表。

### 创建时自动完成的配置

- **角色设定**：根据岗位生成名称、职责描述与 System Prompt；如果用户指定了成员名字，会使用该名字。
- **工具箱**：按岗位自动从当前已启用的 Skill 中挑选（例如数据分析 → 数据分析、代码解释器、文档阅读；内容策划 → 联网搜索、文档阅读、图像生成、长期记忆），也会识别「使用某个 Skill」和已导入的插件名称。
- **知识库**：优先选择与岗位相关的既有文档；没有匹配文档时，自动建立《\<岗位\>岗位工作说明》并选中。因此不会绕过 Bot 的硬性配置。
- **模型**：每个新 Bot 默认只启用文本模型；不会因为岗位名称里带「图片」「视频」「短剧」就自动启用多模态模型。若确实需要，请打开「团队创建 → 配置」，在「图片模型」「视频模型」里显式选中模型，开启后该 Bot 才可以一边用文本模型写提示词，一边调用对应生成模型。若需求里提到了具体文本模型配置名称，会为文本槽位选用该配置。
- **短剧团队模板**：说「帮我组建一个短剧生成团队」或「做一个短剧的 Bot 工作群」时，会生成一套 5 人短剧流水线：制片助理 → 脚本编剧 → 分镜设计师 → 图片生成师 → 视频生成师；不再把「找分工」之类的描述误当成岗位名。
- **去重**：团队里已有同岗位成员时不会重复创建；没有解析到岗位时会先询问你想要的岗位，并给出示例。

这项能力是服务端的本地动作：识别到明确的组建团队指令时，会走 `server/team-manager.js`，**不依赖 API Key**。一般聊天、问答仍走所选大模型。

## 团队协作（总经理）

每个团队都有一个 **总经理「小序」**（`agent-assistant` / `kind: 'assistant'`）。它是团队协作的总控：检查工作目标、选人组队、逐轮检查成员提交、下发下一轮任务，并在每 10 轮结束时停下来向用户汇报。

### 发起一项协作

1. 打开左侧栏的「团队创建」，在顶部「总经理」卡片点击「发起团队协作」。
2. 填写工作标题（可留空）与工作目标，点击「交给总经理」。
3. 总经理会按目标关键词与 Bot 角色匹配成员（通常 2–3 位在线成员），生成一个协作组和第一轮分工，并打开协作组详情。
4. 所有协作组也在「团队创建」页下方、「协作组」列表（`/workgroups`）与命令面板中可找到。

发起协作时，总经理会**自动**在当前工作区创建一个与项目同名的产物空间：写入《00-项目简报.md》，每轮成员提交成三路或更多 Markdown 交付物后自动保存到该空间，并记录作者 Bot（如「脚本编剧助手」），结束时追加《99-项目交付总结.md》。因此不需要手动在「产物空间」建文件夹——项目完成后，首页作战大屏里的「代表作品」/「最新作品」/「项目战场」都可点击，直接进入该项目并预览对应作品。

### 10 轮一批的审批规则

- 协作组按 **10 轮**一批推进。每一轮：助手给成员下发任务 → 成员向助手提交 → 助手检查并安排下一轮。
- 第 10 轮提交并检查后，协作组进入「待你批准」并停止派发新任务；助手生成《第 N 批协作汇报》与摘要。
- 只有点击 **「批准并继续下一批」** 后才会开始下一个 10 轮批次（第 11–20 轮，以此类推）；新批次第 10 轮后仍会停下来汇报。
- 可以点击 **「结束协作」** 结束整个协作组；历史提交和汇报会保留在协作记录中。

### 推进方式

- 打开协作组详情页且「自动推进」开启时，约每 1.4 秒完成一轮（成员提交 → 助手检查 → 下一轮分工）。可关闭自动推进后用「推进下一轮」手动推进。
- 自动推进只在协作组详情页打开时进行；离开后暂停，重新打开会从当前轮次继续。所有状态、消息和汇报都会立即写入工作区数据文件。
- 当前协作对话由**本地模板引擎**按目标与成员角色生成（与现有演示模式一致），不会调用外部模型；10 轮审批门禁和状态流转由服务端强制执行。
- 旧的本地数据在加载时会自动补上总经理、空的协作组列表、工具箱 / 知识库字段与产物空间；总经理不能删除。

## 产物空间

左侧栏原「团队切换」位置已替换为「产物空间」（`/artifacts`）。一个项目对应一个产物空间，用来集中存放和交付该项目的产出物：

- **四类产物**：文档（Markdown、TXT、PDF、Word、表格、演示文稿等）、代码（JS / TS、Python、JSON、SQL、样式、配置等）、图片（PNG / JPG / WebP / GIF / SVG 等）和视频（MP4 / WebM / MOV / M4V / OGV）。
- **项目空间**：新建产物空间时可填写项目名称与项目说明；卡片会显示四类产物数量和最近更新时间。进入空间后可按类型筛选、按名称搜索。
- **协作自动归档**：通过「团队创建」发起协作时，系统会自动创建同名项目产物空间，并归档《00-项目简报.md》（包含工作目标、团队分工与协作规则）。每完成一轮，每位成员的提交会自动保存为 Markdown 交付物（如 `第01轮-目标对齐-脚本编剧助手.md`），记录负责人、阶段和检查依据；协作结束时自动生成《99-项目交付总结.md》。作品列表会显示作者 Bot 与「协作项目自动提交」来源；所有自动文件的 `createdByAgentId`、`workgroupId`、`source: 'workgroup'` 都会进入 `/api/state`。
- **添加与预览**：可一次拖入或选择多个文件，单个上限 25MB，类型按扩展名自动识别。图片、视频、PDF、Markdown / 文本与代码支持在线预览；其他文档可下载或用新窗口打开。每个产物都提供下载链接。
- **管理**：可单独移除产物、删除整个产物空间；删除空间会同时删除其中所有文件。原始文件保存在工作区数据目录的 `artifacts/<spaceId>/` 中。
- 产物空间支持 `?artifact=<artifactId>` 定位：从作战大屏点击作品进入项目时会直接打开对应的预览抽屉；删除空间时会自动解除与协作组的关联，下次协作继续时重新建空间。
- 暂未实现空间重命名界面或多团队切换；设置页面仍可通过右上角头像与 Token 卡片进入。

## 作为 DSH 插件运行

工作区根目录就是可安装的 DSH bundle：

- 包名 `agent-bot-workbench`，兼容 `dsh ^0.3.0-rc.4`；Host 入口 `./dsh/host.js`，Client 入口 `./dsh/client.js`。
- 在当前 desktop profile 中已通过 DSH 插件管理器安装并启用（Host 行 `include:agent-bot-workbench` 为 `active`）。
- **打开方式**：在 DSH 左侧栏点击「Agent Bot 工作台」图标，工作台会占据主面板；侧栏项在 DSH 的 Plugins 上方。若刚安装后没有出现，刷新一次页面。
- 在其他 profile 安装：进入 DSH 的「插件」页面，使用添加本地插件目录的入口选择本目录。`pnpm-workspace.yaml` 里的 `allowBuilds` 允许构建期依赖 `esbuild`，运行时不需要构建步骤。

**数据位置**：DSH 插件形态把工作区数据保存在 `$DSH_HOME/agent-bot-workbench/db.json`（Windows 默认 `%USERPROFILE%\.dsh\agent-bot-workbench\db.json`），与独立 Web 应用的 `data/db.json` 相互独立。Host 会把原有 Express API 挂载到 DSH Web 服务的 `/agent-bot-workbench/api` 前缀下，沿用了 DSH 的连接认证，页面内仍使用原来的 SSE 流式对话。可在 bundle 的 Host 配置中传入 `dataDir` 覆盖保存目录。

**插件元数据**：标题和描述位于 `locale/en.json` 与 `locale/zh.json`，图标为 `icon.svg`。当前不修改 DSH 自身的智能体、会话或系统设置，只添加一个主面板和侧栏入口；「插件管理」页只读展示宿主插件列表。

**修改后重载**：编辑 `src/` 或 `server/` 后运行 `pnpm build`（会同时更新 `dist/` 与 `dsh/client.js`）。profile 中装有 DS Bot 时，它会在检测到已批准 bundle 的内容变化后自动停用旧版本，需要到 DS Bot 的「设置 → 插件」里对 Agent Bot 工作台重新批准一次，批准即会重新启用并加载新 Client bundle。没有 DS Bot 的 profile 可在 DSH 插件页关闭再启用，或重新加载页面。

## 独立 Web 应用：快速开始

**环境要求**：Node.js 20+、pnpm 10+（开发环境使用 Node.js 24 与 pnpm 11）。

### 方式一：一键启动（Windows）

双击 `start-workbench.cmd`。首次启动会自动安装依赖并构建，然后打开：

**http://127.0.0.1:8787**

### 方式二：命令行

```powershell
pnpm install
pnpm build
pnpm start
```

启动后访问 http://127.0.0.1:8787。服务默认只监听本机 `127.0.0.1`，并使用 `data/db.json` 持久化工作区数据。

### 开发模式

```powershell
pnpm dev
```

同时启动后端（`127.0.0.1:8787`）与 Vite 开发服务（`127.0.0.1:5173`）。请访问 **http://127.0.0.1:5173**，`/api` 请求会由 Vite 代理到后端。

## 接入真实模型（支持文本 / 图片 / 视频模型配置）

生产初始状态默认关闭演示模式，不包含 API Key。设置里的「模型服务」是一个**按类型管理的多模型配置列表**：每个配置带模型类型 `modality`（`text` 文本 / `image` 图片 / `video` 视频）、配置名称、服务商、API Base URL、模型名称与 API Key。不同类型走不同的接口协议，不再把所有配置都当成 Chat Completions 文本模型。

首次使用：

1. 进入「设置 → 模型服务」。
2. 在「模型服务」中点击「添加模型配置」，先选择**模型类型**：文本模型 / 图片模型 / 视频模型。
3. 填写配置名称，选择 DeepSeek、OpenAI 或「自定义接口」，并填写对应协议的 **API Base URL**、**模型名称** 与 **API Key**。
4. 点击「测试连接」，确认成功后保存。需要标记该类型的默认时，点该配置的「设为默认文本 / 图片 / 视频」。
5. 到「团队创建」编辑 Bot：在「角色设定」下选择**对话模型（文本）**，图片模型与视频模型默认关闭。确需多模型时，请手动选择对应的**图片模型**或**视频模型**开启路径；选「未开启」则只用文本模型。

模型配置的行为：

- 每个配置独立保存 `modality`、服务商、接口地址、model id 与 API Key；列表和 `/api/state` 只返回 `hasApiKey` 与最后四位 `apiKeyHint`，不返回明文 Key，并附带派生字段 `apiProtocol`（`openai-chat` / `openai-images` / `openai-video`）。
- **每种类型可保存一个默认项**，保存在 `settings.defaultModelConfigIds`：`{ text, image, video }`。旧的 `settings.defaultModelConfigId` 继续保留为文本默认的兼容字段。**图片 / 视频默认项不会自动下发给 Bot**，只用于配置列表里的默认标记；Bot 是否具有图片 / 视频能力只由该 Bot 的显式绑定决定。
- 文本模型留空时取默认文本配置（某类型没有显式默认则取该类型第一个配置）。原优先级顺序默认还没有 API Key 时，新添加的第一个带 API Key 的**同类型**配置会自动成为该类型默认。
- Bot 的模型绑定分为三个字段：`modelConfigId`（文本对话，留空跟随默认文本模型）、`imageModelConfigId`（图片生成）、`videoModelConfigId`（视频生成）；后两者为空表示未开启图片 / 视频能力，不继承全局默认图片 / 视频配置。服务端会按配置的 `modality` 校验，拒绝把图片 / 视频模型填到文本对话，或把文本模型填到图片 / 视频槽位。
- 删除文本模型配置时，使用它的 Bot 会清除绑定并回退到默认文本模型；删除图片 / 视频模型配置时，只会关闭对应 Bot 的该模态路径，不会自动换成同类型默认。若删掉了某类型的默认配置，剩余同类型配置的第一个会自动接替“默认”标记。被 Bot 显式使用的配置不允许直接改类型。
- 文本模型才会被用于 `/api/chat` 的对话；`server/provider.js` 按 `modality` 解析接口：文本 → `POST {baseUrl}/chat/completions`，图片 → `POST {baseUrl}/images/generations`，视频 → `POST {baseUrl}/videos`。
- 连接测试也按类型分流：文本发送一次最短对话；图片会真实发起一次最小图片生成（可能产生少量额度）；视频只查询 `{baseUrl}/models`，**不会**发起实际视频生成。
- 旧数据在加载时会自动补上 `modality: 'text'` 与按类型默认结构：原有文本模型配置和 Bot 绑定保持不变。

接口协议约定：文本模型兼容 OpenAI Chat Completions（支持 SSE 流式返回）；图片模型兼容 OpenAI Images（`images/generations` 返回 `data` / `images` 列表）；视频模型按 OpenAI Videos 的路径约定（`/videos`）预留。视频连接测试使用模型列表接口，不消耗生成额度。DeepSeek 文本预设的 Base URL 为 `https://api.deepseek.com`，模型为 `deepseek-chat`。编辑已有配置时，API Key 留空会保留已保存的密钥；也可以显式清除。

本轮完成了**模型配置、默认值、Bot 分配与接口分流层**；图片 / 视频的实际生成入口与任务结果页尚未加入，接入具体供应商的生成调用时可直接沿用 `modality` 与 `apiProtocol` 扩展。

真实对话会发送：当前智能体的 System Prompt、最近 20 条消息、按当前问题从知识范围中 RAG 检索出的最多 6 段相关片段以及**服务端调用白名单**中的已授权 Skill / 插件与 Skill 指令（指令部分预算约 12,000 字符）。响应按块流入界面并写入会话记录；RAG 片段来源会写入消息的 `citations`。

> **密钥存储说明**：API Key 仅保存在本机数据文件中（明文文件，请勿提交或随意分享）：DSH 插件形态为 `$DSH_HOME/agent-bot-workbench/db.json`，独立形态为 `data/db.json`。`/api/state` 与工作区导出只返回掩码末尾四位。`.gitignore` 已忽略仓库内的 `data/db.json`。

## 文档导入

在知识库右上角点击「导入文档」即可选择文件，导入后会转换为可检索的文档内容并默认启用，可在文档抽屉中继续修改标题、分类和内容。

| 格式 | 读取方式 |
| --- | --- |
| `.md` / `.markdown` / `.txt` | 按 UTF-8 纯文本读入，保留 Markdown 结构。 |
| `.docx` | 通过 mammoth 转为 Markdown，保留标题、列表、链接与段落文字；图片不会导入。 |
| `.pdf` | 提取 PDF 的文字层，保留分页文本；扫描版 PDF 需要先做 OCR。 |
| `.xlsx` / `.xls` / `.xlsm` | 按工作表提取单元格文本，每个工作表写成带标题的 Markdown 表格。 |

单个文件上限为 20MB；提取后的正文超过 20 万字时会截断并给出提示。旧版二进制 `.doc` 不支持，请在 Word 中另存为 `.docx` 后导入。Word 中未嵌入文字层的图片、PDF 扫描页，以及 Excel 的样式、图表、宏不会进入知识库正文。

## 知识库文件夹来源

在「知识库」页顶部的「知识库文件夹」面板填写本机文件夹路径并点击「连接并同步」，之后知识库的全部内容都来自这个文件夹：

- **路径**：支持绝对路径、带引号的路径、`%ENV%` 环境变量与 `~`；服务端进程需要有读取该目录的权限。连接按钮会先提示当前知识库将被文件夹内容替换。
- **自动同步**：连接时立即全量读取；后续在刷新工作台状态（`GET /api/state`）、进入知识库页面、发送对话前以及点击「同步文件夹」时，会重新扫描文件夹并按需更新文档。新增的文件会加入，修改的文件保留原文档 id 并更新内容，删除的文件会从知识库移除。已启用 / 停用的选择也会保留。
- **递归读取**：递归读取子文件夹，支持 `.md` / `.markdown` / `.txt` / `.docx` / `.pdf` / `.xlsx` / `.xls` / `.xlsm`。默认最多 5,000 个可读文件（可用环境变量 `AGENT_BOT_KNOWLEDGE_FOLDER_MAX_FILES` 调整，设置后重启 DSH）、目录层级最多 8 层、单文件 20MB；隐藏目录、符号链接、`node_modules`、`.git` 等会跳过；单个文件解析失败会跳过并记录在文件夹状态中，不影响其余文件。
- **导入上限 ≠ 对话上下文**：一次可以连接并归档 500 篇以上的资料，不需要拆文件夹。对话时已改为按当前问题做本地 RAG 检索，最多选取 6 段 / 6,200 字符原文，不会把所有文档整本发送给模型；没有命中的资料不会进入提示词。
- **唯一来源**：连接文件夹后，界面会隐藏新建 / 导入入口，并阻止手动创建、导入、修改正文和删除文档；只允许在文档卡片上切换是否启用。需要改内容时修改原文件后再同步。断开文件夹后，已同步的文档会保留为快照，并恢复手动编辑。
- **状态字段**：`/api/state` 新增 `knowledgeFolder`（`path`、`lastSyncedAt`、`fileCount`、`totalChars`、`failures`、`lastError` 等）；`KBDocument.source` 新增 `'folder'`，并带 `folderRelativePath`、`folderFileSize`、`folderFileModifiedAt` 用于增量识别和保留 id。工作区数据文件中保留提取出的文本用于本地检索，原始文件夹不会被修改。
- **API**：`POST /api/knowledge-folder`（`{ path }` 连接并替换）、`POST /api/knowledge-folder/sync`（立即同步）、`DELETE /api/knowledge-folder`（断开并保留当前快照）。

## 生产数据与演示模式

- **生产初始状态**：新工作区、清空后的工作区和本次升级后的 DSH 工作区都不再写入示例数据——只有总经理「小序」，没有任务、知识文档、会话、日志、协作组或历史统计。默认 Skill 目录保留供工具箱选择，但调用次数清零。
- **不再自动演示**：生产工作区 `demoMode` 为 `false`。请在设置中填写 API Key 后开始真实对话；未配置时对话会提示先完成模型服务配置。
- **清空工作区**：「设置 → 本地数据 → 清空工作区数据」会把工作区清空到上述生产初始状态，保留模型服务配置；此操作不可撤销，请先导出 JSON 备份。
- 如确实需要调试，可在模型服务里手动开启「演示模式」；演示回复由 `server/demo.js` 的本地模板生成，不调用外部模型。
- 独立模式的数据文件位于 `data/db.json`；DSH 插件模式位于 `$DSH_HOME/agent-bot-workbench/db.json`。可用环境变量：`PORT`（默认 `8787`）、`HOST`（默认 `127.0.0.1`）、`AGENT_BOT_DATA_DIR`（自定义数据目录）。

### 当前版本边界

- **Skill 管理**页面负责 Skill 启用状态、导入与 Bot 授权配置；对话时只有通过白名单的 Skill 名称、描述和导入的指令正文会进入系统提示。当前版本**没有实现**联网搜索、邮件发送、浏览器操作、代码解释器等外部执行器。
- 已用「产物空间」替代原来的「团队切换」；当前仍是本地单团队工作区，暂未提供多团队数据隔离。**插件管理**中的「工作区插件」导入、启用、移除属于工作台自己的配置；下方 DSH 宿主插件列表仍只读，安装、启用或卸载宿主插件请在 DSH 的插件页面操作，独立 Web 模式下只读列表不可用。
- 团队协作的成员分工、提交与检查内容目前由本地演示模板生成；自动归档的项目简报与每轮提交是实际写入磁盘的 Markdown 作品，但内容是协作模板的阶段提交，不是调用文本 / 图片 / 视频模型生成的真实媒体成片。图片 / 视频模型目前完成了配置、类型分流与连接测试，尚未接入生成执行器和生成任务页。自动推进只在协作组详情页打开时生效，没有后台常驻推进器；10 轮审批门禁、批次计数、项目空间和产出文件都是真实的服务端状态。
- 真实对话请求会按该 Bot 知识范围（`knowledgeScope: 'all'` 的全部已启用文档，或 `selected` 中选中的已启用文档）执行本地 BM25 RAG，只把命中片段送给模型；演示模式也会用同一批命中片段做本地模板回复。
- 模型接入目前支持文本对话的完整调用，以及图片最小生成测试与视频模型列表测试；尚未提供图片 / 视频生成的会话入口、任务轮询或生成产物入库。
- 工作台是单机本地应用，未内置账号、登录或多人权限系统；请不要直接把它暴露到公网。
- 暂未提供数据导入功能与定时任务调度；你可以导出完整 JSON 备份。
- DSH 内嵌模式沿用宿主的字体栈，但工作台保留自身的亮色品牌界面，暂不随 DSH 暗色主题切换；主机与插件 API 均有 DSH 连接认证保护，Host 路由默认拒绝匿名请求。

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 启动后端与 Vite 开发服务 |
| `pnpm build` | 类型检查，构建独立版到 `dist/`，并生成 DSH Client bundle `dsh/client.js` |
| `pnpm build:dsh` | 只重建 DSH Client bundle |
| `pnpm test:dsh` | 用临时数据目录验证 DSH Host 的 HTTP 路由、SSE 对话、总经理对话建 Bot、多类型模型配置与按类型默认、专属模型、10 轮协作审批门禁、能力导入、调用白名单、Bot 硬性配置、产物空间与知识库文件夹自动同步 |
| `pnpm start` | 运行已构建版本（http://127.0.0.1:8787） |
| `pnpm check` | 仅运行 TypeScript 类型检查 |
| `pnpm preview` | 预览 Vite 构建产物 |

## 项目结构

```text
.
├─ server/                  # Express 服务端（ESM）
│  ├─ api.js                # 可复用的 API 路由、SSE 对话（独立版与 DSH Host 共用）
│  ├─ document-import.js    # Word / PDF / Excel / 文本解析与导入校验
│  ├─ knowledge-folder.js   # 本机知识库文件夹扫描、递归读取、增量同步与文档替换
│  ├─ index.js              # 独立 Web 应用的静态资源与监听入口
│  ├─ store.js              # JSON 数据存储、日志与每日指标
│  ├─ workgroups.js         # 总经理、选人分工、10 轮协作与审批门禁
│  ├─ team-manager.js       # 总经理聊天建 Bot：岗位解析、工具箱 / 知识库匹配、团队回报
│  ├─ model-configs.js      # 多模型配置 CRUD、文本 / 图片 / 视频类型、按类型默认、旧单模型迁移与公开脱敏
│  ├─ capabilities.js       # Skill / 插件 ZIP、GitHub 导入与调用白名单提示词
│  ├─ artifacts.js           # 产物空间、文件存取、格式识别与大小校验
│  ├─ seed.js               # 空白生产初始状态（另保留本地演示种子）
│  ├─ demo.js               # 演示模式回复生成
│  └─ provider.js           # 文本流式对话、图片 / 视频协议分流、按类型的连接测试
├─ src/
│  ├─ pages/                # 概览 / 团队创建 / 对话 / 任务 / Skill / 插件 / 知识库 / 产物空间 / 日志 / 设置
│  ├─ components/           # 布局、侧边栏、抽屉、弹窗、命令面板等
│  ├─ state.tsx             # 工作区状态与刷新
│  ├─ api.ts                # REST + SSE 客户端
│  ├─ types.ts              # 数据模型
│  ├─ plugin/               # DSH Client 入口、portal 适配与内嵌壳层样式
│  ├─ index.css             # 设计令牌、组件样式与响应式规则
│  └─ main.tsx / App.tsx
├─ dsh/                     # DSH bundle 入口与构建产物
│  ├─ host.js               # Host 插件：挂载 API 到 DSH Web 服务
│  └─ client.js             # 构建出的 Client 插件（主面板 + 侧栏图标）
├─ scripts/build-dsh-client.mjs # DSH Client 构建：作用域 CSS、容器查询、ModuleLoader 封装
├─ cordis.patch.yml         # DSH bundle patch
├─ locale/                  # 插件标题 / 描述（en、zh）
├─ icon.svg                 # 插件图标
├─ data/db.json             # 运行时生成的数据文件（已加入 .gitignore）
├─ docs/screenshots/        # 界面截图
├─ start-workbench.cmd      # Windows 一键启动入口
├─ start-workbench.ps1
└─ README.md
```

## API 一览

独立模式接口位于 `/api`，DSH 插件模式位于 `/agent-bot-workbench/api`，响应为 JSON（对话接口为 `text/event-stream`）。两种形态的路由与数据结构一致：

| 资源 | 接口 |
| --- | --- |
| 状态 | `GET /api/state`、`GET /api/health` |
| DSH 插件清单 | `GET /api/host/plugins`（由 DSH Host 只读提供；独立模式返回 `available: false`） |
| 智能体 | `POST /api/agents`、`PUT /api/agents/:id`、`DELETE /api/agents/:id` |
| 任务 | `POST /api/tasks`、`PUT /api/tasks/:id`、`DELETE /api/tasks/:id` |
| 团队协作 | `POST /api/workgroups`、`POST /api/workgroups/:id/advance`、`POST /api/workgroups/:id/approve`、`POST /api/workgroups/:id/complete` |
| 产物空间 | `POST /api/artifact-spaces`、`PUT /api/artifact-spaces/:id`、`DELETE /api/artifact-spaces/:id`、`POST /api/artifact-spaces/:id/artifacts`、`DELETE /api/artifacts/:id`、`GET /api/artifacts/:id/content`（支持 `?download=1`） |
| Skill / 插件导入 | `POST /api/capabilities/import`（ZIP base64 或 GitHub URL）、`PUT /api/managed-plugins/:id`、`DELETE /api/capabilities/:id` |
| Skill | `PUT /api/tools/:id` |
| 知识文档 | `POST /api/documents`、`POST /api/documents/import`、`PUT /api/documents/:id`、`DELETE /api/documents/:id` |
| 会话 | `POST /api/sessions`、`PUT /api/sessions/:id`、`DELETE /api/sessions/:id` |
| 对话 | `POST /api/chat`（SSE 事件：`meta`、`status`、`delta`、`done`、`error`） |
| 设置 | `PUT /api/settings`、`POST /api/settings/test`、`POST /api/reset` |
| 多模型配置（多模态） | `POST /api/model-configs`、`PUT /api/model-configs/:id`、`POST /api/model-configs/:id/default`、`DELETE /api/model-configs/:id`、`POST /api/model-configs/test`；配置字段 `modality`: `text` / `image` / `video` |

## 设计说明

- 视觉以深林绿与酸橙绿为主色，叠加暖色智能体头像和低饱和背景；标题使用 Manrope，中文使用 Noto Sans SC，字体随构建产物离线打包。
- 页面在桌面端为完整工作区；宽度 881–1180 px 时仍保留带标签、Bot 成员与 Token 卡片的完整侧栏；≤880 px 时切换为移动端抽屉导航与单列看板；≤720 px 适配手机布局。在 DSH 中，样式按**主面板插槽宽度**用容器查询响应，而不是按整个窗口宽度；弹窗、抽屉与命令面板都 portal 到插件作用域内，不覆盖 DSH 的侧栏和顶栏。
- 所有数据改动会立即写入 JSON 文件；对话、任务推进与配置变更会同步写入运行日志并更新今日运行指标。

更详细的截图与界面可在启动后直接查看；祝你用得顺手。
