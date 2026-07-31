import type { GameObjects } from 'phaser';
import * as Phaser from 'phaser';
import { showToast, context } from '@devvit/web/client';
import { submitPick, shareToComment } from '../net';
import type { DailyResponse, PickSlot, ScoreResponse } from '../../shared/api';
import { SLOT_IDS, PICK_AUTOPICK_SECONDS } from '../../shared/api';
import { WEAPONS, WEATHER_NAMES, FIRE_DIRS, HEALTH_NAMES } from '../modifiers';
import {
  TEXT_RES,
  RS,
  px,
  BAR_SHORT,
  BTN_RED,
  Backdrop,
  BottomButton,
  MenuScene,
  drawPill,
} from '../ui';
import type { Overlay } from '../ui/Overlay';
import { openNoPickModal, openPickModal } from '../ui/PickModal';
import { openSharePopup } from '../ui/SharePopup';
import { stompIn } from '../ui/effects';

type GameOverData = {
  score?: number;
  kills?: number;
  timeSec?: number;
  ranked?: boolean;
  result?: ScoreResponse | null;
  daily?: DailyResponse;
};

// Flat id -> display-name map (ids are unique across all modifier slots).
const NAMES: Record<string, string> = {
  ...Object.fromEntries(Object.entries(WEAPONS).map(([k, v]) => [k, v.name])),
  ...WEATHER_NAMES,
  ...Object.fromEntries(Object.entries(FIRE_DIRS).map(([k, v]) => [k, v.name])),
  ...HEALTH_NAMES,
};
const SLOT_LABELS: Record<PickSlot, string> = {
  weapon: 'Weapon',
  weather: 'Weather',
  fireDir: 'Fire Dir',
  health: 'Health',
};

type StatRef = { label: GameObjects.Text; value: GameObjects.Text };

export class GameOver extends MenuScene {
  private payload: GameOverData = {};

  // Backdrop (same look as the Title screen).
  private backdrop!: Backdrop;

  private title!: GameObjects.Text;
  private rankBox!: GameObjects.Graphics;
  private rankLabel!: GameObjects.Text;
  private stats: StatRef[] = [];

  private chooseBtn?: GameObjects.Text | undefined;
  // "PRACTICE" label
  private againLink!: GameObjects.Text;
  // rounded ghost pill behind it
  private againBg!: GameObjects.Graphics;
  // interactive zone over the pill
  private againHit!: GameObjects.Rectangle;
  private againHovered = false;
  private againPill?: {
    cx: number;
    cy: number;
    w: number;
    h: number;
    sw: number;
  };
  private shareBtn!: BottomButton;
  // guards against double-tapping SHARE mid-request
  private sharing = false;
  // the transient note above the SHARE button
  private toast?: GameObjects.Text | undefined;

  // Pick popup
  private picked = false;
  private pickPopup: Overlay | null = null;
  // the field a #1 winner gets to set
  private assignedSlot?: PickSlot | undefined;
  // the SHARE confirm popup
  private sharePopup: Overlay | null = null;

  constructor() {
    super('GameOver');
  }

  init(data: GameOverData): void {
    this.payload = data ?? {};
    this.stats = [];
    this.chooseBtn = undefined;
    this.picked = false;
    this.pickPopup = null;
    this.assignedSlot = undefined;
    this.sharePopup = null;
  }

  create(): void {
    this.initPage();
    this.build();
    this.wireLayout();
    // Slam the title in, then each stat with a slower beat between them.
    stompIn(this, this.title);
    this.stats.forEach((st, i) =>
      stompIn(this, st.value, 450 + i * 520, i === this.stats.length - 1)
    );

    // Winner? The SERVER reserved a slot for them; celebrate and let them set it.
    if (
      this.payload.ranked &&
      this.payload.result?.canPick &&
      this.payload.result.assignedSlot
    ) {
      this.assignedSlot = this.payload.result.assignedSlot;

      // Backstops so the earned pick is never wasted if they don't choose:
      //  - on leaving the screen (pagehide / scene shutdown)
      //  - a timer at PICK_AUTOPICK_SECONDS (before the server's window closes; the
      //    server sweep is the final backstop if the client dies entirely).
      const onLeave = (): void => this.autoPickIfNeeded();
      if (typeof window !== 'undefined')
        window.addEventListener('pagehide', onLeave);
      this.events.once('shutdown', () => {
        if (typeof window !== 'undefined')
          window.removeEventListener('pagehide', onLeave);
        this.autoPickIfNeeded();
      });

      this.time.delayedCall(2200, () => {
        if (!this.picked && !this.pickPopup) this.openChoose();
      });
      this.time.delayedCall(PICK_AUTOPICK_SECONDS * 1000, () =>
        this.autoPickIfNeeded(true)
      );
    } else if (
      this.payload.ranked &&
      this.payload.result?.isTop &&
      !this.payload.result.canPick &&
      !this.payload.result.alreadyPlayed
    ) {
      // They took the daily #1, but every one of tomorrow's twist slots was already
      // claimed by earlier winners -- there's nothing left for them to set. Still
      // celebrate the high score and reassure them their name sticks on the homepage.
      this.time.delayedCall(2200, () => {
        if (!this.pickPopup) this.openTopNoPick();
      });
    }
  }

