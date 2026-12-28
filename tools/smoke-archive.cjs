/**
 * S5 archive smoke: incremental archive, search routes, boot deletion, adoption.
 *
 * Uses a temp DSH home and real zstd session logs. No real profile is touched.
 * Run: node tools/smoke-archive.cjs
 */
'use strict';

process.env.DSH_SIDE_DISCUSSION_TEST = '1';
process.env.SIDE_DISCUSSION_CLOSE_RETRY_MS = '0';
process.env.SIDE_DISCUSSION_STOP_WAIT_MS = '20';
process.env.SIDE_DISCUSSION_DISPOSE_WAIT_MS = '20';
process.env.SIDE_DISCUSSION_ARCHIVE = '1';
process.env.SIDE_DISCUSSION_ARCHIVE_CHILD_DELAY_MS = '0';
process.env.SIDE_DISCUSSION_ARCHIVE_BUDGET_MS = '10000';

const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-sidechat-archive-'));
process.env.DSH_HOME = HOME;

const parentId = 'session-parent';
const childId = 'session-11111111-1111-1111-1111-111111111111';
const savedSourceId = 'session-22222222-2222-2222-2222-222222222222';
const branchId = 'session-33333333-3333-3333-3333-333333333333';
const adoptedId = 'session-44444444-4444-4444-4444-444444444444';
const staleId = 'session-55555555-5555-5555-5555-555555555555';
const legacyId = 'session-66666666-6666-6666-6666-666666666666';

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

function headerFor(id, parent, extra = {}) {
  return {
    type: 'session',
    version: 4,
    id,
    createdAt: 1,
    cwd: 'C:/work',
    isSeeded: true,
    ...(parent === undefined ? {} : { origin: 'subagent', parentSession: parent, delegationDepth: 1 }),
    ...(extra),
  };
}

function eventsFor(extra = []) {
  return [
    { type: 'session/end-seed', seq: 0, time: 1, data: { inherited: true } },
    { type: 'subagent/descriptor', seq: 1, time: 1, data: { provider: 'side-discussion', version: 3, label: 'Side: test' } },
    ...extra,
  ];
}

function writeLog(id, parent, own = []) {
  const dir = path.join(HOME, 'sessions', 'work', id);
  fs.mkdirSync(dir, { recursive: true });
  const lines = [headerFor(id, parent), ...eventsFor(own)];
  fs.writeFileSync(path.join(dir, 'session.v4.jsonl.zstd'), zlib.zstdCompressSync(Buffer.from(`${lines.map((line) => JSON.stringify(line)).join('\n')}\n`)));
  return { dir, file: path.join(dir, 'session.v4.jsonl.zstd') };
}

