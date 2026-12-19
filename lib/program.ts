// ============================================================
// PROGRAM CONFIGURATION
// Edit accessories, day templates, and progression here.
// ============================================================

export const round5 = (n: number) => Math.round(n / 5) * 5;

// ---- 5/3/1 Week Schemes (main lifts) ----
export const WEEK_SCHEMES: Record<number, { label: string; sets: { pct: number; reps: number; isAmrap: boolean; minReps?: number }[] }> = {
  1: {
    label: "5s WEEK",
    sets: [
      { pct: 0.65, reps: 5, isAmrap: false },
      { pct: 0.75, reps: 5, isAmrap: false },
      { pct: 0.85, reps: 5, isAmrap: true, minReps: 5 },
    ],
  },
  2: {
    label: "3s WEEK",
    sets: [
      { pct: 0.70, reps: 3, isAmrap: false },
      { pct: 0.80, reps: 3, isAmrap: false },
      { pct: 0.90, reps: 3, isAmrap: true, minReps: 3 },
    ],
  },
  3: {
    label: "PR WEEK",
    sets: [
      { pct: 0.75, reps: 5, isAmrap: false },
      { pct: 0.85, reps: 3, isAmrap: false },
      { pct: 0.95, reps: 1, isAmrap: true, minReps: 1 },
    ],
  },
  4: {
    label: "DELOAD",
    sets: [
      { pct: 0.40, reps: 5, isAmrap: false },
      { pct: 0.50, reps: 5, isAmrap: false },
      { pct: 0.60, reps: 5, isAmrap: false },
    ],
  },
};

// ---- Accessory exercise library ----
// To add/remove exercises, edit this dict and the DAY_TEMPLATES below.
export type AccessoryDef = {
  name: string;
  sets: number;
  repsLow: number;
  repsHigh: number;
  inc: number;
  startWeight: number;
  isTimed?: boolean;
  isBodyweight?: boolean;
  unit?: string; // weight-field unit shown on timed movements, e.g. 'lb' for the Tread+ sled
  minWeight?: number; // stored weights below this are from an older unit and reset to startWeight
  equipment?: string; // optional note: "tonal", "barbell", "dumbbell"
  retired?: boolean; // no longer in any day template; kept for history
};

