import { Hono } from 'hono';
import { redis, reddit, context } from '@devvit/web/server';
import {
  DEFAULT_CONFIG,
  type DailyConfig,
  type DailyResponse,
  type LeaderEntry,
  type PickResponse,
  type PickSlot,
  PICK_SLOTS,
  SLOT_IDS,
  type ScoreResponse,
  type ShareCommentResponse,
  WEAPON_IDS,
  WEATHER_IDS,
  FIRE_DIR_IDS,
  HEALTH_IDS,
  type ApiError,
  type RunStartResponse,
  MAX_RUN_SECONDS,
  ZOMBIE_POINTS_MAX,
  maxSpawnedBy,
  dayIndexAt,
  dayNumberFor,
} from '../../shared/api';

export const api = new Hono();

/* ----------------------------- date helpers ---------------------------- */

const DAY_MS = 86_400_000;
// keep leaderboards/picks ~4 days
const KEEP_SECONDS = 60 * 60 * 24 * 4;
// latency cushion when verifying run time vs wall-clock
const RUN_SLACK_SECONDS = 8;
// cap when no verifiable run-start exists (anti time-inflation)
const RUN_GRACE_SECONDS = 30;

const dayIndexNow = (): number => dayIndexAt(Date.now());
const dateKeyFor = (dayIndex: number): string =>
  new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);
const lbKey = (dateKey: string): string => `lb:${dateKey}`;
// per-user kills/time for the run
const statsKey = (dateKey: string): string => `stats:${dateKey}`;
const picksKey = (dateKey: string): string => `picks:${dateKey}`;
const runKey = (dateKey: string, user: string): string =>
  `run:${dateKey}:${user}`;
// users who already bragged today
const sharedKey = (dateKey: string): string => `shared:${dateKey}`;
// atomic one-submit-per-day gate
const playedKey = (dateKey: string): string => `played:${dateKey}`;

/* ------------------------- seeded daily config ------------------------- */

// Deterministic PRNG so every player gets the SAME config for a given day.
const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const seededConfig = (dayIndex: number): DailyConfig => {
  const rng = mulberry32(dayIndex + 1);
  const pick = <T>(list: T[], fallback: T): T =>
    list[Math.floor(rng() * list.length)] ?? fallback;
  return {
    weapon: pick(WEAPON_IDS, DEFAULT_CONFIG.weapon),
    weather: pick(WEATHER_IDS, DEFAULT_CONFIG.weather),
    fireDir: pick(FIRE_DIR_IDS, DEFAULT_CONFIG.fireDir),
    health: pick(HEALTH_IDS, DEFAULT_CONFIG.health),
  };
};

// Today's final config = the seeded config, with any slots that yesterday's
// winners claimed overridden by their picks.
const configForDay = async (
  dayIndex: number
): Promise<{
  config: DailyConfig;
  pickedBy: Partial<Record<PickSlot, string>>;
}> => {
  const config = seededConfig(dayIndex);
  const pickedBy: Partial<Record<PickSlot, string>> = {};
  const raw = await redis.hGetAll(picksKey(dateKeyFor(dayIndex)));
  for (const slot of PICK_SLOTS) {
    const stored = raw[slot];
    if (!stored) continue;
    try {
      const parsed = JSON.parse(stored) as { value?: string; by?: string };
      if (parsed.value && SLOT_IDS[slot].includes(parsed.value)) {
        // validated against SLOT_IDS above
        config[slot] = parsed.value as never;
        if (parsed.by) pickedBy[slot] = parsed.by;
      }
    } catch {
      // ignore malformed pick entries
    }
  }
  return { config, pickedBy };
};

// Leaderboard rank is 1-based, 1 = highest score. zRank is ascending (0 = lowest).
const rankFromAsc = (total: number, asc: number | undefined): number =>
  asc === undefined ? total : total - asc;

/* --------------------------- winner slot reservation ------------------------ */

const shuffle = <T>(arr: readonly T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i] as T;
    a[i] = a[j] as T;
    a[j] = tmp;
  }
  return a;
};

// Atomically reserve a tomorrow-modifier slot for a winner (or reuse the one they
// already hold). A reservation is a pending entry { by, at } with no value yet --
// `/pick` commits the value, and the sweep finalizes lapsed ones. `hSetNX` makes
// the claim atomic, so two simultaneous winners can never grab the same slot, and
// the earlier winner keeps theirs even if beaten a moment later. Returns the slot,
// or undefined if every slot is already taken or they've already picked theirs.
const reserveSlot = async (
  tomorrowKey: string,
  username: string
): Promise<PickSlot | undefined> => {
  const key = picksKey(tomorrowKey);
  const existing = await redis.hGetAll(key);

  // Already hold one? Reuse it (they may have hit #1 more than once today). If it's
  // already been picked (has a value), there's nothing left to choose.
  for (const slot of PICK_SLOTS) {
    const raw = existing[slot];
    if (!raw) continue;
    try {
      const r = JSON.parse(raw) as { by?: string; value?: string };
      if (r.by === username) return r.value ? undefined : slot;
    } catch {
      // ignore malformed entry
    }
  }

  // Otherwise claim a free slot atomically (random order so it isn't always the same).
  const now = Date.now();
  for (const slot of shuffle(PICK_SLOTS)) {
    // taken by someone else
    if (existing[slot]) continue;
    const claimed = await redis.hSetNX(
      key,
      slot,
      JSON.stringify({ by: username, at: now })
    );
    if (claimed === 1) {
      await redis.expire(key, KEEP_SECONDS);
      return slot;
    }
  }
  return undefined;
};

/* --------------------------- share-to-comment -------------------------- */

