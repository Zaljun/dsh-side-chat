# S8 设计与测试方案评审记录（v2）

> 对象：`design/2.6/S8.md` v2 + `design/2.6/S8-TEST.md` v2。
> 三份独立评审：架构/宿主 API、安全与隐私、测试覆盖/测试方案。
> 结论：设计 v2 PASS；测试方案 v2 PASS；可进入实现。

## 1. 初评

| 评审 | 对象 | 结论 | Blocker | Major | Minor |
|---|---|---|---|---|---|
| 架构/宿主 API | S8 v1 | PASS WITH CHANGES | 0 | 3 | 9 |
| 安全与隐私 | S8 v1 | PASS WITH CHANGES | 0 | 1 | 9 |
| 测试覆盖 | S8 v1 + 高层 §5 | **FAIL** | 2 | 8 | 2 |

### Blocker / Major 与 v2 处置

| # | 级别 | 问题 | v2 处置 |
|---|---|---|---|
| A1 | Blocker | cut 缺失按 0 会把继承的父会话历史当 own | §2.2 fail-closed：无 cut/无 marker → `turns:[]` + `cutKnown:false`；marker 用 `markerSeq+1`；T3/T4 |
| A2 | Blocker | §5 只有提纲，S8-TEST 不存在 | 新建 `S8-TEST.md`：Host T1–T18、Client C1–C19、E2E E10、Manual M1–M4，含 fixture/期望/文件 |
| A3 | Major | 14→15 只改 routes，handoff-queue 两处 14 断言会失败 | §4/§8 列全：handoff-queue 243/628、routes 108、`__test.methods`、S1/README/STATUS/PLAN/TEST-CASES |
| A4 | Major | 新 smoke 文件与五条门禁口径不一致 | **不新增**；transcript 纯函数/路由 happy path 折入 handoff-queue，归属/栅栏放 routes；保持五条 |
| A5 | Major | E10 放置/选择器/默认轮/主会话比对不具体 | S8-TEST §3：E9 后/E4 前；第 1 轮 `.first()` 默认只选第 1 轮，再第 2 轮 `.last()`；全选/插入/预览/发送；主会话 `textContent` 比对两轮块；24/24 |
| A6 | Major | 回合只按 start/assistant 分组，最后旁白可能被当最终回复 | §2.2 只用有 `turn/end` 的闭合轮；assistant 取该轮最后一条消息，无 text 就是空，不回退；尾轮开放 → `openTurn:true` 不返回；T6/T7/T8 |
| A7 | Major | 客户端纯函数契约不足（默认/插入/默认值/竞态） | §2.4 定义 `defaultTranscriptSelection`/`insertTranscriptContext`/`applyTranscriptDefaults`/`transcriptResponseApplies`/`selectorAvailability`/`transcriptErrorKey`；C1–C19 |
| A8 | Major | 默认选中当前轮无用例，openForward 未接 turn | E10 先从第 1 轮打开验证精确 turn；C1–C3；`openForward` 带 `turn` |
| A9 | Major | 旧 Host 404 无 seam/不可复现 | `transcriptErrorKey` + C15 + M3（旧构建/stub） |
| A10 | Major | 长线程/刷新全手工，截断提示 | T11/T13；C11/C17；M1/M2；RESULTS 记冷读耗时 |
| A11 | Minor | 截断字段无逐卡标记 | `truncatedFields` + `userTruncated/assistantTruncated` + 卡徽标 + `[truncated]`；C11 |
| A12 | Minor | 标签伪造/行终止符 | 内容每行缩进 2 空格；`\r\n/\r/\u2028/\u2029` 归一；S3 行首中和；C10/M4 |
| A13 | Minor | 读放大/审计 | §2.5 读取类不审计；§6 记尾部扫描与冷读成本 |
| A14 | Minor | 单向语义文案 | §2.1 固定"只作背景；问题/任务仍一个"；ask 默认来源标注 |
| A15 | Minor | 默认 index vs 绝对 turn | 卡片/模型文本用全局 own `index`；`turn` 只做 key/默认匹配；T5/C4 |
| A16 | Minor | ask/summary 默认是死规则 | 仅未编辑时回填；`questionEdited`/`summaryEdited`；C12–C14 |
| A17 | Minor | 请求竞态 | `requestKey` 捕获 + `transcriptResponseApplies`；C16 |
| A18 | Minor | S1 兼容矩阵未落盘 | `design/2.6/S1.md` 已改 15；§4 列入 |
| A19 | Minor | 卡片 XSS/i18n | 纯文本节点；i18n 键成对；C19 |

## 2. 复核

| 评审 | 复核结论 | 范围 |
|---|---|---|
| 架构/宿主 API | **PASS** | 3 Major + 9 Minor 全 closed |
| 安全与隐私 | **PASS** | 1 Major + 9 Minor 全 closed |
| 测试覆盖/测试方案 | **PASS** | 2 Blocker + 8 Major + 2 Minor 全 closed |

复核非阻塞项已处理：`Turn {index}` 统一；`openTurn` 不禁用选择器只显横幅；
`cutKnown/loading/error` 才禁用；T13 固定 11×20k → 保留 10、omitted 1；§4 摘要同步 6 个纯函数
与 E10 两步；冷读耗时记入 M1。

## 3. 最终判定

**S8 v2 设计与测试方案通过，可以进入 S8-1..S8-3 实现。**
实现按 `S8-TEST.md` 的 T1–T18 / C1–C19 / E10 / M1–M4 执行；双宿主 rc.5 + alpha.4；
每段跑两条 `node --check` 与五条 smoke；证据写入 `tests/RESULTS-2.6.0.md` §7。

## 4. 实现与测试（2026-12-10）

- 实现完成：`index.js` transcript 纯函数/路由（15 方法）；`client.js` 选择器/卡片/默认选中/
  替换追加/截断/错误映射/i18n。
- 五条 smoke 全绿（handoff-queue 150 checks）；`0.2.2-rc.5` 与 `0.2.3-alpha.4` GUI e2e 各
  **25/25**（含 E10 多轮两步默认、全选插入、预览、主会话、无回流）。
- 证据：`tests/RESULTS-2.6.0.md` §7；`.tmp/e2e-s8/artifacts/results.json`、
  `.tmp/e2e-s8/artifacts-alpha4/results.json`。
- 未覆盖：M1 真实 >100 轮长线程冷读耗时、M2 保存前 F5、M3 旧 Host 构建、M4 多轮注入；
  算法/映射已由 smoke 覆盖，手工项待补。
