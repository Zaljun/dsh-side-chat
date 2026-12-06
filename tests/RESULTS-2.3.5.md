# 2.3.5 验证记录（2026-12-06）

> 被测版本：`@j3s5i3/dsh-side-chat` **2.3.5**（本次提交前的工作区）
> 环境：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`、link 安装、Better Sidebar 0.28.2、Node 24.14.0
> 用例：[TEST-CASES.md](TEST-CASES.md)（66 条，新增 L6）· 计划：[TEST-PLAN.md](TEST-PLAN.md)
> 状态：**自动化全绿；手动 L6 PASS（用户 2026-12-06 实测）；其余手动进度沿用 [RESULTS-2.3.4.md](RESULTS-2.3.4.md)**

## 1. 自动化门禁（lead 执行）

| 门禁 | 命令 | 结果 | 计数 | 备注 |
| --- | --- | --- | --- | --- |
| 语法 | `node --check index.js client.js tools/*.cjs` | ✅ PASS | 17 文件 | 无语法错误 |
| Client 激活面 | `node tools/smoke-client.cjs` | ✅ `SMOKE OK (activation)` | **59 ok** | 52 项 + 7 项 2.3.5 草稿静态断言 |
| 保存回退 | `node tools/smoke-save.cjs` | ✅ `SMOKE OK (save fallback)` | 29 ok | 2.3.5 未改 Host，与 2.3.4 相同 |
| 路由边界 | `node tools/smoke-routes.cjs` | ✅ `SMOKE OK (route boundary)` | 42 ok | 33 项路由 + 9 项根 guard 白名单 |
| 发布一致性 | `node tools/release-check.cjs` | ✅ `RELEASE CHECK OK (15 files, version 2.3.5)` | 31 ok | manifest/files/bundles/locale/版本/链接/禁词 |
| 打包 | `npm pack --dry-run --cache .tmp/npm-cache` | ✅ PASS | 15 files | tarball **75.5 kB** / unpacked **253.5 kB** |

**2.3.5 新增自动覆盖（`smoke-client` 静态面）**

- 草稿存储键 `dsh.side-discussion.v1.drafts`；
- 草稿键按 child 隔离（`chat:${childId}`）；
- `MAX_DRAFTS = 50` 与 `MAX_DRAFT_TOTAL_CHARS = 1048576`；
- 写盘 debounce `DRAFT_FLUSH_DELAY_MS = 300`；
- `pagehide` 时 flush；
- 淘汰按“最久未写”（`drafts.delete(drafts.keys().next().value)`）。

## 2. 2.3.5 专项结果

| 用例 | 类型 | 状态 | 证据/备注 |
| --- | --- | --- | --- |
| L6 草稿按线程保留 | GUI（P0） | **PASS** | 用户 2026-12-06 实测：切 tab 恢复、刷新文本保留、发送后清空、新 side chat 不继承；附件刷新丢失符合设计 |

## 3. 手动进度（Zaljun 执行）

手动进度与 [RESULTS-2.3.4.md](RESULTS-2.3.4.md) 第 3 节一致，本轮只新增 L6：

| 组 | 用例数 | P0 | P1 | P2 | 已 PASS | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| L 2.3.4 / 2.3.5 专项 | 6 | 3 | 3 | 0 | 2.5（L2、L3 部分、L6） | ✅ 2.3.5 专项完成 |
| **合计** | **66** | **41** | **24** | **1** | **5.5** | **5.5/66** |

> 执行人每完成一组，在聊天里发：`X 组 PASS n/n；失败项：ID + 现象 + 截图`。lead 更新本表。

## 4. 缺陷记录

| ID | 级别 | 用例 | 现象 | 期望 | 状态 |
| --- | --- | --- | --- | --- | --- |
| — | — | — | 暂无新增 | — | — |

## 5. 发布动作状态

| 动作 | 状态 | 前置 | 负责人 |
| --- | --- | --- | --- |
| 2.3.5 本地提交 | ✅ `92e1e8e` | — | lead |
| tag `v2.3.5` | ✅ 本地已打 | 推送待 GCM 登录 | lead |
| GitHub push | ⛔ 未推送 | GCM 登录 | 你 → lead |
| npm publish | ⛔ 未发布 | `npm login` + scope 确认 | 你 → lead |
| 市场 PR | ⏳ 未提交 | 仓库满 1 天（已满足） | 你 |
| 发布后验证 | ⏳ 待开始 | 以上完成 | lead |

## 6. 结论与签字

- 自动化：✅ 全绿（59 + 29 + 42 + 31 + pack dry-run）。
- 手动：2.3.5 专项 L6 用户实测 PASS；A–J 沿用 2.3.4 未完成进度；**P0 5.5/41**。
- 已知限制：草稿只在 localStorage，跨窗口不同步；附件刷新丢失是设计行为；legacy managed 线程、非 Windows、rc.5 之外版本不在本轮覆盖。
- 发布建议：tag `v2.3.5` 已在本地打好；npm 发布仍待 A–J 的 P0 回归完成（或用户明确接受当前覆盖）。

签字：________________（Zaljun）  日期：__________
