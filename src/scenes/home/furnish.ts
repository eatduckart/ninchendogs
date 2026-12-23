/** Apply a checked grid plan to a room, leaving all untouched measurements as authored. */
import { CELL_M, PIECES, isItemId, type Arrangement, type Placement } from '../../game/items';
import { boundsOf, centreOf } from './grid';
import type { HomeLayout } from './layout';

function frozenCopy<T>(v: T): T {
  if (Array.isArray(v)) return Object.freeze(v.map(frozenCopy)) as T;
  if (!v || typeof v !== 'object') return v;
  return Object.freeze(Object.fromEntries(Object.entries(v).map(([k, value]) => [k, frozenCopy(value)]))) as T;
}

function apply(base: HomeLayout, placed: Arrangement): HomeLayout {
  if (placed.length === 0) return frozenCopy(base);
  const spots = { ...base.spots };
  const obstacles = [...base.obstacles];
  const perches = [...base.perches ?? []];
  for (const p of placed) {
    const spec = PIECES[p.piece];
    if (isItemId(p.piece)) {
      if (spec.blocksWalking) {
        // A circle around each occupied cell covers the corners as well as the long sides.
        const { minX, minZ, maxX, maxZ } = boundsOf(base, p);
        for (let x = minX + CELL_M / 2; x < maxX; x += CELL_M) {
          for (let z = minZ + CELL_M / 2; z < maxZ; z += CELL_M) obstacles.push({ x, z, r: CELL_M * Math.SQRT1_2 });
        }
      }
      continue;
    }
    const before = base.spots[p.piece];
    if (!before) continue;
    const at = centreOf(base, p);
    const facing = before.facing === undefined ? {} : { facing: before.facing + p.turns * Math.PI / 2 };
    spots[p.piece] = { ...at, ...facing };
    const obstacle = base.obstacles.findIndex((o) => o.x === before.x && o.z === before.z);
    if (obstacle >= 0) obstacles[obstacle] = { ...obstacles[obstacle]!, ...at };
    const index = perches.findIndex((perch) => perch.spot === p.piece);
    const perch = perches[index];
    if (perch) {
      const dx = at.x - before.x, dz = at.z - before.z;
      perches[index] = { ...perch, minX: perch.minX + dx, maxX: perch.maxX + dx, minZ: perch.minZ + dz, maxZ: perch.maxZ + dz };
    }
  }
  return frozenCopy({ ...base, spots, perches, obstacles, placed });
}

/** Layout identity is used by the camera, reach and toss caches. Keep the last few edits per room. */
const recent = new WeakMap<HomeLayout, Map<string, HomeLayout>>();

export function furnish(base: HomeLayout, placements: Arrangement, mode: 'probe' | 'apply',
  fits: (layout: HomeLayout) => boolean): HomeLayout | null {
  let plans = recent.get(base);
  const placed = placements.map(({ piece, copy, cell: { x, z }, turns }): Placement => ({ piece, copy, cell: { x, z }, turns }));
  placed.sort((a, b) => a.piece < b.piece ? -1 : a.piece > b.piece ? 1 : a.copy - b.copy);
  const key = JSON.stringify(placed);
  const known = plans?.get(key);
  const next = known ?? apply(base, placed);
  if (!fits(next)) return null;
  // Exploring the grid must not evict the active room.
  if (known || mode === 'probe') return next;
  if (!plans) recent.set(base, (plans = new Map()));
  if (plans.size >= 24) plans.delete(plans.keys().next().value!);
  plans.set(key, next);
  return next;
}
