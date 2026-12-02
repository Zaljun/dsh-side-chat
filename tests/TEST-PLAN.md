# SideChat 2.3.4 发布测试计划

> 适用版本：`@j3s5i3/dsh-side-chat` **2.3.4**
> 内容基线：2.3.3 的「持久日志保存」修复 + 2.3.4 的「回答输出面白名单」「面板任意位置拖拽附件」「工具行控件统一」「暗色发送键主题 token」
> 制定日期：2026-12-02
> 执行：Zaljun（GUI 手动）+ lead agent（自动化、打包、发布操作）
> 状态：**自动化已全绿（含 2.3.4 专项）；手动 L2 PASS、L3 暗色部分 PASS（亮色待验），其余待执行**

## 1. 目标

在公开发布（GitHub / npm / 插件市场）前，用可复现的检查证明：

1. 插件能被正常安装、加载、卸载，版本与文档一致；
2. 核心链路可用：入口、创建、完整继承、只读边界、对话、模型、附件、保存；
3. 2.3.3 的持久日志保存修复在**真实重启**后成立，且不破坏旧数据；
4. 2.3.4 的四项优化成立：`validate_dsh_ui` / `render_ui` 可在 side chat 回答中使用；文件可拖到面板任意位置添加附件；工具行控件尺寸/交互统一；发送键在明暗主题下都清晰；
5. 回传（handoff）不越权、不误唤醒主会话；与 Better Sidebar、内置 subagent 共存；
6. 发布产物（npm tarball）内容正确、可安装、可回退。

## 2. 范围

| 组 | 内容 | 用例数 | P0 | P1 | P2 |
| --- | --- | --- | --- | --- | --- |
| A | 安装、加载、语言 | 5 | 2 | 3 | 0 |
| B | 入口与创建 | 6 | 5 | 1 | 0 |
| C | 继承与会话历史 | 5 | 4 | 1 | 0 |
| D | 只读边界与对话 | 9 | 7 | 2 | 0 |
| E | 模型与附件 | 5 | 2 | 2 | 1 |
| F | 保存 | 6 | 5 | 1 | 0 |
| G | 回传（handoff） | 8 | 4 | 4 | 0 |
| H | 页面刷新 / DSH 重启后的恢复 | 4 | 2 | 2 | 0 |
| I | 与其它插件共存 | 3 | 1 | 2 | 0 |
| J | 升级与回退 | 3 | 1 | 2 | 0 |
| K | 发布产物与发布动作 | 6 | 5 | 1 | 0 |
| L | 2.3.4 变更专项 | 5 | 2 | 3 | 0 |
| **合计** | | **65** | **40** | **24** | **1** |

**范围外**（本版不阻塞发布，需在 README「Known limitations」保持说明）：

- 2.0 之前创建的 legacy managed 线程的 `subagent-settled` 问题；
- 非 Windows 平台（本轮无测试环境）；
- DSH 0.2.2-rc.5 以外的版本（另立兼容矩阵，见 §9）；
- 技能选择、持久化编辑 opt-in 等 PLAN.md 中明确 out of scope 的功能。

## 3. 退出标准（发布门禁）

全部满足才可发布：

- **G1 自动化**：`release-check`、`smoke-client`（52 项）、`smoke-save`（29 项）、`smoke-routes`（42 项）全绿；`npm pack` 与 `npm publish --dry-run` 通过。
- **G2 安装**：npm tarball 在干净 profile（或卸载后重装）安装成功，A2 通过。
- **G3 手动 P0**：40 条 P0 **100% PASS**。
- **G4 P1**：24 条 P1 至少 90% PASS，未通过项有书面接受理由；P2 可记 issue。
- **G5 缺陷**：无未决 P0/P1 缺陷；P0 缺陷修复后必须重跑对应组与自动化。
- **G6 一致性**：`package.json` / README / DESIGN / CHANGELOG / `market` 条目版本一致；工作区干净；tag `v2.3.4` 已打（当前 2.3.4 提交 `9eecfcc` 已完成，tag 未打）。
- **G7 发布后**：npm `latest === 2.3.4`；GitHub tag/release 存在；市场 PR 已提交。