// ---- Accessories + day templates (mirrored from index.html) ----
export const ACCESSORIES: Record<string, AccessoryDef> = {
  // Bench day
  'incline-db':       { name: 'Incline Dumbbell Press', sets: 3, repsLow: 8,  repsHigh: 10, inc: 5,  startWeight: 50 },
  'tonal-row-1arm':   { name: 'Single-Arm Row (Tonal)', sets: 3, repsLow: 10, repsHigh: 12, inc: 5,  startWeight: 40 },
  'tricep-ext-tonal': { name: 'Tricep Extension (Tonal)', sets: 3, repsLow: 10, repsHigh: 12, inc: 5,  startWeight: 50 },
  // Squat day — knee-friendly glute + depth work (no split squats: knee history)
  'hip-thrust':       { name: 'Barbell Hip Thrust',     sets: 3, repsLow: 8,  repsHigh: 12, inc: 10, startWeight: 135 },
  'goblet-squat':     { name: 'Goblet Squat (3s pause)', sets: 3, repsLow: 8, repsHigh: 10, inc: 5,  startWeight: 50 },
  'sl-calf-raise':    { name: 'Single-Leg DB Calf Raise', sets: 3, repsLow: 12, repsHigh: 15, inc: 5, startWeight: 35 },
  // Deadlift day
  'romanian-dl':      { name: 'Romanian Deadlift',      sets: 3, repsLow: 8,  repsHigh: 10, inc: 10, startWeight: 135 },
  'pull-ups':         { name: 'Pull-Ups',               sets: 4, repsLow: 5,  repsHigh: 10, inc: 0,  startWeight: 0, isBodyweight: true },
  'pallof-tonal':     { name: 'Pallof Press (Tonal, per side)', sets: 3, repsLow: 10, repsHigh: 12, inc: 5, startWeight: 30 },
  // Tread+ sled mode: concentric-only quad work, knee-friendly. Seconds per push at the sled weight (30-300 lb).
  'sled-push':        { name: 'Sled Push (Tread+ sled mode)', sets: 3, repsLow: 20, repsHigh: 30, inc: 10, startWeight: 90, minWeight: 30, isTimed: true, unit: 'lb' },
  // Press day
  'barbell-rows':     { name: 'Barbell Rows',           sets: 3, repsLow: 8,  repsHigh: 10, inc: 5,  startWeight: 135 },
  'face-pulls':       { name: 'Face Pulls (Tonal)',     sets: 3, repsLow: 12, repsHigh: 15, inc: 5,  startWeight: 40 },
  'lateral-raise-tonal': { name: 'Lateral Raise (Tonal)', sets: 3, repsLow: 12, repsHigh: 15, inc: 5, startWeight: 15 },
  // Retired from the v3 program. Kept so old history renders and the
  // progress charts keep their names.
  'close-grip':       { name: 'Close-Grip Bench Press', sets: 3, repsLow: 6,  repsHigh: 8,  inc: 5,  startWeight: 135, retired: true },
  'decline-fly-tonal':{ name: 'Decline Chest Fly (Tonal)', sets: 3, repsLow: 8,  repsHigh: 10, inc: 5,  startWeight: 40, retired: true },
  'lat-pulldown':     { name: 'Lat Pulldown',           sets: 3, repsLow: 8,  repsHigh: 10, inc: 5,  startWeight: 120, retired: true },
  'plank':            { name: 'Plank',                  sets: 3, repsLow: 30, repsHigh: 60, inc: 0,  startWeight: 0, isTimed: true, retired: true },
  'leg-press':        { name: 'Leg Press',              sets: 3, repsLow: 10, repsHigh: 12, inc: 10, startWeight: 200, retired: true },
  'leg-curls':        { name: 'Lying Leg Curls',        sets: 3, repsLow: 10, repsHigh: 12, inc: 5,  startWeight: 80, retired: true },
  'calf-raises':      { name: 'Standing Calf Raises',   sets: 3, repsLow: 12, repsHigh: 15, inc: 10, startWeight: 100, retired: true },
  'leg-raises':       { name: 'Hanging Leg Raises',     sets: 3, repsLow: 10, repsHigh: 15, inc: 0,  startWeight: 0, isBodyweight: true },
  'lat-pulldown-back':{ name: 'Lat Pulldown (Tonal)',   sets: 3, repsLow: 10, repsHigh: 12, inc: 5,  startWeight: 120 },
  'bicep-curls':      { name: 'Dumbbell Bicep Curls',   sets: 3, repsLow: 10, repsHigh: 12, inc: 5,  startWeight: 25 },
};

// supplementary.type:
//   'fsl' — First Set Last: N x reps at the week's first-set % of the
//           day's own TM. Skipped on deload week.
//   'bbb' (default) — fixed-% volume block on another lift's TM.
//
// Session budget is SETS, not exercises: ~20 working sets fits 60 min when
// accessories run as pairs (A1/A2, B1/B2 — see SessionView). Keep each
// day at or under SET_BUDGET; estimateMinutes() shows the time on screen.
export const SET_BUDGET = 22;
export type DayTemplate = {
  id: string;
  name: string;
  mainLift: "bench" | "squat" | "deadlift" | "press";
  mainName: string;
  isVolume: boolean;
  supplementary?: { type?: "fsl" | "bbb"; lift: "bench" | "squat" | "deadlift" | "press"; name: string; pct?: number; deloadPct?: number; sets: number; deloadSets?: number; reps: number; deloadReps?: number };
  accessories: string[];
};

