# PLG-SideChat plugin design

**English** · [中文](DESIGN.md)

- Version: 2.7.2
- Date: 2026-12-28 (2.7.2 for DSH `0.4.0-rc.1` compatibility while retaining `0.4.0-alpha.1` / `0.4.0-alpha.2` compatibility; 2.7.1 on 2026-12-24, 2.7.0 on 2026-12-13, 2.6.0 on 2026-12-11)
- Scope: current implementation (repository https://github.com/Zaljun/dsh-side-chat)
- Related docs: [README.md](README.md), [CHANGELOG.en.md](CHANGELOG.en.md)

## 1. Overview

PLG-SideChat opens a hidden side chat beside the main session. The side chat starts from the
session's durable history: on 0.2.x the plugin supplies the complete seed (including the turn in
progress, frozen as `interrupted`); from 0.3 the subagent manager cuts **completed turns** at
`turn/end`, so the open turn is not carried over. It does not
appear in the normal workspace list by default; the user can save
it as a normal top-level session. Further turns in the side chat are driven by the Host and do
not automatically return to the main session; only after the user clicks "Forward to main
session" and sends in the confirmation dialog does text enter the main session as a new
message. Legacy managed-subagent threads are still subject to their settlement delivery.

Goals:

1. Inherit the main session's model-visible history (on 0.2.x it includes an unfinished turn;
   from 0.3 the subagent manager cuts the prefix at `turn/end`, so it does not; see §1 and §4.2).
2. Keep the side chat hidden and saveable as a top-level session.
3. Return side-chat replies only through explicit confirmation.
4. Coexist with the installed `dsh-better-sidebar`, without taking over its tab kind, resources
   or slots.
5. Place the entry above the main-session composer, near the branch control, without
   interfering with the normal composer.

Non-goals:

- Do not automatically write side-chat replies into the main session (legacy managed threads
  may still produce a settlement notice).
- Do not take over Better Sidebar's `sidechat`, `files` or guide.
- Legacy threads (managed activation) still need to be saved before they can continue
  reliably.

## 2. User interaction and entry design

### 2.1 Main entry: latest reply action row

The current version's optimized entry position in a branch session:

- Slot: `conversation.chat.assistant-actions`
- Registration id: `side-discussion-entry`, `order: 30`
- Visibility:
  - the current session is not a subagent child;
  - the action row corresponds to **the latest completed assistant message currently loaded
    in the Chat window**;
  - every assistant reply renders an action row, but only the latest one in the current
    window makes the button appear.
- Visual position: rendered with the Chat assistant action row, above the composer and to the
  left of the branch control; the exact pixel position is decided by the Chat action-row
  layout.
- Boundary: `latestAssistantMessageId` only scans the currently loaded Chat window. When the
  user scrolls far back, the latest reply may not be in the window and the entry temporarily
  falls back to the dock form.
- While running: action rows are unreliable while the main session is streaming (the latest
  node is not yet a completed reply), so the entry moves to `conversation.composer.dock`; the
  action-row entry hides while `running` is true and returns after the turn ends, keeping
  exactly one entry at any moment.
- Button form: an icon button with class `sd-tool sd-tool-inline` and a tooltip/label
  "侧边对话 / Side chat".

This design fixes the early versions' problem of placing the button inside the composer (next
to the model selector) or in the session header: the button now belongs to the action row at
the end of the conversation content, does not consume composer space, and does not compete with
Better Sidebar or other composer controls.

### 2.2 Blank session and running fallback

If the main session has no completed assistant reply yet, or is running (action-row entries are
unreliable during a streaming turn), the action-row entry does not appear. Then:

- Slot: `conversation.composer.dock`
- Registration id: `side-discussion-entry`, `order: 2`
- Visibility: no latest assistant message, or the main session is running; and the current
  session is not a subagent child.
- Form: icon button with class `sd-tool`, in the composer ambient row with the usage/time pills.

### 2.3 Sidebar launcher

- Page kind: `side-discussion`
- Tab type id: `@j3s5i3/dsh-side-chat`
- Right-sidebar guide entry: order 60, title "侧边对话 / Side chat"
- Launcher body is registered on `sidebar.right.pane.tab`, keyed by the tab type id.
- The launcher contains: an explanation of the inherited history / continuation, running/blank hints,
  a question input, Enter/Shift+Enter shortcuts, a start button and error text.
- After success the launcher tab is replaced by the built-in subagent chat tab, with resource
  address:

```text
dsh-resource://subagentchat/session/<childSessionId>?parent=<parentSessionId>&mode=continuable
```

### 2.4 Side-chat child session

The child session is rendered by DSH's built-in `subagentchat` tab; no custom conversation
view is used:

- inherited history display, tool steps, reasoning, attachments and so on reuse the standard
  subagent session;
- the child composer gets on its left:
  - `side-discussion-history` (order 29): fold/expand history;
  - `side-discussion-save` (order 30): save as a top-level session.
- the assistant action row of a completed reply gets:
  - `side-discussion-forward` (order 40): forward to the main session.

## 3. Overall architecture

```mermaid
flowchart LR
  U[User] --> E[Entry button]
  E --> L[Launcher tab]
  L -->|POST /start| H[Host plugin]
  H --> P[side-discussion provider]
  P -->|full seed + interrupted closers| S[Managed continuable sub-session]
  H -->|child id + firstOwnTurn| L
  L -->|replace launcher tab| C[shipped subagentchat tab]
  C -->|subagents/prompt| S
  C --> SV[Save button]
  C --> HV[History toggle]
  C --> FV[Forward action]
  SV -->|POST /save| H
  H -->|agents.create seeded session| T[Top-level saved session]
  FV -->|explicit dialog + queue prompt| M[Main session]
```

Composition:

| Part | Location | Responsibility |
| --- | --- | --- |
| Host plugin | `index.js` | Registers provider, create/save/handoff/lifecycle/archive routes, identity and firstOwnTurn |
| Client plugin | `client.js` | Entry, launcher, save/history/forward controls, archive page, Better Sidebar task-tab cleanup |
| Side child session | Plugin-owned | Hidden, continuable, released by lifecycle; legacy threads are hosted by the subagent manager |
| Built-in subagent chat | `@deepseek-ai/dsh-client-ui-subagent` | Renders the standard conversation and composer |
| Saved session | DSH session store | A normal top-level seeded session |

## 4. Host design

### 4.1 Service dependencies

`index.js` exports:

```js
export const inject = ['subagents', 'webServer', 'connection', 'agents', 'sessions']
```

### 4.2 Provider and seed

Provider: `SideDiscussionProvider`

