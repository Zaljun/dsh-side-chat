/**
 * S5 storage smoke: durable closed registration + offline prune tool.
 *
 * Covers the design's ST1/ST4/ST5/ST7/ST10-ST17/ST19-ST24/ST27/ST29 at the
 * integration level. Everything uses a temp DSH home; the real ~/.dsh is never
 * written.
 *
 * Run: node tools/smoke-storage.cjs
 */
'use strict';

process.env.PRUNE_TEST = '1';
process.env.DSH_SIDE_DISCUSSION_TEST = '1';
process.env.SIDE_DISCUSSION_CLOSE_RETRY_MS = '0';
process.env.SIDE_DISCUSSION_STOP_WAIT_MS = '20';
process.env.SIDE_DISCUSSION_DISPOSE_WAIT_MS = '20';

const { EventEmitter } = require('node:events');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');

const TEST_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-sidechat-storage-'));
process.env.DSH_HOME = TEST_HOME;
const TOOL = path.join(__dirname, 'prune-sidechats.cjs');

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
const childId = 'session-11111111-1111-1111-1111-111111111111';
const savedSourceId = 'session-22222222-2222-2222-2222-222222222222';
const savedBranchId = 'session-33333333-3333-3333-3333-333333333333';
const archiveManagedId = 'session-66666666-6666-6666-6666-666666666666';

function headerFor(id, parent) {
  return {
    type: 'session',
    version: 4,
    id,
    createdAt: 1,
    cwd: 'C:/work',
    isSeeded: true,
    origin: 'subagent',
    parentSession: parent,
    delegationDepth: 1,
  };
}

function writeSessionLog(home, id, parent, extra = []) {
  const dir = path.join(home, 'sessions', 'work', id);
  fs.mkdirSync(dir, { recursive: true });
  const events = [
    headerFor(id, parent),
    { type: 'subagent/descriptor', seq: 0, time: 1, data: { provider: 'side-discussion', version: 3 } },
    ...extra,
  ];
  const text = `${events.map((event) => JSON.stringify(event)).join('\n')}\n`;
  const file = path.join(dir, 'session.v4.jsonl.zstd');
  fs.writeFileSync(file, zlib.zstdCompressSync(Buffer.from(text, 'utf8')));
  return { dir, file };
}

function writeProjcache(home, id, name = `${id}.json`) {
  const dir = path.join(home, 'storages', 'session_projcache', 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, JSON.stringify({ id }));
  return file;
}

function writeState(home, children) {
  const dir = path.join(home, 'side-discussion');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'state.json');
  fs.writeFileSync(file, JSON.stringify({
    version: 1,
    updatedAt: new Date().toISOString(),
    children,
  }, null, 2));
  return file;
}

