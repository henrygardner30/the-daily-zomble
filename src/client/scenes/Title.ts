import { Scene, GameObjects } from 'phaser';
import * as Phaser from 'phaser';
import { getDaily } from '../net';
import { DEFAULT_CONFIG } from '../modifiers';
import type { DailyResponse, ScoreResponse } from '../../shared/api';
import { TEXT_RES, RS, px } from '../ui';

// Matte (desaturated) red for the full-width bottom button (matches the Tutorial).
const BTN_RED = 0xb02a2a;
const BTN_RED_DOWN = 0x8f2020;

// In-view title/gate styled like a "wanted poster": tiled dirt + vignette, a big
// lurching zombie lit by a fire glow, the title stomping in, live stat chips,
// and one full-width PLAY button. No popout, no emojis.
export class Title extends Scene {
  private daily: DailyResponse | null = null;

  // Backdrop
  private floor!: GameObjects.TileSprite;
  private overlay!: GameObjects.Rectangle;
  private glow!: GameObjects.Image;
  private vignette!: GameObjects.Image;

  // Hero
  private hero!: GameObjects.Sprite;

  // Title block
  private titleTop!: GameObjects.Text;
  private titleMain!: GameObjects.Text;
  private divider!: GameObjects.Graphics;
  private tagline!: GameObjects.Text;

  // Live stat chips
  private statsBox!: GameObjects.Graphics;
  private statsLabel!: GameObjects.Text;
  private leaderBox!: GameObjects.Graphics;
  private leaderLabel!: GameObjects.Text;

  // CTA
  private btnBg!: GameObjects.Rectangle;
  private btnLabel!: GameObjects.Text;

  // Credits link (top-right corner) + the daily-reset note (in the chip stack).
  private creditsBtn!: GameObjects.Text;
  private creditsPill!: GameObjects.Graphics;
  private resetLabel!: GameObjects.Text;

  constructor() {
    super('Title');
  }