- `name = 'side-discussion'`
- `inheritsParentContext = true`
- `continuable = true` (0.3 contract: the subagent manager creates and owns the child)
- `prepareContinuable(request)` (0.2 contract: returns the complete seed; 0.3 never calls it, and
  0.2.2's `registerProvider` requires `start` or it)
- `capabilities = { agentOptions: false, agentPreset: false, depthLimit: false }`

The two host generations demand mutually exclusive provider shapes, so one object declares both:
0.2.x calls `prepareContinuable()` for the `buildSeed` seed; 0.3 and 0.4 removed that method and
instead fork the parent's **completed turns** themselves (`forkAt` = the last `turn/end`). Seeded
creation goes through `createSeededAgent()`: 0.3.0-rc.4+ first calls `ctx.sessionData.create()`
for writable data and passes it to `ctx.agents.createFromData(data, ...)`; 0.2.x keeps the
`ctx.agents.create({ seed, inheritedEventCount, meta.isSeeded })` fallback.
`buildSeed` / `openTurnClosers` therefore serve both the 0.2 seed and the "save as a top-level
session" path.

`buildSeed(events)`:

1. Preserve all durable events of the main session as-is (contiguous from seq 0).
2. `openTurnClosers(events)` checks whether the tail still has an open turn:
   - an unfinished tool call gets a `tool/result` with `isError: true`;
   - a call that started but whose outcome is unknown uses `TOOL_OUTCOME_UNKNOWN`;
   - a referenced call that never started uses `TOOL_NOT_STARTED`;
   - the text tells the model not to blindly retry side-effecting operations;
   - an unclosed `step` gets `step/end`;
   - an unclosed `turn` gets `turn/end` with reason `{ kind: 'interrupted' }`.
3. The seed is contiguous with the parent log, so the child session can load normally.

### 4.3 Create route

`POST /side-discussion/api/create`

Request:

```json
{ "parentSessionId": "session-...", "text": "first question (may be empty)" }
```

Flow:

1. Validate fields; `liveAgent(parentSessionId)` tries `agents.get` and
   `sessionController.resolveAgent` in turn; a non-live main session returns 409.
2. Refuse when the main session is itself a side chat (409 `nested-side-chat`).
3. Assemble the seed (parent events + open-turn closers) and the descriptor
   (`provider: 'side-discussion'`).
4. `createSeededAgent({ sessionId, seed, meta, agentOptions, setup })` (`sessionData.create` →
   `agents.createFromData` on 0.3.0-rc.4+/0.4, `agents.create` on 0.2.x); failure returns
   500 `create-failed`.
5. Append `subagent/descriptor` after the inherited boundary (a wrong position makes the
   history API report `subagent descriptor is unavailable`).
6. Register `readOnlyChildren`, apply scoped restrict/guard, `captureChild`, `followup` the
   first question, and compute `firstOwnTurn`.

`POST /start` is retained for threads older than 2.0 (`ctx.subagents.startActivation`,
`delivery: 'caller'`); new clients no longer call it. Error mapping: non-live main session 409
`parent-unavailable`; create failure 500 `create-failed`; nesting 409 `nested-side-chat`.

### 4.4 Child log reading

The Host no longer keeps a full log mirror. When save/forward needs the child header and
events:

- prefer the live child's `session.snapshotEvents()`;
- otherwise read the durable log and header through
  `sessionPersistence.open(childId, 'read')`;
- the read handle does not resume the Agent, does not depend on the parent session or a
  parseable preset, and does not change the child.

Identity checks use only header `origin/parentSession` plus this plugin's
`subagent/descriptor` in the log; a hit caches the childId. A saved top-level session has no
`origin`/`parentSession`, so it is never misclassified.

### 4.5 Save route

`POST /side-discussion/api/save`

Request:

```json
{ "childSessionId": "...", "parentSessionId": "..." }
```

Flow:

1. Prefer the live child's `session.snapshotEvents()`; otherwise read the durable log through
   `sessionPersistence.open(childSessionId, 'read')`, taking both header and events from that
   handle; if there is still no log, return 409 `child-unavailable`.
2. An empty log, or one without the child's own messages, returns 409 `child-empty`.
3. `buildSeed(events)` produces a balanced seed.
4. Parse `header.agentPreset` and prepare the preset mount.
5. Read `agentDefaultModel.currentSelection()` as the new session's default provider/model.
6. `createSeededAgent({ sessionId, seed, meta: { cwd, isSeeded: true, agentPreset },
   agentOptions, setup })` (the same `createFromData` path or 0.2.x fallback).
7. Find the workspace from the parent session and `workspace.attachSession(sessionId)`; a
   failure only warns and does not block save (the saved session can still land in
   Ungrouped).
8. Record `savedAs[childId] = sessionId` and close the source side chat; a second save is
   idempotent and returns the existing branch.
9. Return `{ ok: true, sessionId }`.

Key header fields after save:

```json
{
  "type": "session",
  "id": "session-...",
  "cwd": "D:\\DSH\\DSH_WorkSpaces\\<workspace>",
  "isSeeded": true,
  "delegationDepth": 0,
  "agentPreset": "standard"
}
```

There is no `parentSession` and no `origin`, so it is an ordinary top-level session, not a
child.

### 4.6 Handoff route (v2)

`POST /side-discussion/api/handoff`

Request (v2):

```json
{
  "v": 2,
  "childSessionId": "session-...",
  "parentSessionId": "session-...",
  "intent": "inform | continue | delegate | ask",
  "payload": {
    "context": "side-chat body (third-party data)",
    "question": "required for ask",
    "task": "required for delegate",
    "acceptance": ["at least one for delegate"],
    "constraints": "optional, user input only"
  },
  "mainTask": "continue; delivered verbatim, not recomputed",
  "summary": "card summary (<=160, never enters model text)",
  "dryRun": true,
  "confirmed": true
}
```

- `confirmed` must be `true` only when delivering; previews must not carry it (an old Host
  would treat a preview as delivery).
- Old clients (no `payload`): `content` becomes `context`, `question` becomes `question`, and
  the response sets `legacy: true`; inform/continue work, ask requires a question, and
  delegate necessarily returns 400 because task/acceptance are missing.
- **Previews do not return an id**: the id is generated at delivery; model text never contains
  it, and preview/delivery do not depend on client-controlled values.
- Validation limits: context 200k, question/task/mainTask 20k, constraints 5k, acceptance
  <=20 items / 20k total.

Preview (`dryRun: true`) is an independent branch:

1. `parseHandoff` validates `childSessionId` / `parentSessionId`;
2. `childIdentity` + `requireSideChat` -> 403 `not-a-side-chat`; it does **not** call
   `resolveParentAgent`/`touch`/`queueHandoff`/`followup`/append, and does not cold-resume;
3. only for `intent === 'continue'` without a request `mainTask`, take `lastMainTask` from the
   **live** parent session; an offline parent yields empty;
4. `renderHandoff` returns `{v:2,dryRun:true,text,mainTask,legacy}`; it writes no session log
   and only one **metadata** audit row (no text/mainTask/body).

Delivery:

1. `resolveParentAgent`: prefer `agents.get`, cold-resume when offline; 409
   `parent-unavailable`;
2. `childIdentity` + `requireSideChat` prove ownership;
3. generate `handoff-<uuid>` and `renderHandoff` builds a `user/message`:
   - the header has only handoff/intent/From/optional Ref/Constraints;
   - the body sits inside the fixed fence `=== BEGIN/END SIDE-CHAT CONTEXT ===`; before
     rendering, line-leading fence/header markers in the context are neutralized with `\`;
   - **summary never enters model text** (it only writes source `handoffSummary`, used by the
     card);
   - source: `kind:"user"`, `handoffSource`, `handoffV:2`, `handoffId`, `handoffIntent`,
     `handoffSummary`, `handoffChild`, `handoffParent`, `handoffConfirmedBy:"user"`,
     `handoffRequiresReply`;
4. `inform`: `queueHandoff` (append directly when idle; when running, queue and append after
   `turn/end`), response `woke:false`;
5. `continue`/`delegate`/`ask`: `parent.followup(message)`, response
   `{v:2,queued,woke:true}`.
6. `mainTask` is delivered **verbatim** (including an empty string) and is not re-derived; the
   response carries `v:2`, `handoffId`, `intent`, `queued`, `woke`, `legacy`.

`handoff-continue` (the card's "Let the main session handle"):

- find the original message by `handoffId`; a non-inform intent or an existing `handoffRef`
  -> 409 `already-active`;
- in-flight continues use `pendingContinues` for deduplication;
- the request may carry `mainTask` (the card passes the preview value; presence of the key
  decides, and an empty string counts as given); otherwise take `lastMainTask`;
- build a v2 message with `intent:'continue'` (`Ref: earlier handoff <id>`, mainTask) and wake
  with `followup`; response `v:2`.

Audit: the route records metadata for `handoff`/`handoff-continue` (method, child/parent,
valid intent, confirmed, dryRun, v, legacy, handoffId, queued/woke/error code), **never the
body**; previews are audited too.

> 2.5.2 queue reliability is unchanged: a queued inform only `setImmediate`s inside the
> `turn/end` observer, re-checks `agentIsRunning` after escaping the host publish window, and
> retries 3 x 60 ms with a `stage:'append'` audit on failure; `handoff-continue` in-flight
> dedupe is still handled by `pendingContinues` (10-minute TTL), with duplicate requests
> returning 409 `already-active`. This version only changes payload/rendering/preview; it does
> not touch those two paths.

### 4.6.1 Transcript (multi-turn selector)

`POST /side-discussion/api/transcript`

```json
{ "childSessionId": "session-...", "parentSessionId": "session-..." }
```

- Read-only: `childIdentity` + `requireSideChat`; no `resolveParentAgent`, no `touch`, no
  append/followup, no cold resume; as one of `methods` it inherits the four-layer fence
  automatically; `sessionIdField` bounds the id.
- Cut: live/stored `inheritedEventCount`; when missing, fall back to the last
  `session/end-seed {inherited:true}` `seq + 1`; if still missing, **fail closed**:
  `{ turns: [], cutKnown: false }`, never scan the seed from 0.
- Return only **closed** turns with `seq >= cut` (a `turn/end` exists); an open tail turn is
  not returned and sets `openTurn:true`. Per-turn user text comes from
  `source.kind==='user'` (excluding handoffSource/handoffId, runtime/steering, pure
  attachments); assistant uses the turn's **last** assistant message, which is empty if it has
  no text —no fallback to an earlier narration.
- Tail limits: at most 100 turns / 20k per field / 200k total; `index` is a global own
  ordinal (not limited by the retention window), `turn` is the absolute turn;
  `omittedTurns`/`truncatedFields` let the UI mark truncation.
- Read routes write no audit; the body never lands in logs.
- Card summary: the client sends `category · content`; when empty or from an old client, the
  Host falls back by intent to `question/task/mainTask/context`; `summaryLine` skips transcript
  labels and takes the last Assistant (empty -> first line of the last User block); a non-empty
  user summary is taken verbatim first line; continue cards recompute from mainTask.
- Send gate: preview becomes optional display; sending delivers directly and the Host
  validates; the earlier "must preview verbatim" rule became "optional preview + Host
  validation + compact ask/delegate confirmation row".

### 4.7 Read-only tool boundary

P0: the side chat is read-only by default. The implementation has three layers, all in the
Host and none relying on a prompt:

1. **Pre-allocated childId + root guard**
   - `start` generates the childId before calling `startActivation`, adds it to
     `readOnlyChildren`, and passes the childId to the manager;
   - `ctx.tools.guard(...)` is registered as a global guard when the plugin applies; for every
     tool execution, if the agent is a side-chat child, only `READ_ONLY_TOOLS` are allowed and
     everything else returns `{ reason: READ_ONLY_REASON }`;
   - because the childId is registered before startup, tool executions in the first turn are
     protected too.

2. **Identity**
   - `isSideChatAgent(agent)` first checks the header: `origin === 'subagent'` and a
     `parentSession`;
   - then checks the child log's `subagent/descriptor` for
     `provider === 'side-discussion'`; a hit caches the childId;
   - a saved top-level session has no `origin`/`parentSession`, so even a descriptor in its
     seed does not cause a misclassification and it stays editable.

3. **Scoped child restrictions**
   - right after creation, `child.ctx.tools.restrict({ allow: available read-only tools })`
     removes write tools from the model-visible set where possible;
   - `child.ctx.tools.guard(...)` also rejects as a backstop;
   - a cold-resumed child re-applies scoped restrict + guard in `ensureChildAgent`; the root
     guard also keeps rejecting writes by descriptor.

**2.0 explicit editing opt-in**: still read-only by default; the policy badge is a clickable
button. When enabling, the client first shows a native confirmation; the Host's
`POST /side-discussion/api/set-editable` requires `confirmed: true`, then disposes the child's
scoped `restrict`/`guard` and adds the childId to `editableChildren`, where the root guard
allows workspace write tools (while shared agent-team task board tools `team_task_create`,
`team_task_list`, `team_task_get` and `team_task_update` remain unconditionally denied in the
root guard so side chats and legacy managed `/start` threads cannot mutate the parent's team
task board); disabling re-applies the read-only restriction. Permissions are not persisted to
disk and revert to read-only after a plugin reload or DSH restart. On refresh or page close,
the client sends a keepalive request from `pagehide` to revoke the grant opened by that page
(the Host removes `editableChildren` and re-applies read-only); if the browser drops the
request, restart still restores read-only. The agent's own tool calls cannot reach this route;
only a user click can toggle it. `POST /side-discussion/api/permissions` returns the Host's
current `editable`, which the badge syncs on mount, fixing the "UI falsely reverts after the
composer remounts" problem. Denials are written to
`%TEMP%\dsh-side-discussion-guard.log` (label/name/agent) to diagnose allowlist mismatches.

**2.0.1 read-only `read` fix**: the old implementation computed the allowlist with an
unscoped `tools.get(name)`, which only sees the global view and can miss a child-scoped
`read`, so `restrict({ allow: [] })` hid `read`. It now uses `tools.definitions(agent)` to
read the child's own visible view and filters `READ_ONLY_TOOLS`; if no non-empty allowlist is
available it does not install an empty allow mask and the guard still enforces read-only. A
real read-only child successfully `read package.json` and the guard log stayed empty.

`READ_ONLY_TOOLS` allows: read / grep / glob / web_search / web_fetch / read_image /
session_search / session_trace / session_event_* / skill / ask_user_question / list_agents /
list_subagent_models / job_list / job_output / load_workspace_dependencies / get_goal /
cordis_inspect_* / validate_dsh_ui / render_ui (the last two are answer-surface tools: they
only validate a GenUI spec or render a card into the current side chat, without writing the
workspace or touching other sessions).

Explicitly denied (not in the allowlist): edit / write / apply_patch / bash / terminal_* /
send_message / subagent* / workflow / schedule_* / team_task_* / todo_write / create_goal /
update_goal / office_* / custom MCP tools, and so on.

The rejection reason goes back to the model as a tool error, telling it to answer instead or
propose a plan/diff, and that it can save as a top-level session or hand the work to the main
session.

Saving as a top-level session remains the escape hatch: the saved session's header has no
origin/parentSession and is not restricted by the read-only guard.

### 4.8 HTTP boundary

- Route prefix: `/side-discussion/api`
- Registration: `ctx.webServer.register({ kind: 'prefix', path, auth: 'required', handler })`
- Four-layer fence:
  1. host admission `hostRejection`: on 0.2.2, call `requestRejection` when present and return
     its status code unchanged (401/403/503 are not merged); 0.2.3 has no such method, so the
     route's `auth:'required'` carries authentication;
  2. plugin-side `sourceMismatch`: `Sec-Fetch-Site` not `same-origin`/`none`, `Origin` and
     `Host` disagreeing, `Origin: null`, or a non-http(s) `Origin` -> 403;
  3. missing security header `x-dsh-side-discussion: '1'` -> 403;
  4. `content-type` not `application/json` -> 415 `unsupported-media-type`.
- Ownership: `prompt` / `stop` / `set-editable` / `select-model` / `save` / `handoff` /
  `handoff-continue` / `transcript` require the `childSessionId` header to be
  `origin: 'subagent'`, `parentSession` to equal the request's parent, and this plugin's
  `subagent/descriptor`; otherwise 403 `not-a-side-chat`. `create` refuses opening a side chat
  from another side chat (409 `nested-side-chat`).
- Only POST is accepted; other methods 405; unknown methods 404; JSON body limit **16 MiB**,
  over-limit 413 `too-large`, parse failure 400 `bad-json`.
- Methods (19): `create` / `prompt` / `stop` / `models` / `select-model` / `permissions` /
  `set-editable` / `start` (legacy compatibility) / `save` / `handoff` / `handoff-continue` /
  `transcript` / `presence` / `close` / `status` / `archive-list` / `archive-search` /
  `archive-read` / `archive-delete`.
- Error response shape:

```json
{ "ok": false, "error": { "code": "string", "message": "string" } }
```

- Model selection (0.3/0.4 adaptation):
  - Catalog: `ctx.get('modelController').catalog()` (the 0.3/0.4 `modelController` service, namespace
    `models`); on 0.2 it falls back to `sessionController.modelCatalog()` (shared by both `/models`
    and `/status`). Both return
    `{ default, groups: [{ id, name, models: [{ id, name, reasoning }] }] }`, which the composer renders directly.
  - Switch: a child this plugin created through `agents.create()` / `agents.createFromData()` uses `agent.model.select()`
    (which appends the durable `model/selection`); a child the subagent manager owns uses
    `ctx.subagents.selectModelByUser()` (catalog check plus a persistence barrier). A manager
    refusal with `subagent/unauthorized` / `not-resumable` falls back to the Agent seam, which
    keeps threads created by 2.6 and earlier working even though the manager does not know them.
  - Effect: the child's `model/selection` is the projection source; the next turn's
    `request/header.config` carries the new route (verified by a turn-level probe outside `tests/e2e`).

### 4.9 Lifecycle, storage and archive

**Lifecycle**: each side chat has four in-memory Host states: `open` / `released` / `closing` /
`closed`. `presence` is reported by the client when a tab opens or closes (10-minute TTL,
advisory only: another window still holding the tab prevents termination); `close` only acts on
a side chat whose tab is already closed, with no running turn and no queued handoff; a
successful save marks the source `savedAs` and closes it. Plugin unload, `agent/disposed` and
`session/disposed` clear per-child tables. The Host also subscribes to `workspace/session-stop`
(supporting both `0.4.0-alpha.2` `{ sessionIds }` and legacy `{ sessionId }`) and
`workspace/session-deleted({ sessionIds })`: on stop, running side-chat turns are cancelled
without keeping queued inbox items and `handle.dispose()` settles within a `< 1.5s` budget so
`WorkspaceRegistry.deleteSession` does not hit `SessionAlreadyOwnedError` or its 3 s release
timeout; on delete, in-memory tables are cleared and state rows transition to `deleted` without
enqueueing doomed archives against deleted logs. There is no "close means delete, reopen
automatically": closing only frees memory and triggers later archiving.

**State registry**: `<DSH_HOME>/side-discussion/state.json` is the plugin's own closed registry,
with a single writer (serial queue + tmp/fsync/rename; tracked with Cordis `ctx.fiber.task()`
when available so plugin unload waits for durable flushes). Each row records `parent` /
`closedAt` / `savedAs` / `reason` / `pendingDelete` and so on; on startup closed rows are
rehydrated into `lifecycle=closed` + `savedAs`, and `runtime/<pid>-<host>.json` marks this
process as alive.

**Archive**: after closing (or saving and closing the source), the Host asynchronously writes
the side chat's **own events** (after the marker, never a copy of the parent) to
`<DSH_HOME>/side-discussion/archive/<childId>/`: `own.jsonl.zstd`, `transcript.txt`,
`meta.json` (parent/cut/title/model/ownSha256/adopted), and `manifest.json`
(sha256/bytes). A failed archive is marked `failed` and does not delete the source; a readable
`savedAs` branch is marked `skipped-saved`.

**Startup reclamation**: on the next normal start, delete only rows with `state=closed +
pendingDelete + verified archive` (or a saved branch that is readable) and no live handle:
recompute ownSha first and mark `stale` when it no longer matches. On `0.4.0-alpha.2+`
(`sessionPersistence.capabilities().delete === true`), removal goes through `reserveDeletion()`
+ `reservation.delete()` so the search index flushes immediately (while still removing
`session_projcache`; `SessionAlreadyOwnedError` leaves the row pending for the next start, and
other failures fall back to direct removal). Older hosts keep synchronous pre-web deletion.
Then asynchronously re-archive pending/failed/stale rows. Legacy side chats without a registry
row are only archived as `adopted` and are not deleted automatically; the archive page offers an
explicit cleanup button (effective on the next start).

**Archive page and routes**: `archive-list` / `archive-search` / `archive-read` /
`archive-delete`; `archive-delete` only marks rows (closed -> pendingDelete, adopted ->
deleteRequested), returning 409 while presence is still open. The right-sidebar
**侧聊归档 / Side chat archive** page offers a list, search, a read-only transcript, adopted
cleanup, and links to the parent session.

**Offline CLI**: `dsh-side-chat-prune` (`tools/prune-sidechats.cjs`) remains the operational
escape hatch: `--dry-run` (default) / `--apply` / `--yes` / `--force` / `--process-name` /
`--backup-dir` / `--restore` / `--import` / `--mark-closed` / `--mark-closed-all`; a live
runtime marker is hard-refused even with `--force`; archive-managed rows are skipped; a full
backup includes a sha256 manifest; on DSH `0.4.0-alpha.2+`, offline removals are reconciled
automatically by the SQLite session search index on the next startup.

## 5. Client design

### 5.1 Module loading and dependencies

`client.js` is loaded through `window.__ModuleLoader__.load({ id, factory })`; inside
`apply(ctx)`:

- `inject: ['slots', 'locale', 'sessions', 'uiWorkspace', 'sidebarRight']`
- registers the locale namespace `sideDiscussion`;
- every slot is placed inside `ctx.effect`, so plugin unload unregisters it automatically.

### 5.2 Client state

| Name | Type | Purpose |
| --- | --- | --- |
| `discussionParents` | Map<childId, parentId> | Identify the current child for save/forward/history |
| `childFirstTurns` | Map<childId, number> | History fold boundary |
| `historyExpanded` | Map<childId, boolean> | Whether history is expanded; collapsed by default |
| `snapshotBaselines` | Map<childId, seq> | Exclude inherited history when forwarding |
| `forwardSnapshot` | store | Forward dialog state |
| localStorage `dsh.side-discussion.v1.children` | JSON line | Persist child→parent and firstOwnTurn |

`rememberChild(childId, parentId, firstOwnTurn)` is called after a successful start; at most
100 entries are kept. `loadChildren()` restores them at module load. `snapshotBaselines` and
`historyExpanded` are not persisted.

### 5.3 Slot registration matrix

| Slot | id | order | Condition / purpose |
| --- | --- | --- | --- |
| `conversation.chat.assistant-actions` | `side-discussion-entry` | 30 | Entry on the latest completed assistant reply |
| `conversation.composer.dock` | `side-discussion-entry` | 2 | Fallback entry for a blank session or while the main session runs |
| `conversation.input.left` | `side-discussion-readonly` | 28 | Child "no workspace writes" policy badge |
| `conversation.input.left` | `side-discussion-history` | 29 | Child history fold toggle |
| `conversation.input.left` | `side-discussion-save` | 30 | Child save button |
| `conversation.chat.assistant-actions` | `side-discussion-forward` | 40 | Forward a child reply to the main session |
| `shell.overlay` | `side-discussion-forward-dialog` | 100 | Forward confirmation dialog |
| `conversation.chat.user.before` | — | chain | Select and render the handoff card by source in the main session |
| `sidebar.right.pane.tab` | `@j3s5i3/dsh-side-chat` | — | launcher body |
| `sidebarRightTabs` | kind `side-discussion` | — | Right-sidebar tab type, title, guide |

Registering the same `side-discussion-entry` id on two different slots is allowed;
`createEntry` decides internally, based on `messageId` and the latest reply, which one actually
shows.

### 5.4 Entry component

`SideDiscussionEntry({ messageId, useSession, useChat, t })`:

- `subagent = useSession(state => state.subagent)`; non-empty returns null immediately, avoiding
  opening a side chat inside a child session.
- `latest = latestAssistantMessageId(snapshot)`.
- Visibility:
  - action-row instance (`messageId !== undefined`): show only when `latest === messageId`;
  - dock instance (`messageId === undefined`): show only when `latest === undefined`;
  - otherwise return null.
- `latest` is the latest assistant message in the currently loaded window; when scrolling far
  back the entry may disappear temporarily and fall back to the dock.
- Clicking calls `ctx.sidebarRight.openTab(KIND, { preferNewPane: true })` to open the launcher.
- The icon button uses `SideDiscussionIcon` with `data-side-discussion-entry="inline"` or
  `"dock"` for targeting and testing.

### 5.5 Launcher and startup

`createLauncher(ctx, t)`:

- reads the current main session through `useSession`; `sessionId` is the parent.
- renders the explanation, input, shortcuts and start button.
- `start()`:
  1. record the current right-sidebar openTabs snapshot as `before`;
  2. `callApi('start', { parentSessionId, text })`;
  3. `rememberChild(result.childSessionId, sessionId, result.firstOwnTurn)`;
  4. `tab.actions.openResource(childChatAddress(...), { replaceTab: true })`;
  5. `suppressAutoTaskTabs(ctx, sessionId, before, childId)`;
  6. on failure map `requestErrorText` to a localized error.
- `childChatAddress`:

```text
dsh-resource://subagentchat/session/<encodeURIComponent(childId)>?parent=<parent>&mode=continuable
```

### 5.6 History fold

- Data source: the `firstOwnTurn` returned by Host `start`.
- `SideDiscussionHistoryToggle`:
  - renders only when `childFirstTurns.has(sessionId)` and `first > 1`;
  - defaults to `historyIsCollapsed = true`;
  - sets on the `[data-sidebar-chat]` (or `[data-conversation-scroll]`) root:
    - `data-sd-child="<childSessionId>"`
    - `data-sd-history="collapsed" | "expanded"`;
  - renders a scoped CSS rule hiding:

```css
[data-sd-child="<child>"] [data-chat-turn="1"],
[data-sd-child="<child>"] [data-chat-turn="2"],
...
{ display: none !important; }
```

  - generates at most 200 turn selectors;
  - clicking "History" toggles collapse/expand.
- Depends on Chat's stable grouping attribute `data-chat-turn` (from `ChatGroupSeat`). If a
  future DSH release changes that marker, the selectors must be adjusted.

### 5.7 Save button

`SideDiscussionSave`:

- renders only when `discussionParents.has(sessionId)`;
- clicking calls `callApi('save', { childSessionId, parentSessionId })`;
- on success:
  - the source side chat is marked `savedAs` and closed (single writable copy);
  - `ctx.sessions.retain(savedId)` waits for ready, then releases;
  - `ctx.uiWorkspace.openSession(savedId)`;
- failure shows a localized "Save failed", with the full error in `title` for diagnosis;
- both the save button and history button sit to the left of the child composer.

### 5.8 Forward dialog (v2)

`createForwardDialog(ctx, t)` + `SideDiscussionForwardAction`:

- the action renders only when the current child exists in `discussionParents`; the
  own/inherited boundary prefers comparing the assistant row's `data-chat-turn` with
  `childFirstTurns`, with the baseline only as a fallback (so an action attached after the
  first own reply is not hidden by the baseline);
- clicking builds `{ childId, parentId, parentTitle, text, question }`;
- the dialog has four intent tabs (inform / continue main task / ask / delegate), showing
  `context` / `mainTask` / `question` / `task+acceptance` by intent, with shared `constraints`
  (advanced) and `summary` (card summary, <=160);
- **preview (optional)**: sending no longer depends on preview; expanding "Browse what the main
  session will see" calls `handoff` with `dryRun:true` (body allowlist, no
  `confirmed`/`content`/`summary`/`handoffId`) and shows the exact `text` the main session will
  see; changing a field invalidates the old preview immediately; sending is validated by the
  Host (old Host 400 -> tell the user to refresh and stay in the dialog);
- confirmation copy is split by intent (inform/continue explain that the fenced block is only
  background; ask explains that the main session answers the question; delegate explains that
  the main session executes and reports); it does not imply pre-authorization for future tools
  or approvals;
- sending calls `handoff` with a body carrying `v:2`, `intent`, `payload`, `summary`, optional
  `mainTask`, `confirmed:true`; inform/continue show delivered/queued and close after 1.2 s;
  ask/delegate do not auto-close: they show "answer/result stays in the main session; the side
  chat will not receive it" and point to Save, with no polling or "answered" state;
- an old Host preview returns 400 `confirmation-required`/`bad-request` -> tell the user to
  refresh/restart and do not send; a response without `v===2` is treated the same way;
- overlay: `shell.overlay`, `role="dialog"`, `aria-modal="true"`, closes on backdrop
  click/cancel/Escape, disabled while sending; the quick-send shortcut was removed.

**Multi-turn selector**: "Select from side chat" below `context`; calls the read-only
`transcript` route, shows the side chat's own closed user/assistant cards by turn, and after
multi-select joins them as `Turn N`/`User:`/`Assistant:` (content indented line by line); by
default only the current turn passed by `openForward` is selected; when it is not found,
nothing is selected; replace/append; `existing+built` <=200k; after insertion the preview is
forced stale. `cutKnown:false` disables the selector and requires manual merging; `openTurn`
only shows a hint; an old Host 404 tells the user to merge manually. Cards are plain text
nodes, never Markdown/HTML.

**Summary/tools/close**: the summary shows `category · content` (inform/ask/delegate/continue);
for multiple turns it takes the last Assistant (empty -> first line of the last User block);
continue recomputes from mainTask; a manual edit freezes it, clearing/restoring goes back to
automatic; the preview panel shows the actual card summary. "Select from side chat" / "Browse
what the main session will see" are upgraded in place to the brand-colored `sd-tool-button`,
both panels are collapsible; after any successful intent the dialog closes after 1.2 s and the
side-chat composer keeps a persistent notice (delivered/queued + answer in main); the card's
continue preview collapses.

**Optional preview / UI polish**: preview is no longer a send gate; sending only requires
locally valid fields + confirmation (`sendGateState`), and direct delivery is validated by the
Host (old Host 400 -> hostOutdated, stay in the dialog); preview remains as the optional
"Browse what the main session will see", with no `*` or required hint; ask/delegate add a
compact confirmation row (will ask / will execute + acceptance count); `sendingRef` prevents
double clicks, preview responses arriving during send are dropped, and continue's
`mainTaskBusy` disables send. The acceptance "delete" control does not wrap; constraints are
a light card plus optional chip; the summary label and "auto: category + content; clearing
still auto" share a row. A note under the summary says "the summary is only for the card and
is not sent as handoff content"; this supersedes the earlier required preview.

**Tabs/acceptance/card copy**: the forward tabs follow the requested order
"inform -> delegate -> ask -> continue", as four equal-width 38 px segments (dot + active brand
tint, 2x2 on narrow screens), with a mode description below. Delegate acceptance stays
required, labeled "Acceptance criteria (required)", with a checkable / at-least-one hint and
an example placeholder; the input and delete button are both 30 px high. The main-session
inform card's primary button is "Let the main session handle", with a hint distinguishing
"not clicked = context / clicked = handle now", a "Let the main session handle this handoff
now?" confirmation, and a secondary "Show handoff content"; the primary button uses a brand
tint and the secondary is a weaker link.

**Visual noise reduction**: the dialog became five regions head/body/footer (600 px, body
scrolls, sticky footer, 1 px dividers); textarea/input use layer-2; the selector entry moves
into the "Side-chat content" label row as a ghost button; the preview button drops to a 28 px
ghost; constraints become a transparent dashed 32 px fold row. Card secondary buttons become
visible ghosts (outline/layer-1/primary color/icon, right-aligned), the primary is a 28 px
brand tint, and the done state uses a small success badge.

### 5.9 Handoff card

`conversation.chat.user.before` is a chain slot; the owner provides `{ source, kind }`; the
plugin registers a selector:

```js
select: owner => owner.kind === 'user'
  && typeof owner.source?.handoffId === 'string'
  && (owner.source.handoffSource === 'plugin:dsh-side-discussion'
    || owner.source.kind === 'plugin:dsh-side-discussion')
  ? { source: owner.source }
  : null
```

`SideDiscussionHandoffCard` receives `matched.source`:

- reads `handoffId` / `handoffIntent` / `handoffSummary` / `handoffChild` / `handoffParent`;
- renders the source, intent badge, summary and hint; ask/delegate hints say
  "answer/result stays in the main session", continue says "continue request received", and
  inform says "will not wake the main session";
- when `intent === 'inform'` and not yet continued, shows "Let the main session handle":
  **two-step preview** —first a `handoff` dryRun (`intent:'continue'`, original `handoffRef`,
  no mainTask), showing the text that will be sent; after confirmation
  `POST /handoff-continue` with `mainTask` + `confirmed:true`. An old Host returning 400 at
  dryRun -> tell the user the version mismatches and do not send; `already-active` counts as
  done;
- shows an "Open side chat" button; the standard user message bubble remains below the card,
  and the bubble shows the full body;
- all styles use the `sd-handoff-*` prefix and theme tokens.

### 5.10 Better Sidebar task-tab cleanup

`suppressAutoTaskTabs(ctx, sessionId, before, childId)`:

- after a side chat starts successfully, watch `ctx.sidebarRight.openTabs` for 5 seconds;
- for new tabs in the same Session that did not exist **before startup**, if the kind is
  `dsh-better-sidebar:subagent`, or the kind belongs to Better Sidebar and
  kind/contentId contains `task` / `subagent` / `job`, call `ctx.sidebarRight.close(tabId)`;
- after closing, return focus to the `subagentchat` chat tab;
- does not modify Better Sidebar settings; if its "auto-activate the task page when a
  subagent is detected" setting is on, a brief flash may still be visible.

### 5.11 Internationalization, styles and icons

- locale namespace: `sideDiscussion`, with Chinese and English dictionaries inside `client.js`;
- visual variables use DSH theme tokens (`--dsw-alias-*`); no hard-coded colors;
- **background and foreground must pair**: the primary button uses
  `--dsw-alias-button-primary-fill` + `--dsw-alias-label-primary-foreground`;
  `--dsw-alias-brand-primary` is the brand ink color (near-white in dark mode) and is only for
  icons, outlines, focus rings and text over layers, never as a button fill with white text;
- icons: chat+clock `SideDiscussionIcon`, save icon, history icon, forward arrow;
- policy badge `sd-readonly-badge`: shows "No workspace writes" to the left of the child
  composer and is clickable; clicking opens a native confirmation, then switches to
  "Editable", and clicking again closes it; saving as a top-level session remains the escape
  hatch without the read-only guard;
- composer tool row is uniformly **24 px high / 6 px radius / 11 px font** (policy badge,
  history, save, model select, reasoning-effort select), with hover, `:focus-visible` and
  disabled states; the model select keeps a layer-2 background so it is not confused with the
  option list;
- the composer and the whole side-chat panel accept file drops: listeners attach to the
  `[data-sidebar-chat]` (fallback `[data-sidebar-right-panel]`) root during capture for
  `dragenter/dragover/dragleave/drop`, show a "drop to add attachment" highlight, and on drop
  reuse `addFiles` (8-item cap); state is per tab and does not affect the main session;
- drafts are isolated per child: text is written to the `dsh.side-discussion.v1.drafts`
  `localStorage` key (`chat:<childSessionId>`, at most 50 entries, 256K chars per entry, 1M
  chars total, evicting the least recently written), restored across tab switches and full
  reloads, and deleted only after a successful send; writes debounce at 300 ms and flush on
  unload and `pagehide`; a quota failure only loses persistence while the in-memory copy still
  survives tab switches; attachments are stashed in memory per child (kept on tab switch, lost
  on reload, at most 20 stashes) and cleared after a successful send;
- style class prefix `sd-` avoids collisions with the host and other plugins.

### 5.12 Selection quoting

- quoting reuses the host's selection interaction instead of adding a button: the
  `message-quotes` plugin registers a "Quote text" overlay under
  `conversation.chat.text-interaction` with key `quote`, and clicking it calls the current
  Session's `inputActions.insertQuote(text, summary?)`;
- the custom composer is a **contenteditable inline editor** (2.5.0) and temporarily replaces
  `inputActions.insertQuote` while mounted, forwarding `(quoted, summary)`: the selection becomes
  an inline quote chip (`“` icon + blue body + single-line ellipsis, `×` on hover; when a
  `0.4.0-alpha.2` `QuoteSummary` is provided, the chip displays `label + body` inline and
  `title / detail / body` as its tooltip), inserted at the current caret (the
  saved Range when unfocused, appended at the end when there is no Range), returning true so
  the host button still runs `clearSelection()` / `dismiss()`; unmounting restores the original
  method. The patch is per Session (each input shell has its own actions) and does not affect
  the main session or other side-chat tabs;
- the chip is isomorphic with the host's `QuotePreview`:
  `span[data-sd-quote][contenteditable=false]` + `span.sd-sidechat-quote-source`
  (`data-quote-preview-text`), storing optional `QuoteSummary` metadata in
  `data-sd-quote-summary`; the quoted body is plain text and cannot be edited inside the
  chip; Backspace at a chip boundary deletes the whole chip;
- the editor persists as segments (`{v:2,segments}`, with optional `summary` per quote, written
  to the same draft key): text and quotes interleave, old plain text migrates automatically,
  with 300 ms debounce and a `pagehide` flush; limits are `MAX_QUOTES = 8`,
  `MAX_QUOTE_CHARS = 8000` per quote, and `MAX_QUOTE_TOTAL_CHARS` in total; clipping a quote
  that exceeds the character cap checks for unclosed Markdown code fences (```` ``` ```` / `~~~`)
  and display math blocks (`$$`) and appends closing markers within the cap so user input is
  never swallowed;
