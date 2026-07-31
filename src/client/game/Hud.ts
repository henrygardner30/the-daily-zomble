/* ============================================================================
 *  RUN HUD
 *  The stat panel (score / time / kills / segmented health bar) and the
 *  top-right minimap. Both are pinned to the un-zoomed HUD camera, so every
 *  absolute size is wrapped in px() the same way the menu scenes do it.
 * ========================================================================== */

import * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';
import { TEXT_RES, px } from '../ui';
import type { Hazard, Solid } from './FlowField';
import { MINIMAP_MARGIN, MINIMAP_MAX, WORLD_SIZE } from './tuning';

// Everything the stat panel needs, snapshotted per frame.
export type HudState = {
  score: number;
  elapsedMs: number;
  kills: number;
  hp: number;
  maxHp: number;
  baseMaxHp: number;
  shieldActive: boolean;
};

// Everything the minimap needs.
export type WorldView = {
  solids: readonly Solid[];
  fireSpots: readonly Hazard[];
  zombies: readonly { x: number; y: number }[];
  playerX: number;
  playerY: number;
};

export class Hud {
  private hudPanel!: GameObjects.Graphics;
  private scoreBig!: GameObjects.Text;
  private timeText!: GameObjects.Text;
  private killsText!: GameObjects.Text;
  private hpBar!: GameObjects.Graphics;
  private hpBarRect = { x: 0, y: 0, w: 0, h: 0 };
  private minimap!: GameObjects.Graphics;

  constructor(private readonly scene: Phaser.Scene) {
    this.build();
  }

  // The objects that belong to the HUD camera, for the camera ignore lists.
  objects(): GameObjects.GameObject[] {
    return [
      this.hudPanel,
      this.scoreBig,
      this.timeText,
      this.killsText,
      this.hpBar,
      this.minimap,
    ];
  }

  private build(): void {
    // The HUD renders on the un-zoomed HUD camera in physical px, so absolute design
    // sizes are wrapped in px() (like the menu scenes).
    const panelX = px(12);
    const panelY = px(12);
    const pw = px(186); // panel width
    const ph = px(108); // panel height
    const innerX = panelX + px(14);

    // Background panel groups all stats into one tidy, mobile-friendly block.
    this.hudPanel = this.scene.add.graphics().setScrollFactor(0).setDepth(95);
    this.hudPanel.fillStyle(0x0a0d12, 0.6);
    this.hudPanel.fillRoundedRect(panelX, panelY, pw, ph, px(10));
    this.hudPanel.lineStyle(px(2), 0x3a4250, 1);
    this.hudPanel.strokeRoundedRect(panelX, panelY, pw, ph, px(10));

    // Headline SCORE (the big number).
    this.scoreBig = this.scene.add
      .text(innerX, panelY + px(6), '0', {
        fontFamily: 'Titan One',
        fontSize: `${px(34)}px`,
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: px(4),
        resolution: TEXT_RES,
      })
      .setScrollFactor(0)
      .setDepth(100);

    // Time + kills on the row below (where the score used to be).
    const subStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: 'Titan One',
      fontSize: `${px(16)}px`,
      color: '#cbd5e1',
      stroke: '#000000',
      strokeThickness: px(3),
      resolution: TEXT_RES,
    };
    this.timeText = this.scene.add
      .text(innerX, panelY + px(52), '', subStyle)
      .setScrollFactor(0)
      .setDepth(100);
    this.killsText = this.scene.add
      .text(panelX + pw - px(14), panelY + px(52), '', { ...subStyle })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(100);

    // Red segmented health bar along the bottom of the panel.
    this.hpBarRect = {
      x: innerX,
      y: panelY + px(78),
      w: pw - px(28),
      h: px(14),
    };
    this.hpBar = this.scene.add.graphics().setScrollFactor(0).setDepth(100);

    this.minimap = this.scene.add.graphics().setScrollFactor(0).setDepth(90);
  }

  refresh(s: HudState): void {
    const score = s.score + Math.floor(s.elapsedMs / 1000);
    this.scoreBig.setText(`${score}`);
    this.timeText.setText(`Time  ${this.formatTime(s.elapsedMs)}`);
    this.killsText.setText(`Kills  ${s.kills}`);
    this.drawHpBar(s);
  }

  private formatTime(ms: number): string {
    const total = Math.floor(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  // Segmented health bar: one cell per HP, lit cells red, lost cells dark. Heart
  // pickups append cells (drawn gold) so bonus HP is obvious at a glance -- the
  // bar keeps its width and the segments just get narrower.
  private drawHpBar(s: HudState): void {
    const { x, y, w, h } = this.hpBarRect;
    const seg = w / s.maxHp;
    const bar = this.hpBar;
    bar.clear();

    for (let i = 0; i < s.maxHp; i++) {
      const lit = i < s.hp;
      const bonus = i >= s.baseMaxHp;
      if (lit) bar.fillStyle(bonus ? 0xfbbf24 : 0xef4444, 1);
      else bar.fillStyle(bonus ? 0x453313 : 0x40191c, 1);
      bar.fillRect(x + i * seg + px(1), y, seg - px(2), h);
    }
    // Cyan outline around the whole bar while a shield is up (the bubble on the
    // player is the primary tell; this is the peripheral one).
    if (s.shieldActive) {
      bar.lineStyle(px(3), 0x38bdf8, 0.95);
      bar.strokeRect(x, y, w, h);
    } else {
      bar.lineStyle(px(2), 0x000000, 0.5);
      bar.strokeRect(x, y, w, h);
    }
  }

  // Top-right minimap: scaled-down world showing crate layout, the player, and
  // zombies as red blips.
  drawMinimap(w: WorldView): void {
    // Responsive size: ~20% of screen width, capped so it stays small on mobile.
    const size = Phaser.Math.Clamp(
      this.scene.scale.width * 0.2,
      px(84),
      px(MINIMAP_MAX)
    );
    const ox = this.scene.scale.width - size - px(MINIMAP_MARGIN);
    const oy = px(MINIMAP_MARGIN);
    const s = size / WORLD_SIZE;
    const m = this.minimap;

    m.clear();

    // Panel background + border.
    m.fillStyle(0x0a0d12, 0.7);
    m.fillRect(ox, oy, size, size);
    m.lineStyle(px(2), 0x3a4250, 1);
    m.strokeRect(ox, oy, size, size);

    // Obstacles (drawn from their center using each one's half-size).
    m.fillStyle(0x8a6e4b, 1);
    for (const p of w.solids) {
      m.fillRect(
        ox + (p.x - p.half) * s,
        oy + (p.y - p.half) * s,
        p.half * 2 * s,
        p.half * 2 * s
      );
    }

    // Fire hazards as orange dots.
    m.fillStyle(0xff7a1a, 1);
    for (const f of w.fireSpots) {
      m.fillCircle(ox + f.x * s, oy + f.y * s, px(2.5));
    }

    // Zombies as red dots.
    m.fillStyle(0xff3b3b, 1);
    for (const z of w.zombies) {
      m.fillCircle(ox + z.x * s, oy + z.y * s, px(2));
    }

    // Player dot.
    m.fillStyle(0x4ade80, 1);
    m.fillCircle(ox + w.playerX * s, oy + w.playerY * s, px(3.5));
  }
}
