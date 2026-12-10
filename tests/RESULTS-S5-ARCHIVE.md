# S5 增量归档 / 启动回收实现与测试结果（2026-12-10）

> 设计/评审：`design/2.6/S5-ARCHIVE.md` v6、`REVIEW-S5-ARCHIVE.md`（设计 PASS、测试方案 PASS）。
> 代码未提交。

## 1. 实现范围

- 归档格式 `<DSH_HOME>/side-discussion/archive/<childId>/`：
  `own.jsonl.zstd`（marker 后 own events）、`transcript.txt`、`meta.json`（parent/cut/
  title/model/ownSha256/adopted）、`manifest.json`（sha256/bytes）。
- 关闭路径：`markClosed` 后异步归档；savedAs 分支可读则 `skipped-saved`，不可读归档 own 且不删；
  归档失败 `failed`、不删；`markOpen` 清 deleteRequested、adopted 标 stale。
- 启动 pre-web：只删 `state=closed + pendingDelete + verified archive`（或 skipped-saved 分支可读）
  且无 live handle 的行；freshness 重算 ownSha，过期不删并转 stale；ENOENT 视为成功。
- 启动异步：pending/failed/stale 重归档（stale 保留 `.prev`）、v4 旧 closed 行归一 pending、
  未登记旧侧聊只归档为 `adopted state=open`，不自动删；预算/逐 child 续跑。
- Route（方法 15→19）：`archive-list`/`archive-search`/`archive-read`/`archive-delete`；
  archive-delete 只标记（closed→pendingDelete、adopted→deleteRequested），presence 中仍开则 409。
- 客户端：`ctx.sessions.refresh()` 启动一次；新 archive sidebar tab（列表/搜索/只读 transcript/
  adopted 清理按钮/父会话链接）。
- CLI：跳过 archive-managed 行、保留未知字段、mark-closed 拒绝归档行。
- README / S5-STORAGE 关系说明。

## 2. 自动测试

```
node --check index.js / client.js                 OK
smoke-routes                                      PASS
smoke-save                                        PASS
smoke-client                                      PASS（effects 16、slots 12、tabTypes 2、refresh 1）
smoke-handoff-queue                               PASS
smoke-resources                                   PASS
smoke-storage                                     PASS（CLI archive-managed 跳过/字段保留）
smoke-archive                                     SMOKE OK (archive)
```

`smoke-archive` 覆盖：close 归档 own/meta/transcript、search/read/list、boot 删除日志+projcache
保留 archive、adopted 只归档不删、presence 409、adopted 清理后下一次启动删、stale 重归档 `.prev`
后下一次删、savedAs skipped-saved 下次删源保分支、v4 closed 归一、archive=0 回滚。

## 3. GUI e2e

| 宿主 | 结果 | 证据 |
|---|---|---|
| `0.2.2-rc.5` | **25/25 PASS** | `.tmp/e2e-2.6/s5f-rc5/results.json` |
| `0.2.3-alpha.4` | **25/25 PASS** | `.tmp/e2e-2.6/s5f-alpha4/results.json` |

真实浏览器 archive route（9735）：`archive-list` 200（13 条）、`archive-read` 200、
`archive-search` 200（5 条）。archive tab 仅 client 注册单测覆盖，完整 UI e2e 未逐项走。

## 3.1 归档标题 bugfix

问题：归档 meta.title 只取了 descriptor 的初始 `Side: New thread`，宿主自动标题在
`session/title` 事件中，归档页全部显示初始标题。

修复与验证：

- 新归档：`archiveTitleOf` 取 own 最后一个 `session/title`，再 descriptor 非通用 label，
  再首条真实 user；`smoke-archive` A5 通过。
- 旧归档：`archive-list`/`archive-read`/`archive-search` 显示 fallback（own 优先，
  transcript 首条 User 兜底）；启动 `migrateArchiveTitles` 原子回填 meta/manifest；
  `smoke-archive` A6 通过。
- 真实归档副本（5 条）验证：显示/迁移结果为真实问题文本（如
  `Side: 你git给我提交到哪去了？`、`Side: 本sidechat的日志大小是多少？`），
  真实 profile 未修改。
- 未覆盖：archive tab 完整 UI e2e；真实 profile 启动迁移（代码路径已由副本覆盖）。

## 4. 真实启动回收证据

e2e profile 在两次运行后：

- 0.2.2-rc.5：pendingDelete 1 条、宿主日志 1 条；重启后 deletedAt 3、pending 0、archive 13 条；
- 0.2.3-alpha.4：pendingDelete 1 条、宿主日志 1 条；重启后 deletedAt 3、pending 0、archive 11 条。
- 说明“下一次正常启动 pre-web 删除 + archive 保留”在真实宿主布局生效。

## 5. 未覆盖 / L2

- archive tab 的完整 UI e2e（搜索/点击清理按钮）未逐项；client 注册和 HTTP route 已覆盖。
- 真实 profile 未执行删除；现有 86 条旧侧聊会在下次启动按 adopted 归档（不自动删），
  用户在归档页显式清理。
- 启动 86 条旧日志归档的耗时/预算边界；真实桌面归档 UI 的视觉/交互。
- 真实进程崩溃/SIGKILL 后的续跑（单测模拟 pending；e2e 重启验证）。
