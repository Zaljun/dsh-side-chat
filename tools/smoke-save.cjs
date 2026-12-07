/**
 * Host-side regression smoke for the save route (2.3.3).
 *
 * Reproduces the reported failure: the side-chat tab survives a page reload,
 * the child Agent is gone (and the in-memory mirror with it), but the durable
 * Session log is still on disk. `POST /save` must read that stored log through
 * `sessionPersistence` instead of answering 409 "no readable history".
 *
 * The script loads the real `index.js`, applies it to small service doubles,
 * then drives the registered JSON route. Run with any Node 22+:
 *
 *   node tools/smoke-save.cjs
 */
'use strict';

const { EventEmitter } = require('node:events');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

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
  {
    type: 'user/message',
    seq: 3,
    time: 3,
    data: { message: { role: 'user', content: [{ type: 'text', text: 'hello' }] } },
  },
  {
    type: 'assistant/message',
    seq: 4,
    time: 4,
    data: { turn: 1, step: 0, message: { role: 'assistant', content: [{ type: 'text', text: 'hi' }] } },
  },
  { type: 'turn/end', seq: 5, time: 5, data: { turn: 1 } },
];

function fakeRequest(url, body) {
  const req = new EventEmitter();
  req.method = 'POST';
  req.url = url;
  req.headers = {};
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
    setHeader(name, value) {
      this.headers[name] = value;
    },
    end(chunk) {
      this.body = chunk;
    },
  };
}

