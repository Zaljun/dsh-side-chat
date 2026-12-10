# S5 存储专项 v2 — 增量归档、可检索历史、启动维护回收（v6）

> 2026-12-10。v1 的 exit 迁移被否；v2–v5 逐步收紧运行时删除、旧数据安全、启动时序、
> adopted 新鲜度、saved 源与 CLI 互操作。v6 设计复审 PASS、测试方案 PASS、实现完成；
> smoke + 双宿主 e2e 通过。证据：`tests/RESULTS-S5-ARCHIVE.md`、`REVIEW-S5-ARCHIVE.md`。

### 修订记录（v5 → v6）

- pre-web 增加 skipped-saved 删除分支（重验分支可读）。
- stale 可原子替换归档（`.prev`）；启动异步按 archiveStatus 认领 stale，不按 state。
- CLI 跳过 archive-managed 行、保留未知字段。
- meta 明确 ownSha256 为解压后 own JSONL 文本 sha；`.prev` 不进入列表/搜索。

## 0. 目标

1. **增量归档**：未保存侧聊关闭后，只写 inherited cut 后的**自有事件**；meta 含父 id/切点/
   标题/模型/时间/transcript；不复制父事件。
2. **可检索**：侧栏“侧聊归档”页；列表、关键词、只读 transcript；旧侧聊归档后也可搜。
3. **自动回收（无 CLI）**：关闭 → 归档 verified → `pendingDelete`；**下一次正常启动的
   pre-web 维护**删除宿主日志 + projcache。崩溃/强杀不影响，下次启动继续。
4. **旧数据安全迁移**：启动时未登记旧侧聊只归档为 `adopted`，**不自动删**；
   归档页显式“清理”只置 `pendingDelete`，下一次正常启动才删。
5. 保存分支/父会话/attachments 永不删除；保存源仅在分支可读时跳过归档并在启动时删源。

## 1. 非目标

- 不改宿主 v4 格式；不依赖 seedRef/delete API。
- 不在关闭瞬间删；不在运行中删宿主文件（包括 archive-delete）。
- 不自动删旧 adopted；不自动删归档。
- 不做全文索引服务/主 agent 工具。

## 2. 已核实约束

- 宿主 0.2.x 无 session delete/truncate；只能文件级处理。
- desktop 关闭窗口：10s 等待 + SIGTERM + 5s + SIGKILL；退出窗口不适合扫描 86 条/120MB。
- 插件可在 apply（web ready 前）做同步小维护；启动异步维护处理重活。
- 侧聊日志 own events 在最后一个 `session/end-seed` marker 之后。
- state.json 由插件维护；v4 旧 closed 行可能没有 `archiveStatus`。
- 侧聊关闭是终态；未登记旧侧聊仍可能被恢复，不能自动删。

## 3. 状态机

```text
open
  └─ close/save/父归档/sweep ─→ closed
       ├─ 未保存：archivePending ─→ archived(verified) ─→ pendingDelete
       │                                                   └─ 下一次正常启动 pre-web ─→ deleted
       ├─ savedAs 且分支可读：archiveSkipped ─→ pendingDelete ─→ 启动 deleted
       ├─ savedAs 分支不可读：archivePending（不删源）
       └─ 归档失败：archiveFailed（不删；启动重试）

旧未登记：
  startup 归档 ─→ adopted + state=open + archived（可恢复；不删）
  用户继续对话 / markOpen ─→ deleteRequested=false, archiveStatus=stale
  archive 页“清理” ─→ deleteRequested=true（仍需下一次启动 fresh 校验）
  下一次正常启动 pre-web：fresh 校验通过才删；不通过则重归档、下次再删

v4 旧行（closed 且无 archiveStatus）：
  load 归一为 archivePending ─→ 启动归档/重试
```

## 4. 归档格式

`<DSH_HOME>/side-discussion/archive/<childId>/`：

- `own.jsonl.zstd`：own events（marker 后）原样 JSONL，zstd 单帧。
- `transcript.txt`：user/assistant 文本 + tool 名称/摘要。
- `meta.json`：childId/parentSessionId/parentCutSeq/title/agentProvider/agentModel/cwd/
  createdAt/closedAt/archivedAt/reason/adopted/ownEventCount/**ownSha256**/
  transcriptBytes/sha256。
  `ownSha256` = 解压后的 own JSONL 文本（按行原文拼接）的 sha256，与 freshness 校验同一算法。
