# 2.4.1 验证记录（2026-12-06）

> 被测版本：`@j3s5i3/dsh-side-chat` **2.4.1**（本次提交前的工作区）
> 环境：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`、link 安装、Better Sidebar 0.28.2、Node 24.14.0
> 用例：[TEST-CASES.md](TEST-CASES.md)（67 条，L7 预期已更新为行内引用 chip）· 计划：[TEST-PLAN.md](TEST-PLAN.md)
> 状态：**自动化全绿；L7 待用户按 unlag 刷新后实测；其余手动进度沿用 [RESULTS-2.3.5.md](RESULTS-2.3.5.md)**

## 1. 自动化门禁（lead 执行）

| 门禁 | 命令 | 结果 | 计数 | 备注 |
| --- | --- | --- | --- | --- |
| 语法 | `node --check index.js client.js tools/*.cjs` | ✅ PASS | 17 文件 | 无语法错误 |
| Client 激活面 | `node tools/smoke-client.cjs` | ✅ `SMOKE OK (activation)` | **65 ok** | 62 项 + 3 项 2.4.1 引用静态断言 |
| 保存回退 | `node tools/smoke-save.cjs` | ✅ `SMOKE OK (save fallback)` | 29 ok | 2.4.1 未改 Host，与 2.3.5 相同 |
| 路由边界 | `node tools/smoke-routes.cjs` | ✅ `SMOKE OK (route boundary)` | 42 ok | 33 项路由 + 9 项根 guard 白名单 |
| 发布一致性 | `node tools/release-check.cjs` | ✅ `RELEASE CHECK OK (15 files, version 2.4.1)` | 31 ok | manifest/files/bundles/locale/版本/链接/禁词 |
| 打包 | `npm pack --dry-run --cache .tmp/npm-cache` | ✅ PASS | 15 files | 80.0 kB tarball / 267.6 kB unpacked |

**2.4.1 新增自动覆盖（`smoke-client` 静态面）**

- 引用以行内 chip 渲染在输入区（`sd-sidechat-quote-card`、`“` 字形）；
- 引用数量上限 `MAX_QUOTES = 8`；
- 引用可单条删除（`removeQuote`）。

## 2. 2.4.1 专项结果

| 用例 | 类型 | 状态 | 证据/备注 |
| --- | --- | --- | --- |
| L7 框选引用（chip 版） | GUI（P0） | ⏳ 待测 | 用户按 unlag 刷新插件后按 TEST-CASES L7 执行 |

## 3. 手动进度（Zaljun 执行）

| 组 | 用例数 | P0 | P1 | P2 | 已 PASS | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| L 2.4.1 专项 | 1 | 1 | 0 | 0 | 0 | ⏳ 待测 |
| **合计** | **67** | **42** | **24** | **1** | **5.5** | **5.5/67** |

> 执行人每完成一组，在聊天里发：`X 组 PASS n/n；失败项：ID + 现象 + 截图`。lead 更新本表。

## 4. 缺陷记录

| ID | 级别 | 用例 | 现象 | 期望 | 状态 |
| --- | --- | --- | --- | --- | --- |
| — | — | — | 暂无新增 | — | — |

## 5. 发布动作状态

| 动作 | 状态 | 前置 | 负责人 |
| --- | --- | --- | --- |
| 2.4.1 本地提交 | ⏳ 待提交 | — | lead |
| tag `v2.4.1` | ⏳ 待打 | 提交完成后 | lead |
| GitHub push | ⛔ 未推送 | GCM 登录 | 你 → lead |
| npm publish | ⛔ 未发布 | `npm login` + scope 确认 | 你 → lead |
| 市场 PR | ⏳ 未提交 | 仓库满 1 天（已满足） | 你 |
| 发布后验证 | ⏳ 待开始 | 以上完成 | lead |

## 6. 结论与签字

- 自动化：✅ 全绿（65 + 29 + 42 + 31 + pack dry-run）；`client.js` 语法通过。
- 手动：L7 待用户按 unlag 刷新后实测（输入区出现蓝色 `“` 引用 chip、hover 显示 `×`、发送后原生引用块）。
- 已知限制：引用只按 child 存在内存（切 tab 保留、刷新丢失，与附件一致）；每条引用最多 8,000 字符、每份草稿最多 8 条；宿主把 quote 作为 inline Lexical 节点放在 caret 处，textarea 只能把 chip 固定在输入区顶部；若宿主未来改动 `inputActions.insertQuote` 契约，per-session patch 需跟进。
- 发布建议：待 L7 PASS 后提交并打 tag `v2.4.1`。

签字：________________（Zaljun）  日期：__________
