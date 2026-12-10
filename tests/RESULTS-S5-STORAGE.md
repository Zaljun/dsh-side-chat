# S5 存储专项实施与测试结果（2026-12-10）

> 设计/评审：`design/2.6/S5-STORAGE.md` v4、`REVIEW-S5-STORAGE.md`（设计 PASS、测试方案 PASS）。
> 代码未提交；基线 `main@d7ddce6` + 工作区修改。

## 1. 实现范围

- `index.js`
  - `<DSH_HOME>/side-discussion/state.json`：open/closed 登记；启动加载 closed 行回灌
    `lifecycle=closed` + `savedAs`。
  - 单一写者串行队列 + 最新快照 + tmp/fsync/rename；写失败 warn 不阻塞生命周期。
  - `markClosed` 统一登记所有 Closed 路径（close/save、父归档、sweep retry、handoff-finished），
    记录 parent/closedAt/savedAs/reason。
  - runtime marker：apply 写 `runtime/<pid>-<host>.json`，卸载删除。
  - Closed 边界：`ensureChildAgent` 拒绝、`status` 返回 closed、save 有 savedAs 时幂等
    （源日志被清理也能返回分支）。
- `tools/prune-sidechats.cjs`
  - `--dry-run`（默认）/`--apply`；`--force`/`--force-backup`/`--yes`；`--port`/`--no-port-probe`；
    `--process-name`；`--backup-dir`；`--restore`/`--force-restore`；`--import`；
    `--mark-closed`/`--mark-closed-all`。
  - 运行硬拒：live runtime marker 即使 `--force` 也拒；端口/进程名辅助；无 marker 需 `--force`。
  - 完整备份：日志 + projcache + entry + manifest（sha256/bytes）；tmp/fsync/rename/校验；
    restore 限根 + realpath/符号链接 + header.id。
  - 删除顺序 projcache→session；半删/TOCTOU 可恢复；saved 源默认跳过。
- `package.json`：`files` 加工具，`bin: dsh-side-chat-prune`。
- `README.md`：Storage maintenance 章节。
- `design/2.6/S5.md`：运行时/离线工具边界修订。

## 2. 自动测试

```
node --check index.js                         OK
node --check tools/prune-sidechats.cjs        OK
node --check tools/smoke-storage.cjs          OK
node tools/smoke-routes.cjs                   PASS
node tools/smoke-save.cjs                     PASS
node tools/smoke-client.cjs                   PASS
node tools/smoke-handoff-queue.cjs            PASS
node tools/smoke-resources.cjs                PASS
node tools/smoke-storage.cjs                  SMOKE OK (storage)
```

`smoke-storage` 覆盖：插件 close 写 state、启动回灌 Closed、runtime marker 写/删、
dry-run 不改文件、live marker 硬拒、无 marker 无 force 拒绝、备份 manifest 哈希、
apply 删除 session+projcache、saved 源保护、branch/attachments 不动、restore、
TOCTOU tamper、半删、include-saved-source、import 只读、mark-closed/mark-closed-all、
非法 id；`--mark-closed-all` 只登记未登记 sidechat。

## 3. GUI e2e

| 宿主 | 结果 | 说明 |
|---|---|---|
| `0.2.2-rc.5` | **21/21 PASS** | E10 多轮选择器在该宿主不存在，按兼容跳过；其余保存/刷新/回传通过 |
| `0.2.3-alpha.4` | **25/25 PASS** | 含 E10 多轮选择器 |

## 4. 真实 profile（只读）

- `--import` 列出 86 条未登记 sidechat（与设计实测 86 条一致），只读不写 state。
- `--dry-run` 显示 0 candidate（未登记，符合“不猜已关闭”）。
- 未对真实 profile 执行 `--mark-closed-all`/`--apply`；本轮不删除真实数据。
- 已确认测试/插件 smoke 不会写真实 `~/.dsh/side-discussion`；运行后该目录不存在。

### 4.1 真实日志子集 fixture（不碰真实 profile）

从真实 profile 复制 6 个侧聊目录 + projcache 到临时 home：

- 源日志 2,737,398 B；`--mark-closed-all` 后 dry-run 6 candidates；
- `--apply --yes --force --port 65500`：6 条全部 pruned，`sessions/` 剩余 0 个侧聊日志；
- 完整备份 3,520,550 B（含 projcache/manifest）；after apply `--dry-run` 0 candidates。
- 未修改真实 `~/.dsh` 任何文件。

## 5. 用户清理步骤（真实数据）

```bash
# 先退出 DSH；以下命令只读/需显式确认
dsh-side-chat-prune --import
dsh-side-chat-prune --mark-closed-all --force --process-name "DeepSeek Harness"
dsh-side-chat-prune --dry-run
dsh-side-chat-prune --apply --yes --force --process-name "DeepSeek Harness"
```

`--force` 表示用户确认 DSH 已停止；live marker 仍会拒绝。备份在
`<DSH_HOME>/side-discussion/archive/<timestamp>/<childId>/`。

## 6. 未覆盖 / L2

- 真实 86 条数据的实际 apply 与前后磁盘收益；本轮只读。
- `--process-name` 在不同 Windows 安装路径/桌面进程名下的匹配。
- 清理后宿主 GUI 列表重建体验（temp fixture 单测已覆盖文件层）。
- 长期运行后 state.json 的增长（每 child 一行，可忽略；未来可加归档/清理）。
