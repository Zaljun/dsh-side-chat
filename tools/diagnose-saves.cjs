/**
 * Audit saved/side-chat sessions across every DSH project bucket.
 * Reads the durable header from the first zstd frame and joins with:
 *   - workspace.json membership (sessionIds / archivedSessionIds)
 *   - the projection cache (title, blank)
 * Prints every top-level seeded session (the shape a "saved side chat" takes).
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const home = process.env.USERPROFILE || process.env.HOME;
const sessionsRoot = path.join(home, '.dsh', 'sessions');
const workspaceFile = path.join(home, '.dsh', 'storages', 'workspace.json');
const cacheRoot = path.join(home, '.dsh', 'storages', 'session_projcache', 'sessions');

function readHeaderOnly(file) {
  const bytes = fs.readFileSync(file);
  const magic = [0x28, 0xb5, 0x2f, 0xfd];
  const starts = [];
  for (let i = 0; i + 4 <= bytes.length; i += 1) {
    if (bytes[i] === magic[0] && bytes[i + 1] === magic[1] && bytes[i + 2] === magic[2] && bytes[i + 3] === magic[3]) starts.push(i);
  }
  if (starts.length === 0) return { error: 'no zstd frame' };
  const end = starts.length > 1 ? starts[1] : bytes.length;
  try {
    const text = zlib.zstdDecompressSync(bytes.subarray(starts[0], end)).toString('utf8');
    const line = text.split('\n').find((l) => l.trim() !== '');
    return { header: JSON.parse(line), frames: starts.length };
  } catch (error) {
    return { error: String(error) };
  }
}

function readCache(id) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(cacheRoot, id + '.json'), 'utf8'));
    const rows = raw.record?.rows ?? {};
    return {
      title: rows.title?.val ?? null,
      blank: rows.sessionListMetadata?.val?.blank ?? null,
      identity: raw.record?.identity ?? null,
    };
  } catch {
    return { title: null, blank: null, identity: null };
  }
}

const state = JSON.parse(fs.readFileSync(workspaceFile, 'utf8'));
const archived = new Set(state.global?.archivedSessionIds ?? []);
const membership = new Map();
for (const ws of Object.values(state.tables?.workspaces ?? {})) {
  for (const sid of ws.sessionIds ?? []) {
    if (!membership.has(sid)) membership.set(sid, []);
    membership.get(sid).push(ws.path ?? ws.id ?? '?');
  }
}

const rows = [];
function* walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.name === 'session.v4.jsonl.zstd') yield full;
  }
}

for (const file of walk(sessionsRoot)) {
  const sessionId = path.basename(path.dirname(file));
  const { header, error } = readHeaderOnly(file);
  if (header === undefined) { console.log('UNREADABLE', sessionId, error); continue; }
  const seeded = header.isSeeded === true && header.origin === undefined;
  if (!seeded) continue;
  const cache = readCache(sessionId);
  rows.push({
    sessionId,
    bucket: path.basename(path.dirname(path.dirname(file))),
    cwdDefined: header.cwd !== undefined,
    cwd: header.cwd ?? '',
    parent: header.parentSession ?? '',
    agentPreset: header.agentPreset ?? '',
    title: cache.title ?? '',
    blank: cache.blank,
    inWorkspace: membership.has(sessionId),
    workspace: (membership.get(sessionId) ?? []).join(' | '),
    archived: archived.has(sessionId),
  });
}

rows.sort((a, b) => (a.workspace + a.sessionId).localeCompare(b.workspace + b.sessionId));
console.log('TOP-LEVEL SEEDED SESSIONS (saved-side-chat shape):', rows.length);
for (const r of rows) {
  console.log(JSON.stringify(r));
}

const orphans = rows.filter((r) => !r.inWorkspace);
console.log('\nNOT IN ANY WORKSPACE:', orphans.length);
const dropped = rows.filter((r) => !r.cwdDefined);
console.log('NO cwd (cold list drops them):', dropped.length);
const archivedRows = rows.filter((r) => r.archived);
console.log('ARCHIVED:', archivedRows.length);
const blankRows = rows.filter((r) => r.blank === true);
console.log('CACHE BLANK TRUE:', blankRows.length);
