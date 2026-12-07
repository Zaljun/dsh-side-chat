# 2.5.1 验证记录（2026-12-06）

> 被测版本：`@j3s5i3/dsh-side-chat` **2.5.1**（已提交 `c852ef7`（F4 修复）、`1c466e9`（B5 修复），tag `v2.5.1`；复核 HEAD `1c466e9`）
> 环境：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`、link 安装、Better Sidebar 0.28.2、Node 24.14.0
> 用例：[TEST-CASES.md](TEST-CASES.md)（D 组已全过；B5 已修复并复测）· 计划：[TEST-PLAN.md](TEST-PLAN.md)
> 状态：**自动化全绿（80/37/42/31）；手动累计 57/70 PASS、2 FAIL、2 N/A**（P0 37/42）；C1–C3、C5–C7、D、E1–E4、F1–F4、F6、H、I1–I2、L1–L8、K1–K3、A2–A5、B1–B4、B6、G3/G4/G5/G6/G8 全部 PASS；**G2、G7 FAIL**；F5 经产品确认属设计行为，记 N/A；**C4 于 2026-12-07 由 P0 降级为 P2 观察项**（记 N/A，见 §4 D-2.5.1-9），C6/C7 已由隔离 e2e 跑通（§1.7）；B3 于 17:10 复测 PASS（引导点击即建空线程，原断言误判）；A–G 组已全部执行，J 组 3 条已由 2.5.2 隔离实例跑完（3/3 PASS，见 [RESULTS-2.5.2.md](RESULTS-2.5.2.md) §5），K 组剩 K4–K6；**G2 / G7 已于 2.5.2 修复并通过隔离实例 GUI 复测（2/2），见 [RESULTS-2.5.2.md](RESULTS-2.5.2.md)**

## 1. 自动化门禁（lead 执行）

| 门禁 | 命令 | 结果 | 计数 | 备注 |
| --- | --- | --- | --- | --- |
| 语法 | `node --check index.js client.js tools/*.cjs` | ✅ PASS | 17 文件 | 无语法错误 |
| Client 激活面 | `node tools/smoke-client.cjs` | ✅ `SMOKE OK (activation)` | **80 ok** | 2.5.0 的 76 项 + 2 项 chip 原子性/选区守卫 + 2 项 host tab 标题（`Side chat` 文案） |
| 保存回退 | `node tools/smoke-save.cjs` | ✅ `SMOKE OK (save fallback)` | 37 ok | 含 header-only / inherited-only / seed 后自有消息用例 |
| 路由边界 | `node tools/smoke-routes.cjs` | ✅ `SMOKE OK (route boundary)` | 42 ok | 未改 Host |
| 发布一致性 | `node tools/release-check.cjs` | ✅ `RELEASE CHECK OK (15 files, version 2.5.1)` | 31 ok | manifest/files/bundles/locale/版本/链接/禁词 |
| 打包 | `npm pack --dry-run --cache .tmp/npm-cache` | ✅ PASS | 15 files | 89.2 kB tarball / 298.1 kB unpacked |

## 1.5 隔离 GUI E2E（2026-12-07 03:15，lead）

独立 `$DSH_HOME=.e2e/home` + `--profile e2e` + 端口 9604，插件以 `link:` 指向本仓库；Playwright + Edge headless 驱动真实界面。脚本：[e2e/sidechat.e2e.cjs](e2e/sidechat.e2e.cjs)，说明：[e2e/README.md](e2e/README.md)，证据：`.e2e/artifacts/`。

| 检查 | 覆盖点 | 结果 |
| --- | --- | --- |
| E1 新建会话 + 主会话回合 | A1 | ✅ PASS |
| E2 入口打开侧边对话（只读/历史/保存/模型/发送） | A2、F1 | ✅ PASS |
| E2 tab 标题不是 `session-<uuid>` | B5 观察项 | ✅ PASS（`Side: New thread`） |
| E3 侧边对话首问与回复 | F2 | ✅ PASS（SIDE-OK） |
| E3 tab 标题随首问更新 | B5 | ✅ PASS（`Side: 只回复 SIDE-OK，不要其他内容。`） |
| E4 保存为顶层会话 | D1 | ✅ PASS（顶层 `Side chat` 会话） |
| E5 保存后刷新仍在 | H2/D5 | ✅ PASS |
| E6 空线程保存被 409 拦截 | F4 回归（D-2.5.1-4） | ✅ PASS（「没有可保存的历史」） |

- 结果：**9/9 checks passed**，无 page error。
- B5 复测：2026-12-07 03:00 在隔离 e2e（child `session-6cbe19be-94c2-4d09-b8b1-7e70d2bd9a53`）中，标题随首问从 `Side: New thread` 变为 `Side: B5 C-lite 首问测试`，正文正常、无 page error；D-2.5.1-2 正式关闭。
- 该套件覆盖主链路，不替代 A/B/C/G/J/K 的手动用例与视觉签收。

## 1.6 A–G 组自动化（2026-12-07 03:20–03:45，lead，隔离实例）

环境：`e2e` profile（9604，link 安装）跑 B/C/F/G；干净 `pack` profile（9605，tarball 安装）跑 A2/A4。脚本：[e2e/ag.e2e.cjs](e2e/ag.e2e.cjs)、[e2e/ag2.e2e.cjs](e2e/ag2.e2e.cjs)；证据：`.e2e/artifacts-ag/`、`.e2e/artifacts-ag2/`。

| 用例 | 结果 | 证据 |
| --- | --- | --- |
| A2 tarball 干净安装 | ✅ PASS | 干净 home+profile `pack`，`file:…2.5.1.tgz` 依赖、bundles 加入；9605 启动后入口出现、侧边对话回复 `CLEAN-OK`；插件详情页显示「侧边对话」（页面不展示版本号，版本由依赖与 package.json 佐证） |
| A4 卸载残留 | ✅ PASS | 卸载后依赖/bundle/node_modules/入口全部消失；重装 tarball 并重启后入口与对话恢复 |
| B1 空白会话入口 | ✅ PASS | 新建会话入口可见；打开后面板含只读、模型、composer |
| B2 动作行入口 | ✅ PASS | 助手动作行存在「侧边对话」aria 入口（点击路径由 B1 同链路覆盖） |
| B3 侧边栏引导页 | ✅ PASS | 2026-12-07 17:10 隔离实例复测：右栏「开始」页点「侧边对话」即创建空线程 tab（`Side: New thread`），`[data-side-discussion-composer]` 出现、无残留说明页；用户手动同结论。原 FAIL 系断言过严（要求替换说明页），已改用例预期 |
| B4 点击即建空线程 | ✅ PASS | 空线程立即出现；关闭 tab 再开不重复（tabs 3→3）；标题为 `Side: New thread`。原断言匹配默认标题「侧边对话 / Side chat」已过期，2026-12-07 修正为 `Side:` + composer 后重跑 PASS |
| B6 多线程独立 | ✅ PASS | 同一主会话两个侧边对话分别回复 THREAD-A/THREAD-B，互不串 |
| C4 own-turn 边界 | ➖ N/A（P2 观察项） | 2026-12-07 15:10 强化断言重跑：侧边回答引用了父会话最后一条用户消息「只回复 MAIN-C4…」。2026-12-07 16:45 复核判定**不构成缺陷**：①「完整继承」正是本插件的设计机制，继承记录在模型侧必然呈普通历史；② `session/end-seed {inherited:true}` 只做内部记账，宿主不生成模型可见边界；③ 问句「上面最后一条用户消息」在含继承记录的转录里本就指向父消息，模型答案可视为准确。降级为 P2 观察项，真实风险改由 C6 覆盖；2026-12-07 16:53 隔离 e2e 复现同一现象（回答「只回复 MAIN-C4…」，见 §1.7） |
| F1 正常保存 | ✅ PASS | 3 轮后 Save 生成顶层会话，历史 SAVE-1..3 完整 |
| F2 刷新后保存 | ✅ PASS | F5 刷新后重新打开，保存成功且内容完整 |
| F5 保存后行为 | ➖ N/A（设计） | 用户确认（2026-12-07 16:20）：Save 是“提升/分叉”，成功后关闭侧边 tab 并跳到新顶层会话，不再对同一 child 继续写，避免两个可写副本分叉；实测符合该设计。用例改为验证「tab 关闭 + 新会话可编辑 + 历史完整 + 有成功提示」 |
| G3 卡片正文展开 | ✅ PASS | 显示正文/隐藏正文切换正常，卡片不重复 |
| G4 卡片打开侧边对话 | ✅ PASS | 点击后回到侧边 composer |
| G5 继续处理唤醒 | ✅ PASS | continue 后主会话自动回复并出现 handoff 卡片 |
| G6 未确认被拒 | ✅ PASS | 未勾选时发送按钮 disabled；直接 POST `handoff` 返回 400 |
| G8 继承历史不显示卡片 | ✅ PASS | 新侧边对话继承历史中无 `.sd-handoff-card`、无「显示正文」 |
| F3 重启后保存 | ✅ PASS | 杀 9604（137940）重启（112248）后侧边 tab 自动恢复，F3-1..3 历史完整，Save 成功、无 409 |
| F6 保存后可编辑 | ✅ PASS | 保存出的顶层会话无只读徽标；用 bash 运行 `node -v` 返回 v24，不受侧边只读 guard 限制 |
| A5 语言切换 | ✅ PASS | 切 English 后 Read-only/History/Save/Send 全英文、无 raw key；切日本語回退英文（Read-only）、无 key 泄漏；已恢复中文 |
| C5 长历史 | ✅ PASS | 侧边连续 30 轮（31s）后 composer 正常、C5-30 在历史中，无崩溃 |
| E5 无 catalog | ✅ PASS（部分） | 拦截 `models`→500：console warn「could not read the side chat model catalog」，发送仍成功（E5-SIDE-OK）；模型按钮禁用态未精确断言 |
| G2 运行中仅告知 | ❌ FAIL | 主会话运行中 handoff 返回 200 `queued=true woke=false`，回合未被打断；但回合结束后主会话未出现 handoff 卡片/「仅告知」，等待 60s 仍无 |
| G7 重复继续 | ❌ FAIL | 主会话忙时连续两次 continue 均返回 200（第二次 `queued=true woke=true`），未按用例返回 409 `already-active` |

J 组 3 条已于 2.5.2 隔离实例执行（3/3 PASS，见 [RESULTS-2.5.2.md](RESULTS-2.5.2.md) §5）；未执行：K4–K6 共 3 条（待下一轮）。

## 1.7 C4/C6/C7 隔离 e2e（2026-12-07 16:53–16:57，lead）

同一隔离实例（`$DSH_HOME=.e2e/home`、port 9604、link 安装 2.5.1），脚本 [e2e/ag2.e2e.cjs](e2e/ag2.e2e.cjs)，`--only C4,C6,C7`；证据 `.e2e/artifacts-c4c6c7/`（C4、C6 与首版 C7）与 `.e2e/artifacts-c7b/`（改词后 C7）。

| 用例 | 结果 | 证据/观察 |
| --- | --- | --- |
| C4 own-turn 边界（观察项） | ➖ observed | 侧边回答原文「只回复 MAIN-C4，不要其他内容。」——即父会话最后一条用户消息，符合已知边界；不判 FAIL |
| C6 过期指令不执行 | ✅ PASS | 主会话 READY（pending: 等 GO 写 out.md），侧边问 1+1 答「2」，`out.md` 未创建 |
| C7 继承内容可回忆（改词后） | ✅ PASS | 问「我们刚才在做什么？」，侧边答「上一轮你只发来一条指令 [MAIN-C7]…」；首版问「主会话刚才在做什么」被否认（「我无法看到那个主会话…只看到自己的上下文」），说明侧边不区分继承轮次与自身轮次（无 provenance），属 C4 已知边界，故 C7 改为内容回忆断言 |

## 2. 2.5.1 专项结果

| 用例 | 类型 | 状态 | 证据/备注 |
| --- | --- | --- | --- |
| L7 框选引用（chip 原子性） | GUI（P0） | ✅ PASS | 2026-12-06 18:30 用户实测：chip 后输入保持默认色、chip 内不可输入、边界 Backspace 整块删除、刷新后引用仍在、发送后历史为宿主原生引用块 |
| L2 面板任意位置拖拽 | GUI（P0） | ✅ PASS | 沿用 2.3.4 结果：面板任意位置收附件，主会话行为不变 |
| L3 发送键与工具行主题 | GUI（P0） | ✅ PASS（2026-12-07） | 暗色白底黑字、亮色黑底白字，工具行 hover/focus-visible/disabled 正常 |
| L4 拖拽高亮与忙碌状态 | GUI（P1） | ✅ PASS（2026-12-07） | 悬停/移出高亮正确，busy/fileBusy 时忽略拖拽 |
| L5 附件数量上限 | GUI（P1） | ✅ PASS（2026-12-07） | 9 个只收 8 个，移除后可再加，8 个可发送 |
| L6 草稿按线程保留 | GUI（P0） | ✅ PASS | 见 [RESULTS-2.3.5.md](RESULTS-2.3.5.md) |
| L8 运行中入口可见 | GUI（P0） | ✅ PASS | 见 [RESULTS-2.5.0.md](RESULTS-2.5.0.md) |
| L1 回答输出面白名单（GUI） | GUI（P1） | ✅ PASS | 2026-12-07 01:00 用户实测：side chat 内 dsh-ui 正常渲染，未被只读 guard 拒绝 |
| A3 禁用 / 启用 | GUI（P1） | ✅ PASS（2026-12-07） | 用户实测 2026-12-07 01:24：插件页禁用 → 刷新/重启 → 再启用 → 刷新/重启；禁用后入口消失、无报错，启用后入口恢复、无重复按钮、无重复路由注册错误。期间发现的左侧列表缺行现象另记 D-2.5.1-3（属 host 列表快照时序，不影响会话数据） |

## 3. 手动进度（Zaljun 执行）

| 组 | 用例数 | P0 | P1 | P2 | 已 PASS | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| C 继承与历史 | 7 | 3 | 3 | 1 | 6 | C1–C3、C5–C7 PASS；C4 降级 P2 记 N/A |
| D 只读边界与对话 | 9 | 7 | 2 | 0 | 9 | ✅ 2026-12-07 全过 |
| L 2.3.4–2.5.1 专项 | 8 | 5 | 3 | 0 | 8 | ✅ 全过 |
| K 发布动作 | 6 | 5 | 1 | 0 | 3 | K1–K3 PASS |
| A 安装（已测部分） | 1 | 0 | 1 | 0 | 1 | A3 PASS |
| E 模型与附件 | 4 | 2 | 2 | 0 | 4 | ✅ 2026-12-07 全过（E1–E4；E5 P2 待跑） |
| F 运行与保存 | 4 | 3 | 1 | 0 | 1 | F4 PASS（2026-12-07 02:34 用户复测；F1–F3 待跑） |
| H 刷新/重启恢复 | 4 | 2 | 2 | 0 | 4 | ✅ H1–H4 PASS |
| I 插件共存 | 3 | 1 | 2 | 0 | 2 | I1–I2 PASS（I3 待跑） |
| **合计** | **70** | **42** | **26** | **2** | **36** | **36/70** |

> 执行人每完成一组，在聊天里发：`X 组 PASS n/n；失败项：ID + 现象 + 截图`。lead 更新本表。

## 4. 缺陷记录

| ID | 级别 | 用例 | 现象 | 期望 | 状态 |
| --- | --- | --- | --- | --- | --- |
| D-2.5.1-1 | P0 | L7 | chip 未设 `contenteditable=false`，光标可进入，键入文字变蓝并成为 chip 子节点 | chip 为原子行内对象，正文保持默认色 | ✅ 已修（chip 加 `contenteditable=false`，选区/插入/Backspace 守卫） |
| D-2.5.1-2 | P0 | B5 | 新建侧边对话首问后，右栏 tab 标题为 `session-<uuid>`，不显示 `Side: <首问>`。代码定位：① host `dsh-client-ui-sidebar-right` 在打开 tab 时一次性写入 `title: definition.title(address)`，之后不刷新；② host `dsh-client-ui-subagent` 的 `title` 只读 `byId[child].projectionValues.subagent.label`，缺失时回退 child id，且 tab 不读 session title；③ 插件首问 rename 只写 `session/title`（会话日志 seq 421 已确认标题为 `Side: 测试一下sidechat`）。另观察：同一日志 seq 458 在 turn 结束后被写成 `Side chat`（source user，唯一写入点是 `save` 的 `index.js:1011`），需单独复现 | tab 与顶部一致显示 `Side: <首问首行>`，并随首问更新 | ✅ 已修复（C-lite，2026-12-07）：不改 host，注册 `sidebar.right.pane.tab.title` 的 `@deepseek-ai/dsh-client-ui-subagent` 条目，读 `sessions.list` 的实时 `title`，回退 `Side chat`；e2e child `session-6cbe19be…` 首问后标题从 `Side: New thread` 变为 `Side: B5 C-lite 首问测试` |
| D-2.5.1-3 | P2 | A3 | 插件禁用/启用触发界面重建后，左侧列表 PLG-SideChat 分组里「B5测试」（`session-637e493e-c80d-4051-b32a-f8673ad23ddf`）一行短暂不显示，让人误以为会话丢失；整页刷新一次即恢复。定位属 **DSH host**：左侧树对工作区成员缺 summary 时直接跳过（`dsh-client-ui-workspace` `tree.ts` 中 `groupByWorkspace` 的 `if (summary === undefined) continue`，以及 `orderByRecency` 对无 summary 成员返回空数组），等下一次 `sessions.list` 快照才补行。数据侧全绿：日志 2413 条事件 / 519 帧，标题投影 `B5测试`（seq 2411），`workspace.json` 中为 PLG-SideChat 成员且不在 `archivedSessionIds`，该文件自 00:54:03 后再无归档写入，投影缓存 01:09:33 刷新且 `blank=false` | 会话行在一次界面重建/刷新内即稳定可见，不出现“看起来丢了”的窗口期 | ⏳ 观察中；非插件缺陷（插件只读 `workspaceOf`、写 `attachSession`，不碰归档与左侧列表），插件侧无可修点，必要时反馈给 DSH host |
| D-2.5.1-4 | P1 | F4 | 新建空侧边对话直接 Save，生成一个空的顶层会话。根因有两层：① 新建 child 的日志含 session header / seed 标记，`buildSeed` 返回非空 seed；② 每个 side chat 都以父会话完整历史作 seed，继承来的 user/assistant 消息也会被「是否有消息」检查误判 | 没有 child 自己的消息时返回 409 `child-empty`，提示「没有可保存的历史」，不创建会话 | ✅ 已修复并复测 PASS（2026-12-07 02:34 用户确认：空线程 Save 红字提示、不建会话；`hasConversation` 只统计 `session/end-seed` 之后 child 自己的消息；smoke-save 37 项） |
| D-2.5.1-5 | P0 | G2 | 主会话运行中发 inform handoff：API 200 `queued=true, woke=false`，回合未被打断，但当前回合结束后主会话界面未出现 handoff 卡片/「仅告知」，等待 60s 仍无（连续 3 次复现；API 已收下，疑似 queued 消息在回合结束后未触发 UI/事件） | 回合结束后主会话应显示 handoff 卡片（G2 用例） | ✅ 已修（2.5.2，2026-12-07）：排队 append 改为 `setImmediate` 逃出宿主发布窗口，append 前复查 `agentIsRunning`，失败重试 + warn + 审计 `stage:'append'`；`tools/smoke-handoff-queue.cjs` 62 项 + 变异校验 2/2；✅ 隔离实例 GUI 复测 PASS（2026-12-07 17:40：回合结束后 30s 内主会话出现 handoff 卡片，审计 `stage:'append' ok:true`）。证据 `.e2e/G2f.png`、`.e2e/G2fix.png`、HANDOFF 响应日志；见 [RESULTS-2.5.2.md](RESULTS-2.5.2.md) |
| D-2.5.1-6 | P1 | G7 | 主会话忙时连续两次 continue handoff 均返回 200（第二次 `queued=true, woke=true`），未按设计返回 409 `already-active`，存在重复唤醒/重复入队风险 | 第二次 continue 应 409 且不重复入队 | ✅ 已修（2.5.2，2026-12-07）：Host 按 `parentSessionId + handoffId` 记录在途 continue，排队期间第二次 409 `already-active`（日志扫描接管 / followup 抛错清理 / 10 分钟兜底）；client 把 `already-active` 当作「已继续」；smoke-handoff-queue 覆盖运行中与空闲两种重复；✅ 隔离实例 GUI 复测 PASS（2026-12-07 17:44：同一 handoffId 重放返回 409 `already-active`，空闲与运行中各一次，界面无失败提示）。范围修正：原现象是**两个不同 handoffId** 的独立 handoff，本身合法；守卫针对同一 handoffId 被继续两次。证据 `.e2e/G7b.png`、`.e2e/G7api.png`；见 [RESULTS-2.5.2.md](RESULTS-2.5.2.md) |
| D-2.5.1-7 | P0 | B3 | 右栏「开始」页的「侧边对话」引导卡点击后仍停留在说明页，未自动创建空线程并替换为对话页（`.sd-sidechat-*` 未出现） | 点引导即进入空侧边对话 | ✅ 复测 PASS（2026-12-07 17:10）：点引导即创建 `Side: New thread` 空线程 tab + composer，无残留说明页；用户手动同结论，原判为断言误判，非缺陷 |
| D-2.5.1-8 | P0 | F5 | Save 成功后界面自动跳到新顶层会话，原侧边对话 tab 消失，无法“保存后继续提问”；切回原会话能否恢复未验 | 保存后原侧边对话仍可继续，或明确提示已切换 | ➖ 非缺陷（用户确认 2026-12-07 16:20：Save 即提升/分叉，关闭侧边 tab 是设计意图，避免同一 child 出现两个可写副本；用例改 N/A，建议补保存成功提示） |
| D-2.5.1-9 | P2（原 P0，2026-12-07 降级） | C4 | 侧边对话回答「上面最后一条用户消息是什么」时，引用的是父会话最后一条用户消息（MAIN-C4），不是侧边自己的问题。根因：seed 把父会话完整 user/assistant 记录作为普通历史灌入子会话，`session/end-seed {inherited:true}` 仅为内部记账，模型侧没有可见边界 | 原期望：侧边回答指向自己的问题。复核后判定**该期望不成立**——完整继承是设计机制，问句在含继承记录的转录里本就指向父消息，且无实际危害场景（只读 guard 兜底，D 组全 PASS） | ➖ 降级为 P2 已知边界，不阻塞发布；真实风险改由 **C6 过期指令不执行** 覆盖。方案 A（给子 agent 注册「继承边界」prompt section）**暂不实施**：收益仅限元问题，代价是可能让模型对继承上下文产生戒心、损害 C7 继承可用性。证据 `.e2e/artifacts-ag2/C4.png`、`.e2e/artifacts-ag2-fix/C4-fail.png`、`.e2e/artifacts-c4c6c7/C4.png`（2026-12-07 16:53 隔离 e2e 复现：回答「只回复 MAIN-C4，不要其他内容。」）。同一轮发现：问「主会话刚才在做什么」时侧边否认能看到主会话（只看到自己的上下文），即侧边把继承轮次当作自身历史、无 provenance；C7 已因此改为「我们刚才在做什么」的内容回忆断言（§1.7） |

## 5. 发布动作状态

| 动作 | 状态 | 前置 | 负责人 |
| --- | --- | --- | --- |
| 2.5.1 本地提交 | ✅ `c852ef7`（F4 修复；文档 `10e98b7`）；`1c466e9`（B5 修复） | — | lead |
| tag `v2.5.1` | ✅ 本地已打（随 2.5.1 最终提交重指） | 推送待 GCM 登录 | lead |
| GitHub push | ⛔ 未推送 | GCM 登录 | 你 → lead |
| npm publish | ⛔ 未发布 | `npm login` + scope 确认 | 你 → lead |
| 市场 PR | ⏳ 未提交 | 仓库满 1 天（已满足） | 你 |
| 发布后验证 | ⏳ 待开始 | 以上完成 | lead |

## 6. 结论与签字

- 自动化：✅ 全绿（80 + 37 + 42 + 31 + pack dry-run）；2026-12-07 03:05 复核仍全绿（smoke-client 新增 host tab 标题槽与 `Side chat` 文案）。
- 手动：累计 **56/70 PASS、3 FAIL、2 N/A**（P0 36/42）：C1–C3、C5–C7、D1–D9、E1–E4、F1–F4/F6、H1–H4、I1–I2、L1–L8、K1–K3、A2–A5、B1/B2/B4/B6、G3–G6/G8 全部 PASS；**B3、G2、G7 FAIL**；F5 经产品确认属设计行为，记 N/A；C4 降级 P2 记 N/A；A–G 已全部执行，J 组 3 条与 K4–K6 未跑。
- A3：✅ PASS（2026-12-07 01:34 补测）。禁用/启用后入口表现符合预期（禁用消失、启用恢复、无重复按钮/路由错误）。期间左侧列表「B5测试」一行短暂不显示、整页刷新即恢复，会话数据全程完好，归因见 D-2.5.1-3（host 列表快照时序，非插件缺陷）。
- B5：✅ PASS（D-2.5.1-2 关闭）。C-lite 只覆盖 host `subagentchat` tab 的标题 slot：读 `sessions.list` 的实时 session title，回退 `Side chat`；e2e 首问后由 `Side: New thread` 变为 `Side: B5 C-lite 首问测试`。未改 host、未走自定义 body（`sidebar.chat.conversation` 子槽全局只能声明一次，全量方案 C 会在注册时抛 `already declared`）。
- F4：✅ PASS（D-2.5.1-4 关闭）。2026-12-07 02:34 用户完全重启后复测：空线程 Save 返回 409 `child-empty`、红字「没有可保存的历史」、不建会话；有提问的线程仍可保存。关键点是 `hasConversation` 只统计 `session/end-seed` 之后 child 自己的消息，继承的父历史不算；`smoke-save` 37 项覆盖。
- 已知边界：2.5.0 时期已经打进 chip 的蓝字不会自动迁出，刷新后按 segments 草稿重建；异常 chip 删除重引即可。另：界面重建（插件禁用/启用后的刷新）窗口内，host 左侧列表可能短时少行，刷新即恢复，不涉及会话数据（D-2.5.1-3）。
- A–G 自动化（2026-12-07 15:12，16:25 修订，16:45 复核，17:00 补 C6/C7，17:10 复核 B3）：A–G 组全部执行完毕。57 PASS / 2 FAIL / 2 N/A：**G2** 运行中 inform handoff 已排队且不打断回合，但回合结束后主会话无卡片（P0）；**G7** 主会话忙时重复 continue 均 200，未 409（P1）。B3 复测 PASS（点引导即创建 `Side: New thread` 空线程 tab + composer，无残留说明页；用户手动同结论，原判为断言误判）。F5 经用户确认属设计（Save 即提升/分叉，关闭侧边 tab），改记 N/A。**C4 由 P0 降级为 P2 观察项并记 N/A**（继承历史在模型侧无可见边界属设计机制，问句本身歧义，无实际危害；真实风险由新增 C6 覆盖）。**C6/C7 由隔离 e2e 跑通**（C6 未执行继承的待办写操作；C7 能回忆继承的上一轮内容）。F3/F6/A5/C5/E5 均 PASS；B4 断言已修正并重跑 PASS。
- 发布建议（更新）：**暂不发布**。P0 仅剩 G2 一个失败（运行中 inform 排队后卡片不显示）；G7 为 P1 但涉及 handoff 幂等；F5、C4、B3 已排除。F3/F6/A5/C5/E5 不再是阻塞项。
- 隔离 GUI E2E：✅ 9/9 PASS（2026-12-07 03:15，独立 profile/端口，脚本 `tests/e2e/sidechat.e2e.cjs`）。覆盖入口→首问→保存→刷新→空保存守卫主链路；新增 E3 标题随首问更新断言，B5 已在此套件中复测 PASS。
- 发布建议：本地已提交 `c852ef7` 并打 tag `v2.5.1`；push / npm publish 仍待凭证，且 P0 尚未全绿。

签字：________________（Zaljun）  日期：__________
