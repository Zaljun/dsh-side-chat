# Changelog

## 2.5.2 — 2026-12-07

### 安全：路由增加会话归属校验（发布前加固）

`prompt` / `stop` / `set-editable` / `select-model` / `save` / `handoff` 此前只校验同源
（`requestRejection`），不校验 `childSessionId` 是否真是该 `parentSessionId` 的侧边对话。
任何同源脚本或持有登录 cookie 的本地进程都可以把主会话 id 当 child 传入：向主会话注入
一条 user 消息并唤醒它、取消它的回合、给它装上只读工具限制，把任意会话克隆成顶层会话
（`save`），或伪造一条归属不明的 handoff。

修复（`index.js`）：

- 新增 `requireSideChat` / `parentMatches` / `hasSideChatDescriptor`：要求 header
  `origin === 'subagent'`、`parentSession` 与请求一致、事件里带本插件的
  `subagent/descriptor`（`provider === 'side-discussion'`），否则 403
  `not-a-side-chat`；
- `ensureChildAgent` 在**恢复或施加只读限制之前**校验；冷恢复先读持久 header 再
  resume，持久日志不可读时 resume 后立即校验并在失败时 dispose，不再可能先把主会话
  限制住再报错；
- `save`、`handoff` 同样校验 child 归属；
- `create` 拒绝从另一个侧边对话再开侧边对话（409 `nested-side-chat`），顺带堵住
  委派深度绕过；
- `tools/smoke-routes.cjs` 增加 14 条归属断言（主会话 id / 错配父会话 / 合法 child /
  嵌套 create）；`tools/smoke-save.cjs`、`tools/smoke-handoff-queue.cjs` 的假 child
  补齐 header 与 descriptor，与真实日志一致。

### 修复：刷新或关闭页面不再保留编辑权限

编辑授权只存在于 Host 内存，但此前刷新页面后仍然有效。现在客户端在 `pagehide`
用 `keepalive` 请求撤销本次页面开启的授权（Host 删除 `editableChildren` 并重新
施加只读）；浏览器丢弃该请求时，重启 DSH 或重载插件仍会恢复只读。

### 修复：主会话运行中的「仅告知」handoff 静默丢失（G2 / D-2.5.1-5）

现象（隔离 e2e 连续复现）：主会话运行中从侧边对话发 inform，接口返回 200
`queued=true, woke=false`，当前回合也没有被打断，但回合结束后主会话**永远不出现**
handoff 卡片，等 60s 仍无；审计日志里只有一条 `ok:true`。

根因：插件在 `turn/end` 的 `session/event` 观察者里**同步**调用
`parent.session.append('user/message', …)`。宿主 `Session.commit()` 是在
`entry.appending = true` 期间同步派发该事件的，而 `Session.append()` 的
`publicationEntry()` 对重入 append 直接抛
`session append cannot reenter while another append is being published`；
异常被插件 catch 后只写了一条 `logger.warn`，消息就没了。空闲时的 inform 走的是
路由处理器里的直接 append（不在发布窗口内），所以 G1 一直正常。

修复（`index.js`）：

- 排队的 append 改为 `setImmediate` 逃出发布窗口后再执行，append 前重新判定
  `agentIsRunning`：若期间已开启新回合，则保留订阅、等下一个 `turn/end`，不会
  插进回合中间，也不会重复投递；
- append 失败做有限重试（3 次 × 60ms），仍失败则 `logger.warn` 并写一条
  `stage:'append', ok:false` 的审计记录，不再静默丢失；成功也写
  `stage:'append', ok:true`，便于核对「接口已收下」与「确实落库」；
- 插件卸载（`ctx.effect` cleanup）后不再补写任何排队 handoff。

### 修复：重复「继续处理」会重复唤醒主会话（G7 / D-2.5.1-6）

现象：主会话忙时对同一张 handoff 卡片连点两次「继续」，两次都返回 200
（第二次 `queued=true, woke=true`），主会话被入队/唤醒两次。

根因：`handoffContinue` 只扫描父会话日志里的 `handoffRef` 判断「是否已继续」，
而 `parent.followup()` 在回合进行中是把消息排进宿主 inbox 的，日志里还没有这条
`user/message`，因此第二次点击看不到第一次。

修复：

- Host 增加按 `parentSessionId + handoffId` 的在途 continue 记录：排队期间第二次
  继续返回 409 `already-active`；follow-up 落进日志后由日志扫描接管（同样 409），
  记录同时清理；followup 抛错时立即清理；另有 10 分钟兜底过期；
- client 把 `already-active` 当作「已继续」：卡片直接变为已完成，不再显示失败提示。

### 测试

- 新增 `tools/smoke-handoff-queue.cjs`（62 项）：假 parent 复刻宿主发布窗口语义
  （重入 append 抛错、观察者同步派发、followup 进 inbox），覆盖空闲直投、运行中
  turn/end 后投递、turn/end 后立即开新回合、宿主持续拒绝（重试+warn+审计）、两条
  排队保序、插件卸载后不补写、运行中/空闲重复 continue 409、非 inform 409、
  未知 handoff 404、inform 永不 followup；
- 变异校验（`.tmp/verify-regression.cjs`）：把 append 改回同步、把在途 continue
  守卫去掉，两处都能被该 smoke 抓到（2/2 detected）；
