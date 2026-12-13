# SideChat 2.7.0 兼容性验证记录（DSH 0.2.2 / 0.3.0）

> 日期：2026-12-13。宿主：本机 DSH Desktop **0.3.0-rc.1**（`app.asar/dsh`，版本取自
> `Runtime.getVersion`），以及 `.tmp/compat/l2/` 缓存的 **0.2.2-rc.2 / 0.2.2-rc.5** 宿主
> （`.tmp/dual/rc2`、`.tmp/dual/rc5` 各自独立 `DSH_HOME`）。插件通过 `link:` 指向本仓库。
> 说明：本文件是内部记录，不随包发布。

## 1. 阻断与判定

| 项 | 值 |
| --- | --- |
| 阻断形态 | `plugin_manager.list_bundles` 报 `error.code = incompatible-version`，`rows: []`，整包被跳过 |
| 2.6.0 声明 | `engines.dsh: ">=0.2.2-rc.2 <0.3.0-0"`（`0.3.0-rc.1` 高于上界 `0.3.0-0`） |
| 0.3 声明（中间态） | `engines.dsh: "^0.3.0-rc.1"`（只覆盖 0.3，0.2 用户被拒；见 §10 的双兼容收口） |
| 判定 | **变更面**，不是单纯的过期声明（见 §2） |

## 2. 命中的升级指南

安装版 `docs/upgrade-guide/README.md` 中，起点取 2.6.0 的实测基线 `0.2.3-alpha.4`，目标
`0.3.0-rc.1`，需读 `v0.2.3-alpha.4` 与 `v0.3.0-alpha.1` 两节。

| 指南项 | 结论 |
| --- | --- |
| `subagent-continuable-provider` | **命中**。`SubagentProvider.prepareContinuable()`、`ContinuableCreateRequest`、`ContinuableCreateSpec` 已移除；本地提供方改为 `continuable: true`，由管理器按 `inheritsParentContext` 选继承前缀并创建子级，提供方不再返回 `seed` |
| `agent-creation-registry` | 已满足（2.6.0 起用 `ctx.agents.create/resume`，未调 `ctx.agentLoop.createAgent`） |
| `deepseek-chat-import-bundle-retired`、`exec-host-rename`、`forge-*`、`pi-ai`、`cua-*`、`projection-cache-cached-snapshot-options`、`session-data-*`、`session-panel-activities`、`working-directory-context` | 不涉及（插件不 import 这些包，也不读写对应字段） |
| `v0.3.0-alpha.1/client-ui-rewind-removed` | 不涉及（插件未用 `ctx.rewind`） |

补充静态核对（0.3.0-rc.1 包内实证）：

- `dsh-subagent/src/types.ts`：`SubagentProvider` 现有 `inheritsParentContext: boolean`、
  `continuable?: true`、`start?()`，无 `prepareContinuable`。
- `dsh-subagent/src/manager.ts:1013-1061`：管理器以 `forkAt = 最后一个 turn/end` 切继承前缀，
  以 `agents.create({ seed, inheritedEventCount, meta: { isSeeded: true } })` 建档，并在 setup 里
  追加 `subagent/descriptor`。
- `dsh-session/src/types.ts:92`：`SESSION_FORMAT_VERSION = 4`，插件读取的
  `session.v4.jsonl.zstd` 与目录布局未变；`session/end-seed { inherited: true }` 标记仍在。
- `dsh-session/src/session.ts`：`append(type, data, opts?)` 重载仍存在，插件的三处调用不需改。

## 3. 代码改动

- `index.js`：`SideDiscussionProvider` 去掉 `prepareContinuable()`，加 `continuable = true`，
  保留 `inheritsParentContext = true` 与全 false 的 `capabilities`。
- `index.js` / `client.js` 注释：继承来源改为「subagent 管理器 fork 的已完成回合」。
- `client.js`：`launcher.description`、`launcher.fullHistory`（完整历史 → 会话历史）、
  `launcher.running` 的中英文案与宿主语义对齐。
- `package.json`：`version 2.7.0`，`engines.dsh: "^0.3.0-rc.1"`。
- 文档：README / docs/guide / DESIGN / PRODUCT / CHANGELOG 的版本与继承描述同步。

## 4. 自动冒烟（本地，Node 24）

