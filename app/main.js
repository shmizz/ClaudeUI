const { app, BrowserWindow, ipcMain, dialog, shell, session, Notification, Tray, Menu, nativeImage, protocol, clipboard } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const store = require('./lib/store');
const google = require('./lib/google');
const claude = require('./lib/claude');

let win = null;
let tray = null;
let quitting = false;
const startHidden = process.argv.includes('--hidden');
const runs = new Map(); // chat id -> Run
// Emails render from their own scheme so they get their own security policy
// (full HTML, styles, fonts, images; never scripts) instead of the app's.
protocol.registerSchemesAsPrivileged([{ scheme: 'mailview', privileges: { standard: true, secure: true } }]);
const mailViews = new Map(); // token -> html
// Remote content (images, linked styles, fonts) is blocked until the user
// asks for it: senders use it to track opens and IP addresses.
const MAIL_CSP_REMOTE = "default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline' https: http:; font-src https: http: data:; media-src https: data:; base-uri 'none'; form-action https:; frame-src 'none'; script-src 'none'";
const MAIL_CSP_LOCAL = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; media-src data:; base-uri 'none'; form-action https:; frame-src 'none'; script-src 'none'";
// The app was renamed from Gear Desk to Workspace: keep using the old data
// folder so settings, chats and Google sign-ins carry over.
if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), 'Gear Desk'));

const DEFAULT_SETTINGS = {
  cliPath: '',
  model: '',
  permissionMode: 'acceptEdits',
  sounds: true,
  keySounds: true,
  buttonSound: 'deep',
  texture: 'full',
  lastScreen: 'home',
  hiddenCals: [],
  home: '',
  work: '',
  recentPlaces: [],
  notifyMail: true,
  notifyEvents: true,
  remindMinutes: 10,
  trayOnClose: true,
  startWithWindows: true,
  undoSeconds: 10,
  roadmapRole: 'aise',
  roadmapDone: [],
  imagesFrom: [],
  mailCategories: true,
};

function settings() {
  return { ...DEFAULT_SETTINGS, ...store.read('settings', {}) };
}

function createWindow() {
  const s = store.read('window', { width: 1440, height: 900 });
  win = new BrowserWindow({
    width: s.width || 1440,
    height: s.height || 900,
    x: s.x, y: s.y,
    minWidth: 1100,
    minHeight: 700,
    frame: false,
    show: !startHidden,
    backgroundColor: '#1d2219',
    title: 'Workspace',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      backgroundThrottling: false, // keep checking mail while hidden in the tray
    },
  });
  if (s.maximized) win.maximize();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  const save = () => {
    if (!win || win.isDestroyed()) return;
    store.write('window', { ...win.getNormalBounds(), maximized: win.isMaximized() });
  };
  win.on('close', (e) => {
    save();
    if (!quitting && settings().trayOnClose) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('maximize', () => win.webContents.send('win:state', { maximized: true }));
  win.on('unmaximize', () => win.webContents.send('win:state', { maximized: false }));
  // Never navigate the app window away; open web links in the browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); openSafe(url); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { openSafe(url); return { action: 'deny' }; });
}

function showWindow(route) {
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (route) win.webContents.send('notify:click', route);
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('Workspace');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Workspace', click: () => showWindow() },
    { label: 'Write an email', click: () => showWindow({ screen: 'compose' }) },
    { label: 'Check mail now', click: () => win && win.webContents.send('notify:click', { screen: 'poll' }) },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', () => showWindow());
}

function openSafe(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') shell.openExternal(u.toString());
  } catch {}
}

// Wrap handlers so errors come back as { error } instead of rejecting.
function handle(name, fn) {
  ipcMain.handle(name, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; } catch (err) { return { ok: false, error: err && err.message ? err.message : String(err) }; }
  });
}

