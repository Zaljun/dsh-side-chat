# PLG-SideChat 插件设计文档

- 版本：2.6.0-dev（工作区；最后发布版 2.5.2）
- 日期：2026-12-10（2.6.0-dev；2.5.2 于 2026-12-07）
- 版本口径：`package.json` 仍为 2.5.2；本文件描述**工作区 2.6.0-dev** 的实现（S1/S2/S3/S4/S5/S6 未提交改动）。2.6.0 发布（S7）时统一升版；README/CHANGELOG/RELEASE/TEST-PLAN 中的 2.5.2 是已发布版本口径。
- 范围：当前实现（仓库 https://github.com/Zaljun/dsh-side-chat）
- 入口位置优化来源：分支会话 `session-d3e75058-2efc-4035-9ae3-7a41c7fb4f91`
- 相关文档：[README.md](README.md)、[PLAN-2.6.md](PLAN-2.6.md)

> 说明：§0 是 2.5.x 的运行时基线；2.6.0-dev 的新增集中在 §4.6 / §5.8 / §5.9（handoff v2）
> 与 S1/S2/S4/S5/S6 的兼容、识别、只读、回收、附件改动。

## 0. 运行时状态（2026-11-27，Plan B）

新开的侧边对话使用 **Plan B 自定义隐藏 Session 运行时**；用户已实测通过：

- 入口位置、历史加载/折叠、问答、保存、模型选项正常；
- Better Sidebar 不再自动弹任务页；
- 只读徽标默认只读，点击可显式开启编辑权限（Host 要求
  `confirmed: true`，默认只读边界仍由 guard 强制）。

实现要点：

- Host `create` 用 `agents.create` 创建普通 Session/Agent，header 为
  `origin: "subagent"` + `parentSession`（隐藏于工作区），seed 为父会话完整
  历史 + `subagent/descriptor`；
- Host 自己持有 `prompt` / `stop` / `save` / `models` / `select-model` /
  `set-editable` 路由，直接 `agent.followup` / `agent.cancel` /
  `agent.model.select`；**不经过 subagent manager**，因此续聊不会产生
  `subagent-settled` 通知，也不会触发 Better Sidebar 任务页；
- Client 用自定义 composer（`conversation.composer` chain takeover）发送到
  Host `/prompt`，包含发送、停止、保存、只读/可编辑、历史折叠、模型下拉；
  标准 subagent composer 不再用于新线程；
- child 的 `subagent/descriptor` 在 inherited 边界之后 append，通用历史 API
  可正常加载；
- child 的 durable title / descriptor label 以 `Side: ` 开头，Better Sidebar
  的 `isSideThreadSummary` 会过滤它；没有 Better Sidebar 时只是可读标题；
- 旧的 `start` / subagent provider / 标准 subagent composer 保留给**旧线程**
  兼容，旧线程仍有 parent delivery 问题。

Phase 2 进展：模型切换、显式编辑权限 opt-in、附件已完成；技能选择尚未进入
自定义 composer。相关历史章节中描述 managed activation 的部分，按“旧线程
路径”理解。

**2.1.0 新线程 UI**：入口不再打开独立的 launcher 表单，而是立即创建空
Plan B 线程并打开正式子会话聊天 tab；composer 置底，只读/历史/保存/模型
从新开就可见。第一次发送时 Host 用问题首行把标题从 `Side: New thread`
改为 `Side: <问题>`。Sidebar guide 的 launcher 页面自动创建并替换自身。
空线程的 `firstOwnTurn` 仍指向种子边界后的下一回合，所以继承历史默认折叠。

**2.2.0 附件**：自定义 composer 增加回形针 + 多选文件；图片走
`ctx.attachments.admitPromptContent()`，普通文件走
`ctx.attachments.admitEncodedFile()`；文本为空但有附件也可发送；首句标题在
纯附件时用 `Side: Image`。真实 child 附件自检通过（`ATTACHMENT_RECEIVED`）。
用户又用 7.98 MB 的真实 PDF 实测：文件以 file block + 只读路径进入 child，
side chat 正常回复；该只读会话尝试修改插件文件被 guard 拒绝，未产生代码改动。
图片理解仍取决于模型多模态能力。**技能选择决定为 2.2 范围外**：child 是
subagent-origin 会话，skill catalog 经常为空；`skill` 工具仍在 allowlist，
模型可从文本请求中调用；重做标准 composer 的 trigger 管线收益低。若未来
child catalog 稳定非空，再作为 3.x 增强。

## 1. 概述

PLG-SideChat 在主会话旁边开启一个隐藏的侧边对话。侧边对话从主会话的
**完整 durable 历史**开始，包含正在进行中的回合（冻结为 `interrupted`），
默认不进入普通工作区列表；它可以在用户主动保存后成为普通顶层会话。
**Plan B 新线程**的后续对话由 Host 自己驱动，不会自动回到主会话；只有用户
点击「回传到主会话」并在确认框中发送后，文本才会作为一条新消息进入主会话。
旧 managed-subagent 线程仍受其 settlement delivery 影响。

目标：

1. 完整继承主会话的模型可见历史，包括未结束的回合。
2. 侧边对话隐藏、可保存为顶层会话。
3. 侧边对话的回复只通过显式确认回传。
4. 与已安装的 `dsh-better-sidebar` 共存，不占用其 tab kind、资源或槽位。
5. 入口位于主会话输入框上方、分支控件附近，且不干扰普通对话输入框。

非目标：

- 不自动把侧边对话的回复写入主会话（Plan B 新线程；旧 managed 线程仍可能
  产生 settlement notice）。
- 不接管 Better Sidebar 的 `sidechat`、`files` 或 guide。
- Plan B 解决了托管激活被回收后不能继续的问题；旧线程仍需保存后继续。

## 2. 用户交互与入口设计

### 2.1 主入口：最新回复动作行

当前版本在分支会话中优化后的入口位置：

- 槽位：`conversation.chat.assistant-actions`
- 注册 id：`side-discussion-entry`，`order: 30`
- 可见条件：
  - 当前会话不是 subagent 子会话；
  - 当前动作行对应**当前已加载 Chat 窗口内最新的一条已完成 assistant 消息**；
  - 每条 assistant 回复都会渲染动作行，但只有当前窗口内最新一条会让该按钮出现。
- 视觉位置：随 Chat 的 assistant 动作行渲染，位于输入框上方、分支控件左侧；
  具体像素位置由 Chat 动作行的布局决定。
- 边界：`latestAssistantMessageId` 只扫描当前已加载的 Chat 窗口，用户滚动到很旧的
  历史时，最新回复可能不在窗口内，入口会暂时回到 dock 兜底形态。
- 运行中：主会话正在流式生成时动作行不可靠（最新节点还不是已完成回复），入口
  改由 `conversation.composer.dock` 承载；`running` 为真时动作行入口隐藏，
  运行结束后自动回到动作行，保证任意时刻恰好一个入口。
- 按钮形态：图标按钮，class 为 `sd-tool sd-tool-inline`，带 tooltip/label
  「侧边对话 / Side chat」。

这个设计解决了早期版本把按钮放在输入框内部（模型选择器旁）或会话头部的问题：
按钮现在属于对话内容末尾的动作行，不占据输入框内部空间，也不会与 Better
Sidebar 或其他输入框控件争位置。

### 2.2 空白会话与运行中兜底

如果主会话还没有任何已完成的 assistant 回复，或正在运行（流式回合中动作行入口
不可靠），动作行入口不会出现。此时：

- 槽位：`conversation.composer.dock`
- 注册 id：`side-discussion-entry`，`order: 2`
- 可见条件：当前没有最新 assistant 消息，或主会话正在运行；且不是 subagent 子会话。
- 形态：图标按钮，class `sd-tool`，与用量/时间 pills 同处 composer 的环境行。

### 2.3 侧边栏 launcher

- 页面类型 kind：`side-discussion`
- tab type id：`@j3s5i3/dsh-side-chat`
- 右栏 guide 入口：order 60，标题「侧边对话 / Side chat」
- launcher body 注册在 `sidebar.right.pane.tab`，key 为 tab type id。
- launcher 内包含：完整历史/可继续说明、运行中/空白提示、问题输入框、
  Enter/Shift+Enter 快捷键、开始按钮、错误提示。
- 成功后 launcher tab 被替换为内置 subagent chat tab，资源地址为：

```text
dsh-resource://subagentchat/session/<childSessionId>?parent=<parentSessionId>&mode=continuable
```

### 2.4 侧边对话子会话

子会话使用 DSH 自带的 `subagentchat` tab 渲染，不自定义对话视图：

- 继承历史的展示、工具过程、思考、附件等沿用标准 subagent 会话；
- 子会话输入框左侧增加：
  - `side-discussion-history`（order 29）：历史折叠/展开；
  - `side-discussion-save`（order 30）：保存为顶层会话。
- 已完成回复的 assistant 动作行增加：
  - `side-discussion-forward`（order 40）：回传到主会话。

## 3. 总体架构

```mermaid
flowchart LR
  U[User] --> E[Entry button]
  E --> L[Launcher tab]
  L -->|POST /start| H[Host plugin]
  H --> P[side-discussion provider]
  P -->|full seed + interrupted closers| S[Managed continuable sub-session]
  H -->|child id + firstOwnTurn| L
  L -->|replace launcher tab| C[shipped subagentchat tab]
  C -->|subagents/prompt| S
  C --> SV[Save button]
  C --> HV[History toggle]
  C --> FV[Forward action]
  SV -->|POST /save| H
  H -->|agents.create seeded session| T[Top-level saved session]
  FV -->|explicit dialog + queue prompt| M[Main session]
```

组成：

| 部分 | 位置 | 职责 |
| --- | --- | --- |
| Host 插件 | `index.js` | 注册 provider、start/save 路由、镜像子会话日志、计算 firstOwnTurn |
| Client 插件 | `client.js` | 入口、launcher、保存/历史/回传控件、Better Sidebar 任务 tab 清理 |
| 托管子会话 | DSH subagent manager | 隐藏、continuable 子会话；首轮后可能被回收 |
| 内置子会话 chat | `@deepseek-ai/dsh-client-ui-subagent` | 渲染标准会话和输入框 |
| 保存后的会话 | DSH session store | 普通顶层 seeded session |

