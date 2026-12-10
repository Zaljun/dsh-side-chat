# S3（handoff v2）三份评审与 v3 处置

> 评审对象：`design/2.6/S3.md` v2（2026-12-10，H-07 不做）。
> 三份独立评审：架构/宿主 API、安全与隐私、测试覆盖。
> v2 → v3 修订后复核：三份均 PASS。代码未改。

## 1. 初评结论

| 评审 | 结论 | Blocker | Major | Minor |
|---|---|---|---|---|
| 架构 / 宿主 API | PASS WITH CHANGES | 0 | 6 | 6 |
| 安全与隐私 | PASS WITH CHANGES | 1 | 9 | 2 |
| 测试覆盖 | **FAIL**（测试方案层） | 2 | 7 | 3 |

方向（H-07 不做、单一 `renderHandoff`、dryRun 复用、UI 状态止于送达、11 方法）三份都认可；
问题集中在预览的归属与无副作用、预览/送达的绑定、围栏外文本、重复 id 竞态、卡片 continue、
legacy 矩阵、H-09 语义与测试可观测性。

## 2. Blocker / Major 与 v3 处置

| # | 级别 | 问题（评审） | v3 处置（`S3.md`） |
|---|---|---|---|
| B1 | Blocker | dryRun 没有与送达相同的 child/parent 归属校验，成为跨会话读取 `mainTask` 的原语；且会 `resolveParentAgent`/`touch`/写审计 | §3.4 独立分支：`childIdentity` + `requireSideChat` → 403 后才渲染；不 resolveParentAgent/touch/queue/followup/append/冷恢复；仅元数据审计；T6 断言 403 无 text、resolveAgent 0 次、lastUsed 不变 |
| B2 | Blocker | e2e E7 的 "ASK-OK" 在提问/预览/卡片里已出现，等待 `body` 会立即为真；且 E7 追加在没有可转发回复的 E6 之后 | §6.2 E7 移到 E3 之后；数字令牌（17+25→42）；等待限定主会话容器 + handoff 行之后的 assistant；侧聊消息数不变；E8 不依赖卡片 |
| M1 | Major | 预览/送达没有服务端绑定；`handoffId` 可被客户端自选；mainTask 在冷父预览/热父送达间漂移 | **根除**：预览不回传 `handoffId`，送达才生成；模型文本不含 id；`handoff` 送达**从不重算** `mainTask`（原样使用，含空串）；T5 对真实送达消息断言 |
| M2 | Major | summary 由侧聊文本派生却渲染在围栏外；header 可伪造 | summary 完全移出模型文本（只做卡片 source，≤160）；`constraints` 仅用户输入；context 逐行中和围栏/头部标记；T4 改行首性质断言 |
| M3 | Major | 重复 `handoffId` 的 check-then-append 竞态（queued/inbox 窗口） | 随 M1 根除：无客户端 id、无重复检查、无 in-flight 表；重试最多产生两条不同 id 的消息（UX 问题，非安全） |
| M4 | Major | 新客户端 × 旧 Host 可能"预览即送达"；卡片 continue 绕过预览 | 预览体白名单（无 confirmed/content/summary/id）；Host 对 dryRun+confirmed 400 `bad-preview`；`v===2` 只做预览门禁；卡片 continue 两步：dryRun 预览 → 确认 → `handoff-continue`（带预览的 mainTask）；旧 Host 400 不发送 |
| M5 | Major | 审计口径矛盾（dryRun 不审计 vs 补 dryRun）；错误消息回显 intent/字段值 | §3.10：dryRun 也审计、仅元数据、永不记正文；错误消息只报 code/字段名/上限；同源信任边界写明 |
| M6 | Major | 围栏 token 不是硬隔离；T4 不可证伪 | 固定围栏 + 逐行中和；T4 只断言行首性质；§10 明确"非硬隔离" |
| M7 | Major | continue 空 mainTask 时 instruction 仍说"继续上面的主任务"，模型可能拿正文当任务 | continue instruction 增加"没有主任务不要从 context 猜，先问用户"；T12 断言 |
| M8 | Major | 四条 instruction 缺"不是审批/授权" | 四条统一加"not tool approval / not a permission grant / 不授权任何动作" |
| M9 | Major | legacy 矩阵不全：旧客户端 delegate 必 400；ask 无 question 400；旧 continue 无 mainTask | §3.2 明确 legacy 矩阵与旧客户端提示限制；T2 四意图矩阵；旧对话框 continue 空 mainTask 的降级写清 |
| M10 | Major | H-09 的 queued/顺序没有用例；inform 不走 Host inbox | §3.7 定义 `queued`=当前有 open turn、不承诺 inbox 顺序；inform 由插件 turn/end append；T9/T10 两态断言，T11 保持 |
| M11 | Major | 测试不可观测：child fake 无 append/ctx.on；"无回流"无观测点 | T9/T10 用 child append/followup/ctx.on 计数，父回合结束后二次断言；不新增生产导出 |
| M12 | Major | alpha.4 若丢 `source` 自定义字段，`lastMainTask` 会把 handoff 当主任务；E8 依赖卡片 | `lastMainTask` 增加 `[Side-chat handoff` 文本前缀兜底；E8 改与主会话 user 消息 `textContent` 比对；出口拆为 rc.5 必须绿、alpha.4 记录 source 状态 |
| m1–m6 | Minor | schema 缺 child/parent；provenance/turnSeq；响应契约；legacy；summary 160/240；方法枚举 | 逐项写入 v3（§3.1/§3.4/§3.2/§3.10/§6.1）；`__test.methods` 精确 11；`node --check` 拆两条；五条 smoke 列入出口 |

