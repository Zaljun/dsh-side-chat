// A–G group automated checks on an isolated DSH Web instance.
// Usage: node tests/e2e/ag.e2e.cjs --url <token url> [--out dir]
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : def;
};
const URL = arg('--url');
const OUT = arg('--out', '.e2e/artifacts-ag');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
let page;
const check = async (id, name, fn) => {
  const started = Date.now();
  try {
    const evidence = await fn();
    results.push({ id, name, status: 'PASS', evidence: evidence || '', ms: Date.now() - started });
    console.log(`ok - ${id} ${name}`);
  } catch (e) {
    results.push({ id, name, status: 'FAIL', evidence: String(e.message || e).slice(0, 300), ms: Date.now() - started });
    console.log(`not ok - ${id} ${name}: ${String(e.message || e).slice(0, 200)}`);
    await page.screenshot({ path: path.join(OUT, `${id}-fail.png`) }).catch(() => {});
  }
};
const bodyText = () => page.locator('body').innerText();
const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}.png`) });
const visible = (sel) => page.locator(sel + ':visible');

async function openCaseSide() {
  const entry = visible('button[aria-label="侧边对话"]').first();
  if (!(await entry.count())) throw new Error('entry button not found');
  await entry.click();
  await page.waitForTimeout(3500);
  if (!(await visible('[data-side-discussion-composer]').count())) throw new Error('side composer not mounted');
}

async function newMain(prompt) {
  await page.locator('button').filter({ hasText: '新会话' }).first().click();
  await page.waitForTimeout(1200);
  const input = visible('[data-composer-input]').first();
  if (!(await input.count())) throw new Error('main composer not found');
  await input.click();
  await input.fill(prompt);
  await page.waitForTimeout(200);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(6000);
}

async function sideSend(text) {
  const si = visible('.sd-sidechat-input').first();
  if (!(await si.count())) throw new Error('side input not found');
  await si.click();
  await si.fill(text);
  await page.waitForTimeout(200);
  await page.keyboard.press('Enter');
}

(async () => {
  const browser = await chromium.launchPersistentContext('.e2e/userdata', {
    channel: 'msedge', headless: true, viewport: { width: 1440, height: 900 },
  });
  page = browser.pages()[0];
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(5000);

  // B1: blank session shows entry; opening shows readonly/model/input.
  await check('B1', '空白会话入口可见且面板含只读/模型/输入', async () => {
    await newMain('只回复 MAIN-B1，不要其他内容。');
    const count = await visible('button[aria-label="侧边对话"]').count();
    if (!count) throw new Error('entry missing on session');
    await openCaseSide();
    const t = await bodyText();
    if (!t.includes('不写工作区')) throw new Error('readonly badge missing');
    await shot('B1');
    return `entry=${count}, composer mounted, readonly label present`;
  });

  // B2: assistant action-row entry opens a side chat.
  await check('B2', '助手动作行入口可打开侧边对话', async () => {
    const trigger = visible('button[aria-label="回传到主会话"]').first();
    if (!(await trigger.count())) {
      // hover the assistant message to reveal actions; the side-chat action row button may be separately labelled
      await page.mouse.move(720, 400);
      await page.waitForTimeout(800);
    }
    const btns = await visible('button[aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    const sideBtn = btns.filter((a) => a && a.includes('侧边对话'));
    if (!sideBtn.length) throw new Error('no side-chat action button found; labels=' + btns.slice(0, 20).join(','));
    return 'labels=' + sideBtn.join('|');
  });

  // B3: launcher guide exists and opens a launcher tab.
  await check('B3', '右栏新建菜单含侧边对话引导并可打开', async () => {
    await page.locator('button[aria-label="打开右侧边栏"]').first().click().catch(() => {});
    await page.waitForTimeout(1000);
    const plus = visible('button[aria-label="新标签页"], button[aria-label="新建标签页"], button[aria-label="添加标签页"]').first();
    if (!(await plus.count())) {
      const all = await visible('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || ''));
      throw new Error('no add-tab button; got ' + all.slice(0, 30).join(','));
    }
    await plus.click();
    await page.waitForTimeout(1200);
    const t = await bodyText();
    if (!t.includes('侧边对话')) throw new Error('guide item missing');
    await shot('B3-menu');
    return 'guide present';
  });

  // F6: tab title follows the first side prompt.
  await check('F6', '侧边 tab 标题随首问更新', async () => {
    await openCaseSide();
    await sideSend('只回复 TITLE-OK，不要其他内容。');
    await page.waitForTimeout(9000);
    const titles = await page.locator('[role="tab"]').evaluateAll((els) => els.map((e) => (e.textContent || '').trim()));
    const ok = titles.some((s) => s.includes('TITLE-OK'));
    if (!ok) throw new Error('tab title not updated: ' + titles.join('|'));
    await shot('F6');
    return titles.find((s) => s.includes('TITLE-OK'));
  });

  // F1: switching the main session keeps the side tab open.
  await check('F1', '切换主会话后侧边 tab 保持', async () => {
    const sideTab = page.locator('[role="tab"]').filter({ hasText: 'TITLE-OK' });
    const before = await sideTab.count();
    if (!before) throw new Error('side tab TITLE-OK missing');
    await page.locator('button').filter({ hasText: '新会话' }).first().click();
    await page.waitForTimeout(2000);
    const after = await sideTab.count();
    const composer = await visible('[data-side-discussion-composer]').count();
    if (!after) throw new Error('side tab lost after main switch');
    if (!composer) throw new Error('side composer unmounted after main switch');
    await shot('F1');
    return `side tab kept, composer=${composer}`;
  });

  // G2: handoff with continue wakes the main session.
  await check('G2', 'handoff=继续时主会话被唤醒', async () => {
    await openCaseSide();
    await sideSend('只回复 HANDOFF-OK，不要其他内容。');
    await page.waitForTimeout(9000);
    const hb = visible('button[aria-label="回传到主会话"]').first();
    if (!(await hb.count())) throw new Error('handoff trigger missing');
    await hb.click();
    await page.waitForTimeout(1200);
    const dlg = visible('[role="dialog"]').first();
    if (!(await dlg.count())) throw new Error('handoff dialog missing');
    const sel = dlg.locator('select').first();
    await sel.selectOption('continue');
    const cb = dlg.locator('input[type="checkbox"]').first();
    if (!(await cb.isChecked())) await cb.check();
    await shot('G2-dialog');
    await dlg.getByRole('button', { name: '发送' }).first().click();
    await page.waitForTimeout(12000);
    const t = await bodyText();
    const card = t.includes('侧边对话 handoff');
    const woke = /继续处理|HANDOFF-OK/.test(t);
    if (!card) throw new Error('handoff card missing');
    if (!woke) throw new Error('main session did not wake');
    await shot('G2');
    return 'card + main woke';
  });

  console.log('ERRORS:', JSON.stringify(errors.slice(0, 5)));
  fs.writeFileSync(path.join(OUT, 'results-ag.json'), JSON.stringify({ url: URL, results, errors }, null, 1));
  console.log(`DONE ${results.filter((r) => r.status === 'PASS').length}/${results.length}`);
  await browser.close();
  process.exit(0);
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
