/* ============================================================================
 *  DAY MATH
 *  The "day" flips at local midnight Pacific; the boundary itself lives in
 *  shared/api.ts (dayIndexAt) so the client agrees. `dateKeyFor` used to be
 *  copy-pasted into api.ts, scheduler.ts AND core/post.ts -- three chances for
 *  the leaderboard, the cron and the post title to drift apart.
 * ========================================================================== */

import { DAY_MS, dayIndexAt, dayNumberFor } from '../../shared/api';

// The current day's index (see shared/api.ts for the rollover boundary).
export const dayIndexNow = (): number => dayIndexAt(Date.now());

// 'YYYY-MM-DD' for a day index -- the suffix on every per-day redis key.
export const dateKeyFor = (dayIndex: number): string =>
  new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);

// Today's key, the common case.
export const todayKey = (): string => dateKeyFor(dayIndexNow());

// Human-facing day number for today (Day 1 = launch day).
export const dayNumberNow = (): number => dayNumberFor(dayIndexNow());
