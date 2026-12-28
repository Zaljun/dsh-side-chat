# Side chat in three scenes

**English** · [中文](GUIDE.zh.md)

[Side chat](https://github.com/Zaljun/dsh-side-chat) (`@j3s5i3/dsh-side-chat` 2.7.2)
opens a hidden, saveable conversation beside a running DSH session. It starts from
that session's **history** (the complete log on 0.2.x; completed turns from 0.3),
is read-only by default, and can hand a
confirmed result back to the main session.

This guide covers the three things it is for — **side chat**, **save** and
**forward** — using a demo recorded in a disposable DSH profile. The scene: a
fictional notes app, **Nimbus**, is about to ship 2.0. The main session drafts the
release notes; two side chats handle the questions that would otherwise derail
that thread; one is saved as a top-level session and the other is forwarded back
to the main session as a task.

> Screenshots are 1600×1000; GIFs are 1280×800. The account chip was masked as
> “Demo user”. The screenshots come from a disposable DSH profile with a fictional
> notes app; no real account, workspace or session data is included.

---

## Before you start

- **Requirement:** DSH Desktop on the **0.2.2 line** (`>=0.2.2-rc.2`, `<0.3.0`), **0.3.x**, or the
  **0.4.0 line** (`0.4.0-rc.1` GUI-tested; `0.4.0-alpha.1` and `0.4.0-alpha.2` remain compatible; 2.7.1 also rechecked
  `0.3.0-rc.4`, `0.3.0-rc.2` and `0.2.2-rc.2`).
  2.7.x is the last line that supports 0.2.x, so 0.2.x users should stay there.
- **Install:** Plugins → Add plugin → enter `@j3s5i3/dsh-side-chat`.
- **Where the control is:** every finalized reply's action row has a **Side chat**
  button, immediately left of *Branch into a new conversation* above the composer.
  In a completely blank session it falls back to the composer's ambient row.

---

## 1. Side chat — think next to the work, not in it

The main session has just produced the release-notes draft. Naming is still open,
but asking about it in the main thread would bury the draft under an unrelated
discussion. This is exactly what a side chat is for.

### Step 1 — the main session keeps its thread

![Main session with the Nimbus 2.0 release-notes draft](../assets/en/screenshots/01-main-session.png)

The main conversation stays focused on the draft.

### Step 2 — open a side chat from the latest reply

![Side chat opened beside the main session; numbered callouts 1–5](../assets/en/screenshots/annotated/02-sidechat-open.png)

1. **Side chat** — the entry point on the latest reply's action row.
2. **The side chat pane** — a real, continuable conversation beside the main one.
3. **History** — the inherited conversation is hidden by default; reveal it on demand.
4. **Save** — promote this thread to a normal top-level session.
5. **No workspace writes** — the read-only badge. The side chat cannot edit files,
   run commands, message the main session or spawn subagents unless you explicitly
   opt in. Click the badge to change that for the live thread.

### Step 3 — it starts from the session history

![Inherited history revealed in the side chat pane](../assets/en/screenshots/annotated/03-sidechat-inherited.png)

1. **History** now reads **Hide** — click again to fold the inherited turns away.
2. **The inherited turns** — the main conversation's inherited content is already here
   (the complete log on 0.2.x; completed turns from 0.3). The side chat answers with
   that context; it just does not flood the pane with it.

The first question names the thread, so the tab becomes `Side: …` right away.

### Step 4 — ask, and keep the answer in the side chat

![Side chat answering the naming question; numbered callouts 1–3](../assets/en/screenshots/annotated/04-sidechat-answer.png)

1. **The answer** — a full reply, with the parent conversation available to it.
2. **Forward to main session** — appears on a finalized side reply (see scene 3).
3. **Save** — appears on the composer, always available once the thread has content.

Nothing is written back to the main session automatically. The main conversation
is unchanged.

![Animated: open the side chat, reveal the inherited history, ask a question and get an answer](../assets/en/gifs/sidechat.gif)

**Tips**

- By default the side chat shows only its **own** turns; use **History** to see
  what it inherited.
- Model and reasoning effort are switchable per thread; images/files can be
  attached or dropped anywhere in the pane, and selected text can be quoted into
  the composer.

---

## 2. Save — keep the detour as a normal session

The naming analysis is worth keeping, so the side chat is promoted to a normal
top-level session.

### Step 1 — save the thread

![Saved side chat as a top-level session; the sidebar shows both sessions](../assets/en/screenshots/annotated/05-save-result.png)

1. **The saved session** — saving writes the whole thread to a normal top-level
   session named **Side chat** and opens it. The source side-chat tab closes, so
   there is exactly one writable copy.

The sidebar now shows both sessions in the same workspace: the saved **Side chat**
and the original main session. Saving the same thread again returns the existing
branch instead of duplicating it; saving an empty thread is refused with a
guard message.

### Step 2 — it survives a reload

![The saved session is still in the sidebar after a page reload](../assets/en/screenshots/annotated/06-save-persisted.png)

1. **Still there** — reload the page and the saved session is an ordinary session:
   open it, continue it, rename it, archive it — no plugin-specific steps.

![Animated: save the side chat and switch between the saved session and the main session](../assets/en/gifs/save.gif)

---

## 3. Forward — send one confirmed result back

The second side chat checks the renaming risk. The useful part is a concrete task
for the main session, so it is handed back — one way, with confirmation.

### Step 1 — pick a mode and confirm

![Forward to main session dialog in Delegate mode; numbered callouts 1–6](../assets/en/screenshots/annotated/07-forward-dialog.png)

1. **Mode tabs** — *Inform*, *Delegate*, *Ask*, *Continue*. Each asks only for the
   fields it needs.
2. **Task for the main session** — here: add a “Known issues” bullet covering both
   renaming risks.
3. **Acceptance criteria** — how the main session should judge “done”.
4. **Handoff summary** — the short label shown on the card; it is not sent as
   content.
5. **Confirmation** — nothing is delivered until you tick this.
6. **Send** — the Host validates the handoff and delivers it.

The **Side-chat content** field above is prefilled from the finalized side reply
(and can be edited, or re-selected turn by turn with *Select from side chat*).
*Limits* is optional and stays folded until you need it.

### Step 2 — delivered

![Delivered status in the forward dialog](../assets/en/screenshots/annotated/08-forward-sent.png)

1. **Delivered** — the side chat never receives the answer back; it only reports
   delivery (or *queued*, if the main session is still replying).

### Step 3 — the main session gets a card, not a blob

![Hand-off card in the main session](../assets/en/screenshots/annotated/09-handoff-card.png)

1. **The hand-off card** — mode, summary and actions. The raw body stays hidden
   until you open it. *Open side chat* jumps back to the source thread.

### Step 4 — the main session does the work and reports

![Main session executing the forwarded task and reporting against acceptance criteria](../assets/en/screenshots/annotated/10-main-executed.png)

1. **The card** stays in the main conversation as context.
2. **The execution** — the main session performs the task and reports against each
   acceptance criterion.

![Animated: forward a confirmed task to the main session and watch it execute](../assets/en/gifs/forward.gif)

### The four modes

| Mode | What the main session receives | Does it trigger a reply? |
| --- | --- | --- |
| **Inform** | Context only; the summary and content are reference material. | No — visible on the next turn; the card can also ask the main session to handle it now. |
| **Delegate** | A task plus acceptance criteria. | Yes — the main session executes and reports. |
| **Ask** | One concrete question. | Yes — the main session answers it. |
| **Continue** | A pre-filled main task; the side chat is reference context. | Yes — the main session continues its own task. |

Delivery is **one-way**: answers and results stay in the main session. To keep
working on the material itself, **Save** the side chat as a top-level session.

---

## Reference behaviour

| Behaviour | What to expect |
| --- | --- |
| Read-only by default | The badge reads **No workspace writes**; editing must be opted into per live thread, and resets on close/save/reload. |
| Inherited history | Hidden by default; **History** toggles it. The state is per thread. |
| Save | Creates a normal top-level session named `Side chat`; closes the source tab; saving again returns the existing branch. |
| Forward | One-way, confirmation required in the dialog, Host-validated. `queued` means the main session has an open turn. |
| Closing | Closing or saving archives the side chat's own events; the archive stays searchable on the right-sidebar archive page. |

---

## About this guide

The screenshots were captured with Side chat 2.6.0 on DSH 0.2.2-rc.5, light theme,
1600×1000 (2.7.0 changed the entry and guide copy; the layout is unchanged). The UI
may differ slightly on newer DSH releases. This guide is also
available in [Chinese](GUIDE.zh.md), and the main [README](../../README.md) covers
install, compatibility and the full behaviour reference.
