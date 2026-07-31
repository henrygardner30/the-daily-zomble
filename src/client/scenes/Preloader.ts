import { Scene } from 'phaser';
import * as Phaser from 'phaser';
import {
  ASSETS_READY,
  buildFloorPatch,
  buildRoadTiles,
  buildSheet,
} from '../assets';

// Zombie-apocalypse pixel-art tiles -- kept crisp with NEAREST filtering.
// The floor tiles and bz0-3 are NOT here: Boot already loaded and composed those
// for the title screen (see assets.ts TITLE_TEXTURES).
const PIXEL_TEXTURES = [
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
    // No loading screen. Boot launches this scene BEHIND the Title screen, so the
    // player is looking at the big zombie the whole time this runs. Rendering is
    // switched off entirely -- there is nothing here to draw.
    this.scene.setVisible(false);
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

    // Walk-cycle frames (player + skinny zombie) and fire frames -- composed into
    // sheets in create(). The big zombie's frames came with Boot.
    for (const k of [
      'p0',
      'p1',
      'p2',
      'p3',
      'z0',
      'z1',
      'z2',
      'z3',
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

    // The floor patch is already built (Boot needs it for the title backdrop);
    // this call no-ops on the existing texture and is kept only so the game still
    // works if the title art is ever built somewhere else.
    buildFloorPatch(this);
    buildRoadTiles(this);

    // Build uniform spritesheets from the trimmed frames + define the walk anims.
    // 'big_zombie_walk' is absent here -- Boot composed it for the hero zombie.
    buildSheet(this, 'player_walk', ['p0', 'p1', 'p2', 'p3']);
    buildSheet(this, 'zombie_walk', ['z0', 'z1', 'z2', 'z3']);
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

    // Looping fire (from the tileset's explosion frames; tinted orange in-game).
    // Slow base rate; each fire varies its own speed in createFire().
    buildSheet(this, 'fire_anim', ['f0', 'f1', 'f2']);
    this.anims.create({
      key: 'fire_anim',
      frames: this.anims.generateFrameNumbers('fire_anim', {
        start: 0,
        end: 2,
      }),
      frameRate: 5,
      repeat: -1,
    });

    // Title is already on screen. Signal it so its PLAY button goes live, then
    // shut this scene down -- its only job was the bulk load.
    this.registry.set('assetsReady', true);
    this.game.events.emit(ASSETS_READY);
    this.scene.stop();
  }
}
