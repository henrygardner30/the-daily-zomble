// Texture composition shared by Boot (title art) and Preloader (everything else).
//
// These used to be private methods on Preloader. Boot now needs two of them so it
// can build the title screen's art BEFORE the bulk load runs -- that's what lets
// the popup open straight onto the big zombie instead of a progress bar.

import * as Phaser from 'phaser';

// Terrain tiles composed into the 'floorpatch' texture.
export const FLOOR_VARIANTS = ['floor0', 'floor1', 'floor2', 'floor3'];

// The minimum art the Title scene needs: the dirt backdrop + the hero zombie.
// Eight 16px pngs, so Boot stays fast enough to have no loading UI of its own.
export const TITLE_TEXTURES = [...FLOOR_VARIANTS, 'bz0', 'bz1', 'bz2', 'bz3'];

// Fired on `game.events` once Preloader has finished the bulk load. Title gates
// its PLAY button on this, since tapping through before the game's assets exist
// would start Tutorial/Game with missing textures.
export const ASSETS_READY = 'assets-ready';

// Composes trimmed frames into a uniform spritesheet, each frame centered in a
// 48px cell and pixel-upscaled (NEAREST). Avoids per-frame size jitter.
export function buildSheet(
  scene: Phaser.Scene,
  key: string,
  frameKeys: string[]
): void {
  // 16px art upscaled 3x
  const CELL = 48;
  if (scene.textures.exists(key)) return;
  const sheet = scene.textures.createCanvas(key, CELL * frameKeys.length, CELL);
  if (!sheet) return;
  const ctx = sheet.context;
  ctx.imageSmoothingEnabled = false;
  frameKeys.forEach((fk, i) => {
    const img = scene.textures.get(fk).getSourceImage();
    if (
      !(img instanceof HTMLImageElement || img instanceof HTMLCanvasElement)
    ) {
      return;
    }
    const dw = img.width * 3;
    const dh = img.height * 3;
    ctx.drawImage(img, i * CELL + (CELL - dw) / 2, (CELL - dh) / 2, dw, dh);
    sheet.add(i, 0, i * CELL, 0, CELL, CELL);
  });
  sheet.refresh();
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
}

// Composes the modular-road pieces into two strip textures:
//   road_v = [left curb | centre dash | right curb]  (48x16, tiled vertically)
//   road_h = [top curb / centre dash / bottom curb]  (16x48, tiled horizontally)
// so the game can lay full 3-tile-wide roads with proper curbs + lane markings.
export function buildRoadTiles(scene: Phaser.Scene): void {
  const T = 16;
  const compose = (key: string, parts: string[], vertical: boolean): void => {
    if (scene.textures.exists(key)) return;
    const w = vertical ? T : T * parts.length;
    const h = vertical ? T * parts.length : T;
    const tex = scene.textures.createCanvas(key, w, h);
    if (!tex) return;
    const ctx = tex.context;
    ctx.imageSmoothingEnabled = false;
    parts.forEach((p, i) => {
      const img = scene.textures.get(p).getSourceImage();
      if (img instanceof HTMLImageElement || img instanceof HTMLCanvasElement) {
        ctx.drawImage(img, vertical ? 0 : i * T, vertical ? i * T : 0);
      }
    });
    tex.refresh();
    scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
  };
  // road_v repeats DOWN the world, so its 3 pieces sit side-by-side (a row).
  compose('road_v', ['road_lcurb', 'road_vdash', 'road_rcurb'], false);
  // road_h repeats ACROSS the world, so its 3 pieces stack (a column).
  compose('road_h', ['road_tcurb', 'road_hdash', 'road_bcurb'], true);
}

// Composes an 8x8 patch of random terrain tiles. The game tiles this across the
// arena, so the floor looks varied instead of one repeated tile.
export function buildFloorPatch(scene: Phaser.Scene): void {
  const TILE = 16;
  const N = 8;
  if (scene.textures.exists('floorpatch')) return;
  const tex = scene.textures.createCanvas('floorpatch', TILE * N, TILE * N);
  if (!tex) return;
  const ctx = tex.context;
  ctx.imageSmoothingEnabled = false;
  for (let ry = 0; ry < N; ry++) {
    for (let rx = 0; rx < N; rx++) {
      const key =
        FLOOR_VARIANTS[Math.floor(Math.random() * FLOOR_VARIANTS.length)] ??
        'floor0';
      const img = scene.textures.get(key).getSourceImage();
      if (img instanceof HTMLImageElement || img instanceof HTMLCanvasElement) {
        ctx.drawImage(img, rx * TILE, ry * TILE);
      }
    }
  }
  tex.refresh();
  scene.textures
    .get('floorpatch')
    .setFilter(Phaser.Textures.FilterMode.NEAREST);
}

// Everything the Title screen renders: the dirt patch + the lurching hero zombie.
// Safe to call twice (each builder no-ops if its texture already exists).
export function buildTitleArt(scene: Phaser.Scene): void {
  for (const key of TITLE_TEXTURES) {
    if (scene.textures.exists(key)) {
      scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
  }
  buildFloorPatch(scene);
  buildSheet(scene, 'big_zombie_walk', ['bz0', 'bz1', 'bz2', 'bz3']);
  if (!scene.anims.exists('big_zombie_walk')) {
    scene.anims.create({
      key: 'big_zombie_walk',
      frames: scene.anims.generateFrameNumbers('big_zombie_walk', {
        start: 0,
        end: 3,
      }),
      // slower lumber
      frameRate: 4,
      repeat: -1,
    });
  }
}
