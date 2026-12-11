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

    // E3b — a pasted file becomes an attachment chip (S6).
    const pasteResult = await page.evaluate(() => {
      const editor = document.querySelector('.sd-sidechat-input');
      if (editor === null) return 'no-editor';
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'paste.png', { type: 'image/png' }));
      const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
      const notCancelled = editor.dispatchEvent(event);
      return notCancelled ? 'not-prevented' : 'prevented';
    });
    await page.waitForTimeout(800);
    const paneAfterPaste = await sidePane(page);
    const chipCount = await paneAfterPaste.locator('.sd-sidechat-attachment').count();
    record('E3b pasted image becomes an attachment chip', pasteResult === 'prevented' && chipCount > 0,
      `${pasteResult}, chips=${chipCount}`);
    if (chipCount > 0) {
      await paneAfterPaste.locator('.sd-sidechat-attachment-remove').first().click().catch(() => {});
      await page.waitForTimeout(400);
    }
    await shot(page, 'e3b-paste');

    // E7 — ask is one-way: preview, send, the answer stays in the main session.
    const mainConversation = page.locator('[data-conversation-scroll]').first();
    const forward = page.locator('button[aria-label="回传到主会话"]:visible').first();
    await forward.waitFor({ state: 'visible', timeout: 90000 });
    await forward.click({ timeout: 15000 });
    await page.waitForTimeout(800);
    const dialog = page.locator('[role="dialog"]:visible').first();
    await dialog.getByRole('tab', { name: '提问' }).click();
    await page.waitForTimeout(300);
    const questionBox = dialog.getByLabel('要主会话回答的问题');
    await questionBox.fill('17 加 25 等于多少？只回复数字。');
    await dialog.locator('[data-sd-preview-toggle]').click();
    await dialog.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    const previewText = await dialog.locator('.sd-preview-text').innerText();
    record('E7 ask preview has v2 sections',
      previewText.includes('Answer only the question above') && !previewText.includes('Summary:'),
      previewText.split('\n').slice(0, 3).join(' / '));
    const bubblesBefore = await pane.locator('[data-message-bubble]').count();
    await dialog.locator('input[type="checkbox"]').check();
    await dialog.getByRole('button', { name: '发送' }).click();
    await dialog.locator('.sd-sent').waitFor({ timeout: 15000 });
    const sentText = await dialog.locator('.sd-sent').innerText();
    await dialog.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    const askNotice = pane.locator('[data-sd-handoff-notice]').first();
    await askNotice.waitFor({ timeout: 8000 });
    const askNoticeText = await askNotice.innerText();
    record('E7 ask status stops at sent/queued',
      /已送达|已排队/.test(sentText) && !/已回答/.test(sentText),
      sentText.split('\n').slice(-3).join(' / '));
    record('E7 ask closes and the side chat keeps the answer-in-main notice',
      /回答\/结果在主会话/.test(askNoticeText), askNoticeText.split('\n').slice(0, 3).join(' / '));
    const mainAnswer = await waitForText(mainConversation, '42', 120000);
    record('E7 ask answer appears in the main session', mainAnswer, 'main reply contains 42');
    await page.waitForTimeout(1500);
    const bubblesAfter = await pane.locator('[data-message-bubble]').count();
    record('E7 side chat receives no returned message', bubblesAfter === bubblesBefore,
      `before=${bubblesBefore}, after=${bubblesAfter}`);
    await shot(page, 'e7-ask-one-way');

    // E8 — the preview is the same text the main session received.
    await dialog.getByRole('button', { name: '关闭' }).click().catch(() => {});
    await page.waitForTimeout(500);
    const mainText = await mainConversation.textContent().catch(() => '');
    record('E8 preview text matches the main-session handoff body',
      previewText !== '' && mainText.includes('=== BEGIN SIDE-CHAT CONTEXT')
        && mainText.includes('Answer only the question above'),
      'handoff body present in the main conversation');
    await shot(page, 'e8-preview-match');

    // E9 — an inform card's continue is a two-step preview, then handoff-continue.
    const forward2 = page.locator('button[aria-label="回传到主会话"]:visible').first();
    await forward2.click({ timeout: 15000 });
    await page.waitForTimeout(600);
    const dialog2 = page.locator('[role="dialog"]:visible').first();
    await dialog2.locator('[data-sd-preview-toggle]').click();
    await dialog2.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    const informPreview = await dialog2.locator('.sd-preview-text').innerText();
    record('E9 inform preview is v2', informPreview.includes('Intent: inform') && informPreview.includes('not tool approval'),
      informPreview.split('\n').slice(0, 3).join(' / '));
    await dialog2.locator('input[type="checkbox"]').check();
    await dialog2.getByRole('button', { name: '发送' }).click();
    await page.waitForTimeout(2200);
    const card = mainConversation.locator('[data-sd-handoff-card]').last();
    const cardHint = await card.innerText();
    const cardBox = await card.boundingBox();
    const cardActions = await card.locator('.sd-handoff-actions button').evaluateAll((els) =>
      els.map((el) => { const rect = el.getBoundingClientRect(); return { x: rect.x, y: rect.y }; }));
    const cardLayoutOk = cardBox !== null && cardActions.length >= 3
      && cardActions[0].x < cardActions[1].x && cardActions[1].x < cardActions[2].x
      && cardActions[0].x - cardBox.x < 40;
    await card.locator('button', { hasText: '让主会话处理' }).first().click({ timeout: 30000 });
    await card.locator('.sd-handoff-preview-text').waitFor({ timeout: 30000 });
    const cardPreview = await card.locator('.sd-handoff-preview-text').innerText();
    record('E9 card continue previews before sending',
      cardPreview.includes('Ref: earlier handoff') && cardHint.includes('主会话立即处理这条回传')
        && cardLayoutOk,
      cardPreview.split('\n').slice(0, 3).join(' / '));
    await card.getByRole('button', { name: '确认发送' }).click();
    await page.waitForTimeout(3000);
    const doneCards = await mainConversation.locator('[data-sd-handoff-card]').filter({ hasText: '已交给主会话' }).count();
    record('E9 card continue is delivered', doneCards > 0, `done cards=${doneCards}`);
    const continuePreviewLeft = await card.locator('.sd-handoff-preview-text').count();
    record('E11l card continue preview collapses after send',
      doneCards > 0 && continuePreviewLeft === 0, `preview panels=${continuePreviewLeft}`);
    await shot(page, 'e9-card-continue');

    // E10 — multi-turn selector: exact default turn, select all, insert, send.
    const sideInput2 = pane.locator('.sd-sidechat-input').first();
    await sideInput2.click();
    await page.keyboard.insertText('只回复 SIDE-TWO-OK，不要其他内容。');
    await page.waitForTimeout(400);
    await pane.locator('.sd-sidechat-send').first().click();
    const sideTwo = await waitForText(pane, 'SIDE-TWO-OK', 120000);
    await page.waitForTimeout(3000);
    const forwardButtons = page.locator('button[aria-label="回传到主会话"]:visible');
    await forwardButtons.first().waitFor({ state: 'visible', timeout: 90000 });
    record('E10 second side turn', sideTwo, 'SIDE-TWO-OK');

    const firstForward = forwardButtons.first();
    await firstForward.click({ timeout: 15000 });
    await page.waitForTimeout(600);
    const dialogFirst = page.locator('[role="dialog"]:visible').first();
    await dialogFirst.getByRole('button', { name: '从侧聊选择对话' }).click();
    await dialogFirst.locator('[data-sd-transcript-card]').first().waitFor({ timeout: 30000 });
    const firstSelected = dialogFirst.locator('[data-sd-transcript-card][data-sd-transcript-selected="true"]');
    const firstTurn = await dialogFirst.locator('[data-sd-transcript-turn]').first().getAttribute('data-sd-transcript-turn');
    record('E10 first-turn forward defaults to the first turn',
      (await firstSelected.count()) === 2
        && (await firstSelected.first().getAttribute('data-sd-transcript-turn')) === firstTurn,
      `selected=${await firstSelected.count()}, turn=${firstTurn}`);
    await dialogFirst.getByRole('button', { name: '取消' }).click();
    await page.waitForTimeout(400);

    const secondForward = forwardButtons.last();
    await secondForward.click({ timeout: 15000 });
    await page.waitForTimeout(600);
    const dialogSecond = page.locator('[role="dialog"]:visible').first();
    await dialogSecond.getByRole('button', { name: '从侧聊选择对话' }).click();
    await dialogSecond.locator('[data-sd-transcript-card]').first().waitFor({ timeout: 30000 });
    const secondSelected = dialogSecond.locator('[data-sd-transcript-card][data-sd-transcript-selected="true"]');
    const allTurns = dialogSecond.locator('[data-sd-transcript-turn]');
    const lastTurn = await allTurns.last().getAttribute('data-sd-transcript-turn');
    record('E10 second-turn forward defaults to the second turn',
      (await secondSelected.count()) === 2
        && (await secondSelected.first().getAttribute('data-sd-transcript-turn')) === lastTurn,
      `selected=${await secondSelected.count()}, turn=${lastTurn}`);
    await dialogSecond.getByRole('button', { name: '全选' }).click();
    await dialogSecond.getByRole('button', { name: '插入' }).click();
    await dialogSecond.locator('[data-sd-preview-toggle]').click();
    await dialogSecond.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    const multiPreview = await dialogSecond.locator('.sd-preview-text').innerText();
    record('E10 multi-turn preview contains both turns',
      multiPreview.includes('Turn 1') && multiPreview.includes('Turn 2')
        && multiPreview.includes('SIDE-OK') && multiPreview.includes('SIDE-TWO-OK'),
      multiPreview.split('\n').slice(0, 3).join(' / '));
    const sideCountBeforeSend = await pane.locator('[data-message-bubble]').count();
    await dialogSecond.locator('input[type="checkbox"]').check();
    await dialogSecond.getByRole('button', { name: '发送' }).click();
    await page.waitForTimeout(3000);
    const multiMain = await mainConversation.textContent().catch(() => '');
    record('E10 multi-turn handoff reaches the main session',
      multiMain.includes('Turn 1') && multiMain.includes('Turn 2')
        && multiMain.includes('SIDE-TWO-OK'),
      'main conversation contains both turns');
    const sideCountAfterSend = await pane.locator('[data-message-bubble]').count();
    record('E10 multi-turn handoff does not return to the side chat',
      sideCountAfterSend === sideCountBeforeSend,
      `before=${sideCountBeforeSend}, after=${sideCountAfterSend}`);
    await shot(page, 'e10-multi-turn');

    // E11 — S9 summary / required preview / collapse / auto-close / notice.
    await pane.locator('[data-sd-handoff-notice] .sd-small-button').first().click().catch(() => {});
    const forwardE11 = page.locator('button[aria-label="回传到主会话"]:visible').last();
    await forwardE11.click({ timeout: 15000 });
    await page.waitForTimeout(600);
    const dialogE11 = page.locator('[role="dialog"]:visible').first();
    const selectorToggle = dialogE11.locator('[data-sd-selector-toggle]');
    const previewToggle = dialogE11.locator('[data-sd-preview-toggle]');
    const previewPanel = dialogE11.locator('[data-sd-preview-panel]');
    const handoffRequests = [];
    page.on('request', (request) => {
      if (!request.url().includes('/side-discussion/api/handoff')) return;
      try { handoffRequests.push(request.postDataJSON()); } catch { /* not JSON */ }
    });
    const optionalHint = await dialogE11.locator('.sd-hint').filter({ hasText: '发送前会自动检查' }).count();
    const tabNames = await dialogE11.locator('[role="tab"]').allInnerTexts();
    const tabBox = await dialogE11.locator('[role="tab"]').first().boundingBox();
    const styleOf = (locator) => locator.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        bg: style.backgroundColor,
        border: style.borderTopColor,
        borderWidth: style.borderTopWidth,
      };
    });
    const dialogBg = await dialogE11.evaluate((el) => getComputedStyle(el).backgroundColor);
    const inactiveTabStyle = await styleOf(dialogE11.locator('[role="tab"]').nth(1));
    const activeTabStyle = await styleOf(dialogE11.locator('[role="tab"]').nth(0));
    const selectorStyle = await styleOf(selectorToggle);
    const previewStyle = await styleOf(previewToggle);
    const controlsVisible = [inactiveTabStyle, selectorStyle, previewStyle].every((style) =>
      style.bg !== 'rgba(0, 0, 0, 0)' && style.bg !== dialogBg && parseFloat(style.borderWidth) >= 1);
    record('E11a optional preview tools are visible',
      (await selectorToggle.count()) === 1
        && (await previewToggle.count()) === 1
        && optionalHint === 1
        && (await dialogE11.locator('[data-sd-preview-required]').count()) === 0
        && (await dialogE11.locator('[data-sd-send]').isDisabled()) === true
        && tabNames.join('|') === '仅告知|委托|提问|继续处理'
        && tabBox !== null && tabBox.height >= 34
        && controlsVisible && activeTabStyle.border !== inactiveTabStyle.border,
      'selector + optional preview + visible controls + tabs');
    await previewToggle.click();
    await dialogE11.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    await dialogE11.locator('[data-sd-preview-collapse]').click();
    const collapsed = (await previewPanel.count()) === 0;
    await previewToggle.click();
    await previewPanel.waitFor({ timeout: 10000 });
    record('E11b preview collapses and reopens without losing validity',
      collapsed && (await previewToggle.isEnabled()), 'collapse/reopen ok');
    await dialogE11.locator('[data-sd-context]').fill('E11-STALE-CONTEXT');
    await dialogE11.locator('[data-sd-preview-collapse]').click().catch(() => {});
    await previewToggle.click();
    await dialogE11.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    const stalePreviewOk = await waitForText(dialogE11.locator('.sd-preview-text'), 'E11-STALE-CONTEXT', 20000);
    record('E11c a stale preview is fetched again',
      stalePreviewOk, 'new preview fetched');
    await selectorToggle.click();
    await dialogE11.locator('[data-sd-transcript-panel]').waitFor({ timeout: 30000 });
    await dialogE11.locator('[data-sd-selector-collapse]').click();
    const selectorHidden = (await dialogE11.locator('[data-sd-transcript-panel]').count()) === 0;
    await selectorToggle.click();
    await dialogE11.locator('[data-sd-transcript-panel]').waitFor({ timeout: 10000 });
    record('E11d selector collapses and keeps its cards',
      selectorHidden && (await dialogE11.locator('[data-sd-transcript-card]').count()) >= 2,
      'selector toggle ok');
    await dialogE11.locator('[data-sd-selector-collapse]').click();
    await dialogE11.getByRole('tab', { name: '提问' }).click();
    await dialogE11.locator('[data-sd-question]').fill('E11-QUESTION');
    const askSummary = await dialogE11.locator('[data-sd-summary]').inputValue();
    const askEnvelope = await dialogE11.locator('.sd-envelope').innerText();
    const summaryNote = await dialogE11.locator('.sd-summary-note').innerText();
    record('E11e ask summary has category and question',
      askSummary.startsWith('提问 · ') && askSummary.includes('E11-QUESTION')
        && askEnvelope.includes('将提问') && askEnvelope.includes('E11-QUESTION')
        && summaryNote.includes('摘要只用于卡片显示'), askSummary);
    await dialogE11.getByRole('tab', { name: '委托' }).click();
    await dialogE11.locator('[data-sd-task]').fill('E11-TASK');
    await dialogE11.locator('[data-sd-acceptance]').first().fill('A1');
    await dialogE11.getByRole('button', { name: '添加验收项' }).click();
    await dialogE11.locator('[data-sd-acceptance]').nth(1).fill('A2');
    const delegateSummary = await dialogE11.locator('[data-sd-summary]').inputValue();
    const delegateEnvelope = await dialogE11.locator('.sd-envelope').innerText();
    const acceptanceBox = await dialogE11.locator('[data-sd-acceptance]').first().boundingBox();
    const removeBox = await dialogE11.locator('.sd-acceptance-row .sd-small-button').first().boundingBox();
    const acceptanceHint = await dialogE11.locator('.sd-hint').filter({ hasText: '验收标准 =' }).count();
    const acceptancePlaceholder = await dialogE11.locator('[data-sd-acceptance]').first().getAttribute('placeholder');
    record('E11f delegate summary carries the acceptance count',
      delegateSummary.startsWith('委托 · ') && delegateSummary.includes('（2 条验收）')
        && delegateEnvelope.includes('将执行') && delegateEnvelope.includes('2 条验收')
        && acceptanceBox !== null && removeBox !== null && acceptanceBox.height === removeBox.height
        && acceptanceHint === 1 && /例如/.test(acceptancePlaceholder ?? ''), delegateSummary);
    await dialogE11.getByRole('tab', { name: '仅告知' }).click();
    await selectorToggle.click();
    await dialogE11.locator('[data-sd-transcript-panel]').waitFor({ timeout: 20000 });
    await dialogE11.getByRole('button', { name: '全选' }).click();
    await dialogE11.getByRole('button', { name: '插入' }).click();
    const multiSummary = await dialogE11.locator('[data-sd-summary]').inputValue();
    record('E11g multi-turn summary is not the Turn label',
      !multiSummary.startsWith('告知 · Turn') && multiSummary.includes('SIDE-TWO-OK'), multiSummary);

    await dialogE11.getByRole('tab', { name: '提问' }).click();
    await dialogE11.locator('[data-sd-question]').fill('E11-ASK-SEND');
    await previewToggle.click();
    await dialogE11.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    await dialogE11.locator('.sd-confirm input[type="checkbox"]').check();
    await dialogE11.locator('[data-sd-send]').click();
    await dialogE11.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    const noticeText = async () => {
      const notice = pane.locator('[data-sd-handoff-notice]').first();
      await notice.waitFor({ timeout: 8000 });
      return notice.innerText();
    };
    record('E11h ask closes and leaves a persistent side-chat notice',
      /回答\/结果在主会话/.test(await noticeText()), 'ask closed with notice');
    const reopen = async () => {
      const button = page.locator('button[aria-label="回传到主会话"]:visible').last();
      await button.click({ timeout: 15000 });
      await page.waitForTimeout(500);
      return page.locator('[role="dialog"]:visible').first();
    };
    const dialogDelegate = await reopen();
    await dialogDelegate.getByRole('tab', { name: '委托' }).click();
    await dialogDelegate.locator('[data-sd-task]').fill('E11-DELEGATE-SEND');
    await dialogDelegate.locator('[data-sd-acceptance]').first().fill('A1');
    await dialogDelegate.locator('[data-sd-preview-toggle]').click();
    await dialogDelegate.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    await dialogDelegate.locator('.sd-confirm input[type="checkbox"]').check();
    await dialogDelegate.locator('[data-sd-send]').click();
    await dialogDelegate.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    const delegateCard = mainConversation.locator('[data-sd-handoff-card]')
      .filter({ hasText: 'E11-DELEGATE-SEND' }).last();
    await delegateCard.waitFor({ timeout: 15000 });
    const delegateCardBox = await delegateCard.boundingBox();
    const delegateActions = await delegateCard.locator('.sd-handoff-actions button').evaluateAll((els) =>
      els.map((el) => { const rect = el.getBoundingClientRect(); return { x: rect.x, y: rect.y }; }));
    const delegateLayoutOk = delegateCardBox !== null && delegateActions.length >= 2
      && delegateActions[0].x < delegateActions[1].x
      && delegateActions[0].x - delegateCardBox.x < 40;
    record('E11i delegate closes and leaves a persistent side-chat notice',
      /回答\/结果在主会话/.test(await noticeText()) && delegateLayoutOk, 'delegate closed with notice');

    const dialogFail = await reopen();
    await dialogFail.locator('[data-sd-context]').fill('E11-FAIL-CONTEXT');
    await dialogFail.locator('.sd-confirm input[type="checkbox"]').check();
    handoffRequests.length = 0;
    await page.route('**/side-discussion/api/handoff', (route) => route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, error: { code: 'boom', message: 'boom' } }),
    }));
    await dialogFail.locator('[data-sd-send]').click();
    await page.waitForTimeout(800);
    const failVisible = await dialogFail.isVisible().catch(() => false);
    const failError = await dialogFail.locator('.sd-error').count();
    await page.unroute('**/side-discussion/api/handoff');
    record('E11j a failed send keeps the dialog open', failVisible && failError > 0
      && handoffRequests.length === 1 && handoffRequests[0].dryRun !== true,
    `visible=${failVisible}, errors=${failError}, requests=${handoffRequests.length}`);
    await dialogFail.getByRole('button', { name: '取消' }).click().catch(() => {});
    await page.waitForTimeout(400);

    const dialogManual = await reopen();
    await dialogManual.locator('[data-sd-context]').fill('E11-MANUAL-CLOSE');
    await dialogManual.locator('[data-sd-preview-toggle]').click();
    await dialogManual.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    await dialogManual.locator('.sd-confirm input[type="checkbox"]').check();
    await dialogManual.locator('[data-sd-send]').click();
    await dialogManual.locator('.sd-sent').waitFor({ timeout: 15000 });
    await dialogManual.getByRole('button', { name: '关闭' }).click().catch(() => {});
    await dialogManual.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    record('E11k a manual close wins over the timer',
      !(await page.locator('[role="dialog"]:visible').count()), 'manual close ok');

    const dialogInform = await reopen();
    await dialogInform.locator('[data-sd-context]').fill('E11-INFORM-SEND');
    await dialogInform.locator('[data-sd-preview-toggle]').click();
    await dialogInform.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    await dialogInform.locator('.sd-confirm input[type="checkbox"]').check();
    await dialogInform.locator('[data-sd-send]').click();
    await dialogInform.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    record('E11m inform closes the dialog', !(await page.locator('[role="dialog"]:visible').count()),
      'inform dialog closed');

    const dialogContinue = await reopen();
    await dialogContinue.getByRole('tab', { name: '继续处理' }).click();
    await dialogContinue.locator('[data-sd-main-task]').fill('E11-MAIN-TASK');
    await dialogContinue.locator('[data-sd-preview-toggle]').click();
    await dialogContinue.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    await dialogContinue.locator('.sd-confirm input[type="checkbox"]').check();
    await dialogContinue.locator('[data-sd-send]').click();
    await dialogContinue.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    record('E11n continue closes the dialog', !(await page.locator('[role="dialog"]:visible').count()),
      'continue dialog closed');

    const dialogQueued = await reopen();
    await dialogQueued.locator('[data-sd-context]').fill('E11-QUEUED-CONTEXT');
    await dialogQueued.locator('[data-sd-preview-toggle]').click();
    await dialogQueued.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    await dialogQueued.locator('.sd-confirm input[type="checkbox"]').check();
    await dialogQueued.locator('[data-sd-send]').click();
    await dialogQueued.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    const queuedNotice = await noticeText();
    record('E11o the side-chat notice reports delivered or queued',
      /已送达|已排队/.test(queuedNotice), queuedNotice.split('\n')[0]);

    const dialogP = await reopen();
    await dialogP.locator('[data-sd-context]').fill('E11-P-SEND');
    await dialogP.locator('.sd-confirm input[type="checkbox"]').check();
    handoffRequests.length = 0;
    await dialogP.locator('[data-sd-send]').click();
    await dialogP.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    const pSent = handoffRequests.filter((request) => request.dryRun !== true);
    record('E11p an un-previewed send delivers exactly once',
      pSent.length === 1 && handoffRequests.length === 1
        && pSent[0].payload?.context?.includes('E11-P-SEND'),
      `requests=${handoffRequests.length}, sent=${pSent.length}`);
    await waitForText(mainConversation, 'E11-P-SEND', 20000);

    const dialogQ = await reopen();
    await dialogQ.locator('[data-sd-context]').fill('E11-Q-PREVIEW');
    await dialogQ.locator('[data-sd-preview-toggle]').click();
    await dialogQ.locator('.sd-preview-text').waitFor({ timeout: 20000 });
    handoffRequests.length = 0;
    await dialogQ.locator('[data-sd-context]').fill('E11-Q-NEW');
    await dialogQ.locator('.sd-confirm input[type="checkbox"]').check();
    await dialogQ.locator('[data-sd-send]').click();
    await dialogQ.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    const qSent = handoffRequests.filter((request) => request.dryRun !== true);
    record('E11q a stale preview still sends the current fields',
      qSent.length === 1 && handoffRequests.length === 1
        && qSent[0].payload?.context?.includes('E11-Q-NEW'),
      `requests=${handoffRequests.length}, sent=${qSent.length}`);
    await waitForText(mainConversation, 'E11-Q-NEW', 20000);

    const dialogR = await reopen();
    await dialogR.locator('[data-sd-context]').fill('E11-R-HOST');
    await dialogR.locator('.sd-confirm input[type="checkbox"]').check();
    handoffRequests.length = 0;
    await page.route('**/side-discussion/api/handoff', (route) => route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, error: { code: 'bad-request', message: 'bad request' } }),
    }));
    await dialogR.locator('[data-sd-send]').click();
    await page.waitForTimeout(1000);
    const rVisible = await dialogR.isVisible().catch(() => false);
    const rText = await dialogR.innerText().catch(() => '');
    await page.unroute('**/side-discussion/api/handoff');
    record('E11r an old Host keeps the dialog open with hostOutdated',
      rVisible && /版本不匹配|hostOutdated/.test(rText) && handoffRequests.length === 1,
      `visible=${rVisible}, requests=${handoffRequests.length}`);
    await dialogR.getByRole('button', { name: '取消' }).click().catch(() => {});
    await page.waitForTimeout(400);

    const dialogS = await reopen();
    await dialogS.locator('[data-sd-context]').fill('E11-S-DOUBLE');
    await dialogS.locator('.sd-confirm input[type="checkbox"]').check();
    handoffRequests.length = 0;
    await dialogS.locator('[data-sd-send]').click({ clickCount: 2, timeout: 8000 }).catch(() => {});
    await dialogS.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    const sSent = handoffRequests.filter((request) => request.dryRun !== true);
    record('E11s a double click sends exactly one delivery',
      sSent.length === 1 && handoffRequests.length === 1,
      `requests=${handoffRequests.length}, sent=${sSent.length}`);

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
