/* ============================================================================
 *  MENU BACKDROP
 *  Tiled dirt + dark overlay, optionally a pulsing warm glow and an edge
 *  vignette. Title / GameOver / Credits / PracticeSetup each hand-rolled this.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';
import { RS } from './scale';
import { ensureBackdropTextures, GLOW_TEX, VIGNETTE_TEX } from './textures';

export type GlowOptions = {
  depth: number;
  alphaFrom: number;
  alphaTo: number;
  scale: number;
  duration: number;
};

export type BackdropOptions = {
  // How much of the dirt to darken. Title/GameOver 0.5; Credits/Practice 0.62.
  overlayAlpha: number;
  // Omit for a flat backdrop (Credits, PracticeSetup).
  glow?: Partial<GlowOptions> | undefined;
  // Vignette depth differs: it sits ABOVE the hero on Title (5) and below the
  // stats on GameOver (-5). Omit for no vignette.
  vignetteDepth?: number | undefined;
};

const GLOW_DEFAULTS: GlowOptions = {
  depth: -10,
  alphaFrom: 0.55,
  alphaTo: 0.9,
  scale: 1.08,
  duration: 1600,
};

export class Backdrop {
  readonly floor: GameObjects.TileSprite;
  readonly overlay: GameObjects.Rectangle;
  readonly glow?: GameObjects.Image | undefined;
  readonly vignette?: GameObjects.Image | undefined;

  constructor(scene: Phaser.Scene, opts: BackdropOptions) {
    ensureBackdropTextures(scene);

    this.floor = scene.add
      .tileSprite(0, 0, 10, 10, 'floorpatch')
      .setOrigin(0, 0)
      .setTileScale(3 * RS)
      .setDepth(-20);
    this.overlay = scene.add
      .rectangle(0, 0, 10, 10, 0x05070a, opts.overlayAlpha)
      .setOrigin(0, 0)
      .setDepth(-19);

    if (opts.glow) {
      const g = { ...GLOW_DEFAULTS, ...opts.glow };
      this.glow = scene.add
        .image(0, 0, GLOW_TEX)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(g.depth);
      scene.tweens.add({
        targets: this.glow,
        alpha: { from: g.alphaFrom, to: g.alphaTo },
        scale: g.scale,
        duration: g.duration,
        yoyo: true,
        repeat: -1,
      });
    }

    if (opts.vignetteDepth !== undefined) {
      this.vignette = scene.add
        .image(0, 0, VIGNETTE_TEX)
        .setOrigin(0, 0)
        .setDepth(opts.vignetteDepth);
    }
  }

  // Stretch the full-screen layers. Call from the scene's layout().
  resize(width: number, height: number): void {
    this.floor.setSize(width, height);
    this.overlay.setSize(width, height);
    this.vignette?.setPosition(0, 0).setDisplaySize(width, height);
  }

  // Park the glow behind whatever it's lighting (the hero, the stat stack).
  setGlow(x: number, y: number, size: number): void {
    this.glow?.setPosition(x, y).setDisplaySize(size, size);
  }
}
