/** Print the tail of a DSH session, focusing on the child's own events and tool calls. */
const fs = require('node:fs');
const zlib = require('node:zlib');

const [file, tailText] = process.argv.slice(2);
const tail = tailText === undefined ? 80 : Number(tailText);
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
let markerIndex = -1;
for (let index = 0; index < events.length; index += 1) {
  if (events[index].type === 'session/end-seed' && events[index].data?.inherited === true) markerIndex = index;
}
const begin = Math.max(markerIndex + 1, events.length - tail);
console.log(`events=${events.length} marker=${markerIndex} begin=${begin}`);
for (let index = begin; index < events.length; index += 1) {
  const event = events[index];
  const data = event.data;
  const time = Number.isFinite(event.time) ? new Date(event.time).toISOString() : '';
  let detail = '';
  if (event.type === 'tool/call') {
    detail = `name=${data?.name ?? data?.call?.name ?? '?'} args=${JSON.stringify(data?.arguments ?? data?.call?.arguments ?? data?.args ?? '').slice(0, 300)}`;
  } else if (event.type === 'tool/result') {
    detail = `name=${data?.name ?? ''} source=${JSON.stringify(data?.message?.source ?? data?.source ?? '')} text=${String(data?.message?.content?.find?.(b => b?.type === 'text')?.text ?? data?.content?.find?.(b => b?.type === 'text')?.text ?? '').slice(0, 240)}`;
  } else if (event.type === 'assistant/message') {
    const message = data?.message;
    const blocks = Array.isArray(message?.content) ? message.content : [];
    detail = `text=${String(blocks.find(b => b?.type === 'text')?.text ?? '').slice(0, 200)} tools=${blocks.filter(b => b?.type === 'tool-call').map(b => b.name ?? b.toolName ?? '?').join(',')}`;
  } else if (event.type === 'user/message') {
    detail = `source=${JSON.stringify(data?.source)} text=${String(data?.content?.find?.(b => b?.type === 'text')?.text ?? '').slice(0, 240)}`;
  } else if (event.type === 'subagent/descriptor') {
    detail = JSON.stringify(data).slice(0, 400);
  } else if (event.type === 'turn/start' || event.type === 'turn/end' || event.type === 'step/start' || event.type === 'step/end') {
    detail = JSON.stringify(data);
  }
  console.log(`${String(event.seq).padStart(5)} ${time} ${event.type} ${detail}`);
}
