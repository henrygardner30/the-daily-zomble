// Step — BE TODAY'S #1: the leaderboard moment, then the modifier the winner gets
// to set for everyone tomorrow.

import * as Phaser from 'phaser';
import { WEAPONS } from '../../modifiers';
import type { WeaponId, WeatherId } from '../../modifiers';
import { RS, TEXT_RES, px } from '../../ui';
import { easeOutCubic } from '../ease';
import type { Diorama, TickFn } from '../Diorama';

export function build(dio: Diorama): TickFn | null {
  const overlay = dio.scene.add
    .rectangle(dio.stageX, dio.stageY, dio.stageW, dio.stageH, 0x05070a, 0.62)
    .setOrigin(0, 0);
  dio.stage.add(overlay);

  const cx = dio.cx();
  const rowSize = Phaser.Math.Clamp(dio.stageW * 0.045, px(14), px(20));
  const headerSize = Phaser.Math.Clamp(dio.stageW * 0.038, px(12), px(17));

  const header = dio.scene.add
    .text(cx, dio.stageY + dio.stageH * 0.12, 'TODAY’S LEADERBOARD', {
      fontFamily: 'Titan One',
      fontSize: `${headerSize}px`,
      color: '#8b93a0',
      resolution: TEXT_RES,
    })
    .setOrigin(0.5);
  dio.stage.add(header);

  const slotY = (i: number): number =>
    dio.stageY + dio.stageH * (0.3 + i * 0.16);
  const board = [
    { name: 'u/acebot', score: 612, you: false, from: 0, to: 1 },
    { name: 'u/grimm', score: 548, you: false, from: 1, to: 2 },
    // climbs to #1
    { name: 'YOU', score: 631, you: true, from: 2, to: 0 },
  ];
  const rows = board.map((b) => {
    const y = slotY(b.from);
    const hl = dio.scene.add
      .rectangle(
        cx,
        y,
        dio.stageW * 0.8,
        dio.stageH * 0.12,
        0xffd24a,
        b.you ? 0.16 : 0
      )
      .setStrokeStyle(px(2), 0xffd24a, b.you ? 0.9 : 0);
    const name = dio.scene.add
      .text(dio.stageX + dio.stageW * 0.13, y, b.name, {
        fontFamily: 'Titan One',
        fontSize: `${rowSize}px`,
        color: b.you ? '#ffd24a' : '#e8eaed',
        resolution: TEXT_RES,
      })
      .setOrigin(0, 0.5);
    const score = dio.scene.add
      .text(dio.stageX + dio.stageW * 0.87, y, `${b.score}`, {
        fontFamily: 'Titan One',
        fontSize: `${rowSize}px`,
        color: b.you ? '#ffd24a' : '#aab2bd',
        resolution: TEXT_RES,
      })
      .setOrigin(1, 0.5);
    dio.stage.add([hl, name, score]);
    return { b, hl, name, score };
  });

  const cy = dio.cy();

  // Demo scale: the SAME proportions as the real game, just smaller to fit the
  // mini-stage. Weapon hold, bullet spray and weather all mirror Game.ts.
  const K = 0.9;
  const W_SCALE = 3 * K * RS;
  const W_SIDE = px(14 * K);
  const W_FWD = px(6 * K);
  const PACE_AMP = dio.stageW * 0.12;
  const PACE_MS = 760;
  const WTEX: Record<string, string> = {
    pistol: 'weapon',
    railgun: 'weapon_rail_gun',
    shotgun: 'weapon_shotgun',
    machinegun: 'weapon_machine_gun',
  };

  // Fog vignette texture (the exact radial gradient the game uses), once.
  if (!dio.scene.textures.exists('vignette')) {
    const cv = dio.scene.textures.createCanvas('vignette', 256, 256);
    if (cv) {
      const grd = cv.context.createRadialGradient(128, 128, 12, 128, 128, 132);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(0.16, 'rgba(0,0,0,0)');
      grd.addColorStop(0.42, 'rgba(0,0,0,0.85)');
      grd.addColorStop(1, 'rgba(0,0,0,1)');
      cv.context.fillStyle = grd;
      cv.context.fillRect(0, 0, 256, 256);
      cv.refresh();
    }
  }

  // Arena pieces (revealed after the climb; no zombies).
  const hero = dio
    .makeHero(cx, cy)
    .setScale(K * RS)
    .setAlpha(0);
  const weapon = dio.scene.add
    .image(cx, cy, 'weapon')
    .setScale(W_SCALE)
    .setAlpha(0);
  dio.stage.add(weapon);
  const fog = dio.scene.add.image(cx, cy, 'vignette').setAlpha(0);
  fog.setDisplaySize(dio.stageW * 1.02, dio.stageH * 1.02);
  dio.stage.add(fog);
  const rain = Array.from({ length: 26 }, () => {
    const d = dio.scene.add
      .rectangle(0, 0, px(2 * K + 1), px(11 * K), 0x9bd2ff, 1)
      .setOrigin(0.5, 0)
      .setAlpha(0);
    dio.stage.add(d);
    return {
      d,
      x: dio.stageX + Math.random() * dio.stageW,
      y: dio.stageY + Math.random() * dio.stageH,
      sp: px(380 + Math.random() * 170),
    };
  });
  const hpG = dio.scene.add.graphics().setAlpha(0);
  dio.stage.add(hpG);

  // Slideshow text: persistent prefix + popping category word + value chip.
  const prefix = dio.scene.add
    .text(cx, dio.stageY + dio.stageH * 0.1, 'YOU CAN CHANGE THE', {
      fontFamily: 'Titan One',
      fontSize: `${Phaser.Math.Clamp(dio.stageW * 0.03, px(10), px(14))}px`,
      color: '#8b93a0',
      resolution: TEXT_RES,
    })
    .setOrigin(0.5)
    .setAlpha(0);
  const bigWord = dio.scene.add
    .text(cx, dio.stageY + dio.stageH * 0.205, '', {
      fontFamily: 'Titan One',
      fontSize: `${Phaser.Math.Clamp(dio.stageW * 0.07, px(22), px(40))}px`,
      color: '#ffd24a',
      resolution: TEXT_RES,
    })
    .setOrigin(0.5)
    .setAlpha(0);
  const chip = dio.scene.add
    .text(cx, dio.stageY + dio.stageH * 0.88, '', {
      fontFamily: 'Titan One',
      fontSize: `${Phaser.Math.Clamp(dio.stageW * 0.042, px(13), px(19))}px`,
      color: '#160c00',
      backgroundColor: '#ffd24a',
      resolution: TEXT_RES,
    })
    .setOrigin(0.5)
    .setPadding(px(9), px(5), px(9), px(5))
    .setAlpha(0);
  dio.stage.add([prefix, bigWord, chip]);

  const CAT_COLOR: Record<string, string> = {
    WEATHER: '#6cc8ff',
    WEAPON: '#ff6b6b',
    'FIRE DIRECTION': '#ffb347',
    HEALTH: '#6ee7a0',
  };

  // helpers (all mirror Game.ts)
  const positionWeapon = (id: WeaponId, aim: number): void => {
    const ca = Math.cos(aim);
    const sa = Math.sin(aim);
    // switches hands so the gun points outward
    const side = ca >= 0 ? 1 : -1;
    const fwd = W_FWD + (id === 'pistol' ? 0 : weapon.displayWidth * 0.28);
    weapon
      .setPosition(hero.x + W_SIDE * side + ca * fwd, hero.y + sa * fwd)
      .setRotation(aim)
      .setFlipY(ca < 0);
  };
  const clearBullets = (): void => {
    for (const b of dio.bullets) b.obj.destroy();
    dio.bullets = [];
  };
  const fireDemo = (id: WeaponId, baseDir: number): void => {
    const w = WEAPONS[id];
    const barrel = weapon.displayWidth / 2;
    const mx = weapon.x + Math.cos(baseDir) * barrel;
    const my = weapon.y + Math.sin(baseDir) * barrel;
    for (let i = 0; i < w.pellets; i++) {
      const jitter = Phaser.Math.DegToRad(
        Phaser.Math.FloatBetween(-w.spreadDeg / 2, w.spreadDeg / 2)
      );
      const dir = baseDir + jitter;
      const obj = dio.scene.add.circle(mx, my, px(3), 0xfde047).setDepth(3);
      dio.stage.add(obj);
      dio.bullets.push({
        obj,
        vx: Math.cos(dir) * px(w.bulletSpeed * 0.5),
        vy: Math.sin(dir) * px(w.bulletSpeed * 0.5),
      });
    }
    const fd = barrel + px(5 * K);
    const fl = dio.scene.add
      .circle(
        weapon.x + Math.cos(baseDir) * fd,
        weapon.y + Math.sin(baseDir) * fd,
        px(6 * K),
        0xffffff
      )
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(4);
    dio.stage.add(fl);
    dio.scene.tweens.add({
      targets: fl,
      scale: 2,
      alpha: 0,
      duration: 90,
      onComplete: () => fl.destroy(),
    });
  };
  const HP_MAX = 5;
  const drawHp = (hp: number): void => {
    const w = dio.stageW * 0.46;
    const h = dio.stageH * 0.08;
    const x = cx - w / 2;
    const y = dio.stageY + dio.stageH * 0.62;
    const seg = w / HP_MAX;
    hpG.clear();
    for (let i = 0; i < HP_MAX; i++) {
      hpG.fillStyle(i < hp ? 0xef4444 : 0x40191c, 1);
      hpG.fillRect(x + i * seg + px(1), y, seg - px(2), h);
    }
    hpG.lineStyle(px(2), 0x000000, 0.5).strokeRect(x, y, w, h);
  };

  // `aim` is an ABSOLUTE screen angle for the fire-direction slides (so UP shoots
  // up, LEFT shoots left, etc. -- relative-to-movement would be confusing here);
  // it's unused for the others (they fire along the player's facing).
  const UP = -Math.PI / 2;
  const DOWN = Math.PI / 2;
  const LEFT = Math.PI;
  const RIGHT = 0;
  type Slide = {
    cat: string;
    opt: string;
    dur: number;
    mode: 'weather' | 'weapon' | 'firedir' | 'health';
    weather: WeatherId;
    weapon: WeaponId;
    fire: boolean;
    aim: number;
  };
  const SHOW: Slide[] = [
    {
      cat: 'WEATHER',
      opt: 'CLEAR',
      dur: 1000,
      mode: 'weather',
      weather: 'clear',
      weapon: 'pistol',
      fire: false,
      aim: 0,
    },
    {
      cat: 'WEATHER',
      opt: 'FOG',
      dur: 1000,
      mode: 'weather',
      weather: 'fog',
      weapon: 'pistol',
      fire: false,
      aim: 0,
    },
    {
      cat: 'WEATHER',
      opt: 'RAIN',
      dur: 1000,
      mode: 'weather',
      weather: 'rain',
      weapon: 'pistol',
      fire: false,
      aim: 0,
    },
    {
      cat: 'WEAPON',
      opt: 'PISTOL',
      dur: 950,
      mode: 'weapon',
      weather: 'clear',
      weapon: 'pistol',
      fire: true,
      aim: 0,
    },
    {
      cat: 'WEAPON',
      opt: 'RAILGUN',
      dur: 950,
      mode: 'weapon',
      weather: 'clear',
      weapon: 'railgun',
      fire: true,
      aim: 0,
    },
    {
      cat: 'WEAPON',
      opt: 'SHOTGUN',
      dur: 950,
      mode: 'weapon',
      weather: 'clear',
      weapon: 'shotgun',
      fire: true,
      aim: 0,
    },
    {
      cat: 'WEAPON',
      opt: 'MACHINE GUN',
      dur: 1000,
      mode: 'weapon',
      weather: 'clear',
      weapon: 'machinegun',
      fire: true,
      aim: 0,
    },
    {
      cat: 'FIRE DIRECTION',
      opt: 'UP',
      dur: 800,
      mode: 'firedir',
      weather: 'clear',
      weapon: 'pistol',
      fire: true,
      aim: UP,
    },
    {
      cat: 'FIRE DIRECTION',
      opt: 'DOWN',
      dur: 800,
      mode: 'firedir',
      weather: 'clear',
      weapon: 'pistol',
      fire: true,
      aim: DOWN,
    },
    {
      cat: 'FIRE DIRECTION',
      opt: 'LEFT',
      dur: 800,
      mode: 'firedir',
      weather: 'clear',
      weapon: 'pistol',
      fire: true,
      aim: LEFT,
    },
    {
      cat: 'FIRE DIRECTION',
      opt: 'RIGHT',
      dur: 800,
      mode: 'firedir',
      weather: 'clear',
      weapon: 'pistol',
      fire: true,
      aim: RIGHT,
    },
    {
      cat: 'HEALTH',
      opt: '1 HP',
      dur: 1600,
      mode: 'health',
      weather: 'clear',
      weapon: 'pistol',
      fire: false,
      aim: 0,
    },
  ];
  const SHOW_TOTAL = SHOW.reduce((a, s) => a + s.dur, 0);

  // Timeline: climb -> board fades / arena reveals -> looping slideshow.
  const LEAD = 250;
  const CLIMB_MS = 1300;
  const BOARD_HOLD = 360;
  const FADE = 320;
  const climbStart = LEAD;
  const fadeStart = climbStart + CLIMB_MS + BOARD_HOLD;
  const showStart = fadeStart + FADE + 200;

  let t = 0;
  let slideIdx = -1;
  let lastCat = '';
  let fireAccum = 0;
  let fogA = 0;
  let rainA = 0;

  return (dt) => {
    t += dt;

    // Phase A: YOU climb to #1.
    const cp = Phaser.Math.Clamp((t - climbStart) / CLIMB_MS, 0, 1);
    const e = easeOutCubic(cp);
    for (const r of rows) {
      const y = Phaser.Math.Linear(slotY(r.b.from), slotY(r.b.to), e);
      r.hl.setY(y);
      r.name.setY(y);
      r.score.setY(y);
    }

    // Phase B: the board fades out as the arena fades in.
    const reveal = Phaser.Math.Clamp((t - fadeStart) / FADE, 0, 1);
    const boardA = 1 - reveal;
    header.setAlpha(boardA);
    for (const r of rows) {
      r.hl.setAlpha(boardA);
      r.name.setAlpha(boardA);
      r.score.setAlpha(boardA);
    }
    overlay.setFillStyle(0x05070a, Phaser.Math.Linear(0.62, 0.2, reveal));
    hero.setAlpha(reveal);
    weapon.setAlpha(reveal);

    // The player paces back and forth the whole time (facing = travel dir).
    const ph = dio.demoTime / PACE_MS;
    const facing = Math.cos(ph) >= 0 ? 0 : Math.PI;
    hero
      .setPosition(cx + Math.sin(ph) * PACE_AMP, cy)
      .setFlipX(facing === Math.PI);

    // Intro: pistol along the travel direction, nothing else yet.
    if (t < showStart) {
      positionWeapon('pistol', facing);
      return;
    }

    // Slideshow (loops): pick the current slide.
    const m = (t - showStart) % SHOW_TOTAL;
    let idx = 0;
    let acc = 0;
    for (let i = 0; i < SHOW.length; i++) {
      const d = SHOW[i]?.dur ?? 0;
      if (m < acc + d) {
        idx = i;
        break;
      }
      acc += d;
    }
    const slide = SHOW[idx] ?? SHOW[0]!;
    const localT = m - acc;

    // On entering a slide: swap weapon, reset, pop the labels.
    if (idx !== slideIdx) {
      slideIdx = idx;
      fireAccum = 0;
      clearBullets();
      weapon.setTexture(WTEX[slide.weapon] ?? 'weapon');
      chip.setText(slide.opt).setAlpha(1);
      dio.scene.tweens.add({
        targets: chip,
        scale: { from: 0.55, to: 1 },
        duration: 200,
        ease: 'Back.easeOut',
      });
      if (slide.cat !== lastCat) {
        lastCat = slide.cat;
        bigWord.setText(slide.cat).setColor(CAT_COLOR[slide.cat] ?? '#ffd24a');
        dio.scene.tweens.add({
          targets: bigWord,
          scale: { from: 1.45, to: 1 },
          alpha: { from: 0, to: 1 },
          duration: 300,
          ease: 'Back.easeOut',
        });
      }
    }
    prefix.setAlpha(Phaser.Math.Clamp((t - showStart) / 250, 0, 1));

    // Weather, exactly like the game: fog vignette / falling rain / clear.
    const wantFog = slide.weather === 'fog' ? 0.9 : 0;
    const wantRain = slide.weather === 'rain' ? 0.5 : 0;
    const k = Math.min(1, dt / 150);
    fogA += (wantFog - fogA) * k;
    rainA += (wantRain - rainA) * k;
    fog.setAlpha(fogA).setPosition(cx, cy);
    for (const o of rain) {
      if (rainA > 0.02) {
        o.y += (o.sp * dt) / 1000;
        o.x -= (o.sp * 0.12 * dt) / 1000;
        if (o.y > dio.stageY + dio.stageH) {
          o.y = dio.stageY - px(12);
          o.x = dio.stageX + Math.random() * dio.stageW;
        }
      }
      o.d.setPosition(o.x, o.y).setAlpha(rainA);
    }

    // Fire-direction slides aim at an ABSOLUTE screen direction (up/down/left/
    // right); every other slide fires along the player's travel direction.
    const aim = slide.mode === 'firedir' ? slide.aim : facing;
    positionWeapon(slide.weapon, aim);

    // Health: the segmented HP bar fills 1 -> 5, quicker than the rest.
    if (slide.mode === 'health') {
      const p = Phaser.Math.Clamp(localT / (slide.dur * 0.7), 0, 1);
      const hp = Phaser.Math.Clamp(1 + Math.floor(p * 5), 1, HP_MAX);
      drawHp(hp);
      hpG.setAlpha(1);
      chip.setText(`${hp} HP`);
    } else {
      hpG.setAlpha(0);
    }

    // Fire the weapon's real spray pattern (pellets / spread / fire rate).
    if (slide.fire) {
      fireAccum += dt;
      if (fireAccum >= WEAPONS[slide.weapon].fireRateMs) {
        fireAccum = 0;
        fireDemo(slide.weapon, aim);
      }
    }
    dio.advanceBullets(dt);
  };
}
