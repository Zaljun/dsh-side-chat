/**
 * Release gate for the published package (L0, no DSH needed).
 *
 * Verifies the manifest, the shipped file set, the bundle/client identifiers,
 * locale metadata, and version consistency across the docs. Run before every
 * `npm pack` / publish:
 *
 *   node tools/release-check.cjs
 *
 * Exit code 0 = every gate passed; 1 = at least one failure.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(root, rel));
const toPosix = (rel) => rel.split(path.sep).join('/');

const failures = [];
const warnings = [];
const ok = (message) => console.log(`ok   ${message}`);
const fail = (message) => {
  failures.push(message);
  console.log(`FAIL ${message}`);
};
const warn = (message) => {
  warnings.push(message);
  console.log(`warn ${message}`);
};

const pkg = JSON.parse(read('package.json'));
const version = pkg.version;

// --- identity -------------------------------------------------------------
if (pkg.name === '@j3s5i3/dsh-side-chat') ok('package name is scoped and renamed');
else fail(`package name is ${pkg.name}, expected @j3s5i3/dsh-side-chat`);
if (pkg.private === undefined) ok('package is publishable (no private flag)');
else fail('package.json still sets private');
if (pkg.license === 'MIT') ok('license is MIT');
else fail(`license is ${pkg.license}, expected MIT`);
if (typeof pkg.engines?.dsh === 'string' && pkg.engines.dsh !== '') ok(`engines.dsh is ${pkg.engines.dsh}`);
else fail('engines.dsh is missing; DSH cannot check compatibility');
if (pkg.publishConfig?.access === 'public') ok('publishConfig.access is public');
else fail('publishConfig.access is not public');

// --- shipped file set -----------------------------------------------------
const listed = new Set();
function add(rel) {
  const posix = toPosix(rel);
  if (!exists(posix)) {
    fail(`files entry does not exist: ${posix}`);
    return;
  }
  listed.add(posix);
}
function walk(relDir) {
  for (const entry of fs.readdirSync(path.join(root, relDir), { withFileTypes: true })) {
    const rel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) walk(rel);
    else add(rel);
  }
}
for (const pattern of pkg.files ?? []) {
  const posix = toPosix(pattern);
  if (posix.includes('*')) {
    const slash = posix.lastIndexOf('/');
    const dir = slash === -1 ? '.' : posix.slice(0, slash);
    const spec = posix.slice(slash + 1);
    const prefix = spec.slice(0, spec.indexOf('*'));
    const suffix = spec.slice(spec.indexOf('*') + 1);
    if (!exists(dir)) {
      fail(`files pattern points at a missing directory: ${posix}`);
      continue;
    }
    for (const name of fs.readdirSync(path.join(root, dir))) {
      if (name.startsWith(prefix) && name.endsWith(suffix)) add(`${dir}/${name}`);
    }
  } else if (exists(posix) && fs.statSync(path.join(root, posix)).isDirectory()) {
    walk(posix);
  } else {
    add(posix);
  }
}
for (const auto of ['package.json', 'LICENSE']) add(auto);
if (listed.size >= 10) ok(`manifest expands to ${listed.size} shipped files`);
else fail(`manifest only expands to ${listed.size} files`);
for (const critical of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/zh.json', 'locale/en.json']) {
  if (listed.has(critical)) ok(`critical file is shipped: ${critical}`);
  else fail(`critical file is missing from files: ${critical}`);
}

// --- bundle + client identifiers -----------------------------------------
const patch = read('cordis.patch.yml');
if (/id:\s*side-discussion\b/.test(patch)) ok('cordis patch keeps the side-discussion id');
else fail('cordis.patch.yml no longer inserts id: side-discussion');
if (patch.includes(pkg.name)) ok('cordis patch points at the published package name');
else fail(`cordis.patch.yml does not mention ${pkg.name}`);

const client = read('client.js');
if (client.includes(`id: '${pkg.name}'`)) ok('client loader id matches the package name');
else fail('client.js loader id does not match the package name');
if (client.includes(`const ID = '${pkg.name}'`)) ok('client tab id matches the package name');
else fail('client.js tab ID does not match the package name');
if (client.includes("const KIND = 'side-discussion'")) ok('client tab kind is unchanged');
else fail('client.js KIND drifted; existing tabs would lose their title');

// --- locale metadata ------------------------------------------------------
const localeShape = (value, prefix = '') => {
  if (value === null || typeof value !== 'object') return [`${prefix}=${typeof value}`];
  return Object.keys(value).flatMap((key) => localeShape(value[key], `${prefix}.${key}`));
};
let localeKeys;
for (const lang of ['zh', 'en']) {
  const rel = `locale/${lang}.json`;
  let data;
  try {
    data = JSON.parse(read(rel));
  } catch (error) {
    fail(`${rel} is not valid JSON: ${error.message}`);
    continue;
  }
  const meta = data.meta ?? {};
  for (const field of ['title', 'description', 'detail']) {
    if (typeof meta[field] === 'string' && meta[field].trim() !== '') ok(`${rel} meta.${field} is present`);
    else fail(`${rel} meta.${field} is missing`);
  }
  if (typeof meta.detail === 'string' && exists(meta.detail)) ok(`${rel} detail page exists: ${meta.detail}`);
  else fail(`${rel} detail page is missing: ${meta.detail}`);
  const keys = localeShape(meta).sort();
  if (localeKeys === undefined) localeKeys = keys;
  else if (JSON.stringify(keys) !== JSON.stringify(localeKeys)) fail(`${rel} meta keys drift from the other locale`);
  else ok(`${rel} meta keys match the other locale`);
}

// --- docs and version -----------------------------------------------------
const readme = read('README.md');
const design = read('DESIGN.md');
const changelog = read('CHANGELOG.md');
const allowDev = process.env.SIDECHAT_ALLOW_DEV === '1';
const readmeVersion = readme.match(/Version \*\*([0-9]+\.[0-9]+\.[0-9]+)\*\*/)?.[1];
if (readmeVersion === version) ok(`README version is ${version}`);
else fail(`README version is ${readmeVersion ?? 'missing'}, expected ${version}`);

