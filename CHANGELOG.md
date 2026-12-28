# Changelog

**中文** · [English](https://github.com/Zaljun/dsh-side-chat/blob/main/CHANGELOG.en.md)

面向用户的版本变更。事故复盘、验证记录与内部设计细节不在本文件；维护者文档见仓库内 `design/`。

## 2.7.2 — 2026-12-28

### 兼容

- **适配 DSH `0.4.0-rc.1`（保持 `0.4.0-alpha.1` / `0.4.0-alpha.2` / `0.3.x` / `0.2.2` 全兼容）**：
  `engines.dsh` 保持 `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`，
  已覆盖 `0.4.0-rc.1` 与后续 0.4.x；客户端
  `localStorage['dsh.side-discussion.v1.children']` 键名与结构保持不变。
- **永久删除会话与停止事件协作**：监听 `workspace/session-stop`（同时兼容 `0.4.0-alpha.2` 的
  `{ sessionIds }` 与旧版 `{ sessionId }`）与 `workspace/session-deleted({ sessionIds })`。
  收到停止事件时在 `< 1.5s` 预算内取消运行中的侧聊回合（不保留排队 inbox）并 `handle.dispose()`，
  防止宿主 `deleteSession` 遭遇 `SessionAlreadyOwnedError` 或 3 秒释放超时；收到删除事件后
  清理内存状态并将状态行标记为 `deleted`，不再对已删日志发起无效归档。
- **启动回收优先走宿主持久化删除契约**：启动清理按能力探测
  `sessionPersistence.capabilities().delete` 与 `reserveDeletion()`，在 `0.4.0-alpha.2+`
  上通过保留删除完成原子移除并触发搜索索引刷新（同时继续清理 `session_projcache`）；
  遇到已被占用的会话（`SessionAlreadyOwnedError`）时跳过等待下次启动，在旧宿主或其他异常
  场景下平滑回退直接文件删除。
- **卸载刷盘保护**：按能力探测 Cordis `ctx.fiber.task()`，保护在途的 `state.json` 写入、
  单次归档与启动删除刷盘，旧版 Cordis 自动无感跳过。
- **验证范围说明**：已完成本地语法检查、8 个 smoke 套件（含新增的 `0.4.0-alpha.2` 单元测试
  与契约断言）、公开文档门禁与发布检查；并在本机 DSH `0.4.0-rc.1` 真机 GUI 上完成回归：
  44/44 GUI 主套件、模型/只读/冷恢复/界面探针 39 项、`QuoteSummary`/安全截断/`/status` 专项
  17 项，以及停止释放（9/9）、启动回收（7/7 + 7/7）与永久删除清理（8/8）；上一轮
  `0.4.0-alpha.2` 的同组回归也全部通过。详见
  `tests/RESULTS-2.7.2.md`。

### 修复

- **引用截断与 `QuoteSummary` 渲染**：加固 `insertQuote` 的 8,000 字截断逻辑——截断落在
  未闭合的代码围栏（```` ``` ```` / `~~~`）或展示数学块（`$$`）内时，在长度上限内自动补齐
  闭合标记，避免吞掉后续用户输入；`inputActions.insertQuote` 代理透传 `(quoted, summary)`，
  在引用 chip 与 v2 草稿中支持显示并持久化 `0.4.0-alpha.2` 的 `QuoteSummary`
  （`{ label, title, detail?, body }`），无 `summary` 时保持原有行为。
- **`/status` 模型可用性判定**：改用 `modelCatalogSource()`（优先 `modelController.catalog()`，
  回退 `sessionController.modelCatalog()`），修复在 0.3/0.4 上始终回报 `models.available: false`
  的问题。
- **团队任务板工具隔离**：根 guard 对所有侧边对话子级（含开启编辑权限后的线程与旧托管 `/start`
  线程）始终拒绝共享团队任务板工具 `team_task_create` / `team_task_list` / `team_task_get` /
  `team_task_update`，防止侧聊误改父会话的共享任务板。
- 更新 launcher 说明文案，移除过时的“0.3 起只含已完成回合”描述。

## 2.7.1 — 2026-12-24

### 兼容

- **支持 DSH 0.4.0 线**（当前 npm 上为 `0.4.0-alpha.1`）：`engines.dsh` 为
  `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`，继续保留 0.2.2 线、
  0.3.x 与 0.4.x 三档兼容。
- 0.4 要求把带历史的会话数据交给 `ctx.agents.createFromData()`：侧聊创建与另存为顶层会话
  都先经 `ctx.sessionData.create()` 创建可写数据，再启动 Agent。0.2.x 没有该服务，继续走
  `agents.create({ seed })` 回退；0.3.0-rc.4 起的新契约与 0.4 一致。
- 0.4 移除 `ChatSnapshot.legacy`：侧聊的 assistant 文本、提问上下文、入口选择与回传动作
  改为读取 `snapshot.order` / `snapshot.nodes.get(key)` 中的 `assistant-step` 节点，
  同时兼容 0.3 的旧节点形状。
- 子代理提供方移除已废弃的 `outputSchema` 能力声明。

### 修复

- **DSH 0.4 上创建侧聊返回 500**：错误为 `ctx.agents.create() starts an empty Session.
  Use ctx.agents.createFromData() to import or fork history.`；保存为顶层会话时同一路径也会失败。
- **DSH 0.4 上「回传到主会话」按钮不显示**：回传动作依赖已移除的 `ChatSnapshot.legacy`；
  提问预览、多轮回传选择器与回传卡片也会因此缺少文本。
- 同步验证 DSH 0.3.0-rc.4（与新会话数据契约的交界）和 DSH 0.2.2-rc.2 的回退路径。

## 2.7.0 — 2026-12-13

### 兼容

- **过渡版**：2.7.0 是 0.2.x 线的最后一个**特性版**（其后的 2.7.1 是兼容修补，继续支持
  0.2.x）。2.8.0 起只支持 0.3.x；0.2.x 用户停在 2.7.x（发布时同时提供 `legacy` dist-tag）。
- **一份包同时支持 DSH 0.2.2 与 0.3.x**：`engines.dsh` 为
  `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1"`。隔离宿主上的 GUI 套件各 **44/44**：
  `0.2.2-rc.2`、`0.2.2-rc.5`、`0.2.3-alpha.4`、`0.3.0-rc.1`。
- subagent 提供方同时声明两代契约：0.2.x 走 `prepareContinuable()`（返回含进行中回合的种子；
  0.2.2 的 `registerProvider` 要求 `start` 或 `prepareContinuable`），0.3 走 `continuable = true`
  （管理器按 `turn/end` 切已完成回合并创建子级）。0.3 忽略多余的 `prepareContinuable()`。
- 模型目录与切换维持双通道：0.2.2 用 `sessionController.modelCatalog()` + `agent.model.select()`，
  0.3 用 `modelController.catalog()` + `ctx.subagents.selectModelByUser()`，按能力探测选择。

### 变更

- **继承范围（0.3 起）**：0.3 的宿主契约只允许 subagent 管理器切出**已完成的回合**，所以 0.3 上
  侧聊不再带入进行中的回合；0.2.x 仍由插件提供完整种子，包含进行中的回合（冻结为 `interrupted`）。
  入口说明与徽标改为中性措辞（“会话历史”）。
- 子级描述符（`subagent/descriptor`）改由宿主在继承前缀之后写入，插件不再手工补写；
  旧的 legacy 线程修复逻辑保留，用于 2.6 及更早创建的线程。

### 修复

- 宿主 0.3 上插件整包被版本门禁拒绝、侧聊入口完全不出现的问题。
- **0.3 上模型选择器不显示**：0.3 把模型目录从 `sessionController.modelCatalog()` 移到
  `modelController.catalog()`。目录改用新服务（保留旧回退）；切换按子级归属分流——插件自建的
  子级走 `agent.model.select()`，管理器托管的子级走 `ctx.subagents.selectModelByUser()`，
  管理器不认识旧线程时回退到 Agent 通道。选择写入 `model/selection`，下一回合生效。
- **空白新会话没有侧聊入口**：0.3 的欢迎页输入框不渲染 `conversation.composer.dock`，
  入口同时登记到 `conversation.input.left`（仅在无回复且空闲时显示）。
- **页签指南两条「侧边对话」重名**：宿主 0.3 自带同名页签，插件启动页改为「开启侧边对话」。

## 2.6.0 — 2026-12-11

### 新增

- **回传 v2**：四种方式「告知 / 委托 / 提问 / 继续」。提问必须有明确问题；委托必须有任务与至少一条验收标准；继续预填主任务（可编辑），侧聊内容只作上下文；告知不唤醒主会话。摘要可编辑，只用于卡片，不进入模型文本；预览可选，发送由 Host 校验；送达是单向的，答案与结果留在主会话。
- **多轮选择器**：回传时可从侧聊已闭合的轮次里挑选上下文（最多 100 轮、单字段 20k、合计 200k）。
- **粘贴附件**：截图或文件可直接粘进 composer，与点选附件同一路径；8 个上限，单文件与合计大小校验。
- **生命周期与存储**：侧聊有 Open / Released / Closing / Closed 状态，支持 presence / close / status；关闭或保存后异步归档侧聊自有事件；下一次正常启动回收宿主旧日志，归档保留；侧边栏新增「侧聊归档」页（列表、搜索、只读 transcript、清理）。
- **离线 CLI**：`dsh-side-chat-prune`（dry-run / apply / backup / restore / import / mark-closed）。

### 变更

- 只读徽标改为「不写工作区」；白名单保留联网检索，移除 runtime inspection 与后台任务输出。
- 保存会标记 `savedAs` 并关闭源侧聊，保证只有一个可写副本；重复保存幂等返回已有分支。
- 回传对话框：四段式 Tab、摘要、验收标准、可选预览；发送成功后自动关闭，并在侧聊保留“已送达/已排队”通知。
- 回传对话框与卡片的控件对比度：未选中方式 Tab、选择器入口、预览按钮增加可见边框与浅色底；active Tab 加内描边，深色主题下不再与对话框底色混在一起。

### 修复

- 旧线程的 descriptor 位于 seed 前缀时，打开时补写到正确位置，历史与页签标题恢复。
- 归档标题优先使用会话最新标题，旧归档在启动时后台回填。
- 冷恢复后按 header + descriptor 双判据识别侧聊，避免漏判。

### 兼容

- 支持 DSH `>=0.2.2-rc.2 <0.3.0-0`；在 0.2.2-rc.5 与 0.2.3-alpha.4 上均通过 GUI 套件。
- 0.2.3 由宿主路由认证承担信任检查；插件侧另加 Origin/Host、安全头与 JSON 内容类型校验。

## 2.5.2 — 2026-12-07

- **安全**：回传、保存、停止、权限等路由增加会话归属校验；拒绝从侧聊再开侧聊。
- **安全**：刷新或关闭页面会撤销本次开启的编辑权限；Host 要求显式 `confirmed`。
- **修复**：主会话运行中的「告知」回传不再静默丢失；重复「继续」返回 409。
- 发布物料与文档对齐到已发布版本。

## 2.5.1 — 2026-12-06

- 引用 chip 改为原子行内对象：chip 内不可编辑，边界退格整块删除，蓝字不再串入正文。
- 右栏页签标题跟随首问更新。
- 空线程保存返回 409，不再生成空会话。

## 2.5.0 — 2026-12-06

- composer 升级为行内引用编辑器：框选文本生成可混排的引用 chip。
- 主会话运行中，入口回退到 composer 环境行，任意时刻只有一个入口。

## 2.4.1 — 2026-12-06

- 行内引用 chip 与正文混排、可删除、刷新后保留，发送后渲染为原生引用块。

## 2.4.0 — 2026-12-06

- 支持框选侧聊文本并插入到 composer 引用。

## 2.3.5 — 2026-12-06

- composer 草稿按线程保留，切换页签与刷新后可恢复；发送成功才清除。

## 2.3.4 — 2026-12-02

- 回答输出面白名单加入 `validate_dsh_ui` / `render_ui`。
- 文件可拖到面板任意位置添加附件；工具行控件尺寸与交互统一；暗色主题发送键可读。

## 2.3.3 — 2026-12-01

- 保存回退到持久会话日志：刷新或重启后仍可把侧聊保存为顶层会话。

## 2.3.2 — 2026-11-27

- 继承历史中的回传正文不再显示成本地用户输入。

## 2.3.1 — 2026-11-27

- 回传卡片只在所属主会话中渲染；侧聊的继承历史不再出现交互按钮。

## 2.3.0 — 2026-11-27

- 模型选择支持思考强度（reasoning effort）；无 reasoning 信息的模型隐藏该选项。

## 2.2.2 — 2026-11-27

- 回传卡片出现后隐藏原始正文，可用「显示正文 / 隐藏正文」切换。

## 2.2.1 — 2026-11-27

- 回传消息以 user source 落库，卡片在主会话中正常渲染；旧消息保持为原生上下文行。

## 2.2.0 — 2026-11-27

- 自定义 composer 支持附件：图片与普通文件，文件以只读路径交给模型。
- 请求体上限提高到 16 MiB，为编码图片留空间。

## 2.1.0 — 2026-11-27

- 入口改为立即创建空线程并打开正式聊天界面：composer 置底，只读/历史/保存/模型控件从一开始就可见；首问命名线程。

## 2.0.2 — 2026-11-27

- DSH 重启后旧侧聊可继续：冷恢复优先 `agents.resume`，并挂载父会话 preset。

## 2.0.1 — 2026-11-27

- 编辑徽标以 Host 状态为准，不再出现「Host 可编辑但 UI 显示只读」。
- 修正只读白名单计算，避免误隐藏 `read`。

## 2.0.0 — 2026-11-27

- 运行时重写：侧聊使用插件自建的隐藏 Session/Agent，Host 自己拥有 create/prompt/stop/save，不再经过 subagent manager，也不会向主会话投递 `subagent-settled` 通知。
- 保留入口、完整历史继承、保存为顶层会话、显式回传与默认只读边界。
