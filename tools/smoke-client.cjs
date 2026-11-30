/**
 * Local activation smoke test for the side-discussion client bundle.
 *
 * This is not a visual preview. It loads the exact `client.js` through a fake
 * ModuleLoader, applies the plugin against small service doubles, and renders
 * the registered views with React's server renderer. It catches factory,
 * registration-shape, and render-time mistakes before a page reload is needed.
 *
 * Run with Electron-as-Node so React can be resolved from the installed DSH
 * modules inside app.asar:
 *
 *   $env:ELECTRON_RUN_AS_NODE='1'
 *   & $env:DSH_NODE_EXECUTABLE tools\smoke-client.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');

const nodeModules = path.dirname(path.dirname(process.env.DSH_INSTALL_DIR));
const React = require(path.join(nodeModules, 'react'));
const { renderToStaticMarkup } = require(path.join(nodeModules, 'react-dom/server'));

let definition;
global.window = {
  __ModuleLoader__: {
    load({ id, factory }) {
      if (id !== '@local/dsh-side-discussion') throw new Error(`unexpected id ${id}`);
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

assert(definition && typeof definition.apply === 'function', 'factory returns a plugin with apply');
assert(Array.isArray(definition.inject), 'plugin declares services');
assert(definition.inject.includes('resources'), 'declares resources service');
assert(definition.inject.includes('sidebarRightTabs'), 'declares sidebarRightTabs service');
assert(definition.inject.includes('sessions'), 'declares sessions service');

const dicts = {};
const disposers = [];
const tabTypes = [];
const slotEntries = [];
const resourceProviders = [];
const effects = [];

function createLocale() {
  return {
    register(ns, next) {
      dicts[ns] = next;
      return () => { delete dicts[ns]; };
    },
    bind(ns) {
      return (key, vars) => {
        const table = dicts[ns] || {};
        let text = table[key] ?? key;
        if (vars && typeof text === 'string') {
          for (const [name, value] of Object.entries(vars)) {
            text = text.replaceAll(`{${name}}`, String(value));
          }
        }
        return text;
      };
    },
  };
}

const ctx = {
  locale: createLocale(),
  effect(fn, label) {
    const dispose = fn();
    effects.push({ label, dispose });
    return dispose;
  },
  inject(services, callback) {
    callback({ resources: ctx.resources, sidebarRightTabs: ctx.sidebarRightTabs });
  },
  resources: {
    register(provider) {
      resourceProviders.push(provider);
      return () => {};
    },
  },
  sidebarRightTabs: {
    register(definition) {
      tabTypes.push(definition);
      return () => {};
    },
  },
  slots: {
    inject(key, callback) {
      const dispose = callback();
      return typeof dispose === 'function' ? dispose : () => {};
    },
    register(options, component) {
      slotEntries.push({ options, component });
      return () => {};
    },
  },
  sessions: {
    list: { getSnapshot: () => ({ ids: ['parent-1'], byId: { 'parent-1': { displayTitle: 'Parent session' } } }) },
    fork: async () => 'child-1',
    retain: () => ({ release: () => {}, ready: Promise.resolve({}) }),
  },
};

definition.apply(ctx);

assert(tabTypes.length === 1, 'registers one tab type');
const tabType = tabTypes[0];
assert(tabType.id === '@local/dsh-side-discussion', 'tab type id is unique');
assert(tabType.kind === 'side-discussion', 'tab kind is not better-sidebar sidechat');
assert(tabType.patterns[0] === 'dsh-resource://side-discussion/**', 'resource pattern is owned');
assert(tabType.guide.length === 1 && tabType.guide[0].id === 'new', 'guide entry is present');
assert(typeof tabType.title('sidebar://side-discussion') === 'string', 'page title resolves');
assert(typeof tabType.title('dsh-resource://side-discussion/session/child-1?parent=parent-1') === 'string', 'resource title resolves');

assert(resourceProviders.length === 1 && resourceProviders[0].protocol === 'side-discussion', 'resource provider registered');
assert(slotEntries.some(entry => entry.options.name === 'sidebar.right.pane.tab' && entry.options.key === tabType.id), 'tab body registered');
assert(slotEntries.some(entry => entry.options.name === 'sidebar.right.pane.tab.title' && entry.options.key === tabType.id), 'tab title registered');
assert(slotEntries.some(entry => entry.options.name === 'conversation.chat.assistant-actions' && entry.options.id === 'side-discussion-forward'), 'forward action registered');
assert(slotEntries.some(entry => entry.options.name === 'shell.overlay' && entry.options.id === 'side-discussion-forward-dialog'), 'forward dialog registered');

const tabBody = slotEntries.find(entry => entry.options.name === 'sidebar.right.pane.tab').component;
const tabTitle = slotEntries.find(entry => entry.options.name === 'sidebar.right.pane.tab.title').component;
const forwardAction = slotEntries.find(entry => entry.options.name === 'conversation.chat.assistant-actions').component;
const forwardDialog = slotEntries.find(entry => entry.options.name === 'shell.overlay').component;

const pageTab = {
  contentId: 'sidebar://side-discussion',
  kind: 'side-discussion',
  navigation: { address: 'sidebar://side-discussion', params: undefined, revision: 1 },
  signal: new AbortController().signal,
  actions: { openResource: () => {}, openTab: () => {}, close: () => {} },
};
const resourceTab = {
  ...pageTab,
  contentId: 'dsh-resource://side-discussion/session/child-1?parent=parent-1',
  navigation: { address: 'dsh-resource://side-discussion/session/child-1?parent=parent-1', params: undefined, revision: 1 },
};

function renderLauncher() {
  const markup = renderToStaticMarkup(React.createElement(tabBody, {
    sessionId: 'parent-1',
    useTabInfo: () => ({ tab: pageTab, sidebar: { expanded: true }, panel: { id: 'pane-1', isFloating: false } }),
    useSessions: (selector) => selector({ byId: { 'parent-1': { displayTitle: 'Parent session' } }, ids: ['parent-1'] }),
    useSession: (selector) => selector({ blank: false }),
    useResource: () => ({ status: 'none', value: undefined, failure: undefined }),
  }));
  assert(markup.includes('data-side-discussion-launcher'), 'launcher tab renders');
  assert(markup.includes('Parent session'), 'launcher shows parent title');
}

function renderChat() {
  const markup = renderToStaticMarkup(React.createElement(tabBody, {
    sessionId: 'parent-1',
    useTabInfo: () => ({ tab: resourceTab, sidebar: { expanded: true }, panel: { id: 'pane-1', isFloating: false } }),
    useSessions: (selector) => selector({ byId: {}, ids: [] }),
    useSession: (selector) => selector({ blank: false }),
    useResource: () => ({
      status: 'live',
      value: { address: { childId: 'child-1', parentId: 'parent-1' }, reference: { sessionId: 'child-1' } },
      failure: undefined,
    }),
    SessionProvider: ({ children }) => React.createElement(React.Fragment, null, children),
    renderSlot: (name) => name === 'sidebar.chat.conversation'
      ? React.createElement('div', { 'data-fake-conversation': '' }, 'conversation')
      : null,
  }));
  assert(markup.includes('data-fake-conversation'), 'resource tab hosts the conversation slot');
}

function renderTitle() {
  const markup = renderToStaticMarkup(React.createElement(tabTitle, {
    useTabInfo: () => ({ tab: pageTab }),
    useSessions: (selector) => selector({ byId: {} }),
  }));
  assert(markup.includes('Temporary discussion') || markup.includes('临时讨论'), 'title renders a label');
}

function renderForwardAction() {
  const markup = renderToStaticMarkup(React.createElement(forwardAction, {
    sessionId: 'child-1',
    messageId: 'message-1',
    useChat: (selector) => selector({ legacy: { nodes: [] } }),
    useSessions: (selector) => selector({ byId: {} }),
  }));
  assert(markup === '', 'forward action hides outside a discussion');
}

function renderForwardDialog() {
  const markup = renderToStaticMarkup(React.createElement(forwardDialog, {}));
  assert(markup === '', 'forward dialog renders nothing without a request');
}

renderLauncher();
renderChat();
renderTitle();
renderForwardAction();
renderForwardDialog();

console.log('SMOKE OK');