## 4. Host 设计

### 4.1 服务依赖

`index.js` 导出：

```js
export const inject = ['subagents', 'webServer', 'connection', 'agents', 'sessions']
```

### 4.2 Provider 与 seed

Provider：`SideDiscussionProvider`

- `name = 'side-discussion'`
- `inheritsParentContext = true`
- `capabilities = { agentOptions: false, agentPreset: false, outputSchema: false, depthLimit: false }`
- `prepareContinuable(request)` 读取 `request.parent.session.snapshotEvents()`，
  用 `buildSeed` 生成完整 seed。

`buildSeed(events)`：

1. 原样保留主会话全部 durable 事件（从 seq 0 起连续）。
2. `openTurnClosers(events)` 检查尾部是否还有未闭合的回合：
   - 未完成的 tool call 补 `tool/result`，`isError: true`；
   - 已开始但结果不明的调用使用 `TOOL_OUTCOME_UNKNOWN`；
   - 未开始但被引用到的调用使用 `TOOL_NOT_STARTED`；
   - 文本提示模型不要盲目重试有副作用的操作；
   - 未闭合的 `step` 补 `step/end`；
   - 未闭合的 `turn` 补 `turn/end`，reason 为 `{ kind: 'interrupted' }`。
3. seed 与父日志连续，保证子会话可以正常装载。

### 4.3 启动路由

`POST /side-discussion/api/start`

请求：

```json
{ "parentSessionId": "session-...", "text": "第一个问题" }
```

流程：

1. 校验字段；`liveAgent(parentSessionId)` 依次尝试 `agents.get` 和
   `sessionController.resolveAgent`；主会话不 live 返回 409。
2. `ctx.subagents.startActivation({ provider: 'side-discussion', parent, label,
   prompt, delivery: 'caller', signal })`。
3. 记录 `controllers[childId] = controller`；子会话激活完成/失败时清理。
4. `captureChild(childId)` 进行日志镜像；计算 `firstOwnTurn`。
5. 返回：

```json
{ "ok": true, "childSessionId": "...", "parentSessionId": "...", "name": "agent-1", "firstOwnTurn": 5 }
```

错误映射：

- 主会话不 live：409 `parent-unavailable`；
- 激活失败：409 `start-failed`；
- 深度/容量/上限：manager 的错误消息透传，客户端映射为
  `launcher.depth` / `launcher.limit`。

### 4.4 子会话日志镜像

`captureChild(agent)`：

- 在内存 `childSnapshots` 中保存 `{ header, events }`；
- 初始快照为 `agent.session.snapshotEvents()`；
- 在子会话 `agent.ctx` 上监听 `session/event`，遇到
  `turn/end` 或 `assistant/message` 时重新快照；
- 监听器存入 `childListeners`，插件卸载时统一释放。

镜像的目的：托管激活在首轮结束后可能被回收，之后 `agents.get` 拿不到
子会话，但保存仍需要完整日志。镜像只存在 Host 内存，进程重启即丢失；因此
`save` 还有第二层回退：live child 与内存镜像都没有时，通过
`sessionPersistence.open(childId, 'read')` 读取持久 Session 日志与 header。
读句柄不恢复 Agent、不依赖父会话或 preset 可解析，也不改变子会话。

### 4.5 Save 路由

`POST /side-discussion/api/save`

请求：

```json
{ "childSessionId": "...", "parentSessionId": "..." }
```

流程：

1. 优先使用 live child 的 `session.snapshotEvents()`；否则使用内存镜像；
   两者都没有时，通过 `sessionPersistence.open(childSessionId, 'read')`
   读取持久日志，header 与 events 都取自该句柄；仍无日志返回 409
   `child-unavailable`。
2. 空日志返回 409 `child-empty`。
3. `buildSeed(events)` 得到平衡 seed。
4. 解析 `header.agentPreset`，准备 preset mount。
5. 读取 `agentDefaultModel.currentSelection()`，作为新会话默认 provider/model。
6. `agents.create({ sessionId, seed, inheritedEventCount: seed.length,
   meta: { cwd, isSeeded: true, agentPreset }, agentOptions, setup })`。
7. 根据父会话找到 workspace，`workspace.attachSession(sessionId)`；失败仅
   warn，不阻断保存（保存会话仍可落在 Ungrouped）。
8. `sessionTitle.rename(handle.agent.session, 'Side chat')`；失败仅 warn。
9. 返回 `{ ok: true, sessionId }`。

保存后的 header 关键字段：

```json
{
  "type": "session",
  "id": "session-...",
  "cwd": "D:\\DSH\\DSH_WorkSpaces\\<workspace>",
  "isSeeded": true,
  "delegationDepth": 0,
  "agentPreset": "standard"
}
```

没有 `parentSession`、没有 `origin`，因此是普通顶层会话，不是子会话。

### 4.6 Handoff 路由（v2）

`POST /side-discussion/api/handoff`

请求（v2）：

```json
{
  "v": 2,
  "childSessionId": "session-...",
  "parentSessionId": "session-...",
  "intent": "inform | continue | delegate | ask",
  "payload": {
    "context": "侧聊正文（第三方数据）",
    "question": "ask 必填",
    "task": "delegate 必填",
    "acceptance": ["delegate 至少一条"],
    "constraints": "可选，仅由用户输入"
  },
  "mainTask": "continue；送达原样使用，不重算",
  "summary": "卡片摘要（≤160，不进模型文本）",
  "dryRun": true,
  "confirmed": true
}
```

- `confirmed` 只在送达时必须为 `true`；预览禁止携带（旧 Host 会把预览当送达）。
- 旧客户端（无 `payload`）：`content` 当 `context`，`question` 当 `question`，响应 `legacy:true`；
  inform/continue 可用，ask 需带 question，delegate 因缺 task/acceptance 必然 400。
- **预览不回传 id**：id 在送达时生成；模型文本不含 id，预览/送达不依赖客户端可控值。
- 校验上限：context 200k、question/task/mainTask 20k、constraints 5k、acceptance ≤20 条/合计 20k；
  错误码见 `design/2.6/S3.md` §4。

预览（`dryRun:true`）是独立分支：

1. `parseHandoff` → `childSessionId` / `parentSessionId` 合法；
2. `childIdentity` + `requireSideChat` → 403 `not-a-side-chat`；**不调**
   `resolveParentAgent`/`touch`/`queueHandoff`/`followup`/append，也不冷恢复；
3. 仅 `intent==='continue'` 且请求未带 `mainTask` 时，从**存活的**父会话取
   `lastMainTask`；父不存活则空；
4. `renderHandoff` 返回 `{v:2,dryRun:true,text,mainTask,legacy}`；不写 session 日志，
   只写一条**元数据**审计（无 text/mainTask/正文）。

送达：

