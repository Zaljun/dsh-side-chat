# S5 增量归档 / 启动回收专项评审记录

> 2026-12-10。对象：`design/2.6/S5-ARCHIVE.md`。设计评审与测试方案评审分开；
> 每次 FAIL 只带回 Blocker/Major。

## 1. 设计评审

### v1（关闭归档 + exit 自动删 + 旧数据迁移）— FAIL

- B1：exit 时把未登记 sidechat 一律归档+删除不安全；state 写失败也会误删；
  未登记集合包含仍可恢复的旧线程。
- B2：桌面退出窗口 10s+SIGTERM+5s，首次扫描 120MB 可能被 SIGKILL；持久 exit 监听在插件禁用后仍有副作用。
- M1：启动只重试归档不删，pending 可能永不回收。
- M2：savedAs 分支不可读仍删源并跳过 own 归档。
- M3：测试方案不可验收。

### v2（改为下一次启动回收；旧数据只归档）— FAIL

- B1：archive-delete 在运行中直接删宿主日志，违反“不在运行中删”；仍可能有 tab/Released。
- M1：启动维护相对 host session list 的时序未定义，可能 ghost。
- M2：v4 旧 closed 行没有 archiveStatus，永不归档。
- M3：删除幂等/ENOENT、测试用例不足。

### v3（archive-delete 只标记 + pre-web 删除）— FAIL

- B1：adopted 归档会过期；用户继续对话后清理会丢新内容；adopted 的 state 语义自相矛盾。
- M1：pre-web 删除与 host list 时序仍未证；无 refresh/ghost 用例。
- M2：测试仍只是类别，不可验收。

### v4 — FAIL

- M1：stale 重归档与“已有归档拒绝覆盖”矛盾；meta 无 ownSha256；异步无 stale 任务。
- M2：archive-delete 缺 presence 边界（adopted 仍开 tab 可被安排清理）。

### v5 — FAIL

- M1：skipped-saved 行没有启动删除路径。
- M2：与 v4 CLI 未对齐（CLI 会重写 archive 字段/按 closed 直删）。

### v6 — PASS

闭合：

- adopted 保持 `state=open`，`deleteRequested` 独立；markOpen 清除；freshness（ownEventCount/ownSha256）
  校验通过才删；stale 用 `.prev-<ts>` 原子替换。
- pre-web 删除只在 apply 内、web route 前；客户端 `sessions.refresh`；L2 覆盖 ghost。
- skipped-saved 启动重验分支可读；不可读归档 own 不删源。
- v4 旧行归一 pending；ENOENT 幂等。
- CLI 跳过 archive-managed 行、保留未知字段、mark-closed 拒绝。
- A1–J2 可断言 case 表。

非阻断修正已落：stale 异步承接、`.prev` 不进入 list/search、ownSha 定义、C5b/C5c。

## 2. 测试方案评审

### 第一轮 — FAIL（6 项）

异步链路无 flush/注入；E1 语义错；客户端 refresh 无用例；CLI 边界缺 J3；回滚无测试；
D3 扫描范围保护缺失。

### 第二轮 — PASS

补 env（BUDGET/CHILD_DELAY）、`flushArchive/runStartupMaintenance/abortMaintenance`、
A1 archived+pendingDelete、E1a/b/c、C7b、J3、K1/K2、D3 父/分支/附件零写入；非阻断补
list 排序键、C1 字段。

## 3. 最终判定

| 项 | 判定 |
|---|---|
| 设计 v6 | PASS |
| 测试方案 §10（A1–J2） | PASS |
| 实施 | 完成（归档/启动维护/route/archive tab/CLI 对齐） |
| 自动测试 | 7 smoke 全绿；双宿主 e2e 25/25；真实日志子集/重启验证 |

## 4. 归档标题 bugfix（2026-12-10，post-PASS）

问题：归档 meta.title 只读 descriptor 初始 label，宿主自动标题在
`session/title` 事件里，导致归档页全部显示 `Side: New thread`。

修复：

- `archiveTitleOf`：own 最后一个 `session/title` → descriptor 非通用 label →
  own 第一条真实 user → `Side chat`。
- `archive-list`/`archive-read`/`archive-search` 对通用 meta 做显示 fallback
  （own 优先，再 transcript 第一条 User），不重写也可立即正确。
- 启动 `migrateArchiveTitles` 对通用 meta 原子回填 meta + manifest.meta。
- `smoke-archive` 增加：新归档取最新 title；通用 meta fallback；启动迁移回填。
- 真实 86 条归档副本验证：5 条显示/迁移为目标问题文本，未改真实 profile。

残留：archive tab 的完整 UI e2e 仍为 L2；标题修复已由 route/smoke 覆盖。