handle('win:min', () => win.minimize());
handle('win:max', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
handle('win:close', () => win.close());
handle('open:url', (url) => openSafe(url));
handle('open:folder', (p) => shell.openPath(String(p)));

handle('settings:get', () => settings());
handle('settings:set', (patch) => {
  const allowed = Object.keys(DEFAULT_SETTINGS);
  const next = settings();
  for (const k of Object.keys(patch || {})) if (allowed.includes(k)) next[k] = patch[k];
  if (!claude.MODES.includes(next.permissionMode)) next.permissionMode = 'acceptEdits';
  if (!claude.MODELS.includes(next.model)) next.model = '';
  store.write('settings', next);
  if ('startWithWindows' in (patch || {})) {
    try { app.setLoginItemSettings({ openAtLogin: !!next.startWithWindows, args: ['--hidden'] }); } catch {}
  }
  return next;
});

// ---------- Claude Code chats ----------
handle('chats:list', () => store.read('chats', []));
handle('chats:save', (chats) => { store.write('chats', Array.isArray(chats) ? chats : []); return true; });
handle('chats:pickFolder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Working folder for this chat' });
  return r.canceled ? '' : r.filePaths[0];
});
handle('claude:version', () => claude.versionOf(settings().cliPath));
handle('claude:send', ({ chatId, prompt, cwd, resumeId }) => {
  if (runs.has(chatId)) throw new Error('Claude is still working in this chat.');
  const s = settings();
  const runId = crypto.randomUUID();
  const run = new claude.Run({ prompt: String(prompt || ''), cwd, resumeId, model: s.model, mode: s.permissionMode, cliPath: s.cliPath }, (ev) => {
    if (win && !win.isDestroyed()) win.webContents.send('claude:event', { chatId, runId, ...ev });
    if (ev.type === 'done') runs.delete(chatId);
  });
  runs.set(chatId, run);
  return runId;
});
handle('claude:cancel', (chatId) => { const r = runs.get(chatId); if (r) r.cancel(); return true; });

// ---------- Google ----------
handle('google:status', () => google.status());
handle('google:setClient', ({ clientId, clientSecret }) => { google.setClient(clientId, clientSecret); return google.status(); });
handle('google:signIn', () => google.signIn());
handle('google:signOut', (email) => google.signOut(email));
handle('google:use', (email) => google.useAccount(email));
handle('cal:calendars', () => google.calendars());
handle('cal:events', (o) => google.events(o));
handle('cal:create', (d) => google.createEvent(d));
handle('cal:update', (calId, id, d) => google.updateEvent(calId, id, d));
handle('cal:respond', (calId, id, status) => google.respond(calId, id, status));
handle('cal:quickAdd', (calId, text) => google.quickAdd(calId, text));
handle('cal:delete', (calId, id) => google.deleteEvent(calId, id));
handle('tasks:lists', () => google.taskLists());
handle('tasks:list', (id) => google.tasks(id));
handle('tasks:add', (id, t) => google.addTask(id, t));
handle('tasks:done', (id, taskId, done) => google.setTaskDone(id, taskId, done));
handle('tasks:delete', (id, taskId) => google.deleteTask(id, taskId));

// ---------- Gmail ----------
const picked = new Map(); // id -> absolute path of a file the user picked
const saved = new Set(); // paths this app saved, allowed for "show in folder"
const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', txt: 'text/plain', csv: 'text/csv', html: 'text/html', zip: 'application/zip', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', mp3: 'audio/mpeg', mp4: 'video/mp4', json: 'application/json' };
// Files the app may open straight away with their default program. Anything else is only saved.
const SAFE_OPEN = /\.(pdf|png|jpe?g|gif|webp|bmp|txt|csv|docx?|xlsx?|pptx?|odt|ods|odp|rtf|mp3|mp4|m4a|wav|mov|ics)$/i;
const safeName = (n) => String(n || 'attachment').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 180) || 'attachment';

