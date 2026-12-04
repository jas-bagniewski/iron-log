// Oura sync: fetch the last 7 days of activity, sleep, and readiness using a
// Personal Access Token (env OURA_PAT). Returns aggregated metrics plus a
// compact per-day series for sparklines.
//
// Auth: x-sync-secret header (same as other endpoints).

const BASE = 'https://api.ouraring.com/v2/usercollection';

const isoDate = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};

async function fetchOura(path, pat, params) {
  const u = new URL(`${BASE}${path}`);
  Object.entries(params || {}).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u.toString(), { headers: { Authorization: `Bearer ${pat}` } });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    throw new Error(`${path}: HTTP ${r.status} ${text.slice(0, 200)}`);
  }
  const j = await r.json();
  return j.data || [];
}

const avg = (nums) => {
  const xs = nums.filter((n) => typeof n === 'number' && !isNaN(n));
  if (xs.length === 0) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
};

export default async function handler(req, res) {
  const expected = process.env.SYNC_SECRET;
  if (!expected) return res.status(500).json({ error: 'SYNC_SECRET not configured' });
  const provided = req.headers['x-sync-secret'] || req.query.secret;
  if (provided !== expected) return res.status(401).json({ error: 'unauthorized' });

  const pat = process.env.OURA_PAT;
  if (!pat) return res.status(500).json({ error: 'OURA_PAT not configured' });

  // Heart rate for given time windows (runs, Pilates, lift sessions):
  //   ?windows=<startISO>~<endISO>,<startISO>~<endISO>...
  // Reads Oura's heart-rate samples across the whole span once and returns,
  // per window, the average and max bpm and how many samples fell inside.
  // Only samples inside a window count, so a peak at any other time of day
  // never lands on a workout.
  if (req.query.windows) {
    const wins = String(req.query.windows).split(',').map((w) => w.split('~')).filter((w) => w.length === 2)
      .map(([a, b]) => ({ start: a, end: b, t0: Date.parse(a), t1: Date.parse(b) }))
      .filter((w) => w.t0 && w.t1 && w.t1 > w.t0 && w.t1 - w.t0 <= 4 * 3600_000).slice(0, 20);
    if (!wins.length) return res.status(400).json({ error: 'no valid windows' });
    const from = new Date(Math.min(...wins.map((w) => w.t0)) - 60_000).toISOString();
    const to = new Date(Math.max(...wins.map((w) => w.t1)) + 60_000).toISOString();
    let samples = [], next = null, pages = 0;
    try {
      do {
        const u = new URL(`${BASE}/heartrate`);
        u.searchParams.set('start_datetime', from);
        u.searchParams.set('end_datetime', to);
        if (next) u.searchParams.set('next_token', next);
        const r = await fetch(u.toString(), { headers: { Authorization: `Bearer ${pat}` } });
        if (!r.ok) throw new Error(`/heartrate: HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 160)}`);
        const j = await r.json();
        samples = samples.concat(j.data || []);
        next = j.next_token || null;
      } while (next && ++pages < 10);
    } catch (e) {
      return res.status(502).json({ error: 'oura_hr_failed', detail: String(e.message || e) });
    }
    const out = wins.map((w) => {
      const xs = samples.filter((x) => typeof x.bpm === 'number' && Date.parse(x.timestamp) >= w.t0 && Date.parse(x.timestamp) <= w.t1);
      if (!xs.length) return { start: w.start, end: w.end, n: 0 };
      const bpm = xs.map((x) => x.bpm);
      return { start: w.start, end: w.end, n: xs.length, avg: Math.round(bpm.reduce((a, b) => a + b, 0) / bpm.length), max: Math.max(...bpm),
        sources: [...new Set(xs.map((x) => x.source).filter(Boolean))] };
    });
    return res.status(200).json({ windows: out, totalSamples: samples.length });
  }

  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - 8); // include 8 days for safety
  const endDate = isoDate(today);
  const startDate = isoDate(start);

  let activity, sleep, readiness;
  try {
    [activity, sleep, readiness] = await Promise.all([
      fetchOura('/daily_activity',  pat, { start_date: startDate, end_date: endDate }),
      fetchOura('/daily_sleep',     pat, { start_date: startDate, end_date: endDate }),
      fetchOura('/daily_readiness', pat, { start_date: startDate, end_date: endDate }),
    ]);
  } catch (e) {
    return res.status(502).json({ error: 'oura_fetch_failed', detail: String(e.message || e) });
  }

  // Cardio Capacity (VO2max) and Cardiovascular Age. Both are sparse (VO2max
  // needs Oura's walking test; cardio age needs weeks of data), so look back
  // 90 days and keep the newest value. A failed or unrecognised read is
  // reported as unavailable with its reason, never as "no value" — the
  // fitness score falls back to its own estimate either way.
  const start90 = new Date(today); start90.setDate(today.getDate() - 90);
  const latest = async (path, field) => {
    try {
      const rows = await fetchOura(path, pat, { start_date: isoDate(start90), end_date: endDate });
      const withVal = rows.filter((r) => r && typeof r[field] === 'number').sort((a, b) => (a.day < b.day ? 1 : -1));
      return withVal.length ? { value: withVal[0][field], day: withVal[0].day, n: withVal.length } : { value: null, rows: rows.length };
    } catch (e) {
      return { value: null, error: String(e.message || e).slice(0, 160) };
    }
  };
  const [vo2Max, cardioAge] = await Promise.all([
    latest('/vO2_max', 'vo2_max'),
    latest('/daily_cardiovascular_age', 'vascular_age'),
  ]);

  // Workouts the ring detected or recorded in the last 14 days. The app logs
  // a run from here only when Strava has nothing for that time (the owner
  // forgot to start Strava). A failed read is reported, not read as "none".
  const start14 = new Date(today); start14.setDate(today.getDate() - 14);
  let workouts = null, workoutsError = null;
  try {
    const rows = await fetchOura('/workout', pat, { start_date: isoDate(start14), end_date: isoDate(new Date(today.getTime() + 86_400_000)) });
    workouts = rows.filter((w) => w && w.start_datetime && w.end_datetime).map((w) => ({
      id: w.id, activity: w.activity || '', label: w.label || null, source: w.source || null,
      start: w.start_datetime, end: w.end_datetime,
      distanceM: typeof w.distance === 'number' ? w.distance : null,
      calories: typeof w.calories === 'number' ? Math.round(w.calories) : null,
    }));
  } catch (e) {
    workoutsError = String(e.message || e).slice(0, 160);
  }

  // Index by day for joining.
  const indexByDay = (rows) => {
    const m = new Map();
    for (const r of rows || []) {
      if (r && r.day) m.set(r.day, r);
    }
    return m;
  };
  const A = indexByDay(activity);
  const S = indexByDay(sleep);
  const R = indexByDay(readiness);

  // Determine the user's "today" key. Oura keys records by the user's LOCAL
  // date (their profile timezone), but this server runs in UTC -- so for users
  // in negative-UTC offsets (most of North America), the server's "today" can
  // be one day ahead of Oura's. That made readiness_today and total_burn_today
  // come back null because we'd look up tomorrow's date.
  // Fix: anchor "today" to the latest day key Oura returned, falling back to
  // UTC if no records exist at all.
  const allDays = new Set([...A.keys(), ...R.keys(), ...S.keys()]);
  const sortedDays = Array.from(allDays).sort();
  const userTodayKey = sortedDays.length > 0
    ? sortedDays[sortedDays.length - 1]
    : isoDate(today);
  const dayBefore = (k) => {
    const d = new Date(`${k}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return isoDate(d);
  };
  const userYesterdayKey = dayBefore(userTodayKey);

  // Build the per-day series for the 7 days ending YESTERDAY relative to the
  // user's today (today's data is still partial).
  const days = [];
  let cursor = userYesterdayKey;
  for (let i = 0; i < 7; i++) {
    const key = cursor;
    const a = A.get(key);
    const s = S.get(key);
    const r = R.get(key);
    days.unshift({
      date: key,
      active_cal: a ? a.active_calories : null,
      total_cal: a ? a.total_calories : null,
      steps: a ? a.steps : null,
      sleep_score: s ? s.score : null,
      readiness_score: r ? r.score : null,
    });
    cursor = dayBefore(cursor);
  }

  const todayReadiness = R.get(userTodayKey);
  const todayActivity = A.get(userTodayKey);
  const yesterdayActivity = A.get(userYesterdayKey);
  // Oura keys daily_sleep by WAKE day (the day the sleep period ended). So
  // "last night" — the sleep that ended this morning — is stored under today's
  // date, not yesterday's.
  const lastNightSleep = S.get(userTodayKey);

  // Sleep "score" applies to the night before that date; Oura keys daily_sleep
  // by wake day. We use yesterday's daily_sleep record as "last night".

  const active_burn_7d_avg = Math.round(avg(days.map((d) => d.active_cal)) || 0);
  const total_burn_7d_avg = Math.round(avg(days.map((d) => d.total_cal)) || 0);

  return res.status(200).json({
    connected: true,
    last_sync_at: Date.now(),
    active_burn_7d_avg,
    total_burn_7d_avg,
    active_burn_yesterday: yesterdayActivity ? Math.round(yesterdayActivity.active_calories || 0) : null,
    total_burn_yesterday: yesterdayActivity ? Math.round(yesterdayActivity.total_calories || 0) : null,
    // Today's data is partial - increases throughout the day. Useful for the
    // "today so far" calorie balance card on Home.
    active_burn_today: todayActivity ? Math.round(todayActivity.active_calories || 0) : null,
    total_burn_today: todayActivity ? Math.round(todayActivity.total_calories || 0) : null,
    sleep_score_yesterday: lastNightSleep ? lastNightSleep.score : null,
    readiness_score_today: todayReadiness ? todayReadiness.score : null,
    vo2_max: vo2Max,
    workouts,
    workouts_error: workoutsError,
    cardio_age: cardioAge,
    days,
  });
}
