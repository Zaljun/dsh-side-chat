# S5 存储专项 — 已关闭侧聊的登记与离线清理（v4）

> 2026-12-10。v1 的 lean 方案不通过；v2/v3 的“登记 + 清理”方向经两轮 Major 修订；
> v4 设计复审 PASS、测试方案复审 PASS、实现完成；smoke + 双宿主 e2e 通过。
> 证据：`tests/RESULTS-S5-STORAGE.md`、`REVIEW-S5-STORAGE.md`。
> **后续：** 正常 UX 已升级为 [`S5-ARCHIVE.md`](S5-ARCHIVE.md)（关闭即增量归档、下一次启动自动回收、
> 归档可搜索）；本文件的 CLI 保留为手动逃生通道，不再要求用户正常使用 CLI。

### 修订记录（v3 → v4）

- 单一写者串行队列 + 最新快照；`--mark-closed` 与 apply 同运行 gate。
- restore 限定 sessions/projcache 两根 + realpath/符号链接 + `header.id`。
- 删除顺序与半删语义；`--force` 语义与 `--process-name` 辅助。
- 补并发/越界/半删/live marker 测试。

## 0. 问题、约束与结论

实测（桌面 profile）：隐藏侧聊 86 条 / 120.03 MB，约 95.7% 是父会话种子；保存分支 26 条 /
47.32 MB。DSH v4 要求继承前缀物理存在；0.2.2/0.2.3 没有 seedRef 或 session delete/truncate。
因此**不在运行时做种子去重或删除**，只做：

1. 插件自有、持久的“已关闭侧聊”登记；
2. 用户显式运行、带完整备份、DSH 确认停止的离线清理工具。

### v4 评审处置

复核 PASS（2026-12-10）。实现前需按非阻断项校正：usage 补 `--port`/`--process-name`/
`--force-backup`/`--yes`；“逐条确认”定义交互与 `--yes`；Windows 目录 fsync 仅 best-effort；
旧 projcache 命名兼容 `<uuid>.json`；README 把 `--process-name` 写为推荐步骤。

## 1. 目标与非目标

### 目标

- close（所有进入 Closed 的路径）后持久登记；重启后 Closed/savedAs 仍成立。
- 工具列出已登记 closed 侧聊、大小、父会话、savedAs；默认 dry-run。
- `--apply` 前：确认无运行中的 DSH、完整备份并校验、逐条确认。
- 只删已登记 closed 的隐藏侧聊；保存分支、父会话、附件、普通会话永不入选。
- 备份可 restore（文件级、原路径、哈希校验）。
- 不改种子、不改保存、不改会话格式。

### 非目标

- 不做 lean/精简继承；不改变完整继承契约。
- 不自动删；不在运行时删宿主文件。
- 不治理 projection cache/附件的宿主侧总量。

## 2. 设计 A：持久关闭登记

### 2.1 位置与格式

`<DSH_HOME>/side-discussion/state.json`：

```json
{
  "version": 1,
  "updatedAt": "2026-12-10T04:00:00.000Z",
  "children": {
    "session-...": {
      "parentSessionId": "session-...",
      "state": "closed",
      "closedAt": "2026-12-10T03:00:00.000Z",
      "savedAs": "session-..."
    }
  }
}
```

- 仅登记本插件创建的 child；`state` 为 `open` 或 `closed`。
- **单一写者**：插件内存里保留完整 map，所有变更先改 map，再进入一个串行写队列；
  每次写都取**最新快照**，不是调用时的旧快照。写队列一次只做一个 tmp/fsync/rename；
  失败重试一次并告警；不并发 rename。
- `--mark-closed` 是外部写者，但只在 DSH 停止时允许（与 apply 同 gate），
  不会和运行中的插件写队列交叉；插件启动重新读文件。
