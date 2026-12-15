/** Geometry for the Perf tab's frame-time sparkline. Pure, so the scaling is unit-tested. */

/** One frame at 60 fps, the line the sparkline is read against. */
export const FRAME_BUDGET_MS = 1000 / 60;

export interface SparklineBox {
  readonly width: number;
  readonly height: number;
  /** Slots across the box; the line grows from the left until they fill. */
  readonly capacity: number;
  /** The value drawn at the top edge. */
  readonly ceiling: number;
}

/** Keeps the 30 fps line on screen and grows the scale for slower frames. */
export function sparklineCeiling(values: readonly number[]): number {
  const finite = values.filter(Number.isFinite);
  return Math.max(2 * FRAME_BUDGET_MS, ...finite) * 1.1;
}

/** The y coordinate (SVG, top = 0) where a value sits in the box. */
export function sparklineY(value: number, box: Pick<SparklineBox, 'height' | 'ceiling'>): number {
  const v = Number.isFinite(value) ? Math.min(box.ceiling, Math.max(0, value)) : 0;
  return round(box.height - (v / box.ceiling) * box.height);
}

/** SVG polyline points for the newest `capacity` values, oldest on the left. */
export function sparklinePoints(values: readonly number[], box: SparklineBox): string {
  const shown = values.slice(-box.capacity);
  if (shown.length === 0 || box.capacity < 2) return '';
  const step = box.width / (box.capacity - 1);
  return shown.map((value, i) => `${round(i * step)},${sparklineY(value, box)}`).join(' ');
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
