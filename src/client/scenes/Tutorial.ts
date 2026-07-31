import type { GameObjects } from 'phaser';
import * as Phaser from 'phaser';
import { TEXT_RES, px, BottomButton, MenuScene } from '../ui';
import { Diorama, type TickFn } from '../preview/Diorama';
import { build as buildMoveFireDemo } from '../preview/demos/moveFire';
import { build as buildSurviveDemo } from '../preview/demos/survive';
import { build as buildRewardDemo } from '../preview/demos/reward';
import { build as buildDailyDemo } from '../preview/demos/daily';

// Which animated mini-map demo a step shows.
type DemoKind = 'movefire' | 'survive' | 'reward' | 'daily';
type Step = { title: string; body: string; demo: DemoKind };

const STEPS: Step[] = [
  {
    title: 'MOVE & FIRE',
    body: 'Point your cursor, you are always moving toward it. You will always be shooting, but the angle changes day to day.',
    demo: 'movefire',
  },
  {
    title: 'SURVIVE',
    body: 'Zombies close in from every side. Keep moving and kill them before they reach you.',
    demo: 'survive',
  },
  {
    title: "BE TODAY'S #1",
    body: 'Beat the daily high score and you get to change one thing for everyone tomorrow (up to 4 people a day).',
    demo: 'reward',
  },
  {
    title: "TODAY'S CHALLENGE",
    body: 'Yesterday’s winners selected these, the rest are random.',
    demo: 'daily',
  },
];

// Each step's animated demo, keyed by DemoKind.
const DEMOS: Record<DemoKind, (d: Diorama) => TickFn | null> = {
  movefire: buildMoveFireDemo,
  survive: buildSurviveDemo,
  reward: buildRewardDemo,
  daily: buildDailyDemo,
};

// Stepped intro. Each step shows a small animated "map" demonstrating the
// mechanic. "NEXT" advances; the last step starts the (ranked) run.
export class Tutorial extends MenuScene {
  private index = 0;

  private title!: GameObjects.Text;
  private body!: GameObjects.Text;
  private dots!: GameObjects.Graphics;
  private dotHits: GameObjects.Arc[] = [];
  private btn!: BottomButton;

  // The mini-map "stage": a framed, clipped arena the demo plays inside.
  private frame!: GameObjects.Graphics;
  private frameTop!: GameObjects.Graphics;
  private stageX = 0;
  private stageY = 0;
  private stageW = 0;
  private stageH = 0;

  private bgm?: Phaser.Sound.BaseSound | undefined;

  // Rebuilt whenever the step or the layout changes.
  private diorama: Diorama | null = null;
  private tick: TickFn | null = null;

  constructor() {
    super('Tutorial');
  }

  init(): void {
    this.index = 0;
  }