- `manifest.json`：files + sha256 + bytes。
- 原子写 tmp → fsync 文件 → 校验 → rename；已有归档 sha 一致则复用；不一致时：
  - 若状态是 `stale`/`deleteRequested`/closed 重新归档：把旧目录 rename 为
    `archive/<childId>.prev-<timestamp>`（保留一份旧版本）后原子替换；
  - 否则拒绝覆盖（防误写）。
- 归档不含父事件；UI 明示只能搜侧聊自有内容。

### 4.1 标题规则（归档标题 bugfix）

`meta.title` 不再取 descriptor 的初始 `Side: New thread`：

1. 优先取 own events 中**最后一个** `session/title` 的 `data.title`（宿主自动标题）；
2. 没有/是通用值时，取 descriptor.label（非通用时）；
3. 仍没有，取 own 中第一条真实 `user/message` 文本（跳过 runtime-context / system reminder），截断 80 字；
4. 都没有才用 `Side chat`。

已有归档（meta 仍是通用标题）不阻塞页面：

- `archive-list`/`archive-read`/`archive-search` 返回**显示标题 fallback**：优先从 `own.jsonl.zstd`
  重新推导；再退到 `transcript.txt` 的第一条真实 `User:`；
- 启动维护 `migrateArchiveTitles` 对通用 meta 做原子回填（meta.json + manifest.meta），
  失败只 warn，不影响归档内容/hash；
- `.prev-*` 目录不参与列表/搜索/迁移。

## 5. 关闭时归档

`markClosed` 后异步 `archiveClosedChild`：

1. 读 child 磁盘日志；找最后一个 marker；own = marker 后事件；无法确定 → 失败不删。
2. 生成 transcript；原子写归档/校验。
3. state：
   - 普通：archived + pendingDelete=true。
   - savedAs 且 `readStoredChild(savedAs)` 可读 top-level：skipped-saved + pendingDelete=true；
   - savedAs 不可读：归档 own，pendingDelete=false（保留源）。
   - 失败：failed，pendingDelete=false。
4. close/save 不等归档；启动维护兜底。

`markOpen`/冷恢复会清除 `deleteRequested`；adopted 行保持 `state=open`，不会被回灌成 closed。

## 6. 启动维护（唯一删除入口）

### 6.1 pre-web 同步小维护（apply 内、注册路由前）

只做**已确定删除且归档新鲜**的行。普通 closed 行：`state=closed`、
`pendingDelete=true`、归档 verified；**skipped-saved 行：`archiveStatus=skipped-saved`、
`pendingDelete=true`，且 `savedAs` 分支重新校验为可读 top-level**（不可读则转为归档 own、
pendingDelete=false，不删）；旧 adopted 行：`adopted=true`、`deleteRequested=true`、
`state=open`（可恢复语义）、归档 verified。两类都要求 `agents.get(childId)==undefined`。

**删除前新鲜度校验**（防止 adopted 后用户又继续对话）：

1. 读当前宿主日志，按同一 cut 规则取 own events；
2. 计算 ownEventCount + sha256；
3. 与归档 meta 的 ownEventCount/ownSha256 比较；
4. 不一致 → 不删；标记 `archiveStatus='stale'`；pre-web 先尝试同步重归档
   （旧归档保留为 `.prev-<ts>`，写新归档并校验）；若超出预算则留给启动异步维护；
   保留 `deleteRequested`；本次/下一次启动再删。
5. 一致 → 删宿主 `sessions/**/<childId>/` + projcache：
   - ENOENT 视为已删除成功；
   - 失败保留 pending，下次启动重试；
   - 成功后写 `deletedAt`、pendingDelete=false、deleteRequested=false。

- 此时插件 web 路由尚未注册；宿主 session-query 的 derived index 在首次 list 时
  reconcile 缺失的 persisted 会话。客户端启动时调用一次 `ctx.sessions.refresh()`
  以对齐可能由旧页面/旧 index 持有的列表；L2 覆盖旧页面重连。
- 同步且轻量（通常 0–几条）；失败不阻塞 apply。
- 旧 adopted 若仍被用户恢复/打开，`markOpen` 会清除 deleteRequested；pre-web 只处理
  未打开的 adopted（state=open 且无 live handle）。

### 6.2 启动异步维护（web ready 后）

- `archiveStatus=pending|failed|stale` 的行（不论 state=closed 还是 adopted open）：
  重试归档；stale 重归档时保留 `deleteRequested`，旧归档保留 `.prev-<ts>`；
  下一次启动 pre-web 再删。pre-web 超预算的 stale 由这里承接。
