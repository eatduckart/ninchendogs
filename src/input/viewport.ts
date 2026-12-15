/**
 * Telling a real change of screen (rotation, fold or unfold) from the browser's URL bar sliding
 * in and out. Only the former may cancel a petting stroke: a hand on a dog should never be
 * interrupted because the page scrolled a few pixels.
 */

/** A fold or unfold changes width or height by more than this share; a URL bar stays well below it. */
export const FOLD_CHANGE = 0.3;

/** `orientation` is screen.orientation.type, or null where the Screen Orientation API is missing. */
export interface Viewport {
  readonly w: number;
  readonly h: number;
  readonly orientation: string | null;
}

const foldChanged = (before: number, after: number): boolean => Math.abs(after - before) > FOLD_CHANGE * Math.max(1, before);

/**
 * True on a rotation (the orientation type changed) or a fold/unfold (width or height changes by
 * more than 30%). Width and height alone cannot tell a rotation from a window resized across
 * square, and an unfolded inner screen rotates with each side changing under 30%, so without an
 * orientation type only folds are detected.
 */
export function isFoldOrRotate(prev: Viewport, next: Viewport): boolean {
  const rotated = prev.orientation !== null && next.orientation !== null && prev.orientation !== next.orientation;
  return rotated || foldChanged(prev.w, next.w) || foldChanged(prev.h, next.h);
}

export function readViewport(win: Window): Viewport {
  return { w: win.innerWidth, h: win.innerHeight, orientation: win.screen?.orientation?.type ?? null };
}
