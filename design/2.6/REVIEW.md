# 2.6 设计评审记录（Round 1）

> 评审对象：`design/2.6/S1.md`…`S6.md` v1。三份独立评审：架构/宿主 API、安全与隐私、测试覆盖。
> 评审结论 → v2 修订 → 本轮自检通过；实现与测试在后续轮次完成。

## 1. 评审结论（v1）

| 切片 | 架构/宿主 API | 安全 | 测试 | 总判定 |
|---|---|---|---|---|
| S1 | PASS WITH CHANGES | Changes required | PASS WITH CHANGES | 修后通过 |
| S2 | **FAIL** | Changes required | **FAIL** | 重写 |
| S4 | PASS WITH CHANGES | Changes required | PASS WITH CHANGES | 修后通过 |
| S5 | **FAIL** | Changes required | PASS WITH CHANGES | 重写关键段 |
| S6 | PASS WITH CHANGES | Minor changes | PASS WITH CHANGES | 修后通过 |

## 2. Blocker / Major 与处置

### S1

| # | 评审意见 | 级别 | 处置（v2） |
|---|---|---|---|
| 1 | `sourceMismatch` 先判 Origin 再判 sec-fetch-site，Origin 缺失的跨站请求放行；Host 缺失也放行 | Major | 先判 `sec-fetch-site`；`Origin:null`/非 http(s) 拒；Host 缺失拒 |
| 2 | 丢 `requestRejection` = 丢登录凭证栅栏；0.2.2 根本没有 `auth` 字段 | Major | 能力探测：`requestRejection` → `admit` → 本地校验；注册显式 `auth:'required'` |
| 3 | `req.pause()` 会让现有 fake 抛错 | Major | `req.pause?.()`；fake 补 `pause` |
| 4 | 401 回 `forbidden`；413 destroy 早于写完 | Minor | 401→`unauthorized`；415 新增；`res.once('finish')` 后 destroy |

### S2（重写）

| # | 评审意见 | 级别 | 处置（v2） |
|---|---|---|---|
| 1 | `classifyChild` 取所有 end-seed 的 max，冷恢复尾部 `end-seed {}` 会把原生线程误判 legacy | **Blocker** | 改用精确 `inheritedEventCount`；缺失时只认 `inherited===true` 的 marker；T2 固定 restore 形状 |
| 2 | v1 断言"补写 descriptor 无效"错误：`validateAddress` 读 last-wins 投影 | Major | v2 改为**先修复**（append after cut）；失败才 409 + 另存 |
| 3 | 守卫/所有权不能收窄到 native，否则 legacy 失去只读 | **Blocker** | `isOwnedChild`（有本插件 descriptor 即算）用于守卫与 nested 判断；classify 只用于路由 |
| 4 | `readStoredChild` 没有 `inheritedEventCount` | Major | 返回值补 `inheritedEventCount` |
| 5 | `parentSessionId` 可选，冷恢复校验可绕过 | Minor | 所有子会话路由强制 parent；`parentMatches('')=false` |
| 6 | 冷恢复后 header 复查是死代码 | Minor | 保留 pre-check；resume 后只做断言 + warn |

### S4

| # | 评审意见 | 级别 | 处置（v2） |
|---|---|---|---|
| 1 | "移除 3 项"实际列了 4 个工具 | Major | 改为 4 项（24→20），断言精确集合 |
| 2 | `tests/e2e/ag.e2e.cjs:80` 断言旧文案"只读" | Major | 列入改动清单；TEST-CASES D1/D5 同步 |
| 3 | 保留 `session_*` + `web_*` 是外发通道，文案未披露 | Major | `readonly.title`/Host reason 写"读到的内容可能被发送给搜索/抓取服务"；接受为显式残留风险 |

### S5（重写关键段）

| # | 评审意见 | 级别 | 处置（v2） |
|---|---|---|---|
| 1 | `agent.ctx.on('agent/disposed')` 收不到（scope 先拆后发） | **Blocker** | 监听插件 ctx（宿主同款做法）；L2 验证；sweep/卸载兜底 |
| 2 | dispose 失败仍先删 restriction，留下可写窗口 | Major | 先 `await dispose()`；失败重装只读、保留 handle；成功后才清 |
| 3 | 排队 handoff 的 child 不应释放 | Minor | `handoffChildIds` 集合 |
| 4 | env 名不一致、`IDLE=0` 语义、测试钩子位置 | Minor | 统一 `SIDE_DISCUSSION_*`；0=关闭；钩子挂在 apply 内 |

