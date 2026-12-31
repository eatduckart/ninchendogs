/** G15. Check the complete proposed floor before changing the room. */
import type { GameFeatures } from '../../config/gates';
import { CELL_M, MAX_OWNED, MAX_PLACED, PIECES, isArrangement, isItemId, type Arrangement, type ItemId, type PieceCopy, type Placement } from '../../game/items';
import { distance } from '../../sim/math';
import { clearLine, isFree, perchEntry, reachablePoint, standOff } from '../../sim/navigation';
import { besidePlayer, inFrontOfPlayer } from '../../sim/plan';
import { lyingToys } from '../../sim/tossPath';
import type { Vec2, World } from '../../sim/types';
import { furnish } from './furnish';
import { boundsOf, gridCell, overlap, touches, within, type Bounds } from './grid';
import type { HomeLayout } from './layout';

const RADIUS = 0.22;
/**
 * From the middle of a dog at a bowl to the middle of another walking by behind it: its hind end, the gap two dogs
 * keep and half the width of the other with its ears. Measured from every pack (arrangement.test.ts).
 * These are the sizes dogs steer by (footprint.ts headSpace). A coat as drawn reaches further back.
 */
export const WALK_BY_M = 0.42;
/** The way behind the bowls goes on this far past each of them. */
const WALK_ON_M = 0.25;

export interface Company {
  readonly owned?: Readonly<Partial<Record<ItemId, { readonly count: number }>>>;
  /** Roster order. An empty room still leaves the usual two places clear. */
  readonly radii?: readonly number[];
  readonly toys?: World['toys'];
  /** Clear the whole body, including the reach of the head and any held toy. */
  readonly dogs?: readonly { readonly pos: Vec2; readonly radius: number }[];
  /** When editing a room, check the old footprint as well as the new one. */
  readonly current?: HomeLayout;
}

export type Reason = 'limit' | 'shape' | 'owned' | 'floor' | 'overlap' | 'space' | 'toy' | 'in-use' | 'company' | 'reach';
export type Check = { readonly ok: true; readonly layout: HomeLayout } | { readonly ok: false; readonly reason: Reason };
const no = (reason: Reason): Check => ({ ok: false, reason });

function playerPlaces(layout: HomeLayout, company: Company) {
  const radii = company.radii?.length ? company.radii : [RADIUS, RADIUS];
  // A smaller roster can share the same view. Keep its places clear as well.
  const places: Vec2[] = [];
  for (let count = 1; count <= radii.length; count++) {
    for (let i = 0; i < count; i++) for (const radius of new Set([...radii, RADIUS])) {
      places.push(inFrontOfPlayer(layout, radius, i, count), besidePlayer(layout, { radius }, i, count));
    }
  }
  return places;
}

function keepClear(layout: HomeLayout, company: Company): Vec2[] {
  const bowls = [layout.spots['food-bowl'], layout.spots['water-bowl']];
  return [layout.player, layout.spots.sunbeam, ...playerPlaces(layout, company),
    ...bowls.map((b) => standOff(layout, b, RADIUS, layout.player))];
}

/** Only fixed or still-authored furniture. Moved pieces are tested against one another as whole cells. */
function occupied(base: HomeLayout, b: Bounds, placed: Arrangement): boolean {
  const { centre: c, length, depth } = base.sofa;
  if (overlap(b, { minX: c.x - depth / 2, maxX: c.x + depth / 2, minZ: c.z - length / 2, maxZ: c.z + length / 2 })) return true;
  return base.obstacles.some((o) => {
    if (placed.some(({ piece }) => {
      const spot = !isItemId(piece) && base.spots[piece];
      return spot && spot.x === o.x && spot.z === o.z;
    })) return false;
    return touches(b, o, o.r);
  });
}

function changed(p: Placement, list: Arrangement): boolean {
  return !list.some((q) => p.piece === q.piece && p.copy === q.copy &&
    p.cell.x === q.cell.x && p.cell.z === q.cell.z && p.turns === q.turns);
}

function authored(base: HomeLayout, p: Pick<Placement, 'piece'>): Bounds | null {
  if (isItemId(p.piece)) return null;
  const at = base.spots[p.piece];
  if (!at) return null;
  const w = p.piece === 'rug' ? base.rug.width / 2 : p.piece === 'toy-basket' ? 0.18 : 0.4;
  const h = p.piece === 'rug' ? base.rug.depth / 2 : w;
  return { minX: at.x - w, maxX: at.x + w, minZ: at.z - h, maxZ: at.z + h };
}

