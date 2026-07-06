import { Scene, GameObjects } from 'phaser';
import * as Phaser from 'phaser';
import { navigateTo } from '@devvit/web/client';
import { TEXT_RES, RS, px } from '../ui';

// Matte (desaturated) red for the full-width bottom button (matches Tutorial).
const BTN_RED = 0xb02a2a;
const BTN_RED_DOWN = 0x8f2020;

// [title, author, freesound id]
const SOUNDS: [string, string, string][] = [
  ['Zombie Roar 5', 'ArriGD', '144005'],
  ['weird / zombie voices', 'Firbonator', '387411'],
  ['Ticking Clock', 'sokworks', '860358'],
  ['AK-47 shot', 'serøutōnin·deprivəd', '855841'],
  ['Silenced handgun shot', 'serøutōnin·deprivəd', '855656'],
  ['Broken Tune 08', 'SouljaUnit', '859823'],
  ['Alone In The Night', 'SouljaUnit', '619319'],
  ['Enemy hurt 1', 'K27K_Mike', '853659'],
  ['Game Over 01', 'LilMati', '345666'],
  ['Hitmarker', 'aruscio28', '322640'],
  ['Grenade Explosion', 'unfa', '609587'],
];

const C_HEADER = '#ff6b5a';
const C_TITLE = '#e8edf3';
const C_URL = '#6fa8d8';
const C_URL_HOVER = '#b9d8f5';
const C_DIM = '#8a93a0';

// One credit line. `gap` is extra space above it (×scale); `url` makes it a link.
type Line = {
  text: string;
  size: number;
  color: string;
  family: string;
  gap?: number;
  url?: string;
};

// A laid-out, on-screen line + the data needed to clip/scroll it.
type Row = { obj: GameObjects.Text; absY: number; h: number };

// Full-screen credits page (Tutorial-style): dark backdrop, title, a centered
// scroll box laid out in columns, and a full-width BACK button to the home page.
// Clipping is done by HIDING any line not fully inside the box (Phaser 4.2's
// geometry masks don't clip text reliably here, so we avoid them).
export class Credits extends Scene {
  private floor!: GameObjects.TileSprite;
  private overlay!: GameObjects.Rectangle;
  private title!: GameObjects.Text;
  private box!: GameObjects.Graphics;
  private boxTop!: GameObjects.Graphics;
  private btnBg!: GameObjects.Rectangle;
  private btnLabel!: GameObjects.Text;
  private hint!: GameObjects.Text;

  private rows: Row[] = [];
  private viewTop = 0;
  private viewBottom = 0;
  private scroll = 0;
  private minScroll = 0;
  private dragFrom: number | null = null;
  private dragFromScroll = 0;
  private moved = 0;

