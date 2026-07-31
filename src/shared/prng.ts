// Deterministic PRNG (mulberry32). Returns a function in the same shape as
// Math.random, so it can stand in for it directly.
//
// Shared because BOTH sides depend on seeded determinism: the server seeds each
// day's config from it, and the client seeds the day's map layout from it so
// every player walks the same arena. They had separate copies.
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
