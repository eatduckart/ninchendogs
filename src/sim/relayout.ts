/**
 * The floor plan can change while play goes on (G15). Time, wants, toys, bowls and every random
 * stream carry on as they are. Only a dog on its way to a place that has moved, or that it can no
 * longer walk to, lets that go and chooses again on the next step, as at the end of any routine.
 *
 * The plan itself is checked first (scenes/home/arrangement.ts): it never changes under a dog or a
 * toy, so nobody here is moved, turned or woken.
 */
import type { DogPack } from '../dogs/types';
import type { Company } from '../scenes/home/arrangement';
import type { HomeLayout } from '../scenes/home/layout';
import { HEAD_DOWN, passingSpace, spine, type Footprint } from './footprint';
import { distance } from './math';
import { reachablePoint } from './navigation';
import { mindOf, type Mind, type Routine, type SimDog } from './state';
import type { SimContext, Vec2, World } from './types';

/** The places on the floor a routine still means to go. Every other goal is worked out afresh each step. */
function ahead(r: Routine): readonly Vec2[] {
  switch (r.kind) {
    case 'wander':
    case 'approach':
    case 'space':
      return [r.goal];
    case 'rest':
      return r.goal && r.settledAt === null ? [r.goal] : [];
    case 'dodge':
      return r.points.slice(r.leg);
    case 'toy':
      return [...r.points.slice(r.leg), ...(r.detour ? [r.detour] : [])];
    default:
      return [];
  }
}

/** A game with a toy in its mouth goes on from here (fetch.ts). Anything else is chosen again. */
function letGo(r: Routine, now: number): Routine {
  return r.kind === 'toy' ? { ...r, points: [], leg: 0, detour: null } : { kind: 'idle', until: now };
}

/** On a perch the spot itself is the goal. It holds while that perch stands where it did. */
function stillThere(at: Vec2, pack: DogPack, from: HomeLayout, to: HomeLayout): boolean {
  const perch = from.perches?.find(({ spot }) => {
    const p = from.spots[spot];
    return p?.x === at.x && p.z === at.z;
  });
  if (perch) {
    const now = to.spots[perch.spot];
    return now?.x === at.x && now.z === at.z;
  }
  return distance(reachablePoint(at, pack.radius, to), at) < 1e-3;
}

/**
 * A turn beside a lying toy is seen through, as it ends facing the player and clear of the toy (brain.ts turnRoom and
 * turnPastToys). Let go part-way, the dog could stand with its back turned, or sit down over the toy. Only a step the
 * new plan has taken is looked for again.
 */
function turnOn(turn: Mind['turnStep'], pack: DogPack, layout: HomeLayout): Mind['turnStep'] {
  const open = (at: Vec2 | null | undefined): Vec2 | null => (at && distance(reachablePoint(at, pack.radius, layout), at) < 1e-3 ? at : null);
  if (turn?.over) return { ...turn, to: open(turn.to), then: open(turn.then) };
  return turn && (!turn.to || open(turn.to)) ? turn : null;
}

export function relayout(world: World, from: HomeLayout, ctx: SimContext): World {
  if (from === ctx.layout) return world;
  const dogs = { ...world.dogs };
  for (const id of world.order) {
    const dog = dogs[id], pack = ctx.packs.get(id);
    if (!dog || !pack) continue;
    const mind = mindOf(dog, world.t);
    const kept = ahead(mind.routine).every((at) => stillThere(at, pack, from, ctx.layout));
    // A way round and a wait short of a goal were worked out on the earlier floor.
    const next: Mind = {
      ...mind, via: null, stuck: null, turnStep: turnOn(mind.turnStep, pack, ctx.layout),
      routine: kept ? mind.routine : letGo(mind.routine, world.t),
    };
    dogs[id] = { ...dog, mind: next } as SimDog;
  }
  return { ...world, dogs };
}

/** A circle round each occupied cell reaches this far past its edge, and a dog keeps its radius from that. */
const EDGE_M = 0.07;
const ALONG_M = 0.08;

/** Everyone in the room as they stand, coat, head and any toy they hold included, for a change of plan to keep clear of. */
export function occupants(world: World, packs: SimContext['packs']): Pick<Company, 'dogs' | 'toys'> {
  const dogs = world.order.flatMap((id) => {
    const dog = world.dogs[id], pack = packs.get(id);
    if (!dog || !pack) return [];
    const space = passingSpace(pack, dog.holding !== null, HEAD_DOWN.has(dog.action));
    const along = ({ front, rear, halfWidth }: Omit<Footprint, 'head'>) => {
      const [a, b] = spine(dog.pos, dog.heading, { front, rear, halfWidth });
      const steps = Math.max(1, Math.ceil(distance(a, b) / ALONG_M));
      return Array.from({ length: steps + 1 }, (_, i) =>
        ({ pos: { x: a.x + (b.x - a.x) * i / steps, z: a.z + (b.z - a.z) * i / steps }, radius: halfWidth }));
    };
    return [
      { pos: dog.pos, radius: pack.radius + EDGE_M },
      ...along(space),
      ...(space.head ? along({ front: space.head.front, rear: 0, halfWidth: space.head.halfWidth }) : []),
    ];
  });
  return { dogs, toys: world.toys };
}