- 既有门禁全绿：smoke-client 80、smoke-save 37、smoke-routes 42、release-check 31。

版本升至 **2.5.2**。GUI 复测（G2 卡片出现、G7 第二次 409）见
`tests/RESULTS-2.5.2.md`。

## 2.5.1 — 2026-12-06

### 修复：侧边对话 tab 标题不跟随首问（B5）

现象（用户实测）：首问后右栏 tab 一直显示 `session-<uuid>`，不显示 `Side: <首问>`。

根因：host 的 `subagentchat` tab 在打开时把标题固化为 `projectionValues.subagent.label`，缺失时回退 child session id；该 label 只来自创建时的 descriptor，且 tab 从不读 session title。插件首问后的 `sessionTitle.rename` 只写 `session/title`，到不了 tab。

修复（只改 `client.js`）：
- 注册 `sidebar.right.pane.tab.title` 槽，key 为 host 的 `@deepseek-ai/dsh-client-ui-subagent`；
- 标题组件解析 `dsh-resource://subagentchat/session/<child>`，用 `useSyncExternalStore` 订阅 `ctx.sessions.list`，读 child 的实时 `title`；
- 无 title 时回退 tab 打开时的 `Side: New thread`，再回退 localize 的 `Side chat`。

不改 host、不改打开路径，也不注册自定义 body：`sidebar.chat.conversation` 子槽在 host 的 `sidebar.right.pane.tab` 下全局只能声明一次，插件重复声明会抛 `already declared`。

测试：`smoke-client` 80 项；隔离 e2e（child `session-6cbe19be…`）首问后标题从 `Side: New thread` 变为 `Side: B5 C-lite 首问测试`，正文正常、无 page error。注意该实现依赖 host 的 tab id 与 `subagentchat` 地址 scheme，DSH 升级改动时需同步。

### 修复：引用 chip 的蓝色字体串到用户输入的正文

现象（用户实测）：在引用 chip 后面继续输入时，新文字变成蓝色；更糟的是光标能进入
chip，键入内容会成为 chip 的子节点。

根因：`createQuoteChip` 生成的 chip 没有 `contenteditable="false"`，contenteditable
父级里的普通 inline 元素可以被光标进入，随后键入的文字继承 `.sd-sidechat-quote`
的蓝色。

修复（只改 `client.js`）：

- chip 增加 `contenteditable="false"` 与 `spellcheck="false"`，成为原子行内对象
  （与宿主 `QuoteNode` 一致，不可在 chip 内编辑、边界 Backspace 整块删除）；
- 新增 `quoteChipOf(node)`；`selectionchange` 不再保存落在 chip 内的 Range；
- `insertChipAtCaret` 遇到落在 chip 内的 Range 时，把插入点移到该 chip 之后；
- Backspace 时若光标确实在 chip 内，整块删除该 chip。

已经打进 chip 的旧蓝字不会自动迁出（它们不在 segments 的正文段里）；刷新后按
草稿重建，chip 只含引用文本；若输入框里仍有异常彩色 chip，删掉重引一次即可。

测试：`node --check`；smoke-client 78 项（新增 2 条原子性/选区守卫断言）；smoke-save、
smoke-routes、release-check 全绿；待用户刷新后复测 L7。

### 修复：空线程保存会生成空顶层会话（F4）

现象（用户实测）：新建空侧边对话直接点 Save，会生成一个空的顶层会话。

根因：`save` 只检查 `events.length > 0`；新建 child 的日志里本来就有 session
header / seed 标记等事件，`buildSeed` 因此返回非空 seed，`agents.create` 成功。

修复：

- Host 新增 `hasConversation(events)`：只统计最后一次 `session/end-seed` 标记之后、
  child 自己的 `user/message` / `assistant/message`；继承来的父会话历史不算，
  没有自己的消息就返回 409 `child-empty`；
- client 把响应里的 `error.code` 带到异常上，`child-empty` 显示「没有可保存的历史」；
- `tools/smoke-save.cjs` 新增 header-only 与 inherited-only 用例，以及「seed 之后
  有自己的消息仍可保存」的正向用例（37 项）。

版本升至 **2.5.1**。

## 2.5.0 — 2026-12-06

### 改进：引用改为行内编辑器（与宿主 `QuotePreview` 同构）

用户反馈 2.4.1 的引用卡片仍固定在输入区顶部、每条引用独占一行，无法和正文融在
一起；要求 side chat 的引用体验与原生 DSH 一致。2.5.0 按方案 A 把 composer 换成
**contenteditable 行内编辑器**：

- 引用变成插在 caret 处的 inline chip：`span[data-sd-quote][contenteditable=false]`
  + `span.sd-sidechat-quote-source`，可以和正文交错、多个引用并存；chip 内不可
  编辑，Backspace 在 chip 边界整块删除；
- chip 视觉与宿主 `QuotePreview` 同构：`“` 图标、`--dsw-alias-state-business-primary`
  蓝字、单行省略、hover 显示 `×`；16px 圆形按钮，`@media (hover:none)` 下常显；
- 草稿改为 segments 持久化（`{v:2,segments}`，仍写同一草稿键），旧纯文本自动
  迁移；300ms 防抖与 `pagehide` flush 保持不变；
