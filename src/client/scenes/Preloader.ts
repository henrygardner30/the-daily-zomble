import { Scene } from 'phaser';
import * as Phaser from 'phaser';
import { TEXT_RES, px } from '../ui';

// Zombie-apocalypse pixel-art tiles -- kept crisp with NEAREST filtering.
const FLOOR_VARIANTS = ['floor0', 'floor1', 'floor2', 'floor3'];
const PIXEL_TEXTURES = [
  ...FLOOR_VARIANTS,
  'barrel',
  'tree',
  'haybale',
  'scarecrow',
  'fence',
  'barn_red',
  'gas_pump',
  'group_of_trees',
  'tractor',
  'soda1',
  'soda2',
  'soda3',
  'road_block',
  'traffic_sign',
  'broken_traffic_sign',
  'wreck',
  'wreck2',
  'wreck3',
  'wreck4',
  'tombstone',
  'blood',
  'gas',
  'gas_can',
  'puddle1',
  'puddle2',
  'puddle3',
  'weapon',
  'weapon_shotgun',
  'weapon_rail_gun',
  'weapon_machine_gun',
  'corpse0',
  'corpse1',
  'corpse2',
  'corpse3',
  'corpse4',
  'corpse5',
  // Modular road pieces (composed into road_v/road_h strips in create()).
  'road_lcurb',
  'road_vdash',
  'road_rcurb',
  'road_tcurb',
  'road_hdash',
  'road_bcurb',
  'road_fill',
  'manhole',
];

export class Preloader extends Scene {
  constructor() {
    super('Preloader');
  }

  init() {
    // Dark, on-theme loading screen centered on the actual screen size (no blue
    // template flash, no off-center bar on mobile).
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor('#0b0d11');

    this.add
      .text(width / 2, height / 2 - px(34), 'THE DAILY ZOMBLE', {
        fontFamily: 'Titan One',
        fontSize: `${px(22)}px`,
        color: '#ff3b3b',
        align: 'center',
        resolution: TEXT_RES,
      })
      .setOrigin(0.5);

    const barW = Math.min(width * 0.6, px(320));
    const barX = width / 2 - barW / 2;
    const barY = height / 2 + px(12);
    this.add
      .rectangle(width / 2, barY, barW + px(6), px(20))
      .setStrokeStyle(px(2), 0x3a4250);
    const bar = this.add
      .rectangle(barX + px(2), barY, px(2), px(12), 0xff2b2b)
      .setOrigin(0, 0.5);

    this.load.on('progress', (progress: number) => {
      bar.width = px(2) + (barW - px(4)) * progress;
    });
  }

  preload() {
    //  Load the assets for the game
    this.load.setPath('../assets');

    this.load.image('logo', 'logo.png');

    // Zombie Apocalypse pixel tileset: floor + objects + blood + corpses.
    this.load.setPath('../assets/game');
    for (const k of [...PIXEL_TEXTURES]) {
      this.load.image(k, `${k}.png`);
    }

    // Walk-cycle frames (player, skinny + big zombie) + fire frames -- composed
    // into sheets in create().
    for (const k of [
      'p0',
      'p1',
      'p2',
      'p3',
      'z0',
      'z1',
      'z2',
      'z3',
      'bz0',
      'bz1',
      'bz2',
      'bz3',
      'f0',
      'f1',
      'f2',
    ]) {
      this.load.image(k, `${k}.png`);
    }

    // Sounds (AAC/m4a -- small + plays on iOS & Android webviews).
    this.load.setPath('../assets/sounds');
    // random zombie ambience
    this.load.audio('zombie_roar', 'zombie_roar.m4a');
    // random zombie ambience
    this.load.audio('weird_zombie', 'weird_zombie.m4a');
    // loops the whole run
    this.load.audio('ticking_clock', 'ticking_clock.m4a');
    // dim shot per bullet
    this.load.audio('gun', 'gun.m4a');
    // tutorial music
    this.load.audio('background', 'background.m4a');
    // player loses a life
    this.load.audio('hurt', 'hurt.mp3');
    // player dies
    this.load.audio('game_over', 'game_over.m4a');
    // bullet hits a zombie
    this.load.audio('hitmarker', 'hitmarker.mp3');
    // gas can explodes
    this.load.audio('explosion', 'explosion.m4a');
  }

