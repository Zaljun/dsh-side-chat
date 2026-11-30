/** Find events containing a needle in one DSH `.jsonl.zstd` session log. */
const fs = require('node:fs');
const zlib = require('node:zlib');

const [file, needle] = process.argv.slice(2);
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
const hits = [];
for (let index = 0; index < events.length; index += 1) {
  if (JSON.stringify(events[index]).includes(needle)) hits.push(index);
}
console.log(`events=${events.length} hits=${hits.length}`);
for (const index of hits) {
  for (let cursor = Math.max(0, index - 2); cursor <= Math.min(events.length - 1, index + 2); cursor += 1) {
    const event = events[cursor];
    const data = event.data;
    const summary = event.type === 'user/message'
      ? {
        role: data.role,
        source: data.source,
        text: Array.isArray(data.content) ? data.content.find(block => block && block.type === 'text')?.text?.slice(0, 160) : undefined,
      }
      : event.type === 'subagent/descriptor'
        ? { provider: data.provider, mode: data.mode }
        : Array.isArray(data?.message?.content)
          ? { role: data.message.role, source: data.message.source, text: data.message.content.find(block => block && block.type === 'text')?.text?.slice(0, 120) }
          : undefined;
    console.log(JSON.stringify({ marker: cursor === index ? 'HIT' : 'near', seq: event.seq, type: event.type, time: new Date(event.time).toISOString(), ...(summary === undefined ? {} : { summary }) }));
  }
}
