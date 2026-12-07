# PLAN-2.6.md — 2.6.0 待办与产品决策

> 状态：2026-12-08。2.5.2 已完成发布前加固（路由会话归属校验 + 发布物料纠错），
> 本条目标版本 **2.6.0**。本文件是 2026-12-07/08 全面审查（产品设计 / 架构 /
> Host 与 Client 代码 / 文档 / 测试）的收敛结果；完整证据见审查报告与各 smokes。
>
> 级别：P0 = 安全或数据正确性，发版前必须处理；P1 = 可靠性 / 体验缺陷；
> P2 = 契约、文档、流程；D = 需要产品决策。

## 已随 2.5.2 修掉（不重复排期）

| ID | 缺陷 | 证据 |
| --- | --- | --- |
| F-01 | 任何会话 id 可被 prompt / stop / set-editable / select-model / save / handoff 驱动（confused deputy） | index.js:631-672 先 resume 后校验；2.5.2 起 `requireSideChat` + `parentMatches`，403 `not-a-side-chat` |
| F-02 | 侧边对话可无限嵌套，绕过宿主委派预算 | 2.5.2 起 `create` 拒绝嵌套：409 `nested-side-chat` |
| F-03 | CHANGELOG 声称 2026-12-01 已首次发布 npm（与 RELEASE 冲突） | 已删除该节；scoped 包名说明并入 README 安装段 |
| F-04 | TEST-CASES 标题/用例仍写 2.5.1、2.3.4 | 已改为 2.5.2；K1 补 smoke-handoff-queue |
| F-05 | README allowlist 遗漏 7 个工具、审计日志只写一个 | 已补全；两个 `%TEMP%` 日志都已写明 |
| F-06 | 可编辑状态"刷新后恢复只读"与实现相反 | 改为刷新即撤销：client 在 `pagehide` 用 keepalive 撤销本次页面开启的授权；README/DESIGN/PRODUCT.zh.md/CHANGELOG 已同步 |
| F-07 | 编辑授权在 Host 内存里，刷新后仍有效（与产品预期相反） | 2.5.2 起 `pagehide` 撤销；请求被浏览器丢弃时重启仍恢复只读 |

## 2.6.0（可靠性 + 宿主契约）

| ID | 级别 | 位置 | 问题 | 建议 |
| --- | --- | --- | --- | --- |
| R-01 | P0/D | index.js:248-275 | 只读侧边对话允许 `web_search` / `web_fetch` / `session_*`，而它持有父会话全文 → 外发与跨会话读取通道；README 只警告 `read` | 默认拒绝网络与跨会话工具，或逐条侧边对话显式授权（见 D-03） |
| R-02 | P0/D | index.js:312-349 | 子会话输出被包装成 `source.kind:'user'`，模型可见文本断言"confirmed by the user"；正文默认隐藏 | 改用能在模型侧看到的来源标记（或 context + 明确"来自侧边对话"），不要声称用户确认（见 D-02） |
| R-03 | P0 | index.js:1018-1026 | Save 用 `inheritedEventCount = seed.length` 把整条对话标成继承 → 保存会话的遥测/生命周期从 end-seed 之后才开始，`hasConversation` 为假 | 只把继承段计入 inherited（算到第一条自有 user 消息），并补 smoke 断言 |
| R-04 | P0 | index.js:1077-1141 | 排队 inform 只在内存：无截止时间、两个早退分支不写审计、宿主重启即丢 | 加截止时间 + 每次丢弃都审计 + 界面区分"排队/已投递/失败" |
| R-05 | P1 | client.js:2163-2174, 2487-2492 | Forward 基线取当前最大 seq，子会话第一次回复（seq 更大）被当成继承历史吞掉 | 基线 = 注入时的子会话 seq（或继承段最大 seq），不要取"当前最大" |
| R-06 | P1 | index.js:380-389, 862-880 | 每条侧边对话把父会话全量日志复制一份；每次 assistant/message + turn/end 重拷（O(n²)）；session 关闭从不清理 | 只存事件数/校验和，用时惰性读；补 session 关闭清理钩子 |
| R-07 | P1 | index.js:1197-1265；client.js:1953-1965 | 在途 continue 只按 `handoffId` 去重；continue→continue 会生成无 `handoffRef` 的新 id，同一份内容可二次唤醒 | 父会话级在途锁 + 续投也带 `handoffRef` |
| R-08 | P1 | client.js:1785-1813, 1883-1890, 1126-1134 | 发送中切换线程后清空新线程草稿；callApi 无超时；launcher abort 遗留空子会话；忙时拖放静默丢弃 | 按 childId 隔离在途请求；AbortSignal 超时；abort 时删除空子会话；忙时明确提示 |
| R-09 | P1 | index.js:631-672, 975-1052 | 只读是"改工具集"而不是数据边界；save 可把任意会话克隆成不受限的顶层会话 | 与 D-02/D-03 一起定边界；save 至少要求目标会话归属于请求的父会话 |
| R-10 | P2 | index.js:35,96；dsh-session/src/repair.ts:29-40 | 种子截断用 `reason.kind='interrupted'`，宿主契约是 `forked` | 改为 `forked`，并把 `closerText` 与宿主语义对齐 |
| R-11 | P2 | dsh-session types.ts:226-233 | seed 越过"已完成回合前缀"约定（含当前回合） | 与宿主确认约定；必要时先折叠末回合 |
| R-12 | P2 | index.js 11 处 | `snapshotEvents()` 已弃用，sync 扫描父日志 | 迁到 `ctx.sessionProjections`；把 `session/event` 重扫改为投影 |
| R-13 | P2 | index.js:102 | 合成 tool result 用后置自增 seq，可能与下一条原生事件撞号 | 记录基准 seq 再分配 |
| R-14 | P2 | index.js:21；descriptor 565-572 | `inject` 缺 `tools` 与 `dsh-client-ui-slots`；descriptor 缺 `agentReasoningEffort` | 补全声明 |
| R-15 | P2 | tools/ | 无 CI；证据在 gitignore 的 `.e2e/`；端到端 round-trip 脚本在 `.tmp/` | 建 CI（--check + 4 smokes + release-check）；证据入库 `tests/evidence/2.6.0/`；把 round-trip 移入 tests/e2e/ |
| R-16 | P2 | DESIGN.md | 2 MiB vs 16 MiB（:428,:786）、5 s vs 20 s（:608,:772）、create 路由与 8 个错误码未记录、legacy `start` 未记录、首轮保护归属错误（:550,:859）、inject 列表（:765-766）、引用跨轮持久化矛盾（:995 vs :658-660）、摘要 160/240（:860,:1963） | 逐条与代码对齐；`start` 要么删要么写明 legacy |
| R-17 | P2 | PLAN.md / DETAIL.md / README.md | PLAN 停在 2.5.1；DETAIL 仍是图片；README 未写 MAX_CHILDREN=100、BASELINE_LIMIT=512、MAX_ATTACHMENT_STASHES=20、2 MiB 提示 | 2.6 发版时同步 |