- 发送时按宿主 `serializeDraftPrompt` 的规则序列化：首尾文本 trim、quote 之间
  `\n\n`、每个 quote 逐行 `> `、相邻 quote 不合并；
- 上限不变（8 条 / 单条 8,000 字符），新增总量 `MAX_QUOTE_TOTAL_CHARS`；
- 宿主「引用文本」按钮、主会话行为完全不变；`inputActions.insertQuote` 仍是
  挂载期替换、卸载恢复。

### 修复：主会话运行中入口消失

用户反馈主会话正在运行时找不到 side chat 入口。入口此前只有两种形态：最新一条
已完成 assistant 回复的动作行（`latest === messageId`），或空白会话的 composer
dock 兜底（`latest === undefined`）；流式回合中最新节点还不是已完成回复，动作行
也不渲染，两个条件同时落空。

- `createEntry` 增加 `useSession((state) => state.running)`：主会话运行中把入口
  放回 `conversation.composer.dock`，并隐藏动作行入口；运行结束、最新回复落定后
  恢复动作行入口；
- 任意时刻恰好一个入口，空白会话与运行中都不会出现两个按钮。

测试：`node --check` 17 文件；smoke-client 增加 5 条静态断言与 9 条 `__test`
序列化行为断言；smoke-save、smoke-routes、release-check 全绿；待用户 unlag
刷新后实测 L7（行内引用）与 L8（运行中入口）。

版本升至 **2.5.0**。

## 2.4.1 — 2026-12-06

### 改进：引用以原生样式的行内 chip 显示在输入区

用户反馈：框选 →「引用文本」→ 发送已经可用，发送后在历史里引用部分渲染成蓝字；
希望在 side chat 的输入框里也和左侧主会话一样，直接看到蓝字引用（原生是 `“` 字形
+ 蓝色文字的单行行内节点）。

改动（只改 `client.js` 与 locale）：

- 引用不再插入 `> ` 纯文本：`inputActions.insertQuote` 的接管改为把选区追加到
  composer 的引用列表；textarea 仍是普通文本编辑区域；
- 输入区顶部渲染引用 chip：`“` 字形 + `--dsw-static-deepseek-400`（#7aaaff）
  蓝色正文 + 单行省略 + hover 显示 `×`，背景透明，视觉与宿主 `QuotePreview`
  对齐。宿主把 quote 作为 inline Lexical 节点放在 caret 处，textarea 无法内嵌
  富文本，所以 chip 固定在输入区顶部（与原生唯一可见差异）；
- 引用项按 child 暂存在内存（切 tab 保留、刷新丢失，与附件一致），上限
  `MAX_QUOTES = 8`、单条 `MAX_QUOTE_CHARS = 8000`；
- 发送时把每一项按行序列化为 `> ` markdown 块并拼在正文之前，宿主仍按
  `conversation.user.text.node` 的 quote 规则渲染成原生蓝色引用块；
- 输入区容器改为 `.sd-sidechat-input-wrap`（边框/底色/焦点环从 textarea 上移），
  textarea 变为无边框透明底，占位符在只有引用时隐藏；
- locale 增加 `composer.removeQuote`（zh「移除引用」/ en「Remove quote」）。

测试：`node --check client.js`、smoke-client（新增 3 条引用静态断言）、
smoke-save、smoke-routes、release-check 全绿；待用户刷新后实测 L7。

版本升至 **2.4.1**。

## 2.4.0 — 2026-12-06

### 新增：框选引用进 composer

用户需求：在 side chat 里用鼠标框选消息文字，把选区引用到 side chat 的输入框；
交互逻辑与 DSH 自带的「引用文本」保持一致。

现状：宿主 `message-quotes` 插件已经在 Chat 上注册选择交互与「引用文本」浮层，
side chat 的 child 是 `mode: "continuable"` 的 subagent，因此按钮会正常出现；
但按钮调用的是本 Session 的 `inputActions.insertQuote(text)`，它写入宿主的
Lexical draft，而 side chat 的 composer 是自定义 textarea，从未挂载那个 draft，
所以点击没有可见效果。

修复（只改 `client.js`）：

- composer 接收 `inputActions`，在挂载期间临时替换本 Session 的
  `inputActions.insertQuote`：把选区文本按行加 `> ` 前缀，插入 textarea 当前
  caret（未聚焦时追加到末尾），走 `changeText` 持久化草稿；返回 true，让宿主
  按钮继续执行 `clearSelection()` / `dismiss()`；卸载时恢复原方法；
- patch 按 Session 隔离（每个 input shell 拥有自己的 actions），不影响主会话
  或其他 side chat tab；
- 发送后宿主 `conversation.user.text.node` 的 quote 规则把 `> ` 行渲染为引用
  块，消息形态与原生引用一致；`busy` / `fileBusy` 返回 false，保留选区；
- 空选区/纯空白不插入。

测试：`node --check client.js` 通过；待用户实测 L7（选中 → 引用文本 → 草稿出现
引用块 → 发送后消息显示引用）。

版本升至 **2.4.0**。

## 2.3.5 — 2026-12-06

### 新增：composer 草稿按 child 保留

用户报告：在 side chat 输入框打字后切到别的 side 页面，再切回来文字被清空。

