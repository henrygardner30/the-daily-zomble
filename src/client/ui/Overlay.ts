/* ============================================================================
 *  MODAL OVERLAY
 *  Bookkeeping for a popup: everything it creates is tracked so a single
 *  destroy() tears the whole thing down (objects AND any looping tweens, which
 *  would otherwise keep running against destroyed targets).
 * ========================================================================== */

import type * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';

export class Overlay {
  private objs: GameObjects.GameObject[] = [];
  private anims: Phaser.Tweens.Tween[] = [];

  // True once anything has been added -- callers use this to avoid opening twice.
  get isOpen(): boolean {
    return this.objs.length > 0;
  }

  // Register a GameObject for teardown; returns it for chaining.
  track<T extends GameObjects.GameObject>(o: T): T {
    this.objs.push(o);
    return o;
  }

  // Register a tween for teardown; returns it for chaining. Looping tweens MUST
  // go through here -- a `repeat: -1` tween outlives its target otherwise.
  trackTween(t: Phaser.Tweens.Tween): Phaser.Tweens.Tween {
    this.anims.push(t);
    return t;
  }

  destroy(): void {
    for (const t of this.anims) t.stop();
    this.anims = [];
    for (const o of this.objs) o.destroy();
    this.objs = [];
  }
}
