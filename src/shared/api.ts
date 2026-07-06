/* ============================================================================
 *  SHARED CONTRACT (client <-> server)
 *  Modifier IDs live here so the server can seed the daily config and validate
 *  winner picks, while the client owns the gameplay stats (see client/modifiers).
 * ========================================================================== */

export type WeaponId = 'pistol' | 'railgun' | 'shotgun' | 'machinegun';
export type WeatherId = 'clear' | 'rain' | 'fog';
export type FireDirId = 'up' | 'down' | 'left' | 'right';
export type HealthId = '1' | '2' | '3' | '4' | '5';

export type DailyConfig = {
  weapon: WeaponId;
  weather: WeatherId;
  fireDir: FireDirId;
  health: HealthId;
};

export const DEFAULT_CONFIG: DailyConfig = {
  weapon: 'pistol',
  weather: 'clear',
  fireDir: 'up',
  health: '5',
};

export const WEAPON_IDS: WeaponId[] = [
  'pistol',
  'railgun',
  'shotgun',
  'machinegun',
];
export const WEATHER_IDS: WeatherId[] = ['clear', 'rain', 'fog'];
export const FIRE_DIR_IDS: FireDirId[] = ['up', 'down', 'left', 'right'];
export const HEALTH_IDS: HealthId[] = ['1', '2', '3', '4', '5'];

// The modifier slots a daily winner can claim for tomorrow (one each, first-come).
export type PickSlot = 'weapon' | 'weather' | 'fireDir' | 'health';
export const PICK_SLOTS: PickSlot[] = [
  'weapon',
  'weather',
  'fireDir',
  'health',
];
export const SLOT_IDS: Record<PickSlot, string[]> = {
  weapon: WEAPON_IDS,
  weather: WEATHER_IDS,
  fireDir: FIRE_DIR_IDS,
  health: HEALTH_IDS,
};

// When a player hits #1, the server reserves a modifier slot for them. They own it
// for this window even if beaten mid-selection; if they don't lock a value in time,
// the client auto-picks at PICK_AUTOPICK_SECONDS and a server sweep finalizes any
// lapsed reservation (so the winner always gets credit). KEEP IN SYNC client<->server.
export const PICK_WINDOW_SECONDS = 60;
export const PICK_AUTOPICK_SECONDS = 50;

// Daily rollover time. The "day" flips at LOCAL MIDNIGHT PACIFIC, which is currently
// PDT (UTC-7). Applied on the server EVERYWHERE the day is computed (leaderboard,
// config, cron, post title) via dayIndexAt(), so they all agree. Fixed offset -- it
// will be ~1h off after DST ends (Nov), which is fine for now.
export const DAY_MS = 86_400_000;
// UTC-7 (midnight Pacific / PDT)
export const DAY_RESET_OFFSET_MS = 7 * 60 * 60 * 1000;
export const dayIndexAt = (ms: number): number =>
  Math.floor((ms - DAY_RESET_OFFSET_MS) / DAY_MS);

// "Day 1" baseline: the dayIndex of launch day, anchored to LOCAL MIDNIGHT PACIFIC
// (07:00 UTC) -- the same boundary dayIndexAt uses -- so the day NUMBER is exact.
// Launch = 2026-07-01 Pacific -> Day 1. Bump this date if the real launch differs.
// Single source of truth: both the API (leaderboard/config) and the daily post title
// derive the day number from here, so they can never drift apart.
export const LAUNCH_DAY = dayIndexAt(Date.UTC(2026, 6, 1, 7));
// Human-facing day number for a dayIndex (Day 1 = launch day).
export const dayNumberFor = (dayIndex: number): number =>
  dayIndex - LAUNCH_DAY + 1;

/* ----------------------------- API responses --------------------------- */

export type LeaderEntry = { name: string; score: number };

export type DailyResponse = {
  dayNumber: number;
  dateKey: string;
  config: DailyConfig;
  // which slots were winner-chosen (reveal/credit)
  pickedBy: Partial<Record<PickSlot, string>>;
  username: string | null;
  alreadyPlayed: boolean;
  yourScore?: number;
  yourRank?: number;
  // stored alongside the score so a returning player sees full stats
  yourKills?: number;
  yourTimeSec?: number;
  total: number;
  top: LeaderEntry[];
};

export type ScoreRequest = { score: number; kills: number; timeSec: number };

/* ----------------------- anti-cheat plausibility ----------------------- */

// Zombie spawn ramp (shared so the server can bound a plausible score). KEEP IN
// SYNC with how the client spawns -- both import these.
export const SPAWN_RATE_START = 1;
export const SPAWN_RATE_MAX = 6;
export const SPAWN_RAMP_EVERY = 26;
export const ZOMBIE_POINTS_MAX = 20;
export const MAX_RUN_SECONDS = 3600;

// Max zombies that could have spawned by `timeSec` -- you can't kill more than
// this, so it bounds the highest score achievable in that time.
export function maxSpawnedBy(timeSec: number): number {
  let spawned = 0;
  let remaining = Math.max(0, Math.floor(timeSec));
  let step = 0;
  while (remaining > 0) {
    const rate = Math.min(SPAWN_RATE_MAX, SPAWN_RATE_START + step);
    const dur = Math.min(SPAWN_RAMP_EVERY, remaining);
    spawned += rate * dur;
    remaining -= dur;
    step += 1;
  }
  return spawned;
}

// The highest score that is physically achievable by `timeSec`: kill every
// possible zombie as a big one (max points) + the 1-point-per-second survival bonus.
export function maxPlausibleScore(timeSec: number): number {
  const t = Math.min(MAX_RUN_SECONDS, Math.max(0, Math.floor(timeSec)));
  return maxSpawnedBy(t) * ZOMBIE_POINTS_MAX + t;
}

export type ScoreResponse = {
  rank: number;
  total: number;
  score: number;
  alreadyPlayed: boolean;
  isTop: boolean;
  canPick: boolean;
  assignedSlot?: PickSlot;
};

export type PickRequest = { slot: PickSlot; value: string };
export type PickResponse = { ok: boolean; message?: string };

export type RunStartResponse = { ok: boolean };

// "Brag in the comments": the server posts a comment on the post AS THE USER,
// built from authoritative server-side standing (never client-supplied, so the
// public comment can't be faked). No request body -- the server looks up today's
// result. One brag per user per day.
export type ShareCommentResponse =
  | { ok: true; alreadyShared: boolean }
  | {
      ok: false;
      reason:
        | 'not-logged-in'
        | 'no-post'
        | 'no-score'
        | 'rate-limited'
        | 'error';
      message: string;
    };

export type ApiError = { status: 'error'; message: string };
