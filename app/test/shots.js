// Screenshot every screen with the mock API: node test/shots.js <outdir>
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const out = process.argv[2] || '/tmp';
  const b = await chromium.launch();
  const errors = [];
  for (const [screen, extra] of [['home'], ['claude'], ['calendar'], ['calendar', 'event'], ['calendar', 'edit'], ['tasks'], ['mail', 'mail'], ['mail', 'compose'], ['maps'], ['maps', 'key'], ['roadmap'], ['settings'], ['home', 'nogoogle'], ['home', 'palette']]) {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    p.on('pageerror', (e) => errors.push(screen + ': ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(screen + ' console: ' + m.text()); });
    await p.addInitScript(`window.__screen=${JSON.stringify(screen)};window.__noGoogle=${extra === 'nogoogle'};window.__mapsKey=${extra === 'key' ? '"AIzaFAKEFAKEFAKEFAKEFAKE"' : '""'};`);
    await p.addInitScript({ path: path.join(__dirname, 'mock-desk.js') });
    await p.goto('file://' + path.join(__dirname, '..', 'renderer', 'index.html'));
    await p.waitForTimeout(600);
    if (extra === 'mail' || extra === 'compose') { await p.click('.row.tall >> nth=1'); await p.waitForTimeout(600); }
    if (extra === 'compose') { await p.click('text=Forward'); await p.waitForTimeout(300); }
    if (extra === 'event') { await p.click('.wk-ev >> text=Standup'); await p.waitForTimeout(300); }
    if (extra === 'edit') { await p.click('.wk-ev >> text=Standup'); await p.waitForTimeout(200); await p.click('button:has-text("Edit")'); await p.waitForTimeout(300); }
    if (extra === 'palette') { await p.keyboard.press('Control+k'); await p.waitForTimeout(300); }
    await p.screenshot({ path: path.join(out, `${screen}${extra ? '-' + extra : ''}.png`) });
    if (extra === 'mail') {
      const f = p.frames().find((fr) => fr !== p.mainFrame());
      console.log('iframe body:', f ? (await f.evaluate(() => document.body.innerText)).slice(0, 80) : 'NO FRAME');
    }
    await p.close();
  }
  console.log(errors.length ? errors.join('\n') : 'no page errors');
  await b.close();
})();
