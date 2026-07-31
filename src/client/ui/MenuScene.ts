/* ============================================================================
 *  MENU SCENE BASE
 *  Shared chrome for the non-gameplay screens: the page background, the
 *  text helper, and the resize -> layout() wiring.
 * ========================================================================== */

import { Scene } from 'phaser';
import type * as Phaser from 'phaser';
import type { GameObjects } from 'phaser';
import { makeText } from './text';
import { PAGE_BG } from './theme';

export abstract class MenuScene extends Scene {
  // Re-run whenever the viewport changes. Implementations own `cameras.resize`.
  protected abstract layout(width: number, height: number): void;

  // Paint the page background. Call first in create().
  protected initPage(): void {
    this.cameras.main.setBackgroundColor(PAGE_BG);
  }

  // Run the first layout pass and keep it in sync with the viewport.
  //
  // The ScaleManager is GAME-global and outlives every scene, so the listener
  // MUST come off at shutdown. Each scene used to register an un-removed arrow
  // closure here -- after a scene swap those stale listeners kept firing
  // layout() against destroyed GameObjects on the next resize.
  protected wireLayout(): void {
    this.relayout();
    this.scale.on('resize', this.onViewportResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onViewportResize, this);
    });
  }

  // Re-run layout at the current size (after content changes width, etc.).
  protected relayout(): void {
    this.layout(this.scale.width, this.scale.height);
  }

  private onViewportResize(size: Phaser.Structs.Size): void {
    this.layout(size.width, size.height);
  }

  // Centred display-font label. See ui/text.ts.
  protected text(
    str: string,
    size: number,
    color: string,
    family?: string
  ): GameObjects.Text {
    return makeText(this, str, size, color, family);
  }
}
