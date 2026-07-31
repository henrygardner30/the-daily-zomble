/* ============================================================================
 *  SHARE CONFIRM POPUP
 *  We never comment as the user without an explicit choice, so ranked runs get
 *  this small confirm: copy the stats block, or post it to the comments.
 * ========================================================================== */

import * as Phaser from 'phaser';
import { Overlay } from './Overlay';
import { px } from './scale';
import { BTN_LABEL, BTN_RED, BTN_RED_DOWN } from './theme';
import { makeText } from './text';

// A rounded popup button: filled bg (with a hover shade) + centered label + an
// invisible hit zone (the rounded fill itself isn't directly interactive).
function popupButton(
  scene: Phaser.Scene,
  o: Overlay,
  label: string,
  cx: number,
  cy: number,
  w: number,
  h: number,
  base: number,
  hover: number,
  onUp: () => void
): void {
  const g = o.track(scene.add.graphics().setDepth(202));
  const draw = (color: number): void => {
    g.clear();
    g.fillStyle(color, 1).fillRoundedRect(cx - w / 2, cy - h / 2, w, h, px(10));
  };
  draw(base);
  o.track(
    makeText(scene, label, px(16), BTN_LABEL).setDepth(203).setPosition(cx, cy)
  );
  const hit = o.track(
    scene.add
      .rectangle(cx, cy, w, h, 0x000000, 0)
      .setDepth(204)
      .setInteractive({ useHandCursor: true })
  );
  hit.on('pointerover', () => draw(hover));
  hit.on('pointerout', () => draw(base));
  hit.on('pointerup', onUp);
}

export type SharePopupOptions = {
  onCopy: () => void;
  onComment: () => void;
  onClose: () => void;
};

export function openSharePopup(
  scene: Phaser.Scene,
  opts: SharePopupOptions
): Overlay {
  const o = new Overlay();
  const W = scene.scale.width;
  const H = scene.scale.height;

  // Dim, tap-to-dismiss backdrop (also blocks the screen behind while open).
  const backdrop = o.track(
    scene.add
      .rectangle(0, 0, W, H, 0x05070a, 0.66)
      .setOrigin(0, 0)
      .setDepth(200)
      .setInteractive()
  );
  backdrop.on('pointerup', () => opts.onClose());

  // Panel.
  const panelW = Math.min(W * 0.84, px(380));
  const panelH = px(196);
  const panelX = W / 2 - panelW / 2;
  const panelY = H / 2 - panelH / 2;
  o.track(scene.add.graphics().setDepth(201))
    .fillStyle(0x12161d, 0.98)
    .fillRoundedRect(panelX, panelY, panelW, panelH, px(16))
    .lineStyle(px(2), 0x3a4250, 1)
    .strokeRoundedRect(panelX, panelY, panelW, panelH, px(16));
  // Swallow taps on the panel itself so only the backdrop dismisses.
  o.track(
    scene.add
      .rectangle(panelX, panelY, panelW, panelH, 0x000000, 0)
      .setOrigin(0, 0)
      .setDepth(201)
      .setInteractive()
  );

  // Title.
  o.track(
    makeText(scene, 'SHARE', px(26), BTN_LABEL)
      .setDepth(203)
      .setPosition(W / 2, panelY + px(34))
  );

  // Explicit close (✕) for anyone who opened it but doesn't want to share.
  const closeBtn = o.track(
    makeText(scene, '✕', px(20), '#9aa3b0')
      .setDepth(203)
      .setPosition(panelX + panelW - px(24), panelY + px(26))
      .setInteractive({ useHandCursor: true })
  );
  closeBtn.on('pointerover', () => closeBtn.setColor('#ffffff'));
  closeBtn.on('pointerout', () => closeBtn.setColor('#9aa3b0'));
  closeBtn.on('pointerup', () => opts.onClose());

  // Two centered buttons.
  const btnW = panelW - px(48);
  const btnH = px(48);
  const b1y = panelY + px(96);
  const b2y = b1y + btnH + px(14);
  popupButton(
    scene,
    o,
    'COPY STATS',
    W / 2,
    b1y,
    btnW,
    btnH,
    0x2a3340,
    0x3a4656,
    opts.onCopy
  );
  popupButton(
    scene,
    o,
    'SHARE IN COMMENTS',
    W / 2,
    b2y,
    btnW,
    btnH,
    BTN_RED,
    BTN_RED_DOWN,
    opts.onComment
  );

  return o;
}
