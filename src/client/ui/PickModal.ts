/* ============================================================================
 *  WINNER PICK MODAL
 *  Two celebratory popups for the daily #1:
 *    openPickModal    -- choose the value for the modifier slot you were given
 *    openNoPickModal  -- every slot was already claimed; the score still stands
 *  They share the panel, the glowing headline and its shimmer, so they live
 *  together here.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';
import { Overlay } from './Overlay';
import { GLOW_TEX } from './textures';
import { TEXT_RES, px } from './scale';
import { GOLD } from './theme';
import { fitTextWidth, makeText } from './text';

const PANEL_FILL = 0x140a0a;
const PANEL_STROKE = 0xffd24a;

// Dim, click-blocking backdrop behind a modal.
function makeBackdrop(
  scene: Phaser.Scene,
  o: Overlay,
  w: number,
  h: number
): GameObjects.Rectangle {
  return o.track(
    scene.add
      .rectangle(0, 0, w, h, 0x000000, 0.78)
      .setOrigin(0, 0)
      .setDepth(100)
      .setInteractive()
  );
}

function drawPanel(
  scene: Phaser.Scene,
  o: Overlay,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const panel = o.track(scene.add.graphics().setDepth(101));
  panel.fillStyle(PANEL_FILL, 0.98).fillRoundedRect(x, y, w, h, px(18));
  panel
    .lineStyle(px(3), PANEL_STROKE, 0.9)
    .strokeRoundedRect(x, y, w, h, px(18));
}

// The gold "NEW DAILY HIGH SCORE!" headline.
function makeHeadlineText(
  scene: Phaser.Scene,
  o: Overlay,
  maxW: number
): GameObjects.Text {
  const text = o.track(
    makeText(scene, 'NEW DAILY HIGH SCORE!', px(24), GOLD).setDepth(102)
  );
  // One long unbreakable line: fit it BEFORE the scale tween owns `scale`.
  fitTextWidth(text, maxW);
  return text;
}

// Warm glow behind the headline. MUST be created after the panel graphic: both
// sit at depth 101, so within that depth it's creation order that decides which
// one draws on top -- build the glow first and the panel paints over it.
function makeHeadlineGlow(
  scene: Phaser.Scene,
  o: Overlay,
  cx: number,
  cy: number,
  panelW: number
): void {
  const glow = o.track(
    scene.add
      .image(cx, cy, GLOW_TEX)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(101)
      .setDisplaySize(panelW * 1.1, px(170))
      .setAlpha(0.45)
  );
  o.trackTween(
    scene.tweens.add({
      targets: glow,
      alpha: 0.8,
      duration: 820,
      yoyo: true,
      repeat: -1,
    })
  );
}

// Pop-in then idle pulse, plus the gold<->white shimmer. Call after the headline
// has been positioned, so the tween owns `scale` alone.
function animateHeadline(
  scene: Phaser.Scene,
  o: Overlay,
  text: GameObjects.Text
): void {
  text.setScale(0.4).setAlpha(0);
  o.trackTween(
    scene.tweens.add({
      targets: text,
      scale: 1,
      alpha: 1,
      duration: 440,
      ease: 'Back.easeOut',
      onComplete: () => {
        o.trackTween(
          scene.tweens.add({
            targets: text,
            scale: 1.06,
            duration: 720,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          })
        );
      },
    })
  );

  const gold = Phaser.Display.Color.IntegerToColor(0xffd24a);
  const white = Phaser.Display.Color.IntegerToColor(0xffffff);
  const sh = { t: 0 };
  o.trackTween(
    scene.tweens.add({
      targets: sh,
      t: 1,
      duration: 620,
      yoyo: true,
      repeat: -1,
      onUpdate: () => {
        if (!text.active) return;
        const c = Phaser.Display.Color.Interpolate.ColorWithColor(
          gold,
          white,
          100,
          sh.t * 100
        );
        text.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b));
      },
    })
  );
}

export type PickModalOptions = {
  // Human label for the slot being set, e.g. "Fire Dir".
  slotLabel: string;
  // Option ids in display order, with the label to show for each.
  values: readonly string[];
  labelFor: (id: string) => string;
  // True once the pick is committed -- blocks further row selection.
  isLocked: () => boolean;
  // Commit the chosen value. `lockBtn` is handed back so the caller can flip it
  // to its "LOCKED IN" state without this module knowing about that flow.
  onLock: (value: string, lockBtn: GameObjects.Text) => void;
  onClose: () => void;
};

// The winner is GIVEN a random available field; they CHOOSE its value here.
export function openPickModal(
  scene: Phaser.Scene,
  opts: PickModalOptions
): Overlay {
  const o = new Overlay();
  const W = scene.scale.width;
  const H = scene.scale.height;
  const { values } = opts;
  let selected = 0;

  makeBackdrop(scene, o, W, H);

  const panelW = Math.min(W * 0.88, px(440));
  const panelH = Math.min(H * 0.74, px(540));
  const panelX = W / 2 - panelW / 2;
  const py = H / 2 - panelH / 2;
  drawPanel(scene, o, panelX, py, panelW, panelH);

  // Skip/close (they can dismiss; a random value is claimed for them on exit).
  const closeBtn = o.track(
    makeText(scene, '✕', px(18), '#9a8a8a')
      .setDepth(102)
      .setPosition(panelX + panelW - px(24), py + px(22))
      .setInteractive({ useHandCursor: true })
  );
  closeBtn.on('pointerdown', () => opts.onClose());

  makeHeadlineGlow(scene, o, W / 2, py + px(56), panelW);
  const congrats = makeHeadlineText(scene, o, panelW - px(40));
  congrats.setPosition(W / 2, py + px(46));
  animateHeadline(scene, o, congrats);

  const fieldT = o.track(
    makeText(
      scene,
      `SET THE  ${opts.slotLabel.toUpperCase()} FOR TOMORROW:`,
      px(17),
      '#ff7a7a'
    )
      .setDepth(102)
      .setPosition(W / 2, py + px(86))
  );
  // Longest slot label ("Fire Dir") makes this the widest line in the popup.
  fitTextWidth(fieldT, panelW - px(30));

  // Tappable option list.
  const sel = o.track(scene.add.graphics().setDepth(101));
  const listTop = py + px(110);
  const rowH = Math.min(
    px(44),
    (panelH - (listTop - py) - px(64)) / values.length
  );
  const rowY = (i: number): number => listTop + rowH / 2 + i * rowH;
  const drawSel = (): void => {
    sel.clear();
    sel
      .fillStyle(0x3a2410, 0.95)
      .fillRoundedRect(
        W / 2 - panelW * 0.4,
        rowY(selected) - rowH / 2 + px(2),
        panelW * 0.8,
        rowH - px(4),
        px(8)
      );
    sel
      .lineStyle(px(2), PANEL_STROKE, 0.95)
      .strokeRoundedRect(
        W / 2 - panelW * 0.4,
        rowY(selected) - rowH / 2 + px(2),
        panelW * 0.8,
        rowH - px(4),
        px(8)
      );
  };

  values.forEach((id, i) => {
    const row = o.track(
      scene.add
        .text(W / 2, rowY(i), opts.labelFor(id), {
          fontFamily: 'Titan One',
          fontSize: `${px(22)}px`,
          color: '#e8eaed',
          resolution: TEXT_RES,
        })
        .setOrigin(0.5)
        .setDepth(102)
        .setInteractive({ useHandCursor: true })
    );
    row.on('pointerdown', () => {
      if (opts.isLocked()) return;
      selected = i;
      drawSel();
    });
  });
  drawSel();

  const lockBtn = o.track(
    makeText(scene, 'LOCK IN', px(22), '#160606')
      .setDepth(102)
      .setPosition(W / 2, py + panelH - px(30))
      .setPadding(px(26), px(12), px(26), px(12))
      .setInteractive({ useHandCursor: true })
  );
  lockBtn.setBackgroundColor('#ffd24a');
  lockBtn.on('pointerdown', () => opts.onLock(values[selected] ?? '', lockBtn));

  return o;
}

// #1, but every tomorrow-modifier slot was already claimed -> there's no pick to
// make. A short celebratory note: the high score still counts and their name will
// show on the homepage.
export function openNoPickModal(
  scene: Phaser.Scene,
  onClose: () => void
): Overlay {
  const o = new Overlay();
  const W = scene.scale.width;
  const H = scene.scale.height;

  const backdrop = makeBackdrop(scene, o, W, H);

  const panelW = Math.min(W * 0.88, px(440));
  const panelX = W / 2 - panelW / 2;
  // Every text is measured before the panel is drawn, so the panel wraps its
  // content instead of the content overflowing a fixed box. This is what keeps
  // it clean on narrow phones, where the headline used to run past the border.
  const innerW = panelW - px(40);
  const padY = px(26);
  const gap = px(18);

  const congrats = makeHeadlineText(scene, o, innerW);

  // The note: all of tomorrow's twists are taken, but the score still stands.
  // No hard \n in the copy: a baked-in line break would re-wrap into ragged short
  // lines on a narrow panel. Let wordWrap do all of it against the real width.
  const note = o.track(
    scene.add
      .text(
        0,
        0,
        'All of tomorrow’s twists were already claimed by earlier winners, but your name still lands on the homepage with the high score.',
        {
          fontFamily: 'Titan One',
          fontSize: `${px(15)}px`,
          color: '#e8eaed',
          align: 'center',
          lineSpacing: px(6),
          resolution: TEXT_RES,
          wordWrap: { width: innerW },
        }
      )
      .setOrigin(0.5)
      .setDepth(102)
  );

  const okBtn = o.track(
    makeText(scene, 'NICE!', px(22), '#160606')
      .setDepth(102)
      .setPadding(px(30), px(12), px(30), px(12))
      .setInteractive({ useHandCursor: true })
  );
  okBtn.setBackgroundColor('#ffd24a');
  okBtn.on('pointerdown', () => onClose());

  // Panel wraps the measured content, capped so it can never exceed the screen.
  const contentH = congrats.height + gap + note.height + gap + okBtn.height;
  const panelH = Math.min(contentH + padY * 2, H * 0.9);
  const panelY = H / 2 - panelH / 2;

  // Stack top-down from the measured heights.
  let cursor = panelY + padY;
  congrats.setPosition(W / 2, cursor + congrats.height / 2);
  cursor += congrats.height + gap;
  note.setPosition(W / 2, cursor + note.height / 2);
  cursor += note.height + gap;
  okBtn.setPosition(W / 2, cursor + okBtn.height / 2);

  // Panel first, then the glow over it (see makeHeadlineGlow on depth ordering).
  drawPanel(scene, o, panelX, panelY, panelW, panelH);
  makeHeadlineGlow(scene, o, W / 2, congrats.y, panelW);
  animateHeadline(scene, o, congrats);

  // Tapping the dim backdrop also dismisses.
  backdrop.on('pointerup', () => onClose());

  return o;
}
