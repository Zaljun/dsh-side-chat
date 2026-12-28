# Side chat 2.7.2 — DSH 0.4.0-rc.1 兼容与生命周期修补 / DSH 0.4.0-rc.1 compatibility & lifecycle fixes

> 用途：GitHub Release `v2.7.2` 的正文。

## 中文

**侧边对话 2.7.2** 是 2.7 线的兼容修补版，已在 DSH `0.4.0-rc.1` 真机 GUI 上完成全量回归，
同时继续支持 DSH 0.2.2、0.3.x 与 0.4.0 线的 `alpha.1` / `alpha.2`。2.7.2 汇总了 2.7.1
的 DSH 0.4 基础适配与本版的生命周期、引用修复；从 npm 2.7.0 直接升级无需迁移步骤。

### 兼容与修复

- **DSH `0.4.0-rc.1` 兼容**：`engines.dsh` 保持
  `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`，已覆盖 `0.4.0-rc.1`
  与后续 0.4.x，并保留 0.2.2 线、0.3.x、`0.4.0-alpha.1` 与 `0.4.0-alpha.2`。
- **永久删除会话与停止事件协作**：监听 `workspace/session-stop`（兼容
  `0.4.0-alpha.2+` 的 `{ sessionIds }` 与旧版 `{ sessionId }`）与
  `workspace/session-deleted`。停止事件在 1.5 秒预算内取消运行中的侧聊回合并释放句柄，
  避免宿主删除会话时遭遇 `SessionAlreadyOwnedError` 或 3 秒释放超时；删除事件清理内存状态，
  不再对已删日志发起无效归档。
- **启动回收走宿主持久化删除契约**：在 `0.4.0-alpha.2+` 上通过
  `sessionPersistence.reserveDeletion()` 原子移除已归档子会话并同步刷新 SQLite 搜索索引，
  同时继续清理 `session_projcache`；旧宿主回退直接删除。
- **卸载刷盘保护**：按能力探测 Cordis `ctx.fiber.task()`，保护卸载时在途的状态、归档与
  删除写入，旧版 Cordis 自动跳过。
- **引用截断与 `QuoteSummary`**：截断到 8,000 字时自动闭合未关闭的代码围栏与 `$$`
  数学块，避免吞掉后续输入；引用 chip 与 v2 草稿支持宿主的 `QuoteSummary` 摘要展示。
- **`/status` 模型可用性**：改用 `modelController.catalog()`（0.2.x 回退
  `sessionController.modelCatalog()`），修复 0.3/0.4 上始终报告不可用的问题。
- **团队任务板隔离**：侧聊线程（包括开启编辑权限的线程）始终拒绝共享的
  `team_task_*` 工具，避免改动父会话任务板。
- **同时包含 2.7.1 的 DSH 0.4 基础适配**：修复在 0.4 上创建侧聊返回 500、修复
  “回传到主会话”按钮不显示、修复 0.3.0-rc.4 的空侧聊保存守卫，并移除已废弃的
  `outputSchema` 能力声明。

### 验证

- `sidechat.e2e`：DSH `0.4.0-rc.1` 上 **44/44**。
- `0.4.0-rc.1` 功能探针：模型选择 10/10、下一回合实际模型 7/7、冷恢复 4/4、
  只读/可编辑 7/7、界面审计 11/11。
- `0.4.0-rc.1` 专项回归：`/status` 与引用（`QuoteSummary`、围栏/数学块安全截断、
  草稿刷新、发送）17/17；运行中停止释放 9/9；启动回收 7/7 + 7/7；
  永久删除与 `workspace/session-deleted` 清理 8/8。
- 8 个 smoke、发布检查与公开文档门禁全绿；上一轮 `0.4.0-alpha.2` 的同组专项回归全部通过。
- `npm pack` 生成 `j3s5i3-dsh-side-chat-2.7.2.tgz`（21 文件，2,189,042 B）。在全新的
  `0.4.0-rc.1` 隔离 profile 安装该 tarball 后，`sidechat.e2e` 同样 **44/44**。
- 本次未重跑 `0.4.0-alpha.1`、0.3.x 与 0.2.2 通道，它们沿用此前版本的兼容验证。

### 安装与升级

- DSH 插件页：Plugins → Add plugin → `@j3s5i3/dsh-side-chat`（安装 2.7.2）。
- DSH 0.3.x、0.4.0-alpha 与 0.4.0-rc.1 用户可直接升级，无需迁移。
- 0.2.x 用户请留在 2.7.x 线；2.8.0 起将移除 0.2.x 通道。

### 链接