- on send it serializes with the host's `serializeDraftPrompt` rules: trim the leading/trailing
  text, separate quotes with `\n\n`, prefix every line of each quote with `> ` (empty lines
  emit `> `), and never merge adjacent quotes; join each block with `\n\n` boundaries and trim
  the whole result, so the host renders independent native quote blocks;
- an empty or whitespace-only selection does not insert; while `busy` / `fileBusy` it returns
  false and the button stays visible without clearing the selection.

## 6. Key flows

### 6.1 Starting a side discussion

```mermaid
sequenceDiagram
  participant U as User
  participant C as Client
  participant H as Host
  participant S as Subagent manager
  participant T as subagentchat tab
  U->>C: Click the entry point
  C->>C: openTab(side-discussion)
  U->>C: Enter the first question and Start
  C->>H: POST /start
  H->>H: liveAgent(parent)
  H->>H: reserve childId + mark read-only
  H->>S: startActivation(provider=side-discussion, childId, delivery=caller)
  S->>H: prepareContinuable(parent)
  H-->>S: seed = parent events + closers
  S-->>H: childId
  H->>H: captureChild / firstOwnTurn
  H->>H: restrict + guard child tools
  H-->>C: childId + firstOwnTurn
  C->>C: rememberChild + open child chat tab
  C->>T: replace launcher tab
```

