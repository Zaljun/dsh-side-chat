# Side chat: next-step runtime options

## Current state (2.5.1, Plan B implemented)

Plan B is now the default runtime for new side chats, and the user has verified
the end-to-end UI:

- a hidden child is created with `agents.create` (`origin: 'subagent'` +
  `parentSession`) and the full parent seed;
- the Host owns create/prompt/stop/save/models/select-model/set-editable; no
  subagent manager and no `subagent-settled` notice on continuation;
- the client uses a custom composer (send/stop/save/read-only-edit/history/
  model/attachments);
- the descriptor is appended after `inheritedEventCount`, so the generic
  subagent history route loads;
- the child title starts with `Side: ` so Better Sidebar's auto-task detector
  ignores it; a 20-second tab-close fallback remains;
- read-only is the default; the badge is now a toggle with a native
  confirmation and Host `confirmed: true`; saving as top-level remains the
  unrestricted escape hatch;
- older managed threads remain legacy and are not migrated.

Verified by the user: entry position, history load/fold, Q&A/follow-up, no
Better Sidebar task page, read-only badge, save-as-top-level, model option.
The edit toggle's Host behavior is verified with a real child (read-only denied,
enabled wrote a probe, disabled denied again). 2.0.1 fixes the read-only `read`
allowlist scope bug and syncs the badge from Host `/permissions`. 2.0.2 cold-
resumes a persisted hidden child with `agents.resume` + the parent preset, so an
older side chat continues after a DSH restart (verified with RESUME_OK). Edit
permission is intentionally not persisted across plugin reload/DSH restart.

2.1.0 new-thread UX: entry/guide create an empty thread immediately and open the
same conversation UI; composer is bottom-docked and read-only/history/save/model
are visible from the start. The first prompt names the thread. Verified with an
empty-thread self-test (`firstOwnTurn=20`, `Side: New thread` →
`Side: Reply ...`, `FIRST_PROMPT_OK`).

2.2.0 attachments: the custom composer now accepts images and generic files;
images go through `ctx.attachments.admitPromptContent()`, generic files through
`admitEncodedFile()`. Self-test delivered `attach-probe.txt` and the child
answered `ATTACHMENT_RECEIVED`; a user test with a real 7.98 MB PDF also passed
(file block + read-only path, side chat replied). Image understanding depends on
the selected model; skill selection is intentionally out of scope for 2.2 (the
child skill catalog is often empty; the `skill` tool remains model-available).

2.2.1 handoff card fix: handoff messages now use a `kind: "user"` source plus
`handoffSource: "plugin:dsh-side-discussion"` and the handoff fields; Chat then
renders them as user nodes, so `conversation.chat.user.before` can show the
card. `handoff-continue` finds by handoffId/handoffRef. Verified with an
automatic inform (`handoff-74b1b187-...`, `queued: true, woke: false`). Older
plugin-source handoffs remain native context rows without the card.

2.2.2 hides the raw user body under a card by default and adds a
Show body/Hide body toggle, so the handoff text no longer looks like a manual
user input; the full body remains available on demand. User UI verification
passed: card-only, show/hide body, open side chat, inform no auto-wake, continue
wakes, old context handoffs remain native rows.

2.3.0 adds the reasoning-effort selector next to the model selector. Options
come from `model.reasoning.efforts`; model changes pick the model's default
effort; effort changes call `/select-model` with `reasoningEffort`. Verified
with `deepseek-official/deepseek-flash` (`off/low/high/max`, default `high`) and
`agent.model.current()` returning the selected effort. User UI test passed.

2.3.1 makes the handoff card ownership-aware: only the session named by
`source.handoffParent` renders the interactive card. 2.3.2 also hides the entire
inherited handoff row in a side chat, so neither the card nor the raw handoff
body appears as local input; the main card is unchanged.

2.3.3 fixes save after a page reload/DSH restart: when neither a live child nor
the in-memory mirror exists, `save` reads the persisted child log through
`sessionPersistence.open(childId, 'read')` instead of returning 409.

