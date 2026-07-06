import { Scene, GameObjects } from 'phaser';
import * as Phaser from 'phaser';
import { showToast, context } from '@devvit/web/client';
import { submitPick, shareToComment } from '../net';
import type { DailyResponse, PickSlot, ScoreResponse } from '../../shared/api';
import { SLOT_IDS, PICK_AUTOPICK_SECONDS } from '../../shared/api';
import { WEAPONS, WEATHER_NAMES, FIRE_DIRS, HEALTH_NAMES } from '../modifiers';
import { TEXT_RES, RS, px } from '../ui';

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

// Matte red, matching the Title/Tutorial CTAs.
const BTN_RED = 0xb02a2a;
const BTN_RED_DOWN = 0x8f2020;

type StatRef = { label: GameObjects.Text; value: GameObjects.Text };

export class GameOver extends Scene {
  private payload: GameOverData = {};

  // Backdrop (same look as the Title screen).
  private floor!: GameObjects.TileSprite;
  private overlay!: GameObjects.Rectangle;
  private glow!: GameObjects.Image;
  private vignette!: GameObjects.Image;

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
  private shareBg!: GameObjects.Rectangle;
  private shareLabel!: GameObjects.Text;
  // guards against double-tapping SHARE mid-request
  private sharing = false;
  // the transient note above the SHARE button
  private toast?: GameObjects.Text | undefined;

  // Pick popup
  private picked = false;
  private popupObjs: GameObjects.GameObject[] = [];
  private popupTweens: Phaser.Tweens.Tween[] = [];
  // the field a #1 winner gets to set
  private assignedSlot?: PickSlot | undefined;
  // the SHARE confirm popup's objects
  private sharePopup: GameObjects.GameObject[] = [];

  constructor() {
    super('GameOver');
  }

  init(data: GameOverData): void {
    this.payload = data ?? {};
    this.stats = [];
    this.chooseBtn = undefined;
    this.picked = false;
    this.popupObjs = [];
    this.popupTweens = [];
    this.assignedSlot = undefined;
    this.sharePopup = [];
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#0b0d11');
    this.makeTextures();
    this.build();
    this.layout(this.scale.width, this.scale.height);
    this.scale.on('resize', (s: Phaser.Structs.Size) =>
      this.layout(s.width, s.height)
    );
    this.stompSequence();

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
        if (!this.picked && this.popupObjs.length === 0) this.openChoose();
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
        if (this.popupObjs.length === 0) this.openTopNoPick();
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
    if (this.popupObjs.length) this.closeChoose();
  }

