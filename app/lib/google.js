// Google sign-in (OAuth for desktop apps: loopback redirect + PKCE) and
// small wrappers over the Calendar, Tasks and Gmail REST APIs.
// The user supplies their own OAuth client (Desktop app type) in Settings.
// Several Google accounts can be signed in; calls use the active account
// unless run inside withAccount(email, fn).
const http = require('http');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');
const { shell } = require('electron');
const store = require('./store');

const SETTINGS_SCOPE = 'https://www.googleapis.com/auth/gmail.settings.basic';
const SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/gmail.modify',
  SETTINGS_SCOPE,
];

// { active: email, accounts: { [email]: { access_token, refresh_token, expires_at, email, scope } } }
let book = null;
const ctx = new AsyncLocalStorage();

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
  if (book) return book;
  const raw = store.readSecret('google-tokens');
  if (raw && raw.accounts) book = raw;
  else if (raw && raw.refresh_token) book = { active: raw.email || 'account', accounts: { [raw.email || 'account']: raw } }; // 0.1/0.2 format
  else book = { active: '', accounts: {} };
  return book;
}
function saveBook() { store.writeSecret('google-tokens', Object.keys(book.accounts).length ? book : null); }

function cur() {
  const b = load();
  const email = ctx.getStore() || b.active;
  return b.accounts[email] || null;
}

function withAccount(email, fn) {
  if (!load().accounts[email]) throw new Error('That Google account is not signed in.');
  return ctx.run(email, fn);
}

function status() {
  let hasClient = false;
  try { client(); hasClient = true; } catch {}
  const b = load();
  const t = b.accounts[b.active];
  return {
    hasClient,
    connected: !!(t && t.refresh_token),
    email: t ? t.email || '' : '',
    accounts: Object.keys(b.accounts),
    needsReauth: !!(t && t.scope && !t.scope.includes(SETTINGS_SCOPE)) || !!(t && !t.scope),
  };
}

function useAccount(email) {
  const b = load();
  if (!b.accounts[email]) throw new Error('That Google account is not signed in.');
  b.active = email;
  saveBook();
  return status();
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
// Signing in with another Google account adds it; the same account is refreshed.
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
        const email = emailFromIdToken(t.id_token || '') || 'account';
        const b = load();
        b.accounts[email] = {
          access_token: t.access_token,
          refresh_token: t.refresh_token,
          expires_at: Date.now() + (t.expires_in - 60) * 1000,
          email,
          scope: t.scope || '',
        };
        b.active = email;
        saveBook();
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
        prompt: 'consent select_account',
        state,
      }).toString();
      shell.openExternal(u.toString());
    });
  });
}

// Signs out the active account (or the one given).
function signOut(email) {
  const b = load();
  email = email || b.active;
  const t = b.accounts[email];
  delete b.accounts[email];
  if (b.active === email) b.active = Object.keys(b.accounts)[0] || '';
  saveBook();
  if (t && t.refresh_token) {
    fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t.refresh_token), { method: 'POST' }).catch(() => {});
  }
  return status();
}

async function accessToken() {
  const t = cur();
  if (!t || !t.refresh_token) throw new Error('Sign in to Google in Settings.');
  if (t.access_token && Date.now() < t.expires_at) return t.access_token;
  const { clientId, clientSecret } = client();
  const r = await tokenRequest({ client_id: clientId, client_secret: clientSecret, refresh_token: t.refresh_token, grant_type: 'refresh_token' });
  t.access_token = r.access_token;
  t.expires_at = Date.now() + (r.expires_in - 60) * 1000;
  if (r.scope) t.scope = r.scope;
  saveBook();
  return t.access_token;
}

function isRateLimited(res) {
  if (res.status === 429) return true;
  if (res.status !== 403) return false;
  // Only peek: a 403 for scopes or permissions must not be retried.
  return res.__rl === true;
}

