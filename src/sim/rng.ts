/**
 * Seeded randomness for the simulation: mulberry32, split into one stream per string key so
 * adding a dog (or any new stream) never shifts another stream's draws. A stream's state is a
 * plain uint32 kept inside the record that owns it, so worlds stay JSON-safe and replayable.
 */

const GOLDEN = 0x6d2b79f5;

/** mulberry32's output function for an already-advanced state. */
function scramble(state: number): number {
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** FNV-1a over the key, xor the seed, one mulberry32 scramble; never 0. */
export function streamSeed(seed: number, key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  const mixed = scramble(((h ^ seed) + GOLDEN) >>> 0);
  return mixed === 0 ? 1 : mixed;
}

/** mulberry32: a value in [0, 1) and the next state. */
export function nextRandom(state: number): readonly [value: number, next: number] {
  const next = (state + GOLDEN) >>> 0;
  return [scramble(next) / 4294967296, next];
}

/** A value in [lo, hi) and the next state. */
export function randomRange(state: number, lo: number, hi: number): readonly [value: number, next: number] {
  const [u, next] = nextRandom(state);
  return [lo + (hi - lo) * u, next];
}

/**
 * One weighted draw over the record's keys in insertion order. Weights that are not positive
 * finite numbers never win; when nothing can win the result is null (one draw is still used,
 * so the stream advances the same way whatever the weights were).
 */
export function pickWeighted<K extends string>(
  state: number,
  weights: Readonly<Partial<Record<K, number>>>,
): readonly [choice: K | null, next: number] {
  const [u, next] = nextRandom(state);
  const keys = Object.keys(weights) as K[];
  const usable = (w: number | undefined): number => (w !== undefined && Number.isFinite(w) && w > 0 ? w : 0);
  const total = keys.reduce((sum, k) => sum + usable(weights[k]), 0);
  if (total <= 0) return [null, next];
  let acc = 0;
  let last: K | null = null;
  for (const k of keys) {
    const w = usable(weights[k]);
    if (w === 0) continue;
    acc += w;
    last = k;
    if (u * total < acc) return [k, next];
  }
  return [last, next];
}
