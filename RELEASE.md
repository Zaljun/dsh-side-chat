# SideChat 发布清单（@j3s5i3/dsh-side-chat）

**中文** · [English](https://github.com/Zaljun/dsh-side-chat/blob/main/RELEASE.en.md)

状态（2026-12-28）：**2.7.2 已发布**。`package.json` 为
`@j3s5i3/dsh-side-chat@2.7.2`，`engines.dsh` 保持
`">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`，已覆盖 `0.4.0-rc.1`，
并保持对 `0.4.0-alpha.1`、`0.4.0-alpha.2`、`0.3.x` 与 `0.2.2` 的兼容，且
`localStorage['dsh.side-discussion.v1.children']`
结构不变。

## 2.7.2 发布门禁（2026-12-28）

| 检查 | 结果 |
|---|---|
| `node --check index.js client.js tools/prune-sidechats.cjs` | 通过 |
| 8 个 smoke 套件（含新增的 `0.4.0-alpha.2` 停止/删除事件、`reserveDeletion`、`QuoteSummary`/围栏安全截断、`/status` 与 `team_task_*` 隔离用例） | 全绿 |
| `node tools/release-check.cjs` / `check-public-docs.cjs` | OK（20 files, 2.7.2）/ OK（14/14） |
| `npm pack` | `j3s5i3-dsh-side-chat-2.7.2.tgz`（21 文件，2,189,042 B，解包 2,820,224 B；shasum `f80bcd13…`） |
| DSH `0.4.0-rc.1` 真机 GUI `sidechat.e2e`（44 checks，隔离 profile，link 当前工作树） | **44/44** |
| DSH `0.4.0-rc.1` 从 tarball 在全新隔离 profile 安装后复跑 `sidechat.e2e` | **44/44**（安装版本 2.7.2，`engines.dsh` 未变） |
| DSH `0.4.0-rc.1` 功能探针 | 模型选择 10/10、下一回合实际路由 7/7、冷恢复 4/4、只读/可编辑 7/7、界面审计 11/11 |
| DSH `0.4.0-rc.1` 专项回归 | `/status` + `QuoteSummary`/草稿/刷新/发送 + 围栏/数学块安全截断 17/17；运行中侧聊停止释放 9/9（38ms）；启动持久化回收 7/7 + 7/7；永久删除与 `workspace/session-deleted` 清理 8/8 |
| 记录 | [tests/RESULTS-2.7.2.md](tests/RESULTS-2.7.2.md) |

2.7.2 的上一轮验证（2026-12-26）在 DSH `0.4.0-alpha.2` 上同样通过 44 项 GUI 主套件、
39 项功能探针及各专项回归，证据保留在 `.tmp/dual/0402` 与同一份结果记录中。

上一版候选（2026-12-24）：2.7.1 已在 `0.4.0-alpha.1`、`0.3.0-rc.4`、`0.3.0-rc.2` 与
`0.2.2-rc.2` 上完成 GUI 44/44 与功能探针验证，详细证据见 [tests/RESULTS-2.7.1.md](tests/RESULTS-2.7.1.md)。

**已发布（2026-12-28）**：

- Git：提交 `02f0b8b589d1b77581d827cdebc8542c681fc2f1`；annotated tag `v2.7.2`；
  `main` 与 tag 已推送至 `origin`。
- npm：`@j3s5i3/dsh-side-chat@2.7.2` 已公开，`dist-tags.latest = 2.7.2`；`gitHead = 02f0b8b…`，
  `dist.shasum = f80bcd13…`，`dist.integrity = sha512-pDMIu5InK4pp+…LMl1CwjZ3fQHg==`。
  从 registry 重新拉取的 tarball 为 21 文件、2,189,042 B，SHA-256
  `19C60D771B06BF79454A1543E6ECAEEECB099343ED4A0B904F5EC9038857B75B` 与本地已测包一致；
  临时目录安装确认版本 2.7.2、入口文件齐全。
- GitHub Release：[v2.7.2](https://github.com/Zaljun/dsh-side-chat/releases/tag/v2.7.2) 已创建并设为
  Latest，附件 `j3s5i3-dsh-side-chat-2.7.2.tgz` 已上传，下载后的 SHA-256 与本地一致。
- 市场：既有条目 [#22829](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22829) 已合并，
  条目描述为通用文案且无版本字段，本轮无需修改。
- npm 发布时将 `bin.dsh-side-chat-prune` 规范化为 `./tools/prune-sidechats.cjs`；
  registry 安装后的 `bin` 与脚本均正常。

## 2.7.1 发布门禁（2026-12-24）

| 检查 | 结果 |
|---|---|
| DSH 0.4.0-alpha.1 `sidechat.e2e`（link 与 tarball） | 各 **44/44** |
| DSH 0.4.0-alpha.1 功能探针 | 模型选择 10/10、下一回合 7/7、冷恢复 4/4、只读/可编辑 7/7、显示审计 11/11 |
| DSH 0.3.0-rc.4 / 0.3.0-rc.2 / 0.2.2-rc.2 `sidechat.e2e` | 各 **44/44** |
| 8 个 smoke | 全绿（`smoke-client` 新增 11 条 ChatSnapshot 断言） |
| `node tools/release-check.cjs` / `check-public-docs.cjs` | OK（20 files, 2.7.1）/ OK（14/14） |
| `npm pack` | `j3s5i3-dsh-side-chat-2.7.1.tgz`（21 文件，2,180,524 B）；干净 0.4 profile 安装后 44/44 |
| 记录 | [tests/RESULTS-2.7.1.md](tests/RESULTS-2.7.1.md) |

**发布步骤（尚未执行）**：提交并打 tag `v2.7.1` → `npm publish --access public` →
GitHub Release → 市场条目描述按需更新。本轮未发布 npm、tag 或 Release。

上一版状态：2026-12-14，**2.7.0 已发布**：npm `@j3s5i3/dsh-side-chat@2.7.0`（`latest`，
`engines.dsh` 双区间，与本地 tarball 的 `dist.integrity` 一致）；GitHub tag `v2.7.0` = `39945ed`，
Release [v2.7.0](https://github.com/Zaljun/dsh-side-chat/releases/tag/v2.7.0) 已创建并附
`j3s5i3-dsh-side-chat-2.7.0.tgz`（2,178,579 B）；市场 PR
[#22829](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22829) 已提交待合并。
上一版 2.6.0 于 2026-12-11 发布。2.6.0 门禁已全部通过：
7 个 smoke、双宿主 GUI e2e 各 44/44、注入场景各 11/11、手工 24 条场景无问题、
公开文档门禁 14/14、`npm pack` 21 文件（files 清单 20 + 自动带入 README.zh；含四张流程图与两张详情页功能图）。

## 2.7.0 发布门禁（2026-12-13 门禁，2026-12-14 发布）

双兼容版：一份包同时支持 DSH **0.2.2 线**（`>=0.2.2-rc.2`，`<0.3.0`）与 **0.3.x**；
`engines.dsh` 为 `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1"`。
（`0.2.3-alpha.x` 只有在宿主门禁按 `includePrerelease` 判定时才落进 `<0.3.0-0`；
DSH 实际如此，且 0.2.3-alpha.4 已在本机实测通过。）

| 检查 | 结果 |
|---|---|
| 版本门禁 | 0.2.2-rc.2 / 0.2.2-rc.5 / 0.2.3-alpha.4 用各自缓存宿主启动成功（stderr 为空）；0.3.0-rc.1 `plugin_manager` 报 `include:side-discussion` `fiberPhase=active` |
| smoke（routes / client / save / models / handoff-queue / archive / resources） | 全绿；`smoke-storage` 的 CLI 子进程用例受沙箱限制未跑完 |
| `sidechat.e2e` 0.2.2-rc.2 | **44/44**（`.tmp/dual-e2e-rc2/`） |
| `sidechat.e2e` 0.2.2-rc.5 | **44/44**（`.tmp/dual-e2e-rc5b/`） |
| `sidechat.e2e` 0.2.3-alpha.4 | **44/44**（`.tmp/dual-e2e-a4/`） |
| `sidechat.e2e` 0.3.0-rc.1 | **44/44**（`.tmp/dual-e2e-030/`） |
| 功能面探针 | 0.2.2-rc.5：模型选择 10/10、生效 7/7、冷恢复 4/4、只读+可编辑 7/7、显示审计 11/11；0.2.3-alpha.4 与 0.3.0-rc.1：模型选择各 10/10 |
| `node tools/check-public-docs.cjs` | PUBLIC DOCS OK（14/14） |
| `node tools/release-check.cjs` | RELEASE CHECK OK（files 清单 20，2.7.0） |
| 记录 | [tests/RESULTS-2.7.0.md](tests/RESULTS-2.7.0.md) |

行为差异：0.2.x 的种子包含进行中的回合（冻结为 `interrupted`）；0.3 起宿主按 `turn/end`
切前缀，只继承**已完成回合**。保存为顶层会话的路径两代一致。

**过渡计划**：2.7.x 线（含 2.7.1 修补版）是最后一个支持 0.2.x 的版本。发布 2.8.0（0.3-only）时：

1. `latest` 移到 2.8.0；
2. 执行 `npm dist-tag add @j3s5i3/dsh-side-chat@2.7.0 legacy`；
3. README/市场描述保留「0.2.x 请装 2.7.x」；
4. 2.8.0 可删：provider 的 `prepareContinuable()`、`modelCatalog` 回退、0.2 文案与 0.2 e2e 矩阵；
   **保留** `buildSeed`/`openTurnClosers`（保存路径）与插件自建子级的 Agent 通道。

**发布步骤**（分支合入 `main` 之后执行）：

1. `git tag -a v2.7.0 -m "Side chat 2.7.0"`，随 `main` 一起 `git push origin main --tags`；
2. `npm publish --access public`（`latest`；本机 `npm publish --dry-run` 已通过，记录 `latest`+public、21 文件）；
3. `gh release create v2.7.0 --title "Side chat 2.7.0 — 过渡版" --notes-file market/GITHUB-RELEASE-2.7.0.md`；
4. 市场：按 `market/PR-BODY-2.7.0.md` 提交（只改 `data/plugins/Zaljun__dsh-side-chat.yml` 的描述两行）；
5. 2.8.0 发布时执行上面的过渡计划（`latest` 迁移 + `legacy` tag）。

**物料清单**（已就绪）：

| 物料 | 位置 | 状态 |
|---|---|---|
| npm 包 | `npm pack` → `j3s5i3-dsh-side-chat-2.7.0.tgz`（21 个文件；2,178,579 B，解包 2,791,367 B；shasum `13f67d3a…`） | `npm publish --dry-run` 通过；干净目录安装为 2.7.0，`engines`、入口文件、`bin` 与仓库哈希一致 |
| GitHub Release 正文 | [market/GITHUB-RELEASE-2.7.0.md](market/GITHUB-RELEASE-2.7.0.md)（中英） | 待发布时粘贴 |
| 市场 PR | [market/PR-BODY-2.7.0.md](market/PR-BODY-2.7.0.md) + [market/Zaljun__dsh-side-chat.yml](market/Zaljun__dsh-side-chat.yml) | 待提交（只改描述两行） |
| 版本元数据 | `package.json`（2.7.0 / 双区间 `engines` / `files` 清单） | 已对齐 |
| 文档 | README / CHANGELOG / DESIGN / RELEASE / `tests/RESULTS-2.7.0.md` | 已对齐 |
| 图片资产 | `screenshots.json` 6 张 + `icon.svg` + 4 张流程图 + 2 张预览 SVG | 文件均在 |

**已发布（2026-12-14）**：npm `2.7.0`（`latest`）、tag `v2.7.0`、GitHub Release（含 tarball 资产）、
市场 PR #22829 均已就位；分支 `compat/2.7.0-dsh-0.3` 已 fast-forward 合入 `main` 并推送。

## 发布参数

- npm：`@j3s5i3/dsh-side-chat`（裸名 `dsh-side-chat` 已被其他项目占用，不能用）
- GitHub：`Zaljun/dsh-side-chat`（public，已推送 `main` 与 `v2.7.2`）
- 协议：MIT，署名 Zaljun
- 版本：**2.7.2**（已发布；package.json / README / DESIGN / CHANGELOG / RELEASE 已对齐；npm `latest = 2.7.2`）
- 界面标题保持「侧边对话 / Side chat」
- 市场条目：`data/plugins/Zaljun__dsh-side-chat.yml`，name `Zaljun/dsh-side-chat`，category `session`

## 2.6.0 发布门禁（2026-12-11）

| 检查 | 结果 |
|---|---|
| `node --check index.js/client.js/tools/*.cjs` | 通过 |
| 7 个 smoke（client / save / routes / handoff-queue / resources / storage / archive） | 全绿 |
| 双宿主 `sidechat.e2e`（0.2.2-rc.5 / 0.2.3-alpha.4） | 各 44/44 |
| `handoff-injection.e2e`（SC-01 / SC-11 / SC-14） | 各 11/11 |
| 手工 `SCENARIOS-HANDOFF` 24 条 | 用户执行，无问题 |
| `node tools/check-public-docs.cjs` | 14/14，PUBLIC DOCS OK |
| `node tools/release-check.cjs` | RELEASE CHECK OK（files 清单 20，2.6.0） |
| `npm pack --dry-run` | 21 文件（20 + README.zh；含 docs/diagrams 与 preview*.svg），无内部文档/设计/测试 |
| tarball 双宿主隔离复测（新 `DSH_HOME`，端口 9765/9766） | `sidechat.e2e` 各 44/44、`handoff-injection` 各 11/11、边界探针各 22/22 |

**已执行**（2026-12-11）：`feat/2.6.0` 已 fast-forward 合入 `main`，tag `v2.6.0` 与 `main` 一起推送；
raw 校验通过（均返回 200）：`docs/assets/icon-180.png`、根 `screenshots.json`（方案 A 6 张）、
`docs/assets/market/00-storyboard-zh.png`、`docs/preview.svg`。`npm publish` 已完成并审批，
`dist-tags.latest = 2.6.0`，发布 tarball 的 `gitHead` 为 `7c69e33`。

**市场 PR**：已提交 [awesome-dsh-plugin#22427](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22427)（更新既有条目的描述与图标，+3/−2，仅 1 个文件），等待维护者合并。**GitHub Release**：已创建 [v2.6.0](https://github.com/Zaljun/dsh-side-chat/releases/tag/v2.6.0)，附 npm tarball 资产。

## 已完成（本地）

- [x] 1 元数据：`package.json` 加 `license`/`author`/`repository`/`homepage`/`bugs`/`keywords`/`publishConfig.access`；顶层 `engines.dsh: ">=0.2.2-rc.2 <0.3.0-0"`；删除 `private`；`dsh.bundle`/`dsh.client`/`files` 保留。
- [x] 2 改名：`cordis.patch.yml:3`、`client.js:19` 与 `:30`；`KIND`、`STORAGE_KEY`、`HANDOFF_SOURCE_KIND='plugin:dsh-side-discussion'` 保持原值以保住已有数据与 handoff 归属。
- [x] LICENSE：MIT，Copyright (c) 2026 Zaljun。
- [x] 3 文档：README 增加 Install/License 段；CHANGELOG 顶部加「公开发布」；`DESIGN.md:5` 的源机器路径换成仓库地址。
- [x] 4 2.3.3 修复：`save` 在 live child 与内存镜像都缺失时，用 `sessionPersistence.open(childId, 'read')` 读取持久日志（`index.js` 的 `readStoredChild`）；CHANGELOG/DESIGN/README 已更新。
- [x] 5 测试基线（2026-12-07，2.5.2）：
  - `node --check` 全绿（index.js / client.js / tools/*.cjs）；
  - `node tools/smoke-client.cjs` → `SMOKE OK (activation)`（80 项，含草稿 / 引用编辑器 / chip 原子性断言）；
  - `node tools/smoke-save.cjs` → `SMOKE OK (save fallback)`（37 项，含 F4 空线程用例）；
  - `node tools/smoke-routes.cjs` → `SMOKE OK (route boundary)`（56 项，含 9 项根 guard 白名单与 14 项归属断言）；
  - `node tools/smoke-handoff-queue.cjs` → `SMOKE OK (handoff queue)`（62 项，2.5.2 排队 handoff / 在途 continue）；
  - `node tools/release-check.cjs` → `RELEASE CHECK OK`（15 files, 2.5.2）；
  - `npm pack` → 15 个文件，tarball 94.2 kB / unpacked 311.9 kB；解包后 `node --check` 与 ESM import 通过。
- [x] 6 profile 重装：依赖与 bundles 已切到 `@j3s5i3/dsh-side-chat`；旧 `@local` junction 已清理；`POST /side-discussion/api/nope` → 403。
- [x] 本地提交 `8c80a8c`，tag `v2.3.2`，remote `origin` 已配置（2.3.2 历史）。
- [x] 市场条目草稿：`market/Zaljun__dsh-side-chat.yml`。
- [x] 2.3.4 本地提交 `9eecfcc`（含 `tests/`、`tools/smoke-routes.cjs`、`tools/release-check.cjs`、白名单/拖拽/控件统一/暗色字色四项）。
- [x] 2.3.5 composer 草稿：`client.js` 草稿存储/防抖/LRU/配额兜底 + 附件内存 stash；文档与 `tests/RESULTS-2.3.5.md` 已同步；`node --check`、三个 smoke、release-check 全绿。
- [x] 2.3.5 本地提交 `92e1e8e`（文档 `4758f5c`、L6 记录 `9920627`）。
- [x] 本地 tag `v2.3.5`（2026-12-06，L6 通过后打；推送待 GCM 登录）。
- [x] 2.4.0 框选引用：`client.js` 增加 `inputActions.insertQuote` 的 per-session
  临时接管，选区转 `> ` 引用块插入草稿；文档与 `tests/RESULTS-2.4.0.md` 已同步；
  `node --check`、三个 smoke、release-check 全绿。
- [x] 2.4.1 引用卡片：`insertQuote` 接管改为写入输入区顶部的引用卡片
  （`MAX_QUOTES=8`、`MAX_QUOTE_CHARS=8000`、内存 stash、`×` 删除），发送时
  序列化为 `> ` 块；README/DESIGN/CHANGELOG/PLAN 与 `tests/RESULTS-2.4.1.md`
  已同步；`node --check` 15 文件、smoke-client（65 项）、smoke-save（29）、
  smoke-routes（42）、release-check（15 files, 2.4.1）全绿。
- [x] 2.5.0 行内引用编辑器（方案 A）：`client.js` 改为 contenteditable，
  引用 chip 插在 caret、与正文混排，segments 草稿（v2）与旧纯文本迁移，
  宿主同构序列化；README/DESIGN/CHANGELOG/PLAN 与 `tests/RESULTS-2.5.0.md`
  已同步；`node --check` 15 文件、smoke-client（76 项）、smoke-save（29）、
  smoke-routes（42）、release-check（15 files, 2.5.0）全绿。
- [x] 2.5.1 chip 原子性修复：`contenteditable="false"` + `quoteChipOf` 选区/
  插入/Backspace 守卫；`tests/RESULTS-2.5.1.md`；smoke-client 78 项；其余门禁
  同 2.5.0；本地提交 `bd83e1c`、tag `v2.5.1`（文档 `10e98b7`）。
- [x] 2.5.1 F4 修复：空线程 Save 不再生成空顶层会话。`hasConversation` 只统计
  `session/end-seed` 之后 child 自己的消息（继承的父历史不算），否则 409
  `child-empty`；client 显示「没有可保存的历史」；smoke-save 37 项。提交
  `c852ef7`，tag `v2.5.1` 重打到该提交；2026-12-07 02:34 用户复测 PASS。
- [x] 2.5.1 B5 修复：注册 host `subagentchat` tab 的标题槽，读 `sessions.list`
  实时 session title（回退 `Side chat`），首问后标题跟随；未改 host。e2e
  `tests/e2e/sidechat.e2e.cjs` 9/9（含标题随首问更新）。提交 `1c466e9` /
  `a8da591`，tag `v2.5.1` 最终指向发布提交（含该 e2e 断言）。
- [x] 2.5.2 G2 修复：排队的 inform handoff 改为 `setImmediate` 逃出宿主
  `Session.commit()` 发布窗口后再 append，append 前复查 `agentIsRunning`（已开
  新回合则等下一个 `turn/end`）；失败有限重试（3 × 60ms），仍失败 warn + 写
  `stage:'append', ok:false` 审计；卸载后不再补写。新增
  `tools/smoke-handoff-queue.cjs`（62 项）+ 变异校验（2/2 detected）。
- [x] 2.5.2 G7 修复：Host 按 `parentSessionId + handoffId` 记录在途 continue，
  排队期间第二次继续返回 409 `already-active`（日志扫描接管、followup 抛错清理、
  10 分钟兜底）；client 把 `already-active` 当作「已继续」，卡片直接变已完成。
- [x] 2.5.2 门禁：`node --check` 全绿；smoke-client 80、smoke-save 37、
  smoke-routes 56、smoke-handoff-queue 62、release-check 31（15 files, 2.5.2）。
- [x] 2.5.2 GUI 复测（隔离实例 9604，2026-12-07 17:39–17:47）：G2 PASS（回合结束后
  30s 内主会话出现 handoff 卡片，审计 `stage:'append' ok:true`）；G7 PASS（同一
  handoffId 重放 409 `already-active`，空闲与运行中各一次）。记录见
  `tests/RESULTS-2.5.2.md`；证据 `.e2e/G2fix.png`、`.e2e/G7api.png`。
- [x] 2.5.2 J 组（升级/回退，隔离实例 9606，2026-12-07 18:05–18:25）：J1（2.3.2 → 2.5.2）
  PASS、J2（link ↔ tarball）PASS、J3（回退 2.3.2）PASS；记录见
  `tests/RESULTS-2.5.2.md` §4。
- [x] 发布前加固（2026-12-08）：路由增加会话归属校验——`prompt` / `stop` /
  `set-editable` / `select-model` / `save` / `handoff` 只接受本插件创建、且
  `parentSession` 匹配的侧边对话，否则 403 `not-a-side-chat`；`create` 拒绝从
  另一条侧边对话启动（409 `nested-side-chat`）。`smoke-routes` 增至 56 项
  （+14），`smoke-save` / `smoke-handoff-queue` 的假 child 补齐 header 与
  descriptor。
- [x] 本地 tag `v2.5.2`（2026-12-07 打于发布提交；2026-12-08 已重打到加固提交
  HEAD，推送前无需再动）。

## 发布结果（2026-12-08）

- [x] GitHub push：远端 `main` 与 `v2.5.2` 都指向 `bac83e5`（2026-12-08 已核对）。
- [x] npm 发布：`@j3s5i3/dsh-side-chat@2.5.2`，`dist-tags.latest = 2.5.2`，
  公开时间 2026-12-07T17:33:04Z；包页 15 个文件、`gitHead` 为 `bac83e5`。
- [x] 发布验证：发布后的 tarball 可下载（sha512 与本地 pack 一致，15 files）；
  `.tmp/install-check` 干净目录 `npm i @j3s5i3/dsh-side-chat@2.5.2` 成功，
  `index.js` / `client.js` 均在。

**发布流程备忘（npm staged publishing）**：2026 年起 npm 默认先把版本放进暂存区，
`npm publish` 成功只代表暂存完成，必须在 npmjs.com → **Staged Packages** 里
Approve（带 2FA）后才公开。批准前 `npm view` 返回 404、重复 `npm publish` 报
`E409 Cannot publish over previously staged version`；后台/脚本进程无法代替
这一步。首次发布后 registry 会留下一个 `0.0.0-stage` 占位版本（描述为
"Temporary package placeholder for staged publishing"），属正常产物，不影响安装。

## 2.6.0 发布结果（2026-12-11）

- [x] GitHub push：远端 tag `v2.6.0` = 发布提交 `7c69e33`（与 npm `gitHead` 一致）；`main` 已推送（含发布记录提交）。
- [x] raw 校验：icon / `screenshots.json` / 市场首图 / `docs/preview.svg` 均返回 200。
- [x] npm 发布：`@j3s5i3/dsh-side-chat@2.6.0`，`dist-tags.latest = 2.6.0`，`gitHead = 7c69e33`；
  tarball 21 文件、`shasum = cf7ce2dab5264247a84925cc03959307a8d2162d`（与本地 pack 一致）、
  `unpackedSize = 2779167`；干净目录安装后版本 / 引擎 / 入口文件与 `require` 导出正常。
- [x] 市场 PR：已提交 [#22427](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22427)（2026-12-11），等待合并。
- [x] GitHub Release `v2.6.0`：已创建（附 npm tarball 资产）。

## 待执行（市场 PR 合并）

- **市场 PR**：已提交 [#22427](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22427)（2026-12-11），等待维护者合并；维护者可能要求调整描述或图标。原流程备忘（仓库需在 2026-12-02 12:02 +08 之后才满 1 天）：
   fork `awesome-dsh-plugin/awesome-dsh-plugin`，把 `market/Zaljun__dsh-side-chat.yml`
   放到 `data/plugins/Zaljun__dsh-side-chat.yml`，在 registry 仓库跑
   `npm ci && node scripts/generate-readme.mjs` 自查，按 `pr-body.md` 模板勾选提 PR。
   一个 PR 最多 3 条；被 `held: author` 时同分支推送 + 一条评论说明。
- 图标（GitHub 托管的 180×180 PNG）与根 `screenshots.json` 已就位：方案 A，6 张中文标题栏图（1600×1000 / 1600×1160），`description.en` / `description.zh` 保留。

## 发布后

- [x] npm 验证（2026-12-08）：`dist-tags.latest === 2.5.2`、tarball 可下载（15 files）、
  干净目录安装成功；`@j3s5i3/dsh-side-chat` 现在可从 DSH 插件页安装。
- [ ] GitHub Release `v2.5.2`（可选附 tarball 资产）。
- [ ] 市场条目合并后，在插件市场搜「Side chat」确认卡片、版本与安装按钮。
- [ ] CHANGELOG 后续按 semver 维护。

## 风险与对策

- **npm scope 不是你的**：`@j3s5i3` 必须属于你的 npm 账号或组织；否则改包名（如 `@zaljun/dsh-side-chat`）后重新跑阶段 1–2。
- **改名漏改**：`cordis.patch.yml:3`、profile 依赖、client.js 两个 id 缺一不可，否则插件不加载或按钮不出现。
- **市场仓库 PR 凭证**：fork 与 PR 需要 GitHub 登录；GCM 已能推 `Zaljun/dsh-side-chat`，
  但 fork `awesome-dsh-plugin/awesome-dsh-plugin` 仍需该账号的权限（或由你手动提 PR）。
- **市场仓库年龄**：创建于 2026-12-01，2026-12-02 12:02 之后已满 1 天，当前满足门槛；gate 会自动重跑，不用重新提交。
- **描述夸大/分类不符**：维护者可能要求修改；当前描述与代码一致，分类用 `session`。
- **回退源**：`SideChat-2.3.2.zip` 与本地归档 `dist/SideChat-2.3.2/`。
