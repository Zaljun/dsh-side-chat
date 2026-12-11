#!/usr/bin/env node
/**
 * Render the marketplace gallery variants from the real Chinese UI screenshots.
 *
 *   node tools/render-market-gallery.cjs
 *
 * The dsh-market gallery has no caption field: it renders the paths from the
 * repository-root screenshots.json and nothing else. Each scheme therefore puts
 * the explanation into the image itself:
 *
 *   A  storyboard + five captioned screenshots (1600x1160, header + 1600x1000 UI)
 *   B  storyboard + three storyboard-style composites (1600x860, two UI panels each)
 *   C  storyboard + three captioned screenshots reused from A
 *
 * The manifests are written to the repository root as screenshots.{a,b,c}.json;
 * copy the chosen one to screenshots.json. All gallery images use the Chinese UI
 * on purpose: the gallery has no per-language variant, while the description does.
 *
 * Requires playwright-core (devDependency) and Microsoft Edge (channel msedge).
 * Maintainer tool: its output lives under docs/assets (not in the npm package).
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const zh = 'docs/assets/zh/screenshots';
const out = 'docs/assets/market/variants';
const storyboard = 'docs/assets/market/00-storyboard-zh.png';

const blue = '#3B6EF5';
const purple = '#7C5CFC';
const teal = '#0EA5A0';
const amber = '#D97706';

const aItems = [
  {
    file: `${zh}/04-sidechat-answer.png`,
    out: `${out}/a/01-side-chat.png`,
    chip: '侧聊 · SIDE CHAT',
    title: '在主会话旁开一条真实对话',
    sub: '继承完整上下文；引用、粘贴、附件随手可用。',
    accent: blue,
  },
  {
    file: `${zh}/07-forward-dialog.png`,
    out: `${out}/a/02-forward.png`,
    chip: '回传 · FORWARD',
    title: '只把确认过的结果送回去',
    sub: '告知、委托、提问、继续四种方式；一次确认，单向送达。',
    accent: purple,
  },
  {
    file: `${zh}/09-handoff-card.png`,
    out: `${out}/a/03-handoff.png`,
    chip: '交付 · HANDOFF',
    title: '主会话收到的是一张卡片',
    sub: '结果留在主会话，侧聊不会收到回答。',
    accent: purple,
  },
  {
    file: `${zh}/05-save-result.png`,
    out: `${out}/a/04-save.png`,
    chip: '保存 · SAVE',
    title: '也可以保存成正式会话',
    sub: '源线程关闭，保存出的线程是一份可写的顶层会话。',
    accent: teal,
  },
  {
    file: `${zh}/10-main-executed.png`,
    out: `${out}/a/05-execute.png`,
    chip: '执行 · EXECUTE',
    title: '主会话按委托执行',
    sub: '逐条对照验收标准汇报，结果不回流侧聊。',
    accent: amber,
  },
];

const bItems = [
  {
    out: `${out}/b/01-think.png`,
    chip: '侧聊 · SIDE CHAT',
    title: '旁路思考，不打断主线',
    sub: '隐藏线程继承完整对话；引用、粘贴、附件都在侧聊里完成，主线程保持原样。',
    accent: blue,
    left: { file: `${zh}/04-sidechat-answer.png`, caption: '侧聊：继承历史、引用与附件' },
    right: { file: `${zh}/01-main-session.png`, caption: '主会话：草稿与主线不受影响' },
  },
  {
    out: `${out}/b/02-forward.png`,
    chip: '回传 · FORWARD',
    title: '只把确认过的结果送回去',
    sub: '告知、委托、提问、继续四种方式；确认后单向送达，回答留在主会话。',
    accent: purple,
    left: { file: `${zh}/07-forward-dialog.png`, caption: '回传对话框：选择方式并确认' },
    right: { file: `${zh}/09-handoff-card.png`, caption: '主会话：收到的是一张卡片' },
  },
  {
    out: `${out}/b/03-save-execute.png`,
    chip: '保存与执行 · SAVE / EXECUTE',
    title: '留下，或让主会话把事做完',
    sub: '保存成普通顶层会话；委托则由主会话逐条对照验收标准执行。',
    accent: teal,
    left: { file: `${zh}/05-save-result.png`, caption: '保存出的顶层会话，和主会话并列' },
    right: { file: `${zh}/10-main-executed.png`, caption: '主会话执行委托，并逐条汇报' },
  },
];

const font = '"Microsoft YaHei UI", "Microsoft YaHei", "Segoe UI", "Segoe UI Variable", Arial, sans-serif';
const manifests = {
  a: [storyboard, ...aItems.map((item) => item.out)],
  b: [storyboard, ...bItems.map((item) => item.out)],
  c: [storyboard, aItems[0].out, aItems[1].out, aItems[3].out],
};
const manifestNames = ['screenshots.json', 'screenshots.a.json', 'screenshots.b.json', 'screenshots.c.json'];

/** Mirror dsh-market 1.73.1 previewDimensionScore() for a curated image. */
function dimensionScore(width, height) {
  const ratio = width / height;
  const area = width * height;
  if (width < 280 || height < 150 || area < 48e3 || ratio < 1.05 || ratio > 3.2) return null;
  let score = Math.min(28, Math.round(area / 4e3));
  if (ratio >= 1.35 && ratio <= 2.05) score += 48;
  else if (ratio >= 1.18 && ratio <= 2.4) score += 28;
  else score += 8;
  if (width >= 320 && height >= 180) score += 14;
  return score;
}

