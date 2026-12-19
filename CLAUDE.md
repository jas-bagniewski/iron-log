# Iron Log — Claude Code Context

A personal strength training tracker app. Single-user, mobile-first, deployed to Vercel.

## Owner

Jas — 45, training out of a home gym with a Tonal, barbell, and dumbbells. **Goal: overall strength** across all four main lifts (corrected 2026-12-06: bench is NOT a priority over the others; an older note said 225 → 275 → 315 bench and the program had been tilted toward it). 5/3/1-style program, alongside running (4 runs a week, no race goal) and Pilates.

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

**Weeks are checklists, not calendar weeks (2026-11-20).** A training week = 4 lifts + 4 runs + 2 Pilates, in any order over however many days it takes. It rolls over when the 4th lift is finished (`rollTrainingWeek`) or when the owner taps "Skip to next week" in Plan (`skipToNextWeek`, logged in `state.skippedWeeks`; skipped PR-week lifts hold their TM; runs/Pilates dated the day of the skip move into the new week, `carryTodayIntoWeek`, with `repairSkipCarry` fixing a skip made before that). `state.weekStartedAt` marks the start; cardio entries are stamped `tw` with it. Never tie a session to a weekday or date — the owner travels and trains when they can.

Runs + Pilates (`CARDIO_SLOTS`, `WEEK_PLAN`, `prescribeCardio` in index.html), logged in `state.cardioLog`. `WEEK_PLAN` is only the SUGGESTED order (Day 1–6); Today shows the first suggested day with something left, skipping a discipline already done today (`todayGroups`: after a run, Next up is a lift or Pilates; Plan's NEXT marker follows the same pick):
- **Run plan v5 (2026-12-17). No race goal: general fitness and a faster weekly 12 miles. The Peloton half-marathon program and the 8:00/mi half goal are gone.** 4 runs a week, one job each: Long (`long-sat`, 12 mi outside, 8 on deload, last 2 mi fast on week 2) · Hills (`hill-run`, the owner's ~35 min hill loop with the dog, logged by time, no pace target) · Speed (`quality-wed`, Tread, Peloton class type by 5/3/1 week: 45 min Tempo → 30 min Intervals → 45 min Intervals → 30 min easy Endurance on deload) · Easy (`easy-mon`, Tread, 45 min Endurance, 30 min Recovery on deload). Tread runs are prescribed as length + Peloton class type only (any class that matches). `easy-thu` is legacy (old entries reference it). Suggested order: Day 1 bench + hills · Day 2 squat + Pilates · Day 3 speed · Day 4 deadlift + easy · Day 5 press + Pilates · Day 6 long.
- **Nothing is typed in (owner's call).** `reslotRuns` (pure, deterministic, runs after every import and on load) works out this week's slots for Strava/Oura runs in the order they were run: `runClass` = long (measured ≥7.5 mi, or Oura-only ≥75 min) / hills (any other outside run unless Strava shows <40 ft/mi of climb; Oura-only short runs) / quality or easy on the Tread by Peloton class name (stored in `className`), then pace. Manual entries keep their slot.
- **Missed runs cover themselves (`runDue`, in `prescribeCardio`):** a kind not seen for 9 days (`OVERDUE_DAYS`) was missed. No long run → the easy run becomes 60 min Endurance. No hill run → the easy run becomes `bestTreadRun` (below). No speed run → the long run gets a fast finish. A missed easy run is never made up.
- **"Switch to tread this week"** (button on the Long and Hill cards, `state.treadSwap = { tw, slots }`, resets with the training week): the owner is doing that run on the Tread, and the card suggests a class from what has been run so far. Hill → `bestTreadRun`, the most useful Tread run for the goals, NOT a hills class (owner, 2026-12-17: the hill loop is done because it suits the dog, not because hills are wanted): 30 min of the quality type the week's speed run is not (Intervals on week 1, Tempo on weeks 2–3); 30 min Recovery if a hard run was done today/yesterday; 45 min Endurance if the long run is also missing; 30 min Endurance on deload. Long → 60 min Endurance (45 if the week is already full or on deload), last 10 min at tempo when the speed run is missing. The matching Tread run then fills that slot.
- **Peloton direct (2026-12-19).** Peloton records the strap but does not send heart rate to Strava, so `lib/peloton.js` (a library, not a function: 12-function cap) signs in to the owner's Peloton account and `api/strava.js?action=peloton-sync&days=N` returns finished runs with avg/max heart rate, average incline, calories and class title. No public Peloton API: it uses the website's endpoints (Auth0 login at auth.onepeloton.com with PKCE, as in the open-source peloton-to-garmin project; data from api.onepeloton.com with a Bearer token) and can break when Peloton changes them; each failure names its step and shows in Settings → Peloton → Sync now. Env: `PELOTON_EMAIL`, `PELOTON_PASSWORD` (or `PELOTON_BEARER_TOKEN`); tokens in KV `iron-log:peloton:tokens:v1`, never in synced state. App: `applyPelotonHr` (pure, repeatable) puts heart rate (`hr.source='peloton'`), `inclinePct` and `className` on the Tread run it overlaps (else same day + distance within 0.15 mi); a strap recording from Strava is kept, ring heart rate is replaced. First sync reads 120 days, then 7; runs after each Strava sync (30 min throttle, 6 h after a failure). `vercel.json` gives `api/strava.js` 60 s.
- Tread paces (`trainingPaces`): tempo = predicted half pace from the best recent run, never slower than 9:00/mi; intervals 45 s/mi quicker; easy 1:45 slower. Shown with Tread mph.
- Benchmarks (Progress → Running, `BenchmarkCard`): `twelveMile` (outdoor long runs of 10+ mi as a time over 12 mi) and `hillLoop` (time on the loop). Hill runs are excluded from easy pace, heartbeats per mile and VO₂max. Strength is the priority.
- **Strava sync (2026-12-01).** Tread+ (Peloton) and the Ultra 1 reformer (iFIT, which uploads when its phone app is opened) post to Strava; `api/strava.js` (ONE function, `?action=auth|callback|status|sync|disconnect`, because Vercel Hobby caps functions at 12 and the app is at 12) holds the OAuth tokens in KV (`iron-log:strava:tokens:v1`, never in synced state). The first sync after connecting backfills 90 days (`strava.backfilled90`, up to 4 pages, details for 40 newest relevant activities); after that only new ones. The app syncs on open / return from background (10 min throttle, only after the cloud pull) and via Settings → Strava → Sync now. `importStrava` (pure) maps Run/TrailRun/VirtualRun → run entry, Pilates (or a reformer/iFIT-named workout) → Pilates entry, WeightTraining → `hr` on that day's lift in `history`; slots this week's runs with `reslotRuns` (see run plan v5); merges into a same-day manual entry instead of duplicating. Env: `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`; Strava app's callback domain must be the production host. Manual logging still works. Peloton can record heart rate and still not send it to Strava, so the run/Pilates form has Avg HR / Max HR / Calories boxes; `SEEDED_HR` / `applySeededHr` patch heart rate onto an already-imported session once. **Automatic heart rate (2026-12-01):** the owner records the same session in the Strava app (sport "Workout", monitor as a sensor); `importStrava` treats any HR-bearing activity overlapping (≥50% of the shorter, by start + elapsed time) a run/Pilates session without HR as a heart-rate source: its avg/max go onto that session (`hr.hrFrom`) and it is never logged itself. Unmatched ones wait in `strava.pendingHr` for 2 days (either upload may land first); sync looks back 6 h past the cursor for the same reason. Imported entries carry `startedAt` / `elapsedMin` for this. **Heart rate from the Oura (2026-12-01):** sessions from the last 7 days with a real start/end and no HR (Strava runs/Pilates via `startedAt` + elapsed; lifts via the session's `startedAt` → `completedAt`, capped 3 h) are sent as windows to `/api/oura/sync?windows=start~end,...`, which reads Oura `/heartrate` samples once and returns avg/max/n per window. Only samples inside a window count (a 160 at another time never lands on a workout). ≥3 samples → `hr.source='oura'`; fewer → retried until the window is 48 h old (`state.ouraHrDone`). Never overwrites existing HR, while a strap recording arriving later via Strava DOES replace Oura-filled HR (`hrReplaceable`): strap first, ring as backup. Ring HR during lifting is noisy (grip). **Oura is the hub (2026-12-12, owner's call: it is worn all the time; Strava is only opened for outdoor runs):** `importOuraRuns` logs Oura runs and Pilates as soon as they are seen, with no wait for Strava; a Strava activity overlapping one (an outdoor run recorded there, or the Tread+ auto-posting its real distance) replaces it in place whenever it arrives, and one already logged from Strava is never duplicated. The notes below describe the mechanics; any "2 h / Strava-synced-since wait" in them no longer applies. **Oura run backup (2026-12-04):** `api/oura/sync.js` also returns `workouts` (Oura `/workout`, 14 days; `workouts_error` on a failed read). `importOuraRuns` logs a run/jog the ring caught when no run of ours overlaps it, only once it ended ≥2 h ago and Strava has synced since; `source:'oura'`, `distanceEstimated` (shown with ~, never used for pace, half prediction or VO₂max). A Strava run overlapping it later replaces it in place (keeps slot). **Pilates from Oura (2026-12-07):** the owner records Pilates only on the Oura (starts a Pilates workout in the Oura app), so `importOuraRuns` also logs Oura workouts whose activity/label matches pilates/barre/reformer as Pilates entries (`source:'oura'`, minutes + ring calories, slotted into this week's Pilates slots, same overlap check; no wait since 2026-12-12, the 2 h / Strava-synced-since wait is for runs only). A Strava/iFIT Pilates overlapping it later replaces it in place. `importOuraRuns` also re-runs after each Strava sync (on app open the Oura sync returns first, with a stale `strava.lastSyncAt`, and a session was missed). Settings → Sync Oura now reports how many Oura workouts were read and their activity names, or the read error.

## App structure (UI v4)

Tabs: **Today** (next sessions in the sequence + "Do instead" chips: the next open session of each discipline not on screen, e.g. Pilates today + done today + week meters) · **Plan** (this week's checklist in suggested order; tap → bottom sheet; skip-week) · **Progress** (Overview / Strength / Running / Pilates / Body segments, each with an insight card; Overview (`OverviewProgress`, default) is the whole picture by calendar week: cardio calories (Strava's measured number, else estimated by `cardioKcal`: run 0.72 kcal/lb/mi, Pilates 3.5 METs), hours and sessions per week stacked by discipline, ratings (consistency vs the 10 planned sessions, strength percentile, 12-mile time, heartbeats per easy mile), and every recent session in one list) · **Fuel** (diet) · **Coach**.
- Three disciplines, one colour each, via `DISC`: Strength orange, Run sky, Pilates violet. Every training surface uses it so the blocks never blur together.
- Keep screens calm: one primary action per card, details behind a "Details" toggle or a sheet. Don't add data dumps to Today.
- Run/Pilates logging is one shared `CardioLogForm` sheet owned by `App`.
- Strength percentiles: shown big and colour-coded by band (`PCT_BANDS`: Beginner/Novice/Intermediate/Advanced/Elite) with a `PercentileBar` marker, on the overall card (plus a 4-lift strip) and each lift card.
- **Fitness score (Today hero, `FitnessHero` / `fitnessSnapshot`, 2026-12-01):** one 0–100 number = mean of the pillars with data: Strength (overall percentile), Endurance (estimated VO₂max as a percentile vs approximate population means for men by age, SD 7), Consistency (planned sessions hit over the last 4 full calendar weeks, each discipline capped), Recovery (7-day Oura readiness). Arrows compare with the same calculation 28 days ago. VO₂max: Oura Cardio Capacity first (`api/oura/sync.js` → `oura.vo2_max`, newest in 90 days, used if ≤60 days old; needs Oura's walking test; `oura.cardio_age` = Oura cardiovascular age, shown in the note), else median over 8 weeks of ACSM running cost ÷ %VO₂max from average HR (Swain), only runs at 75–95% of max HR (a 72% easy run read ~70); **ring heart rate (`hr.source==='oura'`) is never used for VO₂max (2026-12-19: it reads low while running and gave VO₂max ~62 / fitness age 18); strap or watch heart rate only**, max HR = max(208 − 0.7·age, highest seen); without HR, the best run's cost ÷ 0.75 (rough; a race formula on easy runs read ~26 / fitness age 90). Fitness age = the age whose average VO₂max equals yours. Tap → Progress → Overview.
- **Weekly report (2026-12-06):** `lib/weekly-report.js` (plain script, no deps; `<script src="/lib/weekly-report.js">` in index.html sets `window.IronReport`, `api/state.js` imports it for the email) builds one report for a calendar week Mon–Sun in America/Los_Angeles: sessions vs 10, fitness score + change (from `state.fitnessLog`, one entry a day written by the app, because the server can't run the app's maths), per-lift weekly best est. 1RM over 12 weeks (top AMRAP sets, Epley) with status pr/up/flat/plateau/down, lb/month slope, next 25-lb milestone ETA "at this rate" (3+ weekly points only), tonnage, running (miles, easy pace, 12-mile time vs best; estimated-distance runs excluded), Pilates + streak, cardio calories, focus areas and wins. In the app: `WeeklyReportView` (Progress → Weekly report; Today card Sun 6pm–Tue; `?view=report`). Email: `api/state.js?action=weekly-email` (folded in: 12-function cap), Vercel crons Mon 04:00 + 05:00 UTC, sends only in the Sunday 21:00 Pacific hour, KV marker `iron-log:weekly-email:last-sent` stops a double send; Resend (`RESEND_API_KEY`, `WEEKLY_EMAIL_TO`, optional `WEEKLY_EMAIL_FROM`, optional `CRON_SECRET`). Settings → Weekly email → send now (`&test=1` + sync secret).
- **Running fitness percentile (2026-12-09):** `RunFitnessCard` at the top of Progress → Running, styled like the strength percentile (`PCT_BANDS`, `PercentileBar`): `runFitness` = `runVO2max` (running data only: HR method on runs at 75–95% max HR, else pace-only; Oura's number is shown for comparison but not used) as a percentile vs men of the owner's age (same approximate norms as the Endurance pillar), with VO₂max, fitness age, run count/method and 4-week change. `estimateVO2max` = Oura first, else `runVO2max`.
- `predictHalf` (Riegel, best 3+ mi run in 8 weeks) is no longer shown; it only sets the Tread paces. Pace trends use completed weeks only.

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
