import { Hono } from 'hono';
import { redis, reddit, context } from '@devvit/web/server';
import {
  type ApiError,
  type DailyResponse,
  type LeaderEntry,
  MAX_RUN_SECONDS,
  PICK_SLOTS,
  type PickResponse,
  type PickSlot,
  type RunStartResponse,
  SLOT_IDS,
  type ScoreResponse,
  type ShareCommentResponse,
  ZOMBIE_POINTS_MAX,
  dayNumberFor,
  maxSpawnedBy,
} from '../../shared/api';
import { buildBrag } from '../core/brag';
import { configForDay } from '../core/dailyConfig';
import { dateKeyFor, dayIndexNow } from '../core/day';
import {
  KEEP_SECONDS,
  lbKey,
  playedKey,
  picksKey,
  runKey,
  sharedKey,
} from '../core/keys';
import {
  rankFromAsc,
  readRunStats,
  recordRun,
  standingFor,
} from '../core/leaderboard';
import { commitPick, parseReservation, reserveSlot } from '../core/picks';

export const api = new Hono();

// Latency cushion when verifying run time vs wall-clock.
const RUN_SLACK_SECONDS = 8;
// Cap when no verifiable run-start exists (anti time-inflation).
const RUN_GRACE_SECONDS = 30;

/* -------------------------------- routes ------------------------------- */

api.get('/daily', async (c) => {
  const dayIndex = dayIndexNow();
  const dateKey = dateKeyFor(dayIndex);
  const key = lbKey(dateKey);

  const username = (await reddit.getCurrentUsername()) ?? null;
  const { config, pickedBy } = await configForDay(dayIndex);

  const [topRaw, total] = await Promise.all([
    redis.zRange(key, 0, 9, { by: 'rank', reverse: true }),
    redis.zCard(key),
  ]);
  const top: LeaderEntry[] = topRaw.map((e) => ({
    name: e.member,
    score: e.score,
  }));

  let yourScore: number | undefined;
  let yourRank: number | undefined;
  let yourKills: number | undefined;
  let yourTimeSec: number | undefined;
  if (username) {
    const standing = await standingFor(dateKey, username);
    if (standing) {
      yourScore = standing.score;
      yourRank = standing.rank;
      // Kills/time stored at submit so a returning player sees the full stat block.
      const stats = await readRunStats(dateKey, username);
      yourKills = stats.kills;
      yourTimeSec = stats.timeSec;
    }
  }

  const body: DailyResponse = {
    dayNumber: dayNumberFor(dayIndex),
    dateKey,
    config,
    pickedBy,
    username,
    alreadyPlayed: yourScore !== undefined,
    yourScore,
    yourRank,
    yourKills,
    yourTimeSec,
    total,
    top,
  };
  return c.json(body);
});

// Stamp a server-side clock when a ranked run begins, so the score submit can
// bound the claimed survival time by real elapsed wall-clock (anti time-inflation).
api.post('/run/start', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return c.json<RunStartResponse>({ ok: false }, 401);
  const key = runKey(dateKeyFor(dayIndexNow()), username);
  await redis.set(key, String(Date.now()));
  // a bit longer than the longest run
  await redis.expire(key, MAX_RUN_SECONDS + 600);
  return c.json<RunStartResponse>({ ok: true });
});

