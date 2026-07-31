/* ============================================================================
 *  SHIELD BUBBLE
 *  The ring around the player while a shield is up. The shield's *state* stays
 *  on the scene (damagePlayer consumes it, the HUD outlines the health bar with
 *  it) -- this owns only the visual.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';
import { SHIELD_FX_SCALE } from './tuning';

export class ShieldFx {
  // Created once on first use and reused: hidden when unshielded.
  private bubble?: GameObjects.Image | undefined;

  constructor(private readonly scene: Phaser.Scene) {}

  // Pop the bubble in around the player.
  show(x: number, y: number): void {
    if (!this.bubble) {
      this.bubble = this.scene.add
        .image(x, y, 'pu_bubble')
        .setScale(SHIELD_FX_SCALE)
        .setBlendMode(Phaser.BlendModes.ADD)
        // just above the player + gun so the ring reads as surrounding them
        .setDepth(12);
    }
    // A break tween may still be running (shield re-grabbed within ~260ms of
    // popping); its onComplete would hide the new bubble. Cancel it first.
    this.scene.tweens.killTweensOf(this.bubble);
    this.bubble
      .setVisible(true)
      .setAlpha(0.9)
      .setScale(SHIELD_FX_SCALE * 1.5);
    this.scene.tweens.add({
      targets: this.bubble,
      scale: SHIELD_FX_SCALE,
      duration: 220,
      ease: 'Back.Out',
    });
  }

  // Keeps the bubble glued to the player and gently breathing.
  follow(x: number, y: number, now: number): void {
    if (!this.bubble) return;
    this.bubble.setPosition(x, y);
    // cheap idle shimmer, no tween bookkeeping
    this.bubble.setAlpha(0.62 + Math.sin(now / 220) * 0.16);
  }

  // Flash the ring outward, then park it hidden for the next shield.
  // `stillShielded` is checked on completion so a shield picked up during the
  // break animation isn't hidden by this tween's tail.
  break(stillShielded: () => boolean): void {
    const fx = this.bubble;
    if (!fx) return;
    this.scene.tweens.add({
      targets: fx,
      scale: SHIELD_FX_SCALE * 2.1,
      alpha: 0,
      duration: 260,
      ease: 'Cubic.Out',
      onComplete: () => {
        // Belt-and-braces with killTweensOf: never hide a shield picked up since.
        if (fx.active && !stillShielded()) {
          fx.setVisible(false).setScale(SHIELD_FX_SCALE);
        }
      },
    });
  }

  // Phaser destroys the old scene's objects on restart -- just drop the handle.
  reset(): void {
    this.bubble = undefined;
  }
}