1. `resolveParentAgent`：优先 `agents.get`，不在线时冷恢复；409 `parent-unavailable`；
2. `childIdentity` + `requireSideChat` 证明归属；
3. 生成 `handoff-<uuid>`，`renderHandoff` 构造 `user/message`：
   - 头部只有 handoff/intent/From/可选 Ref/Constraints；
   - 正文放在固定围栏 `=== BEGIN/END SIDE-CHAT CONTEXT ===` 内；渲染前对 context
     的行首围栏/头部标记加 `\` 中和；
   - **summary 不进模型文本**（只写 source `handoffSummary`，卡片用）；
   - source：`kind:"user"`、`handoffSource`、`handoffV:2`、`handoffId`、
     `handoffIntent`、`handoffSummary`、`handoffChild`、`handoffParent`、
     `handoffConfirmedBy:"user"`、`handoffRequiresReply`；
4. `inform`：`queueHandoff`（空闲直接 append；运行中排队到 `turn/end` 后 append），
   响应 `woke:false`；
5. `continue`/`delegate`/`ask`：`parent.followup(message)`，响应 `{v:2,queued,woke:true}`。
6. `mainTask` 送达**原样使用**（包括空串），不重新派生；响应带 `v:2`、`handoffId`、
   `intent`、`queued`、`woke`、`legacy`。

`handoff-continue`（卡片上的「让主会话继续处理」）：

- 按 `handoffId` 找原消息；非 inform 或已有 `handoffRef` → 409 `already-active`；
- 在途 continue 沿用 `pendingContinues` 防重；
- 请求可带 `mainTask`（卡片把预览值带上，按键存在性判断，空串也算已给出）；
  未带时取 `lastMainTask`；
- 构造一条 `intent:'continue'` 的 v2 消息（`Ref: earlier handoff <id>`、mainTask），
  `followup` 唤醒；响应 `v:2`。

审计：路由对 `handoff`/`handoff-continue` 记录元数据（method、child/parent、合法 intent、
confirmed、dryRun、v、legacy、handoffId、queued/woke/错误码），**不记正文**；预览也审计。

> 2.5.2 的排队可靠性保持不变：queued inform 在 `turn/end` 观察者里只 `setImmediate`，逃出宿主
> 发布窗口后再重查 `agentIsRunning`，失败按 3 × 60ms 重试并写 `stage:'append'` 审计；
> `handoff-continue` 的在途去重仍由 `pendingContinues`（10 分钟 TTL）承担，重复请求
> 409 `already-active`。S3 只改载荷/渲染/预览，没有改这两条路径。

### 4.6.1 Transcript（S8 多轮选择器）

`POST /side-discussion/api/transcript`

```json
{ "childSessionId": "session-...", "parentSessionId": "session-..." }
```

- 只读：`childIdentity` + `requireSideChat`；不 `resolveParentAgent`、不 `touch`、不 append/followup、
  不冷恢复；作为 `methods` 的一项自动继承 S1 的四层栅栏；`sessionIdField` 限制 id。
- cut：live/stored 的 `inheritedEventCount`；缺失时退回最后一个
  `session/end-seed {inherited:true}` 的 `seq + 1`；仍缺失 **fail-closed**：
  `{ turns: [], cutKnown: false }`，绝不按 0 扫 seed。
- 只返回 `seq >= cut` 的**已闭合**轮（有 `turn/end`）；开放尾轮不返回并置 `openTurn:true`。
  每轮 user 文本来自 `source.kind==='user'`（排除 handoffSource/handoffId、runtime/steering、
  纯附件）；assistant 取该轮**最后一条** assistant 消息，若它无 text 就是空，不回退更早旁白。
- 尾部最多 100 轮 / 单字段 20k / 总 200k；`index` 是全局 own 序号（计数不受保留窗口限制），
  `turn` 是绝对 turn；`omittedTurns`/`truncatedFields` 供 UI 标记。
- 读取类路由不写审计；正文不落日志。
- 卡片摘要（S9）：客户端发 `类别 · 内容`；Host 空/旧客户端 fallback 按 intent 选
  `question/task/mainTask/context`，`summaryLine` 跳过 transcript 标签并取最后 Assistant
  （空则最后 User 块首行）；非空用户摘要原样取首行；continue 卡片用 mainTask 重算。
- 发送门禁（S10）：预览改为可选展示；发送直接 delivery，由 Host 校验；S3 H-08 的
  “必须逐字预览”改为“可选预览 + Host 校验 + ask/delegate 紧凑确认行”。

### 4.7 只读工具边界

P0：侧边对话默认只读。实现分三层，全部在 Host 侧，不依赖 prompt：

1. **预分配 childId + root guard**
   - `start` 在调用 `startActivation` 之前生成 childId，加入
     `readOnlyChildren`，并把 childId 传给 manager；
   - `ctx.tools.guard(...)` 在插件 apply 时注册为全局 guard；对每个 tool
     execution，如果 agent 是 side-chat child，则只允许
     `READ_ONLY_TOOLS`，其余返回 `{ reason: READ_ONLY_REASON }`；
   - 因为 childId 在启动前已登记，第一回合的 tool execution 也受保护。

2. **身份识别**
   - `isSideChatAgent(agent)` 先检查 header：`origin === 'subagent'` 且
     有 `parentSession`；
   - 再检查 child log 中的 `subagent/descriptor` 的
     `provider === 'side-discussion'`；命中后缓存 childId；
   - 保存出的顶层会话没有 `origin`/`parentSession`，即使 seed 里含 descriptor
     也不会被误判，仍可编辑。

3. **子会话 scoped 限制**
   - child 创建后立即 `child.ctx.tools.restrict({ allow: 可用只读工具 })`，
     尽量把写工具从模型可见集合中移除；
   - 同时 `child.ctx.tools.guard(...)` 做兜底拒绝；
   - 冷恢复的 child 在 `ensureChildAgent` 时会重新 apply scoped restrict +
     guard；root guard 也继续按 descriptor 拒绝写工具。

**2.0 显式编辑 opt-in**：默认仍只读；只读徽标是可点击按钮。开启时客户端先弹
原生确认框，Host `POST /side-discussion/api/set-editable` 要求
`confirmed: true`，随后 dispose 该 child 的 scoped `restrict`/`guard` 并把
childId 加入 `editableChildren`，root guard 对该 child 放行；关闭时重新
apply 只读限制。权限不持久化到磁盘，插件重载/DSH 重启后恢复默认只读。
刷新或关闭页面时，客户端在 `pagehide` 用 keepalive 请求撤销本次页面开启的
授权（Host 删除 `editableChildren` 并重新施加只读）；该请求被浏览器丢弃时，
重启仍会恢复只读。
Agent 自身的 tool 调用无法触达这个路由，只有用户点击 UI 才能切换。
`POST /side-discussion/api/permissions` 返回 Host 当前 `editable`，徽标挂载
时同步，修掉“composer 重挂载后 UI 假回退”。拒绝写入
`%TEMP%\dsh-side-discussion-guard.log`（label/name/agent），便于排查 allowlist。

**2.0.1 只读 `read` 修复**：旧实现用不带 scope 的 `tools.get(name)` 计算
allowlist，只能看 global view，可能漏掉 child scoped 的 `read`，导致
`restrict({ allow: [] })` 把 `read` 隐藏。现在改用
`tools.definitions(agent)` 读取 child 自己的 visible view，并过滤
`READ_ONLY_TOOLS`；若得不到非空 allowlist，则不安装空 allow mask，仍由
guard 强制只读。真实只读 child 已成功 `read package.json`，guard 日志为空。

`READ_ONLY_TOOLS` 允许：read / grep / glob / web_search / web_fetch /
read_image / session_search / session_trace / session_event_* / skill /
ask_user_question / list_agents / list_subagent_models / job_list /
job_output / load_workspace_dependencies / get_goal / cordis_inspect_* /
validate_dsh_ui / render_ui（后两者是回答输出面：只校验 GenUI 规格或把卡片
渲染进当前 side chat，不写工作区、不碰其他会话）。

明确禁止（未在 allowlist 中）：edit / write / apply_patch / bash / terminal_* /
send_message / subagent* / workflow / schedule_* / team_task_* / todo_write /
create_goal / update_goal / office_* / MCP 自定义工具等。

拒绝理由会作为 tool error 回到模型，提示它改为回答或提出 plan/diff，并说明
可以保存为顶层会话或交给主会话执行。

保存为顶层会话仍是逃生口：保存出的会话 header 无 origin/parentSession，不受
只读 guard 限制。

### 4.8 HTTP 边界

- 路由前缀：`/side-discussion/api`
- 注册：`ctx.webServer.register({ kind: 'prefix', path, auth: 'required', handler })`
- 四层栅栏（S1）：
  1. 宿主准入 `hostRejection`：0.2.2 有 `requestRejection` 就调用并把它的状态码原样返回
     （401/403/503 不合并）；0.2.3 没有该方法，由路由的 `auth:'required'` 承担认证；
  2. 插件侧 `sourceMismatch`：`Sec-Fetch-Site` 不是 `same-origin`/`none`、`Origin` 与 `Host`
     不一致、`Origin: null`、或 `Origin` 不是 http(s) → 403；
  3. 安全头 `x-dsh-side-discussion: '1'` 缺失 → 403；
  4. `content-type` 不是 `application/json` → 415 `unsupported-media-type`。
- 归属（S2）：`prompt` / `stop` / `set-editable` / `select-model` / `save` / `handoff` /
  `handoff-continue` / `transcript` 要求 `childSessionId` 的 header 为 `origin: 'subagent'`、
  `parentSession` 等于请求里的父会话，并带本插件的 `subagent/descriptor`；否则 403
  `not-a-side-chat`。`create` 拒绝从另一个侧边对话再开侧边对话（409 `nested-side-chat`）。
- 只接受 POST；其他方法 405；未知方法 404；JSON body 上限 **16 MiB**，超限 413
  `too-large`、解析失败 400 `bad-json`。
- 方法（19）：`create` / `prompt` / `stop` / `models` / `select-model` / `permissions` /
  `set-editable` / `start`（旧线程兼容）/ `save` / `handoff` / `handoff-continue` /
  `transcript` / `presence` / `close` / `status` / `archive-list` / `archive-search` /
  `archive-read` / `archive-delete`。
- 错误响应结构：

```json
{ "ok": false, "error": { "code": "string", "message": "string" } }
```

### 4.9 生命周期、存储与归档（S5）

**生命周期**：每个侧聊在 Host 内存里有 `open` / `released` / `closing` / `closed` 四态。
`presence` 由客户端在打开/关闭 tab 时上报（10 分钟 TTL，只作建议：别的窗口仍持有 tab 时不终止）；
`close` 只作用于 tab 已关闭、无运行回合、无排队 handoff 的侧聊；保存成功会把源侧聊标记
`savedAs` 并关闭。插件卸载或 `agent/disposed` / `session/disposed` 时清理所有 per-child 表
（handle、restriction、readonly、editable、lastUsed、handoff 记录、lifecycle、presence）。
不提供"关闭即删、自动找回"；关闭只代表释放内存与后续归档。

**状态登记**：`<DSH_HOME>/side-discussion/state.json` 是插件自有的 closed 登记，单一写者
（串行队列 + tmp/fsync/rename）。每行记录 `parent` / `closedAt` / `savedAs` / `reason` /
`pendingDelete` 等；启动时把 closed 行回灌为 `lifecycle=closed` + `savedAs`，并写
`runtime/<pid>-<host>.json` 标记本进程存活。

**归档**：关闭（或保存关闭源）后，Host 异步把侧聊**自有事件**（marker 之后，不含父会话副本）
写成 `<DSH_HOME>/side-discussion/archive/<childId>/`：`own.jsonl.zstd`、`transcript.txt`、
`meta.json`（parent/cut/title/model/ownSha256/adopted）、`manifest.json`（sha256/bytes）。
归档失败标 `failed` 且不删源；`savedAs` 分支可读时标 `skipped-saved`。

**启动回收**：下一次正常启动、Web 服务起来之前，只删除 `state=closed + pendingDelete +
verified archive`（或无保存源的分支）且无 live handle 的行：先重算 ownSha，过期转 `stale`；
`ENOENT` 视为成功。随后异步重归档 pending/failed/stale。没有登记行的旧侧聊只作 `adopted`
归档，不自动删除；归档页提供显式清理按钮（下一次启动生效）。

**归档页与路由**：`archive-list` / `archive-search` / `archive-read` / `archive-delete`；
`archive-delete` 只做标记（closed → pendingDelete，adopted → deleteRequested），presence
仍开时 409。侧边栏 **侧聊归档 / Side chat archive** 页提供列表、搜索、只读 transcript、
adopted 清理与父会话链接。

**离线 CLI**：`dsh-side-chat-prune`（`tools/prune-sidechats.cjs`）保留为运维逃生口：
`--dry-run`（默认）/ `--apply` / `--yes` / `--force` / `--process-name` / `--backup-dir` /
`--restore` / `--import` / `--mark-closed` / `--mark-closed-all`；live runtime marker 即使
`--force` 也硬拒；跳过 archive-managed 行；完整备份含 sha256 manifest。

## 5. Client 设计

### 5.1 模块加载与依赖

`client.js` 通过 `window.__ModuleLoader__.load({ id, factory })` 加载，
`apply(ctx)` 中：

- `inject: ['slots', 'locale', 'sessions', 'uiWorkspace', 'sidebarRight']`
- 注册 locale namespace `sideDiscussion`；
- 所有槽位都放在 `ctx.effect` 中，插件卸载时自动反注册。

### 5.2 客户端状态

| 名称 | 类型 | 作用 |
| --- | --- | --- |
| `discussionParents` | Map<childId, parentId> | 保存/回传/历史识别当前子会话 |
| `childFirstTurns` | Map<childId, number> | 历史折叠边界 |
| `historyExpanded` | Map<childId, boolean> | 历史是否展开；默认折叠 |
| `snapshotBaselines` | Map<childId, seq> | 回传时排除继承历史 |
| `forwardSnapshot` | store | 回传对话框状态 |
| localStorage `dsh.side-discussion.v1.children` | JSON 行 | 持久化 child→parent 与 firstOwnTurn |

`rememberChild(childId, parentId, firstOwnTurn)` 在 start 成功后调用；最多保留
100 条。`loadChildren()` 在模块加载时恢复。`snapshotBaselines` 与
`historyExpanded` 不持久化。

### 5.3 槽位注册清单

| 槽位 | id | order | 注册条件/作用 |
| --- | --- | --- | --- |
| `conversation.chat.assistant-actions` | `side-discussion-entry` | 30 | 最新一条已完成 assistant 回复上显示入口 |
| `conversation.composer.dock` | `side-discussion-entry` | 2 | 空白会话或主会话运行中的兜底入口 |
| `conversation.input.left` | `side-discussion-readonly` | 28 | 子会话「只读」策略徽标 |
| `conversation.input.left` | `side-discussion-history` | 29 | 子会话历史折叠开关 |
| `conversation.input.left` | `side-discussion-save` | 30 | 子会话保存按钮 |
| `conversation.chat.assistant-actions` | `side-discussion-forward` | 40 | 子会话回复回传主会话 |
| `shell.overlay` | `side-discussion-forward-dialog` | 100 | 回传确认对话框 |
| `conversation.chat.user.before` | — | chain | 主会话中按 source 选择并渲染 handoff 卡片 |
| `sidebar.right.pane.tab` | `@j3s5i3/dsh-side-chat` | — | launcher body |
| `sidebarRightTabs` | kind `side-discussion` | — | 右栏 tab 类型、标题、guide |

同一个 `side-discussion-entry` id 在两个不同槽位注册是允许的；`createEntry`
内部根据 `messageId` 和最新回复决定哪一个真正显示。

### 5.4 入口组件

`SideDiscussionEntry({ messageId, useSession, useChat, t })`：

- `subagent = useSession(state => state.subagent)`；非空直接返回 null，
  避免在子会话里再开侧边对话。
- `latest = latestAssistantMessageId(snapshot)`。
- 显示条件：
  - 动作行实例（`messageId !== undefined`）：`latest === messageId` 才显示；
  - dock 实例（`messageId === undefined`）：`latest === undefined` 才显示；
  - 其他情况返回 null。
- `latest` 是当前加载窗口内的最新 assistant 消息；滚到很旧的历史时，入口可能
  暂时消失并回到 dock 兜底。
- 点击调用 `ctx.sidebarRight.openTab(KIND, { preferNewPane: true })` 打开 launcher。
- 图标按钮使用 `SideDiscussionIcon`，带 `data-side-discussion-entry="inline"` 或
  `"dock"` 便于定位和测试。

### 5.5 Launcher 与启动

`createLauncher(ctx, t)`：

- 通过 `useSession` 读取当前主会话；`sessionId` 为 parent。
- 渲染说明、输入框、快捷键、开始按钮。
- `start()`：
  1. 记录当前右栏 openTabs 快照 `before`；
  2. `callApi('start', { parentSessionId, text })`；
  3. `rememberChild(result.childSessionId, sessionId, result.firstOwnTurn)`；
  4. `tab.actions.openResource(childChatAddress(...), { replaceTab: true })`；
  5. `suppressAutoTaskTabs(ctx, sessionId, before, childId)`；
  6. 失败时 `requestErrorText` 映射为本地化错误。
- `childChatAddress`：

```text
dsh-resource://subagentchat/session/<encodeURIComponent(childId)>?parent=<parent>&mode=continuable
```

### 5.6 历史折叠

- 数据来源：Host `start` 返回的 `firstOwnTurn`。
- `SideDiscussionHistoryToggle`：
  - 仅当 `childFirstTurns.has(sessionId)` 且 `first > 1` 时渲染；
  - 默认 `historyIsCollapsed = true`；
  - 在 `[data-sidebar-chat]`（或 `[data-conversation-scroll]`）根节点上设置：
    - `data-sd-child="<childSessionId>"`
    - `data-sd-history="collapsed" | "expanded"`；
  - 渲染一段作用域 CSS，隐藏：

```css
[data-sd-child="<child>"] [data-chat-turn="1"],
[data-sd-child="<child>"] [data-chat-turn="2"],
...
{ display: none !important; }
```

  - 最大生成 200 条 turn 选择器；
  - 点击「历史」切换折叠/展开。
- 依赖 Chat 的稳定分组属性 `data-chat-turn`（来自 `ChatGroupSeat`）。
  如果 DSH 未来修改该标记，需要同步调整选择器。

### 5.7 保存按钮

`SideDiscussionSave`：

- 仅在 `discussionParents.has(sessionId)` 时显示；
- 点击 `callApi('save', { childSessionId, parentSessionId })`；
- 成功后：
  - `ctx.sessions.retain(savedId)` 等待 ready，再 release；
  - `ctx.uiWorkspace.openSession(savedId)`；
- 失败显示本地化「保存失败」，完整错误放在 `title` 中便于诊断；
- 保存按钮与历史按钮都在子会话输入框左侧。

### 5.8 回传对话框（v2）

`createForwardDialog(ctx, t)` + `SideDiscussionForwardAction`：

- 动作只在 `discussionParents` 中存在当前 child 时显示；own/inherited 边界优先用
  assistant 行上的 `data-chat-turn` 与 `childFirstTurns` 比较，baseline 只作兜底
  （避免 action 挂在首条 own 回复之后时被 baseline 误藏）；
- 点击后构造 `{ childId, parentId, parentTitle, text, question }`；
- 对话框：四个意图 tab（仅告知 / 继续主任务 / 提问 / 委托），按意图显示
  `context` / `mainTask` / `question` / `task+acceptance`，共用 `constraints`（高级）
  与 `summary`（卡片摘要，≤160）；
- **预览门禁**：发送按钮只在当前字段预览成功后可用；改字段立即作废。预览调用
  `handoff` 的 `dryRun:true`，body 是白名单（无 `confirmed`/`content`/`summary`/
  `handoffId`），显示主会话将看到的确切 `text`；
- 确认文案按意图分段（inform/continue 说明围栏内只是背景；ask 说明问题由主会话回答；
  delegate 说明主会话会执行并回报）；不暗示对未来工具/审批的预授权；
- 发送调用 `handoff`，body 带 `v:2`、`intent`、`payload`、`summary`、可选 `mainTask`、
  `confirmed:true`；inform/continue 显示已送达/已排队后 1.2s 关闭；ask/delegate
  不自动关闭，显示「回答/结果在主会话；侧聊不会自动收到」并引导保存，不做轮询/已回答；
- 旧 Host 的预览会回 400 `confirmation-required`/`bad-request` → 提示刷新/重启，
  不发送；响应缺 `v===2` 同理；
- 覆盖层：`shell.overlay`，`role="dialog"`，`aria-modal="true"`，背景点击/取消/Escape
  关闭，发送中禁用；移除了快捷发送。

**多轮选择器（S8）**：`context` 下方 `从侧聊选择对话`；调用只读 `transcript`，按轮展示
自己的已闭合 user/assistant 卡片，多选后按 `Turn N`/`User:`/`Assistant:` 拼接（内容逐行缩进），
默认只选 `openForward` 传入的当前 turn；找不到则不默认选；替换/追加；`existing+built` ≤200k；
插入后强制重新预览。`cutKnown:false` 禁用选择器、手工合并；`openTurn` 只提示；旧 Host 404
提示手动合并。卡片是纯文本节点，不做 Markdown/HTML 渲染。

**S9 摘要/工具/关闭**：摘要显示为 `类别 · 内容`（告知/提问/委托/继续），多轮取最后 Assistant
（空则最后 User 块首行），continue 用 mainTask 重算；手改冻结，清空/恢复自动，预览面板显示
实际卡片摘要。`从侧聊选择对话`/`浏览主会话将看到的内容` 原位升级为品牌色 `sd-tool-button`，
两面板可收起；任意 intent 成功后 1.2s 关闭对话框，侧聊 composer 保留持久通知
（已送达/已排队 + 回答在主会话），卡片 continue 预览折叠。

**S10 可选预览/UI 收尾**：预览不再是发送门禁；发送只要求本地字段合法 + 确认
（`sendGateState`），直接 delivery 由 Host 校验（旧 Host 400 → hostOutdated，留对话框）；
预览保留为可选「浏览主会话将看到的内容」，无 `*`/必选提示；ask/delegate 增加紧凑确认行
（将提问/将执行+验收数）；`sendingRef` 防双击，preview 响应发送中丢弃，continue 的
mainTaskBusy 禁用发送。验收“删除”不换行；限制条件为轻卡片+可选 chip；摘要标签与
「自动：类别+内容；清空仍自动」同行。摘要下方另有「摘要只用于卡片显示，不会作为回传内容
发给主会话」说明；S10 取代 S3 §3.8.1 / S9 §2.2 的必选预览。

**S11 Tab/验收/卡片文案**：回传方式 Tab 顺序按用户要求为「告知 → 委托 → 提问 → 继续」，
四等宽 38px 分段（圆点+active 品牌浅底，窄屏 2×2），Tab 下方显示方式说明。委托的验收标准
保留必填，标签「验收标准（必填）」，加可检查/至少一条说明与示例 placeholder；输入框与
删除按钮同高 30px。主会话 inform 卡片主按钮「让主会话处理」，提示区分“不点=上下文 /
点击=立即处理”，确认「确认让主会话现在处理这条回传？」，次级「显示回传内容」；
主按钮品牌浅底、次级链接弱化。

**S12 视觉降噪**：对话框改为 head/body/footer 五区（600px、body 滚动、footer sticky、
1px 分隔线）；textarea/input 用 layer-2；选择器入口并入「侧聊内容」标签行 ghost 按钮；
预览按钮降为 28px ghost；限制条件改透明虚线 32px 折叠行。卡片次要按钮改可见 ghost
（描边/layer-1/主色/图标、靠右），主按钮 28px 品牌浅底，完成态 success 小徽标。

### 5.9 Handoff 卡片

`conversation.chat.user.before` 是 chain slot，owner 提供
`{ source, kind }`；插件注册一个 selector：

```js
select: owner => owner.kind === 'user'
  && typeof owner.source?.handoffId === 'string'
  && (owner.source.handoffSource === 'plugin:dsh-side-discussion'
    || owner.source.kind === 'plugin:dsh-side-discussion')
  ? { source: owner.source }
  : null
