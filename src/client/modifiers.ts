/* ============================================================================
 *  DAILY MODIFIERS
 *  The things that change each day. Today every value is picked manually in the
 *  Loadout screen for testing; later the server hands down a DailyConfig (and
 *  winners pick tomorrow's values). Keep gameplay reading from this config so
 *  swapping "manual pick" for "daily server config" is a one-line change.
 * ========================================================================== */

// IDs, DailyConfig, DEFAULT_CONFIG and the option lists are the shared contract
// (server seeds + validates against them). Re-exported here so gameplay code can
// keep importing everything modifier-related from one place.
//
// TODO: add more modifiers based on user feedback in the r/zomble subreddit.
export type {
  WeaponId,
  WeatherId,
  FireDirId,
  HealthId,
  DailyConfig,
} from '../shared/api';
export {
  DEFAULT_CONFIG,
  WEAPON_IDS,
  WEATHER_IDS,
  FIRE_DIR_IDS,
  HEALTH_IDS,
} from '../shared/api';

import type { WeaponId, WeatherId, FireDirId, HealthId } from '../shared/api';

// Display names for the health option (id '3' -> "3 HP").
export const HEALTH_NAMES: Record<HealthId, string> = {
  '1': '1 HP',
  '2': '2 HP',
  '3': '3 HP',
  '4': '4 HP',
  '5': '5 HP',
};

/* ----------------------------- Weapons --------------------------------- */

export type Weapon = {
  name: string;
  fireRateMs: number;
  bulletSpeed: number;
  bulletLifeMs: number;
  damage: number;
  pellets: number;
  spreadDeg: number;
  pierce: number;
};

export const WEAPONS: Record<WeaponId, Weapon> = {
  // Damage tuned against zombie HP (regular 5 / big 7) for exact shots-to-kill:
  // pistol 2/3, machine gun 3/4, railgun 1/2, shotgun 2/3 pellets (a full 3-pellet
  // spray = 9 dmg -> one-shots a big zombie). See Z_SKINNY/Z_BIG in Game.ts.
  pistol: {
    name: 'Pistol',
    fireRateMs: 220,
    bulletSpeed: 640,
    bulletLifeMs: 1100,
    damage: 3,
    pellets: 1,
    spreadDeg: 2,
    pierce: 0,
  },
  railgun: {
    name: 'Railgun',
    fireRateMs: 540,
    bulletSpeed: 1150,
    bulletLifeMs: 1500,
    damage: 5,
    pellets: 1,
    spreadDeg: 0,
    pierce: 5,
  },
  shotgun: {
    name: 'Shotgun',
    fireRateMs: 520,
    bulletSpeed: 600,
    bulletLifeMs: 520,
    damage: 3,
    pellets: 3,
    spreadDeg: 24,
    pierce: 0,
  },
  machinegun: {
    name: 'Machine Gun',
    fireRateMs: 95,
    bulletSpeed: 720,
    bulletLifeMs: 900,
    damage: 2,
    pellets: 1,
    spreadDeg: 8,
    pierce: 0,
  },
};

/* ------------------------------ Zombies -------------------------------- */
// Single fixed zombie type (Brute removed). These are the gameplay params.
export const ZOMBIE = {
  speed: 75,
  hp: 3,
  scale: 1,
  spawnMult: 1,
  contactDamage: 1,
};

/* -------------------------- Fire direction ----------------------------- */
// Offset (radians) added to the player's MOVEMENT heading. The player spins to
// face their heading, and the gun stays locked at this relative angle -- so the
// fire direction sweeps a full 360 as you steer, but the offset is constant.
// (Ids stay up/down/left/right for the shared contract; names describe meaning.)
export type FireDir = { name: string; offset: number };

export const FIRE_DIRS: Record<FireDirId, FireDir> = {
  up: { name: 'Forward', offset: 0 },
  down: { name: 'Backward', offset: Math.PI },
  left: { name: 'Left', offset: -Math.PI / 2 },
  right: { name: 'Right', offset: Math.PI / 2 },
};

/* --------------------------- Weather names ----------------------------- */

export const WEATHER_NAMES: Record<WeatherId, string> = {
  clear: 'Clear',
  rain: 'Rain',
  fog: 'Fog',
};
