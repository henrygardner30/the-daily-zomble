import { Scene, GameObjects } from 'phaser';
import * as Phaser from 'phaser';
import { TEXT_RES, px, RS } from '../ui';
import {
  WEAPONS,
  WEATHER_NAMES,
  FIRE_DIRS,
  HEALTH_NAMES,
  WEAPON_IDS,
  WEATHER_IDS,
  FIRE_DIR_IDS,
  HEALTH_IDS,
  DEFAULT_CONFIG,
  type WeaponId,
  type WeatherId,
} from '../modifiers';
import type { DailyResponse, PickSlot } from '../../shared/api';

// Which animated mini-map demo a step shows.
type DemoKind = 'movefire' | 'survive' | 'reward' | 'daily';
type Step = { title: string; body: string; demo: DemoKind };

const STEPS: Step[] = [
  {
    title: 'MOVE & FIRE',
    body: 'Point your cursor, you are always moving toward it. You will always be shooting, but the angle changes day to day.',
    demo: 'movefire',
  },
  {
    title: 'SURVIVE',
    body: 'Zombies close in from every side. Keep moving and kill them before they reach you.',
    demo: 'survive',
  },
  {
    title: "BE TODAY'S #1",
    body: 'Beat the daily high score and you get to change one thing for everyone tomorrow (up to 4 people a day).',
    demo: 'reward',
  },
  {
    title: "TODAY'S CHALLENGE",
    body: 'Yesterday’s winners selected these, the rest are random.',
    demo: 'daily',
  },
];

// Matte (desaturated) red for the full-width bottom button.
const BTN_RED = 0xb02a2a;
const BTN_RED_DOWN = 0x8f2020;

// Lightweight demo entities (driven by hand each frame, no physics).
type Bullet = { obj: GameObjects.Arc; vx: number; vy: number };
type Zombie = { spr: GameObjects.Sprite; hp: number };

// Stepped intro. Each step shows a small animated "map" demonstrating the
// mechanic. "NEXT" advances; the last step starts the (ranked) run.
export class Tutorial extends Scene {
  private index = 0;

  private title!: GameObjects.Text;
  private body!: GameObjects.Text;
  private dots!: GameObjects.Graphics;
  private dotHits: GameObjects.Arc[] = [];
  private btnBg!: GameObjects.Rectangle;
  private btnLabel!: GameObjects.Text;

  // The mini-map "stage": a framed, clipped arena the demo plays inside.
  private frame!: GameObjects.Graphics;
  private frameTop!: GameObjects.Graphics;
  private stage!: GameObjects.Container;
  private stageX = 0;
  private stageY = 0;
  private stageW = 0;
  private stageH = 0;

  private bgm?: Phaser.Sound.BaseSound | undefined;

  // Per-step demo state (rebuilt whenever the step or layout changes).
  private demoTime = 0;
  private tick: ((dt: number) => void) | null = null;
  private bullets: Bullet[] = [];
  private zombies: Zombie[] = [];
  private hero: GameObjects.Sprite | null = null;
  private weapon: GameObjects.Image | null = null;
  private reticle: GameObjects.Container | null = null;
  private fireAccum = 0;
  private spawnAccum = 0;
  private spawnSeq = 0;

  // Shared "follow the cursor" orbit: the reticle leads around a circle and the
  // player trails it by a fixed angle (so they never overlap). Every demo moves
  // the player this way -- each step just layers more on top.
  private orbit = { cx: 0, cy: 0, rC: 0, rP: 0, lag: 0.9, period: 950 };

  constructor() {
    super('Tutorial');
  }

