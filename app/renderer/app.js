/* Gear Desk renderer. Plain DOM, no framework.
   Every string from outside (mail, events, Claude output) goes in through
   textContent or the escaped Markdown renderer, never raw innerHTML. */
(() => {
  const desk = window.desk;
  const root = document.getElementById('root');

  // ---------- tiny DOM helper ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style') el.style.cssText = v;
        else if (k === 'html') el.innerHTML = v; // only for md() output
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of kids.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  const ICONS = {
    home: 'M3 11l9-7 9 7v9h-6v-6H9v6H3z',
    claude: 'M4 5h16v11H8l-4 4z',
    cal: 'M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5',
    tasks: 'M5 5h14v15H5z M8 10l2 2 4-4 M8 16h8',
    mail: 'M3 6h18v12H3z M3 7l9 6 9-6',
    settings: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',
    chat: 'M4 5h16v11H8l-4 4z',
    folder: 'M3 6h6l2 2h10v11H3z',
    plus: 'M12 5v14 M5 12h14',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    up: 'M5 15l7-7 7 7',
    down: 'M5 9l7 7 7-7',
    x: 'M6 6l12 12 M18 6L6 18',
    search: 'M10 4a6 6 0 1 0 0 12a6 6 0 1 0 0-12z M15 15l5 5',
    tool: 'M14 4a4 4 0 0 0-4 5l-6 6 3 3 6-6a4 4 0 0 0 5-4l-2 2-2-2z',
    check: 'M5 12l4 4 10-10',
    file: 'M6 3h8l4 4v14H6z M14 3v4h4',
    key: 'M4 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0z M12 12h9 M18 12v3',
    kb: 'M3 7h18v10H3z M6 10h1 M9 10h1 M12 10h1 M15 10h1 M18 10h1 M8 14h8',
    speaker: 'M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 0 1 0 6',
    min: 'M6 12h12',
    max: 'M6 6h12v12H6z',
    stop: 'M7 7h10v10H7z',
    refresh: 'M20 12a8 8 0 1 1-3-6.2 M20 4v5h-5',
    star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
    trash: 'M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13',
    reply: 'M10 9V5l-7 7 7 7v-4c5 0 8 1 11 5-1-6-4-11-11-11z',
    archive: 'M3 4h18v4H3z M5 8v12h14V8 M10 12h4',
    ext: 'M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6',
  };
  const icon = (name, size = 18, sw = 2) => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', sw);
    svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path'); p.setAttribute('d', ICONS[name] || ''); svg.appendChild(p);
    return svg;
  };

  // ---------- state ----------
  const S = {
    screen: 'home',
    settings: { sounds: true, keySounds: true, texture: 'full', model: '', permissionMode: 'acceptEdits', cliPath: '' },
    google: { hasClient: false, connected: false, email: '' },
    claude: { checked: false, ok: false, version: '', error: '' },
    chats: [], selChat: null, drafts: {}, openTools: {}, lowerTab: 'changes', selFile: null, chatFilter: '',
    cal: { events: null, loading: false, err: '', sel: null, day: null, month: null, loadedAt: 0 }, calTab: 'event', quick: '',
    tasks: { lists: null, listId: null, items: null, loading: false, err: '', sel: null }, newTask: { title: '', due: '' },
    mail: { label: 'INBOX', q: '', items: null, loading: false, err: '', sel: null, msg: null, msgLoading: false, loadedAt: 0 },
    mailTab: 'read', compose: { to: '', subject: '', body: '', threadId: '', inReplyTo: '', references: '' }, sending: false,
    setSec: 'claude', gClient: { id: '', secret: '' }, busy: {},
    palOpen: false, palQ: '', palIx: 0, toast: null, maximized: false,
  };

  // ---------- helpers ----------
  const pad = (n) => String(n).padStart(2, '0');
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // All-day dates ("2026-12-19") must be read as local dates, not UTC.
  const parseWhen = (s, allDay) => (allDay && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T00:00:00') : new Date(s));
  const fmtTime = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const fmtDay = (d) => {
    const t = new Date(); const tm = new Date(Date.now() + 86400000);
    if (sameDay(d, t)) return 'Today';
    if (sameDay(d, tm)) return 'Tomorrow';
    return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  };
  const fmtShort = (d) => {
    if (isNaN(d)) return '';
    const t = new Date();
    if (sameDay(d, t)) return fmtTime(d);
    if (d.getFullYear() === t.getFullYear()) return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return d.toLocaleDateString();
  };
  // Date-only values (task due dates are midnight UTC of that day).
  const fmtDate = (iso) => {
    const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
    if (isNaN(d)) return '';
    const t = new Date();
    if (sameDay(d, t)) return 'Today';
    if (sameDay(d, new Date(Date.now() + 86400000))) return 'Tomorrow';
    if (sameDay(d, new Date(Date.now() - 86400000))) return 'Yesterday';
    return d.toLocaleDateString([], d.getFullYear() === t.getFullYear() ? { month: 'short', day: 'numeric' } : undefined);
  };
  const ago = (ms) => {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return Math.round(s / 86400) + ' d ago';
  };
  const decodeEntities = (s) => { const t = document.createElement('textarea'); t.innerHTML = String(s || ''); return t.value; };
  const nameOf = (from) => { const m = String(from || '').match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/); return m ? (m[1].trim() || m[2]) : String(from || ''); };
  const addrOf = (from) => { const m = String(from || '').match(/<([^>]+)>/); return m ? m[1] : String(from || '').trim(); };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
  const baseName = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || p;

  async function call(name, ...args) {
    const r = await desk[name](...args);
    if (!r.ok) throw new Error(r.error);
    return r.data;
  }

  let toastTimer = null;
  function toast(text, err) {
    S.toast = { text, err: !!err };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { S.toast = null; render(); }, err ? 7000 : 3500);
    render();
  }

  async function busy(key, fn) {
    if (S.busy[key]) return;
    S.busy[key] = true; render();
    try { return await fn(); } catch (e) { toast(e.message, true); } finally { S.busy[key] = false; render(); }
  }

  // ---------- render loop (rAF-throttled, keeps focus and scroll) ----------
  let queued = false;
  function render() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; draw(); });
  }

  function draw() {
    const ae = document.activeElement;
    const focusId = ae && ae.id ? ae.id : null;
    const sel = focusId && 'selectionStart' in ae ? [ae.selectionStart, ae.selectionEnd] : null;
    const scrolls = {};
    root.querySelectorAll('[data-scroll]').forEach((el) => {
      scrolls[el.dataset.scroll] = { top: el.scrollTop, atBottom: el.scrollHeight - el.scrollTop - el.clientHeight < 40 };
    });
    root.className = 'gs tex-' + (S.settings.texture || 'full');
    root.replaceChildren(App());
    root.querySelectorAll('[data-scroll]').forEach((el) => {
      const s = scrolls[el.dataset.scroll];
      if (el.dataset.stick === '1' && (!s || s.atBottom)) el.scrollTop = el.scrollHeight;
      else if (s) el.scrollTop = s.top;
    });
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) { el.focus({ preventScroll: true }); if (sel && 'setSelectionRange' in el) { try { el.setSelectionRange(sel[0], sel[1]); } catch {} } }
    }
    const comp = document.getElementById('composer');
    if (comp) autosize(comp);
    placeMailFrame();
    const pf = document.getElementById('pal-q');
    if (S.palOpen && pf && document.activeElement !== pf) pf.focus();
  }

  // The email body lives in one iframe outside the re-rendered tree, laid
  // over a placeholder, so re-renders don't reload it.
  let mailFrame = null;
  let mailFrameId = null;
  function placeMailFrame() {
    const slot = document.getElementById('mail-slot');
    if (!slot || !S.mail.msg) { if (mailFrame) mailFrame.style.display = 'none'; return; }
    if (!mailFrame) {
      mailFrame = document.createElement('iframe');
      mailFrame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
      mailFrame.setAttribute('referrerpolicy', 'no-referrer');
      mailFrame.setAttribute('title', 'Email body');
      mailFrame.className = 'mailfloat';
      document.body.appendChild(mailFrame);
    }
    if (mailFrameId !== S.mail.msg.id) { mailFrame.srcdoc = mailDoc(S.mail.msg); mailFrameId = S.mail.msg.id; }
    const r = slot.getBoundingClientRect();
    Object.assign(mailFrame.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  }
  window.addEventListener('resize', () => placeMailFrame());

  // ---------- shell ----------
  const SCREENS = [
    { id: 'home', label: 'Desk', icon: 'home' },
    { id: 'claude', label: 'Claude', icon: 'claude' },
    { id: 'calendar', label: 'Calendar', icon: 'cal' },
    { id: 'tasks', label: 'Tasks', icon: 'tasks' },
    { id: 'mail', label: 'Mail', icon: 'mail' },
  ];

  function go(screen) {
    S.screen = screen;
    desk['settings:set']({ lastScreen: screen });
    loadFor(screen);
    render();
  }

  function App() {
    return h('div', { class: 'app' },
      TitleBar(),
      h('div', { class: 'body' }, Rail(), h('div', { class: 'main' }, ...Screen())),
      StatusBar(),
      S.palOpen ? Palette() : null,
      S.toast ? h('div', { class: 'toast card' + (S.toast.err ? ' err' : ''), role: 'status' }, S.toast.text) : null,
    );
  }

  function TitleBar() {
    const name = S.screen === 'settings' ? 'Settings' : (SCREENS.find((x) => x.id === S.screen) || {}).label;
    return h('header', { class: 'tbar' },
      h('span', { class: 'hd', style: 'font-size:20px' }, 'Gear Desk'),
      h('span', { style: 'color:#7d7b72' }, '/'),
      h('span', { class: 'hd', style: 'font-size:16px;font-weight:500;color:#c9c7bd' }, name),
      h('button', { class: 'srch', type: 'button', onclick: () => openPalette() }, icon('search', 15), 'Search or run a command', h('span', { class: 'kbd' }, 'Ctrl K')),
      h('button', { class: 'gbtn sm', type: 'button', title: 'Claude model (Settings)', onclick: () => { S.setSec = 'claude'; go('settings'); } }, modelLabel()),
      h('button', { class: 'wbtn', type: 'button', 'aria-label': 'Minimize', onclick: () => desk['win:min']() }, icon('min', 14)),
      h('button', { class: 'wbtn', type: 'button', 'aria-label': 'Maximize', onclick: () => desk['win:max']() }, icon('max', 12)),
      h('button', { class: 'wbtn close', type: 'button', 'aria-label': 'Close', onclick: () => desk['win:close']() }, icon('x', 14)),
    );
  }

  const modelLabel = () => ({ '': 'Default model', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable' })[S.settings.model || ''] || 'Default model';

  function Rail() {
    const unread = (S.mail.items || []).filter((m) => m.unread).length;
    const running = S.chats.filter((c) => c.running).length;
    const due = dueTasks().length;
    const badge = { mail: unread, claude: running, tasks: due };
    return h('nav', { class: 'rail', 'aria-label': 'Screens' },
      SCREENS.map((s) => h('button', {
        class: 'itab', type: 'button', 'aria-current': S.screen === s.id ? 'page' : null, onclick: () => go(s.id),
      }, icon(s.icon, 20), s.label, badge[s.id] ? h('span', { class: 'badge' }, badge[s.id]) : null)),
      h('div', { class: 'itab spacer' }),
      h('button', { class: 'itab', type: 'button', 'aria-current': S.screen === 'settings' ? 'page' : null, onclick: () => go('settings') }, icon('settings', 20), 'Settings'),
    );
  }

  function StatusBar() {
    const running = S.chats.filter((c) => c.running);
    const next = upcoming()[0];
    const unread = (S.mail.items || []).filter((m) => m.unread).length;
    return h('footer', { class: 'sbar' },
      h('span', null, h('span', { class: 'dot ' + (running.length ? 'busy' : S.claude.ok ? 'on' : '') }),
        running.length ? `Claude working: ${running.map((c) => c.title).join(', ')}` : S.claude.ok ? 'Claude Code ready' : S.claude.checked ? 'Claude Code not found' : 'Checking Claude Code'),
      h('span', { class: 'grow' }),
      next ? h('button', { class: 'slink', type: 'button', onclick: () => { S.cal.sel = next.id; S.calTab = 'event'; go('calendar'); } },
        'Next: ' + (next.allDay ? fmtDay(parseWhen(next.start, true)) : fmtShort(new Date(next.start))) + ' · ' + next.title) : null,
      S.google.connected ? h('button', { class: 'slink', type: 'button', onclick: () => go('mail') }, `Mail ${unread}`) : null,
      h('button', { class: 'slink', type: 'button', onclick: () => { S.setSec = 'google'; go('settings'); } },
        h('span', { class: 'dot ' + (S.google.connected ? 'on' : '') }), S.google.connected ? (S.google.email || 'Google connected') : 'Google not connected'),
      h('button', { class: 'st', type: 'button', title: 'Typing sounds', 'aria-label': 'Typing sounds', 'aria-pressed': String(!!S.settings.keySounds), onclick: () => saveSetting({ keySounds: !S.settings.keySounds }) }, icon('kb', 18)),
      h('button', { class: 'st', type: 'button', title: 'Click sounds', 'aria-label': 'Click sounds', 'aria-pressed': String(!!S.settings.sounds), onclick: () => saveSetting({ sounds: !S.settings.sounds }) }, icon('speaker', 18)),
    );
  }

  async function saveSetting(patch) {
    try { S.settings = await call('settings:set', patch); } catch (e) { toast(e.message, true); }
    render();
  }

  function Screen() {
    switch (S.screen) {
      case 'claude': return ClaudeScreen();
      case 'calendar': return CalendarScreen();
      case 'tasks': return TasksScreen();
      case 'mail': return MailScreen();
      case 'settings': return SettingsScreen();
      default: return HomeScreen();
    }
  }

  // shared bits
  function Sheet(...kids) { return h('section', { class: 'sheet paper' }, ...kids); }
  function Panel(tabs, active, onTab, right, ...body) {
    return h('section', { class: 'panel dark' },
      h('div', { class: 'ptabs', role: 'tablist' },
        tabs.map((t) => h('button', { class: 'ptab', role: 'tab', type: 'button', 'aria-selected': String(t.id === active), onclick: () => onTab(t.id) }, t.label, t.n ? h('span', { class: 'n' }, t.n) : null)),
        right ? h('div', { class: 'right' }, right) : null),
      h('div', { class: 'pbody' }, ...body));
  }
  function NeedGoogle(what) {
    return h('div', { class: 'empty' },
      h('p', null, S.google.hasClient ? `Sign in to Google to see your ${what}.` : `Connect your Google account to see your ${what}. It takes a one-time setup (about 5 minutes).`),
      h('button', { class: 'gbtn', type: 'button', onclick: () => { S.setSec = 'google'; go('settings'); } }, 'Open Google setup'));
  }
  const Loading = (t) => h('div', { class: 'empty' }, h('span', { class: 'spin' }), ' ', t || 'Loading…');
  const Err = (t, retry) => h('div', { class: 'empty', style: 'color:#7a1a10' }, t, ' ', retry ? h('button', { class: 'gbtn sm', type: 'button', onclick: retry }, 'Try again') : null);

  // ---------- data loading ----------
  function loadFor(screen) {
    if (screen === 'home') { loadCal(); loadTasks(); loadMail(); }
    if (screen === 'calendar') loadCal();
    if (screen === 'tasks') loadTasks();
    if (screen === 'mail') loadMail();
  }

  async function loadCal(force) {
    if (!S.google.connected || S.cal.loading) return;
    if (!force && S.cal.events && Date.now() - S.cal.loadedAt < 120000) return;
    S.cal.loading = true; S.cal.err = ''; render();
    try { S.cal.events = await call('cal:events', { days: 42 }); S.cal.loadedAt = Date.now(); } catch (e) { S.cal.err = e.message; }
    S.cal.loading = false; render();
  }

  async function loadTasks(force) {
    if (!S.google.connected || S.tasks.loading) return;
    if (!force && S.tasks.items) return;
    S.tasks.loading = true; S.tasks.err = ''; render();
    try {
      if (!S.tasks.lists || force) S.tasks.lists = await call('tasks:lists');
      if (!S.tasks.listId || !S.tasks.lists.find((l) => l.id === S.tasks.listId)) S.tasks.listId = S.tasks.lists[0] ? S.tasks.lists[0].id : null;
      S.tasks.items = S.tasks.listId ? await call('tasks:list', S.tasks.listId) : [];
    } catch (e) { S.tasks.err = e.message; }
    S.tasks.loading = false; render();
  }

  async function loadMail(force) {
    if (!S.google.connected || S.mail.loading) return;
    if (!force && S.mail.items && Date.now() - S.mail.loadedAt < 60000) return;
    S.mail.loading = true; S.mail.err = ''; render();
    try { S.mail.items = await call('mail:inbox', { label: S.mail.label, q: S.mail.q }); S.mail.loadedAt = Date.now(); } catch (e) { S.mail.err = e.message; }
    S.mail.loading = false; render();
  }

  function upcoming() {
    const now = Date.now();
    return (S.cal.events || []).filter((e) => parseWhen(e.end || e.start, e.allDay).getTime() > now);
  }
  function dueTasks() {
    const end = new Date(); end.setHours(23, 59, 59, 999);
    // Google stores task due dates as midnight UTC of that day.
    return (S.tasks.items || []).filter((t) => !t.done && t.due && new Date(t.due.slice(0, 10) + 'T00:00:00') <= end);
  }

  // =====================================================================
  // HOME
  // =====================================================================
  function HomeScreen() {
    const today = new Date();
    const evToday = (S.cal.events || []).filter((e) => sameDay(parseWhen(e.start, e.allDay), today));
    const due = dueTasks();
    const recent = S.chats.slice(0, 6);
    const sheet = Sheet(
      h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Today'), h('span', { class: 'count' }, today.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))),
      h('div', { class: 'list', 'data-scroll': 'home-list' },
        h('div', { class: 'fold today' }, 'Calendar'),
        !S.google.connected ? h('div', { class: 'empty' }, 'Google not connected.') :
          S.cal.events === null ? Loading() :
            evToday.length ? evToday.map((e) => h('div', { class: 'row', onclick: () => { S.cal.sel = e.id; S.calTab = 'event'; go('calendar'); } },
              h('span'), icon('cal', 16), h('span', { class: 'nm' }, e.title), h('span', { class: 'meta time' }, e.allDay ? 'All day' : fmtTime(new Date(e.start))), h('span'))) :
              h('div', { class: 'empty' }, 'Nothing on the calendar today.'),
        h('div', { class: 'fold' }, 'Tasks due'),
        !S.google.connected ? null : S.tasks.items === null ? Loading() :
          due.length ? due.map((t) => h('div', { class: 'row', onclick: () => { S.tasks.sel = t.id; go('tasks'); } },
            h('span'), icon('tasks', 16), h('span', { class: 'nm' }, t.title), h('span', { class: 'meta', style: 'color:#b3261e' }, fmtDate(t.due)), h('span'))) :
            h('div', { class: 'empty' }, 'No tasks due.'),
        h('div', { class: 'fold' }, 'Claude chats'),
        recent.length ? recent.map((c) => h('div', { class: 'row', onclick: () => { S.selChat = c.id; go('claude'); } },
          h('span', null, c.running ? h('span', { class: 'dot busy' }) : null), icon('chat', 16), h('span', { class: 'nm' }, c.title), h('span', { class: 'meta' }, c.updated ? ago(c.updated) : ''), h('span'))) :
          h('div', { class: 'empty' }, 'No chats yet.'),
      ),
    );
    const unread = (S.mail.items || []).filter((m) => m.unread).slice(0, 7);
    const up = upcoming().slice(0, 7);
    const card = (title, stamp, ...kids) => h('div', { class: 'wcard card' }, h('div', { style: 'display:flex;align-items:center;gap:10px;margin-bottom:6px' }, h('h3', { class: 'hd' }, title), stamp ? h('span', { class: 'stamp' }, stamp) : null), ...kids);
    const panel = Panel([{ id: 'desk', label: 'Desk' }], 'desk', () => {}, h('button', { class: 'gbtn sm', type: 'button', onclick: () => { loadCal(true); loadTasks(true); loadMail(true); } }, icon('refresh', 14), 'Refresh'),
      h('div', { class: 'home scroll', style: 'flex:1;min-height:0;padding:4px 4px 8px' },
        card('Up next', null, !S.google.connected ? NeedGoogle('calendar') : up.length ? up.map((e) => {
          const d = parseWhen(e.start, e.allDay);
          return h('div', { class: 'hrow', onclick: () => { S.cal.sel = e.id; S.calTab = 'event'; go('calendar'); } },
            h('span', { class: 't time' }, e.allDay ? 'All day' : fmtTime(d)), h('span', { class: 'n' }, e.title), h('span', { style: 'font-size:14px;color:#6b6655' }, fmtDay(d)));
        }) : h('div', { class: 'empty' }, S.cal.events ? 'Nothing coming up.' : 'Loading…')),
        card('Mail', unread.length ? `${unread.length} unread` : null, !S.google.connected ? NeedGoogle('mail') : unread.length ? unread.map((m) => h('div', { class: 'hrow', onclick: () => { openMail(m); go('mail'); } },
          h('span', { class: 't', style: 'width:110px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, nameOf(m.from)), h('span', { class: 'n' }, decodeEntities(m.subject)))) :
          h('div', { class: 'empty' }, S.mail.items ? 'Inbox zero on unread.' : 'Loading…')),
        card('Tasks', due.length ? `${due.length} due` : null, !S.google.connected ? NeedGoogle('tasks') :
          (S.tasks.items || []).filter((t) => !t.done).slice(0, 7).map((t) => h('div', { class: 'hrow', onclick: () => { S.tasks.sel = t.id; go('tasks'); } },
            h('span', { class: 't' }, t.due ? fmtDate(t.due) : ''), h('span', { class: 'n' }, t.title))),
          S.google.connected && S.tasks.items && !S.tasks.items.filter((t) => !t.done).length ? h('div', { class: 'empty' }, 'All done.') : null),
        card('Claude', S.chats.some((c) => c.running) ? 'working' : null,
          S.chats.slice(0, 7).map((c) => h('div', { class: 'hrow', onclick: () => { S.selChat = c.id; go('claude'); } },
            h('span', { class: 't' }, c.running ? 'working' : c.updated ? ago(c.updated) : ''), h('span', { class: 'n' }, c.title))),
          h('div', { class: 'btnrow' }, h('button', { class: 'gbtn', type: 'button', onclick: () => newChat() }, icon('plus', 16), 'New Claude chat'))),
      ));
    return [sheet, panel];
  }

  // =====================================================================
  // CLAUDE CODE
  // =====================================================================
  const chat = () => S.chats.find((c) => c.id === S.selChat) || null;

  let saveTimer = null;
  function saveChats() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const clean = S.chats.map((c) => ({ ...c, running: false, runId: undefined }));
      desk['chats:save'](clean);
    }, 400);
  }

  async function newChat(cwd) {
    if (!cwd) {
      const last = S.chats.find((c) => c.cwd);
      cwd = last ? last.cwd : '';
    }
    const c = { id: uid(), title: 'New chat', cwd: cwd || '', sessionId: '', created: Date.now(), updated: Date.now(), items: [] };
    S.chats.unshift(c);
    S.selChat = c.id;
    S.selFile = null;
    saveChats();
    if (S.screen !== 'claude') go('claude'); else render();
    if (!c.cwd) pickFolder(c);
    setTimeout(() => { const t = document.getElementById('composer'); if (t) t.focus(); }, 60);
  }

  async function pickFolder(c) {
    if (c.sessionId) {
      toast('This chat already started in its folder. Start a new chat for a different folder.', true);
      return;
    }
    const p = await call('chats:pickFolder').catch((e) => { toast(e.message, true); return ''; });
    if (p) { c.cwd = p; saveChats(); render(); }
  }

  async function send() {
    const c = chat();
    if (!c) return;
    const text = (S.drafts[c.id] || '').trim();
    if (!text || c.running) return;
    if (!c.cwd) { toast('Pick a working folder for this chat first.', true); pickFolder(c); return; }
    c.items.push({ kind: 'user', text });
    if (c.title === 'New chat') c.title = text.replace(/\s+/g, ' ').slice(0, 48);
    S.drafts[c.id] = '';
    c.running = true;
    c.updated = Date.now();
    render();
    try {
      c.runId = await call('claude:send', { chatId: c.id, prompt: text, cwd: c.cwd, resumeId: c.sessionId || undefined });
    } catch (e) {
      c.running = false;
      c.items.push({ kind: 'err', text: e.message });
      render();
    }
    saveChats();
  }

  function onClaudeEvent(ev) {
    const c = S.chats.find((x) => x.id === ev.chatId);
    if (!c) return;
    if (ev.type === 'init') {
      if (ev.sessionId) c.sessionId = ev.sessionId;
    } else if (ev.type === 'delta') {
      let it = c.items.find((i) => i.kind === 'text' && i.key === ev.key);
      if (!it) { it = { kind: 'text', key: ev.key, text: '' }; c.items.push(it); }
      it.text += ev.text;
    } else if (ev.type === 'tool') {
      c.items.push({ kind: 'tool', id: ev.id, name: ev.name, input: ev.input });
      if (isEdit(ev.name) && ev.input && ev.input.file_path) S.selFile = ev.input.file_path;
    } else if (ev.type === 'tool_result') {
      const t = c.items.find((i) => i.kind === 'tool' && i.id === ev.id);
      if (t) { t.result = ev.text; t.isError = ev.isError; }
    } else if (ev.type === 'done') {
      c.running = false;
      c.runId = undefined;
      if (ev.sessionId) c.sessionId = ev.sessionId;
      if (ev.cancelled) c.items.push({ kind: 'note', text: 'Stopped.' });
      else if (ev.isError) c.items.push({ kind: 'err', text: ev.error || 'Claude Code reported an error.' });
      const denied = [...new Set(ev.denials || [])];
      if (denied.length) c.items.push({ kind: 'note', text: `Blocked by your permission mode: ${denied.join(', ')}. Change it in Settings > Claude Code if you want Claude to run these.` });
      c.updated = Date.now();
      if (S.settings.sounds && !ev.cancelled) window.Sounds.key('Enter');
      saveChats();
    }
    render();
  }

  const isEdit = (n) => ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(n);
  function changesOf(c) {
    const map = new Map();
    for (const it of (c ? c.items : [])) {
      if (it.kind !== 'tool' || !isEdit(it.name) || !it.input) continue;
      const f = it.input.file_path || it.input.notebook_path;
      if (!f) continue;
      if (!map.has(f)) map.set(f, []);
      map.get(f).push(it);
    }
    return map;
  }

  function toolArg(t) {
    const i = t.input || {};
    return i.command || i.file_path || i.notebook_path || i.pattern || i.url || i.query || i.description || i.prompt || '';
  }

  function ClaudeScreen() {
    const c = chat();
    const q = S.chatFilter.toLowerCase();
    const list = S.chats.filter((x) => !q || x.title.toLowerCase().includes(q));
    const running = S.chats.filter((x) => x.running).length;
    const changes = changesOf(c);
    const files = [...changes.keys()];
    const curFile = S.selFile && changes.has(S.selFile) ? S.selFile : files[files.length - 1];

    const sheet = Sheet(
      h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Claude'),
        h('span', { class: 'count', title: 'Chats' }, icon('chat', 15), S.chats.length),
        running ? h('span', { class: 'count', title: 'Working' }, h('span', { class: 'dot busy' }), running) : null),
      h('div', { style: 'display:flex;gap:8px;margin-top:4px' },
        h('input', { id: 'chat-filter', class: 'field', style: 'flex:1;min-width:0', placeholder: 'Filter chats…', value: S.chatFilter, oninput: (e) => { S.chatFilter = e.target.value; render(); } }),
        h('button', { class: 'arr', style: 'width:34px;height:34px', type: 'button', title: 'New chat', 'aria-label': 'New chat', onclick: () => newChat() }, icon('plus', 16))),
      h('div', { class: 'list', 'data-scroll': 'chat-list' },
        list.length ? list.map((x) => {
          const selected = c && x.id === c.id;
          const ix = S.chats.indexOf(x);
          return h('div', { class: 'row' + (selected ? ' sel' : ''), onclick: () => { S.selChat = x.id; S.selFile = null; render(); } },
            selected ? h('button', { class: 'arr', type: 'button', 'aria-label': 'Previous chat', disabled: ix <= 0, onclick: (e) => { e.stopPropagation(); if (ix > 0) { S.selChat = S.chats[ix - 1].id; render(); } } }, icon('left', 14)) : h('span', null, x.running ? h('span', { class: 'dot busy' }) : null),
            icon('chat', 16),
            h('span', { class: 'nm' }, x.title, h('span', { class: 'sub' }, x.cwd ? baseName(x.cwd) : 'no folder')),
            h('span', { class: 'meta' }, x.running ? 'working' : x.updated ? ago(x.updated) : ''),
            selected ? h('button', { class: 'arr', type: 'button', 'aria-label': 'Next chat', disabled: ix >= S.chats.length - 1, onclick: (e) => { e.stopPropagation(); if (ix < S.chats.length - 1) { S.selChat = S.chats[ix + 1].id; render(); } } }, icon('right', 14)) : h('span'));
        }) : h('div', { class: 'empty' }, S.chats.length ? 'No chats match.' : 'No chats yet. Press + to start one in a project folder.')),
      h('div', { class: 'divider' }),
      h('div', { class: 'lower' },
        h('div', { class: 'sh-head', style: 'min-height:30px' },
          h('h1', { class: 'hd', style: 'font-size:20px;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, curFile ? baseName(curFile) : 'Changes'),
          ['changes', 'code'].map((t) => h('button', { class: 'mode', type: 'button', 'aria-pressed': String(S.lowerTab === t), onclick: () => { S.lowerTab = t; render(); } }, t === 'changes' ? `Changes ${files.length || ''}` : 'Code'))),
        !c ? h('div', { class: 'empty' }, 'Files Claude edits show up here.') :
          S.lowerTab === 'changes' ? h('div', { class: 'list', 'data-scroll': 'files' },
            files.length ? files.map((f) => h('div', { class: 'row' + (f === curFile ? ' sel' : ''), onclick: () => { S.selFile = f; S.lowerTab = 'code'; render(); } },
              h('span'), icon('file', 16), h('span', { class: 'nm', title: f }, baseName(f), h('span', { class: 'sub' }, f)), h('span', { class: 'meta' }, changes.get(f).length + '×'), h('span'))) :
              h('div', { class: 'empty' }, 'No file changes in this chat yet.')) :
            h('div', { class: 'pv', 'data-scroll': 'code' }, curFile ? CodeView(changes.get(curFile)) : h('div', { class: 'empty' }, 'No file changes yet.')),
        c && c.cwd ? h('div', { style: 'display:flex;gap:6px;margin-top:8px' },
          h('button', { class: 'gbtn sm', type: 'button', onclick: () => desk['open:folder'](c.cwd) }, icon('folder', 14), 'Open folder')) : null,
      ),
    );

    let body;
    if (!c) {
      body = h('div', { class: 'empty light' },
        h('p', null, 'Each chat runs Claude Code on your computer, in a folder you pick. Claude can read and edit files there.'),
        h('button', { class: 'gbtn', type: 'button', onclick: () => newChat() }, icon('plus', 16), 'New chat'),
        S.claude.checked && !S.claude.ok ? h('p', { class: 'bad' }, S.claude.error) : null);
    } else {
      const items = [];
      for (const it of c.items) {
        if (it.kind === 'user') items.push(h('div', { class: 'msg u' }, h('div', { class: 'who' }, 'You'), it.text));
        else if (it.kind === 'text') items.push(h('div', { class: 'msg c' }, h('div', { class: 'who' }, 'Claude'), h('div', { class: 'md', html: window.md(it.text) })));
        else if (it.kind === 'tool') {
          const open = !!S.openTools[it.id];
          items.push(h('button', { class: 'tool', type: 'button', 'aria-expanded': String(open), onclick: () => { S.openTools[it.id] = !open; render(); } },
            h('span', { class: 'ic' + (it.result === undefined ? ' wait' : it.isError ? ' err' : '') }, it.result === undefined ? h('span', { class: 'spin', style: 'width:11px;height:11px' }) : icon(it.isError ? 'x' : 'check', 14)),
            h('span', { class: 'tn' }, it.name), h('span', { class: 'ta' }, toolArg(it)), icon(open ? 'up' : 'down', 14)));
          if (open) items.push(h('div', { class: 'tool-out' + (it.isError ? ' err' : '') }, it.result !== undefined ? (it.result || '(no output)') : JSON.stringify(it.input, null, 2)));
        } else if (it.kind === 'err') items.push(h('div', { class: 'msg err' }, it.text));
        else if (it.kind === 'note') items.push(h('div', { class: 'msg note' }, it.text));
      }
      if (c.running) items.push(h('div', { class: 'typing' }, h('i'), h('i'), h('i'), ' Claude is working'));
      if (!c.items.length) items.push(h('div', { class: 'empty light' }, c.cwd ? `Ready in ${c.cwd}. What should we work on?` : 'Pick a folder, then type what you want done.'));

      body = h('div', { style: 'display:flex;flex-direction:column;flex:1;min-height:0' },
        h('div', { class: 'ph' },
          h('input', { id: 'chat-title', class: 'ttl', value: c.title, 'aria-label': 'Chat title', oninput: (e) => { c.title = e.target.value || 'Untitled'; saveChats(); }, onchange: () => render() }),
          h('button', { class: 'folderbtn', type: 'button', title: c.cwd || 'Pick folder', onclick: () => pickFolder(c) }, icon('folder', 15), h('span', null, c.cwd ? '\u200E' + c.cwd + '\u200E' : 'Pick a folder…'))),
        h('div', { class: 'log scroll', 'data-scroll': 'log-' + c.id, 'data-stick': '1' }, items),
        h('div', { class: 'composer' },
          h('label', { for: 'composer', class: 'vh' }, 'Message Claude'),
          h('textarea', {
            id: 'composer', class: 'field', rows: 1, placeholder: c.running ? 'Claude is working…' : 'Message Claude…  (Enter to send, Shift+Enter for a new line)',
            value: S.drafts[c.id] || '',
            oninput: (e) => { S.drafts[c.id] = e.target.value; autosize(e.target); },
            onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } },
          }),
          c.running ? h('button', { class: 'gbtn round warn', type: 'button', onclick: () => desk['claude:cancel'](c.id) }, icon('stop', 14), 'Stop') :
            h('button', { class: 'gbtn round', type: 'button', onclick: send }, 'Send')),
      );
    }
    const panel = Panel([{ id: 'chat', label: 'Chat' }], 'chat', () => {},
      c ? h('button', { class: 'x', type: 'button', title: 'Delete chat', 'aria-label': 'Delete chat', onclick: () => deleteChat(c) }, icon('trash', 16)) : null, body);
    return [sheet, panel];
  }

  function deleteChat(c) {
    if (c.running) { toast('Stop Claude before deleting this chat.', true); return; }
    if (!confirmInline(c.id)) return;
    S.chats = S.chats.filter((x) => x.id !== c.id);
    S.selChat = S.chats[0] ? S.chats[0].id : null;
    saveChats();
    toast('Chat deleted from this app. Claude Code still keeps its own session history.');
  }
  // Second click within 3 s confirms (no blocking dialogs).
  const armed = {};
  function confirmInline(key) {
    if (armed[key] && Date.now() - armed[key] < 3000) { delete armed[key]; return true; }
    armed[key] = Date.now();
    toast('Click again to confirm.');
    return false;
  }

  function autosize(el) { el.style.height = 'auto'; el.style.height = Math.min(200, el.scrollHeight + 2) + 'px'; }

  function CodeView(edits) {
    const rows = [];
    const push = (cls, ln, text) => rows.push(h('div', { class: cls }, h('span', { class: 'ln' }, ln), text));
    const last = edits[edits.length - 1];
    const i = last.input || {};
    if (last.name === 'Write') {
      String(i.content || '').split('\n').forEach((l, n) => push('', n + 1, l));
    } else {
      const pairs = last.name === 'MultiEdit' ? (i.edits || []) : [{ old_string: i.old_string, new_string: i.new_string || i.new_source }];
      pairs.forEach((p, k) => {
        if (k) push('', '', '···');
        String(p.old_string || '').split('\n').forEach((l) => { if (p.old_string) push('del', '−', l); });
        String(p.new_string || '').split('\n').forEach((l) => push('add', '+', l));
      });
    }
    return h('div', { class: 'code' }, h('div', { style: 'padding:2px 8px 6px;font-family:Barlow Condensed;font-size:14px;color:#5d5848;white-space:normal' },
      `${last.name} · edit ${edits.length} of ${edits.length}` + (last.result === undefined ? ' · in progress' : last.isError ? ' · failed' : '')), rows);
  }

  // =====================================================================
  // CALENDAR
  // =====================================================================
  function CalendarScreen() {
    if (!S.google.connected) return [Sheet(h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Calendar')), NeedGoogle('calendar')), Panel([{ id: 'x', label: 'Event' }], 'x', () => {}, null)];
    const evs = S.cal.events || [];
    const shown = S.cal.day ? evs.filter((e) => sameDay(parseWhen(e.start, e.allDay), S.cal.day)) : evs.filter((e) => parseWhen(e.end || e.start, e.allDay) > new Date(new Date().setHours(0, 0, 0, 0)));
    const groups = [];
    for (const e of shown) {
      const d = parseWhen(e.start, e.allDay);
      const k = dayKey(d);
      let g = groups.find((x) => x.k === k);
      if (!g) { g = { k, d, items: [] }; groups.push(g); }
      g.items.push(e);
    }
    const sel = evs.find((e) => e.id === S.cal.sel) || upcoming()[0] || null;
    const todayCount = evs.filter((e) => sameDay(parseWhen(e.start, e.allDay), new Date())).length;

    const sheet = Sheet(
      h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Calendar'), h('span', { class: 'count', title: 'Today' }, icon('cal', 15), todayCount),
        h('span', { style: 'flex:1' }),
        S.cal.day ? h('button', { class: 'mode', type: 'button', onclick: () => { S.cal.day = null; render(); } }, 'Show all') : null,
        h('button', { class: 'arr', style: 'width:30px;height:30px', type: 'button', title: 'Refresh', 'aria-label': 'Refresh', onclick: () => loadCal(true) }, S.cal.loading ? h('span', { class: 'spin', style: 'width:12px;height:12px' }) : icon('refresh', 14))),
      h('div', { class: 'list', 'data-scroll': 'cal-list' },
        S.cal.err ? Err(S.cal.err, () => loadCal(true)) : S.cal.events === null ? Loading() :
          groups.length ? groups.map((g) => [
            h('div', { class: 'fold' + (sameDay(g.d, new Date()) ? ' today' : '') }, fmtDay(g.d)),
            g.items.map((e) => h('div', { class: 'row' + (sel && sel.id === e.id ? ' sel' : ''), onclick: () => { S.cal.sel = e.id; S.calTab = 'event'; render(); } },
              h('span'), icon(e.meet ? 'chat' : 'cal', 16),
              h('span', { class: 'nm' }, e.title, e.location ? h('span', { class: 'sub' }, e.location) : null),
              h('span', { class: 'meta time' }, e.allDay ? 'All day' : `${fmtTime(new Date(e.start))}`), h('span'))),
          ]) : h('div', { class: 'empty' }, S.cal.day ? 'Nothing on this day.' : 'Nothing in the next 6 weeks.')),
      h('div', { class: 'divider' }),
      MiniMonth(evs),
    );

    let body;
    if (S.calTab === 'new') {
      body = h('div', { class: 'wcard card', style: 'max-width:640px' },
        h('h3', { class: 'hd' }, 'New event'),
        h('p', { class: 'prose', style: 'margin:4px 0 10px;white-space:normal' }, 'Type it the way you would say it. Google works out the date and time, for example "Dentist Tuesday 3pm" or "Team lunch Dec 22 12:30-1:30".'),
        h('div', { style: 'display:flex;gap:8px' },
          h('input', { id: 'quick', class: 'field', style: 'flex:1', placeholder: 'Lunch with Sam Friday 1pm', value: S.quick, oninput: (e) => { S.quick = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') quickAdd(); } }),
          h('button', { class: 'gbtn round', type: 'button', disabled: S.busy.quick, onclick: quickAdd }, S.busy.quick ? h('span', { class: 'spin' }) : 'Add')));
    } else if (!sel) {
      body = h('div', { class: 'empty light' }, 'Pick an event on the left.');
    } else {
      const s = parseWhen(sel.start, sel.allDay); const e = parseWhen(sel.end, sel.allDay);
      const when = sel.allDay ? fmtDay(s) + ' · all day' : `${fmtDay(s)} · ${fmtTime(s)} – ${fmtTime(e)}`;
      body = h('div', { class: 'scroll', style: 'flex:1;min-height:0' }, h('div', { class: 'wcard card', style: 'max-width:760px' },
        h('h3', { class: 'hd selectable' }, sel.title),
        h('div', { class: 'kv' },
          h('span', { class: 'k' }, 'When'), h('span', { class: 'v' }, when),
          sel.location ? [h('span', { class: 'k' }, 'Where'), h('span', { class: 'v selectable' }, sel.location)] : null,
          sel.attendees.length ? [h('span', { class: 'k' }, 'Guests'), h('span', { class: 'v selectable' }, sel.attendees.join(', '))] : null),
        sel.description ? h('div', { class: 'prose', style: 'margin-top:8px;padding-top:10px;border-top:1px solid rgba(0,0,0,.12)' }, decodeEntities(sel.description.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))) : null,
        h('div', { class: 'btnrow' },
          sel.meet ? h('button', { class: 'gbtn', type: 'button', onclick: () => desk['open:url'](sel.meet) }, 'Join video call') : null,
          sel.link ? h('button', { class: 'gbtn', type: 'button', onclick: () => desk['open:url'](sel.link) }, icon('ext', 14), 'Open in Google Calendar') : null,
          h('button', { class: 'gbtn warn', type: 'button', onclick: () => deleteEvent(sel) }, icon('trash', 14), 'Delete'))));
    }
    const panel = Panel([{ id: 'event', label: 'Event' }, { id: 'new', label: 'New event' }], S.calTab, (t) => { S.calTab = t; render(); }, null, body);
    return [sheet, panel];
  }

  function MiniMonth(evs) {
    const today = new Date();
    const base = S.cal.month || new Date(today.getFullYear(), today.getMonth(), 1);
    const first = new Date(base.getFullYear(), base.getMonth(), 1);
    const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7)); // weeks start Monday
    const has = new Set(evs.map((e) => dayKey(parseWhen(e.start, e.allDay))));
    const cells = [];
    const weeks = Math.ceil(((first.getDay() + 6) % 7 + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const cls = [d.getMonth() !== first.getMonth() ? 'out' : '', sameDay(d, today) ? 'today' : '', S.cal.day && sameDay(d, S.cal.day) ? 'sel' : '', has.has(dayKey(d)) ? 'has' : ''].join(' ');
      cells.push(h('button', { type: 'button', class: cls, 'aria-label': d.toDateString(), onclick: () => { S.cal.day = S.cal.day && sameDay(S.cal.day, d) ? null : d; render(); } }, d.getDate()));
    }
    const shift = (n) => { S.cal.month = new Date(first.getFullYear(), first.getMonth() + n, 1); render(); };
    return h('div', { class: 'lower', style: 'flex:none' },
      h('div', { class: 'sh-head', style: 'min-height:30px' },
        h('button', { class: 'arr', type: 'button', 'aria-label': 'Previous month', onclick: () => shift(-1) }, icon('left', 14)),
        h('h1', { class: 'hd', style: 'font-size:19px;flex:1;text-align:center' }, first.toLocaleDateString([], { month: 'long', year: 'numeric' })),
        h('button', { class: 'arr', type: 'button', 'aria-label': 'Next month', onclick: () => shift(1) }, icon('right', 14))),
      h('div', { class: 'mini' }, ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => h('span', { class: 'dh' }, x)), cells));
  }

  function quickAdd() {
    const text = S.quick.trim();
    if (!text) return;
    busy('quick', async () => {
      const ev = await call('cal:quickAdd', text);
      S.quick = '';
      await loadCal(true);
      S.cal.sel = ev && ev.id; S.calTab = 'event';
      toast('Event added.');
    });
  }

  function deleteEvent(ev) {
    if (!confirmInline('ev' + ev.id)) return;
    busy('delev', async () => {
      await call('cal:delete', ev.id);
      S.cal.sel = null;
      await loadCal(true);
      toast('Event deleted.');
    });
  }

  // =====================================================================
  // TASKS (Google Tasks)
  // =====================================================================
  function TasksScreen() {
    if (!S.google.connected) return [Sheet(h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Tasks')), NeedGoogle('tasks')), Panel([{ id: 'x', label: 'Task' }], 'x', () => {}, null)];
    const lists = S.tasks.lists || [];
    const li = lists.findIndex((l) => l.id === S.tasks.listId);
    const items = S.tasks.items || [];
    const open = items.filter((t) => !t.done);
    const done = items.filter((t) => t.done);
    const sel = items.find((t) => t.id === S.tasks.sel) || null;
    const switchList = (n) => { const l = lists[li + n]; if (!l) return; S.tasks.listId = l.id; S.tasks.items = null; S.tasks.sel = null; loadTasks(); render(); };
    const row = (t) => h('div', { class: 'row' + (t.done ? ' done' : '') + (sel && sel.id === t.id ? ' sel' : ''), onclick: () => { S.tasks.sel = t.id; render(); } },
      h('span'),
      h('input', { type: 'checkbox', class: 'chk', checked: t.done, 'aria-label': 'Done', onclick: (e) => e.stopPropagation(), onchange: (e) => toggleTask(t, e.target.checked) }),
      h('span', { class: 'nm' }, t.title, t.notes ? h('span', { class: 'sub' }, t.notes.split('\n')[0]) : null),
      h('span', { class: 'meta', style: !t.done && dueTasks().includes(t) ? 'color:#b3261e' : '' }, t.due ? fmtDate(t.due) : ''), h('span'));

    const sheet = Sheet(
      h('div', { class: 'sh-head' },
        h('button', { class: 'arr', type: 'button', 'aria-label': 'Previous list', disabled: li <= 0, onclick: () => switchList(-1) }, icon('left', 14)),
        h('h1', { class: 'hd', style: 'flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, li >= 0 ? lists[li].title : 'Tasks'),
        h('span', { class: 'count', title: 'Open' }, icon('tasks', 15), open.length),
        h('button', { class: 'arr', type: 'button', 'aria-label': 'Next list', disabled: li < 0 || li >= lists.length - 1, onclick: () => switchList(1) }, icon('right', 14)),
        h('button', { class: 'arr', style: 'width:30px;height:30px', type: 'button', title: 'Refresh', 'aria-label': 'Refresh', onclick: () => { S.tasks.items = null; loadTasks(true); } }, S.tasks.loading ? h('span', { class: 'spin', style: 'width:12px;height:12px' }) : icon('refresh', 14))),
      lists.length > 1 ? h('div', { style: 'font-size:14px;color:#4d4734' }, `List ${li + 1} of ${lists.length}`) : null,
      h('div', { class: 'list', 'data-scroll': 'task-list' },
        S.tasks.err ? Err(S.tasks.err, () => loadTasks(true)) : S.tasks.items === null ? Loading() : [
          open.length ? open.map(row) : h('div', { class: 'empty' }, 'Nothing open. Nice.'),
          done.length ? [h('div', { class: 'fold' }, `Done (${done.length})`), done.slice(0, 30).map(row)] : null,
        ]),
      h('div', { class: 'divider' }),
      h('div', { style: 'display:flex;flex-direction:column;gap:6px' },
        h('h1', { class: 'hd', style: 'font-size:19px;margin:0' }, 'Add a task'),
        h('input', { id: 'nt-title', class: 'field', placeholder: 'What needs doing?', value: S.newTask.title, oninput: (e) => { S.newTask.title = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') addTask(); } }),
        h('div', { style: 'display:flex;gap:6px' },
          h('label', { class: 'vh', for: 'nt-due' }, 'Due date'),
          h('input', { id: 'nt-due', class: 'field', type: 'date', style: 'flex:1', value: S.newTask.due, oninput: (e) => { S.newTask.due = e.target.value; } }),
          h('button', { class: 'gbtn round', type: 'button', disabled: S.busy.addTask || !S.tasks.listId, onclick: addTask }, S.busy.addTask ? h('span', { class: 'spin' }) : 'Add'))),
    );

    const body = !sel ? h('div', { class: 'empty light' }, 'Pick a task on the left, or add one at the bottom left.') :
      h('div', { class: 'wcard card', style: 'max-width:700px' },
        h('div', { style: 'display:flex;align-items:center;gap:10px' }, h('h3', { class: 'hd selectable', style: 'flex:1' }, sel.title), sel.done ? h('span', { class: 'stamp', style: 'color:#4f6a2a' }, 'Done') : null),
        h('div', { class: 'kv' },
          h('span', { class: 'k' }, 'Due'), h('span', { class: 'v' }, sel.due ? new Date(sel.due.slice(0, 10) + 'T00:00:00').toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) : 'No date'),
          h('span', { class: 'k' }, 'List'), h('span', { class: 'v' }, li >= 0 ? lists[li].title : '')),
        sel.notes ? h('div', { class: 'prose' }, sel.notes) : null,
        h('div', { class: 'btnrow' },
          h('button', { class: 'gbtn', type: 'button', onclick: () => toggleTask(sel, !sel.done) }, icon('check', 14), sel.done ? 'Mark not done' : 'Mark done'),
          h('button', { class: 'gbtn warn', type: 'button', onclick: () => deleteTask(sel) }, icon('trash', 14), 'Delete')));
    return [sheet, Panel([{ id: 'task', label: 'Task' }], 'task', () => {}, null, body)];
  }

  function addTask() {
    const t = { title: S.newTask.title.trim(), due: S.newTask.due };
    if (!t.title) return;
    busy('addTask', async () => {
      const r = await call('tasks:add', S.tasks.listId, t);
      S.newTask = { title: '', due: '' };
      S.tasks.items = [{ id: r.id, title: r.title, notes: r.notes || '', due: r.due || '', done: false }, ...(S.tasks.items || [])];
      S.tasks.sel = r.id;
    });
  }
  function toggleTask(t, done) {
    const prev = t.done;
    t.done = done; render();
    call('tasks:done', S.tasks.listId, t.id, done).catch((e) => { t.done = prev; toast(e.message, true); render(); });
  }
  function deleteTask(t) {
    if (!confirmInline('task' + t.id)) return;
    busy('delTask', async () => {
      await call('tasks:delete', S.tasks.listId, t.id);
      S.tasks.items = S.tasks.items.filter((x) => x.id !== t.id);
      S.tasks.sel = null;
    });
  }

  // =====================================================================
  // MAIL (Gmail)
  // =====================================================================
  function openMail(m) {
    S.mail.sel = m.id; S.mailTab = 'read'; S.mail.msg = null; S.mail.msgLoading = true; render();
    call('mail:get', m.id).then((msg) => {
      if (S.mail.sel !== m.id) return;
      S.mail.msg = msg; S.mail.msgLoading = false;
      if (msg.unread) {
        call('mail:modify', m.id, [], ['UNREAD']).then(() => { m.unread = false; render(); }).catch(() => {});
      }
      render();
    }).catch((e) => { S.mail.msgLoading = false; toast(e.message, true); render(); });
  }

  function mailDoc(msg) {
    const head = '<!doctype html><meta charset="utf-8"><base target="_blank"><style>html{background:#fff}body{margin:14px;font:14px/1.5 "Segoe UI",system-ui,sans-serif;color:#222;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre{white-space:pre-wrap;font:inherit}</style>';
    if (msg.html) return head + msg.html.replace(/<script[\s\S]*?<\/script>/gi, '');
    const esc = String(msg.text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return head + '<pre>' + esc + '</pre>';
  }

  function MailScreen() {
    if (!S.google.connected) return [Sheet(h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Mail')), NeedGoogle('mail')), Panel([{ id: 'x', label: 'Read' }], 'x', () => {}, null)];
    const items = S.mail.items || [];
    const unread = items.filter((m) => m.unread).length;
    const setLabel = (l) => { S.mail.label = l; S.mail.items = null; S.mail.sel = null; loadMail(true); render(); };
    const sheet = Sheet(
      h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Mail'), h('span', { class: 'count', title: 'Unread' }, icon('mail', 15), unread),
        h('span', { style: 'flex:1' }),
        [['INBOX', 'Inbox'], ['STARRED', 'Starred'], ['SENT', 'Sent']].map(([id, label]) => h('button', { class: 'mode', type: 'button', 'aria-pressed': String(S.mail.label === id), onclick: () => setLabel(id) }, label)),
        h('button', { class: 'arr', style: 'width:30px;height:30px', type: 'button', title: 'Refresh', 'aria-label': 'Refresh', onclick: () => loadMail(true) }, S.mail.loading ? h('span', { class: 'spin', style: 'width:12px;height:12px' }) : icon('refresh', 14))),
      h('div', { style: 'display:flex;gap:8px;margin-top:4px' },
        h('input', { id: 'mail-q', class: 'field', style: 'flex:1;min-width:0', placeholder: 'Search mail (Enter)…', value: S.mail.q, oninput: (e) => { S.mail.q = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') loadMail(true); } }),
        h('button', { class: 'arr', style: 'width:34px;height:34px', type: 'button', title: 'Write', 'aria-label': 'Write an email', onclick: () => { S.compose = { to: '', subject: '', body: '', threadId: '', inReplyTo: '', references: '' }; S.mailTab = 'write'; render(); } }, icon('plus', 16))),
      h('div', { class: 'list', 'data-scroll': 'mail-list' },
        S.mail.err ? Err(S.mail.err, () => loadMail(true)) : S.mail.items === null ? Loading() :
          items.length ? items.map((m) => h('div', { class: 'row tall' + (m.unread ? ' unread' : '') + (S.mail.sel === m.id ? ' sel' : ''), onclick: () => openMail(m) },
            m.unread ? h('span', { class: 'reddot' }) : h('span'),
            icon(m.starred ? 'star' : 'mail', 16),
            h('span', { class: 'nm' }, S.mail.label === 'SENT' ? 'To: ' + nameOf(m.to) : nameOf(m.from), h('span', { class: 'sub' }, decodeEntities(m.subject) + ' — ' + decodeEntities(m.snippet))),
            h('span', { class: 'meta' }, fmtShort(new Date(m.date))), h('span'))) :
            h('div', { class: 'empty' }, S.mail.q ? 'No mail matches.' : 'Nothing here.')),
    );

    let body;
    if (S.mailTab === 'write') {
      const c = S.compose;
      body = h('div', { class: 'wcard card', style: 'display:flex;flex-direction:column;gap:8px;flex:1;min-height:0;max-width:900px' },
        h('h3', { class: 'hd' }, c.inReplyTo ? 'Reply' : 'New email'),
        h('input', { id: 'c-to', class: 'field', placeholder: 'To', value: c.to, oninput: (e) => { c.to = e.target.value; } }),
        h('input', { id: 'c-subj', class: 'field', placeholder: 'Subject', value: c.subject, oninput: (e) => { c.subject = e.target.value; } }),
        h('textarea', { id: 'c-body', class: 'field prose', style: 'flex:1;min-height:160px;resize:none', placeholder: 'Write your message…', value: c.body, oninput: (e) => { c.body = e.target.value; } }),
        h('div', { class: 'btnrow', style: 'margin-top:0' },
          h('button', { class: 'gbtn round', type: 'button', disabled: S.busy.send, onclick: sendMail }, S.busy.send ? h('span', { class: 'spin' }) : 'Send'),
          h('button', { class: 'gbtn', type: 'button', onclick: () => { S.compose = { to: '', subject: '', body: '', threadId: '', inReplyTo: '', references: '' }; S.mailTab = 'read'; render(); } }, 'Discard'),
          h('span', { style: 'align-self:center;font-weight:500;font-size:14px;color:#6b6655' }, 'Plain text. Sends from ' + (S.google.email || 'your Gmail') + '.')));
    } else if (S.mail.msgLoading) {
      body = Loading('Opening…');
    } else if (!S.mail.msg) {
      body = h('div', { class: 'empty light' }, 'Pick an email on the left.');
    } else {
      const m = S.mail.msg;
      const li = items.find((x) => x.id === m.id);
      const frame = h('div', { id: 'mail-slot', class: 'mailframe' });
      body = h('div', { class: 'wcard card mailcard' },
        h('h3', { class: 'hd selectable' }, m.subject || '(no subject)'),
        h('div', { style: 'display:flex;gap:10px;align-items:baseline;flex-wrap:wrap' },
          h('span', { class: 'from selectable' }, nameOf(m.from)), h('span', { class: 'addr selectable' }, addrOf(m.from)),
          h('span', { style: 'margin-left:auto;font-weight:500;font-size:15px;color:#6b6655' }, new Date(m.date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))),
        m.to ? h('div', { class: 'addr selectable' }, 'To: ' + m.to + (m.cc ? ' · Cc: ' + m.cc : '')) : null,
        h('div', { class: 'btnrow', style: 'margin-top:10px' },
          h('button', { class: 'gbtn', type: 'button', onclick: () => reply(m) }, icon('reply', 14), 'Reply'),
          S.mail.label === 'INBOX' ? h('button', { class: 'gbtn', type: 'button', onclick: () => archive(m) }, icon('archive', 14), 'Archive') : null,
          h('button', { class: 'gbtn', type: 'button', onclick: () => star(m, li) }, icon('star', 14), li && li.starred ? 'Unstar' : 'Star'),
          h('button', { class: 'gbtn', type: 'button', onclick: () => { call('mail:modify', m.id, ['UNREAD'], []).then(() => { if (li) li.unread = true; toast('Marked unread.'); }).catch((e) => toast(e.message, true)); } }, 'Mark unread'),
          h('button', { class: 'gbtn', type: 'button', onclick: () => desk['open:url']('https://mail.google.com/mail/u/0/#all/' + encodeURIComponent(m.threadId)) }, icon('ext', 14), 'Gmail')),
        frame);
    }
    const panel = Panel([{ id: 'read', label: 'Read' }, { id: 'write', label: 'Write' }], S.mailTab, (t) => { S.mailTab = t; render(); }, null, body);
    return [sheet, panel];
  }

  function reply(m) {
    const quoted = (m.text || '').split('\n').slice(0, 60).map((l) => '> ' + l).join('\n');
    S.compose = {
      to: m.replyTo || m.from,
      subject: /^re:/i.test(m.subject) ? m.subject : 'Re: ' + m.subject,
      body: `\n\nOn ${m.date}, ${m.from} wrote:\n${quoted}`,
      threadId: m.threadId, inReplyTo: m.messageId, references: m.references,
    };
    S.mailTab = 'write'; render();
    setTimeout(() => { const t = document.getElementById('c-body'); if (t) { t.focus(); t.setSelectionRange(0, 0); t.scrollTop = 0; } }, 60);
  }
  function sendMail() {
    busy('send', async () => {
      await call('mail:send', S.compose);
      S.compose = { to: '', subject: '', body: '', threadId: '', inReplyTo: '', references: '' };
      S.mailTab = 'read';
      toast('Sent.');
    });
  }
  function archive(m) {
    busy('archive', async () => {
      await call('mail:modify', m.id, [], ['INBOX']);
      S.mail.items = (S.mail.items || []).filter((x) => x.id !== m.id);
      S.mail.msg = null; S.mail.sel = null;
      toast('Archived.');
    });
  }
  function star(m, li) {
    const on = !(li && li.starred);
    call('mail:modify', m.id, on ? ['STARRED'] : [], on ? [] : ['STARRED']).then(() => { if (li) li.starred = on; render(); }).catch((e) => toast(e.message, true));
  }

  // =====================================================================
  // SETTINGS
  // =====================================================================
  const SECTIONS = [
    { id: 'claude', label: 'Claude Code' },
    { id: 'google', label: 'Google account' },
    { id: 'sounds', label: 'Sounds' },
    { id: 'look', label: 'Appearance' },
    { id: 'about', label: 'About and limits' },
  ];

  function SettingsScreen() {
    const sheet = Sheet(
      h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Settings')),
      h('div', { class: 'list' }, SECTIONS.map((s) => h('div', { class: 'row' + (S.setSec === s.id ? ' sel' : ''), onclick: () => { S.setSec = s.id; render(); } },
        S.setSec === s.id ? h('span', { class: 'arr' }, icon('right', 14)) : h('span'), icon(s.id === 'google' ? 'mail' : s.id === 'claude' ? 'claude' : s.id === 'sounds' ? 'speaker' : 'settings', 16), h('span', { class: 'nm' }, s.label),
        h('span', { class: 'meta' }, s.id === 'google' ? (S.google.connected ? 'connected' : 'not set up') : s.id === 'claude' ? (S.claude.ok ? 'ready' : '') : ''), h('span')))),
    );
    const sec = SECTIONS.find((s) => s.id === S.setSec) || SECTIONS[0];
    let content;
    const set = (k, ...v) => h('div', { class: 'set' }, h('span', { class: 'k' }, k), h('div', null, ...v));
    const segs = (opts, cur, on) => h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px' }, opts.map(([v, l]) => h('button', { class: 'seg', type: 'button', 'aria-pressed': String(cur === v), onclick: () => on(v) }, l)));
    if (sec.id === 'claude') {
      content = [
        set('Status', S.claude.ok ? h('span', { class: 'ok' }, 'Found ' + S.claude.version) : h('span', { class: 'bad' }, S.claude.error || 'Checking…'), ' ',
          h('button', { class: 'gbtn sm', type: 'button', onclick: checkClaude }, 'Check again')),
        set('Claude path', h('div', { style: 'display:flex;gap:6px' },
          h('input', { id: 'cli-path', class: 'dfield', style: 'flex:1', placeholder: 'Leave empty to find it automatically', value: S.settings.cliPath, onchange: (e) => saveSetting({ cliPath: e.target.value.trim() }).then(checkClaude) }))),
        set('Model', segs([['', 'Default'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']], S.settings.model || '', (v) => saveSetting({ model: v }))),
        set('Permissions', segs([['default', 'Read only'], ['acceptEdits', 'Edit files'], ['plan', 'Plan only'], ['bypassPermissions', 'Everything']], S.settings.permissionMode, (v) => saveSetting({ permissionMode: v })),
          h('div', { class: 'help', style: 'margin-top:6px' },
            { default: 'Claude can read and search, but anything that needs approval (edits, most commands) is blocked.', acceptEdits: 'Claude can read and edit files in the chat folder. Shell commands that need approval are blocked.', plan: 'Claude only plans and changes nothing.', bypassPermissions: 'Claude can run any command and edit anything without asking. Only use this in folders you trust and have backed up.' }[S.settings.permissionMode])),
        h('div', { class: 'help', style: 'margin-top:14px' }, 'This app runs the Claude Code you already have installed and uses its login (your Claude subscription or API key). If Claude Code isn\'t installed, install it from claude.com/claude-code, run ', h('code', null, 'claude'), ' once in a terminal to sign in, then press Check again.'),
      ];
    } else if (sec.id === 'google') {
      content = [
        set('Status', S.google.connected ? h('span', { class: 'ok' }, 'Connected as ' + (S.google.email || 'your account')) : S.google.hasClient ? h('span', null, 'Client saved, not signed in') : h('span', { class: 'bad' }, 'Not set up')),
        set('OAuth client ID', h('input', { id: 'g-id', class: 'dfield', style: 'width:100%', placeholder: S.google.hasClient ? 'Saved (paste a new one to replace)' : '1234…apps.googleusercontent.com', value: S.gClient.id, oninput: (e) => { S.gClient.id = e.target.value; } })),
        set('Client secret', h('input', { id: 'g-secret', class: 'dfield', style: 'width:100%', type: 'password', placeholder: S.google.hasClient ? 'Saved' : 'GOCSPX-…', value: S.gClient.secret, oninput: (e) => { S.gClient.secret = e.target.value; } })),
        set('', h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
          h('button', { class: 'gbtn', type: 'button', disabled: S.busy.gsave, onclick: saveClient }, 'Save client'),
          S.google.connected ? h('button', { class: 'gbtn warn', type: 'button', onclick: signOut }, 'Sign out') :
            h('button', { class: 'gbtn', type: 'button', disabled: !S.google.hasClient || S.busy.gsign, onclick: signIn }, S.busy.gsign ? [h('span', { class: 'spin' }), ' Waiting for browser…'] : 'Sign in with Google'))),
        h('div', { class: 'help', style: 'margin-top:14px' },
          h('div', { class: 'hd', style: 'font-size:18px;color:#ecebe4' }, 'One-time setup (about 5 minutes)'),
          h('ol', null,
            h('li', null, 'Open ', h('button', { class: 'slink', style: 'color:#e6d27a;font-size:15px', type: 'button', onclick: () => desk['open:url']('https://console.cloud.google.com/projectcreate') }, 'console.cloud.google.com'), ' and create a project (any name).'),
            h('li', null, 'In APIs & Services > Library, enable: Gmail API, Google Calendar API, Google Tasks API.'),
            h('li', null, 'Open Google Auth Platform. Under Branding, give it a name and your email. Under Audience, pick External and add your own Gmail address as a test user.'),
            h('li', null, 'Under Clients, create a client with Application type ', h('b', null, 'Desktop app'), '. Copy the Client ID and Client secret into the boxes above and press Save client.'),
            h('li', null, 'Press Sign in with Google. Your browser opens; you\'ll see a "Google hasn\'t verified this app" warning because the app is yours and unpublished. Press Continue.')),
          h('p', null, 'Your sign-in stays on this computer, encrypted with Windows\' own protection. The app talks to Google directly; nothing goes through any other server.'),
          h('p', null, 'While the Google project is in "Testing", Google expires the sign-in after 7 days, so you\'d press Sign in again weekly. To avoid that, set the Audience to "In production" (you\'ll still see the unverified warning once).')),
      ];
    } else if (sec.id === 'sounds') {
      content = [
        h('label', { class: 'set', style: 'cursor:pointer' }, h('span', { class: 'k' }, 'Typewriter typing sounds'), h('input', { class: 'chk', type: 'checkbox', checked: S.settings.keySounds, onchange: (e) => saveSetting({ keySounds: e.target.checked }) })),
        h('label', { class: 'set', style: 'cursor:pointer' }, h('span', { class: 'k' }, 'Button click sounds'), h('input', { class: 'chk', type: 'checkbox', checked: S.settings.sounds, onchange: (e) => saveSetting({ sounds: e.target.checked }) })),
        set('Try it', h('input', { id: 'try', class: 'dfield', style: 'width:100%', placeholder: 'Type here to hear the keys…' })),
      ];
    } else if (sec.id === 'look') {
      content = [
        set('Paper texture', segs([['full', 'Full'], ['light', 'Light'], ['off', 'Off']], S.settings.texture, (v) => saveSetting({ texture: v }))),
        h('div', { class: 'help', style: 'margin-top:10px' }, 'Light uses thinner burnt edges. Off uses flat colors, which is fastest on older computers.'),
      ];
    } else {
      content = [
        set('Version', 'Gear Desk 0.1.0'),
        h('div', { class: 'help', style: 'margin-top:10px' },
          h('div', { class: 'hd', style: 'font-size:18px;color:#ecebe4' }, 'What it can\'t do yet'),
          h('ul', null,
            h('li', null, 'Claude can\'t stop and ask you for permission mid-task. Whatever your permission mode blocks is skipped, and the chat says so.'),
            h('li', null, 'It doesn\'t show your chats from the Claude desktop app or claude.ai, only chats started here.'),
            h('li', null, 'No image or file attachments in Claude chats yet.'),
            h('li', null, 'Calendar shows your main calendar only, 6 weeks ahead. Editing an event opens Google Calendar.'),
            h('li', null, 'Mail shows the latest 30 messages per view, sends plain text only, and has no attachments.'),
            h('li', null, 'No notifications when the app is closed.'))),
      ];
    }
    const panel = Panel([{ id: sec.id, label: sec.label }], sec.id, () => {}, null, h('div', { class: 'scroll', style: 'flex:1;min-height:0;max-width:860px;padding-right:8px' }, content));
    return [sheet, panel];
  }

  async function checkClaude() {
    S.claude = { ...S.claude, checked: false, error: '' }; render();
    try {
      const r = await call('claude:version');
      S.claude = { checked: true, ok: r.ok, version: r.version || '', error: r.error || '' };
    } catch (e) { S.claude = { checked: true, ok: false, version: '', error: e.message }; }
    render();
  }
  function saveClient() {
    busy('gsave', async () => {
      S.google = await call('google:setClient', { clientId: S.gClient.id, clientSecret: S.gClient.secret });
      S.gClient = { id: '', secret: '' };
      toast('Client saved. Now press Sign in with Google.');
    });
  }
  function signIn() {
    busy('gsign', async () => {
      S.google = await call('google:signIn');
      S.cal.events = null; S.tasks.items = null; S.tasks.lists = null; S.mail.items = null;
      toast('Google connected.');
      loadFor('home');
    });
  }
  function signOut() {
    if (!confirmInline('gout')) return;
    busy('gout', async () => {
      S.google = await call('google:signOut');
      S.cal.events = null; S.tasks.items = null; S.tasks.lists = null; S.mail.items = null; S.mail.msg = null;
    });
  }

  // =====================================================================
  // COMMAND PALETTE
  // =====================================================================
  function openPalette() { S.palOpen = true; S.palQ = ''; S.palIx = 0; render(); }
  function palItems() {
    const cmds = [
      { label: 'New Claude chat', icon: 'plus', run: () => newChat() },
      { label: 'Write an email', icon: 'mail', run: () => { S.compose = { to: '', subject: '', body: '', threadId: '', inReplyTo: '', references: '' }; S.mailTab = 'write'; go('mail'); } },
      { label: 'New calendar event', icon: 'cal', run: () => { S.calTab = 'new'; go('calendar'); } },
      { label: 'Add a task', icon: 'tasks', run: () => { go('tasks'); setTimeout(() => { const t = document.getElementById('nt-title'); if (t) t.focus(); }, 80); } },
      ...SCREENS.map((s) => ({ label: 'Go to ' + s.label, icon: s.icon, run: () => go(s.id) })),
      { label: 'Go to Settings', icon: 'settings', run: () => go('settings') },
      ...S.chats.map((c) => ({ label: 'Chat: ' + c.title, icon: 'chat', run: () => { S.selChat = c.id; go('claude'); } })),
    ];
    const q = S.palQ.toLowerCase().trim();
    return (q ? cmds.filter((c) => c.label.toLowerCase().includes(q)) : cmds).slice(0, 10);
  }
  function Palette() {
    const items = palItems();
    const runIt = (it) => { S.palOpen = false; it.run(); render(); };
    return h('div', { class: 'pal', onclick: (e) => { if (e.target === e.currentTarget) { S.palOpen = false; render(); } } },
      h('div', { class: 'paper', role: 'dialog', 'aria-label': 'Command search', style: 'width:560px;padding:16px 18px 18px' },
        h('input', {
          id: 'pal-q', class: 'field', style: 'width:100%;min-height:40px;background:#f1ead2', placeholder: 'Type a command or chat name…', value: S.palQ,
          oninput: (e) => { S.palQ = e.target.value; S.palIx = 0; render(); },
          onkeydown: (e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); S.palIx = Math.min(items.length - 1, S.palIx + 1); render(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); S.palIx = Math.max(0, S.palIx - 1); render(); }
            else if (e.key === 'Enter' && items[S.palIx]) { e.preventDefault(); runIt(items[S.palIx]); }
          },
        }),
        h('div', { style: 'margin-top:8px;display:flex;flex-direction:column' },
          items.length ? items.map((it, i) => h('button', { class: 'prow' + (i === S.palIx ? ' first' : ''), type: 'button', onclick: () => runIt(it) }, icon(it.icon, 17), it.label)) :
            h('div', { class: 'empty' }, 'No matches.'))));
  }

  // ---------- global input: sounds + shortcuts ----------
  document.addEventListener('pointerdown', (e) => {
    if (!S.settings.sounds) return;
    const b = e.target.closest && e.target.closest('button, .row, .chk');
    if (b) window.Sounds.tick();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); S.palOpen ? (S.palOpen = false) : openPalette(); render(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); newChat(); return; }
    if (e.key === 'Escape' && S.palOpen) { S.palOpen = false; render(); return; }
    const t = e.target;
    const typing = t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|search|email|password|)$/i.test(t.type || '')));
    if (typing && S.settings.keySounds && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace')) window.Sounds.key(e.key);
  });

  desk.on('claude:event', onClaudeEvent);
  desk.on('win:state', (s) => { S.maximized = s.maximized; });

  // ---------- boot ----------
  (async () => {
    try { S.settings = await call('settings:get'); } catch {}
    try { S.google = await call('google:status'); } catch {}
    try { S.chats = (await call('chats:list')) || []; } catch {}
    S.selChat = S.chats[0] ? S.chats[0].id : null;
    S.screen = S.settings.lastScreen && (SCREENS.some((s) => s.id === S.settings.lastScreen) || S.settings.lastScreen === 'settings') ? S.settings.lastScreen : 'home';
    if (!S.google.connected && S.screen === 'home' && !S.chats.length && !S.google.hasClient) S.setSec = 'google';
    render();
    checkClaude();
    loadFor('home');
    // Keep mail and calendar fresh while the app is open.
    setInterval(() => { if (S.google.connected) { loadMail(); loadCal(); } }, 90000);
  })();
})();
