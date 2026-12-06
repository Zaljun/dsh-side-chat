# 2.5.1 验证记录（2026-12-06）

> 被测版本：`@j3s5i3/dsh-side-chat` **2.5.1**（已提交 `bd83e1c`，tag `v2.5.1`；复核 HEAD `10e98b7`）
> 环境：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`、link 安装、Better Sidebar 0.28.2、Node 24.14.0
> 用例：[TEST-CASES.md](TEST-CASES.md)（L7 为当前专项）· 计划：[TEST-PLAN.md](TEST-PLAN.md)
> 状态：**自动化全绿（78/29/42/31）；手动累计 11/68**；L 组 8 条全部 PASS（L3 亮色 / L4 / L5 于 2026-12-07 补测）
> B5 首问命名：⛔ **FAIL**（右栏 tab 显示 `session-<uuid>`；见缺陷 D-2.5.1-2）

## 1. 自动化门禁（lead 执行）

| 门禁 | 命令 | 结果 | 计数 | 备注 |
| --- | --- | --- | --- | --- |
| 语法 | `node --check index.js client.js tools/*.cjs` | ✅ PASS | 17 文件 | 无语法错误 |
| Client 激活面 | `node tools/smoke-client.cjs` | ✅ `SMOKE OK (activation)` | **78 ok** | 2.5.0 的 76 项 + 2 项 chip 原子性/选区守卫断言 |
| 保存回退 | `node tools/smoke-save.cjs` | ✅ `SMOKE OK (save fallback)` | 29 ok | 未改 Host |
| 路由边界 | `node tools/smoke-routes.cjs` | ✅ `SMOKE OK (route boundary)` | 42 ok | 未改 Host |
| 发布一致性 | `node tools/release-check.cjs` | ✅ `RELEASE CHECK OK (15 files, version 2.5.1)` | 31 ok | manifest/files/bundles/locale/版本/链接/禁词 |
| 打包 | `npm pack --dry-run --cache .tmp/npm-cache` | ✅ PASS | 15 files | 88.6 kB tarball / 296.3 kB unpacked |

## 2. 2.5.1 专项结果

| 用例 | 类型 | 状态 | 证据/备注 |
| --- | --- | --- | --- |
| L7 框选引用（chip 原子性） | GUI（P0） | ✅ PASS | 2026-12-06 18:30 用户实测：chip 后输入保持默认色、chip 内不可输入、边界 Backspace 整块删除、刷新后引用仍在、发送后历史为宿主原生引用块 |
| L2 面板任意位置拖拽 | GUI（P0） | ✅ PASS | 沿用 2.3.4 结果：面板任意位置收附件，主会话行为不变 |
| L3 发送键与工具行主题 | GUI（P0） | ✅ PASS（2026-12-07） | 暗色白底黑字、亮色黑底白字，工具行 hover/focus-visible/disabled 正常 |
| L4 拖拽高亮与忙碌状态 | GUI（P1） | ✅ PASS（2026-12-07） | 悬停/移出高亮正确，busy/fileBusy 时忽略拖拽 |
| L5 附件数量上限 | GUI（P1） | ✅ PASS（2026-12-07） | 9 个只收 8 个，移除后可再加，8 个可发送 |
| L6 草稿按线程保留 | GUI（P0） | ✅ PASS | 见 [RESULTS-2.3.5.md](RESULTS-2.3.5.md) |
| L8 运行中入口可见 | GUI（P0） | ✅ PASS | 见 [RESULTS-2.5.0.md](RESULTS-2.5.0.md) |
| L1 回答输出面白名单（GUI） | GUI（P1） | ✅ PASS | 2026-12-07 01:00 用户实测：side chat 内 dsh-ui 正常渲染，未被只读 guard 拒绝 |

## 3. 缺陷记录

| ID | 级别 | 用例 | 现象 | 期望 | 状态 |
| --- | --- | --- | --- | --- | --- |
| D-2.5.1-1 | P0 | L7 | chip 未设 `contenteditable=false`，光标可进入，键入文字变蓝并成为 chip 子节点 | chip 为原子行内对象，正文保持默认色 | ✅ 已修（chip 加 `contenteditable=false`，选区/插入/Backspace 守卫） |
| D-2.5.1-2 | P0 | B5 | 新建侧边对话首问后，右栏 tab 标题为 `session-<uuid>`，不显示 `Side: <首问>`。代码定位：① host `dsh-client-ui-sidebar-right` 在打开 tab 时一次性写入 `title: definition.title(address)`，之后不刷新；② host `dsh-client-ui-subagent` 的 `title` 只读 `byId[child].projectionValues.subagent.label`，缺失时回退 child id，且 tab 不读 session title；③ 插件首问 rename 只写 `session/title`（会话日志 seq 421 已确认标题为 `Side: 测试一下sidechat`）。另观察：同一日志 seq 458 在 turn 结束后被写成 `Side chat`（source user，唯一写入点是 `save` 的 `index.js:1011`），需单独复现 | tab 与顶部一致显示 `Side: <首问首行>`，并随首问更新 | ⛔ 未修；host 标题为静态快照，需定方案（host 动态标题 / 插件自定义 tab + 标题 slot / 追加 descriptor 并重开 tab） |

## 4. 发布动作状态

| 动作 | 状态 | 前置 | 负责人 |
| --- | --- | --- | --- |
| 2.5.1 本地提交 | ✅ `bd83e1c`（文档 `10e98b7`） | — | lead |
| tag `v2.5.1` | ✅ 本地已打 | 推送待 GCM 登录 | lead |
| GitHub push | ⛔ 未推送 | GCM 登录 | 你 → lead |
| npm publish | ⛔ 未发布 | `npm login` + scope 确认 | 你 → lead |
| 市场 PR | ⏳ 未提交 | 仓库满 1 天（已满足） | 你 |
| 发布后验证 | ⏳ 待开始 | 以上完成 | lead |

## 5. 结论与签字

- 自动化：✅ 全绿（78 + 29 + 42 + 31 + pack dry-run）；2026-12-06 22:20 复核仍全绿。
- 手动：累计 **11/68**（P0 8/43）：K1–K3 与 L1–L8 全部 PASS；剩 A–K 其余用例（P0 35 条）待跑。
- B5：⛔ FAIL。会话标题本身正确（`Side: 测试一下sidechat`），但右栏 tab 标题由 host 在打开时静态捕获 `subagent.label`，缺 projection 时回退 child id，且从不读 session title；插件侧 rename 无法到达 tab。详见 D-2.5.1-2。
- 已知边界：2.5.0 时期已经打进 chip 的蓝字不会自动迁出，刷新后按 segments 草稿重建；异常 chip 删除重引即可。
- 发布建议：本地已提交并打 tag `v2.5.1`；push / npm publish 仍待凭证，且 P0 尚未全绿。

签字：________________（Zaljun）  日期：__________