handle('mail:labels', () => google.labels());
handle('mail:unread', () => google.unreadCount());
handle('mail:threads', (o) => google.threads(o));
handle('mail:thread', (id) => google.thread(id));
handle('mail:modify', (id, add, remove) => google.modifyThread(id, add, remove));
handle('mail:trash', (id) => google.trashThread(id));
handle('mail:untrash', (id) => google.untrashThread(id));
handle('mail:bulk', (action, target) => google.bulk(action, target));
handle('mail:count', (target) => google.countMatching(target));
handle('mail:catCounts', () => google.categoryCounts());
handle('mail:pickFiles', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], title: 'Attach files' });
  if (r.canceled) return [];
  return r.filePaths.map((p) => {
    const id = crypto.randomUUID();
    picked.set(id, p);
    return { id, name: path.basename(p), size: fs.statSync(p).size };
  });
});
async function resolveFiles(list) {
  const files = [];
  for (const a of list || []) {
    if (a.kind === 'file') {
      const p = picked.get(a.id);
      if (!p) throw new Error('An attachment is missing. Attach it again.');
      const ext = path.extname(p).slice(1).toLowerCase();
      files.push({ name: path.basename(p), mimeType: MIME[ext] || 'application/octet-stream', data: await fs.promises.readFile(p) });
    } else if (a.kind === 'path') {
      const ext = path.extname(a.path).slice(1).toLowerCase();
      files.push({ name: path.basename(a.path), mimeType: MIME[ext] || 'application/octet-stream', data: await fs.promises.readFile(a.path) });
    } else if (a.kind === 'gmail') {
      files.push({ name: a.name, mimeType: a.mimeType || 'application/octet-stream', data: await google.attachment(a.msgId, a.attId) });
    }
  }
  return files;
}
const noPaths = (m) => { if ((m.attach || []).some((a) => a.kind === 'path')) throw new Error('Attach files with the Attach button.'); return m; };
handle('mail:send', async (m) => (noPaths(m).draftId
  ? google.sendDraft(m.draftId, { ...m, files: await resolveFiles(m.attach) })
  : google.send({ ...m, files: await resolveFiles(m.attach) })));
handle('mail:draft', async (m) => (noPaths(m).draftId
  ? google.updateDraft(m.draftId, { ...m, files: await resolveFiles(m.attach) })
  : google.saveDraft({ ...m, files: await resolveFiles(m.attach) })));
handle('mail:drafts', (o) => google.drafts(o));
handle('mail:getDraft', (id) => google.draft(id));
handle('mail:deleteDraft', (id) => google.deleteDraft(id));
handle('mail:createLabel', (name) => google.createLabel(name));
handle('mail:signature', () => google.signature());
handle('mail:setSignature', (html) => google.setSignature(html));
handle('mail:filters', () => google.filters());
handle('mail:createFilter', (f) => google.createFilter(f));
handle('mail:deleteFilter', (id) => google.deleteFilter(id));
// Unread inbox for every signed-in account (for notifications).
handle('mail:pollAll', async () => {
  const out = {};
  for (const email of google.status().accounts) {
    try {
      out[email] = await google.withAccount(email, async () => {
        if (settings().mailCategories !== false) {
          // Promotions, Social and Forums don't badge or notify.
          const r = await google.threads({ label: 'INBOX', q: 'is:unread ' + google.IMPORTANT_Q });
          return { count: Math.max(r.estimate, r.items.length), items: r.items };
        }
        const [count, r] = await Promise.all([google.unreadCount(), google.threads({ label: 'INBOX', q: 'is:unread' })]);
        return { count, items: r.items };
      });
    } catch (e) { out[email] = { error: e.message }; }
  }
  return out;
});

// ---------- send later / undo send / snooze (kept by this app; Gmail's API has no such feature) ----------
const SNOOZE_LABEL = 'Snoozed (Workspace)';
let queueTimer = null;
const readQueue = () => store.read('queue', []);
const writeQueue = (q) => { store.write('queue', q); if (win && !win.isDestroyed()) win.webContents.send('queue:changed', q.map(publicItem)); };
const publicItem = (it) => ({ id: it.id, kind: it.kind, at: it.at, account: it.account, subject: it.subject || '', to: it.mail ? it.mail.to : '', threadId: it.threadId || '', error: it.error || '' });

function scheduleQueue() {
  clearTimeout(queueTimer);
  const q = readQueue();
  if (!q.length) return;
  const next = Math.min(...q.map((it) => it.retryAt || it.at));
  queueTimer = setTimeout(runQueue, Math.max(200, Math.min(next - Date.now(), 2 ** 31 - 1)));
}

