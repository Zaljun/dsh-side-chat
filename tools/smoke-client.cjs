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
const path = require('node:path');
const vm = require('node:vm');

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
equal(effects.length, 13, 'activation registers thirteen effects');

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
assert(source.includes('.slice(0, 8)'), 'attachment list keeps the eight-file cap');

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
equal(slotEntries.length, 11, 'activation registers eleven slots');

equal(tabTypes.length, 1, 'registers exactly one sidebar tab type');
const tab = tabTypes[0];
equal(tab.id, '@j3s5i3/dsh-side-chat', 'tab type id is namespaced');
equal(tab.kind, 'side-discussion', 'tab kind is owned (not better-sidebar sidechat)');
equal(tab.keepMounted, false, 'tab type stays unmounted when hidden');
equal(typeof tab.title(), 'string', 'tab title resolves');
equal(tab.guide.length, 1, 'tab guide carries one entry');
equal(tab.guide[0].id, 'new', 'guide entry id is new');
equal(tab.guide[0].order, 60, 'guide entry keeps order 60');
assert(
  typeof tab.guide[0].title() === 'string' && typeof tab.guide[0].description() === 'string',
  'guide labels resolve',
);

console.log('SMOKE OK (activation)');
