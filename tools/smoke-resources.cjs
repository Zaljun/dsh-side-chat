/**
 * S5 v6 lifecycle smoke.
 *
 * Covers: create → open; host disposed → released; explicit close → closing →
 * closed with one onClosed; presence only arbitrates multi-window close;
 * parent archive closes children; unload clears maps.
 */
'use strict';

process.env.DSH_SIDE_DISCUSSION_TEST = '1';
process.env.SIDE_DISCUSSION_CLOSE_RETRY_MS = '0';
process.env.SIDE_DISCUSSION_STOP_WAIT_MS = '20';
process.env.SIDE_DISCUSSION_DISPOSE_WAIT_MS = '20';
process.env.SIDE_DISCUSSION_PRESENCE_TTL_MS = '600000';

const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

process.env.DSH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-sidechat-resources-'));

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

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fakeRequest(url, body) {
  const req = new EventEmitter();
  req.method = 'POST';
  req.url = url;
  req.headers = {
    host: '127.0.0.1:8178',
    'content-type': 'application/json',
    'x-dsh-side-discussion': '1',
  };
  req.destroyed = false;
  req.pause = () => {};
  req.destroy = () => { req.destroyed = true; };
  process.nextTick(() => {
    if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body), 'utf8'));
    req.emit('end');
  });
  return req;
}

function fakeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(chunk) { this.body = chunk; },
  };
}

async function main() {
  let route;
  const effects = [];
  const listeners = new Map();
  const services = new Map();
  const disposals = [];
  const archived = [];

  const makeAgent = (id, header, events, options = {}) => {
    const tools = {
      definitions: () => [{ name: 'read' }],
      restrict: () => () => {},
      guard: () => () => {},
    };
    const agent = {
      id,
      session: {
        id,
        header,
        inheritedEventCount: options.inheritedEventCount ?? 0,
        snapshotEvents: () => events.slice(),
        append: (type, data) => events.push({ type, data, seq: events.length }),
      },
      ctx: { tools, on: () => () => {} },
      inbox: { clear: () => {} },
      options: { provider: 'deepseek-account', model: 'deepseek-flash' },
      followup: () => {},
    };
    return agent;
  };

  const live = new Map();
  const handles = new Map();
  const agents = {
    get: (id) => live.get(id),
    create: async (options) => {
      const id = options.sessionId;
      const agent = makeAgent(id, {
        origin: 'subagent',
        parentSession: 'session-parent',
        cwd: 'C:/work',
      }, []);
      live.set(id, agent);
      const handle = {
        agent,
        dispose: async () => {
          disposals.push(id);
          live.delete(id);
        },
      };
      handles.set(id, handle);
      return handle;
    },
    resume: async () => { throw new Error('resume is not used'); },
  };

  services.set('agents', agents);
  services.set('agentPresets', { resolve: async (id) => ({ id: id ?? 'standard' }), mount: async () => {} });
  services.set('agentDefaultModel', { currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }) });
  services.set('sessionTitle', { rename: () => {} });
  services.set('sessionController', { resolveAgent: async () => undefined });
  services.set('sessionPersistence', { open: async () => { throw new Error('not stored'); } });
  services.set('workspaceRegistry', { archivedSessionIds: archived, list: () => [] });

  const ctx = {
    get: (name) => services.get(name),
    effect: (fn) => { const value = fn(); if (typeof value === 'function') effects.push(value); return () => {}; },
    on: (name, handler) => { listeners.set(name, handler); return () => {}; },
    logger: { warn: () => {} },
    tools: { guard: () => () => {}, restrict: () => () => {}, definitions: () => [] },
    subagents: { registerProvider: () => () => {} },
    webServer: { register(options) { route = options.handler; return () => {}; } },
    connection: { requestRejection: () => undefined },
  };

  const parent = makeAgent('session-parent', { origin: 'main', cwd: 'C:/work' }, []);
  live.set(parent.id, parent);

  const { apply } = await import(pathToFileURL(path.join(__dirname, '..', 'index.js')).href);
  apply(ctx);
  const hook = globalThis.__sideDiscussionTest;
  assert(typeof route === 'function', 'route registered');
  assert(hook !== undefined, 'test hook installed');

  const post = async (method, body) => {
    const res = fakeResponse();
    await route(fakeRequest(`/side-discussion/api/${method}`, body), res);
    return { status: res.statusCode, value: JSON.parse(res.body) };
  };

  const createChild = async () => {
    const result = await post('create', { parentSessionId: 'session-parent', text: '' });
    equal(result.status, 200, 'create succeeds');
    return result.value.childSessionId;
  };

  // 1. Create → open; host dispose → released.
  const first = await createChild();
  equal(hook.lifecycleOf(first), 'open', 'created child is open');
  equal(hook.sizes().childHandles, 1, 'one handle tracked');
  listeners.get('agent/disposed')({ agent: live.get(first) });
  equal(hook.lifecycleOf(first), 'released', 'agent/disposed marks released');
  equal(hook.sizes().childHandles, 0, 'agent/disposed clears the handle');

  // 2. session/disposed also marks released.
  const second = await createChild();
  listeners.get('session/disposed')({ id: second });
  equal(hook.lifecycleOf(second), 'released', 'session/disposed marks released');

  // 3. Explicit close → closed, dispose once, onClosed once.
  const third = await createChild();
  const close = await post('close', { childSessionId: third, parentSessionId: 'session-parent', clientId: 'c1' });
  equal(close.status, 200, 'close succeeds');
  equal(close.value.closed, true, 'close reports closed');
  equal(hook.lifecycleOf(third), 'closed', 'closed lifecycle');
  equal(disposals.includes(third), true, 'handle disposed');
  equal(hook.onClosedCalls(), 1, 'onClosed called once');
  const again = await post('close', { childSessionId: third, parentSessionId: 'session-parent', clientId: 'c1' });
  equal(again.value.closed, true, 'close is idempotent');
  equal(hook.onClosedCalls(), 1, 'idempotent close does not fire onClosed again');

  // 4. Presence never releases; it only arbitrates multi-window close.
  const fourth = await createChild();
  await post('presence', { clientId: 'c1', childSessionIds: [fourth] });
  await hook.sweep();
  equal(hook.sizes().childHandles, 1, 'presence/sweep does not release an open tab');
  await post('presence', { clientId: 'c2', childSessionIds: [fourth] });
  const blocked = await post('close', { childSessionId: fourth, parentSessionId: 'session-parent', clientId: 'c1' });
  equal(blocked.value.closed, false, 'another window blocks close');
  await post('presence', { clientId: 'c2', childSessionIds: [] });
  const lastWindow = await post('close', { childSessionId: fourth, parentSessionId: 'session-parent', clientId: 'c1' });
  equal(lastWindow.value.closed, true, 'last window closes');

  // 5. Parent archive closes children via sweep.
  const fifth = await createChild();
  archived.push('session-parent');
  await hook.sweep();
  await delay(20);
  equal(hook.lifecycleOf(fifth), 'closed', 'parent archive closes the child');
  archived.length = 0;

  // 6. Unload clears everything.
  for (const dispose of effects.reverse()) {
    try { dispose(); } catch { /* provider effect has no work */ }
  }
  equal(hook.sizes().childHandles, 0, 'unload clears handles');
  equal(hook.sizes().lifecycle, 0, 'unload clears lifecycle');
  equal(hook.sizes().presenceClients, 0, 'unload clears presence');

  console.log('SMOKE OK (resources)');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
