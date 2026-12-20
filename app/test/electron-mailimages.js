// Real Electron: remote images are not requested until allowed.
const { _electron: electron } = require('playwright');
const path = require('path'); const fs = require('fs');
(async () => {
  const userData = fs.mkdtempSync('/tmp/claude-0/gd-');
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ lastScreen: 'home', sounds: false, keySounds: false }));
  const app = await electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', `--user-data-dir=${userData}`, path.join(__dirname, '..')] });
  await app.evaluate(({ session }) => { global.__seen = []; session.defaultSession.webRequest.onBeforeRequest((d, cb) => { if (/tracker\.example/.test(d.url)) global.__seen.push(d.url); cb({ cancel: /tracker\.example/.test(d.url) }); }); });
  const win = await app.firstWindow(); await win.waitForTimeout(800);
  const html = '<html><head><link rel="stylesheet" href="https://tracker.example/s.css"></head><body style="background:url(https://tracker.example/bg.png)"><img src="https://tracker.example/pixel.gif" width="1" height="1"><p id="p">hello</p></body></html>';
  const load = async (remote) => { const url = (await win.evaluate(async ([h, r]) => (await window.desk['mail:view'](h, r)).data, [html, remote]));
    await win.evaluate((u) => { const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-popups'); f.src = u; document.body.appendChild(f); }, url); await win.waitForTimeout(1200); };
  await load(false);
  const blocked = await app.evaluate(() => global.__seen.length);
  await load(true);
  const allowed = await app.evaluate(() => global.__seen.slice());
  console.log('requests with images hidden:', blocked, '| after Show images:', allowed.length, allowed.map((u) => u.split('/').pop()).join(','));
  const ok = blocked === 0 && allowed.length >= 2;
  console.log(ok ? 'PASS' : 'FAIL'); await app.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
