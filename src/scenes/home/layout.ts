/**
 * The home diorama's floor plan, shared by the simulation (where dogs go) and the engine
 * (where props are drawn). Metres; floor at y = 0; x right; z toward the camera.
 * The back wall with the arched window is at z = WALL_Z; the side walls are at x = ±ROOM_HALF_WIDTH.
 * Provisional until gate G2.
 *
 * The bowls stand by the sofa's front at the rug's left side and the toy basket under the window,
 * well inside a nearer camera's view (gate G2's close and follow framings) on a portrait phone,
 * and clear of the places dogs take beside the player (sim/places.test.ts), so a dog resting by
 * the player never stands where another eats, drinks or finds its toy. The sofa stands against the
 * left wall; its seat is a perch: a dog whose centre is on it rests at the seat's height. Each bed
 * is a low perch too, ringed by an obstacle, so a passing dog walks round its rim and only a dog
 * whose nap spot it is steps in, over the rim, from the room side.
 */
import type { SpotId } from '../../game/ids';
import type { Vec2 } from '../../sim/types';

/**
 * A raised place a dog can rest on (the sofa's seat, the middle of a bed). Dog centres inside the rectangle stand at
 * `height`; within `ramp` metres of its edge a dog is hopping up or down. Obstacles keep wandering
 * dogs out of that band, so only a dog deliberately sent to the perch's spot crosses it.
 */