async function api(url, { method = 'GET', body, query } = {}) {
  const u = new URL(url);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  const doFetch = async () => {
    const r = await fetch(u, {
      method,
      headers: { Authorization: 'Bearer ' + (await accessToken()), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status !== 403) return r;
    // Read the 403 body once to tell a quota error from a permission error.
    const text = await r.text().catch(() => '');
    const copy = new Response(text, { status: r.status, statusText: r.statusText, headers: r.headers });
    copy.__rl = /rateLimitExceeded|userRateLimitExceeded|Quota exceeded|quota metric/i.test(text);
    return copy;
  };
  let res = await doFetch();
  if (res.status === 401 && cur()) { cur().expires_at = 0; res = await doFetch(); }
  // Rate limits (429, or 403 "quota"/"rate limit"): wait and retry with
  // exponential backoff, honouring Retry-After, up to about a minute in total.
  for (let attempt = 0; attempt < 6 && isRateLimited(res); attempt++) {
    const ra = Number(res.headers.get('retry-after'));
    const wait = ra > 0 ? Math.min(ra, 30) * 1000 : Math.min(32000, 1000 * 2 ** attempt) + Math.floor(Math.random() * 500);
    await res.text().catch(() => {});
    await new Promise((r) => setTimeout(r, wait));
    res = await doFetch();
  }
  if (res.status === 204) return {};
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let msg = (data.error && (data.error.message || data.error)) || res.statusText;
    if (res.status === 403 && /insufficient|scope/i.test(String(msg))) msg = 'This needs extra permission. Go to Settings > Google account and press Sign in again.';
    else if (/quota|rate limit/i.test(String(msg))) msg = 'Google says too many requests this minute. Wait a minute and try again.';
    throw new Error(`Google (${res.status}): ${msg}`);
  }
  return data;
}

const enc = encodeURIComponent;

// ---------- Calendar ----------
const CAL = 'https://www.googleapis.com/calendar/v3';

async function calendars() {
  const r = await api(CAL + '/users/me/calendarList', { query: { maxResults: 250 } });
  return (r.items || []).map((c) => ({
    id: c.id,
    name: c.summaryOverride || c.summary || c.id,
    color: c.backgroundColor || '#6f8545',
    primary: !!c.primary,
    writable: c.accessRole === 'owner' || c.accessRole === 'writer',
    selected: c.selected !== false,
  }));
}

function mapEvent(e, cal) {
  const self = (e.attendees || []).find((a) => a.self);
  return {
    id: e.id,
    calendarId: cal.id,
    calendarName: cal.name,
    color: cal.color,
    writable: cal.writable,
    title: e.summary || '(no title)',
    start: e.start && (e.start.dateTime || e.start.date),
    end: e.end && (e.end.dateTime || e.end.date),
    allDay: !!(e.start && e.start.date),
    location: e.location || '',
    description: e.description || '',
    link: e.htmlLink || '',
    meet: e.hangoutLink || ((e.conferenceData && (e.conferenceData.entryPoints || []).find((p) => p.entryPointType === 'video')) || {}).uri || '',
    organizer: e.organizer ? (e.organizer.displayName || e.organizer.email || '') : '',
    organizerSelf: !!(e.organizer && e.organizer.self),
    attendees: (e.attendees || []).map((a) => ({ email: a.email, name: a.displayName || '', status: a.responseStatus || 'needsAction', self: !!a.self, organizer: !!a.organizer })),
    myStatus: self ? self.responseStatus : '',
    recurring: !!e.recurringEventId,
    status: e.status,
  };
}

// Events from every calendar id given, between two ISO times.
async function events({ calendarIds, timeMin, timeMax }) {
  const cals = await calendars();
  const want = cals.filter((c) => (calendarIds ? calendarIds.includes(c.id) : c.selected));
  const lists = await Promise.all(want.map(async (cal) => {
    const out = [];
    let pageToken;
    do {
      const r = await api(`${CAL}/calendars/${enc(cal.id)}/events`, {
        query: { timeMin, timeMax, singleEvents: true, orderBy: 'startTime', maxResults: 2500, pageToken },
      }).catch(() => ({ items: [] }));
      for (const e of r.items || []) if (e.status !== 'cancelled') out.push(mapEvent(e, cal));
      pageToken = r.nextPageToken;
    } while (pageToken);
    return out;
  }));
  return lists.flat().sort((a, b) => String(a.start).localeCompare(String(b.start)) || 0);
}

// draft: { title, calendarId, allDay, startDate, startTime, endDate, endTime, location, description, guests, meet }
function eventBody(d) {
  const title = String(d.title || '').trim();
  if (!title) throw new Error('Give the event a title.');
  const tz = d.timeZone || 'UTC';
  const body = { summary: title, location: d.location || '', description: d.description || '' };
  if (d.allDay) {
    const endExclusive = new Date(d.endDate + 'T00:00:00Z');
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    body.start = { date: d.startDate };
    body.end = { date: endExclusive.toISOString().slice(0, 10) };
    if (d.endDate < d.startDate) throw new Error('The event ends before it starts.');
  } else {
    if (!d.startIso || !d.endIso) throw new Error('Pick a start and end time.');
    if (new Date(d.endIso) <= new Date(d.startIso)) throw new Error('The event ends before it starts.');
    body.start = { dateTime: d.startIso, timeZone: tz };
    body.end = { dateTime: d.endIso, timeZone: tz };
  }
  const guests = String(d.guests || '').split(/[,;\s]+/).map((s) => s.trim()).filter((s) => /@/.test(s));
  body.attendees = guests.map((email) => ({ email }));
  return body;
}

async function createEvent(d) {
  const body = eventBody(d);
  if (d.meet) body.conferenceData = { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } };
  return api(`${CAL}/calendars/${enc(d.calendarId || 'primary')}/events`, {
    method: 'POST', body, query: { conferenceDataVersion: 1, sendUpdates: body.attendees.length ? 'all' : 'none' },
  });
}