function readState(home) {
  return JSON.parse(fs.readFileSync(path.join(home, 'side-discussion', 'state.json'), 'utf8'));
}

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function runTool(args, env = {}) {
  const result = spawnSync(process.execPath, [TOOL, ...args], {
    encoding: 'utf8',
    env: { ...process.env, DSH_HOME: TEST_HOME, ...env },
    timeout: 30000,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

async function testPluginState() {
  const effects = [];
  const services = new Map();
  const live = new Map();
  const handles = new Map();
  const controllers = [];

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
      ctx: { tools: { definitions: () => [], restrict: () => () => {}, guard: () => () => {} }, on: () => () => {} },
      model: { current: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }) },
      inbox: { clear: () => {} },
    };
  }

  const agents = {
    get: (id) => live.get(id),
    create: async (options) => {
      const id = options.sessionId;
      const events = [];
      const agent = makeAgent(id, {
        ...headerFor(id, parentId),
        isSeeded: true,
      }, events);
      live.set(id, agent);
      const handle = { agent, dispose: async () => { live.delete(id); } };
      handles.set(id, handle);
      return handle;
    },
    resume: async () => { throw new Error('resume not used'); },
  };

  services.set('agents', agents);
  services.set('agentPresets', { resolve: async (id) => ({ id: id ?? 'standard' }), mount: async () => {} });
  services.set('agentDefaultModel', { currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }) });
  services.set('sessionTitle', { rename: () => {} });
  services.set('sessionController', { resolveAgent: async () => undefined });
  services.set('sessionPersistence', { open: async () => { throw new Error('not stored'); } });
  services.set('workspaceRegistry', { archivedSessionIds: [], list: () => [] });

  const ctx = {
    dshHomePath: TEST_HOME,
    get: (name) => services.get(name),
    effect: (fn) => { const value = fn(); if (typeof value === 'function') effects.push(value); return () => {}; },
    on: () => () => {},
    logger: { warn: () => {} },
    tools: { guard: () => () => {}, restrict: () => () => {}, definitions: () => [] },
    subagents: { registerProvider: () => () => {} },
    webServer: { register(options) { controllers.push(options.handler); return () => {}; } },
    connection: { requestRejection: () => undefined },
  };

  const parent = makeAgent(parentId, { origin: 'main', cwd: 'C:/work' }, []);
  live.set(parent.id, parent);

  const { apply } = await import(pathToFileURL(path.join(__dirname, '..', 'index.js')).href);
  apply(ctx);
  const hook = globalThis.__sideDiscussionTest;
  if (!Array.isArray(hook.methods) || hook.methods.length !== 19) console.log('METHODS', hook.methods);
  assert(Array.isArray(hook.methods) && hook.methods.length === 19, 'route methods stay at 19');

  const route = controllers[0];
  const post = async (method, body) => {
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
    await route(req, res, {});
    return { status: res.statusCode, value: res.body === '' ? undefined : JSON.parse(res.body) };
  };

  // Create + close through the real routes.
  const created = await post('create', { parentSessionId: parentId, text: '' });
  if (created.status !== 200) console.log('CREATE', created);
  equal(created.status, 200, 'create succeeds');
  const createdId = created.value.childSessionId;
  const close = await post('close', { childSessionId: createdId, parentSessionId: parentId, clientId: 'storage-test' });
  equal(close.status, 200, 'close succeeds');
  await hook.flushState();
  const state = JSON.parse(fs.readFileSync(hook.statePath, 'utf8'));
  assert(state.children[createdId] !== undefined, 'close writes a durable state row');
  equal(state.children[createdId].state, 'closed', 'state row is closed');
  equal(state.children[createdId].parentSessionId, parentId, 'state row carries the parent');
  assert(typeof state.children[createdId].closedAt === 'string', 'state row carries closedAt');

  // Runtime marker lifecycle.
  assert(fs.existsSync(hook.runtimeMarker), 'plugin writes a live runtime marker');
  for (const dispose of effects.reverse()) {
    try { dispose(); } catch { /* provider effects */ }
  }
  assert(!fs.existsSync(hook.runtimeMarker), 'unload removes the runtime marker');

  // A fresh plugin instance on the same home must load the closed row and turn
  // it back into the Closed lifecycle instead of treating it as open.
  const effects2 = [];
  const ctx2 = {
    ...ctx,
    effect: (fn) => { const value = fn(); if (typeof value === 'function') effects2.push(value); return () => {}; },
    webServer: { register() { return () => {}; } },
  };
  apply(ctx2);
  const hook2 = globalThis.__sideDiscussionTest;
  equal(hook2.lifecycleOf(createdId), 'closed', 'startup reload restores Closed lifecycle');
  for (const dispose of effects2.reverse()) {
    try { dispose(); } catch { /* provider effects */ }
  }
  return { createdId };
}

