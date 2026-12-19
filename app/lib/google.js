// Google sign-in (OAuth for desktop apps: loopback redirect + PKCE) and
// small wrappers over the Calendar, Tasks and Gmail REST APIs.
// The user supplies their own OAuth client (Desktop app type) in Settings.
const http = require('http');
const crypto = require('crypto');
const { shell } = require('electron');
const store = require('./store');

const SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/gmail.modify',
];

let tokens = null; // { access_token, refresh_token, expires_at, email }

function client() {
  const c = store.readSecret('google-client');
  if (!c || !c.clientId || !c.clientSecret) throw new Error('Add your Google OAuth client in Settings first.');
  return c;
}

function setClient(clientId, clientSecret) {
  clientId = String(clientId || '').trim();
  clientSecret = String(clientSecret || '').trim();
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new Error('That does not look like a Google client ID (it ends in .apps.googleusercontent.com).');
  if (!clientSecret) throw new Error('Paste the client secret too.');
  store.writeSecret('google-client', { clientId, clientSecret });
}

function load() {
  if (!tokens) tokens = store.readSecret('google-tokens');
  return tokens;
}

function status() {
  let hasClient = false;
  try { client(); hasClient = true; } catch {}
  const t = load();
  return { hasClient, connected: !!(t && t.refresh_token), email: t ? t.email || '' : '' };
}

function b64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function tokenRequest(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('Google sign-in failed: ' + (data.error_description || data.error || res.status));
  return data;
}

function emailFromIdToken(idToken) {
  try {
    return JSON.parse(Buffer.from(idToken.split('.')[1], 'base64').toString('utf8')).email || '';
  } catch {
    return '';
  }
}

// Opens the system browser for consent and waits for the redirect on 127.0.0.1.
function signIn() {
  const { clientId, clientSecret } = client();
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));
  return new Promise((resolve, reject) => {
    let done = false;
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
      const page = (msg) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><body style="font:18px sans-serif;background:#2b3224;color:#e9e2c8;display:grid;place-items:center;height:90vh"><p>${msg}</p></body>`);
      };
      if (url.searchParams.get('state') !== state) { page('Sign-in did not match. Close this tab and try again.'); return; }
      const code = url.searchParams.get('code');
      if (!code) { page('Sign-in was cancelled. You can close this tab.'); finish(new Error('Sign-in was cancelled.')); return; }
      try {
        const port = server.address().port;
        const t = await tokenRequest({
          code, client_id: clientId, client_secret: clientSecret, code_verifier: verifier,
          grant_type: 'authorization_code', redirect_uri: `http://127.0.0.1:${port}/callback`,
        });
        if (!t.refresh_token) throw new Error('Google did not return a refresh token. Remove the app at myaccount.google.com/permissions and sign in again.');
        tokens = {
          access_token: t.access_token,
          refresh_token: t.refresh_token,
          expires_at: Date.now() + (t.expires_in - 60) * 1000,
          email: emailFromIdToken(t.id_token || ''),
        };
        store.writeSecret('google-tokens', tokens);
        page('Signed in. You can close this tab and go back to the app.');
        finish(null, status());
      } catch (e) {
        page('Sign-in failed. Go back to the app for details.');
        finish(e);
      }
    });
    const timer = setTimeout(() => finish(new Error('Sign-in timed out after 5 minutes.')), 5 * 60 * 1000);
    function finish(err, val) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      setTimeout(() => server.close(), 500);
      err ? reject(err) : resolve(val);
    }
    server.on('error', (e) => finish(e));
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      u.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: `http://127.0.0.1:${port}/callback`,
        response_type: 'code',
        scope: SCOPES.join(' '),
        code_challenge: challenge,
        code_challenge_method: 'S256',
        access_type: 'offline',
        prompt: 'consent',
        state,
      }).toString();
      shell.openExternal(u.toString());
    });
  });
}

function signOut() {
  const t = load();
  tokens = null;
  store.writeSecret('google-tokens', null);
  if (t && t.refresh_token) {
    fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t.refresh_token), { method: 'POST' }).catch(() => {});
  }
  return status();
}

