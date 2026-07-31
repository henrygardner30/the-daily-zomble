import { reddit, redis } from '@devvit/web/server';
import { dayNumberNow, todayKey } from './day';
import { DAILY_POSTS_KEY } from './keys';

export const createPost = async () => {
  // Day 1 = launch day; the baseline lives in shared/api.ts so the post title and
  // the API's day number can never drift apart.
  const post = await reddit.submitCustomPost({
    title: `The Daily Zomble: Day ${dayNumberNow()}`,
  });
  // Mark today as posted so the hourly daily-post cron won't add a duplicate --
  // regardless of whether this create came from the cron or a manual menu action.
  // Non-fatal: the cron sets this flag too, so a transient redis miss self-heals.
  try {
    await redis.hSet(DAILY_POSTS_KEY, { [todayKey()]: '1' });
  } catch {
    /* ignore -- the daily-post cron also stamps this flag */
  }
  return post;
};
