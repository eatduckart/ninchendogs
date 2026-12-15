/**
 * The fixed diorama camera (provisional for gate G2). It stands toward +Z looking slightly down
 * and is fitted, for any screen shape, so the walkable floor spans the width, the dogs sit in
 * the upper middle, and the bottom quarter stays free for the care tray. Pure: the same numbers
 * drive the Babylon camera and the tests.
 */
import type { HomeLayout } from './layout';

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface CameraFit {
  readonly position: Vec3;
  readonly target: Vec3;
  /** Vertical field of view, radians (the horizontal one follows the aspect). */
  readonly fov: number;
  /** Downward tilt, radians. */
  readonly pitch: number;
}

export interface FitOptions {
  readonly fov: number;
  /** Screen height fraction, from the top, where the front edge of the floor lands. */
  readonly frontLine: number;
  /** A dog's head at the back of the floor stays at or below this fraction from the top. */
  readonly topClear: number;
  /** Share of the half-width the front floor corners reach. */
  readonly widthFill: number;
  /** Extra floor shown beyond the walkable edges, metres. */
  readonly margin: number;
  /** Height of a standing dog's head, metres, for the back-of-room check. */
  readonly dogHeight: number;
}

const DEG = Math.PI / 180;

export const HOME_FIT: FitOptions = {
  fov: 40 * DEG,
  frontLine: 0.64,
  topClear: 0.2,
  widthFill: 0.94,
  margin: 0.12,
  dogHeight: 0.55,
};

/** Tall phone screens look further down so the floor fills more of the height. */
export function pitchForAspect(aspect: number): number {
  const t = Math.min(1, Math.max(0, (aspect - 0.5) / (1.6 - 0.5)));
  return (40 - 14 * t) * DEG;
}

interface Axes {
  readonly forward: Vec3;
  readonly up: Vec3;
}

const axesFor = (pitch: number): Axes => ({
  forward: { x: 0, y: -Math.sin(pitch), z: -Math.cos(pitch) },
  up: { x: 0, y: Math.cos(pitch), z: -Math.sin(pitch) },
});

/** Where a point lands on screen: x and y as fractions from the top-left, and its depth. */
export function projectToScreen(fit: CameraFit, aspect: number, point: Vec3): { x: number; y: number; depth: number } {
  const { forward, up } = axesFor(fit.pitch);
  const r = { x: point.x - fit.position.x, y: point.y - fit.position.y, z: point.z - fit.position.z };
  const depth = r.x * forward.x + r.y * forward.y + r.z * forward.z;
  const lift = r.x * up.x + r.y * up.y + r.z * up.z;
  const t = Math.tan(fit.fov / 2);
  return { x: 0.5 + r.x / (depth * t * aspect) / 2, y: 0.5 - lift / (depth * t) / 2, depth };
}

export function fitHomeCamera(aspect: number, layout: HomeLayout, options: FitOptions = HOME_FIT): CameraFit {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 0.5;
  const pitch = pitchForAspect(a);
  const { forward, up } = axesFor(pitch);
  const t = Math.tan(options.fov / 2);
  const halfWidth = Math.max(Math.abs(layout.floor.minX), Math.abs(layout.floor.maxX)) + options.margin;
  const front: Vec3 = { x: 0, y: 0, z: layout.floor.maxZ + options.margin };
  const back: Vec3 = { x: 0, y: options.dogHeight, z: layout.floor.minZ - options.margin };
  const frontLift = 1 - 2 * options.frontLine;

  const place = (depth: number): CameraFit => {
    // The front edge sits `depth` along the view and frontLift below the centre line.
    const lift = frontLift * depth * t;
    const position = {
      x: front.x,
      y: front.y - forward.y * depth - up.y * lift,
      z: front.z - forward.z * depth - up.z * lift,
    };
    return {
      position,
      target: { x: position.x + forward.x * 10, y: position.y + forward.y * 10, z: position.z + forward.z * 10 },
      fov: options.fov,
      pitch,
    };
  };

  // Fit the width first; step back while the far end of the room would crowd the top.
  let depth = halfWidth / (options.widthFill * t * a);
  let fit = place(depth);
  for (let i = 0; i < 80 && projectToScreen(fit, a, back).y < options.topClear; i++) {
    depth *= 1.04;
    fit = place(depth);
  }
  return fit;
}
