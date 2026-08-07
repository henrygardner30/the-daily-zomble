// The gameplay scene: wiring and per-frame orchestration only. The subsystems it
// drives live in src/client/game/ -- map generation (MapBuilder), zombie
// pathfinding (FlowField), the HUD, powerups, the shield bubble and run audio.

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
import { mulberry32 } from '../../shared/prng';
import { TEXT_RES, px } from '../ui';
import { FlowField } from '../game/FlowField';
import {
  ARENA_BG,
  BIG_ZOMBIE_CHANCE,
  CORPSE_MS,
  CORPSE_SCALE,
  FIELD_RECOMPUTE_MIN_MS,
  FLIP_DEADZONE,
  GAS_CAN_FIRE_MULT,
  INVULN_MS,
  MIN_SPAWN_DIST,
  NAV_CELL,
  PLAYER_HP_CEILING,
  PLAYER_MAX_HP,
  PLAYER_SPEED,
  PUDDLE_SLIP_MULT,
  SPAWN_RING_RADIUS,
  VIEW_MIN_UNITS,
  WEAPON_FWD,
  WEAPON_SCALE,
  WEAPON_SIDE,
  WEAPON_Y,
  WORLD_SIZE,
  Z_BIG,
  Z_SKINNY,
  ZOMBIE_REDECIDE_MAX,
  ZOMBIE_REDECIDE_MIN,
  type ZType,
} from '../game/tuning';
import { MapBuilder, withSeededRandom } from '../game/MapBuilder';
import { createFire, fireHarmRadius } from '../game/fire';
import { makeGameTextures } from '../game/textures';
import { GameAudio } from '../game/GameAudio';
import { Hud } from '../game/Hud';
import { PickupSystem } from '../game/PickupSystem';
import { ShieldFx } from '../game/ShieldFx';
import { floatingLabel } from '../game/fx';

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

  // Zombie pathfinding. Built once the map exists (see create()).
  private nav!: FlowField;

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

  // fire = damage hazards (r = harm radius)
  private fireSpots: { x: number; y: number; r: number }[] = [];
  // rain puddles (slip zones)
  private puddleSpots: { x: number; y: number; r: number }[] = [];

  // radians; direction the player moves AND shoots
  private facing = 0;
  private dead = false;
  // set per-day from the health modifier
  private maxHp = PLAYER_MAX_HP;
  // The day's starting max, so the HUD can tint heart-earned segments differently.
  private baseMaxHp = PLAYER_MAX_HP;
  private hp = PLAYER_MAX_HP;
  private invulnUntil = 0;
  // Uncollected powerups on the ground.
  private pickups!: PickupSystem;
  // one free hit, consumed in damagePlayer()
  private shieldActive = false;
  private shieldFx!: ShieldFx;
  private kills = 0;
  // points from kills (skinny 10, big 20); time is added on top
  private score = 0;
  private elapsedMs = 0;

  // Growls + the ticking clock under the run.
  private audio!: GameAudio;
  private spawnAccumulator = 0;

  // Stat panel + minimap (pinned to the un-zoomed HUD camera).
  private hud!: Hud;

  constructor() {
    super('Game');
  }

  // Re-init every field because Phaser reuses the same Scene instance on restart.
  init(): void {
    this.bullets = [];
    this.zombies = [];
    this.solids = [];
    this.fireSpots = [];
    this.puddleSpots = [];
    // The flow field is rebuilt from scratch in create(), once the map exists.
    this.facing = 0;
    this.dead = false;
    this.hp = PLAYER_MAX_HP;
    this.invulnUntil = 0;
    this.shieldActive = false;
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
    this.baseMaxHp = this.maxHp;
    this.hp = this.maxHp;

    // Ranked run -> stamp the server-side run clock for anti-cheat (Layer 2).
    if (this.registry.get('ranked') === true) void startRun();

    makeGameTextures(this);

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
    // through it) for the duration of map generation ONLY, then restored so
    // gameplay randomness (zombie spawns, drops) stays unpredictable.
    this.obstacles = this.physics.add.staticGroup();
    this.gasCans = this.physics.add.staticGroup();
    const map = withSeededRandom(mulberry32(this.dailySeed()), () =>
      new MapBuilder({
        scene: this,
        obstacles: this.obstacles,
        gasCans: this.gasCans,
        weather: this.weather,
      }).build()
    );
    this.solids = map.solids;
    this.fireSpots = map.fireSpots;
    this.puddleSpots = map.puddleSpots;

    // Rasterize the finished map into the zombie nav grid. `fireSpots` is held by
    // reference, so hazards that appear mid-run (exploding gas cans) are picked up.
    this.nav = new FlowField(WORLD_SIZE, NAV_CELL, FIELD_RECOMPUTE_MIN_MS);
    this.nav.build(this.solids, this.fireSpots);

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

    this.hud = new Hud(this);
    this.setupWeather();
    this.pickups = new PickupSystem(this);
    this.pickups.reset();
    this.shieldFx = new ShieldFx(this);
    this.shieldFx.reset();
    this.audio = new GameAudio(this);
    this.audio.start();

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

    const hudObjs: Phaser.GameObjects.GameObject[] = this.hud.objects();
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
    this.nav.update(this.player.x, this.player.y, this.time.now);
    this.steerZombies();
    this.handleSpawning(delta);
    this.checkFireDamage();
    this.checkFireZombieKills();
    this.updatePickups();
    if (this.shieldActive) {
      this.shieldFx.follow(this.player.x, this.player.y, this.time.now);
    }
    this.audio.update(delta, this.elapsedMs, this.zombies.length);
    this.hud.refresh({
      score: this.score,
      elapsedMs: this.elapsedMs,
      kills: this.kills,
      hp: this.hp,
      maxHp: this.maxHp,
      baseMaxHp: this.baseMaxHp,
      shieldActive: this.shieldActive,
    });
    this.hud.drawMinimap({
      solids: this.solids,
      fireSpots: this.fireSpots,
      zombies: this.zombies,
      playerX: this.player.x,
      playerY: this.player.y,
    });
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
        const target = this.nav.target(z.x, z.y, this.player.x, this.player.y);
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
  /*  Obstacles                                                              */
  /* ---------------------------------------------------------------------- */

  // Per-day seed from the daily challenge (falls back to 1 offline/practice).
  private dailySeed(): number {
    const daily = this.registry.get('daily');
    const day = typeof daily?.dayNumber === 'number' ? daily.dayNumber : 1;
    // spread consecutive days apart
    return Math.imul(day || 1, 0x9e3779b1) >>> 0;
  }

  /* ---------------------------------------------------------------------- */
  /*  Themed clusters -- "places" instead of uniform scatter                 */
  /* ---------------------------------------------------------------------- */

  /* --- placement helpers --- */

  /* --- the five themes --- */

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

    // The shield eats the whole hit -- including a big zombie's 2 damage -- and
    // still grants i-frames, so breaking it doesn't immediately cost HP too.
    if (this.shieldActive) {
      this.shieldActive = false;
      this.sound.play('explosion', { volume: 0.22, detune: 600 });
      this.cameras.main.shake(90, 0.003);
      this.shieldFx.break(() => this.shieldActive);
      this.invulnUntil = this.time.now + INVULN_MS;
      return;
    }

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

    const fire = createFire(this, x, y);
    fire.setScale(fire.scale * GAS_CAN_FIRE_MULT);
    this.fireSpots.push({ x, y, r: fireHarmRadius(fire) });
    // force the flow field to recompute so zombies route around it
    this.nav.invalidate();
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
    if (!this.dead) {
      this.pickups.maybeDrop(x, y, this.time.now, {
        hp: this.hp,
        maxHp: this.maxHp,
        shieldActive: this.shieldActive,
      });
    }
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
  /*  Powerups                                                               */
  /*  PickupSystem owns the items on the ground; applying what was collected */
  /*  (health, shield state) is the scene's job -- it's the scene that owns   */
  /*  the HP the HUD draws and damagePlayer() spends.                         */
  /* ---------------------------------------------------------------------- */

  private updatePickups(): void {
    if (this.dead) return;
    const got = this.pickups.update(
      this.time.now,
      this.player.x,
      this.player.y
    );
    if (got === 'heart') this.collectHeart();
    else if (got === 'shield') this.collectShield();
  }

  private collectHeart(): void {
    // Healing comes first: if you're hurt, a heart refills a lost point. Only at
    // full health does it extend the bar instead. (The drop roll already ruled
    // out the one case where neither applies -- full HP on a maxed bar.)
    const healed = this.hp < this.maxHp;
    if (healed) {
      this.hp += 1;
    } else {
      // Clamped defensively: the drop roll makes this unreachable at the ceiling
      // today, but only because the cooldown outlasts a pickup's lifetime.
      this.maxHp = Math.min(this.maxHp + 1, PLAYER_HP_CEILING);
      this.hp = this.maxHp;
    }

    this.sound.play('hitmarker', { volume: 0.5, detune: 700 });
    this.popLabel(
      healed ? '+1 HP' : 'MAX HP +1',
      healed ? '#ff6b6b' : '#fbbf24'
    );
    // Green pulse so the new segment is noticed up in the HUD.
    this.player.setTint(0x8effa1);
    this.time.delayedCall(160, () => {
      if (this.player.active) this.player.clearTint();
    });
  }

  private collectShield(): void {
    this.shieldActive = true;
    this.sound.play('hitmarker', { volume: 0.5, detune: 400 });
    this.popLabel('SHIELD', '#7dd3fc');
    this.shieldFx.show(this.player.x, this.player.y);
  }

  // Floating label above the player on pickup (same read as the +points pop).
  private popLabel(label: string, color: string): void {
    floatingLabel(this, this.player.x, this.player.y - 22, label, {
      color,
      size: 18,
      rise: 40,
      duration: 700,
    });
  }

  private die(): void {
    this.dead = true;
    this.player.setVelocity(0, 0);
    // Arcade Physics keeps stepping bodies on their last velocity even though
    // update() bails out early once dead -- freeze zombies so they don't drift
    // for the rest of the death transition.
    for (const zombie of this.zombies) zombie.setVelocity(0, 0);
    // cut zombie growls AND the ticking clock the instant they die
    this.audio.stopAll();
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

  private onResize(gameSize: Phaser.Structs.Size): void {
    // HUD/minimap are positioned inside game/Hud.ts relative to the live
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

  /* ---------------------------------------------------------------------- */
  /*  Placeholder art -- generated shapes. Swapped for Kenney sprites later. */
  /* ---------------------------------------------------------------------- */
}
