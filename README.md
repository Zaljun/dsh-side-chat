# Side chat

Open a hidden side chat beside a DSH session. It starts from the session's
**full conversation**, including the turn in progress (frozen as
`interrupted`), and can be saved as a normal top-level session.

Version **2.5.2** is the latest published release; see
[CHANGELOG.md](CHANGELOG.md) for the incident history and design rationale.

> This working tree is **2.6.0-dev** (handoff v2 and the S1/S2/S3/S4/S5/S6/S8/S9/S10/S11/S12 changes, unreleased).
> The npm/GitHub latest tag remains 2.5.2 until the 2.6.0 release; design and test documents
> use the `2.6.0-dev` label, while `package.json`, README, CHANGELOG, RELEASE and TEST-PLAN
> keep the published `2.5.2` version until S7 bumps it.

## Install

Requires DSH Desktop **0.2.2-rc.5** or newer. 2.5.2 was tested on
0.2.2-rc.5 only; newer releases have not been verified yet.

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

## Read-only by default

A side chat is a conversation-first, read-only workspace. The Host enforces
this with a scoped tool guard and a root guard; it is not just a prompt:

- allowed: conversation and read/search tools (`read`, `grep`, `glob`,
  `web_search`, `web_fetch`, session search, images, skills, asking the user,
  `list_agents`, `list_subagent_models`, jobs, workspace dependencies,
  `get_goal`, cordis inspection), plus the answer-surface tools
  `validate_dsh_ui` and `render_ui`;
- denied: `edit`, `write`, `bash`, terminal tools, `send_message`, subagents,
  workflows, schedules, tasks, goal changes, Office writes, and any tool not on
  the allowlist.

The sub-session composer shows a **Read-only** badge. Click it to opt in to
editing for that thread: a native confirmation appears, the Host requires
`confirmed: true`, and the default read-only boundary is lifted for that child
only until you click it again, refresh or leave the page, or restart DSH.
**Save** still creates a top-level session, which is not restricted.

## Custom runtime (Plan B)

New side chats use an independent runtime owned by this plugin, not the
managed-subagent path:

- the Host creates a normal hidden Session/Agent (`origin: "subagent"` plus
  `parentSession`) seeded from the full conversation, with its own
  `subagent/descriptor` appended after the inherited boundary;
- the Host owns **create**, **prompt**, **stop**, **save**, **models**, and
  **set-editable** routes and calls the child Agent directly; completion never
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
  draft, 8,000 characters each; the draft (text + quotes) is per child and
  survives tab switches and reloads;
- the child's durable title starts with `Side: `, which keeps Better Sidebar's
  auto-task detector from treating it as a new subagent; a 20-second tab-close
  fallback is also installed;
- older threads created before 2.0 still use the legacy managed-subagent
  composer and its settlement-delivery limitation.

Verified through 2.5.1: the entry position, history load/fold, Q&A and
follow-up, absence of Better Sidebar task page, read-only badge,
save-as-top-level, and model option were exercised by the user. The read-only →
editable toggle was verified host-side with a real child (denied → wrote a
probe → denied again); the badge click itself still awaits one user check.

The custom composer was also verified with a real 7.98 MB PDF: the file arrived
as a file block with a read-only path, the side chat replied, and the read-only
guard denied an attempted plugin-file edit. Skill selection is not offered in
the composer (the child skill catalog is often empty; the `skill` tool remains
available to the model). Image understanding still needs a multimodal child
model test.

## Save

The sub-session composer has a **Save** control. It writes the whole thread
into a normal, top-level Session in the same workspace and opens it. New Plan B
threads are persisted as ordinary hidden sessions; the Host also keeps a small
mirror for legacy managed threads.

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
   projection cache; the archive remains. If the process crashed earlier, the
   same startup pass resumes. No terminal command is required.

Old side chats without a plugin state row are archived as **legacy** entries on
startup but are **not** deleted automatically; use the archive page's explicit
cleanup button to schedule deletion on the next start.

The offline CLI remains as a manual recovery/escape hatch:

```bash
dsh-side-chat-prune --dry-run
dsh-side-chat-prune --apply --yes --force --process-name "DeepSeek Harness"
```