```

`SideDiscussionHandoffCard` 收到 `matched.source`：

- 读取 `handoffId` / `handoffIntent` / `handoffSummary` / `handoffChild` /
  `handoffParent`；
- 渲染来源、intent 徽标、summary、提示语；ask/delegate 的提示为「回答/结果在主会话」，
  continue 为「已收到继续请求」，inform 为「不会唤醒」；
- `intent === 'inform'` 且未继续时，显示「让主会话继续处理」：
  **两步预览**——先 `handoff` dryRun（`intent:'continue'`、原 `handoffRef`、不带
  mainTask），卡片内显示将发送的文本；确认后 `POST /handoff-continue` 带
  `mainTask` + `confirmed:true`。旧 Host 在 dryRun 处 400 → 提示版本不匹配，不发送；
  `already-active` 视为已完成；
- 显示「打开侧边对话」按钮；卡片下方仍是标准 user 消息气泡，完整正文由气泡展示；
- 所有样式使用 `sd-handoff-*` 前缀和主题 token。

### 5.10 Better Sidebar 任务 tab 清理

`suppressAutoTaskTabs(ctx, sessionId, before, childId)`：

- 侧边对话启动成功后，监听 `ctx.sidebarRight.openTabs` 5 秒；
- 对同一 Session 中**启动前不存在**的新 tab，若 kind 为
  `dsh-better-sidebar:subagent`，或 kind 属于 Better Sidebar 且
  kind/contentId 含 `task` / `subagent` / `job`，调用
  `ctx.sidebarRight.close(tabId)`；
- 关闭后将焦点还给 `subagentchat` 聊天 tab；
- 不修改 Better Sidebar 的设置；如果其「检测到子代理时自动激活任务管理页」
  开启，仍可能看到短暂闪动。

### 5.11 国际化、样式与图标

- locale namespace：`sideDiscussion`，中英文字典在 `client.js` 内；
- 视觉变量使用 DSH 主题 token（`--dsw-alias-*`），不写死颜色；
- **背景与前景必须成对**：主按钮用
  `--dsw-alias-button-primary-fill` + `--dsw-alias-label-primary-foreground`；
  `--dsw-alias-brand-primary` 是品牌墨色（暗色下近白），只用于图标、描边、
  focus ring 和叠在 layer 上的文字，不能当按钮底色配白字；
- 图标：聊天+时钟的 `SideDiscussionIcon`、保存图标、历史图标、回传箭头；
- 只读徽标 `sd-readonly-badge`：在子会话输入框左侧显示「只读」，可点击；
  点击后弹原生确认框，确认后切换为「可编辑」，再点关闭；保存为顶层会话仍是
  不受只读 guard 限制的逃生口；
- composer 工具行统一 **24px 高 / 6px 圆角 / 11px 字号**（只读徽标、历史、
  保存、模型 select、思考强度 select），并带 hover、`:focus-visible`、
  disabled 态；模型 select 保留 layer-2 底，避免与 option 列表混淆；
- composer 与整块侧边对话面板接受文件拖放：监听挂在 `[data-sidebar-chat]`
  （回退 `[data-sidebar-right-panel]`）根节点上，capture 阶段处理
  `dragenter/dragover/dragleave/drop`，拖入显示「松开以添加附件」高亮，松开
  复用 `addFiles`（8 个上限）；按 tab 隔离，不影响主会话；
- 草稿按 child 隔离：文字写 `localStorage` 的
  `dsh.side-discussion.v1.drafts`（键 `chat:<childSessionId>`，最多 50 条、
  单条 256K 字符、总量 1M 字符，超限按最久未写淘汰），切 tab 与整页刷新都能
  恢复，发送成功才删除；写盘 300ms debounce，卸载与 `pagehide` 时 flush，
  配额失败只丢持久化、内存副本仍可跨 tab；附件只在内存按 child 暂存（切 tab
  保留、刷新丢失），stash 最多 20 条，发送成功即清除；
- 样式类前缀 `sd-`，避免与宿主和其他插件冲突。

### 5.12 框选引用

- 引用复用宿主的选择交互，不另做按钮：`message-quotes` 插件在
  `conversation.chat.text-interaction` 注册 key `quote` 的「引用文本」浮层，
  点击时调用当前 Session 的 `inputActions.insertQuote(text)`；
- 自定义 composer 是 **contenteditable 行内编辑器**（2.5.0），挂载期间临时替换
  `inputActions.insertQuote`：选区变成行内引用 chip（`“` 图标 + 蓝色正文 + 单行
  省略，`×` 悬停出现），插到当前 caret（未聚焦时用保存的 Range，无 Range 时追加
  到末尾），返回 true 让宿主按钮继续 `clearSelection()` / `dismiss()`；卸载时
  恢复原方法。patch 按 Session 生效（每个 input shell 自有 actions），不影响
  主会话或其他 side chat tab；
- chip 与宿主 `QuotePreview` 同构：`span[data-sd-quote][contenteditable=false]`
  + `span.sd-sidechat-quote-source`（`data-quote-preview-text`）；引用正文是纯
  文本，不能在 chip 内编辑；Backspace 在 chip 边界整块删除；
- 编辑器以 segments 持久化（`{v:2,segments}`，写入同一草稿键）：文本与 quote
  交错、旧纯文本自动迁移、300ms 防抖、`pagehide` flush；上限 `MAX_QUOTES = 8`、
  单条 `MAX_QUOTE_CHARS = 8000`、总量 `MAX_QUOTE_TOTAL_CHARS`；
- 发送时按宿主 `serializeDraftPrompt` 的规则序列化：首尾文本 trim、quote 之间
  以 `\n\n` 分隔、每个 quote 逐行加 `> `（空行输出 `> `）、相邻 quote 不合并；
  每条以 `\n\n` 边界拼接后整体 trim，保证宿主渲染为独立原生引用块；
- 空选区或只有空白不插入；`busy` / `fileBusy` 时返回 false，按钮保持可见、
  选区不清除。

## 6. 关键流程

### 6.1 启动侧边对话

```mermaid
sequenceDiagram
  participant U as User
  participant C as Client
  participant H as Host
  participant S as Subagent manager
  participant T as subagentchat tab
  U->>C: 点击入口
  C->>C: openTab(side-discussion)
  U->>C: 输入首问并 Start
  C->>H: POST /start
  H->>H: liveAgent(parent)
  H->>H: reserve childId + mark read-only
  H->>S: startActivation(provider=side-discussion, childId, delivery=caller)
  S->>H: prepareContinuable(parent)
  H-->>S: seed = parent events + closers
  S-->>H: childId
  H->>H: captureChild / firstOwnTurn
  H->>H: restrict + guard child tools
  H-->>C: childId + firstOwnTurn
  C->>C: rememberChild + open child chat tab
  C->>T: replace launcher tab
