// Real Electron: an HTML email renders in the mailview viewer with styles, no scripts.
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
(async () => {
  const userData = fs.mkdtempSync('/tmp/claude-0/gd-');
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ lastScreen: 'home', sounds: false, keySounds: false }));
  const app = await electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', `--user-data-dir=${userData}`, path.join(__dirname, '..')] });
  const win = await app.firstWindow();
  await win.waitForTimeout(800);
  const html = '<html><head><style>.box{color:rgb(200, 0, 0);font-size:30px}</style></head><body><div class="box" id="b">Code 482913</div><a id="l" href="https://example.com">link</a><script>document.body.innerHTML="HACKED"</script><img src="x" onerror="document.title=\'XSS\'"></body></html>';
  const url = await win.evaluate(async (h) => (await window.desk['mail:view'](h)).data, html);
  console.log('url:', url.replace(/[0-9a-f]{32}/, '<token>'));
  await win.evaluate((u) => { const f = document.createElement('iframe'); f.id = 'tv'; f.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox allow-forms'); f.src = u; document.body.appendChild(f); }, url);
  await win.waitForTimeout(1200);
  const fr = win.frames().find((f) => f.url().startsWith('mailview:'));
  if (!fr) { console.log('FAIL no frame'); process.exit(1); }
  const r = await fr.evaluate(() => ({ text: document.body.innerText, color: getComputedStyle(document.getElementById('b')).color, size: getComputedStyle(document.getElementById('b')).fontSize, title: document.title }));
  console.log(JSON.stringify(r));
  const ok = r.text.includes('Code 482913') && !r.text.includes('HACKED') && r.color === 'rgb(200, 0, 0)' && r.size === '30px' && r.title !== 'XSS';
  console.log(ok ? 'PASS: styled HTML rendered, scripts blocked' : 'FAIL');
  await app.close();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