### S6

| # | 评审意见 | 级别 | 处置（v2） |
|---|---|---|---|
| 1 | Host 校验在 `ensureChildAgent` 之后，坏请求会先恢复 child | Major | 校验提前到读 attachments 后、ensure 之前 |
| 2 | 15 MiB 编码 + 文本可能超 16 MiB body | Minor | 改 14 MiB |
| 3 | 静默截断 = 少发；应整批拒绝 | Minor | 全有或全无 |
| 4 | `smoke-client.cjs:155` 断言 `.slice(0, 8)` | Major | 替换为 `planAttachments`/常量断言 |
| 5 | 合计用 `file.size` 不准；name 未清洗；`fileBusy` 未挡 | Minor | 用 `data.length`；Host 清洗 name；`fileBusy` 早退 |

## 3. 评审未覆盖 / 仅 L2 可验

- 0.2.3 的 `admit`/`auth` 真实行为、跨域 403（需真实宿主 + 登录态）。
- `agent/disposed` 在插件 ctx 的真实投递（smoke 只证 wiring）。
- 旧线程 descriptor 修复在真实日志上的效果（无现成 fixture，需手工构造或用 e2e 会话文件）。
- 真实截图粘贴（Electron/Edge 剪贴板差异）。
- 30 分钟空闲释放（时间成本，L2/手工）。

## 4. 最终判定

| 切片 | 判定 | 依据 |
|---|---|---|
| S1 | 通过（待 L2） | 认证四层 + 形状校验 + 413 时序 |
| S2 | 通过（待 L2） | 精确 cut、先修复、守卫不收窄 |
| S4 | 通过（待 e2e 文案更新） | 4 项移除 + 如实披露 |
| S5 | v6 设计复审 PASS；测试方案审核 PASS；**实现完成、smoke + e2e 通过** | 设计见 §9；测试方案 §10；实现结果 `tests/RESULTS-S5-v6.md` |
| S5 存储专项 | v4 设计 PASS；测试方案 PASS；**实现完成、smoke + e2e 通过** | `REVIEW-S5-STORAGE.md`；`tests/RESULTS-S5-STORAGE.md` |
| S5 增量归档/启动回收 | v6 设计 PASS；测试方案 PASS；**实现完成、smoke + e2e 通过** | `REVIEW-S5-ARCHIVE.md`；`tests/RESULTS-S5-ARCHIVE.md` |
| S6 | 通过 | 前置校验、整批拒绝、14 MiB |

**结论：五份设计 v2 可以进入实现；S5 v6 设计复审 PASS、测试方案 PASS、实现完成。** 实现顺序 S1 → S2 → S4 → S5 → S6；每片按各自测试表执行，
L2 项在实现完成后集中跑；任何 L2 失败回到对应设计修订，不带着未验证的假设发版。

## 5. 2.6 显式接受的残留风险

- 联网保留（D-18）：无 SSRF 过滤；`session_*` 跨会话读 + `web_fetch` 仍构成外发路径，靠文案披露。
- 只读是工具守卫，不是沙箱；宿主级文件权限不归插件。
- 旧线程修复依赖宿主投影 last-wins；两版本 L2 各测一次。
- v3 不再按时间释放：改为 tab 打开集合适配；presence 误判/心跳节流是新的风险点。

## 6. S5 v3 审核（2026-12-10）

**结论：不通过（2 Blocker / 7 Major / 5 Minor）。** 详细发现、证据与通过条件见
[`REVIEW-S5-v3.md`](REVIEW-S5-v3.md)。

| 级别 | 数量 | 关键项 |
|---|---|---|
| Blocker | 2 | 保存失败回滚依赖不存在的删除 API；Closed/savedAs 不持久，刷新后可回到 Open |
| Major | 7 | 关闭时 cancel 无等待；Released 无状态载体；保存响应不兼容；新路由鉴权；tab diff 误判；pagehide 头；跨窗口保存 |
| Minor | 5 | 身份缓存边界；presence 回滚开关；父会话归档 API；新路由安全测试；旧客户端响应 |

修订为 v4 后重审；未通过前不进入实现。

