/* ============================================================================
 *  FULL-WIDTH BOTTOM BUTTON
 *  Every menu screen pins one matte-red bar to the bottom edge; the whole bar is
 *  the tap target. Title/Tutorial/Credits/GameOver/PracticeSetup each had their
 *  own copy of the rectangle + label + four pointer handlers.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';
import { TEXT_RES, px } from './scale';
import { BTN_LABEL, BTN_RED, BTN_RED_DOWN, FONT_DISPLAY } from './theme';

export type ButtonSizing = {
  heightRatio: number;
  heightMin: number;
  heightMax: number;
  fontWidthRatio: number;
  // When set, the font also caps against the viewport height (keeps wide-but-
  // short desktop views from oversizing the label).
  fontHeightRatio?: number | undefined;
  fontMin: number;
  fontMax: number;
};

// The taller bar used by the "page" screens (Tutorial, Credits, PracticeSetup).
export const BAR_TALL: ButtonSizing = {
  heightRatio: 0.13,
  heightMin: 58,
  heightMax: 104,
  fontWidthRatio: 0.09,
  fontMin: 30,
  fontMax: 54,
};

// Slightly shorter bar for the screens with a lot stacked above it. The label is
// capped by height too, so it doesn't balloon on wide/short screens the way a
// width-only formula does.
export const BAR_SHORT: ButtonSizing = {
  heightRatio: 0.12,
  heightMin: 54,
  heightMax: 100,
  fontWidthRatio: 0.095,
  fontHeightRatio: 0.067,
  fontMin: 26,
  fontMax: 50,
};

export type BottomButtonOptions = {
  label: string;
  onPress: () => void;
  // 'down' fires on press (Tutorial, PracticeSetup). 'up' fires on release --
  // required whenever the press starts a NEW scene or opens an overlay, so the
  // release of this tap can't carry over onto whatever appears underneath it.
  trigger: 'up' | 'down';
  sizing?: ButtonSizing | undefined;
  depth?: number | undefined;
  labelDepth?: number | undefined;
  // Idle breathing tween on the label.
  pulse?: { scale: number; duration: number } | undefined;
};

export class BottomButton {
  readonly bg: GameObjects.Rectangle;
  readonly label: GameObjects.Text;
  private readonly sizing: ButtonSizing;
  // Tracked so hover/press repaint can restore the CURRENT resting colour --
  // Title swaps it to a drained red while the assets are still loading.
  private restColor = BTN_RED;

  constructor(scene: Phaser.Scene, opts: BottomButtonOptions) {
    this.sizing = opts.sizing ?? BAR_TALL;

    this.bg = scene.add
      .rectangle(0, 0, 10, 10, BTN_RED)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });
    if (opts.depth !== undefined) this.bg.setDepth(opts.depth);

    this.label = scene.add
      .text(0, 0, opts.label, {
        fontFamily: FONT_DISPLAY,
        color: BTN_LABEL,
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);
    if (opts.labelDepth !== undefined) this.label.setDepth(opts.labelDepth);

    this.bg.on('pointerover', () => this.bg.setFillStyle(BTN_RED_DOWN));
    this.bg.on('pointerout', () => this.bg.setFillStyle(this.restColor));
    this.bg.on('pointerdown', () => {
      this.bg.setFillStyle(BTN_RED_DOWN);
      if (opts.trigger === 'down') opts.onPress();
    });
    this.bg.on('pointerup', () => {
      this.bg.setFillStyle(this.restColor);
      if (opts.trigger === 'up') opts.onPress();
    });

    if (opts.pulse) {
      scene.tweens.add({
        targets: this.label,
        scale: opts.pulse.scale,
        duration: opts.pulse.duration,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
  }

  // Pin the bar to the bottom and centre the label. Returns the bar's top edge,
  // which every caller uses as the floor for the content above it.
  layout(width: number, height: number): number {
    const z = this.sizing;
    const h = Phaser.Math.Clamp(
      height * z.heightRatio,
      px(z.heightMin),
      px(z.heightMax)
    );
    const top = height - h;
    this.bg.setPosition(0, top).setSize(width, h);

    const raw =
      z.fontHeightRatio === undefined
        ? width * z.fontWidthRatio
        : Math.min(width * z.fontWidthRatio, height * z.fontHeightRatio);
    this.label
      .setFontSize(Phaser.Math.Clamp(raw, px(z.fontMin), px(z.fontMax)))
      .setPosition(width / 2, top + h / 2);

    return top;
  }

  setText(str: string): void {
    this.label.setText(str);
  }

  // Repaint at the resting colour. Needed after a 'down'-triggered press that
  // rebuilds the screen in place: no pointerup/pointerout follows on touch, so
  // the bar would otherwise stay stuck in its pressed shade.
  resetFill(): void {
    this.bg.setFillStyle(this.restColor);
  }

  // Change the resting colour (and repaint), e.g. to the drained "loading" red.
  setRestColor(color: number): void {
    this.restColor = color;
    this.bg.setFillStyle(color);
  }
}