async function testCli() {
  // Fixture A: pruneable closed side chat.
  const logA = writeSessionLog(TEST_HOME, childId, parentId);
  const cacheA = writeProjcache(TEST_HOME, childId);
  // Fixture B: saved source (default protected) plus a top-level branch.
  const logB = writeSessionLog(TEST_HOME, savedSourceId, parentId);
  writeProjcache(TEST_HOME, savedSourceId, `${savedSourceId.replace(/^session-/, '')}.json`);
  const archiveManagedLog = writeSessionLog(TEST_HOME, archiveManagedId, parentId);
  const archiveManagedCache = writeProjcache(TEST_HOME, archiveManagedId);
  const branchFile = writeSessionLog(TEST_HOME, savedBranchId, undefined);
  const branchText = fs.readFileSync(branchFile.file);
  // Saved branch must look top-level; parse is not needed, just keep the file hash.
  fs.writeFileSync(branchFile.file, branchText);
  const stateFile = writeState(TEST_HOME, {
    [childId]: { parentSessionId: parentId, state: 'closed', closedAt: new Date().toISOString(), reason: 'close' },
    [savedSourceId]: { parentSessionId: parentId, state: 'closed', closedAt: new Date().toISOString(), savedAs: savedBranchId, reason: 'saved', customField: 'keep' },
    [archiveManagedId]: { parentSessionId: parentId, state: 'closed', closedAt: new Date().toISOString(), archiveStatus: 'archived', pendingDelete: false },
  });
  const stateBefore = fs.readFileSync(stateFile);
  const branchHash = sha(branchFile.file);
  const attachments = path.join(TEST_HOME, 'attachments', 'a.bin');
  fs.mkdirSync(path.dirname(attachments), { recursive: true });
  fs.writeFileSync(attachments, 'keep');

  // dry-run must not change files.
  const dry = runTool(['--home', TEST_HOME, '--port', '65500']);
  equal(dry.status, 0, 'dry-run exits 0');
  assert(dry.stdout.includes(childId), 'dry-run lists the closed child');
  assert(!dry.stdout.includes(`dry-run ${savedSourceId}`), 'dry-run skips a saved source');
  assert(dry.stdout.includes(`archive-managed, skipped ${archiveManagedId}`), 'dry-run skips archive-managed rows');
  assert(fs.existsSync(logA.file) && fs.existsSync(cacheA), 'dry-run keeps files');
  equal(sha(branchFile.file), branchHash, 'dry-run keeps the saved branch');

  // live marker hard-refuses even with --force.
  const runtimeDir = path.join(TEST_HOME, 'side-discussion', 'runtime');
  fs.mkdirSync(runtimeDir, { recursive: true });
  const marker = path.join(runtimeDir, `${process.pid}-${os.hostname().replace(/[^A-Za-z0-9_.-]/g, '_')}.json`);
  fs.writeFileSync(marker, JSON.stringify({ pid: process.pid, hostname: os.hostname(), startedAt: new Date().toISOString() }));
  const live = runTool(['--home', TEST_HOME, '--apply', '--yes', '--force', '--port', '65500']);
  assert(live.status !== 0, 'live marker refuses apply');
  assert(fs.existsSync(logA.file), 'live marker keeps files');
  fs.rmSync(marker, { force: true });

  // apply requires --force after a clean probe.
  const noForce = runTool(['--home', TEST_HOME, '--apply', '--yes', '--port', '65500']);
  assert(noForce.status !== 0, 'apply without --force is refused');

  // apply with backup/delete.
  const backupDir = path.join(TEST_HOME, 'backups');
  const applied = runTool(['--home', TEST_HOME, '--apply', '--yes', '--force', '--port', '65500', '--backup-dir', backupDir]);
  equal(applied.status, 0, 'apply exits 0');
  assert(!fs.existsSync(logA.dir), 'session directory deleted');
  assert(!fs.existsSync(cacheA), 'projcache deleted');
  assert(fs.existsSync(logB.dir), 'saved source kept by default');
  equal(sha(branchFile.file), branchHash, 'saved branch untouched');
  assert(fs.existsSync(attachments), 'attachments untouched');
  const manifestFile = path.join(backupDir, childId, 'manifest.json');
  assert(fs.existsSync(manifestFile), 'backup manifest exists');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  assert(manifest.files.every((file) => fs.existsSync(path.join(backupDir, childId, file.relative))), 'backup files exist');
  for (const file of manifest.files) {
    equal(sha(path.join(backupDir, childId, file.relative)), file.sha256, `backup hash ${file.relative}`);
  }
  assert(readState(TEST_HOME).children[childId] === undefined, 'state row removed after prune');
  assert(readState(TEST_HOME).children[savedSourceId] !== undefined, 'saved source row retained');
  equal(readState(TEST_HOME).children[savedSourceId].customField, 'keep', 'unknown state fields survive a CLI rewrite');
  assert(fs.existsSync(archiveManagedLog.file), 'archive-managed session log is not deleted');
  assert(fs.existsSync(archiveManagedCache), 'archive-managed projcache is not deleted');
  const markArchiveManaged = runTool(['--home', TEST_HOME, '--mark-closed', archiveManagedId, '--force', '--port', '65500']);
  assert(markArchiveManaged.status !== 0, 'mark-closed refuses an archive-managed row');
  assert(fs.readFileSync(stateFile).toString() !== stateBefore.toString(), 'state file changed');

  // restore brings the session and state row back.
  const restored = runTool(['--home', TEST_HOME, '--restore', path.join(backupDir, childId), '--force', '--port', '65500']);
  if (restored.status !== 0) console.log('RESTORE', restored);
  equal(restored.status, 0, 'restore exits 0');
  assert(fs.existsSync(logA.file), 'restored session log exists');
  assert(readState(TEST_HOME).children[childId] !== undefined, 'restored state row exists');
  // Clean the restored copy again so later cases start from a pruned state.
  const prunedAgain = runTool(['--home', TEST_HOME, '--apply', '--yes', '--force', '--port', '65500', '--backup-dir', path.join(TEST_HOME, 'restore-backup')]);
  equal(prunedAgain.status, 0, 'second apply succeeds');

  // TOCTOU: tamper after backup, before deletion.
  writeSessionLog(TEST_HOME, childId, parentId);
  const cacheAgain = writeProjcache(TEST_HOME, childId);
  writeState(TEST_HOME, {
    [childId]: { parentSessionId: parentId, state: 'closed', closedAt: new Date().toISOString(), reason: 'close' },
  });
  const tamper = runTool(['--home', TEST_HOME, '--apply', '--yes', '--force', '--port', '65500', '--backup-dir', path.join(TEST_HOME, 'tamper-backup')], { PRUNE_FAULT: 'tamper' });
  assert(tamper.status !== 0, 'TOCTOU tamper fails');
  assert(fs.existsSync(logA.file), 'TOCTOU keeps the session');
  assert(fs.existsSync(cacheAgain), 'TOCTOU keeps the projcache');
  assert(readState(TEST_HOME).children[childId] !== undefined, 'TOCTOU keeps the state row');

  // Half-delete: session rm failure leaves projcache removed but state + log.
  writeState(TEST_HOME, {
    [childId]: { parentSessionId: parentId, state: 'closed', closedAt: new Date().toISOString(), reason: 'close' },
  });
  const half = runTool(['--home', TEST_HOME, '--apply', '--yes', '--force', '--port', '65500', '--backup-dir', path.join(TEST_HOME, 'half-backup')], { PRUNE_FAULT: 'rm' });
  assert(half.status !== 0, 'session rm failure fails');
  assert(fs.existsSync(logA.file), 'rm failure keeps the session');
  assert(!fs.existsSync(cacheAgain), 'projcache is deleted first');
  assert(readState(TEST_HOME).children[childId] !== undefined, 'rm failure keeps the state row');

  // saved source requires --include-saved-source.
  fs.rmSync(path.join(TEST_HOME, 'tamper-backup'), { recursive: true, force: true });
  fs.rmSync(path.join(TEST_HOME, 'half-backup'), { recursive: true, force: true });
  writeState(TEST_HOME, {
    [childId]: { parentSessionId: parentId, state: 'closed', closedAt: new Date().toISOString(), reason: 'close' },
    [savedSourceId]: { parentSessionId: parentId, state: 'closed', closedAt: new Date().toISOString(), savedAs: savedBranchId, reason: 'saved' },
  });
  const include = runTool(['--home', TEST_HOME, '--apply', '--yes', '--force', '--port', '65500', '--include-saved-source', '--ids', savedSourceId, '--backup-dir', path.join(TEST_HOME, 'saved-backup')]);
  equal(include.status, 0, 'include-saved-source applies');
  assert(!fs.existsSync(logB.dir), 'saved source deleted only with flag');
  equal(sha(branchFile.file), branchHash, 'saved branch still untouched');

  // import/mark-closed: import is read-only.
  const newId = 'session-44444444-4444-4444-4444-444444444444';
  writeSessionLog(TEST_HOME, newId, parentId);
  const before = fs.readFileSync(stateFile);
  const imported = runTool(['--home', TEST_HOME, '--import']);
  equal(imported.status, 0, 'import exits 0');
  assert(imported.stdout.includes(newId), 'import lists unregistered side chat');
  equal(fs.readFileSync(stateFile).toString(), before.toString(), 'import does not write state');
  const marked = runTool(['--home', TEST_HOME, '--mark-closed', newId, '--force', '--port', '65500']);
  equal(marked.status, 0, 'mark-closed exits 0');
  assert(readState(TEST_HOME).children[newId] !== undefined, 'mark-closed writes state');
  const adoptId = 'session-55555555-5555-5555-5555-555555555555';
  writeSessionLog(TEST_HOME, adoptId, parentId);
  const adopted = runTool(['--home', TEST_HOME, '--mark-closed-all', '--force', '--port', '65500']);
  equal(adopted.status, 0, 'mark-closed-all exits 0');
  assert(readState(TEST_HOME).children[adoptId] !== undefined, 'mark-closed-all adopts unregistered side chats');

  // invalid id/path safety.
  const bad = runTool(['--home', TEST_HOME, '--apply', '--yes', '--force', '--port', '65500', '--ids', '../../etc']);
  assert(bad.status !== 0, 'invalid id is refused');

  console.log('SMOKE OK (storage)');
}

async function main() {
  await testPluginState();
  await testCli();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