  constructor() {
    super('Credits');
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#0b0d11');
    this.scroll = 0;
    this.dragFrom = null;

    // Backdrop: tiled dirt darkened (same family as Title / Game Over).
    this.floor = this.add
      .tileSprite(0, 0, 10, 10, 'floorpatch')
      .setOrigin(0, 0)
      .setTileScale(3 * RS)
      .setDepth(-20);
    this.overlay = this.add
      .rectangle(0, 0, 10, 10, 0x05070a, 0.62)
      .setOrigin(0, 0)
      .setDepth(-19);

    this.title = this.add
      .text(0, 0, 'CREDITS', {
        fontFamily: 'Titan One',
        color: '#ff3b3b',
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);
    this.title.setStroke('#240606', 6);

    this.box = this.add.graphics().setDepth(10);
    this.boxTop = this.add.graphics().setDepth(30);
    this.hint = this.add
      .text(0, 0, '▾ scroll', {
        fontFamily: 'Titan One',
        color: C_DIM,
        resolution: TEXT_RES,
      })
      .setOrigin(1, 1)
      .setDepth(30)
      .setVisible(false);

    // Full-width matte-red BACK bar pinned to the bottom.
    this.btnBg = this.add
      .rectangle(0, 0, 10, 10, BTN_RED)
      .setOrigin(0, 0)
      .setDepth(40)
      .setInteractive({ useHandCursor: true });
    this.btnLabel = this.add
      .text(0, 0, 'BACK', {
        fontFamily: 'Titan One',
        color: '#fff5f5',
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5)
      .setDepth(41);
    this.btnBg.on('pointerover', () => this.btnBg.setFillStyle(BTN_RED_DOWN));
    this.btnBg.on('pointerout', () => this.btnBg.setFillStyle(BTN_RED));
    this.btnBg.on('pointerup', () => this.scene.start('Title'));

    // Scroll input (wheel + click/touch drag) anywhere on the page.
    this.input.on('wheel', this.onWheel, this);
    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);

    this.layout(this.scale.width, this.scale.height);
    this.scale.on('resize', (s: Phaser.Structs.Size) =>
      this.layout(s.width, s.height)
    );
  }

  /* ------------------------------ scrolling ------------------------------ */

  private onWheel(
    _p: Phaser.Input.Pointer,
    _over: unknown,
    _dx: number,
    dy: number
  ): void {
    this.scroll -= dy * 0.5;
    this.applyScroll();
  }
  private onDown(p: Phaser.Input.Pointer): void {
    this.dragFrom = p.y;
    this.dragFromScroll = this.scroll;
    this.moved = 0;
  }
  private onMove(p: Phaser.Input.Pointer): void {
    if (this.dragFrom === null) return;
    this.moved = Math.max(this.moved, Math.abs(p.y - this.dragFrom));
    this.scroll = this.dragFromScroll + (p.y - this.dragFrom);
    this.applyScroll();
  }
  private onUp(): void {
    this.dragFrom = null;
  }

  // Position every row for the current scroll and hide any that aren't fully
  // inside the box -- so text is NEVER visible outside it.
  private applyScroll(): void {
    this.scroll = Phaser.Math.Clamp(this.scroll, this.minScroll, 0);
    for (const r of this.rows) {
      const y = r.absY + this.scroll;
      const inside = y >= this.viewTop && y + r.h <= this.viewBottom;
      r.obj.setY(y).setVisible(inside);
    }
  }

  /* ------------------------------- layout -------------------------------- */

  private layout(width: number, height: number): void {
    this.cameras.resize(width, height);
    // `s` folds in the render scale (RS): clamp in design/CSS units, then scale to
    // physical game-space px. So every `* s` size below is already physical-correct.
    const s = Phaser.Math.Clamp(width / (480 * RS), 0.66, 1.3) * RS;

    this.floor.setSize(width, height);
    this.overlay.setSize(width, height);

    // Bottom BACK button.
    const btnH = Phaser.Math.Clamp(height * 0.13, px(58), px(104));
    const btnTop = height - btnH;
    this.btnBg.setPosition(0, btnTop).setSize(width, btnH);
    this.btnLabel
      .setFontSize(Phaser.Math.Clamp(width * 0.09, px(30), px(54)))
      .setPosition(width / 2, btnTop + btnH / 2);

    // Title near the top.
    this.title
      .setFontSize(Phaser.Math.Clamp(width * 0.08, px(28), px(46)))
      .setPosition(width / 2, height * 0.085);

    // Centred scroll box between the title and the button.
    const boxW = Math.min(width * 0.92, px(700));
    const boxX = (width - boxW) / 2;
    const boxY = height * 0.16;
    const boxBottom = btnTop - Phaser.Math.Clamp(height * 0.03, px(10), px(26));
    const boxH = boxBottom - boxY;
    const r = px(14);
    this.box
      .clear()
      .fillStyle(0x05070a, 0.92)
      .fillRoundedRect(boxX, boxY, boxW, boxH, r);
    this.boxTop
      .clear()
      .lineStyle(px(3), 0xff3b3b, 0.9)
      .strokeRoundedRect(boxX, boxY, boxW, boxH, r);

    this.buildContent(boxX, boxY, boxW, boxH, s);
  }

  private buildContent(
    boxX: number,
    boxY: number,
    boxW: number,
    boxH: number,
    s: number
  ): void {
    // Tear down any previously built rows.
    for (const r of this.rows) r.obj.destroy();
    this.rows = [];

    // inner padding: text hides this far from the border
    const pad = 16 * s;
    this.viewTop = boxY + pad;
    this.viewBottom = boxY + boxH - pad;
    const viewH = this.viewBottom - this.viewTop;

    // 2 columns on a roomy box, 1 on mobile.
    const cols = boxW >= px(540) ? 2 : 1;
    const gutter = 22 * s;
    const colW = (boxW - pad * 2 - gutter * (cols - 1)) / cols;
    const colX = (i: number): number => boxX + pad + i * (colW + gutter);
    const top = this.viewTop;

    const map: Line[] = [
      { text: 'MAP', size: 17, color: C_HEADER, family: 'Titan One' },
      {
        text: 'Zombie Apocalypse Tileset — ittaimanero',
        size: 14,
        color: C_TITLE,
        family: 'Titan One',
        gap: 5,
      },
      {
        text: 'ittaimanero.itch.io/zombie-apocalypse-tileset',
        size: 12,
        color: C_URL,
        family: 'Titan One',
        url: 'https://ittaimanero.itch.io/zombie-apocalypse-tileset',
      },
      {
        text: 'Custom-made items',
        size: 14,
        color: C_TITLE,
        family: 'Titan One',
        gap: 7,
      },
      { text: 'FONT', size: 17, color: C_HEADER, family: 'Titan One', gap: 11 },
      {
        text: 'Titan One — Rodrigo Fuenzalida',
        size: 14,
        color: C_TITLE,
        family: 'Titan One',
        gap: 5,
      },
      {
        text: 'SIL Open Font License 1.1',
        size: 12,
        color: C_DIM,
        family: 'Titan One',
        gap: 1,
      },
    ];
    const soundLines = (list: typeof SOUNDS, header: string): Line[] => {
      const out: Line[] = [
        { text: header, size: 17, color: C_HEADER, family: 'Titan One' },
        {
          text: 'All licensed Creative Commons 0 (CC0)',
          size: 12,
          color: C_DIM,
          family: 'Titan One',
          gap: 1,
        },
      ];
      for (const [t, a, id] of list) {
        out.push({
          text: `${t} — ${a}`,
          size: 14,
          color: C_TITLE,
          family: 'Titan One',
          gap: 9,
        });
        out.push({
          text: `freesound.org/s/${id}`,
          size: 12,
          color: C_URL,
          family: 'Titan One',
          url: `https://freesound.org/s/${id}/`,
        });
      }
      return out;
    };

    let columns: Line[][];
    if (cols === 2) {
      const half = Math.ceil(SOUNDS.length / 2);
      columns = [
        [
          ...map,
          { text: '', size: 6, color: C_DIM, family: 'Titan One', gap: 10 },
          ...soundLines(SOUNDS.slice(0, half), 'SOUNDS'),
        ],
        soundLines(SOUNDS.slice(half), 'MORE SOUNDS'),
      ];
    } else {
      columns = [
        [
          ...map,
          { text: '', size: 6, color: C_DIM, family: 'Titan One', gap: 10 },
          ...soundLines(SOUNDS, 'SOUNDS'),
        ],
      ];
    }

    let maxBottom = top;
    columns.forEach((lines, i) => {
      let y = top;
      for (const ln of lines) {
        y += (ln.gap ?? 0) * s;
        if (ln.text) {
          const t = this.add
            .text(colX(i), y, ln.text, {
              fontFamily: ln.family,
              fontSize: `${ln.size * s}px`,
              color: ln.color,
              wordWrap: { width: colW - 4 * s },
              resolution: TEXT_RES,
            })
            .setOrigin(0, 0)
            .setDepth(20);
          // A long unbroken string (e.g. a URL) has no spaces to word-wrap on, so
          // in the wide Titan One font it can overrun the column. Scale just that
          // line down to fit instead of letting it bleed into the next column.
          const maxW = colW - 4 * s;
          if (t.displayWidth > maxW) t.setScale(maxW / t.displayWidth);
          if (ln.url) this.makeLink(t, ln.url);
          this.rows.push({ obj: t, absY: y, h: t.displayHeight });
          y += t.displayHeight + 3 * s;
        }
      }
      maxBottom = Math.max(maxBottom, y);
    });

    const contentH = maxBottom - top + pad;
    this.minScroll = Math.min(0, viewH - contentH);
    this.scroll = Phaser.Math.Clamp(this.scroll, this.minScroll, 0);
    this.applyScroll();

    // Scroll affordance just above the box's top-right, only when it overflows.
    this.hint
      .setVisible(this.minScroll < 0)
      .setFontSize(12 * s)
      .setPosition(boxX + boxW, boxY - 4 * s);
  }

  // Make a URL line a clickable link: hover feedback + navigate on a clean tap
  // (a drag is treated as a scroll, and a clipped/hidden line never navigates).
  private makeLink(t: GameObjects.Text, url: string): void {
    t.setInteractive({ useHandCursor: true });
    t.on('pointerover', () => t.setColor(C_URL_HOVER));
    t.on('pointerout', () => t.setColor(C_URL));
    t.on('pointerup', () => {
      // `moved` is in physical px (game space = CSS × DPR), so the tap-vs-drag
      // threshold must scale with DPR -- otherwise a normal tap on a HiDPI screen
      // moves >6 physical px, gets misread as a scroll, and the link never fires.
      if (this.moved <= px(6) && t.visible) navigateTo(url);
    });
  }
}
