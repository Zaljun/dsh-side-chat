/**
 * S5 save-route smoke (v6).
 *
 * Covers the save contract after the lifecycle work:
 *  - a cold child is read from disk and saved with a client-supplied branch id;
 *  - the response keeps sessionId and closes the source;
 *  - repeated save is idempotent (no second branch);
 *  - running turns are rejected; empty logs are rejected; old clients omit the id;
 *  - invalid branch ids are rejected.
 *
 * Run with: node tools/smoke-save.cjs
 */
'use strict';

const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

process.env.DSH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-sidechat-save-'));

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

const parentId = 'session-parent';
const childId = 'session-child';
const childRunning = 'session-child-running';
const childEmpty = 'session-child-empty';

const header = {
  type: 'session',
  version: 4,
  id: childId,
  createdAt: 1,
  cwd: 'C:/work',
  parentSession: parentId,
  origin: 'subagent',
  isSeeded: true,
  delegationDepth: 1,
  agentPreset: 'standard',
};

const events = [
  { type: 'session/end-seed', seq: 0, time: 1, data: { inherited: true } },
  { type: 'subagent/descriptor', seq: 1, time: 1, data: { provider: 'side-discussion' } },
  { type: 'turn/start', seq: 2, time: 2, data: { turn: 1 } },
  { type: 'user/message', seq: 3, time: 3, data: { message: { role: 'user', content: [{ type: 'text', text: 'hello' }] } } },
  { type: 'assistant/message', seq: 4, time: 4, data: { message: { role: 'assistant', content: [{ type: 'text', text: 'hi' }] } } },
  { type: 'turn/end', seq: 5, time: 5, data: { turn: 1 } },
];