### 6.2 Saving as a top-level session

```mermaid
sequenceDiagram
  participant U as User
  participant C as Client
  participant H as Host
  participant A as Agents/Sessions
  U->>C: Click save
  C->>H: POST /save
  H->>H: live child ? snapshot : persist log
  H->>H: buildSeed / resolve preset
  H->>A: createFromData(sessionData.create(seed))
  H->>A: workspace.attachSession
  H-->>C: sessionId
  C->>A: retain + openSession
```

### 6.3 Handoff

```mermaid
sequenceDiagram
  participant U as User
  participant C as Client
  participant H as Host
  participant P as Main session
  U->>C: Click handoff
  C->>C: Extract the question + reply, open the dialog
  U->>C: Choose intent / edit summary / confirm send
  C->>H: POST /handoff
  alt intent = inform
    H->>H: idle ? append user/message : append after turn/end
    H-->>C: { queued, woke: false }
    H-->>P: durable user/message + handoff source (no wake)
    P-->>C: handoff card appears in the main session
    U->>C: Click "let the main session handle it"
    C->>H: POST /handoff-continue
    H->>P: followup(continue message)
  else continue / delegate / ask
    H->>P: followup(handoff message)
    P-->>C: the main session starts processing
  end
```

## 7. Data and persistence

| Data | Location | Lifecycle |
| --- | --- | --- |
| child→parent / firstOwnTurn | browser localStorage | across page refreshes; at most 100 entries |
| side-discussion lifecycle / handle / read-only and editable sets / presence | Host memory | process lifetime; cleaned up on `close`, save, `agent/disposed`, `session/disposed`, plugin unload |
| closed registry / savedAs / pendingDelete | `<DSH_HOME>/side-discussion/state.json` | persisted; a single writer serializes to disk, replayed on startup |
| archive (own events / transcript / meta / manifest) | `<DSH_HOME>/side-discussion/archive/<childId>/` | persisted; written asynchronously after close; startup GC deletes only already-archived host logs that are marked for deletion |
| process liveness marker | `<DSH_HOME>/side-discussion/runtime/<pid>-<host>.json` | process lifetime; deleted on unload; the CLI uses it to hard-reject online instances |
| saved session | DSH session store | persisted; an ordinary top-level session; the source side discussion records `savedAs` |
| handoff user/message | main session session log | persisted; source carries handoffId/intent/summary/child/parent |
| handoff card interaction state | browser memory | page lifetime (whether handled, errors) |
| inform queued waiting for turn/end | Host memory + Agent event listener | until the next turn/end; disposed on plugin unload |
| handoff baseline | browser memory | page lifetime |
| history expansion state | browser memory | page lifetime, collapsed by default |

