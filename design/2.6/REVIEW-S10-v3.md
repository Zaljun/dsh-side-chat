# S10 设计与测试方案评审记录（v3）

> 对象：`design/2.6/S10.md` v3 + `design/2.6/S10-TEST.md` v3。
> 三份独立评审：架构/宿主 API、安全与隐私、测试覆盖/测试方案。
> 结论：设计 v3 PASS（含后续文档清理）；测试方案 v3 PASS；已实现并通过 smoke + 双宿主 e2e。

## 1. 初评

| 评审 | 对象 | 结论 | Blocker | Major | Minor |
|---|---|---|---|---|---|
| 架构/宿主 API | S10 v1 | PASS WITH CHANGES | 0 | 2 | 8 |
| 安全与隐私 | S10 v1 | PASS WITH CHANGES | 0 | 2 | 7 |
| 测试覆盖 | S10-TEST v1 | **FAIL** | 1 | 4 | 7 |

### 关键处置

| # | 问题 | v3 处置 |
|---|---|---|
| 1 | 自动 dryRun 不可测/E11j 不可区分 | 采纳架构建议 **A：可选预览 + 直接 delivery**，不再在 send 前 dryRun；E11p/q/j/r/s 用 `page.on('request')` 断言只一条 delivery；E11r 旧 Host 400 |
| 2 | 重入/双击 | `sendingRef` 同步守卫；`previewNow` 成功/catch 都丢弃发送中响应；E11s |
| 3 | ask/delegate 知情弱化 | `.sd-envelope` 紧凑确认行（将提问/将执行+验收数）；E11e/f |
| 4 | 旧 Host 形状 | E11r `bad-request`；`confirmation-required` 为防御分支 |
| 5 | continue mainTask 竞态 | `mainTaskBusy` + `sendGateState` `main-task`；C4/E11n |
| 6 | 全局 nowrap | 只限 `.sd-acceptance-row .sd-small-button` |
| 7 | details marker/焦点 | `list-style:none` + `::-webkit-details-marker`；C7/M2 |
| 8 | 计数 | S9 实际 40 + E11p/q/r/s = **44** |
| 9 | 文档 superseded | S10 明确取代 S3 §3.8.1 / S9 §2.2 的必选预览；DESIGN H-08 口径 |
| 10 | 摘要清空提示 | 行内 hint「自动：类别+内容；清空仍自动」 |

## 2. 复核

| 评审 | 复核结论 | 说明 |
|---|---|---|
| 架构/宿主 API | **PASS** | 2 Major + 8 Minor closed；A 方案、envelope、sendingRef、文档清理 |
| 安全与隐私 | **PASS** | 2 Major + 7 Minor closed；preview 并发、旧 Host、mainTaskBusy、nowrap、hint |
| 测试覆盖/测试方案 | **PASS** | 1 Blocker + 4 Major + 7 Minor closed；T/C/E11p–s/44 |

## 3. 实现与测试

- 实现：`client.js` CSS/JSX（验收按钮、限制条件轻卡片、摘要行内说明、可选预览、紧凑确认行）；
  `sendGateState`/`sendingRef`/`mainTaskBusy`；send 直接 delivery；preview 响应丢弃。
- smoke：`smoke-handoff-queue` **161 checks**（Host 回归）；client smoke 含 S10 纯函数/静态断言；
  routes/save/resources 绿。
- e2e：`0.2.2-rc.5` **44/44**；`0.2.3-alpha.4` **44/44**。
- 证据：`tests/RESULTS-2.6.0.md` §9；`.tmp/e2e-s10/artifacts/results.json`、
  `.tmp/e2e-s10/artifacts-alpha4/results.json`。
- 未覆盖：M1 窄屏验收、M2 限制条件视觉/键盘、M3 摘要行布局、M4 可选预览/旧 Host 视觉；
  自动 e2e 已覆盖主路径与请求计数。
