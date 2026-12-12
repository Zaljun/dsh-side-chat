# Issue draft — Side conversations duplicate the source prefix on disk

> 面向 `deepseek-ai/deepseek-harness` 的 issue 草稿。基于 **0.3.0-rc.1** 安装包与真实复现（§3）。
> **主问题：存储放大（A）。** 生命周期问题（B）作为附注，附威胁面分析，不喧宾夺主。
> 定位：经验提供 + 决策点陈列，不要求维护者采纳我们的产品语义。

## 1. Summary

`/side` 的侧聊（`@deepseek-ai/dsh-client-ui-sidechat`）与来源会话之间缺少**存储契约**：

- fork 把来源的完整事件前缀**物理复制**进子会话（`buildForkSeed()`）；
- N 条已使用的侧聊 = N 份前缀副本，永久累积；
- persistence 明确"不删除会话文件、seam 无删除接口"，归档也不回收。

`parentSource: { sessionId, endSeq }` 已经在 `agents.create()` 参数里，但读侧只把它当血缘凭据，没有用作共享前缀——这是"缺的那一半"。

附注 B（生命周期）记录一个窄触发但真实的边界情况：来源归档后，侧聊仍可能在重启时被自动续跑，且界面上没有任何入口观察或中止它。

## 2. 复现环境

- Host：0.3.0-rc.1（Desktop 内置运行时，独立 `DSH_HOME`、独立 profile、端口 9604）。
- profile bundles：`dsh-base`、`dsh-web-app`、`dsh-client-ui-sidechat@0.3.0-rc.1`；复现 B 还需 `dsh-session-auto-resume@0.3.0-rc.1`。
- 操作：真实浏览器（Edge + playwright-core）驱动；归档用会话行右键菜单「归档会话」；崩溃用强制结束 Host 进程模拟。
- 复现 B 的前置条件（缺一不可）：
  1. profile 带 `dsh-session-auto-resume`——最小 profile 默认不带；
  2. Host 存活 ≥ `settleMs`（默认 60 000 ms），否则走 `unsettledPolicy: 'ask'`（恢复卡片）而非自动续跑；
  3. 侧聊在来源归档时仍有未闭合回合。

## 3. 复现结果 A（主问题）：继承前缀是物理复制

同一次运行中的一对会话：

| 指标 | 来源会话 | 侧聊会话 |
| --- | --- | --- |
| Session | `session-9ae53de9-…` | `session-7e0f5238-…` |
| 磁盘日志大小 | 19 241 B | 65 266 B |
| 事件数 | 24 | 54 |
| `header.isSeeded` | — | `true` |
| `session/end-seed { inherited: true }` | — | seq 22（前 22 个事件是来源前缀的副本） |

侧聊日志开头就是来源全量事件（24 个事件里被复制 22 个），随后才是自己的回合；体积差来自侧聊自身内容（含一次 3000 字回答）。关键点是**前缀以副本形式落盘**，与 `buildForkSeed()` 的实现一致。

补充：未追加任何事件的侧聊不会产生磁盘文件（`create(header)` 延迟实体化），关掉时被 `archiveUnused` 归档——这是唯一真正零成本的路径。

## 4. 附注 B：来源归档后，侧聊可能被自动续跑

### 4.1 复现时间线（UTC+8）

| 时间 | 事件 |
| --- | --- |
| 03:02:52.1 | 侧聊开始一个长回合（prompt 要求约 3000 字长文） |
| 03:02:57.5 | 在**该回合仍在运行**时归档来源会话——**归档成功，未被活动检查拒绝** |
| 03:02:57.8 | 侧聊面板从窗口消失（右栏随来源会话卸载），但会话未被归档 |
| 03:02:58.7 | 强制结束 Host 进程（Host 已存活约 98 s，超过 `settleMs`） |
| 03:03:09 | 重启 Host |
| 03:03:11.7 | 侧聊被恢复：追加 `agent/inbox/spliced`、`step/start`、`user/message { source: { kind: 'session-auto-resume' } }` |
| 03:03:35.8 | 续跑回合完成（`turn/end { kind: 'completed' }`，约 24 s 模型工作） |

