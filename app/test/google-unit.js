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
  await g.send({ to: 'a@b.com\r\nBcc: evil@x.com', subject: 'Héllo\nX-Bad: 1', body: 'Line 1\nÜmlaut', threadId: 't1', inReplyTo: '<m@id>', references: '<r@id>' });
  const body = JSON.parse(calls[0].o.body);
  const raw = Buffer.from(body.raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  const [head, b64] = raw.split('\r\n\r\n');
  console.log(head);
  assert(!/^Bcc:/m.test(head), 'header injection via To');
  assert(!/^X-Bad:/m.test(head), 'header injection via Subject');
  assert.strictEqual(Buffer.from(b64.replace(/\r\n/g, ''), 'base64').toString('utf8'), 'Line 1\nÜmlaut');
  assert.match(head, /Subject: =\?UTF-8\?B\?/);
  assert.match(head, /References: <r@id> <m@id>/);
  assert.strictEqual(body.threadId, 't1');
  assert.strictEqual(calls[0].o.headers.Authorization, 'Bearer AT');
  calls.length = 0;
  await g.inbox({ label: 'INBOX' });
  assert.match(calls[0].u, /labelIds=INBOX/);
  await g.addTask('L1', { title: 'T', due: '2026-12-20' });
  const tb = JSON.parse(calls[calls.length - 1].o.body);
  assert.strictEqual(tb.due, '2026-12-20T00:00:00.000Z');
  assert.throws(() => g.setClient('bad', 's'));
  assert.throws(() => g.quickAdd('  '));
  await assert.rejects(Promise.resolve().then(() => g.send({ to: '', body: 'x' })));
  console.log('google unit: all passed');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