// Human-readable names for the day's twist in the brag comment.
const WEAPON_LABEL: Record<string, string> = {
  pistol: 'Pistol',
  railgun: 'Railgun',
  shotgun: 'Shotgun',
  machinegun: 'Machine Gun',
};
const WEATHER_LABEL: Record<string, string> = {
  clear: 'Clear skies',
  rain: 'Rain',
  fog: 'Fog',
};

const fmtTime = (sec: number): string =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// The comment body. Reddit renders markdown from the `text` field, so **bold** and
// blank-line paragraph breaks work. Built only from validated server-side values.
const buildBrag = (d: {
  dayNumber: number;
  rank: number;
  total: number;
  score: number;
  kills: number;
  timeSec: number;
  config: DailyConfig;
}): string => {
  const twist = `${WEAPON_LABEL[d.config.weapon] ?? d.config.weapon} + ${
    WEATHER_LABEL[d.config.weather] ?? d.config.weather
  }`;
  const lines = [
    `☠️ **The Daily Zomble — Day ${d.dayNumber}**`,
    `🌍 Rank **#${d.rank}** of ${d.total}`,
    `⭐ Score ${d.score}  ·  💀 ${d.kills} kills  ·  ⏱️ ${fmtTime(d.timeSec)} survived`,
    `🎲 Today's twist: ${twist}`,
    d.rank === 1
      ? `👑 I'm **#1** today — so I get to set one of tomorrow's modifiers. Good luck.`
      : `Think you can beat my rank? Survive today's swarm. 🧟`,
  ];
  return lines.join('\n\n');
};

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
    const score = await redis.zScore(key, username);
    if (score !== undefined) {
      yourScore = score;
      yourRank = rankFromAsc(total, await redis.zRank(key, username));
      // Kills/time stored at submit so a returning player sees the full stat block.
      const raw = await redis.hGet(statsKey(dateKey), username);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as {
            kills?: number;
            timeSec?: number;
          };
          yourKills =
            typeof parsed.kills === 'number' ? parsed.kills : undefined;
          yourTimeSec =
            typeof parsed.timeSec === 'number' ? parsed.timeSec : undefined;
        } catch {
          // ignore malformed stats
        }
      }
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
    const existing = await redis.zScore(key, username);
    // Self-heal a divergence: the gate is set but NO leaderboard score exists. That
    // means a prior submit stamped the gate then died before recording (or the two
    // keys were partially cleared). Without this, `/daily` reports alreadyPlayed=false
    // (it reads the leaderboard) yet every resubmit is rejected here -> the player is
    // soft-locked at "score 0, can't replay". If there's a real score, honor the
    // one-play rule as before; otherwise fall through and record this run. A concurrent
    // second write can't farm score: the run-start token is one-shot (consumed below),
    // so the later request is clamped to RUN_GRACE_SECONDS.
    if (existing !== undefined) {
      const total = await redis.zCard(key);
      const rank = rankFromAsc(total, await redis.zRank(key, username));
      const body: ScoreResponse = {
        rank,
        total,
        score: existing,
        alreadyPlayed: true,
        isTop: rank === 1,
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

  await redis.zAdd(key, { member: username, score });
  await redis.expire(key, KEEP_SECONDS);
  // Persist the clamped kills/time so a returning player gets the full stat block.
  await redis.hSet(statsKey(dateKey), {
    [username]: JSON.stringify({ kills, timeSec }),
  });
  await redis.expire(statsKey(dateKey), KEEP_SECONDS);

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

  const dayIndex = dayIndexNow();
  const tomorrow = picksKey(dateKeyFor(dayIndex + 1));

  // Authorize by RESERVATION (not by being the live #1): the winner reserved this
  // slot at score time and owns it for the window, even if they've since been
  // beaten. We never re-check the leaderboard here, so a fresh high score can't
  // strip a winner who's mid-selection.
  const stored = await redis.hGet(tomorrow, slot);
  if (!stored) {
    return c.json<PickResponse>(
      { ok: false, message: 'That slot isn’t reserved for you.' },
      403
    );
  }
  let res: { by?: string; at?: number; value?: string };
  try {
    res = JSON.parse(stored) as { by?: string; at?: number; value?: string };
  } catch {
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

  // Commit the chosen value, keeping the original reservation timestamp.
  await redis.hSet(tomorrow, {
    [slot]: JSON.stringify({ by: username, at: res.at ?? Date.now(), value }),
  });
  await redis.expire(tomorrow, KEEP_SECONDS);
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
  const key = lbKey(dateKey);

  // Authoritative standing -- only ranked runs have one. Practice has nothing
  // official to brag about (the client copies a shareable block for that instead).
  const score = await redis.zScore(key, username);
  if (score === undefined) {
    return c.json<ShareCommentResponse>(
      {
        ok: false,
        reason: 'no-score',
        message: "Play today's ranked run first.",
      },
      400
    );
  }
  const total = await redis.zCard(key);
  const rank = rankFromAsc(total, await redis.zRank(key, username));

  let kills = 0;
  let timeSec = 0;
  const rawStats = await redis.hGet(statsKey(dateKey), username);
  if (rawStats) {
    try {
      const p = JSON.parse(rawStats) as { kills?: number; timeSec?: number };
      kills = typeof p.kills === 'number' ? p.kills : 0;
      timeSec = typeof p.timeSec === 'number' ? p.timeSec : 0;
    } catch {
      // ignore malformed stats
    }
  }

  // One brag per user per day.
  const shared = sharedKey(dateKey);
  if (await redis.hGet(shared, username)) {
    return c.json<ShareCommentResponse>({ ok: true, alreadyShared: true });
  }

  const { config } = await configForDay(dayIndex);
  const text = buildBrag({
    dayNumber: dayNumberFor(dayIndex),
    rank,
    total,
    score,
    kills,
    timeSec,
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
