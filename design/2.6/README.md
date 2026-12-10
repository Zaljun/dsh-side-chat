# 2.6 设计方案索引（S1 / S2 / S3 / S4 / S5 / S5-STORAGE / S5-ARCHIVE / S6 / S8 / S9 / S10 / S11 / S12）

> 状态：2026-12-09 起草 S1/S2/S4/S5/S6；2026-12-10 补 S3（v2 去 H-07，v3 按三份评审修订、
> 复核 PASS、**已实现并通过自动测试**）、S5 经 v3/v4/v5 三轮评审后修订为 v6，
> **v6 设计复审 PASS、测试方案审核 PASS、已实现并通过 smoke + e2e**；
> **S8（多轮回传选择器）设计 + 测试方案复核 PASS，已实现并通过 smoke + 双宿主 e2e**；
> **S9（摘要/措辞/必选预览/提交后关闭）三份复核 PASS，已实现并通过 smoke + 双宿主 e2e**；
> **S10（验收按钮/限制条件/摘要行/可选预览）三份复核 PASS，已实现并通过 smoke + 双宿主 e2e**；
> **S11（Tab 顺序/验收标准/卡片文案）按用户要求直接实施，smoke + 双宿主 e2e 通过**；
> **S12（对话框/卡片视觉降噪）按用户要求直接实施，smoke + 双宿主 e2e 通过**。
> **S5 存储专项**见 [`S5-STORAGE.md`](S5-STORAGE.md)：设计 v4 + 测试方案 PASS，已实现；
> 证据 [`tests/RESULTS-S5-STORAGE.md`](../tests/RESULTS-S5-STORAGE.md)、
> [`REVIEW-S5-STORAGE.md`](REVIEW-S5-STORAGE.md)。
> **S5 增量归档/启动回收**见 [`S5-ARCHIVE.md`](S5-ARCHIVE.md)：设计 v6 + 测试方案 PASS，已实现；
> 证据 [`tests/RESULTS-S5-ARCHIVE.md`](../tests/RESULTS-S5-ARCHIVE.md)、
> [`REVIEW-S5-ARCHIVE.md`](REVIEW-S5-ARCHIVE.md)。
> 评审记录：S3 见 [`REVIEW-S3-v3.md`](REVIEW-S3-v3.md)；S8 见 [`REVIEW-S8-v2.md`](REVIEW-S8-v2.md)；
> S9 见 [`REVIEW-S9-v3.md`](REVIEW-S9-v3.md)；S10 见 [`REVIEW-S10-v3.md`](REVIEW-S10-v3.md)；
> S11 按用户要求直接实施（设计/证据见 [`S11.md`](S11.md)）；
> S12 按用户要求直接实施（设计/证据见 [`S12.md`](S12.md)）；
> S5 见 [`REVIEW.md`](REVIEW.md) §6–§9、[`REVIEW-S5-v3.md`](REVIEW-S5-v3.md)、
> [`REVIEW-S5-v4.md`](REVIEW-S5-v4.md)、[`REVIEW-S5-v5.md`](REVIEW-S5-v5.md)。
> 基线 `main@d7ddce6` + 未提交的 S1/S2/S3/S4/S5/S6/S8/S9/S10/S11/S12 实现。
> 边界：覆盖 §4 的 S1、S2、S3、S4、S5、S6 与 S3 深化 S8/S9/S10/S11/S12；S7（文档/发布）不在本轮。
> S3 只做 H-01..H-06、H-08、H-09；H-07（响应回流）不做，见 `PLAN-2.6.md` §9 三次修正。
> 每份方案含：目标、现状证据、设计、错误码、改动清单、测试方案、风险与回滚、审核问题。

## 共享约定