async function runQueue() {
  const now = Date.now();
  const due = readQueue().filter((it) => (it.retryAt || it.at) <= now);
  for (const it of due) {
    try {
      await google.withAccount(it.account, async () => {
        if (it.kind === 'send') {
          const m = { ...it.mail, files: await resolveFiles(it.mail.attach) };
          if (m.draftId) await google.sendDraft(m.draftId, m); else await google.send(m);
        } else if (it.kind === 'snooze') {
          const lbl = await google.ensureLabel(SNOOZE_LABEL);
          await google.modifyThread(it.threadId, ['INBOX', 'UNREAD'], [lbl]);
        }
      });
      writeQueue(readQueue().filter((x) => x.id !== it.id));
      if (it.kind === 'snooze') notifyMain('Snoozed email is back', it.subject || '', { screen: 'mail', thread: it.threadId, account: it.account });
      else if (it.scheduled) notifyMain('Scheduled email sent', it.subject || '', null);
    } catch (e) {
      const q = readQueue();
      const x = q.find((y) => y.id === it.id);
      if (x) {
        if (!x.error) notifyMain(it.kind === 'send' ? 'Could not send email' : 'Could not unsnooze email', e.message, { screen: 'mail' });
        x.error = e.message;
        x.retryAt = Date.now() + 5 * 60 * 1000;
        writeQueue(q);
      }
    }
  }
  scheduleQueue();
}

function notifyMain(title, body, route) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body: String(body || '').slice(0, 300), icon: path.join(__dirname, 'build', 'icon.png') });
  n.on('click', () => showWindow(route));
  n.show();
}

handle('queue:list', () => readQueue().map(publicItem));
handle('queue:send', async ({ mail, at, scheduled }) => {
  noPaths(mail);
  const account = google.status().email;
  if (!account) throw new Error('Sign in to Google first.');
  // Picked files are remembered by path so the send works after a restart.
  const attach = (mail.attach || []).map((a) => {
    if (a.kind !== 'file') return a;
    const p = picked.get(a.id);
    if (!p) throw new Error('An attachment is missing. Attach it again.');
    return { kind: 'path', path: p, name: a.name, size: a.size };
  });
  const it = { id: crypto.randomUUID(), kind: 'send', at: Number(at) || Date.now(), account, scheduled: !!scheduled, subject: mail.subject || '(no subject)', mail: { ...mail, attach } };
  writeQueue([...readQueue(), it]);
  scheduleQueue();
  return publicItem(it);
});
handle('queue:cancel', async (id) => {
  const q = readQueue();
  const it = q.find((x) => x.id === id);
  if (!it) throw new Error('Too late, it already went.');
  writeQueue(q.filter((x) => x.id !== id));
  scheduleQueue();
  if (it.kind === 'snooze') {
    await google.withAccount(it.account, async () => {
      const lbl = await google.ensureLabel(SNOOZE_LABEL);
      await google.modifyThread(it.threadId, ['INBOX'], [lbl]);
    });
  }
  if (it.mail) {
    // Give picked files back to the compose box.
    it.mail.attach = (it.mail.attach || []).map((a) => {
      if (a.kind !== 'path') return a;
      const nid = crypto.randomUUID();
      picked.set(nid, a.path);
      return { kind: 'file', id: nid, name: a.name, size: a.size };
    });
  }
  return it;
});
handle('mail:snooze', async ({ threadId, at, subject }) => {
  if (!(Number(at) > Date.now())) throw new Error('Pick a time in the future.');
  const account = google.status().email;
  const lbl = await google.ensureLabel(SNOOZE_LABEL);
  await google.modifyThread(threadId, [lbl], ['INBOX']);
  const it = { id: crypto.randomUUID(), kind: 'snooze', at: Number(at), account, threadId, subject: subject || '' };
  writeQueue([...readQueue().filter((x) => !(x.kind === 'snooze' && x.threadId === threadId)), it]);
  scheduleQueue();
  return publicItem(it);
});
handle('win:badge', (count, dataUrl) => {
  if (tray) tray.setToolTip(count ? `Workspace · ${count} unread` : 'Workspace');
  if (win && !win.isDestroyed() && process.platform === 'win32') {
    win.setOverlayIcon(count && dataUrl ? nativeImage.createFromDataURL(dataUrl) : null, count ? `${count} unread` : '');
  }
});

