# SideChat 2.3.3 发布测试计划

> 适用版本：`@j3s5i3/dsh-side-chat` **2.3.3**（含「持久日志保存」修复）
> 制定日期：2026-12-02
> 执行：Zaljun（GUI 手动）+ lead agent（自动化、打包、发布操作）
> 状态：**自动化基线已完成；手动用例待执行**

## 1. 目标

在公开发布（GitHub / npm / 插件市场）前，用可复现的检查证明：

1. 插件能被正常安装、加载、卸载，版本与文档一致；
2. 核心链路可用：入口、创建、完整继承、只读边界、对话、模型、附件、保存；
3. 2.3.3 的持久日志保存修复在**真实重启**后成立，且不破坏旧数据；
4. 回传（handoff）不越权、不误唤醒主会话；
5. 与 Better Sidebar、内置 subagent 共存；
6. 发布产物（npm tarball）内容正确、可安装、可回退。

## 2. 范围

| 组 | 内容 | 用例数 |
| --- | --- | --- |
| A | 安装、加载、语言 | 5 |
| B | 入口与创建 | 6 |
| C | 继承与会话历史 | 5 |
| D | 只读边界与对话 | 9 |
| E | 模型与附件 | 5 |
| F | 保存 | 6 |
| G | 回传（handoff） | 8 |
| H | 页面刷新 / DSH 重启后的恢复 | 4 |
| I | 与其它插件共存 | 3 |
| J | 升级与回退 | 3 |
| K | 发布产物与发布动作 | 6 |
| **合计** | | **60** |

**范围外**（本版不阻塞发布，需在 README「Known limitations」保持说明）：

- 2.0 之前创建的 legacy managed 线程的 `subagent-settled` 问题；
- 非 Windows 平台（本轮无测试环境）；
- DSH 0.2.2-rc.5 以外的版本（另立兼容矩阵，见 §9）；
- 技能选择、持久化编辑 opt-in 等 PLAN.md 中明确 out of scope 的功能。

## 3. 退出标准（发布门禁）

全部满足才可发布：

- **G1 自动化**：`release-check`、`smoke-client`、`smoke-save`、`smoke-routes` 全绿；`npm pack` 与 `npm publish --dry-run` 通过。
- **G2 安装**：npm tarball 在干净 profile（或卸载后重装）安装成功，A2 通过。
- **G3 手动 P0**：38 条 P0 **100% PASS**。
- **G4 P1**：21 条 P1 至少 90% PASS，未通过项有书面接受理由；P2 可记 issue。
- **G5 缺陷**：无未决 P0/P1 缺陷；P0 缺陷修复后必须重跑对应组与自动化。
- **G6 一致性**：`package.json` / README / DESIGN / CHANGELOG / `market` 条目版本一致；工作区干净；tag `v2.3.3` 已打。
- **G7 发布后**：npm `latest === 2.3.3`；GitHub tag/release 存在；市场 PR 已提交。

## 4. 测试级别

| 级别 | 方式 | 覆盖 | 负责 |
| --- | --- | --- | --- |
| L0 静态与包 | 自动（node 脚本） | 语法、manifest、files、版本、locale、链接、禁词、pack、publish dry-run、tarball 解包 | lead |
| L1 宿主契约 | 自动（假件驱动真实 `apply(ctx)`） | 路由边界、save 回退、client 激活面 | lead |
| L2 GUI 功能 | 手动（真实 DSH） | A–J 组 | Zaljun |
| L3 发布 | 半自动 | npm / GitHub / 市场 | 共同 |

## 5. 环境