export const DAY_TEMPLATES: Record<string, DayTemplate> = {
  chest: {
    id: 'chest', name: 'Bench Day', mainLift: 'bench', mainName: 'Bench Press', isVolume: false,
    supplementary: { type: 'fsl', lift: 'bench', name: 'Bench Press (FSL 5×5)', sets: 5, reps: 5 },
    accessories: ['incline-db', 'tonal-row-1arm', 'tricep-ext-tonal', 'face-pulls'],
  },
  legs: {
    id: 'legs', name: 'Squat Day', mainLift: 'squat', mainName: 'Back Squat', isVolume: false,
    supplementary: { type: 'fsl', lift: 'squat', name: 'Back Squat (FSL 5×5)', sets: 5, reps: 5 },
    accessories: ['hip-thrust', 'goblet-squat', 'sl-calf-raise', 'leg-raises'],
  },
  back: {
    id: 'back', name: 'Deadlift Day', mainLift: 'deadlift', mainName: 'Hex Bar Deadlift', isVolume: false,
    supplementary: { type: 'fsl', lift: 'deadlift', name: 'Hex Bar Deadlift (FSL 3×5)', sets: 3, reps: 5 },
    accessories: ['romanian-dl', 'pull-ups', 'pallof-tonal', 'bicep-curls', 'sled-push'],
  },
  // Press day: press FSL like every other day (2026-12-06: the goal is overall
      // strength, not bench first, so the old Bench BBB 5×10 block went).
  fullbody: {
    id: 'fullbody', name: 'Press Day', mainLift: 'press', mainName: 'Military Press', isVolume: false,
    supplementary: { type: 'fsl', lift: 'press', name: 'Military Press (FSL 5×5)', sets: 5, reps: 5 },
    accessories: ['barbell-rows', 'lat-pulldown-back', 'lateral-raise-tonal'],
  },
};
export const supSetCount = (sup: DayTemplate["supplementary"], week: number) => !sup ? 0 : week === 4 ? (sup.type === 'fsl' ? 0 : (sup.deloadSets ?? sup.sets)) : sup.sets;
export const accSetCount = (tpl: DayTemplate) => tpl.accessories.reduce((a, id) => a + (ACCESSORIES[id] ? ACCESSORIES[id].sets : 0), 0);
export const daySetCount = (tpl: DayTemplate, week: number) => 3 + supSetCount(tpl.supplementary, week) + accSetCount(tpl);
// ~15 min warm-up + 3 main sets, volume sets 2.5-3 min, paired accessory sets ~2 min.
export const estimateMinutes = (tpl: DayTemplate, week: number) => {
  const sup = tpl.supplementary;
  const supMin = supSetCount(sup, week) * (sup && sup.type === 'bbb' ? 3 : 2.5);
  return Math.round((15 + supMin + accSetCount(tpl) * 2) / 5) * 5;
};
export const DAY_ORDER = ["chest", "legs", "back", "fullbody"] as const;

// ============================================================
// STATE TYPES
// ============================================================
export type MainSet = {
  id: string;
  weight: number;
  targetReps: number;
  isAmrap: boolean;
  minReps?: number;
  completed: boolean;
  actualReps: number | null;
};

export type AccessorySetData = {
  id: string;
  reps: number | null;
  completed: boolean;
};

export type Accessory = {
  id: string;
  name: string;
  sets: number;
  repsLow: number;
  repsHigh: number;
  inc: number;
  isTimed?: boolean;
  isBodyweight?: boolean;
  unit?: string;
  weight: number;
  lastWeight: number;
  progressionHint: string | null;
  setData: AccessorySetData[];
};

export type Session = {
  dayId: string;
  name: string;
  cycle: number;
  week: number;
  weekLabel: string;
  mainLift: string;
  mainName: string;
  isVolume: boolean;
  mainSets: MainSet[];
  accessories: Accessory[];
  completedAt?: string;
};

export type AccessoryLog = Record<string, { weight: number; hitTopOnAllSets: boolean; lastReps?: number[] }>;

