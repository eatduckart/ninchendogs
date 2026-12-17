/**
 * The fixed-step simulation entry points. Pure and deterministic: the same seed, roster and
 * intents always give the same world. Nothing here reads a clock; sim time only moves when
 * stepWorld is called during play, so time away changes nothing.
 */
import { resolveAction, type DogId, type DogPack } from '../dogs/types';
import type { ToyId } from '../game/ids';
import { bedUnder, type HomeLayout } from '../scenes/home/layout';
import { stepDog } from './brain';
import { footprint } from './footprint';
import { applyIntent, movementStimuli, noticeStimuli, type IntentEnv } from './intents';
import { distance } from './math';
import { settlePoint } from './navigation';
import type { Scratch } from './plan';
import { streamSeed } from './rng';
import { flightBodies } from './tossPath';
import { freshMind, mindOf, type SimDog, type SimWorld } from './state';
import { SIM_HZ, type CreateWorldOptions, type Intent, type SimContext, type ToyState, type Vec2, type World } from './types';
import { initialWants } from './wants';

/** Side by side toward the back of the rug, facing the player, clear of the bowls by the sofa. */
function startPlace(index: number, count: number, pack: DogPack, layout: HomeLayout): Vec2 {
  const rug = layout.spots.rug;
  let p = settlePoint({ x: rug.x + (index - (count - 1) / 2) * 0.6, z: rug.z - 0.25 }, pack.radius, layout);
  // Never across a bed's rim: a dog at the end of a long row steps in toward the rug's middle.
  for (let step = 0; step < 12 && bedUnder(layout, p, pack.radius); step++) {
    p = settlePoint({ x: p.x + Math.sign(rug.x - p.x) * 0.05, z: p.z }, pack.radius, layout);
  }
  return p;
}

/**
 * Each dog's favourite toy lies on the floor beside the basket at the start of a session, on the
 * side toward the room's middle (away from the sofa's hop), clear of the places by the player.
 */
function startToys(roster: readonly DogId[], ctx: SimContext): Partial<Record<ToyId, ToyState>> {
  const basket = ctx.layout.spots['toy-basket'];
  const toys: Partial<Record<ToyId, ToyState>> = {};
  let n = 0;
  for (const id of roster) {
    const toy = (ctx.packs.get(id) as DogPack).preferences.favouriteToy;
    if (toys[toy]) continue;
    const pos = settlePoint({ x: basket.x + 0.3 + n * 0.14, z: basket.z + 0.08 }, 0.06, ctx.layout);
    toys[toy] = { pos, heldBy: null, inFlight: null };
    n += 1;
  }
  return toys;
}

export function createWorld(ctx: SimContext, opts: CreateWorldOptions): World {
  const roster = opts.roster.filter((id, i, all) => ctx.packs.has(id) && all.indexOf(id) === i);
  const toys = startToys(roster, ctx);
  // The toys lying out from the start are familiar to every dog: none of them is something new.
  const familiar = Object.keys(toys) as ToyId[];
  const dogs: Record<DogId, SimDog> = {};
  roster.forEach((id, index) => {
    const pack = ctx.packs.get(id) as DogPack;
    dogs[id] = {
      id,
      pos: startPlace(index, roster.length, pack, ctx.layout),
      heading: 0,
      speed: 0,
      action: resolveAction(pack, 'idle'),
      actionStartedAt: 0,
      posturePhase: null,
      posture: 'stand',
      mood: 'content',
      wants: initialWants(),
      attentive: 0,
      lookAt: null,
      holding: null,
      petting: null,
      rng: streamSeed(opts.seed >>> 0, `dog:${id}`),
      // Staggered first decisions so dogs never move in lockstep.
      mind: freshMind({ kind: 'idle', until: 0.8 + index * 0.6 }, familiar),
    };
  });
  const world: SimWorld = {
    t: 0,
    tick: 0,
    dogs,
    order: roster,
    bowls: { food: null, foodLeft: 0, water: 1 },
    toys,
    events: [],
  };
  return world;
}

/** A dog that has just turned away from the food still holds the bowl until it is this far off. */
const HANDOVER_M = 0.5;

