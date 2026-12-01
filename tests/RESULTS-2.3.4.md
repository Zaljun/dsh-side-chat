# 2.3.4 验证记录（2026-12-02）

环境：Windows / DSH Desktop 0.2.2-rc.5 / 插件 `@j3s5i3/dsh-side-chat@2.3.4`
以 `link:` 安装自本仓库（profile `package.json` 第 6 行）。

## 自动化门禁（本机）

| 命令 | 结果 |
| --- | --- |
| `node --check index.js` | 通过 |
| `node --check client.js` | 通过 |
| `node tools/smoke-client.cjs` | `SMOKE OK (activation)` |
| `node tools/smoke-save.cjs` | `SMOKE OK (save fallback)` |
| `node tools/smoke-routes.cjs` | `SMOKE OK (route boundary)` |
| `node tools/release-check.cjs` | `RELEASE CHECK OK (15 files, version 2.3.4)` |

## 用户手动验证（暗色主题，应用重启 + 页面刷新后）

| # | 用例 | 预期 | 结果 |
| --- | --- | --- | --- |
| 1 | 发送键可读性 | 输入框有文字时按钮文字清晰可读 | **PASS**：暗色白底黑字、亮色黑底白字，与 DSH 主按钮一致（不是蓝色） |
| 2 | 面板任意位置拖拽 | 文件拖到侧边对话对话区/输入框均可加附件；主会话拖拽不受影响 | **PASS**：只作用于 side chat，可区分主会话 |
| 3 | 工具行风格统一 | 只读 / 历史 / 保存 / 模型 / 思考强度 同一尺寸与 hover 反馈 | **PASS** |

## 说明与残余项

- 发送键最终采用的是宿主主按钮 token 对
  （`--dsw-alias-button-primary-fill` + `--dsw-alias-label-primary-foreground`），
  所以观感是“白底黑字 / 黑底白字”，而非品牌蓝；这是 DSH 自身主按钮的样式。
- `validate_dsh_ui` / `render_ui` 已加入 `READ_ONLY_TOOLS`（index.js:217-240），
  由 `smoke-client` 覆盖注册面；在 side chat 内实际输出 GenUI 围栏仍建议下一轮
  对话顺手验一次。
- 拖拽监听挂在 `[data-sidebar-chat]`（回退 `[data-sidebar-right-panel]`）上，
  capture 阶段运行，宿主自己的文件拖拽拦截器不会吞掉事件；按 tab 隔离。
- 未覆盖：亮色主题下三项的目视检查（用户只报了暗色；代码用成对 token，理论上
  随主题切换）。