## 4. 测试级别

| 级别 | 方式 | 覆盖 | 负责 |
| --- | --- | --- | --- |
| L0 静态与包 | 自动（node 脚本） | 语法、manifest、files、版本、locale、链接、禁词、pack、publish dry-run、tarball 解包 | lead |
| L1 宿主契约 | 自动（假件驱动真实 `apply(ctx)`） | 路由边界、save 回退、client 激活面、**根 guard 白名单**、2.3.4 拖拽/主题静态面 | lead |
| L2 GUI 功能 | 手动（真实 DSH） | A–J 组 + L1–L5 | Zaljun |
| L3 发布 | 半自动 | npm / GitHub / 市场 | 共同 |

## 5. 环境

| 编号 | 环境 | 用途 | 备注 |
| --- | --- | --- | --- |
| E1 | 本机：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`、link 安装、Better Sidebar 0.28.2 已装、Node 24.14 | A1、B–K、L 组 | 当前环境，默认执行环境 |
| E2 | 干净 profile 或临时机器：只有 base + 本插件 tarball | A2、J1、J2 | 若无法新建 profile，则卸载后从 tarball 重装；先备份 |
| E3 | 发布环境：npm 账号（2FA）、GitHub（GCM）、市场 fork | K 组 | 凭证只在本人终端输入 |

**测试数据**：新建一个一次性会话，准备 1 张图片、1 个 ≤10 MB PDF、9 个小文件（测 L5 的 8 个上限）、一段含工具调用的历史；不要用重要工作区。

**备份**：动 profile 前备份 `C:\Users\J3S5I3J\.dsh\profiles\desktop\package.json` 与 `dist/`；记录当前 link 路径，便于回退。

## 6. 分工（你 / 我）

| 工作 | 负责人 | 说明 |
| --- | --- | --- |
| 测试计划、用例、结果记录 | 我 | 已完成，持续维护 |
| L0/L1 自动化与缺陷修复 | 我 | 已补 2.3.4 白名单/拖拽/主题静态断言；FAIL 当天修 |
| A2 / J1 / J2 安装、升级、回退 | 我执行命令，**你在场确认** | 会替换当前 profile 的 link 安装 |
| B–K 组 GUI 手动用例（P0 优先） | **你** | 40 条 P0 约 65–80 分钟，可分组做 |
| L1–L5 专项 | 你（L2/L3 已 PASS 部分旁注） | L1 的 GUI 部分与 L4/L5 未跑 |
| F3 / H2 真实重启验证 | **你** | 只有你能退出并重开 DSH |
| npm login + 2FA | **你** | 登录后发布命令我可代跑 |
| git push（首次） | **你** | GCM 浏览器登录一次，之后由我推 |
| 市场 fork + PR | **你**（账号） | 我准备 yml 与 PR 文案，你提交 |
| 发布后验证 | 我 | npm / GitHub / 市场三项 |
| 最终 sign-off | **你** | 在 `tests/RESULTS-2.3.4.md` 签字 |

## 7. 时间表

| 日期 | 事项 | 产出 |
| --- | --- | --- |
| 12-02 上午 | 自动化全绿 + 2.3.4 静态面补测（我）；你补 L1 GUI 与 L2/L3 亮色主题 | 2.3.4 专项结论 |
| 12-02 下午 | 你跑 B、C、D 组 P0（约 40 分钟），FAIL 立即报我 | 首轮结果 |
| 12-03 | 你跑 E、F、G、H 组 P0，含 F3/H2 重启；我修 FAIL | P0 全绿 |
| 12-03 晚 | A2/J1/J2 安装升级；打包、commit、tag `v2.3.4` | 发布候选 |
| 12-04 | push、publish、市场 PR（市场 gate 已开放） | 已发布 |
| 12-04 | 发布后验证（K4–K6） | 关闭本轮 |

## 8. 缺陷分级与处理

| 级别 | 定义 | 处理 |
| --- | --- | --- |
| P0 阻断 | 崩溃、数据丢失、只读越权、安装失败、保存/回传错误、主会话被意外唤醒 | 立即停止该组，当天修复并重跑 |
| P1 严重 | 功能不可用但有绕行、布局破坏、历史缺失、模型/附件失败 | 本版修复，或书面接受并记 issue |
| P2 一般 | 文案、间距、非主路径 | 记 issue，不阻塞 |

缺陷记录：用例 ID、实际、期望、复现步骤、截图、DSH 日志时间。截图建议存 `tests/evidence/2.3.4/<ID>.png`；也可直接发聊天，我转录。

## 9. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 2.3.3 保存修复只有自动化覆盖 | 发布后仍报 409 | **F3 必测**：真实重启后保存；失败即阻止发布 |
| 白名单扩大（+`validate_dsh_ui`/`render_ui`） | 误把写工具放进来 | `smoke-routes` 根 guard 断言：两工具放行、read 放行、write/edit/bash 拒绝、主会话不受影响 |
| 拖拽监听依赖 `[data-sidebar-chat]` / `[data-sidebar-right-panel]` | DSH 升级后拖拽失效 | L2/L4 覆盖；升级 DSH 时回归；代码有 `composer` 兜底 |
| 拖拽触发条件（busy/fileBusy、relatedTarget） | 悬停闪烁或忙碌时误加附件 | L4 覆盖 |
| 附件上限 8 / 大文件 base64 | 内存与 UI 卡顿 | L5 覆盖；真实 PDF E4 覆盖 |
| 亮色主题未验 | 发送键/工具行对比度不达标 | L3 必须跑亮色；token 由宿主成对提供 |
| 旧 DSH 缺 `--dsw-alias-button-primary-fill` | 回退色 `#4f6ef7`/`#fff` 仍可用 | engines 已限定 `>=0.2.2-rc.5`；记录回退色 |
| 历史折叠依赖 `data-chat-turn` DOM 标记 | DSH 升级后历史展开失效 | C3/C5 覆盖；DSH 升级时回归 |
| Better Sidebar 自动任务检测 | 侧边对话被当成新 subagent | I1 覆盖；保留 `Side: ` 前缀与 20 秒兜底 |
| 模型 catalog 依赖登录/网络 | E 组误判 | E1/E5 记环境问题；不阻塞其它组 |
| npm scope 不属于本人 | 无法发布 | 发布前 `npm whoami` + 确认 org；必要时改 scope |
| 市场仓库未满 1 天 | PR 被 held | 12-02 12:02 +08 后已开放；held 用同分支推送 + 评论 |
| sandbox 禁止写 `%LOCALAPPDATA%\npm-cache` | `npm pack` EPERM | 所有 npm 命令加 `--cache .tmp/npm-cache` |
| 安装测试替换 link | 开发环境断 | 先备份 profile；J2 记录回退命令 |

## 10. 执行方式

1. 打开 [TEST-CASES.md](TEST-CASES.md)，按组执行；每条用例有步骤与预期。
2. 每完成一组，在聊天里发一行，例如：
   `B 组 PASS 6/6；C4 FAIL：侧边对话把继承历史当成了本轮输入（截图）`
3. 我当天修复并把结果写入 [RESULTS-2.3.4.md](RESULTS-2.3.4.md)。
4. P0 全绿后进入打包与发布；发布动作按 [RELEASE.md](../RELEASE.md) 执行。

## 11. 发布检查单（摘要）

- [ ] G1 自动化全绿（我）
- [ ] G2 tarball 干净安装（A2）
- [ ] G3 P0 100%（你 + 我）
- [ ] G4 P1 ≥90%（你）
- [ ] G5 无未决 P0/P1
- [ ] G6 版本一致 + 工作区干净 + tag `v2.3.4`
- [ ] git push `main` 与 tag（首次你登录 GCM）
- [ ] npm publish `2.3.4`（你 2FA，我可代跑）
- [ ] 市场 PR（你提交）
- [ ] G7 发布后三项验证（我）
- [ ] `tests/RESULTS-2.3.4.md` 签字（你）
