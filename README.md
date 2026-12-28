# Side chat

**English** · [中文](https://github.com/Zaljun/dsh-side-chat/blob/main/README.zh.md)

Open a hidden side chat beside a DSH session. It starts from the session's
visible history — on DSH 0.2.x the complete log, including the turn in progress
(frozen as `interrupted`); on 0.3.x and the 0.4.0 line the completed turns the host
forks — and can be saved as a normal top-level session. Unlike a plain
side chat, it does not dead-end: save the thread as a real session, or forward
only the confirmed result back to the main thread.

Version **2.7.2**; see [CHANGELOG.en.md](https://github.com/Zaljun/dsh-side-chat/blob/main/CHANGELOG.en.md) for the change history.

> This is **2.7.2**, a compatibility patch on the 2.7 line. It supports DSH 0.2.2,
> 0.3.x and the 0.4.0 line (GUI-verified on `0.4.0-rc.1`; `0.4.0-alpha.1` and
> `0.4.0-alpha.2` remain compatible).
> 2.8.0 and later drop the 0.2.x path, so 0.2.x users should stay on 2.7.x.

![Animated demo: open a side chat, reveal the inherited history, ask a question and get an answer](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/en/gifs/sidechat.gif)

Read the [three-scene guide](https://github.com/Zaljun/dsh-side-chat/blob/main/docs/guide/GUIDE.en.md)
([中文](https://github.com/Zaljun/dsh-side-chat/blob/main/docs/guide/GUIDE.zh.md)) for a
walkthrough of side chat, save and forward.

## Compatibility

| DSH | Plugin | Status |
| --- | --- | --- |
| 0.2.2 line (≥0.2.2-rc.2, <0.3.0) | 2.7.x (2.6.x also works) | Final line for 0.2.x |
| 0.3.0-rc.1 – 0.3.x | 2.7.0 and later | Supported |
| 0.4.0 line (`0.4.0-rc.1` / `0.4.0-alpha.1` / `0.4.0-alpha.2` tested) | 2.7.2 | Current 0.4 preview |

`engines.dsh` is `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`.
The 44-check GUI suite passes on 0.4.0-rc.1, 0.4.0-alpha.2, 0.4.0-alpha.1, 0.3.0-rc.4 and
0.3.0-rc.2; the 0.2.2-rc.2 legacy path is rechecked as well. On 0.4.0-rc.1 the
model/read-only/cold-recovery/UI probes (39 checks) and the 48 targeted checks for
stop release, boot reclamation, permanent deletion and `QuoteSummary` also pass;
the same targeted group passed on 0.4.0-alpha.2. Earlier 2.7.0 runs covered
0.2.2-rc.5, 0.2.3-alpha.4 and 0.3.0-rc.1. Once 2.8.0 ships, install 2.7.x
explicitly on 0.2.x: `npm i @j3s5i3/dsh-side-chat@2.7`.

## At a glance

- **A real conversation beside the session, not a new task.** A hidden thread
  starts from the session's history (the complete log on 0.2.x, completed turns
  from 0.3); the main thread stays untouched. Quote, paste and attach while you
  think.
- **No workspace writes by default.** The boundary is enforced by the Host with a
  scoped tool guard and a root guard, not by a prompt. The composer badge opts a
  live thread into editing; closing, saving or reloading resets it.
- **Save as a normal top-level session.** The source thread is marked saved and
  closed, so there is only one writable copy.
- **Forward one confirmed result.** Inform / Delegate / Ask / Continue; nothing is
  delivered until you confirm, delivery is one-way, and answers stay in the main
  session.
- **Archive and revisit.** Closing or saving archives the side chat's own events
  with a searchable transcript, metadata and a SHA-256 manifest; old host logs
  are reclaimed on the next normal DSH start.

## Install

Requires DSH Desktop on the **0.2.2 line** (`>=0.2.2-rc.2`, `<0.3.0`), **0.3.x**, or the
**0.4.0 line** (`0.4.0-rc.1` / `0.4.0-alpha.1` / `0.4.0-alpha.2` tested) — see [Compatibility](#compatibility).
On 0.2.x, stay on 2.7.x once 2.8 ships.

- **npm**: open Plugins → Add plugin and enter `@j3s5i3/dsh-side-chat`.
  The unscoped name `dsh-side-chat` belongs to a different project.
- **Plugin market**: open Plugins and install **Side chat** (publisher
  `Zaljun`) once the market entry is published.
- **Local checkout**: add this repository as a bundle in a profile, e.g.
  `link:<path-to-this-repo>`.

## Start

Use the side-chat control on the latest assistant action row, immediately to
the left of the branch control above the composer. In a completely blank
session (no reply yet) the control falls back to the composer's ambient row.
Pressing it immediately creates an empty hidden thread and opens it with the
same conversation UI used for the rest of its life: the composer is docked at
the bottom, and the read-only/history/save/model controls are visible from the
start. Type the first question there; the first prompt names the thread.

The Sidebar guide entry opens a short “Opening the side chat…” page that
auto-creates the same empty thread and replaces itself with it.

## Screenshots

![Storyboard: think in a side chat with the session context; forward one confirmed result; or save the thread as a real session](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/market/00-storyboard.png)

![A side chat open beside the main session, with the inherited history folded and the save/forward controls visible](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/market/01-side-chat.png)

![Forward to main session dialog in Delegate mode, with task, acceptance criteria, summary and the confirmation checkbox](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/market/03-forward-dialog.png)

> The marketplace gallery is Chinese-only (the gallery has no caption or per-language variant); the screenshots above are the English UI used by this README.

## Diagrams

Lifecycle of a side chat (open → closing → closed, plus release, cold resume,
archive retry, and final cleanup):

![Side chat lifecycle: Open, Closing and Closed thread states; Released can cold-resume; Closed archives own events, may retry, then is reclaimed automatically on the next normal start; only legacy threads need explicit cleanup](docs/diagrams/sidechat-lifecycle-en.png)

Where save, close, and forward take you (and when to choose each):

![Usage flow: open the side chat, ask or continue, then choose save, close, or forward; save creates a top-level session, close archives, forward delivers one confirmed result to the main session](docs/diagrams/sidechat-usage-en.png)

Chinese versions: [lifecycle](docs/diagrams/sidechat-lifecycle.png) /
[usage](docs/diagrams/sidechat-usage.png).

## No workspace writes by default

A side chat is a conversation-first, read-only workspace. The Host enforces
this with a scoped tool guard and a root guard; it is not just a prompt:

- allowed: conversation and read/search tools (`read`, `grep`, `glob`,
  `web_search`, `web_fetch`, session search, images, skills, asking the user,
  `list_agents`, `list_subagent_models`, job listing, workspace dependencies,
  `get_goal`), plus the answer-surface tools `validate_dsh_ui` and `render_ui`;
- denied: `edit`, `write`, `bash`, terminal tools, `send_message`, subagents,
  workflows, schedules, tasks, goal changes, Office writes, job output,
  runtime inspection, and any tool not on the allowlist.

The sub-session composer shows a **No workspace writes** badge. Click it to opt in
to editing for that thread: a native confirmation appears, the Host requires
`confirmed: true`, and the default read-only boundary is lifted for that child
only until you click it again, close or save the thread, or restart DSH
(shared team task board tools `team_task_*` remain denied even while editing is
enabled).
**Save** still creates a top-level session, which is not restricted.

## Runtime

New side chats use an independent runtime owned by this plugin, not the
managed-subagent path:

- the Host creates a normal hidden Session/Agent (`origin: "subagent"` plus
  `parentSession`) seeded from the inherited history prefix (the complete log on
  0.2.x; completed turns on 0.3), with its own `subagent/descriptor` appended
  after the inherited boundary;
- the Host owns **create/prompt/stop/save/models/set-editable**, the lifecycle
  routes (**presence/close/status**), the read-only **transcript** route, and the
  **archive** routes, and calls the child Agent directly; completion never
  becomes a `subagent-settled` notice in the main session;
- a persisted hidden thread is cold-resumed with `agents.resume(...)` plus the
  parent preset, so an already-open side chat can continue after a DSH restart;
- the client renders a custom composer for that thread: send, stop, save,
  read-only/edit toggle, history fold, model + reasoning-effort selectors, and
  attachments (images/files through the Host attachment service); attachments
  can be dropped anywhere in the side chat pane (same `addFiles` path, 8-item
  cap), and the send button uses the host's primary-button tokens so it stays
  readable in both themes;
- the composer keeps a per-thread **text draft** across tab switches and page
  reloads, and clears it only after a successful send. Attachments are stashed
  in memory for the open page (a tab switch keeps them, a reload drops them),
  matching the host composer; a new side chat never inherits an older draft;
- selecting message text shows the host's **Quote text** action. The composer is
  a contenteditable surface, so the selection becomes an **inline** quote chip at
  the caret — the host `QuotePreview` shape (`“` mark, blue text, one line with
  an ellipsis, `×` on hover) that sits in the same text flow as your sentence and
  can be mixed with other text and quotes. On send the draft is serialized with
  the host's own quote rules (blank line between blocks, `> ` on every line), so
  the Host renders a native quote in the user message. At most 8 quotes per
  draft, 8,000 characters each (clipping auto-closes unclosed code fences or
  `$$` math blocks, and supports `0.4.0-alpha.2` `QuoteSummary` previews); the
  draft (text + quotes) is per child and survives tab switches and reloads;
- the child's durable title starts with `Side: `, which keeps Better Sidebar's
  auto-task detector from treating it as a new subagent; a 20-second tab-close
  fallback is also installed;
- older threads created before 2.0 still use the legacy managed-subagent
  composer and its settlement-delivery limitation.

2.7.2 is exercised by eight smoke suites (including `0.4.0-alpha.2` lifecycle,
persistence-deletion, quote-clipping, `QuoteSummary`, and team-task isolation
assertions); the 44-check GUI suite and feature probes were verified on
`0.4.0-rc.1`, `0.4.0-alpha.2`, `0.4.0-alpha.1`, `0.3.0-rc.4`, `0.3.0-rc.2`, and
`0.2.2-rc.2`, with additional targeted regressions for quotes, stop release, boot
reclamation and permanent deletion on `0.4.0-rc.1`. Skill selection is not offered in the
composer (the child skill catalog is often empty; the `skill` tool remains available to the model).

## Save

The sub-session composer has a **Save** control. It writes the whole thread
into a normal, top-level Session in the same workspace and opens it. Saving
marks the source thread `savedAs` and closes it, so there is only one writable
copy; saving the same thread again returns the existing branch instead of
duplicating it. New threads are persisted as ordinary hidden sessions and the
Host keeps no extra mirror.

![Animated: save the side chat and switch between the saved session and the main session](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/en/gifs/save.gif)

## Inherited history

The child chat hides the inherited seed turns by default; only the child's own
turns are shown. The **History** control in the sub-session composer reveals
them again. The Host computes the child's first own turn from the seed boundary
and the client applies a per-child, turn-scoped display rule, so opening the
chat no longer floods the panel with the whole parent transcript.

## Storage maintenance

Side chats are hidden sessions. When one is closed (or saved, which closes the
source), the plugin archives the side chat's **own events** (not a second copy
of the parent) under `<DSH_HOME>/side-discussion/archive/<childId>/`, including
a searchable transcript, metadata, and SHA-256 manifest. Saved top-level
sessions, parent sessions, attachments, and archives are never deleted by this
path.

The archived threads are searchable from the right-sidebar archive page
(**Side chat archive** / **侧聊归档**). The page shows the host-generated title
when available, otherwise the first real user question; old archives with the
initial `Side: New thread` metadata are displayed correctly immediately and are
migrated in the background on startup.

Host logs are reclaimed automatically on the **next normal DSH start**:

1. Close a side chat (or save it; the source closes).
2. Archive is written and verified; the row is marked `pendingDelete`.
3. On the next start, the plugin removes the old side-chat host log and its
   projection cache (using `sessionPersistence.reserveDeletion()` on DSH
   `0.4.0-alpha.2+` so the SQLite search index updates immediately, with direct
   removal fallback on older hosts); the archive remains. If the process crashed
   earlier, the same startup pass resumes. No terminal command is required.

Old side chats without a plugin state row are archived as **legacy** entries on
startup but are **not** deleted automatically; use the archive page's explicit
cleanup button to schedule deletion on the next start.

The offline CLI remains as a manual recovery/escape hatch:

```bash
dsh-side-chat-prune --dry-run
dsh-side-chat-prune --apply --yes --force --process-name "DeepSeek Harness"
```

It skips archive-managed rows and preserves unknown state fields. On DSH
`0.4.0-alpha.2+`, offline removals made by this CLI are reconciled automatically
by the SQLite session search index on the next startup. See
[DESIGN.en.md](https://github.com/Zaljun/dsh-side-chat/blob/main/DESIGN.en.md) for the archive layout and the CLI contract.

## Forward

On a finalized reply that belongs to the side chat, use **Forward to main
session**. The dialog has four modes in this order: **Inform → Delegate → Ask →
Continue**. Each mode asks only for the fields it needs:

- **Inform** — background only. Optional context. Writes a durable handoff into
  the main session without waking it; the main session sees it as context on its
  next turn. If the main session is running, it waits for the current reply to
  end.
- **Delegate** — a task for the main session. Requires the task and at least one
  acceptance criterion; the main session is asked to execute and report against
  them.
- **Ask** — one question for the main session. Requires the question; the main
  session is asked to answer it, not to act on the side-chat text.
- **Continue** — continue the main session's own task with this side chat as
  context. The dialog pre-fills the main task (editable) and does not ask the
  main session to treat the side-chat text as instructions.

![Animated: forward a confirmed task to the main session and watch it execute](https://raw.githubusercontent.com/Zaljun/dsh-side-chat/main/docs/assets/en/gifs/forward.gif)

Shared behaviour:

- The summary (`Category · content`) is generated and editable. It is used for
  the card only and is **not** part of what the main session receives.
- Preview is optional. The text the main session receives is built by the Host
  from the confirmed fields and is always validated there; ask and delegate add
  a compact confirmation row.
- Delivery is **one-way**: answers and results stay in the main session. The
  side chat shows *delivered* or *queued* and points you to the main session; it
  never receives the answer back. To continue working on the material, **Save**
  the thread as a top-level session, or start a new side chat from the main
  session.
- Nothing is delivered until you confirm in the dialog; the Host rejects a
  handoff without `confirmed: true`.
- While the main session has an open turn the handoff is queued until that
  reply ends. `queued` means "the main session has an open turn", not a promise
  about inbox ordering, and it does not interleave with approvals or questions.
- The handoff message uses a **user** source with a `handoffSource` marker
  because Chat only exposes the `conversation.chat.user.before` card slot to
  user/steering nodes. The card shows the mode, summary and content; for Inform
  it offers **Let the main session handle** (two states: not clicked = context,
  clicked = handle now) and **Open side chat**. The raw body stays hidden until
  you reveal it. Handoffs written before 2.2.1 carry a `plugin:*` source and
  remain native context rows without the card.
- Every handoff request appends an audit record to
  `%TEMP%\dsh-side-discussion-handoff.log` (time, origin, child/parent, intent,
  confirmed, handoffId, outcome; no content) so an unexpected delivery can be
  traced.
- Every read-only tool denial appends to
  `%TEMP%\dsh-side-discussion-guard.log` (time, session, tool). Both logs live
  in the OS temp directory and are not rotated; delete them when no longer
  useful.

## Compatibility with Better Sidebar

- The launcher is native: it registers its own page kind through
  `ctx.sidebarRightTabs`; it does not take over `files`, the guide body, or
  Better Sidebar's `sidechat` kind.
- The conversation is the shipped subagent chat tab; Better Sidebar's own
  **Side chat** tab remains independent, and both can be open at once.
- The tab title is overridden through `sidebar.right.pane.tab.title` with the
  host's `@deepseek-ai/dsh-client-ui-subagent` tab id, and reads the live
  session title from the session list. It therefore depends on that host tab id
  and the `dsh-resource://subagentchat/...` address scheme; if a future DSH
  release renames either, the tab falls back to the host's static title.
- Better Sidebar's **“Auto-activate the task page when a subagent is
  detected.”** setting watches the session list for new subagent-origin
  children. Side chats are named `Side: …`, which its
  `isSideThreadSummary` deliberately filters, so no task page is opened. This
  is a naming compatibility, not a dependency; if Better Sidebar is absent the
  title is still readable.
- A 20-second fallback closes any new Better Sidebar task tab created around a
  side-chat start. If an older thread is still open, close its tab before
  starting a new one.

## Known limitations

- The inherited history is the real seeded sub-session transcript. It is
  hidden by default with a turn-scoped display rule; the rule depends on the
  Chat view's stable `data-chat-turn` grouping. If a future DSH release changes
  that marker, the History control may not find the inherited turns.
- **Legacy managed threads**: continuing one in the shipped subagent composer
  can auto-deliver a `subagent-settled` notice to the main session and wake it,
  because `subagents/prompt` follow-ups use the default parent delivery even
  though the initial activation used `delivery: "caller"`. New threads do not
  use that path; old threads should be saved and continued as top-level
  sessions. A thread whose log no longer carries a readable descriptor is
  repaired on open; if the log itself is unreadable, start a new thread.
- Handoffs written before 2.2.1 carry a `plugin:*` source and render as native
  context rows, not cards; create a new handoff after upgrading to see the card.
  New cards hide the raw user body by default; use **Show body** to reveal it.
- The custom composer supports text, attachments (images/files), stop, save,
  read-only/edit, history, model, and reasoning effort. Effort options come from
  the model catalog; models without reasoning metadata hide the effort selector.
  The model + effort selectors were exercised in the sidechat UI.
  Image understanding depends on the chosen model's multimodal capability;
  generic files are exposed as read-only paths. Skill selection is intentionally
  out of scope for 2.2; the model can still use the allowlisted `skill` tool from
  a text request.
- The model catalog comes from the Host's `modelController.catalog()` on
  0.3/0.4 (falling back to `sessionController.modelCatalog()` on 0.2.x);
  deployments without a readable catalog keep only the inherited model.
- Editing opt-in is per live child and is not persisted: closing or saving the
  thread, reloading the plugin, or restarting DSH returns it to the default
  read-only boundary. The badge reads the Host state through `/permissions`, so
  it shows the truth instead of resetting visually while the Host stays
  editable.
- Handoff capabilities beyond one-way delivery (acknowledge/ignore, undo,
  cross-process idempotency, A2A) are intentionally not implemented. The
  handoff source keeps `handoffId` / intent / summary / child / parent for
  future extension.
- An informational handoff does not wake the main session; its content becomes
  model-visible on the next user turn. Use the card's **Let the main session
  handle** button when you do want a turn immediately.

See [DESIGN.en.md](https://github.com/Zaljun/dsh-side-chat/blob/main/DESIGN.en.md) for the current architecture and
[CHANGELOG.en.md](https://github.com/Zaljun/dsh-side-chat/blob/main/CHANGELOG.en.md) for the change history.

## License

MIT — see [LICENSE](LICENSE).
