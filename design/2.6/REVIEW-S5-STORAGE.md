# S5 存储专项评审记录（S5-STORAGE）

> 2026-12-10。对象：`design/2.6/S5-STORAGE.md`。设计评审与测试方案评审分开进行；
> 每次 FAIL 只带回 Blocker/Major，修订后复审。

## 1. 设计评审

### v1（lean 继承 + 物化保存）— FAIL

- B1：lean child 保存时无法在 v4 下安全重建全量 seed（seq/表面元数据/turn 偏移/compaction 引用），
  且会先关源再留下坏分支。
- B2：清理工具按 descriptor 猜“已关闭”，会删仍在用的侧聊；备份 only own events 不可恢复；
  Windows 无锁文件；与 S5.md “不直接操作 .dsh”冲突。
- M1：默认 lean 违反完整继承契约，`firstOwnTurn`/history toggle 失效。
- M2：provider `/start` 路径拿不到 parentEventCount；save warning 未展示。
- M3：父预设未必挂 session 工具；cwd 授权面需披露。
- M4：测试方案“待细化”，缺可断言 e2e。

### v2（改为 closed 登记 + 显式清理）— FAIL（0 Blocker / 4 Major）

- M1：仅端口探测不能证明 DSH 未运行（端口可配/--port 0/多实例）。
- M2：Closed 还有 parent-archived/retry/handoff-finished 等路径；启动未回灌 lifecycle/savedAs；
  冷恢复可能覆盖 closed。
- M3：备份无 manifest/哈希/fsync/rename；restore 无根限制；无 `--backup-dir`。
- M4：工具不在 package `files`/`bin`，桌面用户可能没有 node；home 写死。

### v3 — FAIL（0 Blocker / 2 Major）

- M1：state.json 并发写无串行队列/最新快照；`--mark-closed` 未纳入运行 gate。
- M2：restore 未限定允许根/realpath/header.id；删除 session+projcache 非原子且半删语义未定义。
- 运行检测残留：插件禁用/未加载且异端口时只能靠 `--force`，需写明。

### v4 — PASS

修订：

- 插件内单一写者串行队列 + 最新快照；`--mark-closed` 与 apply 同 gate。
- restore 限定 `sessions/**` 与 projcache 根 + realpath/符号链接 + `header.id`。
- 删除顺序 projcache → session，失败/半删语义明确。
- `--force` 语义、`--process-name` 辅助、runtime marker 硬拒。
- 测试补并发/越界/半删/live marker。

非阻断修正（已落文档）：v4 标题/修订记录；usage 补全；Windows 目录 fsync best-effort；
旧 projcache `<uuid>.json`；README 推荐 `--process-name`。

## 2. 测试方案评审

### 第一轮 — FAIL

- 端口 gate 用本机 8178 会挡住所有 apply/restore。
- ST7 只测手写 marker，未测插件真写/卸载。
- 缺候选保护、restore 目标存在/哈希、故障注入、handoff-finished 无触发路径、回归隔离。

### 第二轮 — FAIL（3 项）

- ST27 TOCTOU 无注入；缺“登记→清理”端到端；ST24 未定义 temp home 注入/真实 home 观察。

### 第三轮 — PASS

补齐：`PRUNE_FAULT=tamper`；ST29 同 temp home 串联插件登记→CLI dry-run→apply→重启；
ST24 每条 smoke 独立 temp home，断言真实 `~/.dsh/side-discussion/state.json` 不存在或 mtime 未变。

非阻断：ST29 若要 savedAs 需走 save 源关闭路径或预置 fixture（实现中通过预置 state 覆盖）。

## 3. 最终判定

| 项 | 判定 |
|---|---|
| 设计 v4 | PASS |
| 测试方案 §6（ST1–ST29） | PASS |
| 实施 | 完成（插件登记/启动回灌 + CLI + package/bin/README） |
| 自动测试 | 6 smoke 全绿；双宿主 e2e rc5 21/21、alpha4 25/25 |

残留：真实 profile 的清理需用户离线执行；本轮只做 read-only import/dry-run，
未删除真实数据。L2：真实桌面收益测量、进程名匹配、清理后 GUI 列表重建。