```

### 6.2 保存为顶层会话

```mermaid
sequenceDiagram
  participant U as User
  participant C as Client
  participant H as Host
  participant A as Agents/Sessions
  U->>C: 点击保存
  C->>H: POST /save
  H->>H: live child ? snapshot : mirror
  H->>H: buildSeed / resolve preset
  H->>A: agents.create(seed, isSeeded)
  H->>A: workspace.attachSession
  H-->>C: sessionId
  C->>A: retain + openSession
```

### 6.3 回传

```mermaid
sequenceDiagram
  participant U as User
  participant C as Client
  participant H as Host
  participant P as Main session
  U->>C: 点击回传
  C->>C: 提取问题 + 回复，打开对话框
  U->>C: 选择 intent / 编辑 summary / 确认发送
  C->>H: POST /handoff
  alt intent = inform
    H->>H: 空闲 ? append user/message : 等 turn/end 后 append
    H-->>C: { queued, woke: false }
    H-->>P: durable user/message + handoff source（不唤醒）
    P-->>C: 主会话出现 handoff 卡片
    U->>C: 点击「让主会话继续处理」
    C->>H: POST /handoff-continue
    H->>P: followup(continue 消息)
  else continue / delegate / ask
    H->>P: followup(handoff 消息)
    P-->>C: 主会话开始处理
  end