export type AppState = {
  trainingMaxes: { bench: number; squat: number; deadlift: number; press: number };
  cycle: number;
  week: number;
  completedThisWeek: Record<string, boolean>;
  accessoryLog: AccessoryLog;
  history: Session[];
  activeSession: Session | null;
  shareToken?: string | null;
  // Training weeks are checklists, not calendar weeks: the week rolls when the
  // 4th lift is done or the owner skips ahead. Cardio entries carry `tw`.
  weekStartedAt?: string | null;
  skippedWeeks?: { at: string; cycle: number; week: number; missed: string[] }[];
  // Run plan v5 (2026-12-17): 4 runs (long, hills, speed, easy) + Pilates. The plan (slots, prescriptions,
  // auto-slotting, tread switch) lives in index.html (CARDIO_SLOTS, prescribeCardio, reslotRuns, treadSwap).
  cardioLog?: CardioEntry[];
  // Peloton direct sync (index.html applyPelotonHr; login lives in Vercel env, tokens in KV).
  peloton?: { connected?: boolean; backfilled?: boolean; lastSyncAt?: number } | null;
  // "Switch to tread this week" on the long / hill run; `tw` = the training week it applies to.
  treadSwap?: { tw: string; slots: string[] } | null;
  // Strava import (index.html importStrava). Tokens live server-side in KV
  // (api/strava.js), never here.
  strava?: {
    connected?: boolean;
    after?: number; // unix seconds: newest activity start already fetched
    importedIds?: number[];
    pendingStrength?: { date: string; start: string; hr: HeartRate | null; name: string }[];
    lastSyncAt?: number;
  };
};

export type HeartRate = { avg: number | null; max: number | null; calories: number | null; stravaId: number };

export type CardioEntry = {
  id: string;
  date: string; // YYYY-MM-DD local
  type: "run" | "pilates";
  slot: string | null;
  kind?: "easy" | "quality" | "long";
  focus?: string | null;
  distanceMi: number | null;
  durationMin: number;
  where: "tread" | "road" | null;
  rpe: number | null;
  className: string | null;
  notes: string;
  loggedAt: string;
  tw?: string; // weekStartedAt of the training week it was logged in
  source: "manual" | "strava";
  stravaId?: number;
  hr?: HeartRate | null;
};

export const defaultState: AppState = {
  // Calibrated 2026-05: bench 1RM 225, squat 155x5 (~181 e1RM), DL 165x10 hex (~220 e1RM),
  // press 95x8 (~120 e1RM -> TM 105 at 90% of 1RM).
  trainingMaxes: { bench: 200, squat: 165, deadlift: 200, press: 105 },
  cycle: 1,
  week: 1,
  completedThisWeek: { chest: false, fullbody: false, legs: false, back: false },
  accessoryLog: {},
  history: [],
  activeSession: null,
  cardioLog: [],
};

// ============================================================
// SESSION BUILDING
// ============================================================
export const buildMainSets = (tm: number, week: number, isVolume: boolean): MainSet[] => {
  if (isVolume) {
    // BBB supplementary: 5x10 at 60% TM; deload week drops to 3x5 at 50%.
    // NOTE: index.html (authoritative) auto-progresses BBB 60/65/70% by cycle
    // ((cycle - 4) % 3) via buildSupplementary; this legacy path stays at 60%.
    const isDeload = week === 4;
    const pct = isDeload ? 0.50 : 0.60;
    const count = isDeload ? 3 : 5;
    const reps = isDeload ? 5 : 10;
    const w = round5(tm * pct);
    return Array.from({ length: count }, (_, i) => ({
      id: `main-${i}`, weight: w, targetReps: reps, isAmrap: false, completed: false, actualReps: null,
    }));
  }
  return WEEK_SCHEMES[week].sets.map((s, i) => ({
    id: `main-${i}`,
    weight: round5(tm * s.pct),
    targetReps: s.reps,
    isAmrap: s.isAmrap,
    minReps: s.minReps,
    completed: false,
    actualReps: null,
  }));
};

export const buildAccessory = (id: string, log: AccessoryLog): Accessory => {
  const def = ACCESSORIES[id];
  const last = log[id] || { weight: def.startWeight, hitTopOnAllSets: false };
  const suggested = last.hitTopOnAllSets ? last.weight + def.inc : last.weight;
  return {
    id,
    name: def.name,
    sets: def.sets,
    repsLow: def.repsLow,
    repsHigh: def.repsHigh,
    inc: def.inc,
    isTimed: def.isTimed,
    unit: def.unit,
    isBodyweight: def.isBodyweight,
    weight: suggested,
    lastWeight: last.weight,
    progressionHint: last.hitTopOnAllSets ? `+${def.inc} ${def.unit || 'lb'} from last time` : null,
    setData: Array.from({ length: def.sets }, (_, i) => ({ id: `${id}-${i}`, reps: null, completed: false })),
  };
};

