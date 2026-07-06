// Should probably break up this file into chunks but for now this is okay

import { Scene } from 'phaser';
import * as Phaser from 'phaser';
import {
  DEFAULT_CONFIG,
  type DailyConfig,
  WEAPONS,
  type Weapon,
  ZOMBIE,
  FIRE_DIRS,
  type WeatherId,
} from '../modifiers';
import { submitScore, startRun } from '../net';
import type { ScoreResponse } from '../../shared/api';
import {
  SPAWN_RATE_START,
  SPAWN_RATE_MAX,
  SPAWN_RAMP_EVERY,
} from '../../shared/api';
import { TEXT_RES, px } from '../ui';

/* ============================================================================
 *  TUNING CONSTANTS
 *  These are the dials to turn to make the game feel good. All in one place
 *  so tuning is fast. (Speeds are pixels/second, times are milliseconds.)
 *  Per-day values (weapon fire rate, zombie speed/hp, etc.) now come from the
 *  DailyConfig modifiers instead -> see src/client/modifiers.ts.
 * ========================================================================== */
const WORLD_SIZE = 1500;

// Gameplay camera framing. The coordinate space is now physical pixels (CSS × DPR),
// so the gameplay camera is zoomed to keep world units visible along the
// SHORTER screen axis on EVERY device (phone and desktop see the same amount of
// arena). Lower = more zoomed in (bigger player); higher = more peripheral awareness.
// Tunable: this is the number to nudge for game feel.
const VIEW_MIN_UNITS = 580;
// road pixel scale (matched to the floor)
const ROAD_SCALE = 3;
const ROAD_W = 16 * 3 * ROAD_SCALE;
// half-width, for keeping props off the road
const ROAD_HALF = ROAD_W / 2;
// player is ALWAYS moving at this speed
const PLAYER_SPEED = 190;
// Rain puddles: slip (zoom) when the player runs over one.
const PUDDLE_TEXTURES = ['puddle1', 'puddle2', 'puddle3'];
const PUDDLE_COUNT = 18;
const PUDDLE_SCALE = 3;
const PUDDLE_PLACE_RADIUS = 26;
// how fast you slide across a puddle
const PUDDLE_SLIP_MULT = 2.6;
// matte charcoal floor
const ARENA_BG = 0x303237;
const OBSTACLE_TEXTURES = ['barrel', 'tree', 'haybale', 'scarecrow', 'fence'];
const OBSTACLE_SCALE = 3.4;
// collision/nav half-size for a scaled obstacle
const OBSTACLE_HALF = 27;
// placement footprint (keeps obstacles apart)
const OBSTACLE_RADIUS = 44;
// run-over ground decorations (blood, tombstones)
const DECO_COUNT = 9;
// placement footprint for a decoration
const DECO_RADIUS = 22;
// small animated fire hazards scattered around the arena
const FIRE_COUNT = 6;
const FIRE_SCALE = 1.15;
// footprint (keeps fires off other props)
const FIRE_PLACE_RADIUS = 24;
// Harm radius is derived per-fire from its rendered size + the player hitbox, so
// touching ANY part of the flame burns you (see spawnFires).

// Zombie variants (skinny default, big = slower/tankier and hits for 2).
const BIG_ZOMBIE_CHANCE = 0.25;
type ZType = {
  anim: string;
  speed: number;
  hp: number;
  contact: number;
  scale: number;
  circle: number;
  points: number;
};
const Z_SKINNY: ZType = {
  anim: 'zombie_walk',
  speed: 70,
  // tuned with weapon damage for exact shots-to-kill (see WEAPONS)
  hp: 5,
  contact: 1,
  scale: 1,
  circle: 13,
  points: 10,
};
const Z_BIG: ZType = {
  anim: 'big_zombie_walk',
  speed: 45,
  // tuned with weapon damage for exact shots-to-kill (see WEAPONS)
  hp: 7,
  contact: 2,
  scale: 1.35,
  circle: 17,
  points: 20,
};

// Building set-pieces (big solid landmarks). 2-3 unique ones are placed OFF the
// road each day. `w`/`h` are the source png dims; `disp` is the on-screen width.
// TODO: add in more building types and build out maps in a more stable way.
type BuildingType = { tex: string; w: number; h: number; disp: number };
const BUILDINGS: BuildingType[] = [
  // gas station
  { tex: 'gas', w: 99, h: 90, disp: 184 },
  // red-roof barn
  { tex: 'barn_red', w: 80, h: 81, disp: 172 },
];

// Cluster set-dressing (hand-placed, solid). Scales turn the source pngs into
// on-screen sizes; halves are the nav/collision footprint.
const GAS_PUMP_SCALE = 2.4;
const GAS_PUMP_HALF = 18;
const TRACTOR_SCALE = 3.2;
const TRACTOR_HALF = 42;
const TREES_SCALE = 2.8;
const TREES_HALF = 56;
// walk-over litter on the forecourt
const SODA_TEXTURES = ['soda1', 'soda2', 'soda3'];
const SODA_SCALE = 2.2;

// On-road roadblocks (up to 2 per load) + roadside traffic signs.
const ROADBLOCK_SCALE = 3.4;
const ROADBLOCK_HALF = 26;
const ROADBLOCK_RADIUS = 44;
const SIGN_SCALE = 2.8;
const SIGN_HALF = 12;

// Shootable gas cans: explode into a lingering fire that burns the player.
const GAS_CAN_COUNT = 2;
const GAS_CAN_SCALE = 3;
// explosion fire is bigger than ambient fires
const GAS_CAN_FIRE_MULT = 1.6;

// Zombie ambience: overlap up to MAX_GROWLS at once, denser as the run goes on.
const GROWL_KEYS = ['zombie_roar', 'weird_zombie'];
const MAX_GROWLS = 3;

// Deterministic PRNG (mulberry32) used to seed the daily map so it's identical
// for everyone that day. Returns a function in the same shape as Math.random.
function makeDayRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// extra scattered trees (solid)
const TREE_COUNT = 4;
// dead-corpse sprite scale
const CORPSE_SCALE = 3;
// corpse lingers this long, then fades
const CORPSE_MS = 10000;
// held weapon
const WEAPON_SCALE = 3;
// horizontal offset to the body side (the hand)
const WEAPON_SIDE = 14;
// gun extends this far forward along the aim line
const WEAPON_FWD = 6;
// vertical: 0 = mid-body (hand height)
const WEAPON_Y = 0;
// The pixel characters are a 3/4 (angled) view, so they DON'T rotate -- they stay
// upright and just flip left/right. Only flip when horizontal movement is clear
// enough (deadzone), so vertical movement keeps the last facing.
const FLIP_DEADZONE = 0.2;
// zombies appear this far from the player (offscreen)
const SPAWN_RING_RADIUS = 600;
// never spawn a zombie closer than this (corner buffer)
const MIN_SPAWN_DIST = 480;
const PLAYER_MAX_HP = 5;
// i-frames after taking a hit
const INVULN_MS = 800;
// Zombie spawn ramp now lives in shared/api.ts (imported above) so the server's
// anti-cheat score cap uses the exact same numbers.
const CRATE_SIZE = 64;
// how many individual (non-touching) obstacles to scatter
const OBSTACLE_COUNT = 8;
// varied car wrecks
const WRECK_TEXTURES = ['wreck', 'wreck2', 'wreck3', 'wreck4'];
const WRECK_TEX_W = 33;
const WRECK_SIZE = 100;
const WRECK_HALF = 40;
const WRECK_PLACE_RADIUS = 80;
// keep the player's start area free of obstacles
const SPAWN_CLEAR_RADIUS = 220;
// pathfinding grid cell size, in pixels
const NAV_CELL = 50;
// Each zombie commits to a heading for a RANDOM interval before re-routing, so
// the player can't freeze the horde by oscillating across a cell boundary.
const ZOMBIE_REDECIDE_MIN = 280;
const ZOMBIE_REDECIDE_MAX = 650;
// throttle flow-field rebuilds (anti-oscillation thrash)
const FIELD_RECOMPUTE_MIN_MS = 200;
// minimap cap on desktop (responsive below this on mobile)
const MINIMAP_MAX = 132;
// gap from the screen edge
const MINIMAP_MARGIN = 12;

// Arcade overlap callbacks can hand us a GameObject, a Body, or a Tilemap Tile.
// In our colliders it's always a GameObject; we narrow with instanceof (no casts).
type ArcadeObj =
  | Phaser.Types.Physics.Arcade.GameObjectWithBody
  | Phaser.Tilemaps.Tile
  | Phaser.Physics.Arcade.Body
  | Phaser.Physics.Arcade.StaticBody;