重启后的持久状态：来源仍在 `workspace.global.archivedSessionIds`；侧聊**不在**归档集合；侧聊不在左侧栏，来源面板又因归档不可达 → **界面上没有任何入口**，但日志多了一个完整回合。

### 4.2 为什么值得记一笔：两个放大器

1. **归档被当成"停止开关"。** 用户以为归档即冻结，但 `archived-session-gate` 只沿 `origin === 'subagent'` 上溯（`archived-session-gate.ts:46-59`），侧聊 `origin: 'side'` 直接放行；归档的活动检查（`workspace/session-activity`）也不包含侧聊，所以"侧聊在跑"不会阻止归档，归档也不会停它。
2. **界面无法观察或中止。** 侧聊 tab 随来源会话卸载，左侧栏从不列 `origin:'side'`，来源面板因归档不可达——事故发生时缺少"看见并按下停止"的入口。

结论：这**不是新的权限边界**（凡是能驱动它的通道，本来也能驱动一个可见会话），而是**不可见执行通道 + 错误的隔离预期**。极端场景（长任务、关键文件改动）下的风险是"无人值守地继续执行到完成"，不是越权。

### 4.3 触达通道（谁能操纵孤儿）

| 通道 | 需要什么 | 能做什么 |
| --- | --- | --- |
| Remote | 网关 token + 该 Session 的权限 | `sessionController.prompt`（不校验 origin，会先恢复冷会话）、`stop`、`rename`、`updateQueue`、`fork` |
| 插件（进程内） | 加载插件 | `ctx.sessions` / `ctx.agents` 直接解析并驱动任意会话 |
| Agent 读工具 | 会话检索工具 | `session_search` / `session_event_read` 可凭内容定位 id 与日志 |
| auto-resume | 上次进程留下未闭合回合 | 用固定续跑文本重启回合（文本是常量，不可外部注入） |
| 外部 | 文件系统权限 | 删除 `sessions/<project>/<id>/` |

够不着的：左侧栏、来源会话面板（已归档）、`send_message`/子代理控制（不在 subagent 树）、`sidechat.archiveUnused`（已用过的侧聊会被拒绝归档）。

### 4.4 现有缓解

- 归档前先停侧聊（来源面板 → 打开 → Stop），或先关掉它的 tab；
- 已孤儿化：解除来源归档 → 面板恢复 → Stop；或按 id 调 `sessionController.stop`；
- `sessionAutoResume.policy = 'off'`（全局，见效但粗暴）；
- 兜底：删会话目录；网关 token 不当泄露。

## 5. 影响

- **A（主）**：父日志越大，每条已使用的侧聊就多一份压缩副本；归档不回收，persistence 也无删除接口。大会话上这是确定性成本。
- **B（附注）**：窄触发、低代价（多跑一轮 + 一次不可见的工作区改动），但在"无界面可观察"这一点上会放大事故与误判。

## 6. 证据（0.3.0-rc.1 源码）

| 行为 | 位置 |
| --- | --- |
| fork 复制完整前缀 | `dsh-session/src/fork.ts:21-30`（`buildForkSeed`） |
| 侧聊 fork 传 seed + `parentSource` | `dsh-client-ui-sidechat/src/fork.ts:191-211` |
| 日志累积、无删除接口 | `dsh-session-persistence-jsonl/README.zh.md` |
| 未使用侧聊仅在关 tab 时归档，启动无清扫 | `dsh-client-ui-sidechat/src/client/control.ts:241` |
| auto-resume 仅排除 subagent | `dsh-session-auto-resume/src/index.ts:227-228` |
| auto-resume 策略与结算门槛 | `dsh-session-auto-resume/src/index.ts:254-273`（`settleMs` 默认 60 000） |
| 归档门禁仅沿 subagent 上溯 | `dsh-api-session-controller/src/archived-session-gate.ts:46-59` |
| 归档会话从所有分组面隐藏 | `dsh-workspace/src/index.ts:441-449` |
| `prompt` Remote 不校验 origin | `dsh-api-session-controller/src/index.ts:281-306` |
| tab 布局按来源会话存 localStorage | `dsh-client-ui-sidebar-right/README.zh.md:76` |
| 同一插件确实检查了来源归档（仅引用路径） | `dsh-client-ui-sidechat/src/client/views.tsx:117-123` |

