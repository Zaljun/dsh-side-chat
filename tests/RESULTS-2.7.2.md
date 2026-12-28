# SideChat 2.7.2 真机 GUI E2E 回归记录（DSH 0.4.0-rc.1）

> 日期：2026-12-28。插件：`@j3s5i3/dsh-side-chat@2.7.2`（当前工作树，基于 `main@862a5df` 的未提交适配改动；本轮 rc.1 回归未再修改插件源码）。
> 宿主：本机已安装的 DSH `0.4.0-rc.1`（运行时 `Runtime.getVersion` 返回 `0.4.0-rc.1`）。
> 隔离环境：`.tmp/dual/040rc1/home`（独立 `DSH_HOME`、profile `e2e`，仅 `base` + `web-app` + 本插件 `link:` 当前工作树；生命周期用例另挂载 test-only harness，端口 `9620`；模型路由 `deepseek-account/deepseek-flash`）。
> 说明：本文件是内部记录，不随包发布。日常 `desktop` profile 的会话与设置未参与测试。

## 1. 结论

**SideChat 2.7.2 在 DSH 0.4.0-rc.1 上真机 GUI 回归全部通过，未发现新的插件缺陷。**

本轮覆盖主链路、模型/只读/冷恢复/界面探针，以及 2.7.2 的生命周期与引用专项。
共 **131 项真机 GUI/功能检查通过**：44（主套件）+ 39（5 组功能探针）+ 17（引用/状态）
+ 9（停止释放）+ 7 + 7（启动回收）+ 8（永久删除）。另有 8 个 smoke 套件、
`release-check` 与公开文档门禁通过；用 `npm pack` 生成的 tarball 在全新隔离 profile
安装后，`sidechat.e2e` 再通过 **44/44**。

`package.json` 的版本为 `2.7.2`，`engines.dsh` 保持
`">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`；该区间已包含
`0.4.0-rc.1` 与后续 0.4.x，同时继续覆盖 `0.4.0-alpha.1`、`0.4.0-alpha.2`、0.3.x 与
0.2.2 线。rc.1 成功加载当前工作树插件并完成全部用例，无需改动源码或放宽版本区间。

## 2. rc.1 结果总览

### 2.1 主链路与功能探针

| 套件 | 结果 | 证据 |
| --- | --- | --- |
| `tests/e2e/sidechat.e2e.cjs`（主会话、入口、侧聊回合、粘贴附件、回传 v2 全链路、保存、刷新、空线程 409） | **44/44** | `.tmp/dual/040rc1/artifacts/results.json`、`e2e.log` |
| 模型目录与切换（`/models`、chip、`/select-model`） | **10/10** | `.tmp/dual/040rc1/models-final/results.json` |
| 下一回合实际模型（读取子会话日志的 `request/header.config`） | **7/7** | `.tmp/dual/040rc1/model-turn-final/results.json`（3 次 dispatch，最后一次为 `deepseek-v4-pro`） |
| 冷恢复后的模型 chip | **4/4** | `.tmp/dual/040rc1/model-cold-final/results.json` |
| 只读栅栏 / 可编辑抬升 / 恢复 | **7/7** | `.tmp/dual/040rc1/readonly-final2/results.json`（写目录：`default-workspace\sidechat-compat-probe-rc1`） |
| 空白入口 / 控件 / 归档页 / tab guide | **11/11** | `.tmp/dual/040rc1/audit-final/results.json` |