## 7. S5 v4 处置对照（2026-12-10，复核不通过）

v4 已按 §6 的结论修订，逐项落点如下；复评只复核差异与测试，不重复已确认的
`openTabs` / `archivedSessionIds` 事实。

| # | 级别 | v3 问题 | v4 处置（`S5.md`） |
|---|---|---|---|
| B1 | Blocker | 保存失败依赖不存在的会话删除 API | §4.2 改为“创建即提交”：创建前失败才保持 Open；创建后失败保留分支、源可保持 Open、记录 savedAs；不承诺删除/回滚 |
| B2 | Blocker | Closed/savedAs 不持久 | §4.2/§4.4：创建分支前写 `save-intent`，创建后写 `save`；客户端持久行带 savedAs/state；启动核对并用 saveId 定位分支 |
| M1 | Major | cancel 无等待 | §5.3：cancel 后等 `turn/end` 最长 5s，再 dispose；超时保留 handle 重试 |
| M2 | Major | Released 无载体 | §3/§6.3：`lifecycle` map；cleanup 保留 lifecycle；status/close 统一派生 |
| M3 | Major | 保存响应不兼容 | §4.2/§10：保留 `sessionId`，追加 `sourceClosed`/`warning` |
| M4 | Major | 新路由鉴权未写清 | §10：全部复用 S1 栅栏；status/close `requireSideChat` + parent；presence 限长 |
| M5 | Major | openTabs diff 误判 | §5.2：按 child 集合 diff、抑制窗口、延迟复核、父 forget 走父清理 |
| M6 | Major | pagehide 不能用 sendBeacon | §6.2：`fetch keepalive` + 自定义头；TTL 只影响内存 |
| M7 | Major | 跨窗口保存 | §7.2：其它窗口 status 轮询/聚焦核对；发现 closed 关闭本地 tab |
| m1 | Minor | 身份缓存边界 | §7.1：只缓存 header/kind/cut；修复/关闭失效；不替代 parent 校验 |
| m2 | Minor | presence=0 回滚语义 | §6.2：只关自动释放，显式关闭/卸载清理保留 |
| m3 | Minor | 父会话归档 API 不具体 | §5.4：使用 `workspaceRegistry.archivedSessionIds` |
| m4 | Minor | 新路由安全测试缺失 | §12：S5-T28 覆盖 401/403/415/错 parent/伪造 clientId |
| m5 | Minor | 旧客户端响应兼容 | §12：S5-T29；保留 `sessionId`，旧客户端刷新后由启动核对收尾 |

**结论：v4 复核不通过。** 2 Blocker / 4 Major / 3 Minor，详见
[`REVIEW-S5-v4.md`](REVIEW-S5-v4.md)。重审重点：B1 的持久标记（改为预生成 branchSessionId）、
B2 的 Released 载体、M1/M2 随 B1 的简化、M3 的取消超时、M4 的 TTL 释放。

## 8. S5 v5 处置对照（2026-12-10，待重审）

v5 按 v4 复核修订，逐项落点如下；复评只复核差异与测试。

| # | 级别 | v4 问题 | v5 处置（`S5.md`） |
|---|---|---|---|
| B1 | Blocker | 源日志自定义事件不可用 | 完全移除 `save-intent/save` 事件；客户端预生成 `branchSessionId`，请求前持久化 `{state:'saving', branchSessionId}`；服务端用该 id 创建分支 |
| B2 | Blocker | 事件路径未置 Released | §9：`agent/disposed` cleanup 后 `markReleased`（除非 closing/closed）；§3/§6 保留 lifecycle |
| M1 | Major | 保存绑定源可写 | §4.2：只读源事件（live 或磁盘），不写源日志、不要求源可写 |
| M2 | Major | 启动按 saveId 扫描不可实现 | §4.4：启动只查持久行里的 `branchSessionId`；存在则补 closed，不存在则 Open |
| M3 | Major | 关闭超时仍标 Closed | §3/§5.3：新增 Closing；stop+dispose 成功才 Closed；超时保持 Closing 并重试 |
| M4 | Major | presence TTL 自动释放 | §6.1/§6.2：取消 TTL 自动释放；presence 只做多窗口关闭仲裁 |
| m1 | Minor | 多窗口轮询前可操作 | §7.2/§10：Closed 后写操作 409 `closed`；聚焦立即 status |
| m2 | Minor | 客户端保存后不关源 tab | §4.2/§4.4/§11：客户端写 savedAs/state 并关闭源 tab；旧客户端刷新后启动核对 |
| m3 | Minor | T15 仍按 saveId 扫描 | §12：改为 `branchSessionId`；补“branch 存在/不存在”两种启动恢复 |