## 需要产品决策（不定则无法验收）

| ID | 决策 | 现状 | 我的倾向 |
| --- | --- | --- | --- |
| D-01 | 隐藏会话的生命周期：是否要"隐藏列表 / 删除 / 从历史恢复" | 纯 UI 隐藏，刷新后无法再进入；只能 Save 克隆 | 2.6 至少给"从当前会话一键恢复入口"，删除放 2.7 |
| D-02 | Save 的语义：保留整段继承历史，还是只留自有回合 | 保留整段（R-03 使其语义更糟） | 保留整段但正确标记 inherited；另提供"仅自有回合"选项 |
| D-03 | 只读到底多深：要不要允许网络 | 允许 web_* + session_* | 默认不允许，逐条侧边对话授权（R-01） |
| D-04 | 可编辑是否跨刷新保留 | **已定：刷新即失效**（2.5.2 已实现 keepalive 撤销） | — |
| D-05 | 是否接管子会话任务页签标题（全局 slot） | 已接管，支持两条判据 | 保留，但 DESIGN 写明是宿主槽位覆盖 |
| D-06 | handoff 的 inform 队列是否持久化 | 内存 | 2.6 加截止时间与审计即可；持久化放 2.7 |
| D-07 | `forked` 改名是否算行为变更 | 未改 | 算修复，写进 CHANGELOG 的兼容性说明 |
| D-08 | 2.5.3 还是 2.6.0 | — | 2.6.0：本轮改动含行为变化（归属校验、错误码） |

## 2.7.0（产品 + 文档 + 流程）

- 侧边对话生命周期（D-01）：列表、删除、恢复、标题同步（宿主已支持任意会话改名）。
- 保存会话归属：Save 后挂到来源侧栏面板，而不是仅工作区尽力而为。
- 导出 / 分享、历史搜索、会话内引用（多选引用已具备）。
- i18n 清理：`locale/en.json`、`zh.json` 未被引用；宿主 locale 插件已接管。
- 市场物料：图标、截图、`screenshots.json`；README 按市场要求补 INSTALL 段。
- 文档：`docs/DETAIL.md` 补文字步骤（现在只有截图）；`TEST-PLAN.md` 与 2.6 流程对齐。
- 度量：入口转化（打开 → 首条 → 保存/转发）、侧边对话平均回合数、误唤醒率。

## 验收

- 每个 R 项：`node --check` + 对应 smoke/e2e + 手工检查（R-03/R-05/R-07 必须有回归断言）。
- 2.6.0 发布门禁沿用 RELEASE.md：`npm pack --dry-run` 仍为 15 files；`node tools/release-check.cjs` 通过；页面复测一次。
- 2.6.0 不新增发布外依赖；仍以 DSH 0.2.2-rc.5 为测试基线，未验证的更高版本在 README 注明。
