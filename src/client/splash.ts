import { getWebViewMode, requestExpandedMode } from '@devvit/web/client';
import type { DailyResponse } from '../shared/api';

// Anywhere on the card opens the game, not just the button -- the card is a
// replica of the title screen, so tapping the zombie should do what it looks
// like it does. (Reddit still requires a trusted gesture, so this can't be
// automatic; there has to be a real tap somewhere.)
let requested = false;

function open(e: MouseEvent): void {
  // Must be a trusted gesture -- Reddit rejects synthetic events.
  if (requested || !e.isTrusted || getWebViewMode() === 'expanded') return;
  requested = true;
  try {
    // Opens the 'game' entrypoint (game.html) in Reddit's expanded modal, so the
    // Phaser canvas never has to share pointer/scroll gestures with the feed.
    requestExpandedMode(e, 'game');
  } catch {
    // Already expanded, or the host refused the request -- leave the splash up.
    requested = false;
  }
}

// One listener on the body covers the PLAY button too (the click bubbles), so a
// tap on the button can't fire the request twice.
document.body.addEventListener('click', open);

// Re-arm when we come back from the modal, so the card is tappable again.
window.addEventListener('focus', () => {
  requested = false;
});

// Coming back from the modal re-focuses the splash; refresh the live counters.
window.addEventListener('focus', () => void init());

// Pull live day / player count / current #1 (no scores shown -- those stay hidden
// until you finish your own run). Wording matches the Title scene's chips.
async function init(): Promise<void> {
  const stats = document.getElementById('stats');
  const leader = document.getElementById('leader');
  try {
    const res = await fetch('/api/daily');
    if (!res.ok) return;
    const d = (await res.json()) as DailyResponse;

    if (stats) {
      stats.textContent = `DAY ${d.dayNumber ?? '—'}   ·   ${d.total ?? 0} PLAYING`;
    }
    if (leader) {
      const top = d.top && d.top.length > 0 ? d.top[0] : undefined;
      leader.textContent = top
        ? `#1   u/${top.name}`
        : 'BE THE FIRST TO SURVIVE';
    }
  } catch {
    // Offline: say so rather than leaving a stuck "Loading…".
    if (stats) stats.textContent = 'OFFLINE   ·   PRACTICE';
    if (leader) leader.textContent = ' ';
  }
}

void init();
