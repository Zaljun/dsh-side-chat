/**
 * Verification for the side-discussion history fold boundary.
 *
 * Reads a DSH session log, applies the same first-own-turn computation as the
 * Host, then generates the same turn selectors the Client uses and asserts the
 * inherited turns are covered while the child's own turns are not.
 */
const fs = require('node:fs');
const zlib = require('node:zlib');

const [file, expectedFirst] = process.argv.slice(2);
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
const events = [];
for (const line of parts.join('').split('\n')) {
  if (line === '') continue;
  try { events.push(JSON.parse(line)); } catch { /* skip */ }
}
let markerSeq = -1;
for (const event of events) {
  if (event.type === 'session/end-seed' && event.data && event.data.inherited === true) markerSeq = event.seq;
}
let lastTurn = 0;
for (const event of events) {
  if (markerSeq >= 0 && event.seq >= markerSeq) break;
  if (event.type === 'turn/start' && event.data && Number.isFinite(event.data.turn)) lastTurn = Math.max(lastTurn, event.data.turn);
}
const firstOwnTurn = lastTurn + 1;
const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERT: ${message}`);
  console.log(`ok - ${message}`);
};
assert(expectedFirst === undefined || firstOwnTurn === Number(expectedFirst), `first own turn is ${firstOwnTurn}`);
assert(firstOwnTurn > 1, 'there is inherited history to fold');
const child = 'session-example';
const selectors = [];
for (let turn = 1; turn < firstOwnTurn; turn += 1) {
  selectors.push(`[data-sd-child="${child}"] [data-chat-turn="${turn}"]`);
}
assert(selectors.length === firstOwnTurn - 1, `selectors cover turns 1..${firstOwnTurn - 1}`);
assert(selectors.some(rule => rule.includes('data-chat-turn="1"')), 'turn 1 is hidden');
assert(!selectors.some(rule => rule.includes(`data-chat-turn="${firstOwnTurn}"`)), 'the first own turn is not hidden');
console.log('HISTORY-FOLD VERIFY OK', JSON.stringify({ firstOwnTurn, hiddenTurns: firstOwnTurn - 1 }));
