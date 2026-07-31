import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';

export const triggers = new Hono();

// NOTE: we intentionally do NOT auto-create a post on install. Devvit re-installs
// the app on every `devvit playtest` restart, so auto-posting here spammed posts
// and tripped Reddit's "too many posts" limit. Create posts from the subreddit
// menu ("Create a new post") when you actually want one.
triggers.post('/on-app-install', (c) => {
  return c.json<TriggerResponse>(
    { status: 'success', message: 'App installed' },
    200
  );
});