1. **测试钩子**：需要观察内部 map 的 smoke 用环境变量 `DSH_SIDE_DISCUSSION_TEST=1` 开启；
   `index.js` 在该环境下把 `{ sizes(), classifyChild(header, events, cut), cleanupChild(id),
   releaseChild(id), sweep(), presence(), lifecycle(), identityReads() }` 挂到
   `globalThis.__sideDiscussionTest`，生产路径不挂、不导出；S3 不引入新的内部表。
   S8 只加纯函数 `transcriptTurns`，不新增内部 map；S9 只加客户端摘要纯函数/notice Map，
   不新增 slot/effect；S10 只加客户端 `sendGateState` 纯函数/CSS；S11/S12 只改客户端
   i18n/CSS/JSX，不新增内部 map/slot。客户端沿用现有 `__test` 导出。
2. **时间可注入**：S5 用 `SIDE_DISCUSSION_SWEEP_MS`、`SIDE_DISCUSSION_PRESENCE_TTL_MS`、
   `SIDE_DISCUSSION_STARTUP_GRACE_MS`；S3 不引入定时器/TTL。单测用 20–80ms；
   定时器一律 `.unref()`，避免 smoke 进程挂住。S5 不再使用空闲释放定时器。
3. **错误码表**（新增项在各自方案里也会列）：

| 场景 | HTTP | code |
|---|---|---|
| 来源不可信（Origin/Host 不一致） | 403 | `forbidden`（与现状一致） |
| 旧版本线程无法打开 | 409 | `legacy-thread`（新） |
| 冷恢复后身份不成立 | 409 | `cold-resume-unavailable`（新） |
| 旧线程不允许续写 | 409 | `legacy-thread`（新） |
| 附件过多 / 过大 / 合计过大 | 400 | `too-many-attachments` / `attachment-too-large` / `attachments-too-large`（新） |
| S3 回传校验（问题/任务/验收/正文/版本） | 400 | 见 `S3.md` §4 |
| S8 transcript 归属 / 旧 Host 无路由 | 403 / 404 | `not-a-side-chat` / `not-found`（沿用） |

4. **依赖顺序**：S1 独立；S2 依赖 S1 的 handler 结构；S3 依赖 S2 的 `parentSessionId` 与
   `requireSideChat` 归属契约；S4 独立；S5 依赖 S2 的 `classify` 与客户端
   `ctx.sidebarRight.openTabs`；S6 独立（Host 附件校验与 S1 的 body 处理相邻，但无代码依赖）；
   S8 依赖 S3 的 `payload.context`/预览门禁，独立于 S5；S9 依赖 S3 的摘要/对话框，
   不改协议、transcript 与 S8 选择器；S10 依赖 S9 的对话框/摘要/通知，只改发送门禁与 UI，
   不新增方法；S11 依赖 S10 的对话框/卡片，只改 i18n/CSS/验收说明；
   S12 依赖 S11 的对话框/卡片，只改 CSS/JSX 结构。
5. **API 方法数**：S1/S2/S6 后为 11；S3 **不新增方法**（预览复用 `handoff` 的 `dryRun:true`）；
   S5 v6 增加 `presence`/`close`/`status`，共 14；S8 增加只读 `transcript`，共 15；
   归档专项再增加 `archive-list`/`archive-search`/`archive-read`/`archive-delete`，最终共 **19**。
   兼容矩阵与 `smoke-routes` 的方法枚举按最终批准的切片更新。
6. **不新增运行时依赖**；不新增 npm `files` 之外的发布物。

## 审核流程

1. 三份评审：架构/宿主 API、测试覆盖、安全与隐私；逐份给出 `[Blocker] / [Major] / [Minor]`。
2. 评审结论写入 `REVIEW.md`；Blocker/Major 逐条回改，改完重新评审该条。
3. 全部通过后才进入实现；S3 按 S3-1 → S3-2 → S3-3 分段（共 3 段），S8 按 S8-1 → S8-3
   分段（共 3 段），S9 按 S9-1 → S9-3 分段（共 3 段），S10 按 S10-1 → S10-3 分段，
   S11 为按用户要求的直接 UI/文案改动（含 smoke/e2e），S12 为按用户要求的直接视觉结构改动
   （含 smoke/e2e），每段完成即跑对应测试。