- 原子写：同目录 tmp → fsync → rename；失败 warn，不阻塞生命周期。
- 启动加载：`closed` 行**回灌** `lifecycle=closed` 与 `savedAs`，不是只给 status 展示。
- `open` 行用于诊断；不覆盖已 closed 的行（重新创建同一 id 不可能）。

### 2.2 所有 Closed 路径统一登记

`markClosed(childId)` 是唯一 Closed 入口，负责：

- 设置 lifecycle closed；
- 写 `state.json`（state/closedAt/parent/savedAs）；
- 计数 onClosed。

调用方包括：

- `/close` 的 stop+dispose 成功；
- 保存成功后的源侧聊关闭；
- 父会话归档/结束；
- handoff-finished 触发的关闭；
- sweep 重试最终成功。

`markClosed` 接受 `{reason, savedAs}`，登记行记录原因，便于工具审计。
它先同步更新内存 map，再把「最新快照」排进串行写队列；并发 close 只产生有序的多次写，
不会让旧快照覆盖新登记。

### 2.3 启动与边界

- 启动加载 closed 行后，`status` 返回 closed；`prompt`/`handoff` 拒绝；
- `save` 有 savedAs 时幂等返回分支，没有 savedAs 才 409；
- 冷恢复（`ensureChildAgent`）遇到 closed 直接拒绝；
- `--mark-closed` 写入的就是终态；工具与运行态共用一个来源。

## 3. 设计 B：离线清理工具

### 3.1 命令表面

```
dsh-side-chat-prune [--home <DSH_HOME>] [--dry-run|--apply]
  [--older-than <days>] [--ids <id,id>] [--include-saved-source]
  [--backup-dir <dir>] [--force] [--force-backup] [--yes]
  [--port <port>] [--no-port-probe] [--process-name <name>]
  [--restore <dir>] [--force-restore]
  [--import] [--mark-closed <id,id>] [--mark-closed-all]
```

- 默认 dry-run；只读 state.json + 文件 stat。
- `--apply` 必须同时满足：
  1. 显式 `--apply`；
  2. 运行检测通过（见 3.2）；
  3. 选中项在 state.json 中 `state=closed`；
  4. 备份临时目录写满、fsync、哈希校验、rename 成功；
  5. 交互确认（每条）或显式 `--yes`。smoke 使用 `--yes`。
- `--import`：扫描未登记侧聊，只打印候选；不写。
- `--mark-closed`：把指定 id 写成 closed（用户显式确认）；与 `--apply` 使用**同一运行检测 gate**
  （DSH 停止、live marker 硬拒、--force 语义相同），写前校验 header/descriptor/parent；
  写后插件启动会把它当 Closed。之后可被 `--apply` 选中。
- `--import` 只读扫描并打印，**绝不写 state.json**；`--mark-closed` 才写。
  `--mark-closed-all` 在 DSH 停止时把所有未登记的 sidechat 一次登记为 closed
  （用于清理旧数据；同样需要运行 gate 和 `--force`）。
- state.json 损坏/版本不符：插件加载时 warn 并按空状态运行（不删任何东西）；
  工具遇损坏/版本不符时拒绝 apply/restore，只允许 `--import` 只读报告。
- `--restore`：按 manifest 恢复；目标已存在则拒绝，除非 `--force-restore`。

### 3.2 运行检测（硬拒）

插件 `apply` 时写运行标记：

`<DSH_HOME>/side-discussion/runtime/<pid>-<hostname>.json`
`{pid, hostname, startedAt, port?}`；卸载时删除自己的标记。

工具在 `--apply` 前：

1. 扫描 runtime 目录；
2. 同 hostname 且进程存活（`process.kill(pid,0)`）→ **拒绝，`--force` 也不覆盖**；
3. 只有陈旧标记（进程已死）或没有标记 → 继续；
4. 端口探测：默认只探测 8178；`--port` 可指定一个**只探测该端口**的替代值（可重复），
   用于异端口/测试；`--no-port-probe` 仅 TEST 使用。任何被探测端口有响应 → 拒绝；
