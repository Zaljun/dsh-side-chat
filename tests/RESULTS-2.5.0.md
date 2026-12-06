# 2.5.0 验证记录（2026-12-06）

> 被测版本：`@j3s5i3/dsh-side-chat` **2.5.0**（本次提交前的工作区）
> 环境：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`、link 安装、Better Sidebar 0.28.2、Node 24.14.0
> 用例：[TEST-CASES.md](TEST-CASES.md)（68 条，L7 行内编辑器 + L8 运行中入口）· 计划：[TEST-PLAN.md](TEST-PLAN.md)
> 状态：**自动化全绿；L8 已 PASS；L7 由另一会话实测；其余手动进度沿用 [RESULTS-2.3.5.md](RESULTS-2.3.5.md)**

## 1. 自动化门禁（lead 执行）

| 门禁 | 命令 | 结果 | 计数 | 备注 |
| --- | --- | --- | --- | --- |
| 语法 | `node --check index.js client.js tools/*.cjs` | ✅ PASS | 17 文件 | 无语法错误 |
| Client 激活面 | `node tools/smoke-client.cjs` | ✅ `SMOKE OK (activation)` | **76 ok** | 65 项 2.4.1 基线 − 3 项旧卡片断言 + 5 项 2.5.0 静态断言 + 9 项序列化行为断言 |
| 保存回退 | `node tools/smoke-save.cjs` | ✅ `SMOKE OK (save fallback)` | 29 ok | 未改 Host，与 2.4.1 相同 |
| 路由边界 | `node tools/smoke-routes.cjs` | ✅ `SMOKE OK (route boundary)` | 42 ok | 33 项路由 + 9 项根 guard 白名单 |
| 发布一致性 | `node tools/release-check.cjs` | ✅ `RELEASE CHECK OK (15 files, version 2.5.0)` | 31 ok | manifest/files/bundles/locale/版本/链接/禁词 |
| 打包 | `npm pack --dry-run --cache .tmp/npm-cache` | ✅ PASS | 15 files | 87.2 kB tarball / 291.8 kB unpacked |

**2.5.0 新增自动覆盖**

- 静态：`sd-sidechat-quote-source`、`contenteditable` 编辑器、`serializeComposerSegments`、`MAX_QUOTE_TOTAL_CHARS`、数据标记 `data-sd-quote`；
- 行为（`definition.__test`）：纯文本 round-trip；quote 夹在两段之间；两个相邻 quote 不合并；首尾空白 trim；多行 quote 逐行 `> `；空白不算内容；quote 算内容。

## 2. 2.5.0 专项结果

| 用例 | 类型 | 状态 | 证据/备注 |
| --- | --- | --- | --- |
| L7 框选引用（行内编辑器） | GUI（P0） | ⏳ 待测 | 用户按 unlag 刷新插件后按 TEST-CASES L7 执行 |
| L8 运行中入口可见 | GUI（P0） | ✅ PASS（2026-12-06，用户实测） | 运行中 dock 入口出现、结束回到动作行、任意时刻唯一入口 |

## 3. 手动进度（Zaljun 执行）

| 组 | 用例数 | P0 | P1 | P2 | 已 PASS | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| L 2.5.0 专项 | 2 | 2 | 0 | 0 | 1 | L8 PASS；L7 待另一会话 |
| **合计** | **68** | **43** | **24** | **1** | **6.5** | **6.5/68** |

> 执行人每完成一组，在聊天里发：`X 组 PASS n/n；失败项：ID + 现象 + 截图`。lead 更新本表。

## 4. 缺陷记录

| ID | 级别 | 用例 | 现象 | 期望 | 状态 |
| --- | --- | --- | --- | --- | --- |
| — | — | — | 暂无新增 | — | — |

## 5. 发布动作状态

| 动作 | 状态 | 前置 | 负责人 |
| --- | --- | --- | --- |
| 2.5.0 本地提交 | ✅ `f2f915d`（含入口修复） | — | lead |
| tag `v2.5.0` | ✅ `8ebac77` | — | lead |
| GitHub push | ⛔ 未推送 | GCM 登录 | 你 → lead |
| npm publish | ⛔ 未发布 | `npm login` + scope 确认 | 你 → lead |
| 市场 PR | ⏳ 未提交 | 仓库满 1 天（已满足） | 你 |
| 发布后验证 | ⏳ 待开始 | 以上完成 | lead |

## 6. 结论与签字

- 自动化：✅ 全绿（76 + 29 + 42 + 31 + pack dry-run）；`client.js` 语法通过。
- 手动：L8 ✅ PASS（2026-12-06，运行中 dock 入口出现、结束回动作行、任意时刻唯一入口）；L7 由另一会话实测（行内 chip 是否与正文混排、chip 内不可编辑、Backspace 边界删除、刷新后引用仍在、发送后原生引用块）。
- 已知限制：chip 正文不可编辑（与原生 Lexical QuoteNode 一致）；引用仍受 8 条 / 8,000 字符 / 总量限制；segments 草稿是插件私有格式，宿主草稿格式变化不影响；若宿主未来改动 `inputActions.insertQuote` 或 `serializeDraftPrompt` 的边界语义，需要跟进。
- 发布建议：L7 在另一会话 PASS 后执行 push / npm publish / 市场 PR；`PRODUCT.zh.md` 由用户手动更新，不列入本次提交。

签字：________________（Zaljun）  日期：__________
