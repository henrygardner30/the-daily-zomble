/* ============================================================================
 *  RUN AUDIO
 *  A ticking clock under the whole run, plus overlapping zombie growls that get
 *  denser as the run goes on -- so the horde sounds like it's growing.
 * ========================================================================== */

import * as Phaser from 'phaser';
import { GROWL_KEYS, MAX_GROWLS } from './tuning';

export class GameAudio {
  // Overlapping growls, capped at MAX_GROWLS.
  private activeGrowls: Phaser.Sound.BaseSound[] = [];
  private growlAccum = 0;
  private nextGrowlMs = 0;
  // Ticking clock, loops the whole run.
  private clockLoop?: Phaser.Sound.BaseSound | undefined;

  constructor(private readonly scene: Phaser.Scene) {}

  start(): void {
    this.activeGrowls = [];
    this.growlAccum = 0;
    this.nextGrowlMs = Phaser.Math.Between(700, 1800);

    // Ticking clock loops for the whole run (subtle tension); stopped on death.
    this.clockLoop = this.scene.sound.add('ticking_clock', {
      volume: 0.22,
      loop: true,
    });
    this.clockLoop.play();

    // Tear everything down when leaving the scene so it doesn't bleed into
    // GameOver or pile up across restarts.
    this.scene.events.once('shutdown', () => this.stopAll(true));
    this.scene.events.once('destroy', () => this.stopAll(true));
  }

  // Each frame while alive: fire off overlapping growls (denser over time), only
  // while zombies are actually on the map.
  update(delta: number, elapsedMs: number, zombieCount: number): void {
    if (zombieCount === 0) {
      // no zombies out -> cut the growls (clock keeps ticking)
      this.stopGrowls();
      return;
    }
    this.growlAccum += delta;
    if (this.growlAccum < this.nextGrowlMs) return;
    this.growlAccum = 0;
    // Gap between growls tightens as the run goes on, so they start to overlap
    // -> it sounds like a growing horde.
    const elapsedSec = elapsedMs / 1000;
    const hi = Phaser.Math.Clamp(2800 - elapsedSec * 40, 700, 2800);
    const lo = Math.max(300, hi * 0.45);
    this.nextGrowlMs = Phaser.Math.Between(lo, hi);
    this.playGrowl(zombieCount);
  }

  // A fresh instance per call so multiple overlap; capped at MAX_GROWLS and never
  // more than the zombies actually present.
  private playGrowl(zombieCount: number): void {
    this.activeGrowls = this.activeGrowls.filter((s) => s.isPlaying);
    const cap = Math.min(MAX_GROWLS, zombieCount);
    if (this.activeGrowls.length >= cap) return;
    const key =
      GROWL_KEYS[Math.floor(Math.random() * GROWL_KEYS.length)] ??
      'zombie_roar';
    const snd = this.scene.sound.add(key, {
      volume: key === 'weird_zombie' ? 0.2 : 0.35,
    });
    this.activeGrowls.push(snd);
    snd.once('complete', () => {
      this.activeGrowls = this.activeGrowls.filter((s) => s !== snd);
      snd.destroy();
    });
    snd.play();
  }

  stopGrowls(): void {
    for (const s of this.activeGrowls) {
      if (s.isPlaying) s.stop();
      s.destroy();
    }
    this.activeGrowls = [];
    this.growlAccum = 0;
  }

  // Growls + clock (used on death and scene exit).
  stopAll(destroy = false): void {
    this.stopGrowls();
    if (this.clockLoop?.isPlaying) this.clockLoop.stop();
    if (destroy) {
      this.clockLoop?.destroy();
      this.clockLoop = undefined;
    }
  }
}