async function updateEvent(calendarId, id, d) {
  const body = eventBody(d);
  const cur = await api(`${CAL}/calendars/${enc(calendarId)}/events/${enc(id)}`);
  // Keep existing guests' answers for people who are still invited.
  const old = new Map((cur.attendees || []).map((a) => [a.email.toLowerCase(), a]));
  body.attendees = body.attendees.map((a) => old.get(a.email.toLowerCase()) || a);
  if (d.meet && !cur.hangoutLink && !cur.conferenceData) body.conferenceData = { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } };
  return api(`${CAL}/calendars/${enc(calendarId)}/events/${enc(id)}`, {
    method: 'PATCH', body, query: { conferenceDataVersion: 1, sendUpdates: body.attendees.length ? 'all' : 'none' },
  });
}

async function respond(calendarId, id, status) {
  if (!['accepted', 'declined', 'tentative'].includes(status)) throw new Error('Bad answer.');
  const cur = await api(`${CAL}/calendars/${enc(calendarId)}/events/${enc(id)}`);
  const attendees = (cur.attendees || []).map((a) => (a.self ? { ...a, responseStatus: status } : a));
  if (!attendees.some((a) => a.self)) throw new Error('You are not a guest on this event.');
  return api(`${CAL}/calendars/${enc(calendarId)}/events/${enc(id)}`, { method: 'PATCH', body: { attendees }, query: { sendUpdates: 'all' } });
}

function quickAdd(calendarId, text) {
  text = String(text || '').trim();
  if (!text) throw new Error('Type what the event is, like "Lunch with Sam Friday 1pm".');
  return api(`${CAL}/calendars/${enc(calendarId || 'primary')}/events/quickAdd`, { method: 'POST', query: { text } });
}

