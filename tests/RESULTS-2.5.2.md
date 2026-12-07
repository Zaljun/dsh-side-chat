# 2.5.2 验证记录（2026-12-07）

> 被测版本：`@j3s5i3/dsh-side-chat` **2.5.2**（基线 `185e0a2` + 本次修复；tag `v2.5.2` 待打）
> 环境：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`（link 安装）、Better Sidebar 0.28.2、Node 24.14.0
> 用例：[TEST-CASES.md](TEST-CASES.md) 的 G2 / G7 · 计划：[TEST-PLAN.md](TEST-PLAN.md) · 上版记录：[RESULTS-2.5.1.md](RESULTS-2.5.1.md)
> 状态：**自动化全绿（80 / 37 / 42 / 62 / 31）；GUI 复测 0/2 待跑**（G2 卡片、G7 第二次 409）

## 1. 本版修复的两个缺陷

| 缺陷 | 用例 | 优先级 | 根因 | 修复（index.js / client.js） |
| --- | --- | --- | --- | --- |
| D-2.5.1-5 | G2 | P0 | 排队的 inform handoff 在 `turn/end` 的 `session/event` 观察者里**同步**调用 `parent.session.append(...)`，落在宿主 `Session.commit()` 的 `appending=true` 发布窗口内，被 `publicationEntry()` 抛 `session append cannot reenter while another append is being published`；异常被 catch 后只 `logger.warn`，消息静默丢失。空闲 inform 走路由处理器的直接 append，所以 G1 一直正常 | `queueHandoff` 改为 `setImmediate` 逃出发布窗口后再 append；append 前复查 `agentIsRunning`，已开新回合则保留订阅等下一个 `turn/end`；失败有限重试（3 × 60ms），仍失败 warn + 写 `stage:'append', ok:false` 审计，成功写 `stage:'append', ok:true`；插件卸载后不再补写 |
| D-2.5.1-6 | G7 | P1 | `handoffContinue` 只扫父会话日志里的 `handoffRef` 判断「是否已继续」，而 `parent.followup()` 在回合进行中只把消息排进宿主 inbox、日志里还没有这条 `user/message`，第二次点击看不到第一次 | Host 按 `parentSessionId + handoffId` 记录在途 continue：排队期间第二次返回 409 `already-active`；follow-up 落日志后由日志扫描接管并清记录；followup 抛错立即清理；10 分钟兜底过期。client 把 `already-active` 当作「已继续」，卡片直接变已完成，不显示失败提示 |

定位证据（2.5.1 阶段）：审计日志 09:08:07 `ok:true, queued:true, woke:false`；父会话日志无带 handoffId 的 `user/message`；宿主 `dsh-session/lib/index.js` 源码；复现脚本 `.tmp/repro-g2.cjs`（空闲 1 条 / 运行中同步 0 条 + reenter warn / 窗口外 1 条）。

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
| 路由与只读边界 | `node tools/smoke-routes.cjs` | ✅ `SMOKE OK (route boundary)`（42 项） |
| handoff 排队 | `node tools/smoke-handoff-queue.cjs` | ✅ `SMOKE OK (handoff queue)`（62 项） |
| 发布一致性 | `node tools/release-check.cjs` | ✅ `RELEASE CHECK OK (15 files, version 2.5.2)`（31 项） |

## 3. 待 GUI 复测（隔离实例，2 条）

隔离实例：`$DSH_HOME=.e2e/home`、profile `e2e`、端口 9604、插件 link 到本仓库、Playwright persistent `.e2e/userdata`。注意：主会话的长任务要用**无工具**任务（隔离实例仍开启审批提示，工具密集任务会卡「等待审批」）。

**G2（主会话运行中仅告知）**

1. 主会话发一条无工具长任务（例：「写一篇 2000 字散文，不要调用任何工具」），保持回合运行；
2. 打开侧边对话，提问并得到回答 → 点「回传到主会话」→ 选「仅告知」→ 勾确认 → 发送；接口应 200 `queued=true, woke=false`，当前回合不被打断；
3. 等主回合结束：主会话应出现 handoff 卡片（「侧边对话 handoff」「仅告知」+ 正文），且**不自动回复**；
4. 核对 `%TEMP%\dsh-side-discussion-handoff.log`：应有接口 `ok:true` 与 `stage:'append', ok:true` 两条。

**G7（重复继续）**

1. 主会话运行中，侧边 handoff 选「继续处理」发送（第一次 200 `queued=true, woke=true`）；
2. 立即再点卡片上的「让主会话继续处理」：应 409 `already-active`，卡片直接变已完成、无失败红字，主会话只被唤醒一次；
3. 空闲时对同一张卡片点两次：第一次 200，第二次 409。

**同轮回归**：G1（空闲 inform 卡片）、G5（continue 唤醒）、G6（未确认 disabled + API 400）、G8（继承历史无卡片）确认未退化。

## 4. 发布判断

- 2.5.1 的两个发布阻塞项（G2 P0、G7 P1）已在 2.5.2 修复并有自动化 + 变异证据；**GUI 复测通过后即可进入发布流程**（tag `v2.5.2` → push → npm publish → 市场 PR）。
- 仍未完成：J 组 3 条（安装升级类）、K4–K6；发布凭证（GitHub GCM 登录、npm 2FA）需你本人操作，见 [RELEASE.md](../RELEASE.md)。
- 上版遗留观察项不变：D-2.5.1-3（host 左侧列表快照时序，非插件缺陷）、D-2.5.1-9（C4 降级为 P2 已知边界）。
