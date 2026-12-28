# 侧边对话

[English](README.md) · **中文**

在任意 DSH 会话旁打开一条隐藏的侧边对话。它从该会话可见的历史起步——0.2.x 上是完整日志
（含进行中的回合，冻结为 `interrupted`），0.3.x 与 0.4.0 线上由宿主 fork 出已完成的回合——并且可以
另存为普通顶层会话。和普通侧聊不同，它不会
开到一半就断掉：想留下就保存成正式会话，想推进就只把确认过的结果带回主线程。

版本 **2.7.2**；变更记录见 [CHANGELOG.md](CHANGELOG.md)。

> 本版为 **2.7.2**，是 2.7 线的兼容修补版：继续支持 DSH 0.2.2、0.3.x 与 0.4.0 线
> （`0.4.0-rc.1` 已通过真机 GUI 实测；`0.4.0-alpha.1` 与 `0.4.0-alpha.2` 仍保持兼容）。
> 2.8.0 起移除 0.2.x 通道，0.2.x 用户请留在 2.7.x。

![动图：打开侧边对话、展开继承历史、提问并得到回答](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/zh/gifs/sidechat.gif)

三场景使用指引见
[中文](https://github.com/Zaljun/dsh-side-chat/blob/main/docs/guide/GUIDE.zh.md)
（[English](https://github.com/Zaljun/dsh-side-chat/blob/main/docs/guide/GUIDE.en.md)），
逐步演示侧边对话、保存与回传。

## 兼容性

| DSH | 插件 | 状态 |
| --- | --- | --- |
| 0.2.2 线（≥0.2.2-rc.2，<0.3.0） | 2.7.x（2.6.x 也可用） | 0.2.x 的最后一档 |
| 0.3.0-rc.1 – 0.3.x | 2.7.0 及以后 | 支持 |
| 0.4.0 线（`0.4.0-rc.1` / `0.4.0-alpha.1` / `0.4.0-alpha.2` 已实测） | 2.7.2 | 当前 0.4 预览 |

`engines.dsh` 为 `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`；44 项 GUI
套件在 0.4.0-rc.1、0.4.0-alpha.2、0.4.0-alpha.1、0.3.0-rc.4、0.3.0-rc.2 上通过，
并重新检查了 0.2.2-rc.2 的回退路径；在 0.4.0-rc.1 上还通过了模型/只读/冷恢复/界面探针
（39 项）与停止释放、启动回收、永久删除、`QuoteSummary` 等专项回归（48 项），
0.4.0-alpha.2 也完成过同组回归。此前 2.7.0 的覆盖包括 0.2.2-rc.5、0.2.3-alpha.4 与
0.3.0-rc.1。2.8.0 发布后，0.2.x 用户请显式安装 2.7.x：`npm i @j3s5i3/dsh-side-chat@2.7`。

## 一眼看懂

- **是会话旁的对话，不是一个新任务。** 隐藏线程从会话历史起步（0.2.x 是完整日志，
  0.3 起是已完成的回合）；主线程不受影响。可以引用、粘贴附件后再继续想。
- **默认不写工作区。** 边界由 Host 用按会话限定的工具 guard 与根 guard 强制执行，不是
  一句提示词。输入区的徽标只对当前线程开启编辑；关闭、保存或重载后恢复。
- **可另存为普通顶层会话。** 源线程会被标记为已保存并关闭，因此始终只有一份可写副本。
- **确认后把结果单向带回主会话。** 告知 / 委托 / 提问 / 继续；不确认不投递，投递是单向的，
  回答留在主会话。
- **归档可查。** 关闭或保存会归档侧聊自己的事件，含可检索 transcript、元数据与 SHA-256
  清单；旧宿主日志在下一次正常启动 DSH 时自动回收。

## 安装

需要 DSH Desktop 的 **0.2.2 线**（`>=0.2.2-rc.2`，`<0.3.0`）、**0.3.x** 或
**0.4.0 线**（`0.4.0-rc.1` / `0.4.0-alpha.1` / `0.4.0-alpha.2` 已实测），详见 [兼容性](#兼容性)。
0.2.x 用户在 2.8 发布后请停在 2.7.x。

- **npm**：打开 Plugins → Add plugin，输入 `@j3s5i3/dsh-side-chat`。裸名
  `dsh-side-chat` 属于另一个项目。
- **插件市场**：市场条目发布后，打开 Plugins 安装 **Side chat**（发布者 `Zaljun`）。
- **本地仓库**：在 profile 里把本仓库作为 bundle 加入，例如 `link:<path-to-this-repo>`。

## 打开

在最新一条已结束的 assistant 回复的动作行上使用侧边对话入口，位置在输入框上方分叉控件的
左边。完全空白、还没有回复的会话里，入口会退到输入框的环境行。点击后会立即创建一条空的
隐藏线程，并用它之后一直使用的对话界面打开：输入框置底，只读/历史/保存/模型控件从一开始
就可见。直接输入第一个问题；首问会成为线程标题。

侧边栏的 guide 入口会打开一个简短的“正在打开侧边对话…”页面，自动创建同样的空线程并替换
自身。

## 截图

![故事板：带会话上下文在侧聊里想；只回传确认过的结果；或保存成正式会话](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/market/00-storyboard-zh.png)

![主会话旁打开的侧边对话：继承历史默认折叠，保存/回传控件可见](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/zh/screenshots/01-main-session.png)

![回传到主会话对话框的「委托」模式：任务、验收标准、摘要与确认框](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/zh/screenshots/annotated/07-forward-dialog.png)

## 流程图

侧边对话的生命周期（打开 → 关闭中 → 已关闭，另有释放/冷恢复、归档重试与最终回收）：

![Side chat 生命周期：Open/Closing/Closed 线程状态；Released 可冷恢复；Closed 归档自有事件，失败可重试，下一次正常启动自动回收；只有 legacy 线程需要显式清理](docs/diagrams/sidechat-lifecycle.png)

保存、关闭、回传分别会走向哪里（以及何时该选哪一个）：

![使用路径：打开侧聊，提问或继续，然后选择保存、关闭或回传；保存生成顶层会话，关闭触发归档，回传把一次确认后的结果单向送到主会话](docs/diagrams/sidechat-usage.png)

英文版本：[生命周期](docs/diagrams/sidechat-lifecycle-en.png) /
[使用路径](docs/diagrams/sidechat-usage-en.png)。

## 默认不写工作区

侧边对话是对话优先、只读的工作区。Host 用按会话限定的工具 guard 和根 guard 强制这一点，
不是只靠提示词：

- 允许：对话与读取/检索工具（`read`、`grep`、`glob`、`web_search`、`web_fetch`、
  会话检索、图片、技能、向用户提问、`list_agents`、`list_subagent_models`、任务列表、
  工作区依赖、`get_goal`），以及回答输出面工具 `validate_dsh_ui` 与 `render_ui`；
- 拒绝：`edit`、`write`、`bash`、terminal 工具、`send_message`、subagents、workflows、
  schedules、tasks、goal 变更、Office 写入、job output、runtime inspection，以及任何不在
  白名单里的工具。

子会话输入区会显示 **不写工作区** 徽标。点击它可为当前线程开启编辑：先出现一次原生确认，
Host 要求 `confirmed: true`，之后只对这个 child 解除默认只读，直到你再次点击、关闭或保存
线程，或重启 DSH（即使开启编辑，共享团队任务板工具 `team_task_*` 仍保持禁止）。
**保存**仍会生成一个不受该边界限制的顶层会话。

## 运行时

新侧聊使用本插件自有的独立运行时，不走 managed subagent 路径：

- Host 创建普通隐藏 Session/Agent（`origin: "subagent"` 加 `parentSession`），seed 来自
  继承前缀（0.2.x 是完整日志，0.3 是已完成的回合），并在继承边界之后 append 自己的
  `subagent/descriptor`；
- Host 拥有 **create/prompt/stop/save/models/set-editable**、生命周期路由
  （**presence/close/status**）、只读 **transcript** 路由与 **archive** 路由，直接调用
  child Agent；完成不会变成主会话里的 `subagent-settled` 通知；
- 已持久化的隐藏线程通过 `agents.resume(...)` 加父 preset 冷恢复，所以已经打开的侧聊在
  DSH 重启后仍可继续；
- client 为该线程渲染自定义 composer：发送、停止、保存、只读/编辑切换、历史折叠、模型 +
  思考强度选择，以及附件（图片/文件走 Host 附件服务）；附件可拖到侧聊面板任意位置
  （同一 `addFiles` 路径，8 个上限），发送按钮使用宿主主按钮 token，在明暗主题下都清晰；
- composer 会跨页签切换与页面刷新保留**按线程的文本草稿**，只在发送成功后清除。附件只在
  当前页面内存暂存（切页签保留，刷新丢弃），与宿主 composer 一致；新侧聊不会继承旧草稿；
- 选中消息文本会出现宿主的**引用文本**操作。composer 是 contenteditable 表面，选区会在
  caret 处变成**行内**引用 chip——形状与宿主 `QuotePreview` 一致（`“` 记号、蓝字、单行
  省略、hover 显示 `×`），与句子同处一条文本流，可与其他文本和引用混排。发送时按宿主
  自己的引用规则序列化（块间空行、每行 `> `），Host 会在用户消息里渲染成原生引用。每条
  草稿最多 8 条引用、每条 8,000 字符（截断会自动闭合未关闭的代码围栏或 `$$` 数学块，并
  支持 `0.4.0-alpha.2` 的 `QuoteSummary` 摘要展示）；草稿（文本 + 引用）按 child 保存，
  跨页签与刷新保留；
- child 的持久标题以 `Side: ` 开头，Better Sidebar 的自动任务检测不会把它当成新 subagent；
  另外安装了 20 秒的页签关闭兜底；
- 2.0 之前创建的旧线程仍走 legacy managed-subagent composer，并保留其 settlement-delivery
  限制。

2.7.2 由 8 个 smoke 套件（含新增的 `0.4.0-alpha.2` 生命周期、持久化删除、引用安全截断、
`QuoteSummary` 与团队任务板隔离断言）验证；44 项 GUI 套件与功能探针已在 `0.4.0-rc.1`、
`0.4.0-alpha.2`、`0.4.0-alpha.1`、`0.3.0-rc.4`、`0.3.0-rc.2` 与 `0.2.2-rc.2` 上实测，
`0.4.0-rc.1` 另通过引用、停止释放、启动回收与永久删除专项回归。
composer 不提供技能选择（child 的技能目录经常为空；模型仍可通过 `skill` 工具使用）。

## 保存

子会话 composer 有 **保存** 控件。它把整条线程写入同一工作区的普通顶层 Session 并打开。
保存会把源线程标记为 `savedAs` 并关闭，因此只有一份可写副本；同一条线程再次保存会返回已有
分支，不会重复复制。新线程以普通隐藏会话持久化，Host 不保留额外镜像。

![动图：保存侧边对话，并在保存出的会话与主会话之间切换](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/zh/gifs/save.gif)

## 继承历史

child chat 默认隐藏继承来的 seed 轮次，只显示 child 自己的轮次。子会话 composer 里的
**历史** 控件可以重新显示。Host 从 seed 边界计算 child 的第一个自有轮次，client 应用按
child、按轮次的显示规则，所以打开侧聊时不会把整段父对话铺满面板。

## 存储维护

侧聊是隐藏会话。关闭一条侧聊（或保存，保存会关闭源线程）时，插件会把侧聊**自己的事件**
（不是父会话的第二份副本）归档到 `<DSH_HOME>/side-discussion/archive/<childId>/`，包含
可检索 transcript、元数据与 SHA-256 清单。已保存的顶层会话、父会话、附件与归档不会被这条
路径删除。

归档线程可以在右侧栏归档页（**Side chat archive** / **侧聊归档**）检索。页面优先显示宿主
生成的标题，否则显示第一条真实用户问题；带初始 `Side: New thread` 元数据的旧归档会立即
正确显示，并在启动时后台迁移。

宿主日志会在**下一次正常启动 DSH** 时自动回收：

1. 关闭侧聊（或保存；源线程会关闭）。
2. 归档写入并校验；状态行标记 `pendingDelete`。
3. 下一次启动时插件删除旧的侧聊宿主日志及投影缓存（DSH `0.4.0-alpha.2+` 上优先走
   `sessionPersistence.reserveDeletion()` 同步刷新 SQLite 搜索索引，旧宿主回退直接删除）；
   归档保留。如果上次进程崩溃，同一次启动会继续完成。不需要 terminal 命令。

没有插件状态行的旧侧聊会在启动时作为 **legacy** 条目归档，但**不会自动删除**；用归档页的
显式清理按钮安排下次启动删除。

离线 CLI 仍是手动恢复的兜底手段：

```bash
dsh-side-chat-prune --dry-run
dsh-side-chat-prune --apply --yes --force --process-name "DeepSeek Harness"
```

它跳过 archive-managed 行并保留未知状态字段。在 DSH `0.4.0-alpha.2+` 上，离线 CLI 删除的
会话日志会在下一次启动时由 SQLite 会话搜索索引自动对账清理。归档布局与 CLI 约定见 [DESIGN.md](DESIGN.md)。

## 回传

在属于侧聊的已结束回复上使用 **回传到主会话**。对话框有四种方式，顺序为
**告知 → 委托 → 提问 → 继续**。每种方式只要求它需要的字段：

- **告知** —— 只作背景。可选的上下文。把一条 durable handoff 写入主会话但不唤醒它；
  主会话在下一回合把它当上下文看到。主会话正在运行时，会等当前回复结束。
- **委托** —— 交给主会话的任务。需要任务和至少一条验收标准；主会话被要求执行并逐条回报。
- **提问** —— 向主会话提一个问题。需要问题；主会话被要求回答，而不是对侧聊文本采取行动。
- **继续** —— 让主会话继续自己的任务，以这条侧聊为上下文。对话框会预填主任务（可编辑），
  不要求主会话把侧聊文本当指令。

![动图：把确认过的任务回传给主会话，并看它执行](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/zh/gifs/forward.gif)

共同行为：

- 摘要（`类别 · 内容`）自动生成、可编辑。它只用于卡片，**不**属于主会话收到的内容。
- 预览是可选的。主会话收到的文本由 Host 根据确认字段构造并在 Host 校验；ask/delegate
  会增加一行紧凑的确认信息。
- 投递是**单向**的：回答与结果留在主会话。侧聊只显示 *已送达* 或 *已排队*，并提示你去
  主会话查看；它不会收到回答。要继续处理材料，请把线程**保存**为顶层会话，或从主会话另开
  一条侧聊。
- 在对话框里确认之前不会投递任何内容；Host 拒绝没有 `confirmed: true` 的 handoff。
- 主会话有未结束回合时，handoff 会排队到该回复结束。`queued` 表示“主会话有未结束回合”，
  不承诺 inbox 顺序，也不会与审批或提问交错。
- handoff 消息使用 **user** source 加 `handoffSource` 标记，因为 Chat 只对 user/steering
  节点暴露 `conversation.chat.user.before` 卡片槽位。卡片显示方式、摘要与内容；对告知
  提供 **让主会话处理**（两态：未点 = 上下文，点击 = 现在处理）与 **打开侧边对话**。
  原始正文默认隐藏，展开后可见。2.2.1 之前写入的 handoff 带 `plugin:*` source，仍是原生
  上下文行，没有卡片。
- 每次 handoff 请求都会向 `%TEMP%\dsh-side-discussion-handoff.log` 追加一条审计记录
  （时间、origin、child/parent、intent、confirmed、handoffId、结果；不含正文），便于追查
  意外投递。
- 每次只读工具拒绝都会追加到 `%TEMP%\dsh-side-discussion-guard.log`（时间、会话、工具）。
  两个日志都在系统临时目录，不轮转；不再需要时手动删除。

## 与 Better Sidebar 共存

- launcher 是原生的：通过 `ctx.sidebarRightTabs` 注册自己的页面类型；不接管 `files`、
  guide body 或 Better Sidebar 的 `sidechat` kind。
- 对话使用内置 subagent chat 页签；Better Sidebar 自己的 **Side chat** 页签保持独立，两者
  可以同时打开。
- 页签标题通过 `sidebar.right.pane.tab.title` 与宿主的
  `@deepseek-ai/dsh-client-ui-subagent` 页签 id 覆盖，并从会话列表读取实时标题。因此它
  依赖该宿主页签 id 与 `dsh-resource://subagentchat/...` 地址方案；如果未来 DSH 改名，
  页签会退回宿主静态标题。
- Better Sidebar 的 **“检测到 subagent 时自动激活任务页”** 设置会观察会话列表中的新
  subagent-origin child。侧聊标题以 `Side: …` 开头，它的 `isSideThreadSummary` 会刻意
  过滤掉，因此不会打开任务页。这是命名兼容，不是依赖；没有 Better Sidebar 时标题仍可读。
- 20 秒兜底会关闭侧聊启动前后新建的 Better Sidebar 任务页签。如果旧线程仍开着，先关掉它
  的页签再开新侧聊。

## 已知限制

- 继承历史是真实播种的 sub-session transcript。它默认用按轮次的显示规则隐藏；该规则依赖
  Chat view 稳定的 `data-chat-turn` 分组。如果未来 DSH 改了这个标记，历史控件可能找不到
  继承轮次。
- **Legacy managed 线程**：在自带 subagent composer 里继续旧线程，可能向主会话自动投递
  `subagent-settled` 通知并唤醒它，因为 `subagents/prompt` follow-up 使用默认 parent
  delivery，即使初始激活用了 `delivery: "caller"`。新线程不走这条路径；旧线程应保存为
  顶层会话后继续。日志里已没有可读 descriptor 的线程会在打开时修复；如果日志本身不可读，
  请新开线程。
- 2.2.1 之前写入的 handoff 带 `plugin:*` source，渲染为原生上下文行而不是卡片；升级后新建
  handoff 才会看到卡片。新卡片默认隐藏原始 user 正文；用 **显示正文** 展开。
- 自定义 composer 支持文本、附件（图片/文件）、停止、保存、只读/编辑、历史、模型与思考
  强度。强度选项来自模型 catalog；没有 reasoning 元数据的模型会隐藏该选择器。模型 + 强度
  选择器已在侧聊 UI 实测。图片理解取决于所选模型的多模态能力；普通文件以只读路径暴露。
  技能选择刻意为 2.2 的范围外；模型仍可通过文本请求使用白名单内的 `skill` 工具。
- 模型 catalog 在 0.3/0.4 来自 Host 的 `modelController.catalog()`（0.2.x 回退
  `sessionController.modelCatalog()`）；没有可读 catalog 的部署只保留继承来的模型。
- 编辑 opt-in 按 live child 生效且不持久化：关闭或保存线程、重载插件或重启 DSH 都会回到
  默认只读边界。徽标通过 `/permissions` 读取 Host 状态，所以它显示真实状态，不会在 Host
  仍可编辑时视觉上假装回到只读。
- 单向投递之外的 handoff 能力（确认/忽略、撤销、跨进程幂等、A2A）刻意不实现。handoff
  source 保留 `handoffId` / intent / summary / child / parent 供未来扩展。
- 告知型 handoff 不唤醒主会话；内容会在下一次用户回合对模型可见。确实想立即开始一回合时，
  用卡片上的 **让主会话处理**。

当前架构见 [DESIGN.md](DESIGN.md)，变更历史见 [CHANGELOG.md](CHANGELOG.md)。

## 许可

MIT —— 见 [LICENSE](LICENSE)。
