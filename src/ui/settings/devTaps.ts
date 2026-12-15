/**
 * The hidden dev-mode switch (D8): seven taps on the version label, each within a short gap
 * of the last, so ordinary taps never flip it by accident.
 */
export const DEV_TAPS = 7;
export const DEV_TAP_GAP_MS = 1500;

/** Returns a tap handler that answers true on every seventh quick tap in a row. */
export function createTapCounter(now: () => number, needed = DEV_TAPS, gapMs = DEV_TAP_GAP_MS): () => boolean {
  let count = 0;
  let last = Number.NEGATIVE_INFINITY;
  return () => {
    const t = now();
    count = t - last <= gapMs ? count + 1 : 1;
    last = t;
    if (count < needed) return false;
    count = 0;
    last = Number.NEGATIVE_INFINITY;
    return true;
  };
}
