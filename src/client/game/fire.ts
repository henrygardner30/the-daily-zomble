import * as Phaser from 'phaser';
import { FIRE_SCALE } from './tuning';

// Animated tileset fire (looping explosion frames, tinted orange so it reads as
// flame). Each fire gets a random start frame, speed and size so they all flicker
// differently.
//
// Standalone because both the map builder (ambient hazards) and the gameplay
// scene (a gas can going up mid-run) need to make one.
export function createFire(
  scene: Phaser.Scene,
  x: number,
  y: number
): Phaser.GameObjects.Sprite {
  const fire = scene.add
    .sprite(x, y, 'fire_anim', 0)
    .play({ key: 'fire_anim', startFrame: Phaser.Math.Between(0, 2) })
    .setScale(FIRE_SCALE * Phaser.Math.FloatBetween(0.8, 1.2))
    .setTint(0xff7a1a)
    .setDepth(7);
  // vary flicker speed
  fire.anims.timeScale = Phaser.Math.FloatBetween(0.55, 1.1);
  return fire;
}

// The harm radius for a placed fire: the flame's own footprint plus the player's
// hitbox, so any touch (not just dead-centre) burns.
export function fireHarmRadius(fire: Phaser.GameObjects.Sprite): number {
  return fire.displayWidth * 0.42 + 14;
}