api.post('/score', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) {
    return c.json<ApiError>(
      { status: 'error', message: 'You must be logged in to submit a score.' },
      401
    );
  }

  const raw = (await c.req.json()) as Partial<{
    score: number;
    kills: number;
    timeSec: number;
  }>;

  const dayIndex = dayIndexNow();
  const dateKey = dateKeyFor(dayIndex);
  const key = lbKey(dateKey);

  // ---- Atomic one-submit-per-day gate. ----
  // hSetNX is atomic: of two concurrent submissions for the same user, exactly one
  // gets `1` (and records its score below); the other gets `0` and only reports
  // standing. This closes the old zScore-then-zAdd race, where two requests could
  // both pass the check and double-add / overwrite the kept score.
  const firstSubmit = await redis.hSetNX(playedKey(dateKey), username, '1');
  if (firstSubmit === 0) {
    // Self-heal a divergence: the gate is set but NO leaderboard score exists. That
    // means a prior submit stamped the gate then died before recording (or the two
    // keys were partially cleared). Without this, `/daily` reports alreadyPlayed=false
    // (it reads the leaderboard) yet every resubmit is rejected here -> the player is
    // soft-locked at "score 0, can't replay". If there's a real score, honor the
    // one-play rule as before; otherwise fall through and record this run. A concurrent
    // second write can't farm score: the run-start token is one-shot (consumed below),
    // so the later request is clamped to RUN_GRACE_SECONDS.
    const standing = await standingFor(dateKey, username);
    if (standing) {
      const body: ScoreResponse = {
        rank: standing.rank,
        total: standing.total,
        score: standing.score,
        alreadyPlayed: true,
        isTop: standing.rank === 1,
        canPick: false,
      };
      return c.json(body);
    }
  }
  await redis.expire(playedKey(dateKey), KEEP_SECONDS);

  const clampInt = (v: unknown, lo: number, hi: number): number =>
    Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));

  // Layer 2: bound the claimed survival time by REAL wall-clock.
  // Read the server-stamped run start; the run can't have lasted longer than
  // (now - start). No verifiable start -> only a small grace is allowed, so you
  // can't gain by skipping /run/start. The start is one-shot (deleted here).
  const startRaw = await redis.get(runKey(dateKey, username));
  await redis.del(runKey(dateKey, username));
  const wallCap = startRaw
    ? Math.floor((Date.now() - Number(startRaw)) / 1000) + RUN_SLACK_SECONDS
    : RUN_GRACE_SECONDS;

  // Layer 1: clamp to what's physically achievable in that time.
  const timeSec = clampInt(raw.timeSec, 0, Math.min(MAX_RUN_SECONDS, wallCap));
  // You can't have killed more zombies than could have spawned by then...
  const kills = clampInt(raw.kills, 0, maxSpawnedBy(timeSec));
  // ...and the score can't exceed (every kill worth the max) + the survival bonus.
  const score = clampInt(raw.score, 0, kills * ZOMBIE_POINTS_MAX + timeSec);

  await recordRun(dateKey, username, score, { kills, timeSec });

  const total = await redis.zCard(key);
  const rank = rankFromAsc(total, await redis.zRank(key, username));
  const isTop = rank === 1;

  // #1 winner gets to set one of tomorrow's modifiers. Reserve a slot for them NOW
  // (atomically) so the right is theirs for the pick window even if they're beaten
  // mid-selection, and two simultaneous winners never collide on the same slot.
  const assignedSlot = isTop
    ? await reserveSlot(dateKeyFor(dayIndex + 1), username)
    : undefined;

  const body: ScoreResponse = {
    rank,
    total,
    score,
    alreadyPlayed: false,
    isTop,
    canPick: assignedSlot !== undefined,
    assignedSlot,
  };
  return c.json(body);
});

api.post('/pick', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) {
    return c.json<PickResponse>(
      { ok: false, message: 'You must be logged in.' },
      401
    );
  }

  const raw = (await c.req.json()) as Partial<{
    slot: PickSlot;
    value: string;
  }>;
  const slot = raw.slot;
  const value = raw.value;
  if (
    !slot ||
    !PICK_SLOTS.includes(slot) ||
    !value ||
    !SLOT_IDS[slot].includes(value)
  ) {
    return c.json<PickResponse>({ ok: false, message: 'Invalid pick.' }, 400);
  }

  const tomorrowKey = dateKeyFor(dayIndexNow() + 1);

  // Authorize by RESERVATION (not by being the live #1): the winner reserved this
  // slot at score time and owns it for the window, even if they've since been
  // beaten. We never re-check the leaderboard here, so a fresh high score can't
  // strip a winner who's mid-selection.
  const stored = await redis.hGet(picksKey(tomorrowKey), slot);
  if (!stored) {
    return c.json<PickResponse>(
      { ok: false, message: 'That slot isn’t reserved for you.' },
      403
    );
  }
  const res = parseReservation(stored);
  if (!res) {
    return c.json<PickResponse>({ ok: false, message: 'Pick error.' }, 400);
  }
  if (res.by !== username) {
    return c.json<PickResponse>(
      { ok: false, message: 'That slot is reserved by the current winner.' },
      403
    );
  }
  if (res.value) {
    // Already chosen (by them earlier, or auto-filled by the sweep) -- treat as done.
    return c.json<PickResponse>({ ok: true });
  }

  await commitPick(tomorrowKey, slot, { by: username, at: res.at, value });
  return c.json<PickResponse>({ ok: true });
});