Saving prefers the live child, then the persisted Session log on disk (`sessionPersistence.open(childId, 'read')`);
the Host no longer keeps a full log mirror. A successful save writes `savedAs` and closes the source side discussion;
saving again is idempotent and returns the existing branch.

- After a page refresh or DSH restart, persisted side discussions can still be saved, with complete history;
- Only when the child session was never persisted (for example, the managed activation was reclaimed and nothing was
  written to disk) does saving return `child-unavailable`;
- Read failures only warn and fall back to the original 409; they never block or alter the child session.

## 8. Compatibility

### 8.1 With `dsh-better-sidebar`

- Own tab kind: `side-discussion`; Better Sidebar uses kinds such as `sidechat`,
  `subagent`, `files`, so they do not overwrite each other.
- Own resources: the launcher needs no resource URL; child sessions use DSH's built-in
  `subagentchat` resource.
- Does not occupy `sidebar.chat.conversation`: that single slot is still provided by
  `@deepseek-ai/dsh-client-ui-subagent`.
- Does not change Better Sidebar's guide chain or settings.
- Known interaction: Better Sidebar's "auto-activate the task management page when a subagent is detected" is
  triggered by side discussions; the client closes this new task tab within 5 seconds of start, which may cause
  one brief flash. Disabling that setting gives a flash-free experience.

