import { requestExpandedMode } from '@devvit/web/client';
import type { DailyResponse } from '../shared/api';

const playButton = document.getElementById('play') as HTMLButtonElement;
playButton.addEventListener('click', (e) => {
  requestExpandedMode(e, 'game');
});

// Pull live day / player count / current #1 (no scores shown -- those stay hidden
// until you finish your own run).
async function init(): Promise<void> {
  try {
    const res = await fetch('/api/daily');
    if (!res.ok) return;
    const d = (await res.json()) as DailyResponse;

    const day = document.getElementById('day');
    const players = document.getElementById('players');
    const leader = document.getElementById('leader');

    if (day) day.textContent = String(d.dayNumber ?? '—');
    if (players) players.textContent = String(d.total ?? 0);
    if (leader) {
      const top = d.top && d.top.length > 0 ? d.top[0] : undefined;
      leader.textContent = top ? `👑 Today's #1: u/${top.name}` : 'Be the first to survive today';
    }
  } catch {
    // Leave the static placeholders if the fetch fails.
  }
}

void init();
