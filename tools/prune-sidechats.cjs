#!/usr/bin/env node
/**
 * Offline storage maintenance for side-discussion children.
 *
 * This tool is intentionally opt-in, dry-run by default, and refuses to touch
 * a live DSH profile. A live DSH writes runtime markers; the tool hard-refuses
 * any live marker and treats every other case as "user must confirm with
 * --force". It never deletes saved top-level sessions or parent sessions.
 *
 * Note for DSH 0.4.0-alpha.2+: normal in-app startup reclamation uses
 * `sessionPersistence.reserveDeletion()` so the SQLite session search index
 * updates immediately. Offline removals performed by this CLI are reconciled
 * automatically by DSH's search index on the next startup.
 *
 * Usage: see design/2.6/S5-STORAGE.md §3.1 and README.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const http = require('node:http');
const { execFileSync } = require('node:child_process');

const VERSION = 1;
const SESSION_ID = /^session-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

function fail(message, code = 1) {
  const error = new Error(message);
  error.exitCode = code;
  throw error;
}

function info(message) {
  process.stdout.write(`${message}\n`);
}

function parseArgs(argv) {
  const options = {
    home: undefined,
    apply: false,
    dryRun: false,
    olderThan: undefined,
    ids: undefined,
    includeSavedSource: false,
    backupDir: undefined,
    force: false,
    forceBackup: false,
    yes: false,
    ports: undefined,
    noPortProbe: false,
    processName: undefined,
    restore: undefined,
    forceRestore: false,
    importOnly: false,
    markClosed: undefined,
    markClosedAll: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) fail(`missing value for ${arg}`, 2);
      index += 1;
      return value;
    };
    switch (arg) {
      case '--home': options.home = next(); break;
      case '--apply': options.apply = true; break;
      case '--dry-run': options.dryRun = true; break;
      case '--older-than': options.olderThan = Number(next()); break;
      case '--ids': options.ids = next().split(',').map((value) => value.trim()).filter(Boolean); break;
      case '--include-saved-source': options.includeSavedSource = true; break;
      case '--backup-dir': options.backupDir = next(); break;
      case '--force': options.force = true; break;
      case '--force-backup': options.forceBackup = true; break;
      case '--yes': options.yes = true; break;
      case '--port': {
        const port = Number(next());
        if (!Number.isInteger(port) || port < 1 || port > 65535) fail('--port must be 1..65535', 2);
        options.ports = [...(options.ports ?? []), port];
        break;
      }
      case '--no-port-probe':
        if (process.env.PRUNE_TEST !== '1') fail('--no-port-probe is only available under PRUNE_TEST=1', 2);
        options.noPortProbe = true;
        break;
      case '--process-name': options.processName = next(); break;
      case '--restore': options.restore = next(); break;
      case '--force-restore': options.forceRestore = true; break;
      case '--import': options.importOnly = true; break;
      case '--mark-closed': options.markClosed = next().split(',').map((value) => value.trim()).filter(Boolean); break;
      case '--mark-closed-all': options.markClosedAll = true; break;
      case '--help': case '-h':
        info('See design/2.6/S5-STORAGE.md §3.1 for usage. On DSH 0.4.0-alpha.2+, offline removals are reconciled by the SQLite search index on next startup.');
        process.exit(0);
        break;
      default:
        fail(`unknown argument: ${arg}`, 2);
    }
  }
  if (options.apply && options.dryRun) fail('--apply and --dry-run are mutually exclusive', 2);
  if (options.apply && options.restore !== undefined) fail('--apply and --restore are mutually exclusive', 2);
  if (!options.apply && options.restore === undefined && !options.importOnly
    && options.markClosed === undefined && !options.markClosedAll) {
    options.dryRun = true;
  }
  return options;
}

function resolveHome(options) {
  const home = options.home
    ?? (process.env.DSH_HOME !== undefined && process.env.DSH_HOME !== '' ? process.env.DSH_HOME : path.join(os.homedir(), '.dsh'));
  return path.resolve(home);
}

function statePath(home) {
  return path.join(home, 'side-discussion', 'state.json');
}

function isArchiveManaged(row) {
  return row !== null && typeof row === 'object'
    && (row.archiveStatus !== undefined || row.adopted === true
      || row.deleteRequested === true || row.deletedAt !== undefined);
}

function readState(home, { allowCorrupt = false } = {}) {
  const file = statePath(home);
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { version: VERSION, children: {} };
    fail(`could not read ${file}: ${error.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    if (allowCorrupt) return { corrupt: true, reason: error.message };
    fail(`state.json is corrupt (${error.message}); run --import for a read-only report`);
  }
  if (parsed === null || typeof parsed !== 'object' || parsed.version !== VERSION
    || parsed.children === null || typeof parsed.children !== 'object') {
    if (allowCorrupt) return { corrupt: true, reason: 'unsupported version or shape' };
    fail('state.json has an unsupported version or shape; run --import for a read-only report');
  }
  return parsed;
}

function writeState(home, state) {
  const dir = path.join(home, 'side-discussion');
  fs.mkdirSync(dir, { recursive: true });
  const target = statePath(home);
  const temp = `${target}.${process.pid}.tmp`;
  const text = `${JSON.stringify({ version: VERSION, updatedAt: new Date().toISOString(), children: state.children }, null, 2)}\n`;
  const fd = fs.openSync(temp, 'w');
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try {
    fs.renameSync(temp, target);
  } catch (error) {
    if (error.code !== 'EEXIST' && error.code !== 'EPERM') throw error;
    fs.rmSync(target, { force: true });
    fs.renameSync(temp, target);
  }
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function sha256(file) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

function runtimeMarkers(home) {
  const dir = path.join(home, 'side-discussion', 'runtime');
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const markers = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      const marker = readJson(path.join(dir, entry.name));
      markers.push({ file: entry.name, ...marker });
    } catch {
      markers.push({ file: entry.name, invalid: true });
    }
  }
  return markers;
}

function processNameRunning(name) {
  if (typeof name !== 'string' || name === '') return false;
  try {
    if (process.platform === 'win32') {
      const output = execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8', timeout: 5000 });
      return output.toLowerCase().includes(name.toLowerCase());
    }
    const output = execFileSync('ps', ['-A', '-o', 'comm='], { encoding: 'utf8', timeout: 5000 });
    return output.toLowerCase().includes(name.toLowerCase());
  } catch {
    return false;
  }
}

function probePort(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/', timeout: 400 }, (res) => {
      res.resume();
      resolve({ state: 'responded' });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ state: 'unknown', error: 'timeout' });
    });
    req.on('error', (error) => {
      resolve({ state: error.code === 'ECONNREFUSED' ? 'refused' : 'unknown', error: error.code ?? error.message });
    });
  });
}

async function assertOffline(home, options, { allowForce = true } = {}) {
  const markers = runtimeMarkers(home);
  for (const marker of markers) {
    if (marker.invalid) {
      fail(`runtime marker ${marker.file} is invalid; refusing to touch a profile with an unknown DSH state`);
    }
    if (marker.hostname === os.hostname() && isAlive(marker.pid)) {
      fail(`DSH is running (pid ${marker.pid}); stop it before storage maintenance`);
    }
  }
  if (processNameRunning(options.processName)) {
    fail(`process name "${options.processName}" is running; stop DSH before storage maintenance`);
  }
  const ports = options.ports ?? (options.noPortProbe ? [] : [8178]);
  for (const port of ports) {
    const result = await probePort(port);
    if (result.state === 'responded') {
      fail(`port ${port} responded; DSH appears to be running`);
    }
    if (result.state === 'unknown') {
      fail(`could not prove port ${port} is offline (${result.error}); refusing`);
    }
  }
  if (markers.length > 0) {
    info(`ignoring ${markers.length} stale runtime marker(s)`);
  }
  if (!options.force) {
    fail('cannot prove DSH is stopped; pass --force only after confirming DSH is not running');
  }
}

function listSessionDirs(home, childId) {
  const root = path.join(home, 'sessions');
  const results = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      if (entry.name === childId) results.push(full);
      else walk(full);
    }
  };
  walk(root);
  return results;
}

function safeRealpath(target, root) {
  const resolved = fs.realpathSync(target);
  const rootResolved = fs.realpathSync(root);
  const relative = path.relative(rootResolved, resolved);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    fail(`path escapes ${root}: ${target}`);
  }
  return resolved;
}

function assertInside(home, target) {
  const homeResolved = fs.realpathSync(home);
  const relative = path.relative(homeResolved, path.resolve(target));
  if (relative.startsWith('..') || path.isAbsolute(relative)) fail(`path escapes DSH home: ${target}`);
}

function decodeFrames(file) {
  const bytes = fs.readFileSync(file);
  const starts = [];
  for (let index = 0; index + 4 <= bytes.length; index += 1) {
    if (bytes[index] === MAGIC[0] && bytes[index + 1] === MAGIC[1]
      && bytes[index + 2] === MAGIC[2] && bytes[index + 3] === MAGIC[3]) {
      starts.push(index);
    }
  }
  const parts = [];
  for (let index = 0; index < starts.length; index += 1) {
    const start = starts[index];
    const end = index + 1 < starts.length ? starts[index + 1] : bytes.length;
    try {
      parts.push(zlib.zstdDecompressSync(bytes.subarray(start, end)).toString('utf8'));
    } catch {
      // A magic-like byte sequence inside a frame; skip this candidate.
    }
  }
  return parts.join('');
}

function readSessionSummary(file) {
  const text = decodeFrames(file);
  const lines = text.split('\n').filter((line) => line !== '');
  let header;
  let descriptor;
  for (const line of lines) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (header === undefined && event.type === 'session' && event.id !== undefined) {
      header = event;
    }
    if (event.type === 'subagent/descriptor' && event.data?.provider === 'side-discussion') {
      descriptor = event.data;
    }
  }
  if (header === undefined) fail(`no session header in ${file}`);
  return { header, descriptor, bytes: fs.statSync(file).size };
}

function projcacheFiles(home, childId) {
  const dir = path.join(home, 'storages', 'session_projcache', 'sessions');
  const bare = childId.replace(/^session-/, '');
  const candidates = [
    `${childId}.json`,
    `${bare}.json`,
    `session-${bare}.json`,
  ];
  const files = [];
  for (const name of new Set(candidates)) {
    const file = path.join(dir, name);
    try {
      if (fs.lstatSync(file).isFile()) files.push(file);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return files;
}

function sessionFor(home, childId) {
  const dirs = listSessionDirs(home, childId);
  if (dirs.length === 0) return undefined;
  if (dirs.length > 1) fail(`multiple session directories for ${childId}; refusing`);
  const dir = dirs[0];
  const log = path.join(dir, 'session.v4.jsonl.zstd');
  if (!fs.existsSync(log)) fail(`missing log for ${childId}: ${log}`);
  return { dir, log };
}

function candidateFromState(home, childId, row) {
  if (!SESSION_ID.test(childId)) fail(`invalid session id in state: ${childId}`);
  const session = sessionFor(home, childId);
  if (session === undefined) return { childId, row, missing: true };
  const summary = readSessionSummary(session.log);
  if (summary.header.id !== childId) fail(`header id mismatch for ${childId}`);
  if (summary.header.origin !== 'subagent') fail(`${childId} is not a subagent-origin side chat`);
  if (summary.descriptor === undefined) fail(`${childId} has no side-discussion descriptor`);
  if (row.parentSessionId !== undefined && summary.header.parentSession !== undefined
    && row.parentSessionId !== summary.header.parentSession) {
    fail(`parent mismatch for ${childId}`);
  }
  return { childId, row, session, summary, projcache: projcacheFiles(home, childId) };
}

function filterCandidates(candidates, options) {
  const now = Date.now();
  let selected = candidates;
  if (options.ids !== undefined) {
    const ids = new Set(options.ids);
    for (const id of ids) if (!SESSION_ID.test(id)) fail(`invalid --ids value: ${id}`, 2);
    selected = selected.filter((candidate) => ids.has(candidate.childId));
  }
  if (options.olderThan !== undefined) {
    if (!Number.isFinite(options.olderThan) || options.olderThan < 0) fail('--older-than must be >= 0', 2);
    selected = selected.filter((candidate) => {
      const at = Date.parse(candidate.row.closedAt ?? '');
      return Number.isFinite(at) && now - at >= options.olderThan * 86_400_000;
    });
  }
  const skipped = [];
  if (!options.includeSavedSource) {
    selected = selected.filter((candidate) => {
      if (typeof candidate.row.savedAs === 'string' && candidate.row.savedAs !== '') {
        skipped.push(candidate.childId);
        return false;
      }
      return true;
    });
  }
  return { selected, skipped };
}

function copyWithHash(source, target) {
  fs.copyFileSync(source, target);
  const fd = fs.openSync(target, 'r+');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  return { bytes: fs.statSync(target).size, sha256: sha256(target) };
}

function backupCandidate(home, candidate, options) {
  if (process.env.PRUNE_FAULT === 'copy') fail('injected copy failure');
  const baseDir = options.backupDir ?? path.join(home, 'side-discussion', 'archive', new Date().toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(baseDir, { recursive: true });
  const targetDir = path.join(baseDir, candidate.childId);
  if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0 && !options.forceBackup) {
    fail(`backup already exists: ${targetDir} (use --force-backup to replace)`);
  }
  const tmp = path.join(baseDir, `.tmp-${candidate.childId}-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  try {
    const files = [];
    const logName = 'session.v4.jsonl.zstd';
    const logTarget = path.join(tmp, logName);
    const copiedLog = copyWithHash(candidate.session.log, logTarget);
    files.push({
      relative: logName,
      sourceRelative: path.relative(home, candidate.session.log),
      ...copiedLog,
    });
    for (let index = 0; index < candidate.projcache.length; index += 1) {
      const source = candidate.projcache[index];
      const name = `projection-${index}.json`;
      const target = path.join(tmp, name);
      const copied = copyWithHash(source, target);
      files.push({
        relative: name,
        sourceRelative: path.relative(home, source),
        ...copied,
      });
    }
    const entry = {
      childId: candidate.childId,
      state: candidate.row,
      header: candidate.summary.header,
      descriptor: candidate.summary.descriptor,
      createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(tmp, 'entry.json'), `${JSON.stringify(entry, null, 2)}\n`);
    const manifest = {
      version: VERSION,
      childId: candidate.childId,
      entry,
      files,
    };
    fs.writeFileSync(path.join(tmp, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    // Re-verify every copied file before committing the backup.
    for (const file of files) {
      const target = path.join(tmp, file.relative);
      if (fs.statSync(target).size !== file.bytes || sha256(target) !== file.sha256) {
        fail(`backup verification failed for ${file.relative}`);
      }
    }
    if (process.env.PRUNE_FAULT === 'rename') fail('injected rename failure');
    if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true });
    fs.renameSync(tmp, targetDir);
    return { targetDir, manifest, entry };
  } catch (error) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw error;
  }
}

function verifySourceUnchanged(home, candidate, manifest) {
  for (const file of manifest.files) {
    const source = path.join(home, file.sourceRelative);
    if (!fs.existsSync(source)) fail(`source disappeared: ${source}`);
    if (sha256(source) !== file.sha256) fail(`source changed after backup: ${source}`);
  }
}

function removeStateRow(home, childId) {
  const state = readState(home);
  if (state.children[childId] === undefined) return;
  delete state.children[childId];
  writeState(home, state);
}

function applyCandidate(home, candidate, options) {
  const backup = backupCandidate(home, candidate, options);
  if (process.env.PRUNE_FAULT === 'tamper') {
    fs.appendFileSync(candidate.session.log, '\n');
  }
  verifySourceUnchanged(home, candidate, backup.manifest);
  // Projection cache is derived; delete it first. A failed session delete
  // leaves the log + state row, and the host can rebuild the cache later.
  for (const file of candidate.projcache) {
    if (process.env.PRUNE_FAULT === 'unlink') fail('injected unlink failure');
    fs.rmSync(file, { force: true });
  }
  if (process.env.PRUNE_FAULT === 'rm') fail('injected session removal failure');
  fs.rmSync(candidate.session.dir, { recursive: true, force: true });
  removeStateRow(home, candidate.childId);
  return backup.targetDir;
}

function restoreBackup(home, backupDir, options) {
  const manifest = readJson(path.join(backupDir, 'manifest.json'));
  if (manifest.version !== VERSION || !SESSION_ID.test(manifest.childId)) fail('invalid backup manifest');
  const sessionsRoot = path.join(home, 'sessions');
  const projRoot = path.join(home, 'storages', 'session_projcache', 'sessions');
  for (const file of manifest.files) {
    const normalized = path.normalize(file.sourceRelative);
    if (normalized.startsWith('..') || path.isAbsolute(normalized)) fail(`unsafe backup path: ${file.sourceRelative}`);
    const target = path.resolve(home, normalized);
    assertInside(home, target);
    const inSessions = !path.relative(sessionsRoot, target).startsWith('..');
    const inProj = !path.relative(projRoot, target).startsWith('..');
    if (!inSessions && !inProj) fail(`backup path is outside allowed roots: ${file.sourceRelative}`);
    if (!fs.existsSync(path.dirname(target))) {
      // A pruned session child directory is expected to be absent; recreate it
      // under the allowed sessions root. Projection parents must already exist.
      if (!inSessions) fail(`restore parent is missing: ${path.dirname(target)}`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
    }
    if (fs.existsSync(target) && !options.forceRestore) fail(`restore target exists: ${target} (use --force-restore)`);
    if (fs.existsSync(target)) fs.rmSync(target, { force: true });
    fs.copyFileSync(path.join(backupDir, file.relative), target);
    if (sha256(target) !== file.sha256) fail(`restored hash mismatch: ${target}`);
  }
  // Validate the restored session header id before updating state.
  const sessionFile = manifest.files.find((file) => file.relative === 'session.v4.jsonl.zstd');
  if (sessionFile === undefined) fail('backup has no session log');
  const restoredLog = path.resolve(home, path.normalize(sessionFile.sourceRelative));
  const summary = readSessionSummary(restoredLog);
  if (summary.header.id !== manifest.childId) fail('restored session header id does not match manifest');
  const state = readState(home);
  state.children[manifest.childId] = manifest.entry.state;
  writeState(home, state);
  return statePath(home);
}

function scanSideChats(home) {
  const root = path.join(home, 'sessions');
  const found = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      if (SESSION_ID.test(entry.name)) {
        const log = path.join(full, 'session.v4.jsonl.zstd');
        if (fs.existsSync(log)) {
          try {
            const summary = readSessionSummary(log);
            if (summary.header.origin === 'subagent' && summary.descriptor !== undefined) {
              found.push({ childId: entry.name, header: summary.header, bytes: fs.statSync(log).size });
            }
          } catch {
            // Ignore unreadable logs; --import reports only clean candidates.
          }
        }
      } else {
        walk(full);
      }
    }
  };
  walk(root);
  return found;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const home = resolveHome(options);
  if (!fs.existsSync(home)) fail(`DSH home does not exist: ${home}`);

  if (options.restore !== undefined) {
    await assertOffline(home, options);
    const target = restoreBackup(home, path.resolve(options.restore), options);
    info(`restored into ${home}; state updated at ${target}; restart DSH`);
    return;
  }

  if (options.importOnly) {
    const state = readState(home, { allowCorrupt: true });
    if (state.corrupt === true) info(`state.json unreadable: ${state.reason}`);
    const known = state.children ?? {};
    for (const item of scanSideChats(home)) {
      if (known[item.childId] === undefined) {
        info(`unregistered side chat ${item.childId} parent=${item.header.parentSession ?? '?'} bytes=${item.bytes}`);
      }
    }
    info('import is read-only; use --mark-closed to register an id');
    return;
  }

  if (options.markClosed !== undefined || options.markClosedAll) {
    await assertOffline(home, options);
    const state = readState(home);
    let ids = options.markClosed ?? [];
    if (options.markClosedAll) {
      ids = [...new Set([...ids, ...scanSideChats(home).map((item) => item.childId)])];
    }
    for (const childId of ids) {
      if (!SESSION_ID.test(childId)) fail(`invalid session id: ${childId}`, 2);
      if (isArchiveManaged(state.children[childId])) {
        if (options.markClosedAll) continue;
        fail(`refusing to mark archive-managed ${childId}; use the archive page`, 2);
      }
      const session = sessionFor(home, childId);
      if (session === undefined) fail(`no session found for ${childId}`);
      const summary = readSessionSummary(session.log);
      if (summary.header.id !== childId || summary.header.origin !== 'subagent' || summary.descriptor === undefined) {
        fail(`refusing to mark non-side-chat ${childId}`);
      }
      state.children[childId] = {
        parentSessionId: summary.header.parentSession ?? '',
        state: 'closed',
        closedAt: new Date().toISOString(),
        reason: options.markClosedAll ? 'offline-adopt' : 'manual-mark',
      };
      info(`marked closed ${childId}`);
    }
    writeState(home, state);
    return;
  }

  const state = readState(home);
  const candidates = [];
  const missing = [];
  for (const [childId, row] of Object.entries(state.children)) {
    if (row.state !== 'closed') continue;
    if (isArchiveManaged(row)) {
      info(`archive-managed, skipped ${childId}`);
      continue;
    }
    const candidate = candidateFromState(home, childId, row);
    if (candidate.missing) missing.push(childId);
    else candidates.push(candidate);
  }
  const { selected, skipped } = filterCandidates(candidates, options);
  for (const childId of skipped) info(`skip saved source ${childId} (use --include-saved-source to delete it)`);
  for (const childId of missing) info(`skip missing session ${childId}`);

  if (!options.apply) {
    for (const candidate of selected) {
      info(`dry-run ${candidate.childId} parent=${candidate.row.parentSessionId} savedAs=${candidate.row.savedAs ?? '-'} sessionBytes=${candidate.summary.bytes} projcache=${candidate.projcache.length}`);
    }
    info(`dry-run: ${selected.length} candidate(s); no files changed`);
    return;
  }

  await assertOffline(home, options);
  if (selected.length === 0) {
    info('nothing to prune');
    return;
  }
  if (!options.yes) {
    if (!process.stdin.isTTY) fail('refusing non-interactive apply without --yes');
    for (const candidate of selected) {
      info(`about to permanently prune ${candidate.childId} (backup first)`);
    }
    info('re-run with --yes after reviewing the dry-run');
    fail('confirmation required');
  }
  for (const candidate of selected) {
    const backup = applyCandidate(home, candidate, options);
    info(`pruned ${candidate.childId}; backup=${backup}`);
  }
  info(`pruned ${selected.length} side chat(s)`);
}

main().catch((error) => {
  process.stderr.write(`error: ${error.message}\n`);
  process.exitCode = error.exitCode ?? 1;
});