- [README](https://github.com/Zaljun/dsh-side-chat/blob/main/README.md) ·
  [中文 README](https://github.com/Zaljun/dsh-side-chat/blob/main/README.zh.md)
- [CHANGELOG](https://github.com/Zaljun/dsh-side-chat/blob/main/CHANGELOG.md) ·
  [DESIGN](https://github.com/Zaljun/dsh-side-chat/blob/main/DESIGN.md)
- [npm](https://www.npmjs.com/package/@j3s5i3/dsh-side-chat)

## English

**Side chat 2.7.2** is a compatibility patch for the 2.7 line. It completes the full live GUI
regression on DSH `0.4.0-rc.1` while keeping DSH 0.2.2, 0.3.x and the `alpha.1` / `alpha.2`
releases of the 0.4.0 line supported. 2.7.2 includes the foundational DSH 0.4 adaptation from
2.7.1 plus this release's lifecycle and quoting fixes; upgrading directly from npm 2.7.0 needs
no migration steps.

### Compatibility and fixes

- **DSH `0.4.0-rc.1` compatibility**: `engines.dsh` stays
  `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`, which already covers
  `0.4.0-rc.1` and later 0.4.x while retaining the 0.2.2 line, 0.3.x, `0.4.0-alpha.1`
  and `0.4.0-alpha.2`.
- **Permanent session deletion & stop coordination**: subscribe to `workspace/session-stop`
  (accepting both the `0.4.0-alpha.2+` `{ sessionIds }` shape and the legacy `{ sessionId }`)
  and `workspace/session-deleted`. On stop, running side-chat turns are cancelled and handles
  released within a 1.5 s budget, avoiding `SessionAlreadyOwnedError` and the host's 3 s
  release timeout; on delete, in-memory state is cleared and no doomed archive is queued for
  deleted logs.
- **Persistence-backed startup reclamation**: on `0.4.0-alpha.2+`, use
  `sessionPersistence.reserveDeletion()` to atomically remove archived side chats and flush
  the SQLite search index immediately while still cleaning `session_projcache`; older hosts
  fall back to direct removal.
- **Unload flush guard**: feature-detect Cordis `ctx.fiber.task()` to protect in-flight state,
  archive and deletion writes during unload, with a no-op fallback on older Cordis builds.
- **Safe quote clipping and `QuoteSummary`**: clipping at 8,000 characters now auto-closes
  unclosed code fences and `$$` math blocks so following input is not swallowed; quote chips
  and v2 drafts support the host's `QuoteSummary` preview metadata.
- **`/status` model availability**: use `modelController.catalog()` (falling back to
  `sessionController.modelCatalog()` on 0.2.x), fixing the always-unavailable report on
  0.3/0.4.
- **Agent-team task board isolation**: side-chat threads (including editable ones) always
  deny the shared `team_task_*` tools so they cannot alter the parent session's task board.
- **Also includes the foundational DSH 0.4 work from 2.7.1**: fixes side-chat creation
  returning 500 on 0.4, the missing “Forward to main chat” action, the empty-side-chat save
  guard on 0.3.0-rc.4, and removes the retired `outputSchema` capability declaration.

### Verification

- `sidechat.e2e`: **44/44** on DSH `0.4.0-rc.1`.
- `0.4.0-rc.1` feature probes: model selector 10/10, applied next-turn model 7/7, cold
  recovery 4/4, read-only/editable 7/7, display audit 11/11.
- `0.4.0-rc.1` targeted regressions: `/status` and quoting (`QuoteSummary`, fence/math-safe
  clipping, draft reload, send) 17/17; live stop release 9/9; boot reclamation 7/7 + 7/7;
  permanent deletion and `workspace/session-deleted` cleanup 8/8.
- Eight smoke suites, release checks and the public-docs gate all pass; the same targeted
  group also passed in the previous `0.4.0-alpha.2` round.
- `npm pack` produces `j3s5i3-dsh-side-chat-2.7.2.tgz` (21 files, 2,189,042 B). Installing
  that tarball into a clean `0.4.0-rc.1` isolated profile also passes `sidechat.e2e` **44/44**.
- `0.4.0-alpha.1`, 0.3.x and 0.2.2 were not re-run in this round; their compatibility results
  come from earlier releases.

### Install and upgrade

- DSH Plugins: Plugins → Add plugin → `@j3s5i3/dsh-side-chat` (installs 2.7.2).
- Users on DSH 0.3.x, 0.4.0-alpha and 0.4.0-rc.1 can upgrade directly; no migration is
  needed.
- 0.2.x users should stay on the 2.7.x line; 2.8.0 and later drop the 0.2.x path.
