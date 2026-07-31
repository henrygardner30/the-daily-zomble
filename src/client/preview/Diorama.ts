/* ============================================================================
 *  PREVIEW DIORAMA
 *  A small framed "mini arena" driven by hand each frame (no physics): a tiled
 *  floor clipped to a rounded rect, a hero + held weapon, an aim reticle, and
 *  lightweight bullets/zombies. The Tutorial's four animated steps are built on
 *  top of this.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';
import { RS, px } from '../ui';
import {
  type Bullet,
  type Zombie,
  makeHeroSprite,
  makeReticle,
  makeWeaponSprite,
} from './actors';

export type { Bullet, Zombie } from './actors';

// What a demo returns: called with the frame delta while it's on screen.
export type TickFn = (dt: number) => void;

export type StageRect = { x: number; y: number; w: number; h: number };

export class Diorama {
  readonly stage: GameObjects.Container;
  readonly floor: GameObjects.TileSprite;

  readonly stageX: number;
  readonly stageY: number;
  readonly stageW: number;
  readonly stageH: number;

  // Time since this diorama was built; demos drive their animation off it.
  demoTime = 0;

  bullets: Bullet[] = [];
  zombies: Zombie[] = [];
  hero: GameObjects.Sprite | null = null;
  weapon: GameObjects.Image | null = null;
  reticle: GameObjects.Container | null = null;
  fireAccum = 0;
  spawnAccum = 0;
  spawnSeq = 0;

  // Cursor/player circle: the player trails the cursor by `lag` radians.
  private orbit = { cx: 0, cy: 0, rC: 0, rP: 0, lag: 0.9, period: 950 };

  constructor(
    readonly scene: Phaser.Scene,
    rect: StageRect
  ) {
    this.stageX = rect.x;
    this.stageY = rect.y;
    this.stageW = rect.w;
    this.stageH = rect.h;

    this.stage = scene.add.container(0, 0);

    // Clip everything to the rounded stage rect.
    const maskG = scene.make.graphics({}, false);
    maskG.fillStyle(0xffffff);
    maskG.fillRoundedRect(rect.x, rect.y, rect.w, rect.h, px(14));
    this.stage.setMask(maskG.createGeometryMask());

    // Tiled dirt floor shared by every demo.
    this.floor = scene.add
      .tileSprite(rect.x, rect.y, rect.w, rect.h, 'floorpatch')
      .setOrigin(0, 0)
      .setTileScale(2 * RS);
    this.stage.add(this.floor);
  }

  destroy(): void {
    this.stage.destroy();
  }

  cx(): number {
    return this.stageX + this.stageW / 2;
  }

  cy(): number {
    return this.stageY + this.stageH / 2;
  }

  // A pulsing aim reticle the player chases / fires toward.
  makeReticle(): GameObjects.Container {
    const c = makeReticle(this.scene, { radius: 11, pulseScale: 1.35 });
    c.setPosition(this.cx(), this.cy());
    this.stage.add(c);
    return c;
  }

  makeHero(x: number, y: number): GameObjects.Sprite {
    const hero = makeHeroSprite(this.scene).setPosition(x, y);
    this.stage.add(hero);
    return hero;
  }

  makeWeapon(): GameObjects.Image {
    const w = makeWeaponSprite(this.scene).setDepth(5);
    this.stage.add(w);
    return w;
  }

  // Base orbit radius that fits the stage.
  orbitR(): number {
    return Math.min(this.stageW * 0.3, this.stageH * 0.32);
  }

  // Sets up the cursor + player so the player follows the cursor around a circle.
  setupOrbit(rCursor: number, rPlayer: number, period: number): void {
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
  updateOrbit(): number {
    const o = this.orbit;
    if (!this.hero || !this.reticle) return 0;
    const a = this.demoTime / o.period;
    this.reticle.setPosition(
      o.cx + Math.cos(a) * o.rC,
      o.cy + Math.sin(a) * o.rC
    );

    const pa = a - o.lag;
    const hx = o.cx + Math.cos(pa) * o.rP;
    const hy = o.cy + Math.sin(pa) * o.rP;
    const vx = hx - this.hero.x;
    this.hero.setPosition(hx, hy);
    if (Math.abs(vx) > 0.15) this.hero.setFlipX(vx < 0);
    return pa;
  }

  // Positions the held weapon at the player's side, pointing along `aim`.
  aimWeapon(aim: number): void {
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

  spawnBullet(x: number, y: number, dir: number): void {
    const obj = this.scene.add.circle(x, y, px(3), 0xfde047).setDepth(4);
    this.stage.add(obj);
    this.bullets.push({
      obj,
      vx: Math.cos(dir) * px(360),
      vy: Math.sin(dir) * px(360),
    });
  }

  advanceBullets(dt: number): void {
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

  spawnZombie(): void {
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
    const spr = this.scene.add
      .sprite(x, y, 'zombie_walk', 0)
      .setScale(0.85 * RS)
      .play('zombie_walk');
    this.stage.add(spr);
    this.zombies.push({ spr, hp: 1 });
  }

  nearestZombie(x: number, y: number): Zombie | null {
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

  resolveBulletHits(): void {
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

  killZombie(z: Zombie): void {
    // Small gore burst, then remove.
    for (let i = 0; i < 5; i++) {
      const a = (Math.PI * 2 * i) / 5;
      const g = this.scene.add
        .circle(z.spr.x, z.spr.y, px(2.5), 0x8a1414)
        .setDepth(3);
      this.stage.add(g);
      this.scene.tweens.add({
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