根因：侧边对话 tab 类型注册为 `keepMounted: false`，切 tab 时整个 composer
被卸载，重新挂载时 `useState('')` 回到空串。文字只存在于组件 state，没有任何
按线程的暂存。

修复：只改 `client.js`，不改 Host 路由、不改 locale：

- 文字草稿按 child 写入 `localStorage` 的
  `dsh.side-discussion.v1.drafts`，键为 `chat:<childSessionId>`；切 tab 与整页
  刷新都恢复，发送成功才删除，发送失败保留；
- 附件只在内存按 child 暂存（切 tab 保留、刷新丢失），与 DSH 自己的 composer
  一致；stash 上限 20 条，发送成功即清除；
- 写盘 300ms debounce，卸载与 `pagehide` 时 flush；每次写入先 delete 再 set，
  保证 50 条上限按“最久未写”淘汰；单条上限 256K 字符、总量 1M 字符，配额
  失败时丢最旧一半重试，内存副本仍可跨 tab 使用；
- 新 side chat 使用新的 `chat:<child>` 键，不会继承旧线程的草稿。

测试：`node --check index.js/client.js` 通过；`tools/smoke-client.cjs` 全绿；
`smoke-save`、`smoke-routes`、`release-check` 全绿。用户 2026-12-06 实测 L6
通过（切 tab 恢复、刷新文本保留、发送后清空、新 side chat 不继承；附件刷新
丢失符合设计），记录见 [tests/RESULTS-2.3.5.md](tests/RESULTS-2.3.5.md)。

版本升至 **2.3.5**。

## 2.3.4 — 2026-12-02

### 变更：只读白名单补入 `validate_dsh_ui` / `render_ui`

侧边对话此前会把这两个工具当作写入工具拦下（它们与 `pwsh`、`edit` 一样不在
`READ_ONLY_TOOLS` 里），导致子会话无法在回答里输出 dsh-ui 围栏或工具行卡片。
两者只校验 GenUI 规格或渲染进当前 side chat，不写工作区、不碰其他会话，属于
回答输出面，现补入白名单。README / DESIGN 的 allowlist 说明同步。

### 新增：侧边对话面板任意位置接受文件拖放

监听挂在侧边对话自己的根节点（`[data-sidebar-chat]`，回退到
`[data-sidebar-right-panel]`）上，以 capture 方式处理
`dragenter/dragover/dragleave/drop`，拖到对话区或输入框都能收下附件：
拖入时 composer 高亮并显示「松开以添加附件」，松开后复用既有 `addFiles`
路径（同样受 8 个上限约束）。`dragleave` 按 `relatedTarget` 判断是否真的
离开（进入子元素不闪）；`busy` / `fileBusy` 时忽略拖拽。监听按 tab 隔离，
主会话的拖拽不受影响。

### 调整：工具行控件统一为 24px / 6px / 11px + hover / focus-visible

- 只读徽标：22px / 999px / 10px → 24px / 6px / 11px，补 hover（layer-2 底 +
  primary 字色）、`:focus-visible`、disabled .55；
- 模型 / 强度 select：22px / 5px / 10px → 24px / 6px / 11px，补 hover 边框、
  `:focus-visible`、disabled .55；保留 layer-2 底色（不与 option 列表打架）；
- 历史 / 保存按钮此前已是该尺寸，整条 tools 行现在一致。

### 修复：暗色主题下发送键 / 主按钮字色

`.sd-sidechat-send` 与 `.sd-button-primary` 此前用 `--dsw-alias-brand-primary`
当底色——该 token 是「品牌墨色」，暗色主题下为近白色，字色又写死 `#fff`，
于是白字白底。第一次修复尝试的 `--dsw-alias-label-on-brand` 并不存在，回退仍
是 `#fff`。现改用宿主成对的 `--dsw-alias-button-primary-fill` +
`--dsw-alias-label-primary-foreground`，与 DSH 自己的主按钮完全一致：
暗色为白底黑字，亮色为黑底白字。

验证（用户实测，2026-12-02）：发送键在两种主题下均可读；拖拽只在侧边对话内
生效、主会话不受影响；只读 / 历史 / 保存 / 模型 / 思考强度整行风格统一；
白名单与三个 smoke 均通过。

版本升至 **2.3.4**。

## 2.3.3 — 2026-12-01

### 修复：side chat 有持久历史却保存失败（no readable history）

用户报告：side chat 有完整对话历史，但点保存返回 409
`the side discussion has no readable history to save`。

根因：`save` 只认 live child 与 Host 内存镜像 `childSnapshots`；页面刷新或
DSH 重启后两者都没有，而子会话日志其实仍在
`~/.dsh/sessions/<workspace>/session-<id>/session.v4.jsonl.zstd`。插件从未
读取这份持久日志，于是把“可读的历史”误判成“没有历史”。

修复：

- 新增 `readStoredChild(childId)`：live child 与内存镜像都缺失时，用
  `sessionPersistence.open(childId, 'read')` 打开只读句柄，同时取
  `handle.header` 与完整 events；读取失败只 warn；
- `save` 的 409 分支先走持久日志，仍无日志才保持原 `child-unavailable`；
- 不恢复/不写子 Agent，不改变子会话，保存后的顶层会话语义与之前一致。

测试：

