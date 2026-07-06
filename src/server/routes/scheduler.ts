import { Hono } from 'hono';
import { redis } from '@devvit/web/server';
import {
  PICK_SLOTS,
  SLOT_IDS,
  PICK_WINDOW_SECONDS,
  dayIndexAt,
} from '../../shared/api';
import { createPost } from '../core/post';

export const scheduler = new Hono();

// Autopilot: create one fresh "Day N" post each day so the subreddit always has a
// current daily challenge in the feed. Idempotent -- the per-day flag is set only
// after a successful create, so a hourly cron self-retries if a create ever fails,
// and never double-posts the same day. (Manual "Create a new post" still works too.)
scheduler.post('/daily-post', async (c) => {
  const dateKey = dateKeyFor(dayIndexAt(Date.now()));
  if (await redis.hGet('daily-posts', dateKey)) {
    return c.json({ ok: true, skipped: true });
  }
  try {
    await createPost();
  } catch {
    // flag NOT set -> the next hourly run retries
    return c.json({ ok: false }, 500);
  }
  await redis.hSet('daily-posts', { [dateKey]: '1' });
  return c.json({ ok: true });
});

const DAY_MS = 86_400_000;
const dateKeyFor = (dayIndex: number): string =>
  new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);
const picksKey = (dateKey: string): string => `picks:${dateKey}`;
// matches the leaderboard/picks TTL in api.ts
const KEEP_SECONDS = 60 * 60 * 24 * 4;
// beyond the window, so an active client's pick wins
const SWEEP_GRACE_MS = 5_000;

// Backstop for the winner pick. A reservation is a pending `{ by, at }` entry with
// no value yet; if the client never commits a value within the window (e.g. it was
// closed/killed), we finalize the slot here with a random value so the winner STILL
// gets credit. Wired to a cron in devvit.json. Idempotent: it skips anything already
// chosen and anything still inside its window.
scheduler.post('/sweep-picks', async (c) => {
  const now = Date.now();
  const dayIndex = dayIndexAt(now);
  const cutoffMs = PICK_WINDOW_SECONDS * 1000 + SWEEP_GRACE_MS;

  // Reservations are made for "tomorrow"; sweep today + tomorrow to cover the
  // day-boundary case (a reservation made just before midnight).
  for (const day of [dayIndex, dayIndex + 1]) {
    const key = picksKey(dateKeyFor(day));
    const all = await redis.hGetAll(key);
    let touched = false;
    for (const slot of PICK_SLOTS) {
      const raw = all[slot];
      if (!raw) continue;
      let r: { by?: string; at?: number; value?: string };
      try {
        r = JSON.parse(raw) as { by?: string; at?: number; value?: string };
      } catch {
        continue;
      }
      // already chosen, or malformed
      if (r.value || !r.by) continue;
      // still in window
      if (typeof r.at !== 'number' || now - r.at < cutoffMs) continue;
      const values = SLOT_IDS[slot];
      const v = values[Math.floor(Math.random() * values.length)];
      if (!v) continue;
      await redis.hSet(key, {
        [slot]: JSON.stringify({ by: r.by, at: r.at, value: v }),
      });
      touched = true;
    }
    if (touched) await redis.expire(key, KEEP_SECONDS);
  }

  return c.json({ ok: true });
});
