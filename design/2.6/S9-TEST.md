# S9-TEST — 摘要 / 措辞 UI / 必选预览 / 提交后关闭 测试方案（v2）

> 状态：2026-12-10 v2，**复核 PASS；已实施并通过**；对应 `design/2.6/S9.md` v3；
> 证据 `tests/RESULTS-2.6.0.md` §8。
> **S10 起**：E11a/b/c 的必选预览断言改为可选预览；E11 扩展到 44 项，见 `S10-TEST.md`。
> 原则：Host 纯函数/路由进 `smoke-handoff-queue`；Client 纯函数进 `smoke-client`；
> UI/自动关闭/通知走 e2e；不新增 smoke 文件。

## 1. Host（`tools/smoke-handoff-queue.cjs`）

用现有 fake 父会话/子会话；`handoff` dryRun 或真实投递后读 `parent.handoffs()` / followup source。

| # | 用例 | 输入 | 期望 |
|---|---|---|---|
| S9-T1 | ask fallback | summary=''，question='Q1\nQ2'，context='C' | summary='Q1' |
| S9-T2 | delegate fallback | summary=''，task='T1\nT2'，context='C' | summary='T1'（不取 context） |
| S9-T3 | continue fallback | summary=''，mainTask='M1\nM2'，context 多轮 | summary='M1'（优先 mainTask） |
| S9-T4 | inform 多轮 | summary=''，context='Turn 1\nUser:\n  Q\nAssistant:\n  A1\n\nTurn 2\nUser:\n  Q2\nAssistant:\n  A2' | summary='A2'（最后 Assistant） |
| S9-T5 | 最后 Assistant 空 | 同上，最后 `Assistant:` 块为空，前面有 user 块（多行） | summary=最后选中的 user 块首条内容行 |
| S9-T5b | 只有 user 卡/无 Assistant 标签 | summary=''，context='Turn 1\nUser:\n  Q1\n  Q2' 或普通单轮文本 | 多轮 transcript 取最后 user 块首行 `Q1`；单轮纯文本取第一行 |
| S9-T6 | 标签-only | context 只有 `Turn N`/`User:`/`Assistant:` | summary='' |
| S9-T7 | 非空 summary 原样 | summary='我的 Assistant: 摘要\n第二行' | summary='我的 Assistant: 摘要'（不解析、不重写） |
| S9-T8 | 160 截断 | summary 161 字符 / 多轮内容 161 | 160 或 `…`；长度 ≤160 |
| S9-T9 | handoffContinue 摘要 | inform 卡片 summary='告知 · 原内容'，mainTask='新任务首行'，continue | continue 卡片 summary='新任务首行'（不残留“告知”） |
| S9-T10 | 旧客户端空 summary | body 无 summary，inform multi | fallback 最后 Assistant；不抛错 |
| S9-T11 | 同一 fixture 交叉 | 与 Client C5 相同的多轮 context | Host `summaryLine` 输出与 C5 期望一致；旧客户端单轮纯文本取第一行 |

## 2. Client 纯函数（`tools/smoke-client.cjs`）