| 编号 | 环境 | 用途 | 备注 |
| --- | --- | --- | --- |
| E1 | 本机：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`、link 安装、Better Sidebar 0.28.2 已装、Node 24.14 | A1、B–J 组 | 当前环境，默认执行环境 |
| E2 | 干净 profile 或临时机器：只有 base + 本插件 tarball | A2、J1、J2 | 若无法新建 profile，则卸载后从 tarball 重装；先备份 |
| E3 | 发布环境：npm 账号（2FA）、GitHub（GCM）、市场 fork | K 组 | 凭证只在本人终端输入 |

**测试数据**：新建一个一次性会话，准备 1 张图片、1 个 ≤10 MB PDF、一段含工具调用的历史；不要用重要工作区。

**备份**：动 profile 前备份 `C:\Users\J3S5I3J\.dsh\profiles\desktop\package.json` 与 `dist/`；记录当前 link 路径，便于回退。

## 6. 分工（你 / 我）

| 工作 | 负责人 | 说明 |
| --- | --- | --- |
| 测试计划、用例、结果记录 | 我 | 已完成，持续维护 |
| L0/L1 自动化与缺陷修复 | 我 | 每组 FAIL 当天修 |
| A2 / J1 / J2 安装、升级、回退 | 我执行命令，**你在场确认** | 会替换当前 profile 的 link 安装 |
| B–H 组 GUI 手动用例（P0 优先） | **你** | 38 条 P0 约 60–75 分钟，可分组做 |
| F3 / H2 真实重启验证 | **你** | 只有你能退出并重开 DSH |
| npm login + 2FA | **你** | 登录后发布命令我可代跑 |
| git push（首次） | **你** | GCM 浏览器登录一次，之后由我推 |
| 市场 fork + PR | **你**（账号） | 我准备 yml 与 PR 文案，你提交 |
| 发布后验证 | 我 | npm / GitHub / 市场三项 |
| 最终 sign-off | **你** | 在 `tests/RESULTS-2.3.3.md` 签字 |

## 7. 时间表

| 日期 | 事项 | 产出 |
| --- | --- | --- |
| 12-02 上午 | 你跑 B、C、D 组 P0（约 40 分钟），FAIL 立即报我 | 首轮结果 |
| 12-02 下午 | 我修 FAIL + 回归；你跑 E、F、G、H 组 P0，含 F3/H2 重启 | P0 全绿 |
| 12-02 晚 | A2/J1/J2 安装升级；打包、commit、tag `v2.3.3` | 发布候选 |
| 12-03 | push、publish、市场 PR（gate 已于 12-02 12:02 后开放） | 已发布 |
| 12-03 | 发布后验证（K4–K6） | 关闭本轮 |

## 8. 缺陷分级与处理

| 级别 | 定义 | 处理 |
| --- | --- | --- |
| P0 阻断 | 崩溃、数据丢失、只读越权、安装失败、保存/回传错误、主会话被意外唤醒 | 立即停止该组，当天修复并重跑 |
| P1 严重 | 功能不可用但有绕行、布局破坏、历史缺失、模型/附件失败 | 本版修复，或书面接受并记 issue |
| P2 一般 | 文案、间距、非主路径 | 记 issue，不阻塞 |

缺陷记录：用例 ID、实际、期望、复现步骤、截图、DSH 日志时间。截图建议存 `tests/evidence/2.3.3/<ID>.png`；也可直接发聊天，我转录。

## 9. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 2.3.3 保存修复只有自动化覆盖 | 发布后仍报 409 | **F3 必测**：真实重启后保存；失败即阻止发布 |
| 历史折叠依赖 `data-chat-turn` DOM 标记 | DSH 升级后历史展开失效 | C3/C5 覆盖；DSH 升级时回归 |
| Better Sidebar 自动任务检测 | 侧边对话被当成新 subagent | I1 覆盖；保留 `Side: ` 前缀与 20 秒兜底 |
| 模型 catalog 依赖登录/网络 | E 组误判 | E1/E5 记环境问题；不阻塞其它组 |
| 图片理解依赖模型能力 | E3 失败 | 允许 N/A，记模型名 |
| npm scope 不属于本人 | 无法发布 | 发布前 `npm whoami` + 确认 org；必要时改 scope |
| 市场仓库未满 1 天 | PR 被 held | 12-02 12:02 +08 后再提；held 用同分支推送 + 评论 |
| sandbox 禁止写 `%LOCALAPPDATA%\npm-cache` | `npm pack` EPERM | 所有 npm 命令加 `--cache .tmp/npm-cache` |
| 安装测试替换 link | 开发环境断 | 先备份 profile；J2 记录回退命令 |
| DSH 版本仅 rc.5 | 兼容性未知 | README 已写最低版本；后续补 rc.6 矩阵 |

## 10. 执行方式

1. 打开 `tests/TEST-CASES.md`，按组执行；每条用例有步骤与预期。
2. 每完成一组，在聊天里发一行，例如：
   `B 组 PASS 6/6；C4 FAIL：侧边对话把继承历史当成了本轮输入（截图）`
3. 我当天修复并把结果写入 `tests/RESULTS-2.3.3.md`。
4. P0 全绿后进入打包与发布；发布动作按 `RELEASE.md` 执行。

## 11. 发布检查单（摘要）

- [ ] G1 自动化全绿（我）
- [ ] G2 tarball 干净安装（A2）
- [ ] G3 P0 100%（你 + 我）
- [ ] G4 P1 ≥90%（你）
- [ ] G5 无未决 P0/P1
- [ ] G6 版本一致 + 工作区干净 + tag `v2.3.3`
- [ ] git push `main` 与 tag（首次你登录 GCM）
- [ ] npm publish `2.3.3`（你 2FA，我可代跑）
- [ ] 市场 PR（你提交）
- [ ] G7 发布后三项验证（我）
- [ ] `tests/RESULTS-2.3.3.md` 签字（你）
