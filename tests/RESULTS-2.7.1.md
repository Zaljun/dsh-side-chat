# SideChat 2.7.1 兼容性验证记录（DSH 0.4.0）

> 日期：2026-12-24。插件：`@j3s5i3/dsh-side-chat@2.7.1`（在 `main@15fbf6e` 的 2.7.0 上修改）。
> 宿主：`@deepseek-ai/dsh@0.4.0-alpha.1`，npm 安装到
> `.tmp/compat/l2/0.4.0-alpha.1/pkg`，用 Electron 自带 Node v24.22.3 运行。
> 隔离环境：`.tmp/dual/0401/home`（profile `e2e`，`link:` 或打包后的 tarball 指向插件）。
> 说明：本文件是内部记录，不随包发布。

## 1. 结论

**2.7.0 与 DSH 0.4.0-alpha.1 不兼容；2.7.1 已修复，核心链路通过。**

检查时 npm 上 `@deepseek-ai/dsh` 的 `latest` 仍是 `0.3.0-rc.4`、`next` 是
`0.3.0-rc.5`，`alpha` 是 `0.4.0-alpha.1`；**不存在精确版本 `0.4.0`（npm E404）**。
因此本轮把用户说的「最新 0.4.0」落为 0.4.0 线当前唯一发布版 **0.4.0-alpha.1**；
`engines.dsh` 的 `^0.4.0-alpha.1` 同时覆盖后续 0.4.x（含正式版）。正式 0.4.0 未发布、
未实测。

2.7.1 的 `engines.dsh`：

```text
>=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1
```

## 2. 2.7.0 在 0.4.0-alpha.1 上的阻断

| 阶段 | 现象 | 证据 |
|---|---|---|
| 基线 2.7.0 | `POST /side-discussion/api/create` 返回 500：`ctx.agents.create() starts an empty Session. Use ctx.agents.createFromData() to import or fork history.`；点击入口后侧聊 composer 20 秒内不出现 | `.tmp/dual/0401/probe-run.log`；基线 E2E `.tmp/dual/0401/artifacts/results.json` 2/3 |
| 只修「带历史创建」后 | E2/E3 已通，但 E7 在 90 秒内等不到「回传到主会话」按钮，整套停在 7/8 | `.tmp/dual/0401/artifacts2/results.json`；截图 `e3-side-turn.png` |
| 再修 ChatSnapshot 后 | 44/44；补上 0.3.0-rc.4 的 inherited-cut marker 后仍 44/44 | `.tmp/dual/0401/artifacts3/results.json`、`artifacts4/results.json` |

### 2.1 带种子创建 Agent（0.3.0-rc.4 起的新契约）

命中的指南：`v0.3.0-rc.4/agent-factory-start`。`agents.create()` 不再接受
`seed` / `inheritedEventCount` / `meta.isSeeded`；需要先取得可写 `SessionData`，再交给
`ctx.agents.createFromData()`。

- `index.js` 新增 `createSeededAgent()`：0.3.0-rc.4+ / 0.4 先
  `ctx.sessionData.create(sessionId, meta, { seed, inheritedEventCount })`，再把返回数据直接交给
  `ctx.agents.createFromData(data, { agentOptions, setup })`；0.2.x 没有 `sessionData`，保留
  `ctx.agents.create({ seed, ... })` 回退。
- 走新路径时，在 seed 尾部补 `session/end-seed { inherited: true }`，`inheritedEventCount`
  仍指向原始 seed 的 cut。0.4 的 SessionStore 会识别已有 marker（不重复追加）；0.3.0-rc.4
  的 SessionStore 不自动补，这一 marker 是 `hasConversation`、`firstOwnTurnOf` 与
  `classifyChild` 识别「继承 / 自有」的依据。
- 两个调用点（创建侧聊、保存为顶层会话）都走这个 helper。

验证这条修复时，`0.3.0-rc.4` 首跑 E2E 为 43/44：E6「空侧聊保存 409」变成保存成功，
原因是新侧聊没有 inherited marker，`hasConversation` 把继承历史误算成自有消息。
补 marker 后 E2E 44/44，E2 的 `history` 控件计数也从 0 恢复为 2
（`.tmp/dual/rc4/artifacts2/results.json`）。

### 2.2 ChatSnapshot.legacy 删除

命中的指南：`v0.3.0-rc.2/chat-session-stats`。0.3.0-rc.2 的 `ChatSnapshot` 还带
`legacy.nodes`；之后的 0.3 与 0.4 只有 `snapshot.order` + `snapshot.nodes.get(key)`，
assistant 节点的 `kind` 也变成 `assistant-step`。

- `client.js` 新增 `chatNodes(snapshot)` 归一化层；旧 `legacy.nodes` 与新的 keyed store
  都能得到显示顺序节点列表。
- `assistantMessageId()` 从 `node.data.finalNode.messageId` 读取 0.4 的 message id；
  `assistantTextOf()` 从 `node.data.blocks` 读文本；`questionBefore()` 改为按节点顺序找前一条
  user message。
- `highestSeq()` 兼容 `node.seq` / `anchorSeq` / `data.finalNode.seq`；
  `latestAssistantMessageId()` 也按新节点读取。
- 这修复了 0.4 上「回传到主会话」按钮不出现，以及依赖它的问题上下文、多轮 transcript
  selector 与回传预览。
- `tools/smoke-client.cjs` 增加了 11 条结构断言，覆盖 0.3 legacy 与 0.4 keyed 两种形状。

### 2.3 其他

- `SideDiscussionProvider.capabilities` 去掉已移除的 `outputSchema: false`
  （`v0.3.0-rc.4/subagent-results`）。
