/* ============================================================================
 *  POWERUP DROPS
 *
 *  A dead zombie rarely leaves a heart (+1 max HP) or a shield (absorbs the next
 *  hit). Both are plain Images we hit-test against the player each frame -- no
 *  physics body needed for a 28px pickup, and it keeps them out of the
 *  bullet/zombie overlap sets.
 *
 *  This owns the items on the ground only. Applying what was collected (health,
 *  shield state) stays with the scene -- see Game.collectHeart/collectShield.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';
import {
  DROP_CHANCE,
  DROP_COOLDOWN_MS,
  MAX_PICKUPS_ON_GROUND,
  PICKUP_BLINK_MS,
  PICKUP_GRAB_RADIUS,
  PICKUP_LIFE_MS,
  PICKUP_SCALE,
  PLAYER_HP_CEILING,
} from './tuning';

export type PickupKind = 'heart' | 'shield';

// What the drop roll needs to know about the player right now.
export type DropContext = {
  hp: number;
  maxHp: number;
  shieldActive: boolean;
};

export class PickupSystem {
  private items: GameObjects.Image[] = [];
  // gate for the drop cooldown (see DROP_COOLDOWN_MS)
  private nextDropAt = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  // Fresh state for a new run (Phaser reuses the scene instance on restart).
  reset(): void {
    this.items = [];
    this.nextDropAt = 0;
  }

  // Rolled at every kill. Rarity comes from the cooldown far more than the roll.
  maybeDrop(x: number, y: number, now: number, ctx: DropContext): void {
    if (now < this.nextDropAt) return;
    if (this.items.length >= MAX_PICKUPS_ON_GROUND) return;
    if (Math.random() >= DROP_CHANCE) return;

    // Never drop something that would do nothing: a second shield is wasted while
    // one is up, and a heart is wasted at full HP on a maxed-out bar.
    const heartUseful = ctx.maxHp < PLAYER_HP_CEILING || ctx.hp < ctx.maxHp;
    let kind: PickupKind;
    if (ctx.shieldActive) {
      if (!heartUseful) return;
      kind = 'heart';
    } else if (!heartUseful) {
      kind = 'shield';
    } else {
      kind = Math.random() < 0.5 ? 'heart' : 'shield';
    }

    this.nextDropAt = now + DROP_COOLDOWN_MS;
    this.spawn(x, y, kind, now);
  }

  // Collection + expiry. Returns the kind collected this frame, if any -- the
  // caller applies its effect.
  update(now: number, playerX: number, playerY: number): PickupKind | null {
    let collected: PickupKind | null = null;

    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (!item || !item.active) {
        this.items.splice(i, 1);
        continue;
      }

      const halo = item.getData('halo');
      if (halo instanceof Phaser.GameObjects.Image && halo.active) {
        halo.setPosition(item.x, item.y);
      }

      const remaining = Number(item.getData('expiresAt')) - now;
      if (remaining <= 0) {
        this.remove(i);
        continue;
      }
      // Blink out the last few seconds as a "hurry up" tell.
      if (remaining < PICKUP_BLINK_MS) {
        item.setVisible(Math.floor(remaining / 130) % 2 === 0);
      }

      if (
        Phaser.Math.Distance.Between(playerX, playerY, item.x, item.y) <
        PICKUP_GRAB_RADIUS
      ) {
        collected = item.getData('kind') as PickupKind;
        this.remove(i);
      }
    }

    return collected;
  }

  /* ------------------------------ internals ------------------------------ */

  private spawn(x: number, y: number, kind: PickupKind, now: number): void {
    const item = this.scene.add
      .image(x, y, kind === 'heart' ? 'pu_heart' : 'pu_shield')
      .setScale(PICKUP_SCALE)
      // above corpses/props, below the player
      .setDepth(8);
    item.setData('kind', kind);
    item.setData('expiresAt', now + PICKUP_LIFE_MS);

    // Bob + glow so it reads as a pickup and not set-dressing. Raw units, not
    // px(): world space is already DPR-normalised by the camera zoom (see ui/).
    this.scene.tweens.add({
      targets: item,
      y: y - 5,
      duration: 620,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    const halo = this.scene.add
      .image(x, y, 'pu_halo')
      .setTint(kind === 'heart' ? 0xff5a5a : 0x5ad2ff)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(7)
      .setAlpha(0.5);
    this.scene.tweens.add({
      targets: halo,
      scale: 1.35,
      alpha: 0.16,
      duration: 780,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    item.setData('halo', halo);

    this.items.push(item);
  }

  // Destroys the pickup AND its halo; the bob/glow tweens die with their targets.
  private remove(index: number): void {
    const item = this.items[index];
    this.items.splice(index, 1);
    if (!item) return;
    const halo = item.getData('halo');
    if (halo instanceof Phaser.GameObjects.Image) halo.destroy();
    item.destroy();
  }
}
