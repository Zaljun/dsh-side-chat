# Market submission PR body / 市场投稿 PR 正文

> 用途：提交 `awesome-dsh-plugin/awesome-dsh-plugin` 的 PR 时，把下面「正文」整段粘进 PR 描述。
> 投稿文件本体：本仓库 `market/Zaljun__dsh-side-chat.yml` → 市场仓库 `data/plugins/Zaljun__dsh-side-chat.yml`。

## 正文

### Summary / 简介

Adds [`@j3s5i3/dsh-side-chat`](https://github.com/Zaljun/dsh-side-chat): a hidden, saveable side chat beside any DSH session. It is seeded from the parent's full conversation, does not write the workspace by default, and delivers a confirmed result one way to the main session. Closing or saving keeps an archived copy.

新增 [`@j3s5i3/dsh-side-chat`](https://github.com/Zaljun/dsh-side-chat)：在任意 DSH 会话旁开一个隐藏、可保存的侧聊。侧聊从父会话的完整对话起步，默认不写工作区，只有你确认后才把结果单向带回父会话；关闭或保存后可在归档页找回。

### Checklist / 自检

- [x] Adds exactly one file: `data/plugins/Zaljun__dsh-side-chat.yml`
- [x] `package.json` declares a `dsh.bundle` manifest (`./cordis.patch.yml`), so `dsh plugin add` can install it
- [x] The repository is at least 1 day old (created 2026-12-01)
- [x] `category: session` — what the plugin is: a conversation surface beside a session, not a tool pack or a UI skin
- [x] `description.en` is one line, ends with a period, and only states what the plugin does
- [x] The repository carries the `dsh-plugin` topic
- [ ] Published to npm (`@j3s5i3/dsh-side-chat@2.6.0`; publish pending), `repository` points back at the GitHub repo; the entry carries an `icon` URL and the repository root declares the six marketplace screenshots in `screenshots.json`
- Diagrams and screenshots: `docs/diagrams/` and `docs/assets/`; the manual is in `docs/guide/`

### Notes / 备注

- Install: `npm i @j3s5i3/dsh-side-chat@2.6.0`, then enable `side-discussion` in the plugin list (see README).
- Diagrams: `docs/diagrams/` (lifecycle + save/close/forward usage; English and Chinese).
- Tested on DSH `0.2.2-rc.5` and `0.2.3-alpha.4`; the package declares `engines.dsh: ">=0.2.2-rc.2 <0.3.0-0"`.
- The default boundary is host-enforced (scoped tool guard), not a prompt instruction; the handoff is an explicit user action with a confirmation dialog and one-way delivery.
