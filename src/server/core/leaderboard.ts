/* ============================================================================
 *  LEADERBOARD + RUN STATS
 *  The daily sorted set, plus the kills/time blob stored alongside it so a
 *  returning player sees their full stat block.
 * ========================================================================== */

import { redis } from '@devvit/web/server';
import { KEEP_SECONDS, lbKey, statsKey } from './keys';

export type RunStats = { kills: number; timeSec: number };

// Leaderboard rank is 1-based, 1 = highest score. zRank is ascending (0 = lowest).
export const rankFromAsc = (total: number, asc: number | undefined): number =>
  asc === undefined ? total : total - asc;

// A user's standing today, or null if they haven't submitted a ranked run.
export const standingFor = async (
  dateKey: string,
  username: string
): Promise<{ score: number; rank: number; total: number } | null> => {
  const key = lbKey(dateKey);
  const score = await redis.zScore(key, username);
  if (score === undefined) return null;
  const total = await redis.zCard(key);
  const rank = rankFromAsc(total, await redis.zRank(key, username));
  return { score, rank, total };
};

// Stored as hand-written JSON, so tolerate a malformed/absent blob. Both `/daily`
// and `/share` needed this; they each had their own try/catch.
export const readRunStats = async (
  dateKey: string,
  username: string
): Promise<Partial<RunStats>> => {
  const raw = await redis.hGet(statsKey(dateKey), username);
  if (!raw) return {};
  try {
    const p = JSON.parse(raw) as Partial<RunStats>;
    return {
      ...(typeof p.kills === 'number' ? { kills: p.kills } : {}),
      ...(typeof p.timeSec === 'number' ? { timeSec: p.timeSec } : {}),
    };
  } catch {
    return {};
  }
};

// Record a run: score onto the leaderboard, kills/time alongside it.
export const recordRun = async (
  dateKey: string,
  username: string,
  score: number,
  stats: RunStats
): Promise<void> => {
  const key = lbKey(dateKey);
  await redis.zAdd(key, { member: username, score });
  await redis.expire(key, KEEP_SECONDS);
  await redis.hSet(statsKey(dateKey), { [username]: JSON.stringify(stats) });
  await redis.expire(statsKey(dateKey), KEEP_SECONDS);
};
