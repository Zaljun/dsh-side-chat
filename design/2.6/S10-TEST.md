# S10-TEST — UI 小项 + 可选预览 测试方案（v3）

> 状态：2026-12-10 v3，“可选预览 + delivery 校验”；**复核 PASS；已实施，双宿主 44/44**。
> 对应 `design/2.6/S10.md` v3；证据 `tests/RESULTS-2.6.0.md` §9。

## 1. Client 纯函数 / 静态（`tools/smoke-client.cjs`）

| # | 用例 | 输入 | 期望 |
|---|---|---|---|
| S10-C1 | `sendGateState` 基本 | `{localError:'', confirmed:true, locked:false, mainTaskBusy:false}` | enabled true（预览不影响） |
| S10-C2 | `sendGateState` locked | 同上 + locked:true | enabled false, blockedReason='sending' |
| S10-C3 | `sendGateState` local/confirm | localError 非空 / confirmed false | disabled + 'local-error'/'confirm' |
| S10-C4 | `sendGateState` mainTask | continue + mainTaskBusy:true | disabled + 'main-task' |
| S10-C5 | i18n 新 key | zh/en | 限制条件/可选/回传摘要/自动：类别+内容；清空仍自动/summaryHintTitle/previewOptional/envelope.ask/delegate/mainTaskLoading/blocked.* 成对；源码不再引用 previewRequired/previewReady |
| S10-C6 | 验收 CSS | source | `.sd-acceptance-row .sd-small-button` 含 `flex: 0 0 auto`/`white-space: nowrap`/`min-width`；不要求全局 nowrap |
| S10-C7 | advanced | source | `.sd-advanced` border/background/border-radius；summary `list-style:none` + `::-webkit-details-marker`；`.sd-optional-chip` 存在 |
| S10-C8 | summary inline | source | hint 在 `.sd-summary-head` 内；无独立摘要 hint `<p>` |
| S10-C9 | optional preview | source | 预览按钮无 `aria-required`/`data-sd-preview-required`；有 `forward.previewOptional` |
| S10-C10 | send source | source | `canSend` 不引用 `previewValid`；`send()` 直接 `buildDeliveryBody`；有 `sendingRef` 同步守卫；preview 响应发送中丢弃 |
| S10-C11 | compact envelope | source | ask/delegate 确认区渲染 `.sd-envelope`，用 firstSummaryLine/acceptance |
| S10-C12 | 既有回归 | S8/S9 纯函数 | 摘要/选择器/notice 全部仍绿 |

## 2. E2E（`tests/e2e/sidechat.e2e.cjs`，S9 40 项）

### 2.0 请求捕获

E11p/q/j/r/s 使用 `page.on('request')` 记录 `**/side-discussion/api/handoff` 的
`postDataJSON()`；断言发送阶段只有 delivery（预览阶段可有一条 dryRun）。E11j/r 用
`page.route` 返回 500/400，delivery 请求计数=1，不产生通知。

### 2.1 更新（S9 会红）

- **E11a**：两个按钮可见；有 optional 提示；**无** `data-sd-preview-required`/`*`；
  发送因未勾选确认而禁用。
- **E11b**：预览展开→收起→再展开；发送仍因未确认禁用；无必选提示（删除 requiredGone）。
- **E11c**：改 context 后点预览，重新取预览（删除 requiredAgain/必选提示断言）。
- **E11j**：不打开预览，勾选确认 + 发送；`page.route` 让 `handoff` delivery 返回 500；
  断言对话框仍开、通用错误、无通知；请求计数=1（无额外 dryRun）。
- 其余 E11d–E11o 保持；E11e 增加 ask `sd-envelope` 断言、E11i 增加 delegate envelope 断言。

### 2.2 新增

| # | 步骤 | 期望 |
|---|---|---|
| E11p | 打开 inform 对话框，填 context，不点预览；勾选确认 → 发送；记录请求 | 只一条 delivery 请求（payload.context 与当前一致，无 dryRun）；点击后发送按钮立即 disabled；对话框 1.2s 关闭；卡片/侧聊通知出现；预览面板未自动展开 |
| E11q | 打开 inform，点预览成功；改 context 使 stale；不重新点预览，勾选确认 → 发送 | 预览请求之后发送阶段只有一条 delivery；delivery 的 payload.context 为**新** context；对话框关闭；无错误；不使用旧 preview |
| E11r | 旧 Host：不预览，勾选确认；route 让 delivery 返回 400 `bad-request`（`confirmation-required` 可作防御性分支） | 对话框仍开、显示 `forward.hostOutdated`；无通知；请求计数=1 |
| E11s | 未预览，勾选确认；连续点击发送两次 | 只有一条 delivery 请求；一张卡片/一条通知；无 page error |

计数：S9 40 + E11p/q/r/s = **44/44**（双宿主分别记录）。

### 2.3 回归

- E7 ask、E8 preview match、E9 card continue、E10 多轮、E11d–E11o 全部保持；
- 发送中 `sendingRef` 同步守卫；`sending` 时第二次点击直接返回；
- 失败/旧 Host 不关闭；成功后 1.2s 关闭 + S9 通知；
- E11p/q/r/s 放在 E11o 之后、E4 之前；E11p 的卡片 wait 上限（inform 不唤醒，主会话卡片应尽快
  出现；若主会话运行中，等 idle/卡片）。
- E11n 观察 continue 的 mainTask 回填：若按钮在回填中 disabled（`mainTaskBusy`），记录
  `forward.mainTaskLoading`；回填完成后可发送。
- 本地长度（context 200k/field 20k/acceptance 20 条/constraints 5000）按 S10 口径交给 Host
  400，不在 S10-TEST 单独造超长 fixture；如实现补了本地上限，再追加用例。

## 3. 手工 / 视觉

| # | 场景 | 期望 |
|---|---|---|
| S10-M1 | 窄屏验收标准 | “删除”横排、不换行；输入框不被挤没 |
| S10-M2 | 限制条件 | 轻卡片 + 箭头 + 可选 chip；展开/收起；键盘可操作；不抢主色 |
| S10-M3 | 摘要行 | 标签+hint 一行（必要时换行）；恢复自动在右；下方独立提示「摘要只用于卡片显示，不会作为回传内容发给主会话」 |
| S10-M4 | 可选预览 | 不预览可发送；点开可看；旧 Host 失败提示；双击只发一次 |

## 4. 回归与门禁

- `node --check index.js` 和 `node --check client.js` 两条。
- 五条 smoke 全绿（S10 不加新文件）。
- 双宿主 rc.5 + alpha.4；E1–E11 44/44。
- 15 方法/transcript/S3 围栏/S8/S9 语义不变。
- 证据：`.tmp/e2e-s10/<host>/results.json`、`tests/RESULTS-2.6.0.md` §9。

## 5. 通过条件

- S10-C1..C12 全绿；
- E11p/q/r/s 全过；E11a/b/c/j/i 更新全过；双宿主 44/44；
- 五条 smoke 全绿；
- 手工 M1–M4 有记录（视觉至少截图）；
- 无预览必选提示/`*` 残留；发送不因未预览禁用；
- E11p/q 的 delivery 请求 body 与当前字段一致；E11p/q/j/r/s 请求计数正确。