/** The floor a piece takes up in this plan, or null when it is not in the room. */
export function standsAt(layout: HomeLayout, ref: PieceCopy): Bounds | null {
  const p = layout.placed?.find(({ piece, copy }) => piece === ref.piece && copy === ref.copy);
  return p ? boundsOf(layout, p) : authored(layout, ref);
}

/** Moving or returning a piece clears both footprints, even when returning to its original spot. */
function movement(base: HomeLayout, proposed: Arrangement, company: Company): Reason | null {
  const before = company.current?.placed ?? [];
  const toys = lyingToys(company.toys ?? {}, null);
  const busy = (b: Bounds) => company.dogs?.some((d) => touches(b, d.pos, d.radius));
  const check = (b: Bounds, reason: 'company' | 'in-use' = 'company') =>
    busy(b) ? reason : toys.some((t) => touches(b, t.pos, t.reach)) ? 'toy' : null;
  for (const p of before) {
    if (!changed(p, proposed)) continue;
    const occupied = check(boundsOf(base, p), 'in-use');
    if (occupied) return occupied;
    const original = authored(base, p);
    if (original && !proposed.some((q) => q.piece === p.piece)) {
      const reason = check(original);
      if (reason) return reason;
    }
  }
  for (const p of proposed) {
    if (!changed(p, before)) continue;
    const original = authored(base, p);
    if (original && !before.some((q) => q.piece === p.piece)) {
      const occupied = check(original, 'in-use');
      if (occupied) return occupied;
    }
    const reason = check(boundsOf(base, p));
    if (reason) return reason;
  }
  return null;
}

/**
 * One dog can walk by behind another at either bowl. With a piece a few centimetres too near, both are held there:
 * the one between its companion and the piece cannot go on, and the other cannot step back from its bowl.
 */
function walkBy(layout: HomeLayout): boolean {
  const [a, b] = ([layout.spots['food-bowl'], layout.spots['water-bowl']] as const).map((bowl) => {
    const at = standOff(layout, bowl, RADIUS, layout.player), far = 1 + WALK_BY_M / distance(bowl, at);
    return { x: bowl.x + (at.x - bowl.x) * far, z: bowl.z + (at.z - bowl.z) * far };
  }) as [Vec2, Vec2];
  const on = WALK_ON_M / (distance(a, b) || 1), dx = (b.x - a.x) * on, dz = (b.z - a.z) * on;
  return clearLine({ x: a.x - dx, z: a.z - dz }, { x: b.x + dx, z: b.z + dz }, RADIUS, layout);
}

function reachable(layout: HomeLayout, reserved: readonly Vec2[]): boolean {
  // Check the last leg to each destination too, including the strip narrower than one grid cell.
  const free = (at: Vec2) => isFree(at, RADIUS, layout) && clearLine(reachablePoint(at, RADIUS, layout), at, RADIUS, layout);
  if (!reserved.every(free) || !walkBy(layout)) return false;
  for (const perch of layout.perches ?? []) {
    if (!layout.spots[perch.spot]) continue;
    const at = perchEntry(layout, perch, RADIUS);
    if (!at || !free(at)) return false;
  }
  const basket = layout.spots['toy-basket'];
  return free(standOff(layout, basket, RADIUS, layout.player)) && free(layout.spots.rug);
}

export function validate(base: HomeLayout, proposal: unknown, company: Company): Check {
  return checkPlan(base, proposal, company, 'probe');
}

function checkPlan(base: HomeLayout, proposal: unknown, company: Company, mode: 'probe' | 'apply'): Check {
  if (Array.isArray(proposal) && proposal.length > MAX_PLACED) return no('limit');
  if (!isArrangement(proposal)) return no('shape');
  const reason = movement(base, proposal, company);
  if (reason) return no(reason);
  const boxes: Bounds[] = [];
  const reserved = keepClear(base, company);
  const rug = base.spots.rug;
  const textile = { minX: rug.x - base.rug.width / 2, maxX: rug.x + base.rug.width / 2,
    minZ: rug.z - base.rug.depth / 2, maxZ: rug.z + base.rug.depth / 2 };
  const windowStrip = { minX: -base.window.halfWidth, maxX: base.window.halfWidth,
    minZ: base.floor.minZ, maxZ: base.floor.minZ + CELL_M };
  for (const p of proposal) {
    if (isItemId(p.piece)) {
      const count = company.owned?.[p.piece]?.count ?? 0;
      if (!Number.isInteger(count) || count < p.copy || count > MAX_OWNED) return no('owned');
    } else if (!base.spots[p.piece]) return no('shape');
    const b = boundsOf(base, p);
    if (!within(b, base.floor)) return no('floor');
    if (boxes.some((other) => overlap(b, other)) || occupied(base, b, proposal)) return no('overlap');
    if (overlap(b, windowStrip) || reserved.some((at) => touches(b, at, RADIUS))) return no('space');
    // The existing rug runs under furniture, but two flat pieces must not cover each other.
    if (isItemId(p.piece) && !PIECES[p.piece].blocksWalking && !proposal.some((q) => q.piece === 'rug') &&
      overlap(b, textile)) return no('overlap');
    boxes.push(b);
  }
  const layout = furnish(base, proposal, mode, (next) => !proposal.length || reachable(next, reserved));
  return layout ? { ok: true, layout } : no('reach');
}

