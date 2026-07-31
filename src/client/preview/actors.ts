/* ============================================================================
 *  PREVIEW ACTORS
 *  The two figures every non-gameplay preview draws: the walking hero and the
 *  pulsing aim reticle. The Tutorial's diorama and the PracticeSetup preview
 *  built identical ones; the rest of their preview code is genuinely different
 *  (PracticeSetup layers fog/rain/HP by depth, the diorama clips to a container)
 *  so only these are shared.
 *
 *  Callers own placement -- neither is positioned or parented here.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';
import { RS, px } from '../ui';

// Lightweight preview entities, driven by hand each frame (no physics).
export type Bullet = { obj: GameObjects.Arc; vx: number; vy: number };
export type Zombie = { spr: GameObjects.Sprite; hp: number };

// The player, mid-walk-cycle.
export function makeHeroSprite(scene: Phaser.Scene): GameObjects.Sprite {
  return scene.add
    .sprite(0, 0, 'player_walk', 0)
    .setScale(0.95 * RS)
    .play('player_walk');
}

// The held gun. `texture` varies in PracticeSetup (it previews the chosen weapon).
export function makeWeaponSprite(
  scene: Phaser.Scene,
  texture = 'weapon'
): GameObjects.Image {
  return scene.add.image(0, 0, texture).setScale(2.1 * RS);
}

export type ReticleOptions = {
  // Ring radius in design px.
  radius: number;
  // How far the ring swells on each pulse.
  pulseScale: number;
};

// A pulsing aim reticle: white ring with a red centre dot.
export function makeReticle(
  scene: Phaser.Scene,
  opts: ReticleOptions
): GameObjects.Container {
  const ring = scene.add
    .circle(0, 0, px(opts.radius))
    .setStrokeStyle(px(3), 0xffffff, opts.radius >= 11 ? 0.95 : 0.9);
  const dot = scene.add.circle(0, 0, px(2.5), 0xff3b3b);
  const c = scene.add.container(0, 0, [ring, dot]);
  scene.tweens.add({
    targets: ring,
    scale: opts.pulseScale,
    alpha: 0.4,
    duration: 650,
    yoyo: true,
    repeat: -1,
  });
  return c;
}
