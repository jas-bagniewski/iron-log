// Strava: one function for the whole integration (Vercel Hobby allows 12
// functions and the app already uses 11). Dispatch on ?action=.
//
//   auth       GET  ?secret=<sync secret>  -> 302 to Strava's authorize page
//   callback   GET  (Strava redirects here) -> exchanges the code, stores tokens
//   status     GET  x-sync-secret           -> { connected, athlete }
//   sync       GET  x-sync-secret, ?after=<unix s> -> { activities: [...] }
//   disconnect POST x-sync-secret           -> deauthorizes and deletes tokens
//   peloton-sync GET x-sync-secret, ?days=<n> -> { workouts: [...] } heart rate
//              for Tread runs straight from Peloton (lib/peloton.js; here only
//              because of the 12-function cap). Env: PELOTON_EMAIL, PELOTON_PASSWORD.
//
// Tokens live in KV under their own key, never in the synced app state, so the
// PT share view and other devices never see them. Env: STRAVA_CLIENT_ID,
// STRAVA_CLIENT_SECRET, SYNC_SECRET, plus the KV/Upstash vars.
//
// The callback lands in Safari, not the home-screen app (iOS gives them
// separate storage), so it answers with a small HTML page and the app picks
// the connection up the next time it opens.

import { pelotonConfigured, pelotonRuns } from '../lib/peloton.js';

const TOKEN_KEY = 'iron-log:strava:tokens:v1';
const NONCE_PREFIX = 'iron-log:strava:nonce:';
const API = 'https://www.strava.com/api/v3';

function findUpstashEnv() {
  const env = process.env;
  const urlKey = Object.keys(env).find((k) => /(^|_)KV_REST_API_URL$|UPSTASH_REDIS_REST_URL$/.test(k));
  const tokenKey = Object.keys(env).find((k) => /(^|_)KV_REST_API_TOKEN$|UPSTASH_REDIS_REST_TOKEN$/.test(k));
  return { url: urlKey ? env[urlKey] : null, token: tokenKey ? env[tokenKey] : null };
}

// Upstash REST accepts a Redis command as a JSON array POSTed to the base URL.
async function kv(cmd) {
  const { url, token } = findUpstashEnv();
  if (!url || !token) throw new Error('KV env vars not found');
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(cmd),
  });
  if (!r.ok) throw new Error(`kv ${cmd[0]} ${r.status}`);
  const j = await r.json();
  return j.result;
}
const loadTokens = async () => { const v = await kv(['GET', TOKEN_KEY]); return v ? JSON.parse(v) : null; };
const saveTokens = (t) => kv(['SET', TOKEN_KEY, JSON.stringify(t)]);

// A plain path, no query string: Strava's mobile app appends "?code=..."
// to the redirect URI, and on a URI that already had "?action=callback" that
// produced "?action=callback?state=...", which missed the callback branch and
// answered "unauthorized" (2026-12-01). vercel.json rewrites this path to
// /api/strava?action=callback (one function: Hobby caps functions at 12).
function redirectUri(req) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return `${proto}://${req.headers.host}/strava-callback`;
}

