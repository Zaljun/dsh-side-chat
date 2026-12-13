# Side chat 2.7.0 — 过渡版 / Bridge release

> 用途：GitHub Release `v2.7.0` 的正文；发布时整段粘贴（或按语言取用）。
> 标签建议：`v2.7.0`，标题 `Side chat 2.7.0 — DSH 0.2.2 + 0.3.x（过渡版）`。

## 中文

**侧边对话 2.7.0** 是**最后一个同时支持 DSH 0.2.2 与 0.3.x 的版本**；2.8.0 起只服务 0.3.x，
0.2.x 用户请停留在 2.7.x。

### 主要变化

- **一份包，两代宿主**：`engines.dsh` 为 `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1"`。
  0.2.x 由插件提供完整种子（含进行中的回合，冻结为 `interrupted`）；0.3 由 subagent 管理器
  fork 已完成的回合并创建子级。
- **0.3 上恢复模型选择**：0.3 把模型目录移到 `modelController.catalog()`；目录改用新服务
  （保留旧回退），切换按子级归属走 `ctx.subagents.selectModelByUser()` 或 `agent.model.select()`，
  选择写入 `model/selection`，**下一回合生效**。
- **空白新会话恢复入口**：0.3 的欢迎页输入框不再渲染 dock 行，入口同时登记到输入框行。
- **页签去重**：宿主 0.3 自带同名页签，插件启动页改为「开启侧边对话」。
- **保留**：只读边界（宿主 guard 强制）、保存为顶层会话、显式单向回传（告知/委托/提问/继续）、
  归档与检索、离线 CLI。

### 行为差异（重要）

| DSH | 侧聊继承 |
| --- | --- |
| 0.2.x | 完整日志，含进行中的回合（冻结为 `interrupted`） |
| 0.3.x | 只含已完成的回合（宿主按 `turn/end` 切前缀，插件无法自带 seed） |

保存为顶层会话的路径两代一致；从 2.6.0 升级不需要迁移，旧线程仍可打开、继续、保存。

### 安装与升级

- **0.3.x**：Plugins → Add plugin，输入 `@j3s5i3/dsh-side-chat`（装到的就是 2.7.0）。
- **0.2.x**：2.7.x 是最后一个支持版本；2.8.0 发布后请显式安装
  `npm i @j3s5i3/dsh-side-chat@2.7`（或 `legacy` 标签）。
- 本地仓库：`link:<path-to-this-repo>`。

### 验证

- `sidechat.e2e`：0.2.2-rc.2 / 0.2.2-rc.5 / 0.2.3-alpha.4 / 0.3.0-rc.1 各 **44/44**。
- 0.2.2-rc.5 功能面探针：模型选择 10/10、下一回合生效 7/7、冷恢复 4/4、只读+可编辑 7/7、显示审计 11/11。
- 7 个 smoke、公开文档门禁、`npm pack`（21 个文件）均通过。

### 链接

- [README](https://github.com/Zaljun/dsh-side-chat/blob/main/README.md) ·
  [中文 README](https://github.com/Zaljun/dsh-side-chat/blob/main/README.zh.md)
- [CHANGELOG](https://github.com/Zaljun/dsh-side-chat/blob/main/CHANGELOG.md) ·
  [DESIGN](https://github.com/Zaljun/dsh-side-chat/blob/main/DESIGN.md) ·
  [使用指引](https://github.com/Zaljun/dsh-side-chat/blob/main/docs/guide/GUIDE.zh.md)
- [npm](https://www.npmjs.com/package/@j3s5i3/dsh-side-chat)

## English

**Side chat 2.7.0** is the **last release that supports DSH 0.2.2 and 0.3.x**. From 2.8.0 the
plugin serves 0.3.x only; 0.2.x users stay on 2.7.x.

### Highlights

- **One package, two host generations**: `engines.dsh` is
  `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1"`. On 0.2.x the plugin supplies the complete seed
  (including the in-progress turn, frozen as `interrupted`); on 0.3 the subagent manager forks
  completed turns and creates the child.
- **Model selection is back on 0.3**: the catalog moved to `modelController.catalog()`. The plugin
  reads the new service (with the old one as a fallback) and switches a child through
  `ctx.subagents.selectModelByUser()` or `agent.model.select()`. The choice lands in
  `model/selection` and applies to the next turn.
- **The blank-session entry is back**: 0.3's welcome composer no longer renders the dock row, so
  the entry is also registered on the composer input row.
- **Tab guide deduplicated**: 0.3 ships a same-named page, so the plugin launcher is now
  "Start a side chat".
- **Unchanged**: host-enforced read-only boundary, save as a top-level session, explicit one-way
  handoff (inform / delegate / ask / continue), archive and search, offline CLI.

### Behaviour difference

| DSH | What the side chat inherits |
| --- | --- |
| 0.2.x | The complete log, including the turn in progress (frozen as `interrupted`) |
| 0.3.x | Completed turns only (the host cuts the prefix at `turn/end`; a provider cannot supply its own seed) |

The save-as-a-top-level-session path is identical on both. Upgrading from 2.6.0 needs no
migration; existing threads still open, continue and save.

### Install and upgrade

- **0.3.x**: Plugins → Add plugin → `@j3s5i3/dsh-side-chat` (2.7.0).
- **0.2.x**: 2.7.x is the last supported line; once 2.8.0 ships, install
  `npm i @j3s5i3/dsh-side-chat@2.7` (or the `legacy` tag).
- Local checkout: `link:<path-to-this-repo>`.

### Verification

- `sidechat.e2e`: **44/44** on 0.2.2-rc.2, 0.2.2-rc.5, 0.2.3-alpha.4 and 0.3.0-rc.1.
- Feature probes on 0.2.2-rc.5: selector 10/10, applied 7/7, cold reload 4/4, read-only + editable
  7/7, display audit 11/11.
- Seven smoke suites, the public-docs gate and `npm pack` (21 files) pass.

### Links

- [README](https://github.com/Zaljun/dsh-side-chat/blob/main/README.md) ·
  [Chinese README](https://github.com/Zaljun/dsh-side-chat/blob/main/README.zh.md)
- [CHANGELOG](https://github.com/Zaljun/dsh-side-chat/blob/main/CHANGELOG.md) ·
  [DESIGN](https://github.com/Zaljun/dsh-side-chat/blob/main/DESIGN.md) ·
  [Guide](https://github.com/Zaljun/dsh-side-chat/blob/main/docs/guide/GUIDE.en.md)
- [npm](https://www.npmjs.com/package/@j3s5i3/dsh-side-chat)