| 命令 | 结果 |
|---|---|
| `node --input-type=module -e "import('./index.js')"` | OK（导出 `READ_ONLY_TOOLS/apply/classifyChild/inject`） |
| `node --check client.js` | OK |
| `node tools/smoke-routes.cjs` | ✅ SMOKE OK (route boundary) |
| `node tools/smoke-client.cjs` | ✅ SMOKE OK (activation) |
| `node tools/smoke-save.cjs` | ✅ SMOKE OK (save fallback) |
| `node tools/smoke-handoff-queue.cjs` | ✅ SMOKE OK — 161 checks |
| `node tools/smoke-archive.cjs` | ✅ SMOKE OK (archive) |
| `node tools/smoke-resources.cjs` | ✅ SMOKE OK (resources) |
| `node tools/smoke-storage.cjs` | ⚠️ 未跑完：CLI 子进程用例在受限沙箱下 `spawnSync` 取管道失败（`status=null`），与插件代码无关；需在放行子进程的环境复跑 |

## 5. GUI e2e（隔离 `DSH_HOME` + 真实 0.3.0-rc.1 宿主）

实例：`DSH_HOME=.e2e/home`、profile `e2e`、`--port 9604`，插件 `link:` 本仓库。
命令：`node tests/e2e/sidechat.e2e.cjs --url "http://127.0.0.1:9604/?token=…" --out .e2e/artifacts-030`

**结果：44/44 PASS**（`.e2e/artifacts-030/results.json`，10 张截图）。

覆盖：E1 主会话回合、E2 侧聊面板（`composer/readonly/history/save/send` 均在，模型 chip 0 为宿主
未提供 catalog 的既有差异）、E2 tab 标题、E3 侧聊首问与回复、E3b 粘贴图片→附件 chip、E4 保存为
顶层会话、E5 刷新持久、E6 空线程 409、E7–E11s 回传 v2 全链路（含预览/多轮/失败保持/去重）、
无页面错误。

## 6. 结构证据

跑完后扫描 `.e2e/home/sessions` 中带 `subagent/descriptor {provider: side-discussion}` 的会话：
全部满足 `session/end-seed { inherited: true }` 在 descriptor **之前**，`header.isSeeded = true`，
继承前缀 19–24 个事件（空主会话的用例为 4）。这与插件 `classifyChild()` 的 `ours-native` 判据一致，
说明 0.3 的宿主接管了描述符落位，不再需要插件侧补写。

## 7. 行为变化与风险

- **继承范围收窄**：侧聊不再包含主会话「进行中的回合」。宿主按 `turn/end` 切前缀，这是 0.3 的
  契约（提供方不能自带 seed）；如需保留该能力，只能等宿主重新开放 seed 钩子。
- `buildSeed` / `openTurnClosers` 仍被「保存为顶层会话」使用，保存路径行为不变。
- `docs/guide` 的截图来自 2.6.0，徽标文案已改为「已完成历史」，截图待重拍。
- 同一 profile 里还有与 0.3 不兼容的**其他**插件（`dsh-better-sidebar` 0.33.0 因
  `dsh-session/surface` 未导出而 import 失败；`dshmarket`、`@changfenhuang/dsh-genui`、
  `dsh-connect-workbuddy`、`dsh-pet`、`dsh-ops` 仍被版本门禁拒绝）。它们不是本插件的问题，
  `sidebarRightTabs` 在 0.3 已由内置 `dsh-client-ui-sidebar-right` 提供，所以即使 better-sidebar
  挂掉，插件的启动页与归档页仍能注册（本轮实测归档页列出 92 条）。

## 8. 0.3 功能面审计（隔离宿主 + 真实 GUI）

跑法：`.tmp/audit-ui.cjs`、`.tmp/probe-models-e2e.cjs`、`.tmp/probe-model-turn.cjs`、
`.tmp/probe-readonly.cjs`（均为一次性探针，未进仓库）。结论与修复：