export class Game extends Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  // gun held at the player's side
  private weaponSprite!: Phaser.GameObjects.Image;
  // forward offset (bigger for stocked guns)
  private weaponFwd = WEAPON_FWD;
  private bullets: Phaser.Physics.Arcade.Image[] = [];
  private zombies: Phaser.Physics.Arcade.Sprite[] = [];
  private obstacles!: Phaser.Physics.Arcade.StaticGroup;
  // shootable -> explode into fire
  private gasCans!: Phaser.Physics.Arcade.StaticGroup;
  // Blocking obstacles (crates, cars...) with their half-size, for the minimap
  // and the pathfinding grid.
  private solids: { x: number; y: number; half: number }[] = [];

  // Pathfinding flow field. `blocked` is static (crate layout); `dist` is the
  // BFS distance-to-player for each cell, recomputed when the player changes cell.
  private navCols = 0;
  private navRows = 0;
  private blocked: boolean[] = [];
  // cells covered by fire -> zombies path around
  private fireBlocked: boolean[] = [];
  private dist: number[] = [];
  // player's grid cell last time we built the field
  private fieldCol = -1;
  private fieldRow = -1;
  // earliest time we'll rebuild the field again (throttle)
  private fieldComputeAt = 0;

  // Today's modifiers (from the DailyConfig / Loadout).
  private weapon: Weapon = WEAPONS.pistol;
  private weather: WeatherId = 'clear';
  // radians added to movement heading -> aim (player spins to face it)
  private fireOffset = 0;
  // fog vision overlay
  private vignette?: Phaser.GameObjects.Image;
  // screen-space rain
  private rain?: Phaser.GameObjects.Particles.ParticleEmitter;
  // un-zoomed camera for the HUD/weather
  private hudCam?: Phaser.Cameras.Scene2D.Camera;
  // blood burst on kill
  private killFx!: Phaser.GameObjects.Particles.ParticleEmitter;

  // Shared placement footprints so NO sprites overlap (obstacles + decorations).
  private placed: { x: number; y: number; r: number }[] = [];
  // fire = damage hazards (r = harm radius)
  private fireSpots: { x: number; y: number; r: number }[] = [];
  // rain puddles (slip zones)
  private puddleSpots: { x: number; y: number; r: number }[] = [];

  // radians; direction the player moves AND shoots
  private facing = 0;
  private dead = false;
  // set per-day from the health modifier
  private maxHp = PLAYER_MAX_HP;
  private hp = PLAYER_MAX_HP;
  private invulnUntil = 0;
  private kills = 0;
  // points from kills (skinny 10, big 20); time is added on top
  private score = 0;
  private elapsedMs = 0;

  // Random zombie ambience: plays one growl at a time while zombies are out, cut
  // off the moment there are none (or the player dies).
  // overlapping growls (<= MAX_GROWLS)
  private activeGrowls: Phaser.Sound.BaseSound[] = [];
  private growlAccum = 0;
  private nextGrowlMs = 0;
  // ticking clock, loops the whole run
  private clockLoop?: Phaser.Sound.BaseSound | undefined;
  private spawnAccumulator = 0;

  // HUD (pinned to the camera so it doesn't scroll with the world)
  private hudPanel!: Phaser.GameObjects.Graphics;
  private scoreBig!: Phaser.GameObjects.Text;
  private timeText!: Phaser.GameObjects.Text;
  private killsText!: Phaser.GameObjects.Text;
  private hpBar!: Phaser.GameObjects.Graphics;
  private hpBarRect = { x: 0, y: 0, w: 0, h: 0 };
  private minimap!: Phaser.GameObjects.Graphics;

  constructor() {
    super('Game');
  }

  // Re-init every field because Phaser reuses the same Scene instance on restart.
  init(): void {
    this.bullets = [];
    this.zombies = [];
    this.solids = [];
    this.placed = [];
    this.fireSpots = [];
    this.puddleSpots = [];
    this.blocked = [];
    this.fireBlocked = [];
    this.dist = [];
    this.fieldCol = -1;
    this.fieldRow = -1;
    this.fieldComputeAt = 0;
    this.facing = 0;
    this.dead = false;
    this.hp = PLAYER_MAX_HP;
    this.invulnUntil = 0;
    this.kills = 0;
    this.score = 0;
    this.elapsedMs = 0;
    this.spawnAccumulator = 0;
  }

  create(): void {
    // Pull today's modifiers (Loadout writes these to the registry; fall back to
    // the default config if launched directly).
    const cfg: DailyConfig = this.registry.get('config') ?? DEFAULT_CONFIG;
    this.weapon = WEAPONS[cfg.weapon];
    this.weather = cfg.weather;
    this.fireOffset = FIRE_DIRS[cfg.fireDir].offset;
    this.maxHp = Phaser.Math.Clamp(Number(cfg.health) || PLAYER_MAX_HP, 1, 5);
    this.hp = this.maxHp;

    // Ranked run -> stamp the server-side run clock for anti-cheat (Layer 2).
    if (this.registry.get('ranked') === true) void startRun();

    this.makeTextures();

    // World + camera: a big arena (matte charcoal floor) with the camera locked
    // onto the player.
    this.physics.world.setBounds(0, 0, WORLD_SIZE, WORLD_SIZE);
    this.cameras.main.setBounds(0, 0, WORLD_SIZE, WORLD_SIZE);
    this.cameras.main.setBackgroundColor(ARENA_BG);

    // Tiled pixel-art ground (a varied random-tile patch) covering the arena.
    this.add
      .tileSprite(
        WORLD_SIZE / 2,
        WORLD_SIZE / 2,
        WORLD_SIZE,
        WORLD_SIZE,
        'floorpatch'
      )
      .setTileScale(3, 3)
      .setDepth(-10);

    // cosmetic crossroads laid over the dirt
    this.spawnRoads();

    this.player = this.physics.add.sprite(
      WORLD_SIZE / 2,
      WORLD_SIZE / 2,
      'player_walk',
      0
    );
    this.player.play('player_walk');
    // tighter hitbox than the 48px frame
    this.player.setCircle(15, 9, 9);
    this.player.setCollideWorldBounds(true);
    this.player.setDepth(10);
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);

    // Gun held at the player's side (positioned each frame in updateFacingAndMove).
    // Each weapon has its own held sprite.
    const WEAPON_TEX: Record<string, string> = {
      pistol: 'weapon',
      railgun: 'weapon_rail_gun',
      shotgun: 'weapon_shotgun',
      machinegun: 'weapon_machine_gun',
    };
    const weaponTex = WEAPON_TEX[cfg.weapon] ?? 'weapon';
    this.weaponSprite = this.add
      .image(this.player.x, this.player.y, weaponTex)
      .setScale(WEAPON_SCALE)
      .setDepth(11);
    // Longer (stocked) guns sit further forward so the stock doesn't overlap the
    // body. Scaled by the sprite's length so each weapon clears it.
    this.weaponFwd =
      WEAPON_FWD +
      (cfg.weapon === 'pistol' ? 0 : this.weaponSprite.displayWidth * 0.28);
    // The gameplay camera is zoomed for framing in setupCameras(); the HUD/weather
    // live on a separate un-zoomed camera there so the zoom doesn't distort them.

    // Seed ALL map-layout randomness by the day so the map is identical for
    // everyone that day. Math.random is patched (Phaser.Math.* + Shuffle route
    // through it) for the duration of map generation, then restored so gameplay
    // randomness (zombie spawns, etc.) stays unpredictable.
    this.obstacles = this.physics.add.staticGroup();
    this.gasCans = this.physics.add.staticGroup();
    const realRandom = Math.random;
    Math.random = makeDayRng(this.dailySeed());
    try {
      // themed "places" (farm / junkyard / graveyard / roadside / grove)
      this.spawnClusters();
      // a few stragglers in the open between clusters
      this.spawnObstacles();
      // sparse field trees
      this.spawnTrees();
      // broken cars / barrels / roadblocks ON the road
      this.spawnRoadObstacles();
      // intact + broken traffic signs on the road shoulder
      this.spawnTrafficSigns();
      // a couple standalone shootable gas cans
      this.spawnGasCans();
      // slip hazards (rain only)
      this.spawnPuddles();
      // ground scatter, placed AFTER obstacles so nothing overlaps
      this.spawnDecorations();
      // a few stray soda cans across the map (walk-over)
      this.scatterMapSodas();
      // animated fire hazards
      this.spawnFires();
    } finally {
      Math.random = realRandom;
    }
    this.buildNavGrid();

    // Collisions. We pass the arrays by reference; Arcade re-reads them each
    // step, so bullets/zombies spawned later are included automatically.
    this.physics.add.overlap(
      this.bullets,
      this.zombies,
      this.onBulletHitZombie,
      undefined,
      this
    );
    this.physics.add.overlap(
      this.player,
      this.zombies,
      this.onPlayerHitZombie,
      undefined,
      this
    );

    // Obstacles block movement (player + zombies) and absorb bullets.
    this.physics.add.collider(this.player, this.obstacles);
    this.physics.add.collider(this.zombies, this.obstacles);
    this.physics.add.overlap(
      this.bullets,
      this.obstacles,
      this.onBulletHitObstacle,
      undefined,
      this
    );
    this.physics.add.overlap(
      this.bullets,
      this.gasCans,
      this.onBulletHitGasCan,
      undefined,
      this
    );

    // Auto-fire on the weapon's cadence.
    this.time.addEvent({
      delay: this.weapon.fireRateMs,
      loop: true,
      callback: this.fire,
      callbackScope: this,
    });

    this.buildHud();
    this.setupWeather();
    this.setupAudio();

    // One reusable blood emitter; we burst it at each kill location.
    this.killFx = this.add
      .particles(0, 0, 'gore', {
        lifespan: 420,
        speed: { min: 40, max: 170 },
        angle: { min: 0, max: 360 },
        scale: { start: 1.1, end: 0 },
        alpha: { start: 0.95, end: 0 },
        emitting: false,
      })
      .setDepth(7);

    this.setupCameras();
    this.scale.on('resize', this.onResize, this);
  }

  // Zoom the gameplay camera so a consistent slice of the world is visible on every
  // device, and route the screen-fixed HUD/weather onto a second, un-zoomed camera
  // (a zoomed camera would throw scroll-factor-0 objects off-screen).
  private setupCameras(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const world = this.cameras.main;
    world.setZoom(this.viewZoom(w, h));

    const hudObjs: Phaser.GameObjects.GameObject[] = [
      this.hudPanel,
      this.scoreBig,
      this.timeText,
      this.killsText,
      this.hpBar,
      this.minimap,
    ];
    if (this.vignette) hudObjs.push(this.vignette);
    if (this.rain) hudObjs.push(this.rain);
    const hudSet = new Set<Phaser.GameObjects.GameObject>(hudObjs);

    this.hudCam = this.cameras.add(0, 0, w, h);
    this.hudCam.setScroll(0, 0);

    // World camera skips the HUD; HUD camera skips the world. Existing world objects
    // are filtered out now; future spawns (bullets, zombies, gore) are auto-ignored
    // via ADDED_TO_SCENE so we never have to touch the spawn sites.
    world.ignore(hudObjs);
    this.hudCam.ignore(this.children.list.filter((o) => !hudSet.has(o)));

    // `this.events` survives scene restarts (practice = restart after a ranked run),
    // so the listener MUST be removed on shutdown. Otherwise a stale listener from
    // the previous run -- holding the old HUD set -- ignores the freshly-built HUD on
    // the id-recycled HUD camera, hiding the minimap/score in practice mode.
    const ignoreOnHud = (o: Phaser.GameObjects.GameObject): void => {
      if (this.hudCam && !hudSet.has(o)) this.hudCam.ignore(o);
    };
    this.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, ignoreOnHud);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, ignoreOnHud);
    });
  }

  // World units visible along the shorter screen axis -> camera zoom.
  private viewZoom(w: number, h: number): number {
    return Math.min(w, h) / VIEW_MIN_UNITS;
  }

  override update(_time: number, delta: number): void {
    if (this.dead) return;
    this.elapsedMs += delta;

    this.updateFacingAndMove();
    this.updateFlowField();
    this.steerZombies();
    this.handleSpawning(delta);
    this.checkFireDamage();
    this.checkFireZombieKills();
    this.updateZombieAudio(delta);
    this.refreshHud();
    this.drawMinimap();
  }

  /* ---------------------------------------------------------------------- */
  /*  Movement & aiming                                                      */
  /* ---------------------------------------------------------------------- */

  // Direction = vector from the player's CURRENT SCREEN position to the pointer.
  // Because the camera follows the player, this works identically on desktop
  // (mouse) and mobile (touch): point/touch where you want to go, and the
  // player heads there, always moving. Releasing touch keeps the last heading.
  private updateFacingAndMove(): void {
    const cam = this.cameras.main;
    const pointer = this.input.activePointer;
    // Convert the pointer to WORLD space via the camera. This stays correct under
    // camera zoom AND at the arena edges (where the camera clamps to its bounds and
    // the player is no longer centered) -- a plain "player.x - scrollX" only holds
    // at zoom 1 and drifts near the edges, which read as a brief mis-aim.
    const wp = cam.getWorldPoint(pointer.x, pointer.y);
    const dx = wp.x - this.player.x;
    const dy = wp.y - this.player.y;

    // Deadzone (world units): if the cursor is basically on top of the player, keep
    // the last heading instead of jittering.
    if (Math.hypot(dx, dy) > 12) {
      this.facing = Math.atan2(dy, dx);
    }

    // Slip: zoom across rain puddles.
    const speed = this.onPuddle()
      ? PLAYER_SPEED * PUDDLE_SLIP_MULT
      : PLAYER_SPEED;
    this.player.setVelocity(
      Math.cos(this.facing) * speed,
      Math.sin(this.facing) * speed
    );

    // Upright sprite; just flip to face left/right by the horizontal heading.
    const hx = Math.cos(this.facing);
    if (Math.abs(hx) > FLIP_DEADZONE) this.player.setFlipX(hx < 0);

    // Hold the gun on the side it POINTS (by the aim's horizontal direction), not
    // the side it moves. This "switches hands" so the gun extends outward away
    // from the body instead of crossing it when firing left/right/back. flipY
    // keeps it upright when aiming leftwards.
    const aim = this.facing + this.fireOffset;
    const ca = Math.cos(aim);
    const sa = Math.sin(aim);
    // right hand when aiming right, left hand when aiming left
    const side = ca >= 0 ? 1 : -1;
    this.weaponSprite
      .setPosition(
        this.player.x + WEAPON_SIDE * side + ca * this.weaponFwd,
        this.player.y + WEAPON_Y + sa * this.weaponFwd
      )
      .setRotation(aim)
      .setFlipY(ca < 0);
  }

  private fire(): void {
    if (this.dead) return;
    // very dim shot per trigger pull
    this.sound.play('gun', { volume: 0.006 });
    const w = this.weapon;
    const baseDir = this.facing + this.fireOffset;

    // Muzzle = the tip of the gun barrel: the weapon sprite's actual position
    // (set each frame in updateFacingAndMove) plus forward along the aim. So
    // shots leave the gun itself, not the player's body.
    const barrel = this.weaponSprite.displayWidth / 2;
    const mx = this.weaponSprite.x + Math.cos(baseDir) * barrel;
    const my = this.weaponSprite.y + Math.sin(baseDir) * barrel;

    // One bullet per pellet (shotgun = many), each jittered within the spread cone.
    for (let i = 0; i < w.pellets; i++) {
      const jitter = Phaser.Math.DegToRad(
        Phaser.Math.FloatBetween(-w.spreadDeg / 2, w.spreadDeg / 2)
      );
      const dir = baseDir + jitter;
      const bullet = this.physics.add.image(mx, my, 'bullet');
      bullet.setDepth(5);
      bullet.setData('dmg', w.damage);
      bullet.setData('pierce', w.pierce);
      bullet.setVelocity(
        Math.cos(dir) * w.bulletSpeed,
        Math.sin(dir) * w.bulletSpeed
      );
      this.bullets.push(bullet);
      this.time.delayedCall(w.bulletLifeMs, () => this.destroyBullet(bullet));
    }

    // Muzzle flash sits just PAST the barrel tip so it reads as coming out the
    // end of the gun (works for every weapon length since `barrel` scales with it).
    const fdist = barrel + 6;
    const fx = this.weaponSprite.x + Math.cos(baseDir) * fdist;
    const fy = this.weaponSprite.y + Math.sin(baseDir) * fdist;
    const flash = this.add
      .image(fx, fy, 'flash')
      .setDepth(6)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.55);
    this.tweens.add({
      targets: flash,
      scale: 1.1,
      alpha: 0,
      duration: 80,
      onComplete: () => flash.destroy(),
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Zombies                                                                */
  /* ---------------------------------------------------------------------- */

  private handleSpawning(delta: number): void {
    this.spawnAccumulator += delta;
    // Spawn rate steps up by +1/sec every SPAWN_RAMP_EVERY seconds: 1/s -> 6/s
    // (reached after ~130s), then holds. (Scaled by the zombie spawn mult.)
    const elapsedSec = this.elapsedMs / 1000;
    const rate = Math.min(
      SPAWN_RATE_MAX,
      SPAWN_RATE_START + Math.floor(elapsedSec / SPAWN_RAMP_EVERY)
    );
    const interval = 1000 / rate / ZOMBIE.spawnMult;
    if (this.spawnAccumulator >= interval) {
      this.spawnAccumulator = 0;
      this.spawnZombie();
    }
  }

  private spawnZombie(): void {
    // Try random points on a ring around the player; accept the first that lands
    // far enough away. Near a corner the ring gets clamped to the world edge, so
    // we keep trying angles (ones pointing toward open space stay far) and fall
    // back to the farthest candidate we found.
    let best = { x: this.player.x, y: this.player.y };
    let bestDist = -1;
    for (let i = 0; i < 16; i++) {
      const angle = Math.random() * Math.PI * 2;
      const x = Phaser.Math.Clamp(
        this.player.x + Math.cos(angle) * SPAWN_RING_RADIUS,
        20,
        WORLD_SIZE - 20
      );
      const y = Phaser.Math.Clamp(
        this.player.y + Math.sin(angle) * SPAWN_RING_RADIUS,
        20,
        WORLD_SIZE - 20
      );
      const d = Phaser.Math.Distance.Between(
        x,
        y,
        this.player.x,
        this.player.y
      );
      if (d >= MIN_SPAWN_DIST) {
        best = { x, y };
        break;
      }
      if (d > bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }

    const t: ZType = Math.random() < BIG_ZOMBIE_CHANCE ? Z_BIG : Z_SKINNY;
    const zombie = this.physics.add.sprite(best.x, best.y, t.anim, 0);
    // desync the herd
    zombie.play({ key: t.anim, startFrame: Phaser.Math.Between(0, 3) });
    zombie.setDepth(8);
    zombie.setScale(t.scale);
    zombie.setCircle(t.circle, 24 - t.circle, 24 - t.circle);
    zombie.setData('hp', t.hp);
    zombie.setData('contact', t.contact);
    zombie.setData('speed', t.speed);
    // big zombies are worth more
    zombie.setData('points', t.points);
    // Per-zombie weave so they DON'T all single-file the optimal path. Each gets
    // its own amplitude/frequency/phase -> the horde spreads across angles (and
    // some wander noticeably off the best route).
    zombie.setData('wAmp', Phaser.Math.FloatBetween(0.25, 0.65));
    zombie.setData('wFreq', Phaser.Math.FloatBetween(0.001, 0.0026));
    zombie.setData('wPhase', Math.random() * Math.PI * 2);
    // Committed heading + when it next re-routes (decided immediately frame 1).
    zombie.setData(
      'heading',
      Math.atan2(this.player.y - best.y, this.player.x - best.x)
    );
    zombie.setData('decideAt', 0);
    this.zombies.push(zombie);
  }

  // Each frame, steer every zombie one step "downhill" along the flow field so
  // they route AROUND crates instead of bunching against them.
  private steerZombies(): void {
    // gentle speed-up over time
    const ramp = Math.min((this.elapsedMs / 1000) * 1.2, 45);
    const now = this.time.now;
    for (const z of this.zombies) {
      const speed = (Number(z.getData('speed')) || ZOMBIE.speed) + ramp;
      // Commit to a heading; only re-route when this zombie's own random timer
      // fires. So jittering near a barrier can't reset their direction every frame
      // -- they hold course and re-decide on their own staggered schedule.
      let heading = Number(z.getData('heading')) || 0;
      if (now >= (Number(z.getData('decideAt')) || 0)) {
        const target = this.flowTarget(z.x, z.y);
        heading = Math.atan2(target.y - z.y, target.x - z.x);
        z.setData('heading', heading);
        z.setData(
          'decideAt',
          now + Phaser.Math.Between(ZOMBIE_REDECIDE_MIN, ZOMBIE_REDECIDE_MAX)
        );
      }
      // Per-zombie weave: oscillating offset off the heading (averages to zero so
      // they still reach you, but spread out / arrive from varied angles).
      const wander =
        (Number(z.getData('wAmp')) || 0) *
        Math.sin(
          this.elapsedMs * (Number(z.getData('wFreq')) || 0) +
            (Number(z.getData('wPhase')) || 0)
        );
      const angle = heading + wander;
      const vx = Math.cos(angle);
      z.setVelocity(vx * speed, Math.sin(angle) * speed);
      // Upright; flip to face the player left/right (no spinning).
      if (Math.abs(vx) > FLIP_DEADZONE) z.setFlipX(vx < 0);
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Pathfinding (flow field)                                               */
  /* ---------------------------------------------------------------------- */

  private idx(col: number, row: number): number {
    return row * this.navCols + col;
  }

  private toCol(x: number): number {
    return Phaser.Math.Clamp(Math.floor(x / NAV_CELL), 0, this.navCols - 1);
  }

  private toRow(y: number): number {
    return Phaser.Math.Clamp(Math.floor(y / NAV_CELL), 0, this.navRows - 1);
  }

  private cellCenter(col: number, row: number): { x: number; y: number } {
    return {
      x: col * NAV_CELL + NAV_CELL / 2,
      y: row * NAV_CELL + NAV_CELL / 2,
    };
  }

  // Rasterize the static crate layout into a blocked/free grid (done once).
  private buildNavGrid(): void {
    this.navCols = Math.ceil(WORLD_SIZE / NAV_CELL);
    this.navRows = Math.ceil(WORLD_SIZE / NAV_CELL);
    this.blocked = new Array(this.navCols * this.navRows).fill(false);
    this.dist = new Array(this.navCols * this.navRows).fill(Infinity);

    for (const p of this.solids) {
      const minCol = this.toCol(p.x - p.half);
      const maxCol = this.toCol(p.x + p.half);
      const minRow = this.toRow(p.y - p.half);
      const maxRow = this.toRow(p.y + p.half);
      for (let row = minRow; row <= maxRow; row++) {
        for (let col = minCol; col <= maxCol; col++) {
          this.blocked[this.idx(col, row)] = true;
        }
      }
    }
  }

  // Recompute the distance-to-player field, but only when the player moves to a
  // new grid cell (cheap BFS, but no need to redo it every frame).
  private updateFlowField(): void {
    const pc = this.toCol(this.player.x);
    const pr = this.toRow(this.player.y);
    if (pc === this.fieldCol && pr === this.fieldRow) return;
    // Don't thrash the field when the player jitters across a boundary.
    if (this.fieldCol !== -1 && this.time.now < this.fieldComputeAt) return;
    this.fieldComputeAt = this.time.now + FIELD_RECOMPUTE_MIN_MS;
    this.fieldCol = pc;
    this.fieldRow = pr;
    this.computeField(pc, pr);
  }

  // Marks the cells covered by every active fire so the field routes around them.
  private rebuildFireBlocked(): void {
    if (this.fireBlocked.length !== this.blocked.length) {
      this.fireBlocked = new Array(this.blocked.length).fill(false);
    } else {
      this.fireBlocked.fill(false);
    }
    for (const f of this.fireSpots) {
      const minCol = this.toCol(f.x - f.r);
      const maxCol = this.toCol(f.x + f.r);
      const minRow = this.toRow(f.y - f.r);
      const maxRow = this.toRow(f.y + f.r);
      for (let row = minRow; row <= maxRow; row++) {
        for (let col = minCol; col <= maxCol; col++) {
          this.fireBlocked[this.idx(col, row)] = true;
        }
      }
    }
  }

  // BFS outward from the player's cell across free cells (4-connectivity).
  private computeField(startCol: number, startRow: number): void {
    this.rebuildFireBlocked(); // fire is a moving obstacle for pathfinding
    this.dist.fill(Infinity);

    // If the player stands on a blocked cell (edge case), seed from the nearest
    // free neighbor so the field is still usable.
    let sc = startCol;
    let sr = startRow;
    if (this.blocked[this.idx(sc, sr)]) {
      const free = this.nearestFreeCell(sc, sr);
      sc = free.col;
      sr = free.row;
    }

    const queue = [this.idx(sc, sr)];
    this.dist[this.idx(sc, sr)] = 0;
    let head = 0;
    const steps: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    while (head < queue.length) {
      const cell = queue[head++] ?? 0;
      const col = cell % this.navCols;
      const row = Math.floor(cell / this.navCols);
      const d = (this.dist[cell] ?? 0) + 1;
      for (const [dc, dr] of steps) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nr < 0 || nc >= this.navCols || nr >= this.navRows)
          continue;
        const ni = this.idx(nc, nr);
        if (
          this.blocked[ni] ||
          this.fireBlocked[ni] ||
          this.dist[ni] !== Infinity
        )
          continue;
        this.dist[ni] = d;
        queue.push(ni);
      }
    }
  }

  private nearestFreeCell(
    col: number,
    row: number
  ): { col: number; row: number } {
    for (let r = 1; r < Math.max(this.navCols, this.navRows); r++) {
      for (let dc = -r; dc <= r; dc++) {
        for (let dr = -r; dr <= r; dr++) {
          const nc = col + dc;
          const nr = row + dr;
          if (nc < 0 || nr < 0 || nc >= this.navCols || nr >= this.navRows)
            continue;
          if (!this.blocked[this.idx(nc, nr)]) return { col: nc, row: nr };
        }
      }
    }
    return { col, row };
  }

  // Given a zombie position, return the world point it should move toward: the
  // neighboring cell with the lowest distance-to-player (i.e. one step downhill).
  private flowTarget(x: number, y: number): { x: number; y: number } {
    const zc = this.toCol(x);
    const zr = this.toRow(y);

    // Close to the player, or no valid field here -> just home in directly.
    if (
      Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) <
      NAV_CELL * 1.6
    ) {
      return { x: this.player.x, y: this.player.y };
    }
    const here = this.dist[this.idx(zc, zr)] ?? Infinity;
    if (here === Infinity) return { x: this.player.x, y: this.player.y };

    let bestDist = here;
    let bestCol = zc;
    let bestRow = zr;
    const neighbors: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];
    for (const [dc, dr] of neighbors) {
      const nc = zc + dc;
      const nr = zr + dr;
      if (nc < 0 || nr < 0 || nc >= this.navCols || nr >= this.navRows)
        continue;
      const nidx = this.idx(nc, nr);
      if (this.blocked[nidx] || this.fireBlocked[nidx]) continue; // avoid fire too
      // For diagonals, don't cut through a blocked/fire corner.
      if (dc !== 0 && dr !== 0) {
        if (
          this.blocked[this.idx(zc + dc, zr)] ||
          this.fireBlocked[this.idx(zc + dc, zr)] ||
          this.blocked[this.idx(zc, zr + dr)] ||
          this.fireBlocked[this.idx(zc, zr + dr)]
        )
          continue;
      }
      const nd = this.dist[nidx] ?? Infinity;
      if (nd < bestDist) {
        bestDist = nd;
        bestCol = nc;
        bestRow = nr;
      }
    }

    if (bestCol === zc && bestRow === zr)
      return { x: this.player.x, y: this.player.y };
    return this.cellCenter(bestCol, bestRow);
  }

  /* ---------------------------------------------------------------------- */
  /*  Obstacles                                                              */
  /* ---------------------------------------------------------------------- */

  // Scatter individual, NON-touching crates around the arena as cover. Each is a
  // discrete obstacle (so distinct sprites can drop in later without overlap).
  // Later this becomes the seeded, themed daily map layout (Step 4).
  private spawnObstacles(): void {
    const margin = CRATE_SIZE;
    const center = WORLD_SIZE / 2;

    let placed = 0;
    let attempts = 0;
    while (placed < OBSTACLE_COUNT && attempts < OBSTACLE_COUNT * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(margin, WORLD_SIZE - margin);
      const y = Phaser.Math.Between(margin, WORLD_SIZE - margin);

      // Don't box the player in at spawn.
      if (
        Phaser.Math.Distance.Between(x, y, center, center) < SPAWN_CLEAR_RADIUS
      )
        continue;

      // Reject if it would overlap anything already placed (no touching sprites).
      if (!this.canPlace(x, y, OBSTACLE_RADIUS)) continue;

      // Random apocalypse object (barrel / tree / hay bale), scaled up from its
      // 16px pixel art with a matching collision body.
      const tex =
        OBSTACLE_TEXTURES[
          Phaser.Math.Between(0, OBSTACLE_TEXTURES.length - 1)
        ] ?? 'barrel';
      const obj = this.obstacles.create(x, y, tex);
      obj.setDepth(1).setScale(OBSTACLE_SCALE);
      obj.refreshBody();
      this.solids.push({ x, y, half: OBSTACLE_HALF });
      this.placed.push({ x, y, r: OBSTACLE_RADIUS });
      placed += 1;
    }

    // Recompute static body positions/sizes after placement.
    this.obstacles.refresh();
  }

  // Per-day seed from the daily challenge (falls back to 1 offline/practice).
  private dailySeed(): number {
    const daily = this.registry.get('daily');
    const day = typeof daily?.dayNumber === 'number' ? daily.dayNumber : 1;
    // spread consecutive days apart
    return Math.imul(day || 1, 0x9e3779b1) >>> 0;
  }

  // A cosmetic crossroads (no collision): a vertical + horizontal road from the
  // modular tileset, with a clean asphalt junction and a manhole at the centre.
  private spawnRoads(): void {
    const cx = WORLD_SIZE / 2;
    const cy = WORLD_SIZE / 2;

    // Vertical road tiles down the world; horizontal road tiles across it.
    this.add
      .tileSprite(cx, cy, ROAD_W, WORLD_SIZE, 'road_v')
      .setTileScale(ROAD_SCALE)
      .setDepth(-9);
    this.add
      .tileSprite(cx, cy, WORLD_SIZE, ROAD_W, 'road_h')
      .setTileScale(ROAD_SCALE)
      .setDepth(-9);
    // Plain asphalt patch hides the messy overlap, then a manhole anchors it.
    this.add
      .tileSprite(cx, cy, ROAD_W, ROAD_W, 'road_fill')
      .setTileScale(ROAD_SCALE)
      .setDepth(-8);
    this.add.image(cx, cy, 'manhole').setScale(ROAD_SCALE).setDepth(-7);
  }

  // True if (x,y) within r falls on either road band (so props stay off roads).
  private onRoad(x: number, y: number, r: number): boolean {
    const c = WORLD_SIZE / 2;
    return Math.abs(x - c) < ROAD_HALF + r || Math.abs(y - c) < ROAD_HALF + r;
  }

  // Solid obstacles ON the road so it isn't a clear runway: broken-down cars,
  // hazard barrels, and a few roadblock fences. They feed the nav grid (built
  // after) so zombies path around them.
  private spawnRoadObstacles(): void {
    const center = WORLD_SIZE / 2;
    type RoadProp = {
      tex: string;
      scale: number;
      half: number;
      radius: number;
      count: number;
    };
    const props: RoadProp[] = [
      {
        tex: 'wreck',
        scale: WRECK_SIZE / WRECK_TEX_W,
        half: WRECK_HALF,
        radius: WRECK_PLACE_RADIUS,
        count: 3,
      },
      {
        tex: 'barrel',
        scale: OBSTACLE_SCALE,
        half: OBSTACLE_HALF,
        radius: OBSTACLE_RADIUS,
        count: 3,
      },
      {
        tex: 'fence',
        scale: OBSTACLE_SCALE,
        half: OBSTACLE_HALF,
        radius: OBSTACLE_RADIUS,
        count: 2,
      },
      {
        tex: 'road_block',
        scale: ROADBLOCK_SCALE,
        half: ROADBLOCK_HALF,
        radius: ROADBLOCK_RADIUS,
        count: Phaser.Math.Between(1, 2),
      },
    ];
    for (const pr of props) {
      let made = 0;
      let attempts = 0;
      while (made < pr.count && attempts < pr.count * 60) {
        attempts += 1;
        const vertical = Math.random() < 0.5;
        const lane = Phaser.Math.Between(-ROAD_HALF + 22, ROAD_HALF - 22);
        const along = Phaser.Math.Between(180, WORLD_SIZE - 180);
        const x = vertical ? center + lane : along;
        const y = vertical ? along : center + lane;
        if (
          Phaser.Math.Distance.Between(x, y, center, center) <
          SPAWN_CLEAR_RADIUS + 40
        )
          continue;
        if (!this.clearOfPlaced(x, y, pr.radius)) continue;

        const tex =
          pr.tex === 'wreck'
            ? (WRECK_TEXTURES[
                Phaser.Math.Between(0, WRECK_TEXTURES.length - 1)
              ] ?? 'wreck')
            : pr.tex;
        const obj = this.obstacles.create(x, y, tex);
        obj.setDepth(1).setScale(pr.scale);
        if (pr.tex === 'wreck') obj.setFlipX(Math.random() < 0.5);
        obj.refreshBody();
        this.solids.push({ x, y, half: pr.half });
        this.placed.push({ x, y, r: pr.radius });
        made += 1;
      }
    }
  }

  // Traffic signs just OFF the road shoulder: intact ones near the edge, broken
  // ones knocked farther out into the dirt. Solid (thin pole), so zombies path
  // around them too.
  private spawnTrafficSigns(): void {
    const center = WORLD_SIZE / 2;
    // [texture, perpendicular distance from the centerline] -- broken sits farther off.
    const signs: [string, number][] = [
      ['traffic_sign', ROAD_HALF + 30],
      ['traffic_sign', ROAD_HALF + 34],
      ['broken_traffic_sign', ROAD_HALF + 90],
      ['broken_traffic_sign', ROAD_HALF + 96],
    ];
    for (const [tex, dist] of signs) {
      let placed = false;
      for (let attempts = 0; attempts < 60 && !placed; attempts++) {
        const vertical = Math.random() < 0.5;
        const side = Math.random() < 0.5 ? -1 : 1;
        const along = Phaser.Math.Between(180, WORLD_SIZE - 180);
        const x = vertical ? center + side * dist : along;
        const y = vertical ? along : center + side * dist;
        if (
          Phaser.Math.Distance.Between(x, y, center, center) <
          SPAWN_CLEAR_RADIUS + 40
        )
          continue;
        if (!this.clearOfPlaced(x, y, SIGN_HALF + 14)) continue;
        const obj = this.obstacles.create(x, y, tex);
        obj
          .setDepth(2)
          .setScale(SIGN_SCALE)
          .setFlipX(Math.random() < 0.5);
        obj.refreshBody();
        this.solids.push({ x, y, half: SIGN_HALF });
        this.placed.push({ x, y, r: SIGN_HALF + 14 });
        placed = true;
      }
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Themed clusters -- "places" instead of uniform scatter                 */
  /* ---------------------------------------------------------------------- */

  private spawnClusters(): void {
    const count = Phaser.Math.Between(3, 5);
    // Always include the two building landmarks; fill the rest from the set.
    const extras = ['junkyard', 'graveyard', 'grove'];
    Phaser.Utils.Array.Shuffle(extras);
    const themes = [
      'farm',
      'roadside',
      ...extras.slice(0, Math.max(0, count - 2)),
    ];
    Phaser.Utils.Array.Shuffle(themes);

    const centers: { x: number; y: number }[] = [];
    for (const theme of themes) {
      const c = this.pickClusterCenter(centers);
      if (!c) continue;
      centers.push(c);
      this.buildCluster(theme, c.x, c.y);
    }
  }

  // A spot for a cluster: off the road, off the spawn area, spaced from others.
  private pickClusterCenter(
    existing: { x: number; y: number }[]
  ): { x: number; y: number } | null {
    const center = WORLD_SIZE / 2;
    for (let i = 0; i < 160; i++) {
      const x = Phaser.Math.Between(260, WORLD_SIZE - 260);
      const y = Phaser.Math.Between(260, WORLD_SIZE - 260);
      if (
        Phaser.Math.Distance.Between(x, y, center, center) <
        SPAWN_CLEAR_RADIUS + 150
      )
        continue;
      if (this.onRoad(x, y, 130)) continue;
      if (
        existing.some((e) => Phaser.Math.Distance.Between(x, y, e.x, e.y) < 420)
      )
        continue;
      return { x, y };
    }
    return null;
  }

  private buildCluster(theme: string, cx: number, cy: number): void {
    if (theme === 'farm') this.clusterFarm(cx, cy);
    else if (theme === 'roadside') this.clusterRoadside(cx, cy);
    else if (theme === 'junkyard') this.clusterJunkyard(cx, cy);
    else if (theme === 'graveyard') this.clusterGraveyard(cx, cy);
    else if (theme === 'grove') this.clusterGrove(cx, cy);
  }

  /* --- placement helpers --- */

  // Solid prop, only if the spot is open + off the road. Returns success.
  private placeProp(
    tex: string,
    x: number,
    y: number,
    scale: number,
    half: number,
    radius: number,
    flipX = false
  ): boolean {
    if (x < 50 || x > WORLD_SIZE - 50 || y < 50 || y > WORLD_SIZE - 50)
      return false;
    if (this.onRoad(x, y, radius) || !this.clearOfPlaced(x, y, radius))
      return false;
    const o = this.obstacles.create(x, y, tex);
    o.setDepth(1).setScale(scale).setFlipX(flipX);
    o.refreshBody();
    if (tex === 'tree' || tex === 'group_of_trees')
      this.roundFoliageBody(o, half);
    this.solids.push({ x, y, half });
    this.placed.push({ x, y, r: radius });
    return true;
  }

  // Non-solid ground decoration (walk-over), e.g. graveyard tombstones.
  private placeDeco(
    tex: string,
    x: number,
    y: number,
    scale: number,
    radius: number
  ): void {
    if (this.onRoad(x, y, radius) || !this.clearOfPlaced(x, y, radius)) return;
    this.add.image(x, y, tex).setDepth(-5).setScale(scale).setAlpha(0.92);
    this.placed.push({ x, y, r: radius });
  }

  // Deliberately-positioned solid set piece (no road/overlap rejection -- the
  // cluster layouts hand-place these so they don't clash). Collider matches the
  // scaled sprite, so the player can't walk across it.
  private placeSolid(
    tex: string,
    x: number,
    y: number,
    scale: number,
    half: number,
    flipX = false
  ): void {
    const o = this.obstacles.create(x, y, tex);
    o.setDepth(2).setScale(scale).setFlipX(flipX);
    o.refreshBody();
    if (tex === 'tree' || tex === 'group_of_trees')
      this.roundFoliageBody(o, half);
    this.solids.push({ x, y, half });
    this.placed.push({ x, y, r: half + 8 });
  }

  // Foliage (individual trees + the dense grove clump) has a wide canopy but should
  // only block at its base. The auto-fitted static body is the full SQUARE of the
  // scaled sprite, so its corners jut past the round canopy in open ground -- and for
  // the grove clump the square (~134px) is wider than the intended `half` footprint,
  // squeezing the gaps to the ring trees until the player can't fit and WEDGES. Swap
  // in a ROUND body sized to `half`, centered on the sprite: it matches what you see,
  // and a circle always lets the player slide past instead of catching on a corner.
  private roundFoliageBody(
    o: Phaser.Physics.Arcade.Sprite,
    half: number
  ): void {
    const body = o.body as Phaser.Physics.Arcade.StaticBody;
    const off = Math.max(0, o.displayWidth / 2 - half);
    body.setCircle(half, off, off);
  }

  // Litter a soda can or two (walk-over) on the gas-station forecourt.
  private scatterSodas(cx: number, cy: number): void {
    const offs: [number, number][] = [
      [-62, 124],
      [56, 118],
      [-18, 168],
      [40, 158],
    ];
    Phaser.Utils.Array.Shuffle(offs);
    // put at most 2 for now so it isnt too much
    const n = Phaser.Math.Between(1, 2);
    for (let i = 0; i < n; i++) {
      const [dx, dy] = offs[i] ?? [0, 130];
      const tex =
        SODA_TEXTURES[Phaser.Math.Between(0, SODA_TEXTURES.length - 1)] ??
        'soda1';
      this.add
        .image(cx + dx, cy + dy, tex)
        .setDepth(-4)
        .setScale(SODA_SCALE);
    }
  }

  // A few stray soda cans scattered randomly across the map (walk-over litter).
  private scatterMapSodas(): void {
    const center = WORLD_SIZE / 2;
    const target = Phaser.Math.Between(2, 4);
    let made = 0;
    let attempts = 0;
    while (made < target && attempts < target * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(120, WORLD_SIZE - 120);
      const y = Phaser.Math.Between(120, WORLD_SIZE - 120);
      if (
        Phaser.Math.Distance.Between(x, y, center, center) < SPAWN_CLEAR_RADIUS
      )
        continue;
      if (this.onRoad(x, y, 20) || !this.clearOfPlaced(x, y, 26)) continue;
      const tex =
        SODA_TEXTURES[Phaser.Math.Between(0, SODA_TEXTURES.length - 1)] ??
        'soda1';
      this.add.image(x, y, tex).setDepth(-4).setScale(SODA_SCALE);
      this.placed.push({ x, y, r: 18 });
      made += 1;
    }
  }

  // A building landmark (always placed; clusters are spaced so they don't clash).
  // The visual is an image; collision is an invisible box covering nearly the
  // whole footprint (roof included) so the player can't walk onto it.
  private placeBuilding(tex: string, x: number, y: number): void {
    const t = BUILDINGS.find((b) => b.tex === tex);
    if (!t) return;
    const dispH = (t.disp * t.h) / t.w;
    const bx = Phaser.Math.Clamp(x, t.disp / 2, WORLD_SIZE - t.disp / 2);
    const by = Phaser.Math.Clamp(y, dispH / 2, WORLD_SIZE - dispH / 2);
    this.add
      .image(bx, by, tex)
      .setScale(t.disp / t.w)
      .setDepth(2);
    const colW = t.disp * 0.9;
    const colH = dispH * 0.96;
    const colY = by + dispH * 0.01;
    this.obstacles
      .create(bx, colY, 'flash')
      .setVisible(false)
      .setDisplaySize(colW, colH)
      .refreshBody();
    this.solids.push({ x: bx, y: colY, half: Math.min(colW, colH) / 2 });
    this.placed.push({ x: bx, y: by, r: (Math.max(t.disp, dispH) / 2) * 1.05 });
  }

  private placeGasCanAt(x: number, y: number): void {
    if (this.onRoad(x, y, 30) || !this.clearOfPlaced(x, y, 30)) return;
    const can = this.gasCans.create(x, y, 'gas_can');
    can.setScale(GAS_CAN_SCALE).setDepth(3).refreshBody();
    this.placed.push({ x, y, r: 30 });
  }

  /* --- the five themes --- */

  private clusterFarm(cx: number, cy: number): void {
    this.placeBuilding('barn_red', cx, cy);
    // hay stacked beside the barn (a neat 2x2) -- all walk-around, nothing enclosed
    for (let i = 0; i < 4; i++) {
      this.placeProp(
        'haybale',
        cx + 120 + (i % 2) * 56,
        cy - 28 + Math.floor(i / 2) * 56,
        OBSTACLE_SCALE,
        OBSTACLE_HALF,
        OBSTACLE_RADIUS - 6
      );
    }
    this.placeProp(
      'scarecrow',
      cx - 120,
      cy + 90,
      OBSTACLE_SCALE,
      OBSTACLE_HALF,
      OBSTACLE_RADIUS
    );
    // higher up than the barn so there's a walkable gap between the two hitboxes
    this.placeProp(
      'scarecrow',
      cx - 60,
      cy - 170,
      OBSTACLE_SCALE,
      OBSTACLE_HALF,
      OBSTACLE_RADIUS
    );
    this.placeProp(
      'tree',
      cx + 130,
      cy + 130,
      OBSTACLE_SCALE,
      OBSTACLE_HALF,
      OBSTACLE_RADIUS
    );
    // a tractor parked in front of the barn (solid -- can't drive/walk through it)
    this.placeSolid('tractor', cx, cy + 160, TRACTOR_SCALE, TRACTOR_HALF);
  }

  private clusterRoadside(cx: number, cy: number): void {
    this.placeBuilding('gas', cx, cy);
    // two fuel pumps side by side on the forecourt (in front of the station)
    this.placeSolid(
      'gas_pump',
      cx - 30,
      cy + 135,
      GAS_PUMP_SCALE,
      GAS_PUMP_HALF
    );
    this.placeSolid(
      'gas_pump',
      cx + 30,
      cy + 135,
      GAS_PUMP_SCALE,
      GAS_PUMP_HALF
    );
    // soda-can litter on the ground around the forecourt (walk-over)
    this.scatterSodas(cx, cy);
    this.placeSolid('barrel', cx - 150, cy + 20, OBSTACLE_SCALE, OBSTACLE_HALF);
    this.placeSolid('barrel', cx - 150, cy - 35, OBSTACLE_SCALE, OBSTACLE_HALF);
    this.placeGasCanAt(cx + 150, cy - 40);
  }

  private clusterJunkyard(cx: number, cy: number): void {
    const wscale = WRECK_SIZE / WRECK_TEX_W;
    const offs: [number, number][] = [
      [0, 0],
      [85, 45],
      [-65, 60],
      [35, -75],
    ];
    for (const [dx, dy] of offs) {
      const wtex =
        WRECK_TEXTURES[Phaser.Math.Between(0, WRECK_TEXTURES.length - 1)] ??
        'wreck';
      this.placeProp(
        wtex,
        cx + dx,
        cy + dy,
        wscale,
        WRECK_HALF,
        WRECK_PLACE_RADIUS,
        Math.random() < 0.5
      );
    }
    for (let i = 0; i < 3; i++) {
      this.placeProp(
        'barrel',
        cx - 120 + i * 60,
        cy + 120,
        OBSTACLE_SCALE,
        OBSTACLE_HALF,
        OBSTACLE_RADIUS
      );
    }
    this.placeGasCanAt(cx - 35, cy - 35);
    this.placeGasCanAt(cx + 95, cy + 95);
  }

  private clusterGraveyard(cx: number, cy: number): void {
    // tombstones in tidy rows (walk-over decorations) -- a cleared plot, no fence
    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 4; col++) {
        this.placeDeco(
          'tombstone',
          cx - 90 + col * 58,
          cy - 55 + r * 55,
          3,
          24
        );
      }
    }
    this.placeProp(
      'tree',
      cx + 150,
      cy - 100,
      OBSTACLE_SCALE,
      OBSTACLE_HALF,
      OBSTACLE_RADIUS
    );
    this.placeProp(
      'tree',
      cx - 150,
      cy + 110,
      OBSTACLE_SCALE,
      OBSTACLE_HALF,
      OBSTACLE_RADIUS
    );
  }

  private clusterGrove(cx: number, cy: number): void {
    // a dense group-of-trees clump at the heart of the grove (solid -- no walking
    // through it), ringed by individual trees pushed out so they don't overlap.
    this.placeSolid('group_of_trees', cx, cy, TREES_SCALE, TREES_HALF);
    const offs: [number, number][] = [
      [120, 40],
      [-110, 60],
      [55, -120],
      [-80, -95],
      [130, -40],
    ];
    for (const [dx, dy] of offs) {
      this.placeProp(
        'tree',
        cx + dx,
        cy + dy,
        OBSTACLE_SCALE,
        OBSTACLE_HALF,
        OBSTACLE_RADIUS - 8
      );
    }
  }

  private spawnTrees(): void {
    let made = 0;
    let attempts = 0;
    while (made < TREE_COUNT && attempts < TREE_COUNT * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(CRATE_SIZE, WORLD_SIZE - CRATE_SIZE);
      const y = Phaser.Math.Between(CRATE_SIZE, WORLD_SIZE - CRATE_SIZE);
      const c = WORLD_SIZE / 2;
      if (Phaser.Math.Distance.Between(x, y, c, c) < SPAWN_CLEAR_RADIUS)
        continue;
      if (!this.canPlace(x, y, OBSTACLE_RADIUS)) continue;

      const o = this.obstacles.create(x, y, 'tree');
      o.setDepth(1).setScale(OBSTACLE_SCALE).refreshBody();
      this.roundFoliageBody(o, OBSTACLE_HALF);
      this.solids.push({ x, y, half: OBSTACLE_HALF });
      this.placed.push({ x, y, r: OBSTACLE_RADIUS });
      made += 1;
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Collisions                                                             */
  /* ---------------------------------------------------------------------- */

  private onBulletHitObstacle(o1: ArcadeObj): void {
    // o1 is the bullet (overlap order: bullets array first). Crates absorb it.
    if (o1 instanceof Phaser.GameObjects.GameObject) this.destroyBullet(o1);
  }

  private onBulletHitZombie(o1: ArcadeObj, o2: ArcadeObj): void {
    if (
      !(o1 instanceof Phaser.GameObjects.GameObject) ||
      !(o2 instanceof Phaser.GameObjects.GameObject)
    ) {
      return;
    }
    // o1 is from the bullets array, o2 from the zombies array (overlap order).

    // Each bullet remembers which zombies it already hit, so a piercing shot
    // doesn't keep damaging the same zombie every frame it overlaps it.
    const prior = o1.getData('hits');
    const hits =
      prior instanceof Set ? prior : new Set<Phaser.GameObjects.GameObject>();
    if (!(prior instanceof Set)) o1.setData('hits', hits);
    if (hits.has(o2)) return;
    hits.add(o2);
    // play the hitmarker sound on any connecting bullet
    this.sound.play('hitmarker', { volume: 0.22 });

    const dmg = Number(o1.getData('dmg')) || 1;
    const hp = Number(o2.getData('hp')) - dmg;
    if (hp <= 0) {
      this.awardKill(o2);
    } else {
      o2.setData('hp', hp);
      // Quick red flash so non-lethal hits register.
      if (o2 instanceof Phaser.Physics.Arcade.Sprite) {
        o2.setTint(0xff7777);
        this.time.delayedCall(60, () => {
          if (o2.active) o2.clearTint();
        });
      }
    }

    // Pierce: bullet survives until it has punched through `pierce` zombies.
    const pierce = Number(o1.getData('pierce')) || 0;
    if (pierce > 0) {
      o1.setData('pierce', pierce - 1);
    } else {
      this.destroyBullet(o1);
    }
  }

  private onPlayerHitZombie(_player: ArcadeObj, zombie: ArcadeObj): void {
    const contact =
      zombie instanceof Phaser.GameObjects.GameObject
        ? Number(zombie.getData('contact'))
        : 0;
    this.damagePlayer(contact || 1);
  }

  // Shared damage path (zombie contact, fire, etc.) with i-frames + feedback.
  private damagePlayer(amount: number): void {
    if (this.dead || this.time.now < this.invulnUntil) return;
    this.hp -= amount;
    this.invulnUntil = this.time.now + INVULN_MS;

    // Quick flash + screen shake so the hit reads clearly.
    this.player.setTint(0xff4444);
    this.time.delayedCall(120, () => this.player.clearTint());
    this.cameras.main.shake(110, 0.004);
    // hit sound on EVERY hit, including the one that ends the game
    this.sound.play('hurt', { volume: 0.45 });

    if (this.hp <= 0) this.die();
  }

  /* ---------------------------------------------------------------------- */
  /*  Fire hazards                                                           */
  /* ---------------------------------------------------------------------- */

  // Scatter animated fires (each = a flame emitter + rising smoke). Recorded as
  // damage hazards.
  private spawnFires(): void {
    const margin = 80;
    const center = WORLD_SIZE / 2;
    let made = 0;
    let attempts = 0;
    while (made < FIRE_COUNT && attempts < FIRE_COUNT * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(margin, WORLD_SIZE - margin);
      const y = Phaser.Math.Between(margin, WORLD_SIZE - margin);
      if (
        Phaser.Math.Distance.Between(x, y, center, center) < SPAWN_CLEAR_RADIUS
      )
        continue;
      if (!this.canPlace(x, y, FIRE_PLACE_RADIUS)) continue;

      const fire = this.createFire(x, y);
      this.placed.push({ x, y, r: FIRE_PLACE_RADIUS });
      // Harm radius = the flame's own footprint + the player's hitbox, so any
      // touch (not just dead-center) burns.
      this.fireSpots.push({ x, y, r: fire.displayWidth * 0.42 + 14 });
      made += 1;
    }
  }

  private createFire(x: number, y: number): Phaser.GameObjects.Sprite {
    // Animated tileset fire (looping explosion frames, tinted orange so it reads
    // as flame). Each fire gets a random start frame, speed and size so they all
    // flicker differently.
    const fire = this.add
      .sprite(x, y, 'fire_anim', 0)
      .play({ key: 'fire_anim', startFrame: Phaser.Math.Between(0, 2) })
      .setScale(FIRE_SCALE * Phaser.Math.FloatBetween(0.8, 1.2))
      .setTint(0xff7a1a)
      .setDepth(7);
    // vary flicker speed
    fire.anims.timeScale = Phaser.Math.FloatBetween(0.55, 1.1);
    return fire;
  }

  // Scatter shootable gas cans (off-road, not overlapping other props).
  private spawnGasCans(): void {
    let made = 0;
    let attempts = 0;
    while (made < GAS_CAN_COUNT && attempts < GAS_CAN_COUNT * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(60, WORLD_SIZE - 60);
      const y = Phaser.Math.Between(60, WORLD_SIZE - 60);
      if (
        Phaser.Math.Distance.Between(x, y, WORLD_SIZE / 2, WORLD_SIZE / 2) <
        SPAWN_CLEAR_RADIUS
      )
        continue;
      if (!this.canPlace(x, y, 30)) continue;
      const can = this.gasCans.create(x, y, 'gas_can');
      can.setScale(GAS_CAN_SCALE).setDepth(3).refreshBody();
      this.placed.push({ x, y, r: 30 });
      made += 1;
    }
  }

  // Bullet hit a gas can -> absorb the bullet, blow it up.
  private onBulletHitGasCan(o1: ArcadeObj, o2: ArcadeObj): void {
    if (o1 instanceof Phaser.GameObjects.GameObject) this.destroyBullet(o1);
    if (o2 instanceof Phaser.Physics.Arcade.Sprite && o2.active) {
      const x = o2.x;
      const y = o2.y;
      o2.destroy();
      this.explodeGasCan(x, y);
    }
  }

  // Flash + shake, then leave a big lingering fire that burns the player on contact.
  private explodeGasCan(x: number, y: number): void {
    this.sound.play('explosion', { volume: 0.5 });
    this.cameras.main.shake(150, 0.005);
    const flash = this.add
      .image(x, y, 'flash')
      .setTint(0xffae42)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9)
      .setScale(0.6);
    this.tweens.add({
      targets: flash,
      scale: 4.5,
      alpha: 0,
      duration: 280,
      onComplete: () => flash.destroy(),
    });

    const fire = this.createFire(x, y);
    fire.setScale(fire.scale * GAS_CAN_FIRE_MULT);
    this.fireSpots.push({ x, y, r: fire.displayWidth * 0.42 + 14 });
    // force the flow field to recompute so zombies route around it
    this.fieldCol = -1;
  }

  private checkFireDamage(): void {
    if (this.time.now < this.invulnUntil) return;
    for (const f of this.fireSpots) {
      if (
        Phaser.Math.Distance.Between(this.player.x, this.player.y, f.x, f.y) <
        f.r
      ) {
        this.damagePlayer(1);
        return;
      }
    }
  }

  // Fire also kills zombies that walk through it -- the player gets the points,
  // so they can lure the horde into the flames.
  private checkFireZombieKills(): void {
    if (this.fireSpots.length === 0) return;
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];
      if (!z) continue;
      for (const f of this.fireSpots) {
        if (Phaser.Math.Distance.Between(z.x, z.y, f.x, f.y) < f.r) {
          this.awardKill(z);
          break;
        }
      }
    }
  }

  // Rain puddles. They sit on the floor OR the road -- just not on props/buildings
  // (clearOfPlaced) -- so nothing weird like a puddle on a roof.
  private spawnPuddles(): void {
    if (this.weather !== 'rain') return;
    let made = 0;
    let attempts = 0;
    while (made < PUDDLE_COUNT && attempts < PUDDLE_COUNT * 40) {
      attempts += 1;
      const x = Phaser.Math.Between(40, WORLD_SIZE - 40);
      const y = Phaser.Math.Between(40, WORLD_SIZE - 40);
      if (!this.clearOfPlaced(x, y, PUDDLE_PLACE_RADIUS)) continue;
      const tex =
        PUDDLE_TEXTURES[Phaser.Math.Between(0, PUDDLE_TEXTURES.length - 1)] ??
        'puddle1';
      const pud = this.add
        .image(x, y, tex)
        .setScale(PUDDLE_SCALE)
        .setDepth(-6)
        .setAlpha(0.85);
      this.placed.push({ x, y, r: PUDDLE_PLACE_RADIUS });
      this.puddleSpots.push({ x, y, r: pud.displayWidth * 0.5 + 10 });
      made += 1;
    }
  }

  private onPuddle(): boolean {
    for (const p of this.puddleSpots) {
      if (
        Phaser.Math.Distance.Between(this.player.x, this.player.y, p.x, p.y) <
        p.r
      )
        return true;
    }
    return false;
  }

  private destroyBullet(bullet: Phaser.GameObjects.GameObject): void {
    if (bullet instanceof Phaser.Physics.Arcade.Image) {
      const i = this.bullets.indexOf(bullet);
      if (i !== -1) this.bullets.splice(i, 1);
    }
    bullet.destroy();
  }

  // Award a kill from any source (bullet, fire...): points + popup + blood/corpse.
  private awardKill(zombie: Phaser.GameObjects.GameObject): void {
    const x =
      zombie instanceof Phaser.Physics.Arcade.Sprite ? zombie.x : this.player.x;
    const y =
      zombie instanceof Phaser.Physics.Arcade.Sprite ? zombie.y : this.player.y;
    const pts = Number(zombie.getData('points')) || 10;
    this.destroyZombie(zombie);
    this.kills += 1;
    this.score += pts;
    this.killEffect(x, y, pts);
  }

  private destroyZombie(zombie: Phaser.GameObjects.GameObject): void {
    if (zombie instanceof Phaser.Physics.Arcade.Sprite) {
      const i = this.zombies.indexOf(zombie);
      if (i !== -1) this.zombies.splice(i, 1);
    }
    zombie.destroy();
  }

  // Blood burst + a floating score pop at a kill, and a lingering corpse.
  private killEffect(x: number, y: number, points: number): void {
    this.killFx.emitParticleAt(x, y, 9);
    this.spawnCorpse(x, y);
    const pop = this.add
      .text(x, y - 8, `+${points}`, {
        fontFamily: 'Titan One',
        fontSize: points >= 20 ? '22px' : '18px',
        color: points >= 20 ? '#ffd24a' : '#fde047',
        stroke: '#000000',
        strokeThickness: 3,
        resolution: TEXT_RES,
      })
      .setOrigin(0.5)
      .setDepth(20);
    this.tweens.add({
      targets: pop,
      y: y - 46,
      alpha: 0,
      duration: 600,
      ease: 'Cubic.Out',
      onComplete: () => pop.destroy(),
    });
  }

  // A dead zombie leaves a random corpse that lingers, then fades away.
  private spawnCorpse(x: number, y: number): void {
    const corpse = this.add
      .image(x, y, `corpse${Phaser.Math.Between(0, 5)}`)
      .setDepth(-4)
      .setScale(CORPSE_SCALE)
      .setRotation(Math.random() * Math.PI * 2)
      .setAlpha(0.95);
    this.time.delayedCall(CORPSE_MS - 800, () => {
      if (!corpse.active) return;
      this.tweens.add({
        targets: corpse,
        alpha: 0,
        duration: 800,
        onComplete: () => corpse.destroy(),
      });
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Audio                                                                  */
  /* ---------------------------------------------------------------------- */

  private setupAudio(): void {
    this.activeGrowls = [];
    this.growlAccum = 0;
    this.nextGrowlMs = Phaser.Math.Between(700, 1800);

    // Ticking clock loops for the whole run (subtle tension); stopped on death.
    this.clockLoop = this.sound.add('ticking_clock', {
      volume: 0.22,
      loop: true,
    });
    this.clockLoop.play();

    // Tear everything down when leaving the scene so it doesn't bleed into
    // GameOver or pile up across restarts.
    this.events.once('shutdown', () => this.stopAllAudio(true));
    this.events.once('destroy', () => this.stopAllAudio(true));
  }

  // Each frame while alive: fire off overlapping growls (denser over time), only
  // while zombies are actually on the map.
  private updateZombieAudio(delta: number): void {
    if (this.zombies.length === 0) {
      // no zombies out -> cut the growls (clock keeps ticking)
      this.stopGrowls();
      return;
    }
    this.growlAccum += delta;
    if (this.growlAccum < this.nextGrowlMs) return;
    this.growlAccum = 0;
    // Gap between growls tightens as the run goes on, so they start to overlap
    // -> it sounds like a growing horde.
    const elapsedSec = this.elapsedMs / 1000;
    const hi = Phaser.Math.Clamp(2800 - elapsedSec * 40, 700, 2800);
    const lo = Math.max(300, hi * 0.45);
    this.nextGrowlMs = Phaser.Math.Between(lo, hi);
    this.playGrowl();
  }

  // A fresh instance per call so multiple overlap; capped at MAX_GROWLS and never
  // more than the zombies actually present.
  private playGrowl(): void {
    this.activeGrowls = this.activeGrowls.filter((s) => s.isPlaying);
    const cap = Math.min(MAX_GROWLS, this.zombies.length);
    if (this.activeGrowls.length >= cap) return;
    const key =
      GROWL_KEYS[Math.floor(Math.random() * GROWL_KEYS.length)] ??
      'zombie_roar';
    const snd = this.sound.add(key, {
      volume: key === 'weird_zombie' ? 0.2 : 0.35,
    });
    this.activeGrowls.push(snd);
    snd.once('complete', () => {
      this.activeGrowls = this.activeGrowls.filter((s) => s !== snd);
      snd.destroy();
    });
    snd.play();
  }

  private stopGrowls(): void {
    for (const s of this.activeGrowls) {
      if (s.isPlaying) s.stop();
      s.destroy();
    }
    this.activeGrowls = [];
    this.growlAccum = 0;
  }

  // Growls + clock (used on death and scene exit).
  private stopAllAudio(destroy = false): void {
    this.stopGrowls();
    if (this.clockLoop?.isPlaying) this.clockLoop.stop();
    if (destroy) {
      this.clockLoop?.destroy();
      this.clockLoop = undefined;
    }
  }

  private die(): void {
    this.dead = true;
    this.player.setVelocity(0, 0);
    // cut zombie growls AND the ticking clock the instant they die
    this.stopAllAudio();
    // death sting (plays over the transition)
    this.sound.play('game_over', { volume: 0.55 });

    // Death punch: red flash + a heavier shake before the screen changes.
    this.cameras.main.flash(180, 150, 0, 0);
    this.cameras.main.shake(320, 0.02);

    const timeSec = Math.floor(this.elapsedMs / 1000);
    const score = this.score + timeSec;
    const ranked = this.registry.get('ranked') === true;

    if (!ranked) {
      // Practice (or replay-for-fun): no submit, but still show the day's board
      // if we have it (null for pure practice from the Loadout). Brief delay so
      // the death effect is visible.
      this.time.delayedCall(380, () =>
        this.scene.start('GameOver', {
          score,
          kills: this.kills,
          timeSec,
          ranked: false,
          daily: this.registry.get('daily'),
        })
      );
      return;
    }
    // Ranked run: submit to the leaderboard, then show standings on the death screen.
    void this.submitAndEnd(score, this.kills, timeSec);
  }

  private async submitAndEnd(
    score: number,
    kills: number,
    timeSec: number
  ): Promise<void> {
    let result: ScoreResponse | null;
    try {
      result = await submitScore({ score, kills, timeSec });
    } catch {
      // network/login issue -> show the run without a rank
      result = null;
    }
    this.scene.start('GameOver', {
      score,
      kills,
      timeSec,
      ranked: true,
      result,
      daily: this.registry.get('daily'),
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  HUD                                                                    */
  /* ---------------------------------------------------------------------- */

  private buildHud(): void {
    // The HUD renders on the un-zoomed HUD camera in physical px, so absolute design
    // sizes are wrapped in px() (like the menu scenes).
    const panelX = px(12);
    const panelY = px(12);
    const pw = px(186); // panel width
    const ph = px(108); // panel height
    const innerX = panelX + px(14);

    // Background panel groups all stats into one tidy, mobile-friendly block.
    this.hudPanel = this.add.graphics().setScrollFactor(0).setDepth(95);
    this.hudPanel.fillStyle(0x0a0d12, 0.6);
    this.hudPanel.fillRoundedRect(panelX, panelY, pw, ph, px(10));
    this.hudPanel.lineStyle(px(2), 0x3a4250, 1);
    this.hudPanel.strokeRoundedRect(panelX, panelY, pw, ph, px(10));

    // Headline SCORE (the big number).
    this.scoreBig = this.add
      .text(innerX, panelY + px(6), '0', {
        fontFamily: 'Titan One',
        fontSize: `${px(34)}px`,
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: px(4),
        resolution: TEXT_RES,
      })
      .setScrollFactor(0)
      .setDepth(100);

    // Time + kills on the row below (where the score used to be).
    const subStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: 'Titan One',
      fontSize: `${px(16)}px`,
      color: '#cbd5e1',
      stroke: '#000000',
      strokeThickness: px(3),
      resolution: TEXT_RES,
    };
    this.timeText = this.add
      .text(innerX, panelY + px(52), '', subStyle)
      .setScrollFactor(0)
      .setDepth(100);
    this.killsText = this.add
      .text(panelX + pw - px(14), panelY + px(52), '', { ...subStyle })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(100);

    // Red segmented health bar along the bottom of the panel.
    this.hpBarRect = {
      x: innerX,
      y: panelY + px(78),
      w: pw - px(28),
      h: px(14),
    };
    this.hpBar = this.add.graphics().setScrollFactor(0).setDepth(100);

    this.minimap = this.add.graphics().setScrollFactor(0).setDepth(90);
  }

  private refreshHud(): void {
    const score = this.score + Math.floor(this.elapsedMs / 1000);
    this.scoreBig.setText(`${score}`);
    this.timeText.setText(`Time  ${this.formatTime(this.elapsedMs)}`);
    this.killsText.setText(`Kills  ${this.kills}`);
    this.drawHpBar();
  }

  private formatTime(ms: number): string {
    const total = Math.floor(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  // Segmented red health bar: one cell per HP, lit cells red, lost cells dark.
  private drawHpBar(): void {
    const { x, y, w, h } = this.hpBarRect;
    const seg = w / this.maxHp;
    const bar = this.hpBar;
    bar.clear();

    for (let i = 0; i < this.maxHp; i++) {
      const lit = i < this.hp;
      bar.fillStyle(lit ? 0xef4444 : 0x40191c, 1);
      bar.fillRect(x + i * seg + px(1), y, seg - px(2), h);
    }
    bar.lineStyle(px(2), 0x000000, 0.5);
    bar.strokeRect(x, y, w, h);
  }

  private onResize(gameSize: Phaser.Structs.Size): void {
    // HUD/minimap are positioned in drawMinimap()/buildHud() relative to the live
    // screen size; we keep both camera viewports in sync and re-derive the gameplay
    // zoom so the visible slice of world stays consistent across orientations.
    this.cameras.resize(gameSize.width, gameSize.height);
    this.cameras.main.setZoom(this.viewZoom(gameSize.width, gameSize.height));
    this.sizeVignette();
  }

  /* ---------------------------------------------------------------------- */
  /*  Weather                                                                */
  /* ---------------------------------------------------------------------- */

  private setupWeather(): void {
    if (this.weather === 'fog') {
      // Vignette centered on screen (camera follows the player, so it reads as a
      // limited view bubble around you).
      this.vignette = this.add
        .image(0, 0, 'vignette')
        .setScrollFactor(0)
        .setDepth(80);
      this.sizeVignette();
    } else if (this.weather === 'rain') {
      // Screen-space rain (renders on the un-zoomed HUD camera). Spatial values use
      // px() so streak size/fall speed look the same at any device pixel ratio.
      this.rain = this.add
        .particles(0, 0, 'raindrop', {
          x: { min: px(-50), max: px(820) },
          y: px(-20),
          lifespan: 900,
          speedY: { min: px(520), max: px(700) },
          speedX: { min: px(-60), max: px(-30) },
          quantity: 5,
          frequency: 18,
          scale: { min: px(0.7), max: px(1.3) },
          alpha: { min: 0.25, max: 0.55 },
        })
        .setScrollFactor(0)
        .setDepth(82);
    }
  }

  private sizeVignette(): void {
    if (!this.vignette) return;
    const cover = Math.max(this.scale.width, this.scale.height) * 1.5;
    this.vignette
      .setPosition(this.scale.width / 2, this.scale.height / 2)
      .setDisplaySize(cover, cover);
  }

  // Top-right minimap: scaled-down world showing crate layout, the player, and
  // zombies as red blips.
  private drawMinimap(): void {
    // Responsive size: ~20% of screen width, capped so it stays small on mobile.
    const size = Phaser.Math.Clamp(
      this.scale.width * 0.2,
      px(84),
      px(MINIMAP_MAX)
    );
    const ox = this.scale.width - size - px(MINIMAP_MARGIN);
    const oy = px(MINIMAP_MARGIN);
    const s = size / WORLD_SIZE;
    const m = this.minimap;

    m.clear();

    // Panel background + border.
    m.fillStyle(0x0a0d12, 0.7);
    m.fillRect(ox, oy, size, size);
    m.lineStyle(px(2), 0x3a4250, 1);
    m.strokeRect(ox, oy, size, size);

    // Obstacles (drawn from their center using each one's half-size).
    m.fillStyle(0x8a6e4b, 1);
    for (const p of this.solids) {
      m.fillRect(
        ox + (p.x - p.half) * s,
        oy + (p.y - p.half) * s,
        p.half * 2 * s,
        p.half * 2 * s
      );
    }

    // Fire hazards as orange dots.
    m.fillStyle(0xff7a1a, 1);
    for (const f of this.fireSpots) {
      m.fillCircle(ox + f.x * s, oy + f.y * s, px(2.5));
    }

    // Zombies as red dots.
    m.fillStyle(0xff3b3b, 1);
    for (const z of this.zombies) {
      m.fillCircle(ox + z.x * s, oy + z.y * s, px(2));
    }

    // Player dot.
    m.fillStyle(0x4ade80, 1);
    m.fillCircle(ox + this.player.x * s, oy + this.player.y * s, px(3.5));
  }

  /* ---------------------------------------------------------------------- */
  /*  Placeholder art -- generated shapes. Swapped for Kenney sprites later. */
  /* ---------------------------------------------------------------------- */

  private makeTextures(): void {
    const g = this.add.graphics();

    // Bullet: small yellow dot. (Player/zombie/crate/etc. are loaded sprites.)
    g.fillStyle(0xfde047, 1);
    g.fillCircle(5, 5, 5);
    g.generateTexture('bullet', 10, 10);
    g.clear();

    // Raindrop: thin pale streak.
    g.fillStyle(0x9bd2ff, 1);
    g.fillRect(0, 0, 2, 10);
    g.generateTexture('raindrop', 2, 10);
    g.clear();

    // Muzzle flash: white blob (drawn additively for a bright pop).
    g.fillStyle(0xffffff, 1);
    g.fillCircle(10, 10, 10);
    g.generateTexture('flash', 20, 20);
    g.clear();

    // Gore particle for the kill burst: small dark-red dot.
    g.fillStyle(0x8a1414, 1);
    g.fillCircle(3, 3, 3);
    g.generateTexture('gore', 6, 6);
    g.destroy();

    // Fog vision overlay: a radial gradient, clear in the middle, dark at edges.
    const canvas = this.textures.createCanvas('vignette', 256, 256);
    if (canvas) {
      const ctx = canvas.context;
      const grd = ctx.createRadialGradient(128, 128, 12, 128, 128, 132);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(0.16, 'rgba(0,0,0,0)');
      grd.addColorStop(0.42, 'rgba(0,0,0,0.85)');
      grd.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, 256, 256);
      canvas.refresh();
    }
  }

  // True if a circle (x,y,r) doesn't overlap anything already placed.
  private canPlace(x: number, y: number, r: number): boolean {
    if (this.onRoad(x, y, r)) return false;
    return this.clearOfPlaced(x, y, r);
  }

  // Overlap-only check (ignores roads) -- used for things that go ON the road.
  private clearOfPlaced(x: number, y: number, r: number): boolean {
    for (const p of this.placed) {
      if (Phaser.Math.Distance.Between(x, y, p.x, p.y) < p.r + r) return false;
    }
    return true;
  }

  // Scatter run-over ground decorations (blood stains + tombstones) beneath
  // everything, none overlapping obstacles or each other.
  private spawnDecorations(): void {
    const scatter = (
      count: number,
      key: string,
      scale: number,
      rotate: boolean
    ) => {
      let made = 0;
      let attempts = 0;
      while (made < count && attempts < count * 40) {
        attempts += 1;
        const x = Phaser.Math.Between(40, WORLD_SIZE - 40);
        const y = Phaser.Math.Between(40, WORLD_SIZE - 40);
        if (!this.canPlace(x, y, DECO_RADIUS)) continue;

        const img = this.add
          .image(x, y, key)
          .setDepth(-5)
          .setScale(scale)
          .setAlpha(0.9);
        if (rotate) img.setRotation(Math.random() * Math.PI * 2);
        this.placed.push({ x, y, r: DECO_RADIUS });
        made += 1;
      }
    };
    scatter(DECO_COUNT, 'blood', 3.5, true);
    scatter(6, 'tombstone', 3, false);
  }
}
