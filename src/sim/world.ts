/**
 * The fixed-step simulation entry points. Pure and deterministic: the same seed, roster and
 * intents always give the same world. Nothing here reads a clock; sim time only moves when
 * stepWorld is called during play, so time away changes nothing.
 */
import { resolveAction, type DogId, type DogPack } from '../dogs/types';
import type { ToyId } from '../game/ids';
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { TOY_UNDER_ESCAPE_S } from './body';
import { stepDog } from './brain';
import { clearance, footprint, FOOTPRINT_GAP_M, gripReach, HEAD_DOWN, headSpace, wholeBody, type Placed } from './footprint';
import { applyIntent, movementStimuli, noticeStimuli, resumeServings, tryToss, type IntentEnv } from './intents';
import { distance, headingTo } from './math';
import { ALIGN_M, arrived, isFree, mealPoint, settlePoint, standOff, type Neighbour } from './navigation';
import { bowlOf, goingToBowl, toward, waitsAtBowl, waitsInWay, type Scratch } from './plan';
import { streamSeed } from './rng';
import { arcFloorPoint, flightShare } from './tossArc';
import { flightBodies, floorMotion, landingSpots, lyingToys, overLevel, rearsUp, topOf, TOY_GAP_M, TOY_SIZE_M } from './tossPath';
import { beforeMuzzle, besideToy, flightSightBodies, nudgeFlight, nudgeNoseGap, RESTING_TOY, restingToyBodies, sightBodies, TOY_NUDGE_S } from './toyBodies';
import { freshMind, mindOf, type Mind, type SimDog, type SimWorld } from './state';
import { SIM_DT, SIM_HZ, type CreateWorldOptions, type Intent, type SimContext, type ToyState, type Vec2, type World } from './types';
import { initialWants } from './wants';

/** Side by side toward the back of the rug, facing the player, clear of the bowls by the sofa. */
function startPlace(index: number, count: number, pack: DogPack, layout: HomeLayout): Vec2 {
  const rug = layout.spots.rug;
  let p = settlePoint({ x: rug.x + (index - (count - 1) / 2) * 0.6, z: rug.z - 0.25 }, pack.radius, layout);
  // Never across a bed's rim: a dog at the end of a long row steps in toward the rug's middle.
  for (let step = 0; step < 12 && layout.bedUnder(p, pack.radius); step++) {
    p = settlePoint({ x: p.x + Math.sign(rug.x - p.x) * 0.05, z: p.z }, pack.radius, layout);
  }
  return p;
}

/**
 * Each dog's favourite toy lies on the floor beside the basket at the start of a session, on the
 * side toward the room's middle (away from the sofa's hop), clear of the places by the player.
 */
/** The favourite toys lie this far apart, side by side, at the start (two of the longest toys keep clear of each other). */
const START_TOY_GAP_M = 0.26;

