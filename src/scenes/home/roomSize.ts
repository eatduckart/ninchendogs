/** G15. The authored centre of the room stays put, with more room on each side. */
import type { GameFeatures } from '../../config/gates';
import { SPOT_IDS, type SpotId } from '../../game/ids';
import { HOME, type HomeLayout } from './layout';

const EXTRA_M = 0.3;

/**
 * The bowls stay where they are, so the sofa's new place leaves almost room for a dog behind them. A few
 * centimetres short of a way through, that gap would hold a dog for minutes. It stays closed, as in the usual
 * room, and slopes at both ends so that a dog coming up to it is led round the front of the bowls.
 */
const BEHIND_BOWLS = [
  { x: -0.95, z: -0.42, r: 0.15 },
  { x: -0.825, z: -0.2, r: 0.13 },
  { x: -0.825, z: 0.1, r: 0.14 },
  { x: -0.9, z: 0.2, r: 0.14 },
];

/** The plan is shared by movement, sight lines and the camera, including when furniture moves. */
export function isWiderRoom(layout: HomeLayout): boolean {
  return layout.roomHalfWidth > HOME.roomHalfWidth;
}

function shift(id: SpotId): number {
  if (id === 'sofa') return -EXTRA_M;
  if (id.startsWith('bed-')) return EXTRA_M;
  return 0;
}

function widerRoom(): HomeLayout {
  const { floor, sofa } = HOME;
  const spots = { ...HOME.spots };
  for (const id of SPOT_IDS) {
    const dx = shift(id);
    if (dx) spots[id] = { ...spots[id], x: spots[id].x + dx };
  }
  const perches = HOME.perches?.map((seat) => {
    const dx = shift(seat.spot);
    return { ...seat, minX: seat.minX + dx, maxX: seat.maxX + dx };
  });
  const obstacles = HOME.obstacles.map((o) => {
    // The sofa's row, corner and seat circles all have their centres inside its box.
    const inSofa = Math.abs(o.x - sofa.centre.x) <= sofa.depth / 2 && Math.abs(o.z - sofa.centre.z) <= sofa.length / 2;
    if (inSofa) return { ...o, x: o.x - EXTRA_M };
    if (HOME.bedUnder(o, 0)) return { ...o, x: o.x + EXTRA_M };
    return o;
  });
  return {
    ...HOME, spots, perches, obstacles: [...obstacles, ...BEHIND_BOWLS],
    roomHalfWidth: HOME.roomHalfWidth + EXTRA_M,
    floor: { ...floor, minX: floor.minX - EXTRA_M, maxX: floor.maxX + EXTRA_M },
    sofa: { ...sofa, centre: { ...sofa.centre, x: sofa.centre.x - EXTRA_M } },
  };
}

// Navigation, camera and toss caches share the same plan for the whole visit.
const wider = widerRoom();

export function homeFor(features?: GameFeatures): HomeLayout {
  return features?.['home.room'] === 'wider' ? wider : HOME;
}
