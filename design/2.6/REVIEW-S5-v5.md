# S5 v5 复核记录（2026-12-10）

> 对象：`design/2.6/S5.md` v5（按 v4 复核修订后的版本）。
> 结论：**不通过。0 Blocker / 6 Major；修订 v6 后重审，未通过前不进入实现。**
> 已确认成立：`agents.create({sessionId})` 可行；Closed 只在 dispose 成功后；dispose 超时重试可复用
> in-flight promise；关闭 tab 的释放路径不依赖 TTL；pagehide 不误释放。

## Major

| # | 发现 | 影响 | 必须怎么改 |
|---|---|---|---|
| M1 | 旧客户端保存请求缺 `branchSessionId` 必被 400 | 升级后页面未刷新时保存直接失败 | 服务端缺省时生成 id；旧客户端可用但不享有崩溃恢复；补旧请求体测试 |
| M2 | 保存后先 `openSession(branch)` 再关源 tab，源 tab 已不在 on-screen，关不到 | 源 tab 残留，用户可能继续操作并收到 409 | 先关闭源 tab（源仍 on-screen），再打开分支；关不到时提示手动收起 |
| M3 | 重复保存幂等返回与 Closed 的 409 冲突；分支归属未校验 | 重试保存会失败，或拿到不属于自己的分支 | `savedAs` 命中优先幂等返回；无 savedAs 才 409；分支必须是 top-level 且与 savedAs 绑定/本次候选 |
| M4 | 启动核对没有 baseline，`retain` 瞬时失败会误清 saving | 用户再保存会重复创建分支 | 等会话列表 baseline；只有明确 not-found 才清；瞬时错误保留 saving 退避重试 |
| M5 | 移除 TTL 后 pagehide 没有 Released 路径，但状态表仍声称页面卸载会 Released | 整页关闭/崩溃后 child 内存保留到宿主退出，状态描述不一致 | 删除“页面卸载→Released”转移；pagehide 只清 presence；残留写进风险 |
| M6 | v5 §9 只写 `agent/disposed`，丢掉 `session/disposed` | 一条宿主处置路径不 cleanup/markReleased，Released 载体仍缺一路 | 恢复两个监听，共用 `onHostDisposed`（cleanup + markReleased） |

## 通过条件

1. 旧客户端兼容分支：缺 branchSessionId 时服务端生成，测试覆盖。
2. 保存后关源 tab 的顺序与失败提示。
3. savedAs 优先级、分支归属校验、closed 错误边界。
4. 启动 baseline/瞬时失败重试。
5. 删除页面卸载→Released 的叙事，补页面崩溃残留。
6. 恢复 session/disposed。

**结论：v5 方向正确，但上述 Major 未闭合；修订 v6 后重审。**
