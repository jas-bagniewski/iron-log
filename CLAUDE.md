# Iron Log — Claude Code Context

A personal strength training tracker app. Single-user, mobile-first, deployed to Vercel.

## Owner

Jas — 45, training out of a home gym with a Tonal, barbell, and dumbbells. **Goal: overall strength** across all four main lifts (corrected 2026-12-06: bench is NOT a priority over the others; an older note said 225 → 275 → 315 bench and the program had been tilted toward it). 5/3/1-style program, alongside half-marathon running and Pilates.

## Working agreement

- **The deployed app is `index.html`** (standalone React via CDN + Babel standalone). `vercel.json` skips the build, so Vercel just serves the static files. **Edit `index.html` for routine workout updates.** Mirror the same change to `lib/program.ts` so the (currently unbuilt) Next.js code stays consistent for a future revival.
- **Commit and push directly to `main` after every change.** No feature branches, no PRs. Single-user app, fast iteration. Vercel auto-deploys `main` on push.
- **The Claude Code sandbox git proxy returns 403 on pushes to `main`.** Use the GitHub MCP API instead (`mcp__github__create_or_update_file` with `branch: "main"`) to land the commit. After it lands, run `git fetch origin main && git reset --hard origin/main` locally so the working tree stays aligned with `origin/main`.

## Architecture

Static single-page app. `index.html` boots React 18 via UMD CDN, Tailwind via CDN, and an inline Babel-standalone `<script type="text/babel">` block holds the whole app. Two Vercel serverless functions under `/api/` provide cloud sync and PT sharing. State lives in `localStorage` and mirrors to Vercel KV when a sync secret is configured.

## Key files

- `index.html` — **the deployed app**. Program data (ACCESSORIES, DAY_TEMPLATES, WEEK_SCHEMES), all React components, and the cloudSync module are all here.
- `share.html` — read-only "Coach View" served at `/share/<token>` via a `vercel.json` rewrite. Fetches `/api/share?t=<token>`.
- `api/state.js` — owner sync endpoint. GET/POST guarded by `x-sync-secret` header against env `SYNC_SECRET`.
- `api/share.js` — PT read endpoint. Compares `?t=<token>` against `state.shareToken` stored in KV.
- `vercel.json` — skips build, rewrites `/share/:token` → `/share.html`.
- `lib/program.ts`, `app/*` — mirror of the program logic, kept in sync but **not built or deployed**.
- `public/manifest.json` — PWA manifest.

## Required Vercel env vars (for sync + share to work)

- `KV_REST_API_URL`, `KV_REST_API_TOKEN` — auto-provisioned when you attach a Vercel KV (Upstash Redis) store to the project from the Vercel dashboard.
- `SYNC_SECRET` — random string. Owner pastes this into the app's Settings on each device to enable sync.
- The PT share token lives **inside the synced state** (`state.shareToken`), generated and rotated from Settings.

## Design language

- Pure black background (`#000`), orange accent (`#F97316` / `orange-500`).
- Anton (condensed display) for headings, Outfit for body, JetBrains Mono for numbers.
- Heavy use of uppercase tracking and neutral-800 borders. Minimalist, gym-equipment-inspired.

## Program logic (5/3/1)

- 4-week wave: 5s, 3s, PR (5/3/1+), Deload.
- Each main lift session has 3 sets; last set is AMRAP (As Many Reps As Possible) except in deload.
- Training maxes progress conditionally at the end of each 4-week cycle, judged per lift on the PR-week (week 3) AMRAP: hit the min reps → bump (+5 lb bench/press, +10 lb squat/deadlift); failed the single → reset TM to 90% of that cycle's best e1RM; skipped PR week → hold. Unconditional bumps (and the old mid-cycle "smart bump") were removed 2026-08-20 after they let bench/press TMs overrun the lifter.
- One-time TM recalibration shipped 2026-08-20 (`applyTMRecalibration` in index.html): bench 255→225, press 140→120, guarded by a synced `tmRecal20260820` flag + exact-value match.
- Accessories use double progression: hit top of rep range on ALL sets → next session shows "+X lb" hint.

## Days (program v4, 2026-11-20 — home gym rebuild)

Equipment: half rack with pull-up bar, 2 benches, 45 lb bar, 35 lb bar, 25 lb hex bar, curl bar, plenty of plates, DBs 5–75, Tonal, NordicTrack Ultra 1 reformer, Peloton Tread+ (has sled mode). No leg press / leg curl machines. Avoid split squats (knee history).