- v4 旧行（closed 无 archiveStatus）：归一为 pending 后归档。
- 未登记旧侧聊：归档 own → adopted+archived；**不删**。
- 逐 child 写 state；总预算 30s；超时停止，下次启动续跑；不因一个失败中止其他。
- 不删除任何宿主日志。

### 6.3 退出/崩溃

- 退出不扫描、不删除；只 flush state 写队列（轻量）。
- 崩溃/强杀：pendingArchive/pendingDelete 保留；下次正常启动继续。
- 启动维护被杀：每个 child 完成即写 state；next startup 续跑。
- 插件禁用/重载：启动维护只在 apply 时运行；无持久 exit 删除监听。

## 7. 归档页与 route

### 7.1 服务端（15 → 19）

- `archive-list`：entries（childId/title/parentId/archivedAt/ownEventCount/adopted/deleted/
  pendingDelete/deleteRequested），按 `archivedAt` 倒序、同 timestamp 按 childId 升序。
- `archive-search` `{q,limit}`：title/transcript/parentId 大小写不敏感；limit ≤50；snippet。
- `archive-read` `{childId}`：meta + transcript；不返回 own 原文。
- 三者只扫描正式 `<childId>/` 目录，显式忽略 `.prev-*` 与 `.tmp-*`。
- `archive-delete` `{childId,confirm:true}`：**只标记**：
  - 普通 closed+archived 行：`pendingDelete=true`；
  - adopted 行：`deleteRequested=true`，**保持 state=open**（仍可恢复）；
  - stale 行：允许标记；启动维护先重归档，再下一次启动删除；
  - 不删任何文件；返回 `deleteAfterRestart:true`。
  - **presence/openTabs 边界**：若 `presenceClients` 中仍有该 child（说明 tab 还开着），
    拒绝 `409 child-open`，要求先关闭侧聊；adopted 行同样适用。
  - 归档目录不存在/损坏且无法重归档 → 409；非法 id/traversal → 400/404。
- childId 严格 `session-<uuid>`；路径固定 archive/sessions 根；拒绝 symlink/traversal。
- 损坏归档跳过并 warning，不 500；auth 同现有 route。

### 7.2 客户端 archive tab

- 新 sidebar tab type `side-discussion-archive`：
  - title “侧聊归档”；guide “搜索已关闭侧聊 / 清理旧侧聊”；
  - 列表、搜索、只读 transcript、adopted 行的“清理宿主日志（下次启动）”按钮；
  - 已 pendingDelete 显示“将在下次启动清理”；
  - 父会话可打开时链接；空态/加载/错误。
- 归档页只读；无 reopen；不提供立即删除。

## 8. 旧数据迁移

- 启动异步扫描未登记 sidechat：归档 own，state `state=open, adopted=true,
  archiveStatus=archived, deleteRequested=false`；**不删**；幂等（sha 一致）。
  保持 open 是为了恢复旧 tab 时仍可继续对话。
- `markOpen`/冷恢复：清除 deleteRequested；若 archiveStatus=archived 且已有新 own 事件，
  标记 stale。
- 用户在 archive 页点清理 → `deleteRequested=true`；下一次正常启动 pre-web 做新鲜度校验，
  通过才删；不通过则重归档并保持待删。
- 已保存源未登记：归档 own（保险），adopted；分支不动。
- 父/保存分支/attachments 永不在扫描范围。
- 失败保留原日志；下次启动重试。

## 9. 性能

- 归档 own：86 条自有约 25MB 未压缩，zstd 后 5–10MB。
- 首次旧数据归档需解压 86 条完整日志（120MB 压缩/624MB 未压缩），异步、逐 child、
  30s 预算、可续跑；不阻塞 UI，不占退出窗口。
- 常规启动 pre-web 只处理 pending 删除（通常少数），轻量。
- 归档页 86 条内存扫描。

### 9.1 与既有 v4 CLI 的关系

`tools/prune-sidechats.cjs` 保留为**手动逃生通道**，不参与自动归档：

- CLI 读取/写 state 时保留未知字段（不得把新字段归一化掉）；
- CLI 的 dry-run/apply 跳过任何带 `archiveStatus`/`adopted`/`deleteRequested`/`deletedAt`
  的行，打印 `archive-managed, skipped`；不按 `state=closed` 直接删这些行；
- `--mark-closed` 遇到带归档字段的行拒绝（避免覆盖 archive 语义）；
- `--restore` 恢复时保留 entry 中未知字段；
- 自动回收以 archive 页/启动维护为准；CLI 只处理**没有**归档字段的旧 closed 行。
- 测试 J1：归档行被 CLI 跳过且字段不变；J2：CLI 操作普通行时其他归档行 round-trip 不变。