function pngInfo(rel) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) return { error: 'missing' };
  const bytes = fs.readFileSync(file);
  if (bytes.length < 33 || bytes[0] !== 0x89 || bytes.toString('ascii', 1, 4) !== 'PNG') {
    return { error: 'not a PNG' };
  }
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bytes: bytes.length,
  };
}

function checkManifests() {
  let failed = false;
  for (const name of manifestNames) {
    const file = path.join(root, name);
    let list;
    try {
      list = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      console.log(`FAIL ${name}: ${error.message}`);
      failed = true;
      continue;
    }
    if (!Array.isArray(list) || list.length < 1 || list.length > 8) {
      console.log(`FAIL ${name}: expected 1-8 entries, got ${Array.isArray(list) ? list.length : 'non-array'}`);
      failed = true;
      continue;
    }
    let total = 0;
    const rows = [];
    for (const rel of list) {
      if (typeof rel !== 'string' || rel.startsWith('/') || rel.includes('..') || /\.svg$/i.test(rel)) {
        console.log(`FAIL ${name}: bad path ${JSON.stringify(rel)}`);
        failed = true;
        continue;
      }
      const info = pngInfo(rel);
      if (info.error) {
        console.log(`FAIL ${name}: ${rel}: ${info.error}`);
        failed = true;
        continue;
      }
      total += info.bytes;
      const ratio = info.width / info.height;
      const score = dimensionScore(info.width, info.height);
      if (score === null) {
        console.log(`FAIL ${name}: ${rel}: ${info.width}x${info.height} is outside the market ratio gate`);
        failed = true;
      }
      if (info.bytes > 500 * 1024) {
        console.log(`warn ${name}: ${rel}: ${(info.bytes / 1024).toFixed(0)} kB is above the 500 kB target`);
      }
      rows.push(`${info.width}x${info.height} ratio ${ratio.toFixed(2)} score ${score} ${(info.bytes / 1024).toFixed(0)} kB`);
    }
    const note = list.length > 6 ? ' (market shows only the first 6)' : '';
    console.log(`ok   ${name}: ${list.length} entries${note}, ${(total / 1024 / 1024).toFixed(2)} MB`);
    for (const row of rows) console.log(`     ${row}`);
  }
  if (failed) {
    console.error('GALLERY CHECK FAILED');
    process.exit(1);
  }
  console.log('GALLERY CHECK OK');
}

if (process.argv.includes('--check')) {
  checkManifests();
  process.exit(0);
}

if (process.argv.includes('--use')) {
  const name = process.argv[process.argv.indexOf('--use') + 1];
  if (!['a', 'b', 'c'].includes(name)) {
    console.error('usage: node tools/render-market-gallery.cjs --use a|b|c');
    process.exit(1);
  }
  fs.copyFileSync(path.join(root, `screenshots.${name}.json`), path.join(root, 'screenshots.json'));
  console.log(`ok   screenshots.json = scheme ${name.toUpperCase()}`);
  process.exit(0);
}

