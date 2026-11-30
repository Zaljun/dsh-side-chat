/** Find session logs whose header names a given parent session. */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const [root, parentId] = process.argv.slice(2);
const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

function headerOf(file) {
  const bytes = fs.readFileSync(file);
  const end = bytes.indexOf(magic, 4);
  const frame = end === -1 ? bytes : bytes.subarray(0, end);
  const text = zlib.zstdDecompressSync(frame).toString('utf8');
  const line = text.split('\n')[0];
  return JSON.parse(line);
}

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.jsonl.zstd')) out.push(full);
  }
}

const files = [];
walk(root, files);
for (const file of files) {
  try {
    const header = headerOf(file);
    if (header.parentSession === parentId || header.id === parentId) {
      console.log(JSON.stringify({ file, header }));
    }
  } catch (error) {
    // Not a readable header; skip.
  }
}
