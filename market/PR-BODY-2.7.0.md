# 市场条目更新 PR（2.7.0）/ Market entry update PR

> 状态：2026-12-14 已提交 [PR #22829](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22829)，等待维护者合并。上一次是 2026-12-11 的 [PR #22427](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22427)（2.6.0 的条目更新，已合并）。
> 用途：把下面「正文」粘进 awesome-dsh-plugin 的 PR 描述。
> 投稿文件本体：本仓库 `market/Zaljun__dsh-side-chat.yml` → 市场仓库 `data/plugins/Zaljun__dsh-side-chat.yml`。
> 这次只改 `description.en` / `description.zh` 两行，其余字段不动。

## 正文

### Summary / 简介

**EN** — Updates the **description** of the existing `Zaljun/dsh-side-chat` entry for release 2.7.0. The old text says the side chat "inherits the full conversation"; on DSH 0.3 the host forks completed turns only, so the wording is now "the inherited context". No URL, name, category, icon or gallery changes.

**中文** — 为 2.7.0 更新既有 `Zaljun/dsh-side-chat` 条目的**描述文字**。旧文案写「继承完整上下文」；在 DSH 0.3 上宿主只 fork 已完成的回合，因此改为「继承会话上下文」。URL、名称、分类、图标与画廊均不变。

### Diff / 改动

```diff
-  en: "A side chat that doesn't dead-end: keep the full context, quote and attach while you think, then save it as a real session or send back only the result you confirm."
-  zh: '不是开到一半就断掉的侧聊：继承完整上下文，引用、附件随手可用；想留下就保存成正式会话，想推进就只把确认过的结果带回主会话。'
+  en: "A side chat that doesn't dead-end: keep the inherited context, quote and attach while you think, then save it as a real session or send back only the result you confirm."
+  zh: '不是开到一半就断掉的侧聊：继承会话上下文，引用、附件随手可用；想留下就保存成正式会话，想推进就只把确认过的结果带回主会话。'
```

### Compatibility / 兼容性

- 2.7.0 is the **bridge release**: it serves DSH `0.2.2` line (`>=0.2.2-rc.2`, `<0.3.0`) **and** `0.3.x`.
  2.8.0 and later target `0.3.x` only; 0.2.x users stay on 2.7.x.
- Verified with the GUI suite (44/44) on `0.2.2-rc.2`, `0.2.2-rc.5`, `0.2.3-alpha.4` and `0.3.0-rc.1`.
- 2.7.0 是**过渡版**：同时支持 DSH `0.2.2` 线（`>=0.2.2-rc.2`，`<0.3.0`）与 `0.3.x`；
  2.8.0 起只服务 `0.3.x`，0.2.x 用户停在 2.7.x。
- GUI 套件在 `0.2.2-rc.2`、`0.2.2-rc.5`、`0.2.3-alpha.4`、`0.3.0-rc.1` 上各 44/44。

### Links / 链接

- Plugin: https://github.com/Zaljun/dsh-side-chat
- npm: https://www.npmjs.com/package/@j3s5i3/dsh-side-chat
- Release notes: https://github.com/Zaljun/dsh-side-chat/releases/tag/v2.7.0
