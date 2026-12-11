#!/usr/bin/env node
/**
 * Render the plugin detail feature images from real product screenshots.
 *
 *   node tools/render-preview.cjs
 *
 * Each source page (docs/assets/preview-collage*.html) composes crops of the
 * screenshots under docs/assets/ and is captured at 1280x600. The PNG is then
 * embedded as a base64 data URL in a self-contained 640x300 SVG, which is the
 * format the DSH plugin detail page documents: no fonts, text, scripts, styles
 * or remote resources.
 *
 * Requires playwright-core (devDependency) and Microsoft Edge (channel msedge).
 * Maintainer tool: its output is not part of the npm `files` list.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const variants = [
  { source: 'docs/assets/preview-collage.html', output: 'docs/preview.svg' },
  { source: 'docs/assets/preview-collage.zh.html', output: 'docs/preview.zh.svg' },
];
const WIDTH = 1280;
const HEIGHT = 600;
const MAX_BYTES = 5 * 1024 * 1024;

function toSvg(png) {
  return [
    '<svg width="640" height="300" viewBox="0 0 640 300" xmlns="http://www.w3.org/2000/svg">',
    `  <image x="0" y="0" width="640" height="300" href="data:image/png;base64,${png.toString('base64')}"/>`,
    '</svg>',
    '',
  ].join('\n');
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    for (const variant of variants) {
      const source = path.join(root, variant.source);
      if (!fs.existsSync(source)) throw new Error(`missing source: ${variant.source}`);
      const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
      try {
        await page.goto(`file:///${source.replace(/\\/g, '/')}`, { waitUntil: 'load', timeout: 30000 });
        await page.waitForTimeout(800);
        const png = await page.screenshot({ type: 'png' });
        const svg = toSvg(png);
        if (Buffer.byteLength(svg) > MAX_BYTES) throw new Error(`${variant.output} exceeds the detail image limit`);
        fs.writeFileSync(path.join(root, variant.output), svg);
        console.log(`ok   ${variant.output}  ${(Buffer.byteLength(svg) / 1024).toFixed(1)} kB`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
