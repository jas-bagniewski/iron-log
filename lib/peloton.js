// Peloton: heart rate (and incline) for Tread runs, straight from the owner's
// Peloton account. Peloton records the strap but does not pass heart rate on
// to Strava, so the app's runs arrived without it.
//
// Peloton has no public API. This uses the same endpoints its own website
// uses (the login flow follows the open-source peloton-to-garmin project) and
// can stop working whenever Peloton changes them. Every failure says which
// step failed, so Settings -> Peloton -> Sync now shows where it broke.
//
// Imported by api/strava.js (?action=peloton-sync): Vercel Hobby caps the
// project at 12 functions, so this is a library, not a function of its own.
// Env: PELOTON_EMAIL + PELOTON_PASSWORD, or PELOTON_BEARER_TOKEN (an access
// token copied from the Peloton website, used as-is when set). Tokens are
// cached in KV under their own key, never in the synced app state.

import crypto from 'node:crypto';

const AUTH = 'https://auth.onepeloton.com';
const API = 'https://api.onepeloton.com';
const CLIENT_ID = 'WVoJxVDdPoFx4RNewvvg6ch2mZ7bwnsM';
const AUDIENCE = 'https://api.onepeloton.com/';
const SCOPE = 'offline_access openid peloton-api.members:default';
const REDIRECT_URI = 'https://members.onepeloton.com/callback';
const AUTH0_CLIENT = 'eyJuYW1lIjoiYXV0aDAuanMtdWxwIiwidmVyc2lvbiI6IjkuMTQuMyJ9';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0';
const TOKEN_KEY = 'iron-log:peloton:tokens:v1';

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const rand = (n) => b64url(crypto.randomBytes(n)).slice(0, n);
const step = (name, detail) => Object.assign(new Error(`Peloton ${name}: ${detail}`), { pelotonStep: name });

// Cookies for the auth host only; path and expiry are ignored (one short flow).
const storeCookies = (jar, res) => {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  list.forEach((c) => { const m = /^([^=;]+)=([^;]*)/.exec(c); if (m) jar.set(m[1].trim(), m[2]); });
};
const cookieHeader = (jar) => Array.from(jar, ([k, v]) => `${k}=${v}`).join('; ');
const abs = (loc, base) => new URL(loc, base).toString();
const codeIn = (url) => { try { return new URL(url).searchParams.get('code'); } catch { return null; } };
const onAuthHost = (url) => { try { return new URL(url).origin === AUTH; } catch { return false; } };

// GET, following redirects by hand so cookies are kept and the flow can stop
// at the redirect that carries the authorization code (it points at Peloton's
// members site, which is never fetched).
async function follow(url, jar, max = 10) {
  let cur = url, res = null;
  for (let i = 0; i < max; i++) {
    if (codeIn(cur) && !onAuthHost(cur)) return { url: cur, res: null };
    res = await fetch(cur, { redirect: 'manual', headers: { 'User-Agent': UA, Accept: 'text/html,*/*', ...(onAuthHost(cur) ? { Cookie: cookieHeader(jar) } : {}) } });
    if (onAuthHost(cur)) storeCookies(jar, res);
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) { cur = abs(loc, cur); continue; }
    return { url: cur, res };
  }
  throw step('login', 'too many redirects');
}

