// Weekly report: one pure function shared by the app (loaded as a plain
// <script>, sets window.IronReport) and the Sunday email (api/state.js
// imports it, sets globalThis.IronReport). No dependencies, no DOM.
//
//   IronReport.build(state, { weekEnd: 'YYYY-MM-DD' (a Sunday), tz })
//     -> report object (calendar week Mon–Sun in tz, default Pacific)
//   IronReport.renderEmail(report, { appUrl }) -> HTML string (tables and
//     inline styles only: Gmail strips <style> and SVG)
//
// Numbers it can measure it states; projections are labelled as "at this
// rate" and only made from 3+ weekly points. Estimated distances (runs the
// Oura logged) never feed pace, the half prediction or trends.
(function (root) {
  const TZ = 'America/Los_Angeles';
  const LIFTS = [['squat', 'Squat'], ['bench', 'Bench'], ['deadlift', 'Deadlift'], ['press', 'Press']];
  const HALF_MI = 13.109;
  const GOAL_HALF_MIN = 8 * HALF_MI;

  const tzDate = (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const addDays = (key, n) => { const t = new Date(key + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const mondayOf = (key) => addDays(key, -((new Date(key + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const fmtDay = (key) => new Date(key + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const e1rm = (w, r) => (w && r ? Math.round(w * (1 + r / 30)) : 0);
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const round1 = (x) => Math.round(x * 10) / 10;
  const fmtMin = (min) => {
    if (!Number.isFinite(min) || min <= 0) return '—';
    const t = Math.round(min * 60), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  };
  const fmtPace = (minPerMi) => fmtMin(minPerMi);
  // Least-squares slope per week over [{i, v}] points.
  const slope = (pts) => {
    if (pts.length < 3) return null;
    const n = pts.length, mx = sum(pts.map((p) => p.i)) / n, my = sum(pts.map((p) => p.v)) / n;
    const den = sum(pts.map((p) => (p.i - mx) ** 2));
    return den ? sum(pts.map((p) => (p.i - mx) * (p.v - my))) / den : null;
  };

  function build(state, opts = {}) {
    const tz = opts.tz || TZ;
    const today = tzDate(new Date(), tz);
    const weekEnd = opts.weekEnd || addDays(mondayOf(today), 6);
    const weekStart = addDays(weekEnd, -6);
    const weeksBack = (n) => Array.from({ length: n }, (_, i) => {
      const s = addDays(weekStart, -7 * (n - 1 - i));
      return { start: s, end: addDays(s, 6), label: fmtDay(s) };
    });
    const W12 = weeksBack(12), W8 = W12.slice(4);
    const inWk = (key, w) => key >= w.start && key <= w.end;
    const weightLb = (state.bodyStats || {}).weight || 200;

    const lifts = (state.history || []).filter((h) => h.completedAt).map((h) => ({ ...h, day: tzDate(new Date(h.completedAt), tz) }));
    const cardio = (state.cardioLog || []).filter((c) => c.durationMin > 0 && c.date);
    const runs = cardio.filter((c) => c.type === 'run');
    const pil = cardio.filter((c) => c.type === 'pilates');
    const thisWk = W12[11];

    // ---------- Strength ----------
    const liftRows = LIFTS.map(([lift, name]) => {
      const sessions = lifts.filter((h) => h.mainLift === lift);
      const bestIn = (w) => {
        let best = 0, top = null;
        sessions.filter((h) => inWk(h.day, w)).forEach((h) => (h.mainSets || []).forEach((s) => {
          const reps = s.isAmrap ? s.actualReps : null;
          const v = e1rm(s.weight, reps);
          if (v > best) { best = v; top = { w: s.weight, r: reps }; }
        }));
        return { best, top };
      };
      const weekly = W12.map((w, i) => ({ i, label: w.label, v: bestIn(w).best }));
      const pts = weekly.filter((p) => p.v > 0);
      const now = bestIn(thisWk);
      const allTimeBefore = Math.max(0, ...sessions.filter((h) => h.day < weekStart).flatMap((h) => (h.mainSets || []).map((s) => e1rm(s.weight, s.isAmrap ? s.actualReps : null))));
      const recent = Math.max(0, ...weekly.slice(6).map((p) => p.v)), prior = Math.max(0, ...weekly.slice(0, 6).map((p) => p.v));
      const sl = slope(pts);
      const current = Math.max(recent, prior, now.best);
      const tm = (state.trainingMaxes || {})[lift] || null;
      let status = 'baseline';
      if (now.best && now.best > allTimeBefore && allTimeBefore > 0) status = 'pr';
      else if (recent && prior && recent <= prior) status = 'plateau';
      else if (sl != null && sl > 0.25) status = 'up';
      else if (sl != null && sl < -0.25) status = 'down';
      else if (pts.length >= 3) status = 'flat';
      const milestone = current ? Math.ceil((current + 1) / 25) * 25 : null;
      const weeksToMilestone = milestone && sl && sl > 0.25 ? Math.ceil((milestone - current) / sl) : null;
      return {
        lift, name, tm, topSet: now.top, e1rm: now.best || null, best12: current || null,
        weekly, slopePerWeek: sl != null ? round1(sl) : null, perMonth: sl != null ? Math.round(sl * 4.33) : null,
        projected12: sl != null && current ? Math.round(current + sl * 12) : null,
        milestone, weeksToMilestone, status,
      };
    });
    const tonnageOf = (h) => {
      const sets = [...(h.mainSets || []), ...(((h.supplementary || {}).sets) || [])].filter((s) => s.completed !== false);
      const main = sum(sets.map((s) => (s.weight || 0) * (s.actualReps ?? s.targetReps ?? 0)));
      const acc = sum((h.accessories || []).filter((a) => !a.isTimed && !a.isBodyweight).map((a) => sum((a.setData || []).map((x) => (a.weight || 0) * (x.reps || 0)))));
      return main + acc;
    };
    const tonnageWeeks = W8.map((w) => ({ label: w.label, v: Math.round(sum(lifts.filter((h) => inWk(h.day, w)).map(tonnageOf))) }));

    // ---------- Running ----------
    const measured = runs.filter((r) => r.distanceMi > 0 && !r.distanceEstimated);
    const predictAsOf = (endKey) => {
      const from = addDays(endKey, -56);
      let best = null;
      measured.filter((r) => r.date > from && r.date <= endKey && r.distanceMi >= 3).forEach((r) => {
        const t = r.durationMin * Math.pow(HALF_MI / r.distanceMi, 1.06);
        if (!best || t < best) best = t;
      });
      return best;
    };
    const runWk = runs.filter((r) => inWk(r.date, thisWk));
    const easy = runWk.filter((r) => r.kind !== 'quality' && r.kind !== 'hills' && r.distanceMi > 0 && !r.distanceEstimated);
    const easyPace = sum(easy.map((r) => r.distanceMi)) ? sum(easy.map((r) => r.durationMin)) / sum(easy.map((r) => r.distanceMi)) : null;
    const halfTrend = W8.map((w, i) => ({ i, label: w.label, v: predictAsOf(w.end) || 0 }));
    const halfPts = halfTrend.filter((p) => p.v > 0);
    const halfSlope = slope(halfPts);
    const halfPred = predictAsOf(weekEnd);
    // The benchmark: outdoor long runs of 10+ mi as a time over 12 mi at that
    // run's pace. Latest up to the end of this week, and the best before it.
    const twelves = measured.filter((r) => r.distanceMi >= 10 && r.durationMin > 0 && r.where !== 'tread' && r.date <= weekEnd)
      .sort((a, b) => (a.date < b.date ? -1 : 1)).map((r) => (r.durationMin / r.distanceMi) * 12);
    const twelve = twelves.length ? { t: twelves[twelves.length - 1], best: Math.min(...twelves), n: twelves.length } : null;
    const hrRuns = runWk.filter((r) => r.hr && r.hr.avg);
    const running = {
      miles: round1(sum(runWk.map((r) => r.distanceMi || 0))),
      runs: runWk.length,
      longest: round1(Math.max(0, ...runWk.map((r) => r.distanceMi || 0))),
      easyPace,
      weeklyMiles: W8.map((w) => ({ label: w.label, v: round1(sum(runs.filter((r) => inWk(r.date, w)).map((r) => r.distanceMi || 0))) })),
      twelve, halfPred, halfTrend, halfSlopeSecPerWeek: halfSlope != null ? Math.round(halfSlope * 60) : null,
      weeksToGoal: halfPred && halfPred > GOAL_HALF_MIN && halfSlope && halfSlope < -0.05 ? Math.ceil((halfPred - GOAL_HALF_MIN) / -halfSlope) : null,
      goalMin: GOAL_HALF_MIN,
      avgHr: hrRuns.length ? Math.round(sum(hrRuns.map((r) => r.hr.avg)) / hrRuns.length) : null,
    };

    // ---------- Pilates ----------
    const pilWeekly = W8.map((w) => ({ label: w.label, v: pil.filter((c) => inWk(c.date, w)).length }));
    let streak = 0;
    for (let i = 7; i >= 0; i--) { if (pilWeekly[i].v >= 2) streak++; else if (i === 7) continue; else break; }
    const pilates = {
      sessions: pilWeekly[7].v,
      minutes: Math.round(sum(pil.filter((c) => inWk(c.date, thisWk)).map((c) => c.durationMin))),
      weekly: pilWeekly, streak,
    };

    // ---------- Calories, sessions, recovery, fitness ----------
    const kcalOf = (c) => (c.hr && c.hr.calories) ? c.hr.calories
      : c.type === 'run' ? Math.round(0.72 * weightLb * (c.distanceMi || 0)) : Math.round(3.5 * (weightLb / 2.2046) * (c.durationMin / 60));
    const kcalWeeks = W8.map((w) => ({ label: w.label, v: sum(cardio.filter((c) => inWk(c.date, w)).map(kcalOf)) }));
    const liftCount = (w) => lifts.filter((h) => inWk(h.day, w)).length;
    const runCount = (w) => runs.filter((r) => inWk(r.date, w)).length;
    const pilCount = (w) => pil.filter((c) => inWk(c.date, w)).length;
    const sessions = { lift: liftCount(thisWk), run: runCount(thisWk), pilates: pilCount(thisWk) };
    sessions.total = sessions.lift + sessions.run + sessions.pilates;
    const consistencyOf = (w) => Math.round(((Math.min(liftCount(w), 4) + Math.min(runCount(w), 4) + Math.min(pilCount(w), 2)) / 10) * 100);
    const consistencyWeeks = W8.map((w) => ({ label: w.label, v: consistencyOf(w) }));
    const flog = (state.fitnessLog || []).filter((x) => x.date <= weekEnd).sort((a, b) => (a.date < b.date ? -1 : 1));
    const fNow = flog.length ? flog[flog.length - 1] : null;
    const fPrev = flog.filter((x) => x.date <= addDays(weekStart, -1)).pop() || null;
    const readiness = ((state.oura && state.oura.days) || []).map((d) => d.readiness_score).filter((x) => typeof x === 'number');
    const recovery = { readinessAvg: readiness.length ? Math.round(sum(readiness) / readiness.length) : null };

    // ---------- Focus and wins ----------
    const weekOver = today > weekEnd || (today === weekEnd);
    const focus = [], wins = [];
    const avg4Miles = sum(running.weeklyMiles.slice(3, 7).map((w) => w.v)) / 4;
    const plateaued = liftRows.filter((l) => l.status === 'plateau');
    const down = liftRows.filter((l) => l.status === 'down');
    if (weekOver && sessions.lift < 4) focus.push({ area: 'strength', title: `${sessions.lift} of 4 lifts`, detail: 'Missed lifts slow every lift at once. A shorter session (main lift + volume only, about 30 min) still counts.' });
    plateaued.forEach((l) => focus.push({ area: 'strength', title: `${l.name} has stalled`, detail: `No new best in 6 weeks (best est. 1RM ${l.best12} lb). Usual causes: low calories, short sleep, or a training max that has run ahead of you. Keep hitting the volume sets; if the PR-week set misses, the app resets the TM for you.` }));
    down.forEach((l) => focus.push({ area: 'strength', title: `${l.name} is trending down`, detail: `Estimated 1RM falling about ${Math.abs(l.slopePerWeek)} lb a week. Check recovery and calories before adding work.` }));
    if (avg4Miles > 3 && running.miles > avg4Miles * 1.3) focus.push({ area: 'run', title: 'Mileage jumped', detail: `${running.miles} mi this week vs about ${round1(avg4Miles)} mi average. Jumps over ~30% are the classic injury trigger; hold here next week.` });
    if (weekOver && sessions.run < 4) focus.push({ area: 'run', title: `${sessions.run} of 4 runs`, detail: 'The long run and the speed run do the most for a faster 12 miles. If time is short, keep those two and drop the easy run.' });
    if (weekOver && pilates.sessions < 2) focus.push({ area: 'pilates', title: `${pilates.sessions} of 2 Pilates`, detail: 'Pilates is what keeps the back and knees happy under the running and lifting load.' });
    if (recovery.readinessAvg != null && recovery.readinessAvg < 70) focus.push({ area: 'recovery', title: 'Recovery is low', detail: `Oura readiness averaged ${recovery.readinessAvg}. Sleep and food first; keep the heavy sets but skip anything optional.` });
    liftRows.filter((l) => l.status === 'pr').forEach((l) => wins.push({ area: 'strength', title: `${l.name} best yet`, detail: `${l.topSet.w} × ${l.topSet.r} = est. 1RM ${l.e1rm} lb.` }));
    if (running.longest > 0 && running.longest >= Math.max(0, ...runs.filter((r) => r.date < weekStart && !r.distanceEstimated).map((r) => r.distanceMi || 0))) wins.push({ area: 'run', title: 'Longest run yet', detail: `${running.longest} mi.` });
    if (consistencyOf(thisWk) >= 90) wins.push({ area: 'all', title: 'Full week', detail: `${consistencyOf(thisWk)}% of planned sessions done.` });
    if (pilates.streak >= 3) wins.push({ area: 'pilates', title: `${pilates.streak}-week Pilates streak`, detail: 'Twice a week, every week.' });

    return {
      tz, today, weekStart, weekEnd, label: `${fmtDay(weekStart)} – ${fmtDay(weekEnd)}`, weekOver,
      sessions, planned: 10, consistency: consistencyOf(thisWk), consistencyWeeks,
      strength: { lifts: liftRows, tonnage: tonnageWeeks[7].v, tonnageWeeks, tonnageAvg4: Math.round(sum(tonnageWeeks.slice(3, 7).map((w) => w.v)) / 4) },
      running, pilates,
      cardioKcal: kcalWeeks[7].v, kcalWeeks,
      fitness: fNow ? { score: fNow.score, prev: fPrev ? fPrev.score : null, fitnessAge: fNow.fitnessAge || null } : null,
      recovery, focus: focus.slice(0, 4), wins: wins.slice(0, 3),
    };
  }

  // ---------- Email (tables + inline styles only) ----------
  const COLORS = { strength: '#F97316', run: '#38BDF8', pilates: '#A78BFA', all: '#4ADE80', recovery: '#FBBF24' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // zoom: scale bars from just under the lowest value, so a change of a few
  // percent (an estimated 1RM) is visible instead of every bar looking full.
  // lastOnly: print only the newest value.
  const bars = (series, color, fmt = (v) => v, o = {}) => {
    const vals = series.map((p) => p.v).filter((v) => v > 0);
    const max = Math.max(1, ...series.map((p) => p.v));
    const lo = o.zoom && vals.length ? Math.min(...vals) * 0.9 : 0;
    const cells = series.map((p, i) => {
      const h = p.v ? Math.max(3, Math.round(((p.v - lo) / Math.max(1, max - lo)) * 60)) : 0;
      const showVal = p.v && (!o.lastOnly || i === series.length - 1 || i === series.map((q) => q.v > 0).lastIndexOf(true));
      return `<td valign="bottom" align="center" style="padding:0 2px;width:${Math.floor(100 / series.length)}%">
        <div style="font:10px monospace;color:#a3a3a3;margin-bottom:2px">${showVal ? esc(fmt(p.v)) : ''}</div>
        <div style="height:${h}px;background:${color};opacity:${i === series.length - 1 ? 1 : 0.55};border-radius:3px"></div></td>`;
    }).join('');
    const labels = series.map((p) => `<td align="center" style="font:9px sans-serif;color:#737373;padding-top:3px">${esc(p.label)}</td>`).join('');
    return `<table width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr style="height:76px">${cells}</tr><tr>${labels}</tr></table>`;
  };
  const card = (inner) => `<table width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;border:1px solid #262626;border-radius:14px;margin:0 0 12px"><tr><td style="padding:16px">${inner}</td></tr></table>`;
  const h2 = (t, color) => `<div style="font:600 11px sans-serif;letter-spacing:.15em;text-transform:uppercase;color:${color || '#a3a3a3'};margin:0 0 10px">${esc(t)}</div>`;
  const stat = (label, value, sub) => `<td style="padding:4px 8px 4px 0;vertical-align:top"><div style="font:11px sans-serif;color:#737373">${esc(label)}</div><div style="font:700 22px monospace;color:#fafafa">${esc(value)}</div>${sub ? `<div style="font:11px sans-serif;color:#a3a3a3">${esc(sub)}</div>` : ''}</td>`;
  const STATUS = { pr: ['Best yet', '#4ADE80'], up: ['Progressing', '#38BDF8'], flat: ['Holding', '#a3a3a3'], plateau: ['Stalled', '#FBBF24'], down: ['Slipping', '#F87171'], baseline: ['Building data', '#737373'] };

  function renderEmail(r, opts = {}) {
    const appUrl = opts.appUrl || '';
    const s = r.sessions;
    const fitness = r.fitness ? `${r.fitness.score}${r.fitness.prev != null ? ` (${r.fitness.score - r.fitness.prev >= 0 ? '+' : ''}${r.fitness.score - r.fitness.prev})` : ''}` : '—';
    const liftRows = r.strength.lifts.map((l) => {
      const [st, col] = STATUS[l.status];
      const proj = l.weeksToMilestone ? `${l.milestone} lb in ~${l.weeksToMilestone} wk at this rate` : l.projected12 && l.status === 'up' ? `~${l.projected12} lb in 12 wk at this rate` : '';
      const spark = bars(l.weekly.map((p) => ({ label: '', v: p.v })), COLORS.strength, (v) => v, { zoom: true, lastOnly: true });
      return `<tr><td style="padding:8px 0;border-top:1px solid #1f1f1f;vertical-align:top;width:34%">
          <div style="font:600 14px sans-serif;color:#fafafa">${esc(l.name)}</div>
          <div style="font:12px monospace;color:#a3a3a3">${l.topSet ? `${l.topSet.w}×${l.topSet.r}` : 'no top set'}${l.e1rm ? ` · e1RM ${l.e1rm}` : ''}</div>
          <div style="font:600 11px sans-serif;color:${col}">${st}${l.perMonth ? ` · ${l.perMonth > 0 ? '+' : ''}${l.perMonth} lb/mo` : ''}</div>
          ${proj ? `<div style="font:11px sans-serif;color:#737373">${esc(proj)}</div>` : ''}
        </td><td style="padding:8px 0 8px 8px;border-top:1px solid #1f1f1f">${spark}</td></tr>`;
    }).join('');
    const focus = r.focus.length ? r.focus.map((f) => `<div style="border-left:3px solid ${COLORS[f.area] || '#a3a3a3'};padding:4px 0 4px 10px;margin:0 0 10px"><div style="font:600 14px sans-serif;color:#fafafa">${esc(f.title)}</div><div style="font:13px sans-serif;color:#a3a3a3;line-height:1.45">${esc(f.detail)}</div></div>`).join('') : '<div style="font:13px sans-serif;color:#a3a3a3">Nothing flagged this week.</div>';
    const wins = r.wins.length ? r.wins.map((w) => `<div style="font:13px sans-serif;color:#d4d4d4;margin:0 0 6px">✓ <b style="color:#fafafa">${esc(w.title)}</b> · ${esc(w.detail)}</div>`).join('') : '';
    const run = r.running;
    return `<!doctype html><html><body style="margin:0;background:#000;padding:16px">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto"><tr><td>
  <div style="font:600 11px sans-serif;letter-spacing:.2em;color:#F97316;text-transform:uppercase">Iron Log · Weekly report</div>
  <div style="font:700 26px sans-serif;color:#fafafa;margin:4px 0 14px">${esc(r.label)}</div>
  ${card(`<table width="100%" cellpadding="0" cellspacing="0"><tr>
      ${stat('Sessions', `${s.total}/${r.planned}`, `${s.lift} lift · ${s.run} run · ${s.pilates} Pilates`)}
      ${stat('Fitness score', fitness, r.fitness && r.fitness.fitnessAge ? `fitness age ${r.fitness.fitnessAge}` : '')}
      ${stat('Cardio cal', r.cardioKcal.toLocaleString('en-US'), '')}
    </tr></table>`)}
  ${r.wins.length ? card(h2('Wins', COLORS.all) + wins) : ''}
  ${card(h2('Focus next week', COLORS.recovery) + focus)}
  ${card(h2('Strength · estimated 1RM, 12 weeks', COLORS.strength) + `<table width="100%" cellpadding="0" cellspacing="0">${liftRows}</table>
    <div style="margin-top:12px">${h2('Volume lifted (lb), 8 weeks')}${bars(r.strength.tonnageWeeks, COLORS.strength, (v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v))}</div>`)}
  ${card(h2('Running', COLORS.run) + `<table width="100%" cellpadding="0" cellspacing="0"><tr>
      ${stat('Miles', run.miles, `${run.runs} run${run.runs === 1 ? '' : 's'} · longest ${run.longest}`)}
      ${stat('Easy pace', run.easyPace ? `${fmtPace(run.easyPace)}/mi` : '—', run.avgHr ? `avg ♥ ${run.avgHr}` : '')}
      ${stat('12 miles', run.twelve ? fmtMin(run.twelve.t) : '—', run.twelve ? (run.twelve.best < run.twelve.t - 0.5 ? `best ${fmtMin(run.twelve.best)}` : 'your best') : 'needs a 10+ mi run')}
    </tr></table><div style="margin-top:10px">${h2('Miles per week')}${bars(run.weeklyMiles, COLORS.run)}</div>`)}
  ${card(h2('Pilates', COLORS.pilates) + `<table width="100%" cellpadding="0" cellspacing="0"><tr>
      ${stat('Sessions', `${r.pilates.sessions}/2`, `${r.pilates.minutes} min`)}
      ${stat('2× streak', `${r.pilates.streak} wk`, '')}
    </tr></table><div style="margin-top:10px">${bars(r.pilates.weekly, COLORS.pilates)}</div>`)}
  ${card(h2('Consistency, 8 weeks (% of 10 planned)') + bars(r.consistencyWeeks, '#4ADE80', (v) => `${v}%`))}
  ${appUrl ? `<div style="text-align:center;margin:18px 0"><a href="${esc(appUrl)}" style="display:inline-block;background:#F97316;color:#000;font:700 14px sans-serif;padding:12px 22px;border-radius:12px;text-decoration:none">Open the full report</a></div>` : ''}
  <div style="font:11px sans-serif;color:#525252;text-align:center">Projections assume your last 12 weeks' rate continues. Estimated 1RM uses your top AMRAP sets.</div>
</td></tr></table></body></html>`;
  }

  root.IronReport = { build, renderEmail, addDays, mondayOf, tzDate, fmtMin, fmtPace, TZ };
})(typeof globalThis !== 'undefined' ? globalThis : window);
