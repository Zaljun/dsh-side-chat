# Market submission PR body / 市场投稿 PR 正文

> 状态：2026-12-11 已提交 [PR #22427](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22427)（更新既有条目），等待维护者合并。> 用途：提交 awesome-dsh-plugin/awesome-dsh-plugin 的 PR 时，把下面「正文」整段粘进 PR 描述。
> 投稿文件本体：本仓库 `market/Zaljun__dsh-side-chat.yml` → 市场仓库 `data/plugins/Zaljun__dsh-side-chat.yml`。
> 正文中英各一份；按 PR 模板选择语言，或整段保留双语。

## 正文

### Summary / 简介

**EN** — Adds [`@j3s5i3/dsh-side-chat`](https://github.com/Zaljun/dsh-side-chat): a side chat that doesn't dead-end. It opens a hidden thread beside any DSH session, inherits the full conversation, and keeps the main thread untouched. Quote, paste and attach while you think; then save the thread as a normal top-level session, or send back only the confirmed result. Closing or saving keeps an archived copy.

**中文** — 新增 [`@j3s5i3/dsh-side-chat`](https://github.com/Zaljun/dsh-side-chat)：一条不会开到一半就断掉的侧聊。在任意 DSH 会话旁打开隐藏线程，继承完整对话，不打断主线程；可以引用、粘贴附件；想留下就保存成正式会话，想推进就只把确认过的结果带回主会话。关闭或保存后可在归档页找回。

### Features / 功能

**EN**

- **A real conversation beside the session.** The hidden thread starts from the session's full conversation, including the turn in progress (frozen as `interrupted`), so context is kept without touching the main thread. Quote a selection, paste an image or drop a file while you think.
- **Save or forward — it does not dead-end.** Save writes the whole thread into a normal top-level session (source closes, one writable copy); forward sends one confirmed result back with Inform / Delegate / Ask / Continue. Delivery is one-way; answers stay in the main session.
- **No workspace writes by default, enforced by the Host.** A scoped tool guard and a root guard — not a prompt — keep the thread read-only unless you opt in for that live thread. Closing, saving, or reloading resets it.
- **Archive and revisit.** Closing or saving archives the side chat's own events with a searchable transcript, metadata, and a SHA-256 manifest; old host logs are reclaimed on the next normal start.

**中文**

- **是会话旁的对话，不是一个新任务。** 隐藏线程从会话的完整对话起步（包括进行中的回合，冻结为 `interrupted`），上下文完整，又不打乱主线程；可以引用选段、粘贴图片或附件。
- **能保存，也能回传——不会断在半路。** 保存写入普通顶层会话（源线程关闭，只有一份可写副本）；回传只把确认过的结果带回主会话（告知/委派/提问/继续），回答留在主会话。
- **默认不写工作区，由宿主强制。** 按会话限定的工具白名单与根 guard——不是提示词——保证默认只读；只对当前线程显式开启编辑。关闭、保存或重载后恢复。
- **归档可查。** 关闭或保存时归档侧聊自己的事件，含可检索 transcript、元数据与 SHA-256 清单；旧宿主日志在下一次正常启动时自动回收。

### Install / 安装

- **npm:** Plugins → Add plugin → `@j3s5i3/dsh-side-chat` (2.6.0).
- **Market:** install **Side chat** (publisher **Zaljun**) once the entry is published.
- **npm：** 打开 Plugins → Add plugin，输入 `@j3s5i3/dsh-side-chat`（2.6.0）。
- **市场：** 条目发布后安装 **Side chat**（发布者 **Zaljun**）。

### Compatibility / 兼容性

- DSH Desktop `>=0.2.2-rc.2 <0.3.0-0`; tested on `0.2.2-rc.5` and `0.2.3-alpha.4` (seven smoke suites; GUI e2e 44/44 on both hosts).
- Coexists with Better Sidebar: the launcher registers its own sidebar page kind, and threads are titled `Side: …` so auto-task detection ignores them.

### Screenshots, icon and diagrams / 截图、图标与图

- The gallery has no caption API, so every image carries its own Chinese explanation. The selected scheme (A) is a Chinese storyboard plus five captioned screenshots (1600×1160: title bar + 1600×1000 UI) under docs/assets/market/variants/a/; the root screenshots.json lists six images in story order: storyboard → side chat → forward dialog → handoff card → saved session → main-session execution.
- The archived alternatives are kept for reference: `screenshots.b.json` (4 storyboard-style composites) and `screenshots.c.json` (4 images); see `docs/assets/market/variants/README.md`. The description still switches with the UI language (`description.en` / `description.zh`); only the gallery is Chinese-only.
- The Chinese storyboard (`00-storyboard-zh.png`) leads the gallery and shows the two exits plus quote/attachment details; the English storyboard (`00-storyboard.png`) is used by the English README.
- Motion stays out of the gallery: three English and three Chinese GIFs live under `docs/assets/{en,zh}/gifs/` for the README.
- Lifecycle and save/close/forward diagrams: `docs/diagrams/` (English and Chinese). Manual: `docs/guide/`.

### Scope and boundaries / 范围与边界

- **One-way delivery.** Results and answers stay in the main session; the side chat never receives the answer back.
- **Read-only is a default, not a permanent lock.** Editing is a per-thread opt-in that resets on close/save, plugin reload, or DSH restart.
- **No cross-process or agent-to-agent delivery guarantees.** Acknowledge/ignore, undo, cross-process idempotency, and A2A are intentionally out of scope.
- **Inherited history is the real seeded transcript.** It is hidden by default and revealed by the History control; save/close/forward do not delete the parent session, saved sessions, attachments, or archives.
- **回传单向。** 回答与结果留在主会话，侧聊不会收到回答。
- **只读是默认值，不是永久锁。** 编辑按线程显式开启，关闭/保存、重载插件或重启 DSH 后恢复。
- **不承诺跨进程 / agent 间投递。** 确认/忽略、撤销、跨进程幂等、A2A 刻意不做。
- **继承历史是真实播种的 transcript。** 默认隐藏，用 History 显示；保存/关闭/回传不会删除父会话、已保存会话、附件或归档。

### Checklist / 自检

- [x] Adds exactly one file: `data/plugins/Zaljun__dsh-side-chat.yml`
- [x] `package.json` declares a `dsh.bundle` manifest (`./cordis.patch.yml`), so `dsh plugin add` can install it
- [x] The repository is at least 1 day old (created 2026-12-01)
- [x] `category: session` — a conversation surface beside a session, not a tool pack or a UI skin
- [x] `description.en` is one line, ends with a period, and only states what the plugin does
- [x] The repository carries the `dsh-plugin` topic
- [ ] Published to npm (`@j3s5i3/dsh-side-chat@2.6.0`; publish pending); `repository` points back at the GitHub repo; the entry carries an `icon` URL and the repository root declares the six screenshots in `screenshots.json`
- [x] English and Chinese docs: README, DESIGN, CHANGELOG, RELEASE, guide, detail pages

### Notes / 备注

- Install: `npm i @j3s5i3/dsh-side-chat@2.6.0`, then enable `side-discussion` in the plugin list (see README).
- Tested on DSH `0.2.2-rc.5` and `0.2.3-alpha.4`; `engines.dsh: ">=0.2.2-rc.2 <0.3.0-0"`.
- The default boundary is host-enforced (scoped tool guard), not a prompt instruction; the handoff is an explicit user action with a confirmation dialog and one-way delivery.
- Diagrams: `docs/diagrams/`; guide: `docs/guide/GUIDE.en.md` / `GUIDE.zh.md`.
