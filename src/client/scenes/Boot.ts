import { Scene } from 'phaser';
import { TITLE_TEXTURES, buildTitleArt } from '../assets';

export class Boot extends Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    // Boot has no loading UI of its own, so it may only load what the Title screen
    // needs to draw its first frame: eight 16px tiles (dirt + hero zombie). The
    // ~500KB of game art and audio loads later, in a Preloader that runs behind
    // the visible title screen.
    //
    // (This used to load bg.png -- 300KB -- as texture 'background', which nothing
    // ever drew. The only 'background' in use is the Tutorial's music, a separate
    // key in the audio cache. Dropping it is most of why Boot is now instant.)
    this.load.setPath('../assets/game');
    for (const k of TITLE_TEXTURES) this.load.image(k, `${k}.png`);
  }

  create() {
    // Load the bundled display font BEFORE any scene draws text, so Phaser measures
    // glyphs with the right metrics (text created before the font loads is sized and
    // positioned with a fallback and never corrects itself). A timeout makes sure a
    // slow or failed font load can never block the game from starting.
    const start = (): void => {
      buildTitleArt(this);
      // Preloader pulls the rest in the background with no UI; Title is up front
      // and gates its PLAY button until Preloader signals ASSETS_READY.
      this.scene.launch('Preloader');
      this.scene.start('Title');
    };
    if (typeof FontFace === 'undefined' || typeof document === 'undefined') {
      start();
      return;
    }
    let started = false;
    const go = (): void => {
      if (started) return;
      started = true;
      start();
    };
    // Titan One is the game's single display font (used for all text).
    const fonts: [string, string][] = [
      ['Titan One', '../assets/fonts/TitanOne-Regular.ttf'],
    ];
    void Promise.all(
      fonts.map(([family, url]) =>
        new FontFace(family, `url(${url})`)
          .load()
          .then((loaded) => {
            document.fonts.add(loaded);
          })
          .catch(() => {
            // fall back to the system font
          })
      )
    ).finally(go);
    setTimeout(go, 2500);
  }
}
