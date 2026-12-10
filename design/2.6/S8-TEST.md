# S8-TEST — 多轮回传选择器测试方案（v2）

> 状态：2026-12-10 v2（按测试评审修订），**复核 PASS，已实施并通过**；对应
> `design/2.6/S8.md` v2；证据 `tests/RESULTS-2.6.0.md` §7。
> **S9 起**：同一 e2e 套件扩展到 40/40，E7 ask 改为自动关闭 + 侧聊通知，预览按钮文案/
> 定位器有调整；S8 的 25/25 是 S9 前基线，S9 后以 `S9-TEST.md` 为准。
> 原则：Host 算法用 fake 固定；客户端纯函数进 smoke-client；UI 走 e2e；真实长线程/旧 Host
> 只留手工。**不新增 smoke 文件**：transcript 纯函数/路由放 `smoke-handoff-queue.cjs`，
> 归属/栅栏放 `smoke-routes.cjs`，保持五条 smoke。

## 1. Host（`tools/smoke-handoff-queue.cjs`）

fake：`parent`/`child`/`route` 沿用现有；child 加可变事件日志、`inheritedEventCount`、
`childFollowups`；`agents.get` 可切换 live/stored；stored 走 fake `sessionPersistence.open`。
`transcriptTurns(events, cut)` 可单独调用。

| # | 用例 | fixture / 输入 | 期望 |
|---|---|---|---|
| S8-T1 | live cut | seed 事件（cut=5）+ own turn | `turns` 只含 own；不含 seed 文本 |
| S8-T2 | stored cut | `agents.get` 返回 undefined；持久 handle cut=5 | 同 T1；不 resume |
| S8-T3 | marker 回退 | 无 cut；最后 `session/end-seed {inherited:true}` seq=9 | `cut=10`；只含 seq≥10 |
| S8-T4 | cut 缺失 fail-closed | 无 cut、无 marker；seed 有文本 | `turns:[]`、`cutKnown:false`；响应无 seed 文本 |
| S8-T5 | 分组/序号 | 3 个闭合轮，turn 7/8/10 | index 1/2/3；turn 7/8/10；升序 |
| S8-T6 | 最终 assistant | 轮内 assistant A(text) + tool-call + assistant B(text) | assistant=B |
| S8-T7 | 最终无文本 | 轮内 A(text) + 最后 tool-call（无 text） | assistant=''；不回退 A |
| S8-T8 | 开放轮 | 最后 turn 有 start 无 end | 不返回该轮；`openTurn:true` |
| S8-T9 | 同轮多 user | 同一 turn 两条 user | 按 seq `\n\n` 拼接 |
| S8-T10 | 空轮/纯 tool | 无 user/assistant 文本的轮 | 跳过 |
| S8-T11 | 100 轮截断 | 101 个闭合轮 | 返回 100；`omittedTurns=1`；`index 2..101`；`truncated:true` |
| S8-T12 | 20k 字段截断 | assistant 20,001 字符 | 截到 20,000；`assistantTruncated:true`；`truncatedFields:[{turn,role:'assistant'}]` |
| S8-T13 | 200k 总截断 | 11 轮 × 20,000 字符 | 保留最近 10 轮（合计 200,000）；`omittedTurns=1`；`truncated:true` |
| S8-T14 | 事件过滤 | runtime-context、steering、handoffSource、纯图片 user | 均不进入 user/assistant；纯图片 user 的空文本不产生 user 卡 |
| S8-T15 | 只读 | 调用前后 | `resolveCalls=0`、`childFollowups=0`、child append=0、`lastUsed` 不变、audit 记录数不变 |
| S8-T16 | 15 方法 | `__test.methods` | 长度 15，含 transcript，无 handoff-status |

### 1b. 路由栅栏/归属（`tools/smoke-routes.cjs`）

| # | 用例 | 输入 | 期望 |
|---|---|---|---|
| S8-T17 | 归属 | 主会话 child / 别的 parent / 非法 id | 403 `not-a-side-chat` / 400 `bad-request` |
| S8-T18 | 栅栏 | 跨域 / 缺自定义头 / 非 JSON / 缺 child | 403 / 403 / 415 / 400 |

> T17/T18 放 routes，因为它已有 header/跨域/非 JSON fake；handoff-queue 的 `fakeRequest`
> 没有 header 注入。S8.md §4 已按此拆分。

## 2. Client 纯函数（`tools/smoke-client.cjs`）