  init(): void {
    this.daily = null;
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#0b0d11');
    this.makeTextures();

    // Backdrop: tiled dirt, darkened, with a warm glow + edge vignette.
    this.floor = this.add
      .tileSprite(0, 0, 10, 10, 'floorpatch')
      .setOrigin(0, 0)
      .setTileScale(3 * RS)
      .setDepth(-20);
    this.overlay = this.add
      .rectangle(0, 0, 10, 10, 0x05070a, 0.5)
      .setOrigin(0, 0)
      .setDepth(-19);
    this.glow = this.add
      .image(0, 0, 'titleglow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(-10);
    this.tweens.add({
      targets: this.glow,
      alpha: { from: 0.55, to: 0.9 },
      scale: 1.08,
      duration: 1600,
      yoyo: true,
      repeat: -1,
    });

    // Hero zombie: lurching with a slow sway.
    this.hero = this.add
      .sprite(0, 0, 'big_zombie_walk', 0)
      .setDepth(0)
      .play('big_zombie_walk');
    this.tweens.add({
      targets: this.hero,
      angle: { from: -4, to: 4 },
      duration: 1300,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Vignette darkens the edges over everything but the text/UI.
    this.vignette = this.add
      .image(0, 0, 'titlevignette')
      .setOrigin(0, 0)
      .setDepth(5);

    // Title block (stomps in on load).
    this.titleTop = this.text('THE DAILY', 30, '#f3efe9', 'Titan One').setDepth(
      10
    );
    this.titleMain = this.text('ZOMBLE', 66, '#ff3b3b', 'Titan One').setDepth(
      10
    );
    this.titleMain.setStroke('#240606', 8);
    this.divider = this.add.graphics().setDepth(10);
    this.tagline = this.text(
      'SURVIVE THE DAILY SWARM',
      15,
      '#aab2bd',
      'Titan One'
    ).setDepth(10);

    // Live stat chips.
    this.statsBox = this.add.graphics().setDepth(9);
    this.statsLabel = this.text(
      'Loading…',
      16,
      '#dbe2ea',
      'Titan One'
    ).setDepth(10);
    this.leaderBox = this.add.graphics().setDepth(9);
    this.leaderLabel = this.text(' ', 16, '#ffd36b', 'Titan One').setDepth(10);

    // Full-width matte-red CTA.
    this.btnBg = this.add
      .rectangle(0, 0, 10, 10, BTN_RED)
      .setOrigin(0, 0)
      .setDepth(20)
      .setInteractive({ useHandCursor: true });
    this.btnLabel = this.text(
      'PLAY TODAY',
      30,
      '#fff5f5',
      'Titan One'
    ).setDepth(21);
    this.btnBg.on('pointerover', () => this.btnBg.setFillStyle(BTN_RED_DOWN));
    this.btnBg.on('pointerout', () => this.btnBg.setFillStyle(BTN_RED));
    this.btnBg.on('pointerdown', () => this.btnBg.setFillStyle(BTN_RED_DOWN));
    // Fire on pointerUP, not down: starting the next scene on pointerdown means the
    // release of THIS tap lands on the next screen's bottom button (e.g. GameOver's
    // SHARE, which is also pointerup) and triggers it. Completing the tap here first
    // avoids that cross-scene carry-over.
    this.btnBg.on('pointerup', () => {
      this.btnBg.setFillStyle(BTN_RED);
      this.onPlay();
    });
    this.tweens.add({
      targets: this.btnLabel,
      scale: 1.06,
      duration: 720,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // CREDITS link in the top-right corner.
    this.creditsBtn = this.text('CREDITS', 15, '#cdd4dd', 'Titan One')
      .setDepth(10)
      .setPadding(px(8), px(6), px(8), px(6))
      .setInteractive({ useHandCursor: true });
    this.creditsBtn.on('pointerover', () =>
      this.creditsBtn.setColor('#ffd36b')
    );
    this.creditsBtn.on('pointerout', () => this.creditsBtn.setColor('#cdd4dd'));
    this.creditsBtn.on('pointerup', () => this.scene.start('Credits'));

    // Daily-reset note, in the chip stack where CREDITS used to sit.
    this.creditsPill = this.add.graphics().setDepth(9);
    // The server rolls the day at midnight PACIFIC (UTC-7 offset in api.ts), which is
    // PDT now and PST in winter -- say "Pacific" so the note is correct year-round.
    this.resetLabel = this.text(
      'Resets daily at 12AM Pacific',
      13,
      '#9aa3b0',
      'Titan One'
    ).setDepth(10);

    this.layout(this.scale.width, this.scale.height);
    this.scale.on('resize', (s: Phaser.Structs.Size) =>
      this.layout(s.width, s.height)
    );

    this.stompInTitle();
    void this.loadDaily();
  }

  /* ------------------------------ data ---------------------------------- */

  private async loadDaily(): Promise<void> {
    try {
      const daily = await getDaily();
      this.daily = daily;
      this.registry.set('config', daily.config);
      this.registry.set('daily', daily);
      this.statsLabel.setText(
        `DAY ${daily.dayNumber}   ·   ${daily.total} PLAYING`
      );
      const top = daily.top && daily.top.length > 0 ? daily.top[0] : undefined;
      if (top) {
        this.leaderLabel.setText(`#1   u/${top.name}`).setColor('#ffd36b');
      } else {
        this.leaderLabel.setText('BE THE FIRST TO SURVIVE').setColor('#aab2bd');
      }
      this.popChips();
      this.layout(this.scale.width, this.scale.height);
    } catch {
      this.statsLabel.setText('OFFLINE   ·   PRACTICE');
      this.leaderLabel.setText(' ');
      this.layout(this.scale.width, this.scale.height);
    }
  }

  private onPlay(): void {
    if (this.daily) {
      // Already did today's ranked run -> jump straight to their result (YOU DIED
      // screen) with rank + practice, instead of a separate lobby.
      if (this.daily.alreadyPlayed) {
        const d = this.daily;
        const result: ScoreResponse = {
          rank: d.yourRank ?? d.total,
          total: d.total,
          score: d.yourScore ?? 0,
          alreadyPlayed: true,
          isTop: (d.yourRank ?? 0) === 1,
          // the pick was offered right after their run
          canPick: false,
        };
        this.registry.set('ranked', false);
        this.scene.start('GameOver', {
          score: d.yourScore ?? 0,
          kills: d.yourKills ?? 0,
          timeSec: d.yourTimeSec ?? 0,
          ranked: true,
          result,
          daily: d,
        });
        return;
      }
      this.registry.set('ranked', true);
      this.scene.start('Tutorial');
    } else {
      // Couldn't load the server: play unranked with the default config.
      this.registry.set('config', DEFAULT_CONFIG);
      this.registry.set('daily', null);
      this.registry.set('ranked', false);
      this.scene.start('Tutorial');
    }
  }

  /* ---------------------------- animation -------------------------------- */

  private stompInTitle(): void {
    for (const t of [this.titleTop, this.titleMain, this.tagline]) {
      const home = t.scale;
      t.setScale(home * 1.7).setAlpha(0);
      this.tweens.add({
        targets: t,
        scale: home,
        alpha: 1,
        duration: 420,
        ease: 'Back.easeOut',
      });
    }
  }

  private popChips(): void {
    // Only the centred labels -- the pill Graphics scale from their origin.
    for (const o of [this.statsLabel, this.leaderLabel]) {
      this.tweens.add({
        targets: o,
        scale: { from: 0.7, to: 1 },
        duration: 260,
        ease: 'Back.easeOut',
      });
    }
  }

  /* ----------------------------- textures -------------------------------- */

  private makeTextures(): void {
    if (!this.textures.exists('titleglow')) {
      const c = this.textures.createCanvas('titleglow', 256, 256);
      if (c) {
        const g = c.context.createRadialGradient(128, 128, 8, 128, 128, 128);
        g.addColorStop(0, 'rgba(255,140,48,0.55)');
        g.addColorStop(0.6, 'rgba(200,70,30,0.18)');
        g.addColorStop(1, 'rgba(200,70,30,0)');
        c.context.fillStyle = g;
        c.context.fillRect(0, 0, 256, 256);
        c.refresh();
      }
    }
    if (!this.textures.exists('titlevignette')) {
      const c = this.textures.createCanvas('titlevignette', 256, 256);
      if (c) {
        const g = c.context.createRadialGradient(128, 128, 70, 128, 128, 150);
        g.addColorStop(0, 'rgba(5,7,10,0)');
        g.addColorStop(1, 'rgba(5,7,10,0.92)');
        c.context.fillStyle = g;
        c.context.fillRect(0, 0, 256, 256);
        c.refresh();
      }
    }
  }

  /* ------------------------------ helpers -------------------------------- */

  private text(
    str: string,
    size: number,
    color: string,
    family: string
  ): GameObjects.Text {
    return this.add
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

  private pill(
    box: GameObjects.Graphics,
    cx: number,
    cy: number,
    w: number,
    h: number
  ): void {
    box.clear();
    box.fillStyle(0x11151c, 0.92);
    box.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, h / 2);
    box.lineStyle(px(2), 0x3a4250, 1);
    box.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, h / 2);
  }

  /* ------------------------------ layout --------------------------------- */

  private layout(width: number, height: number): void {
    this.cameras.resize(width, height);
    // Height-aware scale so wide-but-short desktop views don't oversize the fonts.
    // `s` folds in the render scale (RS): clamp in design/CSS units, then scale to
    // physical game-space px, so every `* s` size below is physical-correct.
    const s =
      Phaser.Math.Clamp(
        Math.min(width / (430 * RS), height / (690 * RS)),
        0.5,
        1.4
      ) * RS;
    const cx = width / 2;

    // Backdrop fills the screen.
    this.floor.setSize(width, height);
    this.overlay.setSize(width, height);
    this.vignette.setPosition(0, 0).setDisplaySize(width, height);

    // Full-width PLAY button pinned to the bottom.
    const btnH = Phaser.Math.Clamp(height * 0.12, px(54), px(100));
    const btnTop = height - btnH;
    this.btnBg.setPosition(0, btnTop).setSize(width, btnH);
    this.btnLabel
      .setFontSize(
        Phaser.Math.Clamp(
          Math.min(width * 0.095, height * 0.067),
          px(26),
          px(52)
        )
      )
      .setPosition(cx, btnTop + btnH / 2);

    // --- Title block: a fit-to-height stack in the top band so THE DAILY /
    // ZOMBLE / tagline never overlap on short (desktop) viewports. ---
    this.titleTop.setFontSize(30 * s);
    this.titleMain.setFontSize(66 * s);
    this.tagline.setFontSize(19 * s);
    // Text objects carry large line-leading, so stack by a FRACTION of the line
    // height (not the full displayHeight) to keep THE DAILY snug above ZOMBLE.
    const blockNatural =
      this.titleTop.displayHeight * 0.55 +
      (this.titleTop.displayHeight + this.titleMain.displayHeight) * 0.35 +
      this.titleMain.displayHeight * 0.45 +
      this.tagline.displayHeight +
      24 * s;
    const tfit = Math.min(1, (height * 0.3) / blockNatural);
    this.titleTop.setFontSize(30 * s * tfit);
    this.titleMain
      .setFontSize(66 * s * tfit)
      .setStroke('#240606', 8 * s * tfit);
    this.tagline.setFontSize(19 * s * tfit);

    const topY = height * 0.05;
    const c1 = topY + this.titleTop.displayHeight / 2;
    this.titleTop.setPosition(cx, c1);
    // ZOMBLE pulled up snug under THE DAILY (compensates the font leading).
    const c2 =
      c1 + (this.titleTop.displayHeight + this.titleMain.displayHeight) * 0.35;
    this.titleMain.setPosition(cx, c2);
    const dividerY = c2 + this.titleMain.displayHeight * 0.42 + 6 * s * tfit;
    const dw = this.titleMain.displayWidth * 0.82;
    const dh = Math.max(px(2), 3 * s * tfit);
    this.divider
      .clear()
      .fillStyle(0xff3b3b, 0.9)
      .fillRect(cx - dw / 2, dividerY, dw, dh);
    const tagY = dividerY + dh + 11 * s * tfit + this.tagline.displayHeight / 2;
    this.tagline.setPosition(cx, tagY);
    const blockBottom = tagY + this.tagline.displayHeight / 2;

    // CREDITS link pinned in the top-right corner.
    this.creditsBtn
      .setFontSize(14 * s)
      .setOrigin(1, 0)
      .setPosition(width - px(8), px(8));

    // Chips + reset note: a clean bottom-up stack above the button.
    const padX = 16 * s;
    const padY = 7 * s;
    const chipGap = 10 * s;
    this.statsLabel.setFontSize(17 * s);
    this.leaderLabel.setFontSize(17 * s);
    this.resetLabel.setFontSize(13 * s);
    const sh = this.statsLabel.displayHeight + padY * 2;
    const lh = this.leaderLabel.displayHeight + padY * 2;
    const rh = this.resetLabel.displayHeight + padY * 2;

    let cyB = btnTop - Phaser.Math.Clamp(height * 0.03, px(12), px(24));
    // reset note (bottom, where CREDITS used to sit)
    const resetY = cyB - rh / 2;
    this.resetLabel.setOrigin(0.5).setPosition(cx, resetY);
    this.pill(
      this.creditsPill,
      cx,
      resetY,
      this.resetLabel.displayWidth + padX * 2,
      rh
    );
    cyB -= rh + chipGap;
    // leaderboard chip (#1 player name, centred)
    const leaderY = cyB - lh / 2;
    const lw = this.leaderLabel.displayWidth + padX * 2;
    this.pill(this.leaderBox, cx, leaderY, lw, lh);
    this.leaderLabel.setOrigin(0.5).setPosition(cx, leaderY);
    cyB -= lh + chipGap;
    // stats chip (top)
    const statsY = cyB - sh / 2;
    this.pill(
      this.statsBox,
      cx,
      statsY,
      this.statsLabel.displayWidth + padX * 2,
      sh
    );
    this.statsLabel.setOrigin(0.5).setPosition(cx, statsY);
    cyB -= sh;
    const chipsTop = cyB;

    // Hero zombie: sized to FIT the gap between the title block and chips.
    const heroTop = blockBottom + 8 * s;
    const heroBottom = chipsTop - 8 * s;
    const heroAvail = Math.max(px(60), heroBottom - heroTop);
    const heroH = Phaser.Math.Clamp(
      Math.min(height * 0.34, heroAvail),
      px(90),
      px(360)
    );
    const heroY = (heroTop + heroBottom) / 2;
    this.hero.setScale(heroH / 48).setPosition(cx, heroY);
    this.glow.setPosition(cx, heroY).setDisplaySize(heroH * 2.4, heroH * 2.4);
  }
}
