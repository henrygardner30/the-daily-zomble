// Standard ease-out curve used by the tutorial demos.
export function easeOutCubic(p: number): number {
  const t = 1 - p;
  return 1 - t * t * t;
}
