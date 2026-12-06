// Owner-only sync endpoint.
// GET  -> returns the stored state JSON ({state: null} if empty)
// POST -> writes the request body as the stored state
//
// Auth: x-sync-secret header (or ?secret= query) must equal env SYNC_SECRET.
// Storage: Upstash Redis REST API. Accepts either the legacy Vercel KV names
// (KV_REST_API_URL/TOKEN) or the marketplace-Upstash names
// (UPSTASH_REDIS_REST_URL/TOKEN), or any prefixed variant Vercel injects
// (e.g. <STORE>_KV_REST_API_URL).

import "../lib/weekly-report.js"; // sets globalThis.IronReport

const KV_KEY = "iron-log:state:v1";
const WEEKLY_SENT_KEY = "iron-log:weekly-email:last-sent";

function findUpstashEnv() {
  const env = process.env;
  const urlKey = Object.keys(env).find((k) => /(^|_)KV_REST_API_URL$|UPSTASH_REDIS_REST_URL$/.test(k));
  const tokenKey = Object.keys(env).find((k) => /(^|_)KV_REST_API_TOKEN$|UPSTASH_REDIS_REST_TOKEN$/.test(k));
  return { url: urlKey ? env[urlKey] : null, token: tokenKey ? env[tokenKey] : null };
}

async function kvGet(url, token) {
  const r = await fetch(`${url}/get/${KV_KEY}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`kv get ${r.status}`);
  const j = await r.json();
  return j.result ? JSON.parse(j.result) : null;
}

async function kvSet(url, token, value) {
  const r = await fetch(`${url}/set/${KV_KEY}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(value),
  });
  if (!r.ok) throw new Error(`kv set ${r.status}`);
}

// Weekly report email (Sunday 9pm Pacific). Folded into this function because
// Vercel Hobby caps the app at 12 functions. Two crons (Mon 04:00 and 05:00
// UTC = Sun 9pm in PDT and PST) both arrive here; only the one landing in the
// 9pm hour Pacific sends, and a KV marker stops a second send for the week.
// ?action=weekly-email&test=1 with x-sync-secret sends now (Settings button).
// Env: RESEND_API_KEY, WEEKLY_EMAIL_TO; CRON_SECRET (optional; Vercel then
// sends it as a Bearer token on cron calls).
async function weeklyEmail(req, res, url, token) {
  const isTest = req.query.test === "1";
  const cronSecret = process.env.CRON_SECRET;
  const auth = req.headers.authorization || "";
  const fromCron = cronSecret ? auth === `Bearer ${cronSecret}` : /vercel-cron/i.test(req.headers["user-agent"] || "");
  const fromOwner = !!process.env.SYNC_SECRET && (req.headers["x-sync-secret"] || "") === process.env.SYNC_SECRET;
  if (!(fromCron || (isTest && fromOwner))) return res.status(401).json({ error: "unauthorized" });
  const key = process.env.RESEND_API_KEY, to = process.env.WEEKLY_EMAIL_TO;
  if (!key || !to) return res.status(500).json({ error: "RESEND_API_KEY / WEEKLY_EMAIL_TO not set in Vercel" });

  const R = globalThis.IronReport;
  const now = new Date();
  const localDay = R.tzDate(now, R.TZ);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: R.TZ, hour: "numeric", hourCycle: "h23" }).format(now));
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: R.TZ, weekday: "short" }).format(now);
  if (!isTest && !(weekday === "Sun" && hour === 21)) return res.status(200).json({ skipped: `not Sunday 9pm Pacific (${weekday} ${hour}:00)` });
  if (!isTest) {
    const r0 = await fetch(`${url}/get/${WEEKLY_SENT_KEY}`, { headers: { Authorization: `Bearer ${token}` } });
    const last = r0.ok ? (await r0.json()).result : null;
    if (last === localDay) return res.status(200).json({ skipped: "already sent this week" });
  }
  const state = await kvGet(url, token);
  if (!state) return res.status(409).json({ error: "no synced state yet" });
  // The week ending this Sunday (for a mid-week test, the current week so far).
  const weekEnd = R.addDays(R.mondayOf(localDay), 6);
  const report = R.build(state, { weekEnd, tz: R.TZ });
  const proto = req.headers["x-forwarded-proto"] || "https";
  const html = R.renderEmail(report, { appUrl: `${proto}://${req.headers.host}/?view=report` });
  const subject = `Iron Log week ${report.label}: ${report.sessions.total}/${report.planned} sessions${report.wins[0] ? ` · ${report.wins[0].title}` : ""}`;
  const send = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.WEEKLY_EMAIL_FROM || "Iron Log <onboarding@resend.dev>", to: [to], subject, html }),
  });
  const out = await send.json().catch(() => ({}));
  if (!send.ok) return res.status(502).json({ error: "email send failed", status: send.status, detail: out });
  if (!isTest) await fetch(`${url}/set/${WEEKLY_SENT_KEY}`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: localDay });
  return res.status(200).json({ sent: true, to, subject, id: out.id || null });
}

export default async function handler(req, res) {
  const { url, token } = findUpstashEnv();
  if (req.query.action === "weekly-email") {
    if (!url || !token) return res.status(500).json({ error: "Upstash/KV env vars not found" });
    try { return await weeklyEmail(req, res, url, token); }
    catch (e) { return res.status(500).json({ error: String(e.message || e) }); }
  }

  const expected = process.env.SYNC_SECRET;
  if (!expected) return res.status(500).json({ error: "SYNC_SECRET not configured" });
  if (!url || !token) return res.status(500).json({ error: "Upstash/KV env vars not found" });

  const provided = req.headers["x-sync-secret"] || req.query.secret;
  if (provided !== expected) return res.status(401).json({ error: "unauthorized" });

  try {
    if (req.method === "GET") {
      const state = await kvGet(url, token);
      return res.status(200).json({ state });
    }
    if (req.method === "POST" || req.method === "PUT") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      if (!body || typeof body !== "object") return res.status(400).json({ error: "bad body" });
      await kvSet(url, token, body);
      return res.status(200).json({ ok: true, savedAt: new Date().toISOString() });
    }
    return res.status(405).json({ error: "method not allowed" });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
}
