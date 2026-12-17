// Are.na API v3 client + sign-in (personal access token, or OAuth 2 with PKCE via loopback redirect).
// Token is stored encrypted with Electron safeStorage (macOS Keychain-backed).

const { app, safeStorage, shell } = require('electron');
const crypto = require('crypto');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { authPage } = require('./auth-page');

const BASE = 'https://api.are.na';
const UA = 'ArenaDesktopPrototype/0.1';
const OAUTH_PORT = 53682;
const REDIRECT_URI = `http://127.0.0.1:${OAUTH_PORT}/callback`;
const TOKEN_PAGE = 'https://www.are.na/developers/personal-access-tokens';

const sessionFile = () => path.join(app.getPath('userData'), 'session.bin');
const configFile = () => path.join(app.getPath('userData'), 'config.json');

let token = null;
let me = null;

function config() {
  try { return JSON.parse(fs.readFileSync(configFile(), 'utf8')); } catch { return {}; }
}
const clientId = () => process.env.ARENA_CLIENT_ID || config().clientId || null;

// ---------- token storage ----------

function loadToken() {
  try {
    const buf = fs.readFileSync(sessionFile());
    token = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : null;
  } catch { token = null; }
  return token;
}
function storeToken(t) {
  token = t;
  fs.mkdirSync(path.dirname(sessionFile()), { recursive: true });
  fs.writeFileSync(sessionFile(), safeStorage.encryptString(t), { mode: 0o600 });
}
function signOut() {
  token = null; me = null;
  try { fs.unlinkSync(sessionFile()); } catch {}
}

// ---------- http ----------

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function api(method, p, { body, query, auth = token } = {}) {
  const url = new URL(BASE + p);
  for (const [k, v] of Object.entries(query || {})) if (v != null) url.searchParams.set(k, v);
  const res = await fetch(url, {
    signal: AbortSignal.timeout(15000),   // never leave the panel waiting on a stuck request
    method,
    headers: {
      'User-Agent': UA,
      Accept: 'application/json',
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    const msg = json?.details?.message || json?.error || `HTTP ${res.status}`;
    throw new ApiError(res.status, res.status === 429 ? 'Rate limited — try again in a minute' : msg);
  }
  return json;
}

// ---------- sign in ----------

async function verify(t) {
  const user = await api('GET', '/v3/me', { auth: t });
  return user;
}

async function signInWithToken(t) {
  t = t.trim();
  let user;
  try { user = await verify(t); } catch (e) {
    throw new Error(e.status === 401 ? 'That token wasn’t accepted' : e.message);
  }
  storeToken(t);
  me = user;
  return publicUser();
}

// The sign-in success page plays a short demo (assets/signin-demo.mp4, recorded from design/lab.html).
// Served with Range support so Safari will play it.
const DEMO_VIDEO = path.join(__dirname, 'assets', 'signin-demo.mp4');
function serveDemo(req, res) {
  let size;
  try { size = fs.statSync(DEMO_VIDEO).size; } catch { res.writeHead(404).end(); return; }
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  const head = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'max-age=600' };
  if (!m) { res.writeHead(200, { ...head, 'Content-Length': size }); fs.createReadStream(DEMO_VIDEO).pipe(res); return; }
  const start = m[1] ? +m[1] : size - +m[2], end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (!(start >= 0 && start <= end)) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
  res.writeHead(206, { ...head, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` });
  fs.createReadStream(DEMO_VIDEO, { start, end }).pipe(res);
}

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let pendingServer = null;
let onReturn = () => {};
// Called when the success page's "Return to mac.are.na" button is pressed.
const setReturnHandler = (fn) => { onReturn = fn; };

async function signInWithOAuth({ pageStyle } = {}) {
  const id = clientId();
  if (!id) throw new Error('No OAuth client ID configured');
  if (pendingServer) pendingServer.close();

  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));

  // The browser's request to /callback is held open until the token exchange finishes,
  // so the page it shows can name the account (or the real error).
  let page = null;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, REDIRECT_URI);
    if (u.pathname === '/return' && req.method === 'POST') {
      res.writeHead(204).end();
      onReturn();
      return;
    }
    if (u.pathname === '/demo.mp4') return serveDemo(req, res);
    if (u.pathname !== '/callback' || !server.callback) { res.writeHead(404).end(); return; }
    const cb = server.callback; server.callback = null;
    page = res;
    if (u.searchParams.get('state') !== state) return cb.reject(new Error('The sign-in link didn’t match this request'));
    const code = u.searchParams.get('code');
    if (!code) return cb.reject(new Error(u.searchParams.get('error_description') || (u.searchParams.get('error') === 'access_denied' ? 'Access was cancelled' : u.searchParams.get('error')) || 'Sign-in was cancelled'));
    cb.resolve(code);
  });
  pendingServer = server;
  const finish = (html) => {
    if (page) { page.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); page.end(html); page = null; }
    // Stay up a while so "Return to mac.are.na" can reach the app, then let go of the port
    // (after that the button falls back to the mac-are-na:// link).
    setTimeout(() => { if (pendingServer === server) pendingServer = null; server.close(); }, 30 * 60 * 1000).unref();
  };

  try {
    const code = await new Promise((resolve, reject) => {
      server.callback = { resolve, reject };
      server.on('error', reject);
      server.listen(OAUTH_PORT, '127.0.0.1', () => {
        const auth = new URL('https://www.are.na/oauth/authorize');
        Object.entries({
          client_id: id, redirect_uri: REDIRECT_URI, response_type: 'code', scope: 'read write',
          state, code_challenge: challenge, code_challenge_method: 'S256',
        }).forEach(([k, v]) => auth.searchParams.set(k, v));
        shell.openExternal(auth.toString());
      });
      setTimeout(() => { if (server.callback) { server.callback = null; reject(new Error('Sign-in timed out')); } }, 5 * 60 * 1000).unref();
    });

    const res = await fetch(`${BASE}/v3/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA, Accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: id, code, redirect_uri: REDIRECT_URI, code_verifier: verifier }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) throw new Error(json.error_description || json.error || `Token exchange failed (${res.status})`);
    const user = await signInWithToken(json.access_token);
    finish(authPage({ user: user && user.name, style: pageStyle }));
    return user;
  } catch (e) {
    finish(authPage({ error: String(e.message || e).replace(/\.$/, ''), style: pageStyle }));
    throw e;
  }
}