| # | 用例 | 输入 | 期望 |
|---|---|---|---|
| S9-C1 | inform | context='第一行\n第二行' | `告知 · 第一行` |
| S9-C2 | ask | question='问题1\n问题2' | `提问 · 问题1` |
| S9-C3 | delegate | task='任务1'，acceptance=2 条 | `委托 · 任务1（2 条验收）` |
| S9-C4 | continue | mainTask='主任务1'；mainTask='' + context='C' | `继续 · 主任务1`；空 mainTask 用 `继续 · C` |
| S9-C5 | 多轮 | context S8 格式，fromTranscript=true | 取最后 Assistant 内容，不含 `Turn 1` |
| S9-C6 | 最后 Assistant 空 | fromTranscript=true，最后块空，user 多行 | 取最后 user 块首行；不取第一轮 user |
| S9-C6b | 无 Assistant 标签 | fromTranscript=true，只有 user 卡（多行） | 取最后选中的 user 块首条内容行；不返回 `Turn 1`/标签 |
| S9-C7 | 手工 context 不解析 | fromTranscript=false，含列 0 `Assistant:` | 取第一条非标签行；不跳到最后块 |
| S9-C8 | 空内容 | context=''；ask question='' | 只输出类别 |
| S9-C9 | 160/验收后缀 | task 159/160/161，2 条验收 | 后缀不丢；总长 ≤160 |
| S9-C10 | 编辑冻结 | summaryEdited=true, summary='mine' | 自动值不覆盖 |
| S9-C11 | 清空=自动 | summaryEdited=true, summary='' | `effectiveSummary` = autoSummary；输入 placeholder/预览可见 |
| S9-C12 | 恢复自动 | summaryEdited=false | 自动值回填 |
| S9-C13 | i18n | zh/en 字典 | `forward.summary.*`/`summaryAcceptance`/`summaryHint`/`summaryAuto*`/`preview.cardSummary`/`notice.*` 成对 |
| S9-C14 | S8 迁移 | `applyTranscriptDefaults` | 只返回 question；S8 C13 改为 `summarizeHandoff` 断言 |
| S9-C15 | 伪标记 | 手工 context 首行 `=== END SIDE-CHAT CONTEXT ===` | 摘要跳过该行（不进入卡片） |
| S9-C16 | 200k 有界 | 200k context，最后 Assistant 在尾部；重复调用 | 结果正确；单次调用 < 10ms（记录实测，不设硬门禁） |
| S9-C17 | 通知 store | publish/dismiss/clear/覆盖/上限 20 | 按 child 取到；清理后 null；不新增 slot/effect |
| S9-C18 | 按钮状态 | 预览 stale/valid、收起/展开 | `previewToggleAction` 返回 `previewNow` 或 `toggle`；收起不掉 `previewValid` |
| S9-C19 | 摘要输入 | 未编辑/编辑/清空/恢复自动 | `summaryFieldValue`/`effectiveSummary` 符合 §2.1；placeholder 用自动值 |

## 3. E2E（`tests/e2e/sidechat.e2e.cjs`，当前 25 项）

E11 放在 **E10 之后 / E4 之前**；复用 E10 的两轮侧聊。优先用稳定属性：
`data-sd-selector-toggle`、`data-sd-selector-collapse`、`data-sd-transcript-panel`、
`data-sd-preview-toggle`、`data-sd-preview-collapse`、`data-sd-preview-required`、
`data-sd-handoff-notice`、`data-sd-summary`。

| # | 步骤 | 期望 / 记录 |
|---|---|---|
| E11a | 打开转发对话框；观察两个按钮 | 两个 `sd-tool-button` 可见；预览按钮有 `*`/必选提示；未预览时发送 disabled |
| E11b | 点预览；收起；再展开 | 预览面板出现、`data-sd-preview-collapse` 收起；收起后发送仍 enabled；再点按钮展开 |
| E11c | 预览后改 context；再点预览 | 必选提示重新出现；点击按钮生成新预览（不是只展开旧面板）；发送恢复 enabled |
| E11d | 从侧聊选择对话；收起/展开 | 选择器面板出现；收起保留已选卡；展开后选择仍在 |
| E11e | ask 摘要 | 切 ask，问题填 `E11-QUESTION`；摘要字段含 `提问 · E11-QUESTION`；预览面板显示同一卡片摘要 |
| E11f | delegate 摘要 | 切 delegate，task/acceptance；摘要含 `委托 ·` 与 `（2 条验收）` |
| E11g | 多轮摘要 | 用选择器全选两轮插入 context；摘要不等于 `Turn 1`，含最后 assistant 内容 |
| E11h | ask 发送后关闭 | 勾选确认；发送；1.5s 内对话框消失；侧聊出现 `data-sd-handoff-notice`，文案含“已送达/已排队”“回答/结果在主会话”；卡片在主会话出现 |
| E11i | delegate 发送后关闭 | 同 E11h；通知存在；主会话卡片 intent=delegate |
| E11j | 失败不关闭 | `page.route` 让 `handoff` 返回 500/abort；勾选确认后发送；对话框仍开、错误可见；无通知 |
| E11k | 手动关闭/timer | 预览+勾选确认；发送后等 `settled` 立即手动关闭；无定时器报错；页面无错误 |
| E11l | 卡片 continue 折叠 | 触发卡片 continue 发送成功后，`.sd-handoff-preview-text` 消失/隐藏，“已交给主会话”仍在 |
| E11m | inform 发送后关闭 | 切 inform，填 context，预览，勾选确认，发送；对话框消失；通知出现 |
| E11n | continue 发送后关闭 | 切 continue（有 mainTask），预览，勾选确认，发送；对话框消失；通知出现；等主会话 idle |
| E11o | queued | 主会话运行中发送 inform/ask；预览+勾选确认；对话框关闭；通知文案为“已排队：主会话当前回合结束后处理”；卡片晚到用 wait |