- 新增 `tools/smoke-save.cjs`：冷 child + 持久日志保存、live 优先、缺失日志
  409、空日志 409、warn 行为；
- `tools/smoke-client.cjs` 全绿。

版本升至 **2.3.3**。

## 2.3.2 — 2026-11-27

### 修复：side chat 继承历史里的 handoff 卡片消失后仍露出正文

2.3.1 让 side chat 不再渲染可交互的 handoff 卡片，但卡片返回 null 后，原始的
handoff user 消息仍作为继承历史显示，长正文又露出来了，看起来像本地用户输入。

修复：

- 异 session（`handoffParent !== sessionId`）不再返回 null，而是渲染一个隐藏的
  marker，并给所在 Chat user 行加 `data-sd-handoff-foreign`；
- CSS 隐藏该整行：卡片、正文、按钮都不出现；
- 主会话的卡片逻辑不变：卡片 + 正文默认隐藏 + 显示/隐藏正文；
- 继承的 handoff 只留在模型上下文/durable log 中，不冒充 side chat 的本地输入。

版本升至 **2.3.2**。

## 2.3.1 — 2026-11-27

### 修复：handoff 卡片泄漏到继承历史的 side chat

用户打开一个 side chat 时，看到主会话之前那条 handoff 的卡片。数据没坏，但
这是错误的归属：side chat 的 seed 继承了主会话的 user/message，其中带有
`handoffId` / `handoffSource` / `handoffParent`，而 card 组件只检查了
`handoffId` + `handoffSource`，没有检查当前 session 是否就是 handoffParent。

这会导致：卡片上的 `parentSessionId` 变成 side chat；「让主会话继续处理」
可能写进 side chat；「打开侧边对话」指向错误上下文。

修复：

- `SideDiscussionHandoffCard` 现在要求
  `source.handoffParent === sessionId`；
- 只有主会话（handoff 的 parent）渲染交互卡片和按钮；
- 在 side chat 的继承历史里，卡片返回 null，只保留普通继承消息，不再出现
  「继续 / 打开」按钮；
- Host 数据和 handoff 语义不变，只改客户端归属判断。

版本升至 **2.3.1**。

## 2.3.0 — 2026-11-27

### 优化：side chat 模型选择支持思考强度

此前 sidechat composer 只能切换 provider/model，无法选择 reasoning effort；
自定义 composer 现在补齐：

- 模型下拉旁新增「思考强度」下拉；
- 选项来自 catalog 的 `model.reasoning.efforts`，默认取
  `model.reasoning.defaultEffort`；
- 切换模型时自动带上该模型的默认 effort；
- 单独切换 effort 时调用 `/select-model` 的 `reasoningEffort`；
- `/models` 返回当前 selection（含 reasoningEffort），UI 会显示实际值；
- 没有 reasoning 信息的模型不显示 effort 下拉。

验证：当前 catalog 中 `deepseek-official/deepseek-flash` 提供
`off/low/high/max`，默认 `high`；Host 通过 `/select-model` 选中
`deepseek-official/deepseek-flash` + `high` 后，`agent.model.current()`
返回相同的 provider/model/reasoningEffort。用户已在 sidechat UI 实测模型 +
思考强度下拉可用。

版本升至 **2.3.0**。

## 2.2.2 — 2026-11-27

### 优化：handoff 卡片出现后，不再把正文显示成用户输入

2.2.1 把 handoff source 改为 user 后，卡片正常出现，但同一行的原始 user 气泡
也显示了完整 handoff 正文，看起来像用户手动输入了一大段内容。

调整：

- 卡片挂载后标记它所在的 Chat user 行；
- 默认隐藏该行的原始 user content stack / `data-message-bubble` / action row；
- 卡片新增「显示正文 / 隐藏正文」按钮，用户仍可展开查看完整 handoff 正文；
- 卡片本身照常显示 summary、intent、继续/打开按钮；
- 旧的 `plugin:*` context handoff 没有卡片，也不受影响。

用户验证（2026-11-27）：

- 主会话只显示 handoff 卡片，长正文不再显示成用户输入；
- 「显示正文 / 隐藏正文」切换正常；
- 「打开侧边对话」正常；
- inform 没有自动唤醒主会话；continue 卡片按钮可以唤醒；
- 旧 `plugin:*` context handoff 仍保持原生 context row。

版本升至 **2.2.2**。

## 2.2.1 — 2026-11-27

### 修复：handoff inform 卡片没有渲染

用户截图显示主会话只有 Chat 原生的「上下文注入
`plugin:dsh-side-discussion`」折叠块，没有我们的 handoff card，也没有
「让主会话继续处理 / 打开侧边对话」按钮。B（inform 落库、不唤醒）通过，D
（卡片）是真实缺口。

根因：Chat 只对 **user/steering** 节点提供
`conversation.chat.user.before` 槽位；`plugin:*` source 的 handoff 被投影为
**context injection** 节点，该节点没有可供插件使用的装饰槽位，selector 再改
也进不了 user 分支。

修复：

- handoff 消息的 durable source 改为 `kind: 'user'`，保留
  `handoffSource: 'plugin:dsh-side-discussion'` 和原有的
  handoffId/intent/summary/child/parent/confirmedBy/requiresReply 字段；
