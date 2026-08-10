import type { GameObjects } from 'phaser';
import * as Phaser from 'phaser';
import { getDaily } from '../net';
import { DEFAULT_CONFIG } from '../modifiers';
import type { DailyResponse, ScoreResponse } from '../../shared/api';
import {
  RS,
  px,
  BAR_SHORT,
  BTN_RED,
  BTN_WAITING,
  Backdrop,
  BottomButton,
  MenuScene,
  drawPill,
} from '../ui';
import { popIn, scaleIn } from '../ui/effects';
import { ASSETS_READY } from '../assets';

// In-view title/gate styled like a "wanted poster": tiled dirt + vignette, a big
// lurching zombie lit by a fire glow, the title stomping in, live stat chips,
// and one full-width PLAY button. No popout, no emojis.
export class Title extends MenuScene {
  private daily: DailyResponse | null = null;

  // Backdrop
  private backdrop!: Backdrop;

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
  private btn!: BottomButton;

  // Credits link (top-right corner) + the daily-reset note (in the chip stack).
  private creditsBtn!: GameObjects.Text;
  private creditsPill!: GameObjects.Graphics;
  private resetLabel!: GameObjects.Text;

  // False until Preloader (running behind this screen) finishes the bulk load.
  private assetsReady = false;
  // 'pending' until /api/daily settles -- without this, a fast tap after assets
  // load treats a still-null daily as offline practice and skips the ranked run.
  private dailyStatus: 'pending' | 'ready' | 'offline' = 'pending';

  constructor() {
    super('Title');
  }

  init(): void {
    this.daily = null;
    this.assetsReady = false;
    this.dailyStatus = 'pending';
  }

  create(): void {
    this.initPage();

    // Backdrop: tiled dirt, darkened, with a warm glow + edge vignette. The
    // vignette sits ABOVE the hero here so the zombie's edges fall into shadow.
    this.backdrop = new Backdrop(this, {
      overlayAlpha: 0.5,
      glow: { alphaTo: 0.9, scale: 1.08, duration: 1600 },
      vignetteDepth: 5,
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

    // Full-width matte-red CTA. Fires on pointerUP, not down: starting the next
    // scene on pointerdown means the release of THIS tap lands on the next
    // screen's bottom button (e.g. GameOver's SHARE, which is also pointerup)
    // and triggers it. Completing the tap here first avoids that carry-over.
    this.btn = new BottomButton(this, {
      label: 'PLAY TODAY',
      trigger: 'up',
      sizing: { ...BAR_SHORT, fontMax: 52 },
      depth: 20,
      labelDepth: 21,
      pulse: { scale: 1.06, duration: 720 },
      onPress: () => this.onPlay(),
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

    this.watchAssets();

    this.wireLayout();

    this.stompInTitle();
    void this.loadDaily();
  }

  // This screen is shown BEFORE the game's art and audio have loaded (that's the
  // point -- no loading screen). PLAY has to stay inert until Preloader is done,
  // or Tutorial/Game would start with missing textures. It also waits for
  // /api/daily so we don't mis-route a first play as practice.
  private watchAssets(): void {
    this.btn.setText('LOADING…');
    this.btn.setRestColor(BTN_WAITING);

    if (this.registry.get('assetsReady') === true) {
      this.assetsReady = true;
      this.maybeUnlockPlay();
      return;
    }

    const onReady = (): void => {
      this.assetsReady = true;
      this.maybeUnlockPlay();
    };
    this.game.events.once(ASSETS_READY, onReady);
    // game.events outlives this scene, so a Credits/Tutorial hop mid-load would
    // otherwise leave a listener pointing at destroyed text.
    this.events.once('shutdown', () =>
      this.game.events.off(ASSETS_READY, onReady)
    );
  }

  // Unlock PLAY only once both the bulk assets and /api/daily have settled.
  private maybeUnlockPlay(): void {
    if (!this.assetsReady || this.dailyStatus === 'pending') return;
    if (!this.btn.label.active) return;
    this.btn.setText('PLAY TODAY');
    this.btn.setRestColor(BTN_RED);
    // The label changed width; re-run layout so it re-centres on the button.
    this.relayout();
  }

  /* ------------------------------ data ---------------------------------- */

  private async loadDaily(): Promise<void> {
    try {
      const daily = await getDaily();
      this.daily = daily;
      this.dailyStatus = 'ready';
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
      this.relayout();
    } catch {
      this.dailyStatus = 'offline';
      this.statsLabel.setText('OFFLINE   ·   PRACTICE');
      this.leaderLabel.setText(' ');
      this.relayout();
    }
    this.maybeUnlockPlay();
  }

  private onPlay(): void {
    // Wait for textures AND today's daily payload (or an explicit offline fail).
    if (!this.assetsReady || this.dailyStatus === 'pending') return;
    if (this.dailyStatus === 'ready' && this.daily) {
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
    scaleIn(this, [this.titleTop, this.titleMain, this.tagline]);
  }

  private popChips(): void {
    // Only the centred labels -- the pill Graphics scale from their origin.
    popIn(this, [this.statsLabel, this.leaderLabel]);
  }

  /* ------------------------------ layout --------------------------------- */

  protected override layout(width: number, height: number): void {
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
    this.backdrop.resize(width, height);

    // Full-width PLAY button pinned to the bottom.
    const btnTop = this.btn.layout(width, height);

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
    drawPill(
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
    drawPill(this.leaderBox, cx, leaderY, lw, lh);
    this.leaderLabel.setOrigin(0.5).setPosition(cx, leaderY);
    cyB -= lh + chipGap;
    // stats chip (top)
    const statsY = cyB - sh / 2;
    drawPill(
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
    this.backdrop.setGlow(cx, heroY, heroH * 2.4);
  }
}