// DESIGN and CHANGELOG may carry the unreleased dev label while package.json
// keeps the last published version; relax only when SIDECHAT_ALLOW_DEV=1.
const designLabel = design.match(/- 版本：([0-9]+\.[0-9]+\.[0-9]+(?:-dev)?)/)?.[1];
const designVersion = design.match(/- 版本：([0-9]+\.[0-9]+\.[0-9]+)/)?.[1];
if (designVersion === version) ok(`DESIGN version is ${version}`);
else if (allowDev && designLabel?.endsWith('-dev')) ok(`DESIGN version is ${designLabel} (dev label)`);
else fail(`DESIGN version is ${designLabel ?? 'missing'}, expected ${version}`);

const changelogLabel = changelog.match(/^## ([0-9]+\.[0-9]+\.[0-9]+(?:-dev)?)/m)?.[1];
const changelogVersion = changelog.match(/^## ([0-9]+\.[0-9]+\.[0-9]+)/m)?.[1];
if (changelogVersion === version) ok(`CHANGELOG top entry is ${version}`);
else if (allowDev && changelogLabel?.endsWith('-dev')) ok(`CHANGELOG top entry is ${changelogLabel} (dev label)`);
else fail(`CHANGELOG top entry is ${changelogLabel ?? 'missing'}, expected ${version}`);

// README local links must resolve (skip anchors, URLs, and images hosted outside).
const linkPattern = /\]\(([^)\s]+)\)/g;
let match;
while ((match = linkPattern.exec(readme)) !== null) {
  const target = match[1];
  if (/^(https?:|mailto:|#)/.test(target)) continue;
  const withoutAnchor = target.split('#')[0];
  if (withoutAnchor === '') continue;
  if (!exists(withoutAnchor)) warn(`README link does not resolve: ${target}`);
}

// --- shipped text hygiene -------------------------------------------------
const textFiles = [...listed].filter((rel) => /\.(js|json|yml|yaml|md|svg)$/.test(rel));
for (const rel of textFiles) {
  const text = read(rel);
  // The changelog is a historical record and may quote the pre-rename id.
  if (rel !== 'CHANGELOG.md' && text.includes('@local/dsh-side-discussion')) {
    warn(`old package id in shipped doc: ${rel}`);
  }
  for (const personal of ['C:\\Users\\J3S5I3J', 'D:\\DSH\\DSH_WorkSpaces\\PLG-SideChat']) {
    if (text.includes(personal)) fail(`personal machine path in shipped file: ${rel}`);
  }
  if (/\uFFFD/.test(text)) fail(`replacement character (encoding damage) in ${rel}`);
}
for (const rel of ['index.js', 'client.js']) {
  if (/\b(TODO|FIXME)\b/.test(read(rel))) warn(`TODO/FIXME marker in shipped code: ${rel}`);
}

// --- market entry ---------------------------------------------------------
const marketRel = 'market/Zaljun__dsh-side-chat.yml';
if (exists(marketRel)) {
  const market = read(marketRel);
  if (market.includes('name: Zaljun/dsh-side-chat')) ok('market entry name is correct');
  else fail('market entry name is missing or wrong');
  if (market.includes('url: https://github.com/Zaljun/dsh-side-chat')) ok('market entry url is correct');
  else fail('market entry url is missing or wrong');
  if (!/[\u4e00-\u9fff]/.test(market)) fail('market entry has no Chinese description');
  if (market.includes('\uFFFD')) fail('market entry contains a replacement character');
} else {
  warn('market entry draft is missing');
}

// --- working tree hints (no git child process under the sandbox) ---------
if (!fs.readFileSync(path.join(root, '.gitignore'), 'utf8').split(/\r?\n/).includes('.work/')) {
  warn('.gitignore does not ignore .work/ (local DSH source extracts)');
}
if (exists('RELEASE.md') && !read('RELEASE.md').slice(0, 2000).includes(version)) {
  warn(`RELEASE.md does not mention ${version} near the top`);
}

console.log('');
if (warnings.length > 0) console.log(`${warnings.length} warning(s)`);
if (failures.length > 0) {
  console.log(`RELEASE CHECK FAILED (${failures.length} failure(s))`);
  process.exitCode = 1;
} else {
  console.log(`RELEASE CHECK OK (${listed.size} files, version ${version})`);
}