export interface Perch {
  /** The spot on this perch where a dog settles. */
  readonly spot: SpotId;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Top of the seat cushion (or the bed's pad) under a resting dog, metres. */
  readonly height: number;
  /** Width of the hop band around the rectangle, metres. */
  readonly ramp: number;
}

export interface HomeLayout {
  /** Walkable floor rectangle for dog centres. */
  readonly floor: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  /**
   * Named places; `facing` is the heading a dog takes when it arrives (see sim/types heading). At a
   * prop (bowls, basket, sofa) it faces the prop, standing just outside the obstacle centred on the spot.
   */
  readonly spots: Readonly<Record<SpotId, Vec2 & { readonly facing?: number }>>;
  /** Circles dogs walk around (bowls, the basket, the sofa, the beds' rims). */
  readonly obstacles: readonly (Vec2 & { readonly r: number })[];
  /** Where the player "is": front centre, just inside the camera. Dogs come here when called. */
  readonly player: Vec2;
  readonly wallZ: number;
  /** Raised places a dog can rest on. None when absent. */
  readonly perches?: readonly Perch[];
}

export const WALL_Z = -1.45;
/** The side walls stand at x = ±ROOM_HALF_WIDTH. */
export const ROOM_HALF_WIDTH = 1.7;
/**
 * How far a bed reaches from its spot (any spot whose id starts with `bed-`): the oval props.ts
 * draws is about 0.39 by 0.33 m from its middle. An obstacle of this radius rings each bed, so a
 * walking dog goes round the rim rather than through it; wander goals stay clear of it too, and a
 * dog about to rest within it steps just clear first, so no dog stands or lies across a bed's rim.
 * Only a dog whose nap spot is the bed steps in (a hop, as onto the sofa) and lies in it.
 */
export const BED_REACH = 0.36;

/** The bed a dog of this radius would overlap at `p`, if any. */
export function bedUnder(layout: HomeLayout, p: Vec2, radius: number): (Vec2 & { readonly facing?: number }) | null {
  for (const [id, spot] of Object.entries(layout.spots)) {
    if (id.startsWith('bed-') && Math.hypot(p.x - spot.x, p.z - spot.z) < BED_REACH + radius) return spot;
  }
  return null;
}

/** The dusty-blue rug, centred on the `rug` spot. */
export const RUG = { width: 1.7, depth: 1.15 } as const;
/** The arched window in the back wall, centred on x = 0: its sides rise to `spring`, then the arch. */
export const WINDOW = { halfWidth: 1.15, sill: 0.42, spring: 1.4 } as const;
/** Height of the top of the window's arch. */
export const WINDOW_TOP_Y = WINDOW.spring + WINDOW.halfWidth;

/**
 * Where the sofa stands: against the left wall, its back to the wall and its seat facing the room.
 * `centre` is the middle of its footprint; `length` runs along z, `depth` along x. The model is
 * fitted into this box (scenes/home/sofa.ts), and sofa.test.ts measures the seat below from it.
 */
export const SOFA = {
  centre: { x: -1.245, z: -0.55 },
  length: 1.74,
  depth: 0.89,
  height: 0.67,
} as const;

/** The sofa's seat between its arms and in front of its cushions: where a dog curls up. */
const SOFA_SEAT: Perch = {
  spot: 'sofa',
  minX: -1.12,
  maxX: -0.86,
  minZ: -1.12,
  maxZ: 0,
  height: 0.35,
  ramp: 0.12,
};

/** Top of a bed's pad (props.ts): a dog in its bed rests on it. */
const BED_PAD_Y = 0.06;

/**
 * A bed as a low perch: the dog's centre settles within 2 cm of the bed's middle, and the hop band
 * reaches out past the rim far enough that the front paws clear the rim on the way in. It stays
 * inside the bed's obstacle plus a small dog's radius, so no passing dog is ever lifted.
 */
function bedPerch(spot: 'bed-1' | 'bed-2', at: Vec2): Perch {
  return { spot, minX: at.x - 0.02, maxX: at.x + 0.02, minZ: at.z - 0.02, maxZ: at.z + 0.02, height: BED_PAD_Y, ramp: 0.42 };
}

/**
 * The beds. `facing` is the heading a dog steps in with, so it steps in from the room's side (never
 * from behind, against a wall); once in, it settles facing the room.
 */
const BED_1 = { x: 0.95, z: -0.85, facing: Math.atan2(0.95, -0.85) };
const BED_2 = { x: 1.0, z: 0.15, facing: Math.PI / 2 };

/** Circles along the sofa (and one on its front corner) that keep wandering dogs off it and out of its hop band. */
const SOFA_OBSTACLES = [
  ...[-1.16, -0.86, -0.56, -0.26, 0.04].map((z) => ({ x: SOFA.centre.x, z, r: 0.44 })),
  { x: -0.95, z: 0.22, r: 0.2 },
];

export const HOME: HomeLayout = {
  floor: { minX: -1.35, maxX: 1.35, minZ: -1.15, maxZ: 0.95 },
  spots: {
    'food-bowl': { x: -0.55, z: 0.1, facing: -Math.PI / 2 },
    'water-bowl': { x: -0.55, z: -0.2, facing: -Math.PI / 2 },
    rug: { x: 0, z: -0.05 },
    'bed-1': BED_1,
    'bed-2': BED_2,
    // A dog lying in the sunbeam faces into the room, toward the player: never with its back to the
    // room, gazing at the window (the portrayal red flags, 8.4).
    sunbeam: { x: 0.45, z: -0.55, facing: Math.atan2(0 - 0.45, 0.9 - -0.55) },
    window: { x: 0, z: -1.15, facing: Math.PI },
    'toy-basket': { x: -0.2, z: -1.0 },
    // On the seat, in the pocket between two cushions; a dog comes to it from the room, facing the sofa.
    sofa: { x: -0.98, z: -0.88, facing: -Math.PI / 2 },
  },
  obstacles: [
    { x: -0.55, z: 0.1, r: 0.14 },
    { x: -0.55, z: -0.2, r: 0.13 },
    { x: -0.2, z: -1.0, r: 0.16 },
    // Centred on the sofa spot, so a dog sent there first stands just in front of the seat.
    { x: -0.98, z: -0.88, r: 0.16 },
    ...SOFA_OBSTACLES,
    // Each bed's rim: centred on its spot, so a dog sent to the bed first stands just outside it.
    { x: BED_1.x, z: BED_1.z, r: BED_REACH },
    { x: BED_2.x, z: BED_2.z, r: BED_REACH },
  ],
  player: { x: 0, z: 0.9 },
  wallZ: WALL_Z,
  perches: [SOFA_SEAT, bedPerch('bed-1', BED_1), bedPerch('bed-2', BED_2)],
};

/** How far outside a perch's rectangle a point lies (0 inside). */
function outside(p: Vec2, r: Perch): number {
  const dx = Math.max(r.minX - p.x, 0, p.x - r.maxX);
  const dz = Math.max(r.minZ - p.z, 0, p.z - r.maxZ);
  return Math.hypot(dx, dz);
}

/** How high a hop rises above the straight line between floor and seat, metres. */
export const HOP_LIFT = 0.1;

/**
 * The height a dog centred at `p` stands at: a perch's height on it, 0 on the floor, and an arc
 * between them across the perch's hop band. Continuous, so a dog hopping up never jumps.
 */
export function perchHeightAt(layout: HomeLayout, p: Vec2): number {
  let best = 0;
  for (const perch of layout.perches ?? []) {
    const d = outside(p, perch);
    if (d >= perch.ramp) continue;
    const s = d / perch.ramp;
    const ease = s * s * (3 - 2 * s);
    best = Math.max(best, perch.height * (1 - ease) + HOP_LIFT * 4 * s * (1 - s));
  }
  return best;
}