/** A place that fits, with the whole list and the floor plan it would make. */
export interface Offer {
  readonly at: Placement;
  readonly placed: Arrangement;
  readonly layout: HomeLayout;
}

/**
 * Legal moves for a single copy at its selected turn. An empty list leaves the piece in place.
 * Check the complete plan again at set-down, as the dogs and toys can move during the edit.
 */
export function destinations(base: HomeLayout, pick: Omit<Placement, 'cell'>, company: Company): readonly Placement[] {
  return offers(base, pick, company).map(({ at }) => at);
}

/** Leave the dogs and toys out of `company` to look once, then ask clearNow as they move. */
export function offers(base: HomeLayout, pick: Omit<Placement, 'cell'>, company: Company): readonly Offer[] {
  const before = company.current?.placed ?? [];
  const others = before.filter((p) => p.piece !== pick.piece || p.copy !== pick.copy);
  const { minX, maxX, minZ, maxZ } = base.floor;
  const first = gridCell(base, { x: minX + CELL_M / 2, z: minZ + CELL_M / 2 });
  const last = gridCell(base, { x: maxX - CELL_M / 2, z: maxZ - CELL_M / 2 });
  const available: Offer[] = [];
  for (let z = first.z; z <= last.z; z++) for (let x = first.x; x <= last.x; x++) {
    const p = { ...pick, cell: { x, z } };
    if (!changed(p, before)) continue;
    const placed = [...others, p];
    const check = validate(base, placed, company);
    if (check.ok) available.push({ at: p, placed, layout: check.layout });
  }
  return available;
}

/** From the side of a toy on the floor, a dog can pick it up. */
const TOY_SIDE_M = 0.32;

/**
 * Whether a plan that fits the room also suits everyone in it at this moment: nothing goes on or
 * through a dog or a toy, and afterwards each dog can walk on from where it stands and to each toy.
 */
export function clearNow(base: HomeLayout, { placed, layout }: Pick<Offer, 'placed' | 'layout'>, company: Company): Reason | null {
  const reason = movement(base, placed, company);
  if (reason) return reason;
  const before = company.current ?? base;
  const walkable = (at: Vec2, plan: HomeLayout) => isFree(at, RADIUS, plan) && clearLine(reachablePoint(at, RADIUS, plan), at, RADIUS, plan);
  const closedIn = (at: Vec2) => walkable(at, before) && !walkable(at, layout);
  if (company.dogs?.some(({ pos }) => closedIn(pos))) return 'company';
  const beside = (at: Vec2, plan: HomeLayout) => [0, 1, 2, 3, 4, 5, 6, 7].some((i) =>
    walkable({ x: at.x + TOY_SIDE_M * Math.sin(i * Math.PI / 4), z: at.z + TOY_SIDE_M * Math.cos(i * Math.PI / 4) }, plan));
  return lyingToys(company.toys ?? {}, null).some(({ pos }) => beside(pos, before) && !beside(pos, layout)) ? 'toy' : null;
}

/** The whole room in one change, or the reason it waits. The plan is the same object for an equal list. */
export function arrange(base: HomeLayout, placed: Arrangement, company: Company): Check {
  const check = checkPlan(base, placed, company, 'apply');
  if (!check.ok) return check;
  const reason = clearNow(base, { placed, layout: check.layout }, company);
  return reason ? no(reason) : check;
}

/** A room always opens as a whole. Keep its authored plan if a stored list does not fit. */
export function buildLayout(base: HomeLayout, proposal: Arrangement, company: Company, features?: GameFeatures): HomeLayout {
  if (features?.['home.arrange'] !== 'on') return base;
  const check = checkPlan(base, proposal, company, 'apply');
  return check.ok ? check.layout : company.current ?? base;
}
