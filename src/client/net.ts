import type {
  DailyResponse,
  PickResponse,
  PickSlot,
  ScoreRequest,
  ScoreResponse,
  ShareCommentResponse,
} from '../shared/api';

// Thin fetch wrappers around the daily/leaderboard endpoints.

export async function getDaily(): Promise<DailyResponse> {
  // In local dev, forward the page's query string so the mock can override the
  // config (e.g. ?weapon=shotgun&weather=fog). The real server ignores it.
  const qs =
    import.meta.env.DEV && typeof window !== 'undefined'
      ? window.location.search
      : '';
  const res = await fetch(`/api/daily${qs}`);
  if (!res.ok) throw new Error(`daily ${res.status}`);
  return (await res.json()) as DailyResponse;
}

// Bounded so a stalled request can't hang the death->GameOver transition forever.
const SCORE_SUBMIT_TIMEOUT_MS = 8000;

export async function submitScore(body: ScoreRequest): Promise<ScoreResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SCORE_SUBMIT_TIMEOUT_MS);
  try {
    const res = await fetch('/api/score', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`score ${res.status}`);
    return (await res.json()) as ScoreResponse;
  } finally {
    clearTimeout(timer);
  }
}

// Stamp the server-side run clock when a ranked run begins (anti-cheat Layer 2).
// Fire-and-forget with one retry; failures just fall back to the server's grace cap.
export async function startRun(): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch('/api/run/start', { method: 'POST' });
      if (res.ok) return;
    } catch {
      // retry once, then give up
    }
  }
}

// Post the player's daily result as a comment on the post (server builds it from
// authoritative data and posts as the user). No body -- the server looks it up.
export async function shareToComment(): Promise<ShareCommentResponse> {
  const res = await fetch('/api/share', { method: 'POST' });
  return (await res.json()) as ShareCommentResponse;
}

export async function submitPick(
  slot: PickSlot,
  value: string
): Promise<PickResponse> {
  const res = await fetch('/api/pick', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slot, value }),
  });
  return (await res.json()) as PickResponse;
}