export const buildSession = (dayId: string, state: AppState): Session => {
  const tpl = DAY_TEMPLATES[dayId];
  const tm = state.trainingMaxes[tpl.mainLift];
  return {
    dayId,
    name: tpl.name,
    cycle: state.cycle,
    week: state.week,
    weekLabel: WEEK_SCHEMES[state.week].label,
    mainLift: tpl.mainLift,
    mainName: tpl.mainName,
    isVolume: tpl.isVolume,
    mainSets: buildMainSets(tm, state.week, tpl.isVolume),
    accessories: tpl.accessories.map((id) => buildAccessory(id, state.accessoryLog)),
  };
};

// ============================================================
// PROGRESSION
// ============================================================
export const finishSession = (state: AppState, completed: Session): AppState => {
  const newLog: AccessoryLog = { ...state.accessoryLog };
  completed.accessories.forEach((acc) => {
    const def = ACCESSORIES[acc.id];
    const reps = acc.setData.map((s) => s.reps).filter((r): r is number => r != null);
    const hitTop = reps.length === acc.sets && reps.every((r) => r >= def.repsHigh);
    newLog[acc.id] = { weight: acc.weight, hitTopOnAllSets: hitTop, lastReps: reps };
  });

  const done = { ...state.completedThisWeek, [completed.dayId]: true };
  let { cycle, week, trainingMaxes } = state;
  let newDone = done;

  const completedEntry = { ...completed, completedAt: new Date().toISOString() };
  const allEntries = [completedEntry, ...(state.history || [])];

  if (Object.values(done).every((v) => v)) {
    newDone = { chest: false, fullbody: false, legs: false, back: false };
    if (week === 4) {
      week = 1;
      cycle += 1;
      // Conditional per-lift TM progression, judged on this cycle's PR-week
      // (week 3) AMRAP: hit the min reps -> bump (+5 upper, +10 lower);
      // failed the single -> reset to 90% of the cycle's best e1RM;
      // no PR session -> hold. Mirrors index.html (authoritative).
      const endedCycle = state.cycle;
      const nextTMs = { ...trainingMaxes };
      (["bench", "press", "squat", "deadlift"] as const).forEach((lift) => {
        const from = trainingMaxes[lift] || defaultState.trainingMaxes[lift];
        const bump = lift === "bench" || lift === "press" ? 5 : 10;
        const cycleSessions = allEntries.filter((h) => h.mainLift === lift && !h.isVolume && h.cycle === endedCycle);
        const prSession = cycleSessions.find((h) => h.week === 3);
        const prAmrap = prSession && (prSession.mainSets || []).find((s) => s.isAmrap && s.actualReps != null);
        if (!prAmrap) return; // hold
        if ((prAmrap.actualReps as number) >= (prAmrap.minReps || 1)) {
          nextTMs[lift] = from + bump;
        } else {
          let best = 0;
          cycleSessions.forEach((h) => (h.mainSets || []).forEach((s) => {
            if (s.isAmrap && s.actualReps && s.actualReps > 0 && s.weight) {
              const e = Math.round(s.weight * (1 + s.actualReps / 30));
              if (e > best) best = e;
            }
          }));
          nextTMs[lift] = round5((best || from) * 0.9);
        }
      });
      trainingMaxes = nextTMs;
    } else {
      week += 1;
    }
  }

  const newHistory = allEntries.slice(0, 200);

  return {
    ...state,
    cycle,
    week,
    trainingMaxes,
    accessoryLog: newLog,
    completedThisWeek: newDone,
    history: newHistory,
    activeSession: null,
  };
};

export const estimate1RM = (w: number | null | undefined, r: number | null | undefined) =>
  !w || !r ? null : Math.round(w * (1 + r / 30));

export const getBestE1RM = (history: Session[], lift: string): number | null => {
  if (!history) return null;
  let best = 0;
  history.forEach((s) => {
    if (s.mainLift !== lift || s.isVolume) return;
    s.mainSets?.forEach((set) => {
      if (set.isAmrap && set.actualReps && set.weight) {
        const e = estimate1RM(set.weight, set.actualReps);
        if (e && e > best) best = e;
      }
    });
  });
  return best || null;
};