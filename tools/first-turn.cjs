/** Compute the first child-owned turn from a DSH `.jsonl.zstd` session log. */
const fs = require('node:fs');
const zlib = require('node:zlib');

const file = process.argv[2];
const bytes = fs.readFileSync(file);
const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const starts = [];
for (let index = 0; index + 4 <= bytes.length; index += 1) {
  if (bytes[index] === 0x28 && bytes[index + 1] === 0xb5 && bytes[index + 2] === 0x2f && bytes[index + 3] === 0xfd) starts.push(index);
}
const parts = [];
for (let index = 0; index < starts.length; index += 1) {
  const start = starts[index];
  const end = index + 1 < starts.length ? starts[index + 1] : bytes.length;
  try { parts.push(zlib.zstdDecompressSync(bytes.subarray(start, end)).toString('utf8')); } catch { /* skip */ }
}
let markerSeq = -1;
let lastTurn = 0;
let count = 0;
const events = [];
for (const line of parts.join('').split('\n')) {
  if (line === '') continue;
  count += 1;
  try { events.push(JSON.parse(line)); } catch { /* skip */ }
}
for (const event of events) {
  if (event.type === 'session/end-seed' && event.data && event.data.inherited === true) markerSeq = event.seq;
}
for (const event of events) {
  if (markerSeq >= 0 && event.seq >= markerSeq) break;
  if (event.type === 'turn/start' && event.data && Number.isFinite(event.data.turn)) lastTurn = Math.max(lastTurn, event.data.turn);
}
console.log(JSON.stringify({ file, events: count, lastInheritedMarker: markerSeq, maxTurn: lastTurn, firstOwnTurn: lastTurn + 1 }));
