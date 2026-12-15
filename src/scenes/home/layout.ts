/**
 * The home diorama's floor plan, shared by the simulation (where dogs go) and the engine
 * (where props are drawn). Metres; floor at y = 0; x right; z toward the camera.
 * The back wall with the arched window is at z = WALL_Z. Provisional until gate G2.
 */
import type { SpotId } from '../../game/ids';
import type { Vec2 } from '../../sim/types';

export interface HomeLayout {
  /** Walkable floor rectangle for dog centres. */
  readonly floor: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  /** Named places; `facing` is the heading a dog takes when it arrives (see sim/types heading). */
  readonly spots: Readonly<Record<SpotId, Vec2 & { readonly facing?: number }>>;
  /** Circles dogs walk around (bowls, beds' raised rims, basket). */
  readonly obstacles: readonly (Vec2 & { readonly r: number })[];
  /** Where the player "is": front centre, just inside the camera. Dogs come here when called. */
  readonly player: Vec2;
  readonly wallZ: number;
}

export const WALL_Z = -1.45;

export const HOME: HomeLayout = {
  floor: { minX: -1.35, maxX: 1.35, minZ: -1.15, maxZ: 0.95 },
  spots: {
    'food-bowl': { x: -1.0, z: 0.5, facing: -Math.PI / 2 },
    'water-bowl': { x: -0.62, z: 0.72, facing: -Math.PI / 2 },
    rug: { x: 0, z: -0.05 },
    'bed-1': { x: 0.95, z: -0.85 },
    'bed-2': { x: -0.95, z: -0.85 },
    sunbeam: { x: 0.45, z: -0.55 },
    window: { x: 0, z: -1.15, facing: Math.PI },
    'toy-basket': { x: 1.12, z: 0.45 },
  },
  obstacles: [
    { x: -1.0, z: 0.5, r: 0.14 },
    { x: -0.62, z: 0.72, r: 0.13 },
    { x: 1.12, z: 0.45, r: 0.16 },
  ],
  player: { x: 0, z: 0.9 },
  wallZ: WALL_Z,
};
