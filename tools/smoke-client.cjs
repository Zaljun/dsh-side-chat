/**
 * Headless activation smoke test for the side-discussion client bundle (2.3.x).
 *
 * Loads the real `client.js` through a fake ModuleLoader with a minimal React
 * shim, applies the plugin against small service doubles, and asserts the
 * activation surface a page reload would exercise: the declared services, the
 * locale dictionaries, every slot registration and the sidebar tab type.
 *
 * Deliberately render-free: the 2.3 launcher, composer takeover and handoff
 * card are slot components that need the real host hooks and DOM, so their
 * behaviour is covered by the live UI rather than by this script. The previous
 * revision of this file asserted the pre-2.3 architecture (a `resources`
 * provider and a `sidebarRightTabs` tab body), which no longer exists.
 *
 * Run with any Node 22+ (no Electron-as-Node needed):
 *
 *   node tools/smoke-client.cjs
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

process.env.DSH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-sidechat-client-'));

let definition;

/** Just enough React for module evaluation; nothing renders here. */
const React = {
  createElement: () => null,
  Fragment: Symbol('react.fragment'),
  useState: (value) => [value, () => {}],
  useRef: (value) => ({ current: value }),
  useEffect: () => {},
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
};

global.window = {
  __ModuleLoader__: {
    load({ id, factory }) {
      if (id !== '@j3s5i3/dsh-side-chat') throw new Error(`unexpected client id: ${id}`);
      definition = factory(() => React);
    },
  },
};

const source = fs.readFileSync(path.join(__dirname, '..', 'client.js'), 'utf8');
vm.runInThisContext(source, { filename: 'client.js' });