- 这样 Chat 把它渲染为普通 user 消息，`conversation.chat.user.before` 生效，
  卡片显示在消息上方；
- 卡片 selector 改为匹配 `owner.kind === 'user'` + `handoffId` +
  `handoffSource` 标记；
- `handoff-continue` 按 handoffId/handoffRef 查找消息，不再依赖 source kind。

验证：自动测试 inform
`handoff-74b1b187-41f6-4317-9ef5-35605a91a951` 返回
`queued: true, woke: false`，消息以 user source 写入当前主会话。

注意：**修复前已存在的** handoff 消息（包括截图里的
`handoff-24505f77`）仍是旧 `plugin:*` context source，不会自动变成卡片；新建
的 inform/continue 才会走 user source + 卡片。新消息会同时显示 user 气泡和
卡片，原生「上下文注入」块不再出现。

版本升至 **2.2.1**。

## 2.2.0 — 2026-11-27

### 自定义 composer 支持附件

Plan B 的自定义 composer 之前只有文本；2.2.0 增加了附件：

- composer 左侧新增回形针按钮和多选文件输入；
- 选择后显示附件 chip，可逐个移除；
- 图片与普通文件都支持：
  - 图片走 `ctx.attachments.admitPromptContent()` 的编码图片准入；
  - 普通文件走 `ctx.attachments.admitEncodedFile()`，模型收到只读路径；
- `/prompt` 在文本为空但有附件时也接受；
- 首句标题在纯附件时使用 `Side: Image`；
- request body 上限从 2 MiB 提高到 16 MiB，给 base64 图片留空间。

验证：真实 child 收到 `attach-probe.txt`（内容 `ATTACHMENT_OK`），回答
`ATTACHMENT_RECEIVED`；附件准入与 prompt 消息链路正常。

用户实测（真实 PDF，7,984,248 bytes）：

- 在 side chat 附件中选择 `AIGC AI生成内容产业展望报告 -量子位.pdf`；
- PDF 以 **file block + 只读路径** 进入 child 的模型上下文，附件准入、消息
  投递、只读存储链路正常，side chat 正常回复；
- 该 side chat 是只读会话，尝试修改插件文件被 Host guard 拒绝（符合预期），
  sidechat 没有产生代码改动。

技能选择决定（2.2 范围外）：

- 自定义 composer 不实现 `/` 技能选择器；
- 原因：child 是 subagent-origin 会话，技能 catalog 经常为空；`skill` 工具
  仍在 `READ_ONLY_TOOLS` allowlist 中，模型仍可在需要时调用；重做标准
  composer 的 trigger/菜单管线收益低；
- 如果未来 child 的 skill catalog 稳定非空，再作为 3.x 增强。

图片理解仍需要支持多模态的 child 模型实测；当前只验证了图片附件准入和
文件附件链路。

限制：通用文件只给模型只读路径，模型需要自己读取。技能选择仍未进入自定义
composer（2.2 决定范围外）。

版本升至 **2.2.0**。

## 2.1.0 — 2026-11-27

### 新线程体验：直接进入同一套 side chat UI

用户反馈：新开启的 side chat 是一个独立的 launcher 表单，和历史线程使用时的
聊天界面相差太大；希望对话框置底，只读/历史/保存/模型等按钮在新开时就可见。

调整：

- 入口按钮不再打开 launcher 表单，而是**立即创建一个空 Plan B 线程**并打开
  正常的子会话聊天 tab；
- 空线程的界面就是正式使用时的界面：历史折叠生效（继承历史默认隐藏），
  composer 置底，只读徽标、历史、保存、模型下拉从一打开就渲染；
- 第一次发送时，Host 用问题首行把线程标题从 `Side: New thread` 改为
  `Side: <问题>`；
- Sidebar guide 打开的 launcher 页面改为自动创建空线程并替换自身；失败时
  显示错误和重试；
- 空线程没有自己的回合时，`firstOwnTurn` 仍然是种子边界后的下一回合，历史
  折叠会隐藏全部继承回合。

验证：空线程自检得到 `firstOwnTurn=20`、初始标题 `Side: New thread`；
第一句后标题变为 `Side: Reply with exactly FIRST_PROMPT_OK...`，回答
`FIRST_PROMPT_OK`；子会话保持隐藏。

版本升至 **2.1.0**。

## 2.0.2 — 2026-11-27

### 修复：DSH 重启后旧 side chat 无法对话

用户重启 DSH 后，原先打开的 side chat 发送消息时底部红字
`操作失败，请稍后重试。`。

根因：`ensureChildAgent` 冷恢复只调用
`sessionController.resolveAgent(childId)`。这条路径不能可靠恢复一个隐藏的
`origin: subagent` child；插件重启后 `agents.get(childId)` 为空，于是
`/prompt` 返回 `child-unavailable`，客户端只显示通用错误。

修复：

- `ensureChildAgent(childId, parentSessionId)` 优先使用
  `agents.resume({ resumeSessionId: childId, setup })`，setup 挂载父会话的
  preset，然后重新 apply 只读 guard、登记 handle、capture 镜像；
- `prompt` / `select-model` / `set-editable` / `stop` 的客户端调用都带上
  `parentSessionId`，Host 用它解析父 preset 后 resume；