## 10. 测试方案

环境：临时 `DSH_HOME` + fake plugin ctx；host 端用临时 session 日志（真实 zstd）。
每个用例独立 home；真实 `~/.dsh/side-discussion` 不写。

测试注入：

- env：`SIDE_DISCUSSION_ARCHIVE=0`（回滚）、`SIDE_DISCUSSION_ARCHIVE_BUDGET_MS`（默认 30000）、
  `SIDE_DISCUSSION_ARCHIVE_CHILD_DELAY_MS`（测试用，默认 0）。
- `__test.flushArchive()`：等待当前异步归档/启动维护结束；
  `__test.runStartupMaintenance()`：显式跑一次；
  `__test.abortMaintenance()`：模拟维护被杀；
  `__test.archiveState(id)`、`__test.startupMaintenanceCalls`。
- fake `ctx.sessions.refresh`：计数用于 C7b。

| # | 场景 | 注入/fixture | 断言 | 层 |
|---|---|---|---|---|
| A1 | 未保存关闭归档 | child 日志：seed + descriptor + own user/assistant/tool；`flushArchive()` | archive own.txt/meta/transcript/manifest 存在；own 只含 marker 后；meta 含 parent/cut/ownSha256；state=archived+pendingDelete=true；无父事件 | smoke |
| A2 | 空 own | 只有 seed+descriptor | meta 写入；transcript 空；可 pendingDelete | smoke |
| A3 | 归档幂等 | 连续 archive 两次 | sha 一致；不重复写；状态 archived | smoke |
| A4 | 归档失败不删 | 归档目录不可写/写 tmp 失败 | archiveStatus=failed；pendingDelete=false；宿主日志仍在 | smoke |
| A5 | 新归档标题 | own 含 session/title 事件 | meta.title 取最新 title，不是 descriptor 初始值 | smoke |
| A6 | 旧归档标题 fallback/迁移 | meta 通用、own 含真实 title/user | list/read 立即返回 fallback；启动维护回填 meta + manifest | smoke |
| B1 | 保存源分支可读 | savedAs 指向 top-level 日志 | archiveStatus=skipped-saved；pendingDelete=true；不写 own 归档 | smoke |
| B2 | saved 分支不可读 | savedAs 指向不存在/损坏 | 归档 own；pendingDelete=false；源保留 | smoke |
| C1 | pre-web 删除 | closed+archived+pendingDelete；无 live handle | 宿主 session 目录 + projcache 删除；archive 保留；deletedAt；pendingDelete=false、deleteRequested=false | smoke |
| C2 | ENOENT 幂等 | session/projcache 已不存在 | 视为成功；deletedAt；不 pending | smoke |
| C3 | 删除失败重试 | 文件被锁/权限失败 | pendingDelete 保留；下次维护重试；archive 不动 | smoke/L2 |
| C4 | live handle 跳过 | agents.get 返回 handle | 不删；下次启动/关闭后重试 | smoke |
| C5 | adopted 归档过期 | adopted 后追加 own user/message，执行清理 | own hash 不一致 → 不删、stale→重归档（旧归档 .prev）、保留 deleteRequested；下一次启动删除 | smoke |
| C5b | stale 预算不足 | 重归档超预算 | pre-web 不删；启动异步按 archiveStatus=stale 认领重归档；下次启动删 | smoke |
| C5c | `.prev` 不显示 | 存在 `<childId>.prev-*` | list/search/read 不返回；正式归档仍可读 | smoke |
| C6 | adopted 恢复清除 | adopted 行后 ensure/markOpen | state=open；deleteRequested=false；不删 | smoke |
| C7 | pre-web/list ghost | 删除后启动 host + 旧 list 页面重连 | 无 ghost；客户端 sessions.refresh 后列表一致 | L2 |
| C7b | 客户端 refresh | fake sessions.refresh；apply 后重复渲染 | apply 后 refresh 调用 1 次；重复渲染不重复；旧 list store 对齐 | client |
| C8 | skipped-saved 删除 | savedAs 可读、pendingDelete、skipped-saved | pre-web 重验分支可读后删源；分支不动 | smoke |
| C9 | skipped-saved 分支失效 | savedAs 不可读/删除 | 不删源；归档 own；pendingDelete=false | smoke |
| D1 | 启动归档重试 | closed 行 archiveStatus=pending/failed | 启动异步归档；成功后 pendingDelete | smoke |
| D2 | v4 旧行归一 | state closed 无 archiveStatus | load 后 pending；启动归档 | smoke |
| D3 | 旧未登记 adopted | 无 state 的 sidechat 日志；同目录父会话/保存分支/普通会话/附件 | 只归档 sidechat 为 adopted+state=open；宿主日志保留；其他文件零写入零删除 | smoke |
| D4 | 归档预算/续跑 | 多 child + 注入超时 | 每 child 完成即写 state；下次继续 | smoke |
| E1a | archive-delete 普通行 | closed+archived+pendingDelete route | state 仍 closed；pendingDelete=true；文件仍在；deleteAfterRestart | smoke |
| E1b | archive-delete adopted 行 | adopted+archived+state=open | state 仍 open；deleteRequested=true；文件仍在 | smoke |
| E1c | archive-delete stale 行 | stale+adopted | 标记成功；不立即删；启动先重归档 | smoke |
| E2 | archive-delete 未 verified | 归档缺失/损坏 | 409；不标记 | smoke |
| E3 | 非法 id/traversal | `../../x`、`session-x`、symlink meta | 400/404；不读 archive root 外 | smoke |
| E4 | adopted 仍开 tab 清理 | presence 含 childId 后调用 archive-delete | 409 child-open；不置 deleteRequested；文件不动 | smoke |
| F1 | 崩溃后续跑 | 模拟 pendingArchive/pendingDelete 后重新 apply | 下次启动完成归档/删除；archive 不丢 | smoke |
| F2 | 维护中被杀 | 中途停止维护 | 已完成 child 状态落盘；未完成保持 pending；重启续跑 | smoke |
| G1 | 搜索 list/search/read | 多归档；大小写/空格/limit | list 排序；search snippet；limit≤50；read 只读 transcript | smoke |
| G2 | 损坏 meta | meta 截断/非 JSON | 跳过并 warning；不 500；其他归档可读 | smoke |
| G3 | auth/route | 无来源头/跨域/错误 body | 401/403/400；不泄露 archive 内容 | smoke |
| H1 | archive tab UI | 注册 slot/guide/body | tab type/guide/搜索/read/空态/ adopted 清理按钮存在 | client |
| H2 | e2e 关闭→重启→搜索 | 创建侧聊→关闭→重启 host→打开 archive tab | 归档可搜；宿主日志已删；保存分支仍在 | e2e |
| H3 | 真实 SIGTERM 退出 | host 正常 SIGTERM | 退出不做重活；下次启动清理；无崩溃 | L2 |
| I1 | 回归 | S5 v6 + S5-STORAGE CLI + 双宿主 | 六 smoke + e2e 保持绿 | smoke/e2e |
| J1 | CLI 跳过归档行 | archive-managed state 行 | dry-run/apply 跳过；字段/文件不变 | smoke |
| J2 | CLI 字段 round-trip | 普通 closed 行 + 归档行并存 | CLI 操作普通行后，归档行所有新字段不变 | smoke |
| J3 | CLI mark/restore 边界 | `--mark-closed` 带 archive 字段行；restore entry 含未知字段 | mark-closed 拒绝；restore 保留未知字段 | smoke |
| K1 | 回滚开关 | `SIDE_DISCUSSION_ARCHIVE=0`，close | 不归档、不 pendingDelete；宿主日志保留；state 仍登记 | smoke |
| K2 | 回滚关闭 route/tab | `SIDE_DISCUSSION_ARCHIVE=0`，apply | archive route 404/未注册；client 不注册 archive tab | smoke/client |

## 11. 风险/回滚

| 风险 | 缓解 |
|---|---|
| 启动 pre-web 删除仍造成 ghost | 在 web ready 前删 + 删 projcache；L2 验证；必要时 host list 刷新 |
| state 丢失导致漏归档 | 旧未登记只归档 adopted，不删；不会误删 |
| 归档失败丢内容 | 失败不删；pending 重试 |
| saved 分支不可读 | 归档 own，保留源 |
| 旧数据归档慢 | 异步/预算/续跑 |
| 归档占空间 | own-only；后续归档删除策略 |

回滚：`SIDE_DISCUSSION_ARCHIVE=0` 关闭归档/维护；归档目录保留；不改宿主格式。

## 12. 分阶段

1. 归档写盘 + archive tab 搜索（不删）。
2. 启动 pre-web 删除 + 异步归档/迁移（无 CLI）。
3. adopted 清理按钮（仍只置 pending，下一次启动删）。
4. 宿主 delete/seedRef 正式 API 后简化。

## 13. 待确认

1. 启动回收（而非退出回收）是否接受。
2. 旧 adopted 需用户点清理是否符合“无 CLI”预期。
3. archive tab 入口只放 sidebar guide 是否够。