2.3.4 finishes the UI pass: `validate_dsh_ui` / `render_ui` join the
answer-surface allowlist; attachments can be dropped anywhere in the side chat
pane (`[data-sidebar-chat]`), not only on the composer; the tool row uses one
24px / 6px / 11px scale with hover/focus/disabled states; and the send button
uses the host's paired `button-primary-fill` / `label-primary-foreground` tokens
so it stays readable in both themes. User-verified on 2026-12-02 (send-key
readability in dark/light, side-chat-only drop, unified controls); the smoke
scripts and release check are green.

2.3.5 keeps composer drafts per child: text is stored in
`dsh.side-discussion.v1.drafts` (`chat:<childSessionId>`, 50 drafts, 256K chars
each, 1M chars total, 300ms debounce, flush on unmount/pagehide) so it survives
tab switches and reloads, and is cleared only after a successful send.
Attachments stay in an in-memory stash (tab switch keeps them, reload drops
them), matching the host composer; a new side chat never inherits an older
draft. `node --check`, the three smoke scripts, and release-check are green;
manual L6 is in `tests/TEST-CASES.md`.

2.4.0 adds selection quotes. The host `message-quotes` button already appears in
a side chat (the child is a continuable subagent), but it inserts into the host
Lexical draft, which the custom textarea composer never mounts. The composer now
swaps the session's `inputActions.insertQuote` while mounted: the selection
becomes a markdown quote block at the caret, is persisted through the draft
store, and returns true so the host button clears the selection and dismisses;
the Host renders those lines as a native quote in the sent message. The patch is
per session and restored on unmount. Manual L7 is in `tests/TEST-CASES.md`.

2.4.1 turns that text block into a card: the selection becomes a blue quote card
above the textarea (left bar, `×` to delete), while the textarea keeps ordinary
text. Cards are stashed per child in memory (tab switch keeps them, reload drops
them, like attachments; `MAX_QUOTES = 8`, `MAX_QUOTE_CHARS = 8000`) and are
serialized as `> ` blocks only when the message is sent, so the Host still
renders a native quote. `node --check`, all smoke scripts, and release-check are
green; L7 is rerun after the refresh.

2.5.0 implements option A (the inline editor). The composer becomes a
contenteditable surface; a quote is an inline chip at the caret
(`span[data-sd-quote][contenteditable=false]` + the Host `QuotePreview` classes)
that can sit between words, survive tab switches/page reloads through segments
drafts (`{v:2,segments}`), and is deleted whole with Backspace at a chip edge.
Serialization mirrors the Host's `serializeDraftPrompt` (blank line between
quote blocks, `> ` on every line, no merging of adjacent quotes), so the sent
message still renders as native quotes. The Host button, main sessions, and the
per-session `insertQuote` swap are unchanged. `__test` exposes the pure helpers
for smoke assertions; L7 is rerun after `unlag` refresh.

2.5.1 fixes a bug found in that first L7 pass: the chip was not marked
`contenteditable="false"`, so the caret could enter it and typed text became blue
children of the quote. Chips are now atomic; selection, insertion, and Backspace
all guard against a range inside a chip. `node --check` and all smoke scripts are
green; the user re-runs L7 after refreshing.

The full incident/changelog is in [CHANGELOG.md](CHANGELOG.md).

## Next (Phase 2 remainder)

- Skill selection is decided out of scope for 2.2: child subagent-origin skill
  catalogs are often empty, the `skill` tool stays allowlisted, and rebuilding
  the standard trigger pipeline is not justified. Revisit as 3.x if needed.
- Optional: persist the edit opt-in, add a diff/plan confirmation, and tighten
  the model catalog fallback.
- 2.4.0 closes the composer interaction items (answer-surface allowlist,
  pane-wide drag-and-drop, unified tool row, theme-paired button tokens,
  per-thread drafts, selection quotes); the 2.x UI work is closed.
- Native inline quotes need a decision between **A** (in-editor inline quotes,
  ~2–3 days, stays fully hidden) and **S** (managed subagent child + host
  composer, ~1.5–2 days plus a spike, exposes the child in the parent catalog
  and shares the 8-active-subagent cap). The pure host-composer variant was
  rejected at submit (`subagent/unauthorized`); evidence and S-spike steps are
  in `DESIGN.md` §12.1.

## Historical: Level 2 handoff

