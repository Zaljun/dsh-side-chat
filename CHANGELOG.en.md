# Changelog

[English](CHANGELOG.en.md) · [中文](CHANGELOG.md)

User-facing version changes. Incident retrospectives, verification records and internal design details are not part of this file; see `design/` in the repository for maintainer documentation.

## 2.7.2 — 2026-12-28

### Compatibility

- **DSH `0.4.0-rc.1` adaptation (keeping full `0.4.0-alpha.1` / `0.4.0-alpha.2` / `0.3.x` / `0.2.2` compatibility)**:
  `engines.dsh` stays `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`, and the
  range already covers `0.4.0-rc.1` and later 0.4.x; the
  `localStorage['dsh.side-discussion.v1.children']` schema is completely unchanged.
- **Permanent session deletion & stop coordination**: subscribe to `workspace/session-stop`
  (accepting both `0.4.0-alpha.2` `{ sessionIds }` and legacy `{ sessionId }`) and
  `workspace/session-deleted({ sessionIds })`. On stop, running side-chat turns are cancelled
  without keeping queued inbox items and `handle.dispose()` settles within a `< 1.5s` budget
  (below the host's 3 s release timeout), preventing `SessionAlreadyOwnedError` and release
  timeouts during `WorkspaceRegistry.deleteSession`. On delete, in-memory maps are cleared and
  state rows transition to `deleted` without enqueueing doomed archives against deleted logs.
- **Persistence-backed startup reclamation**: boot deletion feature-detects
  `sessionPersistence.capabilities().delete` and `reserveDeletion()` on `0.4.0-alpha.2+` for
  atomic removal and immediate search-index flushing (while still cleaning `session_projcache`),
  skips active-owned sessions on `SessionAlreadyOwnedError`, and falls back cleanly to direct
  removal on older hosts or other errors.
- **Unload flush guard**: feature-detects Cordis `ctx.fiber.task()` to protect short in-flight
  `state.json`, archive and boot-deletion flushes during plugin unload, with a safe no-op
  fallback on older Cordis builds.
- **Verification note**: verified locally with syntax checks, all 8 smoke suites (extended with
  `0.4.0-alpha.2` contract assertions), the public-docs gate and release checks, plus a live GUI
  regression on DSH `0.4.0-rc.1`: 44/44 core GUI suite, 39 model/read-only/cold-recovery/UI
  probe checks, 17 `QuoteSummary`/safe-clipping/`/status` GUI checks, stop-release (9/9),
  boot reclamation (7/7 + 7/7), and permanent-deletion cleanup (8/8). See
  `tests/RESULTS-2.7.2.md`. The prior `0.4.0-alpha.2` round also passed the same targeted group.

### Fixed

- **Markdown-safe quote clipping & `QuoteSummary` support**: hardened `insertQuote` 8,000-char
  clipping so truncating inside an unclosed fenced code block (```` ``` ```` / `~~~`) or display
  math block (`$$`) auto-closes it within the character cap instead of swallowing following user
  input; updated the `inputActions.insertQuote` patch to forward `(quoted, summary)` and display
  / persist `0.4.0-alpha.2` `QuoteSummary` (`{ label, title, detail?, body }`) in quote chips
  and v2 drafts while keeping summary-less quotes unchanged.
- **`/status` model availability check**: switched `statusThread` to `modelCatalogSource()`
  (`modelController.catalog()` on 0.3/0.4 with `sessionController.modelCatalog()` fallback)
  instead of checking only `sessionController.modelCatalog`.
- **Agent-team task board isolation**: unconditionally deny `team_task_create`,
  `team_task_list`, `team_task_get` and `team_task_update` in the root guard for all side-chat
  agents (including editable threads and legacy managed `/start` threads) so side chats cannot
  mutate the parent session's shared team task board.
- Updated launcher description copy (`en`/`zh`) to remove the outdated "0.3 and later carry only
  completed turns" claim.

## 2.7.1 — 2026-12-24

### Compatibility

- **Supports the DSH 0.4.0 line** (currently `0.4.0-alpha.1` on npm): `engines.dsh` is
  `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`, keeping the 0.2.2 line,
  0.3.x and 0.4.x on one package.
- DSH 0.4 requires seeded history to be handed to `ctx.agents.createFromData()`. Both creating
  a side chat and saving it as a top-level session now create writable data through
  `ctx.sessionData.create()` before starting the Agent. DSH 0.2.x has no such service and keeps
  the `agents.create({ seed })` fallback; 0.3.0-rc.4 and later use the same new contract as 0.4.
- DSH 0.4 removes `ChatSnapshot.legacy`. Assistant text, question context, the entry selection
  and the forward action now read `assistant-step` nodes through `snapshot.order` /
  `snapshot.nodes.get(key)`, while keeping the earlier 0.3 node shape compatible.
- The subagent provider drops the retired `outputSchema` capability declaration.

### Fixed

- **Creating a side chat returned 500 on DSH 0.4** with `ctx.agents.create() starts an empty
  Session. Use ctx.agents.createFromData() to import or fork history.`; saving to a top-level
  session failed through the same path.
- **The “Forward to main chat” button did not appear on DSH 0.4**: the action relied on the
  removed `ChatSnapshot.legacy`; question previews, the multi-turn selector and handoff cards
  could also miss their text.
- Also verified the new session-data boundary on DSH 0.3.0-rc.4 and the fallback on DSH 0.2.2-rc.2.

## 2.7.0 — 2026-12-13

### Compatibility

- **Bridge release**: 2.7.0 is the **last feature release for the DSH 0.2.x line** (the
  follow-up 2.7.1 patch still supports 0.2.x). 2.8.0 and later target 0.3.x only, so 0.2.x
  users stay on 2.7.x (also published under the `legacy` dist-tag).
- **One package supports DSH 0.2.2 and 0.3.x**: `engines.dsh` is
  `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1"`. The GUI suite passes **44/44** on isolated hosts
  for `0.2.2-rc.2`, `0.2.2-rc.5`, `0.2.3-alpha.4` and `0.3.0-rc.1`.
- The subagent provider declares both generations' contracts: 0.2.x calls `prepareContinuable()`
  (the seed includes the in-progress turn; 0.2.2's `registerProvider` requires `start` or
  `prepareContinuable`), while 0.3 reads `continuable = true` (the manager cuts completed turns
  at `turn/end` and creates the child). 0.3 ignores the extra `prepareContinuable()`.
- The model catalog and switch keep both paths: `sessionController.modelCatalog()` +
  `agent.model.select()` on 0.2.2, `modelController.catalog()` + `ctx.subagents.selectModelByUser()`
  on 0.3, selected by capability probing.

### Changed

- **Inheritance range (0.3 and later)**: the 0.3 host contract lets only the subagent manager cut
  **completed turns**, so on 0.3 the side chat no longer carries the turn in progress; on 0.2.x the
  plugin still supplies the complete seed including the in-progress turn (frozen as `interrupted`).
  The launcher copy and badge now use neutral wording ("session history").
- The child descriptor (`subagent/descriptor`) is now written by the host after the inherited
  prefix instead of by the plugin; the legacy-thread repair stays for threads created by 2.6 and
  earlier.

### Fixed

- On DSH 0.3 the whole plugin bundle was rejected by the version gate, so the side-chat entry
  never appeared.
- **The model selector did not render on 0.3**: DSH moved the catalog from
  `sessionController.modelCatalog()` to `modelController.catalog()`. The catalog now uses the new
  service (with the old one as a fallback); switching routes by child ownership — a child this
  plugin created uses `agent.model.select()`, a manager-owned child uses
  `ctx.subagents.selectModelByUser()`, and a manager refusal for an older thread falls back to the
  Agent seam. The choice lands in `model/selection` and applies to the next turn.
- **A blank new session had no side-chat entry**: 0.3's welcome composer does not render
  `conversation.composer.dock`, so the entry is also registered on `conversation.input.left`
  (shown only while the session has no reply and is idle).
- **The tab guide listed two identically named "Side chat" cards**: 0.3 ships a page with that
  name, so the plugin's launcher page is now titled "Start a side chat".

## 2.6.0 — 2026-12-11

### Added

- **Handoff v2**: four modes "Inform / Delegate / Ask / Continue". Ask must have an explicit question; Delegate must have a task and at least one acceptance criterion; Continue pre-fills the main task (editable), with the side-chat content used only as context; Inform does not wake the main session. The summary is editable and used only for the card, not included in the model text; preview is optional, and sending is validated by the Host; delivery is one-way, and answers and results stay in the main session.
- **Multi-turn selector**: when handing off, context can be selected from the side chat's closed turns (at most 100 turns, 20k per field, 200k total).
- **Pasted attachments**: screenshots or files can be pasted directly into the composer, through the same path as picking attachments; 8-item cap, with per-file and total size validation.
- **Lifecycle and storage**: side chats have Open / Released / Closing / Closed states and support presence / close / status; closing or saving asynchronously archives the side chat's own events; the next normal start reclaims old host logs, while archives are kept; the sidebar gains a "Side chat archive" page (list, search, read-only transcript, cleanup).
- **Offline CLI**: `dsh-side-chat-prune` (dry-run / apply / backup / restore / import / mark-closed).

### Changed

- The read-only badge now reads "No workspace writes"; the allowlist keeps web search and drops runtime inspection and job output.
- Saving marks `savedAs` and closes the source side chat, ensuring there is only one writable copy; repeated saves idempotently return the existing branch.
- Handoff dialog: four-segment tabs, summary, acceptance criteria and an optional preview; it closes automatically after a successful send and keeps a "delivered/queued" notification in the side chat.
- Handoff dialog and card control contrast: inactive mode tabs, the selector entry and the preview button now have a visible border and a tinted background; the active tab gets an inner outline, so the controls no longer blend into the dialog surface in dark themes.

### Fixed

- When an old thread's descriptor sits in the seed prefix, opening the thread now writes it back to the correct position, restoring the history and tab title.
- Archive titles prefer the session's latest title; older archives are backfilled in the background at startup.
- After a cold resume, side chats are identified by both header and descriptor criteria, avoiding missed detections.

### Compatibility

- Supports DSH `>=0.2.2-rc.2 <0.3.0-0`; the GUI suite passes on both 0.2.2-rc.5 and 0.2.3-alpha.4.
- On 0.2.3, trust checks are handled by host route authentication; the plugin additionally validates Origin/Host, security headers and the JSON content type.

## 2.5.2 — 2026-12-07

- **Security**: handoff, save, stop and permission routes now validate session ownership; starting a side chat from another side chat is rejected.
- **Security**: refreshing or closing the page revokes the edit permission granted for the current session; the Host requires an explicit `confirmed`.
- **Fix**: Inform handoffs sent while the main session is running are no longer silently dropped; a repeated Continue returns 409.
- Release materials and documentation aligned with the released version.

## 2.5.1 — 2026-12-06

- Quote chips are now atomic inline objects: not editable inside the chip, deleted as a whole by Backspace at the boundary, and the blue text no longer leaks into the body.
- The right-pane tab title follows the first question.
- Saving an empty thread returns 409 and no longer creates an empty session.

## 2.5.0 — 2026-12-06

- The composer is upgraded to an inline quote editor: selecting text creates quote chips that can be mixed with the body.
- While the main session is running, the entry point falls back to the composer's ambient row, so there is only one entry point at any time.

## 2.4.1 — 2026-12-06

- Inline quote chips mix with the body, can be deleted, persist across refreshes, and render as native quote blocks after sending.

## 2.4.0 — 2026-12-06

- Selecting side-chat text can now insert it as a quote in the composer.

## 2.3.5 — 2026-12-06

- Composer drafts are kept per thread and restored after switching tabs and refreshing; they are cleared only after a successful send.

## 2.3.4 — 2026-12-02

- `validate_dsh_ui` / `render_ui` added to the answer output surface allowlist.
- Files can be dragged anywhere on the panel to add attachments; tool-row control sizing and interactions are unified; the send button is readable in the dark theme.

## 2.3.3 — 2026-12-01

- Save falls back to the persistent session log: a side chat can still be saved as a top-level session after a refresh or restart.

## 2.3.2 — 2026-11-27

- Handoff bodies in inherited history are no longer displayed as local user input.

## 2.3.1 — 2026-11-27

- Handoff cards render only in their owning main session; the side chat's inherited history no longer shows interactive buttons.

## 2.3.0 — 2026-11-27

- Model selection supports reasoning effort; models without reasoning information hide that option.

## 2.2.2 — 2026-11-27

- Once a handoff card appears, the raw body is hidden, with a "Show body / Hide body" toggle.

## 2.2.1 — 2026-11-27

- Handoff messages are persisted with user source so cards render correctly in the main session; older messages remain as native context lines.

## 2.2.0 — 2026-11-27

- The custom composer supports attachments: images and regular files, with files handed to the model as read-only paths.
- The request body limit is raised to 16 MiB, leaving room for encoded images.

## 2.1.0 — 2026-11-27

- The entry point now immediately creates an empty thread and opens the real chat interface: the composer is docked at the bottom, and the read-only/history/save/model controls are visible from the start; the first question names the thread.

## 2.0.2 — 2026-11-27

- Old side chats can continue after a DSH restart: cold resume prefers `agents.resume` and mounts the parent session preset.

## 2.0.1 — 2026-11-27

- The edit badge follows the Host state, so "Host editable but UI shows read-only" no longer occurs.
- Fixed the read-only allowlist computation to avoid hiding `read` by mistake.

## 2.0.0 — 2026-11-27

- Runtime rewrite: side chats use the plugin's own hidden Session/Agent, the Host owns create/prompt/stop/save itself, the path no longer goes through the subagent manager, and no `subagent-settled` notification is delivered to the main session.
- Retained the entry point, full history inheritance, save as a top-level session, explicit handoff and the default read-only boundary.
