# 2.3.4 验证记录（2026-12-02）

> 被测版本：`@j3s5i3/dsh-side-chat` **2.3.4**（HEAD `9eecfcc`，工作区干净）
> 环境：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`、link 安装、Better Sidebar 0.28.2、Node 24.14.0
> 用例：[TEST-CASES.md](TEST-CASES.md)（65 条）· 计划：[TEST-PLAN.md](TEST-PLAN.md)
> 状态：**自动化全绿；手动 4.5/65（P0 4/40，L3 部分）**

## 1. 自动化门禁（lead 执行）

| 门禁 | 命令 | 结果 | 计数 | 备注 |
| --- | --- | --- | --- | --- |
| 语法 | `node --check index.js client.js tools/*.cjs` | ✅ PASS | 17 文件 | 无语法错误 |
| Client 激活面 | `node tools/smoke-client.cjs` | ✅ `SMOKE OK (activation)` | **52 ok** | 45 项激活面 + 7 项 2.3.4 静态面 |
| 保存回退 | `node tools/smoke-save.cjs` | ✅ `SMOKE OK (save fallback)` | 29 ok | 冷 child + 持久日志、live 优先、缺失/空/损坏日志 409 |
| 路由边界 | `node tools/smoke-routes.cjs` | ✅ `SMOKE OK (route boundary)` | **42 ok** | 33 项路由 + **9 项根 guard 白名单** |
| 发布一致性 | `node tools/release-check.cjs` | ✅ `RELEASE CHECK OK (15 files, version 2.3.4)` | 31 ok | manifest/files/bundles/locale/版本/链接/禁词 |
| 打包 | `npm pack --dry-run --cache .tmp/npm-cache` | ✅ PASS | 15 files | tarball **72,430 B** / unpacked **244,370 B** |
| 发布预演 | `npm publish --dry-run --cache .tmp/npm-cache` | ✅ PASS | — | latest + public，未实际发布 |
| registry | `npm view @j3s5i3/dsh-side-chat version` | ⛔ 未发布 | — | 发布前复查 |

**2.3.4 新增自动覆盖**

- `smoke-routes` 捕获 `apply(ctx)` 注册的根 tool guard，断言：
  - `validate_dsh_ui`、`render_ui`、`read` 在 side chat 中放行；
  - `write`、`edit`、`bash` 被拒并返回 reason；
  - 主会话（无 agent）与普通 agent 不被该 guard 拦截。
- `smoke-client` 增加 2.3.4 静态面断言：
  - 中/英 `composer.dropHint`（「松开以添加附件」/「Drop to attach」）；
  - 拖拽范围 `[data-sidebar-chat]` 与 `[data-sidebar-right-panel]` 回退；
  - 五个拖拽事件监听（dragenter/dragover/dragleave/drop/dragend）；
  - 发送键使用宿主成对 token（`--dsw-alias-button-primary-fill` + `--dsw-alias-label-primary-foreground`）；
  - 附件列表 `.slice(0, 8)` 上限。

> 更正：2.3.4 初版记录说「`smoke-client` 覆盖白名单注册面」不准确；白名单实际由 `smoke-routes` 的根 guard 断言覆盖，现已修正。

## 2. 2.3.4 专项结果

| 用例 | 类型 | 状态 | 证据/备注 |
| --- | --- | --- | --- |
| L1 回答输出面白名单 | Host + GUI | **Host PASS；GUI 待验** | 根 guard 9 项断言通过；真实 side chat 里输出 dsh-ui 围栏仍待跑 |
| L2 面板任意位置拖拽 | GUI（P0） | **PASS** | 用户 2026-12-02 实测：文件拖到对话区/输入框均可加附件，主会话不受影响 |
| L3 发送键与工具行主题 | GUI（P0） | **部分 PASS** | 暗色发送键可读、工具行统一已 PASS；亮色主题与 focus-visible 未记录 |
| L4 拖拽高亮与忙碌 | GUI（P1） | 待执行 | busy/fileBusy 忽略、relatedTarget 防闪烁未实测 |
| L5 附件 8 个上限 | GUI（P1） | 待执行 | 代码 `.slice(0, 8)` 已静态断言；真实拖 9 个未测 |

## 3. 手动进度（Zaljun 执行）

| 组 | 用例数 | P0 | P1 | P2 | 已 PASS | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| A 安装与加载 | 5 | 2 | 3 | 0 | 0 | ⏳ 待执行 |
| B 入口与创建 | 6 | 5 | 1 | 0 | 0 | ⏳ 待执行 |
| C 继承与历史 | 5 | 4 | 1 | 0 | 0 | ⏳ 待执行 |
| D 只读与对话 | 9 | 7 | 2 | 0 | 0 | ⏳ 待执行 |
| E 模型与附件 | 5 | 2 | 2 | 1 | 0 | ⏳ 待执行 |
| F 保存 | 6 | 5 | 1 | 0 | 0 | ⏳ 待执行 |
| G 回传 | 8 | 4 | 4 | 0 | 0 | ⏳ 待执行 |
| H 重启与恢复 | 4 | 2 | 2 | 0 | 0 | ⏳ 待执行 |
| I 共存 | 3 | 1 | 2 | 0 | 0 | ⏳ 待执行 |
| J 升级与回退 | 3 | 1 | 2 | 0 | 0 | ⏳ 待执行 |
| K 发布 | 6 | 5 | 1 | 0 | 3（K1–K3） | 🔄 自动部分通过 |
| L 2.3.4 专项 | 5 | 2 | 3 | 0 | 1.5（L2、L3 部分） | 🔄 进行中 |
| **合计** | **65** | **40** | **24** | **1** | **4.5** | **0/65 → 4.5/65** |

> 执行人每完成一组，在聊天里发：`X 组 PASS n/n；失败项：ID + 现象 + 截图`。lead 更新本表。

## 4. 缺陷记录

| ID | 级别 | 用例 | 现象 | 期望 | 状态 |
| --- | --- | --- | --- | --- | --- |
| OBS-01 | P2 | D3 / L1 | 2.3.3 及更早版本的只读白名单不含 `validate_dsh_ui` / `render_ui` | 2.3.4 已修复；根 guard 断言覆盖 | ✅ 已关闭（2.3.4） |
| — | — | — | 暂无新增 | — | — |

## 5. 发布动作状态

| 动作 | 状态 | 前置 | 负责人 |
| --- | --- | --- | --- |
| 2.3.4 本地提交 | ✅ `9eecfcc` | — | — |
| tag `v2.3.4` | ⏳ 未打 | P0 全绿/回归完成 | lead |
| GitHub push | ⛔ 未推送 | GCM 登录 | 你 → lead |
| npm publish | ⛔ 未发布 | `npm login` + scope 确认 | 你 → lead |
| 市场 PR | ⏳ 未提交 | 仓库已满 1 天（12-02 12:02 后） | 你 |
| 发布后验证 | ⏳ 待开始 | 以上完成 | lead |

## 6. 结论与签字

- 自动化：✅ 全绿（52 + 29 + 42 + 31 + pack/publish dry-run）。
- 手动：2.3.4 专项 1.5/5，A–J 尚未开始；**P0 仅 4/40**。
- 已知限制：见 README「Known limitations」；本轮不覆盖 legacy managed 线程、非 Windows、rc.5 之外版本。
- 发布建议：**暂不发布**，待 P0 全绿 + F3 真实重启保存实测通过。

签字：________________（Zaljun）  日期：__________