const decodeEntities = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
export function parseHiddenForm(html) {
  const form = /<form\b[^>]*>/i.exec(html);
  const action = form && /\baction\s*=\s*["']([^"']*)["']/i.exec(form[0]);
  if (!action) return null;
  const fields = {};
  for (const m of html.matchAll(/<input\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\btype\s*=\s*["']hidden["']/i.test(tag)) continue;
    const name = /\bname\s*=\s*["']([^"']*)["']/i.exec(tag);
    const value = /\bvalue\s*=\s*["']([^"']*)["']/i.exec(tag);
    if (name) fields[decodeEntities(name[1])] = decodeEntities(value ? value[1] : '');
  }
  return { action: decodeEntities(action[1]), fields };
}

async function login(email, password) {
  const jar = new Map();
  const verifier = rand(64);
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  let state = rand(32);
  const nonce = rand(32);
  const authorize = `${AUTH}/authorize?${new URLSearchParams({
    client_id: CLIENT_ID, audience: AUDIENCE, scope: SCOPE, response_type: 'code', response_mode: 'query',
    redirect_uri: REDIRECT_URI, state, nonce, code_challenge: challenge, code_challenge_method: 'S256', auth0Client: AUTH0_CLIENT,
  })}`;
  // 1. Open the login page: sets the CSRF cookie and Auth0's own state.
  const start = await follow(authorize, jar);
  if (!start.res) throw step('login page', 'unexpected redirect');
  if (start.res.status >= 400) throw step('login page', `HTTP ${start.res.status}`);
  const loginUrl = start.url;
  state = new URL(loginUrl).searchParams.get('state') || state;
  const csrf = jar.get('_csrf');
  if (!csrf) throw step('login page', 'no CSRF cookie (Peloton may have changed its sign-in, or blocked this server)');
  // 2. Submit email + password.
  const cred = await fetch(`${AUTH}/usernamepassword/login`, {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/json', Accept: '*/*', Origin: AUTH, Referer: loginUrl, 'Auth0-Client': AUTH0_CLIENT, 'User-Agent': UA, Cookie: cookieHeader(jar) },
    body: JSON.stringify({
      client_id: CLIENT_ID, redirect_uri: REDIRECT_URI, tenant: 'peloton-prod', response_type: 'code', scope: SCOPE, audience: AUDIENCE,
      _csrf: csrf, state, _intstate: 'deprecated', nonce, username: email, password, connection: 'pelo-user-password',
      code_challenge: challenge, code_challenge_method: 'S256',
    }),
  });
  storeCookies(jar, cred);
  let next = cred.headers.get('location');
  if (next) next = abs(next, AUTH);
  else {
    const body = await cred.text();
    if (cred.status === 401 || cred.status === 403) throw step('sign-in', 'email or password not accepted');
    if (cred.status === 429) throw step('sign-in', 'too many attempts, try again later');
    const form = parseHiddenForm(body);
    if (!form) throw step('sign-in', `HTTP ${cred.status}, no continue form`);
    // 3. Auth0 answers with a hidden form to post back.
    const posted = await fetch(abs(form.action, AUTH), {
      method: 'POST', redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'text/html,*/*', 'User-Agent': UA, Cookie: cookieHeader(jar) },
      body: new URLSearchParams(form.fields).toString(),
    });
    storeCookies(jar, posted);
    const loc = posted.headers.get('location');
    if (!loc) throw step('sign-in', `HTTP ${posted.status}, no redirect after the continue form`);
    next = abs(loc, AUTH);
  }
  // 4. Follow redirects until one carries the authorization code.
  const end = await follow(next, jar);
  const code = codeIn(end.url);
  if (!code) throw step('sign-in', 'no authorization code (extra verification on the account?)');
  // 5. Exchange the code for tokens.
  const tok = await fetch(`${AUTH}/oauth/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ grant_type: 'authorization_code', client_id: CLIENT_ID, code_verifier: verifier, code, redirect_uri: REDIRECT_URI }),
  });
  const j = await tok.json().catch(() => ({}));
  if (!tok.ok || !j.access_token) throw step('token', `HTTP ${tok.status}`);
  return j;
}

async function refresh(refreshToken) {
  const r = await fetch(`${AUTH}/oauth/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: refreshToken }).toString(),
  });
  const j = await r.json().catch(() => ({}));
  return r.ok && j.access_token ? j : null;
}

