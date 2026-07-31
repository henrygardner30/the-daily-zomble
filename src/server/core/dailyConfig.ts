/* ============================================================================
 *  DAILY CONFIG
 *  Each day's modifiers are seeded deterministically from the day index, then
 *  overridden by whatever yesterday's winners claimed.
 * ========================================================================== */

import { redis } from '@devvit/web/server';
import {
  DEFAULT_CONFIG,
  FIRE_DIR_IDS,
  HEALTH_IDS,
  PICK_SLOTS,
  SLOT_IDS,
  WEAPON_IDS,
  WEATHER_IDS,
  type DailyConfig,
  type PickSlot,
} from '../../shared/api';
import { mulberry32 } from '../../shared/prng';
import { dateKeyFor } from './day';
import { picksKey } from './keys';
import { parseReservation } from './picks';

// The unmodified roll for a day -- identical for every player, no redis needed.
export const seededConfig = (dayIndex: number): DailyConfig => {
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
export const configForDay = async (
  dayIndex: number
): Promise<{
  config: DailyConfig;
  pickedBy: Partial<Record<PickSlot, string>>;
}> => {
  const config = seededConfig(dayIndex);
  const pickedBy: Partial<Record<PickSlot, string>> = {};
  const raw = await redis.hGetAll(picksKey(dateKeyFor(dayIndex)));
  for (const slot of PICK_SLOTS) {
    const parsed = parseReservation(raw[slot]);
    if (!parsed?.value) continue;
    if (!SLOT_IDS[slot].includes(parsed.value)) continue;
    // validated against SLOT_IDS above
    config[slot] = parsed.value as never;
    if (parsed.by) pickedBy[slot] = parsed.by;
  }
  return { config, pickedBy };
};