async function main() {
  let route;
  const created = [];
  const attached = [];
  const opened = [];
  const warnings = [];
  let liveAgent;
  let storedLog = { header, events };
  let storedError;
  let readError;
  let closedReads = 0;

  const agents = {
    get: () => liveAgent,
    create: async (options) => {
      created.push(options);
      return { agent: { session: {} }, dispose: async () => {} };
    },
    resume: async () => {
      throw new Error('resume must not be needed on the durable read path');
    },
  };

  const persistence = {
    open: async (id, access) => {
      opened.push([id, access]);
      if (storedError !== undefined) throw storedError;
      return {
        header: storedLog.header,
        inheritedEventCount: 0,
        read: async () => {
          if (readError !== undefined) throw readError;
          return { eventState: 'owned', events: storedLog.events };
        },
        close: async () => {
          closedReads += 1;
        },
      };
    },
  };

  const services = {
    agents,
    sessionPersistence: persistence,
    agentPresets: {
      resolve: async (id) => ({ id: id || 'standard' }),
      mount: async () => {},
    },
    agentDefaultModel: {
      currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }),
    },
    workspaceRegistry: {
      list: () => [{ sessionIds: [parentId], attachSession: async (id) => attached.push(id) }],
    },
    sessionTitle: { rename: () => {} },
    sessionController: { resolveAgent: async () => undefined },
  };

  const ctx = {
    get: (name) => services[name],
    effect: (fn) => {
      fn();
      return () => {};
    },
    logger: { warn: (...parts) => warnings.push(parts.join(' ')) },
    tools: { guard: () => () => {}, restrict: () => () => {} },
    subagents: { registerProvider: () => () => {} },
    webServer: {
      register(options) {
        route = options.handler;
        return () => {};
      },
    },
    connection: { requestRejection: () => undefined },
  };

  const { apply } = await import(pathToFileURL(path.join(__dirname, '..', 'index.js')).href);
  apply(ctx);
  assert(typeof route === 'function', 'apply registers the JSON route handler');

  const post = async (method, body) => {
    const res = fakeResponse();
    await route(fakeRequest(`/side-discussion/api/${method}`, body), res);
    return { status: res.statusCode, value: JSON.parse(res.body) };
  };

  // 1. The reported path: no live child, no mirror, but a durable log.
  const saved = await post('save', { childSessionId: childId, parentSessionId: parentId });
  equal(saved.status, 200, 'cold child with a stored log saves');
  assert(saved.value.ok === true && typeof saved.value.sessionId === 'string', 'response carries the new session id');
  equal(opened, [[childId, 'read']], 'stored log was opened read-only by child id');
  equal(closedReads, 1, 'the read handle is closed after a successful read');
  equal(created.length, 1, 'one saved session was created');
  equal(created[0].seed.length, events.length, 'seed carries the complete stored history');
  equal(created[0].inheritedEventCount, events.length, 'saved session marks the seed as inherited');
  equal(created[0].meta.isSeeded, true, 'saved session is seeded');
  equal(created[0].meta.agentPreset, 'standard', 'saved session reuses the stored preset');
  equal(created[0].meta.cwd, 'C:/work', 'saved session reuses the stored cwd');
  assert(created[0].meta.parentSession === undefined, 'saved session is not a child');
  assert(created[0].meta.origin === undefined, 'saved session has no subagent origin');
  equal(attached.length, 1, 'saved session joins the parent workspace');

  // 2. A live child still wins and never touches persistence.
  created.length = 0;
  opened.length = 0;
  liveAgent = {
    id: childId,
    session: { header, snapshotEvents: () => events.slice(0, 4) },
  };
  const live = await post('save', { childSessionId: childId, parentSessionId: parentId });
  equal(live.status, 200, 'live child saves');
  equal(opened.length, 0, 'live child path does not read persistence');
  equal(created[0].seed.length, 5, 'live child seed closes the open turn from the live log');
  liveAgent = undefined;

  // 3. Missing stored session keeps the original 409 contract.
  created.length = 0;
  opened.length = 0;
  storedError = Object.assign(new Error('not found'), { code: 'SESSION_NOT_FOUND' });
  const missing = await post('save', { childSessionId: childId, parentSessionId: parentId });
  equal(missing.status, 409, 'missing stored session is a 409');
  equal(missing.value.error.code, 'child-unavailable', 'missing stored session keeps the error code');
  equal(
    missing.value.error.message,
    'the side discussion has no readable history to save',
    'missing stored session keeps the error message',
  );
  storedError = undefined;

  // 4. A stored log with only the descriptor is empty, not unreadable.
  storedLog = { header, events: events.slice(0, 2) };
  const empty = await post('save', { childSessionId: childId, parentSessionId: parentId });
  equal(empty.status, 409, 'stored empty log is a 409');
  equal(empty.value.error.code, 'child-empty', 'stored empty log reports child-empty');

  // 4b. A header/seed-only log has no conversation to save.
  storedLog = { header, events: events.slice(0, 2) };
  const headerOnly = await post('save', { childSessionId: childId, parentSessionId: parentId });
  equal(headerOnly.status, 409, 'header-only log is a 409');
  equal(headerOnly.value.error.code, 'child-empty', 'header-only log reports child-empty');
  equal(created.length, 0, 'header-only log creates no session');

  // 4c. Inherited parent history is not the child's own conversation.
  storedLog = {
    header,
    events: [
      { type: 'user/message', seq: 0, time: 1, data: { message: { role: 'user', content: [] } } },
      { type: 'assistant/message', seq: 1, time: 2, data: { message: { role: 'assistant', content: [] } } },
      { type: 'session/end-seed', seq: 2, time: 3, data: { inherited: true } },
      { type: 'subagent/descriptor', seq: 3, time: 3, data: { provider: 'side-discussion' } },
    ],
  };
  const inheritedOnly = await post('save', { childSessionId: childId, parentSessionId: parentId });
  equal(inheritedOnly.status, 409, 'inherited-only log is a 409');
  equal(inheritedOnly.value.error.code, 'child-empty', 'inherited-only log reports child-empty');
  equal(created.length, 0, 'inherited-only log creates no session');

  // 4d. A message after the seed marker belongs to the child and saves.
  storedLog = {
    header,
    events: [
      { type: 'user/message', seq: 0, time: 1, data: { message: { role: 'user', content: [] } } },
      { type: 'session/end-seed', seq: 1, time: 2, data: { inherited: true } },
      { type: 'subagent/descriptor', seq: 2, time: 2, data: { provider: 'side-discussion' } },
      { type: 'user/message', seq: 3, time: 3, data: { message: { role: 'user', content: [] } } },
    ],
  };
  const ownMessage = await post('save', { childSessionId: childId, parentSessionId: parentId });
  equal(ownMessage.status, 200, 'own message after the seed marker saves');
  equal(created.length, 1, 'own message creates one session');
  created.length = 0;

  // 5. A read failure still closes the handle and keeps the 409 contract.
  storedLog = { header, events };
  readError = new Error('torn tail');
  closedReads = 0;
  const torn = await post('save', { childSessionId: childId, parentSessionId: parentId });
  equal(torn.status, 409, 'torn stored log is a 409');
  equal(torn.value.error.code, 'child-unavailable', 'torn stored log keeps the error code');
  equal(closedReads, 1, 'the read handle is closed after a read failure');
  readError = undefined;

  const readWarnings = warnings.filter((line) => line.includes('could not read the stored child log'));
  const failedRoutes = warnings.filter((line) => line.includes('side-discussion: save failed'));
  equal(readWarnings.length, 2, 'only the unreadable stored logs fail the read');
  assert(readWarnings[0].includes('not found'), 'the missing-log warning carries the persistence error');
  assert(readWarnings[1].includes('torn tail'), 'the torn-log warning carries the read error');
  equal(failedRoutes.length, 5, 'every 409 path is logged once by the route');
  console.log('SMOKE OK (save fallback)');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
