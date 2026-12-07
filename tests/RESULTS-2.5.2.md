# 2.5.2 验证记录（2026-12-07）

> 被测版本：`@j3s5i3/dsh-side-chat` **2.5.2**（基线 `185e0a2` + G2/G7 修复；2026-12-08 发布前归属加固 `bac83e5` 只改路由校验，GUI 行为未变；tag `v2.5.2` 最终指向 `bac83e5`）
> 环境：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`（link 安装）、Better Sidebar 0.28.2、Node 24.14.0
> 用例：[TEST-CASES.md](TEST-CASES.md) 的 G2 / G7 · 计划：[TEST-PLAN.md](TEST-PLAN.md) · 上版记录：[RESULTS-2.5.1.md](RESULTS-2.5.1.md)
> 状态：**自动化全绿（80 / 37 / 42 / 62 / 31）；隔离实例 GUI 复测 2/2 PASS**（G2 卡片在回合结束后 30s 内出现；G7 同一 handoffId 重复 continue 返回 409）

## 1. 本版修复的两个缺陷

| 缺陷 | 用例 | 优先级 | 根因 | 修复（index.js / client.js） |
| --- | --- | --- | --- | --- |
| D-2.5.1-5 | G2 | P0 | 排队的 inform handoff 在 `turn/end` 的 `session/event` 观察者里**同步**调用 `parent.session.append(...)`，落在宿主 `Session.commit()` 的 `appending=true` 发布窗口内，被 `publicationEntry()` 抛 `session append cannot reenter while another append is being published`；异常被 catch 后只 `logger.warn`，消息静默丢失。空闲 inform 走路由处理器的直接 append，所以 G1 一直正常 | `queueHandoff` 改为 `setImmediate` 逃出发布窗口后再 append；append 前复查 `agentIsRunning`，已开新回合则保留订阅等下一个 `turn/end`；失败有限重试（3 × 60ms），仍失败 warn + 写 `stage:'append', ok:false` 审计，成功写 `stage:'append', ok:true`；插件卸载后不再补写 |
| D-2.5.1-6 | G7 | P1 | `handoffContinue` 只扫父会话日志里的 `handoffRef` 判断「是否已继续」，而 `parent.followup()` 在回合进行中只把消息排进宿主 inbox、日志里还没有这条 `user/message`，第二次点击看不到第一次 | Host 按 `parentSessionId + handoffId` 记录在途 continue：排队期间第二次返回 409 `already-active`；follow-up 落日志后由日志扫描接管并清记录；followup 抛错立即清理；10 分钟兜底过期。client 把 `already-active` 当作「已继续」，卡片直接变已完成，不显示失败提示 |

定位证据（2.5.1 阶段）：审计日志 09:08:07 `ok:true, queued:true, woke:false`；父会话日志无带 handoffId 的 `user/message`；宿主 `dsh-session/lib/index.js` 源码；复现脚本 `.tmp/repro-g2.cjs`（空闲 1 条 / 运行中同步 0 条 + reenter warn / 窗口外 1 条）。

补充（G7 的范围修正）：2.5.1 记录的「连发两次 continue 都 200」实际是**两个不同 handoffId** 的独立 handoff（侧边对话框各发一次），本身合法；真正要挡住的是**同一 handoffId 被继续两次**（两个视图/窗口、客户端重试、API 重放）。2.5.2 的在途守卫针对后者，单面板 UI 因为按钮点击后即 `disabled` 无法连点。

## 2. 自动化证据

### 2.1 新增 `tools/smoke-handoff-queue.cjs`（62 项）

```
node tools/smoke-handoff-queue.cjs     → SMOKE OK (handoff queue) - 62 checks
```

假 parent 复刻宿主语义：重入 append 抛 REENTRANT、观察者**同步**派发、`followup` 运行中进 inbox、`startNextTurn()` 才落日志。覆盖：

- 空闲 inform 直投 1 条、不订阅、审计 `ok:true`；
- 运行中 inform：turn/end 同步时刻 0 条 → flush 后 1 条，source `{kind:user, handoffIntent:inform, handoffChild, handoffParent}`、`surfaceOp:'append'`，无 warn，审计 `stage:'append', ok:true`；
- turn/end 后立即开新回合：不插进回合中间，等下一个 `turn/end` 再投递；
- 宿主持续拒绝：重试耗尽 → warn + 审计 `ok:false` + 订阅释放，不静默丢失；
- 两条排队保序；插件卸载后不再补写；
- 运行中 / 空闲重复 continue → 409；非 inform 409；未知 handoff 404；inform 永不 `followup`；无 unhandledRejection。

### 2.2 变异校验（证明新测试真能抓到回归）

`.tmp/verify-regression.cjs` 生成临时副本（不改跟踪文件）并注入两处回归：

| 变异 | 结果 |
| --- | --- |
| 把 `setImmediate(() => run(HANDOFF_APPEND_RETRIES))` 改回同步 `run(...)` | 抓到：`queued inform is appended after the window (expected 1, got 0)` |
| 把在途 continue 守卫 `pendingContinues.get(pendingKey)` 改成 `undefined` | 抓到：`the second continue returns 409 (expected 409, got 200)` |

结论：`REGRESSION CHECK OK - 2/2 mutations detected`。

### 2.3 既有门禁（版本号已升 2.5.2 后重跑）

| 项 | 命令 | 结果 |
| --- | --- | --- |
| 语法 | `node --check index.js` / `client.js` / `tools/*.cjs` | ✅ 全过 |
| 客户端激活面 | `node tools/smoke-client.cjs` | ✅ `SMOKE OK (activation)`（80 项） |
| 保存回退 | `node tools/smoke-save.cjs` | ✅ `SMOKE OK (save fallback)`（37 项） |
| 路由与只读边界 | `node tools/smoke-routes.cjs` | ✅ `SMOKE OK (route boundary)`（56 项，含 14 项归属断言） |
| handoff 排队 | `node tools/smoke-handoff-queue.cjs` | ✅ `SMOKE OK (handoff queue)`（62 项） |
| 发布一致性 | `node tools/release-check.cjs` | ✅ `RELEASE CHECK OK (15 files, version 2.5.2)`（31 项） |

## 3. 隔离实例 GUI 复测（2/2 PASS，2026-12-07 17:39–17:47）

实例：`$DSH_HOME=.e2e/home`、profile `e2e`、端口 9604、插件 link 到本仓库（重启实例后加载 2.5.2 代码）、Playwright persistent `.e2e/userdata`、headless msedge。主会话长任务一律用**无工具**任务（隔离实例仍开启审批提示）。

**G2 — PASS**

- 主会话跑无工具长任务（3000 字散文）时从侧边对话发 inform：API 200 `{"queued":true,"woke":false}`，当前回合未被打断；
- 回合结束后 **30s 内**主会话出现 handoff 卡片（`侧边对话 handoff` + `仅告知` + 摘要 `G2FIX-SIDE-OK`），没有触发自动回复；
- 审计 `%TEMP%\dsh-side-discussion-handoff.log` 成对出现：`09:39:18` 接口 `ok:true, queued:true` → `09:39:46` `stage:'append', ok:true`（同一 `handoff-1e417a96-d244-4c91-849e-a2797e63bf1a`）；第二条 inform（`handoff-fa339127-…`）同样在回合结束后 17s 落库；
- 证据：`.e2e/G2fix.png`，脚本 `.e2e/g2fix.cjs`。

**G7 — PASS**

- 卡片按钮点击后会弹 `window.confirm` 并立即 `disabled`（`client.js` 的 `busy`），单面板 UI 无法连点；重复 continue 的真实入口是**同一 handoffId 被两个视图/窗口或 API 重放**。因此用客户端发出的原始请求（URL + headers + body）做重放：
- 空闲：第一次 200 `{"queued":false,"woke":true}` → 重放 409 `already-active`（`this handoff was already continued`，日志扫描路径）；
- 运行中：第一次 200 `{"queued":true,"woke":true}` → 重放 409 `already-active`（`this handoff was already being continued`，2.5.2 新增的在途记录路径）；
- 两次 409 之后界面没有失败提示（`failureBanner:false`）；
- 证据：`.e2e/G7api.png`，脚本 `.e2e/g7api.cjs`。
- 测试陷阱记录：`.e2e/g7fix.cjs` 首轮「双击」得到 0 个请求，原因是 headless 下 `window.confirm` 被 Playwright 自动取消（需 `page.on('dialog', d => d.accept())`）；脚本化继续操作必须显式接受对话框。

**同轮回归**：G1（空闲 inform 卡片）、G5（continue 唤醒）、G6（未确认 disabled + API 400）、G8（继承历史无卡片）本轮未重跑，自动化侧仍由 `smoke-handoff-queue`（inform 永不 `followup`、未知 handoff 404、非 inform 409）与既有门禁覆盖。

## 4. J 组（升级与回退，隔离实例 9606，2026-12-07 18:05–18:25）

环境：独立 `$DSH_HOME=.e2e/jhome`、profile `j`、端口 9606、Playwright persistent `.e2e/juserdata`。tarball 分别由 tag `v2.3.2` 与 HEAD `2.5.2` 经 `git archive` + `npm pack` 生成（`.tmp/jpack/`）；每次切换后核对 `node_modules/@j3s5i3/dsh-side-chat/package.json` 版本。

**J1 2.3.2 → 2.5.2 升级 — PASS（P0）**

- 2.3.2 下创建主会话 `session-514ad53e…`、侧边子会话 `session-43d03bc9…`，Save 出 `session-719b004f…`；localStorage 写入 `dsh.side-discussion.v1.children` 与 `dsh.sidebar-right.v1.session-…`。
- 升到 2.5.2 tarball 并重启：旧侧边 tab 自动恢复（标题 `Side: 只回复 J1-SIDE-OK…`），历史里 `J1-SIDE-OK` 可见；Save 仍 200（新增 `session-d208e058…`）；localStorage 键与 children 记录完整保留。
- 用例原写「升级到 2.3.4」，执行时升级目标改为当前版本 2.5.2（用例标题已同步）；证据 `.e2e/J1b-parent.png`、`.e2e/J1-save-after.png`，脚本 `.e2e/j1prep.cjs` / `j1post2.cjs` / `j1save.cjs`。

**J2 link ↔ tarball 切换 — PASS（P1）**

- 2.5.2 tarball → `link:C:/…/PLG-SideChat`：重启后会话列表、旧侧边 tab、saved session（含 `J1-MAIN-OK` / `J1-SIDE-OK`）全部正常。
- 切回 tarball 时首次出现 pnpm「Already up to date」，`node_modules/@j3s5i3/dsh-side-chat` 仍是指向仓库的 Junction（实际代码仍是仓库 2.5.2）；删除该 Junction 后重新 `plugin add`，确认为真实目录、version 2.5.2，重启后数据同样完整。**从 link 切 tarball 时务必核对 node_modules 不是 Junction。**
- 证据 `.e2e/J-J2-link.png`、`.e2e/J-J2-back2.png`。

**J3 回退 2.3.2 — PASS（P1，含兼容性记录）**

- 2.5.2 → 2.3.2 tarball 真实降级（`index.js` SHA-256 与 tag 源一致），重启：无崩溃、会话列表完整、2.5.2 保存出的顶层会话可打开且两条历史都在。
- 兼容性：旧侧边 tab 仍恢复，但标题退化为 `Side: New thread`（2.3.2 无首问标题同步）；历史渲染正常。证据 `.e2e/J-J3-232.png`。
- 隔离 profile 已恢复为 2.5.2。

**结论**：J1–J3 全部 PASS；连同本轮 G2/G7 复测，2.5.1 集内已确认 PASS 62 条（57 + J1–J3 + G2/G7），F5/C4 记 N/A；剩余为 K4–K6 与既有未跑项。

## 5. 发布判断

- 2.5.1 的两个发布阻塞项（G2 P0、G7 P1）已在 2.5.2 修复，自动化（62 项 + 变异 2/2）与隔离实例 GUI 复测（2/2）均通过：**P0 侧不再阻塞发布**。
- J 组 3 条（安装/升级/回退）已由隔离实例跑完（3/3 PASS）；K4 已随 2026-12-08 发布完成；K5 的 tag 已推（Release 页面待建）；K6（市场 PR）仍待提交。见 [RELEASE.md](../RELEASE.md)。
- 上版遗留观察项不变：D-2.5.1-3（host 左侧列表快照时序，非插件缺陷）、D-2.5.1-9（C4 降级为 P2 已知边界）。

## 6. 发布记录（2026-12-08）

- GitHub：`main` 与 `v2.5.2` 均指向 `bac83e5`（远端已核对）。
- npm：`@j3s5i3/dsh-side-chat@2.5.2` 已公开，`dist-tags.latest = 2.5.2`，发布时间
  2026-12-07T17:33:04Z；包内 15 files、`gitHead = bac83e5`、sha512 与本地 pack 一致。
- 发布后验证：registry tarball 可下载；`.tmp/install-check` 干净目录
  `npm i @j3s5i3/dsh-side-chat@2.5.2` 成功，`index.js` / `client.js` 存在。
- npm staged publishing：`npm publish` 只完成暂存，需在 npmjs.com → Staged Packages
  批准后才公开；批准前 `npm view` 返回 404、重复 publish 报
  `E409 Cannot publish over previously staged version`。首次发布产生的
  `0.0.0-stage` 占位版本属正常产物。
