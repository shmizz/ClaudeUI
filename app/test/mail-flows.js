// Drives the 0.3 mail features against the mock API: node test/mail-flows.js <outdir>
const { chromium } = require('playwright');
const path = require('path');
const assert = (c, m) => { if (!c) { console.log('FAIL:', m); process.exitCode = 1; } else console.log('ok:', m); };
(async () => {
  const out = process.argv[2] || '/tmp';
  const b = await chromium.launch();
  const errors = [];
  const open = async (screen, init = '') => {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    p.on('pageerror', (e) => errors.push(screen + ': ' + e.message));
    p.on('dialog', (d) => { errors.push('dialog fired: ' + d.message()); d.dismiss(); });
    await p.addInitScript(`window.__screen=${JSON.stringify(screen)};window.__mapsKey="";${init}`);
    await p.addInitScript({ path: path.join(__dirname, 'mock-desk.js') });
    await p.goto('file://' + path.join(__dirname, '..', 'renderer', 'index.html'));
    await p.waitForTimeout(700);
    return p;
  };
  const calls = (p, n) => p.evaluate((n) => window.__calls.filter((c) => c[0] === n).map((c) => c[1]), n);

  // 1. Compose with rich text + signature, undo send.
  let p = await open('mail');
  assert(await p.evaluate(() => window.__badge) === 3, 'badge counts unread across both accounts (3)');
  await p.keyboard.press('c');
  await p.waitForTimeout(200);
  assert(await p.locator('#c-editor').count() === 1, 'C opens the editor');
  assert((await p.locator('#c-editor').innerHTML()).includes('<b>Buh</b>'), 'signature added');
  await p.fill('#c-to', 'sam@example.com');
  await p.fill('#c-subj', 'Hello');
  await p.click('#c-editor');
  await p.keyboard.press('Control+Home');
  await p.click('.fbtn[title^="Bold"]');
  await p.keyboard.type('Bold words');
  await p.waitForTimeout(150);
  // typing survived a re-render
  await p.evaluate(() => window.dispatchEvent(new Event('resize')));
  await p.fill('#c-to', 'sam@example.com, lee@example.com');
  await p.waitForTimeout(150);
  const html = await p.locator('#c-editor').innerHTML();
  assert(/<b>Bold words<\/b>/.test(html), 'bold text in editor: ' + html.slice(0, 60));
  await p.screenshot({ path: path.join(out, 'compose-rich.png') });
  await p.click('.gbtn.round:has-text("Send")');
  await p.waitForTimeout(300);
  const q = await calls(p, 'queue');
  assert(q.length === 1 && q[0].mail.html.includes('<b>Bold words</b>') && q[0].mail.body.startsWith('Bold words'), 'send goes to undo queue with html + text body');
  assert(q[0].at - Date.now() > 5000, 'undo delay about 10 s');
  await p.screenshot({ path: path.join(out, 'undo-toast.png') });
  await p.click('.toast button:has-text("Undo")');
  await p.waitForTimeout(300);
  assert(await p.locator('#c-editor').count() === 1, 'undo puts the email back in Write');

  // 2. Link: refuse javascript:
  await p.click('#c-editor');
  await p.click('.fbtn[title="Add link"]');
  await p.waitForTimeout(100);
  await p.fill('#link-url', 'javascript:alert(1)');
  await p.press('#link-url', 'Enter');
  await p.waitForTimeout(150);
  assert(!(await p.locator('#c-editor').innerHTML()).includes('javascript:'), 'javascript: link refused');

  // 3. Send later
  await p.click('button:has-text("Send later")');
  await p.waitForTimeout(100);
  await p.click('.later button:has-text("Tomorrow morning")');
  await p.waitForTimeout(300);
  const q2 = await calls(p, 'queue');
  assert(q2.length === 2 && q2[1].scheduled === true && new Date(q2[1].at).getHours() === 8, 'scheduled for 8 AM');
  await p.selectOption('select[aria-label="More folders and labels"]', '__queue');
  await p.waitForTimeout(300);
  assert(await p.locator('text=Send: Hello').count() >= 1, 'scheduled list shows the email');
  await p.screenshot({ path: path.join(out, 'scheduled.png') });

  // 4. Thread: keyboard + snooze
  await p.click('.mode:has-text("Inbox")');
  await p.waitForTimeout(400);
  await p.keyboard.press('j');
  await p.waitForTimeout(500);
  assert(await p.locator('.mailcard').count() === 1, 'J opens a conversation');
  const snoozeOpts = await p.locator('select[aria-label="Snooze"] option').count();
  await p.selectOption('select[aria-label="Snooze"]', { index: snoozeOpts - 1 });
  await p.waitForTimeout(300);
  const sn = await calls(p, 'snooze');
  assert(sn.length === 1 && new Date(sn[0].at).getDay() === 1, 'snooze next week = Monday');
  await p.keyboard.press('j');
  await p.waitForTimeout(400);
  assert(await p.locator('.codechip').count() === 0, 'no code chip on a normal email');
  assert(await p.locator('.imgbar').count() === 1, 'remote images hidden with a Show images bar');
  await p.click('.imgbar button:has-text("Show images")');
  await p.waitForTimeout(200);
  assert(await p.locator('.imgbar').count() === 0, 'Show images removes the bar');
  await p.click('.msgrow >> nth=0');
  await p.waitForTimeout(200);
  assert(await p.locator('.codechip b').innerText() === '482913', 'verification code found');
  await p.click('.codechip');
  await p.waitForTimeout(200);
  assert((await calls(p, 'clip'))[0] === '482913', 'code copied');
  await p.screenshot({ path: path.join(out, 'code-chip.png') });
  await p.click('.msgrow >> nth=2');
  await p.waitForTimeout(200);
  await p.keyboard.press('r');
  await p.waitForTimeout(300);
  assert((await p.locator('#c-subj').inputValue()).startsWith('Re:'), 'R starts a reply');
  assert((await p.locator('#c-editor').innerHTML()).includes('<blockquote>'), 'reply quotes the message');
  await p.screenshot({ path: path.join(out, 'reply.png') });
  await p.close();

  // 4b. Bulk select + batch trash + undo; quick delete uses batch
  p = await open('mail');
  await p.click('.mpick >> nth=0');
  await p.click('.mpick >> nth=2', { modifiers: ['Shift'] });
  await p.waitForTimeout(150);
  assert((await p.locator('.bulkbar b').innerText()) === '3 selected', 'shift-click selects a range');
  await p.click('.bulkbar button:has-text("Trash")');
  await p.waitForTimeout(300);
  let bk = await calls(p, 'bulk');
  assert(bk.length === 1 && bk[0][0] === 'trash' && bk[0][1].ids.length === 6, 'one batch call for 3 conversations (6 messages)');
  assert(await p.locator('.mcard').count() === 0, 'trashed rows removed');
  await p.screenshot({ path: path.join(out, 'bulk-done.png') });
  await p.click('.toast button:has-text("Undo")');
  await p.waitForTimeout(400);
  bk = await calls(p, 'bulk');
  assert(bk[1][0] === 'untrash' && bk[1][1].ids.length === 6, 'undo restores the same messages');
  await p.click('.bulkbar input.chk');
  await p.waitForTimeout(150);
  await p.click('text=Select all matching this folder');
  await p.waitForTimeout(250);
  assert(/All 1,234 matching/.test(await p.locator('.bulkbar b').innerText()), 'select all matching shows the count');
  await p.screenshot({ path: path.join(out, 'bulk-all.png') });
  await p.click('.bulkbar button:has-text("Archive")');
  await p.click('.bulkbar button:has-text("Archive")');
  await p.waitForTimeout(300);
  bk = await calls(p, 'bulk');
  assert(bk[2][0] === 'archive' && bk[2][1].label === 'INBOX' && !bk[2][1].ids, 'archive all matching runs server-side by folder');
  await p.click('.mdel >> nth=0');
  await p.waitForTimeout(300);
  bk = await calls(p, 'bulk');
  assert(bk[3] && bk[3][0] === 'trash' && bk[3][1].ids.length === 2, 'quick delete uses one batch call');
  const polls = await p.evaluate(() => window.__calls.length);
  await p.close();

  // 4c. Inbox categories
  p = await open('mail');
  let th = await calls(p, 'threads');
  assert(th[0].q === 'category:primary', 'inbox opens on Primary');
  assert(/Promotions37/.test((await p.locator('.cattabs').innerText()).replace(/\s/g, '')), 'promotions unread count on its tab');
  await p.click('.cattab:has-text("Promotions")');
  await p.waitForTimeout(300);
  th = await calls(p, 'threads');
  assert(th[th.length - 1].q === 'category:promotions', 'Promotions tab loads promotions');
  await p.screenshot({ path: path.join(out, 'categories.png') });
  await p.click('.cattools button:has-text("Archive all")');
  await p.click('.cattools button:has-text("Archive all")');
  await p.waitForTimeout(300);
  bk = await calls(p, 'bulk');
  assert(bk[0][0] === 'archive' && bk[0][1].label === 'INBOX' && bk[0][1].q === 'category:promotions', 'archive all promotions in one server-side run');
  await p.click('.cattools button:has-text("Skip the inbox")');
  await p.click('.cattools button:has-text("Skip the inbox")');
  await p.waitForTimeout(300);
  const fl = await calls(p, 'filter');
  assert(fl[0] && fl[0].query === 'category:promotions' && fl[0].archive === true, 'auto-archive filter for promotions');
  await p.fill('#mail-q', 'sale');
  await p.press('#mail-q', 'Enter');
  await p.waitForTimeout(300);
  th = await calls(p, 'threads');
  assert(th[th.length - 1].q === 'category:promotions sale', 'search stays inside the tab');
  await p.close();

  // 5. Drafts: open, sanitize, save
  p = await open('mail');
  await p.click('.mode:has-text("Drafts")');
  await p.waitForTimeout(400);
  await p.click('.mcard >> nth=0');
  await p.waitForTimeout(400);
  const dh = await p.locator('#c-editor').innerHTML();
  assert(dh.includes('<b>drive</b>') && !/script|javascript|onerror/i.test(dh), 'draft opens, unsafe HTML removed: ' + dh);
  await p.click('button:has-text("Save draft")');
  await p.waitForTimeout(300);
  const d = await calls(p, 'draft');
  assert(d.length === 1 && d[0].draftId === 'd1', 'saving updates the same draft');
  await p.screenshot({ path: path.join(out, 'draft.png') });
  await p.close();

  // 6. Settings: mail section, filter, signature
  p = await open('settings', 'window.__reauth=true;');
  await p.click('.row:has-text("Mail")');
  await p.waitForTimeout(400);
  assert(await p.locator('text=alerts@bank.example').count() === 1, 'filters listed');
  await p.fill('#flt-from', 'news@shop.example');
  await p.check('text=Skip the inbox >> xpath=.. >> input');
  await p.click('button:has-text("Create filter")');
  await p.waitForTimeout(300);
  const f = await calls(p, 'filter');
  assert(f.length === 1 && f[0].from === 'news@shop.example' && f[0].archive === true, 'filter created');
  await p.click('#sig-editor');
  await p.keyboard.press('Control+End');
  await p.keyboard.type(' 555');
  await p.click('button:has-text("Save to Gmail")');
  await p.waitForTimeout(300);
  const sg = await calls(p, 'sig');
  assert(sg.length === 1 && sg[0].includes('555') && sg[0].includes('<b>Buh</b>'), 'signature saved');
  await p.screenshot({ path: path.join(out, 'settings-mail.png') });
  await p.click('.row:has-text("Google account")');
  await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(out, 'settings-google.png') });
  await p.click('.row:has-text("Tray and startup")');
  await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(out, 'settings-tray.png') });
  assert(await p.locator('select[aria-label="Google account"]').count() === 1, 'account switcher in title bar');
  await p.close();

  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
  await b.close();
})();