function writeProjcache(id) {
  const dir = path.join(HOME, 'storages', 'session_projcache', 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.json`), '{}');
}

function readState() {
  return JSON.parse(fs.readFileSync(path.join(HOME, 'side-discussion', 'state.json'), 'utf8'));
}

function writeState(children) {
  const dir = path.join(HOME, 'side-discussion');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), children }, null, 2));
}

function appendOwn(id, event) {
  const dir = path.join(HOME, 'sessions', 'work', id);
  const file = path.join(dir, 'session.v4.jsonl.zstd');
  const parsed = readLog(file);
  parsed.events.push(event);
  const lines = [parsed.header, ...parsed.events];
  fs.writeFileSync(file, zlib.zstdCompressSync(Buffer.from(`${lines.map((line) => JSON.stringify(line)).join('\n')}\n`)));
}

function makeAgent(id, header, events) {
  return {
    id,
    session: {
      id,
      header,
      inheritedEventCount: 0,
      snapshotEvents: () => events.slice(),
      append: (type, data) => events.push({ type, data, seq: events.length }),
    },
    options: { provider: 'deepseek-account', model: 'deepseek-flash' },
    model: { current: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }) },
    ctx: { tools: { definitions: () => [], restrict: () => () => {}, guard: () => () => {} }, on: () => () => {} },
    inbox: { clear: () => {} },
  };
}

function readLog(file) {
  const bytes = fs.readFileSync(file);
  const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
  const starts = [];
  for (let index = 0; index + 4 <= bytes.length; index += 1) {
    if (bytes[index] === magic[0] && bytes[index + 1] === magic[1] && bytes[index + 2] === magic[2] && bytes[index + 3] === magic[3]) starts.push(index);
  }
  let text = '';
  for (let index = 0; index < starts.length; index += 1) {
    const end = index + 1 < starts.length ? starts[index + 1] : bytes.length;
    try { text += zlib.zstdDecompressSync(bytes.subarray(starts[index], end)).toString('utf8'); } catch { /* skip */ }
  }
  const lines = text.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const header = lines.find((line) => line.type === 'session');
  return { header, events: lines.filter((line) => line !== header) };
}

async function createPlugin(extraServices = {}, extraCtx = {}) {
  const effects = [];
  const services = new Map();
  const live = new Map();
  const handlers = [];
  const parent = makeAgent(parentId, { origin: 'main', cwd: 'C:/work' }, []);
  live.set(parentId, parent);
  const agents = {
    get: (id) => live.get(id),
    create: async (options) => {
      const agent = makeAgent(options.sessionId, headerFor(options.sessionId, parentId), []);
      live.set(options.sessionId, agent);
      return { agent, dispose: async () => { live.delete(options.sessionId); } };
    },
    resume: async () => { throw new Error('resume is not used'); },
  };
  const persistence = {
    open: async (id) => {
      const found = [...walk(HOME)].find((file) => file.includes(id) && file.endsWith('session.v4.jsonl.zstd'));
      if (found === undefined) throw new Error('not found');
      const parsed = readLog(found);
      return {
        header: parsed.header,
        inheritedEventCount: 0,
        read: async () => ({ eventState: 'owned', events: parsed.events }),
        close: async () => {},
      };
    },
  };
  services.set('agents', agents);
  services.set('sessionPersistence', persistence);
  services.set('agentPresets', { resolve: async (id) => ({ id: id ?? 'standard' }), mount: async () => {} });
  services.set('agentDefaultModel', { currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }) });
  services.set('sessionTitle', { rename: () => {} });
  services.set('sessionController', { resolveAgent: async () => undefined });
  services.set('workspaceRegistry', { archivedSessionIds: [], list: () => [] });
  for (const [key, value] of Object.entries(extraServices)) services.set(key, value);
  const ctx = {
    dshHomePath: HOME,
    get: (name) => services.get(name),
    effect: (fn) => { const value = fn(); if (typeof value === 'function') effects.push(value); return () => {}; },
    on: () => () => {},
    logger: { warn: (message) => console.log(`warn: ${message}`) },
    tools: { guard: () => () => {}, restrict: () => () => {}, definitions: () => [] },
    subagents: { registerProvider: () => () => {} },
    webServer: { register(options) { handlers.push(options.handler); return () => {}; } },
    connection: { requestRejection: () => undefined },
    ...extraCtx,
  };
  const { apply } = await import(pathToFileURL(path.join(__dirname, '..', 'index.js')).href);
  apply(ctx);
  const hook = globalThis.__sideDiscussionTest;
  const unload = () => {
    for (const dispose of effects.reverse()) {
      try { dispose(); } catch { /* provider effects */ }
    }
  };
  return { hook, handlers, live, agents, unload };
}

function* walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

async function post(handler, method, body) {
  const req = new EventEmitter();
  req.method = 'POST';
  req.url = `/side-discussion/api/${method}`;
  req.headers = { host: '127.0.0.1:8178', 'content-type': 'application/json', 'x-dsh-side-discussion': '1' };
  req.destroyed = false;
  req.pause = () => {};
  req.destroy = () => {};
  const res = { statusCode: 200, headers: {}, body: '', setHeader(n, v) { this.headers[n] = v; }, end(chunk) { this.body = chunk; } };
  process.nextTick(() => {
    req.emit('data', Buffer.from(JSON.stringify(body ?? {})));
    req.emit('end');
  });
  await handler(req, res, {});
  return { status: res.statusCode, value: res.body === '' ? undefined : JSON.parse(res.body) };
}

async function main() {
  // A1: close -> archive own content.
  const own = [
    { type: 'session/title', seq: 2, time: 2, data: { title: 'Side: Real archive title' } },
    { type: 'turn/start', seq: 3, time: 3, data: { turn: 1 } },
    { type: 'user/message', seq: 4, time: 4, data: { message: { role: 'user', content: [{ type: 'text', text: 'archive me' }] } } },
    { type: 'assistant/message', seq: 5, time: 5, data: { message: { role: 'assistant', content: [{ type: 'text', text: 'archived reply' }] } } },
    { type: 'turn/end', seq: 6, time: 6, data: { turn: 1 } },
  ];
  writeLog(childId, parentId, own);
  writeProjcache(childId);
  writeState({ [childId]: { parentSessionId: parentId, state: 'open', reason: 'open' } });
  let plugin = await createPlugin();
  let route = plugin.handlers[0];
  const close = await post(route, 'close', { childSessionId: childId, parentSessionId: parentId, clientId: 'archive-test' });
  equal(close.status, 200, 'close succeeds');
  await plugin.hook.flushArchive();
  let state = readState().children[childId];
  equal(state.archiveStatus, 'archived', 'close archives the own events');
  equal(state.pendingDelete, true, 'archive marks pendingDelete');
  const archiveDir = path.join(HOME, 'side-discussion', 'archive', childId);
  assert(fs.existsSync(path.join(archiveDir, 'meta.json')), 'archive meta exists');
  const meta = JSON.parse(fs.readFileSync(path.join(archiveDir, 'meta.json'), 'utf8'));
  equal(meta.ownEventCount, own.length, 'archive contains exactly own events');
  equal(meta.parentSessionId, parentId, 'archive keeps the parent id');
  assert(typeof meta.ownSha256 === 'string' && meta.ownSha256.length === 64, 'archive stores ownSha256');
  equal(meta.title, 'Side: Real archive title', 'archive prefers the latest session/title');
  const transcript = fs.readFileSync(path.join(archiveDir, 'transcript.txt'), 'utf8');
  assert(transcript.includes('archive me') && transcript.includes('archived reply'), 'transcript carries own text');

  const list = await post(route, 'archive-list', {});
  equal(list.status, 200, 'archive-list is reachable');
  assert(list.value.entries.some((entry) => entry.childId === childId), 'list contains the archive');
  const search = await post(route, 'archive-search', { q: 'archived reply', limit: 10 });
  equal(search.status, 200, 'archive-search is reachable');
  assert(search.value.matches.some((match) => match.childId === childId), 'search finds the transcript');
  const read = await post(route, 'archive-read', { childId });
  equal(read.status, 200, 'archive-read is reachable');
  assert(read.value.transcript.includes('archive me'), 'archive-read returns transcript');
  const badRead = await post(route, 'archive-read', { childId: '../../x' });
  equal(badRead.status, 400, 'archive-read rejects a bad id');

  // Existing archives with the old generic meta title fall back to the first
  // meaningful User line immediately, then get migrated in the background.
  const metaPath = path.join(archiveDir, 'meta.json');
  const manifestPath = path.join(archiveDir, 'manifest.json');
  const genericMeta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  genericMeta.title = 'Side: New thread';
  const genericManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  genericManifest.meta.title = 'Side: New thread';
  fs.writeFileSync(metaPath, `${JSON.stringify(genericMeta, null, 2)}\n`);
  fs.writeFileSync(manifestPath, `${JSON.stringify(genericManifest, null, 2)}\n`);
  fs.writeFileSync(path.join(archiveDir, 'transcript.txt'), 'User: fallback title from transcript\n\nAssistant: ok\n');
  const fallbackList = await post(route, 'archive-list', {});
  assert(fallbackList.value.entries.some((entry) => entry.childId === childId && entry.title === 'Side: Real archive title'), 'generic archive title falls back to the archived own title');
  const fallbackRead = await post(route, 'archive-read', { childId });
  equal(fallbackRead.value.meta.title, 'Side: Real archive title', 'archive-read applies the same fallback');
  await plugin.hook.runStartupMaintenance();
  equal(JSON.parse(fs.readFileSync(metaPath, 'utf8')).title, 'Side: Real archive title', 'startup migration rewrites generic archive meta');
  equal(JSON.parse(fs.readFileSync(manifestPath, 'utf8')).meta.title, 'Side: Real archive title', 'startup migration keeps manifest meta in sync');

  // E1: archive-delete only marks; no immediate file deletion.
  const del = await post(route, 'archive-delete', { childId, confirm: true });
  equal(del.status, 200, 'archive-delete is accepted');
  assert(fs.existsSync(path.join(HOME, 'sessions', 'work', childId, 'session.v4.jsonl.zstd')), 'archive-delete does not delete immediately');
  plugin.unload();
  await plugin.hook.flushState();

  // C1: next startup pre-web deletion removes host log + projcache, keeps archive.
  plugin = await createPlugin();
  route = plugin.handlers[0];
  await plugin.hook.flushArchive();
  const afterBoot = readState().children[childId];
  assert(!fs.existsSync(path.join(HOME, 'sessions', 'work', childId)), 'boot deletion removes the session directory');
  assert(!fs.existsSync(path.join(HOME, 'storages', 'session_projcache', 'sessions', `${childId}.json`)), 'boot deletion removes the projcache');
  assert(fs.existsSync(path.join(archiveDir, 'meta.json')), 'boot deletion keeps the archive');
  assert(typeof afterBoot.deletedAt === 'string', 'boot deletion records deletedAt');

  // D3: unregistered side chat is adopted, archived, and not deleted.
  writeLog(adoptedId, parentId, [
    { type: 'user/message', seq: 2, time: 2, data: { message: { role: 'user', content: [{ type: 'text', text: 'legacy own' }] } } },
  ]);
  await plugin.hook.runStartupMaintenance();
  await plugin.hook.flushArchive();
  const adopted = readState().children[adoptedId];
  equal(adopted.adopted, true, 'unregistered side chat is adopted');
  equal(adopted.state, 'open', 'adopted stays recoverable');
  assert(fs.existsSync(path.join(HOME, 'sessions', 'work', adoptedId)), 'adopted host log is retained');
  assert(fs.existsSync(path.join(HOME, 'side-discussion', 'archive', adoptedId, 'meta.json')), 'adopted archive exists');

  // E1b + presence: open tab blocks scheduling, closed tab allows it.
  await post(route, 'presence', { clientId: 'window-a', childSessionIds: [adoptedId] });
  const blocked = await post(route, 'archive-delete', { childId: adoptedId, confirm: true });
  equal(blocked.status, 409, 'archive-delete rejects an open tab');
  equal(blocked.value.error.code, 'child-open', 'open-tab rejection is child-open');
  await post(route, 'presence', { clientId: 'window-a', childSessionIds: [] });
  const adoptedDelete = await post(route, 'archive-delete', { childId: adoptedId, confirm: true });
  equal(adoptedDelete.status, 200, 'archive-delete accepts adopted after tab closes');
  waitFor(() => readState().children[adoptedId]?.deleteRequested === true);
  plugin.unload();
  await plugin.hook.flushState();

  // Next boot: adopted freshness check + deletion.
  plugin = await createPlugin();
  route = plugin.handlers[0];
  assert(!fs.existsSync(path.join(HOME, 'sessions', 'work', adoptedId)), 'next boot deletes adopted host log');
  assert(fs.existsSync(path.join(HOME, 'side-discussion', 'archive', adoptedId, 'meta.json')), 'adopted archive remains searchable');

  // B1/C8: saved source is skipped, then deleted on the next boot while the branch stays.
  writeLog(savedSourceId, parentId, [
    { type: 'user/message', seq: 2, time: 2, data: { message: { role: 'user', content: [{ type: 'text', text: 'saved own' }] } } },
  ]);
  writeLog(branchId, undefined, []);
  writeProjcache(savedSourceId);
  await plugin.hook.flushState();
  const savedState = readState().children;
  savedState[savedSourceId] = { parentSessionId: parentId, state: 'closed', savedAs: branchId, reason: 'saved' };
  writeState(savedState);
  plugin.unload();
  plugin = await createPlugin();
  route = plugin.handlers[0];
  await plugin.hook.flushArchive();
  const savedRow = readState().children[savedSourceId];
  equal(savedRow.archiveStatus, 'skipped-saved', 'saved source skips own archive');
  equal(savedRow.pendingDelete, true, 'saved source is pending deletion');
  plugin.unload();
  plugin = await createPlugin();
  route = plugin.handlers[0];
  assert(!fs.existsSync(path.join(HOME, 'sessions', 'work', savedSourceId)), 'boot deletion removes saved source');
  assert(fs.existsSync(path.join(HOME, 'sessions', 'work', branchId, 'session.v4.jsonl.zstd')), 'saved branch is untouched');

  // Stale adopted: continue the thread, request cleanup -> freshness check refuses once,
  // startup re-archives with .prev, next boot deletes.
  writeLog(staleId, parentId, [
    { type: 'user/message', seq: 2, time: 2, data: { message: { role: 'user', content: [{ type: 'text', text: 'first own' }] } } },
  ]);
  plugin.unload();
  plugin = await createPlugin();
  route = plugin.handlers[0];
  await plugin.hook.flushArchive();
  appendOwn(staleId, { type: 'user/message', seq: 9, time: 9, data: { message: { role: 'user', content: [{ type: 'text', text: 'later own' }] } } });
  const staleDelete = await post(route, 'archive-delete', { childId: staleId, confirm: true });
  equal(staleDelete.status, 200, 'stale adopted accepts cleanup request');
  plugin.unload();
  plugin = await createPlugin();
  route = plugin.handlers[0];
  assert(fs.existsSync(path.join(HOME, 'sessions', 'work', staleId)), 'stale archive is not deleted on first boot');
  await plugin.hook.runStartupMaintenance();
  await plugin.hook.flushArchive();
  const staleRow = readState().children[staleId];
  equal(staleRow.archiveStatus, 'archived', 'stale archive is re-archived');
  assert(fs.readdirSync(path.join(HOME, 'side-discussion', 'archive')).some((name) => name.startsWith(`${staleId}.prev-`)), 'previous archive is retained');
  plugin.unload();
  plugin = await createPlugin();
  route = plugin.handlers[0];
  assert(!fs.existsSync(path.join(HOME, 'sessions', 'work', staleId)), 'fresh re-archive is deleted on the next boot');

  // D2: v4 closed row without archiveStatus is normalized and archived.
  writeLog(legacyId, parentId, [
    { type: 'user/message', seq: 2, time: 2, data: { message: { role: 'user', content: [{ type: 'text', text: 'legacy v4' }] } } },
  ]);
  await plugin.hook.flushState();
  const legacyState = readState().children;
  legacyState[legacyId] = { parentSessionId: parentId, state: 'closed', reason: 'close' };
  writeState(legacyState);
  plugin.unload();
  plugin = await createPlugin();
  route = plugin.handlers[0];
  await plugin.hook.flushArchive();
  const legacyRow = readState().children[legacyId];
  equal(legacyRow.archiveStatus, 'archived', 'v4 closed row is archived after normalization');
  equal(legacyRow.pendingDelete, true, 'v4 archived row becomes pendingDelete');

  // P1-3 (0.4.0-alpha.2): boot deletion prefers sessionPersistence.reserveDeletion()
  // when capabilities().delete is true, still removes projcache, skips active-owned
  // sessions, falls back on other errors, and tracks async flushes via ctx.fiber.task().
  const a2OkId = 'session-88888888-8888-8888-8888-888888888888';
  const a2OwnedId = 'session-99999999-9999-9999-9999-999999999999';
  const a2FallbackId = 'session-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  for (const id of [a2OkId, a2OwnedId, a2FallbackId]) {
    writeLog(id, parentId, [
      { type: 'user/message', seq: 2, time: 2, data: { message: { role: 'user', content: [{ type: 'text', text: `msg-${id}` }] } } },
    ]);
    writeProjcache(id);
  }
  await plugin.hook.flushState();
  const prepState = readState().children;
  for (const id of [a2OkId, a2OwnedId, a2FallbackId]) {
    prepState[id] = { parentSessionId: parentId, state: 'closed', reason: 'close', archiveStatus: 'pending' };
  }
  writeState(prepState);
  plugin.unload();
  plugin = await createPlugin();
  await plugin.hook.flushArchive();
  equal(readState().children[a2OkId].pendingDelete, true, 'a2OkId is archived and pendingDelete');
  equal(readState().children[a2OwnedId].pendingDelete, true, 'a2OwnedId is archived and pendingDelete');
  equal(readState().children[a2FallbackId].pendingDelete, true, 'a2FallbackId is archived and pendingDelete');
  plugin.unload();

  const reservedIds = [];
  const deletedViaReservation = [];
  const releasedIds = [];
  let fiberTaskCount = 0;
  const alpha2Persistence = {
    capabilities: () => ({ delete: true }),
    open: async (id) => {
      const found = [...walk(HOME)].find((file) => file.includes(id) && file.endsWith('session.v4.jsonl.zstd'));
      if (found === undefined) throw new Error('not found');
      const parsed = readLog(found);
      return {
        header: parsed.header,
        inheritedEventCount: 0,
        read: async () => ({ eventState: 'owned', events: parsed.events }),
        close: async () => {},
      };
    },
    reserveDeletion: async (id) => {
      reservedIds.push(id);
      if (id === a2OwnedId) {
        const error = new Error(`session "${id}" is already owned by an active write handle`);
        error.name = 'SessionAlreadyOwnedError';
        throw error;
      }
      return {
        sessionId: id,
        delete: async () => {
          if (id === a2FallbackId) throw new Error('simulated persistence delete failure');
          deletedViaReservation.push(id);
          fs.rmSync(path.join(HOME, 'sessions', 'work', id), { recursive: true, force: true });
        },
        release: async () => {
          releasedIds.push(id);
        },
      };
    },
  };
  plugin = await createPlugin(
    { sessionPersistence: alpha2Persistence },
    { fiber: { task: (fn) => { fiberTaskCount += 1; return Promise.resolve(fn()); } } },
  );
  await plugin.hook.flushArchive();
  assert(reservedIds.includes(a2OkId) && reservedIds.includes(a2OwnedId) && reservedIds.includes(a2FallbackId),
    'boot deletion calls reserveDeletion for all eligible candidates');
  equal(deletedViaReservation, [a2OkId], 'a2OkId is deleted through reservation.delete()');
  assert(releasedIds.includes(a2OkId) && releasedIds.includes(a2FallbackId), 'reservations are always released');
  assert(!fs.existsSync(path.join(HOME, 'sessions', 'work', a2OkId)), 'persistence-deleted session directory is gone');
  assert(!fs.existsSync(path.join(HOME, 'storages', 'session_projcache', 'sessions', `${a2OkId}.json`)), 'persistence boot deletion still removes projcache');
  assert(typeof readState().children[a2OkId].deletedAt === 'string', 'persistence-deleted row records deletedAt');
  assert(fs.existsSync(path.join(HOME, 'sessions', 'work', a2OwnedId)), 'SessionAlreadyOwnedError keeps session directory intact');
  equal(readState().children[a2OwnedId].pendingDelete, true, 'SessionAlreadyOwnedError leaves row pendingDelete for next boot');
  assert(!fs.existsSync(path.join(HOME, 'sessions', 'work', a2FallbackId)), 'non-ownership error falls back to direct file deletion');
  assert(!fs.existsSync(path.join(HOME, 'storages', 'session_projcache', 'sessions', `${a2FallbackId}.json`)), 'fallback deletion removes projcache');
  assert(typeof readState().children[a2FallbackId].deletedAt === 'string', 'fallback deletion records deletedAt');
  assert(fiberTaskCount >= 1, 'ctx.fiber.task() tracks async boot deletion / state flushes when available');

  // K1: archive=0 disables archive and deletion.
  plugin.unload();
  process.env.SIDE_DISCUSSION_ARCHIVE = '0';
  writeLog('session-77777777-7777-7777-7777-777777777777', parentId, []);
  const disabled = await createPlugin();
  const disabledRoute = disabled.handlers[0];
  const noArchive = await post(disabledRoute, 'archive-list', {});
  equal(noArchive.status, 404, 'archive routes are disabled when the feature is off');
  disabled.unload();
  process.env.SIDE_DISCUSSION_ARCHIVE = '1';

  console.log('SMOKE OK (archive)');
}

function waitFor(predicate, timeout = 1000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (predicate()) return true;
  }
  return false;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