handle('mail:saveAttachment', async (msgId, attId, name) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), safeName(name)) });
  if (r.canceled || !r.filePath) return '';
  await fs.promises.writeFile(r.filePath, await google.attachment(msgId, attId));
  saved.add(r.filePath);
  return r.filePath;
});
handle('mail:view', (html, remote) => {
  const token = crypto.randomBytes(16).toString('hex');
  mailViews.set(token, { html: String(html || ''), remote: remote === true });
  while (mailViews.size > 30) mailViews.delete(mailViews.keys().next().value);
  return 'mailview://' + token + '/';
});
handle('clip:write', (text) => { clipboard.writeText(String(text || '').slice(0, 200)); return true; });
handle('mail:openAttachment', async (msgId, attId, name) => {
  name = safeName(name);
  if (!SAFE_OPEN.test(name)) throw new Error('For safety this file type is only saved, not opened. Use Save.');
  const dir = path.join(os.tmpdir(), 'gear-desk', crypto.randomUUID());
  await fs.promises.mkdir(dir, { recursive: true });
  const p = path.join(dir, name);
  await fs.promises.writeFile(p, await google.attachment(msgId, attId));
  const err = await shell.openPath(p);
  if (err) throw new Error(err);
  return p;
});
handle('open:showItem', (p) => { if (saved.has(p)) shell.showItemInFolder(p); });

// ---------- Maps key (encrypted) ----------
handle('maps:getKey', () => (store.readSecret('maps-key') || {}).key || '');
handle('maps:setKey', (key) => {
  key = String(key || '').trim();
  if (key && !/^[A-Za-z0-9_-]{20,60}$/.test(key)) throw new Error('That does not look like a Google API key.');
  store.writeSecret('maps-key', key ? { key } : null);
  return !!key;
});

// ---------- notifications ----------
handle('notify', ({ title, body, route }) => {
  if (!Notification.isSupported()) return false;
  const n = new Notification({ title: String(title).slice(0, 120), body: String(body || '').slice(0, 300), icon: path.join(__dirname, 'build', 'icon.png'), silent: false });
  n.on('click', () => showWindow(route || null));
  n.show();
  return true;
});

// Windows names a notification's app from a Start Menu shortcut carrying the
// app's AppUserModelID; without one it shows the exe's built-in name
// ("Electron"). Keep a Start Menu shortcut pointing at this exe.
function ensureStartShortcut() {
  if (!app.isPackaged) return;
  try {
    const lnk = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Workspace.lnk');
    const ico = path.join(process.resourcesPath, 'icon.ico');
    const want = { target: process.execPath, appUserModelId: 'local.geardesk.app', description: 'Workspace', icon: fs.existsSync(ico) ? ico : process.execPath, iconIndex: 0 };
    let cur = null;
    try { cur = shell.readShortcutLink(lnk); } catch {}
    if (!cur || cur.target !== want.target || cur.appUserModelId !== want.appUserModelId || cur.icon !== want.icon) shell.writeShortcutLink(lnk, cur ? 'replace' : 'create', want);
  } catch {}
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(() => {
    if (process.platform === 'win32') { app.setAppUserModelId('local.geardesk.app'); ensureStartShortcut(); }
    // Launch on startup (default on; Settings > Tray and startup turns it off).
    // Re-registered each run so it points at this copy of the exe.
    const st = store.read('settings', {});
    if (!st.startupDefaulted) { st.startWithWindows = true; st.startupDefaulted = true; store.write('settings', st); }
    if (app.isPackaged) { try { app.setLoginItemSettings({ openAtLogin: !!settings().startWithWindows, args: ['--hidden'] }); } catch {} }
    // Block every permission request (camera, mic, notifications...) from page content.
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    protocol.handle('mailview', (req) => {
      const token = new URL(req.url).hostname;
      const v = mailViews.get(token);
      if (!v) return new Response('Not found', { status: 404 });
      return new Response(v.html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': v.remote ? MAIL_CSP_REMOTE : MAIL_CSP_LOCAL, 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' } });
    });
    createWindow();
    createTray();
    scheduleQueue();
  });
}

app.on('before-quit', () => { quitting = true; for (const r of runs.values()) r.cancel(); });
app.on('window-all-closed', () => { if (!settings().trayOnClose) app.quit(); });
