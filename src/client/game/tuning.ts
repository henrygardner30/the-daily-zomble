/* ============================================================================
 *  TUNING CONSTANTS
 *  These are the dials to turn to make the game feel good. All in one place
 *  so tuning is fast. (Speeds are pixels/second, times are milliseconds.)
 *  Per-day values (weapon fire rate, zombie speed/hp, etc.) come from the
 *  DailyConfig modifiers instead -> see src/client/modifiers.ts.
 * ========================================================================== */

export const WORLD_SIZE = 1500;

// Gameplay camera framing. The coordinate space is now physical pixels (CSS × DPR),
// so the gameplay camera is zoomed to keep world units visible along the
// SHORTER screen axis on EVERY device (phone and desktop see the same amount of
// arena). Lower = more zoomed in (bigger player); higher = more peripheral awareness.
// Tunable: this is the number to nudge for game feel.
export const VIEW_MIN_UNITS = 580;
// road pixel scale (matched to the floor)
export const ROAD_SCALE = 3;
export const ROAD_W = 16 * 3 * ROAD_SCALE;
// half-width, for keeping props off the road
export const ROAD_HALF = ROAD_W / 2;
// Player is ALWAYS moving at this speed. Keep it well clear of the zombie speeds
// (Z_SKINNY 70 / Z_BIG 45) -- the whole game is kiting a horde, so closing that
// gap much further makes the arena feel inescapable rather than just slower.
export const PLAYER_SPEED = 160;
// Rain puddles: slip (zoom) when the player runs over one.
export const PUDDLE_TEXTURES = ['puddle1', 'puddle2', 'puddle3'];
export const PUDDLE_COUNT = 18;
export const PUDDLE_SCALE = 3;
export const PUDDLE_PLACE_RADIUS = 26;
// how fast you slide across a puddle
export const PUDDLE_SLIP_MULT = 2.6;
// matte charcoal floor
export const ARENA_BG = 0x303237;
export const OBSTACLE_TEXTURES = [
  'barrel',
  'tree',
  'haybale',
  'scarecrow',
  'fence',
];
export const OBSTACLE_SCALE = 3.4;
// collision/nav half-size for a scaled obstacle
export const OBSTACLE_HALF = 27;
// placement footprint (keeps obstacles apart)
export const OBSTACLE_RADIUS = 44;
// run-over ground decorations (blood, tombstones)
export const DECO_COUNT = 9;
// placement footprint for a decoration
export const DECO_RADIUS = 22;
// small animated fire hazards scattered around the arena
export const FIRE_COUNT = 6;
export const FIRE_SCALE = 1.15;
// footprint (keeps fires off other props)
export const FIRE_PLACE_RADIUS = 24;
// Harm radius is derived per-fire from its rendered size + the player hitbox, so
// touching ANY part of the flame burns you (see MapBuilder.spawnFires).

/* ------------------------------ Zombies -------------------------------- */
// Zombie variants (skinny default, big = slower/tankier and hits for 2).
export const BIG_ZOMBIE_CHANCE = 0.25;

export type ZType = {
  anim: string;
  speed: number;
  hp: number;
  contact: number;
  scale: number;
  circle: number;
  points: number;
};

export const Z_SKINNY: ZType = {
  anim: 'zombie_walk',
  speed: 70,
  // tuned with weapon damage for exact shots-to-kill (see WEAPONS)
  hp: 5,
  contact: 1,
  scale: 1,
  circle: 13,
  points: 10,
};

export const Z_BIG: ZType = {
  anim: 'big_zombie_walk',
  speed: 45,
  // tuned with weapon damage for exact shots-to-kill (see WEAPONS)
  hp: 7,
  contact: 2,
  scale: 1.35,
  circle: 17,
  points: 20,
};

/* ----------------------------- Set pieces ------------------------------ */
// Building set-pieces (big solid landmarks). 2-3 unique ones are placed OFF the
// road each day. `w`/`h` are the source png dims; `disp` is the on-screen width.
// TODO: add in more building types and build out maps in a more stable way.
export type BuildingType = { tex: string; w: number; h: number; disp: number };

export const BUILDINGS: BuildingType[] = [
  // gas station
  { tex: 'gas', w: 99, h: 90, disp: 184 },
  // red-roof barn
  { tex: 'barn_red', w: 80, h: 81, disp: 172 },
];

// Cluster set-dressing (hand-placed, solid). Scales turn the source pngs into
// on-screen sizes; halves are the nav/collision footprint.
export const GAS_PUMP_SCALE = 2.4;
export const GAS_PUMP_HALF = 18;
export const TRACTOR_SCALE = 3.2;
export const TRACTOR_HALF = 42;
export const TREES_SCALE = 2.8;
export const TREES_HALF = 56;
// walk-over litter on the forecourt
export const SODA_TEXTURES = ['soda1', 'soda2', 'soda3'];
export const SODA_SCALE = 2.2;

