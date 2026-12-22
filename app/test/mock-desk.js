// Fake window.desk for screenshot tests in a plain browser (no Electron).
(() => {
  const now = new Date();
  const at = (d, h, m) => { const x = new Date(now); x.setDate(x.getDate() + d); x.setHours(h, m, 0, 0); return x.toISOString(); };
  const day = (d) => { const x = new Date(now); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
  const events = [
    { id: 'e1', title: 'Standup', start: at(0, 9, 30), end: at(0, 9, 45), allDay: false, location: 'Meet', description: 'Daily sync.', link: 'https://calendar.google.com', meet: 'https://meet.google.com/x', attendees: [{ email: 'sam@example.com', name: 'Sam Lee', status: 'accepted', organizer: true }, { email: 'you@gmail.com', status: 'needsAction', self: true }] , myStatus: 'needsAction', organizer: 'Sam Lee' },
    { id: 'e2', title: 'Dentist', start: at(0, 15, 0), end: at(0, 16, 0), allDay: false, location: '12 Main St', description: '', link: '', meet: '', attendees: [] , myStatus: '' },
    { id: 'e3', title: 'Ship gear screen build', start: day(1), end: day(2), allDay: true, location: '', description: '', link: '', meet: '', attendees: [] , myStatus: '' },
    { id: 'e4', title: 'Lunch with Sam', start: at(2, 12, 30), end: at(2, 13, 30), allDay: false, location: 'Taqueria', description: '', link: '', meet: '', attendees: [] , myStatus: '' },
    { id: 'e5', title: 'Gym', start: at(4, 18, 0), end: at(4, 19, 0), allDay: false, location: '', description: '', link: '', meet: '', attendees: [] , myStatus: '' },
  ];
  const cals = [{ id: 'primary@x', name: 'You', color: '#6f8545', primary: true, writable: true, selected: true }, { id: 'work@x', name: 'Work', color: '#b3261e', primary: false, writable: true, selected: true }, { id: 'hol', name: 'Holidays', color: '#3b6ea5', primary: false, writable: false, selected: true }];
  events.forEach((e, i) => { const c = cals[i % 2]; Object.assign(e, { calendarId: c.id, calendarName: c.name, color: c.color, writable: true, recurring: i === 0 }); });
  events.push({ id: 'e6', title: 'Design review', start: at(0, 9, 30), end: at(0, 10, 30), allDay: false, location: '', description: '', link: '', meet: '', attendees: [], myStatus: '', calendarId: 'work@x', calendarName: 'Work', color: '#b3261e', writable: true });
  const tasks = [
    { id: 't1', title: 'Renew passport', notes: 'Photos first', due: day(0) + 'T00:00:00.000Z', done: false },
    { id: 't2', title: 'Pay electric bill', notes: '', due: day(-1) + 'T00:00:00.000Z', done: false },
    { id: 't3', title: 'Order desk lamp', notes: '', due: '', done: false },
    { id: 't4', title: 'Back up laptop', notes: '', due: day(3) + 'T00:00:00.000Z', done: false },
    { id: 't5', title: 'Call mom', notes: '', due: '', done: true },
  ];
  const mail = [
    { id: 'm1', threadId: 'th1', from: 'GitHub <noreply@github.com>', to: 'me', subject: '[ClaudeUI] New push to main', date: now.toUTCString(), snippet: 'shmizz pushed 3 commits &amp; opened a PR', unread: true, starred: false },
    { id: 'm2', threadId: 'th2', from: '"Sam Lee" <sam@example.com>', to: 'me', subject: 'Lunch Friday?', date: now.toUTCString(), snippet: 'Want to grab tacos at 12:30?', unread: true, starred: true },
    { id: 'm3', threadId: 'th3', from: 'Bank <alerts@bank.example>', to: 'me', subject: 'Your statement is ready', date: new Date(Date.now() - 86400000 * 2).toUTCString(), snippet: 'Your December statement is available.', unread: false, starred: false },
  ];
  const chats = [{ id: 'c1', title: 'Fix the gear screen layout', cwd: 'C:\\Users\\buh\\code\\ClaudeUI', sessionId: '20050381-fae5-44cf-b5d8-3bf9f330bcdb', created: Date.now() - 3600e3, updated: Date.now() - 600e3, items: [
    { kind: 'user', text: 'Make the tabs look like paper pages.' },
    { kind: 'text', key: 'a:0', text: 'I\'ll update the tab styles in **styles.css** so they use the aged paper texture.' },
    { kind: 'tool', id: 'tu1', name: 'Read', input: { file_path: 'C:\\Users\\buh\\code\\ClaudeUI\\app\\renderer\\styles.css' }, result: '1 :root{...}' },
    { kind: 'tool', id: 'tu2', name: 'Edit', input: { file_path: 'C:\\Users\\buh\\code\\ClaudeUI\\app\\renderer\\styles.css', old_string: '.ptab{background:none}', new_string: '.ptab{background:url(assets/paper-aged.png)}\n.ptab[aria-selected="true"]{filter:none}' }, result: 'ok' },
    { kind: 'tool', id: 'tu3', name: 'Bash', input: { command: 'npm test' }, result: 'Permission denied', isError: true },
    { kind: 'text', key: 'b:0', text: 'Done. The tabs now:\n\n- use the paper texture\n- sit **behind** the sheet when inactive\n\n```css\n.ptab{filter:brightness(.62)}\n```' },
    { kind: 'note', text: 'Blocked by your permission mode: Bash. Change it in Settings > Claude Code if you want Claude to run these.' },
  ] }, { id: 'c2', title: 'Plan the calendar view', cwd: 'C:\\Users\\buh\\code\\ClaudeUI', sessionId: '', created: Date.now(), updated: Date.now() - 86400e3, items: [] }];
  let settings = { cliPath: '', model: 'opus', permissionMode: 'acceptEdits', sounds: false, keySounds: false, texture: 'full', lastScreen: window.__screen || 'home', hiddenCals: [], home: '12 Main St, Springfield', work: '', recentPlaces: ['Taqueria'], notifyMail: true, notifyEvents: true, remindMinutes: 10, undoSeconds: 10, trayOnClose: true, startWithWindows: false, roadmapRole: 'aise', roadmapDone: ['f1', 'f2', 'f3', 'f4', 'c1', 'c2', 'm1', 'm3', 'a1'] };
  const ok = (data) => Promise.resolve({ ok: true, data });
  const google = window.__noGoogle ? { hasClient: false, connected: false, email: '', accounts: [], needsReauth: false } : { hasClient: true, connected: true, email: 'you@gmail.com', accounts: ['you@gmail.com', 'work@company.example'], needsReauth: !!window.__reauth };
  let queue = [];
  const listeners = {};
  const emitQ = () => (listeners['queue:changed'] || []).forEach((f) => f(queue));
  window.__calls = [];
  const log = (n, a) => { window.__calls.push([n, a]); };
  window.desk = {
    'win:min': () => ok(), 'win:max': () => ok(), 'win:close': () => ok(), 'open:url': () => ok(), 'open:folder': () => ok(),
    'settings:get': () => ok(settings), 'settings:set': (p) => { settings = { ...settings, ...p }; return ok(settings); },
    'chats:list': () => ok(chats), 'chats:save': () => ok(true), 'chats:pickFolder': () => ok(''),
    'claude:version': () => ok({ ok: true, version: '2.1.353 (Claude Code)' }), 'claude:send': () => ok('r1'), 'claude:cancel': () => ok(true),
    'google:status': () => ok(google), 'google:setClient': () => ok(google), 'google:signIn': () => ok(google), 'google:signOut': () => ok(google), 'google:use': (e) => { google.email = e; return ok(google); },
    'cal:calendars': () => ok(cals), 'cal:events': () => ok(events), 'cal:create': () => ok({ id: 'e9' }), 'cal:update': () => ok({ id: 'e1' }), 'cal:respond': () => ok({}), 'cal:quickAdd': () => ok({ id: 'e9' }), 'cal:delete': () => ok({}),
    'tasks:lists': () => ok([{ id: 'l1', title: 'My Tasks' }, { id: 'l2', title: 'Errands' }]), 'tasks:list': () => ok(tasks), 'tasks:add': (l, t) => ok({ id: 'tn', ...t }), 'tasks:done': () => ok({}), 'tasks:delete': () => ok({}),
    'mail:labels': () => ok([{ id: 'INBOX', name: 'Inbox', system: true }, { id: 'SENT', name: 'Sent', system: true }, { id: 'DRAFT', name: 'Draft', system: true }, { id: 'SPAM', name: 'Spam', system: true }, { id: 'TRASH', name: 'Trash', system: true }, { id: 'L1', name: 'Receipts', system: false }]),
    'mail:unread': () => ok(2),
    'mail:catCounts': () => ok({ primary: 2, updates: 1, promotions: 37, social: 4, forums: 0 }),
    'mail:threads': (o) => (log('threads', o), 0) || ok({ items: (o && o.q === 'is:unread') ? mail.filter((m) => m.unread) : mail.map((m, i) => ({ ...m, count: i === 1 ? 3 : 1, labels: ['INBOX'], msgIds: [m.id + 'a', m.id + 'b'] })), nextPageToken: 'p2' }),
    'mail:thread': (id) => { const m = mail.find((x) => x.id === id) || mail[1]; const mk = (n, from, html) => ({ ...m, id: m.id + n, from, to: 'you@gmail.com', cc: '', html, text: '', messageId: '<' + n + '@x>', references: '', attachments: n === 3 ? [{ id: 'a1', name: 'menu.pdf', mimeType: 'application/pdf', size: 182000 }, { id: 'a2', name: 'map.png', mimeType: 'image/png', size: 2400000 }] : [], labels: ['INBOX'] }); return ok({ id, labels: ['INBOX', 'STARRED'], unread: false, starred: true, messages: [mk(1, m.from, '<p>Hey, lunch Friday?</p><div style="font-size:28px;letter-spacing:4px;background:#eee;padding:8px">Your verification code is 482913</div>'), mk(2, 'You <you@gmail.com>', '<p>Sure! Where?</p>'), mk(3, m.from, '<h2 style="color:#333">Tacos!</h2><p>Want to grab <b>tacos</b> at 12:30? Menu attached.</p><img src="https://img.example/logo.png" alt="logo"><script>document.body.innerHTML="HACKED"</script>')] }); },
    'mail:modify': () => ok({}), 'mail:trash': () => ok({}), 'mail:untrash': () => ok({}), 'mail:pickFiles': () => ok([{ id: 'f1', name: 'notes.txt', size: 1200 }]),
    'mail:send': (m) => { log('send', m); return ok({}); }, 'mail:draft': (m) => { log('draft', m); return ok({ id: 'd9' }); },
    'mail:drafts': () => ok({ items: [{ id: 'draft:d1', draftId: 'd1', threadId: 'th9', from: 'you@gmail.com', to: 'sam@example.com', subject: 'Trip plan', date: now.toUTCString(), snippet: 'Day one we drive…', count: 1, unread: false, starred: false, labels: ['DRAFT'], draft: true }], nextPageToken: null }),
    'mail:getDraft': (id) => ok({ draftId: id, id: 'dm1', threadId: '', to: 'sam@example.com', cc: '', bcc: '', subject: 'Trip plan', html: '<p>Day one we <b>drive</b>.</p><script>alert(1)</script><a href="javascript:alert(1)">bad</a><img src="x" onerror="alert(1)">', text: '', references: '', inReplyTo: '', attachments: [] }),
    'mail:deleteDraft': () => ok({}), 'mail:createLabel': (n) => ok({ id: 'L9', name: n }),
    'mail:signature': () => ok({ email: 'you@gmail.com', name: 'You', html: '<b>Buh</b><br>Gear Desk user' }), 'mail:setSignature': (h) => { log('sig', h); return ok({}); },
    'mail:filters': () => ok([{ id: 'f1', criteria: { from: 'alerts@bank.example' }, action: { addLabelIds: ['L1'], removeLabelIds: ['INBOX'] } }]),
    'mail:createFilter': (f) => { log('filter', f); return ok({ id: 'f2' }); }, 'mail:deleteFilter': () => ok({}),
    'mail:pollAll': () => ok({ 'you@gmail.com': { count: 2, items: mail.filter((m) => m.unread) }, 'work@company.example': { count: 1, items: [mail[2]] } }),
    'mail:snooze': (o) => { log('snooze', o); queue.push({ id: 'q' + queue.length, kind: 'snooze', at: o.at, account: google.email, subject: o.subject, to: '', threadId: o.threadId, error: '' }); emitQ(); return ok({}); },
    'queue:list': () => ok(queue),
    'queue:send': (o) => { log('queue', o); const it = { id: 'q' + queue.length, kind: 'send', at: o.at, account: google.email, subject: o.mail.subject, to: o.mail.to, threadId: '', error: '' }; queue.push(it); emitQ(); return ok(it); },
    'queue:cancel': (id) => { const it = queue.find((x) => x.id === id); queue = queue.filter((x) => x.id !== id); emitQ(); return ok({ ...it, mail: { to: it.to, subject: it.subject, html: '<p>back</p>', attach: [] } }); },
    'mail:view': () => Promise.resolve({ ok: false, error: 'no viewer in tests' }), 'clip:write': (t) => { log('clip', t); return ok(true); },
    'mail:bulk': (a, t) => { log('bulk', [a, t]); const ids = t.ids || ['x1', 'x2', 'x3']; return ok({ count: ids.length, ids, more: false }); }, 'mail:count': () => ok({ count: 1234, exact: true }),
    'win:badge': (n) => { window.__badge = n; return ok(); }, 'mail:saveAttachment': () => ok(''), 'mail:openAttachment': () => ok(''), 'open:showItem': () => ok(),
    'maps:getKey': () => ok(window.__mapsKey || ''), 'maps:setKey': () => ok(true), 'notify': (n) => { (window.__notes = window.__notes || []).push(n); return ok(true); },
    on: (ch, f) => { (listeners[ch] = listeners[ch] || []).push(f); return () => {}; },
  };
})();