5. 若没有标记且端口全部连接被拒绝 → 仍要求 `--force`（无法证明，只能显式确认）；
6. 陈旧标记也要 `--force`；
7. 删除自己的临时文件后退出。

端口探测只作辅助，不能单独证明；运行标记是主判据。
`--force` 的语义必须写进 README：**用户声明 DSH 已停止，工具无法自证**；它不能覆盖 live marker。
可选 `--process-name <name>` 在 Windows/POSIX 上做一次进程名辅助探测；匹配到即拒绝，不依赖端口。

### 3.3 备份（先写后删）

默认 `--backup-dir <DSH_HOME>/side-discussion/archive/<UTC timestamp>`。

每条 child：

1. 在备份目录创建 `.tmp-<uuid>/`；
2. 复制 `session.v4.jsonl.zstd` 到 `session.v4.jsonl.zstd`；
3. 复制 projcache（若存在）到 `projection.json`；
4. 写 `entry.json`（state 行 + header + 原相对路径 + sha256 + 字节数 + 时间）；
5. 写 `manifest.json`：`{childId, files:[{relative, sourceRelative, sha256, bytes}], entry}`；
6. fsync 文件；目录 fsync 仅 POSIX best-effort（Windows 不支持目录 fsync，不视为失败）；
   重读校验 sha256/字节数；
7. `rename(.tmp-<uuid>, <childId>)`；目标已存在且非空 → 拒绝，除非 `--force-backup`。

只有以上全部成功，才进入删除；删除前再次 stat/hash 原文件。

### 3.4 删除

- `<DSH_HOME>/sessions/**/<childId>/`（只删该目录；先 `lstat` 拒绝符号链接/junction，
  确认 realpath 在 sessions 根内）；
- `<DSH_HOME>/storages/session_projcache/sessions/<childId>.json`（同时兼容裸
  `<uuid>.json` 旧命名；两种都存在则都备份/删除）；
- 不删父会话、保存分支、attachments、workspace 文件；
- **删除顺序**：先删 projcache（派生数据，可重建），再删 session 目录。
  projcache 删除失败 → 不动 session，状态行保留；session 删除失败 → 状态行保留，projcache
  可由宿主重建；两种失败都报告并非零退出。不承诺跨路径原子，但不会留下“数据删一半”的会话。
- 删除成功后从 state.json 移除该行（备份保留）。

### 3.5 恢复

`--restore <backupDir>`：

1. 运行检测同 3.2；
2. 读 manifest，校验所有文件 sha256/字节数；
3. `sourceRelative` 只允许落在两个根内：`sessions/**` 与
   `storages/session_projcache/sessions/**`；解析时用 realpath 校验仍在根内，拒绝符号链接/junction；
4. 恢复的 session 日志必须能解析出 `header.id === childId`，否则拒绝；
5. 按 `sourceRelative` 恢复到原路径；session 的 child 目录可重建（限定在 sessions 根内），
   其他父目录必须已存在；
6. 目标已存在 → 拒绝，除非 `--force-restore`；
7. 恢复后把 entry 写回 state.json（closed）；
8. 提示重启 DSH 让 session list/projcache 重建。

### 3.6 候选与校验

- 必须 `state=closed`；savedAs 存在默认跳过，`--include-saved-source` 才删源。
- 解析 header + descriptor：`origin:subagent`、provider `side-discussion`；不匹配跳过。
- child id 必须匹配 `^session-[0-9a-f-]{36}$`；state key 同规则。
- `--older-than` 按 closedAt。
- `--ids` 与 state 交集；未知 id 报告但不删。

## 4. 发布形态

- 工具为 CommonJS：`tools/prune-sidechats.cjs`，带 shebang。
- `package.json`：
  - `files` 加入 `tools/prune-sidechats.cjs`；
  - `bin: { "dsh-side-chat-prune": "./tools/prune-sidechats.cjs" }`；
  - README 增加安装/运行/备份/恢复说明。