## 3. 未采纳的建议：HMAC 预览令牌

安全评审建议把 `handoffId` 改成 HMAC 绑定的预览令牌（覆盖 parent/child/字段哈希/文本哈希），
送达验签。**未采纳**，理由：

1. v3 已从结构上移除"客户端 id"：预览不回传 id、送达才生成、模型文本不含 id；原缺陷的两个
   可观测后果（同 id 不同文本、跨父重放）不再存在。
2. 预览与送达的一致性由"同一 `renderHandoff` + 同一组字段 + mainTask 不重算"保证；这是**诚实
   客户端的 UX 不变量**，不是权限边界。服务端不缓存预览是设计事实，把它伪装成安全凭证只会增加
   状态/密钥/重启失效面。
3. 真正的权限边界是 S1 的来源栅栏 + `auth:'required'` + dryRun 的 ownership 校验；已由 B1 闭合。
4. 安全评审复核接受该替代（"closed（替代方案接受）"），前提是送达路径任何情况下都不重算
   `mainTask`——v3 已写成硬约束。

## 4. 复核结论

v3 修订后，只复核原 Blocker/Major（不重审全片）：

| 评审 | 复核结论 | 复核范围 |
|---|---|---|
| 架构 / 宿主 API | **PASS** | 6 Major + 6 Minor，12/12 closed |
| 安全与隐私 | **PASS** | 1 Blocker + 9 Major，10/10 closed；6 条非阻塞实现守卫已写入 |
| 测试覆盖 | **PASS** | 2 Blocker + 7 Major + 3 Minor，12/12 closed |

复核提出的非阻塞项已处理：

- 中和只保证**行首**，不声称"不可能伪造"；T4 按行首断言。
- 卡片 continue 的 dryRun **不带 `mainTask` 键**（按键存在性派生默认值；空串=已给出）。
- `__test.methods` 只在 `DSH_SIDE_DISCUSSION_TEST=1` 挂载；`smoke-routes` apply 前设 env。
- 旧客户端看不到"版本过旧"的具体提示（通用失败），记录为失败安全的已知限制。
- `handoffRef` 仅 dryRun 允许；送达带它 → 400 `bad-payload`。
- 审计的 child/parent id 限长 ≤200 + 安全字符集；403 响应体无 text/mainTask/summary。
- `handoff-continue` 的 mainTask 按键存在性判断，空串不重算。
- §1.1/PLAN H-09 的"顺序"改为"queued 两态，不承诺 inbox 顺序"。

## 5. 最终判定

**S3 v3：三份评审复核 PASS，可以进入实现。** 实现按 S3-1 → S3-2 → S3-3 分段；每段跑
`node --check index.js`、`node --check client.js` 与五条 smoke，双宿主 e2e 按 §6.2 的
rc.5/alpha.4 拆分出口执行。

**残留风险（实现/发布时保留）**：

- 只读是工具守卫，不是沙箱；H-07 不做意味着 ask/delegate 的答案只在主会话。
- 围栏是"措辞 + 中和 + 用户确认字段"的综合缓解，不是硬隔离；注入行为只做手工评估。
- 同源调用方被视为可信；`handoffId` 不是权限凭证。
- alpha.4 的 `source` 自定义字段若丢失，卡片降级；`lastMainTask` 已有文本前缀兜底。
- 保存副本包含继承的主会话历史（截至 fork），文案必须写清。

## 6. 实现与测试（2026-12-10）

- 实现完成：`index.js` / `client.js`；五条 smoke 全绿（handoff-queue 116 checks）；
  `0.2.2-rc.5` 与 `0.2.3-alpha.4` GUI e2e 各 **19/19**（含 E7 ask 单向、E8 预览一致、E9 卡片 continue 两步预览）。
- 证据：`tests/RESULTS-2.6.0.md` §6；`.tmp/e2e-s3/artifacts6/results.json`、
  `.tmp/e2e-s3/artifacts-alpha4b/results.json`。
- 未覆盖：真实模型的注入行为手工评估（措辞/围栏已自动断言）；旧 Host 的卡片 continue
  分支仅由 client 门禁单测覆盖（双宿主都已是新 Host）。