/**
 * Who has the bowl this step: a dog already eating (or sniffing) or drinking there, or one that
 * has just turned away from the food and is still beside it; else, among the dogs heading for
 * it, the nearest. Only one dog is at a bowl at a time, so two dogs never crowd it together; the
 * others wait their turn a body length back.
 */
function claimant(dogs: Readonly<Record<DogId, SimDog>>, order: readonly DogId[], kind: 'food' | 'water', bowl: Vec2): DogId | null {
  let nearest: { id: DogId; d: number } | null = null;
  for (const id of order) {
    const r = dogs[id].mind.routine;
    if (r.kind === 'food' && kind === 'food' && (r.stage === 'eat' || r.stage === 'sniff')) return id;
    if (r.kind === 'food' && kind === 'food' && r.stage === 'hopeful' && distance(dogs[id].pos, bowl) < HANDOVER_M) return id;
    if (r.kind === 'water' && kind === 'water' && r.stage === 'drink') return id;
    const heading = (r.kind === 'food' && kind === 'food') || (r.kind === 'water' && kind === 'water');
    if (!heading || r.stage !== 'go') continue;
    const d = distance(dogs[id].pos, bowl);
    if (!nearest || d < nearest.d) nearest = { id, d };
  }
  return nearest?.id ?? null;
}

function flyToys(scratch: Scratch, now: number): void {
  for (const key of Object.keys(scratch.toys) as ToyId[]) {
    const toy = scratch.toys[key];
    const f = toy?.inFlight;
    if (!toy || !f) continue;
    const u = f.duration > 0 ? Math.min(1, (now - f.startedAt) / f.duration) : 1;
    scratch.toys[key] = u >= 1
      ? { ...toy, pos: f.to, inFlight: null }
      : { ...toy, pos: { x: f.from.x + (f.to.x - f.from.x) * u, z: f.from.z + (f.to.z - f.from.z) * u } };
  }
}

/** Advances exactly SIM_DT. `events` on the result hold only this step's events. */
export function stepWorld(world: World, intents: readonly Intent[], ctx: SimContext): World {
  const tick = world.tick + 1;
  // Derived from the tick so long sessions never accumulate rounding drift.
  const now = tick / SIM_HZ;
  const order = world.order.filter((id) => world.dogs[id] !== undefined && ctx.packs.has(id));
  const dogs: Record<DogId, SimDog> = {};
  for (const id of order) {
    const dog = world.dogs[id];
    dogs[id] = (dog as Partial<SimDog>).mind ? (dog as SimDog) : { ...dog, mind: mindOf(dog, world.t) };
  }
  const scratch: Scratch = {
    bowls: world.bowls,
    toys: { ...world.toys },
    events: [],
    eater: claimant(dogs, order, 'food', ctx.layout.spots['food-bowl']),
    drinker: claimant(dogs, order, 'water', ctx.layout.spots['water-bowl']),
  };
  const e: IntentEnv = { ctx, now, order, dogs, scratch, stimuli: movementStimuli(dogs, order, world.t) };
  for (const intent of intents) applyIntent(e, intent);
  flyToys(scratch, now);
  noticeStimuli(e);

  // A toy in the air is a body on the floor too (tossPath.ts), so no dog steps, turns or reaches into its way.
  const flights = flightBodies(scratch.toys);
  order.forEach((id, index) => {
    const others: SimDog[] = [];
    for (const o of order) if (o !== id) others.push(dogs[o]);
    // Each other dog as it stands this step: its circle, and its long body facing its heading.
    const neighbours = [
      ...others.map((o) => {
        const pack = ctx.packs.get(o.id) as DogPack;
        return { pos: o.pos, radius: pack.radius, heading: o.heading, footprint: footprint(pack, o.holding !== null) };
      }),
      ...flights,
    ];
    dogs[id] = stepDog(dogs[id], {
      pack: ctx.packs.get(id) as DogPack, layout: ctx.layout, now, index, count: order.length, others, neighbours, scratch,
      newMoods: ctx.newMoods === true,
      careBoost: ctx.careBoost !== false,
    });
  });

  const next: SimWorld = { t: now, tick, dogs, order, bowls: scratch.bowls, toys: scratch.toys, events: scratch.events };
  return next;
}
