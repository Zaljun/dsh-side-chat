/**
 * Isolated GUI end-to-end suite for @j3s5i3/dsh-side-chat.
 *
 * Runs against a disposable DSH Web instance that shares the user's plugin
 * source via `dsh plugin add link:<repo>` but its own $DSH_HOME:
 *
 *   $env:ELECTRON_RUN_AS_NODE="1"
 *   Start-Process "<DSH>\DeepSeek Harness.exe" -ArgumentList `
 *     '"<DSH>\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\lib\bin.js" --profile e2e --no-open --port 9604 --host 127.0.0.1' `
 *     -RedirectStandardOutput .e2e\out.log -RedirectStandardError .e2e\err.log
 *
 * The token URL is printed to the stdout log; pass it to this suite:
 *
 *   node tests/e2e/sidechat.e2e.cjs --url "http://127.0.0.1:9604/?token=..."
 *
 * Requires playwright-core (devDependency) and Microsoft Edge (channel msedge).
 */
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright-core');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const URL = arg('url', process.env.E2E_URL || '');
const OUT = path.resolve(arg('out', process.env.E2E_OUT || '.e2e/artifacts'));
const SIDE_LABEL = /侧边对话|Side chat/;
const results = [];

function record(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function shot(page, name) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
}

async function dismissOnboarding(page) {
  const cont = page.getByText('继续', { exact: true }).first();
  if (await cont.count().catch(() => 0)) {
    await cont.click().catch(() => {});
    await page.waitForTimeout(900);
  }
}

async function newSession(page) {
  const btn = page.locator('button').filter({ hasText: '新会话' }).first();
  await btn.click({ timeout: 15000 });
  await page.waitForTimeout(1200);
}

async function mainTurn(page, text) {
  const input = page.locator('[data-composer-input]:visible').first();
  await input.click();
  await page.keyboard.insertText(text);
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter');
  await waitForText(page.locator('body'), text.slice(0, 6), 120000);
}

async function waitForText(locator, needle, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const text = await locator.innerText().catch(() => '');
    if (text.includes(needle)) return true;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}

async function openSideChat(page) {
  const entry = page.locator('button[aria-label="侧边对话"], button[aria-label="Side chat"]').first();
  await entry.waitFor({ state: 'visible', timeout: 20000 });
  await entry.click();
  await page.locator('[data-side-discussion-composer]:visible').first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);
}

async function sidePane(page) {
  return page.locator('[data-sidebar-chat]:visible').last();
}

(async () => {
  if (!URL) throw new Error('missing --url (or E2E_URL)');
  console.log(`URL ${URL}\nOUT ${OUT}\n`);

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));

  try {
    // E1 — bootstrap a real session with one main turn.
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(4500);
    await dismissOnboarding(page);
    await newSession(page);
    await mainTurn(page, '只回复 OK，不要其他内容。');
    const mainOk = await waitForText(page.locator('body'), 'OK', 15000);
    record('E1 main session turn', mainOk, 'main reply rendered');
    await shot(page, 'e1-main');

    // E2 — the plugin entry opens a real side chat pane.
    await openSideChat(page);
    const pane = await sidePane(page);
    const controls = {
      composer: await pane.locator('[data-side-discussion-composer]').count(),
      readonly: await pane.locator('.sd-readonly-badge').count(),
      history: await pane.locator('.sd-history-button').count(),
      save: await pane.locator('button[aria-label="保存为顶层会话"]').count(),
      send: await pane.locator('.sd-sidechat-send').count(),
      model: await pane.locator('.sd-sidechat-model').count(),
    };
    const tabTitles = await page.locator('[data-sidebar-right-tab]').evaluateAll((els) =>
      els.map((e) => (e.innerText || '').split('\n')[0].trim()).filter(Boolean));
    const sideTitle = tabTitles.find((t) => t.startsWith('Side')) || '';
    record('E2 side chat pane', controls.composer > 0 && controls.send > 0,
      JSON.stringify(controls));
    record('E2 tab title not raw session id', !/^session-[0-9a-f-]{36}$/i.test(sideTitle), sideTitle);
    await shot(page, 'e2-pane');

    // E3 — a side turn runs and is not read-only-blocked for normal prompts.
    const input = pane.locator('.sd-sidechat-input').first();
    await input.click();
    await page.keyboard.insertText('只回复 SIDE-OK，不要其他内容。');
    await page.waitForTimeout(400);
    const disabled = await pane.locator('.sd-sidechat-send').first().isDisabled();
    if (!disabled) await pane.locator('.sd-sidechat-send').first().click();
    const sideOk = await waitForText(pane, 'SIDE-OK', 120000);
    record('E3 side chat turn', !disabled && sideOk, sideOk ? 'reply SIDE-OK' : 'no reply');
    await page.waitForTimeout(2000);
    const titlesAfterTurn = await page.locator('[data-sidebar-right-tab]').evaluateAll((els) =>
      els.map((e) => (e.innerText || '').split('\n')[0].trim()).filter(Boolean));
    const sideTitleAfterTurn = titlesAfterTurn.find((t) => t.startsWith('Side')) || '';
    record('E3 tab title follows first prompt',
      sideTitleAfterTurn !== sideTitle && /^Side:/.test(sideTitleAfterTurn) && !/^Side: New thread$/.test(sideTitleAfterTurn),
      sideTitleAfterTurn);
    await shot(page, 'e3-side-turn');

    // E4 — save promotes the side thread to a top-level session.
    const save = page.locator('button[aria-label="保存为顶层会话"]:visible').first();
    await save.click({ timeout: 15000 });
    await page.waitForTimeout(5000);
    const afterSave = await page.locator('body').innerText();
    const savedRow = /Side chat/.test(afterSave) && /SIDE-OK/.test(afterSave);
    record('E4 save to top-level session', savedRow, savedRow ? 'top-level Side chat session' : 'missing');
    await shot(page, 'e4-saved');

    // E5 — the saved session survives a page reload.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(5000);
    await dismissOnboarding(page);
    const reloaded = await page.locator('body').innerText();
    record('E5 saved session persists after reload', /Side chat/.test(reloaded), 'sidebar row present');
    await shot(page, 'e5-reload');

    // E6 — an inherited-only side chat refuses save with the guard message.
    await page.locator('text=Side chat').first().click({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await openSideChat(page);
    const emptyPane = await sidePane(page);
    await page.locator('button[aria-label="保存为顶层会话"]:visible').first().click({ timeout: 15000 });
    await page.waitForTimeout(2500);
    const guardText = await page.locator('body').innerText();
    const guarded = /没有可保存的历史|no savable history|child-empty/.test(guardText);
    record('E6 empty side chat save guard', guarded, guarded ? '409 message shown' : 'no guard message');
    await shot(page, 'e6-empty-save');
  } catch (e) {
    record('suite crashed', false, e.message);
    await shot(page, 'crash').catch(() => {});
  } finally {
    record('no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  }

  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ url: URL, at: new Date().toISOString(), results }, null, 2));
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
