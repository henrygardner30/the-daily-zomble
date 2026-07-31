/* ============================================================================
 *  REDIS KEY SCHEMA
 *  Every per-day key in one place. Keys were previously spelled out inline in
 *  api.ts and re-spelled in scheduler.ts, so a rename could silently orphan
 *  half the data.
 * ========================================================================== */

// Keep leaderboards / picks / stats ~4 days, then let them expire.
export const KEEP_SECONDS = 60 * 60 * 24 * 4;

// Sorted set: username -> score, the day's leaderboard.
export const lbKey = (dateKey: string): string => `lb:${dateKey}`;
// Hash: username -> {kills, timeSec} for the day's run.
export const statsKey = (dateKey: string): string => `stats:${dateKey}`;
// Hash: slot -> {by, at, value?} reservations for that day's modifiers.
export const picksKey = (dateKey: string): string => `picks:${dateKey}`;
// String: the server-stamped start time of a user's ranked run (anti-cheat).
export const runKey = (dateKey: string, user: string): string =>
  `run:${dateKey}:${user}`;
// Hash: users who already bragged in the comments today.
export const sharedKey = (dateKey: string): string => `shared:${dateKey}`;
// Hash: the atomic one-submit-per-day gate.
export const playedKey = (dateKey: string): string => `played:${dateKey}`;
// Hash: dateKey -> '1' once that day's post exists (cron idempotency).
export const DAILY_POSTS_KEY = 'daily-posts';