function deleteEvent(calendarId, id) {
  return api(`${CAL}/calendars/${enc(calendarId)}/events/${enc(id)}`, { method: 'DELETE', query: { sendUpdates: 'all' } });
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
const GMU = 'https://gmail.googleapis.com/upload/gmail/v1/users/me';
const MAX_SEND = 24 * 1024 * 1024; // Gmail's limit is 25 MB for the whole message

function header(headers, name) {
  const h = (headers || []).find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : '';
}

async function labels() {
  const r = await api(GM + '/labels');
  const hide = new Set(['CHAT', 'UNREAD', 'STARRED', 'IMPORTANT', 'CATEGORY_PERSONAL', 'CATEGORY_UPDATES', 'CATEGORY_FORUMS', 'CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL', 'YELLOW_STAR']);
  return (r.labels || [])
    .filter((l) => !hide.has(l.id) && l.labelListVisibility !== 'labelHide')
    .map((l) => ({ id: l.id, name: l.type === 'system' ? l.name.charAt(0) + l.name.slice(1).toLowerCase() : l.name, system: l.type === 'system' }))
    .sort((a, b) => (b.system - a.system) || a.name.localeCompare(b.name));
}

// Unread conversations in the inbox per Gmail category (Primary, Promotions...).
const CATS = ['primary', 'updates', 'promotions', 'social', 'forums'];
async function categoryCounts() {
  const out = {};
  await Promise.all(CATS.map(async (c) => {
    const r = await api(GM + '/threads', { query: { labelIds: 'INBOX', q: 'is:unread category:' + c, maxResults: 1 } });
    out[c] = r.resultSizeEstimate || 0;
  }));
  return out;
}
// What counts as "important" for the badge and notifications when the inbox is split by category.
const IMPORTANT_Q = '-category:promotions -category:social -category:forums';

async function unreadCount() {
  const l = await api(GM + '/labels/INBOX');
  return l.threadsUnread || 0;
}

// Conversations for a label or search, 25 per page.
async function threads({ label = 'INBOX', q = '', pageToken } = {}) {
  const r = await api(GM + '/threads', { query: { labelIds: label || undefined, q: q || undefined, maxResults: 25, pageToken } });
  const out = await Promise.all((r.threads || []).map((t) => {
    const u = new URL(GM + '/threads/' + enc(t.id));
    u.searchParams.set('format', 'metadata');
    ['From', 'To', 'Subject', 'Date'].forEach((h) => u.searchParams.append('metadataHeaders', h));
    return api(u.toString()).catch(() => null);
  }));
  const items = out.filter(Boolean).map((t) => {
    const msgs = t.messages || [];
    const last = msgs[msgs.length - 1] || {};
    const first = msgs[0] || {};
    const hs = last.payload ? last.payload.headers : [];
    const lbl = new Set(msgs.flatMap((m) => m.labelIds || []));
    return {
      id: t.id,
      threadId: t.id,
      from: header(hs, 'From'),
      to: header(hs, 'To'),
      subject: header(first.payload ? first.payload.headers : [], 'Subject') || header(hs, 'Subject') || '(no subject)',
      date: header(hs, 'Date'),
      snippet: last.snippet || '',
      count: msgs.length,
      unread: lbl.has('UNREAD'),
      starred: lbl.has('STARRED'),
      labels: [...lbl],
      msgIds: msgs.map((m) => m.id),
    };
  });
  return { items, nextPageToken: r.nextPageToken || null, estimate: r.resultSizeEstimate || 0 };
}

function b64decode(data) {
  return Buffer.from(String(data || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

// Decode a body using the charset it declares (many mails are not UTF-8).
function decodeText(buf, headers) {
  const m = /charset="?([\w.:-]+)"?/i.exec(header(headers, 'Content-Type'));
  const cs = m ? m[1].toLowerCase() : 'utf-8';
  try { return new TextDecoder(cs === 'us-ascii' ? 'windows-1252' : cs).decode(buf); } catch { return buf.toString('utf8'); }
}

function walk(part, fn) {
  if (!part) return;
  fn(part);
  for (const p of part.parts || []) walk(p, fn);
}

async function partData(msgId, part) {
  if (part.body && part.body.data) return b64decode(part.body.data);
  if (part.body && part.body.attachmentId) {
    const a = await api(`${GM}/messages/${enc(msgId)}/attachments/${enc(part.body.attachmentId)}`);
    return b64decode(a.data);
  }
  return Buffer.alloc(0);
}

async function parseMessage(m) {
  const hs = m.payload.headers;
  let html = '';
  let text = '';
  const attachments = [];
  const inline = [];
  walk(m.payload, (p) => {
    const disp = header(p.headers, 'Content-Disposition');
    const cid = header(p.headers, 'Content-ID').replace(/[<>]/g, '');
    if (p.filename && p.body && (p.body.attachmentId || p.body.data)) {
      if (cid && /^image\//.test(p.mimeType) && !/attachment/i.test(disp)) inline.push({ cid, part: p });
      else attachments.push({ id: p.body.attachmentId || '', partId: p.partId, name: p.filename, mimeType: p.mimeType, size: p.body.size || 0 });
    } else if (p.mimeType === 'text/html' && p.body && p.body.data && !html) html = decodeText(b64decode(p.body.data), p.headers);
    else if (p.mimeType === 'text/plain' && p.body && p.body.data && !text) text = decodeText(b64decode(p.body.data), p.headers);
    else if (cid && /^image\//.test(p.mimeType)) inline.push({ cid, part: p });
  });
  // Inline images (cid:) become data URLs, up to 8 MB in total.
  if (html && inline.length) {
    let budget = 8 * 1024 * 1024;
    for (const im of inline) {
      if (!html.includes('cid:' + im.cid)) continue;
      const size = (im.part.body && im.part.body.size) || 0;
      if (size > budget) continue;
      try {
        const buf = await partData(m.id, im.part);
        budget -= buf.length;
        html = html.split('cid:' + im.cid).join(`data:${im.part.mimeType};base64,${buf.toString('base64')}`);
      } catch {}
    }
  }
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
    html,
    text,
    attachments,
    unread: (m.labelIds || []).includes('UNREAD'),
    labels: m.labelIds || [],
  };
}

async function thread(id) {
  const t = await api(GM + '/threads/' + enc(id), { query: { format: 'full' } });
  const messages = await Promise.all((t.messages || []).map(parseMessage));
  const lbl = new Set((t.messages || []).flatMap((m) => m.labelIds || []));
  return { id: t.id, messages, labels: [...lbl], unread: lbl.has('UNREAD'), starred: lbl.has('STARRED') };
}

async function attachment(msgId, attId) {
  const a = await api(`${GM}/messages/${enc(msgId)}/attachments/${enc(attId)}`);
  return b64decode(a.data);
}

function modifyThread(id, add, remove) {
  return api(GM + '/threads/' + enc(id) + '/modify', { method: 'POST', body: { addLabelIds: add || [], removeLabelIds: remove || [] } });
}

function trashThread(id) {
  return api(GM + '/threads/' + enc(id) + '/trash', { method: 'POST' });
}

// ---------- Bulk actions ----------
// messages.batchModify takes up to 1000 message ids for one 50-unit call,
// instead of one 10-unit call per conversation.
const BULK = {
  trash: [['TRASH'], []], untrash: [[], ['TRASH']], archive: [[], ['INBOX']], inbox: [['INBOX'], []],
  read: [[], ['UNREAD']], unread: [['UNREAD'], []], spam: [['SPAM'], ['INBOX']], notspam: [['INBOX'], ['SPAM']], star: [['STARRED'], []], unstar: [[], ['STARRED']],
};
async function batchModify(ids, add, remove) {
  for (let i = 0; i < ids.length; i += 1000) {
    await api(GM + '/messages/batchModify', { method: 'POST', body: { ids: ids.slice(i, i + 1000), addLabelIds: add, removeLabelIds: remove } });
  }
}
// Every message id matching a folder/search, up to a cap (500 per 5-unit page).
async function matchingIds({ label, q, cap = 20000 }) {
  const ids = [];
  let pageToken;
  do {
    const r = await api(GM + '/messages', { query: { labelIds: label || undefined, q: q || undefined, maxResults: 500, pageToken, includeSpamTrash: label === 'TRASH' || label === 'SPAM' ? true : undefined } });
    for (const m of r.messages || []) ids.push(m.id);
    pageToken = r.nextPageToken;
  } while (pageToken && ids.length < cap);
  return { ids: ids.slice(0, cap), more: !!pageToken };
}
// action: one of BULK, or 'label:<id>' / 'unlabel:<id>'. target: { ids } or { label, q }.
async function bulk(action, target) {
  let add, remove;
  if (BULK[action]) [add, remove] = BULK[action];
  else if (/^label:/.test(action)) [add, remove] = [[action.slice(6)], []];
  else if (/^unlabel:/.test(action)) [add, remove] = [[], [action.slice(8)]];
  else throw new Error('Unknown action.');
  const t = target && target.ids ? { ids: target.ids.map(String), more: false } : await matchingIds(target || {});
  if (!t.ids.length) return { count: 0, ids: [], more: false };
  await batchModify(t.ids, add, remove);
  return { count: t.ids.length, ids: t.ids, more: t.more };
}
async function countMatching({ label, q }) {
  if (!q && label) { const l = await api(GM + '/labels/' + enc(label)); return { count: l.messagesTotal || 0, exact: true }; }
  const r = await api(GM + '/messages', { query: { labelIds: label || undefined, q: q || undefined, maxResults: 1 } });
  return { count: r.resultSizeEstimate || 0, exact: false };
}

function untrashThread(id) {
  return api(GM + '/threads/' + enc(id) + '/untrash', { method: 'POST' });
}

function clean(v) {
  return String(v || '').replace(/[\r\n]+/g, ' ').trim();
}

function encodeHeader(v) {
  v = clean(v);
  return /^[\x20-\x7e]*$/.test(v) ? v : '=?UTF-8?B?' + Buffer.from(v, 'utf8').toString('base64') + '?=';
}

function b64lines(buf) {
  return buf.toString('base64').replace(/.{76}/g, '$&\r\n');
}

function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// files: [{ name, mimeType, data: Buffer }]
function buildMime({ to, cc, bcc, subject, body, html, inReplyTo, references, files = [] }, from) {
  const boundary = 'gd_' + crypto.randomBytes(12).toString('hex');
  const alt = 'gd_alt_' + crypto.randomBytes(12).toString('hex');
  const head = [];
  if (from) head.push('From: ' + clean(from));
  head.push('To: ' + clean(to));
  if (clean(cc)) head.push('Cc: ' + clean(cc));
  if (clean(bcc)) head.push('Bcc: ' + clean(bcc));
  head.push('Subject: ' + encodeHeader(subject), 'MIME-Version: 1.0');
  if (inReplyTo) head.push('In-Reply-To: ' + clean(inReplyTo), 'References: ' + clean((references ? references + ' ' : '') + inReplyTo));
  const text = String(body || '');
  const htmlBody = html || ('<div style="font-family:sans-serif;font-size:14px">' + escHtml(text).replace(/\r?\n/g, '<br>') + '</div>');
  const altPart = [
    `Content-Type: multipart/alternative; boundary="${alt}"`, '',
    `--${alt}`, 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', b64lines(Buffer.from(text, 'utf8')),
    `--${alt}`, 'Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', b64lines(Buffer.from(htmlBody, 'utf8')),
    `--${alt}--`, '',
  ].join('\r\n');
  if (!files.length) return head.join('\r\n') + '\r\n' + altPart;
  const parts = [head.join('\r\n'), `Content-Type: multipart/mixed; boundary="${boundary}"`, '', `--${boundary}`, altPart];
  for (const f of files) {
    const name = clean(f.name).replace(/"/g, '');
    const encName = /^[\x20-\x7e]*$/.test(name) ? `"${name}"` : `"=?UTF-8?B?${Buffer.from(name, 'utf8').toString('base64')}?="`;
    parts.push(`--${boundary}`, `Content-Type: ${f.mimeType || 'application/octet-stream'}; name=${encName}`, `Content-Disposition: attachment; filename=${encName}`, 'Content-Transfer-Encoding: base64', '', b64lines(f.data));
  }
  parts.push(`--${boundary}--`, '');
  return parts.join('\r\n');
}

// Sends raw MIME with the media-upload endpoint (works up to Gmail's 25 MB limit).
async function upload(path, meta, raw) {
  const boundary = 'gdup_' + crypto.randomBytes(12).toString('hex');
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: message/rfc822\r\n\r\n`, 'utf8'),
    Buffer.from(raw, 'utf8'),
    Buffer.from(`\r\n--${boundary}--`, 'utf8'),
  ]);
  const doFetch = async () => fetch(GMU + path + '?uploadType=multipart', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + (await accessToken()), 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  let res = await doFetch();
  if (res.status === 401 && cur()) { cur().expires_at = 0; res = await doFetch(); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google (${res.status}): ${(data.error && data.error.message) || res.statusText}`);
  return data;
}

function checkMail(m) {
  if (!clean(m.to) && !clean(m.cc) && !clean(m.bcc)) throw new Error('Add who it goes to.');
  const total = (m.files || []).reduce((n, f) => n + f.data.length, 0);
  if (total * 1.37 > MAX_SEND) throw new Error('Attachments are too big. Gmail allows about 25 MB per email.');
}

function send(m) {
  checkMail(m);
  const raw = buildMime(m);
  return upload('/messages/send', m.threadId ? { threadId: String(m.threadId) } : {}, raw);
}

function saveDraft(m) {
  const total = (m.files || []).reduce((n, f) => n + f.data.length, 0);
  if (total * 1.37 > MAX_SEND) throw new Error('Attachments are too big. Gmail allows about 25 MB per email.');
  const raw = buildMime(m);
  return upload('/drafts', { message: m.threadId ? { threadId: String(m.threadId) } : {} }, raw);
}

// ---------- Drafts ----------
async function drafts({ pageToken } = {}) {
  const r = await api(GM + '/drafts', { query: { maxResults: 25, pageToken } });
  const out = await Promise.all((r.drafts || []).map((d) => {
    const u = new URL(GM + '/drafts/' + enc(d.id));
    u.searchParams.set('format', 'metadata');
    return api(u.toString()).catch(() => null);
  }));
  const items = out.filter(Boolean).map((d) => {
    const hs = (d.message.payload && d.message.payload.headers) || [];
    return { id: 'draft:' + d.id, draftId: d.id, threadId: d.message.threadId, from: header(hs, 'From'), to: header(hs, 'To'), subject: header(hs, 'Subject') || '(no subject)', date: header(hs, 'Date'), snippet: d.message.snippet || '', count: 1, unread: false, starred: false, labels: ['DRAFT'], draft: true };
  });
  return { items, nextPageToken: r.nextPageToken || null };
}

async function draft(id) {
  const d = await api(GM + '/drafts/' + enc(id), { query: { format: 'full' } });
  const m = await parseMessage(d.message);
  const hs = d.message.payload.headers;
  return { draftId: d.id, ...m, bcc: header(hs, 'Bcc'), inReplyTo: header(hs, 'In-Reply-To') };
}

async function updateDraft(id, m) {
  const raw = buildMime(m);
  const boundary = 'gdup_' + crypto.randomBytes(12).toString('hex');
  const meta = { id, message: m.threadId ? { threadId: String(m.threadId) } : {} };
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: message/rfc822\r\n\r\n`, 'utf8'),
    Buffer.from(raw, 'utf8'), Buffer.from(`\r\n--${boundary}--`, 'utf8'),
  ]);
  const res = await fetch(`${GMU}/drafts/${enc(id)}?uploadType=multipart`, { method: 'PUT', headers: { Authorization: 'Bearer ' + (await accessToken()), 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google (${res.status}): ${(data.error && data.error.message) || res.statusText}`);
  return data;
}

async function sendDraft(id, m) {
  checkMail(m);
  await updateDraft(id, m);
  return api(GM + '/drafts/send', { method: 'POST', body: { id } });
}

function deleteDraft(id) {
  return api(GM + '/drafts/' + enc(id), { method: 'DELETE' });
}

// ---------- Labels ----------
async function ensureLabel(name) {
  const r = await api(GM + '/labels');
  const found = (r.labels || []).find((l) => l.name === name);
  if (found) return found.id;
  const l = await api(GM + '/labels', { method: 'POST', body: { name, labelListVisibility: 'labelShow', messageListVisibility: 'show' } });
  return l.id;
}

function createLabel(name) {
  name = String(name || '').trim();
  if (!name) throw new Error('Name the label.');
  return api(GM + '/labels', { method: 'POST', body: { name, labelListVisibility: 'labelShow', messageListVisibility: 'show' } });
}

// ---------- Signature (send-as settings) ----------
async function signature() {
  const r = await api(GM + '/settings/sendAs');
  const def = (r.sendAs || []).find((s) => s.isDefault) || (r.sendAs || [])[0];
  return def ? { email: def.sendAsEmail, name: def.displayName || '', html: def.signature || '' } : { email: '', name: '', html: '' };
}

async function setSignature(html) {
  const s = await signature();
  if (!s.email) throw new Error('No send-as address found.');
  return api(GM + '/settings/sendAs/' + enc(s.email), { method: 'PATCH', body: { signature: String(html || '') } });
}

// ---------- Filters ----------
async function filters() {
  const r = await api(GM + '/settings/filters');
  return (r.filter || []).map((f) => ({ id: f.id, criteria: f.criteria || {}, action: f.action || {} }));
}

// f: { from, to, subject, query, hasAttachment, archive, markRead, star, important, trash, neverSpam, labelId }
function createFilter(f) {
  const criteria = {};
  for (const k of ['from', 'to', 'subject', 'query']) if (String(f[k] || '').trim()) criteria[k] = String(f[k]).trim();
  if (f.hasAttachment) criteria.hasAttachment = true;
  if (!Object.keys(criteria).length) throw new Error('Say which mail the filter matches (from, to, subject or words).');
  const add = []; const remove = [];
  if (f.labelId) add.push(f.labelId);
  if (f.star) add.push('STARRED');
  if (f.important) add.push('IMPORTANT');
  if (f.trash) add.push('TRASH');
  if (f.archive) remove.push('INBOX');
  if (f.markRead) remove.push('UNREAD');
  if (f.neverSpam) remove.push('SPAM');
  if (!add.length && !remove.length) throw new Error('Pick at least one thing the filter does.');
  return api(GM + '/settings/filters', { method: 'POST', body: { criteria, action: { addLabelIds: add, removeLabelIds: remove } } });
}

function deleteFilter(id) {
  return api(GM + '/settings/filters/' + enc(id), { method: 'DELETE' });
}

module.exports = {
  status, setClient, signIn, signOut, useAccount, withAccount,
  calendars, events, createEvent, updateEvent, respond, quickAdd, deleteEvent,
  taskLists, tasks, addTask, setTaskDone, deleteTask,
  labels, unreadCount, threads, thread, attachment, modifyThread, trashThread, untrashThread, send, saveDraft, buildMime,
  bulk, countMatching, categoryCounts, IMPORTANT_Q, drafts, draft, updateDraft, sendDraft, deleteDraft, ensureLabel, createLabel, signature, setSignature, filters, createFilter, deleteFilter,
};
