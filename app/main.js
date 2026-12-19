const { app, BrowserWindow, ipcMain, dialog, shell, session } = require('electron');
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
handle('cal:events', (o) => google.events(o));
handle('cal:quickAdd', (text) => google.quickAdd(text));
handle('cal:delete', (id) => google.deleteEvent(id));
handle('tasks:lists', () => google.taskLists());
handle('tasks:list', (id) => google.tasks(id));
handle('tasks:add', (id, t) => google.addTask(id, t));
handle('tasks:done', (id, taskId, done) => google.setTaskDone(id, taskId, done));
handle('tasks:delete', (id, taskId) => google.deleteTask(id, taskId));
handle('mail:inbox', (o) => google.inbox(o));
handle('mail:get', (id) => google.message(id));
handle('mail:modify', (id, add, remove) => google.modify(id, add, remove));
handle('mail:send', (m) => google.send(m));

app.whenReady().then(() => {
  // Block every permission request (camera, mic, notifications...) from page content.
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  createWindow();
});

app.on('before-quit', () => { for (const r of runs.values()) r.cancel(); });
app.on('window-all-closed', () => app.quit());