  create(): void {
    this.initPage();

    this.title = this.add
      .text(0, 0, '', {
        fontFamily: 'Titan One',
        color: '#ff3b3b',
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);

    this.body = this.add
      .text(0, 0, '', {
        fontFamily: 'Titan One',
        color: '#e8eaed',
        align: 'center',
        lineSpacing: 6,
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);

    this.dots = this.add.graphics();
    // Generous invisible tap targets over each dot so you can jump to any step.
    this.dotHits = STEPS.map((_, i) => {
      const hit = this.add
        .circle(0, 0, px(18), 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => this.goTo(i));
      return hit;
    });
    this.frame = this.add.graphics();
    this.frameTop = this.add.graphics().setDepth(60);

    // Full-width matte-red bar pinned to the bottom; the whole bar is the button.
    this.btn = new BottomButton(this, {
      label: 'NEXT',
      trigger: 'down',
      onPress: () => this.advance(),
    });

    this.render();
    this.wireLayout();

    // Music while they read the tutorial; stops when the game starts (shutdown).
    this.bgm = this.sound.add('background', { volume: 0.32, loop: true });
    this.bgm.play();
    this.events.once('shutdown', () => this.stopMusic());
    this.events.once('destroy', () => this.stopMusic());
  }

  private stopMusic(): void {
    if (this.bgm?.isPlaying) this.bgm.stop();
    this.bgm?.destroy();
    this.bgm = undefined;
  }

  override update(_time: number, delta: number): void {
    if (this.diorama) this.diorama.demoTime += delta;
    if (this.tick) this.tick(delta);
  }

  private advance(): void {
    if (this.index >= STEPS.length - 1) {
      this.scene.start('Game');
      return;
    }
    this.index += 1;
    this.render();
    this.relayout();
  }

  // Jump straight to a step (via the progress dots) -- forward or back.
  private goTo(i: number): void {
    if (i < 0 || i >= STEPS.length || i === this.index) return;
    this.index = i;
    this.render();
    this.relayout();
  }

  private render(): void {
    const step = STEPS[this.index] ?? STEPS[0];
    if (!step) return;
    this.title.setText(step.title);
    this.body.setText(step.body);
    this.btn.setText(this.index >= STEPS.length - 1 ? 'PLAY' : 'NEXT');
    this.btn.resetFill();
  }

  /* ---------------------------------------------------------------------- */
  /*  Layout                                                                 */
  /* ---------------------------------------------------------------------- */

  protected override layout(width: number, height: number): void {
    this.cameras.resize(width, height);

    // Full-width bottom button.
    const btnTop = this.btn.layout(width, height);

    // Title near the top.
    this.title
      .setFontSize(Phaser.Math.Clamp(width * 0.08, px(28), px(46)))
      .setPosition(width / 2, height * 0.08);

    // Mini-map stage: the centered star of the screen.
    const stageW = Math.min(width * 0.9, px(460));
    const stageH = Math.min(stageW * 0.62, height * 0.42);
    const stageX = (width - stageW) / 2;
    const stageY = height * 0.16;
    this.stageX = stageX;
    this.stageY = stageY;
    this.stageW = stageW;
    this.stageH = stageH;

    // Body caption sits between the stage and the controls.
    const stageBottom = stageY + stageH;
    this.body
      .setFontSize(Phaser.Math.Clamp(width * 0.04, px(15), px(21)))
      .setWordWrapWidth(stageW)
      .setPosition(width / 2, stageBottom + (btnTop - stageBottom) * 0.42);

    // Progress dots just above the button.
    this.drawDots(
      width / 2,
      btnTop - Phaser.Math.Clamp(height * 0.035, px(14), px(26)),
      width
    );

    this.drawFrame();
    this.buildDemo();
  }

  private drawDots(cx: number, cy: number, width: number): void {
    const r = Phaser.Math.Clamp(width * 0.012, px(4), px(7));
    const gap = Phaser.Math.Clamp(width * 0.09, px(38), px(52));
    const total = STEPS.length;
    const startX = cx - ((total - 1) * gap) / 2;
    this.dots.clear();
    for (let i = 0; i < total; i++) {
      const active = i === this.index;
      const x = startX + i * gap;
      this.dots.fillStyle(active ? 0xff3b3b : 0x444b57, 1);
      this.dots.fillCircle(x, cy, active ? r : r * 0.8);
      this.dotHits[i]?.setPosition(x, cy);
    }
  }

  private drawFrame(): void {
    const r = px(14);
    this.frame.clear();
    this.frame.fillStyle(0x05070a, 1);
    this.frame.fillRoundedRect(
      this.stageX,
      this.stageY,
      this.stageW,
      this.stageH,
      r
    );
    // Stroke is drawn on a separate top layer so the demo never covers the rounded corners.
    this.frameTop.clear();
    this.frameTop.lineStyle(px(3), 0xff3b3b, 0.95);
    this.frameTop.strokeRoundedRect(
      this.stageX,
      this.stageY,
      this.stageW,
      this.stageH,
      r
    );
  }

  /* ---------------------------------------------------------------------- */
  /*  Mini-map demos                                                         */
  /* ---------------------------------------------------------------------- */

  // Tears down any previous demo and builds the one for the current step. Called
  // on every layout pass, so the demo is always sized to the current stage rect.
  private buildDemo(): void {
    this.diorama?.destroy();
    this.tick = null;

    const diorama = new Diorama(this, {
      x: this.stageX,
      y: this.stageY,
      w: this.stageW,
      h: this.stageH,
    });
    this.diorama = diorama;

    const step = STEPS[this.index] ?? STEPS[0];
    if (step) this.tick = DEMOS[step.demo](diorama);
  }
}
