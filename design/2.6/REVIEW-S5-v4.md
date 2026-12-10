# S5 v4 复核记录（2026-12-10）

> 对象：`design/2.6/S5.md` v4（按 v3 评审修订后的版本）。
> 结论：**不通过。2 Blocker / 4 Major / 3 Minor；修订 v5 后重审，未通过前不进入实现。**
> 已确认成立：`openTabs` 并集语义、`workspaceRegistry.archivedSessionIds`、保存响应保留 `sessionId`、
> 回传自环、删除 30 分钟定时器、保存“创建即提交”的方向。

## 1. Blocker

| # | 发现 | 证据 | 必须怎么改 |
|---|---|---|---|
| B1 | v4 的持久保存标记依赖 `side-discussion/save-intent` / `side-discussion/save` 源日志事件，但这不是受支持的插件记录 | `dsh-session` 的未知持久事件必须走 `plugin:` 命名空间并调用 `appendPluginRecord`（`dsh-session/lib/index.js:1288-1343`）；`index.js` 只 import node 内置模块，`package.json` 没有 `@deepseek-ai/dsh-session` 依赖；用普通 `Session.append` 写非 `plugin:` 类型落在不支持的记录路径上 | 不依赖源日志自定义事件。改为**客户端预生成分支 sessionId + 持久行**：请求前写 `{state:'saving', branchSessionId}`；服务端用该 id 创建分支（现有 `agents.create` 已接受 `sessionId`）；启动只查这个 id，存在即可补完保存 |
| B2 | `agent/disposed` / `session/disposed` 路径只 cleanup，不把 lifecycle 置为 Released | `S5.md` §6.4 说 releaseChild 才设 released；§9 说事件路径只 cleanup；宿主主动 dispose 后 handle 消失但 lifecycle 仍是 open，`status`/`close` 判定不一致 | 事件路径 cleanup 后执行 `markReleased(childId)`（除非已 closed）；`cleanupChild` 始终保留 lifecycle；补“宿主 dispose 后 status=released”测试 |

## 2. Major

| # | 发现 | 影响 | 建议 |
|---|---|---|---|
| M1 | 保存前要求“源可写 + 写 intent”，会强制冷恢复一个 Released 侧聊；失败则保存失败 | 保存被不必要地绑定到源写路径；B2 的崩溃窗口没有解决，反而增加失败面 | 采用 B1 的 branchSessionId 方案：保存只读源事件，不需要写源日志；不要求源可写 |
| M2 | 启动恢复写“按 saveId 在最近保存的顶层会话里找分支”，但没有定义“最近”的范围、列表 API 或扫描成本 | 崩溃恢复不可实现或启动变慢；`saveId` 也未持久化到服务端 | 客户端持久行直接存预生成 `branchSessionId`；启动只查这个会话是否存在/可读，不扫描全部会话 |
| M3 | 关闭时等 `turn/end` 5 秒后仍保留 handle 并进入 Closed，回合可能继续跑 | 用户关闭后侧聊仍在后台执行；状态 Closed 但 agent 仍活动 | 超时后再次 cancel/强制 dispose；若仍失败，状态记为 closing 并重试，不能把仍在运行的 agent 当作已关闭；补超时仍运行的测试 |
| M4 | presence TTL 10 分钟仍会在“tab 开着但后台被冻结/节流”时释放内存 | 用户切回时冷启动，正是最初抱怨的卡顿；释放后 tab 仍开，状态为 Released | 取消 TTL 自动释放；只按 tab 移除/pagehide 释放；页面崩溃导致的泄漏交给宿主重启/卸载兜底。若要 TTL，需远大于后台节流窗口并明确风险 |

## 3. Minor

| # | 发现 | 建议 |
|---|---|---|
| m1 | 保存后其它窗口靠 30 秒 status 轮询；窗口可能在轮询前继续操作并收到 409 | 服务端在 Closed 后对 prompt/save/handoff 返回明确 `closed` 错误；客户端在窗口聚焦时立即 status；文档说明最多 30 秒窗口 |
| m2 | 现有客户端保存代码只打开 `result.sessionId`，不会关闭源 tab；v4 依赖客户端新逻辑 | 明确客户端改动：保存成功后关闭源 tab、写 `savedAs`；旧客户端保留 `sessionId` 但源 tab 残留，刷新后启动核对 |
| m3 | 测试表 S5-T15 的“重放客户端行 + 恢复 tab”仍按 saveId 扫描分支 | 改成持久行里的 `branchSessionId` 检查；补“branch 存在但 source 未关闭”和“branch 不存在”两种启动恢复 |

## 4. 通过条件

1. B1 改为预生成 `branchSessionId` + 客户端持久行；不再写源日志自定义事件。
2. B2 的事件路径补 `markReleased`；Released 有稳定载体。
3. M1/M2 随 B1 一并解决：保存只读源、启动只查一个 branch id。
4. M3 定义超时后的强制停止/重试与状态；M4 取消 TTL 自动释放。
5. 测试补：宿主 dispose 后 status、保存请求前崩溃/分支存在/分支不存在、关闭超时仍在跑、后台 tab 不被释放、旧客户端、跨窗口 409。

**结论：v4 方向正确，但 B1 的持久标记实现不可用、B2 的 Released 载体未闭合；修订 v5 后重审。**