  // Winner didn't choose in time -> claim a random value for their field so the
  // reward they earned isn't wasted. No-op if they already locked one in. `announce`
  // is true when it fires from the on-screen timer (so we can tell them); it's false
  // on leave (pagehide / shutdown), where there's no UI left to update.
  private autoPickIfNeeded(announce = false): void {
    if (this.picked || !this.assignedSlot) return;
    const slot = this.assignedSlot;
    const values = SLOT_IDS[slot];
    const v = values[Math.floor(Math.random() * values.length)];
    this.picked = true;
    if (!v) return;
    void submitPick(slot, v);
    if (!announce) return;

    showToast(`Time's Up, set ${NAMES[v] ?? v} for you!`);
    this.chooseBtn
      ?.setText('TOMORROW’S TWIST SET ✓')
      .setBackgroundColor('#3a2a14')
      .setColor('#ffd24a');
    this.chooseBtn?.disableInteractive();
    this.closeChoose();
  }

  private build(): void {
    const d = this.payload;
    const result = d.result ?? null;

    // Backdrop: dirt + dark overlay + warm glow + vignette (Title look). The
    // vignette sits BELOW the stat stack here so the numbers stay bright.
    this.backdrop = new Backdrop(this, {
      overlayAlpha: 0.5,
      glow: { alphaTo: 0.85, scale: 1.06, duration: 1700 },
      vignetteDepth: -5,
    });

    this.title = this.text('YOU DIED', 52, '#ff3b3b', 'Titan One').setDepth(2);
    this.title.setStroke('#240606', 7);

    this.rankBox = this.add.graphics().setDepth(2);
    const rankText =
      d.ranked && result
        ? `RANK  #${result.rank} / ${result.total}`
        : 'PRACTICE RUN';
    this.rankLabel = this.text(
      rankText,
      18,
      d.ranked && result ? '#ffd24a' : '#c98b8b',
      'Titan One'
    ).setDepth(2);

    // Stats: SCORE biggest on top, time + kills smaller under it.
    const statDefs = [
      { label: 'SCORE', value: `${d.score ?? 0}`, color: '#ffd24a' },
      {
        label: 'TIME SURVIVED',
        value: this.fmt(d.timeSec ?? 0),
        color: '#ffffff',
      },
      { label: 'KILLS', value: `${d.kills ?? 0}`, color: '#ffffff' },
    ];
    for (const def of statDefs) {
      const label = this.text(def.label, 16, '#b6a3a3', 'Titan One').setDepth(
        2
      );
      const value = this.text(def.value, 60, def.color, 'Titan One')
        .setStroke('#1c0808', 6)
        .setDepth(2);
      this.stats.push({ label, value });
    }

    // #1 winner is GIVEN a random field, then CHOOSES its value.
    if (d.ranked && result?.canPick && result.assignedSlot) {
      this.chooseBtn = this.text(
        '★  SET TOMORROW’S TWIST',
        19,
        '#160606',
        'Titan One'
      )
        .setDepth(2)
        .setPadding(px(18), px(11), px(18), px(11))
        .setInteractive({ useHandCursor: true });
      this.chooseBtn.setBackgroundColor('#ffd24a');
      this.chooseBtn.on('pointerdown', () => this.openChoose());
      this.tweens.add({
        targets: this.chooseBtn,
        scale: 1.05,
        duration: 720,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }

    // Secondary "PRACTICE" action: a rounded ghost pill (red outline, dark fill)
    // -- bigger and nicer than a plain link, but clearly below the solid SHARE bar.
    this.againBg = this.add.graphics().setDepth(2);
    this.againLink = this.text('PRACTICE', 22, '#f2e3d3', 'Titan One')
      .setStroke('#1c0808', px(4))
      .setDepth(4);
    this.againHit = this.add
      .rectangle(0, 0, 10, 10, 0x000000, 0)
      .setDepth(3)
      .setInteractive({ useHandCursor: true });
    this.againHit.on('pointerover', () => {
      this.againHovered = true;
      this.drawAgainPill();
    });
    this.againHit.on('pointerout', () => {
      this.againHovered = false;
      this.drawAgainPill();
    });
    this.againHit.on('pointerdown', () => {
      // PRACTICE now opens the configurable setup screen (it sets the chosen config
      // + ranked:false and starts the run itself).
      this.scene.start('PracticeSetup');
    });

    // Opens on pointerUP, not down: opening the popup on pointerdown means the
    // release of that same tap lands on the freshly-created backdrop and closes it
    // (so it only showed while held). Firing on up consumes the release here.
    this.shareBtn = new BottomButton(this, {
      label: 'SHARE',
      trigger: 'up',
      sizing: BAR_SHORT,
      depth: 2,
      labelDepth: 2,
      pulse: { scale: 1.05, duration: 760 },
      onPress: () => this.share(),
    });
  }

  /* ------------------------------ #1 pick -------------------------------- */

  // The winner is GIVEN a random available field; they CHOOSE its value here.
  private openChoose(): void {
    if (this.picked || this.pickPopup) return;
    const slot = this.assignedSlot ?? 'weapon';
    this.pickPopup = openPickModal(this, {
      slotLabel: SLOT_LABELS[slot],
      values: SLOT_IDS[slot],
      labelFor: (id) => NAMES[id] ?? id,
      isLocked: () => this.picked,
      onLock: (value, lockBtn) => void this.lockIn(slot, value, lockBtn),
      onClose: () => this.closeChoose(),
    });
  }

  // #1, but every tomorrow-modifier slot was already claimed -> nothing to pick.
  private openTopNoPick(): void {
    if (this.pickPopup) return;
    this.pickPopup = openNoPickModal(this, () => this.closeChoose());
  }

  private closeChoose(): void {
    this.pickPopup?.destroy();
    this.pickPopup = null;
  }

  private closeSharePopup(): void {
    this.sharePopup?.destroy();
    this.sharePopup = null;
  }

  private async lockIn(
    slot: PickSlot,
    valueId: string,
    lockBtn: GameObjects.Text
  ): Promise<void> {
    if (this.picked || !valueId) return;
    const res = await submitPick(slot, valueId);
    if (res.ok) {
      this.picked = true;
      lockBtn
        .setText('LOCKED IN ✓  tap to close')
        .setBackgroundColor('#1f3a24')
        .setColor('#6ee7a0');
      lockBtn.removeAllListeners('pointerdown');
      lockBtn.on('pointerdown', () => this.closeChoose());
      this.chooseBtn
        ?.setText('TOMORROW’S TWIST SET ✓')
        .setBackgroundColor('#3a2a14')
        .setColor('#ffd24a');
      this.chooseBtn?.disableInteractive();
      showToast(
        `Tomorrow’s ${SLOT_LABELS[slot]} → ${NAMES[valueId] ?? valueId}!`
      );
    } else {
      showToast(res.message ?? 'Could not lock that pick.');
    }
  }

  private share(): void {
    // Ranked runs can brag in the comments, so show a small confirm popup -- we
    // never comment on the user's behalf without an explicit choice. Practice runs
    // have no official standing to post, so they just copy a shareable block.
    const ranked = this.payload.ranked && this.payload.result;
    if (!ranked) {
      void this.copyToClipboard(this.buildShareText());
      return;
    }
    if (this.sharePopup) return;
    this.sharePopup = openSharePopup(this, {
      onCopy: () => {
        this.closeSharePopup();
        void this.copyToClipboard(this.buildShareText());
      },
      onComment: () => {
        this.closeSharePopup();
        this.doCommentShare();
      },
      onClose: () => this.closeSharePopup(),
    });
  }

  // Post the player's result as a comment (loading note + graceful fallback).
  private doCommentShare(): void {
    if (this.sharing) return;
    this.sharing = true;
    this.showNote('Sharing…');
    void shareToComment()
      .then(async (r) => {
        if (r.ok) {
          this.showNote(
            r.alreadyShared
              ? 'Already shared today ✓'
              : 'Posted to the comments ✓'
          );
          return;
        }
        // Couldn't post (rate-limited, not logged in, etc.) -> copy the block so
        // they can still share it manually, and say what happened.
        const copied = await this.copyRaw(this.buildShareText());
        const why =
          r.reason === 'rate-limited' ? 'Reddit is busy' : 'Could not post';
        this.showNote(copied ? `${why} — copied your result instead` : why);
      })
      .catch(async () => {
        const copied = await this.copyRaw(this.buildShareText());
        this.showNote(
          copied ? 'Offline — copied your result instead' : 'Could not share'
        );
      })
      .finally(() => {
        this.sharing = false;
      });
  }

  // Wordle-style shareable block, framed top + bottom with colored squares.
  private buildShareText(): string {
    const d = this.payload;
    const day = d.daily?.dayNumber;
    const ranked = d.ranked && d.result;
    const standing = ranked
      ? `🌍 Rank #${d.result?.rank} of ${d.result?.total}`
      : '🎯 Practice run';
    const lines = [
      `THE DAILY ZOMBLE${day ? ` · DAY ${day}` : ''}`,
      standing,
      `⭐ Score ${d.score ?? 0}`,
      `⏱️ ${this.fmt(d.timeSec ?? 0)} survived`,
      `💀 ${d.kills ?? 0} kills`,
    ];
    // Append a clickable link to the subreddit so a recipient can jump straight in.
    const url = this.shareUrl();
    if (url) lines.push(`🧟 Play: ${url}`);
    return lines.join('\n');
  }

  // The subreddit's Reddit URL (an active link anyone can open), or undefined. We
  // link the sub rather than this specific post so the link keeps working as new
  // daily posts roll over.
  private shareUrl(): string | undefined {
    const sub = context.subredditName;
    return sub ? `https://www.reddit.com/r/${sub}` : undefined;
  }

  // Copy text to the clipboard; returns whether it worked (no UI side effects).
  private async copyRaw(text: string): Promise<boolean> {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fall through to the textarea fallback
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  private async copyToClipboard(text: string): Promise<void> {
    const ok = await this.copyRaw(text);
    this.showNote(ok ? 'Copied to clipboard!' : 'Could not copy');
  }

  // Small note that pops up above the SHARE button, then fades after a few secs.
  // Replaces any previous note so messages don't stack (e.g. "Sharing…" -> "✓").
  private showNote(msg: string): void {
    this.toast?.destroy();
    const W = this.scale.width;
    const H = this.scale.height;
    const note = this.add
      .text(W / 2, H * 0.74, msg, {
        fontFamily: 'Titan One',
        fontSize: `${px(20)}px`,
        color: '#eafff0',
        backgroundColor: '#1f3a24',
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5)
      .setPadding(px(18), px(11), px(18), px(11))
      .setDepth(200)
      .setAlpha(0);
    this.toast = note;
    this.tweens.add({
      targets: note,
      alpha: 1,
      y: H * 0.71,
      duration: 220,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: note,
          alpha: 0,
          delay: 2400,
          duration: 450,
          onComplete: () => {
            if (this.toast === note) this.toast = undefined;
            note.destroy();
          },
        });
      },
    });
  }

  /* ------------------------------ layout --------------------------------- */

  // Redraw the PRACTICE pill (called on layout + hover). Geometry lives in
  // `againPill` so hover handlers can repaint without re-measuring.
  private drawAgainPill(): void {
    const p = this.againPill;
    if (!p) return;
    const r = p.h / 2;
    const x = p.cx - p.w / 2;
    const y = p.cy - p.h / 2;
    this.againBg.clear();
    this.againBg.fillStyle(
      this.againHovered ? 0x3a1614 : 0x241010,
      this.againHovered ? 0.96 : 0.86
    );
    this.againBg.fillRoundedRect(x, y, p.w, p.h, r);
    this.againBg.lineStyle(p.sw, this.againHovered ? 0xd6584a : BTN_RED, 1);
    this.againBg.strokeRoundedRect(x, y, p.w, p.h, r);
  }

  protected override layout(width: number, height: number): void {
    this.cameras.resize(width, height);
    // Height-aware scale so wide-but-short desktop views don't oversize the fonts.
    // Fold RS into both the divisors and the result so `* s` sizes stay sharp on HiDPI.
    const s =
      Phaser.Math.Clamp(
        Math.min(width / (430 * RS), height / (690 * RS)),
        0.5,
        1.4
      ) * RS;

    // Backdrop fills the screen; glow sits behind the stats.
    this.backdrop.resize(width, height);
    this.backdrop.setGlow(
      width / 2,
      height * 0.5,
      Math.max(width, height) * 1.1
    );

    // Bottom buttons, pinned: share bar -> practice pill -> (choose btn).
    const btnTop = this.shareBtn.layout(width, height);

    const againY = btnTop - Phaser.Math.Clamp(height * 0.055, px(26), px(46));
    this.againLink.setFontSize(22 * s).setPosition(width / 2, againY);
    const aw = this.againLink.displayWidth + 50 * s;
    const ah = this.againLink.displayHeight + 22 * s;
    this.againPill = { cx: width / 2, cy: againY, w: aw, h: ah, sw: 2.5 * s };
    this.againHit.setPosition(width / 2, againY).setSize(aw, ah);
    this.drawAgainPill();

    let upperBottom = againY - ah / 2 - 14 * s;
    if (this.chooseBtn) {
      this.chooseBtn.setFontSize(19 * s);
      const chooseY = upperBottom - this.chooseBtn.displayHeight / 2;
      this.chooseBtn.setPosition(width / 2, chooseY);
      upperBottom = chooseY - this.chooseBtn.displayHeight / 2 - 14 * s;
    }

    // Upper cluster (title, rank pill, 3 stats) scaled to FIT the band above
    // the buttons, so nothing overlaps on short/wide (desktop) viewports. The fit
    // is baked into font SIZE -- not scale -- because the stomp animates scale. ---
    const bandTop = height * 0.04;
    const availH = Math.max(px(40), upperBottom - bandTop);
    const titleBase = Number(this.title.getData('size'));
    const rankBase = Number(this.rankLabel.getData('size'));
    const valBase = Phaser.Math.Clamp(
      Math.min(width * 0.115, height * 0.092),
      px(28),
      px(60)
    );
    const pillPadY = 12 * s;
    const statGap = 4 * s;
    const rowGap = 12 * s;

    // Pass 1: base (s) sizes -> measure the natural stack height.
    this.title.setFontSize(titleBase * s);
    this.rankLabel.setFontSize(rankBase * s);
    this.stats.forEach((st) => {
      st.label.setFontSize(Number(st.label.getData('size')) * s);
      st.value.setFontSize(valBase);
    });
    const naturalH =
      this.title.displayHeight +
      (this.rankLabel.displayHeight + pillPadY) +
      this.stats.reduce(
        (sum, st) =>
          sum + st.label.displayHeight + statGap + st.value.displayHeight,
        0
      ) +
      rowGap * (this.stats.length + 1);
    const fit = Math.min(1, availH / naturalH);

    // Pass 2: bake the fit into font sizes.
    this.title
      .setFontSize(titleBase * s * fit)
      .setStroke('#240606', 7 * s * fit);
    this.rankLabel.setFontSize(rankBase * s * fit);
    this.stats.forEach((st) => {
      st.label.setFontSize(Number(st.label.getData('size')) * s * fit);
      st.value.setFontSize(valBase * fit).setStroke('#1c0808', 6 * s * fit);
    });

    // Position the fitted stack, centred in the band.
    let cur = bandTop + Math.max(0, (availH - naturalH * fit) / 2);
    this.title.setPosition(width / 2, cur + this.title.displayHeight / 2);
    cur += this.title.displayHeight + rowGap * fit;

    const ph = this.rankLabel.displayHeight + pillPadY * fit;
    const rankCy = cur + ph / 2;
    this.rankLabel.setPosition(width / 2, rankCy);
    const pw = this.rankLabel.displayWidth + 28 * s * fit;
    drawPill(this.rankBox, width / 2, rankCy, pw, ph, {
      fill: 0x2a1010,
      stroke: 0x6a2a2a,
    });
    cur += ph + rowGap * fit;

    this.stats.forEach((st) => {
      st.label.setPosition(width / 2, cur + st.label.displayHeight / 2);
      st.value.setPosition(
        width / 2,
        cur +
          st.label.displayHeight +
          statGap * fit +
          st.value.displayHeight / 2
      );
      cur +=
        st.label.displayHeight +
        statGap * fit +
        st.value.displayHeight +
        rowGap * fit;
    });
  }

  private fmt(totalSec: number): string {
    const m = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  }
}
