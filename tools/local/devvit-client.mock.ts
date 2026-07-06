// Local-dev stand-in for '@devvit/web/client'. These normally talk to the Reddit
// host; locally they just log so the game runs in a plain browser.

// Minimal client context (real one is provided by the Reddit webview). Only the
// fields our code reads are stubbed -- enough to build a post URL locally.
export const context = {
  postId: 't3_localdev',
  subredditName: 'the_daily_zomble_dev',
};

export function showShareSheet(opts: unknown): Promise<void> {
  console.log('[local] showShareSheet', opts);
  return Promise.resolve();
}

export function showToast(text: unknown): void {
  console.log('[local] showToast', text);
}

export function navigateTo(target: unknown): void {
  console.log('[local] navigateTo', target);
}

export function requestExpandedMode(): void {
  console.log('[local] requestExpandedMode');
}

export function exitExpandedMode(): void {
  console.log('[local] exitExpandedMode');
}

export function getWebViewMode(): 'inline' | 'expanded' {
  return 'inline';
}

export function showLoginPrompt(): void {
  console.log('[local] showLoginPrompt');
}

export function getShareData(): string | undefined {
  return undefined;
}