### 2.2 生命周期与引用专项

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| `/status` 报告 `models.available=true`；宿主 `inputActions.insertQuote(text, summary)` 经插件代理写入真实 side-chat composer；`QuoteSummary` 行内/悬浮态、v2 草稿持久化、刷新恢复、发送仍携带原始引用文本；8000 字截断对未闭合 ``` 围栏与 `$$` 数学块自动闭合，chip 后的继续输入保持独立 | **17/17** | `.tmp/dual/040rc1/alpha2-gui/results.json`、`alpha2-gui/*.png` |
| 真实 Host `archiveSession(parent, {stopActivity:true})` 触发 `{sessionIds}` 的 `workspace/session-stop`：运行中的侧聊被取消、`/status` 生命周期变为 `released`、宿主停止监听在 **38ms** 内完成（低于 3s 预算），停止指示消失 | **9/9** | `.tmp/dual/040rc1/archive-stop/results.json` |
| 关闭侧聊页签 → 状态行进入 `closed` + `archived` + `pendingDelete` → 真实重启 Host → 启动回收写入 `deletedAt`、清掉 `pendingDelete`/`deleteRequested`、删除子会话日志与 `session_projcache`、父会话保留；`sessionSearch` 删除前可搜到子会话标记，重启后 0 命中 | 种子 **7/7** + 重启后 **7/7** | `.tmp/dual/040rc1/reclaim/seed-results.json`、`verify-results.json` |
| 重启后对已归档、当前未打开的父会话执行真实 `WorkspaceRegistry.deleteSession`：返回 `[parent, child]`（15ms），`workspace/session-deleted` 令插件状态行变为 `state:"deleted"`、`pendingDelete:false`、`deleteRequested:false`，父子日志移除，`sessionSearch` 清理 | **8/8** | `.tmp/dual/040rc1/delete-archived/results.json` |

补充说明：

- 生命周期用例通过 test-only harness 调用真实宿主 `WorkspaceRegistry.archiveSession` /
  `deleteSession` 与 `sessionSearch`；harness 只挂在隔离 profile，不进入发布包。
- 对仍被客户端写句柄占用的**父会话**直接调用 `deleteSession`，宿主会以
  `SessionAlreadyOwnedError` 拒绝；这是宿主删除契约的前置条件。因此运行中停止通过
  `archiveSession(stopActivity:true)` 的 `workspace/session-stop({ sessionIds })` 路径验证，
  永久删除通过重启后对非打开会话执行删除验证。
- 团队任务板隔离（`team_task_*`）与 `ctx.fiber.task()` 卸载刷盘保护由 `smoke-routes` /
  `smoke-archive` / `smoke-resources` 覆盖；本轮隔离 profile 未启用团队任务工具，未做真机
  GUI 触发。

### 2.3 静态、smoke 与发布/文档门禁

| 检查 | 结果 |
| --- | --- |
| `node --check index.js client.js tools/prune-sidechats.cjs` | 通过 |
| 8 个 smoke（`archive` / `client` / `handoff-queue` / `models` / `resources` / `routes` / `save` / `storage`） | 全部通过，日志 `.tmp/dual/040rc1/gate-smoke-*.log` |
| `node tools/release-check.cjs` | `RELEASE CHECK OK (20 files, version 2.7.2)` |
| `node tools/check-public-docs.cjs` | `PUBLIC DOCS OK (14/14)` |
| `npm pack` | `j3s5i3-dsh-side-chat-2.7.2.tgz`（21 文件，2,189,042 B，解包 2,820,224 B；shasum `f80bcd13291b214cdab23a539c74b445d566c2c7`） |
| tarball 干净安装（`.tmp/dual/040rc1-tar/home`，独立 profile，仅 `base` + `web-app` + tarball） | 安装版本 2.7.2、`engines.dsh` 未变；`sidechat.e2e` **44/44**，证据 `.tmp/dual/040rc1-tar/artifacts/results.json` |

## 3. 兼容性核对与验证说明

- **升级指南**：读取当前安装包内的 `docs/upgrade-guide/README.md`。从 `0.4.0-alpha.2` 到
  `0.4.0-rc.1` 检查了 `v0.4.0-alpha.2` 与 `v0.4.0-alpha.3` 两节（该索引没有
  `v0.4.0-rc.1` 目录）。alpha.2 中与插件相关的 `workspace/session-stop({ sessionIds })`
  已在 2.7.2 适配；alpha.3 唯一新增条目 `llm-type-map-declarations` 只影响声明 LLM 映射表的
  TypeScript 插件，本插件为 JavaScript 且未声明这些映射，无需迁移。
- **`engines.dsh`**：`^0.4.0-alpha.1` 接受 `0.4.0-rc.1`；保留该下界可继续兼容已实测的
  `0.4.0-alpha.1` / `0.4.0-alpha.2`，无需改成仅接受 rc.1 的区间。
- **一次只读探针误报**：首次运行 `probe-readonly.cjs` 时把 `--write-dir` 放在
  `PLG-SideChat\.tmp\dual\040rc1\write-probe`，位于会话工作区（`default-workspace`）之外，
  可编辑线程的 `write` 被 rc.1 文件沙箱以 `FS_SANDBOX_DENIED` 拒绝，得到 6/7。改为会话
  工作区内的 `default-workspace\sidechat-compat-probe-rc1` 后重跑 **7/7**；这是测试目录
  选择问题，不是插件只读栅栏回归。首次记录保留在 `.tmp/dual/040rc1/readonly-final/`。

## 4. 上一轮 alpha.2 回归摘要（2026-12-26）

2.7.2 的同一批工作树改动在 `0.4.0-alpha.2` 上已完成一轮全量验证：44/44 GUI 主套件、
  39 项功能探针、17/17 引用与状态专项、9/9 停止释放（42ms）、启动回收 7/7 + 7/7、
  永久删除清理 8/8；8 个 smoke 与发布/文档门禁全绿。证据保留在 `.tmp/dual/0402`。
  本轮未重跑 `0.4.0-alpha.1`、0.3.x 与 0.2.2 通道；其历史结果分别见
  [RESULTS-2.7.1.md](RESULTS-2.7.1.md) 与 [RESULTS-2.7.0.md](RESULTS-2.7.0.md)。

## 5. 复现要点

```powershell
$repo = "C:\Users\J3S5I3J\Documents\deepseek-harness\PLG-SideChat"
$run  = "$repo\.tmp\dual\040rc1"
$env:DSH_HOME = "$run\home"
$env:ELECTRON_RUN_AS_NODE = "1"
$env:PATH = "$repo\.e2e\bin;$env:PATH"
$exe = "C:\Users\J3S5I3J\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe"
$bin = "C:\Users\J3S5I3J\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\lib\bin.js"
Start-Process $exe -ArgumentList "`"$bin`" --profile e2e --no-open --port 9620 --host 127.0.0.1" `
  -RedirectStandardOutput "$run\server.log" -RedirectStandardError "$run\server.err"
```

从 `server.log` 取带 token 的 URL 后：

```powershell
node tests\e2e\sidechat.e2e.cjs --url "<URL>" --out "$run\artifacts"
node .tmp\probe-models-e2e.cjs --url "<URL>" --out "$run\models-final"
node .tmp\probe-model-turn.cjs --url "<URL>" --home "$run\home\sessions" --out "$run\model-turn-final"
node .tmp\probe-model-cold.cjs --url "<URL>" --out "$run\model-cold-final"
node .tmp\probe-readonly.cjs --url "<URL>" --out "$run\readonly-final2" `
  --write-dir "C:\Users\J3S5I3J\Documents\deepseek-harness\default-workspace\sidechat-compat-probe-rc1"
node .tmp\audit-ui.cjs --url "<URL>" --out "$run\audit-final"

# 生命周期专项需要隔离 profile 额外挂载 test-only harness（.tmp\dual\040rc1\harness）
node .tmp\dual\0402\alpha2-gui-contracts.cjs --url "<URL>" --out "$run\alpha2-gui"
node .tmp\dual\0402\alpha2-archive-stop.cjs --url "<URL>" --home "$run\home" --out "$run\archive-stop"
# 重启 Host 后：
node .tmp\dual\0402\alpha2-delete-archived.cjs --url "<URL>" --home "$run\home" `
  --ids "$run\archive-stop\ids.json" --out "$run\delete-archived" --err "$run\server.err"

# 启动回收（另起一条独立链路）
node .tmp\dual\0402\alpha2-reclaim-seed.cjs --url "<URL>" --home "$run\home" --out "$run\reclaim"
# 重启 Host 后：
node .tmp\dual\0402\alpha2-reclaim-verify.cjs --url "<URL>" --home "$run\home" --out "$run\reclaim" --err "$run\server.err"
```

## 6. 限制与后续

- 真机回归使用本机安装的 DSH `0.4.0-rc.1` 启动隔离 Host，并用浏览器驱动真实 Web GUI；
  没有重启用户正在使用的 Desktop 窗口，也没有写入其日常会话。
- 本轮只新增验证 `0.4.0-rc.1`；`0.4.0-alpha.2` 的详细环境与复现记录保留在
  `.tmp/dual/0402`，更早通道的历史结论未重新宣称通过。
- 后续 0.4 正式版或其他 rc 升级仍应至少复跑：44 项主套件、5 组功能探针、
  `alpha2-gui-contracts`，以及重启后的 `alpha2-reclaim-*` / `alpha2-delete-archived`。

## 7. 发布结果（2026-12-28）

- Git：发布提交 `02f0b8b589d1b77581d827cdebc8542c681fc2f1`，annotated tag `v2.7.2`，
  `main` 与 tag 已推送至 GitHub。
- npm：`@j3s5i3/dsh-side-chat@2.7.2` 已公开，`latest = 2.7.2`，`gitHead = 02f0b8b…`；
  registry tarball 为 21 文件、2,189,042 B，`shasum f80bcd13…`、SHA-256
  `19C60D77…`，与本地已测包一致。从 registry 重新拉取并在临时目录安装成功，版本 2.7.2，
  `index.js` / `client.js` / `cordis.patch.yml` / `locale/zh.json` / prune 脚本均在。
- GitHub Release：[v2.7.2](https://github.com/Zaljun/dsh-side-chat/releases/tag/v2.7.2) 已创建并设为
  Latest；附件 `j3s5i3-dsh-side-chat-2.7.2.tgz`（2,189,042 B）下载后的 SHA-256 与本地一致。
- 市场：既有条目已合并（[awesome-dsh-plugin#22829](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22829)），
  描述为通用文案且无版本字段，本次无需提交市场 PR。
- npm 发布时自动将 `bin.dsh-side-chat-prune` 规范化为 `./tools/prune-sidechats.cjs`；
  registry 安装结果的 `bin` 指向该脚本且文件存在。
