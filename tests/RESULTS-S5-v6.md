# S5 v6 实施与测试结果（2026-12-10）

> 设计：`design/2.6/S5.md` v6（v3/v4/v5 评审不通过后修订，v6 设计复审 PASS）。
> 测试方案：`S5.md` §12（51 条；test review PASS）。
> 代码基线：`main@d7ddce6` + 工作区未提交修改（含 S1/S2/S3/S4/S6 与本次 S5）。

## 1. 实现范围

- 服务端：`lifecycle`（open/released/closing/closed）、`savedAs`、`childParents`、
  `presenceClients`、操作锁、身份缓存、in-flight dispose、`closeChildInternal`、
  `presence`/`close`/`status` 路由、保存 `branchSessionId`/关闭源侧聊、父会话归档清理、
  删除 30 分钟空闲释放、`agent/disposed` + `session/disposed` 共用 cleanup + markReleased。
- 客户端：持久行 `saving/savedAs/branchSessionId`、启动核对、openTabs presence 心跳、
  关闭事件上报、保存后先关源 tab 再打开分支、pagehide keepalive 上报、保存前持久行写失败即中止。
- 测试：`smoke-save` 重写为 v6 保存契约；`smoke-resources` 重写为生命周期/关闭/presence；
  `smoke-routes` 方法数 14 + status/presence；`smoke-handoff-queue` 方法数 14；
  `smoke-client` effects 14。

## 2. 自动测试

```
node --check index.js                  OK
node --check client.js                 OK
node tools/smoke-routes.cjs            SMOKE OK (route boundary)
node tools/smoke-save.cjs              SMOKE OK (save fallback)
node tools/smoke-client.cjs            SMOKE OK (activation)
node tools/smoke-handoff-queue.cjs     SMOKE OK (handoff queue) - 116 checks
node tools/smoke-resources.cjs         SMOKE OK (resources)
```

## 3. GUI e2e

| 宿主 | 结果 | 证据 |
|---|---|---|
| `0.2.2-rc.5` | **19/19 PASS** | `.tmp/e2e-2.6/s5-rc5/results.json` |
| `0.2.3-alpha.4` | **19/19 PASS** | `.tmp/e2e-2.6/s5-alpha4/results.json` |

覆盖：创建/面板/标题/侧聊回合/粘贴附件；ask/inform/continue handoff 预览与送达；
保存为顶层会话（源侧聊关闭）；保存后刷新持久；空线程保存 409；无页面错误。
`0.2.3-alpha.4` 模型选择 chip 仍为 0（宿主未提供 catalog），其余一致。

## 4. 未覆盖 / 仅设计或 L2

- 测试方案 T37–T51 中的一部分（操作锁 deferred、5s 超时收敛、presence TTL、closing 期间
  disposed、同 child 多 tab、启动 transient baseline、pagehide fetch 头、旧客户端双宿主）尚未逐条
  自动化；其中服务端/客户端核心路径已由 smoke 覆盖，剩余以 L2/manual 记录。
- 真实 5s 超时、真实 30 分钟无空闲释放、真实页面崩溃内存残留、非当前 tab close 失败、
  旧客户端（不刷新）兼容未在真实宿主逐项演练。
- S5 只发存储结束钩子；日志压缩/删除/seed 引用不在本片。