  private build(): void {
    const d = this.payload;
    const result = d.result ?? null;

    // Backdrop: dirt + dark overlay + warm glow + vignette (Title look).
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
      .image(0, 0, 'go_glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(-10);
    this.tweens.add({
      targets: this.glow,
      alpha: { from: 0.55, to: 0.85 },
      scale: 1.06,
      duration: 1700,
      yoyo: true,
      repeat: -1,
    });
    this.vignette = this.add
      .image(0, 0, 'go_vignette')
      .setOrigin(0, 0)
      .setDepth(-5);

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

    this.shareBg = this.add
      .rectangle(0, 0, 10, 10, BTN_RED)
      .setOrigin(0, 0)
      .setDepth(2)
      .setInteractive({ useHandCursor: true });
    this.shareLabel = this.text('SHARE', 30, '#fff5f5', 'Titan One').setDepth(
      2
    );
    this.shareBg.on('pointerover', () =>
      this.shareBg.setFillStyle(BTN_RED_DOWN)
    );
    this.shareBg.on('pointerout', () => this.shareBg.setFillStyle(BTN_RED));
    this.shareBg.on('pointerdown', () =>
      this.shareBg.setFillStyle(BTN_RED_DOWN)
    );
    // Open on pointerUP, not down: opening the popup on pointerdown means the
    // release of that same tap lands on the freshly-created backdrop and closes it
    // (so it only showed while held). Firing on up consumes the release here.
    this.shareBg.on('pointerup', () => {
      this.shareBg.setFillStyle(BTN_RED);
      this.share();
    });
    this.tweens.add({
      targets: this.shareLabel,
      scale: 1.05,
      duration: 760,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /* ----------------------------- animation ------------------------------- */

  private stompSequence(): void {
    this.stomp(this.title, 0);
    // Slower beat between each stat word.
    this.stats.forEach((s, i) =>
      this.stomp(s.value, 450 + i * 520, i === this.stats.length - 1)
    );
  }

  // Slam a text down from above with a Back overshoot (the "stamp").
  private stomp(t: GameObjects.Text, delay: number, shake = false): void {
    const homeY = t.y;
    t.setScale(1.6)
      .setAlpha(0)
      .setY(homeY - 28);
    this.tweens.add({
      targets: t,
      scale: 1,
      alpha: 1,
      y: homeY,
      duration: 380,
      delay,
      ease: 'Back.easeOut',
      onComplete: () => {
        if (shake) this.cameras.main.shake(150, 0.006);
      },
    });
  }

  /* ------------------------------ #1 pick -------------------------------- */

  // The winner is GIVEN a random available field; they CHOOSE its value here.
  private openChoose(): void {
    if (this.picked || this.popupObjs.length) return;
    const W = this.scale.width;
    const H = this.scale.height;
    const slot = this.assignedSlot ?? 'weapon';
    const values = SLOT_IDS[slot];
    let selected = 0;

    const overlay = this.add
      .rectangle(0, 0, W, H, 0x000000, 0.78)
      .setOrigin(0, 0)
      .setDepth(100)
      .setInteractive();
    const panelW = Math.min(W * 0.88, px(440));
    const panelH = Math.min(H * 0.74, px(540));
    const panelX = W / 2 - panelW / 2;
    const py = H / 2 - panelH / 2;
    const panel = this.add.graphics().setDepth(101);
    panel
      .fillStyle(0x140a0a, 0.98)
      .fillRoundedRect(panelX, py, panelW, panelH, px(18));
    panel
      .lineStyle(px(3), 0xffd24a, 0.9)
      .strokeRoundedRect(panelX, py, panelW, panelH, px(18));

    // Skip/close (they can dismiss; a random value is claimed for them on exit).
    const closeBtn = this.text('✕', px(18), '#9a8a8a', 'Titan One')
      .setDepth(102)
      .setPosition(panelX + panelW - px(24), py + px(22))
      .setInteractive({ useHandCursor: true });
    closeBtn.on('pointerdown', () => this.closeChoose());

    // --- Celebratory headline with an effect (glow + pop + pulse + shimmer). ---
    const cg = this.add
      .image(W / 2, py + px(56), 'go_glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(101)
      .setDisplaySize(panelW * 1.1, px(170))
      .setAlpha(0.45);
    this.popupTweens.push(
      this.tweens.add({
        targets: cg,
        alpha: 0.8,
        duration: 820,
        yoyo: true,
        repeat: -1,
      })
    );

    const congrats = this.text(
      'NEW DAILY HIGH SCORE!',
      px(24),
      '#ffd24a',
      'Titan One'
    )
      .setDepth(102)
      .setPosition(W / 2, py + px(46));

    congrats.setScale(0.4).setAlpha(0);
    this.popupTweens.push(
      this.tweens.add({
        targets: congrats,
        scale: 1,
        alpha: 1,
        duration: 440,
        ease: 'Back.easeOut',
        onComplete: () => {
          this.popupTweens.push(
            this.tweens.add({
              targets: congrats,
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
    // Gold <-> white shimmer.
    const gold = Phaser.Display.Color.IntegerToColor(0xffd24a);
    const white = Phaser.Display.Color.IntegerToColor(0xffffff);
    const sh = { t: 0 };
    this.popupTweens.push(
      this.tweens.add({
        targets: sh,
        t: 1,
        duration: 620,
        yoyo: true,
        repeat: -1,
        onUpdate: () => {
          if (!congrats.active) return;
          const c = Phaser.Display.Color.Interpolate.ColorWithColor(
            gold,
            white,
            100,
            sh.t * 100
          );
          congrats.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b));
        },
      })
    );

    const fieldT = this.text(
      `SET THE  ${SLOT_LABELS[slot].toUpperCase()} FOR TOMORROW:`,
      px(17),
      '#ff7a7a',
      'Titan One'
    )
      .setDepth(102)
      .setPosition(W / 2, py + px(86));

    // Tappable option list.
    const sel = this.add.graphics().setDepth(101);
    const listTop = py + px(110);
    const rowH = Math.min(
      px(44),
      (panelH - (listTop - py) - px(64)) / values.length
    );
    const rowY = (i: number) => listTop + rowH / 2 + i * rowH;
    const drawSel = () => {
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
        .lineStyle(px(2), 0xffd24a, 0.95)
        .strokeRoundedRect(
          W / 2 - panelW * 0.4,
          rowY(selected) - rowH / 2 + px(2),
          panelW * 0.8,
          rowH - px(4),
          px(8)
        );
    };
    const rows: GameObjects.Text[] = [];
    values.forEach((id, i) => {
      const row = this.add
        .text(W / 2, rowY(i), NAMES[id] ?? id, {
          fontFamily: 'Titan One',
          fontSize: `${px(22)}px`,
          color: '#e8eaed',
          resolution: TEXT_RES,
        })
        .setOrigin(0.5)
        .setDepth(102)
        .setInteractive({ useHandCursor: true });
      row.on('pointerdown', () => {
        if (this.picked) return;
        selected = i;
        drawSel();
      });
      rows.push(row);
    });
    drawSel();

    const lockBtn = this.text('LOCK IN', px(22), '#160606', 'Titan One')
      .setDepth(102)
      .setPosition(W / 2, py + panelH - px(30))
      .setPadding(px(26), px(12), px(26), px(12))
      .setInteractive({ useHandCursor: true });
    lockBtn.setBackgroundColor('#ffd24a');
    lockBtn.on(
      'pointerdown',
      () => void this.lockIn(slot, values[selected] ?? '', lockBtn)
    );

    this.popupObjs = [
      overlay,
      panel,
      closeBtn,
      cg,
      congrats,
      fieldT,
      sel,
      ...rows,
      lockBtn,
    ];
  }

  // #1, but every tomorrow-modifier slot was already claimed -> there's no pick to
  // make. A short celebratory note: the high score still counts and their name will
  // show on the homepage. Reuses popupObjs/popupTweens so closeChoose() cleans it up.
  private openTopNoPick(): void {
    if (this.popupObjs.length) return;
    const W = this.scale.width;
    const H = this.scale.height;

    const overlay = this.add
      .rectangle(0, 0, W, H, 0x000000, 0.78)
      .setOrigin(0, 0)
      .setDepth(100)
      .setInteractive();
    const panelW = Math.min(W * 0.88, px(440));
    const panelH = Math.min(H * 0.5, px(320));
    const panelX = W / 2 - panelW / 2;
    const panelY = H / 2 - panelH / 2;
    const panel = this.add.graphics().setDepth(101);
    panel
      .fillStyle(0x140a0a, 0.98)
      .fillRoundedRect(panelX, panelY, panelW, panelH, px(18));
    panel
      .lineStyle(px(3), 0xffd24a, 0.9)
      .strokeRoundedRect(panelX, panelY, panelW, panelH, px(18));

    // Celebratory glow behind the headline (same look as openChoose).
    const cg = this.add
      .image(W / 2, panelY + px(64), 'go_glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(101)
      .setDisplaySize(panelW * 1.1, px(170))
      .setAlpha(0.45);
    this.popupTweens.push(
      this.tweens.add({
        targets: cg,
        alpha: 0.8,
        duration: 820,
        yoyo: true,
        repeat: -1,
      })
    );

    const congrats = this.text(
      'NEW DAILY HIGH SCORE!',
      px(24),
      '#ffd24a',
      'Titan One'
    )
      .setDepth(102)
      .setPosition(W / 2, panelY + px(54));
    congrats.setScale(0.4).setAlpha(0);
    this.popupTweens.push(
      this.tweens.add({
        targets: congrats,
        scale: 1,
        alpha: 1,
        duration: 440,
        ease: 'Back.easeOut',
        onComplete: () => {
          this.popupTweens.push(
            this.tweens.add({
              targets: congrats,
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

    // The note: all of tomorrow's twists are taken, but the score still stands.
    const note = this.add
      .text(
        W / 2,
        panelY + panelH * 0.5,
        'All of tomorrow’s twists were already\nclaimed by earlier winners, but your\nname still lands on the homepage with\nthe high score.',
        {
          fontFamily: 'Titan One',
          fontSize: `${px(16)}px`,
          color: '#e8eaed',
          align: 'center',
          lineSpacing: px(6),
          resolution: TEXT_RES,
          wordWrap: { width: panelW - px(48) },
        }
      )
      .setOrigin(0.5)
      .setDepth(102);

    const okBtn = this.text('NICE!', px(22), '#160606', 'Titan One')
      .setDepth(102)
      .setPosition(W / 2, panelY + panelH - px(30))
      .setPadding(px(30), px(12), px(30), px(12))
      .setInteractive({ useHandCursor: true });
    okBtn.setBackgroundColor('#ffd24a');
    okBtn.on('pointerdown', () => this.closeChoose());

    // Tapping the dim backdrop also dismisses.
    overlay.on('pointerup', () => this.closeChoose());

    this.popupObjs = [overlay, panel, cg, congrats, note, okBtn];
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

  private closeChoose(): void {
    for (const t of this.popupTweens) t.stop();
    this.popupTweens = [];
    for (const o of this.popupObjs) o.destroy();
    this.popupObjs = [];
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
    this.openSharePopup();
  }

  // Subtle confirm popup: "SHARE" title + two centered buttons (copy / comment).
  private openSharePopup(): void {
    if (this.sharePopup.length) return; // already open
    const W = this.scale.width;
    const H = this.scale.height;
    const track = <T extends GameObjects.GameObject>(o: T): T => {
      this.sharePopup.push(o);
      return o;
    };

    // Dim, tap-to-dismiss backdrop (also blocks the screen behind while open).
    const backdrop = track(
      this.add
        .rectangle(0, 0, W, H, 0x05070a, 0.66)
        .setOrigin(0, 0)
        .setDepth(200)
        .setInteractive()
    );
    backdrop.on('pointerup', () => this.closeSharePopup());

    // Panel.
    const panelW = Math.min(W * 0.84, px(380));
    const panelH = px(196);
    const panelX = W / 2 - panelW / 2;
    const panelY = H / 2 - panelH / 2;
    track(this.add.graphics().setDepth(201))
      .fillStyle(0x12161d, 0.98)
      .fillRoundedRect(panelX, panelY, panelW, panelH, px(16))
      .lineStyle(px(2), 0x3a4250, 1)
      .strokeRoundedRect(panelX, panelY, panelW, panelH, px(16));
    // Swallow taps on the panel itself so only the backdrop dismisses.
    track(
      this.add
        .rectangle(panelX, panelY, panelW, panelH, 0x000000, 0)
        .setOrigin(0, 0)
        .setDepth(201)
        .setInteractive()
    );

    // Title.
    track(
      this.text('SHARE', px(26), '#fff5f5', 'Titan One')
        .setDepth(203)
        .setPosition(W / 2, panelY + px(34))
    );

    // Explicit close (✕) for anyone who opened it but doesn't want to share.
    const closeBtn = track(
      this.text('✕', px(20), '#9aa3b0', 'Titan One')
        .setDepth(203)
        .setPosition(panelX + panelW - px(24), panelY + px(26))
        .setInteractive({ useHandCursor: true })
    );
    closeBtn.on('pointerover', () => closeBtn.setColor('#ffffff'));
    closeBtn.on('pointerout', () => closeBtn.setColor('#9aa3b0'));
    closeBtn.on('pointerup', () => this.closeSharePopup());

    // Two centered buttons.
    const btnW = panelW - px(48);
    const btnH = px(48);
    const b1y = panelY + px(96);
    const b2y = b1y + btnH + px(14);
    this.makePopupButton(
      'COPY STATS',
      W / 2,
      b1y,
      btnW,
      btnH,
      0x2a3340,
      0x3a4656,
      track,
      () => {
        this.closeSharePopup();
        void this.copyToClipboard(this.buildShareText());
      }
    );
    this.makePopupButton(
      'SHARE IN COMMENTS',
      W / 2,
      b2y,
      btnW,
      btnH,
      BTN_RED,
      BTN_RED_DOWN,
      track,
      () => {
        this.closeSharePopup();
        this.doCommentShare();
      }
    );
  }

  private closeSharePopup(): void {
    for (const o of this.sharePopup) o.destroy();
    this.sharePopup = [];
  }

  // A rounded popup button: filled bg (with a hover shade) + centered label + an
  // invisible hit zone (the rounded fill itself isn't directly interactive).
  private makePopupButton(
    label: string,
    cx: number,
    cy: number,
    w: number,
    h: number,
    base: number,
    hover: number,
    track: <T extends GameObjects.GameObject>(o: T) => T,
    onUp: () => void
  ): void {
    const g = track(this.add.graphics().setDepth(202));
    const draw = (color: number): void => {
      g.clear();
      g.fillStyle(color, 1).fillRoundedRect(
        cx - w / 2,
        cy - h / 2,
        w,
        h,
        px(10)
      );
    };
    draw(base);
    track(
      this.text(label, px(16), '#fff5f5', 'Titan One')
        .setDepth(203)
        .setPosition(cx, cy)
    );
    const hit = track(
      this.add
        .rectangle(cx, cy, w, h, 0x000000, 0)
        .setDepth(204)
        .setInteractive({ useHandCursor: true })
    );
    hit.on('pointerover', () => draw(hover));
    hit.on('pointerout', () => draw(base));
    hit.on('pointerup', onUp);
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

  /* ----------------------------- textures -------------------------------- */

  private makeTextures(): void {
    if (!this.textures.exists('go_glow')) {
      const c = this.textures.createCanvas('go_glow', 256, 256);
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
    if (!this.textures.exists('go_vignette')) {
      const c = this.textures.createCanvas('go_vignette', 256, 256);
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

  /* ------------------------------ layout --------------------------------- */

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

  private layout(width: number, height: number): void {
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
    this.floor.setSize(width, height);
    this.overlay.setSize(width, height);
    this.glow
      .setPosition(width / 2, height * 0.5)
      .setDisplaySize(
        Math.max(width, height) * 1.1,
        Math.max(width, height) * 1.1
      );
    this.vignette.setPosition(0, 0).setDisplaySize(width, height);

    // Bottom buttons, pinned: share bar -> practice pill -> (choose btn).
    const btnH = Phaser.Math.Clamp(height * 0.12, px(54), px(100));
    const btnTop = height - btnH;
    this.shareBg.setPosition(0, btnTop).setSize(width, btnH);
    this.shareLabel
      .setFontSize(
        Phaser.Math.Clamp(
          Math.min(width * 0.095, height * 0.067),
          px(26),
          px(50)
        )
      )
      .setPosition(width / 2, btnTop + btnH / 2);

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
    this.rankBox.clear();
    this.rankBox
      .fillStyle(0x2a1010, 0.92)
      .fillRoundedRect(width / 2 - pw / 2, rankCy - ph / 2, pw, ph, ph / 2);
    this.rankBox
      .lineStyle(px(2), 0x6a2a2a, 1)
      .strokeRoundedRect(width / 2 - pw / 2, rankCy - ph / 2, pw, ph, ph / 2);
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