// On-road roadblocks (up to 2 per load) + roadside traffic signs.
export const ROADBLOCK_SCALE = 3.4;
export const ROADBLOCK_HALF = 26;
export const ROADBLOCK_RADIUS = 44;
export const SIGN_SCALE = 2.8;
export const SIGN_HALF = 12;

// Shootable gas cans: explode into a lingering fire that burns the player.
export const GAS_CAN_COUNT = 2;
export const GAS_CAN_SCALE = 3;
// explosion fire is bigger than ambient fires
export const GAS_CAN_FIRE_MULT = 1.6;

// extra scattered trees (solid)
export const TREE_COUNT = 4;

/* -------------------------------- Audio -------------------------------- */
// Zombie ambience: overlap up to MAX_GROWLS at once, denser as the run goes on.
export const GROWL_KEYS = ['zombie_roar', 'weird_zombie'];
export const MAX_GROWLS = 3;

/* ------------------------------- Player -------------------------------- */
// dead-corpse sprite scale
export const CORPSE_SCALE = 3;
// corpse lingers this long, then fades
export const CORPSE_MS = 10000;
// held weapon
export const WEAPON_SCALE = 3;
// horizontal offset to the body side (the hand)
export const WEAPON_SIDE = 14;
// gun extends this far forward along the aim line
export const WEAPON_FWD = 6;
// vertical: 0 = mid-body (hand height)
export const WEAPON_Y = 0;
// The pixel characters are a 3/4 (angled) view, so they DON'T rotate -- they stay
// upright and just flip left/right. Only flip when horizontal movement is clear
// enough (deadzone), so vertical movement keeps the last facing.
export const FLIP_DEADZONE = 0.2;
// zombies appear this far from the player (offscreen)
export const SPAWN_RING_RADIUS = 600;
// never spawn a zombie closer than this (corner buffer)
export const MIN_SPAWN_DIST = 480;
export const PLAYER_MAX_HP = 5;
// i-frames after taking a hit
export const INVULN_MS = 800;

/* --- Powerup drops -------------------------------------------------------- */
// Zombies rarely drop a pickup. Rarity is enforced by BOTH a per-kill roll and a
// global cooldown: the roll alone would flood the arena late in a run when kills
// come in bursts, so the cooldown is what actually caps the rate (~2-3/min at
// best). Turn DROP_CHANCE up or DROP_COOLDOWN_MS down to make them more common.
export const DROP_CHANCE = 0.04;
export const DROP_COOLDOWN_MS = 18000;
// never leave more than this many uncollected pickups lying around
export const MAX_PICKUPS_ON_GROUND = 2;
// a pickup rots away if ignored (blinks for the last stretch)
export const PICKUP_LIFE_MS = 14000;
export const PICKUP_BLINK_MS = 3500;
// how close the player must get to collect
export const PICKUP_GRAB_RADIUS = 28;
export const PICKUP_SCALE = 1.5;
// A heart at FULL health raises max hp, so cap it -- the HUD bar is a fixed
// width and segments get unreadably thin past this.
export const PLAYER_HP_CEILING = 8;
// shield bubble sizing (texture is 64px)
export const SHIELD_FX_SCALE = 0.85;

/* ------------------------------ Map layout ----------------------------- */
// Zombie spawn ramp lives in shared/api.ts so the server's anti-cheat score cap
// uses the exact same numbers.
export const CRATE_SIZE = 64;
// how many individual (non-touching) obstacles to scatter
export const OBSTACLE_COUNT = 8;
// varied car wrecks
export const WRECK_TEXTURES = ['wreck', 'wreck2', 'wreck3', 'wreck4'];
export const WRECK_TEX_W = 33;
export const WRECK_SIZE = 100;
export const WRECK_HALF = 40;
export const WRECK_PLACE_RADIUS = 80;
// keep the player's start area free of obstacles
export const SPAWN_CLEAR_RADIUS = 220;

/* ----------------------------- Pathfinding ----------------------------- */
// pathfinding grid cell size, in pixels
export const NAV_CELL = 50;
// Each zombie commits to a heading for a RANDOM interval before re-routing, so
// the player can't freeze the horde by oscillating across a cell boundary.
export const ZOMBIE_REDECIDE_MIN = 280;
export const ZOMBIE_REDECIDE_MAX = 650;
// throttle flow-field rebuilds (anti-oscillation thrash)
export const FIELD_RECOMPUTE_MIN_MS = 200;

/* --------------------------------- HUD --------------------------------- */
// minimap cap on desktop (responsive below this on mobile)
export const MINIMAP_MAX = 132;
// gap from the screen edge
export const MINIMAP_MARGIN = 12;
