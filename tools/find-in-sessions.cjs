/** Search every DSH session file under a root for a needle. */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const [root, ...needles] = process.argv.slice(2);

function* files(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(full);
    else if (entry.isFile() && entry.name === 'session.v4.jsonl.zstd') yield full;
  }
}

function decode(file) {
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
  const events = [];
  for (const line of parts.join('').split('\n')) {
    if (line === '') continue;
    try { events.push(JSON.parse(line)); } catch { /* skip */ }
  }
  return events;
}

for (const file of files(root)) {
  const events = decode(file);
  const hits = [];
  for (let index = 0; index < events.length; index += 1) {
    const serialized = JSON.stringify(events[index]);
    if (needles.some(needle => serialized.includes(needle))) hits.push(index);
  }
  if (hits.length === 0) continue;
  console.log(`\nFILE ${file}`);
  for (const index of hits) {
    const event = events[index];
    const data = event.data;
    const source = event.type === 'user/message'
      ? data.source
      : data?.message?.source;
    const text = event.type === 'tool/call'
      ? JSON.stringify(data?.arguments ?? data?.call?.arguments ?? data?.args ?? '').slice(0, 500)
      : event.type === 'tool/result'
        ? String(data?.message?.content?.find?.(block => block && block.type === 'text')?.text ?? data?.content?.find?.(block => block && block.type === 'text')?.text ?? '').slice(0, 300)
        : event.type === 'user/message'
          ? data.content?.find(block => block && block.type === 'text')?.text
          : data?.message?.content?.find(block => block && block.type === 'text')?.text;
    console.log(JSON.stringify({
      seq: event.seq,
      type: event.type,
      time: Number.isFinite(event.time) ? new Date(event.time).toISOString() : undefined,
      name: event.type === 'tool/call' ? data?.name ?? data?.call?.name : undefined,
      source,
      text: typeof text === 'string' ? text.slice(0, 320) : undefined,
    }));
  }
}