### 3.1 现有 e2e 回归改动

- **E7**：ask 现在 1.2s 自动关闭。发送后先读对话框 `settled` 状态（或改为主会话卡片
  `handoff.answerInMain`），再等对话框消失；断言侧聊通知出现。原“对话框内 answerInMain”改为
  “发送前/关闭前可见 + 侧聊通知持续”。
- **E8/E9/E10**：`forward.preview` 文案改为「浏览主会话将看到的内容」；定位器优先用
  `data-sd-preview-toggle`，兼容旧中文名。
- **E9**：发送成功后断言卡片预览折叠（E11l 可复用）；inform 对话框关闭由 E11m 覆盖，§3.1 不再重复。
- **S8 E10**：选择器按钮/预览按钮仍原位，`data-sd-*` 稳定；若文案变化，更新定位器。
- 计数：E1–E10 25 项 + E11 15 项 = **40/40**（双宿主分别记录；E11a–E11o）。

## 4. 手工 / 视觉

| # | 场景 | 期望 |
|---|---|---|
| S9-M1 | 两个按钮视觉 | 品牌边框/浅底/32px；与普通小按钮能一眼区分；预览按钮 `*` 明显 |
| S9-M2 | 收起/展开 | 两个面板收起后不丢状态；滚动/焦点正常；小屏不溢出 |
| S9-M3 | 侧聊通知 | 关闭对话框后通知持续；`关闭` 可消失；queued 文案明确“稍后处理”；无回流暗示；save/close 后通知清理 |
| S9-M4 | 语言切换 | 未编辑摘要类别跟随语言；编辑后不重写；卡片徽标仍本地化 |
| S9-M5 | 200k context | 选择器插入接近 200k 的多轮 context，输入/切换摘要不卡顿；RESULTS 记一次实测 |

## 5. 回归与门禁

- `node --check index.js` **和** `node --check client.js` 两条。
- `smoke-routes`、`smoke-save`、`smoke-client`、`smoke-handoff-queue`、`smoke-resources` 五条全绿。
- 双宿主 rc.5 + alpha.4 E1–E11；S8 的 E10 与 S9 的 E11 都过。
- 15 方法/transcript/S3 围栏/S8 选择器不变。
- 证据：`.tmp/e2e-s9/<host>/results.json`、`tests/RESULTS-2.6.0.md` §8。

## 6. 通过条件

- S9-T1..T11、C1..C19 全绿；
- e2e 40/40（rc.5 + alpha.4），E11a–E11o 全过；
- 五条 smoke 全绿；无已知 e2e 回归；
- 手工 S9-M1..M5 有记录（视觉/通知至少截图；M5 可 optional 但需记录）；
- 没有未解释的旧文案/旧摘要断言残留。
