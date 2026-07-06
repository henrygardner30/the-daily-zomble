// This allows people to play with their custom settings as many times as they want

import { Scene, GameObjects } from 'phaser';
import * as Phaser from 'phaser';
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
} from '../modifiers';
import type {
  DailyConfig,
  WeaponId,
  WeatherId,
  FireDirId,
  HealthId,
} from '../../shared/api';
import { TEXT_RES, RS, px } from '../ui';

// Matte (desaturated) red for the full-width bottom button (matches Title/Tutorial).
const BTN_RED = 0xb02a2a;
const BTN_RED_DOWN = 0x8f2020;

// Maps a weapon id to its held-sprite texture (same set the game/Tutorial use).
const WEAPON_TEX: Record<WeaponId, string> = {
  pistol: 'weapon',
  railgun: 'weapon_rail_gun',
  shotgun: 'weapon_shotgun',
  machinegun: 'weapon_machine_gun',
};

// ABSOLUTE screen angle per fire direction, so the preview visibly shoots that
// way (UP shoots up, LEFT shoots left, etc.).
const FIRE_AIM: Record<FireDirId, number> = {
  up: -Math.PI / 2,
  down: Math.PI / 2,
  left: Math.PI,
  right: 0,
};

const RAIN_COUNT = 22;

// Which DailyConfig field a selector row cycles, and the option ids to cycle through.
type RowKey = keyof DailyConfig;
const ROWS: { key: RowKey; label: string; ids: readonly string[] }[] = [
  { key: 'weapon', label: 'WEAPON', ids: WEAPON_IDS },
  { key: 'weather', label: 'WEATHER', ids: WEATHER_IDS },
  { key: 'fireDir', label: 'FIRE DIR', ids: FIRE_DIR_IDS },
  { key: 'health', label: 'HEALTH', ids: HEALTH_IDS },
];

// Lightweight preview entities (driven by hand each frame, no physics).
type Bullet = { obj: GameObjects.Arc; vx: number; vy: number };
type RainDrop = { obj: GameObjects.Rectangle; sp: number };

// Configure-your-practice-run screen: pick the four modifiers and watch a live
// animated preview, then start an UNRANKED run with that config.
export class PracticeSetup extends Scene {
  private config: DailyConfig = { ...DEFAULT_CONFIG };

  // Backdrop.
  private floor!: GameObjects.TileSprite;
  private overlay!: GameObjects.Rectangle;

  // Chrome.
  private header!: GameObjects.Text;
  private back!: GameObjects.Text;
  private btnBg!: GameObjects.Rectangle;
  private btnLabel!: GameObjects.Text;

  // Preview "stage": a framed region the animation plays inside.
  private frame!: GameObjects.Graphics;
  private frameTop!: GameObjects.Graphics;
  private stageX = 0;
  private stageY = 0;
  private stageW = 0;
  private stageH = 0;

  // Preview entities.
  private ground!: GameObjects.TileSprite;
  private groundMaskG!: GameObjects.Graphics;
  private hero!: GameObjects.Sprite;
  private weapon!: GameObjects.Image;
  private reticle!: GameObjects.Container;
  private hpG!: GameObjects.Graphics;
  private fog!: GameObjects.Image;
  private rain: RainDrop[] = [];
  private bullets: Bullet[] = [];
  private heroBaseY = 0;
  private bob = 0;
  private fireAccum = 0;

  // Selector rows (built once in create, positioned in layout).
  private rows: {
    def: (typeof ROWS)[number];
    left: GameObjects.Text;
    right: GameObjects.Text;
    cat: GameObjects.Text;
    value: GameObjects.Text;
  }[] = [];

  constructor() {
    super('PracticeSetup');
  }

