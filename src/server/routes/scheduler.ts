import { Hono } from 'hono';
import { redis } from '@devvit/web/server';
import { PICK_SLOTS, PICK_WINDOW_SECONDS } from '../../shared/api';
import { createPost } from '../core/post';
import { dateKeyFor, dayIndexNow, todayKey } from '../core/day';
import { DAILY_POSTS_KEY, KEEP_SECONDS, picksKey } from '../core/keys';
import { parseReservation, randomSlotValue } from '../core/picks';

export const scheduler = new Hono();

// Beyond the pick window, so an active client's own pick always wins the race.
const SWEEP_GRACE_MS = 5_000;

// Autopilot: create one fresh "Day N" post each day so the subreddit always has a
// current daily challenge in the feed. Idempotent -- the per-day flag is set only
// after a successful create, so a hourly cron self-retries if a create ever fails,
// and never double-posts the same day. (Manual "Create a new post" still works too.)
scheduler.post('/daily-post', async (c) => {
  const dateKey = todayKey();
  if (await redis.hGet(DAILY_POSTS_KEY, dateKey)) {
    return c.json({ ok: true, skipped: true });
  }
  try {
    await createPost();
  } catch {
    // flag NOT set -> the next hourly run retries
    return c.json({ ok: false }, 500);
  }
  await redis.hSet(DAILY_POSTS_KEY, { [dateKey]: '1' });
  return c.json({ ok: true });
});

// Backstop for the winner pick. A reservation is a pending `{ by, at }` entry with
// no value yet; if the client never commits a value within the window (e.g. it was
// closed/killed), we finalize the slot here with a random value so the winner STILL
// gets credit. Wired to a cron in devvit.json. Idempotent: it skips anything already
// chosen and anything still inside its window.
scheduler.post('/sweep-picks', async (c) => {
  const now = Date.now();
  const dayIndex = dayIndexNow();
  const cutoffMs = PICK_WINDOW_SECONDS * 1000 + SWEEP_GRACE_MS;

  // Reservations are made for "tomorrow"; sweep today + tomorrow to cover the
  // day-boundary case (a reservation made just before midnight).
  for (const day of [dayIndex, dayIndex + 1]) {
    const key = picksKey(dateKeyFor(day));
    const all = await redis.hGetAll(key);
    let touched = false;
    for (const slot of PICK_SLOTS) {
      const r = parseReservation(all[slot]);
      // absent, malformed, or already chosen
      if (!r?.by || r.value) continue;
      // still in window
      if (typeof r.at !== 'number' || now - r.at < cutoffMs) continue;
      const v = randomSlotValue(slot);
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