### 8.2 With the built-in subagent chat

- Child sessions are rendered by DSH's built-in `subagentchat` tab;
- Inherited-history collapsing is implemented through the button in the child session's input box and Chat's
  `data-chat-turn` grouping;
- Follow-up input for new threads goes through the plugin's own `prompt` route; only old managed threads still use
  DSH's `subagents/prompt` path.

## 9. Security and boundaries

- Host routes accept only same-origin requests that pass the four-layer fence (host admission + Origin/Host +
  security headers + JSON); unauthenticated requests return 401/403.
- Request bodies are limited to 16 MiB, only JSON is parsed, and errors use stable codes.
- Nothing is automatically written to the main session: `delivery: 'caller'`; handoff must go through
  `SideDiscussionForwardAction` + confirmation dialog + the user clicking send.
- **Read-only by default**: the Host registers this at child creation; root `ctx.tools.guard` allows only
  `READ_ONLY_TOOLS` for side-chat children (including `web_search`/`web_fetch`, excluding `cordis_inspect_*`/
  `job_output`), and rejects all other `edit`/`write`/`bash`/`terminal_*`/`send_message`/`subagent*`
  etc.; scoped `restrict` + `guard` are also applied after child creation. This boundary does not rely on prompts.
- What saving creates is a top-level session with no parent/origin, visible to the user in the workspace; it is not
  bound by the read-only guard and is the escape hatch for editing.
