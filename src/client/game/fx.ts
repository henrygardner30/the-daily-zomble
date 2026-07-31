import * as Phaser from 'phaser';
import { TEXT_RES } from '../ui';

export type FloatingLabelOptions = {
  color: string;
  size: number;
  // how far it drifts upward before it's gone
  rise: number;
  duration: number;
};

// A label that drifts up and fades: the "+points" on a kill and the "SHIELD" /
// "+1 HP" on a pickup are the same effect with different numbers.
export function floatingLabel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  opts: FloatingLabelOptions
): void {
  const t = scene.add
    .text(x, y, text, {
      fontFamily: 'Titan One',
      fontSize: `${opts.size}px`,
      color: opts.color,
      stroke: '#000000',
      strokeThickness: 3,
      resolution: TEXT_RES,
    })
    .setOrigin(0.5)
    .setDepth(20);
  scene.tweens.add({
    targets: t,
    y: y - opts.rise,
    alpha: 0,
    duration: opts.duration,
    ease: 'Cubic.Out',
    onComplete: () => t.destroy(),
  });
}