Lift days are budgeted by SETS, not exercise count: ~20 working sets (`SET_BUDGET` 22) fits 60 min with accessories done in pairs (A1/A2). `daySetCount` / `estimateMinutes` show it on screen. Day ids kept from v3 so state/history keep working:
- **Bench Day** (`chest`, 20 sets) — Bench 5/3/1 + FSL 5×5 + incline DB press, Tonal single-arm row, Tonal triceps, Tonal face pulls
- **Squat Day** (`legs`, 20 sets) — Squat 5/3/1 + FSL 5×5 + barbell hip thrust, goblet squat (3s pause), single-leg DB calf raise, hanging leg raise
- **Deadlift Day** (`back`, 22 sets) — Hex bar 5/3/1 + FSL 3×5 + RDL, pull-ups ×4, Tonal Pallof press, DB curls, Tread+ sled push finisher (3 × 20–30 s at a sled weight in lb, `unit: 'lb'`, start 90, +10; on the Tread+: stop the belt, Free Mode button on the handrail, set 30–300 lb on screen; the week's only quad work outside Squat Day, concentric-only so knee- and run-friendly)
- **Press Day** (`fullbody`, 17 sets) — Press 5/3/1 + Press FSL 5×5 + barbell rows, Tonal lat pulldown, Tonal lateral raise (until 2026-12-06 the volume block was Bench BBB 5×10, a second bench exposure for a bench goal the owner does not have; every main lift now gets its own FSL)

FSL ("First Set Last") = sets at the week's first-set % of that lift's TM; skipped on deload.

**Weeks are checklists, not calendar weeks (2026-11-20).** A training week = 4 lifts + 3 runs (+1 optional) + 2 Pilates, in any order over however many days it takes. It rolls over when the 4th lift is finished (`rollTrainingWeek`) or when the owner taps "Skip to next week" in Plan (`skipToNextWeek`, logged in `state.skippedWeeks`; skipped PR-week lifts hold their TM; runs/Pilates dated the day of the skip move into the new week, `carryTodayIntoWeek`, with `repairSkipCarry` fixing a skip made before that). `state.weekStartedAt` marks the start; cardio entries are stamped `tw` with it. Never tie a session to a weekday or date — the owner travels and trains when they can.

Runs + Pilates (`CARDIO_SLOTS`, `WEEK_PLAN`, `prescribeCardio` in index.html), logged in `state.cardioLog`. `WEEK_PLAN` is only the SUGGESTED order (Day 1–6); Today shows the first suggested day with something left, skipping a discipline already done today (`todayGroups`: after a run, Next up is a lift or Pilates; Plan's NEXT marker follows the same pick):
- Day 1 bench + easy 4 mi · Day 2 squat + Pilates (core, glutes, low back) · Day 3 quality run (tempo / intervals / progression / strides, rotates with the 5/3/1 week) · Day 4 deadlift + optional easy 3 mi · Day 5 press + Pilates (hamstrings, hips, flexibility) · Day 6 long run. Slot ids still say easy-mon etc. because logged entries reference them.
- Long run = previous training week's long run + 1 mi, capped at 13; ~75% on lifting deload week. At 13, the last 2 mi go to 8:30 pace.
- Goal: half marathon at 8:00/mi. Strength is the priority. Paces are shown with Tread mph.
- **Strava sync (2026-12-01).** Tread+ (Peloton) and the Ultra 1 reformer (iFIT, which uploads when its phone app is opened) post to Strava; `api/strava.js` (ONE function, `?action=auth|callback|status|sync|disconnect`, because Vercel Hobby caps functions at 12 and the app is at 12) holds the OAuth tokens in KV (`iron-log:strava:tokens:v1`, never in synced state). The first sync after connecting backfills 90 days (`strava.backfilled90`, up to 4 pages, details for 40 newest relevant activities); after that only new ones. The app syncs on open / return from background (10 min throttle, only after the cloud pull) and via Settings → Strava → Sync now. `importStrava` (pure) maps Run/TrailRun/VirtualRun → run entry, Pilates (or a reformer/iFIT-named workout) → Pilates entry, WeightTraining → `hr` on that day's lift in `history`; slots this week's open plan slots (long if ≥70% of the long-run target, quality by name or <9:45/mi, else easy); merges into a same-day manual entry instead of duplicating. Env: `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`; Strava app's callback domain must be the production host. Manual logging still works. Peloton can record heart rate and still not send it to Strava, so the run/Pilates form has Avg HR / Max HR / Calories boxes; `SEEDED_HR` / `applySeededHr` patch heart rate onto an already-imported session once. **Automatic heart rate (2026-12-01):** the owner records the same session in the Strava app (sport "Workout", monitor as a sensor); `importStrava` treats any HR-bearing activity overlapping (≥50% of the shorter, by start + elapsed time) a run/Pilates session without HR as a heart-rate source: its avg/max go onto that session (`hr.hrFrom`) and it is never logged itself. Unmatched ones wait in `strava.pendingHr` for 2 days (either upload may land first); sync looks back 6 h past the cursor for the same reason. Imported entries carry `startedAt` / `elapsedMin` for this. **Heart rate from the Oura (2026-12-01):** sessions from the last 7 days with a real start/end and no HR (Strava runs/Pilates via `startedAt` + elapsed; lifts via the session's `startedAt` → `completedAt`, capped 3 h) are sent as windows to `/api/oura/sync?windows=start~end,...`, which reads Oura `/heartrate` samples once and returns avg/max/n per window. Only samples inside a window count (a 160 at another time never lands on a workout). ≥3 samples → `hr.source='oura'`; fewer → retried until the window is 48 h old (`state.ouraHrDone`). Never overwrites existing HR, while a strap recording arriving later via Strava DOES replace Oura-filled HR (`hrReplaceable`): strap first, ring as backup. Ring HR during lifting is noisy (grip). **Oura is the hub (2026-12-12, owner's call: it is worn all the time; Strava is only opened for outdoor runs):** `importOuraRuns` logs Oura runs and Pilates as soon as they are seen, with no wait for Strava; a Strava activity overlapping one (an outdoor run recorded there, or the Tread+ auto-posting its real distance) replaces it in place whenever it arrives, and one already logged from Strava is never duplicated. The notes below describe the mechanics; any "2 h / Strava-synced-since wait" in them no longer applies. **Oura run backup (2026-12-04):** `api/oura/sync.js` also returns `workouts` (Oura `/workout`, 14 days; `workouts_error` on a failed read). `importOuraRuns` logs a run/jog the ring caught when no run of ours overlaps it, only once it ended ≥2 h ago and Strava has synced since; `source:'oura'`, `distanceEstimated` (shown with ~, never used for pace, half prediction or VO₂max). A Strava run overlapping it later replaces it in place (keeps slot). **Pilates from Oura (2026-12-07):** the owner records Pilates only on the Oura (starts a Pilates workout in the Oura app), so `importOuraRuns` also logs Oura workouts whose activity/label matches pilates/barre/reformer as Pilates entries (`source:'oura'`, minutes + ring calories, slotted into this week's Pilates slots, same overlap check; no wait since 2026-12-12, the 2 h / Strava-synced-since wait is for runs only). A Strava/iFIT Pilates overlapping it later replaces it in place. `importOuraRuns` also re-runs after each Strava sync (on app open the Oura sync returns first, with a stale `strava.lastSyncAt`, and a session was missed). Settings → Sync Oura now reports how many Oura workouts were read and their activity names, or the read error.

## App structure (UI v4)

Tabs: **Today** (next sessions in the sequence + done today + week meters) · **Plan** (this week's checklist in suggested order; tap → bottom sheet; skip-week) · **Progress** (Overview / Strength / Running / Pilates / Body segments, each with an insight card; Overview (`OverviewProgress`, default) is the whole picture by calendar week: cardio calories (Strava's measured number, else estimated by `cardioKcal`: run 0.72 kcal/lb/mi, Pilates 3.5 METs), hours and sessions per week stacked by discipline, ratings (consistency vs the 9 planned sessions, strength percentile, predicted half, heartbeats per easy mile), and every recent session in one list) · **Fuel** (diet) · **Coach**.
- Three disciplines, one colour each, via `DISC`: Strength orange, Run sky, Pilates violet. Every training surface uses it so the blocks never blur together.
- Keep screens calm: one primary action per card, details behind a "Details" toggle or a sheet. Don't add data dumps to Today.
- Run/Pilates logging is one shared `CardioLogForm` sheet owned by `App`.
- Strength percentiles: shown big and colour-coded by band (`PCT_BANDS`: Beginner/Novice/Intermediate/Advanced/Elite) with a `PercentileBar` marker, on the overall card (plus a 4-lift strip) and each lift card.
- **Fitness score (Today hero, `FitnessHero` / `fitnessSnapshot`, 2026-12-01):** one 0–100 number = mean of the pillars with data: Strength (overall percentile), Endurance (estimated VO₂max as a percentile vs approximate population means for men by age, SD 7), Consistency (planned sessions hit over the last 4 full calendar weeks, each discipline capped), Recovery (7-day Oura readiness). Arrows compare with the same calculation 28 days ago. VO₂max: Oura Cardio Capacity first (`api/oura/sync.js` → `oura.vo2_max`, newest in 90 days, used if ≤60 days old; needs Oura's walking test; `oura.cardio_age` = Oura cardiovascular age, shown in the note), else median over 8 weeks of ACSM running cost ÷ %VO₂max from average HR (Swain), only runs at 75–95% of max HR (a 72% easy run read ~70), max HR = max(208 − 0.7·age, highest seen); without HR, the best run's cost ÷ 0.75 (rough; a race formula on easy runs read ~26 / fitness age 90). Fitness age = the age whose average VO₂max equals yours. Tap → Progress → Overview.
- **Weekly report (2026-12-06):** `lib/weekly-report.js` (plain script, no deps; `<script src="/lib/weekly-report.js">` in index.html sets `window.IronReport`, `api/state.js` imports it for the email) builds one report for a calendar week Mon–Sun in America/Los_Angeles: sessions vs 9, fitness score + change (from `state.fitnessLog`, one entry a day written by the app, because the server can't run the app's maths), per-lift weekly best est. 1RM over 12 weeks (top AMRAP sets, Epley) with status pr/up/flat/plateau/down, lb/month slope, next 25-lb milestone ETA "at this rate" (3+ weekly points only), tonnage, running (miles, easy pace, half prediction trend + weeks to goal; estimated-distance runs excluded), Pilates + streak, cardio calories, focus areas and wins. In the app: `WeeklyReportView` (Progress → Weekly report; Today card Sun 6pm–Tue; `?view=report`). Email: `api/state.js?action=weekly-email` (folded in: 12-function cap), Vercel crons Mon 04:00 + 05:00 UTC, sends only in the Sunday 21:00 Pacific hour, KV marker `iron-log:weekly-email:last-sent` stops a double send; Resend (`RESEND_API_KEY`, `WEEKLY_EMAIL_TO`, optional `WEEKLY_EMAIL_FROM`, optional `CRON_SECRET`). Settings → Weekly email → send now (`&test=1` + sync secret).
- **Running fitness percentile (2026-12-09):** `RunFitnessCard` at the top of Progress → Running, styled like the strength percentile (`PCT_BANDS`, `PercentileBar`): `runFitness` = `runVO2max` (running data only: HR method on runs at 75–95% max HR, else pace-only; Oura's number is shown for comparison but not used) as a percentile vs men of the owner's age (same approximate norms as the Endurance pillar), with VO₂max, fitness age, run count/method and 4-week change. `estimateVO2max` = Oura first, else `runVO2max`.
- Running insight: predicted half via Riegel (T2 = T1 × (13.1/D1)^1.06) from the best 3+ mi run in 8 weeks; pace trends use completed weeks only.

## Data shape

See `AppState` type in `lib/program.ts`. Workouts in `history`, weekly progress in `completedThisWeek`, runs + Pilates in `cardioLog`, accessory weight memory in `accessoryLog`, PT share token in `shareToken`.

## Deployment

Connected to Vercel via GitHub. Push to `main` → auto-deploy.

## Caching gotcha on the phone

iOS PWA caches the bundle aggressively. After a deploy, fully close and reopen the home-screen app to pick up the new build. If a session is already in progress when a program change ships, the in-progress session keeps the old shape — only new sessions are built from the updated `DAY_TEMPLATES`.

## Common tasks

- "Add an exercise" → edit `ACCESSORIES` and `DAY_TEMPLATES` in `index.html`, mirror to `lib/program.ts`
- "Change rep range for X" → edit `repsLow`/`repsHigh` on that entry in `ACCESSORIES`
- "Change progression speed" → edit `inc` on accessory entries, or the TM bump amounts in `finishSession`
- "Add a new day" → add to `DAY_TEMPLATES`, add to `DAY_ORDER` array, update `completedThisWeek` defaults
- "Recalibrate training maxes" → change them in Settings on the device; the cloud sync will propagate

## What to avoid

- Don't restructure into multiple page routes — single page works well for a fast PWA
- Don't add a login/auth system — the sync secret + share token model is intentional
- Don't switch storage backends without asking — Vercel KV is doing the job