- Child session model tool permissions follow the DSH subagent runtime, but this plugin narrows them at the Host
  layer to read-only; no additional privileges are granted.
- The client extends only through public slots/services; history collapsing sets `data-*` on its own chat root node
  and injects scoped CSS —a limited dependency on the Chat DOM, noted under
  "Known limitations".

## 10. Known limitations

| Limitation | Impact | Handling |
| --- | --- | --- |
| History collapsing depends on `data-chat-turn` | the selector may break after a DSH upgrade | check the Chat grouping markers when upgrading |
| Auto task tab closed after the fact | may flash briefly | disable the corresponding Better Sidebar setting |
| Entry only in the latest reply action row | the entry cannot be seen moving while running; scrolling far back into history may fall back to the dock | by design; blank sessions fall back to the dock |
| The read-only allowlist may miss new read-only tools | read-only tools added in new versions are denied by default | check and add them to `READ_ONLY_TOOLS` when upgrading |
| Scoped restrict on cold recovery | after cold recovery, write tools may still be shown; the root guard guarantees execution is denied | re-apply after resume (lifecycle reclaim already covers it) |
| Handoff does not flow back | answers/results stay in the main session, the side discussion does not receive them | product design; save as a top-level session, or start a new side discussion from the main session |
| handoff source depends on the durable source field | if a future version strips unknown source fields, the card degrades to a plain message | cards match by `handoffId` + `handoffSource`; returns null when missing |
| Old handoff messages have no card | `plugin:*` sources from before 2.2.1 are not migrated | only new handoffs go through user source + card |
| Confirmation is not cryptographic proof | a malicious same-origin request can still carry `confirmed: true` | the UI prevents misclicks, it is not an adversarial security boundary |
| Opening after save fails still reports a save failure | the session was actually created | reopen it from the list |
| The handoff baseline is not persisted | old replies from before a page refresh cannot be handed off | after a refresh, only new replies can be handed off |