**结论：v5 已修订，等待重审。** 重审重点：B1 预生成 branchSessionId 的幂等/启动核对、
B2 的 Released 载体、M3 的 Closing 状态、M4 取消 TTL 后如何释放关闭 tab 的内存、以及
`agents.create(sessionId)` 与客户端 `retain` 的可行性。

## 9. S5 v6 处置对照（2026-12-10，待重审）

v6 按 v5 复核修订，逐项落点如下；复评只复核差异与测试。

| # | 级别 | v5 问题 | v6 处置（`S5.md`） |
|---|---|---|---|
| M1 | Major | 旧客户端缺 branchSessionId 被拒 | §4.1/§10：缺省时服务端生成；旧客户端可用但无崩溃恢复；T30 覆盖旧请求体 |
| M2 | Major | 先 openSession 再关源 tab 关不到 | §4.2/§4.4：先关源 tab（源仍 on-screen），再 openSession；失败提示手动收起 |
| M3 | Major | 幂等与 Closed 409 冲突；分支归属未校验 | §4.1/§4.3：savedAs 命中优先幂等；无 savedAs 才 409；分支须 top-level 且绑定 savedAs/本次候选 |
| M4 | Major | 启动核对误清 saving | §4.4：等 list baseline；只有 not-found 才清；瞬时错误保留 saving 退避 |
| M5 | Major | pagehide 没有 Released 路径但状态表声称有 | §3/§6.3：删除“页面卸载→Released”；pagehide 不释放；页面崩溃内存残留写进风险 |
| M6 | Major | 丢掉 session/disposed | §9：恢复两个监听，共用 `onHostDisposed` cleanup + markReleased |

**结论：v6 经差异复审 PASS（2026-12-10）。** 复核确认旧客户端兼容、关源 tab 顺序、savedAs 幂等/归属、
启动 baseline、pagehide 残留、两条宿主处置事件、dispose 复用 in-flight promise 均可实施。
非阻断建议（“本次请求候选”改为 in-flight 记录；“不再接受再次保存”与 savedAs 幂等对齐）已并入
`S5.md` §4.2/§4.5。**可进入测试方案梳理与实现。**

## 10. S5 测试方案审核（2026-12-10）

**结论：PASS。** 测试方案从 36 条扩展到 51 条，补齐了操作锁、status 载荷、close 幂等/in-flight dispose、
回传不变量、onClosed 钩子、bad branch id、verify 窗口、PRESENCE_TTL、启动重试、closing 期间宿主 dispose、
同 child 多 tab；并明确 5 个 smoke 基线更新与 `/status` 观察点。

非阻断建议：T29/T49 可合并；T41 可补“closed 后冷恢复不 resume”；T32 可断言保存关源期间抑制只发一次 close。
这些不阻塞实现。

## S3 审核（2026-12-10）

**结论：S3 v2 经三份独立评审（1 Blocker / 2 Blocker / 多个 Major），v3 修订后复核
三份均 PASS，可进入实现。** 详细发现、v3 处置与复核结果见
[`REVIEW-S3-v3.md`](REVIEW-S3-v3.md)。

| 评审 | 初评 | v3 复核 |
|---|---|---|
| 架构 / 宿主 API | PASS WITH CHANGES（0 B / 6 M / 6 m） | **PASS** |
| 安全与隐私 | PASS WITH CHANGES（1 B / 9 M / 2 m） | **PASS** |
| 测试覆盖 | FAIL（2 B / 7 M / 3 m） | **PASS** |

v3 的关键变化：dryRun 增加 child/parent 归属校验且无会话副作用；**预览不回传 `handoffId`**
（送达才生成，从结构上消除重复 id/HMAC/in-flight 表）；`handoff` 送达不重算 `mainTask`；
summary 移出模型文本；围栏逐行中和；卡片 continue 两步预览；legacy 矩阵与 H-09 语义写清；
测试改为可观测对象 + rc.5/alpha.4 拆分出口。