- 桌面用户没有系统 node 时，README 给出用 DSH 自带 Node 的路径说明；不在本轮做 GUI 入口。
- `--home` 优先；否则 `DSH_HOME`；否则 `~/.dsh`。与插件 `ctx.dshHomePath` 一致。

## 5. 改动清单

| 文件 | 改动 |
|---|---|
| `index.js` | 读写 `state.json`；runtime marker；`markClosed` 统一登记；启动回灌 lifecycle/savedAs；status/ensure/prompt/save 消费 |
| `tools/prune-sidechats.cjs` | 清理/导入/恢复工具 |
| `tools/smoke-storage.cjs` | 登记/运行检测/dry-run/备份/apply/restore/保护 |
| `package.json` | `files` + `bin` |
| `README.md` | 清理/恢复文档 |
| `design/2.6/S5.md` | §1/§8 边界改为“运行时不做，显式离线工具可做” |

## 6. 测试方案

环境：每个用例用临时 `--home` 目录（最小 `sessions/`、`storages/session_projcache/`、
`side-discussion/` 布局）；CLI 作为子进程执行，退出码/文件/备份 manifest 可断言。
不依赖真实桌面数据。运行 gate 注入：测试用 `--port 65500`（只探测该端口）或
`--no-port-probe`（TEST）保证不被本机 8178 挡住；故障注入用 `PRUNE_FAULT=rename|copy|unlink|tamper`
与插件的 `flushState()` 测试钩子。`tamper` 在备份完成后、删除前改写源日志，用于 TOCTOU。

