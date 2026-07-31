/* ============================================================================
 *  BRAG COMMENT
 *  The body of the "share in the comments" post. Built only from validated
 *  server-side values, never from anything the client sent.
 * ========================================================================== */

import type { DailyConfig } from '../../shared/api';

// Human-readable names for the day's twist.
const WEAPON_LABEL: Record<string, string> = {
  pistol: 'Pistol',
  railgun: 'Railgun',
  shotgun: 'Shotgun',
  machinegun: 'Machine Gun',
};
const WEATHER_LABEL: Record<string, string> = {
  clear: 'Clear skies',
  rain: 'Rain',
  fog: 'Fog',
};

export const fmtTime = (sec: number): string =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export type BragData = {
  dayNumber: number;
  rank: number;
  total: number;
  score: number;
  kills: number;
  timeSec: number;
  config: DailyConfig;
};

// Reddit renders markdown from the `text` field, so **bold** and blank-line
// paragraph breaks work.
export const buildBrag = (d: BragData): string => {
  const twist = `${WEAPON_LABEL[d.config.weapon] ?? d.config.weapon} + ${
    WEATHER_LABEL[d.config.weather] ?? d.config.weather
  }`;
  const lines = [
    `☠️ **The Daily Zomble — Day ${d.dayNumber}**`,
    `🌍 Rank **#${d.rank}** of ${d.total}`,
    `⭐ Score ${d.score}  ·  💀 ${d.kills} kills  ·  ⏱️ ${fmtTime(d.timeSec)} survived`,
    `🎲 Today's twist: ${twist}`,
    d.rank === 1
      ? `👑 I'm **#1** today — so I get to set one of tomorrow's modifiers. Good luck.`
      : `Think you can beat my rank? Survive today's swarm. 🧟`,
  ];
  return lines.join('\n\n');
};