// Recover the callback's params however they arrived, including a mangled
// "action=callback?state=...&code=..." from a redirect URI that had a query.
function callbackParams(req) {
  const q = { ...req.query };
  const action = String(q.action || '');
  const i = action.indexOf('?');
  if (i >= 0) {
    q.action = action.slice(0, i);
    for (const [k, v] of new URLSearchParams(action.slice(i + 1))) if (q[k] == null) q[k] = v;
  }
  const isCallback = q.action === 'callback' || !!(!q.action && (q.code || q.error) && q.state);
  return { isCallback, q };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function page(res, status, title, body, ok = true) {
  const accent = ok ? '#F97316' : '#dc2626';
  res.setHeader('Content-Type', 'text/html');
  res.status(status).end(`<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Iron Log · Strava</title><style>html,body{background:#000;color:#fafafa;font-family:-apple-system,system-ui,sans-serif;margin:0;padding:0;height:100%}body{display:flex;align-items:center;justify-content:center;padding:2rem;text-align:center}.card{border:1px solid #262626;border-radius:16px;padding:2rem;max-width:420px;background:#0a0a0a}h1{font-size:1.1rem;letter-spacing:0.1em;text-transform:uppercase;color:${accent};margin:0 0 1rem}p{color:#a3a3a3;line-height:1.5;font-size:0.95rem;margin:0 0 1rem}</style></head><body><div class="card"><h1>${escapeHtml(title)}</h1>${body}</div></body></html>`);
}

const authed = (req) => {
  const expected = process.env.SYNC_SECRET;
  const provided = req.headers['x-sync-secret'] || req.query.secret;
  return !!expected && provided === expected;
};

async function tokenRequest(params) {
  const r = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      ...params,
    }).toString(),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Strava token request failed (HTTP ${r.status}): ${JSON.stringify(j).slice(0, 200)}`);
  return j;
}

// A valid access token, refreshed when it is within 5 minutes of expiry.
async function accessToken() {
  const t = await loadTokens();
  if (!t) return null;
  if (t.expires_at * 1000 > Date.now() + 5 * 60_000) return t.access_token;
  const j = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token });
  await saveTokens({ ...t, access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at });
  return j.access_token;
}

async function stravaGet(path, token) {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    const err = new Error(`${path}: HTTP ${r.status} ${text.slice(0, 200)}`);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

// Only what the app needs. Distances in miles, durations in minutes.
const normalize = (a, detail) => ({
  id: a.id,
  name: a.name || '',
  sportType: a.sport_type || a.type || '',
  start: a.start_date,                 // UTC ISO
  startLocal: a.start_date_local,      // wall-clock ISO (no real offset)
  distanceMi: a.distance ? Math.round((a.distance / 1609.344) * 100) / 100 : 0,
  movingMin: a.moving_time ? a.moving_time / 60 : null,
  elapsedMin: a.elapsed_time ? a.elapsed_time / 60 : null,
  indoor: !!a.trainer || !a.start_latlng || a.start_latlng.length === 0,
  elevFt: a.total_elevation_gain != null ? Math.round(a.total_elevation_gain * 3.28084) : null,
  avgHr: a.has_heartrate && a.average_heartrate ? Math.round(a.average_heartrate) : null,
  maxHr: a.has_heartrate && a.max_heartrate ? Math.round(a.max_heartrate) : null,
  calories: detail && detail.calories ? Math.round(detail.calories) : null,
  deviceName: (detail && detail.device_name) || null,
});

export default async function handler(req, res) {
  const { isCallback, q: cbq } = callbackParams(req);
  const action = isCallback ? 'callback' : req.query.action;
  const clientId = process.env.STRAVA_CLIENT_ID;
  const clientSecret = process.env.STRAVA_CLIENT_SECRET;

  try {
    if (action === 'callback') {
      const { code, error, state } = cbq;
      if (error) return page(res, 200, 'Not connected', '<p>Strava access was declined. Close this tab and try again from Iron Log Settings.</p>', false);
      if (!code || !state) return page(res, 400, 'Missing code', '<p>Strava did not send an authorization code. Try again from Iron Log Settings.</p>', false);
      const nonceOk = await kv(['GET', NONCE_PREFIX + state]);
      if (!nonceOk) return page(res, 400, 'Link expired', '<p>This sign-in link is old or was already used. Start again from Iron Log Settings.</p>', false);
      await kv(['DEL', NONCE_PREFIX + state]);
      const scope = String(cbq.scope || '');
      if (!scope.includes('activity:read')) {
        return page(res, 400, 'Permission missing', '<p>Iron Log needs permission to read your activities. Start again from Iron Log Settings and leave "View data about your activities" ticked.</p>', false);
      }
      const j = await tokenRequest({ grant_type: 'authorization_code', code: String(code) });
      const athlete = j.athlete ? { id: j.athlete.id, name: [j.athlete.firstname, j.athlete.lastname].filter(Boolean).join(' ') } : null;
      await saveTokens({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at, scope, athlete, connected_at: Date.now() });
      return page(res, 200, 'Strava connected', '<p>Close this tab and open Iron Log. Your runs and Pilates from Strava will fill in each time the app opens.</p>');
    }

    if (!authed(req)) return res.status(401).json({ error: 'unauthorized' });

    if (action === 'peloton-sync') {
      if (!pelotonConfigured()) return res.status(409).json({ error: 'not_configured' });
      const days = Math.min(120, Math.max(1, parseInt(req.query.days, 10) || 7));
      try {
        return res.status(200).json({ workouts: await pelotonRuns({ kv, days }), fetchedAt: Date.now() });
      } catch (e) {
        return res.status(502).json({ error: String(e.message || e) });
      }
    }
    if (!clientId || !clientSecret) return res.status(500).json({ error: 'STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET not set in Vercel' });

    if (action === 'auth') {
      const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
      await kv(['SET', NONCE_PREFIX + nonce, '1', 'EX', 900]);
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri(req),
        response_type: 'code',
        approval_prompt: 'auto',
        // read_all: Peloton and iFIT often post activities as "Only you".
        scope: 'read,activity:read_all',
        state: nonce,
      });
      res.writeHead(302, { Location: `https://www.strava.com/oauth/mobile/authorize?${params.toString()}` });
      return res.end();
    }

    if (action === 'status') {
      const t = await loadTokens();
      return res.status(200).json({ connected: !!t, athlete: t ? t.athlete : null });
    }

    if (action === 'disconnect') {
      const t = await loadTokens();
      if (t) {
        await fetch('https://www.strava.com/oauth/deauthorize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ access_token: t.access_token }).toString(),
        }).catch(() => {});
      }
      await kv(['DEL', TOKEN_KEY]);
      return res.status(200).json({ ok: true });
    }

    if (action === 'sync') {
      const token = await accessToken();
      if (!token) return res.status(409).json({ error: 'not_connected' });
      const after = Math.max(0, parseInt(req.query.after, 10) || 0);
      const pages = Math.min(4, Math.max(1, parseInt(req.query.pages, 10) || 1));
      let list = [];
      for (let page = 1; page <= pages; page++) {
        const batch = await stravaGet(`/athlete/activities?after=${after}&per_page=50&page=${page}`, token);
        list = list.concat(batch);
        if (batch.length < 50) break;
      }
      // Calories and device are only on the detailed activity. Fetch them for
      // the kinds the app imports, newest first, capped to stay well inside
      // Strava's 100 reads / 15 min.
      const wanted = /^(Run|TrailRun|VirtualRun|Pilates|Workout|WeightTraining|Yoga)$/;
      const detailIds = new Set(list.filter((a) => wanted.test(a.sport_type || a.type || ''))
        .sort((x, y) => (x.start_date < y.start_date ? 1 : -1)).slice(0, 40).map((a) => a.id));
      const details = await Promise.all(list.map((a) => detailIds.has(a.id)
        ? stravaGet(`/activities/${a.id}`, token).catch(() => null) : null));
      const activities = list.map((a, i) => normalize(a, details[i]));
      return res.status(200).json({ activities, fetchedAt: Date.now() });
    }

    return res.status(400).json({ error: 'unknown action' });
  } catch (e) {
    if (e.status === 401) {
      // Token revoked on Strava's side: forget it so the app shows "Connect".
      await kv(['DEL', TOKEN_KEY]).catch(() => {});
      return res.status(409).json({ error: 'not_connected' });
    }
    if (action === 'callback') return page(res, 500, 'Error', `<p>${escapeHtml(String(e.message || e))}</p>`, false);
    return res.status(500).json({ error: String(e.message || e) });
  }
}