| # | 场景 | 注入/观察 | 期望 | 层 |
|---|---|---|---|---|
| ST1 | close 登记 | fake close；读 state | closed/parent/closedAt/reason/version/updatedAt | smoke |
| ST2 | save 登记 | save 成功；读 state | closed/savedAs | smoke |
| ST3 | 父归档/sweep 关闭 | 对应 fake 路径 | 都走 markClosed；handoff 不触发关闭 | smoke |
| ST4 | 并发 close | 同时 5 个 close；`flushState()` | 串行写，全部行保留，无旧快照覆盖 | smoke |
| ST5 | 启动回灌 | 预置 closed+savedAs；apply | lifecycle=closed；prompt 409；save 幂等 | smoke |
| ST6 | 原子写失败 | state 路径为目录/rename 抛错 | 生命周期不阻塞；warn 一次 | smoke |
| ST7 | 插件 marker 生命周期 | apply 插件；卸载 disposer | 写出 `runtime/<pid>-<host>.json`；卸载删除 | smoke |
| ST8 | live marker 硬拒 | 当前 pid marker；`--apply --force` | 拒绝，文件不变 | CLI |
| ST9 | stale/no marker + gate | 死 pid/删除 marker；`--port 65500` | 只有 `--force` 才允许；端口有响应拒绝 | CLI |
| ST10 | dry-run | 比对 mtime/哈希 | 不改任何文件；输出候选/大小 | CLI |
| ST11 | 备份完整性 | apply 后读 manifest | 每文件 sha256/字节数正确；tmp 已 rename | CLI |
| ST12 | 备份失败不删 | `PRUNE_FAULT=copy`/目标已存在 | 原文件、state 行保留；非零退出 | CLI |
| ST13 | 删除顺序 | 让 session 删除失败 | 先删 projcache，state 保留，可重跑 | CLI |
| ST14 | 半删/故障 | projcache 为目录/句柄锁；`PRUNE_FAULT=unlink` | 前者 session+state 保留；后者 state 保留、projcache 可重建 | CLI |
| ST15 | saved 源保护 | state 有 savedAs | 默认跳过；`--include-saved-source` 才删源；分支文件不动 | CLI |
| ST16 | restore | 备份后删，`--restore` | 原路径恢复；哈希匹配；state 行回来；restore 同样过 gate | CLI |
| ST17 | restore 安全 | 根外/符号链接/header.id 不符/哈希不符/目标已存在 | 拒绝且不写；`--force-restore` 才覆盖目标 | CLI |
| ST18 | 路径安全 | ids 非法、child 为 junction/symlink、越界 realpath | 拒绝 | CLI |
| ST19 | import/mark-closed | 未登记日志；running/停止；非法 parent/descriptor；--mark-closed-all | import 不写；mark-closed 运行拒绝、校验后写；`--mark-closed-all` 只登记未登记 sidechat | CLI |
| ST20 | projcache 旧命名 | `<uuid>.json` 与 `session-<id>.json` 都在 | 都备份/删除；不误删其他 | CLI |
| ST21 | 候选与保护 | state=open、origin 非 subagent、provider 不符、key 非法；父/保存分支/附件/普通会话 | 不入选；apply 后这些文件哈希不变 | CLI |
| ST22 | 选择器 | `--older-than`、`--ids`、未知 id | 交集正确；未知 id 报告不删 | CLI |
| ST23 | home/state 边界 | `--home`>DSH_HOME>~/.dsh；state 损坏/版本不符 | 优先级正确；插件空状态运行；工具拒绝 apply，只能 import 报告 | CLI/smoke |
| ST24 | 回归隔离 | 每条 smoke 用独立 temp `ctx.dshHomePath`/`--home`；跑五个 S5 smoke + storage smoke | 不写真实 `~/.dsh`：断言真实 `~/.dsh/side-discussion/state.json` 不存在或 mtime 未变；现有全绿 | smoke |
| ST25 | 双宿主布局 | 0.2.2/0.2.3 temp fixture；清理后启动宿主 | 无错误；保存分支仍在；侧聊列表不显示已删 | e2e/L2 |
| ST26 | 发布形态 | package.json files/bin/README | 工具在包内；命令可执行；`--force` 语义/`--process-name` 推荐 | 静态 |
| ST27 | TOCTOU | `PRUNE_FAULT=tamper`：备份后、删除前改写源 | 重新 hash 失败即停；非零退出；session/projcache/state 全保留；备份仍是旧哈希 | CLI |
| ST28 | 真实桌面收益 | 在真实 profile 上 dry-run/apply | 记录前后磁盘；人工确认 | L2/manual |
| ST29 | 登记→清理端到端 | 同一 temp home：fake close 写 state；CLI `--home` 同目录 dry-run → `--apply --yes --force --port 65500`；插件重启 | dry-run 列出 child/parent/savedAs/大小；apply 删除、state 行移除、备份完整；重启加载空状态 | smoke/CLI |

不可自动断言/人工：真实桌面数据的清理收益；`--process-name` 在不同 Windows 安装路径下的匹配；
清理后 GUI 列表重建体验（以 L2 记录）。

## 7. 风险与回滚

| 风险 | 缓解 |
|---|---|
| 误删运行中侧聊 | live marker 硬拒；端口辅助；只选 closed；逐条确认；备份 |
| 备份不完整 | tmp+fsync+hash+rename；删除前再校验；失败不删 |
| 宿主索引幽灵 | 只删 session 目录+projcache；重启重建；备份可 restore |
| state 与真实不一致 | 单一 markClosed 入口；启动回灌；工具校验 header/descriptor |
| 用户想找回 | 关闭是终态；备份/restore；文档写明 |
| 旧侧聊未登记 | --import 只列；--mark-closed 显式登记 |

回滚：工具默认 dry-run；备份/restore；不自动执行；state.json 可删后重新 import。

## 8. 后续可替换

- 宿主 seedRef：新侧聊只存增量。
- 宿主 delete/truncate：用正式 API 替换文件级清理。
- projection cache/附件的宿主维护。
