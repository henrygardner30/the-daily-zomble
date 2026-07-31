// Step — TODAY'S CHALLENGE: the four modifier cards for the current day.

import * as Phaser from 'phaser';
import {
  WEAPONS,
  WEATHER_NAMES,
  FIRE_DIRS,
  HEALTH_NAMES,
  WEAPON_IDS,
  WEATHER_IDS,
  FIRE_DIR_IDS,
  HEALTH_IDS,
  DEFAULT_CONFIG,
} from '../../modifiers';
import type { DailyResponse, PickSlot } from '../../../shared/api';
import { TEXT_RES, px } from '../../ui';
import { easeOutCubic } from '../ease';
import type { Diorama, TickFn } from '../Diorama';

export function build(dio: Diorama): TickFn | null {
  type Section = {
    label: string;
    options: string[];
    final: string;
    color: string;
    user: string;
  };
  // Pull today's REAL challenge (fetched on the Title scene, stashed in the
  // registry). Each slot's value comes from the server config; the username is
  // the winner who chose it (pickedBy). Slots no winner claimed were seeded
  // randomly, so we credit them to RANDOM rather than a fake user.
  const daily = dio.scene.registry.get('daily') as DailyResponse | undefined;
  const config = daily?.config ?? DEFAULT_CONFIG;
  const pickedBy = daily?.pickedBy ?? {};
  const credit = (slot: PickSlot): string => {
    const name = pickedBy[slot];
    if (!name) return 'RANDOM';
    // Reddit names run up to 20 chars. Show as much as we can (the credit is on
    // its own centred line, so it has the full row width) and only trim the very
    // longest so the "…" is rare -- the wordWrap cap below is the hard backstop
    // that keeps anything from bleeding off the stage.
    const short = name.length > 18 ? `${name.slice(0, 18)}…` : name;
    return `u/${short}`;
  };

  const sections: Section[] = [
    {
      label: 'WEAPON',
      options: WEAPON_IDS.map((id) => WEAPONS[id].name),
      final: WEAPONS[config.weapon].name,
      color: '#ff6b6b',
      user: credit('weapon'),
    },
    {
      label: 'WEATHER',
      options: WEATHER_IDS.map((id) => WEATHER_NAMES[id]),
      final: WEATHER_NAMES[config.weather],
      color: '#6cc8ff',
      user: credit('weather'),
    },
    {
      label: 'FIRE DIR',
      options: FIRE_DIR_IDS.map((id) => FIRE_DIRS[id].name),
      final: FIRE_DIRS[config.fireDir].name,
      color: '#ffb347',
      user: credit('fireDir'),
    },
    {
      label: 'HEALTH',
      options: HEALTH_IDS.map((id) => HEALTH_NAMES[id]),
      final: HEALTH_NAMES[config.health],
      color: '#6ee7a0',
      user: credit('health'),
    },
  ];

  // Dim the arena into a dark "results board".
  const overlay = dio.scene.add
    .rectangle(dio.stageX, dio.stageY, dio.stageW, dio.stageH, 0x05070a, 0.62)
    .setOrigin(0, 0);
  dio.stage.add(overlay);

  const labelSize = Phaser.Math.Clamp(dio.stageW * 0.036, px(11), px(16));
  const valueSize = Phaser.Math.Clamp(dio.stageW * 0.056, px(18), px(30));
  const userSize = Phaser.Math.Clamp(dio.stageW * 0.032, px(11), px(15));
  const rowH = dio.stageH / sections.length;
  const cxStage = dio.stageX + dio.stageW * 0.5;

  // Two lines per row so a long username never collides with the pick:
  //   line 1: LABEL (left) · VALUE (centre, slams in)
  //   line 2: the winner's credit, centred + dimmed, directly beneath the value.
  // wordWrap caps every text at the stage width so nothing can bleed off-screen.
  const rowMaxW = dio.stageW * 0.9;
  const rows = sections.map((s, i) => {
    const yc = dio.stageY + rowH * (i + 0.5);
    const valueY = yc - rowH * 0.13;
    const creditY = yc + rowH * 0.2;
    const label = dio.scene.add
      .text(dio.stageX + dio.stageW * 0.06, valueY, s.label, {
        fontFamily: 'Titan One',
        fontSize: `${labelSize}px`,
        color: '#8b93a0',
        resolution: TEXT_RES,
      })
      .setOrigin(0, 0.5)
      .setAlpha(0);
    const value = dio.scene.add
      .text(cxStage, valueY, '', {
        fontFamily: 'Titan One',
        fontSize: `${valueSize}px`,
        color: '#e8eaed',
        resolution: TEXT_RES,
        wordWrap: { width: rowMaxW },
        align: 'center',
      })
      .setOrigin(0.5)
      .setAlpha(0);
    const user = dio.scene.add
      .text(cxStage, creditY, s.user, {
        fontFamily: 'Titan One',
        fontSize: `${userSize}px`,
        color: '#7a828e',
        resolution: TEXT_RES,
        // The credit owns its whole line, so give it a touch more width than the
        // value above -- more of the username shows before it has to wrap/clip.
        wordWrap: { width: dio.stageW * 0.96 },
        align: 'center',
      })
      .setOrigin(0.5)
      .setAlpha(0);
    dio.stage.add([label, value, user]);
    return { section: s, label, value, user, valueY };
  });

  // reel spin time per row
  const SPIN_MS = 680;
  // result slams down
  const STOMP_MS = 240;
  // username fades in
  const USER_MS = 180;
  // brief beat before the first reel
  const LEAD_MS = 200;
  let cur = 0;
  let phase: 'spin' | 'stomp' | 'user' = 'spin';
  let phaseT = -LEAD_MS;
  let flip = 0;

  return (dt) => {
    dio.floor.tilePositionY -= (px(6) * dt) / 1000;
    const row = rows[cur];
    // all revealed -> hold
    if (!row) return;
    phaseT += dt;

    if (phase === 'spin') {
      if (phaseT < 0) return;
      row.label.setAlpha(1);
      row.value.setAlpha(1).setColor('#cfd4db');
      flip += dt;
      if (flip >= 45) {
        flip = 0;
        const opts = row.section.options;
        const idx = Math.floor(dio.demoTime / 45 + cur * 2) % opts.length;
        row.value.setText(opts[idx] ?? '');
      }
      if (phaseT >= SPIN_MS) {
        phase = 'stomp';
        phaseT = 0;
        row.value.setText(row.section.final).setColor(row.section.color);
      }
    } else if (phase === 'stomp') {
      const p = Math.min(1, phaseT / STOMP_MS);
      // Slam the result down from above with a squash-and-settle.
      const land = Math.min(1, p / 0.6);
      const yOff = -rowH * 0.4 * (1 - easeOutCubic(land));
      const sc =
        p < 0.6
          ? 2.1 - 1.1 * easeOutCubic(land) // 2.1 -> 1.0 as it drops in
          : 1 - 0.16 * Math.sin(((p - 0.6) / 0.4) * Math.PI);
      row.value.setScale(sc).setY(row.valueY + yOff);
      if (p >= 1) {
        row.value.setScale(1).setY(row.valueY);
        phase = 'user';
        phaseT = 0;
      }
    } else {
      const p = Math.min(1, phaseT / USER_MS);
      row.user.setAlpha(p);
      if (p >= 1) {
        cur += 1;
        phase = 'spin';
        phaseT = 0;
      }
    }
  };
}
