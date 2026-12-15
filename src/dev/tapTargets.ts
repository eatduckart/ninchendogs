/**
 * The controls a finger is meant to hit: found for the 44 px overlay, and avoided by the
 * Dev button so it never covers one of the game's own controls.
 */

export const MIN_TAP_PX = 44;

export const INTERACTIVE_SELECTOR = [
  'button', 'a[href]', 'input:not([type="hidden"])', 'select', 'textarea', 'summary',
  '[role="button"]', '[role="tab"]', '[role="link"]', '[role="checkbox"]', '[role="radio"]',
  '[role="switch"]', '[role="slider"]', '[role="menuitem"]', '[tabindex]:not([tabindex="-1"])',
].join(',');

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface TapBox extends Rect {
  readonly small: boolean;
}

/** Sub-pixel layout (zoom, odd pixel ratios) can measure a 44 px control at 43.9; that still passes. */
export function isSmallTarget(width: number, height: number, min = MIN_TAP_PX): boolean {
  return width + 0.5 < min || height + 0.5 < min;
}

/** The box a finger really hits: a checkbox or radio inside a label is hit through its label. */
export function hitElement(el: Element): Element {
  if (el.tagName === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    if (type === 'checkbox' || type === 'radio') return el.closest('label') ?? el;
  }
  return el;
}

/** Visible, on-screen tap targets under `root`, leaving out any element `skip` names. */
export function scanTapTargets(
  root: ParentNode,
  viewport: { readonly width: number; readonly height: number },
  skip: (el: Element) => boolean,
): TapBox[] {
  const seen = new Set<Element>();
  const boxes: TapBox[] = [];
  for (const candidate of root.querySelectorAll(INTERACTIVE_SELECTOR)) {
    const el = hitElement(candidate);
    if (seen.has(el) || skip(el)) continue;
    seen.add(el);
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= viewport.width || r.top >= viewport.height) continue;
    boxes.push({ x: r.left, y: r.top, width: r.width, height: r.height, small: isSmallTarget(r.width, r.height) });
  }
  return boxes;
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * How far (CSS px) to raise `box` so it covers none of `blockers`, leaving `gap` between.
 * Each raise is checked again, so a control stacked above another is cleared as well;
 * the result never exceeds `maxLift`.
 */
export function liftClear(box: Rect, blockers: readonly Rect[], gap: number, maxLift: number): number {
  let lift = 0;
  for (let pass = 0; pass < blockers.length; pass += 1) {
    const raised = { ...box, y: box.y - lift };
    const hits = blockers.filter((b) => overlaps(raised, b));
    if (hits.length === 0) break;
    lift = box.y + box.height - Math.min(...hits.map((b) => b.y)) + gap;
  }
  return Math.min(Math.max(0, lift), Math.max(0, maxLift));
}
