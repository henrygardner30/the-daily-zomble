/* ============================================================================
 *  WINNER PICK RESERVATIONS
 *  When a player takes #1, the server reserves one of tomorrow's modifier slots
 *  for them. A reservation is a pending `{ by, at }` entry with no value yet;
 *  `/pick` commits the value and the cron sweep finalizes lapsed ones.
 * ========================================================================== */

import { redis } from '@devvit/web/server';
import { PICK_SLOTS, SLOT_IDS, type PickSlot } from '../../shared/api';
import { KEEP_SECONDS, picksKey } from './keys';

// The stored shape of a slot entry. `value` absent = reserved but not yet chosen.
export type Reservation = { by?: string; at?: number; value?: string };

// Entries are hand-written JSON in redis, so a malformed one is always possible.
// Every reader used to inline its own try/catch; they all funnel through here.
export const parseReservation = (
  raw: string | undefined
): Reservation | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Reservation;
  } catch {
    return null;
  }
};

// A random valid value for a slot -- used by both client-side autopick and the
// server sweep so a winner who never chose still gets credit.
export const randomSlotValue = (slot: PickSlot): string | undefined => {
  const values = SLOT_IDS[slot];
  return values[Math.floor(Math.random() * values.length)];
};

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
// already hold). `hSetNX` makes the claim atomic, so two simultaneous winners can
// never grab the same slot, and the earlier winner keeps theirs even if beaten a
// moment later. Returns the slot, or undefined if every slot is already taken or
// they've already picked theirs.
export const reserveSlot = async (
  tomorrowKey: string,
  username: string
): Promise<PickSlot | undefined> => {
  const key = picksKey(tomorrowKey);
  const existing = await redis.hGetAll(key);

  // Already hold one? Reuse it (they may have hit #1 more than once today). If it's
  // already been picked (has a value), there's nothing left to choose.
  for (const slot of PICK_SLOTS) {
    const r = parseReservation(existing[slot]);
    if (r?.by === username) return r.value ? undefined : slot;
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

// Commit a chosen value onto an existing reservation, keeping its original
// timestamp so the sweep's window math stays honest.
export const commitPick = async (
  dateKey: string,
  slot: PickSlot,
  entry: Reservation & { by: string; value: string }
): Promise<void> => {
  const key = picksKey(dateKey);
  await redis.hSet(key, {
    [slot]: JSON.stringify({
      by: entry.by,
      at: entry.at ?? Date.now(),
      value: entry.value,
    }),
  });
  await redis.expire(key, KEEP_SECONDS);
};
