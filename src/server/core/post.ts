import { reddit, redis } from '@devvit/web/server';
import { DAY_MS, dayIndexAt, dayNumberFor } from '../../shared/api';

const dateKeyFor = (dayIndex: number): string =>
  new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);

// Today's day number (Day 1 = launch day), so each daily post reads "Day N".
// Baseline lives in shared/api.ts so the post title and the API day number agree.
const dayNumber = (): number => dayNumberFor(dayIndexAt(Date.now()));

export const createPost = async () => {
  const post = await reddit.submitCustomPost({
    title: `The Daily Zomble: Day ${dayNumber()}`,
  });
  // Mark today as posted so the hourly daily-post cron won't add a duplicate --
  // regardless of whether this create came from the cron or a manual menu action.
  // Non-fatal: the cron sets this flag too, so a transient redis miss self-heals.
  try {
    await redis.hSet('daily-posts', {
      [dateKeyFor(dayIndexAt(Date.now()))]: '1',
    });
  } catch {
    /* ignore -- the daily-post cron also stamps this flag */
  }
  return post;
};