const topLevelHeader = (id) => ({
  type: 'session',
  version: 4,
  id,
  createdAt: 2,
  cwd: 'C:/work',
  isSeeded: true,
  agentPreset: 'standard',
});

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
  const created = [];
  const branchIds = new Set();
  const opened = [];
  const closedReads = [];
  let liveAgent;
  let storedLog = { header, events };
  let createError;

  const agents = {
    get: (id) => (liveAgent?.id === id ? liveAgent : undefined),
    create: async (options) => {
      if (createError !== undefined) throw createError;
      created.push(options);
      branchIds.add(options.sessionId);
      return { agent: { session: { header: topLevelHeader(options.sessionId) } }, dispose: async () => {} };
    },
    resume: async () => { throw new Error('resume is not used by this smoke'); },
  };

  const persistence = {
    open: async (id, access) => {
      opened.push([id, access]);
      if (id !== childId && id !== childRunning && id !== childEmpty && !branchIds.has(id)) {
        throw new Error('not found');
      }
      return {
        header: id === childId || id === childRunning || id === childEmpty
          ? storedLog.header
          : topLevelHeader(id),
        inheritedEventCount: 0,
        read: async () => ({ eventState: 'owned', events: storedLog.events }),
        close: async () => { closedReads.push(id); },
      };
    },
  };

  const services = {
    agents,
    sessionPersistence: persistence,
    agentPresets: { resolve: async (id) => ({ id: id || 'standard' }), mount: async () => {} },
    agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }) },
    workspaceRegistry: { list: () => [{ sessionIds: [parentId], attachSession: async () => {} }] },
    sessionTitle: { rename: () => {} },
    sessionController: { resolveAgent: async () => undefined },
  };

  const ctx = {
    get: (name) => services[name],
    effect: (fn) => { fn(); return () => {}; },
    logger: { warn: () => {} },
    tools: { guard: () => () => {}, restrict: () => () => {}, definitions: () => [] },
    subagents: { registerProvider: () => () => {} },
    webServer: { register(options) { route = options.handler; return () => {}; } },
    connection: { requestRejection: () => undefined },
  };

  const { apply } = await import(pathToFileURL(path.join(__dirname, '..', 'index.js')).href);
  process.env.DSH_SIDE_DISCUSSION_TEST = '1';
  apply(ctx);
  const hook = globalThis.__sideDiscussionTest;
  assert(typeof route === 'function', 'apply registers the JSON route handler');
  assert(hook !== undefined, 'test hook is installed');

  const post = async (method, body) => {
    const res = fakeResponse();
    await route(fakeRequest(`/side-discussion/api/${method}`, body), res);
    return { status: res.statusCode, value: JSON.parse(res.body) };
  };

  // 1. Cold save with a client-supplied branch id.
  const branchA = 'session-11111111-1111-1111-1111-111111111111';
  const saved = await post('save', { childSessionId: childId, parentSessionId: parentId, branchSessionId: branchA });
  if (saved.status !== 200) console.log('SAVE RESPONSE', JSON.stringify(saved));
  equal(saved.status, 200, 'cold child saves');
  equal(saved.value.sessionId, branchA, 'response keeps sessionId');
  equal(saved.value.sourceClosed, true, 'source is closed');
  equal(created.length, 1, 'one branch created');
  equal(created[0].sessionId, branchA, 'branch uses the supplied id');
  equal(created[0].seed.length, events.length, 'seed carries the full stored history');
  equal(hook.savedAsOf(childId), branchA, 'savedAs is bound to the branch');
  equal(hook.lifecycleOf(childId), 'closed', 'source lifecycle is closed');
  equal(hook.onClosedCalls(), 1, 'onClosed called once');
  assert(opened.some(([id]) => id === branchA), 'branch was verified read-only');

  // 2. Repeated save is idempotent.
  created.length = 0;
  const again = await post('save', { childSessionId: childId, parentSessionId: parentId, branchSessionId: branchA });
  equal(again.status, 200, 'repeated save returns 200');
  equal(again.value.sessionId, branchA, 'repeated save returns the same branch');
  equal(created.length, 0, 'repeated save creates no second branch');

  // 3. Running turn is rejected.
  liveAgent = {
    id: childRunning,
    session: {
      header: { ...header, id: childRunning },
      inheritedEventCount: 0,
      snapshotEvents: () => [
        { type: 'session/end-seed', seq: 0, time: 1, data: { inherited: true } },
        { type: 'subagent/descriptor', seq: 1, time: 1, data: { provider: 'side-discussion' } },
        { type: 'turn/start', seq: 2, time: 2, data: { turn: 1 } },
        { type: 'user/message', seq: 3, time: 3, data: { message: { role: 'user', content: [] } } },
      ],
    },
  };
  const running = await post('save', { childSessionId: childRunning, parentSessionId: parentId });
  equal(running.status, 409, 'running turn is rejected');
  equal(running.value.error.code, 'turn-running', 'running turn carries turn-running');
  equal(created.length, 0, 'running save creates no branch');
  liveAgent = undefined;

  // 4. Empty own conversation is rejected.
  storedLog = { header: { ...header, id: childEmpty }, events: events.slice(0, 2) };
  const empty = await post('save', { childSessionId: childEmpty, parentSessionId: parentId });
  equal(empty.status, 409, 'empty child is rejected');
  equal(empty.value.error.code, 'child-empty', 'empty child carries child-empty');
  equal(created.length, 0, 'empty save creates no branch');

  // 5. Old client omits branchSessionId: server generates one.
  storedLog = { header, events };
  hook.resetLifecycle(childId);
  const oldClient = await post('save', { childSessionId: childId, parentSessionId: parentId });
  equal(oldClient.status, 200, 'old client save succeeds');
  assert(typeof oldClient.value.sessionId === 'string', 'old client gets a generated sessionId');
  equal(created.length, 1, 'old client creates one branch');
  assert(opened.some(([id]) => id === oldClient.value.sessionId), 'generated branch was verified');

  // 6. Invalid branch id is rejected.
  hook.resetLifecycle(childId);
  const bad = await post('save', { childSessionId: childId, parentSessionId: parentId, branchSessionId: 'not-a-session' });
  equal(bad.status, 400, 'invalid branch id is rejected');
  equal(bad.value.error.code, 'bad-branch-id', 'invalid branch id carries bad-branch-id');

  console.log('SMOKE OK (save fallback)');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
