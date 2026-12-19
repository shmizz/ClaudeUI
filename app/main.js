const { app, BrowserWindow, ipcMain, dialog, shell, session, Notification } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const store = require('./lib/store');
const google = require('./lib/google');
const claude = require('./lib/claude');

let win = null;
const runs = new Map(); // chat id -> Run

const DEFAULT_SETTINGS = {
  cliPath: '',
  model: '',
  permissionMode: 'acceptEdits',
  sounds: true,
  keySounds: true,
  texture: 'full',
  lastScreen: 'home',
  hiddenCals: [],
  home: '',
  work: '',
  recentPlaces: [],
  notifyMail: true,
  notifyEvents: true,
  remindMinutes: 10,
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
    backgroundColor: '#1d2219',
    title: 'Gear Desk',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  if (s.maximized) win.maximize();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  const save = () => {
    if (!win || win.isDestroyed()) return;
    store.write('window', { ...win.getNormalBounds(), maximized: win.isMaximized() });
  };
  win.on('close', save);
  win.on('maximize', () => win.webContents.send('win:state', { maximized: true }));
  win.on('unmaximize', () => win.webContents.send('win:state', { maximized: false }));
  // Never navigate the app window away; open web links in the browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); openSafe(url); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { openSafe(url); return { action: 'deny' }; });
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
handle('google:signOut', () => google.signOut());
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
    } else if (a.kind === 'gmail') {
      files.push({ name: a.name, mimeType: a.mimeType || 'application/octet-stream', data: await google.attachment(a.msgId, a.attId) });
    }
  }
  return files;
}
handle('mail:send', async (m) => google.send({ ...m, files: await resolveFiles(m.attach) }));
handle('mail:draft', async (m) => google.saveDraft({ ...m, files: await resolveFiles(m.attach) }));
handle('mail:saveAttachment', async (msgId, attId, name) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), safeName(name)) });
  if (r.canceled || !r.filePath) return '';
  await fs.promises.writeFile(r.filePath, await google.attachment(msgId, attId));
  saved.add(r.filePath);
  return r.filePath;
});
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
  n.on('click', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
    win.webContents.send('notify:click', route || null);
  });
  n.show();
  return true;
});

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('local.geardesk.app');
  // Block every permission request (camera, mic, notifications...) from page content.
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  createWindow();
});

app.on('before-quit', () => { for (const r of runs.values()) r.cancel(); });
app.on('window-all-closed', () => app.quit());