const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERT: ${message}`);
  console.log(`ok - ${message}`);
};

const equal = (actual, expected, message) => {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`ASSERT: ${message} (expected ${e}, got ${a})`);
  console.log(`ok - ${message}`);
};

assert(definition && typeof definition.apply === 'function', 'factory returns a plugin with apply');
equal(
  definition.inject,
  ['slots', 'locale', 'sessions', 'uiWorkspace', 'sidebarRight'],
  'declares the 2.3 service set',
);

const effects = [];
const slotEntries = [];
const tabTypes = [];
let refreshCalls = 0;
let localeRegistration = null;

const ctx = {
  locale: {
    register(ns, dict) {
      localeRegistration = { ns, dict };
      return () => {};
    },
    bind(ns) {
      const dict = localeRegistration && localeRegistration.ns === ns ? localeRegistration.dict.zh : {};
      return (key, vars) => {
        let text = dict[key] === undefined ? key : dict[key];
        for (const [name, value] of Object.entries(vars || {})) {
          text = text.replaceAll(`{${name}}`, String(value));
        }
        return text;
      };
    },
  },
  effect(fn, label) {
    effects.push({ label, dispose: fn() });
    return () => {};
  },
  inject(services, callback) {
    const scope = {};
    for (const service of services) {
      const value = ctx[service];
      if (value === undefined) throw new Error(`service not provided: ${service}`);
      scope[service] = value;
    }
    callback(scope);
  },
  slots: {
    inject(_name, callback) {
      return callback();
    },
    register(options, component) {
      slotEntries.push({ options, component });
      return () => {};
    },
  },
  sidebarRight: {
    openTabs: { getSnapshot: () => [] },
    openResource() {},
  },
  sessions: {
    list: { getSnapshot: () => ({ ids: [], byId: {} }) },
    retain: () => ({ release() {}, ready: Promise.resolve({}) }),
    refresh() {
      refreshCalls += 1;
      return Promise.resolve();
    },
  },
  uiWorkspace: { openSession() {} },
  sidebarRightTabs: {
    register(type) {
      tabTypes.push(type);
      return () => {};
    },
  },
};

definition.apply(ctx);

assert(localeRegistration !== null && localeRegistration.ns === 'sideDiscussion', 'registers the sideDiscussion dictionaries');
assert(typeof localeRegistration.dict.zh['tab.title'] === 'string', 'zh dictionary carries tab.title');
assert(typeof localeRegistration.dict.en['tab.title'] === 'string', 'en dictionary carries tab.title');
equal(localeRegistration.dict.zh['tab.chatTitle'], 'Side chat', 'zh host chat tab title is Side chat');
equal(localeRegistration.dict.en['tab.chatTitle'], 'Side chat', 'en host chat tab title is Side chat');
equal(effects.length, 17, 'activation registers seventeen effects');
equal(refreshCalls, 1, 'startup refreshes the session list once');
assert(tabTypes.some((type) => type.id === '@j3s5i3/dsh-side-chat-archive'), 'registers the archive tab type');

// 2.3.4 surfaces that cannot render headlessly: the pane-wide drop target must
// stay scoped to this side chat, the hint must be localized, and the send
// button must use the host's paired theme tokens (not the brand fill).
equal(localeRegistration.dict.zh['composer.dropHint'], '松开以添加附件', 'zh carries the 2.3.4 drop hint');
equal(localeRegistration.dict.en['composer.dropHint'], 'Drop to attach', 'en carries the 2.3.4 drop hint');
assert(source.includes("closest('[data-sidebar-chat]')"), 'drop target is scoped to the side chat pane');
assert(source.includes("closest('[data-sidebar-right-panel]')"), 'drop target falls back to the sidebar panel');
assert(
  source.includes('--dsw-alias-button-primary-fill')
    && source.includes('--dsw-alias-label-primary-foreground'),
  'send button uses the paired host button tokens',
);
const dragEvents = ['dragenter', 'dragover', 'dragleave', 'drop', 'dragend'];
assert(
  dragEvents.every((type) => source.includes(`addEventListener('${type}'`)),
  'drop target listens for every drag event',
);
assert(source.includes('MAX_ATTACHMENT_FILES = 8'), 'attachment count cap is declared');
assert(source.includes('clipboardFiles(event)'), 'paste reads clipboard files');
assert(source.includes("origin: 'paste'"), 'paste marks its attachments');
assert(source.includes("'readonly.badge': '不写工作区'"), 'zh badge says no workspace writes');
assert(source.includes("'readonly.badge': 'No workspace writes'"), 'en badge says no workspace writes');
assert(source.includes('检索发送给外部服务'), 'zh copy discloses search/fetch egress');

// 2.3.5 drafts: per-child key, bounded store, debounced writes, and a flush on
// pagehide so a reload right after typing still keeps the text.
assert(source.includes('dsh.side-discussion.v1.drafts'), 'draft store uses its own storage key');
assert(source.includes('`chat:${childId}`'), 'draft key is scoped to the child session');
assert(source.includes('MAX_DRAFTS = 50'), 'draft store caps the number of threads');
assert(source.includes('MAX_DRAFT_TOTAL_CHARS = 1048576'), 'draft store caps the total payload');
assert(source.includes('DRAFT_FLUSH_DELAY_MS = 300'), 'draft writes are debounced');
assert(source.includes("addEventListener('pagehide'"), 'drafts flush when the page goes away');
assert(source.includes('drafts.delete(drafts.keys().next().value)'), 'draft eviction drops the least recently written thread');

// 2.4.0 quotes: the takeover composer routes the host selection action into
// the textarea draft instead of the unmounted host Lexical draft.
assert(source.includes('inputActions.insertQuote'), 'composer patches the host quote action');
assert(source.includes('quoteInsertionRef'), 'quote insertion keeps a stable ref for the host button');
assert(source.includes('`> ${line}`'), 'quotes are mirrored as markdown quote lines');

// 2.5.0 inline quotes: the takeover composer is a contenteditable surface, so
// the Host quote button inserts a chip at the caret and serialization follows
// the Host's own quote algorithm (`> ` lines, one blank line between blocks).
assert(source.includes("data-sd-quote"), 'quote chips carry their own data marker');
assert(source.includes("contenteditable"), 'composer mounts a contenteditable surface');
assert(source.includes('serializeComposerSegments'), 'composer serializes segments like the Host');
assert(source.includes('MAX_QUOTE_TOTAL_CHARS'), 'composer caps the total quoted text');
assert(source.includes('sd-sidechat-quote-source'), 'chips reuse the Host QuotePreview source class');
assert(source.includes("chip.setAttribute('contenteditable', 'false')"), 'quote chips are atomic (contenteditable=false)');
assert(source.includes('quoteChipOf'), 'selection guards keep the caret out of quote chips');

const test = definition.__test;
assert(test !== undefined && typeof test.serializeComposerSegments === 'function', 'definition exposes its quote helpers');
equal(test.serializeComposerSegments([{ type: 'text', text: 'hello' }]), 'hello', 'plain text round-trips');

// 2.6 attachments: all-or-nothing planning, clipboard files, and safe names.
const fileOf = (size, type = 'image/png', name = 'x.png') => ({ size, type, name });
equal(test.planAttachments([], Array.from({ length: 8 }, () => fileOf(1))).accepted.length, 8, 'eight files are accepted');
equal(test.planAttachments([], Array.from({ length: 9 }, () => fileOf(1))).accepted.length, 0, 'nine files are rejected as a batch');
equal(test.planAttachments([], [fileOf(8 * 1024 * 1024)]).accepted.length, 1, 'an 8 MiB file is accepted');
equal(test.planAttachments([], [fileOf(8 * 1024 * 1024 + 1)]).accepted.length, 0, 'an 8 MiB + 1 file is rejected');
equal(test.planAttachments([], Array.from({ length: 8 }, () => fileOf(2 * 1024 * 1024))).accepted.length, 0, 'a batch over the encoded total is rejected');
equal(test.safeAttachmentName('..\\evil\u0000.png'), 'evil.png', 'attachment names keep only a clean basename');
assert(/^pasted-\d{8}-\d{6}\.png$/.test(test.pastedAttachmentName({ type: 'image/png' })), 'pasted images get a stable name');
equal(test.clipboardFiles({ clipboardData: { files: [fileOf(1)], items: [] } }).length, 1, 'clipboard files are preferred');
equal(test.clipboardFiles({ clipboardData: { files: [], items: [{ kind: 'file', getAsFile: () => fileOf(1) }] } }).length, 1, 'clipboard file items are the fallback');
const previewBody = test.buildPreviewBody({
  childId: 'session-child',
  parentId: 'session-parent',
  intent: 'inform',
  payload: { context: 'x', question: '', task: '', acceptance: [], constraints: '' },
});
equal(Object.keys(previewBody).sort(), ['childSessionId', 'dryRun', 'intent', 'parentSessionId', 'payload', 'v'], 'preview body is a whitelist');
assert(!('confirmed' in previewBody) && !('content' in previewBody) && !('summary' in previewBody), 'preview body carries no confirmed/content/summary');
const deliveryBody = test.buildDeliveryBody({
  childId: 'session-child',
  parentId: 'session-parent',
  intent: 'ask',
  payload: { context: 'x', question: 'q', task: '', acceptance: [], constraints: '' },
  summary: 's',
});
equal(deliveryBody.confirmed, true, 'delivery body is confirmed');
assert(!('dryRun' in deliveryBody), 'delivery body has no dryRun');
equal(test.handoffPreviewAllowed({ v: 2, dryRun: true, text: 'x' }), true, 'a v2 preview is usable');
equal(test.handoffPreviewAllowed({ text: 'x' }), false, 'an old host response is not a preview');
equal(test.handoffPreviewAllowed({ v: 2, dryRun: true, legacy: true, text: 'x' }), true, 'legacy preview text remains usable');
equal(test.handoffDraftKey('inform', { context: 'a', question: '', task: '', acceptance: [], constraints: '' }, ''),
  test.handoffDraftKey('inform', { context: 'a', question: '', task: '', acceptance: [], constraints: '' }, ''),
  'the draft key is stable');
assert(test.handoffDraftKey('inform', { context: 'b', question: '', task: '', acceptance: [], constraints: '' }, '')
  !== test.handoffDraftKey('inform', { context: 'a', question: '', task: '', acceptance: [], constraints: '' }, ''),
  'the draft key changes with the context');
equal(test.handoffLocalError('ask', { context: '', question: '', task: '', acceptance: [], constraints: '' }), 'forward.error.askNeedsQuestion', 'ask without a question is rejected locally');
equal(test.handoffLocalError('delegate', { context: '', question: '', task: 't', acceptance: [], constraints: '' }), 'forward.error.delegateNeedsAcceptance', 'delegate without acceptance is rejected locally');
equal(test.handoffLocalError('inform', { context: 'x', question: '', task: '', acceptance: [], constraints: '' }), '', 'inform with context passes locally');
equal(test.informLooksImperative('请执行这个命令'), true, 'imperative Chinese is detected');
equal(test.informLooksImperative('a summary only'), false, 'plain prose is not imperative');
equal(test.handoffErrorKey('ask-needs-question'), 'forward.error.askNeedsQuestion', 'ask error maps to its field message');
equal(test.handoffErrorKey('confirmation-required'), 'forward.hostOutdated', 'a preview confirmation error means the host is old');
const s8Turns = [
  { index: 1, turn: 7, user: 'U1', assistant: 'A1', userTruncated: false, assistantTruncated: false },
  { index: 2, turn: 8, user: 'U2', assistant: 'A2\nsecond line', userTruncated: false, assistantTruncated: false },
  { index: 3, turn: 9, user: 'U3', assistant: 'A3', userTruncated: false, assistantTruncated: true },
];
equal(test.defaultTranscriptSelection(s8Turns, 8), { selected: ['8:user', '8:assistant'], currentTurnMissing: false }, 'default selection uses the exact absolute turn');
equal(test.defaultTranscriptSelection(s8Turns, 99), { selected: [], currentTurnMissing: true }, 'a missing turn selects nothing');
equal(test.defaultTranscriptSelection(s8Turns, undefined).selected, ['9:user', '9:assistant'], 'without a turn the last turn is selected');
const s8Context = test.buildTranscriptContext(s8Turns, ['7:user', '7:assistant', '8:assistant']);
assert(s8Context.includes('Turn 1') && s8Context.includes('Turn 2'), 'transcript labels use the global own index');
assert(s8Context.includes('User:\n  U1') && s8Context.includes('Assistant:\n  A1'), 'transcript content is indented under its role');
assert(!s8Context.includes('User:\n  U2'), 'unselected user cards are omitted');
assert(test.buildTranscriptContext(s8Turns, ['9:assistant']).includes('[truncated]'), 'a truncated card carries a marker');
assert(test.buildTranscriptContext([{ index: 1, turn: 1, user: 'a\u2028b', assistant: 'A' }], ['1:user']).includes('a\n  b'), 'line separators are normalized');
equal(test.insertTranscriptContext(s8Turns, ['7:user'], 'replace', 'old'), { text: 'Turn 1\nUser:\n  U1', allowed: true, reason: '' }, 'replace writes only the selection');
equal(test.insertTranscriptContext(s8Turns, ['7:user'], 'append', 'old'), { text: 'old\n\nTurn 1\nUser:\n  U1', allowed: true, reason: '' }, 'append keeps the existing body');
equal(test.insertTranscriptContext(s8Turns, [], 'replace', ''), { text: '', allowed: false, reason: 'empty' }, 'an empty selection cannot be inserted');
const s8Built = test.buildTranscriptContext(s8Turns, ['7:user']);
const s8LimitExisting = 'a'.repeat(200000 - s8Built.length - 2);
equal(test.insertTranscriptContext(s8Turns, ['7:user'], 'append', s8LimitExisting).allowed, true, 'exactly 200k is allowed');
equal(test.insertTranscriptContext(s8Turns, ['7:user'], 'append', `${s8LimitExisting}a`).allowed, false, 'over 200k is rejected');
const s8Defaults = test.applyTranscriptDefaults({ question: 'old', questionEdited: false }, s8Turns, ['7:user', '8:user', '7:assistant', '8:assistant']);
equal(s8Defaults.question, 'U2', 'ask default takes the last selected user text');
equal(s8Defaults.summary, undefined, 'S9 moved the summary default out of applyTranscriptDefaults');
equal(test.applyTranscriptDefaults({ question: 'mine', questionEdited: true }, s8Turns, ['7:user', '7:assistant']), { question: 'mine' }, 'an edited question is not overwritten');
equal(test.transcriptResponseApplies(1, 1), true, 'a matching transcript response applies');
equal(test.transcriptResponseApplies(1, 2), false, 'a stale transcript response is dropped');
equal(test.selectorAvailability({ cutKnown: false, loading: false, error: '' }), { enabled: false, reason: 'cut-unknown' }, 'an unknown cut disables the selector');
equal(test.selectorAvailability({ cutKnown: true, loading: true, error: '' }).enabled, false, 'a loading selector is disabled');
equal(test.selectorAvailability({ cutKnown: true, loading: false, error: 'x' }).enabled, false, 'an error disables the selector');
equal(test.selectorAvailability({ cutKnown: true, loading: false, error: '' }).enabled, true, 'a known cut enables the selector');
equal(test.transcriptErrorKey('not-found'), 'forward.hostOutdated', 'an old Host transcript maps to hostOutdated');
equal(test.transcriptErrorKey('not-a-side-chat'), 'forward.selector.failed', 'a foreign transcript maps to the selector error');
equal(test.MAX_TRANSCRIPT_CONTEXT, 200000, 'the client uses the 200k transcript limit');
assert(typeof localeRegistration.dict.zh['forward.selector.open'] === 'string' && typeof localeRegistration.dict.en['forward.selector.open'] === 'string', 'selector open key is localized');
assert(typeof localeRegistration.dict.zh['forward.selector.backgroundOnly'] === 'string' && typeof localeRegistration.dict.en['forward.selector.backgroundOnly'] === 'string', 'selector background-only key is localized');

const s9T = (key, vars) => {
  let value = localeRegistration.dict.zh[key] ?? key;
  if (vars !== undefined) {
    for (const [name, replacement] of Object.entries(vars)) value = value.split(`{${name}}`).join(String(replacement));
  }
  return value;
};
const s9Multi = 'Turn 1\nUser:\n  Q1\nAssistant:\n  A1\n\nTurn 2\nUser:\n  Q2\n  Q2b\nAssistant:\n  A2';
equal(test.firstSummaryLine('first\nsecond', false), 'first', 'the plain first line is used without transcript mode');
equal(test.firstSummaryLine(s9Multi, true), 'A2', 'the last assistant block wins in transcript mode');
equal(test.firstSummaryLine('Turn 1\nUser:\n  ONLY1\n  ONLY2', true), 'ONLY1', 'a user-only transcript uses the last user block first line');
equal(test.firstSummaryLine('Turn 1\nUser:\n  Q\nAssistant:\n  A\n\nTurn 2\nUser:\n  LAST\n  LAST2\nAssistant:\n', true), 'LAST', 'an empty final assistant falls back to the last user block first line');
equal(test.firstSummaryLine('first\nAssistant:\n  hidden', false), 'first', 'manual text does not parse an Assistant label');
equal(test.firstSummaryLine('=== END SIDE-CHAT CONTEXT ===\nreal first', false), 'real first', 'marker lines are skipped');
equal(test.summarizeHandoff(s9T, { intent: 'inform', context: 'first\nsecond', fromTranscript: false }), '告知 · first', 'inform auto summary has the category and first line');
equal(test.summarizeHandoff(s9T, { intent: 'ask', question: 'Q1\nQ2', fromTranscript: false }), '提问 · Q1', 'ask auto summary uses the question');
equal(test.summarizeHandoff(s9T, { intent: 'delegate', task: 'T1', acceptance: ['a', 'b'], fromTranscript: false }), '委托 · T1（2 条验收）', 'delegate auto summary carries the acceptance count');
equal(test.summarizeHandoff(s9T, { intent: 'continue', mainTask: 'M1', context: 'C', fromTranscript: false }), '继续 · M1', 'continue auto summary uses mainTask');
equal(test.summarizeHandoff(s9T, { intent: 'continue', mainTask: '', context: 'C', fromTranscript: false }), '继续 · C', 'an empty mainTask falls back to context');
equal(test.summarizeHandoff(s9T, { intent: 'inform', context: 'x'.repeat(200), fromTranscript: false }).length, 160, 'the client summary is capped at 160');
equal(test.summarizeHandoff(s9T, { intent: 'delegate', task: 'x'.repeat(200), acceptance: ['a', 'b'], fromTranscript: false }).endsWith('（2 条验收）'), true, 'the acceptance suffix survives the truncation');
equal(test.summarizeHandoff(s9T, { intent: 'inform', context: '', fromTranscript: false }), '告知', 'an empty content summary is category-only');
equal(test.effectiveSummary('', 'auto'), 'auto', 'an empty summary means auto');
equal(test.effectiveSummary('mine', 'auto'), 'mine', 'a user summary is used verbatim');
equal(test.summaryFieldValue(false, '', 'auto'), { value: 'auto', placeholder: '' }, 'an unedited summary shows the auto value');
equal(test.summaryFieldValue(true, '', 'auto'), { value: '', placeholder: 'auto' }, 'an edited-empty summary shows the auto value as placeholder');
equal(test.summaryFieldValue(true, 'mine', 'auto'), { value: 'mine', placeholder: '' }, 'an edited summary shows its own value');
equal(test.previewToggleAction({ hasPreview: false, previewValid: false }), 'preview', 'an absent preview must be fetched');
equal(test.previewToggleAction({ hasPreview: true, previewValid: false }), 'preview', 'a stale preview must be fetched');
equal(test.previewToggleAction({ hasPreview: true, previewValid: true }), 'toggle', 'a valid preview toggles');
test.publishHandoffNotice({ childId: 'c1', queued: false });
equal(test.getHandoffNotice('c1').queued, false, 'a delivered notice is stored by child');
test.publishHandoffNotice({ childId: 'c1', queued: true });
equal(test.getHandoffNotice('c1').queued, true, 'a new notice replaces the old one');
test.dismissHandoffNotice('c1');
equal(test.getHandoffNotice('c1'), null, 'dismissing clears the notice');
for (let index = 0; index < 21; index += 1) test.publishHandoffNotice({ childId: `cap-${index}`, queued: false });
equal(test.getHandoffNotice('cap-0'), null, 'the notice map is capped at 20 entries');
equal(test.getHandoffNotice('cap-20') !== null, true, 'the newest notice survives the cap');
for (let index = 0; index < 21; index += 1) test.clearHandoffNotice(`cap-${index}`);
assert(typeof localeRegistration.dict.zh['forward.notice.delivered'] === 'string' && typeof localeRegistration.dict.en['forward.notice.delivered'] === 'string', 'notice delivered key is localized');
assert(typeof localeRegistration.dict.zh['forward.preview.cardSummary'] === 'string' && typeof localeRegistration.dict.en['forward.preview.cardSummary'] === 'string', 'preview card-summary key is localized');
assert(typeof localeRegistration.dict.zh['forward.summaryAuto'] === 'string' && typeof localeRegistration.dict.en['forward.summaryAuto'] === 'string', 'summary auto key is localized');
equal(localeRegistration.dict.zh['forward.field.constraints'], '限制条件', 'the constraints label uses the plain wording');
assert(typeof localeRegistration.dict.zh['forward.field.constraintsHint'] === 'string' && typeof localeRegistration.dict.en['forward.field.constraintsHint'] === 'string', 'the constraints hint is localized');
equal(localeRegistration.dict.zh['forward.field.optional'], '可选', 'the optional chip is localized');
equal(localeRegistration.dict.zh['forward.preview'], '浏览主会话将看到的内容', 'the preview button uses the review wording');
equal(test.sendGateState({ localError: '', confirmed: true, locked: false, mainTaskBusy: false }), { enabled: true, blockedReason: '' }, 'the send gate ignores preview validity');
equal(test.sendGateState({ localError: '', confirmed: true, locked: true, mainTaskBusy: false }).blockedReason, 'sending', 'a locked dialog cannot send');
equal(test.sendGateState({ localError: 'x', confirmed: true, locked: false, mainTaskBusy: false }).blockedReason, 'local-error', 'a local error blocks the send');
equal(test.sendGateState({ localError: '', confirmed: false, locked: false, mainTaskBusy: false }).blockedReason, 'confirm', 'the confirmation is required');
equal(test.sendGateState({ localError: '', confirmed: true, locked: false, mainTaskBusy: true }).blockedReason, 'main-task', 'a pending main task blocks continue');
equal(localeRegistration.dict.zh['forward.summaryHint'], '自动：类别+内容；清空仍自动', 'the summary hint stays visible');
assert(typeof localeRegistration.dict.zh['forward.previewOptional'] === 'string' && typeof localeRegistration.dict.en['forward.previewOptional'] === 'string', 'the optional preview hint is localized');
equal(localeRegistration.dict.zh['forward.summaryNote'], '摘要只用于卡片显示，不会作为回传内容发给主会话。', 'the summary note explains it is not sent');
equal(localeRegistration.dict.en['forward.summaryNote'], 'The summary is only shown on the handoff card; it is not sent as handoff content.', 'the English summary note is present');
assert(typeof localeRegistration.dict.zh['forward.field.contextOptional'] === 'string' && localeRegistration.dict.zh['forward.field.contextOptional'].includes('上下文'), 'the optional context field uses the standard term');
equal(localeRegistration.dict.zh['handoff.continue'], '让主会话处理', 'the card primary action says handle, not continue');
assert(localeRegistration.dict.zh['handoff.informHint'].includes('主会话立即处理这条回传'), 'the inform hint explains both states');
assert(localeRegistration.dict.zh['handoff.intentDesc.inform'].includes('不触发主会话回复'), 'the inform mode description is present');
assert(localeRegistration.dict.zh['forward.field.acceptance'].includes('必填'), 'the acceptance label states it is required');
equal(localeRegistration.dict.zh['forward.field.acceptance'], '验收标准（必填）', 'the acceptance label is exact');
assert(localeRegistration.dict.zh['forward.field.acceptanceHint'].includes('至少填一条'), 'the acceptance hint explains the requirement');
assert(localeRegistration.dict.zh['forward.field.acceptancePlaceholder'].includes('例如'), 'the acceptance placeholder gives an example');
assert(source.includes('.sd-tabs') && source.includes('repeat(4, minmax(0, 1fr))') && source.includes('height: 38px'), 'the mode tabs are a prominent four-column grid');
assert(source.includes('--sd-control-border') && source.includes('--sd-control-bg') && source.includes('--sd-control-border-hover'), 'the dialog defines visible control tokens');
assert(source.includes('.sd-ghost-button') && source.includes('var(--sd-control-border)') && source.includes('font-weight: 500'), 'the selector ghost uses the visible control tokens');
assert(source.includes('.sd-tab {') && source.includes('var(--sd-control-bg)') && source.includes('inset 0 0 0 1px var(--dsw-alias-brand-primary)'), 'the inactive tabs are visible and the active tab is emphasized');
assert(source.includes('.sd-preview-secondary') && source.includes('var(--sd-control-bg)') && source.includes('font-weight: 500'), 'the preview ghost uses the visible control tokens');
assert(!source.includes('.sd-tool-button'), 'the unused primary tool button style is removed');
assert(source.includes('.sd-acceptance-row .sd-input') && source.includes('height: 30px') && source.includes('.sd-acceptance-row .sd-small-button'), 'the acceptance input and delete button share a height');
assert(typeof localeRegistration.dict.zh['forward.envelope.ask'] === 'string' && typeof localeRegistration.dict.en['forward.envelope.delegate'] === 'string', 'the ask/delegate envelopes are localized');
assert(typeof localeRegistration.dict.zh['forward.blocked.mainTask'] === 'string' && typeof localeRegistration.dict.en['forward.mainTaskLoading'] === 'string', 'the send gate reasons are localized');
assert(source.includes('.sd-acceptance-row .sd-small-button') && source.includes('white-space: nowrap') && source.includes('flex: 0 0 auto'), 'the acceptance delete button cannot wrap');
assert(source.includes('.sd-advanced summary::-webkit-details-marker') && source.includes('list-style: none'), 'the advanced summary hides the native marker');
assert(source.includes('.sd-optional-chip') && source.includes('.sd-summary-hint') && source.includes("className: 'sd-envelope'"), 'the advanced/summary/envelope styles are present');
assert(!source.includes('data-sd-preview-required') && !source.includes("'forward.previewRequired'") && !source.includes("'forward.previewReady'"), 'the required-preview UI is gone');
assert(source.includes('sendingRef.current') && source.includes('sendGateState') && source.includes('envelopeText'), 'the send gate, re-entry guard and envelope are wired');
equal(
  test.serializeComposerSegments([
    { type: 'text', text: 'a' },
    { type: 'quote', text: 'x' },
    { type: 'text', text: 'b' },
  ]),
  'a\n\n> x\n\nb',
  'quote sits on its own block between paragraphs',
);
equal(
  test.serializeComposerSegments([{ type: 'quote', text: 'x' }, { type: 'quote', text: 'y' }]),
  '> x\n\n> y',
  'adjacent quotes are separated by one blank line',
);
equal(
  test.serializeComposerSegments([{ type: 'text', text: '   ' }, { type: 'quote', text: 'x' }]),
  '> x',
  'outer whitespace is trimmed like the Host',
);
equal(
  test.serializeComposerSegments([
    { type: 'text', text: 'lead ' },
    { type: 'quote', text: 'x' },
    { type: 'text', text: ' tail' },
  ]),
  'lead\n\n> x\n\ntail',
  'text around a quote keeps its blank-line boundaries',
);
equal(test.formatQuoteBlock('a\nb'), '> a\n> b', 'multi-line quotes prefix every line');
equal(test.segmentsHaveContent([{ type: 'text', text: '   ' }]), false, 'whitespace alone is not content');
equal(test.segmentsHaveContent([{ type: 'quote', text: 'x' }]), true, 'a quote alone is content');

// 2.7.2 (0.4.0-alpha.2): Markdown-safe quote clipping, QuoteSummary support,
// and accurate launcher description copy.
equal(test.clipQuoteText('short text', 8000), 'short text', 'clipQuoteText leaves short quotes untouched');
equal(test.clipQuoteText('abcdefghij', 5), 'abcde', 'clipQuoteText clips plain text to the exact limit');
const fencedLong = `\`\`\`ts\n${'const a = 1;\n'.repeat(30)}\`\`\``;
const clippedFence = test.clipQuoteText(fencedLong, 40);
assert(clippedFence.length <= 40, 'clipped backtick fence stays within maxChars');
assert(clippedFence.endsWith('\n```'), 'clipped backtick fence auto-closes with matching fence');
const tildeLong = `~~~~markdown\n${'line of text\n'.repeat(20)}~~~~`;
const clippedTilde = test.clipQuoteText(tildeLong, 45);
assert(clippedTilde.length <= 45, 'clipped tilde fence stays within maxChars');
assert(clippedTilde.endsWith('\n~~~~'), 'clipped tilde fence auto-closes with matching tilde length');
const mathLong = `$$\n${'x + y = z\n'.repeat(20)}$$`;
const clippedMath = test.clipQuoteText(mathLong, 30);
assert(clippedMath.length <= 30, 'clipped display math block stays within maxChars');
assert(clippedMath.endsWith('\n$$'), 'clipped display math block auto-closes with $$');
const mathInsideFence = `\`\`\`tex\n$$\n${'a + b\n'.repeat(20)}$$\n\`\`\``;
const clippedMathInFence = test.clipQuoteText(mathInsideFence, 36);
assert(clippedMathInFence.length <= 36, 'clipped fence containing $$ stays within maxChars');
assert(clippedMathInFence.endsWith('\n```') && !clippedMathInFence.endsWith('\n$$'), '$$ inside a fenced code block does not add a spurious $$ closer');
const inlineMathLong = `Use \`$$\` or $$a+b$$ then ${'word '.repeat(30)}`;
const clippedInlineMath = test.clipQuoteText(inlineMathLong, 40);
assert(!clippedInlineMath.endsWith('$$'), 'balanced inline math and code-span $$ do not trigger a closer');
const surrogateLong = `${'a'.repeat(9)}\u{1F600}tail`;
const clippedSurrogate = test.clipQuoteText(surrogateLong, 10);
equal(clippedSurrogate, 'a'.repeat(9), 'clipQuoteText does not split a UTF-16 surrogate pair');

const summarySample = { label: 'app.ts', title: 'src/app.ts', detail: 'L10-L20', body: 'Check error path' };
equal(test.normalizeQuoteSummary(summarySample), summarySample, 'valid QuoteSummary is normalized');
equal(test.normalizeQuoteSummary({ label: 'only-label' }), undefined, 'incomplete QuoteSummary is ignored');
equal(
  test.quoteDisplayFor('raw code', summarySample),
  { inline: 'app.ts Check error path', tooltip: 'src/app.ts\nL10-L20\nCheck error path', summary: summarySample },
  'quoteDisplayFor renders QuoteSummary inline and tooltip',
);
equal(
  test.quoteDisplayFor('raw code', undefined),
  { inline: 'raw code', tooltip: 'raw code', summary: undefined },
  'quoteDisplayFor preserves exact text when summary is absent',
);
const mergedWithSummary = test.mergeComposerSegments([
  { type: 'quote', text: 'raw code', summary: summarySample },
  { type: 'text', text: 'explain' },
]);
equal(mergedWithSummary[0].summary, summarySample, 'mergeComposerSegments preserves QuoteSummary in v2 drafts');
equal(test.serializeComposerSegments(mergedWithSummary), '> raw code\n\nexplain', 'QuoteSummary does not alter prompt serialization');
assert(source.includes('const patched = (quoted, summary) => quoteInsertionRef.current(quoted, summary)'), 'insertQuote patch forwards both quoted text and summary');
assert(source.includes('data-sd-quote-summary'), 'quote chip stores summary metadata for draft round-trips');
assert(!localeRegistration.dict.zh['launcher.description'].includes('0.3 起只含已完成回合'), 'zh launcher description drops outdated 0.3-only claim');
assert(!localeRegistration.dict.en['launcher.description'].includes('0.3 and later carry only completed turns'), 'en launcher description drops outdated 0.3-only claim');

const spec = (name, id) => slotEntries.find((entry) => entry.options.name === name && entry.options.id === id);

const ordered = [
  ['conversation.composer.dock', 'side-discussion-entry', 2],
  ['conversation.input.left', 'side-discussion-save', 30],
  ['conversation.input.left', 'side-discussion-readonly', 28],
  ['conversation.input.left', 'side-discussion-history', 29],
  ['conversation.chat.assistant-actions', 'side-discussion-entry', 30],
  ['conversation.chat.assistant-actions', 'side-discussion-forward', 40],
  ['shell.overlay', 'side-discussion-forward-dialog', 100],
];
for (const [name, id, order] of ordered) {
  const entry = spec(name, id);
  assert(entry !== undefined, `${name} registers ${id}`);
  equal(entry.options.order, order, `${id} keeps order ${order}`);
  assert(typeof entry.component === 'function', `${id} carries a component`);
}

const composer = slotEntries.find(
  (entry) => entry.options.name === 'conversation.composer' && typeof entry.options.select === 'function',
);
assert(composer !== undefined, 'conversation.composer takeover is registered');
equal(composer.options.select(null), null, 'composer takeover ignores a null owner');
assert(composer.options.select({ sessionId: 'unknown', kind: 'assistant' }) === null, 'composer takeover ignores foreign sessions');

const handoff = slotEntries.find(
  (entry) => entry.options.name === 'conversation.chat.user.before' && typeof entry.options.select === 'function',
);
assert(handoff !== undefined, 'handoff card slot is registered');
const handoffSource = { handoffId: 'h-1', handoffSource: 'plugin:dsh-side-discussion' };
equal(
  handoff.options.select({ kind: 'user', source: handoffSource }).source,
  handoffSource,
  'handoff select matches handoff user messages',
);
assert(
  handoff.options.select({ kind: 'user', source: { handoffId: 'h-1', handoffSource: 'other' } }) === null,
  'handoff select ignores foreign sources',
);

const pane = slotEntries.find((entry) => entry.options.name === 'sidebar.right.pane.tab');
assert(pane !== undefined && pane.options.key === '@j3s5i3/dsh-side-chat', 'launcher body is bound to the pane tab');
const chatTitle = slotEntries.find((entry) => entry.options.name === 'sidebar.right.pane.tab.title');
assert(
  chatTitle !== undefined && chatTitle.options.key === '@deepseek-ai/dsh-client-ui-subagent',
  'host subagent chat title slot is overridden',
);
equal(slotEntries.length, 13, 'activation registers thirteen slots');

// 0.3's welcome composer renders `conversation.input.left` but not the dock
// list, so the blank-session fallback needs this row to stay reachable.
const blankEntry = slotEntries.find((entry) =>
  entry.options.name === 'conversation.input.left' && entry.options.id === 'side-discussion-entry-blank');
assert(blankEntry !== undefined, 'blank-session entry rides the composer input row');

equal(tabTypes.length, 2, 'registers exactly two sidebar tab types');
const tab = tabTypes.find((candidate) => candidate.id === '@j3s5i3/dsh-side-chat');
const archiveTab = tabTypes.find((candidate) => candidate.id === '@j3s5i3/dsh-side-chat-archive');
assert(tab !== undefined && archiveTab !== undefined, 'launcher and archive tab types are registered');
equal(archiveTab.kind, 'side-discussion-archive', 'archive tab kind is owned');
equal(tab.id, '@j3s5i3/dsh-side-chat', 'tab type id is namespaced');
equal(tab.kind, 'side-discussion', 'tab kind is owned (not better-sidebar sidechat)');
equal(tab.keepMounted, false, 'tab type stays unmounted when hidden');
equal(typeof tab.title(), 'string', 'tab title resolves');
equal(tab.guide.length, 1, 'tab guide carries one entry');
equal(tab.guide[0].id, 'new', 'guide entry id is new');
equal(tab.guide[0].order, 60, 'guide entry keeps order 60');
equal(tab.guide[0].title(), '开启侧边对话', 'guide title differs from the host sidechat page');
assert(
  typeof tab.guide[0].title() === 'string' && typeof tab.guide[0].description() === 'string',
  'guide labels resolve',
);

// ChatSnapshot adapters: 0.3 exposes `legacy.nodes`; 0.4 removes it in favor of
// `order` plus the keyed `nodes` store. Both shapes must feed the same actions.
const legacyUser = { kind: 'user', seq: 4, content: [{ type: 'text', text: 'question' }] };
const legacyAssistant = { kind: 'assistant', seq: 7, messageId: 'm-1', blocks: [{ kind: 'text', text: 'hello' }] };
const legacySnapshot = { legacy: { nodes: [legacyUser, legacyAssistant] } };
const keyedUser = { kind: 'user', anchorSeq: 4, data: { content: [{ type: 'text', text: 'question' }] } };
const keyedAssistant = {
  kind: 'assistant-step',
  anchorSeq: 7,
  data: { blocks: [{ kind: 'text', text: 'hello' }], finalNode: { seq: 7, messageId: 'm-1' } },
};
const keyedNodes = new Map([['u-1', keyedUser], ['a-1', keyedAssistant]]);
const keyedSnapshot = { order: ['u-1', 'a-1'], nodes: { get: (key) => keyedNodes.get(key) } };
for (const [label, snapshot, assistantNode] of [
  ['0.3', legacySnapshot, legacyAssistant],
  ['0.4', keyedSnapshot, keyedAssistant],
]) {
  equal(test.assistantTextOf(assistantNode), 'hello', `${label} assistant text reads from its Chat node`);
  assert(test.findAssistantNode(snapshot, 'm-1') === assistantNode, `${label} finds an assistant by message id`);
  equal(test.questionBefore(snapshot, assistantNode), 'question', `${label} finds the question before an assistant`);
  equal(test.highestSeq(snapshot), 7, `${label} reads the highest sequence`);
  equal(test.latestAssistantMessageId(snapshot), 'm-1', `${label} reads the latest assistant message id`);
}
equal(test.chatNodes(keyedSnapshot).length, 2, '0.4 order + keyed store normalizes to two Chat nodes');

console.log('SMOKE OK (activation)');
