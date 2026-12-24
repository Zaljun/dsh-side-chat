# Side chat 2.7.1 — DSH 0.4 compatibility / DSH 0.4 兼容修补

> 用途：GitHub Release `v2.7.1` 的正文。

## 中文

**侧边对话 2.7.1** 是 2.7 线的兼容修补版，为 DSH 0.4.0 线加入支持，同时继续支持
DSH 0.2.2、0.3.x。发布时 npm 上的 0.4.0 线可供实测的是 `0.4.0-alpha.1`。

### 兼容与修复

- **兼容 DSH 0.4.0 线**：`engines.dsh` 现为
  `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`，覆盖后续 0.4.x，
  并保留 0.2.2 线与 0.3.x。
- **修复 0.4 上创建侧聊返回 500**：带历史的会话改用可写 SessionData +
  `agents.createFromData()`；0.2.x 保留旧 `agents.create()` 回退。
- **修复 0.4 上「回传到主会话」按钮不显示**：适配移除 `ChatSnapshot.legacy` 后的
  keyed ChatSnapshot（`order` + `nodes.get()`），继续兼容 0.3 的旧节点形状。
- **修复 0.3.0-rc.4 的空侧聊保存守卫**：在新会话创建路径显式补上 inherited-cut marker。
- 子代理提供方移除已废弃的 `outputSchema` 能力声明。

### 验证

- `sidechat.e2e`：DSH `0.4.0-alpha.1`、`0.3.0-rc.4`、`0.3.0-rc.2`、`0.2.2-rc.2`
  上各 **44/44**。
- 0.4.0-alpha.1 功能探针：模型选择 10/10、下一回合模型 7/7、冷恢复 4/4、
  只读/可编辑 7/7、显示审计 11/11。
- 8 个 smoke、公开文档与发布检查、`npm pack` 均通过；打包后的
  `j3s5i3-dsh-side-chat-2.7.1.tgz` 在全新 0.4 profile 安装后同样 44/44。

### 安装与升级

- DSH 插件页：Plugins → Add plugin → `@j3s5i3/dsh-side-chat`（安装 2.7.1）。
- 0.2.x / 0.3.x 用户可直接升级；没有迁移步骤。0.2.x 用户继续留在 2.7.x 线。

### 链接

- [README](https://github.com/Zaljun/dsh-side-chat/blob/main/README.md) ·
  [中文 README](https://github.com/Zaljun/dsh-side-chat/blob/main/README.zh.md)
- [CHANGELOG](https://github.com/Zaljun/dsh-side-chat/blob/main/CHANGELOG.md) ·
  [DESIGN](https://github.com/Zaljun/dsh-side-chat/blob/main/DESIGN.md)
- [npm](https://www.npmjs.com/package/@j3s5i3/dsh-side-chat)

## English

**Side chat 2.7.1** is a compatibility patch for the 2.7 line. It adds support for the
DSH 0.4.0 line while keeping DSH 0.2.2 and 0.3.x supported. At release time,
`0.4.0-alpha.1` was the published package available for the 0.4.0 line.

### Compatibility and fixes

- **DSH 0.4.0 line support**: `engines.dsh` is now
  `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`, covering later 0.4.x
  while retaining 0.2.2-line and 0.3.x support.
- **Fixed side-chat creation returning 500 on 0.4**: seeded conversations now use
  writable SessionData and `agents.createFromData()`; DSH 0.2.x keeps its old
  `agents.create()` fallback.
- **Fixed the missing “Forward to main chat” action on 0.4**: adapted to the keyed
  ChatSnapshot (`order` + `nodes.get()`) after `ChatSnapshot.legacy` was removed,
  while remaining compatible with the earlier 0.3 node shape.
- **Fixed the empty-side-chat save guard on 0.3.0-rc.4**: the new creation path now
  writes the inherited-cut marker explicitly.
- The subagent provider drops the retired `outputSchema` capability declaration.

### Verification

- `sidechat.e2e`: **44/44** each on DSH `0.4.0-alpha.1`, `0.3.0-rc.4`, `0.3.0-rc.2`
  and `0.2.2-rc.2`.
- DSH 0.4.0-alpha.1 probes: selector 10/10, applied model 7/7, cold reload 4/4,
  read-only/editable 7/7, display audit 11/11.
- Eight smoke suites, public-docs and release gates, and `npm pack` all pass. The
  packed `j3s5i3-dsh-side-chat-2.7.1.tgz` also passes 44/44 in a clean 0.4 profile.

### Install and upgrade

- DSH Plugins: Plugins → Add plugin → `@j3s5i3/dsh-side-chat` (installs 2.7.1).
- DSH 0.2.x / 0.3.x users can upgrade directly; no migration steps. 0.2.x users stay
  on the 2.7.x line.
