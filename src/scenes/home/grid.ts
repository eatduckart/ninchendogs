/** G15. Whole cells measured from the middle of the walkable floor, toward +x and +z. */
import { CELL_M, PIECES, type Placement } from '../../game/items';
import type { Vec2 } from '../../sim/types';
import type { HomeLayout } from './layout';

export type Bounds = HomeLayout['floor'];

function middle(layout: HomeLayout): Vec2 {
  const { minX, maxX, minZ, maxZ } = layout.floor;
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

export function gridCell(layout: HomeLayout, at: Vec2): Placement['cell'] {
  const c = middle(layout);
  return { x: Math.round((at.x - c.x) / CELL_M) || 0, z: Math.round((at.z - c.z) / CELL_M) || 0 };
}

export function boundsOf(layout: HomeLayout, p: Placement): Bounds {
  const c = middle(layout);
  const { x, z } = PIECES[p.piece].footprint;
  const minX = c.x + (p.cell.x - 0.5) * CELL_M;
  const minZ = c.z + (p.cell.z - 0.5) * CELL_M;
  return { minX, minZ, maxX: minX + (p.turns % 2 ? z : x) * CELL_M, maxZ: minZ + (p.turns % 2 ? x : z) * CELL_M };
}

export function centreOf(layout: HomeLayout, p: Placement): Vec2 {
  const { minX, minZ, maxX, maxZ } = boundsOf(layout, p);
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

/** Cells can share an edge. Tolerate rounding of decimal metres. */
const EPS = 1e-9;
export const within = (a: Bounds, floor: Bounds): boolean =>
  a.minX >= floor.minX - EPS && a.maxX <= floor.maxX + EPS && a.minZ >= floor.minZ - EPS && a.maxZ <= floor.maxZ + EPS;

export const overlap = (a: Bounds, b: Bounds): boolean =>
  a.minX < b.maxX - EPS && b.minX < a.maxX - EPS && a.minZ < b.maxZ - EPS && b.minZ < a.maxZ - EPS;

export function touches(a: Bounds, p: Vec2, radius: number): boolean {
  const dx = Math.max(a.minX - p.x, 0, p.x - a.maxX);
  const dz = Math.max(a.minZ - p.z, 0, p.z - a.maxZ);
  return dx * dx + dz * dz <= radius * radius + EPS;
}