## 11. Verification

The entry points for automated and manual verification are in `tests/`: `TEST-PLAN.md` (release gate), `TEST-CASES.md` (2.6.0 cases),
`RESULTS-2.6.0.md` / `RESULTS-2.7.0.md` (automated results), `SCENARIOS-HANDOFF.md` (manual handoff scenarios, already executed).
This file no longer keeps a per-version verification diary.

## 12. Evolution direction

- 2.7 candidates: side-discussion lifecycle UI (saved/archived states), export/share, child session search, metrics.
- Handoff stays one-way; no automatic cross-thread flow-back unless real usage evidence appears.
- The read-only boundary stays as it is (network access allowed, no workspace writes); strict mode and SSRF interception are left for later evaluation.

## 13. File inventory

| File | Description |
| --- | --- |
| `index.js` | Host: provider/seed, 19 methods, lifecycle and storage archiving, read-only tool guard |
| `client.js` | Client: entry point, composer, save, badge, history collapsing, handoff dialog/card, archive page |
| `package.json` | bundle export, client inject, `bin`/`files` |
| `tools/prune-sidechats.cjs` | offline cleanup CLI (`dsh-side-chat-prune`, shipped with the package) |
| `CHANGELOG.md` | version change log |
| `cordis.patch.yml` | bundle patch, inserts the `side-discussion` row |
| `locale/en.json` | plugin marketplace display info (English) |
| `locale/zh.json` | plugin marketplace display info (Chinese) |
| `icon.svg` | plugin icon |
| `README.md` | user documentation |
| docs/diagrams/*.png | lifecycle diagrams and usage-path diagrams (Chinese/English, shipped with the package) |
| docs/preview.svg, docs/preview.zh.svg | detail-page feature images (real-screenshot collage, EN/ZH; sources docs/assets/preview-collage*.html, built by 	ools/render-preview.cjs) |
| `docs/guide/`, `docs/assets/` | three-scene guide and demo images/GIFs (in the repository, not shipped with npm) |
| `screenshots.json` | marketplace gallery manifest (repository root, read by the registry nightly task) |
| `DESIGN.md` | this document |
| `design/` | maintainer design/review docs (in the repository, not shipped) |
| `tests/`, `tools/smoke-*.cjs` | development/verification scripts (not shipped) |
