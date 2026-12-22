/* Workspace renderer. Plain DOM, no framework.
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
    pin: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z M12 7a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z',
    clip: 'M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7L9.2 17.2a1.7 1.7 0 0 1-2.4-2.4L14.5 7',
    fwd: 'M14 9V5l7 7-7 7v-4c-5 0-8 1-11 5 1-6 4-11 11-11z',
    swap: 'M7 4v16 M3 8l4-4 4 4 M17 20V4 M13 16l4 4 4-4',
    save: 'M5 3h11l3 3v15H5z M8 3v6h8V3 M8 21v-7h8v7',
    radar: 'M12 3l8 6-3 10H7L4 9z M12 8l4 3-1.5 5h-5L8 11z',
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
    cal: { events: null, cals: null, loading: false, err: '', sel: null, day: null, month: null, week: null, loadedAt: 0, range: null, mode: 'agenda' }, calTab: 'week', quick: '', ev: null,
    tasks: { lists: null, listId: null, items: null, loading: false, err: '', sel: null }, newTask: { title: '', due: '' },
    mail: { label: 'INBOX', q: '', items: null, next: null, loading: false, err: '', sel: null, thread: null, open: null, msgLoading: false, loadedAt: 0, labels: null, unread: 0, unreadItems: null },
    mailTab: 'read', compose: null,
    maps: { key: '', q: '', from: '', to: '', mode: 'driving', tab: 'map', shown: null, keyDraft: '' },
    setSec: 'claude', gClient: { id: '', secret: '' }, busy: {},
    palOpen: false, palQ: '', palIx: 0, toast: null, maximized: false,
    queue: [], signature: null, unreadTotal: 0, linkOpen: false, linkUrl: '', laterOpen: false, laterAt: '', labelOpen: false, labelName: '', filterDraft: null, filters: null,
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
  const htmlToText = (html) => decodeEntities(String(html || '')
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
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
  function toast(text, err, action, ms) {
    S.toast = { text, err: !!err, action: action || null };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { S.toast = null; render(); }, ms || (err ? 7000 : action ? 8000 : 3500));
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
    const ceSel = ae && ae.isContentEditable && getSelection().rangeCount ? getSelection().getRangeAt(0).cloneRange() : null;
    const ceTop = ae && ae.isContentEditable ? ae.scrollTop : 0;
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
      else if (el.dataset.week) el.scrollTop = 7 * HOUR;
    });
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) { el.focus({ preventScroll: true }); if (sel && 'setSelectionRange' in el) { try { el.setSelectionRange(sel[0], sel[1]); } catch {} } }
      if (el && ceSel && el.isContentEditable) { const g = getSelection(); g.removeAllRanges(); g.addRange(ceSel); el.scrollTop = ceTop; }
    }
    const comp = document.getElementById('composer');
    if (comp) autosize(comp);
    placeFloats();
    const pf = document.getElementById('pal-q');
    if (S.palOpen && pf && document.activeElement !== pf) pf.focus();
  }

  // Iframes (email body, map) live outside the re-rendered tree, laid over
  // a placeholder, so re-renders don't reload them.
  const floats = {};
  function floatFrame(slotId, key, setup) {
    let f = floats[slotId];
    if (!f) {
      f = floats[slotId] = { el: document.createElement('iframe'), key: null };
      f.el.className = 'mailfloat';
      f.el.setAttribute('referrerpolicy', 'no-referrer');
      document.body.appendChild(f.el);
    }
    if (f.key !== key) { setup(f.el); f.key = key; }
    return f;
  }
  function placeFloats() {
    const want = {};
    const mail = document.getElementById('mail-slot');
    if (mail && S.mail.open) {
      const remote = imagesAllowed(S.mail.open);
      want['mail-slot'] = floatFrame('mail-slot', S.mail.open.id + (remote ? ':img' : ''), (el) => {
        // Full HTML email in its own origin and security policy; scripts never run.
        el.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox allow-forms');
        el.setAttribute('title', 'Email body');
        el.removeAttribute('srcdoc');
        el.src = 'about:blank';
        const want = S.mail.open.id;
        call('mail:view', mailDoc(S.mail.open), remote).then((url) => { if (S.mail.open && S.mail.open.id === want) el.src = url; }).catch(() => { el.srcdoc = mailDoc(remote ? S.mail.open : { ...S.mail.open, html: '', text: S.mail.open.text || htmlToText(S.mail.open.html) }); });
      });
    }
    const map = document.getElementById('map-slot');
    if (map && map.dataset.src) {
      want['map-slot'] = floatFrame('map-slot', map.dataset.src, (el) => {
        el.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
        el.setAttribute('title', 'Map');
        el.setAttribute('allow', 'fullscreen');
        el.src = map.dataset.src;
      });
    }
    for (const [id, f] of Object.entries(floats)) {
      const slot = want[id] ? document.getElementById(id) : null;
      if (!slot || S.palOpen) { f.el.style.display = 'none'; continue; }
      const r = slot.getBoundingClientRect();
      Object.assign(f.el.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    }
  }
  window.addEventListener('resize', () => placeFloats());

  // ---------- shell ----------
  const SCREENS = [
    { id: 'home', label: 'Desk', icon: 'home' },
    { id: 'claude', label: 'Claude', icon: 'claude' },
    { id: 'calendar', label: 'Calendar', icon: 'cal' },
    { id: 'tasks', label: 'Tasks', icon: 'tasks' },
    { id: 'mail', label: 'Mail', icon: 'mail' },
    { id: 'maps', label: 'Maps', icon: 'pin' },
    { id: 'roadmap', label: 'Roadmap', icon: 'radar' },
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
      S.toast ? h('div', { class: 'toast card' + (S.toast.err ? ' err' : ''), role: 'status' }, S.toast.text,
        S.toast.action ? h('button', { class: 'gbtn sm', type: 'button', style: 'margin-left:12px', onclick: () => { const a = S.toast.action; S.toast = null; a.run(); render(); } }, S.toast.action.label) : null) : null,
    );
  }

  function TitleBar() {
    const name = S.screen === 'settings' ? 'Settings' : (SCREENS.find((x) => x.id === S.screen) || {}).label;
    return h('header', { class: 'tbar' },
      h('span', { class: 'hd', style: 'font-size:20px' }, 'Workspace'),
      h('span', { style: 'color:#7d7b72' }, '/'),
      h('span', { class: 'hd', style: 'font-size:16px;font-weight:500;color:#c9c7bd' }, name),
      h('button', { class: 'srch', type: 'button', onclick: () => openPalette() }, icon('search', 15), 'Search or run a command', h('span', { class: 'kbd' }, 'Ctrl K')),
      (S.google.accounts || []).length > 1 ? h('select', { class: 'dfield', style: 'min-height:28px;max-width:220px;font-size:14px', 'aria-label': 'Google account', onchange: (e) => switchAccount(e.target.value) },
        S.google.accounts.map((a) => h('option', { value: a, selected: a === S.google.email ? 'selected' : null }, a))) : null,
      h('button', { class: 'gbtn sm', type: 'button', title: 'Claude model (Settings)', onclick: () => { S.setSec = 'claude'; go('settings'); } }, modelLabel()),
      h('button', { class: 'wbtn', type: 'button', 'aria-label': 'Minimize', onclick: () => desk['win:min']() }, icon('min', 14)),
      h('button', { class: 'wbtn', type: 'button', 'aria-label': 'Maximize', onclick: () => desk['win:max']() }, icon('max', 12)),
      h('button', { class: 'wbtn close', type: 'button', 'aria-label': 'Close', onclick: () => desk['win:close']() }, icon('x', 14)),
    );
  }

  const modelLabel = () => ({ '': 'Default model', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable' })[S.settings.model || ''] || 'Default model';

  function Rail() {
    const unread = S.mail.unread;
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
    const unread = S.mail.unread;
    return h('footer', { class: 'sbar' },
      h('span', null, h('span', { class: 'dot ' + (running.length ? 'busy' : S.claude.ok ? 'on' : '') }),
        running.length ? `Claude working: ${running.map((c) => c.title).join(', ')}` : S.claude.ok ? 'Claude Code ready' : S.claude.checked ? 'Claude Code not found' : 'Checking Claude Code'),
      h('span', { class: 'grow' }),
      next ? h('button', { class: 'slink', type: 'button', onclick: () => { S.cal.sel = next.key; S.calTab = 'event'; go('calendar'); } },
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
      case 'maps': return MapsScreen();
      case 'roadmap': return RoadmapScreen();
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
    if (screen === 'home') { loadCal(); loadTasks(); pollUnread(); }
    if (screen === 'calendar') loadCal();
    if (screen === 'tasks') loadTasks();
    if (screen === 'mail') loadMail();
  }

  const DAY = 86400000;
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const startOfWeek = (d) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  function neededRange() {
    const today = startOfDay(new Date());
    let min = new Date(today.getTime() - 7 * DAY);
    let max = new Date(today.getTime() + 43 * DAY);
    const m = S.cal.month || new Date(today.getFullYear(), today.getMonth(), 1);
    const ms = new Date(m.getFullYear(), m.getMonth(), 1 - 7);
    const me = new Date(m.getFullYear(), m.getMonth() + 1, 8);
    const ws = S.cal.week || startOfWeek(today);
    const we = new Date(ws.getTime() + 8 * DAY);
    min = new Date(Math.min(min, ms, ws));
    max = new Date(Math.max(max, me, we));
    return { min, max };
  }
  async function loadCal(force) {
    if (!S.google.connected || S.cal.loading) return;
    const need = neededRange();
    const r = S.cal.range;
    const covered = r && r.min <= need.min && r.max >= need.max;
    if (!force && S.cal.events && covered && Date.now() - S.cal.loadedAt < 120000) return;
    S.cal.loading = true; S.cal.err = ''; render();
    try {
      S.cal.cals = await call('cal:calendars');
      const hidden = new Set(S.settings.hiddenCals || []);
      const ids = S.cal.cals.filter((c) => !hidden.has(c.id)).map((c) => c.id);
      S.cal.events = (await call('cal:events', { calendarIds: ids, timeMin: need.min.toISOString(), timeMax: need.max.toISOString() }))
        .map((e) => ({ ...e, key: e.calendarId + '|' + e.id }))
        .sort((a, b) => parseWhen(a.start, a.allDay) - parseWhen(b.start, b.allDay));
      S.cal.range = need;
      S.cal.loadedAt = Date.now();
    } catch (e) { S.cal.err = e.message; }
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

  // Inbox split by Gmail category (Primary, Updates, Promotions, Social, Forums).
  const catsOn = () => S.settings.mailCategories !== false && S.mail.label === 'INBOX';
  const mailQ = () => [catsOn() && (S.mail.cat || 'primary') !== 'all' ? 'category:' + (S.mail.cat || 'primary') : '', S.mail.q].filter(Boolean).join(' ');
  async function loadCatCounts() {
    if (!catsOn()) return;
    try { S.mail.catCounts = await call('mail:catCounts'); render(); } catch {}
  }

  async function loadMail(force, more) {
    if (!S.google.connected || S.mail.loading) return;
    if (!force && !more && S.mail.items && Date.now() - S.mail.loadedAt < 60000) return;
    S.mail.loading = true; S.mail.err = ''; render();
    try {
      if (!S.mail.labels) S.mail.labels = await call('mail:labels').catch(() => null);
      const page = more ? S.mail.next : undefined;
      const r = S.mail.label === 'DRAFT' && !S.mail.q ? await call('mail:drafts', { pageToken: page }) : await call('mail:threads', { label: S.mail.label, q: mailQ(), pageToken: page });
      if (!more && catsOn()) loadCatCounts();
      S.mail.items = more ? [...(S.mail.items || []), ...r.items] : r.items;
      S.mail.next = r.nextPageToken;
      S.mail.loadedAt = Date.now();
    } catch (e) { S.mail.err = e.message; }
    S.mail.loading = false; render();
  }

  // Unread inbox conversations, for the badge, the Desk card and notifications.
  const seenUnread = new Set();
  let unreadSeeded = false;
  // Coalesce unread checks: each one costs Gmail quota, and bulk actions
  // used to trigger one per email. At most one every 15 s.
  let pollLast = 0, pollTimer = null;
  function pollUnread() {
    const wait = 15000 - (Date.now() - pollLast);
    if (wait <= 0) { pollLast = Date.now(); return pollUnreadNow(); }
    if (!pollTimer) pollTimer = setTimeout(() => { pollTimer = null; pollLast = Date.now(); pollUnreadNow(); }, wait);
  }
  async function pollUnreadNow() {
    if (!S.google.connected) return;
    try {
      const all = await call('mail:pollAll');
      const multi = Object.keys(all).length > 1;
      let total = 0;
      for (const [email, r] of Object.entries(all)) {
        if (r.error) continue;
        total += r.count;
        if (email === S.google.email) { S.mail.unread = r.count; S.mail.unreadItems = r.items; }
        const fresh = r.items.filter((t) => !seenUnread.has(email + t.id));
        r.items.forEach((t) => seenUnread.add(email + t.id));
        if (unreadSeeded && fresh.length && S.settings.notifyMail) {
          const tag = multi ? ` · ${email}` : '';
          if (fresh.length === 1) desk.notify({ title: nameOf(fresh[0].from) + tag, body: decodeEntities(fresh[0].subject) + '\n' + decodeEntities(fresh[0].snippet).slice(0, 120), route: { screen: 'mail', thread: fresh[0].id, account: email } });
          else desk.notify({ title: `${fresh.length} new emails${tag}`, body: fresh.slice(0, 3).map((t) => nameOf(t.from) + ': ' + decodeEntities(t.subject)).join('\n'), route: { screen: 'mail', account: email } });
        }
      }
      S.unreadTotal = total;
      setBadge(total);
      unreadSeeded = true;
      render();
    } catch {}
  }

  let lastBadge = -1;
  function setBadge(n) {
    if (n === lastBadge) return;
    lastBadge = n;
    let url = '';
    if (n) {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d');
      g.fillStyle = '#b3261e'; g.beginPath(); g.arc(16, 16, 15, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 18px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(n > 99 ? '99+' : String(n), 16, 17);
      url = c.toDataURL('image/png');
    }
    desk['win:badge'](n, url);
  }

  // Event reminders.
  const reminded = new Set();
  function checkReminders() {
    if (!S.settings.notifyEvents || !S.cal.events) return;
    const now = Date.now();
    const lead = (Number(S.settings.remindMinutes) || 10) * 60000;
    for (const e of S.cal.events) {
      if (e.allDay || e.myStatus === 'declined') continue;
      const t = new Date(e.start).getTime();
      if (t > now && t - now <= lead && !reminded.has(e.key + t)) {
        reminded.add(e.key + t);
        desk.notify({ title: e.title, body: `${fmtTime(new Date(t))}${e.location ? ' · ' + e.location : ''}`, route: { screen: 'calendar', event: e.key } });
      }
    }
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
            evToday.length ? evToday.map((e) => h('div', { class: 'row', onclick: () => { S.cal.sel = e.key; S.calTab = 'event'; go('calendar'); } },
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
    const unread = (S.mail.unreadItems || []).slice(0, 7);
    const up = upcoming().slice(0, 7);
    const card = (title, stamp, ...kids) => h('div', { class: 'wcard card' }, h('div', { style: 'display:flex;align-items:center;gap:10px;margin-bottom:6px' }, h('h3', { class: 'hd' }, title), stamp ? h('span', { class: 'stamp' }, stamp) : null), ...kids);
    const panel = Panel([{ id: 'desk', label: 'Desk' }], 'desk', () => {}, h('button', { class: 'gbtn sm', type: 'button', onclick: () => { loadCal(true); loadTasks(true); pollUnread(); } }, icon('refresh', 14), 'Refresh'),
      h('div', { class: 'home scroll', style: 'flex:1;min-height:0;padding:4px 4px 8px' },
        card('Up next', null, !S.google.connected ? NeedGoogle('calendar') : up.length ? up.map((e) => {
          const d = parseWhen(e.start, e.allDay);
          return h('div', { class: 'hrow', onclick: () => { S.cal.sel = e.key; S.calTab = 'event'; go('calendar'); } },
            h('span', { class: 't time' }, e.allDay ? 'All day' : fmtTime(d)), h('span', { class: 'n' }, e.title), h('span', { style: 'font-size:14px;color:#6b6655' }, fmtDay(d)));
        }) : h('div', { class: 'empty' }, S.cal.events ? 'Nothing coming up.' : 'Loading…')),
        card('Mail', S.mail.unread ? `${S.mail.unread} unread` : null, !S.google.connected ? NeedGoogle('mail') : unread.length ? unread.map((m) => h('div', { class: 'hrow', onclick: () => { S.mail.label = 'INBOX'; S.mail.q = ''; openThread(m); go('mail'); } },
          h('span', { class: 't', style: 'width:110px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, nameOf(m.from)), h('span', { class: 'n' }, decodeEntities(m.subject)))) :
          h('div', { class: 'empty' }, S.mail.unreadItems ? 'No unread mail.' : 'Loading…')),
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
    if (!S.google.connected) return [Sheet(h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Calendar')), NeedGoogle('calendar')), Panel([{ id: 'x', label: 'Week' }], 'x', () => {}, null)];
    const evs = S.cal.events || [];
    const today0 = startOfDay(new Date());
    const shown = S.cal.day ? evs.filter((e) => overlapsDay(e, S.cal.day)) : evs.filter((e) => parseWhen(e.end || e.start, e.allDay) > today0);
    const groups = [];
    for (const e of shown) {
      const d = S.cal.day ? S.cal.day : parseWhen(e.start, e.allDay);
      const k = dayKey(d < today0 && !S.cal.day ? today0 : d);
      let g = groups.find((x) => x.k === k);
      if (!g) { g = { k, d: d < today0 && !S.cal.day ? today0 : d, items: [] }; groups.push(g); }
      g.items.push(e);
    }
    const sel = evs.find((e) => e.key === S.cal.sel) || null;
    const todayCount = evs.filter((e) => overlapsDay(e, new Date())).length;
    const hidden = new Set(S.settings.hiddenCals || []);

    const sheet = Sheet(
      h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Calendar'), h('span', { class: 'count', title: 'Today' }, icon('cal', 15), todayCount),
        h('span', { style: 'flex:1' }),
        ['agenda', 'calendars'].map((m) => h('button', { class: 'mode', type: 'button', 'aria-pressed': String(S.cal.mode === m), onclick: () => { S.cal.mode = m; render(); } }, m === 'agenda' ? 'Agenda' : 'Calendars')),
        h('button', { class: 'arr', style: 'width:30px;height:30px', type: 'button', title: 'Refresh', 'aria-label': 'Refresh', onclick: () => loadCal(true) }, S.cal.loading ? h('span', { class: 'spin', style: 'width:12px;height:12px' }) : icon('refresh', 14))),
      S.cal.mode === 'calendars' ? h('div', { class: 'list', 'data-scroll': 'cal-cals' },
        (S.cal.cals || []).map((c) => h('label', { class: 'row', style: 'cursor:pointer' },
          h('span'),
          h('input', { type: 'checkbox', class: 'chk', checked: !hidden.has(c.id), style: `background-color:${c.color}`, onchange: (e) => toggleCal(c.id, e.target.checked) }),
          h('span', { class: 'nm' }, c.name, h('span', { class: 'sub' }, (c.primary ? 'Main · ' : '') + (c.writable ? 'you can edit' : 'view only'))),
          h('span', { style: `width:12px;height:12px;background:${c.color};justify-self:end` }), h('span'))),
        S.cal.cals ? null : Loading()) :
      h('div', { class: 'list', 'data-scroll': 'cal-list' },
        S.cal.day ? h('div', { style: 'display:flex;align-items:center;gap:8px;font-size:15px' }, 'Showing ' + fmtDay(S.cal.day), h('button', { class: 'gbtn sm', type: 'button', onclick: () => { S.cal.day = null; render(); } }, 'Show all')) : null,
        S.cal.err ? Err(S.cal.err, () => loadCal(true)) : S.cal.events === null ? Loading() :
          groups.length ? groups.map((g) => [
            h('div', { class: 'fold' + (sameDay(g.d, new Date()) ? ' today' : '') }, fmtDay(g.d)),
            g.items.map((e) => h('div', { class: 'row' + (sel && sel.key === e.key ? ' sel' : '') + (e.myStatus === 'declined' ? ' done' : ''), onclick: () => { S.cal.sel = e.key; S.calTab = 'event'; render(); } },
              h('span', { style: `width:6px;height:22px;background:${e.color};justify-self:center` }), icon(e.meet ? 'chat' : 'cal', 16),
              h('span', { class: 'nm' }, e.title, e.location ? h('span', { class: 'sub' }, e.location) : null),
              h('span', { class: 'meta time' }, e.allDay ? 'All day' : fmtTime(new Date(e.start))),
              e.myStatus === 'needsAction' ? h('span', { class: 'reddot', title: 'Needs your answer' }) : h('span'))),
          ]) : h('div', { class: 'empty' }, S.cal.day ? 'Nothing on this day.' : 'Nothing coming up.')),
      h('div', { class: 'divider' }),
      MiniMonth(evs),
    );

    let body;
    if (S.calTab === 'week') body = WeekView(evs);
    else if (S.calTab === 'edit') body = EventForm();
    else if (!sel) body = h('div', { class: 'empty light' }, 'Pick an event in the agenda or the week view.');
    else body = EventDetail(sel);
    const tabs = [{ id: 'week', label: 'Week' }, { id: 'event', label: 'Event' }, { id: 'edit', label: S.ev && S.ev.id ? 'Edit event' : 'New event' }];
    const panel = Panel(tabs, S.calTab, (t) => { if (t === 'edit' && !S.ev) S.ev = blankEvent(); S.calTab = t; render(); },
      h('button', { class: 'gbtn sm', type: 'button', onclick: () => { S.ev = blankEvent(); S.calTab = 'edit'; render(); } }, icon('plus', 14), 'New event'), body);
    return [sheet, panel];
  }

  function overlapsDay(e, d) {
    const s = parseWhen(e.start, e.allDay).getTime();
    const en = parseWhen(e.end || e.start, e.allDay).getTime();
    const d0 = startOfDay(d).getTime();
    return s < d0 + DAY && (en > d0 || (en === s && s >= d0));
  }

  function toggleCal(id, on) {
    const hidden = new Set(S.settings.hiddenCals || []);
    on ? hidden.delete(id) : hidden.add(id);
    saveSetting({ hiddenCals: [...hidden] }).then(() => loadCal(true));
  }

  const HOUR = 44;
  function WeekView(evs) {
    const ws = S.cal.week || startOfWeek(new Date());
    const days = [...Array(7)].map((_, i) => new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + i));
    const shift = (n) => { S.cal.week = new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + n * 7); loadCal(); render(); };
    const label = `${days[0].toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${days[6].toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`;
    const allDay = days.map((d) => evs.filter((e) => e.allDay && overlapsDay(e, d)));
    const cols = days.map((d) => {
      const list = evs.filter((e) => !e.allDay && overlapsDay(e, d)).map((e) => {
        const d0 = startOfDay(d).getTime();
        const s = Math.max(new Date(e.start).getTime(), d0);
        const en = Math.min(new Date(e.end).getTime(), d0 + DAY);
        return { e, top: (s - d0) / 3600000 * HOUR, h: Math.max(18, (en - s) / 3600000 * HOUR), s, en };
      }).sort((a, b) => a.s - b.s);
      // Side-by-side lanes for overlapping events.
      const lanes = [];
      for (const it of list) {
        let li = lanes.findIndex((end) => end <= it.s);
        if (li < 0) { li = lanes.length; lanes.push(0); }
        lanes[li] = it.en; it.lane = li;
      }
      const n = Math.max(1, lanes.length);
      return h('div', { class: 'wk-col' + (sameDay(d, new Date()) ? ' today' : '') },
        list.map((it) => h('button', {
          type: 'button', class: 'wk-ev' + (it.h < 36 ? ' short' : '') + (S.cal.sel === it.e.key ? ' sel' : '') + (it.e.myStatus === 'declined' ? ' declined' : ''),
          style: `top:${it.top}px;height:${it.h - 2}px;left:${(it.lane / n) * 100}%;width:calc(${100 / n}% - 3px);--c:${it.e.color}`,
          title: it.e.title, onclick: () => { S.cal.sel = it.e.key; S.calTab = 'event'; render(); },
        }, h('b', null, it.e.title), h('span', null, fmtTime(new Date(it.e.start))))),
        sameDay(d, new Date()) ? h('div', { class: 'wk-now', style: `top:${(Date.now() - startOfDay(d).getTime()) / 3600000 * HOUR}px` }) : null);
    });
    return h('div', { style: 'display:flex;flex-direction:column;flex:1;min-height:0' },
      h('div', { class: 'ph' },
        h('button', { class: 'arr', type: 'button', 'aria-label': 'Previous week', onclick: () => shift(-1) }, icon('left', 14)),
        h('button', { class: 'gbtn sm', type: 'button', onclick: () => { S.cal.week = null; loadCal(); render(); } }, 'This week'),
        h('button', { class: 'arr', type: 'button', 'aria-label': 'Next week', onclick: () => shift(1) }, icon('right', 14)),
        h('h2', { class: 'hd' }, label), S.cal.loading ? h('span', { class: 'spin' }) : null),
      h('div', { class: 'wk-head' }, h('span'), days.map((d) => h('button', { type: 'button', class: 'wk-day' + (sameDay(d, new Date()) ? ' today' : ''), onclick: () => { S.cal.day = d; S.cal.mode = 'agenda'; render(); } },
        d.toLocaleDateString([], { weekday: 'short' }), h('b', null, d.getDate())))),
      allDay.some((a) => a.length) ? h('div', { class: 'wk-allday' }, h('span', { class: 'wk-hr' }, 'all day'), allDay.map((list) => h('div', null,
        list.map((e) => h('button', { type: 'button', class: 'wk-ev ad' + (S.cal.sel === e.key ? ' sel' : ''), style: `--c:${e.color}`, title: e.title, onclick: () => { S.cal.sel = e.key; S.calTab = 'event'; render(); } }, h('b', null, e.title)))))) : null,
      h('div', { class: 'wk-body scroll', 'data-scroll': 'week', 'data-week': '1' },
        h('div', { class: 'wk-grid', style: `height:${24 * HOUR}px` },
          h('div', { class: 'wk-hours' }, [...Array(24)].map((_, i) => h('span', { class: 'wk-hr', style: `top:${i * HOUR}px` }, i === 0 ? '' : new Date(2000, 0, 1, i).toLocaleTimeString([], { hour: 'numeric' })))),
          cols)));
  }

  const RSVP = { accepted: 'Going', declined: 'Not going', tentative: 'Maybe', needsAction: 'No answer yet' };
  function EventDetail(sel) {
    const s = parseWhen(sel.start, sel.allDay); const e = parseWhen(sel.end, sel.allDay);
    const lastDay = sel.allDay ? new Date(e.getTime() - DAY) : e;
    const when = sel.allDay ? (sameDay(s, lastDay) ? fmtDay(s) : `${fmtDay(s)} – ${fmtDay(lastDay)}`) + ' · all day'
      : sameDay(s, e) ? `${fmtDay(s)} · ${fmtTime(s)} – ${fmtTime(e)}` : `${fmtDay(s)} ${fmtTime(s)} – ${fmtDay(e)} ${fmtTime(e)}`;
    const cleanDesc = sel.description ? htmlToText(sel.description) : '';
    return h('div', { class: 'scroll', style: 'flex:1;min-height:0' }, h('div', { class: 'wcard card', style: 'max-width:780px' },
      h('div', { style: 'display:flex;align-items:center;gap:10px' }, h('span', { style: `width:14px;height:14px;background:${sel.color};flex:none` }), h('h3', { class: 'hd selectable', style: 'flex:1' }, sel.title),
        sel.myStatus && sel.myStatus !== 'needsAction' ? h('span', { class: 'stamp', style: sel.myStatus === 'accepted' ? 'color:#4f6a2a' : '' }, RSVP[sel.myStatus]) : null),
      h('div', { class: 'kv' },
        h('span', { class: 'k' }, 'When'), h('span', { class: 'v' }, when, sel.recurring ? ' · repeats' : ''),
        h('span', { class: 'k' }, 'Calendar'), h('span', { class: 'v' }, sel.calendarName),
        sel.location ? [h('span', { class: 'k' }, 'Where'), h('span', { class: 'v selectable' }, sel.location)] : null,
        sel.organizer && !sel.organizerSelf ? [h('span', { class: 'k' }, 'Organizer'), h('span', { class: 'v selectable' }, sel.organizer)] : null,
        sel.attendees.length ? [h('span', { class: 'k' }, `Guests (${sel.attendees.length})`), h('span', { class: 'v selectable' },
          sel.attendees.map((a) => h('div', null, (a.name || a.email) + (a.self ? ' (you)' : '') + (a.organizer ? ' · organizer' : ''), h('span', { style: 'color:#6b6655;font-size:14px' }, ' · ' + RSVP[a.status]))))] : null),
      sel.myStatus ? h('div', { style: 'display:flex;align-items:center;gap:6px;margin-top:6px' }, h('span', { style: 'color:#6b6655;font-weight:600;margin-right:6px' }, 'Going?'),
        [['accepted', 'Yes'], ['tentative', 'Maybe'], ['declined', 'No']].map(([v, l]) => h('button', { class: 'seg', type: 'button', 'aria-pressed': String(sel.myStatus === v), disabled: S.busy.rsvp, onclick: () => rsvp(sel, v) }, l))) : null,
      cleanDesc ? h('div', { class: 'prose', style: 'margin-top:10px;padding-top:10px;border-top:1px solid rgba(0,0,0,.12)' }, cleanDesc) : null,
      h('div', { class: 'btnrow' },
        sel.meet ? h('button', { class: 'gbtn', type: 'button', onclick: () => desk['open:url'](sel.meet) }, icon('chat', 14), 'Join video call') : null,
        sel.location ? h('button', { class: 'gbtn', type: 'button', onclick: () => showOnMap(sel.location) }, icon('pin', 14), 'Map') : null,
        sel.location ? h('button', { class: 'gbtn', type: 'button', onclick: () => directionsTo(sel.location) }, icon('pin', 14), 'Directions') : null,
        sel.writable ? h('button', { class: 'gbtn', type: 'button', onclick: () => { S.ev = eventToDraft(sel); S.calTab = 'edit'; render(); } }, 'Edit') : null,
        sel.link ? h('button', { class: 'gbtn', type: 'button', onclick: () => desk['open:url'](sel.link) }, icon('ext', 14), 'Google Calendar') : null,
        sel.writable ? h('button', { class: 'gbtn warn', type: 'button', onclick: () => deleteEvent(sel) }, icon('trash', 14), 'Delete') : null),
      sel.recurring && sel.writable ? h('div', { style: 'margin-top:8px;font-weight:500;font-size:14px;color:#6b6655' }, 'This repeats. Edit and Delete change only this one time; use Google Calendar to change the whole series.') : null));
  }

  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  function blankEvent() {
    const base = S.cal.day ? new Date(S.cal.day) : new Date();
    const s = new Date(base); s.setHours(new Date().getHours() + 1, 0, 0, 0);
    const e = new Date(s.getTime() + 3600000);
    const writable = (S.cal.cals || []).filter((c) => c.writable);
    const primary = writable.find((c) => c.primary) || writable[0];
    return { id: '', calendarId: primary ? primary.id : 'primary', title: '', allDay: false, startDate: ymd(s), startTime: hm(s), endDate: ymd(e), endTime: hm(e), location: '', guests: '', description: '', meet: false, quick: '' };
  }
  function eventToDraft(e) {
    const s = parseWhen(e.start, e.allDay);
    let en = parseWhen(e.end, e.allDay);
    if (e.allDay) en = new Date(en.getTime() - DAY);
    const desc = htmlToText(e.description);
    return { id: e.id, calendarId: e.calendarId, origCalendarId: e.calendarId, title: e.title, allDay: e.allDay, startDate: ymd(s), startTime: hm(s), endDate: ymd(en), endTime: hm(en), location: e.location, guests: e.attendees.filter((a) => !a.self).map((a) => a.email).join(', '), description: desc, meet: !!e.meet, hadMeet: !!e.meet, quick: '' };
  }
  function EventForm() {
    const d = S.ev || (S.ev = blankEvent());
    const writable = (S.cal.cals || []).filter((c) => c.writable);
    const f = (id, label, el) => h('label', { class: 'frow', for: id }, h('span', null, label), el);
    const inp = (id, key, attrs) => h('input', { id, class: 'field', value: d[key], oninput: (e) => { d[key] = e.target.value; }, ...(attrs || {}) });
    return h('div', { class: 'scroll', style: 'flex:1;min-height:0' }, h('div', { class: 'wcard card', style: 'max-width:780px' },
      h('h3', { class: 'hd' }, d.id ? 'Edit event' : 'New event'),
      d.id ? null : h('div', { style: 'display:flex;gap:8px;margin:6px 0 12px' },
        h('input', { id: 'ev-quick', class: 'field', style: 'flex:1', placeholder: 'Quick add: "Dentist Tuesday 3pm"', value: d.quick, oninput: (e) => { d.quick = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') quickAdd(); } }),
        h('button', { class: 'gbtn round', type: 'button', disabled: S.busy.quick, onclick: quickAdd }, S.busy.quick ? h('span', { class: 'spin' }) : 'Quick add')),
      h('div', { class: 'form' },
        f('ev-title', 'Title', inp('ev-title', 'title', { placeholder: 'Event name' })),
        f('ev-cal', 'Calendar', h('select', { id: 'ev-cal', class: 'field', disabled: !!d.id, onchange: (e) => { d.calendarId = e.target.value; } },
          writable.map((c) => h('option', { value: c.id, selected: c.id === d.calendarId ? 'selected' : null }, c.name)))),
        h('label', { class: 'frow', style: 'cursor:pointer' }, h('span', null, 'All day'), h('input', { type: 'checkbox', class: 'chk', checked: d.allDay, onchange: (e) => { d.allDay = e.target.checked; render(); } })),
        f('ev-sd', 'Starts', h('div', { style: 'display:flex;gap:6px' }, inp('ev-sd', 'startDate', { type: 'date', onchange: (e) => { if (d.endDate < e.target.value) { d.endDate = e.target.value; render(); } } }), d.allDay ? null : inp('ev-st', 'startTime', { type: 'time' }))),
        f('ev-ed', 'Ends', h('div', { style: 'display:flex;gap:6px' }, inp('ev-ed', 'endDate', { type: 'date' }), d.allDay ? null : inp('ev-et', 'endTime', { type: 'time' }))),
        f('ev-loc', 'Where', inp('ev-loc', 'location', { placeholder: 'Address or place' })),
        f('ev-guests', 'Guests', inp('ev-guests', 'guests', { placeholder: 'Emails, separated by commas' })),
        h('label', { class: 'frow', style: 'cursor:pointer' }, h('span', null, 'Video call'), h('span', { style: 'display:flex;gap:8px;align-items:center' }, h('input', { type: 'checkbox', class: 'chk', checked: d.meet, disabled: d.hadMeet, onchange: (e) => { d.meet = e.target.checked; } }), h('span', { style: 'font-weight:500' }, d.hadMeet ? 'Has a Google Meet link' : 'Add a Google Meet link'))),
        f('ev-desc', 'Notes', h('textarea', { id: 'ev-desc', class: 'field prose', rows: 4, value: d.description, oninput: (e) => { d.description = e.target.value; } }))),
      h('div', { class: 'btnrow' },
        h('button', { class: 'gbtn round', type: 'button', disabled: S.busy.saveEv, onclick: saveEvent }, S.busy.saveEv ? h('span', { class: 'spin' }) : d.id ? 'Save changes' : 'Create event'),
        h('button', { class: 'gbtn', type: 'button', onclick: () => { S.ev = null; S.calTab = S.cal.sel ? 'event' : 'week'; render(); } }, 'Cancel'),
        d.guests.trim() ? h('span', { style: 'align-self:center;font-weight:500;font-size:14px;color:#6b6655' }, 'Guests get an email invite from Google.') : null)));
  }

  function saveEvent() {
    const d = S.ev;
    busy('saveEv', async () => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const payload = { ...d, timeZone: tz };
      if (!d.allDay) {
        const s = new Date(`${d.startDate}T${d.startTime || '00:00'}`);
        const e = new Date(`${d.endDate}T${d.endTime || '00:00'}`);
        if (isNaN(s) || isNaN(e)) throw new Error('Check the start and end date and time.');
        payload.startIso = s.toISOString(); payload.endIso = e.toISOString();
      }
      const r = d.id ? await call('cal:update', d.origCalendarId, d.id, payload) : await call('cal:create', payload);
      S.ev = null;
      await loadCal(true);
      S.cal.sel = (d.id ? d.origCalendarId : d.calendarId) + '|' + r.id;
      S.calTab = 'event';
      toast(d.id ? 'Event saved.' : 'Event created.');
    });
  }

  function rsvp(ev, status) {
    busy('rsvp', async () => {
      await call('cal:respond', ev.calendarId, ev.id, status);
      ev.myStatus = status;
      const me = ev.attendees.find((a) => a.self); if (me) me.status = status;
      toast('Answer sent.');
    });
  }

  function MiniMonth(evs) {
    const today = new Date();
    const base = S.cal.month || new Date(today.getFullYear(), today.getMonth(), 1);
    const first = new Date(base.getFullYear(), base.getMonth(), 1);
    const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7)); // weeks start Monday
    const has = new Set();
    for (const e of evs) {
      const s = startOfDay(parseWhen(e.start, e.allDay));
      const en = parseWhen(e.end || e.start, e.allDay);
      for (let d = new Date(s); d < en || sameDay(d, s); d.setDate(d.getDate() + 1)) { has.add(dayKey(d)); if (has.size > 5000) break; }
    }
    const cells = [];
    const weeks = Math.ceil(((first.getDay() + 6) % 7 + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const cls = [d.getMonth() !== first.getMonth() ? 'out' : '', sameDay(d, today) ? 'today' : '', S.cal.day && sameDay(d, S.cal.day) ? 'sel' : '', has.has(dayKey(d)) ? 'has' : ''].join(' ');
      cells.push(h('button', { type: 'button', class: cls, 'aria-label': d.toDateString(), onclick: () => { const same = S.cal.day && sameDay(S.cal.day, d); S.cal.day = same ? null : d; S.cal.mode = 'agenda'; if (!same) S.cal.week = startOfWeek(d); loadCal(); render(); } }, d.getDate()));
    }
    const shift = (n) => { S.cal.month = new Date(first.getFullYear(), first.getMonth() + n, 1); loadCal(); render(); };
    return h('div', { class: 'lower', style: 'flex:none' },
      h('div', { class: 'sh-head', style: 'min-height:30px' },
        h('button', { class: 'arr', type: 'button', 'aria-label': 'Previous month', onclick: () => shift(-1) }, icon('left', 14)),
        h('h1', { class: 'hd', style: 'font-size:19px;flex:1;text-align:center' }, first.toLocaleDateString([], { month: 'long', year: 'numeric' })),
        h('button', { class: 'arr', type: 'button', 'aria-label': 'Next month', onclick: () => shift(1) }, icon('right', 14))),
      h('div', { class: 'mini' }, ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => h('span', { class: 'dh' }, x)), cells));
  }

  function quickAdd() {
    const d = S.ev;
    const text = (d && d.quick || '').trim();
    if (!text) return;
    busy('quick', async () => {
      const ev = await call('cal:quickAdd', d.calendarId, text);
      S.ev = null;
      await loadCal(true);
      S.cal.sel = d.calendarId + '|' + (ev && ev.id); S.calTab = 'event';
      toast('Event added.');
    });
  }

  function deleteEvent(ev) {
    if (!confirmInline('ev' + ev.key)) return;
    busy('delev', async () => {
      await call('cal:delete', ev.calendarId, ev.id);
      S.cal.sel = null; S.calTab = 'week';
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
  const blankCompose = () => ({ mode: 'new', to: '', cc: '', bcc: '', showCc: false, subject: '', body: '', html: sigBlock(), threadId: '', inReplyTo: '', references: '', attach: [], draftId: '' });

  // ---------- safe HTML for the editor (drafts, signatures from Gmail) ----------
  const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'BR', 'P', 'DIV', 'SPAN', 'UL', 'OL', 'LI', 'A', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'PRE', 'CODE', 'IMG', 'TABLE', 'TBODY', 'TR', 'TD', 'TH', 'FONT', 'HR']);
  function sanitizeHtml(html) {
    const doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
    const rootEl = doc.body.firstChild;
    (function walk(node) {
      for (const el of [...node.children]) {
        if (!ALLOWED.has(el.tagName)) {
          if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'SVG', 'MATH', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT'].includes(el.tagName)) { el.remove(); continue; }
          walk(el);
          el.replaceWith(...el.childNodes);
          continue;
        }
        for (const a of [...el.attributes]) {
          const keep = (el.tagName === 'A' && a.name === 'href' && /^(https?:|mailto:)/i.test(a.value)) ||
            (el.tagName === 'IMG' && a.name === 'src' && /^https:/i.test(a.value)) ||
            (el.tagName === 'IMG' && (a.name === 'width' || a.name === 'height' || a.name === 'alt') && /^[\w .%-]*$/.test(a.value));
          if (!keep) el.removeAttribute(a.name);
        }
        if (el.tagName === 'A') { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noreferrer'); }
        walk(el);
      }
    })(rootEl);
    return rootEl.innerHTML;
  }
  const escText = (t) => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const textToHtml = (t) => escText(t).replace(/\r?\n/g, '<br>');
  function sigBlock() {
    return S.signature && S.signature.html ? '<br><br><div class="gd-sig">-- <br>' + sanitizeHtml(S.signature.html) + '</div>' : '';
  }

  // One editor element per compose, kept across re-renders so typing isn't lost.
  let editorEl = null;
  let editorFor = null;
  function Editor(c) {
    if (!editorEl || editorFor !== c) {
      editorEl = h('div', { id: 'c-editor', class: 'field prose editor', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Message', spellcheck: 'true' });
      editorEl.innerHTML = c.html || '';
      editorEl.addEventListener('input', () => { c.html = editorEl.innerHTML; });
      editorEl.addEventListener('paste', (e) => {
        e.preventDefault();
        const html = e.clipboardData.getData('text/html');
        if (html) document.execCommand('insertHTML', false, sanitizeHtml(html));
        else document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      });
      editorFor = c;
    }
    return editorEl;
  }
  let savedRange = null;
  function fmtBtn(label, title, run) {
    return h('button', { class: 'fbtn', type: 'button', title, 'aria-label': title, onmousedown: (e) => { e.preventDefault(); run(); if (editorEl) S.compose.html = editorEl.innerHTML; } }, label);
  }
  function Toolbar() {
    const ex = (cmd, val) => () => document.execCommand(cmd, false, val);
    return h('div', { class: 'ftool' },
      fmtBtn(h('b', null, 'B'), 'Bold (Ctrl+B)', ex('bold')),
      fmtBtn(h('i', null, 'I'), 'Italic (Ctrl+I)', ex('italic')),
      fmtBtn(h('u', null, 'U'), 'Underline (Ctrl+U)', ex('underline')),
      fmtBtn(h('s', null, 'S'), 'Strikethrough', ex('strikeThrough')),
      h('span', { class: 'fsep' }),
      fmtBtn('• List', 'Bulleted list', ex('insertUnorderedList')),
      fmtBtn('1. List', 'Numbered list', ex('insertOrderedList')),
      fmtBtn('❝ Quote', 'Quote', ex('formatBlock', 'blockquote')),
      fmtBtn('Big', 'Heading', ex('formatBlock', 'h3')),
      fmtBtn('Text', 'Normal text', ex('formatBlock', 'div')),
      h('span', { class: 'fsep' }),
      fmtBtn('Link', 'Add link', () => { const sel = getSelection(); savedRange = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null; S.linkOpen = true; S.linkUrl = 'https://'; render(); setTimeout(() => { const t = document.getElementById('link-url'); if (t) { t.focus(); t.select(); } }, 30); }),
      fmtBtn('Clear', 'Remove formatting', ex('removeFormat')),
      S.linkOpen ? h('span', { style: 'display:inline-flex;gap:4px;align-items:center' },
        h('input', { id: 'link-url', class: 'field', style: 'min-height:28px;width:220px', value: S.linkUrl, oninput: (e) => { S.linkUrl = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } if (e.key === 'Escape') { S.linkOpen = false; render(); } } }),
        h('button', { class: 'gbtn sm', type: 'button', onclick: applyLink }, 'Add')) : null);
  }
  function applyLink() {
    const url = S.linkUrl.trim();
    S.linkOpen = false;
    if (!/^(https?:\/\/[^\s]+|mailto:[^\s]+)$/i.test(url)) { toast('Links must start with https://, http:// or mailto:', true); return; }
    if (editorEl) {
      editorEl.focus();
      if (savedRange) { const sel = getSelection(); sel.removeAllRanges(); sel.addRange(savedRange); }
      if (getSelection().isCollapsed) document.execCommand('insertHTML', false, `<a href="${escText(url).replace(/"/g, '&quot;')}">${escText(url)}</a>`);
      else document.execCommand('createLink', false, url);
      S.compose.html = editorEl.innerHTML;
    }
    render();
  }

  function openThread(t) {
    if (t.draft) { openDraft(t); return; }
    S.mail.sel = t.id; S.mailTab = 'read'; S.mail.thread = null; S.mail.open = null; S.mail.msgLoading = true; render();
    call('mail:thread', t.id).then((th) => {
      if (S.mail.sel !== t.id) return;
      S.mail.thread = th;
      S.mail.open = th.messages[th.messages.length - 1] || null;
      S.mail.msgLoading = false;
      if (th.unread) {
        call('mail:modify', t.id, [], ['UNREAD']).then(() => { t.unread = false; th.unread = false; pollUnread(); }).catch(() => {});
      }
      render();
    }).catch((e) => { S.mail.msgLoading = false; toast(e.message, true); render(); });
  }

  function openDraft(t) {
    S.mail.sel = t.id;
    busy('draftOpen', async () => {
      const d = await call('mail:getDraft', t.draftId);
      S.compose = {
        ...blankCompose(), mode: 'draft', draftId: d.draftId, to: d.to, cc: d.cc, bcc: d.bcc, showCc: !!(d.cc || d.bcc), subject: d.subject,
        html: d.html ? sanitizeHtml(d.html) : textToHtml(d.text), threadId: d.threadId, inReplyTo: d.inReplyTo, references: d.references,
        attach: d.attachments.map((a) => ({ kind: 'gmail', msgId: d.id, attId: a.id, name: a.name, mimeType: a.mimeType, size: a.size })),
      };
      S.mailTab = 'write';
    });
  }

  function mailDoc(msg) {
    // Keep the sender's layout; only add a white page, links in a new window,
    // and images that fit. Scripts are blocked by the viewer's policy anyway.
    const base = '<meta charset="utf-8"><base target="_blank"><style>html{background:#fff}body{margin:12px;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>';
    if (msg.html) {
      const html = msg.html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<meta[^>]+http-equiv[^>]*>/gi, '').replace(/<base[^>]*>/gi, '');
      if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + base);
      return '<!doctype html><html><head>' + base + '<style>body{font:14px/1.5 "Segoe UI",system-ui,sans-serif;color:#222}</style></head><body>' + html + '</body></html>';
    }
    return '<!doctype html><html><head>' + base + '<style>body{font:14px/1.5 "Segoe UI",system-ui,sans-serif;color:#222}pre{white-space:pre-wrap;font:inherit}</style></head><body><pre>' + escText(msg.text).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>') + '</pre></body></html>';
  }

  // Remote images: hidden until asked, per message or per sender.
  const hasRemote = (msg) => !!msg.html && /(?:src|background|srcset)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?\s*(?:https?:)?\/\/|<link[^>]+href\s*=\s*["']?\s*(?:https?:)?\/\//i.test(msg.html);
  const imagesAllowed = (msg) => !!msg && ((S.mail.showImages && S.mail.showImages.has(msg.id)) || (S.settings.imagesFrom || []).includes(addrOf(msg.from).toLowerCase()));

  // Verification / sign-in codes: find them so they can be copied in one click.
  function findCodes(msg) {
    const text = ((msg.subject || '') + '\n' + (msg.text || htmlToText(msg.html))).slice(0, 6000);
    if (!/\b(code|otp|passcode|verification|verify|pin|one[- ]time|2fa|security|login|sign[- ]in)\b/i.test(text)) return [];
    const out = new Set();
    const re = /\b([0-9]{4,8}|[0-9]{3}[- ][0-9]{3}|(?=[A-Z0-9]*[0-9])(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6,8})\b/g;
    let m;
    while ((m = re.exec(text)) && out.size < 3) {
      const near = text.slice(Math.max(0, m.index - 120), m.index + m[0].length + 40);
      if (!/(code|otp|passcode|verif|pin|one[- ]time|2fa|security|log ?in|sign[- ]in)/i.test(near)) continue;
      if (/^(19|20)\d\d$/.test(m[1]) && /(19|20)\d\d/.test(near.replace(m[1], ''))) continue; // looks like a year
      out.add(m[1]);
    }
    return [...out];
  }

  const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const fmtWhen = (ms) => { const d = new Date(ms); return fmtDay(d) + ' ' + fmtTime(d); };

  function MailScreen() {
    if (!S.google.connected) return [Sheet(h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Mail')), NeedGoogle('mail')), Panel([{ id: 'x', label: 'Read' }], 'x', () => {}, null)];
    const items = S.mail.items || [];
    const setLabel = (l) => { S.mail.label = l; selIds().clear(); S.mail.selAll = false; S.mail.items = null; S.mail.next = null; S.mail.sel = null; S.mail.thread = null; S.mail.open = null; if (l !== '__queue') loadMail(true); render(); };
    const main = [['INBOX', 'Inbox'], ['STARRED', 'Starred'], ['SENT', 'Sent'], ['DRAFT', 'Drafts']];
    const others = [{ id: '__queue', name: `Scheduled & snoozed (${S.queue.length})` }, ...(S.mail.labels || []).filter((l) => !main.some(([id]) => id === l.id))];
    const inQueue = S.mail.label === '__queue';
    const sheet = Sheet(
      h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Mail'), h('span', { class: 'count', title: 'Unread in inbox' }, icon('mail', 15), S.mail.unread),
        h('span', { style: 'flex:1' }),
        main.map(([id, label]) => h('button', { class: 'mode', type: 'button', 'aria-pressed': String(S.mail.label === id), onclick: () => setLabel(id) }, label)),
        h('select', { class: 'field', style: 'min-height:30px;max-width:96px;padding:0 4px;font-size:15px', 'aria-label': 'More folders and labels', onchange: (e) => { if (e.target.value) setLabel(e.target.value); } },
          h('option', { value: '' }, main.some(([id]) => id === S.mail.label) ? 'More…' : ((others.find((l) => l.id === S.mail.label) || {}).name || 'More…')),
          others.map((l) => h('option', { value: l.id, selected: l.id === S.mail.label ? 'selected' : null }, l.name))),
        h('button', { class: 'arr', style: 'width:30px;height:30px', type: 'button', title: 'Refresh', 'aria-label': 'Refresh', onclick: () => { loadMail(true); pollUnread(); } }, S.mail.loading ? h('span', { class: 'spin', style: 'width:12px;height:12px' }) : icon('refresh', 14))),
      S.google.needsReauth ? h('div', { class: 'banner' }, 'Sign in again for signatures, filters and all calendars: ', h('button', { class: 'gbtn sm', type: 'button', onclick: () => { S.setSec = 'google'; go('settings'); } }, 'Open Google settings')) : null,
      h('div', { style: 'display:flex;gap:8px;margin-top:4px' },
        h('input', { id: 'mail-q', class: 'field', style: 'flex:1;min-width:0', placeholder: 'Search all mail, e.g. from:sam has:attachment (Enter)', value: S.mail.q, oninput: (e) => { S.mail.q = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') { if (inQueue) S.mail.label = 'INBOX'; S.mail.items = null; loadMail(true); } } }),
        h('button', { class: 'arr', style: 'width:34px;height:34px', type: 'button', title: 'Write (C)', 'aria-label': 'Write an email', onclick: () => compose() }, icon('plus', 16))),
      inQueue ? h('div', { class: 'list', 'data-scroll': 'mail-queue' },
        S.queue.length ? S.queue.slice().sort((a, b) => a.at - b.at).map((q) => h('div', { class: 'row tall' },
          h('span'), icon(q.kind === 'snooze' ? 'cal' : 'mail', 16),
          h('span', { class: 'nm' }, (q.kind === 'snooze' ? 'Snoozed: ' : 'Send: ') + (q.subject || '(no subject)'), h('span', { class: 'sub' }, (q.kind === 'snooze' ? 'Back in inbox ' : 'Goes ') + fmtWhen(q.at) + (q.to ? ' · to ' + q.to : '') + (S.google.accounts.length > 1 ? ' · ' + q.account : '') + (q.error ? ' · failed: ' + q.error : ''))),
          h('button', { class: 'gbtn sm', type: 'button', onclick: () => cancelQueued(q) }, q.kind === 'snooze' ? 'Unsnooze' : 'Cancel'), h('span'))) :
          h('div', { class: 'empty' }, 'Nothing scheduled or snoozed.')) :
      catsOn() && !inQueue ? CatTabs() : null,
      catsOn() && !inQueue && ['promotions', 'social', 'forums'].includes(S.mail.cat) ? CatTools() : null,
      !inQueue && items.length ? BulkBar(items) : null,
      h('div', { class: 'list', 'data-scroll': 'mail-list-' + S.mail.label },
        S.mail.err ? Err(S.mail.err, () => loadMail(true)) : S.mail.items === null ? Loading() : [
          items.length ? items.map((m, i) => h('div', { class: 'row mcard' + (m.unread ? ' unread' : '') + (S.mail.sel === m.id ? ' sel' : '') + (selIds().has(m.id) ? ' picked' : ''), onclick: () => openThread(m) },
            h('input', { type: 'checkbox', class: 'chk mpick', checked: selIds().has(m.id), 'aria-label': 'Select', onclick: (e) => { e.stopPropagation(); pickRow(m, i, e.target.checked, e.shiftKey); } }),
            icon(m.draft ? 'save' : m.starred ? 'star' : 'mail', 16),
            h('span', { class: 'nm' }, (m.draft ? 'Draft to: ' + (nameOf(m.to) || '(nobody yet)') : S.mail.label === 'SENT' ? 'To: ' + nameOf(m.to) : nameOf(m.from)) + (m.count > 1 ? `  (${m.count})` : ''), h('span', { class: 'sub' }, decodeEntities(m.subject) + ' — ' + decodeEntities(m.snippet))),
            h('span', { class: 'meta' }, fmtShort(new Date(m.date))),
            h('button', { class: 'arr mdel', type: 'button', title: m.draft ? 'Delete draft' : 'Move to trash', 'aria-label': m.draft ? 'Delete draft' : 'Move to trash', disabled: !!S.busy['del:' + m.id], onclick: (e) => { e.stopPropagation(); quickDelete(m); } }, icon('x', 14)))) :
            h('div', { class: 'empty' }, S.mail.q ? 'No mail matches.' : 'Nothing here.'),
          S.mail.next ? h('div', { style: 'padding:8px 0' }, h('button', { class: 'gbtn sm', type: 'button', disabled: S.mail.loading, onclick: () => loadMail(false, true) }, S.mail.loading ? h('span', { class: 'spin' }) : 'Load more')) : null,
        ]),
      h('div', { class: 'kbhint' }, 'Keys: X select · C write · R reply · A reply all · F forward · E archive · # trash · S star · U unread · J/K next/previous · / search'),
    );

    let body;
    if (S.mailTab === 'write') body = Compose();
    else if (S.mail.msgLoading) body = Loading('Opening…');
    else if (!S.mail.thread) body = h('div', { class: 'empty light' }, 'Pick a conversation on the left.');
    else body = ThreadView();
    const writeLabel = !S.compose ? 'Write' : ({ reply: 'Reply', forward: 'Forward', draft: 'Draft' })[S.compose.mode] || 'Write';
    const panel = Panel([{ id: 'read', label: 'Read' }, { id: 'write', label: writeLabel }], S.mailTab,
      (t) => { if (t === 'write' && !S.compose) S.compose = blankCompose(); S.mailTab = t; render(); }, null, body);
    return [sheet, panel];
  }

  function compose() { S.compose = blankCompose(); S.mailTab = 'write'; if (S.screen !== 'mail') go('mail'); else render(); setTimeout(() => { const t = document.getElementById('c-to'); if (t) t.focus(); }, 60); }

  function snoozeTimes() {
    const now = new Date();
    const at = (d, hh) => { const x = new Date(now); x.setDate(x.getDate() + d); x.setHours(hh, 0, 0, 0); return x.getTime(); };
    const sat = (6 - now.getDay() + 7) % 7 || 7;
    const mon = (8 - now.getDay()) % 7 || 7;
    const list = [];
    if (now.getHours() < 17) list.push(['Later today (6 PM)', at(0, 18)]);
    list.push(['Tomorrow 8 AM', at(1, 8)], ['This weekend (Sat 9 AM)', at(sat, 9)], ['Next week (Mon 8 AM)', at(mon, 8)]);
    return list;
  }

  function ThreadView() {
    const th = S.mail.thread;
    const m = S.mail.open || th.messages[th.messages.length - 1];
    const inInbox = th.labels.includes('INBOX');
    const userLabels = (S.mail.labels || []).filter((l) => !l.system);
    const subject = (th.messages[0] && th.messages[0].subject) || '(no subject)';
    const act = (label, ic, fn, cls, title) => h('button', { class: 'gbtn sm' + (cls ? ' ' + cls : ''), type: 'button', title: title || label, onclick: fn }, ic ? icon(ic, 13) : null, label);
    return h('div', { class: 'wcard card mailcard' },
      h('div', { style: 'display:flex;align-items:flex-start;gap:10px' }, h('h3', { class: 'hd selectable', style: 'flex:1' }, decodeEntities(subject)), th.messages.length > 1 ? h('span', { class: 'stamp', style: 'color:#5d5848' }, th.messages.length + ' messages') : null),
      h('div', { class: 'btnrow', style: 'margin-top:4px' },
        act('Reply', 'reply', () => reply(m, false), null, 'Reply (R)'),
        act('Reply all', 'reply', () => reply(m, true), null, 'Reply all (A)'),
        act('Forward', 'fwd', () => forward(m), null, 'Forward (F)'),
        inInbox ? act('Archive', 'archive', () => threadAction('archive'), null, 'Archive (E)') : act('Move to inbox', 'archive', () => threadAction('inbox')),
        h('select', { class: 'field', style: 'min-height:28px;padding:0 4px;font-size:15px', 'aria-label': 'Snooze', onchange: (e) => { const v = Number(e.target.value); e.target.value = ''; if (v) snooze(v); } },
          h('option', { value: '' }, 'Snooze…'), snoozeTimes().map(([l, t]) => h('option', { value: String(t) }, l))),
        act(th.starred ? 'Unstar' : 'Star', 'star', () => threadAction(th.starred ? 'unstar' : 'star'), null, 'Star (S)'),
        act('Unread', null, () => threadAction('unread'), null, 'Mark unread (U)'),
        th.labels.includes('SPAM') ? act('Not spam', null, () => threadAction('notspam')) : act('Spam', null, () => threadAction('spam')),
        act('Trash', 'trash', () => threadAction('trash'), 'warn', 'Trash (#)'),
        h('select', { class: 'field', style: 'min-height:28px;padding:0 4px;font-size:15px', 'aria-label': 'Labels', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v === '__new') newLabel(); else if (v) threadAction('label', v); } },
          h('option', { value: '' }, 'Label…'), userLabels.map((l) => h('option', { value: l.id }, (th.labels.includes(l.id) ? '✓ ' : '') + l.name)), h('option', { value: '__new' }, '+ New label…')),
        act('Filter like this', null, () => { S.filterDraft = { ...blankFilter(), from: addrOf(m.from) }; S.setSec = 'filters'; go('settings'); }),
        act('Gmail', 'ext', () => desk['open:url']('https://mail.google.com/mail/u/0/#all/' + encodeURIComponent(th.id)))),
      S.labelOpen ? h('div', { style: 'display:flex;gap:6px;margin-top:6px' },
        h('input', { id: 'new-label', class: 'field', style: 'flex:1', placeholder: 'New label name', value: S.labelName || '', oninput: (e) => { S.labelName = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') createLabelAndApply(); } }),
        h('button', { class: 'gbtn sm', type: 'button', onclick: createLabelAndApply }, 'Create and add'),
        h('button', { class: 'gbtn sm', type: 'button', onclick: () => { S.labelOpen = false; render(); } }, 'Cancel')) : null,
      th.messages.length > 1 ? h('div', { class: 'msglist scroll' }, th.messages.map((x) => h('button', { type: 'button', class: 'msgrow' + (x.id === m.id ? ' on' : ''), onclick: () => { S.mail.open = x; render(); } },
        h('b', null, nameOf(x.from)), h('span', null, (x.text || htmlToText(x.html)).replace(/\s+/g, ' ').slice(0, 120)), h('em', null, fmtShort(new Date(x.date)))))) : null,
      h('div', { style: 'display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;margin-top:8px' },
        h('span', { class: 'from selectable' }, nameOf(m.from)), h('span', { class: 'addr selectable' }, addrOf(m.from)),
        h('span', { style: 'margin-left:auto;font-weight:500;font-size:15px;color:#6b6655' }, new Date(m.date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))),
      m.to ? h('div', { class: 'addr selectable' }, 'To: ' + m.to + (m.cc ? ' · Cc: ' + m.cc : '')) : null,
      m.attachments.length ? h('div', { class: 'atts' }, m.attachments.map((a) => h('div', { class: 'att' }, icon('clip', 14), h('span', { class: 'an', title: a.name }, a.name), h('span', { class: 'as' }, fmtSize(a.size)),
        h('button', { class: 'gbtn sm', type: 'button', onclick: () => openAtt(m, a) }, 'Open'),
        h('button', { class: 'gbtn sm', type: 'button', onclick: () => saveAtt(m, a) }, icon('save', 13), 'Save')))) : null,
      hasRemote(m) && !imagesAllowed(m) ? h('div', { class: 'imgbar' }, icon('x', 13), 'Images are hidden so the sender can\'t track when you open this.',
        h('button', { class: 'gbtn sm', type: 'button', onclick: () => { S.mail.showImages = new Set([...(S.mail.showImages || []), m.id]); render(); } }, 'Show images'),
        h('button', { class: 'gbtn sm', type: 'button', onclick: () => { const a = addrOf(m.from).toLowerCase(); saveSetting({ imagesFrom: [...new Set([...(S.settings.imagesFrom || []), a])] }); toast('Images from ' + a + ' will always show.'); } }, 'Always from this sender')) : null,
      findCodes(m).length ? h('div', { class: 'codes' }, findCodes(m).map((c) => h('button', { class: 'codechip', type: 'button', title: 'Copy code', onclick: () => call('clip:write', c.replace(/[- ]/g, '')).then(() => toast('Copied ' + c)).catch((e) => toast(e.message, true)) }, h('span', null, 'Code'), h('b', null, c), icon('save', 13), 'Copy'))) : null,
      h('div', { id: 'mail-slot', class: 'mailframe' }));
  }

  function newLabel() { S.labelOpen = true; S.labelName = ''; render(); setTimeout(() => { const t = document.getElementById('new-label'); if (t) t.focus(); }, 30); }
  function createLabelAndApply() {
    busy('label', async () => {
      const l = await call('mail:createLabel', S.labelName);
      S.labelOpen = false;
      S.mail.labels = await call('mail:labels');
      threadAction('label', l.id);
    });
  }

  function snooze(at) {
    const th = S.mail.thread;
    if (!th) return;
    busy('snooze', async () => {
      await call('mail:snooze', { threadId: th.id, at, subject: (th.messages[0] && th.messages[0].subject) || '' });
      if (S.mail.label === 'INBOX') { S.mail.items = (S.mail.items || []).filter((x) => x.id !== th.id); S.mail.thread = null; S.mail.open = null; S.mail.sel = null; }
      toast('Snoozed until ' + fmtWhen(at) + '. It comes back to your inbox then (Workspace needs to be running, in the tray is fine).');
      pollUnread();
    });
  }

  function cancelQueued(q) {
    busy('qcancel', async () => {
      const it = await call('queue:cancel', q.id);
      if (it.kind === 'snooze') {
        toast('Back in your inbox.');
        if (S.mail.label === 'INBOX') loadMail(true);
      } else {
        restoreCompose(it.mail);
        toast('Cancelled. The email is back in the Write tab.');
      }
    });
  }

  function restoreCompose(mail) {
    S.compose = { ...blankCompose(), ...mail, html: mail.html, showCc: !!(mail.cc || mail.bcc) };
    S.mailTab = 'write';
    if (S.screen !== 'mail') go('mail'); else render();
  }

  const CAT_LABELS = [['primary', 'Primary'], ['updates', 'Updates'], ['promotions', 'Promotions'], ['social', 'Social'], ['forums', 'Forums'], ['all', 'All']];
  function setCat(c) {
    S.mail.cat = c; selIds().clear(); S.mail.selAll = false;
    S.mail.items = null; S.mail.next = null; S.mail.sel = null; S.mail.thread = null; S.mail.open = null;
    loadMail(true); render();
  }
  function CatTabs() {
    const cur = S.mail.cat || 'primary';
    const n = S.mail.catCounts || {};
    return h('div', { class: 'cattabs', role: 'tablist', 'aria-label': 'Inbox categories' }, CAT_LABELS.map(([id, label]) =>
      h('button', { class: 'cattab', role: 'tab', type: 'button', 'aria-selected': String(cur === id), onclick: () => setCat(id) }, label, n[id] ? h('span', { class: 'cn' }, n[id] > 99 ? '99+' : n[id]) : null)));
  }
  function CatTools() {
    const c = S.mail.cat;
    const name = (CAT_LABELS.find((x) => x[0] === c) || [])[1];
    return h('div', { class: 'cattools' },
      h('span', null, `${name} stay out of Primary, don't notify you and don't count as unread.`),
      h('button', { class: 'gbtn sm', type: 'button', disabled: !!S.busy.bulk, onclick: () => { S.mail.selAll = true; runBulk('read'); } }, 'Mark all read'),
      h('button', { class: 'gbtn sm', type: 'button', disabled: !!S.busy.bulk, onclick: () => { S.mail.selAll = true; runBulk('archive'); } }, 'Archive all'),
      h('button', { class: 'gbtn sm', type: 'button', disabled: !!S.busy.autoflt, onclick: () => autoArchiveCat(c, name) }, `Skip the inbox for ${name.toLowerCase()} from now on`));
  }
  function autoArchiveCat(c, name) {
    if (!confirmInline('autoflt' + c)) return;
    busy('autoflt', async () => {
      await call('mail:createFilter', { query: 'category:' + c, archive: true });
      S.filters = null;
      toast(`Done. New ${name.toLowerCase()} now skip your inbox (still searchable, and in All Mail). Undo it in Settings > Mail > Filters.`, false, null, 9000);
    });
  }

  // ---------- multi-select and bulk actions (Gmail batchModify) ----------
  const selIds = () => S.mail.selIds || (S.mail.selIds = new Set());
  let lastPick = -1;
  function pickRow(m, i, on, shift) {
    const set = selIds();
    const items = S.mail.items || [];
    if (shift && lastPick >= 0) { const [a, b] = [Math.min(lastPick, i), Math.max(lastPick, i)]; for (let k = a; k <= b; k++) on ? set.add(items[k].id) : set.delete(items[k].id); }
    else on ? set.add(m.id) : set.delete(m.id);
    lastPick = i;
    S.mail.selAll = false;
    render();
  }
  const INVERSE = { trash: 'untrash', archive: 'inbox', inbox: 'archive', read: 'unread', unread: 'read', spam: 'notspam', notspam: 'spam', star: 'unstar', unstar: 'star' };
  const LEAVES = { trash: true, archive: (l) => l === 'INBOX', spam: true, notspam: (l) => l === 'SPAM', inbox: (l) => l !== 'INBOX' && l !== 'STARRED' };
  function BulkBar(items) {
    const set = selIds();
    const n = items.filter((m) => set.has(m.id)).length;
    const allPage = n === items.length && n > 0;
    const act = (label, action, cls) => h('button', { class: 'gbtn sm' + (cls ? ' ' + cls : ''), type: 'button', disabled: !!S.busy.bulk, onclick: () => runBulk(action) }, label);
    return h('div', { class: 'bulkbar' },
      h('input', { type: 'checkbox', class: 'chk', checked: allPage, 'aria-label': 'Select all on this page', onclick: () => { if (allPage) set.clear(); else items.forEach((m) => set.add(m.id)); S.mail.selAll = false; render(); } }),
      !n ? h('span', { class: 'bhint' }, 'Select emails to act on many at once (Shift-click selects a range)') : [
        h('b', null, S.mail.selAll ? `All ${S.mail.matchCount ? (S.mail.matchExact ? '' : '~') + S.mail.matchCount.toLocaleString() : ''} matching` : `${n} selected`),
        S.busy.bulk ? h('span', { class: 'spin' }) : null,
        act('Trash', 'trash', 'warn'), S.mail.label === 'INBOX' ? act('Archive', 'archive') : act('To inbox', 'inbox'), act('Read', 'read'), act('Unread', 'unread'), S.mail.label === 'SPAM' ? act('Not spam', 'notspam') : act('Spam', 'spam'),
        h('select', { class: 'field', style: 'min-height:28px;padding:0 4px;font-size:15px;max-width:90px', 'aria-label': 'Label selected', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) runBulk(v); } },
          h('option', { value: '' }, 'Label…'), (S.mail.labels || []).filter((l) => !l.system).map((l) => h('option', { value: 'label:' + l.id }, l.name))),
        h('button', { class: 'slink', type: 'button', onclick: () => { set.clear(); S.mail.selAll = false; render(); } }, 'Clear'),
        allPage && S.mail.next && !S.mail.selAll ? h('button', { class: 'slink strong', type: 'button', onclick: selectAllMatching }, 'Select all matching this ' + (S.mail.q ? 'search' : 'folder')) : null,
      ]);
  }
  function selectAllMatching() {
    S.mail.selAll = true; S.mail.matchCount = 0; render();
    call('mail:count', { label: S.mail.label, q: mailQ() || undefined }).then((r) => { S.mail.matchCount = r.count; S.mail.matchExact = r.exact; render(); }).catch(() => {});
  }
  function runBulk(action) {
    const items = S.mail.items || [];
    const set = selIds();
    const picked = items.filter((m) => set.has(m.id) && !m.draft);
    const all = !!S.mail.selAll;
    if (!picked.length && !all) return;
    if (all && !confirmInline('bulk' + action)) return;
    const label = S.mail.label;
    busy('bulk', async () => {
      const target = all ? { label, q: mailQ() || undefined } : { ids: picked.flatMap((m) => m.msgIds || []) };
      const r = await call('mail:bulk', action, target);
      const leaves = typeof LEAVES[action] === 'function' ? LEAVES[action](label) : !!LEAVES[action];
      const pickedIds = new Set(picked.map((m) => m.id));
      if (all) { S.mail.items = null; S.mail.next = null; loadMail(true); }
      else if (leaves) S.mail.items = items.filter((m) => !pickedIds.has(m.id));
      else for (const m of picked) { if (action === 'read') m.unread = false; if (action === 'unread') m.unread = true; if (action === 'star') m.starred = true; if (action === 'unstar') m.starred = false; }
      if (S.mail.sel && (all || pickedIds.has(S.mail.sel)) && leaves) { S.mail.sel = null; S.mail.thread = null; S.mail.open = null; }
      set.clear(); S.mail.selAll = false;
      const inv = /^label:/.test(action) ? 'unlabel:' + action.slice(6) : INVERSE[action];
      const what = { trash: 'Moved to trash', archive: 'Archived', inbox: 'Moved to inbox', read: 'Marked read', unread: 'Marked unread', spam: 'Marked as spam', notspam: 'Moved to inbox' }[action] || 'Label added';
      toast(`${what}: ${r.count.toLocaleString()} email${r.count === 1 ? '' : 's'}${r.more ? ' (stopped at 20,000; run it again for the rest)' : ''}.`, false, inv ? { label: 'Undo', run: () => busy('bulk', async () => { await call('mail:bulk', inv, { ids: r.ids }); S.mail.items = null; loadMail(true); pollUnread(); toast('Undone.'); }) } : null, 10000);
      pollUnread();
    });
  }

  // Quick delete from the list: trash a thread (Undo puts it back) or delete a draft.
  function quickDelete(m) {
    const label = S.mail.label;
    busy('del:' + m.id, async () => {
      if (m.draft) await call('mail:deleteDraft', m.draftId);
      else if (m.msgIds && m.msgIds.length) await call('mail:bulk', 'trash', { ids: m.msgIds });
      else await call('mail:trash', m.id);
      const list = S.mail.items || [];
      const at = list.findIndex((x) => x.id === m.id);
      S.mail.items = list.filter((x) => x.id !== m.id);
      if (S.mail.sel === m.id) { S.mail.sel = null; S.mail.thread = null; S.mail.open = null; }
      if (m.draft) toast('Draft deleted.');
      else toast('Moved to trash.', false, { label: 'Undo', run: () => {
        (m.msgIds && m.msgIds.length ? call('mail:bulk', 'untrash', { ids: m.msgIds }) : call('mail:untrash', m.id)).then(() => {
          if (S.mail.label === label && S.mail.items && !S.mail.items.some((x) => x.id === m.id)) { S.mail.items.splice(Math.max(0, at), 0, m); render(); }
          pollUnread();
        }).catch((e) => toast(e.message, true));
      } });
      pollUnread();
    });
  }

  function threadAction(kind, labelId) {
    const th = S.mail.thread;
    if (!th) return;
    const li = (S.mail.items || []).find((x) => x.id === th.id);
    const drop = () => {
      const list = S.mail.items || [];
      const i = list.findIndex((x) => x.id === th.id);
      S.mail.items = list.filter((x) => x.id !== th.id);
      S.mail.thread = null; S.mail.open = null; S.mail.sel = null;
      const nx = S.mail.items[i] || S.mail.items[i - 1];
      if (nx) openThread(nx);
    };
    const map = {
      archive: [[], ['INBOX'], 'Archived.', true], inbox: [['INBOX'], [], 'Moved to inbox.', false],
      star: [['STARRED'], [], null, false], unstar: [[], ['STARRED'], null, false],
      unread: [['UNREAD'], [], 'Marked unread.', false], spam: [['SPAM'], ['INBOX'], 'Marked as spam.', true], notspam: [['INBOX'], ['SPAM'], 'Moved to inbox.', true],
    };
    busy('mailact', async () => {
      if (kind === 'trash') { await call('mail:trash', th.id); drop(); toast('Moved to trash.'); }
      else if (kind === 'label') {
        const has = th.labels.includes(labelId);
        await call('mail:modify', th.id, has ? [] : [labelId], has ? [labelId] : []);
        th.labels = has ? th.labels.filter((x) => x !== labelId) : [...th.labels, labelId];
        toast(has ? 'Label removed.' : 'Label added.');
      } else {
        const [add, rem, msg, leaves] = map[kind];
        await call('mail:modify', th.id, add, rem);
        th.labels = [...new Set([...th.labels.filter((x) => !rem.includes(x)), ...add])];
        th.starred = th.labels.includes('STARRED');
        if (li) { li.starred = th.starred; li.unread = th.labels.includes('UNREAD'); }
        if (leaves && (S.mail.label === 'INBOX' || S.mail.label === 'SPAM')) drop();
        if (msg) toast(msg);
      }
      pollUnread();
    });
  }

  function openAtt(m, a) { busy('att', () => call('mail:openAttachment', m.id, a.id, a.name)); }
  function saveAtt(m, a) {
    busy('att', async () => {
      const p = await call('mail:saveAttachment', m.id, a.id, a.name);
      if (p) { toast('Saved to ' + p); desk['open:showItem'](p); }
    });
  }

  function laterTimes() {
    const now = new Date();
    const at = (d, hh) => { const x = new Date(now); x.setDate(x.getDate() + d); x.setHours(hh, 0, 0, 0); return x.getTime(); };
    const mon = (8 - now.getDay()) % 7 || 7;
    return [['Tomorrow morning (8 AM)', at(1, 8)], ['Tomorrow afternoon (1 PM)', at(1, 13)], ['Monday morning (8 AM)', at(mon, 8)]];
  }

  function Compose() {
    const c = S.compose || (S.compose = blankCompose());
    const total = c.attach.reduce((n, a) => n + (a.size || 0), 0);
    return h('div', { class: 'wcard card', style: 'display:flex;flex-direction:column;gap:8px;flex:1;min-height:0;max-width:980px' },
      h('div', { style: 'display:flex;align-items:center;gap:10px' }, h('h3', { class: 'hd', style: 'flex:1' }, ({ reply: 'Reply', forward: 'Forward', draft: 'Draft' })[c.mode] || 'New email'),
        S.google.accounts.length > 1 ? h('span', { style: 'font-weight:500;font-size:14px;color:#6b6655' }, 'From ' + S.google.email) : null,
        c.showCc ? null : h('button', { class: 'mode', type: 'button', onclick: () => { c.showCc = true; render(); } }, 'Cc / Bcc')),
      h('input', { id: 'c-to', class: 'field', placeholder: 'To (separate several with commas)', value: c.to, oninput: (e) => { c.to = e.target.value; } }),
      c.showCc ? h('div', { style: 'display:flex;gap:8px' },
        h('input', { id: 'c-cc', class: 'field', style: 'flex:1', placeholder: 'Cc', value: c.cc, oninput: (e) => { c.cc = e.target.value; } }),
        h('input', { id: 'c-bcc', class: 'field', style: 'flex:1', placeholder: 'Bcc', value: c.bcc, oninput: (e) => { c.bcc = e.target.value; } })) : null,
      h('input', { id: 'c-subj', class: 'field', placeholder: 'Subject', value: c.subject, oninput: (e) => { c.subject = e.target.value; } }),
      Toolbar(),
      Editor(c),
      c.attach.length ? h('div', { class: 'atts' }, c.attach.map((a, i) => h('div', { class: 'att' }, icon('clip', 14), h('span', { class: 'an', title: a.name }, a.name), h('span', { class: 'as' }, a.size ? fmtSize(a.size) : ''),
        h('button', { class: 'x', style: 'width:26px;height:26px', type: 'button', 'aria-label': 'Remove ' + a.name, onclick: () => { c.attach.splice(i, 1); render(); } }, icon('x', 12))))) : null,
      S.laterOpen ? h('div', { class: 'later' },
        h('span', { style: 'font-weight:600' }, 'Send later:'),
        laterTimes().map(([l, t]) => h('button', { class: 'gbtn sm', type: 'button', onclick: () => sendLater(t) }, l)),
        h('input', { id: 'later-at', class: 'field', type: 'datetime-local', style: 'min-height:28px', value: S.laterAt || '', oninput: (e) => { S.laterAt = e.target.value; } }),
        h('button', { class: 'gbtn sm', type: 'button', onclick: () => { const t = new Date(S.laterAt).getTime(); if (!(t > Date.now())) { toast('Pick a time in the future.', true); return; } sendLater(t); } }, 'Schedule'),
        h('button', { class: 'gbtn sm', type: 'button', onclick: () => { S.laterOpen = false; render(); } }, 'Close')) : null,
      h('div', { class: 'btnrow', style: 'margin-top:0' },
        h('button', { class: 'gbtn round', type: 'button', title: 'Send (Ctrl+Enter)', disabled: S.busy.send, onclick: sendMail }, S.busy.send ? h('span', { class: 'spin' }) : 'Send'),
        h('button', { class: 'gbtn', type: 'button', onclick: () => { S.laterOpen = !S.laterOpen; render(); } }, icon('cal', 14), 'Send later'),
        h('button', { class: 'gbtn', type: 'button', onclick: attachFiles }, icon('clip', 14), 'Attach'),
        h('button', { class: 'gbtn', type: 'button', disabled: S.busy.draft, onclick: saveDraft }, icon('save', 14), c.draftId ? 'Save draft' : 'Save as draft'),
        h('button', { class: 'gbtn', type: 'button', onclick: discardCompose }, c.draftId ? 'Delete draft' : 'Discard'),
        h('span', { style: 'align-self:center;font-weight:500;font-size:14px;color:' + (total > 24e6 ? '#b3261e' : '#6b6655') }, total ? `Attachments ${fmtSize(total)} of 25 MB` : '')));
  }

  function attachFiles() {
    busy('attach', async () => {
      const files = await call('mail:pickFiles');
      S.compose.attach.push(...files.map((f) => ({ kind: 'file', ...f })));
    });
  }

  function myAddr() { return (S.google.email || '').toLowerCase(); }
  function splitAddrs(s) { return String(s || '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((x) => x.trim()).filter(Boolean); }
  function quoteHtml(m) {
    const inner = m.html ? sanitizeHtml(m.html) : textToHtml(m.text);
    return `<br><div>On ${escText(m.date)}, ${escText(m.from)} wrote:</div><blockquote>${inner}</blockquote>`;
  }

  function reply(m, all) {
    const me = myAddr();
    const fromMe = addrOf(m.from).toLowerCase() === me;
    const to = fromMe ? m.to : (m.replyTo || m.from);
    let cc = '';
    if (all) {
      const seen = new Set([me, ...splitAddrs(to).map((a) => addrOf(a).toLowerCase())]);
      const rest = [...splitAddrs(m.to), ...splitAddrs(m.cc)].filter((a) => { const k = addrOf(a).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
      cc = rest.join(', ');
    }
    S.compose = { ...blankCompose(), mode: 'reply', to, cc, showCc: !!cc, subject: /^re:/i.test(m.subject) ? m.subject : 'Re: ' + m.subject, html: '<div><br></div>' + sigBlock() + quoteHtml(m), threadId: m.threadId, inReplyTo: m.messageId, references: m.references };
    S.mailTab = 'write'; render();
    setTimeout(() => { if (editorEl) { editorEl.focus(); const r = document.createRange(); r.setStart(editorEl, 0); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } }, 60);
  }

  function forward(m) {
    const head = `<br><div>---------- Forwarded message ---------<br>From: ${escText(m.from)}<br>Date: ${escText(m.date)}<br>Subject: ${escText(m.subject)}<br>To: ${escText(m.to)}</div><br>`;
    S.compose = {
      ...blankCompose(), mode: 'forward', subject: /^fwd?:/i.test(m.subject) ? m.subject : 'Fwd: ' + m.subject,
      html: '<div><br></div>' + sigBlock() + head + (m.html ? sanitizeHtml(m.html) : textToHtml(m.text)),
      attach: m.attachments.map((a) => ({ kind: 'gmail', msgId: m.id, attId: a.id, name: a.name, mimeType: a.mimeType, size: a.size })),
    };
    S.mailTab = 'write'; render();
    setTimeout(() => { const t = document.getElementById('c-to'); if (t) t.focus(); }, 60);
  }

  function outgoing() {
    const c = S.compose;
    if (editorEl && editorFor === c) c.html = editorEl.innerHTML;
    const tmp = document.createElement('div');
    tmp.innerHTML = sanitizeHtml(c.html);
    tmp.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
    tmp.querySelectorAll('div,p,li,blockquote,h1,h2,h3,h4').forEach((b) => b.append('\n'));
    const body = tmp.textContent.replace(/\n{3,}/g, '\n\n').trim();
    return { ...c, body, html: '<div style="font-family:Arial,sans-serif;font-size:14px">' + sanitizeHtml(c.html) + '</div>' };
  }

  function sendMail() {
    const mail = outgoing();
    if (!String(mail.to + mail.cc + mail.bcc).includes('@')) { toast('Add who it goes to.', true); return; }
    const undo = Number(S.settings.undoSeconds) || 0;
    busy('send', async () => {
      if (undo > 0) {
        const q = await call('queue:send', { mail, at: Date.now() + undo * 1000 });
        S.compose = null; S.mailTab = 'read';
        toast(`Sending in ${undo} s…`, false, { label: 'Undo', run: () => cancelQueued(q) }, undo * 1000);
      } else {
        await call('mail:send', mail);
        S.compose = null; S.mailTab = 'read';
        toast('Sent.');
      }
      if (S.mail.label === 'DRAFT' || S.mail.label === 'SENT') setTimeout(() => loadMail(true), (undo + 2) * 1000);
    });
  }
  function sendLater(at) {
    const mail = outgoing();
    if (!String(mail.to + mail.cc + mail.bcc).includes('@')) { toast('Add who it goes to.', true); return; }
    busy('send', async () => {
      await call('queue:send', { mail, at, scheduled: true });
      S.compose = null; S.mailTab = 'read'; S.laterOpen = false;
      toast('Scheduled for ' + fmtWhen(at) + '. Workspace sends it then (it must be running, in the tray is fine).');
    });
  }
  function saveDraft() {
    const mail = outgoing();
    busy('draft', async () => {
      const r = await call('mail:draft', mail);
      if (r && r.id) S.compose.draftId = r.id;
      if (S.compose.mode === 'new') S.compose.mode = 'draft';
      toast('Draft saved in Gmail.');
    });
  }
  function discardCompose() {
    const c = S.compose;
    if (!confirmInline('discard')) return;
    busy('discard', async () => {
      if (c && c.draftId) { await call('mail:deleteDraft', c.draftId); if (S.mail.label === 'DRAFT') loadMail(true); }
      S.compose = null; S.mailTab = 'read';
    });
  }

  // Mail keyboard shortcuts (only when not typing).
  function mailKey(e) {
    if (S.screen !== 'mail' || e.ctrlKey || e.metaKey || e.altKey) return false;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return false;
    const th = S.mail.thread;
    const m = th && (S.mail.open || th.messages[th.messages.length - 1]);
    const list = S.mail.items || [];
    const i = list.findIndex((x) => x.id === S.mail.sel);
    const k = e.key;
    if (k === 'x' && th) { const ix = list.findIndex((y) => y.id === th.id); if (ix >= 0) pickRow(list[ix], ix, !selIds().has(th.id), false); }
    else if (k === 'c') compose();
    else if (k === '/') { const q = document.getElementById('mail-q'); if (q) q.focus(); }
    else if (k === 'j' && list.length) openThread(list[Math.min(list.length - 1, i + 1)]);
    else if (k === 'k' && list.length) openThread(list[Math.max(0, i - 1)]);
    else if (!th) return false;
    else if (k === 'r') reply(m, false);
    else if (k === 'a') reply(m, true);
    else if (k === 'f') forward(m);
    else if (k === 'e') threadAction(th.labels.includes('INBOX') ? 'archive' : 'inbox');
    else if (k === '#') threadAction('trash');
    else if (k === 's') threadAction(th.starred ? 'unstar' : 'star');
    else if (k === 'u') threadAction('unread');
    else return false;
    e.preventDefault();
    return true;
  }

  // ---------- filters (Settings) ----------
  const blankFilter = () => ({ from: '', to: '', subject: '', query: '', hasAttachment: false, archive: false, markRead: false, star: false, important: false, trash: false, neverSpam: false, labelId: '' });
  function describeFilter(f) {
    const c = f.criteria; const a = f.action;
    const crit = [c.from && 'from ' + c.from, c.to && 'to ' + c.to, c.subject && 'subject "' + c.subject + '"', c.query && 'has "' + c.query + '"', c.hasAttachment && 'with attachments'].filter(Boolean).join(', ') || 'all mail';
    const lbl = (id) => ((S.mail.labels || []).find((l) => l.id === id) || {}).name || id;
    const acts = [
      ...(a.addLabelIds || []).map((id) => ({ STARRED: 'star it', IMPORTANT: 'mark important', TRASH: 'delete it' })[id] || 'label "' + lbl(id) + '"'),
      ...(a.removeLabelIds || []).map((id) => ({ INBOX: 'skip the inbox', UNREAD: 'mark read', SPAM: 'never spam' })[id] || 'remove ' + lbl(id)),
      a.forward && 'forward to ' + a.forward,
    ].filter(Boolean).join(', ');
    return { crit, acts: acts || '(no action)' };
  }

  // =====================================================================
  // ROADMAP (career skill radar: AI cybersecurity)
  // =====================================================================
  const AXES = [
    ['net', 'Networking'], ['sys', 'Linux & Windows'], ['code', 'Python & scripting'], ['secfund', 'Security basics'],
    ['offense', 'Offensive / red team'], ['defense', 'Defense / SOC / IR'], ['cloud', 'Cloud & DevSecOps'],
    ['ml', 'ML & LLMs'], ['aisec', 'AI / LLM security'], ['gov', 'AI governance & risk'],
  ];
  const ROLES = {
    aise: { label: 'AI Security Engineer', what: 'Secures AI products end to end: threat models LLM apps, builds guardrails, reviews model and data pipelines.', t: { net: 3, sys: 3, code: 4, secfund: 4, offense: 3, defense: 3, cloud: 4, ml: 3, aisec: 5, gov: 3 } },
    red: { label: 'AI Red Teamer', what: 'Attacks AI systems before attackers do: prompt injection, jailbreaks, data leaks, tool abuse, then writes it up.', t: { net: 3, sys: 4, code: 4, secfund: 4, offense: 5, defense: 2, cloud: 3, ml: 3, aisec: 5, gov: 2 } },
    research: { label: 'ML Security Researcher', what: 'Studies new attacks and defenses for models: adversarial examples, poisoning, model extraction, publishes findings.', t: { net: 2, sys: 3, code: 5, secfund: 3, offense: 3, defense: 2, cloud: 2, ml: 5, aisec: 5, gov: 2 } },
    soc: { label: 'AI-powered SOC Analyst', what: 'Defends networks with AI tooling: detections, triage, incident response, and spotting attacks on AI systems.', t: { net: 4, sys: 4, code: 3, secfund: 4, offense: 2, defense: 5, cloud: 3, ml: 2, aisec: 3, gov: 2 } },
    grc: { label: 'AI Governance & Risk', what: 'Makes AI use safe and compliant: risk assessments, policies, audits against NIST AI RMF, ISO 42001, EU AI Act.', t: { net: 2, sys: 2, code: 2, secfund: 4, offense: 1, defense: 2, cloud: 3, ml: 2, aisec: 3, gov: 5 } },
  };
  const STAGES = [
    { name: '1. Foundations', items: [
      ['f1', 'Networking basics: TCP/IP, DNS, HTTP, subnets, ports', { net: 2 }],
      ['f2', 'Linux command line and Windows admin basics', { sys: 2 }],
      ['f3', 'Python for automation: scripts, APIs, parsing logs', { code: 2 }],
      ['f4', 'CompTIA Security+ (or equivalent knowledge)', { secfund: 2, net: 1 }],
      ['f5', 'Home lab: VMs, a firewall, central logging', { sys: 1, net: 1, defense: 1 }],
    ] },
    { name: '2. Core security', items: [
      ['c1', 'TryHackMe / Hack The Box learning paths (lots of hands-on rooms)', { offense: 2, sys: 1 }],
      ['c2', 'Web app security: OWASP Top 10, Burp Suite', { offense: 1, secfund: 1 }],
      ['c3', 'Blue team: SIEM, alert triage, incident response basics', { defense: 2 }],
      ['c7', 'Detection engineering: write detection rules, threat hunting', { defense: 2 }],
      ['c4', 'Cloud security basics: IAM, logging, misconfigurations (AWS or Azure)', { cloud: 2 }],
      ['c5', 'Hands-on pentest cert (for example OSCP)', { offense: 2 }],
      ['c6', 'A cloud security cert (for example AWS Security Specialty or AZ-500)', { cloud: 2 }],
    ] },
    { name: '3. AI and ML', items: [
      ['m1', 'ML fundamentals course: training, evaluation, overfitting', { ml: 2, code: 1 }],
      ['m2', 'Train and evaluate a model yourself (scikit-learn or PyTorch)', { ml: 1, code: 1 }],
      ['m3', 'How LLMs work: tokens, embeddings, fine-tuning, RAG, agents and tool use', { ml: 2 }],
      ['m4', 'Build an LLM app with RAG and tool calls, deployed in the cloud', { ml: 1, code: 1, cloud: 1 }],
    ] },
    { name: '4. AI security', items: [
      ['a1', 'Learn the OWASP Top 10 for LLM Applications', { aisec: 2 }],
      ['a2', 'Study MITRE ATLAS tactics and its case studies', { aisec: 1, offense: 1 }],
      ['a3', 'Practice prompt injection and jailbreaks in AI CTFs and labs', { aisec: 1, offense: 1 }],
      ['a4', 'Adversarial ML: evasion, data poisoning, model extraction', { aisec: 1, ml: 1 }],
      ['a5', 'Secure your LLM app: guardrails, input/output checks, least-privilege tools, logging', { aisec: 1, defense: 1, cloud: 1 }],
      ['a6', 'Red-team an AI system end to end and write a proper report', { aisec: 1, offense: 1 }],
    ] },
    { name: '5. Governance and career', items: [
      ['g1', 'NIST AI Risk Management Framework and ISO/IEC 42001 basics', { gov: 2 }],
      ['g2', 'EU AI Act essentials', { gov: 1 }],
      ['g6', 'Write an AI risk assessment and usage policy for a real project', { gov: 2 }],
      ['g3', 'Optional AI security cert (compare current options before paying)', { aisec: 1 }],
      ['g4', 'Portfolio: GitHub projects, write-ups, CTF results', { code: 1, secfund: 1 }],
      ['g5', 'Apply and network: AI Village at DEF CON, local security meetups', {}],
    ] },
  ];
  const ALL_ITEMS = STAGES.flatMap((s) => s.items);
  function myLevels() {
    const done = new Set(S.settings.roadmapDone || []);
    const lv = Object.fromEntries(AXES.map(([k]) => [k, 0]));
    for (const [id, , pts] of ALL_ITEMS) if (done.has(id)) for (const [k, v] of Object.entries(pts)) lv[k] = Math.min(5, lv[k] + v);
    return lv;
  }
  function toggleMilestone(id, on) {
    const cur = new Set(S.settings.roadmapDone || []);
    if (on) cur.add(id); else cur.delete(id);
    saveSetting({ roadmapDone: [...cur] });
  }

  function Radar(you, target) {
    const ns = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs, ...kids) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); kids.forEach((c) => e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c)); return e; };
    const W = 680, H = 540, cx = W / 2, cy = H / 2, R = 185, n = AXES.length;
    const pt = (i, v) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [cx + Math.cos(a) * R * (v / 5), cy + Math.sin(a) * R * (v / 5)]; };
    const poly = (vals) => AXES.map(([k], i) => pt(i, vals[k]).map((x) => x.toFixed(1)).join(',')).join(' ');
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'radar', role: 'img', 'aria-label': 'Skill radar: your levels compared with the target role' });
    for (let lv = 1; lv <= 5; lv++) svg.appendChild(el('polygon', { points: AXES.map((_, i) => pt(i, lv).join(',')).join(' '), class: 'rg' + (lv === 5 ? ' outer' : '') }));
    AXES.forEach(([, label], i) => {
      const [x, y] = pt(i, 5); svg.appendChild(el('line', { x1: cx, y1: cy, x2: x, y2: y, class: 'rs' }));
      const [lx, ly] = pt(i, 5.75);
      const anchor = Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end';
      svg.appendChild(el('text', { x: lx, y: ly + 4, 'text-anchor': anchor, class: 'rl' }, label));
    });
    for (let lv = 1; lv <= 5; lv++) { const [, y] = pt(0, lv); svg.appendChild(el('text', { x: cx + 4, y: y - 2, class: 'rn' }, String(lv))); }
    svg.appendChild(el('polygon', { points: poly(target), class: 'rtarget' }));
    svg.appendChild(el('polygon', { points: poly(you), class: 'ryou' }));
    AXES.forEach(([k], i) => { const [x, y] = pt(i, you[k]); svg.appendChild(el('circle', { cx: x, cy: y, r: 4, class: 'rdot' })); });
    return svg;
  }

  function RoadmapScreen() {
    const roleId = ROLES[S.settings.roadmapRole] ? S.settings.roadmapRole : 'aise';
    const role = ROLES[roleId];
    const you = myLevels();
    const done = new Set(S.settings.roadmapDone || []);
    const need = AXES.reduce((n, [k]) => n + role.t[k], 0);
    const have = AXES.reduce((n, [k]) => n + Math.min(you[k], role.t[k]), 0);
    const pct = Math.round((have / need) * 100);
    const gaps = AXES.map(([k, l]) => ({ k, l, gap: role.t[k] - you[k] })).filter((g) => g.gap > 0).sort((a, b) => b.gap - a.gap).slice(0, 4);
    const nextFor = (k) => ALL_ITEMS.filter(([id, , pts]) => !done.has(id) && pts[k]).slice(0, 2);
    const sheet = Sheet(
      h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Roadmap'), h('span', { class: 'count', title: 'Milestones done' }, icon('check', 15), done.size + '/' + ALL_ITEMS.length)),
      h('div', { style: 'font-weight:500;font-size:15px;color:#4d4734;margin-top:-4px' }, 'Career in AI cybersecurity. Tick what you\'ve done; the radar fills in.'),
      h('div', { class: 'list', 'data-scroll': 'roadmap' },
        STAGES.map((st) => [
          h('div', { class: 'fold' }, st.name + `  (${st.items.filter(([id]) => done.has(id)).length}/${st.items.length})`),
          st.items.map(([id, text, pts]) => h('label', { class: 'row' + (done.has(id) ? ' done' : ''), style: 'cursor:pointer' },
            h('span'),
            h('input', { type: 'checkbox', class: 'chk', checked: done.has(id), onchange: (e) => toggleMilestone(id, e.target.checked) }),
            h('span', { class: 'nm', style: 'white-space:normal' }, text, Object.keys(pts).length ? h('span', { class: 'sub' }, Object.entries(pts).map(([k, v]) => '+' + v + ' ' + AXES.find((a) => a[0] === k)[1]).join(' · ')) : null),
            h('span'), h('span'))),
        ])),
    );
    const body = h('div', { class: 'scroll', style: 'flex:1;min-height:0;display:flex;flex-direction:column;gap:12px;padding-right:6px' },
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px' }, Object.entries(ROLES).map(([id, r]) => h('button', { class: 'seg', type: 'button', 'aria-pressed': String(id === roleId), onclick: () => saveSetting({ roadmapRole: id }) }, r.label))),
      h('div', { style: 'display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start' },
        h('div', { class: 'wcard card', style: 'flex:1 1 440px;max-width:680px;padding:14px 16px' },
          h('div', { style: 'display:flex;align-items:baseline;gap:10px' }, h('h3', { class: 'hd', style: 'flex:1' }, role.label), h('span', { class: 'stamp', style: 'color:#4f6a2a' }, pct + '% ready')),
          h('div', { class: 'prose', style: 'white-space:normal;margin:2px 0 4px' }, role.what),
          Radar(you, role.t),
          h('div', { class: 'rlegend' }, h('span', null, h('i', { class: 'lyou' }), 'You (from ticked milestones)'), h('span', null, h('i', { class: 'ltarget' }), 'Target for this role'))),
        h('div', { class: 'wcard card', style: 'flex:0 1 290px;min-width:260px;max-width:420px;padding:14px 16px' },
          h('h3', { class: 'hd' }, 'Biggest gaps'),
          gaps.length ? gaps.map((g) => h('div', { style: 'margin:8px 0' },
            h('div', { style: 'display:flex;gap:8px;align-items:center' }, h('b', { style: 'flex:1' }, g.l), h('span', { class: 'gapbar' }, h('span', { style: `width:${(you[g.k] / 5) * 100}%` }), h('em', { style: `left:${(role.t[g.k] / 5) * 100}%` })), h('span', { style: 'font-size:14px;color:#6b6655;width:44px;text-align:right' }, you[g.k] + ' / ' + role.t[g.k])),
            nextFor(g.k).map(([id, text]) => h('label', { class: 'nextstep' }, h('input', { type: 'checkbox', class: 'chk', onchange: (e) => toggleMilestone(id, e.target.checked) }), text)))) :
            h('div', { class: 'prose' }, 'You meet the target on every skill for this role. Pick a harder role, or start applying.'),
          h('div', { class: 'help', style: 'color:#5d5848;margin-top:10px' }, 'Levels: 1 aware, 2 basics, 3 working, 4 strong, 5 expert. Targets are a rough guide, not a hiring rule.'))));
    const panel = Panel([{ id: 'r', label: 'Skill radar' }], 'r', () => {}, null, body);
    return [sheet, panel];
  }

  // =====================================================================
  // MAPS (Google Maps Embed API)
  // =====================================================================
  const MODES = [['driving', 'Drive'], ['transit', 'Transit'], ['walking', 'Walk'], ['bicycling', 'Bike']];
  function mapsLink() {
    const m = S.maps;
    if (m.shown && m.shown.kind === 'dir') return 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(m.shown.from) + '&destination=' + encodeURIComponent(m.shown.to) + '&travelmode=' + m.shown.mode;
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((m.shown && m.shown.q) || m.q || S.settings.home || '');
  }
  function embedSrc() {
    const m = S.maps;
    if (!m.key) return '';
    const k = encodeURIComponent(m.key);
    if (m.shown && m.shown.kind === 'dir') return `https://www.google.com/maps/embed/v1/directions?key=${k}&origin=${encodeURIComponent(m.shown.from)}&destination=${encodeURIComponent(m.shown.to)}&mode=${m.shown.mode}`;
    const q = (m.shown && m.shown.q) || S.settings.home || 'Earth';
    return `https://www.google.com/maps/embed/v1/place?key=${k}&q=${encodeURIComponent(q)}`;
  }
  function rememberPlace(q) {
    q = String(q || '').trim();
    if (!q) return;
    const list = [q, ...(S.settings.recentPlaces || []).filter((x) => x !== q)].slice(0, 12);
    saveSetting({ recentPlaces: list });
  }
  function showOnMap(q) {
    S.maps.q = q; S.maps.tab = 'map'; S.maps.shown = { kind: 'place', q };
    rememberPlace(q);
    go('maps');
  }
  function directionsTo(to, from) {
    S.maps.to = to; S.maps.from = from || S.maps.from || S.settings.home || '';
    S.maps.tab = 'dir';
    if (S.maps.from) { S.maps.shown = { kind: 'dir', from: S.maps.from, to, mode: S.maps.mode }; rememberPlace(to); }
    go('maps');
  }

  function MapsScreen() {
    const m = S.maps;
    const now = Date.now();
    const evPlaces = (S.cal.events || []).filter((e) => e.location && parseWhen(e.end || e.start, e.allDay).getTime() > now && parseWhen(e.start, e.allDay).getTime() < now + 14 * DAY).slice(0, 12);
    const place = (label, sub, q, ic) => h('div', { class: 'row' + (m.shown && m.shown.kind === 'place' && m.shown.q === q ? ' sel' : ''), onclick: () => showOnMap(q) },
      h('span'), icon(ic || 'pin', 16), h('span', { class: 'nm' }, label, sub ? h('span', { class: 'sub' }, sub) : null),
      h('button', { class: 'gbtn sm', type: 'button', title: 'Directions', onclick: (e) => { e.stopPropagation(); directionsTo(q); } }, 'Go'), h('span'));
    const sheet = Sheet(
      h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Maps')),
      h('div', { style: 'display:flex;gap:8px;margin-top:4px' },
        h('input', { id: 'map-q', class: 'field', style: 'flex:1;min-width:0', placeholder: 'Search a place or address (Enter)', value: m.q, oninput: (e) => { m.q = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && m.q.trim()) showOnMap(m.q.trim()); } }),
        h('button', { class: 'arr', style: 'width:34px;height:34px', type: 'button', 'aria-label': 'Search', onclick: () => { if (m.q.trim()) showOnMap(m.q.trim()); } }, icon('search', 16))),
      h('div', { class: 'list', 'data-scroll': 'map-list' },
        h('div', { class: 'fold' }, 'Saved'),
        S.settings.home ? place('Home', S.settings.home, S.settings.home, 'home') : null,
        S.settings.work ? place('Work', S.settings.work, S.settings.work, 'tasks') : null,
        !S.settings.home && !S.settings.work ? h('div', { class: 'empty' }, 'Add Home and Work in Settings > Maps.') : null,
        h('div', { class: 'fold today' }, 'From your calendar'),
        !S.google.connected ? h('div', { class: 'empty' }, 'Connect Google to see event places.') :
          evPlaces.length ? evPlaces.map((e) => place(e.title, `${fmtDay(parseWhen(e.start, e.allDay))}${e.allDay ? '' : ' ' + fmtTime(new Date(e.start))} · ${e.location}`, e.location, 'cal')) :
            h('div', { class: 'empty' }, 'No events with a place in the next 2 weeks.'),
        (S.settings.recentPlaces || []).length ? [h('div', { class: 'fold' }, 'Recent'), S.settings.recentPlaces.map((q) => place(q, null, q, 'search'))] : null),
    );

    const src = embedSrc();
    const top = m.tab === 'dir'
      ? h('div', { class: 'dirbar' },
        h('input', { id: 'dir-from', class: 'field', placeholder: 'From', value: m.from, oninput: (e) => { m.from = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') route(); } }),
        h('button', { class: 'arr', style: 'width:30px;height:30px', type: 'button', 'aria-label': 'Swap', onclick: () => { [m.from, m.to] = [m.to, m.from]; render(); } }, icon('swap', 14)),
        h('input', { id: 'dir-to', class: 'field', placeholder: 'To', value: m.to, oninput: (e) => { m.to = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') route(); } }),
        h('div', { style: 'display:flex;gap:3px' }, MODES.map(([v, l]) => h('button', { class: 'seg', type: 'button', 'aria-pressed': String(m.mode === v), onclick: () => { m.mode = v; if (m.shown && m.shown.kind === 'dir') route(); else render(); } }, l))),
        h('button', { class: 'gbtn round', type: 'button', onclick: route }, 'Go'))
      : h('div', { class: 'ph' }, h('h2', { class: 'hd' }, (m.shown && m.shown.q) || S.settings.home || 'Map'),
        h('span', { style: 'flex:1' }),
        m.shown && m.shown.q ? h('button', { class: 'gbtn sm', type: 'button', onclick: () => directionsTo(m.shown.q) }, 'Directions here') : null);
    const body = h('div', { style: 'display:flex;flex-direction:column;flex:1;min-height:0' },
      top,
      src ? h('div', { id: 'map-slot', class: 'mapframe', 'data-src': src }) :
        h('div', { class: 'wcard card', style: 'max-width:760px;margin-top:10px' },
          h('h3', { class: 'hd' }, 'Turn on maps in the app'),
          h('p', { class: 'prose', style: 'white-space:normal' }, 'Maps inside Workspace need a free Google Maps key. Until then, Open in Google Maps below works in your browser.'),
          h('ol', { class: 'prose', style: 'white-space:normal' },
            h('li', null, 'In the same Google Cloud project you made for Gmail, open APIs & Services > Library and enable "Maps Embed API".'),
            h('li', null, 'Google Maps needs a billing account on the project. The Embed API itself is free and unlimited.'),
            h('li', null, 'Go to APIs & Services > Credentials > Create credentials > API key.'),
            h('li', null, 'Edit the key: under API restrictions pick "Restrict key" and tick only Maps Embed API. Save.'),
            h('li', null, 'Paste the key in Settings > Maps.')),
          h('div', { class: 'btnrow' }, h('button', { class: 'gbtn', type: 'button', onclick: () => { S.setSec = 'maps'; go('settings'); } }, 'Open Settings > Maps'),
            h('button', { class: 'gbtn', type: 'button', onclick: () => desk['open:url']('https://console.cloud.google.com/apis/library/maps-embed-backend.googleapis.com') }, icon('ext', 14), 'Maps Embed API page'))),
      h('div', { class: 'btnrow', style: 'margin-top:8px' },
        h('button', { class: 'gbtn sm', type: 'button', onclick: () => desk['open:url'](mapsLink()) }, icon('ext', 13), 'Open in Google Maps'),
        S.settings.home && m.tab === 'dir' ? h('button', { class: 'gbtn sm', type: 'button', onclick: () => { m.from = S.settings.home; render(); } }, 'From home') : null));
    const panel = Panel([{ id: 'map', label: 'Map' }, { id: 'dir', label: 'Directions' }], m.tab, (t) => { m.tab = t; if (t === 'dir' && !m.from) m.from = S.settings.home || ''; render(); }, null, body);
    return [sheet, panel];
  }

  function route() {
    const m = S.maps;
    if (!m.from.trim() || !m.to.trim()) { toast('Fill in From and To.', true); return; }
    m.shown = { kind: 'dir', from: m.from.trim(), to: m.to.trim(), mode: m.mode };
    rememberPlace(m.to.trim());
    render();
  }

  // =====================================================================
  // SETTINGS
  // =====================================================================
  const SECTIONS = [
    { id: 'claude', label: 'Claude Code' },
    { id: 'google', label: 'Google account' },
    { id: 'maps', label: 'Maps' },
    { id: 'mail', label: 'Mail' },
    { id: 'notify', label: 'Notifications' },
    { id: 'app', label: 'Tray and startup' },
    { id: 'sounds', label: 'Sounds' },
    { id: 'look', label: 'Appearance' },
    { id: 'about', label: 'About and limits' },
  ];

  function SettingsScreen() {
    const sheet = Sheet(
      h('div', { class: 'sh-head' }, h('h1', { class: 'hd' }, 'Settings')),
      h('div', { class: 'list' }, SECTIONS.map((s) => h('div', { class: 'row' + (S.setSec === s.id ? ' sel' : ''), onclick: () => { S.setSec = s.id; render(); } },
        S.setSec === s.id ? h('span', { class: 'arr' }, icon('right', 14)) : h('span'), icon({ google: 'key', claude: 'claude', sounds: 'speaker', maps: 'pin', notify: 'chat', mail: 'mail', app: 'max' }[s.id] || 'settings', 16), h('span', { class: 'nm' }, s.label),
        h('span', { class: 'meta' }, s.id === 'google' ? (S.google.needsReauth ? 'sign in again' : S.google.connected ? 'connected' : 'not set up') : s.id === 'claude' ? (S.claude.ok ? 'ready' : '') : s.id === 'maps' ? (S.maps.key ? 'key saved' : 'no key') : ''), h('span')))),
    );
    const sec = SECTIONS.find((s) => s.id === S.setSec) || SECTIONS[0];
    let content;
    const set = (k, ...v) => h('div', { class: 'set' }, h('span', { class: 'k' }, k), h('div', null, ...v));
    const segs = (opts, cur, on) => h('div', { style: 'display:inline-flex;flex-wrap:wrap;gap:4px' }, opts.map(([v, l]) => h('button', { class: 'seg', type: 'button', 'aria-pressed': String(cur === v), onclick: () => on(v) }, l)));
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
        S.google.needsReauth ? set('', h('span', { class: 'bad' }, 'Workspace now needs two more Google permissions (your calendar list and Gmail settings for signatures and filters). Press "Sign in again" below and tick every box.')) : null,
        (S.google.accounts || []).length ? set('Accounts', h('div', { style: 'display:flex;flex-direction:column;gap:6px' },
          S.google.accounts.map((a) => h('div', { style: 'display:flex;gap:6px;align-items:center' },
            h('span', { style: 'flex:1' + (a === S.google.email ? ';color:#e6d27a' : '') }, a + (a === S.google.email ? '  (in use)' : '')),
            a === S.google.email ? null : h('button', { class: 'gbtn sm', type: 'button', onclick: () => switchAccount(a) }, 'Use'),
            h('button', { class: 'gbtn sm warn', type: 'button', onclick: () => signOut(a) }, 'Sign out'))))) : null,
        set('OAuth client ID', h('input', { id: 'g-id', class: 'dfield', style: 'width:100%', placeholder: S.google.hasClient ? 'Saved (paste a new one to replace)' : '1234…apps.googleusercontent.com', value: S.gClient.id, oninput: (e) => { S.gClient.id = e.target.value; } })),
        set('Client secret', h('input', { id: 'g-secret', class: 'dfield', style: 'width:100%', type: 'password', placeholder: S.google.hasClient ? 'Saved' : 'GOCSPX-…', value: S.gClient.secret, oninput: (e) => { S.gClient.secret = e.target.value; } })),
        set('', h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
          h('button', { class: 'gbtn', type: 'button', disabled: S.busy.gsave, onclick: saveClient }, 'Save client'),
          h('button', { class: 'gbtn', type: 'button', disabled: !S.google.hasClient || S.busy.gsign, onclick: signIn }, S.busy.gsign ? [h('span', { class: 'spin' }), ' Waiting for browser…'] : S.google.connected ? 'Sign in again / add another account' : 'Sign in with Google'))),
        h('div', { class: 'help', style: 'margin-top:14px' },
          h('div', { class: 'hd', style: 'font-size:18px;color:#ecebe4' }, 'One-time setup (about 5 minutes)'),
          h('ol', null,
            h('li', null, 'Open ', h('button', { class: 'slink', style: 'color:#e6d27a;font-size:15px', type: 'button', onclick: () => desk['open:url']('https://console.cloud.google.com/projectcreate') }, 'console.cloud.google.com'), ' and create a project (any name).'),
            h('li', null, 'In APIs & Services > Library, enable: Gmail API, Google Calendar API, Google Tasks API.'),
            h('li', null, 'Under Data Access, you can leave scopes empty: the app asks for them when you sign in.'),
            h('li', null, 'Open Google Auth Platform. Under Branding, give it a name and your email. Under Audience, pick External and add your own Gmail address as a test user.'),
            h('li', null, 'Under Clients, create a client with Application type ', h('b', null, 'Desktop app'), '. Copy the Client ID and Client secret into the boxes above and press Save client.'),
            h('li', null, 'Press Sign in with Google. Your browser opens; you\'ll see a "Google hasn\'t verified this app" warning because the app is yours and unpublished. Press Continue.')),
          h('p', null, 'Your sign-in stays on this computer, encrypted with Windows\' own protection. The app talks to Google directly; nothing goes through any other server.'),
          h('p', null, 'While the Google project is in "Testing", Google expires the sign-in after 7 days, so you\'d press Sign in again weekly. To avoid that, set the Audience to "In production" (you\'ll still see the unverified warning once).')),
      ];
    } else if (sec.id === 'maps') {
      content = [
        set('Maps API key', h('div', { style: 'display:flex;gap:6px' },
          h('input', { id: 'maps-key', class: 'dfield', style: 'flex:1', type: 'password', placeholder: S.maps.key ? 'Saved (paste a new one to replace)' : 'AIza…', value: S.maps.keyDraft, oninput: (e) => { S.maps.keyDraft = e.target.value; } }),
          h('button', { class: 'gbtn', type: 'button', onclick: saveMapsKey }, 'Save'),
          S.maps.key ? h('button', { class: 'gbtn warn', type: 'button', onclick: () => { if (confirmInline('mapskey')) busy('mk', async () => { await call('maps:setKey', ''); S.maps.key = ''; }); } }, 'Remove') : null)),
        set('Home', h('input', { id: 'home-addr', class: 'dfield', style: 'width:100%', placeholder: 'Your home address', value: S.settings.home, onchange: (e) => saveSetting({ home: e.target.value.trim() }) })),
        set('Work', h('input', { id: 'work-addr', class: 'dfield', style: 'width:100%', placeholder: 'Your work address', value: S.settings.work, onchange: (e) => saveSetting({ work: e.target.value.trim() }) })),
        h('div', { class: 'help', style: 'margin-top:14px' },
          h('div', { class: 'hd', style: 'font-size:18px;color:#ecebe4' }, 'Getting a key (about 3 minutes)'),
          h('ol', null,
            h('li', null, 'In the Google Cloud project you made for Gmail, enable "Maps Embed API" (APIs & Services > Library).'),
            h('li', null, 'Google requires a billing account on the project for any Maps API. The Embed API has no charge.'),
            h('li', null, 'APIs & Services > Credentials > Create credentials > API key.'),
            h('li', null, 'Edit the key, set API restrictions to "Restrict key", tick only Maps Embed API, and save. Leave Application restrictions on None: the app has no website address to lock it to.'),
            h('li', null, 'Paste it above and press Save.')),
          h('p', null, 'The key is stored encrypted on this computer. Home and Work are kept only on this computer.')),
      ];
    } else if (sec.id === 'notify') {
      content = [
        h('label', { class: 'set', style: 'cursor:pointer' }, h('span', { class: 'k' }, 'New email'), h('input', { class: 'chk', type: 'checkbox', checked: S.settings.notifyMail, onchange: (e) => saveSetting({ notifyMail: e.target.checked }) })),
        h('label', { class: 'set', style: 'cursor:pointer' }, h('span', { class: 'k' }, 'Event reminders'), h('input', { class: 'chk', type: 'checkbox', checked: S.settings.notifyEvents, onchange: (e) => saveSetting({ notifyEvents: e.target.checked }) })),
        set('Remind me', segs([[5, '5 min'], [10, '10 min'], [15, '15 min'], [30, '30 min']], Number(S.settings.remindMinutes), (v) => saveSetting({ remindMinutes: v })), h('span', { class: 'help', style: 'margin-left:8px' }, 'before an event starts')),
        set('Test', h('button', { class: 'gbtn sm', type: 'button', onclick: () => desk.notify({ title: 'Workspace', body: 'Notifications work.' }) }, 'Send a test notification')),
        h('div', { class: 'help', style: 'margin-top:10px' }, 'Notifications keep coming while Workspace sits in the tray (closing the window only hides it). Click one to open that email or event. Mail is checked every 90 seconds for every signed-in account.'),
      ];
    } else if (sec.id === 'mail') {
      content = MailSettings(set, segs);
    } else if (sec.id === 'app') {
      content = [
        h('label', { class: 'set', style: 'cursor:pointer' }, h('span', { class: 'k' }, 'Keep running in the tray when I close the window'), h('input', { class: 'chk', type: 'checkbox', checked: S.settings.trayOnClose, onchange: (e) => saveSetting({ trayOnClose: e.target.checked }) })),
        h('label', { class: 'set', style: 'cursor:pointer' }, h('span', { class: 'k' }, 'Start Workspace when Windows starts (in the tray)'), h('input', { class: 'chk', type: 'checkbox', checked: S.settings.startWithWindows, onchange: (e) => saveSetting({ startWithWindows: e.target.checked }) })),
        h('div', { class: 'help', style: 'margin-top:10px' }, 'In the tray, Workspace keeps checking mail, shows notifications, sends scheduled emails and brings snoozed ones back. Right-click the tray icon to write an email, check mail or quit. It\'s on by default. If you move the Workspace folder, open it once from the new place and startup follows.'),
      ];
    } else if (sec.id === 'sounds') {
      content = [
        h('label', { class: 'set', style: 'cursor:pointer' }, h('span', { class: 'k' }, 'Typewriter typing sounds'), h('input', { class: 'chk', type: 'checkbox', checked: S.settings.keySounds, onchange: (e) => saveSetting({ keySounds: e.target.checked }) })),
        h('label', { class: 'set', style: 'cursor:pointer' }, h('span', { class: 'k' }, 'Button click sounds'), h('input', { class: 'chk', type: 'checkbox', checked: S.settings.sounds, onchange: (e) => saveSetting({ sounds: e.target.checked }) })),
        set('Button sound', segs(window.Sounds.presets(), S.settings.buttonSound || 'deep', (v) => { window.Sounds.setPreset(v); saveSetting({ buttonSound: v }); })),
        set('Try the button', h('button', { class: 'gbtn', type: 'button' }, 'Press me')),
        set('Try it', h('input', { id: 'try', class: 'dfield', style: 'width:100%', placeholder: 'Type here to hear the keys…' })),
      ];
    } else if (sec.id === 'look') {
      content = [
        set('Paper texture', segs([['full', 'Full'], ['light', 'Light'], ['off', 'Off']], S.settings.texture, (v) => saveSetting({ texture: v }))),
        h('div', { class: 'help', style: 'margin-top:10px' }, 'Light uses thinner burnt edges. Off uses flat colors, which is fastest on older computers.'),
      ];
    } else {
      content = [
        set('Version', 'Workspace 0.5.5'),
        h('div', { class: 'help', style: 'margin-top:10px' },
          h('div', { class: 'hd', style: 'font-size:18px;color:#ecebe4' }, 'What it can\'t do yet'),
          h('ul', null,
            h('li', null, 'Claude can\'t stop and ask you for permission mid-task. Whatever your permission mode blocks is skipped, and the chat says so.'),
            h('li', null, 'It doesn\'t show your chats from the Claude desktop app or claude.ai, only chats started here.'),
            h('li', null, 'No image or file attachments in Claude chats yet.'),
            h('li', null, 'Calendar: editing a repeating event changes only that one time. Reminders and colors per event are set in Google Calendar.'),
            h('li', null, 'Mail: Gmail\'s API has no snooze or scheduled send, so Workspace does them itself. They only happen while Workspace is running (the tray counts); if the PC is off, they happen as soon as it starts. They don\'t show in Gmail\'s own Scheduled or Snoozed folders. Snoozed mail waits under the label "Snoozed (Workspace)".'),
            h('li', null, 'Mail: no Gmail categories tabs (Promotions, Social), no confidential mode, no undo after the undo window. Max 25 MB per email; bigger files need a Drive link. Inline images inside drafts you reopen are dropped.'),
            h('li', null, 'Notifications are click-to-open only; Windows notification buttons (Archive, Reply) aren\'t available.'),
            h('li', null, 'Maps: shows Google\'s embedded map, place search and directions. Live traffic, Street View controls, saving places to your Google account and turn-by-turn navigation stay in Google Maps.'),
            h('li', null, 'Nothing runs once you Quit from the tray.'))),
      ];
    }
    const panel = Panel([{ id: sec.id, label: sec.label }], sec.id, () => {}, null, h('div', { class: 'scroll', style: 'flex:1;min-height:0;max-width:860px;padding-right:8px' }, content));
    return [sheet, panel];
  }

  function saveMapsKey() {
    busy('mk', async () => {
      await call('maps:setKey', S.maps.keyDraft);
      S.maps.key = S.maps.keyDraft.trim();
      S.maps.keyDraft = '';
      toast(S.maps.key ? 'Maps key saved.' : 'Maps key removed.');
    });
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
      resetGoogleData();
      toast('Google connected as ' + S.google.email + '.');
      loadSignature();
      loadFor(S.screen === 'settings' ? 'home' : S.screen);
      loadCal();
      pollUnread();
    });
  }
  function resetGoogleData() {
    S.cal.events = null; S.cal.cals = null; S.tasks.items = null; S.tasks.lists = null; S.tasks.listId = null;
    S.mail.items = null; S.mail.labels = null; S.mail.thread = null; S.mail.open = null; S.mail.sel = null; S.mail.unread = 0; S.mail.unreadItems = null;
    S.compose = null; S.mailTab = 'read'; S.filters = null; S.signature = null; S.filterDraft = null; sigEl = null; editorEl = null; editorFor = null;
  }
  function signOut(email) {
    if (!confirmInline('gout' + email)) return;
    busy('gout', async () => {
      S.google = await call('google:signOut', email);
      resetGoogleData();
      if (S.google.connected) { loadSignature(); loadFor(S.screen); }
      pollUnread();
    });
  }
  async function switchAccount(email) {
    try {
      S.google = await call('google:use', email);
      resetGoogleData();
      loadSignature();
      loadFor(S.screen);
      loadCal();
      pollUnread();
      toast('Using ' + email);
    } catch (e) { toast(e.message, true); }
  }
  async function loadSignature() {
    if (!S.google.connected) return;
    try { S.signature = await call('mail:signature'); if (document.activeElement !== sigEl) sigEl = null; render(); } catch { S.signature = null; }
  }

  // Settings > Mail
  let sigEl = null;
  function SigEditor() {
    if (!sigEl) {
      sigEl = h('div', { id: 'sig-editor', class: 'dfield editor sig', contenteditable: 'true', role: 'textbox', 'aria-label': 'Signature' });
      sigEl.innerHTML = S.signature ? sanitizeHtml(S.signature.html) : '';
      sigEl.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    }
    return sigEl;
  }
  function MailSettings(set, segs) {
    if (!S.google.connected) return [h('div', { class: 'help' }, 'Sign in to Google first (Google account).')];
    if (S.filters === null && !S.busy.filters) { S.busy.filters = true; call('mail:filters').then((f) => { S.filters = f; }).catch((e) => { S.filters = []; toast(e.message, true); }).finally(() => { S.busy.filters = false; render(); }); }
    if (!S.mail.labels) call('mail:labels').then((l) => { S.mail.labels = l; render(); }).catch(() => {});
    const f = S.filterDraft || (S.filterDraft = blankFilter());
    const chk = (k, label) => h('label', { style: 'display:inline-flex;gap:6px;align-items:center;margin-right:12px;cursor:pointer' }, h('input', { class: 'chk', type: 'checkbox', checked: f[k], onchange: (e) => { f[k] = e.target.checked; } }), label);
    const inp = (k, ph) => h('input', { id: 'flt-' + k, class: 'dfield', style: 'flex:1;min-width:140px', placeholder: ph, value: f[k], oninput: (e) => { f[k] = e.target.value; } });
    return [
      set('Signature', h('div', null, SigEditor(),
        h('div', { style: 'display:flex;gap:6px;margin-top:6px;align-items:center' },
          h('button', { class: 'gbtn sm', type: 'button', disabled: S.busy.sig, onclick: saveSignature }, 'Save to Gmail'),
          h('span', { class: 'help' }, 'Added to new emails, replies and forwards. Saved in Gmail, so it\'s used on gmail.com too.')))),
      h('label', { class: 'set', style: 'cursor:pointer' }, h('span', { class: 'k' }, 'Split the inbox into Primary, Updates, Promotions, Social, Forums'), h('input', { class: 'chk', type: 'checkbox', checked: S.settings.mailCategories !== false, onchange: (e) => { saveSetting({ mailCategories: e.target.checked }); S.mail.items = null; S.mail.cat = 'primary'; pollUnread(); } })),
      set('Images', h('div', null, 'Hidden until you press Show images (stops tracking pixels). ',
        (S.settings.imagesFrom || []).length ? h('span', null, `Always shown from ${(S.settings.imagesFrom || []).length} sender(s). `, h('button', { class: 'gbtn sm', type: 'button', onclick: () => saveSetting({ imagesFrom: [] }) }, 'Reset')) : null)),
      set('Undo send', segs([[0, 'Off'], [5, '5 s'], [10, '10 s'], [20, '20 s'], [30, '30 s']], Number(S.settings.undoSeconds), (v) => saveSetting({ undoSeconds: v })), h('div', { class: 'help', style: 'margin-top:4px' }, 'How long you have to press Undo after Send.')),
      h('div', { class: 'hd', style: 'font-size:18px;color:#ecebe4;margin:16px 0 6px' }, 'Filters'),
      S.filters === null ? Loading() : S.filters.length ? h('div', { style: 'display:flex;flex-direction:column;gap:6px' }, S.filters.map((x) => {
        const d = describeFilter(x);
        return h('div', { class: 'set', style: 'align-items:center' }, h('span', { class: 'k', style: 'width:auto;flex:1' }, 'Mail ' + d.crit + ': ' + d.acts),
          h('div', null, h('button', { class: 'gbtn sm warn', type: 'button', onclick: () => deleteFilter(x) }, 'Delete')));
      })) : h('div', { class: 'help' }, 'No filters yet.'),
      h('div', { class: 'hd', style: 'font-size:16px;color:#ecebe4;margin:14px 0 6px' }, 'New filter'),
      h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, inp('from', 'From'), inp('to', 'To'), inp('subject', 'Subject has'), inp('query', 'Has the words')),
      h('div', { style: 'margin-top:8px' }, chk('hasAttachment', 'Has attachment')),
      h('div', { style: 'margin-top:8px;line-height:2' }, h('b', { style: 'margin-right:10px' }, 'Then:'),
        chk('archive', 'Skip the inbox'), chk('markRead', 'Mark as read'), chk('star', 'Star it'), chk('important', 'Mark important'), chk('neverSpam', 'Never send to spam'), chk('trash', 'Delete it'),
        h('select', { class: 'dfield', style: 'min-height:30px', 'aria-label': 'Apply label', onchange: (e) => { f.labelId = e.target.value; } },
          h('option', { value: '' }, 'Apply label: none'), (S.mail.labels || []).filter((l) => !l.system).map((l) => h('option', { value: l.id, selected: f.labelId === l.id ? 'selected' : null }, 'Apply label: ' + l.name)))),
      h('div', { style: 'display:flex;gap:6px;margin-top:10px' },
        h('button', { class: 'gbtn', type: 'button', disabled: S.busy.flt, onclick: saveFilter }, 'Create filter'),
        h('button', { class: 'gbtn', type: 'button', onclick: () => { S.filterDraft = blankFilter(); render(); } }, 'Clear')),
      h('div', { class: 'help', style: 'margin-top:8px' }, 'Filters run in Gmail on new mail as it arrives, even when Workspace is closed. They don\'t change mail you already have.'),
    ];
  }
  function saveSignature() {
    busy('sig', async () => {
      const html = sanitizeHtml(sigEl ? sigEl.innerHTML : '');
      await call('mail:setSignature', html);
      S.signature = { ...(S.signature || {}), html };
      toast('Signature saved to Gmail.');
    });
  }
  function saveFilter() {
    busy('flt', async () => {
      await call('mail:createFilter', S.filterDraft);
      S.filterDraft = blankFilter();
      S.filters = await call('mail:filters');
      toast('Filter created.');
    });
  }
  function deleteFilter(x) {
    if (!confirmInline('flt' + x.id)) return;
    busy('fltdel', async () => { await call('mail:deleteFilter', x.id); S.filters = S.filters.filter((y) => y.id !== x.id); toast('Filter deleted.'); });
  }

  // =====================================================================
  // COMMAND PALETTE
  // =====================================================================
  function openPalette() { S.palOpen = true; S.palQ = ''; S.palIx = 0; render(); }
  function palItems() {
    const cmds = [
      { label: 'New Claude chat', icon: 'plus', run: () => newChat() },
      { label: 'Write an email', icon: 'mail', run: () => compose() },
      { label: 'Scheduled and snoozed mail', icon: 'cal', run: () => { S.mail.label = '__queue'; go('mail'); } },
      { label: 'Mail filters and signature', icon: 'settings', run: () => { S.setSec = 'mail'; go('settings'); } },
      { label: 'New calendar event', icon: 'cal', run: () => { S.ev = null; S.calTab = 'edit'; go('calendar'); } },
      { label: 'Directions…', icon: 'pin', run: () => { S.maps.tab = 'dir'; go('maps'); } },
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
    if (b) { window.Sounds.tick(); pressedBtn = b; }
  });
  let pressedBtn = null;
  document.addEventListener('pointerup', () => {
    if (pressedBtn && S.settings.sounds) window.Sounds.release();
    pressedBtn = null;
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); S.palOpen ? (S.palOpen = false) : openPalette(); render(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); newChat(); return; }
    if (e.key === 'Escape' && S.palOpen) { S.palOpen = false; render(); return; }
    const t = e.target;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && S.screen === 'mail' && S.mailTab === 'write' && S.compose && t && t.closest && t.closest('.wcard')) { e.preventDefault(); sendMail(); return; }
    if (!S.palOpen && mailKey(e)) return;
    const typing = t && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|search|email|password|url|)$/i.test(t.type || '')));
    if (typing && S.settings.keySounds && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace')) window.Sounds.key(e.key);
  });

  desk.on('claude:event', onClaudeEvent);
  desk.on('win:state', (s) => { S.maximized = s.maximized; });
  desk.on('queue:changed', (q) => { S.queue = q || []; render(); });
  desk.on('notify:click', async (r) => {
    if (!r) return;
    if (r.screen === 'compose') { compose(); return; }
    if (r.screen === 'poll') { pollUnread(); toast('Checking mail…'); return; }
    if (r.account && r.account !== S.google.email && S.google.accounts && S.google.accounts.includes(r.account)) await switchAccount(r.account);
    if (r.screen === 'mail') { S.mail.label = 'INBOX'; S.mail.q = ''; S.mail.items = null; go('mail'); loadMail(true); if (r.thread) openThread({ id: r.thread }); }
    else if (r.screen === 'calendar') { S.cal.sel = r.event; S.calTab = 'event'; go('calendar'); }
  });

  // ---------- boot ----------
  (async () => {
    try { S.settings = await call('settings:get'); } catch {}
    window.Sounds.setPreset(S.settings.buttonSound || 'deep');
    try { S.google = await call('google:status'); } catch {}
    try { S.chats = (await call('chats:list')) || []; } catch {}
    S.selChat = S.chats[0] ? S.chats[0].id : null;
    S.screen = S.settings.lastScreen && (SCREENS.some((s) => s.id === S.settings.lastScreen) || S.settings.lastScreen === 'settings') ? S.settings.lastScreen : 'home';
    if (!S.google.connected && S.screen === 'home' && !S.chats.length && !S.google.hasClient) S.setSec = 'google';
    render();
    checkClaude();
    loadFor(S.screen);
    // Keep mail and calendar fresh while the app is open.
    try { S.maps.key = await call('maps:getKey'); } catch {}
    try { S.queue = await call('queue:list'); } catch {}
    loadSignature();
    pollUnread();
    loadCal();
    setInterval(() => { if (S.google.connected) { pollUnread(); loadCal(); if (S.screen === 'mail') loadMail(); } }, 90000);
    setInterval(checkReminders, 30000);
  })();
})();
