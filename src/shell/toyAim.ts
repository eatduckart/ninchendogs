/** Read the floor as drawn when the hand lifts. A toss can wait for the wider view afterwards. */
import type { HomeLayout } from '../scenes/home/layout';
import { tossView, usableCamera } from '../sim/tossPath';
import type { TossCamera, Vec2 } from '../sim/types';

type CanvasRect = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

export function floorAim(layout: HomeLayout, camera: TossCamera, rect: CanvasRect, x: number, y: number): Vec2 | null {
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
  const floorZ = down > 0 ? fit.position.z - fit.position.y * (cos + up * sin) / down : -0.9;
  const z = Math.max(-0.9, Math.min(0.1, floorZ));
  // Keep the horizontal direction when the touch is above or below the playable strip.
  const depth = fit.position.y * sin + (fit.position.z - z) * cos;
  const floorX = fit.position.x + (2 * u - 1) * depth * lens * aspect;
  return { x: Math.max(layout.floor.minX, Math.min(layout.floor.maxX, floorX)), z };
}