- 保留 `sessionController.resolveAgent` 作为兜底，并在失败信息中附带具体原因。
- 验证：创建 child → dispose（模拟冷会话）→ `ensureChildAgent` 冷恢复 →
  follow-up，得到 `RESUME_OK`（child `session-280bf8e8-...`）。

版本升至 **2.0.2**。

## 2.0.1 — 2026-11-27

### 修复：只读态下 `read` 被误隐藏、徽标状态回退

用户实测发现两个问题：

1. 切换到「可编辑」并编辑一次后，徽标自动回到「只读」；
2. 之后在只读态下，side chat 的 `read` 和 `pwsh` 被 Host 拒绝。

#### 根因

- **徽标视觉回退**：徽标的可编辑状态是客户端本地 `useState`；composer 在每轮
  回答后可能重新挂载，初值又变回只读。Host 实际状态没有改变，但 UI 说谎。
- **编辑权限回退**：`editableChildren` / `childRestrictions` 只存在 Host 内存；
  开发期间多次重载插件会真正恢复默认只读。这是设计内的安全默认，不是自动关闭。
- **只读态 `read` 被拒**：`applyReadOnlyTools` 用不带 scope 的
  `tools.get(name)` 计算 allowlist。这个调用只看 global view，可能漏掉 child
  scoped 的 `read`，最终 `restrict({ allow: [] })` 把 `read` 一起隐藏；`pwsh`
  被拒绝则是 P0 的预期行为。

#### 修复

- `index.js`：
  - 新增 `POST /side-discussion/api/permissions`，返回当前 child 的
    `editable`；徽标挂载时从 Host 同步。
  - `applyReadOnlyTools` 改用 `tools.definitions(agent)` 读取 child 自己的
    visible view；过滤 `READ_ONLY_TOOLS`。如果无法得到非空 allowlist，则
    **不** 安装空 allow mask，仍用 guard 强制只读，避免把 `read` 隐藏。
  - 只读拒绝写入 `%TEMP%\dsh-side-discussion-guard.log`
    （time/label/name/agent），便于定位 allowlist 不匹配。
- `client.js`：
  - 只读徽标挂载时调用 `/permissions`，以 Host 状态为准；修掉 composer
    重挂载后的视觉回退。
- 验证：真实只读 child 成功 `read` 工作区 `package.json` 并回答
  `@local/dsh-side-discussion` / `2.0.0`（测试时版本）；guard 日志为空。
- 决策：编辑权限**不跨插件重载/DSH 重启持久化**，默认回到只读；这是安全边界。
  徽标现在会如实显示 Host 状态，不再出现“Host 可编辑但 UI 显示只读”。

版本升至 **2.0.1**。

## 2.0.0 — 2026-11-27

### 主题：从 managed subagent 运行时迁移到独立的隐藏 Session 运行时

这是 PLG-SideChat 的一次运行时级重写。用户可见的入口、历史继承、保存、
回传和只读边界保留，但线程的生命周期不再交给 DSH 的 subagent manager。

### 遇到的问题

#### 1. 侧边对话的“不自动回传”只在首轮成立

1.x 使用 `ctx.subagents.startActivation({ delivery: "caller" })` 创建
continuable 子会话。首轮确实不回传主会话；但用户在隐藏线程里继续输入时，
内置 subagent composer 走的是 `subagents/prompt`，其默认 parent delivery
会在 child 结束时把 `subagent-settled` 通知写入主会话并唤醒主会话。

实际证据（主会话 `session-d3e75058-2efc-4035-9ae3-7a41c7fb4f91`）：

- child `b5de9ec7-757b-4180-bb14-5f6b3c51f137`；
- 用户输入 `实际上，你有完成优化吗`（17:03:48 UTC / 01:03:48 Shanghai），
  随后输入 `折叠我觉得也ok，我要如何测试你的只读p0`（17:05:39）；
- child 没有 tool call，也没有 `/handoff` 请求；
- 主会话在 17:06:09 出现 `user/message`，source 为
  `subagent-settled`，sender 就是这个 child。

也就是说，只读 guard 和 `/handoff` 确认门都拦不住这条投递路径。把这条
路径继续补丁化并不可靠，因为它属于“用 subagent manager 管理一个长期对话”
这个错误原语。

#### 2. managed activation 的生命周期与“保存/继续”冲突

托管激活可能被回收；child 冷恢复、后续 prompt、保存、handoff 都需要和
manager 的 catalog/activation 对齐。`save` 曾经因为 child 不可用而失败，
后来通过 host mirror 修复，但这仍是在和错误的所有权模型搏斗。

#### 3. 自定义运行时第一次接上后的历史加载错误

Plan B 第一版把 `subagent/descriptor` 放进了 child 的 seed 前缀。历史 API
的 `validateAddress` 要求 descriptor 的 seq **不早于** `inheritedEventCount`：

- 错误：`subagent descriptor is unavailable`（`subagent/catalog-diagnostic`）。
- 修复：seed 只包含父历史；`agents.create` 之后再向 child 自己的 session
  append descriptor。自检结果：inherited marker seq 5179，descriptor seq
  5180，边界合法。

#### 4. Better Sidebar 把 side chat 当成新子代理，自动弹任务页

