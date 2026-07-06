import { Scene } from 'phaser';

export class Boot extends Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    //  The Boot Scene is typically used to load in any assets for the Preloader, such as a game logo or background.
    //  The smaller the file size of the assets, the better, as the Boot Scene itself has no preloader.

    this.load.image('background', '../assets/bg.png');
  }

  create() {
    // Load the bundled display font BEFORE any scene draws text, so Phaser measures
    // glyphs with the right metrics (text created before the font loads is sized and
    // positioned with a fallback and never corrects itself). A timeout makes sure a
    // slow or failed font load can never block the game from starting.
    const start = (): void => {
      this.scene.start('Preloader');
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
