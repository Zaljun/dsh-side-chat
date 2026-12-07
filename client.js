/**
 * Browser half of the side-discussion bundle.
 *
 * A side discussion is a managed, continuable sub-session started from the
 * first message in the launcher. The Host provider seeds it with the main
 * session's complete durable history (including the live turn, frozen as
 * interrupted); the shipped subagent chat tab renders it, and the normal
 * continuable composer routes follow-ups through `subagents/prompt`.
 *
 * This module only adds the entry points and the explicit forwarding dialog:
 *  - a composer button in the main session that opens the launcher;
 *  - a save button in the sub-session composer that promotes a copy to a
 *    normal top-level session;
 *  - an explicit "forward to main session" action on the sub-session's final
 *    assistant replies. Nothing goes back to the main session by itself.
 */

window.__ModuleLoader__.load({
  id: '@j3s5i3/dsh-side-chat',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useRef, useState, useSyncExternalStore } = React;

    /** Client locale namespace. */
    const NS = 'sideDiscussion';
    /** Native page tab kind for the launcher. */
    const KIND = 'side-discussion';
    /** Native tab type / slot implementation id. */
    const ID = '@j3s5i3/dsh-side-chat';
    /** Assistant-message action cell id. */
    const ACTION_ID = 'side-discussion-forward';
    /** Frame overlay cell id. */
    const OVERLAY_ID = 'side-discussion-forward-dialog';
    /** Main composer entry cell id. */
    const ENTRY_ID = 'side-discussion-entry';
    /** Sub-session composer save cell id. */
    const SAVE_ID = 'side-discussion-save';
    /** Persisted child → parent map. */
    const STORAGE_KEY = 'dsh.side-discussion.v1.children';
    /** Durable user-message source kind carrying a confirmed handoff. */
    const HANDOFF_SOURCE_KIND = 'plugin:dsh-side-discussion';
    const MAX_CHILDREN = 100;
    const BASELINE_LIMIT = 512;

    const zh = {
      'guide.title': '侧边对话',
      'guide.description': '基于完整会话开启可继续的子会话',
      'tab.title': '侧边对话',
      'tab.chatTitle': 'Side chat',
      'entry.label': '侧边对话',
      'launcher.title': '开启侧边对话',
      'launcher.description': '从当前会话的完整历史开始，包含正在进行中的回合（冻结为 interrupted）。它不会自动把回复带回主会话。',
      'launcher.thisSession': '当前会话',
      'launcher.from': '来自 {title}',
      'launcher.fullHistory': '完整历史',
      'launcher.continuable': '可继续',
      'launcher.placeholder': '在这里问一个侧边问题…',
      'launcher.send': '开始',
      'launcher.starting': '正在开启…',
      'launcher.opening': '正在开启侧边对话…',
      'launcher.retry': '重试',
      'launcher.hint': 'Enter 开始 · Shift+Enter 换行',
      'launcher.note': '侧边对话是隐藏的可继续子会话，默认只读：不能编辑文件、运行终端、向主会话发消息或创建子代理。需要保留或编辑时，保存为顶层会话；回传必须由你点击「回传到主会话」并确认。',
      'launcher.running': '主会话正在进行中：快照会包含当前进度，并把进行中的回合冻结为 interrupted。',
      'launcher.blank': '当前会话还没有历史，侧边对话将从空白开始。',
      'launcher.error': '无法开启侧边对话，请稍后重试。',
      'launcher.depth': '侧边对话不能再次开启侧边对话；请回到顶层会话使用。',
      'launcher.limit': '当前子智能体数量已达上限；等一个子会话结束后再试。',
      'history.show': '显示继承的历史',
      'history.hide': '折叠继承的历史',
      'history.short': '历史',
      'history.hide.short': '折叠',
      'readonly.badge': '只读',
      'readonly.editable': '可编辑',
      'readonly.title': '侧边对话默认只读：不能编辑文件、运行终端/命令、向主会话发消息或创建子代理。点击可显式开启编辑权限；默认只读边界仍受 Host 强制。',
      'readonly.enable': '点击开启编辑权限（默认只读）',
      'readonly.disable': '点击关闭编辑权限，恢复只读',
      'readonly.enableConfirm': '确认允许这个侧边对话编辑文件/运行命令吗？默认只读边界会被临时解除。',
      'readonly.failed': '权限切换失败，请稍后重试。',
      'composer.placeholder': '继续问这个侧边对话…',
      'composer.send': '发送',
      'composer.sending': '发送中…',
      'composer.stop': '停止',
      'composer.failed': '操作失败，请稍后重试。',
      'composer.model': '模型',
      'composer.modelFailed': '模型切换失败。',
      'composer.effort': '思考强度',
      'composer.attach': '添加附件',
      'composer.attachFailed': '附件读取失败。',
      'composer.dropHint': '松开以添加附件',
      'composer.remove': '移除',
      'composer.removeQuote': '移除引用',
      'composer.note': '模型可切换 · 编辑权限见徽标',
      'save.action': '保存为顶层会话',
      'save.short': '保存',
      'save.busy': '正在保存…',
      'save.failed': '保存失败，请稍后重试。',
      'save.empty': '没有可保存的历史',
      'forward.action': '回传到主会话',
      'forward.title': '回传到主会话',
      'forward.description': '下面包含你的问题与回复，可按需编辑。选择意图后，内容会以结构化 handoff 进入主会话；「仅告知」不会唤醒主会话，「继续/委托/提问」会。只有点击发送后才会送达。',
      'forward.target': '发送至：{title}',
      'forward.send': '发送',
      'forward.sending': '发送中…',
      'forward.cancel': '取消',
      'forward.close': '关闭',
      'forward.sent': '已发送到主会话。',
      'forward.failed': '发送失败，请稍后重试。',
      'forward.empty': '这段回复没有可回传的文本。',
      'forward.confirm': '我确认：把这段内容作为 handoff 发送到主会话，不需要再次询问。',
      'forward.confirmRequired': '请先勾选确认，再发送。',
      'handoff.from': '侧边对话 handoff',
      'handoff.intent.inform': '仅告知',
      'handoff.intent.continue': '继续处理',
      'handoff.intent.delegate': '委托',
      'handoff.intent.ask': '提问',
      'handoff.summary': '摘要',
      'handoff.continue': '让主会话继续处理',
      'handoff.continuing': '正在交给主会话…',
      'handoff.continued': '已交给主会话',
      'handoff.open': '打开侧边对话',
      'handoff.showBody': '显示正文',
      'handoff.hideBody': '隐藏正文',
      'handoff.full': '完整内容在下方消息中',
      'handoff.queued': '已排队：主会话当前回合结束后会看到它。',
      'handoff.sent': '已作为 handoff 送达主会话。',
      'handoff.failed': 'handoff 发送失败，请稍后重试。',
      'handoff.continueFailed': '无法让主会话继续，请稍后重试。',
      'handoff.continueConfirm': '确认让主会话继续处理这条 handoff？',
      'handoff.intentLabel': '意图',
      'handoff.summaryLabel': '摘要（可编辑）',
      'handoff.informHint': '这张卡片不会唤醒主会话；它会在主会话下次回复时作为上下文出现。',
      'handoff.continueHint': '主会话已收到继续处理的请求。',
    };

    const en = {
      'guide.title': 'Side chat',
      'guide.description': 'Discuss in a continuable sub-session from the full conversation',
      'tab.title': 'Side chat',
      'tab.chatTitle': 'Side chat',
      'entry.label': 'Side chat',
      'launcher.title': 'Start a side chat',
      'launcher.description': 'Start from this session’s full history, including the turn in progress (frozen as interrupted). Replies never return to the main session automatically.',
      'launcher.thisSession': 'this session',
      'launcher.from': 'From {title}',
      'launcher.fullHistory': 'Full history',
      'launcher.continuable': 'Continuable',
      'launcher.placeholder': 'Ask a side question…',
      'launcher.send': 'Start',
      'launcher.starting': 'Starting…',
      'launcher.opening': 'Opening the side chat…',
      'launcher.retry': 'Retry',
      'launcher.hint': 'Enter to start · Shift+Enter for a new line',
      'launcher.note': 'The side chat is a hidden, continuable sub-session and is read-only by default: it cannot edit files, run terminals, message the main session, or spawn subagents. Save it as a top-level session to keep or edit it; a reply reaches the main session only when you choose "Forward to main session" and confirm it.',
      'launcher.running': 'The main session is running: this snapshot includes its current progress and freezes the open turn as interrupted.',
      'launcher.blank': 'This session has no history yet, so the side chat starts empty.',
      'launcher.error': 'Could not start the side chat. Try again.',
      'launcher.depth': 'A side chat cannot start another side chat. Use it from a top-level session.',
      'launcher.limit': 'The subagent limit has been reached. Wait for a side chat to finish and try again.',
      'history.show': 'Show inherited history',
      'history.hide': 'Collapse inherited history',
      'history.short': 'History',
      'history.hide.short': 'Hide',
      'readonly.badge': 'Read-only',
      'readonly.editable': 'Editable',
      'readonly.title': 'The side chat is read-only by default: it cannot edit files, run commands or terminals, message the main session, or spawn subagents. Click to explicitly enable editing; the default read-only boundary stays host-enforced.',
      'readonly.enable': 'Click to enable editing (read-only by default)',
      'readonly.disable': 'Click to disable editing and return to read-only',
      'readonly.enableConfirm': 'Allow this side chat to edit files and run commands? The default read-only boundary will be lifted temporarily.',
      'readonly.failed': 'Could not change the permission. Try again.',
      'composer.placeholder': 'Continue this side chat…',
      'composer.send': 'Send',
      'composer.sending': 'Sending…',
      'composer.stop': 'Stop',
      'composer.failed': 'Could not complete the action. Try again.',
      'composer.model': 'Model',
      'composer.modelFailed': 'Could not switch the model.',
      'composer.effort': 'Reasoning',
      'composer.attach': 'Attach files',
      'composer.attachFailed': 'Could not read the attachment.',
      'composer.dropHint': 'Drop to attach',
      'composer.remove': 'Remove',
      'composer.removeQuote': 'Remove quote',
      'composer.note': 'Model switchable · permission in the badge',
      'save.action': 'Save as top-level session',
      'save.short': 'Save',
      'save.busy': 'Saving…',
      'save.failed': 'Could not save. Try again.',
      'save.empty': 'Nothing to save yet',
      'forward.action': 'Forward to main session',
      'forward.title': 'Forward to main session',
      'forward.description': 'Your question and reply are below and editable. After you choose an intent, the content enters the main session as a structured handoff; Inform does not wake it, while Continue/Delegate/Ask does. Nothing is delivered until you press Send.',
      'forward.target': 'To: {title}',
      'forward.send': 'Send',
      'forward.sending': 'Sending…',
      'forward.cancel': 'Cancel',
      'forward.close': 'Close',
      'forward.sent': 'Sent to the main session.',
      'forward.failed': 'Could not send to the main session. Try again.',
      'forward.empty': 'This reply has no text to forward.',
      'forward.confirm': 'I confirm: send this content as a handoff to the main session; do not ask again.',
      'forward.confirmRequired': 'Tick the confirmation box before sending.',
      'handoff.from': 'Side-chat handoff',
      'handoff.intent.inform': 'Inform',
      'handoff.intent.continue': 'Continue',
      'handoff.intent.delegate': 'Delegate',
      'handoff.intent.ask': 'Ask',
      'handoff.summary': 'Summary',
      'handoff.continue': 'Let the main session continue',
      'handoff.continuing': 'Handing off…',
      'handoff.continued': 'Handed off',
      'handoff.open': 'Open side chat',
      'handoff.showBody': 'Show body',
      'handoff.hideBody': 'Hide body',
      'handoff.full': 'The full content is in the message below',
      'handoff.queued': 'Queued: the main session will see it after its current turn.',
      'handoff.sent': 'Delivered as a handoff to the main session.',
      'handoff.failed': 'Could not send the handoff. Try again.',
      'handoff.continueFailed': 'Could not ask the main session to continue. Try again.',
      'handoff.continueConfirm': 'Let the main session continue with this handoff?',
      'handoff.intentLabel': 'Intent',
      'handoff.summaryLabel': 'Summary (editable)',
      'handoff.informHint': 'This card does not wake the main session; it becomes context on the next reply.',
      'handoff.continueHint': 'The main session was asked to continue.',
    };

    /** Live child → parent map for the save button and forward action. */
    const discussionParents = new Map();

    /** Child → its first own turn; all lower turns belong to the inherited seed. */
    const childFirstTurns = new Map();

    /** Children owned by the Plan B custom runtime (composer takeover). */
    const customChats = new Set();

    /** Child → inherited-history expansion choice (default collapsed). */
    const historyExpanded = new Map();
    const historyListeners = new Set();

    function historyIsCollapsed(childId) {
      return historyExpanded.get(childId) !== true;
    }

    function toggleHistory(childId) {
      historyExpanded.set(childId, historyIsCollapsed(childId));
      for (const listener of historyListeners) listener();
    }

    function subscribeHistory(listener) {
      historyListeners.add(listener);
      return () => { historyListeners.delete(listener); };
    }

    /** Snapshot baseline: replies at or below it are inherited parent history. */
    const snapshotBaselines = new Map();

    /** Restore the persisted child → parent map. */
    function loadChildren() {
      try {
        if (typeof localStorage === 'undefined') return;
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw === null) return;
        const rows = JSON.parse(raw);
        if (!Array.isArray(rows)) return;
        for (const row of rows.slice(-MAX_CHILDREN)) {
          if (row !== null && typeof row === 'object'
            && typeof row.childId === 'string' && typeof row.parentId === 'string') {
            discussionParents.set(row.childId, row.parentId);
            if (row.custom === true) customChats.add(row.childId);
            const first = Number(row.firstOwnTurn);
            if (Number.isSafeInteger(first) && first > 0) childFirstTurns.set(row.childId, first);
          }
        }
      } catch {
        // A denied or corrupt store only loses the convenience buttons.
      }
    }

    /** Remember one side discussion across page reloads. */
    function rememberChild(childId, parentId, firstOwnTurn, custom) {
      discussionParents.set(childId, parentId);
      if (custom === true) customChats.add(childId);
      if (Number.isSafeInteger(firstOwnTurn) && firstOwnTurn > 0) {
        childFirstTurns.set(childId, firstOwnTurn);
      }
      try {
        if (typeof localStorage === 'undefined') return;
        const rows = [...discussionParents.entries()]
          .slice(-MAX_CHILDREN)
          .map(([childId, parentId]) => ({
            childId,
            parentId,
            ...(customChats.has(childId) ? { custom: true } : {}),
            ...(childFirstTurns.has(childId) ? { firstOwnTurn: childFirstTurns.get(childId) } : {}),
          }));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
      } catch {
        // Best effort.
      }
    }

    /** Address of the shipped subagent chat tab for one child. */
    function childChatAddress(childId, parentId) {
      const query = new URLSearchParams({ parent: parentId, mode: 'continuable' });
      return `dsh-resource://subagentchat/session/${encodeURIComponent(childId)}?${query}`;
    }

    /**
     * The shipped subagent-chat tab (id `@deepseek-ai/dsh-client-ui-subagent`)
     * titles itself from `projectionValues.subagent.label`, which only carries
     * the descriptor written at creation time, and falls back to the raw child
     * session id. Registering the tab-title slot for that id lets the tab show
     * the live session title (`Side: <first prompt>`) instead.
     */
    const HOST_CHAT_ID = '@deepseek-ai/dsh-client-ui-subagent';

    /** Parse a `dsh-resource://subagentchat/session/<child>?parent=...` address. */
    function parseHostChatAddress(value) {
      let url;
      try {
        url = new URL(value);
      } catch {
        return null;
      }
      if (url.protocol !== 'dsh-resource:' || url.hostname.toLowerCase() !== 'subagentchat') return null;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length !== 2 || parts[0] !== 'session') return null;
      const parentSessionId = url.searchParams.get('parent');
      if (parentSessionId === null || parentSessionId === '') return null;
      try {
        return { childSessionId: decodeURIComponent(parts[1]), parentSessionId };
      } catch {
        return null;
      }
    }

    /** Subscribe to the host session list when it exposes a store subscription. */
    function subscribeSessionList(ctx, listener) {
      const list = ctx.sessions?.list;
      if (list === undefined || typeof list.subscribe !== 'function') return () => {};
      return list.subscribe(listener);
    }

    /** Reactive tab title for the shipped subagent-chat tab. */
    function createHostChatTitle(ctx, t) {
      return function HostChatTitle({ useTabInfo }) {
        const { tab } = useTabInfo();
        const childId = parseHostChatAddress(tab.contentId)?.childSessionId;
        const listed = useSyncExternalStore(
          (listener) => subscribeSessionList(ctx, listener),
          () => (childId === undefined ? undefined : ctx.sessions.list.getSnapshot().byId[childId]?.title),
        );
        const title = typeof listed === 'string' && listed !== ''
          ? listed
          : (typeof tab.title === 'string' && tab.title !== '' ? tab.title : t('tab.chatTitle'));
        return h('span', { className: 'sd-tab-title' }, title);
      };
    }

    /**
     * Composer drafts: text is persisted per child so switching tabs or
     * reloading the page does not lose it, while attachments stay in memory
     * only (they survive a tab switch and are dropped on reload, matching the
     * host composer). Keys are `chat:<childSessionId>` so a new side chat
     * never inherits an older thread's draft.
     */
    const DRAFT_STORAGE_KEY = 'dsh.side-discussion.v1.drafts';
    const MAX_DRAFTS = 50;
    const MAX_DRAFT_CHARS = 262144;
    const MAX_DRAFT_TOTAL_CHARS = 1048576;
    const DRAFT_FLUSH_DELAY_MS = 300;
    const MAX_ATTACHMENT_STASHES = 20;
    /** A composer keeps at most this many quoted selections at once. */
    const MAX_QUOTES = 8;
    /** Longer selections are clipped so a quote cannot bloat the prompt. */
    const MAX_QUOTE_CHARS = 8000;
    /** Upper bound on all quoted text in one composer, in characters. */
    const MAX_QUOTE_TOTAL_CHARS = MAX_QUOTE_CHARS * MAX_QUOTES;
    /** Blank line the Host puts between a quote block and its neighbours. */
    const QUOTE_SEPARATOR = '\n\n';
    const drafts = new Map();
    const attachmentStashes = new Map();
    let draftsLoaded = false;
    let draftsDirty = false;
    let draftFlushTimer = null;

    function loadDrafts() {
      if (draftsLoaded) return;
      draftsLoaded = true;
      try {
        if (typeof localStorage === 'undefined') return;
        const rows = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) ?? '[]');
        if (!Array.isArray(rows)) return;
        for (const row of rows) {
          if (row !== null && typeof row === 'object'
            && typeof row.key === 'string' && typeof row.text === 'string') {
            drafts.set(row.key, row.text);
          }
        }
      } catch {
        // A denied or corrupt store only drops draft recovery.
      }
    }

    function persistDrafts() {
      if (typeof localStorage === 'undefined') return;
      // Walk newest first while accounting for the size budget, then flip
      // back so the stored array keeps least-recently-written first and the
      // load/eviction order stays consistent with the Map.
      const rows = [];
      let chars = 0;
      for (const [key, text] of [...drafts.entries()].reverse()) {
        if (rows.length >= MAX_DRAFTS) break;
        if (text.length > MAX_DRAFT_CHARS) continue;
        if (rows.length > 0 && chars + text.length > MAX_DRAFT_TOTAL_CHARS) break;
        chars += text.length;
        rows.push({ key, text });
      }
      rows.reverse();
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(rows));
        draftsDirty = false;
      } catch {
        // A full store keeps the in-memory copy (tab switches still work);
        // retry once with the newest half so recent drafts stay durable.
        try {
          localStorage.setItem(
            DRAFT_STORAGE_KEY,
            JSON.stringify(rows.slice(Math.floor(rows.length / 2))),
          );
          draftsDirty = false;
        } catch {
          // Read-only or still over quota: memory only.
        }
      }
    }

    function scheduleDraftFlush() {
      if (draftFlushTimer !== null) clearTimeout(draftFlushTimer);
      draftFlushTimer = setTimeout(() => {
        draftFlushTimer = null;
        persistDrafts();
      }, DRAFT_FLUSH_DELAY_MS);
    }

    function flushDrafts() {
      if (draftFlushTimer !== null) {
        clearTimeout(draftFlushTimer);
        draftFlushTimer = null;
      }
      if (!draftsDirty) return;
      persistDrafts();
    }

    // Threads whose edit grant this page turned on. A refresh or a closed tab
    // gives that grant up: pagehide sends a keepalive revoke, so the next page
    // load starts read-only again. If the browser drops the request, the grant
    // still ends on restart.
    const editableThreads = new Set();

    function revokeEditableThreads() {
      if (editableThreads.size === 0) return;
      const ids = Array.from(editableThreads);
      editableThreads.clear();
      const base = typeof document !== 'undefined' && document.baseURI
        ? document.baseURI
        : (typeof location !== 'undefined' ? location.href : 'http://dsh.invalid/');
      for (const childSessionId of ids) {
        const parentSessionId = discussionParents.get(childSessionId);
        if (parentSessionId === undefined) continue;
        try {
          void fetch(new URL('side-discussion/api/set-editable', base), {
            method: 'POST',
            credentials: 'same-origin',
            keepalive: true,
            headers: {
              'content-type': 'application/json',
              'x-dsh-side-discussion': '1',
            },
            body: JSON.stringify({
              childSessionId,
              parentSessionId,
              editable: false,
              confirmed: true,
            }),
          }).catch(() => {});
        } catch {
          // No keepalive support: the Host still drops the grant on restart.
        }
      }
    }

    const draftKeyFor = (childId) => `chat:${childId}`;
    const readDraft = (key) => {
      loadDrafts();
      return drafts.get(key) ?? '';
    };

    function writeDraft(key, text) {
      loadDrafts();
      // Re-insert on every write so the Map order is least-recently-written
      // first; eviction then matches what persistDrafts keeps.
      drafts.delete(key);
      if (text !== '') drafts.set(key, text);
      while (drafts.size > MAX_DRAFTS * 2) {
        drafts.delete(drafts.keys().next().value);
      }
      draftsDirty = true;
      // Clearing must be durable immediately; typing is debounced.
      if (text === '') flushDrafts(); else scheduleDraftFlush();
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', flushDrafts);
      window.addEventListener('pagehide', revokeEditableThreads);
    }

    /**
     * Composer drafts may hold quote chips next to plain text. The stored
     * shape is `{ v: 2, segments: [{ type: 'text' | 'quote', text }] }`; a
     * legacy plain string is read back as one text segment.
     */
    function mergeComposerSegments(segments) {
      const merged = [];
      for (const segment of segments) {
        if (segment === null || typeof segment !== 'object' || typeof segment.text !== 'string') continue;
        if (segment.text === '') continue;
        const kind = segment.type === 'quote' ? 'quote' : 'text';
        const last = merged[merged.length - 1];
        // Only plain text coalesces: two adjacent chips stay two quotes, just
        // like two adjacent Host quote nodes keep their own block.
        if (last !== undefined && last.type === 'text' && kind === 'text') {
          last.text += segment.text;
          continue;
        }
        merged.push({ type: kind, text: segment.text });
      }
      return merged;
    }

    function segmentsHaveContent(segments) {
      return segments.some((segment) => segment.type === 'quote' || segment.text.trim() !== '');
    }

    function readDraftSegments(key) {
      const raw = readDraft(key);
      if (raw === '') return [];
      if (raw.charCodeAt(0) === 0x7b) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed !== null && typeof parsed === 'object' && parsed.v === 2 && Array.isArray(parsed.segments)) {
            return mergeComposerSegments(parsed.segments);
          }
        } catch {
          // A corrupt record falls back to the legacy plain-text reading.
        }
      }
      return [{ type: 'text', text: raw }];
    }

    const draftRecord = (segments) => JSON.stringify({ v: 2, segments: mergeComposerSegments(segments) });

    /**
     * Quote serialization mirrored from the Host conversation draft: a quote
     * becomes `> `-prefixed lines and the message trims its outer text, so the
     * side chat sends byte-identical prompts to the Host composer.
     */
    function formatQuoteBlock(text) {
      return text.replace(/\r\n?/gu, '\n').split('\n').map((line) => `> ${line}`).join('\n');
    }

    function normalizeQuoteTokens(tokens) {
      const result = [];
      const pushText = (text) => {
        if (text === '') return;
        const last = result[result.length - 1];
        if (last !== undefined && last.kind === 'text') last.text += text;
        else result.push({ kind: 'text', text });
      };
      for (const token of tokens) {
        if (token.kind !== 'quote') {
          pushText(token.text);
          continue;
        }
        const last = result.pop();
        if (last === undefined) {
          result.push(token);
          continue;
        }
        if (last.kind === 'quote') {
          // Keep the previous quote and put the separator text between the
          // two quote blocks.
          result.push(last);
          pushText(QUOTE_SEPARATOR);
        } else {
          const text = last.text.trimEnd();
          if (text !== '') pushText(`${text}${QUOTE_SEPARATOR}`);
        }
        result.push(token);
      }
      for (let index = 0; index < result.length; index++) {
        const token = result[index];
        if (token.kind !== 'quote') continue;
        const next = result[index + 1];
        if (next === undefined || next.kind === 'quote') continue;
        const text = next.text.trimStart();
        if (text === '') {
          // The separator we inserted between two quotes must survive.
          if (next.text === QUOTE_SEPARATOR && result[index + 2]?.kind === 'quote') continue;
          result.splice(index + 1, 1);
          index--;
          continue;
        }
        next.text = `${QUOTE_SEPARATOR}${text}`;
      }
      return result;
    }

    function serializeComposerSegments(segments) {
      const tokens = [];
      for (const segment of mergeComposerSegments(segments)) {
        tokens.push(segment.type === 'quote'
          ? { kind: 'quote', text: segment.text }
          : { kind: 'text', text: segment.text });
      }
      const first = tokens[0];
      if (first !== undefined && first.kind === 'text') first.text = first.text.trimStart();
      const last = tokens[tokens.length - 1];
      if (last !== undefined && last.kind === 'text') last.text = last.text.trimEnd();
      const output = [];
      for (const token of normalizeQuoteTokens(tokens)) {
        if (token.kind === 'quote') output.push(formatQuoteBlock(token.text));
        else if (token.text !== '') output.push(token.text);
      }
      return output.join('');
    }

    /** Quote chip mirroring the Host's QuotePreview markup and hover swap. */
    function createQuoteChip(text, removeLabel, onRemove) {
      const chip = document.createElement('span');
      chip.className = 'sd-sidechat-quote';
      chip.setAttribute('data-sd-quote', '');
      chip.setAttribute('data-quote-preview', '');
      chip.setAttribute('data-removable', '');
      chip.setAttribute('data-sd-quote-text', text);
      // The chip must be an atomic inline object: without this the caret can
      // enter it and the next keystrokes become blue children of the quote.
      chip.setAttribute('contenteditable', 'false');
      chip.setAttribute('spellcheck', 'false');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sd-sidechat-quote-remove';
      button.title = removeLabel;
      button.setAttribute('aria-label', removeLabel);
      button.innerHTML = '<span class="sd-sidechat-quote-mark" aria-hidden="true">\u201c</span>'
        + '<span class="sd-sidechat-quote-close" aria-hidden="true">\u00d7</span>';
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      button.addEventListener('keydown', (event) => { event.stopPropagation(); });
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        onRemove(chip);
      });
      const source = document.createElement('span');
      source.className = 'sd-sidechat-quote-source';
      source.setAttribute('data-quote-preview-text', '');
      source.textContent = text;
      source.title = text;
      chip.append(button, source);
      return chip;
    }

    /** Nearest quote chip around a node, or null when the node is plain text. */
    function quoteChipOf(node) {
      const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      return element?.closest('[data-sd-quote]') ?? null;
    }

    function collectComposerSegments(node) {
      const segments = [];
      for (const child of node.childNodes) {
        if (child.nodeType === 3) {
          segments.push({ type: 'text', text: child.nodeValue ?? '' });
          continue;
        }
        if (child.nodeType !== 1) continue;
        if (child.hasAttribute('data-sd-quote')) {
          segments.push({ type: 'quote', text: child.getAttribute('data-sd-quote-text') ?? '' });
          continue;
        }
        if (child.tagName === 'BR') {
          segments.push({ type: 'text', text: '\n' });
          continue;
        }
        segments.push(...collectComposerSegments(child));
      }
      return mergeComposerSegments(segments);
    }

    function renderComposerSegments(editor, segments, removeLabel, onRemove) {
      editor.textContent = '';
      const fragment = document.createDocumentFragment();
      for (const segment of mergeComposerSegments(segments)) {
        if (segment.type === 'quote') fragment.append(createQuoteChip(segment.text, removeLabel, onRemove));
        else fragment.append(document.createTextNode(segment.text));
      }
      editor.append(fragment);
    }

    /**
     * Better Sidebar can auto-create its task page when it sees a new subagent
     * session. A Plan B side chat is a hidden origin-subagent Session, so close
     * the task tab created around this start and return focus to the chat tab.
     * Never touches tabs that already existed before the start.
     */
    function suppressAutoTaskTabs(ctx, sessionId, before, childId) {
      const service = ctx.sidebarRight;
      if (service === undefined || service.openTabs === undefined) return;
      let stopped = false;
      let timer;
      const clean = () => {
        if (stopped) return;
        let tabs;
        try {
          tabs = service.openTabs.getSnapshot();
        } catch {
          return;
        }
        let closed = false;
        for (const tab of tabs) {
          if (tab.sessionId !== sessionId || before.has(tab.tabId)) continue;
          if (tab.kind === 'dsh-better-sidebar:subagent'
            || (tab.kind.startsWith('dsh-better-sidebar:') && /task|subagent|job/i.test(`${tab.kind} ${tab.contentId}`))) {
            try {
              service.close(tab.tabId);
              closed = true;
            } catch {
              // The tab may already be gone; ignore.
            }
          }
        }
        if (!closed) return;
        const encoded = encodeURIComponent(childId);
        const chat = tabs.find(tab => tab.sessionId === sessionId
          && tab.kind === 'subagentchat'
          && (tab.contentId.includes(encoded) || tab.contentId.includes(childId)));
        if (chat !== undefined) {
          try { service.focus(chat.tabId); } catch { /* focus is best effort */ }
        }
      };
      let dispose = () => {};
      try {
        dispose = service.openTabs.subscribe(clean);
      } catch {
        return;
      }
      clean();
      timer = setTimeout(() => {
        stopped = true;
        clearTimeout(timer);
        dispose();
      }, 20000);
    }

    /** Result of one route call, throwing a readable error on failure. */
    async function callApi(method, payload) {
      const base = typeof document !== 'undefined' && document.baseURI
        ? document.baseURI
        : (typeof location !== 'undefined' ? location.href : 'http://dsh.invalid/');
      const url = new URL(`side-discussion/api/${method}`, base);
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-dsh-side-discussion': '1',
        },
        body: JSON.stringify(payload),
      });
      let data;
      try {
        data = await response.json();
      } catch {
        data = undefined;
      }
      if (!response.ok || data === undefined || data.ok !== true) {
        const message = data && data.error && data.error.message
          ? data.error.message
          : `HTTP ${response.status}`;
        const error = new Error(message);
        if (data && data.error && typeof data.error.code === 'string') error.code = data.error.code;
        throw error;
      }
      return data;
    }

    /** Friendly copy for a failed start/save. */
    function requestErrorText(error, t) {
      const message = String(error && error.message ? error.message : error);
      if (/depth|delegation/i.test(message)) return t('launcher.depth');
      if (/limit|capacity|maxActive/i.test(message)) return t('launcher.limit');
      return t('launcher.error');
    }

    /** Remember a baseline without growing without bound. */
    function rememberBaseline(childId, seq) {
      if (!snapshotBaselines.has(childId) && snapshotBaselines.size >= BASELINE_LIMIT) {
        const oldest = snapshotBaselines.keys().next().value;
        if (oldest !== undefined) snapshotBaselines.delete(oldest);
      }
      snapshotBaselines.set(childId, seq);
    }

    /** Readable text from one assistant node. */
    function assistantTextOf(node) {
      if (node === null || typeof node !== 'object' || !Array.isArray(node.blocks)) return '';
      const parts = [];
      for (const block of node.blocks) {
        if (block !== null && typeof block === 'object' && block.kind === 'text' && typeof block.text === 'string') {
          parts.push(block.text);
        }
      }
      return parts.join('').trim();
    }

    /** Find the assistant node for one durable message id. */
    function findAssistantNode(snapshot, messageId) {
      const nodes = snapshot && snapshot.legacy && snapshot.legacy.nodes;
      if (!Array.isArray(nodes)) return undefined;
      for (let index = nodes.length - 1; index >= 0; index--) {
        const node = nodes[index];
        if (node !== null && typeof node === 'object'
          && node.kind === 'assistant' && node.messageId === messageId) return node;
      }
      return undefined;
    }

    /** Text of the user message that preceded one assistant reply. */
    function questionBefore(snapshot, assistantNode) {
      const nodes = snapshot && snapshot.legacy && snapshot.legacy.nodes;
      if (!Array.isArray(nodes) || assistantNode === undefined) return '';
      const limit = Number(assistantNode.seq);
      for (let index = nodes.length - 1; index >= 0; index--) {
        const node = nodes[index];
        if (node === null || typeof node !== 'object' || node.kind !== 'user') continue;
        const seq = Number(node.seq);
        if (Number.isFinite(seq) && Number.isFinite(limit) && seq >= limit) continue;
        const parts = [];
        if (Array.isArray(node.content)) {
          for (const block of node.content) {
            if (block !== null && typeof block === 'object'
              && block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
          }
        }
        const text = parts.join('').trim();
        if (text !== '') return text;
      }
      return '';
    }

    /** Highest event seq in the currently loaded chat window. */
    function highestSeq(snapshot) {
      const nodes = snapshot && snapshot.legacy && snapshot.legacy.nodes;
      if (!Array.isArray(nodes)) return 0;
      let max = 0;
      for (const node of nodes) {
        const seq = node && Number(node.seq);
        if (Number.isFinite(seq) && seq > max) max = seq;
      }
      return max;
    }

    /** Latest finalized assistant message id in the loaded window. */
    function latestAssistantMessageId(snapshot) {
      const nodes = snapshot && snapshot.legacy && snapshot.legacy.nodes;
      if (!Array.isArray(nodes)) return undefined;
      for (let index = nodes.length - 1; index >= 0; index--) {
        const node = nodes[index];
        if (node !== null && typeof node === 'object'
          && node.kind === 'assistant' && typeof node.messageId === 'string') return node.messageId;
      }
      return undefined;
    }

    /** Chat-bubble-with-clock glyph used by the entry and guide card. */
    function SideDiscussionIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        d: 'M4.75 6.25A2.5 2.5 0 0 1 7.25 3.75h9.5a2.5 2.5 0 0 1 2.5 2.5v7.5a2.5 2.5 0 0 1-2.5 2.5h-4.9l-4.05 3.02a.75.75 0 0 1-1.2-.6v-2.42h-.1a2.5 2.5 0 0 1-2.5-2.5v-7.5Z',
        stroke: 'currentColor',
        strokeWidth: '1.6',
        strokeLinejoin: 'round',
      }),
      h('circle', { cx: '12', cy: '9.75', r: '2.9', stroke: 'currentColor', strokeWidth: '1.6' }),
      h('path', {
        d: 'M12 8.3v1.6l1.15.85',
        stroke: 'currentColor',
        strokeWidth: '1.6',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }));
    }

    /** Arrow-into-chat glyph for the forward action. */
    function ForwardIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', { d: 'M4 12h9.5', stroke: 'currentColor', strokeWidth: '1.7', strokeLinecap: 'round' }),
      h('path', {
        d: 'm10.5 8.5 3.5 3.5-3.5 3.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M15.5 4.75h2.25A2.25 2.25 0 0 1 20 7v10a2.25 2.25 0 0 1-2.25 2.25H15.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
      }));
    }

    /** Down-into-tray glyph for saving the sub-session. */
    function SaveIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        d: 'M12 4.5v9.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
      }),
      h('path', {
        d: 'm8.5 10.5 3.5 3.5 3.5-3.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M5 15.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
      }));
    }

    /** Clock-arrow glyph for the inherited-history toggle. */
    function HistoryIcon({ size = 16 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        d: 'M4.5 12a7.5 7.5 0 1 1 2.2 5.3',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M4.5 16.5v-4.5h4.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M12 8.5v4l2.5 1.5',
        stroke: 'currentColor',
        strokeWidth: '1.7',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }));
    }

    const CSS = `
.sd-root { display: flex; width: 100%; height: 100%; min-width: 0; min-height: 0; color: var(--dsw-alias-label-primary); }
.sd-root > * { min-width: 0; min-height: 0; }
.sd-launcher { box-sizing: border-box; width: 100%; height: 100%; overflow: auto; padding: 16px 14px 24px; display: flex; flex-direction: column; gap: 12px; }
.sd-launcher-head { display: flex; align-items: flex-start; gap: 10px; }
.sd-launcher-icon { width: 34px; height: 34px; border-radius: 10px; display: flex; align-items: center; justify-content: center; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); flex: none; }
.sd-launcher-title { margin: 0; font-size: 15px; line-height: 1.35; font-weight: 600; }
.sd-launcher-desc { margin: 2px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.sd-launcher-meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sd-chip { min-width: 0; max-width: 100%; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; padding: 2px 8px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-card { box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.sd-input { box-sizing: border-box; width: 100%; min-height: 104px; max-height: 260px; resize: vertical; border: 0; outline: 0; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.55; padding: 2px 2px 0; }
.sd-input::placeholder { color: var(--dsw-alias-label-secondary); }
.sd-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.sd-hint { font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-button { appearance: none; border: 1px solid transparent; border-radius: 8px; font: inherit; font-size: 13px; font-weight: 500; height: 30px; padding: 0 12px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; white-space: nowrap; }
.sd-button-primary { background: var(--dsw-alias-button-primary-fill, #4f6ef7); color: var(--dsw-alias-label-primary-foreground, #fff); }
.sd-button-primary:hover:not(:disabled) { filter: brightness(1.06); }
.sd-button-ghost { background: transparent; color: var(--dsw-alias-label-secondary); }
.sd-button-ghost:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-button:disabled { opacity: .55; cursor: default; }
.sd-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.sd-launcher-note { margin: 0; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.sd-error { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
.sd-action, .sd-tool { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; border-radius: 6px; cursor: pointer; padding: 0; }
.sd-action:hover, .sd-tool:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-action:focus-visible, .sd-tool:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sd-tool:disabled { opacity: .5; cursor: default; }
.sd-tool-inline { margin-right: 2px; }
.sd-readonly-badge { appearance: none; display: inline-flex; align-items: center; height: 24px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; line-height: 1; white-space: nowrap; cursor: pointer; }
.sd-readonly-badge:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-readonly-badge:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sd-readonly-badge:disabled { opacity: .55; cursor: default; }
.sd-readonly-badge-editable { color: var(--dsw-alias-state-success-primary, #2f9e44); border-color: var(--dsw-alias-state-success-primary, #2f9e44); }
.sd-readonly-badge-editable:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-state-success-primary, #2f9e44); }
.sd-readonly-error { font-size: 10px; color: var(--dsw-alias-state-error-primary); }
.sd-sidechat-composer { display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.sd-sidechat-composer[data-sd-dragging] { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); }
.sd-sidechat-drop-hint { font-size: 11px; line-height: 1.4; color: var(--dsw-alias-brand-primary); }
.sd-sidechat-input-row { display: flex; gap: 8px; align-items: flex-end; }
.sd-sidechat-attach { appearance: none; flex: none; width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.sd-sidechat-attach:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-sidechat-attach:disabled { opacity: .5; cursor: default; }
.sd-sidechat-attachments { display: flex; flex-wrap: wrap; gap: 6px; }
.sd-sidechat-attachment { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 2px 4px 2px 7px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; font-size: 10px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.sd-sidechat-attachment-name { max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-sidechat-attachment-remove { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: inherit; font-size: 12px; line-height: 1; padding: 0 2px; }
.sd-sidechat-attachment-remove:hover { color: var(--dsw-alias-state-error-primary); }
.sd-sidechat-input-wrap { position: relative; display: flex; flex-direction: column; gap: 4px; flex: 1 1 auto; min-width: 0; padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); }
.sd-sidechat-input-wrap:focus-within { border-color: var(--dsw-alias-brand-primary); }
.sd-sidechat-input-host { width: 100%; min-width: 0; }
.sd-sidechat-input { box-sizing: border-box; display: block; width: 100%; min-height: 24px; max-height: 160px; overflow-y: auto; border: 0; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; padding: 0; outline: none; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; }
.sd-sidechat-placeholder { position: absolute; top: 6px; left: 8px; right: 40px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); pointer-events: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-sidechat-quote { display: inline-flex; align-items: baseline; gap: 4px; box-sizing: border-box; max-width: min(80%, 300px); margin: 0; padding: 0; vertical-align: baseline; color: var(--dsw-alias-state-business-primary, #4f6ef7); font-size: 13px; line-height: 20px; }
.sd-sidechat-quote-source { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: inherit; }
.sd-sidechat-quote-remove { display: grid; place-items: center; align-self: center; flex: none; width: 16px; height: 16px; padding: 0; border: none; border-radius: 50%; background: transparent; color: inherit; font: inherit; cursor: pointer; user-select: none; }
.sd-sidechat-quote-mark, .sd-sidechat-quote-close { grid-area: 1 / 1; transition: opacity 120ms ease; line-height: 1; }
.sd-sidechat-quote-mark { font-size: 15px; font-weight: 600; }
.sd-sidechat-quote-close { opacity: 0; font-size: 14px; }
.sd-sidechat-quote:hover .sd-sidechat-quote-mark, .sd-sidechat-quote:focus-within .sd-sidechat-quote-mark { opacity: 0; }
.sd-sidechat-quote:hover .sd-sidechat-quote-close, .sd-sidechat-quote:focus-within .sd-sidechat-quote-close { opacity: 1; }
@media (hover: none) { .sd-sidechat-quote-mark { opacity: 0; } .sd-sidechat-quote-close { opacity: 1; } }
.sd-sidechat-send { appearance: none; height: 36px; padding: 0 14px; border: 0; border-radius: 8px; background: var(--dsw-alias-button-primary-fill, #4f6ef7); color: var(--dsw-alias-label-primary-foreground, #fff); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; }
.sd-sidechat-send:hover:not(:disabled) { filter: brightness(1.06); }
.sd-sidechat-send:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.sd-sidechat-send:disabled { opacity: .5; cursor: default; }
.sd-sidechat-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sd-sidechat-stop { appearance: none; height: 24px; padding: 0 9px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 6px; background: transparent; color: var(--dsw-alias-state-error-primary); font: inherit; font-size: 11px; cursor: pointer; }
.sd-sidechat-note { margin-left: auto; font-size: 10px; line-height: 1.3; color: var(--dsw-alias-label-secondary); }
.sd-sidechat-model { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sd-sidechat-model select { height: 24px; max-width: 170px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; padding: 0 6px; outline: none; }
.sd-sidechat-model select:hover:not(:disabled) { border-color: var(--dsw-alias-label-secondary); }
.sd-sidechat-model select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sd-sidechat-model select:disabled { opacity: .55; cursor: default; }
.sd-sidechat-error { margin: 0; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-state-error-primary); }
.sd-tool-failed { color: var(--dsw-alias-state-error-primary); }
.sd-save-button { appearance: none; border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary); height: 24px; border-radius: 6px; padding: 0 8px; display: inline-flex; align-items: center; gap: 4px; font: inherit; font-size: 11px; line-height: 1; cursor: pointer; white-space: nowrap; }
.sd-save-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-save-button:disabled { opacity: .55; cursor: default; }
.sd-save-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sd-history-button { appearance: none; border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary); height: 24px; border-radius: 6px; padding: 0 8px; display: inline-flex; align-items: center; gap: 4px; font: inherit; font-size: 11px; line-height: 1; cursor: pointer; white-space: nowrap; }
.sd-history-button:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-history-button:disabled { opacity: .55; cursor: default; }
.sd-history-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sd-save-failed { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.sd-save-error { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; line-height: 1.3; color: var(--dsw-alias-state-error-primary); }
.sd-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0, 0, 0, .42); pointer-events: auto; }
.sd-dialog { box-sizing: border-box; width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 64px); overflow: auto; background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; box-shadow: 0 20px 60px rgba(0, 0, 0, .3); padding: 20px; }
.sd-dialog-title { margin: 0 0 6px; font-size: 15px; font-weight: 600; line-height: 1.4; }
.sd-dialog-desc { margin: 0 0 12px; font-size: 13px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.sd-target { margin: 0 0 8px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sd-textarea { box-sizing: border-box; width: 100%; min-height: 160px; resize: vertical; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.55; padding: 10px 12px; outline: none; }
.sd-textarea:focus { border-color: var(--dsw-alias-brand-primary); }
.sd-confirm { display: flex; align-items: flex-start; gap: 8px; margin: 10px 0 2px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.sd-confirm input { margin: 2px 0 0; accent-color: var(--dsw-alias-brand-primary); }
.sd-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
.sd-sent { margin: 12px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-success-primary); }
.sd-handoff-fields { display: flex; gap: 8px; align-items: flex-end; margin: 0 0 10px; }
.sd-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.sd-field-grow { flex: 1 1 auto; }
.sd-field-label { font-size: 11px; line-height: 1.3; color: var(--dsw-alias-label-secondary); }
.sd-select, .sd-input { box-sizing: border-box; height: 30px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; padding: 0 8px; outline: none; }
.sd-select:focus, .sd-input:focus { border-color: var(--dsw-alias-brand-primary); }
.sd-handoff-card { box-sizing: border-box; margin: 6px 0 8px; padding: 10px 12px; max-width: min(760px, 100%); border: 1px solid var(--dsw-alias-border-l1); border-left: 3px solid var(--dsw-alias-brand-primary); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-handoff-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sd-handoff-title { font-size: 12px; font-weight: 600; line-height: 1.4; }
.sd-handoff-badge { font-size: 10px; line-height: 1.4; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); }
.sd-handoff-intent-continue, .sd-handoff-intent-delegate, .sd-handoff-intent-ask { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.sd-handoff-summary { margin: 6px 0; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); word-break: break-word; }
.sd-handoff-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 6px; }
.sd-handoff-button, .sd-handoff-link { appearance: none; height: 24px; padding: 0 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; line-height: 1; cursor: pointer; }
.sd-handoff-button { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.sd-handoff-button:hover:not(:disabled), .sd-handoff-link:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sd-handoff-button:disabled { opacity: .55; cursor: default; }
.sd-handoff-done { font-size: 11px; color: var(--dsw-alias-state-success-primary); }
.sd-handoff-hint { margin: 6px 0 0; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary); }
.sd-handoff-error { margin: 6px 0 0; font-size: 11px; line-height: 1.45; color: var(--dsw-alias-state-error-primary); }
[data-sd-handoff-row] [class*="userStack"] { display: none !important; }
[data-sd-handoff-row] [data-message-bubble] { display: none !important; }
[data-sd-handoff-row] > [class*="actions"] { display: none !important; }
[data-sd-handoff-row][data-sd-handoff-expanded] [class*="userStack"] { display: flex !important; }
[data-sd-handoff-row][data-sd-handoff-expanded] [data-message-bubble] { display: block !important; }
[data-sd-handoff-row][data-sd-handoff-expanded] > [class*="actions"] { display: flex !important; }
[data-sd-handoff-row][data-sd-handoff-foreign] { display: none !important; }
`;

    /** Scoped style block; every selector is unique to this plugin. */
    function Styles() { return h('style', null, CSS); }

    /** Guide-opened page: create an empty thread and replace itself with it. */
    function createLauncher(ctx, t) {
      return function SideDiscussionLauncher({ useTabInfo, useSession, sessionId, t: injectedT }) {
        const tt = injectedT || t;
        const { tab } = useTabInfo();
        const subagent = useSession((state) => state.subagent);
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState('');
        const started = useRef(false);
        const start = async (force) => {
          if (busy || (started.current && force !== true)) return;
          started.current = true;
          setBusy(true);
          setError('');
          if (sessionId === undefined) {
            setError(tt('launcher.error'));
            setBusy(false);
            return;
          }
          if (subagent !== null && subagent !== undefined) {
            setError(tt('launcher.depth'));
            setBusy(false);
            return;
          }
          let before;
          try {
            before = new Set((ctx.sidebarRight.openTabs?.getSnapshot?.() ?? [])
              .filter((item) => item.sessionId === sessionId)
              .map((item) => item.tabId));
          } catch {
            before = new Set();
          }
          try {
            const result = await callApi('create', { parentSessionId: sessionId, text: '' });
            if (tab.signal.aborted) return;
            rememberChild(result.childSessionId, sessionId, result.firstOwnTurn, true);
            tab.actions.openResource(
              childChatAddress(result.childSessionId, sessionId),
              { replaceTab: true },
            );
            suppressAutoTaskTabs(ctx, sessionId, before, result.childSessionId);
          } catch (cause) {
            console.warn('[side-discussion] could not open the new side chat:', cause);
            setError(requestErrorText(cause, t));
          } finally {
            setBusy(false);
          }
        };
        useEffect(() => {
          void start();
        }, []);
        return h('div', { className: 'sd-root', 'data-side-discussion-launcher': '' },
          h(Styles),
          h('div', { className: 'sd-launcher' },
            error === ''
              ? h('p', { className: 'sd-launcher-note' }, tt('launcher.opening'))
              : h(React.Fragment, null,
                h('p', { className: 'sd-error', role: 'alert' }, error),
                h('button', {
                  type: 'button',
                  className: 'sd-button sd-button-primary',
                  disabled: busy,
                  onClick: () => { void start(true); },
                }, tt('launcher.retry')))));
      };
    }

    /** Composer entry button in the main session. */
    function createEntry(ctx, t) {
      return function SideDiscussionEntry({ messageId, sessionId, useSession, useChat, t: injectedT }) {
        const tt = injectedT || t;
        const subagent = useSession((state) => state.subagent);
        const running = useSession((state) => state.running);
        const latest = useChat((snapshot) => latestAssistantMessageId(snapshot));
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState('');
        if (subagent !== null && subagent !== undefined) return null;
        // The dock entry is the blank-session fallback; the action-row entry is
        // the only one shown once a finalized assistant message exists. While
        // the main session is running, the action row is not dependable (the
        // turn is streaming), so keep the entry reachable on the composer dock
        // instead of hiding both.
        if (messageId === undefined) {
          if (latest !== undefined && !running) return null;
        } else if (running || latest !== messageId) {
          return null;
        }
        const inline = messageId !== undefined;
        const startNew = async () => {
          if (busy || sessionId === undefined) return;
          setBusy(true);
          setError('');
          let before;
          try {
            before = new Set((ctx.sidebarRight.openTabs?.getSnapshot?.() ?? [])
              .filter((item) => item.sessionId === sessionId)
              .map((item) => item.tabId));
          } catch {
            before = new Set();
          }
          try {
            // Create the empty thread immediately so the tab opens with the
            // same conversation composer (bottom-docked, all controls visible)
            // that the thread uses after it starts.
            const result = await callApi('create', { parentSessionId: sessionId, text: '' });
            rememberChild(result.childSessionId, sessionId, result.firstOwnTurn, true);
            ctx.sidebarRight.openResource(
              childChatAddress(result.childSessionId, sessionId),
              { preferNewPane: true },
            );
            suppressAutoTaskTabs(ctx, sessionId, before, result.childSessionId);
          } catch (cause) {
            console.warn('[side-discussion] could not create the side chat:', cause);
            setError(requestErrorText(cause, t));
          } finally {
            setBusy(false);
          }
        };
        return h(React.Fragment, null,
          h(Styles),
          h('button', {
            type: 'button',
            className: inline ? 'sd-tool sd-tool-inline' : 'sd-tool',
            title: error !== '' ? error : tt('entry.label'),
            'aria-label': tt('entry.label'),
            disabled: busy,
            'data-side-discussion-entry': inline ? 'inline' : 'dock',
            onClick: () => { void startNew(); },
          }, h(SideDiscussionIcon, { size: 16 })));
      };
    }

    /** Read-only policy badge in the sub-session composer. */
    function createReadOnlyBadge(ctx, t) {
      return function SideDiscussionReadOnlyBadge({ sessionId, t: injectedT }) {
        const tt = injectedT || t;
        const parentId = discussionParents.get(sessionId);
        const [editable, setEditable] = useState(false);
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState('');
        useEffect(() => {
          let cancelled = false;
          callApi('permissions', { childSessionId: sessionId })
            .then((data) => {
              if (cancelled) return;
              if (data.editable === true) editableThreads.add(sessionId);
              setEditable(data.editable === true);
            })
            .catch((cause) => {
              console.warn('[side-discussion] could not read the side chat permission:', cause);
            });
          return () => { cancelled = true; };
        }, [sessionId]);
        if (parentId === undefined) return null;
        const toggle = async () => {
          if (busy) return;
          const next = !editable;
          if (next && typeof window !== 'undefined' && !window.confirm(tt('readonly.enableConfirm'))) return;
          setBusy(true);
          setError('');
          try {
            await callApi('set-editable', { childSessionId: sessionId, parentSessionId: parentId, editable: next, confirmed: true });
            if (next) editableThreads.add(sessionId);
            else editableThreads.delete(sessionId);
            setEditable(next);
          } catch (cause) {
            console.warn('[side-discussion] could not change the side chat permission:', cause);
            setError(tt('readonly.failed'));
          } finally {
            setBusy(false);
          }
        };
        return h(React.Fragment, null,
          h(Styles),
          h('button', {
            type: 'button',
            className: editable ? 'sd-readonly-badge sd-readonly-badge-editable' : 'sd-readonly-badge',
            title: editable ? tt('readonly.disable') : tt('readonly.enable'),
            disabled: busy,
            onClick: () => { void toggle(); },
            'data-side-discussion-readonly': editable ? 'editable' : 'readonly',
          }, editable ? tt('readonly.editable') : tt('readonly.badge')),
          error === '' ? null : h('span', { className: 'sd-readonly-error' }, error));
      };
    }

    /** Save button in the sub-session's composer. */
    function createSave(ctx, t) {
      return function SideDiscussionSave({ sessionId, t: injectedT }) {
        const tt = injectedT || t;
        const parentId = discussionParents.get(sessionId);
        const [busy, setBusy] = useState(false);
        const [failed, setFailed] = useState(false);
        const [failure, setFailure] = useState('');
        if (parentId === undefined) return null;
        const save = async () => {
          if (busy) return;
          setBusy(true);
          setFailed(false);
          setFailure('');
          try {
            const result = await callApi('save', { childSessionId: sessionId, parentSessionId: parentId });
            try {
              const reference = ctx.sessions.retain(result.sessionId, { source: 'sideDiscussion' });
              try {
                await reference.ready;
              } finally {
                reference.release();
              }
            } catch (error) {
              // The saved session is durable even if this local retain cannot
              // open it yet; the open below is the user-facing step.
              console.warn('[side-discussion] could not retain the saved session:', error);
            }
            if (ctx.uiWorkspace && typeof ctx.uiWorkspace.openSession === 'function') {
              ctx.uiWorkspace.openSession(result.sessionId);
            }
          } catch (error) {
            console.warn('[side-discussion] could not save the side chat:', error);
            setFailed(true);
            setFailure(error && error.code === 'child-empty'
              ? tt('save.empty')
              : String(error && error.message ? error.message : error));
          } finally {
            setBusy(false);
          }
        };
        return h(React.Fragment, null,
          h(Styles),
          h('button', {
            type: 'button',
            className: `sd-save-button${failed ? ' sd-save-failed' : ''}`,
            title: failed ? `${tt('save.failed')} ${failure}` : tt('save.action'),
            'aria-label': tt('save.action'),
            disabled: busy,
            'data-side-discussion-save': '',
            onClick: (event) => {
              event.preventDefault();
              event.stopPropagation();
              void save();
            },
          }, h(SaveIcon, { size: 14 }), h('span', null, busy ? tt('save.busy') : tt('save.short'))),
          failed ? h('span', { className: 'sd-save-error', title: failure }, failure || tt('save.failed')) : null);
      };
    }

    /** Collapse the inherited seed turns while keeping them model-visible. */
    function createHistoryToggle(ctx, t) {
      return function SideDiscussionHistoryToggle({ sessionId, t: injectedT }) {
        const tt = injectedT || t;
        const first = childFirstTurns.get(sessionId);
        const collapsed = useSyncExternalStore(
          subscribeHistory,
          () => historyIsCollapsed(sessionId),
          () => historyIsCollapsed(sessionId),
        );
        const buttonRef = useRef(null);
        useEffect(() => {
          if (first === undefined || first <= 1) return undefined;
          const node = buttonRef.current;
          if (node === null) return undefined;
          const root = node.closest('[data-sidebar-chat]') || node.closest('[data-conversation-scroll]');
          if (root === null) return undefined;
          root.setAttribute('data-sd-child', sessionId);
          root.setAttribute('data-sd-history', collapsed ? 'collapsed' : 'expanded');
          return () => {
            root.removeAttribute('data-sd-child');
            root.removeAttribute('data-sd-history');
          };
        }, [collapsed, first, sessionId]);
        if (first === undefined || first <= 1) return null;
        const rules = [];
        const limit = Math.min(first - 1, 200);
        for (let turn = 1; turn <= limit; turn++) {
          rules.push(`[data-sd-child="${sessionId}"] [data-chat-turn="${turn}"]`);
        }
        const css = collapsed ? `${rules.join(',')} { display: none !important; }` : '';
        return h(React.Fragment, null,
          h(Styles),
          css === '' ? null : h('style', null, css),
          h('button', {
            ref: buttonRef,
            type: 'button',
            className: 'sd-history-button',
            title: collapsed ? tt('history.show') : tt('history.hide'),
            'aria-label': collapsed ? tt('history.show') : tt('history.hide'),
            'data-side-discussion-history': '',
            onClick: (event) => {
              event.preventDefault();
              event.stopPropagation();
              toggleHistory(sessionId);
            },
          }, h(HistoryIcon, { size: 14 }),
          h('span', null, collapsed ? tt('history.short') : tt('history.hide.short'))));
      };
    }

    /** Plan B composer: Host-owned prompt/stop, no subagents/prompt path. */
    function createSideChatComposer(ctx, t) {
      const ReadOnly = createReadOnlyBadge(ctx, t);
      const History = createHistoryToggle(ctx, t);
      const Save = createSave(ctx, t);
      return function SideChatComposer({ sessionId, inputActions, useSession, t: injectedT }) {
        const tt = injectedT || t;
        const parentId = discussionParents.get(sessionId);
        const draftKey = draftKeyFor(sessionId);
        const draftKeyRef = useRef(draftKey);
        const [hasContent, setHasContent] = useState(() => segmentsHaveContent(readDraftSegments(draftKey)));
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState('');
        const [catalog, setCatalog] = useState(null);
        const [selection, setSelection] = useState(null);
        const [modelBusy, setModelBusy] = useState(false);
        const [attachments, setAttachments] = useState(() => attachmentStashes.get(draftKey) ?? []);
        const [fileBusy, setFileBusy] = useState(false);
        const [dragging, setDragging] = useState(false);
        const composerRef = useRef(null);
        const editorHostRef = useRef(null);
        const editorRef = useRef(null);
        const savedRangeRef = useRef(null);
        const composingRef = useRef(false);
        const ttRef = useRef(tt);
        const sendRef = useRef(null);
        const removeQuoteChipRef = useRef(null);
        const quoteInsertionRef = useRef(null);
        const fileInputRef = useRef(null);
        const addFilesRef = useRef(null);
        const attachmentsRef = useRef(attachments);
        const loadedDraftKeyRef = useRef(draftKey);
        const dragStateRef = useRef({ busy: false, fileBusy: false, enabled: true });
        const running = useSession((state) => state.running);
        ttRef.current = tt;
        draftKeyRef.current = draftKey;
        useEffect(() => {
          let cancelled = false;
          callApi('models', { childSessionId: sessionId })
            .then((data) => {
              if (cancelled) return;
              setCatalog(data.catalog ?? null);
              setSelection(data.selection ?? null);
            })
            .catch((cause) => {
              console.warn('[side-discussion] could not read the side chat model catalog:', cause);
            });
          return () => { cancelled = true; };
        }, [sessionId]);
        useEffect(() => {
          // The slot may reuse one component instance for another child.
          // A remount goes through the useState initializers instead.
          if (loadedDraftKeyRef.current === draftKey) return;
          loadedDraftKeyRef.current = draftKey;
          draftKeyRef.current = draftKey;
          const stashed = attachmentStashes.get(draftKey) ?? [];
          attachmentsRef.current = stashed;
          setAttachments(stashed);
          const editor = editorRef.current;
          if (editor === null) return;
          const segments = readDraftSegments(draftKey);
          renderComposerSegments(editor, segments, ttRef.current('composer.removeQuote'), (chip) => {
            removeQuoteChipRef.current?.(chip);
          });
          setHasContent(segmentsHaveContent(segments));
        }, [draftKey]);
        useEffect(() => {
          const host = editorHostRef.current;
          if (host === null) return undefined;
          const editor = document.createElement('div');
          editor.className = 'sd-sidechat-input';
          editor.setAttribute('contenteditable', 'true');
          editor.setAttribute('role', 'textbox');
          editor.setAttribute('aria-multiline', 'true');
          editor.setAttribute('data-sd-editor', '');
          host.append(editor);
          editorRef.current = editor;
          const sync = () => {
            const segments = collectComposerSegments(editor);
            writeDraft(draftKeyRef.current, draftRecord(segments));
            setHasContent(segmentsHaveContent(segments));
          };
          const initial = readDraftSegments(draftKeyRef.current);
          renderComposerSegments(editor, initial, ttRef.current('composer.removeQuote'), (chip) => {
            removeQuoteChipRef.current?.(chip);
          });
          setHasContent(segmentsHaveContent(initial));
          const insertText = (value) => {
            const selection = document.getSelection();
            if (selection === null || selection.rangeCount === 0) return;
            const range = selection.getRangeAt(0);
            if (!editor.contains(range.startContainer)) return;
            range.deleteContents();
            const node = document.createTextNode(value);
            range.insertNode(node);
            range.setStartAfter(node);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
            savedRangeRef.current = range.cloneRange();
          };
          const onInput = () => { sync(); };
          const onKeyDown = (event) => {
            if (event.isComposing || composingRef.current) return;
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              sendRef.current?.();
              return;
            }
            if (event.key === 'Enter' && event.shiftKey) {
              event.preventDefault();
              insertText('\n');
              sync();
              return;
            }
            if (event.key !== 'Backspace') return;
            const selection = document.getSelection();
            if (selection === null || selection.rangeCount === 0) return;
            const range = selection.getRangeAt(0);
            if (!range.collapsed) return;
            let target = null;
            const node = range.startContainer;
            const holder = quoteChipOf(node);
            if (holder !== null) {
              event.preventDefault();
              removeQuoteChipRef.current?.(holder);
              return;
            }
            if (node.nodeType === 3) {
              if (range.startOffset === 0) target = node.previousSibling;
            } else if (range.startOffset > 0) {
              target = node.childNodes[range.startOffset - 1] ?? null;
            }
            if (target === null || target.nodeType !== 1 || !target.hasAttribute('data-sd-quote')) return;
            event.preventDefault();
            removeQuoteChipRef.current?.(target);
          };
          const onPaste = (event) => {
            const text = event.clipboardData?.getData('text/plain');
            if (typeof text !== 'string' || text === '') return;
            event.preventDefault();
            insertText(text.replace(/\r\n?/gu, '\n'));
            sync();
          };
          const onCompositionStart = () => { composingRef.current = true; };
          const onCompositionEnd = () => {
            composingRef.current = false;
            sync();
          };
          const onSelectionChange = () => {
            const selection = document.getSelection();
            if (selection === null || selection.rangeCount === 0) return;
            const range = selection.getRangeAt(0);
            if (!editor.contains(range.startContainer)) return;
            // Never remember a caret that ended up inside a quote chip.
            if (quoteChipOf(range.startContainer) !== null) return;
            savedRangeRef.current = range.cloneRange();
          };
          editor.addEventListener('input', onInput);
          editor.addEventListener('keydown', onKeyDown);
          editor.addEventListener('paste', onPaste);
          editor.addEventListener('compositionstart', onCompositionStart);
          editor.addEventListener('compositionend', onCompositionEnd);
          document.addEventListener('selectionchange', onSelectionChange);
          return () => {
            editor.removeEventListener('input', onInput);
            editor.removeEventListener('keydown', onKeyDown);
            editor.removeEventListener('paste', onPaste);
            editor.removeEventListener('compositionstart', onCompositionStart);
            editor.removeEventListener('compositionend', onCompositionEnd);
            document.removeEventListener('selectionchange', onSelectionChange);
            editor.remove();
            editorRef.current = null;
            flushDrafts();
          };
        }, []);
        useEffect(() => {
          const editor = editorRef.current;
          if (editor !== null) editor.setAttribute('contenteditable', busy ? 'false' : 'true');
        }, [busy]);
        useEffect(() => () => { flushDrafts(); }, []);
        if (parentId === undefined || !customChats.has(sessionId)) return null;
        const modelOptions = [];
        if (catalog !== null && Array.isArray(catalog.groups)) {
          for (const group of catalog.groups) {
            const provider = group.id ?? group.provider;
            const models = Array.isArray(group.models) ? group.models : (Array.isArray(group.entries) ? group.entries : []);
            if (provider === undefined) continue;
            for (const model of models) {
              const id = model.id ?? model.model;
              if (id === undefined) continue;
              modelOptions.push({
                value: `${provider}\u0000${id}`,
                label: `${group.name ?? provider} · ${model.name ?? id}`,
                provider,
                id,
                reasoning: model.reasoning,
              });
            }
          }
        }
        const currentModel = selection !== null && selection !== undefined
          ? `${selection.provider}\u0000${selection.model}`
          : (catalog !== null && catalog.default !== undefined ? `${catalog.default.provider}\u0000${catalog.default.model}` : '');
        const currentOption = modelOptions.find((option) => option.value === currentModel);
        const efforts = Array.isArray(currentOption?.reasoning?.efforts)
          ? currentOption.reasoning.efforts
          : [];
        const currentEffort = efforts.length === 0
          ? ''
          : (selection?.reasoningEffort
            ?? currentOption?.reasoning?.defaultEffort
            ?? efforts[0]?.id
            ?? '');
        const chooseModel = async (value) => {
          const option = modelOptions.find((item) => item.value === value);
          const [provider, model] = value.split('\u0000');
          if (provider === undefined || model === undefined || modelBusy) return;
          const effort = option?.reasoning?.defaultEffort
            ?? option?.reasoning?.efforts?.[0]?.id;
          setModelBusy(true);
          setError('');
          try {
            await callApi('select-model', {
              childSessionId: sessionId,
              parentSessionId: parentId,
              provider,
              model,
              ...(typeof effort === 'string' && effort !== '' ? { reasoningEffort: effort } : {}),
            });
            setSelection({
              provider,
              model,
              ...(typeof effort === 'string' && effort !== '' ? { reasoningEffort: effort } : {}),
            });
          } catch (cause) {
            console.warn('[side-discussion] could not switch the side chat model:', cause);
            setError(tt('composer.modelFailed'));
          } finally {
            setModelBusy(false);
          }
        };
        const chooseEffort = async (effort) => {
          if (modelBusy || efforts.length === 0) return;
          const [provider, model] = currentModel.split('\u0000');
          if (provider === undefined || model === undefined) return;
          setModelBusy(true);
          setError('');
          try {
            await callApi('select-model', {
              childSessionId: sessionId,
              parentSessionId: parentId,
              provider,
              model,
              reasoningEffort: effort,
            });
            setSelection({ provider, model, reasoningEffort: effort });
          } catch (cause) {
            console.warn('[side-discussion] could not switch the side chat reasoning effort:', cause);
            setError(tt('composer.modelFailed'));
          } finally {
            setModelBusy(false);
          }
        };
        const syncDraftFromEditor = () => {
          const editor = editorRef.current;
          if (editor === null) return;
          const segments = collectComposerSegments(editor);
          writeDraft(draftKey, draftRecord(segments));
          setHasContent(segmentsHaveContent(segments));
        };
        const removeQuoteChip = (chip) => {
          const editor = editorRef.current;
          if (editor === null) return;
          const next = chip.nextSibling;
          chip.remove();
          const selection = document.getSelection();
          if (selection !== null) {
            const range = document.createRange();
            if (next !== null) {
              range.setStartBefore(next);
            } else {
              range.selectNodeContents(editor);
              range.collapse(false);
            }
            selection.removeAllRanges();
            selection.addRange(range);
            savedRangeRef.current = range.cloneRange();
          }
          editor.focus();
          syncDraftFromEditor();
        };
        removeQuoteChipRef.current = removeQuoteChip;
        const insertChipAtCaret = (text) => {
          const editor = editorRef.current;
          if (editor === null) return;
          const chip = createQuoteChip(text, tt('composer.removeQuote'), removeQuoteChip);
          const selection = document.getSelection();
          let range = selection !== null && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
          if (range === null || !editor.contains(range.startContainer)) {
            const saved = savedRangeRef.current;
            range = saved !== null && editor.contains(saved.startContainer) ? saved : null;
          }
          if (range !== null) {
            // A stale/odd selection must not land the next chip inside another
            // chip; place it right after the enclosing quote instead.
            const holder = quoteChipOf(range.startContainer);
            if (holder !== null && editor.contains(holder)) {
              range = document.createRange();
              range.setStartAfter(holder);
              range.collapse(true);
            }
          }
          if (range === null) {
            editor.append(chip);
            range = document.createRange();
            range.setStartAfter(chip);
            range.collapse(true);
          } else {
            range.deleteContents();
            range.insertNode(chip);
            range.setStartAfter(chip);
            range.collapse(true);
          }
          if (selection !== null) {
            selection.removeAllRanges();
            selection.addRange(range);
          }
          savedRangeRef.current = range.cloneRange();
          editor.focus();
        };
        /**
         * Route the host's selection quote action into this composer. The
         * host writes a Lexical quote node into its own draft, which a
         * takeover composer never mounts; here the selection becomes an
         * inline quote chip at the caret, and is serialized as `> ` lines on
         * send so the Host renders it natively.
         */
        const insertQuote = (quoted) => {
          if (dragStateRef.current.busy || dragStateRef.current.fileBusy) return false;
          const normalized = String(quoted ?? '').replace(/\r\n?/gu, '\n').trim();
          if (normalized === '') return false;
          const editor = editorRef.current;
          if (editor === null) return false;
          const quotes = collectComposerSegments(editor).filter((segment) => segment.type === 'quote');
          if (quotes.length >= MAX_QUOTES) return false;
          const used = quotes.reduce((total, segment) => total + segment.text.length, 0);
          const room = MAX_QUOTE_TOTAL_CHARS - used;
          if (room <= 0) return false;
          insertChipAtCaret(normalized.slice(0, Math.min(MAX_QUOTE_CHARS, room)));
          syncDraftFromEditor();
          return true;
        };
        const setAttachmentList = (next) => {
          // Update the ref synchronously: two addFiles calls in one tick must
          // see each other's files, not the last rendered array.
          attachmentsRef.current = next;
          attachmentStashes.delete(draftKey);
          if (next.length > 0) {
            if (attachmentStashes.size >= MAX_ATTACHMENT_STASHES) {
              const oldest = attachmentStashes.keys().next().value;
              if (oldest !== undefined) attachmentStashes.delete(oldest);
            }
            attachmentStashes.set(draftKey, next);
          }
          setAttachments(next);
        };
        const addFiles = async (fileList) => {
          const files = [...(fileList || [])];
          if (files.length === 0) return;
          setFileBusy(true);
          setError('');
          try {
            const read = async (file) => {
              const bytes = new Uint8Array(await file.arrayBuffer());
              let binary = '';
              const step = 0x8000;
              for (let index = 0; index < bytes.length; index += step) {
                binary += String.fromCharCode(...bytes.subarray(index, index + step));
              }
              return {
                kind: file.type.startsWith('image/') ? 'image' : 'file',
                name: file.name,
                mediaType: file.type || 'application/octet-stream',
                data: btoa(binary),
              };
            };
            const next = [];
            for (const file of files) next.push(await read(file));
            setAttachmentList([...attachmentsRef.current, ...next].slice(0, 8));
          } catch (cause) {
            console.warn('[side-discussion] could not read the attachment:', cause);
            setError(tt('composer.attachFailed'));
          } finally {
            setFileBusy(false);
          }
        };
        const send = async () => {
          const editor = editorRef.current;
          const segments = editor === null ? [] : collectComposerSegments(editor);
          const payload = serializeComposerSegments(segments);
          if ((!segmentsHaveContent(segments) && attachments.length === 0) || busy || fileBusy) return;
          setBusy(true);
          setError('');
          try {
            await callApi('prompt', {
              childSessionId: sessionId,
              parentSessionId: parentId,
              text: payload,
              attachments,
            });
            if (editor !== null) {
              renderComposerSegments(editor, [], tt('composer.removeQuote'), (chip) => {
                removeQuoteChipRef.current?.(chip);
              });
            }
            writeDraft(draftKey, '');
            setHasContent(false);
            setAttachmentList([]);
          } catch (cause) {
            console.warn('[side-discussion] could not send the side chat prompt:', cause);
            setError(tt('composer.failed'));
          } finally {
            setBusy(false);
          }
        };
        sendRef.current = send;
        const stop = async () => {
          try {
            await callApi('stop', { childSessionId: sessionId, parentSessionId: parentId });
          } catch (cause) {
            console.warn('[side-discussion] could not stop the side chat:', cause);
            setError(tt('composer.failed'));
          }
        };
        const dragFiles = (event) => {
          const types = event.dataTransfer?.types;
          return Array.isArray(types) || (types && typeof types.includes === 'function')
            ? [...types].includes('Files')
            : true;
        };
        useEffect(() => {
          addFilesRef.current = addFiles;
          attachmentsRef.current = attachments;
          quoteInsertionRef.current = insertQuote;
          dragStateRef.current = { busy, fileBusy, enabled: !busy && !fileBusy };
        });
        useEffect(() => {
          // The Host's selection quote button writes into the Host draft
          // editor, which a takeover composer never mounts. Swap the action
          // while this composer is mounted so the same button lands in the
          // textarea instead; the Host button then clears the selection as
          // it would for its own draft. Restored on unmount, and the patch
          // is per Session because each input shell owns its own actions.
          if (inputActions === undefined || inputActions === null || typeof inputActions.insertQuote !== 'function') return undefined;
          const original = inputActions.insertQuote;
          const patched = (quoted) => quoteInsertionRef.current(quoted);
          try {
            inputActions.insertQuote = patched;
          } catch (cause) {
            console.warn('[side-discussion] could not route the selection quote action:', cause);
            return undefined;
          }
          return () => {
            if (inputActions.insertQuote === patched) inputActions.insertQuote = original;
          };
        }, [inputActions]);
        useEffect(() => {
          const composer = composerRef.current;
          if (composer === null) return undefined;
          // Accept drops anywhere in this side chat's own pane, not just on
          // the small composer box. Capture on the pane root so the host's
          // own file-drag shield cannot swallow the event first; scoping to
          // [data-sidebar-chat] keeps other sidebar tabs out of it.
          const panel = composer.closest('[data-sidebar-chat]')
            ?? composer.closest('[data-sidebar-right-panel]')
            ?? composer;
          const onDragEnter = (event) => {
            if (!dragStateRef.current.enabled || !dragFiles(event)) return;
            event.preventDefault();
            event.stopPropagation();
            setDragging(true);
          };
          const onDragOver = (event) => {
            if (!dragStateRef.current.enabled || !dragFiles(event)) return;
            event.preventDefault();
            event.stopPropagation();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
          };
          const onDragLeave = (event) => {
            // A related target still inside the panel means the pointer only
            // moved between children; a real exit ends the highlight.
            if (event.relatedTarget instanceof Node && panel.contains(event.relatedTarget)) return;
            setDragging(false);
          };
          const onDrop = (event) => {
            const files = event.dataTransfer?.files;
            setDragging(false);
            if (files === undefined || files === null || files.length === 0) return;
            event.preventDefault();
            event.stopPropagation();
            if (dragStateRef.current.enabled) void addFilesRef.current(files);
          };
          const onDragEnd = () => {
            setDragging(false);
          };
          panel.addEventListener('dragenter', onDragEnter, true);
          panel.addEventListener('dragover', onDragOver, true);
          panel.addEventListener('dragleave', onDragLeave, true);
          panel.addEventListener('drop', onDrop, true);
          panel.addEventListener('dragend', onDragEnd, true);
          return () => {
            panel.removeEventListener('dragenter', onDragEnter, true);
            panel.removeEventListener('dragover', onDragOver, true);
            panel.removeEventListener('dragleave', onDragLeave, true);
            panel.removeEventListener('drop', onDrop, true);
            panel.removeEventListener('dragend', onDragEnd, true);
          };
        }, []);
        return h('div', {
          ref: composerRef,
          className: 'sd-sidechat-composer',
          'data-side-discussion-composer': '',
          'data-sd-dragging': dragging ? '' : undefined,
        },
          h(Styles),
          h('div', { className: 'sd-sidechat-input-row' },
            h('input', {
              ref: fileInputRef,
              type: 'file',
              multiple: true,
              style: { display: 'none' },
              onChange: (event) => {
                void addFiles(event.target.files);
                event.target.value = '';
              },
            }),
            h('button', {
              type: 'button',
              className: 'sd-sidechat-attach',
              title: tt('composer.attach'),
              'aria-label': tt('composer.attach'),
              disabled: busy || fileBusy,
              onClick: () => { if (fileInputRef.current !== null) fileInputRef.current.click(); },
            }, h('svg', {
              width: 15,
              height: 15,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 2,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              'aria-hidden': 'true',
            }, h('path', {
              d: 'M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l8.57-8.57a4 4 0 1 1 5.66 5.66l-8.58 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48',
            }))),
            h('div', { className: 'sd-sidechat-input-wrap' },
              h('div', { ref: editorHostRef, className: 'sd-sidechat-input-host' }),
              hasContent
                ? null
                : h('div', { className: 'sd-sidechat-placeholder', 'aria-hidden': 'true' }, tt('composer.placeholder'))),
            h('button', {
              type: 'button',
              className: 'sd-sidechat-send',
              disabled: busy || fileBusy || (!hasContent && attachments.length === 0),
              onClick: () => { void send(); },
            }, busy ? tt('composer.sending') : tt('composer.send'))),
          attachments.length === 0
            ? null
            : h('div', { className: 'sd-sidechat-attachments' },
              attachments.map((file, index) => h('span', {
                key: `${file.name}-${index}`,
                className: 'sd-sidechat-attachment',
                title: file.name,
              },
              h('span', { className: 'sd-sidechat-attachment-name' }, file.name),
              h('button', {
                type: 'button',
                className: 'sd-sidechat-attachment-remove',
                title: tt('composer.remove'),
                'aria-label': tt('composer.remove'),
                onClick: () => setAttachmentList(attachments.filter((_, item) => item !== index)),
              }, '×')))),
          dragging ? h('div', { className: 'sd-sidechat-drop-hint' }, tt('composer.dropHint')) : null,
          h('div', { className: 'sd-sidechat-tools' },
            h(ReadOnly, { sessionId, t: tt }),
            h(History, { sessionId, t: tt }),
            h(Save, { sessionId, t: tt }),
            running
              ? h('button', {
                type: 'button',
                className: 'sd-sidechat-stop',
                onClick: () => { void stop(); },
              }, tt('composer.stop'))
              : null,
            modelOptions.length === 0
              ? null
              : h('label', { className: 'sd-sidechat-model' },
                h('span', { className: 'sd-sidechat-model-label' }, tt('composer.model')),
                h('select', {
                  value: currentModel,
                  disabled: modelBusy,
                  onChange: (event) => { void chooseModel(event.target.value); },
                },
                modelOptions.map((option) => h('option', {
                  key: option.value,
                  value: option.value,
                }, option.label)))),
            efforts.length === 0
              ? null
              : h('label', { className: 'sd-sidechat-model' },
                h('span', { className: 'sd-sidechat-model-label' }, tt('composer.effort')),
                h('select', {
                  value: currentEffort,
                  disabled: modelBusy,
                  onChange: (event) => { void chooseEffort(event.target.value); },
                },
                efforts.map((effort) => h('option', {
                  key: effort.id,
                  value: effort.id,
                }, effort.name ?? effort.id)))),
            h('span', { className: 'sd-sidechat-note' }, tt('composer.note'))),
          error === '' ? null : h('p', { className: 'sd-sidechat-error', role: 'alert' }, error));
      };
    }

    /** Card above one durable handoff user message in the main session. */
    function createHandoffCard(ctx, t) {
      return function SideDiscussionHandoffCard({ matched, sessionId, t: injectedT }) {
        const tt = injectedT || t;
        const source = matched && matched.source;
        const handoffId = source && typeof source.handoffId === 'string' ? source.handoffId : undefined;
        const handoffParent = source && typeof source.handoffParent === 'string' ? source.handoffParent : undefined;
        const intent = source && typeof source.handoffIntent === 'string' ? source.handoffIntent : 'inform';
        const summary = source && typeof source.handoffSummary === 'string' ? source.handoffSummary : '';
        const childId = source && typeof source.handoffChild === 'string' ? source.handoffChild : '';
        const [busy, setBusy] = useState(false);
        const [done, setDone] = useState(false);
        const [error, setError] = useState('');
        const [showRaw, setShowRaw] = useState(false);
        const cardRef = useRef(null);
        const foreign = handoffId !== undefined && handoffParent !== sessionId;
        useEffect(() => {
          const node = cardRef.current;
          if (node === null) return undefined;
          let row = node.closest('[class*="userRow"]');
          if (row === null) {
            let candidate = node.parentElement;
            while (candidate !== null && candidate.querySelector('[data-message-bubble]') === null) {
              candidate = candidate.parentElement;
            }
            row = candidate;
          }
          if (row === null) return undefined;
          row.setAttribute('data-sd-handoff-row', '');
          if (foreign) {
            row.setAttribute('data-sd-handoff-foreign', '');
            row.removeAttribute('data-sd-handoff-expanded');
          } else {
            row.removeAttribute('data-sd-handoff-foreign');
            if (showRaw) row.setAttribute('data-sd-handoff-expanded', 'true');
            else row.removeAttribute('data-sd-handoff-expanded');
          }
          return () => {
            row.removeAttribute('data-sd-handoff-row');
            row.removeAttribute('data-sd-handoff-foreign');
            row.removeAttribute('data-sd-handoff-expanded');
          };
        }, [showRaw, foreign]);
        // A side chat inherits the parent transcript, including this handoff
        // source. Only the owning main session may render the interactive card;
        // in inherited history the whole handoff row is hidden, so neither the
        // buttons nor the raw handoff body masquerade as local user input.
        if (handoffId === undefined) return null;
        if (foreign) {
          return h(React.Fragment, null,
            h(Styles),
            h('span', {
              ref: cardRef,
              hidden: true,
              'data-side-discussion-handoff': 'foreign',
            }));
        }
        const canContinue = intent === 'inform' && !done;
        const continueHandoff = async () => {
          if (busy || done) return;
          if (typeof window !== 'undefined' && typeof window.confirm === 'function'
            && !window.confirm(tt('handoff.continueConfirm'))) return;
          setBusy(true);
          setError('');
          try {
            await callApi('handoff-continue', { handoffId, parentSessionId: sessionId, confirmed: true });
            setDone(true);
          } catch (cause) {
            if (cause && cause.code === 'already-active') {
              // Another press already continued this handoff; the card is done
              // rather than failed, so no error banner and no second wake.
              setDone(true);
              return;
            }
            console.warn('[side-discussion] could not continue the handoff:', cause);
            setError(tt('handoff.continueFailed'));
          } finally {
            setBusy(false);
          }
        };
        const openSideChat = () => {
          if (childId === '') return;
          try {
            ctx.sidebarRight.openResource(
              childChatAddress(childId, (source && source.handoffParent) || sessionId),
              { preferNewPane: true },
            );
          } catch (cause) {
            console.warn('[side-discussion] could not open the side chat from its handoff:', cause);
          }
        };
        return h(React.Fragment, null,
          h(Styles),
          h('div', {
            ref: cardRef,
            className: 'sd-handoff-card',
            'data-side-discussion-handoff': '',
            'data-sd-handoff-card': '',
          },
          h('div', { className: 'sd-handoff-head' },
            h(SideDiscussionIcon, { size: 14 }),
            h('span', { className: 'sd-handoff-title' }, tt('handoff.from')),
            h('span', { className: `sd-handoff-badge sd-handoff-intent-${intent}` },
              tt(`handoff.intent.${intent}`))),
          h('p', { className: 'sd-handoff-summary' }, summary === '' ? tt('handoff.full') : summary),
          h('div', { className: 'sd-handoff-actions' },
            canContinue
              ? h('button', {
                type: 'button',
                className: 'sd-handoff-button',
                disabled: busy,
                onClick: (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void continueHandoff();
                },
              }, busy ? tt('handoff.continuing') : tt('handoff.continue'))
              : null,
            done ? h('span', { className: 'sd-handoff-done' }, tt('handoff.continued')) : null,
            childId === ''
              ? null
              : h('button', {
                type: 'button',
                className: 'sd-handoff-link',
                onClick: (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  openSideChat();
                },
              }, tt('handoff.open')),
            h('button', {
              type: 'button',
              className: 'sd-handoff-link',
              onClick: (event) => {
                event.preventDefault();
                event.stopPropagation();
                setShowRaw((value) => !value);
              },
            }, showRaw ? tt('handoff.hideBody') : tt('handoff.showBody'))),
          h('p', { className: 'sd-handoff-hint' },
            intent === 'inform' ? tt('handoff.informHint') : tt('handoff.continueHint')),
          error === '' ? null : h('p', { className: 'sd-handoff-error', role: 'alert' }, error)));
      };
    }

    function SideDiscussionForwardAction({ sessionId, messageId, useChat, useSessions, t }) {
      const parentId = discussionParents.get(sessionId);
      const maxSeq = useChat((snapshot) => highestSeq(snapshot));
      useEffect(() => {
        if (!discussionParents.has(sessionId) || maxSeq <= 0) return;
        if (!snapshotBaselines.has(sessionId)) rememberBaseline(sessionId, maxSeq);
      }, [sessionId, maxSeq]);
      const text = useChat((snapshot) => {
        if (parentId === undefined) return '';
        const baseline = snapshotBaselines.get(sessionId);
        if (baseline === undefined) return '';
        const node = findAssistantNode(snapshot, messageId);
        if (node === undefined) return '';
        const seq = Number(node.seq);
        if (!Number.isFinite(seq) || seq <= baseline) return '';
        return assistantTextOf(node);
      });
      const parentTitle = useSessions((state) => {
        if (parentId === undefined) return undefined;
        const row = state.byId[parentId];
        return row && row.displayTitle ? row.displayTitle : undefined;
      });
      const question = useChat((snapshot) => {
        if (parentId === undefined) return '';
        return questionBefore(snapshot, findAssistantNode(snapshot, messageId));
      });
      if (parentId === undefined || text === '') return null;
      return h(React.Fragment, null,
        h(Styles),
        h('button', {
          type: 'button',
          className: 'sd-action',
          title: t('forward.action'),
          'aria-label': t('forward.action'),
          onClick: (event) => {
            event.preventDefault();
            event.stopPropagation();
            openForward({ childId: sessionId, parentId, parentTitle: parentTitle || parentId, text, question });
          },
          'data-side-discussion-forward': '',
        }, h(ForwardIcon, { size: 16 })));
    }

    /** One pending forward request; the dialog reads this store. */
    let forwardSnapshot = { request: null, version: 0 };
    let forwardSequence = 0;
    const forwardListeners = new Set();

    function emitForward() {
      forwardSnapshot = { request: forwardSnapshot.request, version: forwardSnapshot.version + 1 };
      for (const listener of forwardListeners) listener();
    }

    function openForward(request) {
      forwardSequence += 1;
      forwardSnapshot = {
        request: { ...request, key: forwardSequence },
        version: forwardSnapshot.version + 1,
      };
      for (const listener of forwardListeners) listener();
    }

    function closeForward() {
      if (forwardSnapshot.request === null) return;
      forwardSnapshot = { request: null, version: forwardSnapshot.version + 1 };
      for (const listener of forwardListeners) listener();
    }

    function subscribeForward(listener) {
      forwardListeners.add(listener);
      return () => { forwardListeners.delete(listener); };
    }

    function getForwardSnapshot() { return forwardSnapshot; }

    /** Editable confirmation dialog for the explicitly requested forward. */
    function createForwardDialog(ctx, t) {
      function SideDiscussionForwardDialog() {
        const snapshot = useSyncExternalStore(subscribeForward, getForwardSnapshot, getForwardSnapshot);
        const request = snapshot.request;
        const [draft, setDraft] = useState('');
        const [intent, setIntent] = useState('inform');
        const [summary, setSummary] = useState('');
        const [confirmed, setConfirmed] = useState(false);
        const [status, setStatus] = useState('idle');
        const [error, setError] = useState('');
        const [sentNote, setSentNote] = useState('');
        const textareaRef = useRef(null);
        const cardRef = useRef(null);
        const previousFocus = useRef(null);
        const closeTimer = useRef(null);
        const requestKey = request === null ? 0 : request.key;

        useEffect(() => {
          if (request === null) return undefined;
          const question = typeof request.question === 'string' ? request.question.trim() : '';
          setDraft(question === ''
            ? request.text
            : `> ${question.replace(/\n/g, '\n> ')}\n\n${request.text}`);
          const firstLine = request.text.split('\n').map((line) => line.trim()).find((line) => line !== '') || '';
          setIntent('inform');
          setSummary(firstLine.length <= 120 ? firstLine : `${firstLine.slice(0, 119)}…`);
          setConfirmed(false);
          setStatus('idle');
          setError('');
          setSentNote('');
          previousFocus.current = document.activeElement;
          const timer = setTimeout(() => {
            if (textareaRef.current !== null) textareaRef.current.focus();
          }, 0);
          return () => {
            clearTimeout(timer);
            if (closeTimer.current !== null) {
              clearTimeout(closeTimer.current);
              closeTimer.current = null;
            }
            const previous = previousFocus.current;
            if (previous && typeof previous.focus === 'function') {
              try { previous.focus(); } catch { /* the old element may be gone */ }
            }
          };
          // A new request key is the only reason to reseed the draft.
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [requestKey]);

        useEffect(() => {
          if (request === null) return undefined;
          const onKeyDown = (event) => {
            if (event.key !== 'Escape' || status === 'sending') return;
            event.preventDefault();
            event.stopPropagation();
            closeForward();
          };
          window.addEventListener('keydown', onKeyDown, true);
          return () => window.removeEventListener('keydown', onKeyDown, true);
        }, [requestKey, status]);

        if (request === null) return null;

        const dismiss = () => { if (status !== 'sending') closeForward(); };

        const send = async () => {
          if (status === 'sending' || status === 'sent') return;
          if (!confirmed) {
            setError(t('forward.confirmRequired'));
            return;
          }
          const text = draft.trim();
          if (text === '') {
            setError(t('forward.empty'));
            return;
          }
          setStatus('sending');
          setError('');
          try {
            const result = await callApi('handoff', {
              childSessionId: request.childId,
              parentSessionId: request.parentId,
              intent,
              summary,
              content: text,
              question: request.question,
              confirmed: true,
            });
            setStatus('sent');
            setSentNote(result.queued === true
              ? t('handoff.queued')
              : (result.woke === true ? t('forward.sent') : t('handoff.sent')));
            closeTimer.current = setTimeout(() => { closeForward(); }, 1200);
          } catch (cause) {
            console.warn('[side-discussion] could not deliver the handoff:', cause);
            setStatus('idle');
            setError(t('handoff.failed'));
          }
        };

        const keepFocusInside = (event) => {
          if (event.key !== 'Tab' || cardRef.current === null) return;
          const focusables = cardRef.current.querySelectorAll(
            'button:not([disabled]), textarea:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          );
          if (focusables.length === 0) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        };

        return h('div', {
          className: 'sd-backdrop',
          onMouseDown: (event) => { if (event.target === event.currentTarget) dismiss(); },
        },
        h(Styles),
        h('div', {
          className: 'sd-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'sd-forward-dialog-title',
          ref: cardRef,
          onKeyDown: keepFocusInside,
        },
        h('h2', { className: 'sd-dialog-title', id: 'sd-forward-dialog-title' }, t('forward.title')),
        h('p', { className: 'sd-dialog-desc' }, t('forward.description')),
        h('p', { className: 'sd-target', title: request.parentTitle }, t('forward.target', { title: request.parentTitle })),
        h('div', { className: 'sd-handoff-fields' },
          h('label', { className: 'sd-field' },
            h('span', { className: 'sd-field-label' }, t('handoff.intentLabel')),
            h('select', {
              className: 'sd-select',
              value: intent,
              disabled: status === 'sending' || status === 'sent',
              onChange: (event) => setIntent(event.target.value),
            },
            h('option', { value: 'inform' }, t('handoff.intent.inform')),
            h('option', { value: 'continue' }, t('handoff.intent.continue')),
            h('option', { value: 'delegate' }, t('handoff.intent.delegate')),
            h('option', { value: 'ask' }, t('handoff.intent.ask')))),
          h('label', { className: 'sd-field sd-field-grow' },
            h('span', { className: 'sd-field-label' }, t('handoff.summaryLabel')),
            h('input', {
              className: 'sd-input',
              type: 'text',
              value: summary,
              maxLength: 240,
              disabled: status === 'sending' || status === 'sent',
              onChange: (event) => { setSummary(event.target.value); if (error !== '') setError(''); },
            }))),
        h('textarea', {
          className: 'sd-textarea',
          ref: textareaRef,
          value: draft,
          disabled: status === 'sending' || status === 'sent',
          onChange: (event) => { setDraft(event.target.value); if (error !== '') setError(''); },
        }),
        h('label', { className: 'sd-confirm' },
          h('input', {
            type: 'checkbox',
            checked: confirmed,
            disabled: status === 'sending' || status === 'sent',
            onChange: (event) => { setConfirmed(event.target.checked); if (error !== '') setError(''); },
          }),
          h('span', null, t('forward.confirm'))),
        error === '' ? null : h('p', { className: 'sd-error', role: 'alert' }, error),
        status === 'sent' ? h('p', { className: 'sd-sent', role: 'status' }, sentNote || t('forward.sent')) : null,
        h('div', { className: 'sd-dialog-actions' },
          h('button', {
            type: 'button',
            className: 'sd-button sd-button-ghost',
            disabled: status === 'sending',
            onClick: () => { if (status === 'sent') closeForward(); else dismiss(); },
          }, status === 'sent' ? t('forward.close') : t('forward.cancel')),
          h('button', {
            type: 'button',
            className: 'sd-button sd-button-primary',
            disabled: status === 'sending' || status === 'sent' || !confirmed,
            onClick: () => { void send(); },
          }, status === 'sending' ? t('forward.sending') : t('forward.send')))));
      }
      return SideDiscussionForwardDialog;
    }

    loadChildren();

    return {
      inject: ['slots', 'locale', 'sessions', 'uiWorkspace', 'sidebarRight'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'side-discussion: dictionaries');
        const t = ctx.locale.bind(NS);

        // Main-session entry on the composer's ambient row (usage/time pills).
        ctx.effect(() => ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: ENTRY_ID,
          order: 2,
          locale: NS,
        }, createEntry(ctx, t))), 'side-discussion: composer dock entry');

        // Sub-session composer save control.
        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: SAVE_ID,
          order: 30,
          locale: NS,
        }, createSave(ctx, t))), 'side-discussion: save control');

        // Plan B composer takeover: Host-owned prompt/stop for custom threads.
        ctx.effect(() => ctx.slots.inject('conversation.composer', () => ctx.slots.register({
          name: 'conversation.composer',
          select: (owner) => (owner !== null && typeof owner === 'object'
            && typeof owner.sessionId === 'string'
            && customChats.has(owner.sessionId)
            ? { childId: owner.sessionId }
            : null),
        }, createSideChatComposer(ctx, t))), 'side-discussion: custom composer');

        // Read-only policy badge in the sub-session composer.
        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'side-discussion-readonly',
          order: 28,
          locale: NS,
        }, createReadOnlyBadge(ctx, t))), 'side-discussion: read-only badge');

        // Sub-session inherited-history fold toggle.
        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'side-discussion-history',
          order: 29,
          locale: NS,
        }, createHistoryToggle(ctx, t))), 'side-discussion: history toggle');

        // Entry on the latest assistant action row (above the composer, left
        // of the branch control). The dock entry remains only as the blank
        // session fallback.
        ctx.effect(() => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions',
          id: ENTRY_ID,
          order: 30,
          locale: NS,
        }, createEntry(ctx, t))), 'side-discussion: latest-reply entry');

        // Explicit forwarding from the sub-session back to the main session.
        ctx.effect(() => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions',
          id: ACTION_ID,
          order: 40,
          locale: NS,
        }, SideDiscussionForwardAction)), 'side-discussion: forward action');

        // Handoff card above one durable user message in the main session.
        ctx.effect(() => ctx.slots.inject('conversation.chat.user.before', () => ctx.slots.register({
          name: 'conversation.chat.user.before',
          select: (owner) => (owner !== null && typeof owner === 'object'
            && owner.kind === 'user'
            && owner.source !== null && typeof owner.source === 'object'
            && typeof owner.source.handoffId === 'string'
            && (owner.source.handoffSource === HANDOFF_SOURCE_KIND
              || owner.source.kind === HANDOFF_SOURCE_KIND)
            ? { source: owner.source }
            : null),
        }, createHandoffCard(ctx, t))), 'side-discussion: handoff card');

        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: OVERLAY_ID,
          order: 100,
          locale: NS,
        }, createForwardDialog(ctx, t))), 'side-discussion: forward dialog');

        // The launcher is a page tab; the tab type only needs the Sidebar registry.
        ctx.inject(['sidebarRightTabs'], (scope) => {
          ctx.effect(() => scope.sidebarRightTabs.register({
            id: ID,
            kind: KIND,
            keepMounted: false,
            title: () => t('tab.title'),
            guide: [{
              id: 'new',
              order: 60,
              title: () => t('guide.title'),
              description: () => t('guide.description'),
              icon: SideDiscussionIcon,
            }],
          }), 'side-discussion: tab type');

          ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab',
            key: ID,
            locale: NS,
          }, createLauncher(ctx, t))), 'side-discussion: launcher body');
        });

        // Retitle the shipped subagent-chat tab from the live session title.
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: HOST_CHAT_ID,
          locale: NS,
        }, createHostChatTitle(ctx, t))), 'side-discussion: host chat title');
      },
      __test: {
        mergeComposerSegments,
        segmentsHaveContent,
        serializeComposerSegments,
        formatQuoteBlock,
      },
    };
  },
});
