/** Read the floor as drawn when the hand lifts. A toss can wait for the wider view afterwards. */
import { GESTURE, type Flick } from '../input/gestureMachine';
import type { HomeLayout } from '../scenes/home/layout';
import { tossView, usableCamera } from '../sim/tossPath';
import type { TossCamera, Vec2 } from '../sim/types';

type CanvasRect = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

const FAR = -0.9, NEAR = 0.1;

export function floorAim(layout: HomeLayout, camera: TossCamera, rect: CanvasRect, x: number, y: number, flick?: Flick): Vec2 | null {
  if (!usableCamera(camera) || !(rect.width > 0 && rect.height > 0)) return null;
  const u = (x - rect.left) / rect.width;
  const v = (y - rect.top) / rect.height;
  if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return null;

  // Undo projectToScreen at floor height, even with a prop between the hand and the floor.
  const { fit, aspect } = tossView(layout, [], { ...camera, goal: null });
  const lens = Math.tan(fit.fov / 2);
  const up = (1 - 2 * v) * lens;
  const sin = Math.sin(fit.pitch), cos = Math.cos(fit.pitch);
  const down = sin - up * cos;
  const floorZ = down > 0 ? fit.position.z - fit.position.y * (cos + up * sin) / down : FAR;
  const z = Math.max(FAR, Math.min(NEAR, floorZ));
  // Keep the horizontal direction when the touch is above or below the playable strip.
  const depth = fit.position.y * sin + (fit.position.z - z) * cos;
  const floorX = fit.position.x + (2 * u - 1) * depth * lens * aspect;
  const { minX, maxX } = layout.floor;
  const aim = { x: Math.max(minX, Math.min(maxX, floorX)), z };
  if (!flick) return aim;

  // Undo the same projection for a direction at the aimed point. Moving in depth also
  // changes the apparent width of the floor, so a vertical flick can change world x.
  const dz = flick.dy * depth / fit.position.y;
  const dx = flick.dx * aspect * rect.height / rect.width - (aim.x - fit.position.x) * cos * flick.dy / fit.position.y;
  // Stop the whole movement at the first edge, keeping a diagonal on its line.
  const scale = Math.min(
    Math.min(flick.metres, GESTURE.flickMaxM) / Math.hypot(dx, dz),
    dx === 0 ? Infinity : ((dx > 0 ? maxX : minX) - aim.x) / dx,
    dz === 0 ? Infinity : ((dz > 0 ? NEAR : FAR) - z) / dz,
  );
  if (!(scale > 0 && Number.isFinite(scale))) return aim;
  return {
    x: Math.max(minX, Math.min(maxX, aim.x + scale * dx)),
    z: Math.max(FAR, Math.min(NEAR, z + scale * dz)),
  };
}
