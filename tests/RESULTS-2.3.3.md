# SideChat 2.3.3 测试结果

> 被测版本：`@j3s5i3/dsh-side-chat` **2.3.3**（工作区未提交状态）
> 执行日期：2026-12-02
> 环境：Windows 11、DSH Desktop 0.2.2-rc.5、profile `desktop`（link 安装）、Better Sidebar 0.28.2、Node 24.14.0、npm 11.9.0
> 用例与分级见 [TEST-CASES.md](TEST-CASES.md)，计划见 [TEST-PLAN.md](TEST-PLAN.md)。

## 1. 自动化基线（lead 执行）

| 门禁 | 命令 | 结果 | 计数 | 备注 |
| --- | --- | --- | --- | --- |
| 语法 | `node --check index.js client.js tools/*.cjs` | ✅ PASS | 17 个文件 | 无语法错误 |
| Client 激活面 | `node tools/smoke-client.cjs` | ✅ `SMOKE OK (activation)` | 45 ok | 12 effects / 10 slots / 1 tab type / locale |
| 保存回退 | `node tools/smoke-save.cjs` | ✅ `SMOKE OK (save fallback)` | 29 ok | 冷 child + 持久日志、live 优先、缺失/空/损坏日志 409、warn |
| 路由边界 | `node tools/smoke-routes.cjs` | ✅ `SMOKE OK (route boundary)` | 33 ok | 405/404/403/400/413/409 全覆盖 |
| 发布一致性 | `node tools/release-check.cjs` | ✅ `RELEASE CHECK OK (15 files, version 2.3.3)` | 31 ok | manifest/files/bundles/locale/版本/链接/禁词 |
| 打包 | `npm pack --dry-run --cache .tmp/npm-cache` | ✅ PASS | 15 files | tarball 68,883 B / unpacked 233,992 B |
| tarball 可导入 | 解包后 `node --check` + `import()` | ✅ PASS | — | inject = 6 个宿主服务 |
| 发布预演 | `npm publish --dry-run --cache .tmp/npm-cache` | ✅ PASS | — | latest + public，未实际发布 |
| registry 状态 | `npm view @j3s5i3/dsh-side-chat version` | ⛔ 未发布 | — | E404（截至 2026-12-02 00:44） |

**结论**：L0/L1 自动化门禁全部通过；可进入 L2 手动 GUI 测试。

## 2. 手动进度（Zaljun 执行）

| 组 | 用例数 | P0 | P1 | P2 | 状态 | 最后更新 |
| --- | --- | --- | --- | --- | --- | --- |
| A 安装与加载 | 5 | 2 | 3 | 0 | ⏳ 待执行 | — |
| B 入口与创建 | 6 | 5 | 1 | 0 | ⏳ 待执行 | — |
| C 继承与历史 | 5 | 4 | 1 | 0 | ⏳ 待执行 | — |
| D 只读与对话 | 9 | 7 | 2 | 0 | ⏳ 待执行 | — |
| E 模型与附件 | 5 | 2 | 2 | 1 | ⏳ 待执行 | — |
| F 保存 | 6 | 5 | 1 | 0 | ⏳ 待执行 | — |
| G 回传 | 8 | 4 | 4 | 0 | ⏳ 待执行 | — |
| H 重启与恢复 | 4 | 2 | 2 | 0 | ⏳ 待执行 | — |
| I 共存 | 3 | 1 | 2 | 0 | ⏳ 待执行 | — |
| J 升级与回退 | 3 | 1 | 2 | 0 | ⏳ 待执行 | — |
| K 发布 | 6 | 5 | 1 | 0 | ⏳ 待执行 | — |
| **合计** | **60** | **38** | **21** | **1** | **0/60** | 2026-12-02 |

> 执行人每完成一组，在聊天里发：`X 组 PASS n/n；失败项：ID + 现象 + 截图`。lead 更新本表与缺陷记录。

## 3. 缺陷记录

| ID | 级别 | 用例 | 现象 | 期望 | 状态 | 修复提交 |
| --- | --- | --- | --- | --- | --- | --- |
| OBS-01 | P2 | 只读边界 | 侧边对话白名单不含 `validate_dsh_ui`，side chat 无法校验要发出的 dsh-ui | 只读校验工具应可用，或在文档明确不支持 | 待评估 | — |
| — | — | — | 其余暂无 | — | — | — |

## 4. 发布动作状态

| 动作 | 状态 | 前置 | 负责人 |
| --- | --- | --- | --- |
| 2.3.3 本地提交 | ⏳ 未提交 | 手动 P0 通过 | lead |
| tag `v2.3.3` | ⏳ 未打 | 提交完成 | lead |
| GitHub push | ⛔ 未推送 | GCM 登录 | 你 → lead |
| npm publish | ⛔ 未发布 | `npm login` + scope 确认 | 你 → lead |
| 市场 PR | ⛔ 未提交 | 仓库满 1 天（12-02 12:02 +08） | 你 |
| 发布后验证 | ⏳ 待开始 | 以上完成 | lead |

## 5. 结论与签字

- 自动化：✅ 通过（2026-12-02）
- 手动 P0：⏳ 0/38
- 已知限制：见 README「Known limitations」；本轮不覆盖 legacy managed 线程、非 Windows、rc.5 之外版本。
- 发布建议：**暂不发布**，待 P0 全绿 + F3 重启保存实测通过。

签字：________________（Zaljun）  日期：__________
