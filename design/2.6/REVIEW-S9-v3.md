# S9 设计与测试方案评审记录（v3）

> 对象：`design/2.6/S9.md` v3 + `design/2.6/S9-TEST.md` v2。
> 三份独立评审：架构/宿主 API、安全与隐私、测试覆盖/测试方案。
> 结论：设计 v3 PASS；测试方案 v2 PASS；已实现并通过 smoke + 双宿主 e2e。

## 1. 初评

| 评审 | 对象 | 结论 | Blocker | Major | Minor |
|---|---|---|---|---|---|
| 架构/宿主 API | S9 v1 | PASS WITH CHANGES | 0 | 3 | 9 |
| 安全与隐私 | S9 v1 | PASS WITH CHANGES | 0 | 1 | 8 |
| 测试覆盖 | S9 v1 + §5 | **FAIL** | 2 | 8 | 2 |

### 主要处置

| # | 问题 | v2/v3 处置 |
|---|---|---|
| 1 | 摘要没有类别/多轮落入 `Turn 1` | §2.1 `summarizeHandoff` + `firstSummaryLine`；最后 Assistant → 最后 User 块首行；Host fallback 按 intent；continue 用 mainTask；T1–T11 |
| 2 | Host 非空 summary 被再次解析 | §2.1/§4 非空原样首行+160；只有空值走 fallback；T7 |
| 3 | 最后一轮 assistant 空时回退第一轮 user | §2.1 最后 User 块首行；T5/T5b/C6/C6b |
| 4 | 清空=自动但看不到实际值 | 派生 `autoSummary` + placeholder + 预览面板显示 `effectiveSummary` + 恢复自动；C11/C19 |
| 5 | 类别与 intent 徽标重复 / 编辑后不随意图 | 文档注明有意并存；自动摘要随 `t` 派生，编辑后冻结，可恢复自动；M4 |
| 6 | 两个按钮不醒目/没有收起 | 原位升级 `sd-tool-button`（品牌边框/浅底/32px/`*`）；两面板内「收起」；E11a–d |
| 7 | 未预览就点发送，用户疑惑 | 常驻必选提示 + `aria-required` + 发送 `title`；预览后变「已浏览；勾选确认后可发送」；E11a/b |
| 8 | 预览按钮 stale 只展开旧面板 | `previewToggleAction`：无/过期 → `previewNow()`；有效 → toggle；E11c |
| 9 | 任意 intent 自动关闭丢失“答案在主会话” | §2.3 侧聊内**持久通知**（`handoffNotices` + `createSideChatComposer` 横幅）；queued 明确；E11h/i/o |
| 10 | 通知新增 slot/effect 打破 smoke 计数 | 挂在现有 composer，不新增 slot/effect；C17、slot/effect 计数不变 |
| 11 | 卡片 continue 摘要残留原 inform 类别 | `handoffContinue` 用 mainTask 重算；T9 |
| 12 | 测试方案缺失/E11 回归 | S9-TEST 建立；E7 自动关闭、E8/E9/E10 定位器、E9 折叠均更新；40/40 |

## 2. 复核

| 评审 | 复核结论 | 说明 |
|---|---|---|
| 架构/宿主 API | **PASS** | 3 Major + 9 Minor 全 closed；通知挂载改为现有 composer |
| 安全与隐私 | **PASS** | 1 Major + 8 Minor 全 closed；cut/摘要注入/通知/性能均有边界 |
| 测试覆盖/测试方案 | **PASS** | 2 Blocker + 8 Major + 2 Minor 全 closed；T1–T11/C1–C19/E11a–o/M1–M5 |

## 3. 实现与测试

- 实现：`index.js` 的 `summaryLine`/`summaryPrimary`/`handoffSummary`/`parseHandoff`/
  `handoffContinue`；`client.js` 的 `firstSummaryLine`/`summarizeHandoff`/`effectiveSummary`/
  `summaryFieldValue`/`previewToggleAction`/notice store/工具按钮/必选提示/收起/4 intent 自动关闭/
  通知横幅/i18n/CSS。
- smoke：`smoke-handoff-queue` **161 checks**（含 S9 摘要矩阵）；client smoke 全绿；
  routes/save/resources 回归绿。
- e2e：`0.2.2-rc.5` **40/40**；`0.2.3-alpha.4` **40/40**（E1–E11，含 E11a–E11o）。
- 证据：`tests/RESULTS-2.6.0.md` §8；`.tmp/e2e-s9/artifacts2/results.json`、
  `.tmp/e2e-s9/artifacts-alpha4/results.json`。
- 未覆盖：M1 视觉/小屏、M2 收起/焦点、M3 通知（queued/清理）、M4 语言切换、M5 200k 实测；
  自动化已覆盖算法/主路径，手工项待补。
