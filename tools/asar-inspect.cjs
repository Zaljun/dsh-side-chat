#!/usr/bin/env node
/* Read-only ASAR-aware inspector. Run with ELECTRON_RUN_AS_NODE=1 and the DSH Electron executable. */
const fs = require('node:fs');
const path = require('node:path');

const [command, root, ...rest] = process.argv.slice(2);

function walk(dir, out, depth = 0) {
  if (depth > 12) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (error) { return; }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out, depth + 1);
    else out.push(full);
  }
}

if (command === 'list') {
  const depth = Number(rest[0] ?? 1);
  function list(dir, level) {
    if (level > depth) return;
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      let isDir = false;
      try { isDir = fs.statSync(full).isDirectory(); } catch { }
      console.log('  '.repeat(level - 1) + name + (isDir ? '/' : ''));
      if (isDir && level < depth) list(full, level + 1);
    }
  }
  list(root, 1);
} else if (command === 'grep') {
  const text = rest[0];
  const limit = Number(rest[1] ?? 40);
  const maxBytes = Number(rest[2] ?? 4 * 1024 * 1024);
  let shown = 0;
  const files = [];
  walk(root, files);
  for (const file of files) {
    if (shown >= limit) break;
    let stat;
    try { stat = fs.statSync(file); } catch { continue; }
    if (stat.size > maxBytes) continue;
    let content;
    try { content = fs.readFileSync(file, 'utf8'); } catch { continue; }
    if (!content.includes(text)) continue;
    const lines = content.split('\n');
    lines.forEach((line, index) => {
      if (shown >= limit) return;
      if (!line.includes(text)) return;
      console.log(`${file}:${index + 1}: ${line.trim().slice(0, 300)}`);
      shown++;
    });
  }
  if (shown === 0) console.log('NO MATCH');
} else if (command === 'read') {
  process.stdout.write(fs.readFileSync(path.join(root, rest[0]), 'utf8'));
} else {
  console.error('usage: asar-inspect.cjs list <dir> [depth] | grep <dir> <text> [limit] [maxBytes] | read <root> <file>');
  process.exitCode = 2;
}