  init(): void {
    this.bullets = [];
    this.rain = [];
    this.rows = [];
    this.fireAccum = 0;
    this.bob = 0;
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#0b0d11');

    // Don't mutate the registry's shared config object -- clone today's config.
    this.config = {
      ...((this.registry.get('config') as DailyConfig | undefined) ??
        DEFAULT_CONFIG),
    };

    // Backdrop: tiled dirt, darkened (like Title).
    this.floor = this.add
      .tileSprite(0, 0, 10, 10, 'floorpatch')
      .setOrigin(0, 0)
      .setTileScale(3 * RS)
      .setDepth(-20);
    this.overlay = this.add
      .rectangle(0, 0, 10, 10, 0x05070a, 0.62)
      .setOrigin(0, 0)
      .setDepth(-19);

    // Header + back affordance.
    this.header = this.add
      .text(0, 0, 'PRACTICE SETUP', {
        fontFamily: 'Titan One',
        color: '#ff3b3b',
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);

    this.back = this.add
      .text(0, 0, '‹ HOME', {
        fontFamily: 'Titan One',
        color: '#aab2bd',
        resolution: TEXT_RES,
      })
      .setOrigin(0, 0)
      .setPadding(px(10), px(8), px(14), px(10))
      .setInteractive({ useHandCursor: true });
    this.back.on('pointerover', () => this.back.setColor('#ffd24a'));
    this.back.on('pointerout', () => this.back.setColor('#aab2bd'));
    this.back.on('pointerup', () => this.scene.start('Title'));

    // Preview stage frame + entities.
    this.frame = this.add.graphics().setDepth(0);
    this.frameTop = this.add.graphics().setDepth(60);
    this.createPreview();

    // Selector rows.
    for (const def of ROWS) {
      const left = this.makeArrow('‹', () => this.cycle(def.key, -1));
      const right = this.makeArrow('›', () => this.cycle(def.key, 1));
      const cat = this.add
        .text(0, 0, def.label, {
          fontFamily: 'Titan One',
          color: '#8b93a0',
          align: 'center',
          resolution: TEXT_RES,
        })
        .setOrigin(0.5);
      const value = this.add
        .text(0, 0, '', {
          fontFamily: 'Titan One',
          color: '#ffd24a',
          align: 'center',
          resolution: TEXT_RES,
        })
        .setOrigin(0.5);
      this.rows.push({ def, left, right, cat, value });
    }

    // Full-width matte-red PRACTICE button pinned to the bottom.
    this.btnBg = this.add
      .rectangle(0, 0, 10, 10, BTN_RED)
      .setOrigin(0, 0)
      .setDepth(20)
      .setInteractive({ useHandCursor: true });
    this.btnLabel = this.add
      .text(0, 0, 'PRACTICE', {
        fontFamily: 'Titan One',
        color: '#fff5f5',
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5)
      .setDepth(21);
    this.btnBg.on('pointerover', () => this.btnBg.setFillStyle(BTN_RED_DOWN));
    this.btnBg.on('pointerout', () => this.btnBg.setFillStyle(BTN_RED));
    this.btnBg.on('pointerdown', () => {
      this.btnBg.setFillStyle(BTN_RED_DOWN);
      this.startRun();
    });

    this.layout(this.scale.width, this.scale.height);
    this.scale.on('resize', (s: Phaser.Structs.Size) =>
      this.layout(s.width, s.height)
    );
  }

  // A comfortable tap target arrow with a hover colour change.
  private makeArrow(glyph: string, onTap: () => void): GameObjects.Text {
    const t = this.add
      .text(0, 0, glyph, {
        fontFamily: 'Titan One',
        color: '#e8eaed',
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5)
      .setPadding(px(16), px(10), px(16), px(10))
      .setInteractive({ useHandCursor: true });
    t.on('pointerover', () => t.setColor('#ffd24a'));
    t.on('pointerout', () => t.setColor('#e8eaed'));
    t.on('pointerdown', onTap);
    return t;
  }

  /* ---------------------------------------------------------------------- */
  /*  Selection                                                              */
  /* ---------------------------------------------------------------------- */

  // Cycle one modifier (wrapping) and refresh the preview + that row's label.
  private cycle(key: RowKey, dir: number): void {
    const def = ROWS.find((r) => r.key === key);
    if (!def) return;
    const ids = def.ids;
    const cur = (this.config as Record<string, string>)[key] ?? '';
    let idx = ids.indexOf(cur);
    if (idx < 0) idx = 0;
    const next = ids[(idx + dir + ids.length) % ids.length];
    if (next === undefined) return;
    (this.config as Record<string, string>)[key] = next;
    this.applyConfig();
  }

  // Display name for a modifier value.
  private valueName(key: RowKey, id: string): string {
    switch (key) {
      case 'weapon':
        return WEAPONS[id as WeaponId].name;
      case 'weather':
        return WEATHER_NAMES[id as WeatherId];
      case 'fireDir':
        return FIRE_DIRS[id as FireDirId].name;
      case 'health':
        return HEALTH_NAMES[id as HealthId] ?? id;
    }
  }

  // Push the current config into the preview + the row value labels.
  private applyConfig(): void {
    const gap = px(20);
    for (const r of this.rows) {
      const id = (this.config as Record<string, string>)[r.def.key] ?? '';
      r.value.setText(this.valueName(r.def.key, id));
      // Tuck the arrows right against the value text (it's centered).
      const half = r.value.displayWidth / 2;
      r.left.setX(r.value.x - half - gap);
      r.right.setX(r.value.x + half + gap);
    }
    this.weapon.setTexture(WEAPON_TEX[this.config.weapon]);
    this.fog.setVisible(this.config.weather === 'fog');
    const rainOn = this.config.weather === 'rain';
    for (const d of this.rain) d.obj.setVisible(rainOn);
    this.drawHp();
  }

  /* ---------------------------------------------------------------------- */
  /*  Preview                                                                */
  /* ---------------------------------------------------------------------- */

  private cx(): number {
    return this.stageX + this.stageW / 2;
  }
  private cy(): number {
    return this.stageY + this.stageH / 2;
  }

  // Builds the animated player, held weapon, HP bar and weather, all once.
  private createPreview(): void {
    this.makeFogTexture();

    // Depth order: frame(0) < floor(2) < weather/fog(8) < moveLine(9) < hero(10) <
    // weapon(12) < bullets(14) < hp(16) < cursor(18) < red border(60).
    // Real dirt/grass ground (same texture as the arena), clipped to the rounded
    // stage -- so the dark gun + fog read clearly instead of black-on-black.
    this.ground = this.add
      .tileSprite(0, 0, 10, 10, 'floorpatch')
      .setOrigin(0, 0)
      .setTileScale(3 * RS)
      .setDepth(2);
    this.groundMaskG = this.add.graphics().setVisible(false);
    this.ground.setMask(this.groundMaskG.createGeometryMask());

    this.fog = this.add
      .image(0, 0, 'practiceFog')
      .setDepth(8)
      .setVisible(false);
    this.rain = [];
    for (let i = 0; i < RAIN_COUNT; i++) {
      const obj = this.add
        .rectangle(0, 0, px(2), px(12), 0x9bd2ff, 0.5)
        .setDepth(8)
        .setVisible(false);
      this.rain.push({ obj, sp: px(280 + Math.random() * 180) });
    }
    this.hero = this.add
      .sprite(0, 0, 'player_walk', 0)
      .setScale(0.95 * RS)
      .setDepth(10)
      .play('player_walk');
    this.weapon = this.add
      .image(0, 0, WEAPON_TEX[this.config.weapon])
      .setScale(2.1 * RS)
      .setDepth(12);
    this.hpG = this.add.graphics().setDepth(16);

    // Cursor above the player: the player always RUNS toward it, and fire direction
    // is relative to that heading -- so this makes "Forward / Left / ..." make sense.
    const ring = this.add
      .circle(0, 0, px(9))
      .setStrokeStyle(px(3), 0xffffff, 0.9);
    const dot = this.add.circle(0, 0, px(2.5), 0xff3b3b);
    this.reticle = this.add.container(0, 0, [ring, dot]).setDepth(18);
    this.tweens.add({
      targets: ring,
      scale: 1.3,
      alpha: 0.4,
      duration: 650,
      yoyo: true,
      repeat: -1,
    });
  }

  // Radial-gradient fog vignette: clear centre -> dark edges (same as the game).
  private makeFogTexture(): void {
    if (this.textures.exists('practiceFog')) return;
    const cv = this.textures.createCanvas('practiceFog', 256, 256);
    if (!cv) return;
    const grd = cv.context.createRadialGradient(128, 128, 12, 128, 128, 132);
    grd.addColorStop(0, 'rgba(5,7,10,0)');
    grd.addColorStop(0.16, 'rgba(5,7,10,0)');
    grd.addColorStop(0.42, 'rgba(5,7,10,0.85)');
    grd.addColorStop(1, 'rgba(5,7,10,1)');
    cv.context.fillStyle = grd;
    cv.context.fillRect(0, 0, 256, 256);
    cv.refresh();
  }

  // Segmented HP bar near the bottom of the stage; segments = selected health.
  private drawHp(): void {
    const HP = Number(this.config.health);
    const w = this.stageW * 0.5;
    const h = px(14);
    const x = this.cx() - w / 2;
    const y = this.stageY + this.stageH * 0.82;
    const seg = w / HP;
    const g = this.hpG;
    g.clear();
    for (let i = 0; i < HP; i++) {
      g.fillStyle(0xef4444, 1);
      g.fillRect(x + i * seg + px(1), y, seg - px(2), h);
    }
    g.lineStyle(px(2), 0x000000, 0.5).strokeRect(x, y, w, h);
  }

  // Positions the held weapon at the player's side, pointing along `aim`, using the
  // SAME geometry as the game: the gun extends forward by a share of its own length
  // (so longer guns reach further) and the muzzle sits at its tip. The player runs
  // toward the cursor (up), so the body doesn't flip -- only the weapon swings.
  private aimWeapon(aim: number): void {
    const ca = Math.cos(aim);
    const sa = Math.sin(aim);
    const side = ca >= 0 ? 1 : -1;
    const isPistol = this.config.weapon === 'pistol';
    const fwd = px(6) + (isPistol ? 0 : this.weapon.displayWidth * 0.28);
    this.weapon
      .setPosition(
        this.hero.x + px(14) * side + ca * fwd,
        this.hero.y + sa * fwd
      )
      .setRotation(aim)
      .setFlipY(ca < 0);
  }

  // Fires the selected weapon's spray (pellets / spread / fire rate) along `aim`.
  private fire(aim: number): void {
    const w = WEAPONS[this.config.weapon];
    // Muzzle = the gun barrel's tip (weapon position + half its length along aim),
    // exactly like the game -- so the flash/bullets leave the gun, not the body.
    const barrel = this.weapon.displayWidth / 2;
    const bx = this.weapon.x + Math.cos(aim) * barrel;
    const by = this.weapon.y + Math.sin(aim) * barrel;
    for (let i = 0; i < w.pellets; i++) {
      const a =
        aim +
        Phaser.Math.DegToRad(
          Phaser.Math.FloatBetween(-w.spreadDeg / 2, w.spreadDeg / 2)
        );
      const obj = this.add.circle(bx, by, px(3), 0xfde047).setDepth(14);
      this.bullets.push({
        obj,
        vx: Math.cos(a) * px(360),
        vy: Math.sin(a) * px(360),
      });
    }
    // Quick muzzle flash.
    const fl = this.add.circle(bx, by, px(6), 0xffffff).setDepth(14);
    this.tweens.add({
      targets: fl,
      alpha: 0,
      duration: 90,
      onComplete: () => fl.destroy(),
    });
  }

  // Advances + culls bullets each frame within the stage rect.
  private advanceBullets(dt: number): void {
    const remain: Bullet[] = [];
    for (const b of this.bullets) {
      b.obj.x += (b.vx * dt) / 1000;
      b.obj.y += (b.vy * dt) / 1000;
      const out =
        b.obj.x < this.stageX - px(6) ||
        b.obj.x > this.stageX + this.stageW + px(6) ||
        b.obj.y < this.stageY - px(6) ||
        b.obj.y > this.stageY + this.stageH + px(6);
      if (out) b.obj.destroy();
      else remain.push(b);
    }
    this.bullets = remain;
  }

  // Falling rain, recycled to the top when it leaves the stage bottom.
  private updateRain(dt: number): void {
    if (this.config.weather !== 'rain') return;
    for (const d of this.rain) {
      d.obj.y += (d.sp * dt) / 1000;
      d.obj.x -= (d.sp * 0.12 * dt) / 1000;
      if (d.obj.y > this.stageY + this.stageH) {
        d.obj.y = this.stageY - px(12);
        d.obj.x = this.stageX + Math.random() * this.stageW;
      }
    }
  }

  override update(_time: number, delta: number): void {
    if (!this.hero) return;

    // Subtle idle bob.
    this.bob += delta * 0.004;
    this.hero.y = this.heroBaseY + Math.sin(this.bob) * px(4);

    // Cursor sits above the player = the heading they run toward (fire direction is
    // relative to it).
    this.reticle.setPosition(this.hero.x, this.hero.y - this.stageH * 0.28);

    const aim = FIRE_AIM[this.config.fireDir];
    this.aimWeapon(aim);

    this.fireAccum += delta;
    if (this.fireAccum >= WEAPONS[this.config.weapon].fireRateMs) {
      this.fireAccum = 0;
      this.fire(aim);
    }
    this.advanceBullets(delta);
    this.updateRain(delta);
  }

  /* ---------------------------------------------------------------------- */
  /*  Layout                                                                 */
  /* ---------------------------------------------------------------------- */

  private layout(width: number, height: number): void {
    this.cameras.resize(width, height);

    // Backdrop fills the screen.
    this.floor.setSize(width, height);
    this.overlay.setSize(width, height);

    // Back affordance pinned top-left; header centered BELOW it so the two never
    // overlap on narrow screens.
    this.back
      .setFontSize(Phaser.Math.Clamp(width * 0.038, px(13), px(18)))
      .setPosition(px(6), px(6));
    this.header
      .setFontSize(Phaser.Math.Clamp(width * 0.06, px(22), px(38)))
      .setPosition(width / 2, height * 0.11);

    // Preview stage: a framed region ~15%..48% of height.
    const stageY = height * 0.15;
    const stageBottom = height * 0.48;
    const stageW = Math.min(width * 0.9, px(460));
    const stageH = stageBottom - stageY;
    const stageX = (width - stageW) / 2;
    this.stageX = stageX;
    this.stageY = stageY;
    this.stageW = stageW;
    this.stageH = stageH;
    this.drawFrame();

    // Re-centre the preview entities.
    this.heroBaseY = this.cy();
    this.hero.setPosition(this.cx(), this.heroBaseY);
    this.fog.setPosition(this.cx(), this.cy()).setDisplaySize(stageW, stageH);
    for (const d of this.rain) {
      d.obj.setPosition(
        stageX + Math.random() * stageW,
        stageY + Math.random() * stageH
      );
    }

    // Full-width PRACTICE button pinned to the bottom.
    const btnH = Phaser.Math.Clamp(height * 0.12, px(54), px(100));
    const btnTop = height - btnH;
    this.btnBg.setPosition(0, btnTop).setSize(width, btnH);
    this.btnLabel
      // Same label sizing as the SHARE/PLAY bars (capped by height too, so it does
      // not balloon on wide/short screens the way a width-only formula does).
      .setFontSize(
        Phaser.Math.Clamp(
          Math.min(width * 0.095, height * 0.067),
          px(26),
          px(50)
        )
      )
      .setPosition(width / 2, btnTop + btnH / 2);

    // Four selector rows between ~53% and the button. The arrows hug the value (the
    // exact X is set in applyConfig from the value's width); here we set Y + sizes.
    const rowsTop = height * 0.51;
    const rowsBottom = btnTop - px(12);
    const rowH = (rowsBottom - rowsTop) / this.rows.length;
    // Sizes scale with the ROW HEIGHT (not width) so the category label and value
    // never bleed into each other or into adjacent rows on short screens.
    const arrowSize = Phaser.Math.Clamp(rowH * 0.5, px(20), px(40));
    const catSize = Phaser.Math.Clamp(rowH * 0.28, px(11), px(15));
    const valSize = Phaser.Math.Clamp(rowH * 0.4, px(17), px(27));
    this.rows.forEach((r, i) => {
      const yc = rowsTop + rowH * (i + 0.5);
      const valY = yc + rowH * 0.18;
      r.cat.setFontSize(catSize).setPosition(width / 2, yc - rowH * 0.27);
      r.value.setFontSize(valSize).setPosition(width / 2, valY);
      r.left.setFontSize(arrowSize).setY(valY);
      r.right.setFontSize(arrowSize).setY(valY);
    });

    // Sync the value labels + arrow positions + preview to the current config.
    this.applyConfig();
  }

  // Dark rounded panel with a thin red border (border drawn on its own top layer).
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
    // Floor fills the stage, clipped to the rounded rect via the mask graphics.
    this.ground
      .setPosition(this.stageX, this.stageY)
      .setSize(this.stageW, this.stageH);
    this.groundMaskG
      .clear()
      .fillStyle(0xffffff)
      .fillRoundedRect(this.stageX, this.stageY, this.stageW, this.stageH, r);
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
  /*  Wiring                                                                 */
  /* ---------------------------------------------------------------------- */

  // Start an UNRANKED run with the chosen config (the Game scene reads these).
  private startRun(): void {
    this.registry.set('config', this.config);
    this.registry.set('ranked', false);
    this.scene.start('Game');
  }
}