Confirmed forwards use the Level 2 design:

- `inform` becomes a durable `user/message` with a user source carrying the
  handoff marker/fields and a handoff card, appended directly to the parent
  session **without waking it**. If the parent is running, the append waits for
  `turn/end`.
- `continue` / `delegate` / `ask` use the normal follow-up path and wake the
  parent.
- The card shows source, intent, and summary; informational cards offer
  **Let the main session continue** and **Open side chat**.
- Level 3 (acknowledge/ignore, undo, audit, cross-process idempotency, A2A) is
  deliberately deferred. The source keeps `handoffId` / intent / summary /
  child / parent for future extension.

See `DESIGN.md` for the exact routes, source fields, and card contract.

## Historical: read-only boundary (P0)

Side chats are conversation-first and read-only by default, enforced in the
Host rather than only in the prompt:

- a root `ctx.tools.guard` denies every tool outside `READ_ONLY_TOOLS` for a
  side-chat child (identified by `origin: 'subagent'` + parent header and the
  `side-discussion` descriptor), so a cold-resumed child is still denied;
- the live child additionally gets `tools.restrict()` + a scoped guard to hide
  write tools;
- a **Read-only** badge appears in the sub-chat composer; 2.0 makes it an
  explicit opt-in toggle;
- saving as a top-level session is the escape hatch: the saved header has no
  origin/parent, so it is not restricted.

## Historical: why the remaining items needed a decision

The old side chat was a **managed subagent**. The manager reclaimed the child
after its first turn, and the built-in composer's continuation used
`subagents/prompt` with default parent delivery; that is what produced the
unauthorized `subagent-settled` notice. This was the reason for Plan B.

| Option | Continuation | Standard composer | Skills/model/permissions | Risk |
| --- | --- | --- | --- | --- |
| A. Keep the managed subagent | first turn only | yes | standard controls (skills resolve no child candidates) | none new |
| B. Custom hidden Session | yes, Host-owned | no; custom composer | rebuilt | medium/high |
| C. Delegate to Better Sidebar's `sidechat` | yes | its custom side chat UI | its supported set | depends on that plugin |

## Option B outline (implemented)

1. Host `create`: full-history seed, `agents.create` child with
   `origin: 'subagent'`, `parentSession`, parent preset, keep the Agent handle;
   return the child id and first own turn.
2. Host `prompt`: `agent.followup(...)` on the live child; `stop`: `agent.cancel`.
3. Client: open the child in the built-in subagent chat tab, replace the
   composer via `conversation.composer`, and put Save/History/Stop/model/
   read-only-edit in it.
4. Keep the save route.
5. Verified: the subagent-origin pre-step fence permits a Host `followup`.
6. Model and permission controls rebuilt; attachments/skills remain.

## Option C outline (not chosen)

Open Better Sidebar's native `sidechat` tab from the entry control. That
runtime already provides the full-history in-progress seed, hidden continuable
thread, save-as-new-session, and its own UI. Our forward-to-main action would
have to be made available in its transcript (or kept as a separate action);
the plugin then becomes mostly an entry + forward layer over that runtime.

## Decision

Option B was chosen and implemented. There is no runtime dependency on Better
Sidebar; the `Side: ` title is only a compatibility convention.

The entry now rides the latest finalized assistant action row, immediately
before the branch control; the action slot renders its entries before the
branch, so the branch's right side is not available without a custom overlay
or a composer-accessory slot. The dock entry remains only as the blank-session
fallback.

## Historical: official-composer spike (2026-12-06)

The host composer cannot take over a Plan B child: the host default sink
verifies subagent-manager membership before submit, and the Plan B child is
deliberately created outside the manager. The spike rendered the host composer
and proved the control slots work, but submission failed with
`subagent membership in the active tree could not be verified
(subagent/unauthorized)`; attachments also landed in both panes and the model
seats disappeared. It was rolled back (HEAD `41c2b3a`); the backups are
`backup-2.4.1`, `backup-before-b-spike`, `dist/SideChat-2.4.1.zip`, and
`dist/j3s5i3-dsh-side-chat-2.4.1.tgz`. The remaining A/S decision, costs, and
the S-spike checklist are in `DESIGN.md` §12.1.
