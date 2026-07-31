/* ============================================================================
 *  TEXT + PILL HELPERS
 *  Shared by every menu scene. `makeText` stamps the design size onto the object
 *  as data so layout passes can re-derive a fitted font size from the original.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';
import { TEXT_RES, px } from './scale';
import { FONT_DISPLAY } from './theme';

// A centred display-font label. `size` is the design size; it's remembered on the
// object (`getData('size')`) so fit-to-band passes can scale from the original.
export function makeText(
  scene: Phaser.Scene,
  str: string,
  size: number,
  color: string,
  family: string = FONT_DISPLAY
): GameObjects.Text {
  return scene.add
    .text(0, 0, str, {
      fontFamily: family,
      fontSize: `${size}px`,
      color,
      align: 'center',
      resolution: TEXT_RES,
    })
    .setOrigin(0.5)
    .setData('size', size);
}

// Shrink a single-line Text until it fits `maxW`. Adjusts FONT SIZE, not scale:
// popup headlines run a scale tween (pop-in + idle pulse) that would overwrite
// any setScale() we did here. Measures `width` (unscaled) for the same reason --
// displayWidth would fold the tween's current scale in.
export function fitTextWidth(t: GameObjects.Text, maxW: number): void {
  const start = Number(t.getData('size')) || t.width;
  let size = start;
  const step = Math.max(px(1), start * 0.04);
  while (t.width > maxW && size > start * 0.5) {
    size -= step;
    t.setFontSize(size);
  }
  t.setData('size', size);
}

export type PillStyle = {
  fill: number;
  fillAlpha: number;
  stroke: number;
  strokeWidth: number;
};

// Neutral slate chip (Title's stat/leaderboard chips).
const DEFAULT_PILL: PillStyle = {
  fill: 0x11151c,
  fillAlpha: 0.92,
  stroke: 0x3a4250,
  strokeWidth: px(2),
};

// Draw a centred rounded chip into an existing Graphics (clears it first).
export function drawPill(
  box: GameObjects.Graphics,
  cx: number,
  cy: number,
  w: number,
  h: number,
  style: Partial<PillStyle> = {}
): void {
  const st = { ...DEFAULT_PILL, ...style };
  const x = cx - w / 2;
  const y = cy - h / 2;
  box.clear();
  box.fillStyle(st.fill, st.fillAlpha);
  box.fillRoundedRect(x, y, w, h, h / 2);
  box.lineStyle(st.strokeWidth, st.stroke, 1);
  box.strokeRoundedRect(x, y, w, h, h / 2);
}
