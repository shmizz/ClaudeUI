// Launch the real Electron app and run one real Claude Code turn.
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
(async () => {
  const userData = fs.mkdtempSync('/tmp/claude-0/gd-');
  const work = fs.mkdtempSync('/tmp/claude-0/gd-work-');
  fs.writeFileSync(path.join(userData, 'chats.json'), JSON.stringify([{ id: 'c1', title: 'New chat', cwd: work, sessionId: '', created: Date.now(), updated: Date.now(), items: [] }]));
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ lastScreen: 'claude', sounds: false, keySounds: false, permissionMode: 'acceptEdits' }));
  const app = await electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', `--user-data-dir=${userData}`, path.join(__dirname, '..')], env: { ...process.env } });
  const win = await app.firstWindow();
  const errs = [];
  win.on('pageerror', (e) => errs.push(e.message));
  await win.waitForSelector('#composer');
  await win.fill('#composer', 'Create a file called hello.txt containing the word gear, then reply with the single word done.');
  await win.keyboard.press('Enter');
  await win.waitForSelector('.typing', { timeout: 10000 });
  await win.waitForSelector('.typing', { state: 'detached', timeout: 150000 });
  await win.waitForTimeout(500);
  await win.screenshot({ path: '/tmp/claude-0/shots/electron-claude.png' });
  const texts = await win.$$eval('.msg, .tool', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 120)));
  console.log(texts.join('\n'));
  console.log('file:', fs.existsSync(path.join(work, 'hello.txt')) ? fs.readFileSync(path.join(work, 'hello.txt'), 'utf8') : 'MISSING');
  // follow-up turn to check --resume
  await win.fill('#composer', 'What word did you write in the file? Reply with just that word.');
  await win.keyboard.press('Enter');
  await win.waitForSelector('.typing', { timeout: 10000 });
  await win.waitForSelector('.typing', { state: 'detached', timeout: 150000 });
  await win.waitForTimeout(500);
  const last = await win.$$eval('.msg.c', (els) => els[els.length - 1].innerText);
  console.log('follow-up:', last.replace(/\s+/g, ' '));
  const saved = JSON.parse(fs.readFileSync(path.join(userData, 'chats.json'), 'utf8'));
  console.log('saved session:', saved[0].sessionId, 'items:', saved[0].items.length, 'title:', saved[0].title);
  console.log(errs.length ? 'ERRORS: ' + errs.join('; ') : 'no page errors');
  await app.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
