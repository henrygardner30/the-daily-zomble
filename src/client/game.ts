import { Boot } from './scenes/Boot';
import { Credits } from './scenes/Credits';
import { GameOver } from './scenes/GameOver';
import { Game as MainGame } from './scenes/Game';
import { Title } from './scenes/Title';
import { Tutorial } from './scenes/Tutorial';
import { PracticeSetup } from './scenes/PracticeSetup';
import * as Phaser from 'phaser';
import { AUTO, Game } from 'phaser';
import { Preloader } from './scenes/Preloader';
import { DPR } from './ui';

//  Find out more information about the Game Config at:
//  https://docs.phaser.io/api-documentation/typedef/types-core#gameconfig
const config: Phaser.Types.Core.GameConfig = {
  type: AUTO,
  parent: 'game-container',
  backgroundColor: '#14181f',
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scale: {
    // We size the game ourselves (see syncSize). The game's coordinate space is the
    // PHYSICAL pixel size of the web-view (CSS px × DPR), so the WebGL framebuffer
    // matches the device and text/sprites render sharp on HiDPI phones. `zoom`
    // (1/DPR) shrinks the canvas back down via CSS so it still *displays* at the
    // web-view's CSS size. RESIZE mode would force the backing store to CSS px and
    // leave HiDPI screens upscaling a low-res frame (blurry text) — hence NONE.
    mode: Phaser.Scale.NONE,
    zoom: 1 / DPR,
    width: 1024,
    height: 768,
  },
  scene: [
    Boot,
    Preloader,
    Title,
    Tutorial,
    MainGame,
    GameOver,
    Credits,
    PracticeSetup,
  ],
};

const StartGame = (parent: string) => {
  const game = new Game({ ...config, parent });

  // Drive the game size from the web-view's CSS size, rendered at physical pixels.
  // Backing store = cssW×DPR (sharp); CSS display size = cssW (via zoom = 1/DPR).
  const syncSize = (): void => {
    const el = document.getElementById(parent);
    const cssW = el?.clientWidth || window.innerWidth;
    const cssH = el?.clientHeight || window.innerHeight;
    game.scale.resize(Math.round(cssW * DPR), Math.round(cssH * DPR));
  };

  syncSize();
  window.addEventListener('resize', syncSize);
  window.addEventListener('orientationchange', syncSize);
  // The web-view can settle/resize after first paint without a window 'resize'.
  if (typeof ResizeObserver !== 'undefined') {
    const el = document.getElementById(parent);
    if (el) new ResizeObserver(syncSize).observe(el);
  }

  return game;
};

document.addEventListener('DOMContentLoaded', () => {
  StartGame('game-container');
});