- `package.json`：version `2.7.1`，`engines.dsh` 加 `^0.4.0-alpha.1`。
- 升级指南按 `v<T>` = 被离开版本的口径，从 2.7.0 已实测的 0.3 基线读到 0.3.0-rc.4 为止；
  未命中且与插件调用面无关的项（CUA / exec-host / workflow / pi-ai 目录 / forge /
  compaction / credentials / 工具注册表 / session 目录 reader 等）未改。
  `v0.4.0-alpha.1` 一节描述的是 alpha.1 **之后**的变更，不适用于本次目标，未据此改代码。

## 3. 运行验证

### 3.1 GUI E2E（同一脚本，44 checks）

| 宿主 | 插件路径 | 结果 | 证据 |
|---|---|---|---|
| 0.4.0-alpha.1 | `link:` 工作树 | **44/44** | `.tmp/dual/0401/artifacts4/results.json` |
| 0.4.0-alpha.1 | 安装自 `npm pack` 的 2.7.1 tarball | **44/44** | `.tmp/dual/0401-tar/artifacts2/results.json` |
| 0.3.0-rc.4 | `link:` 工作树 | **44/44** | `.tmp/dual/rc4/artifacts2/results.json` |
| 0.3.0-rc.2 | `link:` 工作树 | **44/44** | `.tmp/dual/rc203/artifacts/results.json` |
| 0.2.2-rc.2 | `link:` 工作树 | **44/44** | `.tmp/dual/022rc2/artifacts/results.json` |

E2E 覆盖主会话回合、入口、模型 chip、侧聊回合、粘贴附件、回传 v2 全链路（四模式、多轮
selector、预览、发送、去重、失败保持）、保存、刷新持久、空线程 409，无页面错误。

### 3.2 0.4 功能面探针（最终代码）

| 探针 | 结果 | 证据 |
|---|---|---|
| 模型选择 / 切换 | **10/10** | `.tmp/dual/0401/models-final/results.json` |
| 下一回合实际使用切换后的模型 | **7/7** | `.tmp/dual/0401/model-turn-final/results.json` |
| 冷恢复后的模型 chip | **4/4** | `.tmp/dual/0401/model-cold-final/results.json` |
| 只读栅栏 / 可编辑抬升 / 恢复 | **7/7** | `.tmp/dual/0401/readonly-final/results.json` |
| 空白入口 / 控件 / 归档 / tab guide | **11/11** | `.tmp/dual/0401/audit-final/results.json` |

### 3.3 静态、smoke、文档门禁与打包

- `node --check index.js client.js tools/smoke-client.cjs`：通过。
- 8 个 smoke：`archive`、`client`、`handoff-queue`、`models`、`resources`、`routes`、
  `save`、`storage` 全部通过（`.tmp/dual/0401/smokes/smoke-*.log`）。
- `node tools/release-check.cjs`：`RELEASE CHECK OK (20 files, version 2.7.1)`。
- `node tools/check-public-docs.cjs`：`PUBLIC DOCS OK (14/14)`。
- `npm pack --json --pack-destination .tmp/dual/0401/pack`：
  `j3s5i3-dsh-side-chat-2.7.1.tgz`，21 files，2,180,524 B（解包 2,796,899 B），
  shasum `bc04e2a2abd609c6068c074e6bc8a82836cbbe5c`。
  解包后的 `index.js` / `client.js` 与工作树 SHA-256 一致，manifest version 与 `engines.dsh`
  正确；在全新 0.4.0-alpha.1 profile 中安装 tarball 并启动成功，随后 E2E 44/44。

## 4. 复现

```powershell
$repo = "C:\Users\J3S5I3J\Documents\deepseek-harness\PLG-SideChat"
$dsh  = "$repo\.tmp\compat\l2\0.4.0-alpha.1\pkg\node_modules\@deepseek-ai\dsh\lib\bin.js"
$env:DSH_HOME = "$repo\.tmp\dual\0401\home"
$env:ELECTRON_RUN_AS_NODE = "1"
Start-Process "C:\Users\J3S5I3J\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe" `
  -ArgumentList @($dsh, '--profile', 'e2e', '--no-open', '--port', '9612', '--host', '127.0.0.1')
# 从 stdout 日志取带 token 的 URL 后：
node tests\e2e\sidechat.e2e.cjs --url "http://127.0.0.1:9612/?token=<token>" --out .tmp\dual\0401\artifacts4
node .tmp\probe-models-e2e.cjs --url "<同 URL>" --out .tmp\dual\0401\models-final
node .tmp\probe-model-turn.cjs --url "<同 URL>" --home "$env:DSH_HOME\sessions" --out .tmp\dual\0401\model-turn-final
node .tmp\probe-model-cold.cjs --url "<同 URL>" --out .tmp\dual\0401\model-cold-final
node .tmp\probe-readonly.cjs --url "<同 URL>" --out .tmp\dual\0401\readonly-final `
  --write-dir "C:\Users\J3S5I3J\Documents\deepseek-harness\default-workspace\sidechat-compat-probe"
node .tmp\audit-ui.cjs --url "<同 URL>" --out .tmp\dual\0401\audit-final
```

## 5. 限制与风险

- **只实测了 0.4.0-alpha.1**。npm 上尚无精确 `0.4.0` 正式版；`engines.dsh` 的
  `^0.4.0-alpha.1` 预先覆盖 0.4.x，后续 0.4 正式版仍应跑一次回归。
- 0.4 系列后续版本的指南（`v0.4.0-alpha.1` 节）是离开 alpha.1 之后才会生效的变更，
  本轮未作为目标内要求处理。
- 0.3.0-rc.1 未重跑（此前 2.7.0 覆盖）；本轮重跑的 0.3 边界是 rc.2（旧快照）
  与 rc.4（新 SessionData + 新 ChatSnapshot）。