function dataUrl(rel) {
  const bytes = fs.readFileSync(path.join(root, rel));
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

function headerHtml(item, size) {
  return `
    <div class="header">
      <div class="chip" style="color:${item.accent}">${item.chip}</div>
      <div class="title" style="font-size:${size.title}px">${item.title}</div>
      <div class="sub" style="font-size:${size.sub}px">${item.sub}</div>
    </div>`;
}

function captionedPage(item) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    html, body { margin: 0; width: 1600px; height: 1160px; background: #fff; font-family: ${font}; overflow: hidden; }
    .header { height: 160px; padding: 24px 64px; display: flex; flex-direction: column; justify-content: center; gap: 7px; border-bottom: 1px solid #E5EAF3; background: #fff; }
    .chip { font-size: 19px; font-weight: 800; letter-spacing: .10em; }
    .title { font-size: 44px; font-weight: 800; line-height: 1.14; letter-spacing: -.01em; color: #101828; }
    .sub { font-size: 21px; font-weight: 500; color: #5B6779; }
    .shot { display: block; width: 1600px; height: 1000px; }
  </style></head><body>
    ${headerHtml(item, { title: 44, sub: 21 })}
    <img class="shot" src="${dataUrl(item.file)}" width="1600" height="1000">
  </body></html>`;
}

function storyboardPage(item) {
  const left = dataUrl(item.left.file);
  const right = dataUrl(item.right.file);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    html, body { margin: 0; width: 1600px; height: 860px; background: #F6F8FD; font-family: ${font}; overflow: hidden; }
    .header { height: 190px; padding: 26px 64px 22px; display: flex; flex-direction: column; justify-content: center; gap: 7px; background: #fff; border-bottom: 1px solid #E5EAF3; }
    .chip { font-size: 19px; font-weight: 800; letter-spacing: .10em; }
    .title { font-size: 42px; font-weight: 800; line-height: 1.14; letter-spacing: -.01em; color: #101828; }
    .sub { font-size: 20px; font-weight: 500; color: #5B6779; }
    .panels { display: flex; gap: 40px; padding: 20px; }
    .panel { width: 760px; }
    .shot { display: block; width: 760px; height: 475px; border: 1px solid #D5DEEE; border-radius: 12px; background: #fff; box-shadow: 0 10px 24px rgba(16,24,40,.08); }
    .cap { margin-top: 12px; font-size: 19px; font-weight: 700; color: #344054; }
    .cap i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 8px; vertical-align: 1px; background: ${item.accent}; }
    .foot { position: absolute; left: 64px; bottom: 26px; font-size: 16px; font-weight: 500; color: #8A94A6; }
    body { position: relative; }
  </style></head><body>
    ${headerHtml(item, { title: 42, sub: 20 })}
    <div class="panels">
      <div class="panel"><img class="shot" src="${left}" width="760" height="475"><div class="cap"><i></i>${item.left.caption}</div></div>
      <div class="panel"><img class="shot" src="${right}" width="760" height="475"><div class="cap"><i></i>${item.right.caption}</div></div>
    </div>
    <div class="foot">真实产品界面截图 · 中文界面 · 市场描述会随界面语言切换</div>
  </body></html>`;
}

async function render(page, html, file, width, height) {
  await page.setViewportSize({ width, height });
  await page.setContent(html, { waitUntil: 'load' });
  await page.waitForTimeout(250);
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  await page.screenshot({ path: path.join(root, file) });
  const size = fs.statSync(path.join(root, file)).size;
  console.log(`ok   ${file}  ${(size / 1024).toFixed(1)} kB`);
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    for (const item of aItems) await render(page, captionedPage(item), item.out, 1600, 1160);
    for (const item of bItems) await render(page, storyboardPage(item), item.out, 1600, 860);
  } finally {
    await browser.close();
  }

  for (const [name, list] of Object.entries(manifests)) {
    fs.writeFileSync(path.join(root, `screenshots.${name}.json`), `${JSON.stringify(list, null, 2)}\n`);
    console.log(`ok   screenshots.${name}.json  ${list.length} entries`);
  }
  fs.writeFileSync(path.join(root, 'screenshots.json'), `${JSON.stringify(manifests.a, null, 2)}\n`);
  console.log('ok   screenshots.json  active = scheme A');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