async function accessToken() {
  const t = load();
  if (!t || !t.refresh_token) throw new Error('Sign in to Google in Settings.');
  if (t.access_token && Date.now() < t.expires_at) return t.access_token;
  const { clientId, clientSecret } = client();
  const r = await tokenRequest({ client_id: clientId, client_secret: clientSecret, refresh_token: t.refresh_token, grant_type: 'refresh_token' });
  t.access_token = r.access_token;
  t.expires_at = Date.now() + (r.expires_in - 60) * 1000;
  store.writeSecret('google-tokens', t);
  return t.access_token;
}

async function api(url, { method = 'GET', body, query } = {}) {
  const u = new URL(url);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  const doFetch = async () => fetch(u, {
    method,
    headers: { Authorization: 'Bearer ' + (await accessToken()), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let res = await doFetch();
  if (res.status === 401 && tokens) { tokens.expires_at = 0; res = await doFetch(); }
  if (res.status === 204) return {};
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data.error && (data.error.message || data.error)) || res.statusText;
    throw new Error(`Google (${res.status}): ${msg}`);
  }
  return data;
}

const enc = encodeURIComponent;

// ---------- Calendar ----------
async function events({ days = 14 } = {}) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + days * 86400000);
  const r = await api('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    query: { timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: true, orderBy: 'startTime', maxResults: 250 },
  });
  return (r.items || []).map((e) => ({
    id: e.id,
    title: e.summary || '(no title)',
    start: e.start && (e.start.dateTime || e.start.date),
    end: e.end && (e.end.dateTime || e.end.date),
    allDay: !!(e.start && e.start.date),
    location: e.location || '',
    description: e.description || '',
    link: e.htmlLink || '',
    meet: e.hangoutLink || '',
    attendees: (e.attendees || []).map((a) => a.email),
  }));
}

function quickAdd(text) {
  text = String(text || '').trim();
  if (!text) throw new Error('Type what the event is, like "Lunch with Sam Friday 1pm".');
  return api('https://www.googleapis.com/calendar/v3/calendars/primary/events/quickAdd', { method: 'POST', query: { text } });
}

function deleteEvent(id) {
  return api('https://www.googleapis.com/calendar/v3/calendars/primary/events/' + enc(id), { method: 'DELETE' });
}

// ---------- Tasks ----------
async function taskLists() {
  const r = await api('https://tasks.googleapis.com/tasks/v1/users/@me/lists', { query: { maxResults: 100 } });
  return (r.items || []).map((l) => ({ id: l.id, title: l.title }));
}

async function tasks(listId) {
  const r = await api(`https://tasks.googleapis.com/tasks/v1/lists/${enc(listId)}/tasks`, {
    query: { showCompleted: true, showHidden: false, maxResults: 100 },
  });
  return (r.items || []).map((t) => ({ id: t.id, title: t.title || '(untitled)', notes: t.notes || '', due: t.due || '', done: t.status === 'completed', parent: t.parent || '' }));
}

function addTask(listId, { title, notes, due }) {
  title = String(title || '').trim();
  if (!title) throw new Error('Give the task a title.');
  const body = { title };
  if (notes) body.notes = String(notes);
  if (due) body.due = new Date(due + 'T00:00:00.000Z').toISOString();
  return api(`https://tasks.googleapis.com/tasks/v1/lists/${enc(listId)}/tasks`, { method: 'POST', body });
}

function setTaskDone(listId, id, done) {
  return api(`https://tasks.googleapis.com/tasks/v1/lists/${enc(listId)}/tasks/${enc(id)}`, {
    method: 'PATCH',
    body: done ? { status: 'completed' } : { status: 'needsAction', completed: null },
  });
}

function deleteTask(listId, id) {
  return api(`https://tasks.googleapis.com/tasks/v1/lists/${enc(listId)}/tasks/${enc(id)}`, { method: 'DELETE' });
}

