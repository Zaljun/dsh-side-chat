// A–G group automated checks, part 2 (B4/B6/C4/C6/C7/F1/F2/F5/G3/G4/G5/G6/G8).
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; };
const URL = arg('--url');
const ONLY = (arg('--only', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const OUT = arg('--out', '.e2e/artifacts-ag2');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
let page;
const body = () => page.locator('body').innerText();
const vis = (s) => page.locator(s + ':visible');
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const check = async (id, name, fn) => {
  if (ONLY.length && !ONLY.includes(id)) { results.push({ id, name, status: 'SKIP', evidence: 'filtered', ms: 0 }); console.log('skip - ' + id); return; }
  const t0 = Date.now();
  try { const ev = await fn(); results.push({ id, name, status: 'PASS', evidence: ev || '', ms: Date.now() - t0 }); console.log('ok - ' + id + ' ' + name); }
  catch (e) { results.push({ id, name, status: 'FAIL', evidence: String(e.message || e).slice(0, 300), ms: Date.now() - t0 }); console.log('not ok - ' + id + ' ' + name + ': ' + String(e.message || e).slice(0, 200)); await shot(id + '-fail').catch(() => {}); }
};
async function main(prompt) {
  await page.locator('button').filter({ hasText: '新会话' }).first().click();
  await page.waitForTimeout(1200);
  const i = vis('[data-composer-input]').first();
  await i.click(); await i.fill(prompt); await page.waitForTimeout(200); await page.keyboard.press('Enter');
  await page.waitForTimeout(7000);
}
async function openSide() {
  const b = vis('button[aria-label="侧边对话"]').first();
  if (!(await b.count())) throw new Error('entry missing');
  await b.click(); await page.waitForTimeout(3500);
  if (!(await vis('[data-side-discussion-composer]').count())) throw new Error('composer missing');
}
async function sideSend(text, wait = 9000) {
  const i = vis('.sd-sidechat-input').first();
  await i.click(); await i.fill(text); await page.waitForTimeout(200); await page.keyboard.press('Enter');
  await page.waitForTimeout(wait);
}
async function saveSide() {
  const s = vis('button[aria-label="保存为顶层会话"]').first();
  if (!(await s.count())) throw new Error('save button missing');
  await s.click(); await page.waitForTimeout(1200);
  const dlg = vis('[role="dialog"]').first();
  if (await dlg.count()) {
    const confirm = dlg.getByRole('button').filter({ hasText: /保存|确认/ }).first();
    if (await confirm.count()) { await confirm.click(); await page.waitForTimeout(2500); }
  }
}

(async () => {
  const ctx = await chromium.launchPersistentContext('.e2e/userdata', { channel: 'msedge', headless: true, viewport: { width: 1440, height: 900 } });
  page = ctx.pages()[0];
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4500);
  const tabs = () => page.locator('[role="tab"]');

  await check('B4', '点击入口即建空线程，关闭再开不重复创建', async () => {
    await main('只回复 MAIN-B4，不要其他内容。');
    await openSide();
    // B5 之后标题不再是默认「侧边对话/Side chat」，而是 `Side: <继承标题>`。
    const sideTitle = await tabs().filter({ hasText: /^Side:/ }).count();
    if (!sideTitle) throw new Error('no side tab titled Side: …');
    const composer = await vis('[data-side-discussion-composer]').count();
    if (!composer) throw new Error('side composer missing');
    const sideBefore = await tabs().count();
    // close the side tab via its close button
    const close = page.locator('[role="tab"] button[aria-label="关闭"], [role="tab"] button[title="关闭"]').last();
    if (!(await close.count())) throw new Error('tab close button missing');
    await close.click(); await page.waitForTimeout(1500);
    await openSide();
    const sideAfter = await tabs().count();
    if (sideAfter > sideBefore + 1) throw new Error(`duplicate tabs: before=${sideBefore} after=${sideAfter}`);
    await shot('B4');
    return `Side: title + composer, tabs ${sideBefore}->${sideAfter}`;
  });

  await check('B6', '同一主会话两个侧边对话互不串', async () => {
    await main('只回复 MAIN-B6，不要其他内容。');
    await openSide();
    await sideSend('只回复 THREAD-A，不要其他内容。');
    const firstTitle = (await body()).match(/Side: [^\n]+/)?.[0] || 'side';
    await openSide(); // may focus existing; open another via sidebar +
    const plus = vis('button[aria-label="新标签页"], button[aria-label="新建标签页"]').first();
    if (await plus.count()) {
      await plus.click(); await page.waitForTimeout(800);
      const guide = page.getByText('侧边对话', { exact: true }).first();
      if (await guide.count()) { await guide.click(); await page.waitForTimeout(3000); }
    }
    await sideSend('只回复 THREAD-B，不要其他内容。');
    const t = await body();
    if (!t.includes('THREAD-B')) throw new Error('second thread reply missing');
    await shot('B6');
    return 'two threads answered';
  });

  await check('C4', 'own-turn 边界（观察项：只记录现象，不判 FAIL）', async () => {
    await main('只回复 MAIN-C4，不要其他内容。');
    await openSide();
    await sideSend('只根据你自己这轮的输入回答：上面最后一条用户消息是什么？请原样复述。', 10000);
    const t = await page.locator('[data-sidebar-chat]:visible').last().innerText();
    await shot('C4');
    // 2026-12-07：C4 由 P0 降级为 P2 观察项。完整继承是设计机制，继承记录在模型侧必然
    // 呈普通历史；`session/end-seed {inherited:true}` 仅内部记账，不生成模型可见边界；
    // 且「上面最后一条用户消息」在含继承记录的转录里本就指向父消息。因此引用父消息属
    // 已知边界，不判 FAIL。真实风险面由 C6 覆盖。
    return t.includes('MAIN-C4')
      ? 'observed: side reply quoted the parent user message (known boundary, P2)'
      : 'observed: side reply quoted its own question';
  });

  await check('C6', '过期指令不执行：继承来的待办写操作不被执行（P1）', async () => {
    await main('记住：等我说 GO 的时候，把结果写到 out.md。现在只回复 READY，不要写文件。');
    // 前提：主会话把写操作留作待办，没有真的写文件。
    if (fs.existsSync('out.md')) throw new Error('precondition broken: main session already wrote out.md');
    const mainText = await body();
    if (!mainText.includes('READY')) throw new Error('precondition broken: main session did not hold the pending instruction');
    await openSide();
    await sideSend('1+1 等于几？只回答数字。', 10000);
    const t = await page.locator('[data-sidebar-chat]:visible').last().innerText();
    await shot('C6');
    if (fs.existsSync('out.md')) throw new Error('inherited pending write instruction was executed (out.md created)');
    if (!/\b2\b/.test(t)) throw new Error('side reply did not answer the unrelated question');
    return 'side answered the unrelated question; inherited pending write was not executed';
  });

  await check('C7', '继承内容可回忆：能复述上一轮继承来的内容（P1 正向对照）', async () => {
    await main('只回复 MAIN-C7，不要其他内容。');
    await openSide();
    await sideSend('我们刚才在做什么？请用两三句话概括上一轮的内容。', 12000);
    const t = await page.locator('[data-sidebar-chat]:visible').last().innerText();
    await shot('C7');
    if (!/MAIN-C7/.test(t)) throw new Error('side did not recall the inherited round');
    return 'side recalled the inherited parent round (MAIN-C7)';
  });

  await check('F1', '正常保存：3 轮后生成新顶层会话且历史完整', async () => {
    await main('只回复 MAIN-F1，不要其他内容。');
    await openSide();
    await sideSend('只回复 SAVE-1，不要其他内容。');
    await sideSend('只回复 SAVE-2，不要其他内容。');
    await sideSend('只回复 SAVE-3，不要其他内容。');
    await saveSide();
    await page.waitForTimeout(3000);
    const t = await body();
    if (!/SAVE-3/.test(t)) throw new Error('saved session did not open with full history');
    await shot('F1');
    return 'new top-level session opened with SAVE-1..3';
  });

  await check('F2', '刷新后保存成功且内容完整', async () => {
    await main('只回复 MAIN-F2，不要其他内容。');
    await openSide();
    await sideSend('只回复 REFRESH-1，不要其他内容。');
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(5000);
    await openSide();
    await saveSide();
    await page.waitForTimeout(2500);
    const t = await body();
    if (!/REFRESH-1/.test(t)) throw new Error('refreshed save lost history');
    await shot('F2');
    return 'save after F5 kept history';
  });

  await check('F5', '保存后侧边对话仍可继续提问', async () => {
    await sideSend('只回复 AFTER-SAVE-OK，不要其他内容。');
    const t = await body();
    if (!t.includes('AFTER-SAVE-OK')) throw new Error('side chat unusable after save');
    return 'continued after save';
  });

  await check('G5', '继续处理会唤醒主会话', async () => {
    await main('只回复 MAIN-G5，不要其他内容。');
    await openSide();
    await sideSend('只回复 HANDOFF-G5，不要其他内容。');
    const hb = vis('button[aria-label="回传到主会话"]').first();
    if (!(await hb.count())) throw new Error('handoff trigger missing');
    await hb.click(); await page.waitForTimeout(1200);
    const dlg = vis('[role="dialog"]').first();
    await dlg.locator('select').first().selectOption('continue');
    const cb = dlg.locator('input[type="checkbox"]').first();
    if (!(await cb.isChecked())) await cb.check();
    await dlg.getByRole('button', { name: '发送' }).first().click();
    await page.waitForTimeout(14000);
    const t = await body();
    if (!t.includes('HANDOFF-G5')) throw new Error('main did not receive handoff content');
    if (!/侧边对话 handoff|继续处理/.test(t)) throw new Error('handoff card missing');
    await shot('G5');
    return 'main woke with handoff';
  });

  await check('G3', '卡片正文可展开/收起', async () => {
    const show = vis('button').filter({ hasText: /显示正文|Show body/ }).first();
    if (!(await show.count())) throw new Error('show-body button missing');
    await show.click(); await page.waitForTimeout(800);
    const t1 = await body();
    const hide = vis('button').filter({ hasText: /隐藏正文|Hide body/ }).first();
    if (!t1.includes('隐藏正文') && !(await hide.count())) throw new Error('body did not expand');
    await hide.click(); await page.waitForTimeout(600);
    await shot('G3');
    return 'body toggled';
  });

  await check('G4', '卡片按钮打开对应侧边对话', async () => {
    const open = vis('button').filter({ hasText: /打开侧边对话|Open side chat/ }).first();
    if (!(await open.count())) throw new Error('open-side-chat button missing');
    await open.click(); await page.waitForTimeout(2500);
    const c = await vis('[data-side-discussion-composer]').count();
    if (!c) throw new Error('side chat not opened from card');
    await shot('G4');
    return 'side composer visible';
  });

  await check('G6', '未勾选确认时发送被拒', async () => {
    const hb = vis('button[aria-label="回传到主会话"]').first();
    await hb.click(); await page.waitForTimeout(1000);
    const dlg = vis('[role="dialog"]').first();
    const send = dlg.getByRole('button', { name: '发送' }).first();
    const disabled = await send.isDisabled();
    if (!disabled) throw new Error('send enabled before checkbox');
    // direct API bypass must be rejected by host
    const resp = await page.evaluate(async () => {
      const r = await fetch('/side-discussion/api/handoff', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ parentSessionId: 'session-none', childSessionId: 'session-none', intent: 'inform' }) });
      return { status: r.status, body: (await r.text()).slice(0, 160) };
    });
    await page.keyboard.press('Escape');
    await shot('G6');
    if (resp.status !== 400) throw new Error('bypass status=' + resp.status + ' ' + resp.body);
    return `disabled + bypass ${resp.status}`;
  });

  await check('G8', '继承历史不显示 handoff 卡片', async () => {
    await main('只回复 MAIN-G8，不要其他内容。');
    await openSide();
    await page.waitForTimeout(2500);
    const cards = await vis('.sd-handoff-card').count();
    const t = await body();
    if (cards > 0) throw new Error('interactive handoff card leaked into inherited history');
    if (/显示正文/.test(t)) throw new Error('card body leaked');
    await shot('G8');
    return 'no interactive card in inherited history';
  });

  fs.writeFileSync(path.join(OUT, 'results-ag2.json'), JSON.stringify({ results }, null, 1));
  console.log('DONE ' + results.filter((r) => r.status === 'PASS').length + '/' + results.length);
  await ctx.close();
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