最后一行是判断 B 的依据：插件在「引用到主对话」上检查了 `archivedSessionIds.includes(parentId)`，说明"来源归档"被考虑过，只是只覆盖了引用路径。

## 7. 提议

**主：A（存储）**

1. **共享前缀引用**（推荐终态）：子会话落 `seedRef { sourceSessionId, endSeq, sourceRevision }`，读侧拼接逻辑流；需一并定义 revision/digest 绑定、父缺失降级、压缩帧 `readRange`、冷开缓存。
2. **过渡**：archive 增加可恢复回收钩子（先落地自校验归档，再回收宿主日志；dry-run/backup/restore），与 append-only、可审计的立场相容。

**附注：B（生命周期，低成本）**

3. 监听 `workspace/session-archived`：来源归档时联动归档其未归档侧聊，或至少关 tab + 标记 orphan；
4. `auto-resume` 排除 `origin === 'side'`，或恢复前检查来源归档；
5. README 已知限制补一条：来源归档后侧聊不可达、可能被续跑。

## 8. Non-goals（我们的建议，非要求）

- 不引入 seam 级 delete/GC API（理解 append-only、崩溃恢复、KV cache 复用对不可变日志的依赖）；
- 不做"摘要代替完整前缀"（会破坏继承保真：工具调用与结果、附件引用、审批策略事件都在前缀里）。

## 附录：一个修复必须回答的生命周期问题（第三方经验，仅供参考）

> 以下不是要求采纳的实现，而是一个第三方侧聊插件（`@j3s5i3/dsh-side-chat`，公开仓库）在实现生命周期时被迫自己回答的问题。列出是为了把决策点摊开，选择权仍在维护者。

**Q1. 归档是否向下传播？**
① 一并归档（可预期，但用户可能想保留）；② 只标 orphan + 关 tab（可恢复，但需要 orphan 列表）；③ 不处理（现状）。我们的选择接近 ②，代价是必须自带一个归档页兜底入口。

**Q2. "未使用"与"已使用"要不要区别对待？**
官方已用 `archiveUnused` 区分。真正要定义的是判定窗口（仅 tab 关闭时？重启时？）。

**Q3. 归档后从哪里回来？**
现状没有入口。我们补了归档页（列表/搜索/只读 transcript/清理）+ CLI；代价是插件要自己维护归档索引与校验和。

**Q4. 重启后该不该续跑？**
见 §7 附注。若保留续跑，至少要能回答"用户看得见它吗"。

**Q5. 存储回收的边界？**
共享前缀引用需要一并定义：`sourceRevision`/digest 绑定（格式迁移会生成新 generation）、父缺失降级、压缩帧按 seq 的 `readRange`、冷开缓存。我们走的是"自有事件归档 → 回收宿主日志 → dry-run/backup/restore"，可作为"可恢复回收钩子"的参考实现。

## 我们能提供的

- 0.3.0-rc.1 上的复现脚本与验证方法（检查子会话日志尾部的 `session-auto-resume` 与 `turn/end`、对比归档前后磁盘占用）；
- 该 seam 的测试用例思路；
- 不要求采纳我们的产品语义（只读、回传、保存是我们的产品选择，不是平台契约）。

## 复现边界（诚实声明）

- 归档通过 UI「归档会话」完成；侧聊回合运行时归档未被拒绝（与源码一致：父归档不检查侧聊活动）。
- 续跑复现依赖 `dsh-session-auto-resume` 与 Host 存活 ≥ `settleMs`；不满足时分别表现为"无动作"与"恢复卡片"。
- 未验证：恢复卡片分支下的用户选择路径、macOS/Linux/Web 版差异。
