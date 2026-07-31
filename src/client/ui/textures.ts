/* ============================================================================
 *  GENERATED UI TEXTURES
 *  Canvas-composed radial gradients used by the menu backdrops. Title and
 *  GameOver each used to build their own byte-identical pair under different
 *  keys ('titleglow'/'go_glow'); they now share one.
 * ========================================================================== */

import * as Phaser from 'phaser';

// The warm fire glow behind the hero / stats.
export const GLOW_TEX = 'ui_glow';
// Edge darkening laid over the whole screen.
export const VIGNETTE_TEX = 'ui_vignette';

const SIZE = 256;

// Paint a radial gradient into a canvas texture. No-op if the key already
// exists, so scenes can call this unconditionally in create().
export function makeRadialTexture(
  scene: Phaser.Scene,
  key: string,
  innerRadius: number,
  outerRadius: number,
  stops: [number, string][]
): void {
  if (scene.textures.exists(key)) return;
  const c = scene.textures.createCanvas(key, SIZE, SIZE);
  if (!c) return;
  const half = SIZE / 2;
  const g = c.context.createRadialGradient(
    half,
    half,
    innerRadius,
    half,
    half,
    outerRadius
  );
  for (const [at, color] of stops) g.addColorStop(at, color);
  c.context.fillStyle = g;
  c.context.fillRect(0, 0, SIZE, SIZE);
  c.refresh();
}

// Both backdrop textures, built once per game run.
export function ensureBackdropTextures(scene: Phaser.Scene): void {
  makeRadialTexture(scene, GLOW_TEX, 8, 128, [
    [0, 'rgba(255,140,48,0.55)'],
    [0.6, 'rgba(200,70,30,0.18)'],
    [1, 'rgba(200,70,30,0)'],
  ]);
  makeRadialTexture(scene, VIGNETTE_TEX, 70, 150, [
    [0, 'rgba(5,7,10,0)'],
    [1, 'rgba(5,7,10,0.92)'],
  ]);
}