// Show the sign-in page in the browser without signing in (⋯ menu › Sign-in Page › Preview).
// Served from a throwaway local port so "Return to mac.are.na" works the same as the real thing.
function previewAuthPage(style) {
  const server = http.createServer((req, res) => {
    if (req.url === '/return' && req.method === 'POST') { res.writeHead(204).end(); onReturn(); return; }
    if (req.url === '/demo.mp4') return serveDemo(req, res);
    if (req.url !== '/') { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(authPage({ user: me && me.name, style }));
  });
  server.listen(0, '127.0.0.1', () => shell.openExternal(`http://127.0.0.1:${server.address().port}/`));
  setTimeout(() => server.close(), 2 * 60 * 1000).unref();
}

async function status() {
  if (!token) loadToken();
  if (token && !me) {
    try { me = await verify(token); } catch (e) { if (e.status === 401) signOut(); }
  }
  return { signedIn: !!(token && me), user: publicUser(), oauth: !!clientId(), tokenPage: TOKEN_PAGE };
}
const publicUser = () => (me ? { name: me.name, slug: me.slug, avatar: me.avatar, tier: me.tier } : null);

// ---------- channels ----------

const toChannel = (c) => ({
  slug: String(c.id),            // the panel keys channels by "slug"; for remote channels that's the numeric id
  urlSlug: c.slug,
  title: c.title,
  status: c.visibility,
  length: c.counts?.contents ?? c.counts?.blocks ?? 0,
  owner: c.owner?.name || '',
  updated_at: c.updated_at,
});

// "Recent channels" = the channels you most recently wrote to, not channels.updated_at
// (which also moves when collaborators edit or metadata changes). Are.na has no direct
// endpoint for this, so it's derived from two sources:
//  1. your newest blocks → the channels you connected each one to (connection.connected_at)
//  2. a local log of every write made from this app (covers re-connecting other people's blocks,
//     and makes a save show up first immediately, before Are.na's search index catches up)
const recentFile = () => path.join(app.getPath('userData'), 'recent.json');
const RECENT_BLOCKS = 12;          // blocks to inspect → 1 + 12 reads per refresh
const RECENT_TTL = 60 * 1000;      // refresh at most once a minute (free tier: 120 reads/min)
let recency = { at: 0, user: null, times: {}, extra: {} };

function localWrites() {
  try { return JSON.parse(fs.readFileSync(recentFile(), 'utf8'))[me.slug] || {}; } catch { return {}; }
}
function noteWrites(ids) {
  let all = {};
  try { all = JSON.parse(fs.readFileSync(recentFile(), 'utf8')); } catch {}
  const mine = all[me.slug] || {};
  const now = new Date().toISOString();
  ids.forEach((id) => { mine[String(id)] = now; });
  all[me.slug] = mine;
  fs.writeFileSync(recentFile(), JSON.stringify(all));
}

async function refreshRecency() {
  if (recency.user === me.slug && Date.now() - recency.at < RECENT_TTL) return;
  const blocks = await api('GET', `/v3/users/${encodeURIComponent(me.slug)}/contents`, {
    query: { type: 'Block', sort: 'created_at_desc', per: RECENT_BLOCKS },
  });
  const times = {}, extra = {};
  const lists = await Promise.allSettled((blocks?.data || []).map((b) =>
    api('GET', `/v3/blocks/${b.id}/connections`, { query: { filter: 'OWN', sort: 'created_at_desc', per: 20 } })
      .then((r) => ({ b, chans: r?.data || [] }))));
  for (const l of lists) {
    if (l.status !== 'fulfilled') continue;
    for (const c of l.value.chans) {
      const t = c.connection?.connected_at || l.value.b.created_at;
      if (!times[c.id] || t > times[c.id]) times[c.id] = t;
      extra[c.id] = toChannel(c);
    }
  }
  recency = { at: Date.now(), user: me.slug, times, extra };
}

async function listChannels() {
  const [res] = await Promise.all([
    api('GET', `/v3/users/${encodeURIComponent(me.slug)}/contents`, { query: { type: 'Channel', sort: 'updated_at_desc', per: 100 } }),
    // ordering is best-effort: wait at most 1.5s for it, the rest lands in time for the next refresh
    Promise.race([refreshRecency().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]),
  ]);
  const byId = new Map((res?.data || []).filter((c) => c.type === 'Channel').map((c) => [String(c.id), toChannel(c)]));
  // channels you wrote to that aren't in your own list (collaborations, group channels)
  for (const [id, c] of Object.entries(recency.extra)) if (!byId.has(id)) byId.set(id, c);

  const local = localWrites();
  const written = (id) => {
    const a = recency.times[id], b = local[id];
    return a && b ? (a > b ? a : b) : a || b || null;
  };
  const list = [...byId.values()].map((c) => ({ ...c, written_at: written(c.slug) }));
  return list.sort((x, y) => {
    if (x.written_at && y.written_at) return y.written_at.localeCompare(x.written_at);
    if (x.written_at || y.written_at) return x.written_at ? -1 : 1;
    return (y.updated_at || '').localeCompare(x.updated_at || '');
  });
}

async function searchChannels(q) {
  // /v3/search with scope=my is Premium-only; callers fall back to local filtering on failure.
  const res = await api('GET', '/v3/search', { query: { query: q, type: 'Channel', scope: 'my', per: 40 } });
  return (res?.data || []).filter((c) => c.type === 'Channel').map(toChannel);
}

async function createChannel(title, visibility) {
  return toChannel(await api('POST', '/v3/channels', { body: { title, visibility } }));
}

// ---------- blocks ----------

const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  heic: 'image/heic', heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp', svg: 'image/svg+xml',
  pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', mp4: 'video/mp4', mov: 'video/quicktime',
  mp3: 'audio/mpeg', wav: 'audio/wav', zip: 'application/zip',
};

