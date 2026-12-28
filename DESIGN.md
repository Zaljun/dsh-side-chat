# PLG-SideChat 插件设计文档

**中文** · [English](https://github.com/Zaljun/dsh-side-chat/blob/main/DESIGN.en.md)

- 版本：2.7.2
- 日期：2026-12-28（2.7.2（DSH `0.4.0-rc.1` 兼容修补，保持对 `0.4.0-alpha.1` / `0.4.0-alpha.2` 的兼容）；2.7.1 于 2026-12-24，2.7.0 于 2026-12-13，2.6.0 于 2026-12-11）
- 范围：当前实现（仓库 https://github.com/Zaljun/dsh-side-chat）
- 相关文档：[README.md](README.md)、[CHANGELOG.md](CHANGELOG.md)

## 1. 概述

PLG-SideChat 在主会话旁边开启一个隐藏的侧边对话。侧边对话从主会话的 durable 历史开始：
0.2.x 由插件提供完整种子（含进行中的回合，冻结为 `interrupted`）；0.3 起由 subagent
管理器按 `turn/end` 切出**已完成回合**，进行中的回合不计入。
默认不进入普通工作区列表；它可以在用户主动保存后成为普通顶层会话。
侧边对话的后续对话由 Host 自己驱动，不会自动回到主会话；只有用户
点击「回传到主会话」并在确认框中发送后，文本才会作为一条新消息进入主会话。
旧 managed-subagent 线程仍受其 settlement delivery 影响。

目标：

1. 继承主会话的模型可见历史（0.2.x 含未结束的回合；0.3 起由 subagent 管理器按
   `turn/end` 切前缀，未结束的回合不计入；见 §1 与 §4.2）。
2. 侧边对话隐藏、可保存为顶层会话。
3. 侧边对话的回复只通过显式确认回传。
4. 与已安装的 `dsh-better-sidebar` 共存，不占用其 tab kind、资源或槽位。
5. 入口位于主会话输入框上方、分支控件附近，且不干扰普通对话输入框。

非目标：

- 不自动把侧边对话的回复写入主会话（旧 managed 线程仍可能产生 settlement notice）。
- 不接管 Better Sidebar 的 `sidechat`、`files` 或 guide。
- 旧线程（managed 激活）仍需保存后才能稳定继续。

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
- launcher 内包含：继承说明/可继续、运行中/空白提示、问题输入框、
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
| Host 插件 | `index.js` | 注册 provider、create/save/handoff/生命周期/归档路由、识别与 firstOwnTurn |
| Client 插件 | `client.js` | 入口、launcher、保存/历史/回传控件、归档页、Better Sidebar 任务 tab 清理 |
| 侧边子会话 | 插件自建 | 隐藏、可续聊、按生命周期释放；旧线程由 subagent manager 托管 |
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
- `continuable = true`（0.3 契约：由 subagent 管理器创建并托管子级）
- `prepareContinuable(request)`（0.2 契约：返回完整种子；0.3 不会调用，且 0.2.2 的
  `registerProvider` 要求 `start` 或它）
- `capabilities = { agentOptions: false, agentPreset: false, depthLimit: false }`

两代宿主对 provider 的要求互斥，所以同一个对象同时声明两者：0.2.x 调
`prepareContinuable()` 拿 `buildSeed` 生成的完整种子；0.3 及 0.4 移除了该方法，改为按
`inheritsParentContext` 自行 fork 父级**已完成回合**（`forkAt` = 最后一个 `turn/end`）。
带历史建档走 `createSeededAgent()`：0.3.0-rc.4 起先 `ctx.sessionData.create()` 得到可写数据，
再交给 `ctx.agents.createFromData(data, ...)`；0.2.x 则保留
`ctx.agents.create({ seed, inheritedEventCount, meta.isSeeded })` 回退。
`buildSeed` / `openTurnClosers` 因此同时服务 0.2 的种子与「保存为顶层会话」。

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

### 4.3 创建路由

`POST /side-discussion/api/create`

请求：

```json
{ "parentSessionId": "session-...", "text": "第一个问题（可为空）" }
```

流程：

1. 校验字段；`liveAgent(parentSessionId)` 依次尝试 `agents.get` 和
   `sessionController.resolveAgent`；主会话不 live 返回 409。
2. 主会话本身是侧聊时拒绝（409 `nested-side-chat`）。
3. 组装 seed（父会话事件 + open-turn closers）与 descriptor（`provider: 'side-discussion'`）。
4. `createSeededAgent({ sessionId, seed, meta, agentOptions, setup })`（0.3.0-rc.4+/0.4 走
   `sessionData.create` → `agents.createFromData`，0.2.x 走 `agents.create`）；
   创建失败 500 `create-failed`。
5. 在 inherited 切点之后 append `subagent/descriptor`（位置错误会让历史 API 报
   `subagent descriptor is unavailable`）。
6. 登记 `readOnlyChildren`、应用 scoped restrict/guard、`captureChild`、`followup` 首问、
   计算 `firstOwnTurn`。

`POST /start` 保留给 2.0 之前的旧线程（`ctx.subagents.startActivation`，`delivery: 'caller'`），
新客户端不再调用。错误映射：主会话不 live 409 `parent-unavailable`；create 失败 500
`create-failed`；嵌套 409 `nested-side-chat`。

### 4.4 子会话日志读取

Host 不再保留全量日志镜像。保存/回传需要 child 的 header 与事件时：

- 先取 live child 的 `session.snapshotEvents()`；
- 否则通过 `sessionPersistence.open(childId, 'read')` 读取持久日志与 header；
- 读句柄不恢复 Agent、不依赖父会话或 preset 可解析，也不改变子会话。

身份识别只看 header `origin/parentSession` + 日志中的本插件 `subagent/descriptor`，
命中后缓存 childId；保存出的顶层会话没有 `origin`/`parentSession`，不会被误判。

### 4.5 Save 路由

`POST /side-discussion/api/save`

请求：

```json
{ "childSessionId": "...", "parentSessionId": "..." }
```

流程：

1. 优先使用 live child 的 `session.snapshotEvents()`；否则通过
   `sessionPersistence.open(childSessionId, 'read')` 读取持久日志，header 与 events
   都取自该句柄；仍无日志返回 409 `child-unavailable`。
2. 空日志或没有 child 自己的消息返回 409 `child-empty`。
3. `buildSeed(events)` 得到平衡 seed。
4. 解析 `header.agentPreset`，准备 preset mount。
5. 读取 `agentDefaultModel.currentSelection()`，作为新会话默认 provider/model。
6. `createSeededAgent({ sessionId, seed, meta: { cwd, isSeeded: true, agentPreset },
   agentOptions, setup })`（同样使用 0.3.0-rc.4+/0.4 的 `createFromData` 路径或 0.2.x 回退）。
7. 根据父会话找到 workspace，`workspace.attachSession(sessionId)`；失败仅
   warn，不阻断保存（保存会话仍可落在 Ungrouped）。
8. 记录 `savedAs[childId] = sessionId` 并关闭源侧聊；再次保存幂等返回已有分支。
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
- 校验上限：context 200k、question/task/mainTask 20k、constraints 5k、acceptance ≤20 条/合计 20k。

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

`handoff-continue`（卡片上的「让主会话处理」）：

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
> 409 `already-active`。本版只改载荷/渲染/预览，没有改这两条路径。

### 4.6.1 Transcript（多轮选择器）

`POST /side-discussion/api/transcript`

```json
{ "childSessionId": "session-...", "parentSessionId": "session-..." }
```

- 只读：`childIdentity` + `requireSideChat`；不 `resolveParentAgent`、不 `touch`、不 append/followup、
  不冷恢复；作为 `methods` 的一项自动继承四层栅栏；`sessionIdField` 限制 id。
- cut：live/stored 的 `inheritedEventCount`；缺失时退回最后一个
  `session/end-seed {inherited:true}` 的 `seq + 1`；仍缺失 **fail-closed**：
  `{ turns: [], cutKnown: false }`，绝不按 0 扫 seed。
- 只返回 `seq >= cut` 的**已闭合**轮（有 `turn/end`）；开放尾轮不返回并置 `openTurn:true`。
  每轮 user 文本来自 `source.kind==='user'`（排除 handoffSource/handoffId、runtime/steering、
  纯附件）；assistant 取该轮**最后一条** assistant 消息，若它无 text 就是空，不回退更早旁白。
- 尾部最多 100 轮 / 单字段 20k / 总 200k；`index` 是全局 own 序号（计数不受保留窗口限制），
  `turn` 是绝对 turn；`omittedTurns`/`truncatedFields` 供 UI 标记。
- 读取类路由不写审计；正文不落日志。
- 卡片摘要：客户端发 `类别 · 内容`；Host 空/旧客户端 fallback 按 intent 选
  `question/task/mainTask/context`，`summaryLine` 跳过 transcript 标签并取最后 Assistant
  （空则最后 User 块首行）；非空用户摘要原样取首行；continue 卡片用 mainTask 重算。
- 发送门禁：预览改为可选展示；发送直接 delivery，由 Host 校验；原方案的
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

**2.0 显式编辑 opt-in**：默认仍只读；策略徽标是可点击按钮。开启时客户端先弹
原生确认框，Host `POST /side-discussion/api/set-editable` 要求
`confirmed: true`，随后 dispose 该 child 的 scoped `restrict`/`guard` 并把
childId 加入 `editableChildren`，root guard 对该 child 放行工作区写工具
（但共享团队任务板工具 `team_task_create` / `team_task_list` / `team_task_get` /
`team_task_update` 在 root guard 中始终拒绝，避免侧聊及旧托管 `/start` 线程
改写父会话任务板）；关闭时重新 apply 只读限制。权限不持久化到磁盘，插件重载/DSH 重启后恢复默认只读。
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
- 四层栅栏：
  1. 宿主准入 `hostRejection`：0.2.2 有 `requestRejection` 就调用并把它的状态码原样返回
     （401/403/503 不合并）；0.2.3 没有该方法，由路由的 `auth:'required'` 承担认证；
  2. 插件侧 `sourceMismatch`：`Sec-Fetch-Site` 不是 `same-origin`/`none`、`Origin` 与 `Host`
     不一致、`Origin: null`、或 `Origin` 不是 http(s) → 403；
  3. 安全头 `x-dsh-side-discussion: '1'` 缺失 → 403；
  4. `content-type` 不是 `application/json` → 415 `unsupported-media-type`。
- 归属：`prompt` / `stop` / `set-editable` / `select-model` / `save` / `handoff` /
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

- 模型选择（0.3/0.4 适配）：
  - 目录：`ctx.get('modelController').catalog()`（0.3/0.4 的服务 `modelController`，namespace `models`）；
    0.2 回退 `sessionController.modelCatalog()`（`/models` 与 `/status` 共用同一能力探测）。两者同形：
    `{ default, groups: [{ id, name, models: [{ id, name, reasoning }] }] }`，composer 直接渲染。
  - 切换：本插件自己 `agents.create()` / `agents.createFromData()` 创建的子级走 `agent.model.select()`（追加 durable
    `model/selection`）；subagent 管理器托管的子级走 `ctx.subagents.selectModelByUser()`（目录校验 +
    持久化屏障）；管理器以 `subagent/unauthorized` / `not-resumable` 拒绝时回退到 Agent 通道，
    兼容 2.6 及更早创建、管理器不认识的旧线程。
  - 生效：子级 `model/selection` 是投影源，下一回合的 `request/header.config` 采用新路由
    （`tests/e2e` 之外的回合级探针验证）。

### 4.9 生命周期、存储与归档

**生命周期**：每个侧聊在 Host 内存里有 `open` / `released` / `closing` / `closed` 四态。
`presence` 由客户端在打开/关闭 tab 时上报（10 分钟 TTL，只作建议：别的窗口仍持有 tab 时不终止）；
`close` 只作用于 tab 已关闭、无运行回合、无排队 handoff 的侧聊；保存成功会把源侧聊标记
`savedAs` 并关闭。插件卸载、`agent/disposed`、`session/disposed` 时清理 per-child 表；
同时监听 `workspace/session-stop`（兼容 `0.4.0-alpha.2` 的 `{ sessionIds }` 与旧版
`{ sessionId }`）与 `workspace/session-deleted({ sessionIds })`：停止事件在 `< 1.5s`
预算内取消运行中的侧聊回合（不保留排队 inbox）并 `handle.dispose()`，避免宿主删除会话
触发 `SessionAlreadyOwnedError` 或 3 秒释放超时；删除事件清理内存表并将状态行标记为
`deleted`，不向已删日志发起无效归档。不提供"关闭即删、自动找回"；关闭只代表释放内存与后续归档。

**状态登记**：`<DSH_HOME>/side-discussion/state.json` 是插件自有的 closed 登记，单一写者
（串行队列 + tmp/fsync/rename；在支持 Cordis `ctx.fiber.task()` 的宿主上自动登记卸载
刷盘保护）。每行记录 `parent` / `closedAt` / `savedAs` / `reason` /
`pendingDelete` 等；启动时把 closed 行回灌为 `lifecycle=closed` + `savedAs`，并写
`runtime/<pid>-<host>.json` 标记本进程存活。

**归档**：关闭（或保存关闭源）后，Host 异步把侧聊**自有事件**（marker 之后，不含父会话副本）
写成 `<DSH_HOME>/side-discussion/archive/<childId>/`：`own.jsonl.zstd`、`transcript.txt`、
`meta.json`（parent/cut/title/model/ownSha256/adopted）、`manifest.json`（sha256/bytes）。
归档失败标 `failed` 且不删源；`savedAs` 分支可读时标 `skipped-saved`。

**启动回收**：下一次正常启动时，只删除 `state=closed + pendingDelete +
verified archive`（或无保存源的分支）且无 live handle 的行：先重算 ownSha，过期转 `stale`；
在 `0.4.0-alpha.2+`（`sessionPersistence.capabilities().delete === true`）上通过
`reserveDeletion()` + `reservation.delete()` 原子删除并即时触发搜索索引刷新（同时清理
`session_projcache`；遇 `SessionAlreadyOwnedError` 则跳过等待下次启动，其他异常回退
直接删除），旧宿主保持 Web 路由注册前的同步删除。随后异步重归档 pending/failed/stale。
没有登记行的旧侧聊只作 `adopted` 归档，不自动删除；归档页提供显式清理按钮（下一次启动生效）。

**归档页与路由**：`archive-list` / `archive-search` / `archive-read` / `archive-delete`；
`archive-delete` 只做标记（closed → pendingDelete，adopted → deleteRequested），presence
仍开时 409。侧边栏 **侧聊归档 / Side chat archive** 页提供列表、搜索、只读 transcript、
adopted 清理与父会话链接。

**离线 CLI**：`dsh-side-chat-prune`（`tools/prune-sidechats.cjs`）保留为运维逃生口：
`--dry-run`（默认）/ `--apply` / `--yes` / `--force` / `--process-name` / `--backup-dir` /
`--restore` / `--import` / `--mark-closed` / `--mark-closed-all`；live runtime marker 即使
`--force` 也硬拒；跳过 archive-managed 行；完整备份含 sha256 manifest；在 DSH
`0.4.0-alpha.2+` 上离线删除的会话会在下一次启动时由 SQLite 搜索索引自动对账清理。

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
| `conversation.input.left` | `side-discussion-readonly` | 28 | 子会话「不写工作区」策略徽标 |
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
  - 源侧聊标记 `savedAs` 并关闭（单一可写副本）；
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
- **预览（可选）**：发送不再依赖预览；展开「浏览主会话将看到的内容」时调用 `handoff`
  的 `dryRun:true`（body 白名单，无 `confirmed`/`content`/`summary`/`handoffId`），
  显示主会话将看到的确切 `text`；改字段立即作废旧预览；发送由 Host 校验（旧 Host 400 →
  提示刷新，留在对话框）；
- 确认文案按意图分段（inform/continue 说明围栏内只是背景；ask 说明问题由主会话回答；
  delegate 说明主会话会执行并回报）；不暗示对未来工具/审批的预授权；
- 发送调用 `handoff`，body 带 `v:2`、`intent`、`payload`、`summary`、可选 `mainTask`、
  `confirmed:true`；inform/continue 显示已送达/已排队后 1.2s 关闭；ask/delegate
  不自动关闭，显示「回答/结果在主会话；侧聊不会自动收到」并引导保存，不做轮询/已回答；
- 旧 Host 的预览会回 400 `confirmation-required`/`bad-request` → 提示刷新/重启，
  不发送；响应缺 `v===2` 同理；
- 覆盖层：`shell.overlay`，`role="dialog"`，`aria-modal="true"`，背景点击/取消/Escape
  关闭，发送中禁用；移除了快捷发送。

**多轮选择器**：`context` 下方 `从侧聊选择对话`；调用只读 `transcript`，按轮展示
自己的已闭合 user/assistant 卡片，多选后按 `Turn N`/`User:`/`Assistant:` 拼接（内容逐行缩进），
默认只选 `openForward` 传入的当前 turn；找不到则不默认选；替换/追加；`existing+built` ≤200k；
插入后强制重新预览。`cutKnown:false` 禁用选择器、手工合并；`openTurn` 只提示；旧 Host 404
提示手动合并。卡片是纯文本节点，不做 Markdown/HTML 渲染。

**摘要/工具/关闭**：摘要显示为 `类别 · 内容`（告知/提问/委托/继续），多轮取最后 Assistant
（空则最后 User 块首行），continue 用 mainTask 重算；手改冻结，清空/恢复自动，预览面板显示
实际卡片摘要。`从侧聊选择对话`/`浏览主会话将看到的内容` 原位升级为品牌色 `sd-tool-button`，
两面板可收起；任意 intent 成功后 1.2s 关闭对话框，侧聊 composer 保留持久通知
（已送达/已排队 + 回答在主会话），卡片 continue 预览折叠。

**可选预览/UI 收尾**：预览不再是发送门禁；发送只要求本地字段合法 + 确认
（`sendGateState`），直接 delivery 由 Host 校验（旧 Host 400 → hostOutdated，留对话框）；
预览保留为可选「浏览主会话将看到的内容」，无 `*`/必选提示；ask/delegate 增加紧凑确认行
（将提问/将执行+验收数）；`sendingRef` 防双击，preview 响应发送中丢弃，continue 的
mainTaskBusy 禁用发送。验收“删除”不换行；限制条件为轻卡片+可选 chip；摘要标签与
「自动：类别+内容；清空仍自动」同行。摘要下方另有「摘要只用于卡片显示，不会作为回传内容
发给主会话」说明；这取代了早先的必选预览。

**Tab/验收/卡片文案**：回传方式 Tab 顺序按用户要求为「告知 → 委托 → 提问 → 继续」，
四等宽 38px 分段（圆点+active 品牌浅底，窄屏 2×2），Tab 下方显示方式说明。委托的验收标准
保留必填，标签「验收标准（必填）」，加可检查/至少一条说明与示例 placeholder；输入框与
删除按钮同高 30px。主会话 inform 卡片主按钮「让主会话处理」，提示区分“不点=上下文 /
点击=立即处理”，确认「确认让主会话现在处理这条回传？」，次级「显示回传内容」；
主按钮品牌浅底、次级链接弱化。

**视觉降噪**：对话框改为 head/body/footer 五区（600px、body 滚动、footer sticky、
1px 分隔线）；textarea/input 用 layer-2；选择器入口并入「侧聊内容」标签行 ghost 按钮；
预览按钮降为 28px ghost；限制条件改透明虚线 32px 折叠行。卡片次要按钮改可见 ghost
（描边/layer-1/主色/图标、左对齐），主按钮 28px 品牌浅底，完成态 success 小徽标。
控制按钮共用 dialog 的 `--sd-control-border/bg`（label-primary 28%/6%）；未选中 Tab/
选择器/预览按钮有可见边框+浅底，active Tab 品牌 14%+内描边。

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
- `intent === 'inform'` 且未继续时，显示「让主会话处理」：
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
- 策略徽标 `sd-readonly-badge`：在子会话输入框左侧显示「不写工作区」，可点击；
  点击后弹原生确认框，确认后切换为「可编辑」，再点关闭；保存为顶层会话仍是
  不受只读 guard 限制的逃生口；
- composer 工具行统一 **24px 高 / 6px 圆角 / 11px 字号**（策略徽标、历史、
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
  点击时调用当前 Session 的 `inputActions.insertQuote(text, summary?)`；
- 自定义 composer 是 **contenteditable 行内编辑器**（2.5.0），挂载期间临时替换
  `inputActions.insertQuote` 并透传 `(quoted, summary)`：选区变成行内引用 chip
  （`“` 图标 + 蓝色正文 + 单行省略，`×` 悬停出现；存在 `0.4.0-alpha.2` `QuoteSummary`
  时行内展示 `label + body`，tooltip 展示 `title / detail / body`），插到当前 caret
  （未聚焦时用保存的 Range，无 Range 时追加到末尾），返回 true 让宿主按钮继续
  `clearSelection()` / `dismiss()`；卸载时恢复原方法。patch 按 Session 生效
  （每个 input shell 自有 actions），不影响主会话或其他 side chat tab；
- chip 与宿主 `QuotePreview` 同构：`span[data-sd-quote][contenteditable=false]`
  + `span.sd-sidechat-quote-source`（`data-quote-preview-text`），并按需通过
  `data-sd-quote-summary` 保留可选 `QuoteSummary`；引用正文是纯文本，不能在 chip 内
  编辑；Backspace 在 chip 边界整块删除；
- 编辑器以 segments 持久化（`{v:2,segments}`，每条 quote 可选携带 `summary`，写入同一
  草稿键）：文本与 quote 交错、旧纯文本自动迁移、300ms 防抖、`pagehide` flush；上限
  `MAX_QUOTES = 8`、单条 `MAX_QUOTE_CHARS = 8000`、总量 `MAX_QUOTE_TOTAL_CHARS`；
  超出单条上限的截断会检测未闭合的代码围栏（```` ``` ```` / `~~~`）与展示数学块
  （`$$`），在长度上限内自动补齐闭合标记，避免后续用户输入被吞入引用块；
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
  H->>H: live child ? snapshot : persist log
  H->>H: buildSeed / resolve preset
  H->>A: createFromData(sessionData.create(seed))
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
    U->>C: 点击「让主会话处理」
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
- 新线程的后续输入走插件自有 `prompt` 路由；只有旧 managed 线程仍走
  DSH 的 `subagents/prompt` 路径。

## 9. 安全与边界

- Host 路由只接受同源、通过四层栅栏的请求（宿主准入 + Origin/Host + 安全头 + JSON），
  未认证请求返回 401/403。
- 请求体限制 16 MiB，只解析 JSON，错误使用稳定 code。
- 不自动把任何内容写入主会话：`delivery: 'caller'`；回传必须经过
  `SideDiscussionForwardAction` + 确认对话框 + 用户点击发送。
- **默认只读**：Host 在 child 创建时登记；root `ctx.tools.guard` 对 side-chat child
  只放行 `READ_ONLY_TOOLS`（含 `web_search`/`web_fetch`，不含 `cordis_inspect_*`/
  `job_output`），其余 `edit`/`write`/`bash`/`terminal_*`/`send_message`/`subagent*`
  等一律拒绝；child 创建后再做 scoped `restrict` + `guard`。该边界不依赖 prompt。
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
| 历史折叠依赖 `data-chat-turn` | DSH 升级后选择器可能失效 | 升级时检查 Chat 分组标记 |
| 自动任务 tab 事后关闭 | 可能短暂闪动 | 关闭 Better Sidebar 对应设置 |
| 入口只在最新回复动作行 | 运行中看不到入口移动；滚到很旧历史时可能回到 dock 兜底 | 设计如此；空白会话走 dock 兜底 |
| 只读 allowlist 可能漏掉新只读工具 | 新版本新增的只读工具默认被拒绝 | 升级时检查并加入 `READ_ONLY_TOOLS` |
| 冷恢复的 scoped restrict | 冷恢复后写工具可能仍显示，root guard 保证执行被拒绝 | resume 后重新 apply（生命周期回收已覆盖） |
| 回传不回流 | 答案/结果留在主会话，侧聊不接收 | 产品设计；保存为顶层会话，或从主会话新建侧聊 |
| handoff source 依赖 durable source 字段 | 若未来版本剥离未知 source 字段，卡片退化为普通消息 | 卡片按 `handoffId` + `handoffSource` 匹配；缺失时返回 null |
| 旧 handoff 消息没有卡片 | 2.2.1 前的 `plugin:*` source 不迁移 | 新建 handoff 才走 user source + 卡片 |
| 确认不是密码学证明 | 恶意同源请求仍可带 `confirmed: true` | UI 防误触，不是对抗性安全边界 |
| 保存后打开失败仍提示保存失败 | 会话其实已创建 | 重新从列表打开 |
| 回传基线不持久化 | 页面刷新前的旧回复不能回传 | 刷新后只回传新回复 |

## 11. 验证

自动与手工验证的入口在 `tests/`：`TEST-PLAN.md`（发布门禁）、`TEST-CASES.md`（2.6.0 用例）、
`RESULTS-2.6.0.md` / `RESULTS-2.7.0.md`（自动结果）、`SCENARIOS-HANDOFF.md`（手工回传场景，已执行）。
本文件不再保留逐版本的验证日记。

## 12. 演进方向

- 2.7 候选：侧聊生命周期 UI（已保存/已归档状态）、导出/分享、子会话搜索、指标。
- 回传保持单向；不做跨线程自动回流，除非出现真实使用证据。
- 只读边界维持现状（可联网、不写工作区）；严格模式与 SSRF 拦截留待后续评估。

## 13. 文件清单

| 文件 | 说明 |
| --- | --- |
| `index.js` | Host：provider/seed、19 个方法、生命周期与存储归档、只读 tool guard |
| `client.js` | Client：入口、composer、保存、徽标、历史折叠、回传对话框/卡片、归档页 |
| `package.json` | bundle 导出、client inject、`bin`/`files` |
| `tools/prune-sidechats.cjs` | 离线清理 CLI（`dsh-side-chat-prune`，随包发布） |
| `CHANGELOG.md` | 版本变更记录 |
| `cordis.patch.yml` | bundle patch，插入 `side-discussion` 行 |
| `locale/en.json` | 插件市场显示信息（英文） |
| `locale/zh.json` | 插件市场显示信息（中文） |
| `icon.svg` | 插件图标 |
| `README.md` | 用户使用说明 |
| docs/diagrams/*.png | 生命周期图与使用路径图（中/英，随包发布） |
| docs/preview.svg、docs/preview.zh.svg | 详情页功能图（真实截图拼贴，中/英；源文件 docs/assets/preview-collage*.html，由 	ools/render-preview.cjs 生成） |
| `docs/guide/`、`docs/assets/` | 三场景使用指引与演示图/动图（仓库内，不随 npm 发布） |
| `screenshots.json` | 市场画廊清单（仓库根，registry 夜间任务读取） |
| `DESIGN.md` | 本文档 |
| `design/` | 维护者设计/评审文档（仓库内，不随 npm 发布） |
| `tests/`、`tools/smoke-*.cjs` | 开发/验证脚本（不随 npm 发布） |