  init(): void {
    this.index = 0;
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#0b0d11');

    this.title = this.add
      .text(0, 0, '', {
        fontFamily: 'Titan One',
        color: '#ff3b3b',
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);

    this.body = this.add
      .text(0, 0, '', {
        fontFamily: 'Titan One',
        color: '#e8eaed',
        align: 'center',
        lineSpacing: 6,
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);

    this.dots = this.add.graphics();
    // Generous invisible tap targets over each dot so you can jump to any step.
    this.dotHits = STEPS.map((_, i) => {
      const hit = this.add
        .circle(0, 0, px(18), 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => this.goTo(i));
      return hit;
    });
    this.frame = this.add.graphics();
    this.frameTop = this.add.graphics().setDepth(60);

    // Full-width matte-red bar pinned to the bottom; the whole bar is the button.
    this.btnBg = this.add
      .rectangle(0, 0, 10, 10, BTN_RED)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });
    this.btnLabel = this.add
      .text(0, 0, 'NEXT', {
        fontFamily: 'Titan One',
        color: '#fff5f5',
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);
    this.btnBg.on('pointerover', () => this.btnBg.setFillStyle(BTN_RED_DOWN));
    this.btnBg.on('pointerout', () => this.btnBg.setFillStyle(BTN_RED));
    this.btnBg.on('pointerdown', () => {
      this.btnBg.setFillStyle(BTN_RED_DOWN);
      this.advance();
    });

    this.render();
    this.layout(this.scale.width, this.scale.height);
    this.scale.on('resize', (s: Phaser.Structs.Size) =>
      this.layout(s.width, s.height)
    );

    // Music while they read the tutorial; stops when the game starts (shutdown).
    this.bgm = this.sound.add('background', { volume: 0.32, loop: true });
    this.bgm.play();
    this.events.once('shutdown', () => this.stopMusic());
    this.events.once('destroy', () => this.stopMusic());
  }

  private stopMusic(): void {
    if (this.bgm?.isPlaying) this.bgm.stop();
    this.bgm?.destroy();
    this.bgm = undefined;
  }

  override update(_time: number, delta: number): void {
    this.demoTime += delta;
    if (this.tick) this.tick(delta);
  }

  private advance(): void {
    if (this.index >= STEPS.length - 1) {
      this.scene.start('Game');
      return;
    }
    this.index += 1;
    this.render();
    this.layout(this.scale.width, this.scale.height);
  }

  // Jump straight to a step (via the progress dots) -- forward or back.
  private goTo(i: number): void {
    if (i < 0 || i >= STEPS.length || i === this.index) return;
    this.index = i;
    this.render();
    this.layout(this.scale.width, this.scale.height);
  }

  private render(): void {
    const step = STEPS[this.index] ?? STEPS[0];
    if (!step) return;
    this.title.setText(step.title);
    this.body.setText(step.body);
    this.btnLabel.setText(this.index >= STEPS.length - 1 ? 'PLAY' : 'NEXT');
    this.btnBg.setFillStyle(BTN_RED);
  }

  /* ---------------------------------------------------------------------- */
  /*  Layout                                                                 */
  /* ---------------------------------------------------------------------- */

  private layout(width: number, height: number): void {
    this.cameras.resize(width, height);

    // Full-width bottom button.
    const btnH = Phaser.Math.Clamp(height * 0.13, px(58), px(104));
    const btnTop = height - btnH;
    this.btnBg.setPosition(0, btnTop).setSize(width, btnH);
    this.btnLabel
      .setFontSize(Phaser.Math.Clamp(width * 0.09, px(30), px(54)))
      .setPosition(width / 2, btnTop + btnH / 2);

    // Title near the top.
    this.title
      .setFontSize(Phaser.Math.Clamp(width * 0.08, px(28), px(46)))
      .setPosition(width / 2, height * 0.08);

    // Mini-map stage: the centered star of the screen.
    const stageW = Math.min(width * 0.9, px(460));
    const stageH = Math.min(stageW * 0.62, height * 0.42);
    const stageX = (width - stageW) / 2;
    const stageY = height * 0.16;
    this.stageX = stageX;
    this.stageY = stageY;
    this.stageW = stageW;
    this.stageH = stageH;

    // Body caption sits between the stage and the controls.
    const stageBottom = stageY + stageH;
    this.body
      .setFontSize(Phaser.Math.Clamp(width * 0.04, px(15), px(21)))
      .setWordWrapWidth(stageW)
      .setPosition(width / 2, stageBottom + (btnTop - stageBottom) * 0.42);

    // Progress dots just above the button.
    this.drawDots(
      width / 2,
      btnTop - Phaser.Math.Clamp(height * 0.035, px(14), px(26)),
      width
    );

    this.drawFrame();
    this.buildDemo();
  }

  private drawDots(cx: number, cy: number, width: number): void {
    const r = Phaser.Math.Clamp(width * 0.012, px(4), px(7));
    const gap = Phaser.Math.Clamp(width * 0.09, px(38), px(52));
    const total = STEPS.length;
    const startX = cx - ((total - 1) * gap) / 2;
    this.dots.clear();
    for (let i = 0; i < total; i++) {
      const active = i === this.index;
      const x = startX + i * gap;
      this.dots.fillStyle(active ? 0xff3b3b : 0x444b57, 1);
      this.dots.fillCircle(x, cy, active ? r : r * 0.8);
      this.dotHits[i]?.setPosition(x, cy);
    }
  }

  private drawFrame(): void {
    const r = px(14);
    this.frame.clear();
    this.frame.fillStyle(0x05070a, 1);
    this.frame.fillRoundedRect(
      this.stageX,
      this.stageY,
      this.stageW,
      this.stageH,
      r
    );
    // Stroke is drawn on a separate top layer so the demo never covers the rounded corners.
    this.frameTop.clear();
    this.frameTop.lineStyle(px(3), 0xff3b3b, 0.95);
    this.frameTop.strokeRoundedRect(
      this.stageX,
      this.stageY,
      this.stageW,
      this.stageH,
      r
    );
  }

  /* ---------------------------------------------------------------------- */
  /*  Mini-map demos                                                         */
  /* ---------------------------------------------------------------------- */

  // Tears down any previous demo and builds the one for the current step.
  private buildDemo(): void {
    if (this.stage) this.stage.destroy();
    this.bullets = [];
    this.zombies = [];
    this.hero = null;
    this.weapon = null;
    this.reticle = null;
    this.tick = null;
    this.fireAccum = 0;
    this.spawnAccum = 0;
    this.spawnSeq = 0;

    this.stage = this.add.container(0, 0);

    // Clip everything to the rounded stage rect.
    const maskG = this.make.graphics({}, false);
    maskG.fillStyle(0xffffff);
    maskG.fillRoundedRect(
      this.stageX,
      this.stageY,
      this.stageW,
      this.stageH,
      px(14)
    );
    this.stage.setMask(maskG.createGeometryMask());

    // Tiled dirt floor shared by every demo.
    const floor = this.add
      .tileSprite(
        this.stageX,
        this.stageY,
        this.stageW,
        this.stageH,
        'floorpatch'
      )
      .setOrigin(0, 0)
      .setTileScale(2 * RS);
    this.stage.add(floor);

    const step = STEPS[this.index] ?? STEPS[0];
    switch (step?.demo) {
      case 'movefire':
        this.buildMoveFireDemo();
        break;
      case 'survive':
        this.buildSurviveDemo();
        break;
      case 'reward':
        this.buildRewardDemo();
        break;
      case 'daily':
        this.buildDailyDemo(floor);
        break;
    }
  }

  private cx(): number {
    return this.stageX + this.stageW / 2;
  }
  private cy(): number {
    return this.stageY + this.stageH / 2;
  }

  // A pulsing aim reticle the player chases / fires toward.
  private makeReticle(): GameObjects.Container {
    const ring = this.add
      .circle(0, 0, px(11))
      .setStrokeStyle(px(3), 0xffffff, 0.95);
    const dot = this.add.circle(0, 0, px(2.5), 0xff3b3b);
    const c = this.add.container(this.cx(), this.cy(), [ring, dot]);
    this.tweens.add({
      targets: ring,
      scale: 1.35,
      alpha: 0.4,
      duration: 650,
      yoyo: true,
      repeat: -1,
    });
    this.stage.add(c);
    return c;
  }

  private makeHero(x: number, y: number): GameObjects.Sprite {
    const hero = this.add
      .sprite(x, y, 'player_walk', 0)
      .setScale(0.95 * RS)
      .play('player_walk');
    this.stage.add(hero);
    return hero;
  }

  private makeWeapon(): GameObjects.Image {
    const w = this.add
      .image(0, 0, 'weapon')
      .setScale(2.1 * RS)
      .setDepth(5);
    this.stage.add(w);
    return w;
  }

  // Base orbit radius that fits the stage.
  private orbitR(): number {
    return Math.min(this.stageW * 0.3, this.stageH * 0.32);
  }

  // Sets up the cursor + player so the player follows the cursor around a circle.
  private setupOrbit(rCursor: number, rPlayer: number, period: number): void {
    this.orbit = {
      cx: this.cx(),
      cy: this.cy(),
      rC: rCursor,
      rP: rPlayer,
      lag: 0.9,
      period,
    };
    this.hero = this.makeHero(this.cx() + rPlayer, this.cy());
    this.reticle = this.makeReticle();
  }

  // Advances the cursor + trailing player one frame. Returns the outward (radial)
  // angle from the arena center through the player -- the "fixed aim" the player
  // sprays along as it circles.
  private updateOrbit(): number {
    const o = this.orbit;
    if (!this.hero || !this.reticle) return 0;
    const a = this.demoTime / o.period;
    this.reticle.setPosition(
      o.cx + Math.cos(a) * o.rC,
      o.cy + Math.sin(a) * o.rC
    );

    const pa = a - o.lag;
    const px = o.cx + Math.cos(pa) * o.rP;
    const py = o.cy + Math.sin(pa) * o.rP;
    const vx = px - this.hero.x;
    this.hero.setPosition(px, py);
    if (Math.abs(vx) > 0.15) this.hero.setFlipX(vx < 0);
    return pa;
  }

  // Positions the held weapon at the player's side, pointing along `aim`.
  private aimWeapon(aim: number): void {
    if (!this.hero || !this.weapon) return;
    const side = this.hero.flipX ? -1 : 1;
    this.weapon
      .setPosition(
        this.hero.x + px(11) * side + Math.cos(aim) * px(7),
        this.hero.y + Math.sin(aim) * px(7)
      )
      .setRotation(aim)
      .setFlipY(Math.cos(aim) < 0);
  }

  // Step 1 — MOVE & FIRE: point the cursor; the player always follows it around
  // the ring AND fires straight at it, so steering sweeps the shots all around.
  private buildMoveFireDemo(): void {
    const r = this.orbitR();
    this.setupOrbit(r, r, 1000);
    this.weapon = this.makeWeapon();

    this.tick = (dt) => {
      this.updateOrbit();
      const hero = this.hero;
      const reticle = this.reticle;
      if (!hero || !reticle) return;

      // Gun aims and fires straight at the cursor.
      const aim = Math.atan2(reticle.y - hero.y, reticle.x - hero.x);
      this.aimWeapon(aim);
      this.fireAccum += dt;
      if (this.fireAccum >= 120) {
        this.fireAccum = 0;
        this.spawnBullet(
          hero.x + Math.cos(aim) * px(18),
          hero.y + Math.sin(aim) * px(18),
          aim
        );
      }
      this.advanceBullets(dt);
    };
  }

  // Step 3 — SURVIVE: the cursor locks onto a zombie; the player drives toward
  // it (following the cursor) and guns it down, then the cursor jumps to the
  // next target. Hunt them one at a time, exactly like the real game.
  private buildSurviveDemo(): void {
    this.hero = this.makeHero(this.cx(), this.cy());
    this.weapon = this.makeWeapon();
    this.reticle = this.makeReticle();
    this.spawnZombie();
    this.spawnZombie();

    let target: Zombie | null = null;

    this.tick = (dt) => {
      const hero = this.hero;
      const reticle = this.reticle;
      if (!hero || !reticle) return;

      // Keep just one or two zombies on the field at a time.
      this.spawnAccum += dt;
      if (this.spawnAccum >= 900 && this.zombies.length < 2) {
        this.spawnAccum = 0;
        this.spawnZombie();
      }

      // Zombies slowly shamble toward the player (the player closes much faster).
      for (const z of this.zombies) {
        const zdx = hero.x - z.spr.x;
        const zdy = hero.y - z.spr.y;
        const zd = Math.hypot(zdx, zdy) || 1;
        const zStep = (px(12) * dt) / 1000;
        z.spr.x += (zdx / zd) * zStep;
        z.spr.y += (zdy / zd) * zStep;
        z.spr.setFlipX(zdx < 0);
      }

      // Lock onto the CLOSEST zombie (kill the nearest threat first); when it
      // dies, refill so there's always one to chase, and keep firing.
      if (!target || target.hp <= 0 || !this.zombies.includes(target)) {
        if (this.zombies.length < 2) this.spawnZombie();
        target = this.nearestZombie(hero.x, hero.y);
      }

      if (target) {
        // Cursor glides onto the target zombie.
        reticle.x += (target.spr.x - reticle.x) * Math.min(1, (dt * 6) / 1000);
        reticle.y += (target.spr.y - reticle.y) * Math.min(1, (dt * 6) / 1000);

        // Player follows the cursor toward that zombie.
        const dx = reticle.x - hero.x;
        const dy = reticle.y - hero.y;
        const d = Math.hypot(dx, dy);
        if (d > 1) {
          const stepLen = Math.min(d, (px(115) * dt) / 1000);
          hero.x += (dx / d) * stepLen;
          hero.y += (dy / d) * stepLen;
          if (Math.abs(dx) > 0.5) hero.setFlipX(dx < 0);
        }

        // Gun aims at and fires on the target.
        const aim = Math.atan2(target.spr.y - hero.y, target.spr.x - hero.x);
        this.aimWeapon(aim);
        this.fireAccum += dt;
        if (this.fireAccum >= 180) {
          this.fireAccum = 0;
          this.spawnBullet(
            hero.x + Math.cos(aim) * px(18),
            hero.y + Math.sin(aim) * px(18),
            aim
          );
        }
      }

      this.advanceBullets(dt);
      this.resolveBulletHits();
    };
  }

  // Step 4 — BE TODAY'S #1: YOU climb a mini leaderboard to #1, then it fades to
  // reveal the live arena from steps 1-2 and that SAME map visibly transforms
  // (fog rolls in, the gun swaps) -- so it's obvious that winning reshapes it.
  private buildRewardDemo(): void {
    const overlay = this.add
      .rectangle(
        this.stageX,
        this.stageY,
        this.stageW,
        this.stageH,
        0x05070a,
        0.62
      )
      .setOrigin(0, 0);
    this.stage.add(overlay);

    const cx = this.cx();
    const rowSize = Phaser.Math.Clamp(this.stageW * 0.045, px(14), px(20));
    const headerSize = Phaser.Math.Clamp(this.stageW * 0.038, px(12), px(17));

    const header = this.add
      .text(cx, this.stageY + this.stageH * 0.12, 'TODAY’S LEADERBOARD', {
        fontFamily: 'Titan One',
        fontSize: `${headerSize}px`,
        color: '#8b93a0',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);
    this.stage.add(header);

    const slotY = (i: number): number =>
      this.stageY + this.stageH * (0.3 + i * 0.16);
    const board = [
      { name: 'u/acebot', score: 612, you: false, from: 0, to: 1 },
      { name: 'u/grimm', score: 548, you: false, from: 1, to: 2 },
      // climbs to #1
      { name: 'YOU', score: 631, you: true, from: 2, to: 0 },
    ];
    const rows = board.map((b) => {
      const y = slotY(b.from);
      const hl = this.add
        .rectangle(
          cx,
          y,
          this.stageW * 0.8,
          this.stageH * 0.12,
          0xffd24a,
          b.you ? 0.16 : 0
        )
        .setStrokeStyle(px(2), 0xffd24a, b.you ? 0.9 : 0);
      const name = this.add
        .text(this.stageX + this.stageW * 0.13, y, b.name, {
          fontFamily: 'Titan One',
          fontSize: `${rowSize}px`,
          color: b.you ? '#ffd24a' : '#e8eaed',
          resolution: TEXT_RES,
        })
        .setOrigin(0, 0.5);
      const score = this.add
        .text(this.stageX + this.stageW * 0.87, y, `${b.score}`, {
          fontFamily: 'Titan One',
          fontSize: `${rowSize}px`,
          color: b.you ? '#ffd24a' : '#aab2bd',
          resolution: TEXT_RES,
        })
        .setOrigin(1, 0.5);
      this.stage.add([hl, name, score]);
      return { b, hl, name, score };
    });

    const cy = this.cy();

    // Demo scale: the SAME proportions as the real game, just smaller to fit the
    // mini-stage. Weapon hold, bullet spray and weather all mirror Game.ts.
    const K = 0.9;
    const W_SCALE = 3 * K * RS;
    const W_SIDE = px(14 * K);
    const W_FWD = px(6 * K);
    const PACE_AMP = this.stageW * 0.12;
    const PACE_MS = 760;
    const WTEX: Record<string, string> = {
      pistol: 'weapon',
      railgun: 'weapon_rail_gun',
      shotgun: 'weapon_shotgun',
      machinegun: 'weapon_machine_gun',
    };

    // Fog vignette texture (the exact radial gradient the game uses), once.
    if (!this.textures.exists('vignette')) {
      const cv = this.textures.createCanvas('vignette', 256, 256);
      if (cv) {
        const grd = cv.context.createRadialGradient(
          128,
          128,
          12,
          128,
          128,
          132
        );
        grd.addColorStop(0, 'rgba(0,0,0,0)');
        grd.addColorStop(0.16, 'rgba(0,0,0,0)');
        grd.addColorStop(0.42, 'rgba(0,0,0,0.85)');
        grd.addColorStop(1, 'rgba(0,0,0,1)');
        cv.context.fillStyle = grd;
        cv.context.fillRect(0, 0, 256, 256);
        cv.refresh();
      }
    }

    // Arena pieces (revealed after the climb; no zombies).
    const hero = this.makeHero(cx, cy)
      .setScale(K * RS)
      .setAlpha(0);
    const weapon = this.add
      .image(cx, cy, 'weapon')
      .setScale(W_SCALE)
      .setAlpha(0);
    this.stage.add(weapon);
    const fog = this.add.image(cx, cy, 'vignette').setAlpha(0);
    fog.setDisplaySize(this.stageW * 1.02, this.stageH * 1.02);
    this.stage.add(fog);
    const rain = Array.from({ length: 26 }, () => {
      const d = this.add
        .rectangle(0, 0, px(2 * K + 1), px(11 * K), 0x9bd2ff, 1)
        .setOrigin(0.5, 0)
        .setAlpha(0);
      this.stage.add(d);
      return {
        d,
        x: this.stageX + Math.random() * this.stageW,
        y: this.stageY + Math.random() * this.stageH,
        sp: px(380 + Math.random() * 170),
      };
    });
    const hpG = this.add.graphics().setAlpha(0);
    this.stage.add(hpG);

    // Slideshow text: persistent prefix + popping category word + value chip.
    const prefix = this.add
      .text(cx, this.stageY + this.stageH * 0.1, 'YOU CAN CHANGE THE', {
        fontFamily: 'Titan One',
        fontSize: `${Phaser.Math.Clamp(this.stageW * 0.03, px(10), px(14))}px`,
        color: '#8b93a0',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5)
      .setAlpha(0);
    const bigWord = this.add
      .text(cx, this.stageY + this.stageH * 0.205, '', {
        fontFamily: 'Titan One',
        fontSize: `${Phaser.Math.Clamp(this.stageW * 0.07, px(22), px(40))}px`,
        color: '#ffd24a',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5)
      .setAlpha(0);
    const chip = this.add
      .text(cx, this.stageY + this.stageH * 0.88, '', {
        fontFamily: 'Titan One',
        fontSize: `${Phaser.Math.Clamp(this.stageW * 0.042, px(13), px(19))}px`,
        color: '#160c00',
        backgroundColor: '#ffd24a',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5)
      .setPadding(px(9), px(5), px(9), px(5))
      .setAlpha(0);
    this.stage.add([prefix, bigWord, chip]);

    const CAT_COLOR: Record<string, string> = {
      WEATHER: '#6cc8ff',
      WEAPON: '#ff6b6b',
      'FIRE DIRECTION': '#ffb347',
      HEALTH: '#6ee7a0',
    };

    // helpers (all mirror Game.ts)
    const positionWeapon = (id: WeaponId, aim: number): void => {
      const ca = Math.cos(aim);
      const sa = Math.sin(aim);
      // switches hands so the gun points outward
      const side = ca >= 0 ? 1 : -1;
      const fwd = W_FWD + (id === 'pistol' ? 0 : weapon.displayWidth * 0.28);
      weapon
        .setPosition(hero.x + W_SIDE * side + ca * fwd, hero.y + sa * fwd)
        .setRotation(aim)
        .setFlipY(ca < 0);
    };
    const clearBullets = (): void => {
      for (const b of this.bullets) b.obj.destroy();
      this.bullets = [];
    };
    const fireDemo = (id: WeaponId, baseDir: number): void => {
      const w = WEAPONS[id];
      const barrel = weapon.displayWidth / 2;
      const mx = weapon.x + Math.cos(baseDir) * barrel;
      const my = weapon.y + Math.sin(baseDir) * barrel;
      for (let i = 0; i < w.pellets; i++) {
        const jitter = Phaser.Math.DegToRad(
          Phaser.Math.FloatBetween(-w.spreadDeg / 2, w.spreadDeg / 2)
        );
        const dir = baseDir + jitter;
        const obj = this.add.circle(mx, my, px(3), 0xfde047).setDepth(3);
        this.stage.add(obj);
        this.bullets.push({
          obj,
          vx: Math.cos(dir) * px(w.bulletSpeed * 0.5),
          vy: Math.sin(dir) * px(w.bulletSpeed * 0.5),
        });
      }
      const fd = barrel + px(5 * K);
      const fl = this.add
        .circle(
          weapon.x + Math.cos(baseDir) * fd,
          weapon.y + Math.sin(baseDir) * fd,
          px(6 * K),
          0xffffff
        )
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(4);
      this.stage.add(fl);
      this.tweens.add({
        targets: fl,
        scale: 2,
        alpha: 0,
        duration: 90,
        onComplete: () => fl.destroy(),
      });
    };
    const HP_MAX = 5;
    const drawHp = (hp: number): void => {
      const w = this.stageW * 0.46;
      const h = this.stageH * 0.08;
      const x = cx - w / 2;
      const y = this.stageY + this.stageH * 0.62;
      const seg = w / HP_MAX;
      hpG.clear();
      for (let i = 0; i < HP_MAX; i++) {
        hpG.fillStyle(i < hp ? 0xef4444 : 0x40191c, 1);
        hpG.fillRect(x + i * seg + px(1), y, seg - px(2), h);
      }
      hpG.lineStyle(px(2), 0x000000, 0.5).strokeRect(x, y, w, h);
    };

    // `aim` is an ABSOLUTE screen angle for the fire-direction slides (so UP shoots
    // up, LEFT shoots left, etc. -- relative-to-movement would be confusing here);
    // it's unused for the others (they fire along the player's facing).
    const UP = -Math.PI / 2;
    const DOWN = Math.PI / 2;
    const LEFT = Math.PI;
    const RIGHT = 0;
    type Slide = {
      cat: string;
      opt: string;
      dur: number;
      mode: 'weather' | 'weapon' | 'firedir' | 'health';
      weather: WeatherId;
      weapon: WeaponId;
      fire: boolean;
      aim: number;
    };
    const SHOW: Slide[] = [
      {
        cat: 'WEATHER',
        opt: 'CLEAR',
        dur: 1000,
        mode: 'weather',
        weather: 'clear',
        weapon: 'pistol',
        fire: false,
        aim: 0,
      },
      {
        cat: 'WEATHER',
        opt: 'FOG',
        dur: 1000,
        mode: 'weather',
        weather: 'fog',
        weapon: 'pistol',
        fire: false,
        aim: 0,
      },
      {
        cat: 'WEATHER',
        opt: 'RAIN',
        dur: 1000,
        mode: 'weather',
        weather: 'rain',
        weapon: 'pistol',
        fire: false,
        aim: 0,
      },
      {
        cat: 'WEAPON',
        opt: 'PISTOL',
        dur: 950,
        mode: 'weapon',
        weather: 'clear',
        weapon: 'pistol',
        fire: true,
        aim: 0,
      },
      {
        cat: 'WEAPON',
        opt: 'RAILGUN',
        dur: 950,
        mode: 'weapon',
        weather: 'clear',
        weapon: 'railgun',
        fire: true,
        aim: 0,
      },
      {
        cat: 'WEAPON',
        opt: 'SHOTGUN',
        dur: 950,
        mode: 'weapon',
        weather: 'clear',
        weapon: 'shotgun',
        fire: true,
        aim: 0,
      },
      {
        cat: 'WEAPON',
        opt: 'MACHINE GUN',
        dur: 1000,
        mode: 'weapon',
        weather: 'clear',
        weapon: 'machinegun',
        fire: true,
        aim: 0,
      },
      {
        cat: 'FIRE DIRECTION',
        opt: 'UP',
        dur: 800,
        mode: 'firedir',
        weather: 'clear',
        weapon: 'pistol',
        fire: true,
        aim: UP,
      },
      {
        cat: 'FIRE DIRECTION',
        opt: 'DOWN',
        dur: 800,
        mode: 'firedir',
        weather: 'clear',
        weapon: 'pistol',
        fire: true,
        aim: DOWN,
      },
      {
        cat: 'FIRE DIRECTION',
        opt: 'LEFT',
        dur: 800,
        mode: 'firedir',
        weather: 'clear',
        weapon: 'pistol',
        fire: true,
        aim: LEFT,
      },
      {
        cat: 'FIRE DIRECTION',
        opt: 'RIGHT',
        dur: 800,
        mode: 'firedir',
        weather: 'clear',
        weapon: 'pistol',
        fire: true,
        aim: RIGHT,
      },
      {
        cat: 'HEALTH',
        opt: '1 HP',
        dur: 1600,
        mode: 'health',
        weather: 'clear',
        weapon: 'pistol',
        fire: false,
        aim: 0,
      },
    ];
    const SHOW_TOTAL = SHOW.reduce((a, s) => a + s.dur, 0);

    // Timeline: climb -> board fades / arena reveals -> looping slideshow.
    const LEAD = 250;
    const CLIMB_MS = 1300;
    const BOARD_HOLD = 360;
    const FADE = 320;
    const climbStart = LEAD;
    const fadeStart = climbStart + CLIMB_MS + BOARD_HOLD;
    const showStart = fadeStart + FADE + 200;

    let t = 0;
    let slideIdx = -1;
    let lastCat = '';
    let fireAccum = 0;
    let fogA = 0;
    let rainA = 0;

    this.tick = (dt) => {
      t += dt;

      // Phase A: YOU climb to #1.
      const cp = Phaser.Math.Clamp((t - climbStart) / CLIMB_MS, 0, 1);
      const e = this.easeOutCubic(cp);
      for (const r of rows) {
        const y = Phaser.Math.Linear(slotY(r.b.from), slotY(r.b.to), e);
        r.hl.setY(y);
        r.name.setY(y);
        r.score.setY(y);
      }

      // Phase B: the board fades out as the arena fades in.
      const reveal = Phaser.Math.Clamp((t - fadeStart) / FADE, 0, 1);
      const boardA = 1 - reveal;
      header.setAlpha(boardA);
      for (const r of rows) {
        r.hl.setAlpha(boardA);
        r.name.setAlpha(boardA);
        r.score.setAlpha(boardA);
      }
      overlay.setFillStyle(0x05070a, Phaser.Math.Linear(0.62, 0.2, reveal));
      hero.setAlpha(reveal);
      weapon.setAlpha(reveal);

      // The player paces back and forth the whole time (facing = travel dir).
      const ph = this.demoTime / PACE_MS;
      const facing = Math.cos(ph) >= 0 ? 0 : Math.PI;
      hero
        .setPosition(cx + Math.sin(ph) * PACE_AMP, cy)
        .setFlipX(facing === Math.PI);

      // Intro: pistol along the travel direction, nothing else yet.
      if (t < showStart) {
        positionWeapon('pistol', facing);
        return;
      }

      // Slideshow (loops): pick the current slide.
      const m = (t - showStart) % SHOW_TOTAL;
      let idx = 0;
      let acc = 0;
      for (let i = 0; i < SHOW.length; i++) {
        const d = SHOW[i]?.dur ?? 0;
        if (m < acc + d) {
          idx = i;
          break;
        }
        acc += d;
      }
      const slide = SHOW[idx] ?? SHOW[0]!;
      const localT = m - acc;

      // On entering a slide: swap weapon, reset, pop the labels.
      if (idx !== slideIdx) {
        slideIdx = idx;
        fireAccum = 0;
        clearBullets();
        weapon.setTexture(WTEX[slide.weapon] ?? 'weapon');
        chip.setText(slide.opt).setAlpha(1);
        this.tweens.add({
          targets: chip,
          scale: { from: 0.55, to: 1 },
          duration: 200,
          ease: 'Back.easeOut',
        });
        if (slide.cat !== lastCat) {
          lastCat = slide.cat;
          bigWord
            .setText(slide.cat)
            .setColor(CAT_COLOR[slide.cat] ?? '#ffd24a');
          this.tweens.add({
            targets: bigWord,
            scale: { from: 1.45, to: 1 },
            alpha: { from: 0, to: 1 },
            duration: 300,
            ease: 'Back.easeOut',
          });
        }
      }
      prefix.setAlpha(Phaser.Math.Clamp((t - showStart) / 250, 0, 1));

      // Weather, exactly like the game: fog vignette / falling rain / clear.
      const wantFog = slide.weather === 'fog' ? 0.9 : 0;
      const wantRain = slide.weather === 'rain' ? 0.5 : 0;
      const k = Math.min(1, dt / 150);
      fogA += (wantFog - fogA) * k;
      rainA += (wantRain - rainA) * k;
      fog.setAlpha(fogA).setPosition(cx, cy);
      for (const o of rain) {
        if (rainA > 0.02) {
          o.y += (o.sp * dt) / 1000;
          o.x -= (o.sp * 0.12 * dt) / 1000;
          if (o.y > this.stageY + this.stageH) {
            o.y = this.stageY - px(12);
            o.x = this.stageX + Math.random() * this.stageW;
          }
        }
        o.d.setPosition(o.x, o.y).setAlpha(rainA);
      }

      // Fire-direction slides aim at an ABSOLUTE screen direction (up/down/left/
      // right); every other slide fires along the player's travel direction.
      const aim = slide.mode === 'firedir' ? slide.aim : facing;
      positionWeapon(slide.weapon, aim);

      // Health: the segmented HP bar fills 1 -> 5, quicker than the rest.
      if (slide.mode === 'health') {
        const p = Phaser.Math.Clamp(localT / (slide.dur * 0.7), 0, 1);
        const hp = Phaser.Math.Clamp(1 + Math.floor(p * 5), 1, HP_MAX);
        drawHp(hp);
        hpG.setAlpha(1);
        chip.setText(`${hp} HP`);
      } else {
        hpG.setAlpha(0);
      }

      // Fire the weapon's real spray pattern (pellets / spread / fire rate).
      if (slide.fire) {
        fireAccum += dt;
        if (fireAccum >= WEAPONS[slide.weapon].fireRateMs) {
          fireAccum = 0;
          fireDemo(slide.weapon, aim);
        }
      }
      this.advanceBullets(dt);
    };
  }

  // Step 5 — TODAY'S CHALLENGE: a casino-style reveal. Each row spins its value
  // through random words, then the winning pick SLAMS down -- LABEL · VALUE ·
  // username all on one line. One row at a time, fast (~5s total).
  private buildDailyDemo(floor: GameObjects.TileSprite): void {
    type Section = {
      label: string;
      options: string[];
      final: string;
      color: string;
      user: string;
    };
    // Pull today's REAL challenge (fetched on the Title scene, stashed in the
    // registry). Each slot's value comes from the server config; the username is
    // the winner who chose it (pickedBy). Slots no winner claimed were seeded
    // randomly, so we credit them to RANDOM rather than a fake user.
    const daily = this.registry.get('daily') as DailyResponse | undefined;
    const config = daily?.config ?? DEFAULT_CONFIG;
    const pickedBy = daily?.pickedBy ?? {};
    const credit = (slot: PickSlot): string => {
      const name = pickedBy[slot];
      if (!name) return 'RANDOM';
      // Reddit names run up to 20 chars. Show as much as we can (the credit is on
      // its own centred line, so it has the full row width) and only trim the very
      // longest so the "…" is rare -- the wordWrap cap below is the hard backstop
      // that keeps anything from bleeding off the stage.
      const short = name.length > 18 ? `${name.slice(0, 18)}…` : name;
      return `u/${short}`;
    };

    const sections: Section[] = [
      {
        label: 'WEAPON',
        options: WEAPON_IDS.map((id) => WEAPONS[id].name),
        final: WEAPONS[config.weapon].name,
        color: '#ff6b6b',
        user: credit('weapon'),
      },
      {
        label: 'WEATHER',
        options: WEATHER_IDS.map((id) => WEATHER_NAMES[id]),
        final: WEATHER_NAMES[config.weather],
        color: '#6cc8ff',
        user: credit('weather'),
      },
      {
        label: 'FIRE DIR',
        options: FIRE_DIR_IDS.map((id) => FIRE_DIRS[id].name),
        final: FIRE_DIRS[config.fireDir].name,
        color: '#ffb347',
        user: credit('fireDir'),
      },
      {
        label: 'HEALTH',
        options: HEALTH_IDS.map((id) => HEALTH_NAMES[id]),
        final: HEALTH_NAMES[config.health],
        color: '#6ee7a0',
        user: credit('health'),
      },
    ];

    // Dim the arena into a dark "results board".
    const overlay = this.add
      .rectangle(
        this.stageX,
        this.stageY,
        this.stageW,
        this.stageH,
        0x05070a,
        0.62
      )
      .setOrigin(0, 0);
    this.stage.add(overlay);

    const labelSize = Phaser.Math.Clamp(this.stageW * 0.036, px(11), px(16));
    const valueSize = Phaser.Math.Clamp(this.stageW * 0.056, px(18), px(30));
    const userSize = Phaser.Math.Clamp(this.stageW * 0.032, px(11), px(15));
    const rowH = this.stageH / sections.length;
    const cxStage = this.stageX + this.stageW * 0.5;

    // Two lines per row so a long username never collides with the pick:
    //   line 1: LABEL (left) · VALUE (centre, slams in)
    //   line 2: the winner's credit, centred + dimmed, directly beneath the value.
    // wordWrap caps every text at the stage width so nothing can bleed off-screen.
    const rowMaxW = this.stageW * 0.9;
    const rows = sections.map((s, i) => {
      const yc = this.stageY + rowH * (i + 0.5);
      const valueY = yc - rowH * 0.13;
      const creditY = yc + rowH * 0.2;
      const label = this.add
        .text(this.stageX + this.stageW * 0.06, valueY, s.label, {
          fontFamily: 'Titan One',
          fontSize: `${labelSize}px`,
          color: '#8b93a0',
          resolution: TEXT_RES,
        })
        .setOrigin(0, 0.5)
        .setAlpha(0);
      const value = this.add
        .text(cxStage, valueY, '', {
          fontFamily: 'Titan One',
          fontSize: `${valueSize}px`,
          color: '#e8eaed',
          resolution: TEXT_RES,
          wordWrap: { width: rowMaxW },
          align: 'center',
        })
        .setOrigin(0.5)
        .setAlpha(0);
      const user = this.add
        .text(cxStage, creditY, s.user, {
          fontFamily: 'Titan One',
          fontSize: `${userSize}px`,
          color: '#7a828e',
          resolution: TEXT_RES,
          // The credit owns its whole line, so give it a touch more width than the
          // value above -- more of the username shows before it has to wrap/clip.
          wordWrap: { width: this.stageW * 0.96 },
          align: 'center',
        })
        .setOrigin(0.5)
        .setAlpha(0);
      this.stage.add([label, value, user]);
      return { section: s, label, value, user, valueY };
    });

    // reel spin time per row
    const SPIN_MS = 680;
    // result slams down
    const STOMP_MS = 240;
    // username fades in
    const USER_MS = 180;
    // brief beat before the first reel
    const LEAD_MS = 200;
    let cur = 0;
    let phase: 'spin' | 'stomp' | 'user' = 'spin';
    let phaseT = -LEAD_MS;
    let flip = 0;

    this.tick = (dt) => {
      floor.tilePositionY -= (px(6) * dt) / 1000;
      const row = rows[cur];
      // all revealed -> hold
      if (!row) return;
      phaseT += dt;

      if (phase === 'spin') {
        if (phaseT < 0) return;
        row.label.setAlpha(1);
        row.value.setAlpha(1).setColor('#cfd4db');
        flip += dt;
        if (flip >= 45) {
          flip = 0;
          const opts = row.section.options;
          const idx = Math.floor(this.demoTime / 45 + cur * 2) % opts.length;
          row.value.setText(opts[idx] ?? '');
        }
        if (phaseT >= SPIN_MS) {
          phase = 'stomp';
          phaseT = 0;
          row.value.setText(row.section.final).setColor(row.section.color);
        }
      } else if (phase === 'stomp') {
        const p = Math.min(1, phaseT / STOMP_MS);
        // Slam the result down from above with a squash-and-settle.
        const land = Math.min(1, p / 0.6);
        const yOff = -rowH * 0.4 * (1 - this.easeOutCubic(land));
        const sc =
          p < 0.6
            ? 2.1 - 1.1 * this.easeOutCubic(land) // 2.1 -> 1.0 as it drops in
            : 1 - 0.16 * Math.sin(((p - 0.6) / 0.4) * Math.PI);
        row.value.setScale(sc).setY(row.valueY + yOff);
        if (p >= 1) {
          row.value.setScale(1).setY(row.valueY);
          phase = 'user';
          phaseT = 0;
        }
      } else {
        const p = Math.min(1, phaseT / USER_MS);
        row.user.setAlpha(p);
        if (p >= 1) {
          cur += 1;
          phase = 'spin';
          phaseT = 0;
        }
      }
    };
  }

  private easeOutCubic(p: number): number {
    const t = 1 - p;
    return 1 - t * t * t;
  }

  /* ---------------------------------------------------------------------- */
  /*  Demo helpers                                                           */
  /* ---------------------------------------------------------------------- */

  private spawnBullet(x: number, y: number, dir: number): void {
    const obj = this.add.circle(x, y, px(3), 0xfde047).setDepth(4);
    this.stage.add(obj);
    this.bullets.push({
      obj,
      vx: Math.cos(dir) * px(360),
      vy: Math.sin(dir) * px(360),
    });
  }

  private advanceBullets(dt: number): void {
    const remain: Bullet[] = [];
    for (const b of this.bullets) {
      b.obj.x += (b.vx * dt) / 1000;
      b.obj.y += (b.vy * dt) / 1000;
      const out =
        b.obj.x < this.stageX - 12 ||
        b.obj.x > this.stageX + this.stageW + 12 ||
        b.obj.y < this.stageY - 12 ||
        b.obj.y > this.stageY + this.stageH + 12;
      if (out) b.obj.destroy();
      else remain.push(b);
    }
    this.bullets = remain;
  }

  private spawnZombie(): void {
    const cx = this.cx();
    const cy = this.cy();
    // Spawn on the side OPPOSITE the player, so it always has to cross to reach
    // the next target -> the player is forever moving and firing.
    const base = this.hero
      ? Math.atan2(this.hero.y - cy, this.hero.x - cx) + Math.PI
      : this.spawnSeq;
    const angle = base + ((this.spawnSeq % 3) - 1) * 0.5;
    this.spawnSeq += 1;
    const x = cx + Math.cos(angle) * this.stageW * 0.42;
    const y = cy + Math.sin(angle) * this.stageH * 0.42;
    const spr = this.add
      .sprite(x, y, 'zombie_walk', 0)
      .setScale(0.85 * RS)
      .play('zombie_walk');
    this.stage.add(spr);
    this.zombies.push({ spr, hp: 1 });
  }

  private nearestZombie(x: number, y: number): Zombie | null {
    let best: Zombie | null = null;
    let bestD = Infinity;
    for (const z of this.zombies) {
      const d = Math.hypot(z.spr.x - x, z.spr.y - y);
      if (d < bestD) {
        bestD = d;
        best = z;
      }
    }
    return best;
  }

  private resolveBulletHits(): void {
    const liveBullets: Bullet[] = [];
    for (const b of this.bullets) {
      let hit = false;
      for (const z of this.zombies) {
        if (Math.hypot(z.spr.x - b.obj.x, z.spr.y - b.obj.y) < px(16)) {
          hit = true;
          z.hp -= 1;
          if (z.hp <= 0) this.killZombie(z);
          break;
        }
      }
      if (hit) b.obj.destroy();
      else liveBullets.push(b);
    }
    this.bullets = liveBullets;
    this.zombies = this.zombies.filter((z) => z.hp > 0);
  }

  private killZombie(z: Zombie): void {
    // Small gore burst, then remove.
    for (let i = 0; i < 5; i++) {
      const a = (Math.PI * 2 * i) / 5;
      const g = this.add
        .circle(z.spr.x, z.spr.y, px(2.5), 0x8a1414)
        .setDepth(3);
      this.stage.add(g);
      this.tweens.add({
        targets: g,
        x: z.spr.x + Math.cos(a) * px(14),
        y: z.spr.y + Math.sin(a) * px(14),
        alpha: 0,
        duration: 260,
        onComplete: () => g.destroy(),
      });
    }
    z.spr.destroy();
  }
}
