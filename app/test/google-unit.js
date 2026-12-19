// Unit checks for lib/google.js with Electron and fetch stubbed.
const Module = require('module');
const assert = require('assert');
const secrets = { 'google-client': { clientId: 'x.apps.googleusercontent.com', clientSecret: 's' }, 'google-tokens': { access_token: 'AT', refresh_token: 'RT', expires_at: Date.now() + 1e6, email: 'me@x.com' } };
const orig = Module._load;
Module._load = function (req, ...a) {
  if (req === 'electron') return { shell: { openExternal() {} }, app: {}, safeStorage: {} };
  if (req.endsWith('/store')) return { readSecret: (n) => secrets[n] || null, writeSecret: (n, v) => { secrets[n] = v; } };
  return orig.call(this, req, ...a);
};
const calls = [];
global.fetch = async (u, o = {}) => { calls.push({ u: String(u), o }); return { ok: true, status: 200, json: async () => ({ id: '1', items: [] }) }; };
const g = require('../lib/google');
(async () => {
  const pdf = Buffer.from('%PDF-1.4 fake');
  await g.send({ to: 'a@b.com\r\nBcc: evil@x.com', cc: 'c@d.com', bcc: 'e@f.com', subject: 'Héllo\nX-Bad: 1', body: 'Line 1\nÜmlaut <b>', threadId: 't1', inReplyTo: '<m@id>', references: '<r@id>', files: [{ name: 'menü.pdf', mimeType: 'application/pdf', data: pdf }] });
  const c0 = calls[0];
  assert.match(c0.u, /upload\/gmail\/v1\/users\/me\/messages\/send\?uploadType=multipart/);
  const body = c0.o.body.toString('utf8');
  assert.match(body, /"threadId":"t1"/);
  const raw = body.slice(body.indexOf('message/rfc822\r\n\r\n') + 18);
  const head = raw.split('\r\n\r\n')[0];
  console.log(head);
  assert(!/^Bcc: evil/m.test(head), 'header injection via To');
  assert(!/^X-Bad:/m.test(head), 'header injection via Subject');
  assert.match(head, /^Cc: c@d.com$/m); assert.match(head, /^Bcc: e@f.com$/m);
  assert.match(head, /Subject: =\?UTF-8\?B\?/);
  assert.match(head, /References: <r@id> <m@id>/);
  assert.match(raw, /Content-Type: multipart\/mixed/);
  assert.match(raw, /filename="=\?UTF-8\?B\?/);
  const b64s = [...raw.matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)/g)].map((m) => Buffer.from(m[1].replace(/\r\n/g, ''), 'base64'));
  assert.strictEqual(b64s[0].toString('utf8'), 'Line 1\nÜmlaut <b>');
  assert.match(b64s[1].toString('utf8'), /Line 1<br>Ümlaut &lt;b&gt;/);
  assert(b64s[2].equals(pdf), 'attachment bytes');
  assert.strictEqual(c0.o.headers.Authorization, 'Bearer AT');
  // too big
  await assert.rejects(Promise.resolve().then(() => g.send({ to: 'a@b.com', files: [{ name: 'x', data: Buffer.alloc(20 * 1024 * 1024) }] })));
  await assert.rejects(Promise.resolve().then(() => g.send({ to: '', body: 'x' })));
  calls.length = 0;
  await g.threads({ label: 'INBOX' });
  assert.match(calls[0].u, /threads\?labelIds=INBOX&maxResults=25/);
  await g.addTask('L1', { title: 'T', due: '2026-12-20' });
  assert.strictEqual(JSON.parse(calls[calls.length - 1].o.body).due, '2026-12-20T00:00:00.000Z');
  // calendar body
  calls.length = 0;
  await g.createEvent({ title: 'Lunch', calendarId: 'primary', allDay: true, startDate: '2026-12-20', endDate: '2026-12-21', guests: 'a@b.com, junk', meet: true });
  const ev = JSON.parse(calls[0].o.body);
  assert.deepStrictEqual(ev.start, { date: '2026-12-20' }); assert.deepStrictEqual(ev.end, { date: '2026-12-22' });
  assert.deepStrictEqual(ev.attendees, [{ email: 'a@b.com' }]);
  assert(ev.conferenceData.createRequest.requestId);
  assert.match(calls[0].u, /conferenceDataVersion=1/); assert.match(calls[0].u, /sendUpdates=all/);
  await assert.rejects(Promise.resolve().then(() => g.createEvent({ title: 'x', allDay: false, startIso: '2026-12-20T10:00:00Z', endIso: '2026-12-20T09:00:00Z' })));
  assert.throws(() => g.setClient('bad', 's'));
  assert.throws(() => g.quickAdd('primary', '  '));
  console.log('google unit: all passed');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