// Post the player's daily result as a comment on the post, AS THE USER. The brag
// is assembled from authoritative leaderboard data (not the client) so it can't be
// faked, and is capped at one per user per day -- both to avoid spam and to stay
// well under Reddit's comment-creation rate limits.
api.post('/share', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) {
    return c.json<ShareCommentResponse>(
      {
        ok: false,
        reason: 'not-logged-in',
        message: 'Log in to share your result.',
      },
      401
    );
  }
  const postId = context.postId;
  if (!postId) {
    return c.json<ShareCommentResponse>(
      { ok: false, reason: 'no-post', message: 'No post to comment on.' },
      400
    );
  }

  const dayIndex = dayIndexNow();
  const dateKey = dateKeyFor(dayIndex);

  // Authoritative standing -- only ranked runs have one. Practice has nothing
  // official to brag about (the client copies a shareable block for that instead).
  const standing = await standingFor(dateKey, username);
  if (!standing) {
    return c.json<ShareCommentResponse>(
      {
        ok: false,
        reason: 'no-score',
        message: "Play today's ranked run first.",
      },
      400
    );
  }

  const stats = await readRunStats(dateKey, username);

  // One brag per user per day.
  const shared = sharedKey(dateKey);
  if (await redis.hGet(shared, username)) {
    return c.json<ShareCommentResponse>({ ok: true, alreadyShared: true });
  }

  const { config } = await configForDay(dayIndex);
  const text = buildBrag({
    dayNumber: dayNumberFor(dayIndex),
    rank: standing.rank,
    total: standing.total,
    score: standing.score,
    kills: stats.kills ?? 0,
    timeSec: stats.timeSec ?? 0,
    config,
  });

  try {
    await reddit.submitComment({ id: postId, text, runAs: 'USER' });
  } catch (err) {
    // Two very different failures land here, and they used to be indistinguishable:
    //  1. Reddit's "you're doing that too much" throttle (transient -- retry works).
    //  2. Comment-as-user isn't actually enabled on the running app: the local
    //     `asUser`/`runAs:'USER'` config didn't reach this install (stale upload, or
    //     the new comment permission was never approved). This throws from
    //     getUserActionsPlugin()/assertUserScope -- it does NOT silently post as the
    //     app. If you ever see the comment land under the-daily-zomble instead, the
    //     LIVE build is older than this code: re-upload and approve the permission.
    // Surface them distinctly so a misconfig isn't mistaken for "Reddit is busy".
    console.error('submitComment (share) failed:', err);
    const msg = err instanceof Error ? err.message : String(err);
    const isPermission = /runAs|asUser|scope|permission|UserActions/i.test(msg);
    if (isPermission) {
      return c.json<ShareCommentResponse>(
        {
          ok: false,
          reason: 'error',
          message:
            'Sharing as you isn’t enabled on this install yet (re-upload / approve the comment permission).',
        },
        500
      );
    }
    // Don't mark as shared (so they can retry); the client falls back to copy.
    return c.json<ShareCommentResponse>(
      {
        ok: false,
        reason: 'rate-limited',
        message: 'Reddit is rate-limiting comments — try again shortly.',
      },
      429
    );
  }

  await redis.hSet(shared, { [username]: '1' });
  await redis.expire(shared, KEEP_SECONDS);
  return c.json<ShareCommentResponse>({ ok: true, alreadyShared: false });
});
