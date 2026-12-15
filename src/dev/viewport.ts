/**
 * Live viewport numbers for the Layout tab, chosen for checking the Fold (cover and
 * unfolded) and iPhone safe areas on the real device.
 */

export type Row = readonly [label: string, value: string];

export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** Newer foldable APIs; absent on most browsers, so every read is optional. */
interface FoldNavigator {
  readonly devicePosture?: { readonly type?: string };
  /** iOS home-screen apps. */
  readonly standalone?: boolean;
}
interface SegmentsWindow {
  readonly viewport?: { readonly segments?: ArrayLike<unknown> | null };
}

export function viewportRows(win: Window, insets: Insets): readonly Row[] {
  const doc = win.document.documentElement;
  const vv = win.visualViewport;
  const orientation = (win.screen as Partial<Screen>).orientation;
  const nav = win.navigator as Navigator & FoldNavigator;
  const segments = (win as Window & SegmentsWindow).viewport?.segments;
  return [
    ['Window', `${win.innerWidth} × ${win.innerHeight}`],
    ['Layout viewport', `${doc.clientWidth} × ${doc.clientHeight}`],
    ['Screen', `${win.screen.width} × ${win.screen.height}`],
    ['Available screen', `${win.screen.availWidth} × ${win.screen.availHeight}`],
    ['Device pixel ratio', fixed(win.devicePixelRatio, 3)],
    ['Orientation', orientation ? `${orientation.type}, ${orientation.angle}°` : matches(win, '(orientation: portrait)') ? 'portrait' : 'landscape'],
    ['Width ÷ height', fixed(win.innerWidth / Math.max(1, win.innerHeight), 3)],
    ['Visual viewport', vv ? `${fixed(vv.width, 1)} × ${fixed(vv.height, 1)}` : 'not available'],
    ['Visual offset', vv ? `${fixed(vv.offsetLeft, 1)}, ${fixed(vv.offsetTop, 1)}` : '–'],
    ['Visual page offset', vv ? `${fixed(vv.pageLeft, 1)}, ${fixed(vv.pageTop, 1)}` : '–'],
    ['Visual scale', vv ? fixed(vv.scale, 3) : '–'],
    ['Safe-area insets', `top ${insets.top}, right ${insets.right}, bottom ${insets.bottom}, left ${insets.left}`],
    ['Device posture', nav.devicePosture?.type ?? 'not reported'],
    ['Viewport segments', segments ? String(segments.length) : 'not reported'],
    ['Display mode', displayMode(win, nav)],
    ['Pointer', matches(win, '(pointer: coarse)') ? 'coarse (touch)' : 'fine'],
  ];
}

/** env(safe-area-inset-*) can only be read through layout, so a hidden probe measures it. */
export function readSafeArea(doc: Document): Insets {
  const view = doc.defaultView;
  if (!view || !doc.body) return { top: 0, right: 0, bottom: 0, left: 0 };
  const probe = doc.createElement('div');
  probe.style.cssText = [
    'position:fixed', 'top:0', 'left:0', 'width:0', 'height:0', 'visibility:hidden', 'pointer-events:none',
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)',
  ].join(';');
  doc.body.append(probe);
  const style = view.getComputedStyle(probe);
  const insets = { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) };
  probe.remove();
  return insets;
}

function displayMode(win: Window, nav: FoldNavigator): string {
  for (const mode of ['fullscreen', 'standalone', 'minimal-ui'] as const) {
    if (matches(win, `(display-mode: ${mode})`)) return mode === 'standalone' ? 'installed (standalone)' : mode;
  }
  return nav.standalone ? 'installed (standalone)' : 'browser tab';
}

function matches(win: Window, query: string): boolean {
  return typeof win.matchMedia === 'function' && win.matchMedia(query).matches;
}

function fixed(n: number, digits: number): string {
  return Number.isFinite(n) ? String(Number(n.toFixed(digits))) : '–';
}

function px(value: string): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}