function startToys(roster: readonly DogId[], ctx: SimContext): Partial<Record<ToyId, ToyState>> {
  const basket = ctx.layout.spots['toy-basket'];
  const toys: Partial<Record<ToyId, ToyState>> = {};
  let n = 0;
  for (const id of roster) {
    const toy = (ctx.packs.get(id) as DogPack).preferences.favouriteToy;
    if (toys[toy]) continue;
    const want = { x: basket.x + 0.3 + n * START_TOY_GAP_M, z: basket.z + 0.08 };
    n += 1;
    let pos = settlePoint(want, 0.06, ctx.layout);
    // A bed can push a later toy back along the row. Only that toy needs
    // another place. Keep the earlier ones exactly where they settled.
    const others = lyingToys(toys, toy);
    const reach = TOY_SIZE_M[toy];
    if (others.some((t) => distance(t.pos, pos) < reach + t.reach)) {
      const widest = Math.max(reach, ...roster.map((key) => (ctx.packs.get(key) as DogPack).radius));
      let nearest = Infinity;
      for (const p of landingSpots(ctx.layout, widest)) {
        const d = distance(want, p);
        if (d >= nearest || perchHeightAt(ctx.layout, p) !== 0) continue;
        if (others.some((t) => distance(t.pos, p) < reach + t.reach + TOY_GAP_M)) continue;
        pos = p;
        nearest = d;
      }
    }
    toys[toy] = { pos, heldBy: null, inFlight: null };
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

/**
 * Who has the bowl this step: a dog already eating (or sniffing) or drinking there; else, among
 * the dogs heading for it, the nearest. Only one dog is at a bowl at a time, so two dogs never
 * crowd it together; the others wait their turn a body length back.
 */
function claimant(dogs: Readonly<Record<DogId, SimDog>>, order: readonly DogId[], kind: 'food' | 'water', bowl: Vec2): DogId | null {
  let nearest: { id: DogId; d: number } | null = null;
  for (const id of order) {
    const r = dogs[id].mind.routine;
    if (r.kind === 'food' && kind === 'food' && (r.stage === 'eat' || r.stage === 'sniff')) return id;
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
    let toy = scratch.toys[key];
    // Kept in the player's sight only until a little after it lands (toyBodies sightBodies).
    if (toy?.sight && toy.sight.until <= now) scratch.toys[key] = toy = { ...toy, sight: null };
    const f = toy?.inFlight;
    if (!toy || !f) continue;
    // Along the arc the engine draws (tossArc.ts); the toy's place is the floor under it. A toy rolled
    // back to the player's hand goes on at once into the toss that waits for it.
    const u = flightShare(f, now);
    const next = u >= 1 ? toy.then ?? null : null;
    if (next) scratch.toys[key] = { ...toy, pos: arcFloorPoint(next, flightShare(next, now)), inFlight: next, then: null };
    else scratch.toys[key] = u >= 1 ? { ...toy, pos: f.to, inFlight: null } : { ...toy, pos: arcFloorPoint(f, u) };
  }
}

/** How long a dog has to step up to a toy it sets out to nose aside before it lets it be (held up by another dog meanwhile). */
const NUDGE_APPROACH_S = 1.5;

/**
 * A dog held up right beside a toy for TOY_NUDGE_S sets out to nose it aside (Mind.nudge, carried out in
 * brain.ts): the first toy lying beside it in front of its muzzle (toyBodies beforeMuzzle), except the
 * one it is fetching, the one it has just set down, one it has just tried to, one its nose has already come
 * down to in this routine without moving it (Mind.nosed) and one the player is still watching land, which it
 * can step up to with its nose just short of it (clear of the other dogs and the furniture) and which will
 * then have clear floor to roll to off its way (toyBodies nudgeFlight).
 * Standing, its mouth empty and no one-shot playing or waiting: so the nudge is always its own nose
 * meeting the toy, never a kick in mid-step or a push with a toy already in its mouth. Null when there
 * is no such toy.
 */
function startNudge(scratch: Scratch, dog: SimDog, pack: DogPack, self: Placed, fetching: ToyId | null, others: readonly Neighbour[], radius: number, layout: HomeLayout, now: number): NonNullable<Mind['nudge']> | null {
  if (dog.mind.routine.kind === 'attend') return null;
  // A turn past a toy ends with a step off it (brain.ts turnPastToys): that comes first.
  if (dog.mind.turnStep?.over) return null;
  if (dog.posture !== 'stand' || dog.posturePhase !== null || dog.holding !== null || dog.mind.body.gesture !== null || dog.mind.body.queue.length > 0) return null;
  const was = dog.mind.nudge ?? null;
  if (was && was.stage !== 'done') return null;
  // Not while the toy it is after is still in the air: it watches that, and sees to the way once it is down.
  const chasing = fetching ? scratch.toys[fetching] : null;
  if (chasing && (chasing.inFlight || chasing.then)) return null;
  const goal = dog.mind.stuck?.goal;
  const way = goal && distance(goal, dog.pos) > 0.05 ? headingTo(dog.pos, goal) : dog.heading;
  const setDown = justSetDown(dog, now);
  const tried = was && was.until > now ? was.toy : null;
  const r = dog.mind.routine, nosed = dog.mind.nosed;
  const letBe = nosed && nosed.kind === r.kind && nosed.routineUntil === r.until ? nosed.toys : [];
  const ground = perchHeightAt(layout, dog.pos);
  for (const key of Object.keys(scratch.toys).sort() as ToyId[]) {
    const toy = scratch.toys[key];
    if (!toy || toy.heldBy !== null || toy.inFlight || key === fetching || key === setDown || key === tried || !besideToy(self, toy.pos) || !beforeMuzzle(self, toy.pos)) continue;
    if (letBe.some((n) => n.toy === key && n.at.x === toy.pos.x && n.at.z === toy.pos.z)) continue;
    // Not one the player is still watching land (ToyState.sight): stepping up to it would come between them.
    if (toy.sight && toy.sight.until > now) continue;
    // Where it stands to put its nose to the toy: a short step on, facing it, on the same floor, clear of
    // the other dogs and the furniture.
    const standAt = toward(toy.pos, dog.pos, gripReach(pack) + nudgeNoseGap(key));
    const there: Placed = { pos: standAt, heading: headingTo(standAt, toy.pos), footprint: self.footprint };
    if (!isFree(standAt, pack.radius, layout) || Math.abs(perchHeightAt(layout, standAt) - ground) > 1e-6) continue;
    if (others.some((n) => clearance({ ...there, footprint: headSpace(pack, false, true) }, n) < FOOTPRINT_GAP_M)) continue;
    // And from there, floor clear for the toy to roll to off its way.
    if (!nudgeFlight(toy.pos, there, way, others, radius, layout, now, floorMotion(key), lyingToys(scratch.toys, key), TOY_SIZE_M[key])) continue;
    return { toy: key, stage: 'approach', at: toy.pos, way, kind: dog.mind.routine.kind, routineUntil: dog.mind.routine.until, until: now + NUDGE_APPROACH_S };
  }
  return null;
}

/** Whether `at` lies on ahead of `from` on its way to `to`, rather than behind it. */
const ahead = (from: Vec2, to: Vec2, at: Vec2): boolean => (at.x - from.x) * (to.x - from.x) + (at.z - from.z) * (to.z - from.z) > 0;

/** On its way to a bowl, a dog has walked on once it is this far from where it was, at no less than half its stroll. */
const WALKED_ON_M = 0.1;
/** Another dog this near on ahead is what holds it, not the toys. */
const OTHER_AHEAD_M = 0.2;

/**
 * This way to a bowl so far (Mind.bowlTrip): how long since the dog last walked on. Edging along, rocking to and
 * fro and standing all add up, for this trip only. The count waits while it is stroked, gets up, plays a one-shot,
 * noses a toy aside, or has another dog close on ahead or pressed up against it (one of the two gives way).
 */
function tripOn(dog: SimDog, pack: DogPack, self: Placed, others: readonly Neighbour[], layout: HomeLayout, now: number): Mind['bowlTrip'] {
  const { routine: r, bowlTrip, body, nudge, pressedFor, giveWay, stuck, via, past } = dog.mind;
  // (Stepping past a toy as it waits its turn, it is on this trip until it is clear of it, however far from the bowl.)
  if (!goingToBowl(r) && !waitsInWay(r, dog.pos, layout) && !(waitsAtBowl(r) && past)) return undefined;
  const was = bowlTrip?.trip === r.until ? bowlTrip : { trip: r.until, at: dog.pos, seconds: 0, round: 0 };
  if (dog.petting || dog.posture !== 'stand' || dog.posturePhase !== null || body.gesture !== null || (nudge && nudge.stage !== 'done')) return was;
  if ((pressedFor ?? 0) > 0 || (giveWay && giveWay.until > now)) return was;
  const way = stuck?.goal ?? bowlOf(r, layout);
  if (way && others.some((n) => ahead(dog.pos, way, n.pos) && clearance(self, n) < OTHER_AHEAD_M)) return was;
  const walking = dog.speed >= pack.walkSpeed / 2, round = was.round + (walking && via ? SIM_DT : 0);
  return walking && distance(dog.pos, was.at) >= WALKED_ON_M ? { ...was, at: dog.pos, seconds: 0, round } : { ...was, seconds: was.seconds + SIM_DT, round };
}

/** Held up for TOY_UNDER_ESCAPE_S on its way to a bowl, a dog steps past the toys within this of it, until it is this much further from them again. */
const STEP_PAST_NEAR_M = 0.28;
const STEP_PAST_CLEAR_M = 0.02;

/**
 * The toys a dog on its way to a bowl, or in the way there as it waits its turn (plan.ts waitsInWay), is stepping
 * past (Mind.past): those right by it or on ahead near it once they have held it up for TOY_UNDER_ESCAPE_S on this
 * trip (tripOn), while it looked for the way round and could have nosed one aside. Each stays let be until the dog
 * is clear of it, so it goes on in one walk; the next toy it comes to starts the count again. Only on its way: at
 * its place every toy counts again, so a waiting dog never sets out over one that lies where it will wait.
 */
function stepsPast(dog: SimDog, pack: DogPack, self: Placed, toys: Scratch['toys'], layout: HomeLayout, fresh: boolean): readonly ToyId[] {
  const { routine: r, bowlTrip, stuck } = dog.mind;
  const spot = bowlOf(r, layout);
  if (!bowlTrip || !spot || dog.petting) return [];
  const past = fresh ? [] : dog.mind.past ?? [];
  const held = bowlTrip.seconds >= TOY_UNDER_ESCAPE_S;
  if (!held && past.length === 0) return [];
  // (Waiting its turn, it is on its way to its place there: Mind.stuck.)
  const waits = !goingToBowl(r);
  if (waits && !stuck) return [];
  const place = waits && stuck ? stuck.goal : pack.meal ? mealPoint(layout, spot, pack.meal.reachM, dog.pos) : standOff(layout, spot, pack.radius, dog.pos);
  if (!waits && pack.meal ? distance(dog.pos, place) <= ALIGN_M : arrived(dog.pos, place)) return [];
  return (Object.keys(toys).sort() as ToyId[]).filter((key) => {
    const toy = toys[key], was = past.includes(key);
    if (!toy || toy.heldBy !== null || toy.inFlight || !(was || held)) return false;
    const room = clearance(self, { pos: toy.pos, heading: 0, footprint: RESTING_TOY });
    if (was) return room < STEP_PAST_NEAR_M + STEP_PAST_CLEAR_M;
    // (One that would lie under it as it waits: it waits before that one.)
    if (waits && clearance({ ...self, pos: place, heading: headingTo(dog.pos, place) }, { pos: toy.pos, heading: 0, footprint: RESTING_TOY }) < FOOTPRINT_GAP_M) return false;
    return room < (ahead(dog.pos, place, toy.pos) ? STEP_PAST_NEAR_M : 2 * FOOTPRINT_GAP_M);
  });
}

/** A dog never noses aside a toy it has just set down until it has stepped this far from where it let go of it (or SET_DOWN_S has passed). */
const SET_DOWN_CLEAR_M = 0.4;

/** The toy this dog has just set down and is not yet clear of (Mind.setDown), if any. */
function justSetDown(dog: SimDog, now: number): ToyId | null {
  const s = dog.mind.setDown;
  return s && s.until > now && distance(dog.pos, s.at) < SET_DOWN_CLEAR_M ? s.toy : null;
}

/** Whether every two dogs are clear of each other, whole bodies, tail and all (footprint.ts wholeBody). */
function wholeBodiesClear(dogs: readonly SimDog[], ctx: SimContext): boolean {
  const placed = dogs.map((d): Placed => ({
    pos: d.pos, heading: d.heading,
    footprint: headSpace(wholeBody(ctx.packs.get(d.id) as DogPack), d.holding !== null, HEAD_DOWN.has(d.action) || (d.mind.body.roomWait ?? 0) > 0),
  }));
  return placed.every((a, i) => placed.slice(i + 1).every((b) => clearance(a, b) >= FOOTPRINT_GAP_M / 2));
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
    playerCareKinds: ctx.features?.['economy.wallet'] === 'on' ? [] : undefined,
    eater: claimant(dogs, order, 'food', ctx.layout.spots['food-bowl']),
    drinker: claimant(dogs, order, 'water', ctx.layout.spots['water-bowl']),
  };
  const e: IntentEnv = { ctx, now, order, dogs, scratch, stimuli: movementStimuli(dogs, order, world.t) };
  for (const intent of intents) applyIntent(e, intent);
  flyToys(scratch, now);
  // A toss that waits its turn (ToyState.asked) goes once the toy has come to rest and a way is clear;
  // a toy a dog has picked up meanwhile stays with that dog.
  for (const key of Object.keys(scratch.toys).sort() as ToyId[]) {
    const toy = scratch.toys[key];
    if (!toy?.asked) continue;
    if (toy.heldBy !== null) {
      scratch.toys[key] = { ...toy, asked: null };
      continue;
    }
    // Try once more when the wait ends, even if the next regular try would be later.
    if (toy.inFlight || now + 1e-9 < Math.min(toy.asked.tryAt, toy.asked.until ?? Infinity)) continue;
    tryToss(e, key, toy.asked);
  }
  noticeStimuli(e);
  resumeServings(e);

  // A close visit is on, with any dog: each keeps clear of the other's whole body (footprint.ts wholeBody).
  // The dog visited does so at once. The others do from the moment they are clear: one lying right beside it
  // gets up and makes room as it always does.
  const visited = (id: DogId): boolean => (dogs[id].mind.closeUntil ?? 0) > now;
  const allClear = order.some(visited) && wholeBodiesClear(order.map((id) => dogs[id]), ctx);
  const widest = Math.max(0.05, ...order.map((id) => (ctx.packs.get(id) as DogPack).radius));
  order.forEach((id, index) => {
    const others: SimDog[] = [];
    for (const o of order) if (o !== id) others.push(dogs[o]);
    let self = dogs[id];
    // A close visit just begun turns to the player afresh: how long an earlier turn had waited is no part of it.
    if (self.mind.turnHeldFor > 0 && self.mind.routine.kind === 'attend' && (world.dogs[id] as SimDog).mind.routine.kind !== 'attend') {
      self = { ...self, mind: { ...self.mind, turnHeldFor: 0 } };
    }
    const whole = allClear || visited(id);
    const packFor = (who: DogId): DogPack => { const of = ctx.packs.get(who) as DogPack; return whole ? wholeBody(of) : of; };
    const pack = packFor(id);
    const r = self.mind.routine;
    const fetching = r.kind === 'toy' ? r.toy : null;
    const placedSelf: Placed = { pos: self.pos, heading: self.heading, footprint: footprint(pack, self.holding !== null) };
    // Each other dog as it stands this step: its circle, and its long body facing its heading with its head
    // as drawn, up or down as it shows it (footprint.ts headSpace), so two heads never meet as drawn; down
    // too while it waits for room to put its head down (body.ts waitForRoom): the room it needs is kept clear.
    const otherBodies = others.map((o) => {
      const p = packFor(o.id);
      return { pos: o.pos, radius: p.radius, heading: o.heading, footprint: headSpace(p, o.holding !== null, HEAD_DOWN.has(o.action) || (o.mind.body.roomWait ?? 0) > 0), dog: true };
    });
    // Held up beside a toy: it sets out to nose the toy aside (brain.ts) and goes on afresh (its hold is over).
    const nudge = Math.max(self.mind.stuck?.seconds ?? 0, self.mind.turnHeldFor) >= TOY_NUDGE_S
      ? startNudge(scratch, self, pack, placedSelf, fetching, otherBodies, widest, ctx.layout, now)
      : null;
    if (nudge) self = { ...self, mind: { ...self.mind, stuck: null, turnHeldFor: 0, nudge } };
    // The toy it is nosing aside it steps up to, as it does to the toy it is fetching.
    const nosing = self.mind.nudge && self.mind.nudge.stage !== 'done' ? self.mind.nudge.toy : null;
    const bowlTrip = tripOn(self, pack, placedSelf, otherBodies, ctx.layout, now), sameTrip = bowlTrip?.trip === self.mind.bowlTrip?.trip;
    if (bowlTrip || self.mind.bowlTrip) self = { ...self, mind: { ...self.mind, bowlTrip } };
    const past = stepsPast(self, pack, placedSelf, scratch.toys, ctx.layout, !sameTrip);
    if (past.length > 0 || self.mind.past) self = { ...self, mind: { ...self.mind, past: past.length > 0 ? past : undefined } };
    // Then the toys (tossPath.ts, toyBodies.ts): a toy in the air is a body on the floor wherever it
    // is low enough to meet this dog, so no dog steps, turns or reaches into its way; a toy lying on
    // the floor is a small one this dog walks round; the floor between a tossed toy and the player's eye
    // stays clear until a little after it lands; and so does the floor where this dog would be seen
    // under, behind or in front of a toy still in the air. Not the toy this dog is fetching (it closes in
    // on that one once it is nearly down), nor one it is nosing aside or stepping past.
    const top = topOf(perchHeightAt(ctx.layout, self.pos), pack.model.heightM, rearsUp(self));
    const neighbours = [
      ...otherBodies,
      ...flightBodies(scratch.toys, now, overLevel(top), ctx.layout),
      ...restingToyBodies(scratch.toys, [fetching, nosing, ...past], fetching !== null),
      ...sightBodies(scratch.toys, now, top, fetching, ctx.layout),
      ...flightSightBodies(scratch.toys, now, top, fetching, ctx.layout),
    ];
    dogs[id] = stepDog(self, {
      pack, layout: ctx.layout, now, index, count: order.length, others, neighbours, scratch,
      newMoods: ctx.newMoods === true, features: ctx.features,
    });
  });

  // Retire only the pour that led to a sip. Other visits keep their place and earn progress.
  if (scratch.completedPour !== undefined) {
    for (const id of order) {
      const dog = dogs[id];
      const r = dog.mind.routine;
      if (r.kind !== 'water' || r.pouredAt !== scratch.completedPour) continue;
      dogs[id] = { ...dog, mind: { ...dog.mind, routine: { ...r, pouredAt: undefined } } };
    }
  }
  const next: SimWorld = {
    t: now, tick, dogs, order, bowls: scratch.bowls, toys: scratch.toys, events: scratch.events,
    playerCare: scratch.playerCare,
    ...(scratch.playerCareKinds && { playerCareKinds: scratch.playerCareKinds }),
  };
  return next;
}