| # | 用例 | 输入 | 期望 |
|---|---|---|---|
| S8-C1 | 默认精确轮 | turns index 1/2/3，request.turn=8 | `{selected:['8:user','8:assistant'],currentTurnMissing:false}` |
| S8-C2 | 默认缺失 | request.turn=99 不在 turns | `selected:[]`、`currentTurnMissing:true` |
| S8-C3 | 默认无 turn | request.turn undefined | 选最后一轮两卡 |
| S8-C4 | 拼接格式 | 选 index 1、2（turn 7/8） | `Turn 1`/`Turn 2`（用全局 own 序号） + `User:`/`Assistant:`；每行缩进 2 空格 |
| S8-C5 | 角色单选 | 只选 assistant | 无 `User:` 段 |
| S8-C6 | 空选 | selected=∅ | `{text:'',allowed:false,reason:'empty'}` |
| S8-C7 | replace | existing='old' | text=built |
| S8-C8 | append | existing='old'、built='new' | `old\n\nnew` |
| S8-C9 | 200k 边界 | existing+built=199999/200000/200001 | allowed true/true/false（`too-large`） |
| S8-C10 | 换行归一 | `\r\n`/`\r`/`\u2028`/`\u2029` + 伪 `User:` | 只有 `\n`；伪标签在缩进内 |
| S8-C11 | 截断标记 | assistantTruncated=true | 文本含 `[truncated]`；卡拿到 `assistantTruncated` |
| S8-C12 | ask 默认 | question 空、未编辑；最后 user='Q' | `applyTranscriptDefaults` 返回 question='Q' |
| S8-C13 | summary 默认 | summary 空、未编辑；最后 assistant 首行='S' | **S9 起替换**：`applyTranscriptDefaults` 只回填 question；summary 默认由 S9 `summarizeHandoff` 负责（见 S9-TEST C14） |
| S8-C14 | 编辑不覆盖 | questionEdited/summaryEdited=true | 原值不变 |
| S8-C15 | 错误映射 | 404/403/500 | `forward.hostOutdated` / 通用 / 通用 |
| S8-C16 | 请求竞态 | `transcriptResponseApplies(oldKey,newKey)` | false；相同 key true |
| S8-C17 | 可用性 | cutKnown:false / loading / error / openTurn | `selectorAvailability` 前三种 disabled+reason；openTurn 仍 enabled，另给 banner |
| S8-C18 | 常量对照 | 客户端 `MAX_TRANSCRIPT_CONTEXT` | === 200000；与 index.js `MAX_HANDOFF_CONTEXT` 静态对照 |
| S8-C19 | i18n | zh/en 字典 | 选择器 key 成对，无缺键 |

## 3. E2E（`tests/e2e/sidechat.e2e.cjs`，19 项基础上加 E10）

前置：E3 第 1 轮 `SIDE-OK`；E10 在 E9 之后、E4 之前。

1. 侧聊发送第 2 轮 `SIDE-TWO-…`，等回复；
2. **先点第 1 轮回复的 forward（`.first()`）**，打开选择器；断言默认只选第 1 轮（2 卡）、
   第 2 轮未选、不是全选；关闭对话框。这验证 `openForward` 的 turn 接线（不是回退最后一轮）。
3. 点第 2 轮回复的 forward（`.last()`），打开选择器；断言默认只选第 2 轮；
4. 点"全选"→"插入"；断言 context 含 `Turn`/`User:`/`Assistant:` 与两轮 token；
5. 预览；确认；发送；
6. 主会话 `[data-conversation-scroll]` 内、handoff 行之后出现两轮 token；把预览文本的
   两轮关键块与 `mainConversation.textContent()` 比对（不只比 token）；侧聊消息数不变；
7. E7/E8/E9 回归；双宿主 rc.5 + alpha.4（alpha.4 的 `data-chat-turn` 回退也跑）。

选择器暴露：`[data-sd-transcript-card]`、`data-sd-transcript-turn`、`data-sd-transcript-role`、
`data-sd-transcript-selected`，供默认/全选断言。

计数：E1–E9 19 项 + E10 6 项（第二轮、第 1 轮默认、第 2 轮默认、全选插入、预览、主会话/无回流）
= **25/25**（已实测 rc.5 与 alpha.4 各 25/25）。

## 4. 手工 / 长线程（RESULTS 记录）

| # | 场景 | 方法 | 期望 |
|---|---|---|---|
| S8-M1 | 真实 >100 轮侧聊 | 隔离实例，选最近 100 轮；记录冷读耗时 | banner 省略较早轮；序号为全局 index；冷读耗时写入 RESULTS |
| S8-M2 | 保存前 F5 | 侧聊刷新前打开选择器 | 从持久日志取到近期轮；不返回 seed |
| S8-M3 | 旧 Host 404 | 装 S8 之前的插件构建，或 stub `callApi` 404 | 提示手动合并；单轮回传仍可用 |
| S8-M4 | 多轮注入 | 两轮 assistant 文本含伪围栏/`User:` | 预览仍只有一对真实围栏；伪行缩进/中和 |

## 5. 回归与门禁

- `node --check index.js`、`node --check client.js` 两条。
- `smoke-routes`、`smoke-save`、`smoke-client`、`smoke-handoff-queue`（含 transcript）、
  `smoke-resources` 五条全绿。
- S3 的 E1–E9 19/19；S5 v6 的 smoke/e2e 回归；save/resources 不变。
- 15 方法：两处 handoff-queue、routes、S1、README/STATUS/RESULTS/DESIGN 同步。
- 证据：`.tmp/e2e-s8/<host>/results.json`、`tests/RESULTS-2.6.0.md` §7。

## 6. 通过条件

- S8-T1..T16 全绿（handoff-queue）+ T17/T18 全绿（routes）；
- S8-C1..C19 全绿；
- e2e 24/24（rc.5 + alpha.4）；
- 五条 smoke 全绿；
- 手工 M1–M4 有记录（M4 可 optional）；
- 没有未解释的 14/15 方法残留。