It skips archive-managed rows and preserves unknown state fields. See
[`design/2.6/S5-ARCHIVE.md`](design/2.6/S5-ARCHIVE.md) for the archive design,
and [`design/2.6/S5-STORAGE.md`](design/2.6/S5-STORAGE.md) for the CLI contract.

## Forward

On a finalized reply that belongs to the side chat, use **Forward to main
session**. The dialog contains your question (quoted), the reply, an
**intent** selector, and an editable **summary**:

- **Inform** writes a durable handoff message into the main session without
  waking it. A handoff card appears above the message; the main session sees
  the content as context on its next turn. If the main session is currently
  running, the handoff waits for `turn/end`.
  The handoff message deliberately uses a **user** source (with a
  `handoffSource` marker and the handoff fields) because Chat only exposes the
  `conversation.chat.user.before` card slot to user/steering nodes. New
  handoffs show the card; the raw user body is hidden by default and can be
  revealed with the card's **Show body / Hide body** control. Handoffs written
  before 2.2.1 have a `plugin:*` context source and remain native context rows
  without the card. The card-only view, show/hide body, open-side-chat, inform
  no-wake, and continue wake paths were verified in 2.5.1; 2.5.2 re-ran G1–G3
  and G5–G8 (see [tests/RESULTS-2.5.2.md](tests/RESULTS-2.5.2.md)), while G4
  (continue wake) was not re-run this round. The
  card is rendered only when `source.handoffParent` equals the current session.
  A side chat that inherited the handoff transcript hides the whole handoff
  row, so neither the interactive card nor the raw handoff body appears as local
  input.
- **Continue / Delegate / Ask** writes the handoff and wakes the main session
  through the normal follow-up path.
- The card shows the source, intent, and summary, with **Let the main session
  continue** for informational handoffs and **Open side chat** to jump back.
- Nothing is delivered until you tick the explicit confirmation checkbox and
  press **Send**. The checkbox is off on every new request; the dialog's
  Ctrl/Cmd+Enter quick-send was removed, and the Host rejects a handoff without
  the `confirmed: true` flag. The card's continue button also asks for a native
  confirmation before waking the main session.
- This is deliberately Level 2 (intent + card + provenance); no
  acknowledge/ignore workflow, cross-process idempotency, or A2A protocol is
  implemented.
- Every handoff request appends an audit record to
  `%TEMP%\dsh-side-discussion-handoff.log` (time, referer/origin/user-agent,
  child/parent, intent, confirmed, handoffId, outcome; no content) so an
  unexpected delivery can be traced.
- Every read-only tool denial appends to
  `%TEMP%\dsh-side-discussion-guard.log` (time, session, tool). Both logs live
  in the OS temp directory and are never rotated; delete them when no longer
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
  children. Plan B side chats are named `Side: …`, which its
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
  though the initial activation used `delivery: "caller"`. New Plan B threads
  do not use that path; old threads should be saved and continued as top-level
  sessions. Old threads created before the descriptor fix also cannot load
  history; start a new thread instead of reusing them.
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
- The model catalog comes from the Host's
  `sessionController.modelCatalog()`; deployments without a readable catalog
  keep only the inherited model.
- Editing opt-in is per live child and is not persisted: reloading the plugin or
  restarting DSH returns the thread to the default read-only boundary. The badge
  now reads the Host state through `/permissions`, so it shows the truth instead
  of resetting visually while the Host stays editable.
- The save mirror lives in Host memory for legacy managed threads. New Plan B
  threads are ordinary persisted hidden sessions.
- Handoff Level 3 capabilities (acknowledge/ignore, undo, audit, cross-process
  idempotency, A2A) are intentionally not implemented. The handoff source keeps
  `handoffId` / intent / summary / child / parent for future extension.
- An informational handoff does not wake the main session; its content becomes
  model-visible on the next user turn. Use the card's **Let the main session
  continue** button when you do want a turn immediately.

See [DESIGN.md](DESIGN.md) for the current architecture,
[PLAN.md](PLAN.md) for the runtime history and remaining tradeoffs, and
[CHANGELOG.md](CHANGELOG.md) for the 2.0.0 change record.

## License

MIT — see [LICENSE](LICENSE).
