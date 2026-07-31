/* ============================================================================
 *  TEXT EFFECTS
 *  The "stamp" entrances shared by the Title and GameOver screens.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';

// Slam a text down from above with a Back overshoot. `shake` kicks the camera on
// landing (used for the final beat of a sequence).
export function stompIn(
  scene: Phaser.Scene,
  t: GameObjects.Text,
  delay = 0,
  shake = false
): void {
  const homeY = t.y;
  t.setScale(1.6)
    .setAlpha(0)
    .setY(homeY - 28);
  scene.tweens.add({
    targets: t,
    scale: 1,
    alpha: 1,
    y: homeY,
    duration: 380,
    delay,
    ease: 'Back.easeOut',
    onComplete: () => {
      if (shake) scene.cameras.main.shake(150, 0.006);
    },
  });
}

// Scale-only variant: the text swells in from oversized without moving. Used for
// the Title block, where the layout has already placed each line exactly.
export function scaleIn(
  scene: Phaser.Scene,
  targets: GameObjects.Text[]
): void {
  for (const t of targets) {
    const home = t.scale;
    t.setScale(home * 1.7).setAlpha(0);
    scene.tweens.add({
      targets: t,
      scale: home,
      alpha: 1,
      duration: 420,
      ease: 'Back.easeOut',
    });
  }
}

// Small "pop" for chips/labels appearing after a data load.
export function popIn(scene: Phaser.Scene, targets: GameObjects.GameObject[]) {
  for (const o of targets) {
    scene.tweens.add({
      targets: o,
      scale: { from: 0.7, to: 1 },
      duration: 260,
      ease: 'Back.easeOut',
    });
  }
}