  create() {
    // Keep the pixel-art tiles crisp when scaled up.
    for (const key of PIXEL_TEXTURES) {
      if (this.textures.exists(key)) {
        this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
    }

    // Compose a varied floor patch (random terrain tiles) that the game tiles
    // across the arena -- so the ground isn't one repeated tile.
    this.buildFloorPatch();
    this.buildRoadTiles();

    // Build uniform spritesheets from the trimmed frames + define the walk anims.
    this.buildSheet('player_walk', ['p0', 'p1', 'p2', 'p3']);
    this.buildSheet('zombie_walk', ['z0', 'z1', 'z2', 'z3']);
    this.anims.create({
      key: 'player_walk',
      frames: this.anims.generateFrameNumbers('player_walk', {
        start: 0,
        end: 3,
      }),
      frameRate: 9,
      repeat: -1,
    });
    this.anims.create({
      key: 'zombie_walk',
      frames: this.anims.generateFrameNumbers('zombie_walk', {
        start: 0,
        end: 3,
      }),
      frameRate: 6,
      repeat: -1,
    });

    this.buildSheet('big_zombie_walk', ['bz0', 'bz1', 'bz2', 'bz3']);
    this.anims.create({
      key: 'big_zombie_walk',
      frames: this.anims.generateFrameNumbers('big_zombie_walk', {
        start: 0,
        end: 3,
      }),
      frameRate: 4, // slower lumber
      repeat: -1,
    });

    // Looping fire (from the tileset's explosion frames; tinted orange in-game).
    // Slow base rate; each fire varies its own speed in createFire().
    this.buildSheet('fire_anim', ['f0', 'f1', 'f2']);
    this.anims.create({
      key: 'fire_anim',
      frames: this.anims.generateFrameNumbers('fire_anim', {
        start: 0,
        end: 2,
      }),
      frameRate: 5,
      repeat: -1,
    });

    // Move to the in-view Title gate (fetches today's challenge; PLAY routes to
    // the Tutorial on the first run, or the lobby if already played).
    this.scene.start('Title');
  }

  // Composes trimmed frames into a uniform spritesheet, each frame centered in a
  // 48px cell and pixel-upscaled (NEAREST). Avoids per-frame size jitter.
  private buildSheet(key: string, frameKeys: string[]): void {
    const CELL = 48; // 16px art upscaled 3x
    const sheet = this.textures.createCanvas(
      key,
      CELL * frameKeys.length,
      CELL
    );
    if (!sheet) return;
    const ctx = sheet.context;
    ctx.imageSmoothingEnabled = false;
    frameKeys.forEach((fk, i) => {
      const img = this.textures.get(fk).getSourceImage();
      if (
        !(img instanceof HTMLImageElement || img instanceof HTMLCanvasElement)
      )
        return;
      const dw = img.width * 3;
      const dh = img.height * 3;
      ctx.drawImage(img, i * CELL + (CELL - dw) / 2, (CELL - dh) / 2, dw, dh);
      sheet.add(i, 0, i * CELL, 0, CELL, CELL);
    });
    sheet.refresh();
    this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  // Composes the modular-road pieces into two strip textures:
  //   road_v = [left curb | centre dash | right curb]  (48x16, tiled vertically)
  //   road_h = [top curb / centre dash / bottom curb]  (16x48, tiled horizontally)
  // so the game can lay full 3-tile-wide roads with proper curbs + lane markings.
  private buildRoadTiles(): void {
    const T = 16;
    const compose = (key: string, parts: string[], vertical: boolean): void => {
      const w = vertical ? T : T * parts.length;
      const h = vertical ? T * parts.length : T;
      const tex = this.textures.createCanvas(key, w, h);
      if (!tex) return;
      const ctx = tex.context;
      ctx.imageSmoothingEnabled = false;
      parts.forEach((p, i) => {
        const img = this.textures.get(p).getSourceImage();
        if (
          img instanceof HTMLImageElement ||
          img instanceof HTMLCanvasElement
        ) {
          ctx.drawImage(img, vertical ? 0 : i * T, vertical ? i * T : 0);
        }
      });
      tex.refresh();
      this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    };
    // road_v repeats DOWN the world, so its 3 pieces sit side-by-side (a row).
    compose('road_v', ['road_lcurb', 'road_vdash', 'road_rcurb'], false);
    // road_h repeats ACROSS the world, so its 3 pieces stack (a column).
    compose('road_h', ['road_tcurb', 'road_hdash', 'road_bcurb'], true);
  }

  // Composes an 8x8 patch of random terrain tiles. The game tiles this across the
  // arena, so the floor looks varied instead of one repeated tile.
  private buildFloorPatch(): void {
    const TILE = 16;
    const N = 8;
    const tex = this.textures.createCanvas('floorpatch', TILE * N, TILE * N);
    if (!tex) return;
    const ctx = tex.context;
    ctx.imageSmoothingEnabled = false;
    for (let ry = 0; ry < N; ry++) {
      for (let rx = 0; rx < N; rx++) {
        const key =
          FLOOR_VARIANTS[Math.floor(Math.random() * FLOOR_VARIANTS.length)] ??
          'floor0';
        const img = this.textures.get(key).getSourceImage();
        if (
          img instanceof HTMLImageElement ||
          img instanceof HTMLCanvasElement
        ) {
          ctx.drawImage(img, rx * TILE, ry * TILE);
        }
      }
    }
    tex.refresh();
    this.textures
      .get('floorpatch')
      .setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
}
