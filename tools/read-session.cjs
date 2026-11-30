/** Decompress every concatenated zstd frame in a DSH `.jsonl.zstd` log. */
const fs = require('node:fs');
const zlib = require('node:zlib');

const [file, tailText] = process.argv.slice(2);
const bytes = fs.readFileSync(file);
const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const starts = [];
for (let index = 0; index + 4 <= bytes.length; index += 1) {
  if (bytes[index] === 0x28 && bytes[index + 1] === 0xb5 && bytes[index + 2] === 0x2f && bytes[index + 3] === 0xfd) {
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
const text = parts.join('');
if (tailText !== undefined) {
  const count = Number(tailText);
  const lines = text.split('\n').filter(line => line !== '');
  console.log(lines.slice(Math.max(0, lines.length - count)).join('\n'));
} else {
  process.stdout.write(text);
}