async function api(path, token) {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}`, 'Peloton-Platform': 'web', 'User-Agent': UA } });
  if (!r.ok) throw Object.assign(step('data', `${path.split('?')[0]} HTTP ${r.status}`), { status: r.status });
  return r.json();
}

export const pelotonConfigured = () => !!(process.env.PELOTON_BEARER_TOKEN || (process.env.PELOTON_EMAIL && process.env.PELOTON_PASSWORD));

// A usable access token + user id: fixed token, cached token, refresh, or a full login.
async function session(kv, forceLogin) {
  const fixed = process.env.PELOTON_BEARER_TOKEN;
  const cached = await kv(['GET', TOKEN_KEY]).then((v) => (v ? JSON.parse(v) : null)).catch(() => null);
  const save = async (t, userId) => {
    const rec = { access_token: t.access_token, refresh_token: t.refresh_token || (cached && cached.refresh_token) || null,
      expires_at: Date.now() + Math.max(300, (t.expires_in || 3600) - 300) * 1000, userId };
    await kv(['SET', TOKEN_KEY, JSON.stringify(rec)]);
    return rec;
  };
  const withUser = async (t) => save(t, (await api('/api/me', t.access_token)).id);
  if (fixed) return (cached && cached.fixed === fixed.slice(-12) && cached.userId) ? { access_token: fixed, userId: cached.userId }
    : (async () => { const userId = (await api('/api/me', fixed)).id; await kv(['SET', TOKEN_KEY, JSON.stringify({ fixed: fixed.slice(-12), userId })]); return { access_token: fixed, userId }; })();
  if (!forceLogin && cached && cached.access_token && cached.expires_at > Date.now() && cached.userId) return cached;
  if (!forceLogin && cached && cached.refresh_token) {
    const t = await refresh(cached.refresh_token);
    if (t) return save(t, cached.userId || (await api('/api/me', t.access_token)).id);
  }
  return withUser(await login(process.env.PELOTON_EMAIL, process.env.PELOTON_PASSWORD));
}

const toMiles = (value, unit) => (value == null ? null : /km/i.test(unit || '') ? value / 1.609344 : value);
const bySlug = (list, slug) => (list || []).find((x) => x && x.slug === slug) || null;

// One finished run -> what the app needs. `graph` is its performance_graph.
export function normalizeWorkout(w, graph) {
  const hr = bySlug(graph && graph.metrics, 'heart_rate');
  const incline = bySlug(graph && graph.metrics, 'incline');
  const dist = bySlug(graph && graph.summaries, 'distance');
  const cal = bySlug(graph && graph.summaries, 'calories');
  const start = w.start_time ? new Date(w.start_time * 1000).toISOString() : null;
  const durationMin = w.end_time && w.start_time ? (w.end_time - w.start_time) / 60 : (graph && graph.duration ? graph.duration / 60 : null);
  const mi = dist ? toMiles(dist.value, dist.display_unit) : null;
  return {
    id: w.id, start, durationMin: durationMin ? Math.round(durationMin * 10) / 10 : null,
    distanceMi: mi ? Math.round(mi * 100) / 100 : null,
    avgHr: hr && hr.average_value ? Math.round(hr.average_value) : null,
    maxHr: hr && hr.max_value ? Math.round(hr.max_value) : null,
    calories: cal && cal.value ? Math.round(cal.value) : null,
    inclinePct: incline && incline.average_value != null ? Math.round(incline.average_value * 10) / 10 : null,
    title: (w.ride && w.ride.title) || w.title || w.name || null,
    outdoor: !!w.is_outdoor,
  };
}

// Finished runs from the last `days` days, with heart rate where Peloton has it.
export async function pelotonRuns({ kv, days = 7 }) {
  const since = Math.floor(Date.now() / 1000) - days * 86_400;
  const load = async (s) => {
    const runs = [];
    for (let page = 0; page < 6; page++) {
      const j = await api(`/api/user/${s.userId}/workouts?limit=50&page=${page}&sort_by=-created&joins=ride`, s.access_token);
      const data = j.data || [];
      data.forEach((w) => { if (w.fitness_discipline === 'running' && w.status === 'COMPLETE' && (w.start_time || w.created_at) >= since) runs.push(w); });
      if (data.length < 50 || data.some((w) => (w.start_time || w.created_at) < since)) break;
    }
    const picked = runs.slice(0, 60);
    const out = [];
    for (let i = 0; i < picked.length; i += 6) {
      const graphs = await Promise.all(picked.slice(i, i + 6).map((w) => api(`/api/workout/${w.id}/performance_graph?every_n=30`, s.access_token).catch(() => null)));
      graphs.forEach((g, k) => out.push(normalizeWorkout(picked[i + k], g)));
    }
    return out;
  };
  let s = await session(kv, false);
  try { return await load(s); } catch (e) {
    if (e.status !== 401 || process.env.PELOTON_BEARER_TOKEN) throw e;
    s = await session(kv, true); // cached token no longer accepted: sign in again once
    return load(s);
  }
}
