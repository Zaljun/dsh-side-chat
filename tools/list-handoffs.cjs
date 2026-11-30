/** List side-discussion handoff messages in a DSH session log. */
const fs = require('node:fs');
const zlib = require('node:zlib');

const [file] = process.argv.slice(2);
const bytes = fs.readFileSync(file);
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
for (const line of parts.join('').split('\n')) {
  if (line === '') continue;
  let event;
  try { event = JSON.parse(line); } catch { continue; }
  if (event.type !== 'user/message') continue;
  const source = event.data?.source;
  if (source?.kind !== 'plugin:dsh-side-discussion') continue;
  const text = (event.data?.content ?? []).map(block => block && block.type === 'text' ? block.text : '').join('');
  console.log(JSON.stringify({
    seq: event.seq,
    time: Number.isFinite(event.time) ? new Date(event.time).toISOString() : undefined,
    handoffId: source.handoffId,
    child: source.handoffChild,
    parent: source.handoffParent,
    intent: source.handoffIntent,
    summary: source.handoffSummary,
    confirmedBy: source.handoffConfirmedBy,
    text: text.slice(0, 240),
  }));
}
