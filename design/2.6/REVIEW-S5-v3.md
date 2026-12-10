# S5 v3 评审记录（2026-12-10）

> 对象：`design/2.6/S5.md` v3（生命周期、关闭与内存回收）。
> 范围：生命周期状态机、保存事务、关闭路径、presence 内存回收、卡顿修复、测试方案。
> 结论：**不通过。** 2 个 Blocker、7 个 Major、5 个 Minor；修订 v4 后重审，未通过前不进入实现。

## 1. 评审依据

- S5 v3 正文与根目录 `PLAN-2.6.md` 的 B-04 / D-11 / R-04。
- 当前实现 `index.js` 的 save / stop / cleanup / childIdentity 路径。
- 宿主 0.2.2 与 0.2.3 包内的 `dsh-workspace`、`dsh-session`、`dsh-client-ui-sidebar-right`。
- 已确认：`ctx.sidebarRight.openTabs` 在 0.2.2 和 0.2.3 都是所有 session 的并集，
  `SidebarTabInventory` 按 session 持久化 tab，`show(sessionId)` 不删 tab；切换主会话不会被误判为关闭。

## 2. Blocker

| # | 发现 | 证据 | 必须怎么改 |
|---|---|---|---|
| B1 | 保存失败后的“删除/忽略新会话”没有宿主 API，回滚不可实现 | S5 §4.2 第 3 步、§4.3 假设可以删除；0.2.2/0.2.3 的 `workspaceRegistry` 只有 `archiveSession`/`unarchiveSession`，`dsh-session` 与 `sessionController` 没有公开的会话删除接口 | 不设计回滚。先校验源数据，再把“创建顶层会话”当作唯一提交点；创建后校验失败只能保留并标记异常（或归档），不能承诺删除；测试改为“部分失败”语义 |
| B2 | Closed 与 `savedAs` 不持久；崩溃/刷新可能让已保存的源侧聊回到 Open，重复保存 | S5 §3 要求 Closed 无出边，§4.2 只用客户端映射 + 服务端内存记录 `savedAs`；宿主 `SidebarTabInventory` 把 tab 持久化在 localStorage，重启会恢复 | 增加持久化保存标记（源日志事件或插件自有持久状态），在创建分支前写入；启动时若发现标记则关闭源 tab/保持 Closed；补“保存成功后崩溃再启动”测试 |

## 3. Major

| # | 发现 | 影响 | 建议 |
|---|---|---|---|
| M1 | 关闭时“先 cancel 再释放”没有等待语义；`agent.cancel()` 只是同步请求 | dispose 可能与回合收尾竞争，丢失最后的 session 事件或让 handoff 半途而废 | 明确等待 `turn/end` 或 `dispose()` 完成；定义超时与强制释放；补关闭时在跑的测试 |
| M2 | Released 状态没有数据载体 | `cleanupChild` 会删 handle，状态只剩 Open/Closed；“tab 开着但内存不在”无法在 `status`/`close` 中稳定判定 | 增加 `releasedChildren`/`closedChildren`，或定义 `deriveLifecycle(childId)`；`status`/`close` 都走同一判定 |
| M3 | 保存响应字段与现有客户端不兼容 | 客户端现在读 `result.sessionId`；S5 写成 `{savedSessionId, sourceClosed}` 会破坏保存 UI | 保留 `sessionId`，追加 `sourceClosed`（可选别名 `savedSessionId`）；同步客户端与 smoke |
| M4 | 新路由的归属/鉴权没有写清 | `close` 是破坏性操作，`status` 会返回权限/模型；`presence` 可被伪造 | `status`/`close` 必须 `requireSideChat` + parent 校验；`presence` 仍走 S1 的 auth/自定义头/Origin 校验并限制数组长度；补错误码与测试 |
| M5 | 用 `openTabs` diff 判定关闭，可能被“创建/替换 tab / 父会话 forget”误触发 | 新建侧聊或 `replaceTab` 会短暂移除旧 tab；父会话关闭会移除整组 tab | 在 `openResource`/`replaceTab` 期间抑制 close；延迟复核；父会话 forget 单独走父会话结束路径；补假阳性测试 |
| M6 | pagehide 的 presence 上报没有考虑 S1 自定义头 | `sendBeacon` 不能带 `x-dsh-side-discussion`，会被 403；TTL/心跳在后台节流时可能误释放 | 明确用 `fetch(..., { keepalive: true, headers })`；补 pagehide、TTL 过期、后台节流测试 |
| M7 | 保存后关闭源侧聊的跨窗口语义不完整 | 服务端关闭后，其它窗口里的源 tab 仍在；用户可能继续操作并收到 409 | 定义广播/轮询/状态核对：其它窗口在下次 status 或 tab 激活时关闭源 tab；补多窗口保存测试 |

## 4. Minor

| # | 发现 | 建议 |
|---|---|---|
| m1 | 身份缓存的安全边界未写清 | 明确只缓存 header/kind/cut，不缓存可变的权限状态；缓存 miss 仍走完整校验；补归属测试 |
| m2 | `SIDE_DISCUSSION_PRESENCE=0` 的回滚语义未定义 | 明确“只保留显式关闭/卸载清理”，不会自动释放 |
| m3 | 父会话归档清理只写了“检查”，没有写具体 API | 使用 `workspaceRegistry.archivedSessionIds`（0.2.2 已验证存在）；覆盖“无 workspace”的父会话 |
| m4 | 测试方案缺少新路由的安全用例 | 补 presence/close/status 的 401/403/415、超长 body、错误 parent |
| m5 | 保存响应的旧客户端兼容没有测试 | 旧客户端忽略 `sourceClosed` 仍能打开保存结果；源 tab 可能残留，需文档说明 |

## 5. 通过条件

1. B1 改成“创建即提交”，不再依赖删除；失败语义明确。
2. B2 增加跨重启的持久保存标记，Closed 不因刷新回到 Open。
3. M1–M7 全部有明确设计或测试；M2 的状态载体落到代码结构。
4. 测试方案补：保存成功后崩溃重启、多窗口保存、tab 替换/父会话 forget、presence pagehide/TTL、新路由安全、旧客户端响应。
5. 修订后重新评审；未通过前不进入实现。

## 6. 复评建议

- 先改 B1/B2，再改 M1–M3；M4–M7 可以和测试方案一起补。
- v4 评审只复核差异与测试，不重复已确认的 openTabs/archivedSessionIds 事实。
