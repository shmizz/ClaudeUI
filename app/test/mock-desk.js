// Fake window.desk for screenshot tests in a plain browser (no Electron).
(() => {
  const now = new Date();
  const at = (d, h, m) => { const x = new Date(now); x.setDate(x.getDate() + d); x.setHours(h, m, 0, 0); return x.toISOString(); };
  const day = (d) => { const x = new Date(now); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
  const events = [
    { id: 'e1', title: 'Standup', start: at(0, 9, 30), end: at(0, 9, 45), allDay: false, location: 'Meet', description: 'Daily sync.', link: 'https://calendar.google.com', meet: 'https://meet.google.com/x', attendees: ['sam@example.com', 'ana@example.com'] },
    { id: 'e2', title: 'Dentist', start: at(0, 15, 0), end: at(0, 16, 0), allDay: false, location: '12 Main St', description: '', link: '', meet: '', attendees: [] },
    { id: 'e3', title: 'Ship gear screen build', start: day(1), end: day(2), allDay: true, location: '', description: '', link: '', meet: '', attendees: [] },
    { id: 'e4', title: 'Lunch with Sam', start: at(2, 12, 30), end: at(2, 13, 30), allDay: false, location: 'Taqueria', description: '', link: '', meet: '', attendees: [] },
    { id: 'e5', title: 'Gym', start: at(4, 18, 0), end: at(4, 19, 0), allDay: false, location: '', description: '', link: '', meet: '', attendees: [] },
  ];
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
  let settings = { cliPath: '', model: 'opus', permissionMode: 'acceptEdits', sounds: false, keySounds: false, texture: 'full', lastScreen: window.__screen || 'home' };
  const ok = (data) => Promise.resolve({ ok: true, data });
  const google = window.__noGoogle ? { hasClient: false, connected: false, email: '' } : { hasClient: true, connected: true, email: 'you@gmail.com' };
  window.desk = {
    'win:min': () => ok(), 'win:max': () => ok(), 'win:close': () => ok(), 'open:url': () => ok(), 'open:folder': () => ok(),
    'settings:get': () => ok(settings), 'settings:set': (p) => { settings = { ...settings, ...p }; return ok(settings); },
    'chats:list': () => ok(chats), 'chats:save': () => ok(true), 'chats:pickFolder': () => ok(''),
    'claude:version': () => ok({ ok: true, version: '2.1.353 (Claude Code)' }), 'claude:send': () => ok('r1'), 'claude:cancel': () => ok(true),
    'google:status': () => ok(google), 'google:setClient': () => ok(google), 'google:signIn': () => ok(google), 'google:signOut': () => ok(google),
    'cal:events': () => ok(events), 'cal:quickAdd': () => ok({ id: 'e9' }), 'cal:delete': () => ok({}),
    'tasks:lists': () => ok([{ id: 'l1', title: 'My Tasks' }, { id: 'l2', title: 'Errands' }]), 'tasks:list': () => ok(tasks), 'tasks:add': (l, t) => ok({ id: 'tn', ...t }), 'tasks:done': () => ok({}), 'tasks:delete': () => ok({}),
    'mail:inbox': () => ok(mail), 'mail:get': (id) => ok({ ...mail.find((m) => m.id === id), to: 'you@gmail.com', cc: '', html: '<h2 style="color:#333">Hey!</h2><p>Want to grab <b>tacos</b> at 12:30? <a href="https://example.com">menu</a></p><script>document.body.innerHTML="HACKED"</script><img src=x onerror="document.body.innerHTML=\'HACKED2\'">', text: 'Want to grab tacos?', messageId: '<a@b>', references: '' }), 'mail:modify': () => ok({}), 'mail:send': () => ok({}),
    on: () => () => {},
  };
})();