Better Sidebar 从 client session list 检测新的 subagent-origin child；它的
`isSideThreadSummary` 只忽略 `displayTitle` 以 `Side: ` 开头的线程。我们的
child 起初没有该前缀，因此每次开启 side chat 都会触发它的任务页。

修复：

- child 的 durable title 和 descriptor label 统一为
  `Side: <问题首行>`；Better Sidebar 会把它当 side thread 过滤。
- 启动后 20 秒内新出现的 Better Sidebar 任务 tab 作为兜底关闭。
- 该前缀只是兼容元数据，不构成对 Better Sidebar 的运行时依赖；没有安装它时
  只是一个可读标题。

#### 5. 入口位置与继承历史的体验问题

入口最终放在最新 assistant 动作行、分支控件左侧（`order: 30`）；继承历史
默认折叠；首轮问题必须写入 child 的对话，而不是只作为 seed。

### 新版本的思路：Plan B — 自己拥有线程

核心决定：**不要再把长期侧边对话建模为受管理的 subagent。**

- child 用 `agents.create` 创建普通隐藏 Session/Agent：
  `origin: "subagent"` + `parentSession`，用于工作区隐藏与归属；
- Host 自己拥有 `create`、`prompt`、`stop`、`save`，直接调用
  `agent.followup` / `agent.cancel` / `agents.create`；
- 不经过 `subagents` 服务，因此没有 activation、没有 manager settlement、
  没有 `subagent-settled` 回传；
- client 用自定义 composer 接管 `conversation.composer`，不再使用内置
  subagent composer；
- 用 child 自己的 read-only guard + Host 根 guard 维持默认只读；
- 用 child 自己的 descriptor（在 inherited 之后）让通用历史 API 能识别它；
- 用 `Side: ` 标题与 Better Sidebar 共存，但不依赖它。

### 2.0.0 的改动

- Host：
  - `POST /side-discussion/api/create`：创建隐藏 child，seed 父历史，
    descriptor 在 inherited 之后 append；
  - `POST /side-discussion/api/prompt`：Host 直接 `agent.followup`；
  - `POST /side-discussion/api/stop`：Host 直接 `agent.cancel`；
  - `POST /side-discussion/api/save`：保存为顶层会话；
  - `GET /side-discussion/api/models`、`POST .../select-model`：模型目录与切换；
  - `POST .../set-editable`：默认只读下的显式编辑权限 opt-in（需要
    `confirmed: true`）；
  - P0 只读 guard 保留，并支持按 child 临时关闭/恢复。
- Client：
  - 新线程使用自定义 composer：发送、停止、保存、只读/可编辑徽标、
    历史折叠、模型下拉；
  - 只读徽标从静态标签变为可点击切换；开启编辑需要原生确认框；
  - Better Sidebar 任务 tab 关闭兜底；
  - 旧的 managed 线程路径保留，仅用于旧线程兼容。
- 文档：DESIGN/PLAN/README 更新；新增本 CHANGELOG。

### 验证

Host 自检（临时脚本，验证后移除）：

- child `session-07f1f1ea-977f-42ba-8654-5ebc92563804`；
- inherited marker seq 5179；descriptor seq 5180；mode `continuable`；
  provider `side-discussion`；
- title `Side: Reply with exactly PLANB_OK ...`；
- child 回答 `PLANB_OK`；
- 父会话新增 `subagent-settled` 通知数 **0**。

编辑权限 Host 自检（真实 child + write 工具，临时脚本，验证后移除）：

- 默认只读：写探针文件**未创建**（readOnlyFile=false）；
- 通过 `/set-editable` 开启后：child 成功写入
  `sidechat-toggle-probe.txt`，内容 `TOGGLE_WRITE_OK`（editableFile=true）；
- 再次关闭后：第二个探针文件**未创建**（disabledFile=false）；
- 探针文件已清理。说明 Host 的 restrict/guard dispose 与 root guard
  `editableChildren` 分支有效。UI 徽标点击仍需一次用户实测。

用户实测（新 Plan B 线程）：

- 主会话 sidechat 入口位置正常；
- sidechat 历史可加载、可折叠；
- 问答无报错；
- Better Sidebar 不再弹出任务页；
- sidechat UI 有只读徽标、保存、模型选项；
- 保存可以成功保存为顶层会话。

### 迁移与兼容

- 新线程使用 Plan B；旧 managed 线程仍走旧路径，继续对话时仍可能产生
  `subagent-settled`。
- 修复前创建的 Plan B child（descriptor 在 seed 前缀）不会自动修复；请关闭
  旧 tab，新开线程。
- 旧 managed 线程建议保存为顶层会话后继续，或不再继续。
- Better Sidebar 兼容是**可选**的：不安装也能运行；安装时通过 `Side: `
  标题避免自动任务页。

### 已知限制 / 下一步

- 附件（图片/文件）和技能选择尚未进入自定义 composer；当前是文本 + 模型。
- 只读/可编辑切换的 Host 路由已验证（只读拒绝写、开启后可写、关闭后拒绝）；
  只读徽标的客户端点击仍待一次实测。
- 旧 managed 线程的 settlement delivery 不在 Plan B 修复范围内。
- 自定义 composer 的模型目录展示依赖 Host 的 `sessionController.modelCatalog()`；
  某些部署没有目录时仅保留默认模型。