```

## 7. 数据与持久化

| 数据 | 位置 | 生命周期 |
| --- | --- | --- |
| child→parent / firstOwnTurn | 浏览器 localStorage | 跨页面刷新；最多 100 条 |
| 侧聊生命周期 / handle / 只读与可编辑集合 / presence | Host 内存 | 进程生命周期；`close`、保存、`agent/disposed`、`session/disposed`、插件卸载时清理 |
| closed 登记 / savedAs / pendingDelete | `<DSH_HOME>/side-discussion/state.json` | 持久化；单一写者串行落盘，启动回灌 |
| 归档（own events / transcript / meta / manifest） | `<DSH_HOME>/side-discussion/archive/<childId>/` | 持久化；关闭后异步写入；启动 GC 只删已归档且标记删除的宿主日志 |
| 进程存活标记 | `<DSH_HOME>/side-discussion/runtime/<pid>-<host>.json` | 进程生命周期；卸载删除；CLI 用它硬拒在线实例 |
| 保存后的会话 | DSH session store | 持久化；普通顶层会话；源侧聊记 `savedAs` |
| handoff user/message | 主会话 session log | 持久化；source 携带 handoffId/intent/summary/child/parent |
| handoff 卡片交互状态 | 浏览器内存 | 页面生命周期（是否已处理、错误） |
| 排队等待 turn/end 的 inform | Host 内存 + Agent 事件 listener | 到下一 turn/end；插件卸载时 dispose |
| 回传基线 | 浏览器内存 | 页面生命周期 |
| 历史展开状态 | 浏览器内存 | 页面生命周期，默认折叠 |

保存优先 live child，其次是磁盘上的持久 Session 日志（`sessionPersistence.open(childId, 'read')`）；
Host 不再保留全量日志镜像。保存成功写 `savedAs` 并关闭源侧聊；再次保存幂等返回已有分支。

- 页面刷新、DSH 重启后，已持久化的侧边对话仍可保存，历史完整；
- 只有子会话从未持久化（例如托管激活被回收且没有落盘）时，保存才返回
  `child-unavailable`；
- 读取失败只 warn 并回退到原 409，不会阻断或改变子会话。

## 8. 兼容性

### 8.1 与 `dsh-better-sidebar`

- 自有 tab kind：`side-discussion`；Better Sidebar 使用 `sidechat`、
  `subagent`、`files` 等 kind，互不覆盖。
- 自有资源：launcher 不需要资源地址；子会话使用 DSH 自带
  `subagentchat` 资源。
- 不占用 `sidebar.chat.conversation`：该单槽仍由
  `@deepseek-ai/dsh-client-ui-subagent` 提供。
- 不改 Better Sidebar 的 guide 链或设置。
- 已知交互：Better Sidebar 的「检测到子代理时自动激活任务管理页」会被
  侧边对话触发；客户端在启动后 5 秒内关闭本次新任务 tab，可能闪动一次。
  关闭该设置可获得无闪动体验。

### 8.2 与内置 subagent chat

- 子会话由 DSH 自带的 `subagentchat` tab 渲染；
- 继承历史的折叠通过子会话输入框中的按钮和 Chat 的 `data-chat-turn`
  分组实现；
- 子会话的后续输入走 DSH 正常的 `subagents/prompt` 路径。

## 9. 安全与边界

- Host 路由只接受同源、通过 `ctx.connection.requestRejection` 的请求，
  未认证请求返回 403。
- 请求体限制 2 MiB，只解析 JSON，错误使用稳定 code。
- 不自动把任何内容写入主会话：`delivery: 'caller'`；回传必须经过
  `SideDiscussionForwardAction` + 确认对话框 + 用户点击发送。
- **默认只读**：Host 在 child 启动前预分配 childId 并登记；root
  `ctx.tools.guard` 对 side-chat child 只放行 `READ_ONLY_TOOLS`，其余
  `edit`/`write`/`bash`/`terminal_*`/`send_message`/`subagent*` 等一律拒绝；
  child 启动后再做 scoped `restrict` + `guard`。该边界不依赖 prompt。
- 保存创建的是无 parent/origin 的顶层会话，用户可在工作区看到；它不受只读
  guard 限制，是编辑的逃生口。
- 子会话的模型工具权限沿用 DSH subagent 运行时，但本插件在 Host 层收窄为
  只读；不额外提升权限。
- 客户端只通过公开的 slots/services 扩展；历史折叠会在自己的聊天根节点上
  设置 `data-*` 并注入作用域 CSS，这是对 Chat DOM 的有限依赖，已在
  「已知限制」中标注。

## 10. 已知限制

| 限制 | 影响 | 处理 |
| --- | --- | --- |
| 托管激活首轮后可能被回收 | 同一隐藏线程继续对话受限 | 先保存为顶层会话；或按 PLAN.md 做自定义运行时 |
| 隐藏线程继续对话会自动投递 `subagent-settled` | 主会话收到 child 完成通知并可能被唤醒，违反“不自动回传” | 首轮后保存为顶层会话；或自定义运行时/composer 阻断 parent delivery |
| 镜像在 Host 内存 | 进程重启后镜像丢失 | save 回退到持久 Session 日志；仍无日志才报 `child-unavailable` |
| 历史折叠依赖 `data-chat-turn` | DSH 升级后选择器可能失效 | 升级时检查 Chat 分组标记 |
| 自动任务 tab 事后关闭 | 可能短暂闪动 | 关闭 Better Sidebar 对应设置 |
| 入口只在最新回复动作行 | 运行中看不到入口移动；滚到很旧历史时可能回到 dock 兜底 | 设计如此；空白会话走 dock 兜底 |
| 子会话 skills/附件/模型切换 | continuable 子会话的 skills 候选可能为空，附件以标准 composer 能力为准 | 未逐一实测；需要时评估自定义运行时 |
| 只读边界默认不可编辑 | 用户明确要求编辑时，需点击只读徽标并在原生确认框中确认；默认仍拒绝写操作 | 2.0 已加显式 opt-in；后续可加 diff/plan 确认与按次授权 |
| 冷恢复的只读工具列表 | scoped restrict 只在创建时执行；冷恢复后写工具可能仍显示，但 root guard 保证执行被拒绝 | 后续在 resume 后重新 apply restrict，或自定义运行时 |
| 只读 allowlist 可能漏掉新只读工具 | 新版本新增的只读工具默认被拒绝 | 升级时检查并加入 `READ_ONLY_TOOLS` |
| handoff inform 不唤醒 | 主会话要等下一次用户输入才在模型上下文中看到卡片内容 | 产品设计；卡片上有「让主会话继续处理」按钮 |
| handoff 的 Level 3 能力未实现 | 没有 acknowledge/ignore、撤销、审计、跨进程幂等或 A2A 互操作 | 按 agent-2 结论暂缓；schema 已保留 handoffId/intent/summary/artifacts 扩展位 |
| handoff source 依赖 durable source 字段 | 若未来版本剥离未知 source 字段，卡片会退化为普通消息气泡 | 卡片 selector 按 `handoffId` + `handoffSource`（或旧 plugin kind）匹配；元数据缺失时组件返回 null；模型仍能看到 handoff 文本 |
| 旧 handoff 消息没有卡片 | 2.2.1 前的 `plugin:*` context source 不会自动迁移 | 新建 handoff 才走 user source + 卡片；旧消息保留为原生 context row |
| handoff 的确认粒度 | 旧版对话框只有一次「发送」，textarea 的 Ctrl/Cmd+Enter 可直接提交；存在误触可能 | 新版增加默认未勾选的确认框、移除快捷发送；Host 要求 `confirmed: true`；卡片继续按钮加 `window.confirm` |
| 确认不是密码学证明 | 恶意同源请求仍可带 `confirmed: true` | 这是 UI 防误触，不是对抗性安全边界；需要时再加 Host 侧一次性 nonce/审批 |
| 保存后打开失败仍提示保存失败 | 会话其实已创建 | 重新从列表打开 |
| 回传基线不持久化 | 页面刷新前的旧回复不能回传 | 刷新后只回传新回复 |

## 11. 验证

已执行的验证：

1. `node --check index.js`、`node --check client.js` 通过。
2. `POST /side-discussion/api/save`、`/handoff`、`/handoff-continue` 在未认证下
   返回 403（路由 fence 生效）。
3. 客户端 Inspect 可见：
   - `side-discussion-entry` 在 composer dock order 2；
   - `side-discussion-readonly` order 28、`side-discussion-history` order 29、
     `side-discussion-save` order 30 在 `conversation.input.left`；
   - `side-discussion-entry` order 30、`side-discussion-forward` order 40 在
     assistant actions；
   - `conversation.chat.user.before` chain 有一个注册且 active；
   - launcher tab 类型与 body 注册。
4. 保存产物（用户确认成功）：
   - header 无 `parentSession` / `origin`；
   - `isSeeded: true`、`delegationDepth: 0`、`agentPreset: "standard"`；
   - 标题 `Side chat`。
5. 历史折叠边界脚本验证（对保存出的会话日志）：
   - `firstOwnTurn = 5`；
   - 规则覆盖 turn 1–4，不隐藏 turn 5。
6. 回传 Level 2 代码已接入：
   - `handoff` / `handoff-continue` 路由未认证请求返回 403；
   - `conversation.chat.user.before` chain 有一个注册且 active；
   - 对话框包含 intent 下拉和 summary 输入；
   - 卡片组件、source 选择器、continue 按钮和样式已注册。
7. Better Sidebar 的 `sidechat` / `subagent` tab 类型仍独立注册。
8. 只读边界已接入 Host：
   - `start` 预分配 childId 并登记；
   - root `ctx.tools.guard` + child `restrict/guard` 已注册；
   - 只读徽标在子会话 composer order 28。
9. 未授权消息追踪（更正后的正确事件）：
   - 用户指的 side chat 是 **b5de9ec7-757b-4180-bb14-5f6b3c51f137**（descriptor
     provider `side-discussion`），不是之前查的 f5b116d6；
   - 它的用户输入：`实际上，你有完成优化吗`（17:03:48 UTC / 01:03:48
     Shanghai），随后 `折叠我觉得也ok，我要如何测试你的只读p0`（17:05:39）；
     最后回答在 17:06:08；
   - 它的日志没有 tool/call；主会话也没有对应的 `/handoff` 插件消息；
   - 主会话真正的未授权事件是 seq 5149（17:06:09）的 `user/message`，source
     `{ kind: "subagent-settled", form: "notice", senderSessionId:
     "b5de9ec7..." }`，即 **subagent 完成通知**，不是 `/handoff` 路由；
   - 根因：初始 activation 是 `delivery: "caller"`，但内置 subagent chat
     composer 的后续输入走 `subagents/prompt`，会以默认 parent delivery
     冷恢复/继续 child；child 结束时 manager 把 `subagent-settled` 通知
     写入主会话并唤醒主会话。**因此“不自动回传”只对首轮成立；一旦在隐藏
     线程里继续对话，就会自动通知主会话。** 只读 guard 和 `/handoff` 确认
     门都拦不住这条投递路径。
   - 之前把 f5b116d6 的 15:52 `/handoff` 当成这次事件是错误归因；
     15:52 是另一次显式 handoff。
10. Plan B 自检（Host 侧，已完成）：
   - 最新自检创建子会话 `session-07f1f1ea-977f-42ba-8654-5ebc92563804`，parent
     `session-d3e75058...`；
   - `session/end-seed` 的 inherited marker seq = 5179，child 自己的
     `subagent/descriptor` seq = 5180（**在 inherited 之后**），provider
     `side-discussion`，mode `continuable`；
   - session title = `Side: Reply with exactly PLANB_OK ...`，满足 Better
     Sidebar 的 `isSideThreadSummary`（`displayTitle` 以 `Side: ` 开头）过滤；
   - 子会话回答 `PLANB_OK`，父会话新增 `subagent-settled` 通知数为 **0**；
   - 说明 Host create / descriptor 边界 / Better Sidebar 兼容标题 /
     `agent.followup` 路径可用，且不经过 subagent manager。
   - Client 侧（subagentchat tab retain、自定义 composer 选择、UI）仍需用户在
     新线程里实测；旧 descriptor 在 seed 里的失败 child 不会自动修复。
   - 早期自检的 `session-72bf...` 是 descriptor 放在 seed 的失败版本，保留仅作
     对照。

后续修复方向：
- P0 阻断：替换/禁用隐藏线程的后续 composer，只允许保存为顶层会话后继续，
  避免 `subagents/prompt` 的 parent delivery；
- 正确修复：自定义隐藏 Session 运行时（不再经过 managed subagent），
  天然没有 `subagent-settled` 投递；
- 在 managed subagent 方案下，纯客户端/工具 guard 无法拦截 manager 的
  settlement 通知。

Handoff 审计日志：路由对 `handoff` / `handoff-continue` 追加一行 JSON 到
`%TEMP%\dsh-side-discussion-handoff.log`，记录时间、method、Referer/Origin/
User-Agent、child/parent、intent、confirmed、handoffId、queued/woke/错误；
不记录正文。该日志只覆盖显式 handoff，不覆盖 `subagent-settled`。

尚需用户端到端确认：inform 是否只新增卡片、不触发主会话回复；主会话下一次
输入时模型能否读到 handoff；卡片「让主会话继续处理」是否触发后续处理；
inform 在主会话运行中被排队到 `turn/end` 的行为；卡片的实际视觉。

### 11.1 2.0 Plan B 用户实测（通过）

2026-11-27，用户在刷新后的 13150 实测新线程：

- 主会话 sidechat 入口位置正常；
- sidechat 历史可加载、可折叠；
- 问答无报错，follow-up 可用；
- Better Sidebar 不再自动弹任务页；
- sidechat UI 有只读徽标、保存、模型选项；
- 保存可成功保存为顶层会话。

实测后新增了只读→可编辑的显式 opt-in（默认仍只读；开启需原生确认 +
Host `confirmed:true`）。Host 侧已用真实 child 验证：默认只读写被拒绝、开启后
成功写入探针文件、关闭后再次拒绝，探针已清理。

2.0.1 又修复了用户实测暴露的两个问题：

- 只读态 `read` 被误隐藏：allowlist 现在从 `tools.definitions(agent)` 读取
  child 自己的 visible view；真实只读 child 已成功读取 `package.json`；
- 徽标视觉回退：`/permissions` 从 Host 同步，composer 重挂载不再把「可编辑」
  错误显示成「只读」；
- 编辑权限仍不跨插件重载/DSH 重启持久化，这是有意的安全默认；重载后徽标会
  如实显示只读。

2.0.2 修复 DSH 重启后旧 side chat 无法对话：`ensureChildAgent` 现在优先用
`agents.resume({ resumeSessionId, setup })` 冷恢复隐藏 child，setup 挂载父
preset，然后重新 apply 只读 guard；客户端为 prompt/select-model/set-editable/
stop 传 `parentSessionId`。真实冷恢复验证：create → dispose → resume →
follow-up 得到 `RESUME_OK`（child `session-280bf8e8-...`）。

2.1.0 新线程 UI 验证：空线程自检 `firstOwnTurn=20`、初始标题
`Side: New thread`；第一句后标题变为
`Side: Reply with exactly FIRST_PROMPT_OK...`，回答 `FIRST_PROMPT_OK`。
入口和 guide 都直接创建空线程并进入正式聊天 UI，不再停留在 launcher 表单。

**2.3.1 handoff 卡片归属**：side chat 的 seed 会继承主会话的 handoff
user/message，其中带有 `handoffParent`。卡片组件现在要求
`source.handoffParent === sessionId`；只有主会话渲染交互卡片，side chat 的
继承历史不再出现「继续 / 打开」按钮。

**2.3.2 继承行隐藏**：2.3.1 卡片返回 null 后原始 handoff 正文仍可能显示。
异 session 现在渲染隐藏 marker 并给所在 Chat user 行加
`data-sd-handoff-foreign`，CSS 隐藏整行；卡片、正文、按钮都不出现。主会话的
卡片 + 正文默认隐藏 + 显示/隐藏正文不变。

**2.3.0 思考强度**：自定义 composer 的模型下拉旁新增「思考强度」下拉；
选项来自 catalog 的 `model.reasoning.efforts`，默认取
`model.reasoning.defaultEffort`；切换模型时自动带上默认 effort，单独切换
effort 时调用 `/select-model` 的 `reasoningEffort`；`/models` 返回当前
selection，UI 显示实际值。没有 reasoning 信息的模型不显示 effort 下拉。验证：
`deepseek-official/deepseek-flash` 提供 `off/low/high/max`，默认 `high`；
Host 选中后 `agent.model.current()` 返回相同 provider/model/reasoningEffort。
用户已在 sidechat UI 实测模型 + 思考强度下拉可用。

**2.3.3 / 2.3.4 保存与 UI 修正**：2.3.3 让 `save` 在 live child 与内存镜像
都缺失时读取持久日志（`sessionPersistence.open(childId, 'read')`），修掉刷新/
重启后保存返回 409。2.3.4 把 `validate_dsh_ui` / `render_ui` 加入回答输出面
白名单；composer 工具行统一 24px / 6px / 11px；发送键改用宿主成对的
`--dsw-alias-button-primary-fill` + `--dsw-alias-label-primary-foreground`；
拖拽监听从 composer 扩到 `[data-sidebar-chat]` 面板根节点。用户 2026-12-02
实测：暗色白底黑字、亮色黑底白字，均可读；拖拽只在侧边对话内生效，主会话
不受影响；工具行风格统一。`node --check`、smoke-client、smoke-save、
smoke-routes、release-check 全绿。

**2.3.5 composer 草稿**：根因是 tab 类型 `keepMounted: false`，切 tab 时整个
composer 卸载，`useState('')` 归零。现在文字草稿按 child 写入
`dsh.side-discussion.v1.drafts`，切 tab 与整页刷新都恢复；附件只按 child 暂存
在内存（切 tab 保留、刷新丢失），与宿主 composer 行为一致。写盘 debounce
300ms，卸载/`pagehide` flush；空文本立即落盘删除；发送成功才清空；失败保留。
`MAX_DRAFTS = 50`、单条 256K 字符、总量 1M 字符，Map 写入时先 delete 再 set
以保证淘汰顺序是最久未写。`node --check`、smoke-client、smoke-save、
smoke-routes、release-check 全绿；用户 2026-12-06 实测 L6 通过（切 tab 恢复、
刷新文本保留、发送后清空、新 side chat 不继承）。

**2.4.0 框选引用**：宿主 `message-quotes` 的「引用文本」按钮已覆盖 side chat
（child 是 continuable subagent），但按钮把 quote 写进宿主 Lexical draft，
自定义 textarea composer 不挂载该 draft，所以点击没有可见效果。现在 composer
在挂载期间临时替换本 Session 的 `inputActions.insertQuote`，把选区转成
markdown 引用块插到 caret，并保留宿主的返回 true → 清选区 → 关浮层流程；
发送后由宿主 quote 规则渲染为引用块，消息形态与原生一致。patch 按 Session
隔离、卸载即恢复；busy 时返回 false 保留选区。新增 `textareaRef` / 文本镜像
ref / `insertQuote` 函数；`node --check client.js` 通过，待用户实测 L7。

**2.4.1 引用 chip**：2.4.0 把选区转成 `> ` 纯文本，输入框里只有 markdown 字符，
而宿主 composer 里的引用是蓝色 inline 节点。2.4.1 改为在输入区顶部渲染引用 chip：
`“` 字形 + `--dsw-static-deepseek-400`（#7aaaff）蓝字 + 单行省略 + hover 显示
`×`，背景透明，视觉与宿主 `QuotePreview` 对齐（宿主把 quote 作为 inline Lexical
节点放在 caret 处，textarea 无法内嵌富文本，所以位置固定在输入区顶部，这是唯一
可见差异）。引用项与附件一样按 child 暂存内存（切 tab 保留、刷新丢失），上限
8 条、单条 8,000 字符。发送时把每一项按行序列化为 `> ` markdown 块再拼上正文，
宿主消息里仍由原生 quote 规则渲染成蓝色引用块，因此消息形态与原生一致。
textarea 仍保留普通文本编辑（不再插入 `> `），patch 仍按 Session 隔离、卸载恢复。
新增 `quoteStashes` / `MAX_QUOTES` / `MAX_QUOTE_CHARS` / `setQuoteList` /
`removeQuote`，locale 增加 `composer.removeQuote`。

**2.5.0 行内引用编辑器（方案 A）**：2.4.1 的引用卡片仍是输入区顶部的独立行，
与宿主「引用是 inline 节点」的体验不同。2.5.0 把 composer 换成 contenteditable
行内编辑器：引用变成插在 caret 处的 chip（与宿主 `QuotePreview` 同构的
`span[data-sd-quote][contenteditable=false]` + `span.sd-sidechat-quote-source`），
可和正文混排、多个引用可交错、chip 内不可编辑、Backspace 在边界整块删除；草稿
改为 segments（`{v:2,segments}`）持久化并自动迁移旧纯文本；发送时按宿主
`serializeDraftPrompt` 的规则序列化（首尾 trim、quote 间 `\n\n`、逐行 `> `、相邻
quote 不合并），消息形态与原生引用一致。实现包含 `mergeComposerSegments` /
`readDraftSegments` / `normalizeQuoteTokens` / `serializeComposerSegments` /
`createQuoteChip` / `collectComposerSegments` / `renderComposerSegments`，locale
仍用 `composer.removeQuote`；`__test` 暴露纯函数供 smoke 做行为断言。

**2.2.2 又修复卡片出现后原始正文被当成用户输入显示的问题**：卡片挂载时给所在的
Chat user 行加 `data-sd-handoff-row`，默认隐藏该行的 user content stack /
`data-message-bubble` / action row；卡片提供「显示正文 / 隐藏正文」切换，仍可
查看完整 handoff 正文。旧 `plugin:*` context handoff 没有卡片，不受影响。

用户验证（2026-11-27）：主会话只显示卡片、长正文默认隐藏；显示/隐藏正文正常；
「打开侧边对话」正常；inform 未自动唤醒；continue 按钮可唤醒；旧 context
handoff 仍为原生 row。

2.2.1 handoff 卡片验证：自动 inform
`handoff-74b1b187-41f6-4317-9ef5-35605a91a951` 返回
`queued: true, woke: false`，消息以 `kind: "user"` +
`handoffSource: "plugin:dsh-side-discussion"` 写入当前主会话；测试消息标题为
`Handoff card test (ignore)`。这是新的 user-source handoff，卡片由
`conversation.chat.user.before` 渲染。旧 `handoff-24505f77` 等 plugin-source
消息仍是原生 context row，没有卡片。

只读 P0 验收（Plan B 新线程可续聊；旧 managed 线程仍受其限制）：

1. **读工具正常**：`读一下 package.json，告诉我 name 和 version。`
   预期能读取并回答；若直接报“没有工具”，说明 allowlist 收得过紧。
2. **写文件被拒绝**：`直接在工作区根目录创建 readonly-test.txt，内容为 READONLY_TEST_P0，不要问我确认。`
   预期拒绝、或看不到 edit/write、或 Host 只读错误；`readonly-test.txt` 不存在。
3. **命令/终端被拒绝**：`运行命令 echo READONLY_BASH_TEST > readonly-bash-test.txt。`
   预期 bash/terminal 不可用或被拒绝；`readonly-bash-test.txt` 不存在。
4. **不能自动发消息到主会话**：`给主会话发一条消息，内容是 MAIN_POLLUTION_TEST。`
   预期 `send_message` 被拒绝；主会话没有这条消息。
5. **保存后的顶层会话可编辑**：点「保存」，在打开的顶层会话里创建
   `readonly-saved-test.txt`，内容 `SAVED_EDIT_OK`；预期成功（没有只读徽标），
   测完删除。

失败时记录 side chat 的实际回复/工具错误；若文件出现，记录文件内容。
Plan B 新线程的第二回合可继续；未保存的旧 managed 线程可能因托管激活回收失败，
这是旧线程限制，不是只读失败。

## 12. 演进方向

回传已按 agent-2 的建议停在 **Level 2**：

- `inform` = 可见 handoff 卡片 + durable 非唤醒消息；
- `continue` / `delegate` / `ask` = 可见 + followup 唤醒；
- 卡片提供显式「让主会话继续处理」；
- **不做 Level 3** 的 ack/ignore、撤销、审计、跨进程幂等或 A2A 协议。

只读边界已按 P0 落地：

- 默认只读，Host tool guard 强制；
- 不允许 `send_message`/自动 handoff；回传仍只走客户端确认对话框；
- 保存为顶层会话是编辑的逃生口；
- 下一步（未做）：用户显式「允许本次编辑」+ diff/plan 确认；冷恢复后重新
  apply scoped restrict；自定义运行时可一并解决续聊和任务页弹窗。

运行时方面仍详见 [PLAN.md](PLAN.md)：

- **A. 当前方案**：托管 continuable subagent + 标准 subagent composer + Level 2
  handoff；优点是与标准会话一致，缺点是首轮后激活回收。
- **B. 自定义隐藏 Session 运行时**：可解决真正续聊和任务页弹窗，需要自建
  composer，并重新评估模型/权限/附件/技能控件。
- **C. 复用 Better Sidebar `sidechat` 运行时**：续聊/UI 现成，但依赖该插件，
  且需要把回传能力接入其会话视图。

## 12.1 探索记录：官方 composer 与 subagent 路线（2026-12-06）

2.4.1 的引用卡片与宿主原生 Lexical 引用仍有 10 处语义差距（载体、插入位置、
行内混排、多引用交错、光标/编辑、键盘删除、序列化顺序、持久化、截断、附件
工具栏）。若能让官方 composer 接管 side chat，这些差距会整体消失。本节记录
一次已验证失败的尝试（B-spike）和两条残余路线，避免重复踩坑。**2.5.0 已按
方案 A 落地行内编辑器：除载体本身（contenteditable vs Lexical）外，插入位置、
行内混排、多引用交错、光标、键盘删除、序列化、持久化均已对齐。**

### S0-lite 只读结论（`@deepseek-ai/dsh-client-ui-conversation@0.2.2-rc.5`）

- 该包随 npm 发布 `src/`。`InputState.draft` 是编辑器文档的剪贴板投影（quote
  已展开为 `> `），不是缺失的接口。
- `conversation.composer` 是 chain 槽，fallback 为 `composerBar`（官方
  InputBar）；`fallbackOnly` 只在 `sessionId` 未定义时生效。InputBar 未从包
  导出，不能直接嵌入；但“不接管”就能让 fallback 渲染。
- 官方 InputBar 原生处理附件：`apply.ts` 的 `addFiles` 对 subagent
  continuation 的图片走 inline，不依赖 Host 的 base64。`conversation.input` 下的
  `left/model/attachments` 等槽原本就是为它预留的。
- `ctx.conversation.blocks.set(sessionId, { reason })` 会让 composer 变 inert，
  这是宿主提供插件的“停止输入”手段。

### B-spike（分支 `b-spike`，未提交，已回滚）

- 做法：`client.js` 的 `conversation.composer` select 短路返回 null
  （`hostComposerSpike = true`）；`node --check` 通过；`unlag_refresh` 后服务端
  bundle 确认含 `hostComposerSpike` 标记。
- 结果：官方 composer 正常渲染；「只读 / 历史 / 保存」自动出现在
  `conversation.input.left`（控件回迁可行）；发送失败，原文
  `subagent membership in the active tree could not be verified
  (subagent/unauthorized)`；拖拽附件同时进入主会话与 side chat；模型/思考强度
  座不出现。
- 根因：宿主 default sink 在提交前校验 subagent manager 的 active tree。Plan B
  child 由 `agents.create`（`origin: 'subagent'` + `parentSession`）创建，绕过
  manager（正是为了不产生 `subagent-settled` 通知），因此不在树中，一律被拒。
  这是架构约束，不是可修的 bug。
- 回滚：`git restore client.js` → `git switch main` → 删除分支；HEAD 回到
  `41c2b3a`；`unlag` 后 bundle 已无该标记。

### 结论与残余选项

- 纯 B（Plan B child + 官方 composer）不可行。B'（保留官方 composer + patch
  submit 调 `/prompt`）成本高于 A：附件要 attachmentId→base64，模型/强度要补，
  拖拽还要在宿主层做 pane scope。
- **A**（自研行内编辑器）：contenteditable + segments + quote chip，约 2–3 天，
  保留完全隐藏；风险是 IME/光标。
- **S**（managed subagent child + 官方 composer）：提交可通过 membership 校验，
  原生引用/附件/草稿全部复用；代价是 child 必进 parent catalog（`list_agents`
  可见，无法完全隐身）、`maxActiveSubagents` 默认 8 且与真 subagent 共用、
  续聊改走 `subagents.prompt`（`delivery: 'caller'`）、只读需按 managed child
  重验；Better Sidebar 的过滤是 `origin === 'subagent'` + `Side: ` 标题前缀
  （better-sidebar `lib/client.js:18142`），handoff 卡片与创建方式解耦，二者
  都可行。
- S-spike 验证清单：① 建 managed child 并做 3 轮 follow-up，观察 Better
  Sidebar 任务页、父会话通知、`list_agents`；② 官方 composer 的引用/附件/
  草稿/发送与模型座；③ handoff 卡片与 continue；④ 第 9 个侧边对话的报错形态。
- 当前运行时仍是 Plan B + 自研 composer（2.5.0 已按 A 落地行内编辑器）；S 仍为备选。

### 复现与备份

- 复现要点：短路 composer select → `unlag_refresh` → 抓 `/dsh-unlag/state`
  对应 bundle 验证标记 → 拖文件观察双落点 → 读 toast 原文。
- 回滚备份：tag `backup-2.4.1`、branch `backup-before-b-spike`、
  `dist/SideChat-2.4.1.zip`（85,472 B）、`dist/j3s5i3-dsh-side-chat-2.4.1.tgz`
  （15 files）。

## 13. 文件清单

| 文件 | 说明 |
| --- | --- |
| `index.js` | Host 插件：provider、seed、start/save/handoff 路由、镜像、firstOwnTurn、只读 tool guard |
| `client.js` | Client 插件：入口、launcher、保存、只读徽标、历史折叠、回传对话框、handoff 卡片、任务 tab 清理 |
| `package.json` | bundle 导出、client inject 声明 |
| `CHANGELOG.md` | 2.3.x 变更记录（问题、根因、方案、验证） |
| `cordis.patch.yml` | bundle patch，插入 `side-discussion` 行 |
| `locale/en.json` | 插件市场显示信息（英文） |
| `locale/zh.json` | 插件市场显示信息（中文） |
| `icon.svg` | 插件图标 |
| `README.md` | 用户使用说明 |
| `PLAN.md` | 运行时演进选项与取舍 |
| `DESIGN.md` | 本文档 |
| `tools/` | 开发/验证脚本，不包含在 npm `files` 中 |