| 面 | 0.3 上的现象 | 处置 | 证据 |
|---|---|---|---|
| 模型选择 | composer 里没有模型/思考强度下拉：`/models` 返回 `available:false`、`catalog:null`（0.3 移除了 `sessionController.modelCatalog()`） | 目录改读 `modelController.catalog()`；切换按子级归属走 `selectModelByUser()` 或 `agent.model.select()`，并带旧线程回退 | `/models` 200、2 个模型；chip 渲染 2 个下拉；切换 200；刷新后仍读到新选择（10/10） |
| 模型生效 | — | 选择写入 `model/selection` | 第二回合 `request/header.config = deepseek-account/deepseek-v4-pro`（7/7） |
| 模型选择（冷恢复） | 刷新后子级不在内存 | 未改代码：`models` 改读 durable `model/selection` | 整页刷新后 chip 仍是切换后的模型（4/4） |
| 空白会话入口 | 新建会话（欢迎页）没有任何侧聊入口：0.3 的欢迎页 composer 不渲染 `conversation.composer.dock` | 入口同时登记到 `conversation.input.left`（仅无回复且空闲时渲染） | 空会话 `[data-side-discussion-entry]=1`（修复前 0） |
| 页签指南重名 | 指南里两条「侧边对话」：宿主 `sidechat` 页签 + 插件启动页 | 插件启动页改名「开启侧边对话」 | 指南条目：`sidechat:侧边对话`、`side-discussion:开启侧边对话`、`side-discussion-archive:搜索已关闭侧聊` |
| 归档页 | 依赖 `sidebarRightTabs`，担心 0.3 不再由 better-sidebar 提供 | 0.3 内置提供，注册成功 | 归档页渲染、搜索框、92 条、`archive-list` 200 |
| 只读栅栏 | — | 未改代码 | 侧聊里请求 `write` → 工具结果带只读理由，磁盘无文件（4/4） |
| 可编辑提升 | — | 未改代码 | 点徽标（确认后）变「可编辑」，`write` 真的落盘，再点回「不写工作区」（7/7） |
| 其余控件 | — | 未改 | 只读徽标/历史/保存/发送/附件/模型+强度 全部渲染（11/11） |

## 9. 复现

```powershell
# 1) 隔离宿主
$env:DSH_HOME = "<repo>\.e2e\home"; $env:ELECTRON_RUN_AS_NODE = "1"
Start-Process "<DSH>\DeepSeek Harness.exe" -ArgumentList `
  '--profile e2e --no-open --port 9604 --host 127.0.0.1'  # 参数里带 bin.js 路径，见 tests/e2e/README.md
Get-Content <repo>\.e2e\out-030.log    # 取 token URL

# 2) 跑套件
node tests\e2e\sidechat.e2e.cjs --url "http://127.0.0.1:9604/?token=…" --out .e2e\artifacts-030

# 3) 收工
Get-NetTCPConnection -LocalPort 9604 | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

## 10. 双兼容（0.2.2 + 0.3.0）

2.7.0 是**过渡版**（最后一个支持 0.2.x 的版本），收口为一份包同时支持两代：
`engines.dsh = ">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1"`，
provider 同时声明 `prepareContinuable()`（0.2.x 的 `registerProvider` 要求 `start` 或它，
种子含进行中的回合）与 `continuable = true`（0.3 由管理器切已完成回合；多余方法被忽略）。

| 宿主 | 隔离 home | `sidechat.e2e` | 备注 |
|---|---|---|---|
| 0.2.2-rc.2 | `.tmp/dual/rc2/home` | **44/44**（`.tmp/dual-e2e-rc2/`） | 声明区间下界 |
| 0.2.2-rc.5 | `.tmp/dual/rc5/home` | **44/44**（`.tmp/dual-e2e-rc5b/`） | 模型 chip 2 个（`sessionController.modelCatalog()` 回退） |
| 0.2.3-alpha.4 | `.tmp/dual/a4/home` | **44/44**（`.tmp/dual-e2e-a4/`） | 模型 chip 2 个（`modelController` + `selectModelByUser`） |
| 0.3.0-rc.1 | `.e2e/home` | **44/44**（`.tmp/dual-e2e-030/`） | provider 走 `continuable` |

0.2.2-rc.5 的功能面探针：模型选择 10/10、下一回合生效 7/7、冷恢复 4/4、只读+可编辑 7/7、
显示审计 11/11（空会话入口 1 个，无重复）；0.2.3-alpha.4 与 0.3.0-rc.1 上模型选择各 10/10。

0.2.x 宿主的跑法：用 `.tmp/compat/l2/<ver>/pkg/node_modules/@deepseek-ai/dsh/lib/bin.js`
配独立 `DSH_HOME` 启动；profile 里的 `node_modules/@j3s5i3/dsh-side-chat` 必须指向本仓库
（缓存里的 `plug/` 是 2.5.2 快照，不能拿来验证 2.7.0）。
