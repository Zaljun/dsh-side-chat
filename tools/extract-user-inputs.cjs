/** Extract a child session's own user inputs (excluding runtime context) to UTF-8 JSON. */
const fs = require('node:fs');
const zlib = require('node:zlib');

const [file, outFile] = process.argv.slice(2);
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
const header = events.find(event => event.type === 'session')?.data;
const users = [];
for (const event of events) {
  if (event.type !== 'user/message') continue;
  const source = event.data?.source;
  if (source?.kind !== 'user') continue;
  const text = Array.isArray(event.data?.content)
    ? event.data.content.map(block => block && block.type === 'text' ? block.text : '').join('')
    : '';
  users.push({ seq: event.seq, time: numberTime(event.time), source, text });
}
const lastAssistant = [...events].reverse().find(event => event.type === 'assistant/message');
const assistantText = lastAssistant
  ? (lastAssistant.data?.message?.content ?? []).filter(block => block?.type === 'text').map(block => block.text).join('')
  : '';
fs.writeFileSync(outFile, JSON.stringify({
  file,
  header,
  users,
  lastAssistantText: assistantText,
}, null, 2), 'utf8');
console.log(outFile);

function numberTime(value) {
  return Number.isFinite(value) ? new Date(value).toISOString() : undefined;
}