// S3 keys are built from the filename, and Are.na rejects block values that aren't valid URIs,
// so keep names to URL-safe characters: "Screenshot Dec 6 2026 9:12 PM.png" → "Screenshot-Dec-6-2026-912-PM.png"
const safeName = (name) => {
  const ext = path.extname(name);
  const base = path.basename(name, ext).normalize('NFKD').replace(/[^\w\-.]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return (base || 'file') + ext.replace(/[^\w.]/g, '').toLowerCase();
};

function fileBytes(item) {
  if (item.path) {
    const ext = path.extname(item.path).slice(1).toLowerCase();
    return { filename: safeName(path.basename(item.path)), content_type: MIME[ext] || 'application/octet-stream', data: fs.readFileSync(item.path) };
  }
  const [, mime, b64] = item.dataURL.match(/^data:([^;]+);base64,(.*)$/);
  const ext = mime.split('/')[1].replace('jpeg', 'jpg');
  const base = safeName(item.title || 'image').slice(0, 60) || 'image';
  return { filename: `${base}.${ext}`, content_type: mime, data: Buffer.from(b64, 'base64') };
}

async function upload(files) {
  const res = await api('POST', '/v3/uploads/presign', {
    body: { files: files.map(({ filename, content_type }) => ({ filename, content_type })) },
  });
  return Promise.all(res.files.map(async (f, i) => {
    const put = await fetch(f.upload_url, { method: 'PUT', headers: { 'Content-Type': f.content_type || files[i].content_type }, body: files[i].data });
    if (!put.ok) throw new Error(`Upload failed for ${files[i].filename} (${put.status})`);
    return `https://s3.amazonaws.com/arena_images-temp/${f.key.split('/').map(encodeURIComponent).join('/')}`;
  }));
}

async function saveBlocks(items, channelIds) {
  const channels = channelIds.slice(0, 20).map((id) => ({ id: Number(id) }));
  const needsUpload = items.filter((it) => it.path || it.dataURL);
  const uploaded = needsUpload.length ? await upload(needsUpload.map(fileBytes)) : [];
  let u = 0;
  const created = [];
  for (const it of items) {
    const value = it.path || it.dataURL ? uploaded[u++] : it.url || it.text;
    const body = { value, channels };
    if (it.title) body.title = it.title;
    if (it.description) body.description = it.description;
    if (it.sourceUrl) { body.original_source_url = it.sourceUrl; if (it.sourceTitle) body.original_source_title = it.sourceTitle; }
    created.push(await api('POST', '/v3/blocks', { body }));
  }
  noteWrites(channels.map((c) => c.id));
  const first = created[0];   // "Open block" opens the first new block on are.na
  const url = first?.id ? `https://www.are.na/block/${first.id}` : null;
  return { count: created.length * channels.length, blocks: created.length, open: url ? { url } : null };
}

module.exports = {
  status, signInWithToken, signInWithOAuth, signOut, listChannels, searchChannels, createChannel, saveBlocks,
  isSignedIn: () => !!(token && me), TOKEN_PAGE, setReturnHandler, previewAuthPage,
};