// ---------- Gmail ----------
const GM = 'https://gmail.googleapis.com/gmail/v1/users/me';

function header(headers, name) {
  const h = (headers || []).find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : '';
}

async function inbox({ label = 'INBOX', q = '' } = {}) {
  const r = await api(GM + '/messages', { query: { labelIds: label || undefined, q: q || undefined, maxResults: 30 } });
  const ids = (r.messages || []).map((m) => m.id);
  const out = await Promise.all(ids.map((id) => {
    const u = new URL(GM + '/messages/' + enc(id));
    u.searchParams.set('format', 'metadata');
    ['From', 'To', 'Subject', 'Date'].forEach((h) => u.searchParams.append('metadataHeaders', h));
    return api(u.toString()).catch(() => null);
  }));
  return out.filter(Boolean).map((m) => {
    const hs = m.payload && m.payload.headers;
    return {
      id: m.id,
      threadId: m.threadId,
      from: header(hs, 'From'),
      to: header(hs, 'To'),
      subject: header(hs, 'Subject') || '(no subject)',
      date: header(hs, 'Date'),
      snippet: m.snippet || '',
      unread: (m.labelIds || []).includes('UNREAD'),
      starred: (m.labelIds || []).includes('STARRED'),
    };
  });
}

function decodeBody(data) {
  return Buffer.from(String(data || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function findPart(part, mime) {
  if (!part) return null;
  if (part.mimeType === mime && part.body && part.body.data) return part;
  for (const p of part.parts || []) {
    const f = findPart(p, mime);
    if (f) return f;
  }
  return null;
}

async function message(id) {
  const m = await api(GM + '/messages/' + enc(id), { query: { format: 'full' } });
  const hs = m.payload.headers;
  const html = findPart(m.payload, 'text/html');
  const text = findPart(m.payload, 'text/plain');
  return {
    id: m.id,
    threadId: m.threadId,
    from: header(hs, 'From'),
    to: header(hs, 'To'),
    cc: header(hs, 'Cc'),
    replyTo: header(hs, 'Reply-To'),
    subject: header(hs, 'Subject'),
    date: header(hs, 'Date'),
    messageId: header(hs, 'Message-ID') || header(hs, 'Message-Id'),
    references: header(hs, 'References'),
    html: html ? decodeBody(html.body.data) : '',
    text: text ? decodeBody(text.body.data) : (html ? '' : decodeBody(m.payload.body && m.payload.body.data)),
    unread: (m.labelIds || []).includes('UNREAD'),
  };
}

function modify(id, add, remove) {
  return api(GM + '/messages/' + enc(id) + '/modify', { method: 'POST', body: { addLabelIds: add || [], removeLabelIds: remove || [] } });
}

function clean(v) {
  return String(v || '').replace(/[\r\n]+/g, ' ').trim();
}

function encodeHeader(v) {
  v = clean(v);
  return /^[\x20-\x7e]*$/.test(v) ? v : '=?UTF-8?B?' + Buffer.from(v, 'utf8').toString('base64') + '?=';
}

function send({ to, subject, body, threadId, inReplyTo, references }) {
  to = clean(to);
  if (!to || !/@/.test(to)) throw new Error('Add who it goes to.');
  const lines = [
    'To: ' + to,
    'Subject: ' + encodeHeader(subject),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
  ];
  if (inReplyTo) lines.push('In-Reply-To: ' + clean(inReplyTo), 'References: ' + clean((references ? references + ' ' : '') + inReplyTo));
  const raw = lines.join('\r\n') + '\r\n\r\n' + Buffer.from(String(body || ''), 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
  const payload = { raw: b64url(Buffer.from(raw, 'utf8')) };
  if (threadId) payload.threadId = String(threadId);
  return api(GM + '/messages/send', { method: 'POST', body: payload });
}

module.exports = {
  status, setClient, signIn, signOut,
  events, quickAdd, deleteEvent,
  taskLists, tasks, addTask, setTaskDone, deleteTask,
  inbox, message, modify, send,
};
