#!/usr/bin/env node
/**
 * Public-docs gate: fail when a shipped or public-facing document carries
 * internal-only jargon, identifiers, session ids or private paths.
 *
 *   node tools/check-public-docs.cjs
 *
 * Scope is the public layer described in docs/PUBLIC.md. Internal docs
 * (PLAN*, design/, tests/, project/) are intentionally not scanned here.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const targets = [
  'README.md',
  'README.zh.md',
  'DESIGN.md',
  'DESIGN.en.md',
  'CHANGELOG.md',
  'CHANGELOG.en.md',
  'docs/DETAIL.md',
  'docs/DETAIL.zh.md',
  'docs/guide/GUIDE.en.md',
  'docs/guide/GUIDE.zh.md',
  'locale/en.json',
  'locale/zh.json',
  'market/Zaljun__dsh-side-chat.yml',
  'market/PR-BODY.md',
];

const rules = [
  { name: 'internal runtime codename', re: /\bPlan\s+[A-Z]\b/ },
  { name: 'agent ordinal', re: /\bagent-\d+\b/ },
  { name: 'lead role', re: /(^|[\s（(])lead([\s，。；)）]|$)/i },
  { name: 'internal id', re: /\b[DRSEVH]-\d{2,3}\b/ },
  { name: 'slice label', re: /\bS\d{1,2}\b/ },
  { name: 'session id', re: /\bsession-[0-9a-f]{8}-[0-9a-f-]{8,}/i },
  { name: 'private path', re: /(\.tmp\/|\.work\/|\.e2e\/|\bproject\/|design\/2\.6\/)/ },
  { name: 'conversation trace', re: /本会话|你让我|跑一轮|\bm00\d{2,}/ },
];

const failures = [];
let scanned = 0;

for (const rel of targets) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    failures.push(`${rel}: missing public document`);
    continue;
  }
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  scanned += 1;
  for (let i = 0; i < lines.length; i += 1) {
    for (const rule of rules) {
      if (rule.re.test(lines[i])) {
        failures.push(`${rel}:${i + 1}: ${rule.name}: ${lines[i].trim().slice(0, 120)}`);
      }
    }
  }
}

console.log(`public docs: scanned ${scanned}/${targets.length} files`);
if (failures.length === 0) {
  console.log('PUBLIC DOCS OK');
  process.exit(0);
}
for (const failure of failures) console.log(`FAIL ${failure}`);
console.log(`PUBLIC DOCS FAILED (${failures.length})`);
process.exit(1);
