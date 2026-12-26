import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { activeHabit, MOOD_IDS, type DogPack } from '../dogs/types';
import { WANT_IDS } from '../game/ids';
import { gestureSeconds } from './body';
import { comfortRadius } from './brain';
import { clearance, FOOTPRINT_GAP_M, HEAD_DOWN, headSpace, withHead } from './footprint';
import { angleDelta, distance, headingTo } from './math';
import { ALIGN_RAD, footprintsAllow, isFree } from './navigation';
import { viewerPoint } from './plan';
import type { Routine, SimDog } from './state';
import { fakeContext, fakePack, randomPlay, runFor } from './testing';
import { restingToyBodies } from './toyBodies';
import { SIM_DT, SIM_HZ, WANT_CAP, type Intent, type World } from './types';
import { createWorld, stepWorld } from './world';

const views = ['close-up', 'close-up-expressions'] as const;
const close = (packs: readonly DogPack[], view: typeof views[number] = 'close-up') =>
  fakeContext(packs, { features: { 'home.closeUp': view } });
const first = (w: World) => w.dogs[w.order[0]!] as SimDog;
const attend = (dog: string): Intent => ({ kind: 'attend', dog });
const stroke = (dog: string, phase: 'start' | 'move' | 'end'): Intent =>
  ({ kind: 'pet', dog, phase, region: 'head', strokeSpeed: 90 });

function visitInputs(dog: string, index: number, t: number): Intent[] {
  const inputs: Intent[] = [];
  if (t === 0) {
    inputs.push(attend(dog));
    if (index % 2 === 0) inputs.push({ kind: 'tap-dog', dog });
  }
  if (t <= 6 * SIM_HZ && t % 15 === 0) {
    inputs.push({ kind: 'pet', dog, phase: t === 0 ? 'start' : t === 6 * SIM_HZ ? 'end' : 'move',
      region: index % 2 ? 'back' : 'head', strokeSpeed: index % 2 ? 0 : 80 });
  }
  return inputs;
}

function visiting(packs: readonly DogPack[], routine: Routine = { kind: 'idle', until: 1 }): World {
  const w = createWorld(close(packs), { seed: 7, roster: packs.map((p) => p.id) });
  const dog = first(w);
  return { ...w, toys: {}, dogs: { ...w.dogs, [dog.id]: {
    ...dog, pos: { x: 0, z: 0.36 }, heading: 0, mind: { ...dog.mind, routine },
  } } };
}

// Seed 12 at 149 s, before #111. Turning during a sniff at 60.75 s now changes the route
// to visit five. Keep that natural run below as well as this approach to the sunbeam.
// The companion's random stream and wants let it choose its next rest for itself.
function approachingPair(w: World): World {
  const start = 149;
  const a = first(w), b = w.dogs[w.order[1]!] as SimDog;
  const visitor: SimDog = {
    ...a, pos: { x: 0.443358, z: -0.488996 }, heading: 2.024553,
    action: 'look_around', actionStartedAt: start - 56 / SIM_HZ,
    mind: { ...a.mind, routine: { kind: 'idle', until: start + 94 / SIM_HZ },
      body: { gesture: 'look_around', queue: [], until: start + 124 / SIM_HZ, contactAt: start + 124 / SIM_HZ } },
  };
  const companion: SimDog = {
    ...b, pos: { x: -0.024495, z: -0.677684 }, heading: -2.881682, speed: 0.066045,
    action: 'walk', actionStartedAt: start - 77 / SIM_HZ, rng: 2418319335,
    wants: { snack: 0.369, drink: 0.2345, attention: 0.0175, play: 0.2395, rest: 0.023583, tidy: 0 },
    mind: { ...b.mind, crowdedFor: 43 / SIM_HZ, routine: {
      kind: 'rest', posture: 'lie', goal: { x: 0.45, z: -0.55 }, facing: -0.30092,
      hold: 17.605806, settledAt: start - 278 / SIM_HZ, until: start + 32.972472,
    } },
  };
  return { ...w, t: start, tick: start * SIM_HZ, dogs: { [a.id]: visitor, [b.id]: companion } };
}

describe('settling with the player in close-up', () => {
  it.each(views)('stays through a long stroke and returns to its plans about 20 s after release in %s', (view) => {
    for (const pack of DOG_PACKS) {
      const id = pack.id, ctx = close([pack], view);
      const start = visiting([pack], { kind: 'wander', goal: { x: 0.9, z: 0.5 }, then: 'look', until: 8 });
      const entered = stepWorld(start, [attend(id)], ctx);
      expect(first(entered).mind.routine.kind).toBe('attend');
      expect(first(entered).rng).toBe(first(start).rng);
      expect(entered.playerCare ?? 0).toBe(0);
      let travel = 0;
      const measure = (_: World, w: World) => { travel = Math.max(travel, distance(first(w).pos, first(start).pos)); };
      const touching = runFor(entered, ctx, 24, (w) => w === entered ? [stroke(id, 'start')] :
        w.tick % 12 === 0 ? [stroke(id, 'move')] : [], measure);
      expect(touching.events.filter((e) => e.kind === 'petted')).toHaveLength(1);
      expect(first(touching.world).petting?.region).toBe('head');
      const lifted = stepWorld(touching.world, [stroke(id, 'end')], ctx);
      expect(first(lifted).petting).toBeNull();
      const staying = runFor(lifted, ctx, 19.95, undefined, measure).world;
      expect(first(staying).mind.routine.kind).toBe('attend');
      expect(travel).toBeLessThan(0.001);
      const free = runFor(staying, ctx, 0.1).world;
      expect(first(free).mind.routine.kind).not.toBe('attend');
      // The camera still follows. Another stroke can begin without entering the view again.
      const again = stepWorld(free, [stroke(id, 'start')], ctx);
      expect(first(again).mind.routine.kind).toBe('attend');
    }
  });

  describe('a hand resting by a tucked paw', () => {
    const pack = fakePack('a', 'steady', {
      habits: [{ kind: 'paw-grumble' }], sounds: { greet: 'huff', grumble: 'huff' },
    });
    const paw = (phase: 'start' | 'move' | 'end'): Intent =>
      ({ kind: 'pet', dog: pack.id, phase, region: 'paws', strokeSpeed: 0 });
    function atFifteen(view: 'room' | typeof views[number]) {
      const ctx = fakeContext([pack], { features: { 'home.closeUp': view } });
      const w = visiting([pack], { kind: 'idle', until: 90 });
      const tap: Intent = { kind: 'tap-dog', dog: pack.id };
      const start = stepWorld(w, [attend(pack.id), tap], ctx);
      // First contact 15 seconds after entry, then one move a second for a resting hand.
      const ready = runFor(start, ctx, 15 - SIM_DT).world;
      const hold = (seconds: number) => runFor(ready, ctx, seconds, (w) =>
        w === ready ? [paw('start')] : (w.tick - ready.tick) % SIM_HZ === 0 ? [paw('move')] : []);
      return { ctx, ready, hold };
    }

    it.each(['room', ...views] as const)('sits with one soft cue and keeps the next stroke in %s', (view) => {
      const { ctx, hold } = atFifteen(view);
      const held = hold(3);
      expect(held.events.filter((e) => e.kind === 'cue' && e.cue === 'huff')).toHaveLength(1);
      expect(held.events.filter((e) => e.kind === 'habit' && e.habit === 'paw-grumble')).toHaveLength(1);
      expect(held.events.some((e) => e.kind === 'petted' || e.kind === 'care')).toBe(false);
      expect(first(held.world).posture).toBe('sit');
      expect(first(held.world).mind.routine.kind).toBe('rest');
      const lifted = stepWorld(held.world, [paw('end')], ctx);
      if (view === 'room') expect(first(lifted).mind.closeUntil).toBeUndefined();
      const next = stepWorld(lifted, [paw('start')], ctx);
      expect(first(next).petting?.region).toBe('back');
      expect(next.playerCare).toBe(1);
      expect(next.events.some((e) => e.kind === 'habit')).toBe(false);
    });

    it.each(views)('dates the rest of the stay from a lift at 19 seconds in %s', (view) => {
      const { ctx, ready, hold } = atFifteen(view);
      const start = hold(SIM_DT).world;
      expect.soft(first(start).mind.closeUntil).toBeCloseTo(start.t + 20, 6);
      const held = hold(4);
      const lifted = stepWorld(held.world, [paw('end')], ctx);
      expect(first(lifted).petting).toBeNull();
      expect(first(lifted).mind.closeUntil).toBeCloseTo(lifted.t + 20, 6);
      const trailing = stepWorld(lifted, [paw('end')], ctx);
      expect(first(trailing).mind.closeUntil).toBe(first(lifted).mind.closeUntil);
      const stay = runFor(lifted, ctx, 19.95).world;
      expect(first(stay).mind.routine.kind).toBe('attend');
      expect(first(stay).pos).toEqual(first(ready).pos);
      expect(first(runFor(stay, ctx, 0.1).world).mind.routine.kind).not.toBe('attend');
    });

    it.each(views)('keeps a quiet hand from second 15 past second 20 in %s', (view) => {
      const { ctx, ready, hold } = atFifteen(view);
      const held = hold(5.5);
      const dog = first(held.world);
      expect(dog.mind.closeUntil).toBeCloseTo(ready.t + SIM_DT + 5 + 20, 6);
      expect(dog.pos).toEqual(first(ready).pos);
      expect(dog.posture).toBe('sit');
      expect(held.events.some((e) => e.kind === 'care')).toBe(false);
      const lifted = stepWorld(held.world, [paw('end')], ctx);
      expect(first(lifted).mind.closeUntil).toBeCloseTo(lifted.t + 20, 6);
    });
  });

  describe('a tucked paw with both dogs home', () => {
    const visitor = DOG_PACKS.find((p) => activeHabit(p, 'paw-grumble'))!;
    const companion = DOG_PACKS.find((p) => p !== visitor)!;
    const here = { x: 0, z: 0.2 };
    const guest = (w: World) => w.dogs[visitor.id] as SimDog;
    const other = (w: World) => w.dogs[companion.id] as SimDog;

    function seated(view: typeof views[number], routine: Routine, heading = 0) {
      const ctx = close(DOG_PACKS, view);
      const w = createWorld(ctx, { seed: 7, roster: DOG_PACKS.map((p) => p.id) });
      const spot = ctx.layout.spots.sunbeam, a = guest(w), b = other(w);
      const idle = { kind: 'idle', until: 60 } as const;
      // The first stream notices a companion setting off. The second picks the sunbeam for a rest.
      const start: World = { ...w, toys: {}, dogs: {
        [a.id]: { ...a, pos: spot, heading: headingTo(spot, viewerPoint(ctx.layout)), rng: 7, mind: { ...a.mind, routine: idle } },
        [b.id]: { ...b, pos: here, heading, rng: 1, mind: { ...b.mind, routine: idle } },
      } };
      // On entry send attend before a first touch in the same step.
      const visit = runFor(start, ctx, 1.5, (s) => s === start ? [
        attend(a.id), { kind: 'pet', dog: a.id, phase: 'start', region: 'paws', strokeSpeed: 0 },
      ] : []);
      expect(visit.events.filter((e) => e.kind === 'habit' && e.habit === 'paw-grumble')).toHaveLength(1);
      expect(visit.events.some((e) => e.kind === 'care')).toBe(false);
      expect(guest(visit.world)).toMatchObject({ posture: 'sit', posturePhase: 'hold', mind: { tuckedTouch: true } });
      const ready = other(visit.world);
      const next: SimDog = { ...ready, mind: { ...ready.mind, routine } };
      return { ctx, world: { ...visit.world, dogs: { ...visit.world.dogs, [b.id]: next } } };
    }

    it.each(views)('keeps the sit as the companion sets off in %s', (view) => {
      const { ctx, world } = seated(view, { kind: 'wander', goal: { x: 0, z: 0.7 }, then: 'sniff', until: 10 });
      const walking = stepWorld(world, [], ctx);
      expect(other(walking).mind.startedMovingAt).toBe(walking.t);
      const together = runFor(walking, ctx, 1).world;
      expect(guest(together).mind.routine.kind).toBe('rest');
      expect(guest(together).posture).toBe('sit');
      expect(guest(together).rng).toBe(guest(world).rng);
      expect(guest(together).pos).toEqual(guest(world).pos);
    });

    it.each(views)('turns side-on before the companion looks around during the sit in %s', (view) => {
      const { ctx, world } = seated(view, { kind: 'wander', goal: here, then: 'look', until: 10 }, Math.PI);
      let looking = 0;
      runFor(world, ctx, 4, undefined, (_, w) => {
        const dog = other(w);
        if (dog.mind.body.gesture !== 'look_around') return;
        if (looking === 0) {
          expect(guest(w).posture).toBe('sit');
          const off = angleDelta(headingTo(dog.pos, viewerPoint(ctx.layout)), dog.heading);
          expect(Math.abs(off)).toBeLessThanOrEqual(80 * Math.PI / 180 + ALIGN_RAD);
        }
        looking++;
      });
      expect(looking).toBe(gestureSeconds(companion, 'look_around') * SIM_HZ);
    });

    it.each(views)('keeps the companion clear of the visit when choosing a rest in %s', (view) => {
      const { ctx, world } = seated(view, { kind: 'idle', until: 1.5 });
      const chosen = stepWorld(world, [], ctx);
      expect(other(chosen).mind.routine).toMatchObject({ kind: 'rest', posture: 'lie', goal: null });
      expect(distance(other(chosen).pos, guest(chosen).pos)).toBeGreaterThan(comfortRadius(companion));
    });

    it.each(views)('keeps the sit as part of the visit after the hand lifts in %s', (view) => {
      const { ctx, world } = seated(view, { kind: 'wander', goal: { x: 0, z: 0.7 }, then: 'sniff', until: 10 });
      const lifted = stepWorld(world, [{ kind: 'pet', dog: visitor.id, phase: 'end', region: 'paws', strokeSpeed: 0 }], ctx);
      expect(guest(lifted).mind.tuckedTouch).toBe(false);
      expect(other(lifted).mind.startedMovingAt).toBe(lifted.t);
      const together = runFor(lifted, ctx, 1).world;
      expect(guest(together).mind.routine.kind).toBe('rest');
      expect(guest(together).posture).toBe('sit');
      expect(guest(together).rng).toBe(guest(world).rng);
      // The stay itself is dated by the lift, and by nothing after it.
      expect(guest(together).mind.closeUntil).toBeCloseTo(lifted.t + 20, 6);
    });

    it.each(views)('turns side-on before the companion looks around after the hand lifts in %s', (view) => {
      const { ctx, world } = seated(view, { kind: 'wander', goal: here, then: 'look', until: 10 }, Math.PI);
      const lifted = stepWorld(world, [{ kind: 'pet', dog: visitor.id, phase: 'end', region: 'paws', strokeSpeed: 0 }], ctx);
      let looking = 0;
      runFor(lifted, ctx, 4, undefined, (_, w) => {
        const dog = other(w);
        if (dog.mind.body.gesture !== 'look_around') return;
        const off = angleDelta(headingTo(dog.pos, viewerPoint(ctx.layout)), dog.heading);
        if (looking++ === 0) expect(Math.abs(off)).toBeLessThanOrEqual(80 * Math.PI / 180 + ALIGN_RAD);
      });
      expect(looking).toBeGreaterThan(0);
    });

    it.each(views)('answers a fresh toss during the sit in %s', (view) => {
      const { ctx, world } = seated(view, { kind: 'idle', until: 60 });
      const toss = stepWorld(world, [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.84, z: 0.48 } }], ctx);
      expect(guest(toss).mind.routine).toMatchObject({ kind: 'toy', toy: 'ball', stage: 'chase' });
      expect(other(toss).mind.tossWatch?.toy).toBe('ball');
    });
  });

  it('wakes brightly on a tap or the start of a stroke and finishes getting up in place', () => {
    for (const pack of DOG_PACKS) {
      const ctx = close([pack]), id = pack.id;
      const start = visiting([pack], { kind: 'rest', posture: 'nap', goal: null, facing: 0, hold: 45, settledAt: null, until: 60 });
      const nap = runFor(start, ctx, 6).world;
      expect(first(nap).posture).toBe('nap');
      expect(first(nap).posturePhase).toBe('hold');
      const tap: Intent = { kind: 'tap-dog', dog: id };
      for (const entry of [[attend(id), tap], [tap, attend(id)], [attend(id), stroke(id, 'start')], [attend(id)]]) {
        const awake = stepWorld(nap, entry, ctx);
        expect(first(awake).mind.routine.kind).toBe('attend');
        expect(first(awake).mood).toBe('happy');
        expect(first(awake).posturePhase).toBe('exit');
        const { world: up, events } = runFor(awake, ctx, 6);
        expect(first(up).posture).toBe('stand');
        expect(first(up).pos).toEqual(first(nap).pos);
        expect(first(up).lookAt).toBe('player');
        expect(first(up).petting).toBeNull();
        expect(events.some((e) => e.kind === 'greet')).toBe(false);
      }
    }
  });

  it('makes room after sustained crowding and answers a fresh call', () => {
    const a = fakePack('a', 'food-lover'), b = fakePack('b', 'picky');
    const ctx = close([a, b]), w = visiting([a, b]), other = w.dogs.b as SimDog;
    const near = { ...other, pos: { x: 0.55, z: 0.36 }, heading: 0,
      mind: { ...other.mind, routine: { kind: 'idle', until: 30 } as const } };
    const start = stepWorld({ ...w, dogs: { a: first(w), b: near } }, [attend(a.id)], ctx);
    expect(first(runFor(start, ctx, 1.8).world).mind.routine.kind).toBe('attend');
    const apart = runFor(start, ctx, 2.4).world;
    expect(first(apart).mind.routine.kind).toBe('space');
    expect(distance(first(apart).pos, near.pos)).toBeGreaterThan(0.55);
    const stroked = runFor(start, ctx, 2.4, (w) => [stroke(a.id, w === start ? 'start' : 'move')]).world;
    expect(first(stroked).mind.routine.kind).toBe('space');
    expect(distance(first(stroked).pos, near.pos)).toBeGreaterThan(0.55);
    const solo = close([a]);
    const entry = stepWorld(visiting([a]), [attend(a.id)], solo);
    const answer = runFor(entry, solo, 8, (w) => w === entry ? [{ kind: 'call', dog: a.id }] : []);
    expect(answer.events.filter((e) => e.kind === 'greet')).toHaveLength(1);
  });

  it('keeps a tap warm and lets a carried toy settle without beginning another game', () => {
    const a = fakePack('a', 'picky', { habits: [{ kind: 'keep-away' }] });
    const ctx = close([a]);
    const start = visiting([a]);
    let w = stepWorld(start, [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.5, z: -0.6 } }], ctx);
    for (let i = 0; i < 12 * SIM_HZ; i++) {
      const r = first(w).mind.routine;
      if (first(w).holding === 'ball' && r.kind === 'toy' && (r.stage === 'carry' || r.stage === 'slip')) break;
      w = stepWorld(w, [], ctx);
    }
    const tap: Intent = { kind: 'tap-dog', dog: a.id };
    expect(stepWorld(w, [tap], fakeContext([a])).events.some((e) => e.kind === 'habit' && e.habit === 'keep-away')).toBe(true);
    for (const inputs of [[tap, attend(a.id)], [attend(a.id), tap]]) {
      const entered = stepWorld(w, inputs, ctx);
      expect(first(entered).attentive).toBeGreaterThan(first(w).attentive);
      expect(entered.events.some((e) => e.kind === 'habit' && e.habit === 'keep-away')).toBe(false);
      const after = runFor(entered, ctx, 4).world;
      expect(first(after).holding).toBeNull();
      expect(after.toys.ball?.heldBy).toBeNull();
      expect(first(after).mind.routine.kind).toBe('attend');
    }
  });

  it('keeps the stay when a companion moves, and watches a fresh toss to the companion', () => {
    const a = fakePack('a', 'steady', { personality: { ...fakePack('a').personality, playfulness: 0, focus: 0 } });
    const b = fakePack('b', 'picky');
    const ctx = close([a, b]);
    const start = stepWorld(createWorld(ctx, { seed: 2, roster: ['a', 'b'] }), [attend('a')], ctx);
    const other = start.dogs.b as SimDog;
    const moving = { ...other, mind: { ...other.mind, startedMovingAt: start.t } };
    const seen = stepWorld({ ...start, dogs: { a: first(start), b: moving } }, [], ctx);
    expect(first(seen).mind.routine.kind).toBe('attend');
    expect(first(seen).rng).toBe(first(start).rng);
    const tossed = stepWorld(seen, [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.55, z: 0.3 } }], ctx);
    expect((tossed.dogs.b as SimDog).mind.routine.kind).toBe('toy');
    expect(first(tossed).mind.tossWatch?.toy).toBe('ball');
  });

  it('keeps a sip or a mouthful already begun, then settles gently with the player', () => {
    const a = fakePack('a', 'food-lover'), ctx = close([a]);
    for (const kind of ['eat', 'drink'] as const) {
      const start = visiting([a]);
      const dog = first(start);
      let w = stepWorld({ ...start, dogs: { a: { ...dog, wants: { ...dog.wants, drink: 0.6 } } } }, [
        kind === 'eat' ? { kind: 'serve-food', food: a.preferences.favouriteFood } : { kind: 'serve-water' },
      ], ctx);
      for (let i = 0; i < 12 * SIM_HZ && !w.events.some((e) => e.kind === kind); i++) w = stepWorld(w, [], ctx);
      expect(w.events.some((e) => e.kind === kind)).toBe(true);
      const entry = stepWorld(w, [attend('a')], ctx);
      expect(first(entry).mind.routine.kind).toBe(kind === 'eat' ? 'food' : 'water');
      const after = runFor(entry, ctx, 10);
      expect(after.events.some((e) => e.kind === kind)).toBe(false);
      expect(first(after.world).mind.routine.kind).toBe('attend');
    }
  });

  it('opens space on the player’s side and finishes the step before returning to its plans', () => {
    const ctx = close(DOG_PACKS), roster = DOG_PACKS.map((p) => p.id);
    const dog = roster[1]!, companion = roster[0]!;
    const enter = Math.round(3.7 * SIM_HZ);
    let moved = 0, closer = 0, clear = false;
    const visit = runFor(createWorld(ctx, { seed: 7, roster }), ctx, 23.7, (w) =>
      w.tick === enter ? [attend(dog)] : [], (before, after) => {
      const d = after.dogs[dog] as SimDog;
      if (after.tick <= enter || d.mind.routine.kind !== 'space') return;
      const from = before.dogs[dog]!.pos, other = before.dogs[companion]!.pos;
      moved += distance(from, d.pos);
      closer += Math.max(0, distance(from, other) - distance(d.pos, other));
      clear ||= distance(d.pos, other) >= comfortRadius(DOG_PACKS[1]!);
    });
    expect(moved).toBeGreaterThan(0.05);
    expect(closer).toBeLessThan(1e-6);
    expect(clear).toBe(true);
    expect((visit.world.dogs[dog] as SimDog).mind.routine.kind).toBe('attend');
  });

  // Five visits per seed, including the full time after the last lift. Count
  // every step from entry, including getting up, a pickup and giving room.
  it.each(views)('turns to the player and times the stay from each lift across sixty visits in %s', (view) => {
    const ctx = close(DOG_PACKS, view), roster = DOG_PACKS.map((p) => p.id);
    const space = (dog: SimDog) => ({
      pos: dog.pos, heading: dog.heading,
      footprint: headSpace(ctx.packs.get(dog.id)!, dog.holding !== null, HEAD_DOWN.has(dog.action)),
    });
    let longest = 0, visits = 0, pickups = 0, nearest = Infinity;
    for (let seed = 1; seed <= 12; seed++) {
      let w = createWorld(ctx, { seed, roster });
      for (let index = 0; index < 5; index++) {
        const dog = roster[(seed + index) % roster.length]!;
        const start = (5 + 36 * index) * SIM_HZ;
        while (w.tick < start) w = stepWorld(w, [], ctx);
        const reaching = (w.dogs[dog] as SimDog).mind.body.gesture === 'pickup' && !w.dogs[dog]!.holding;
        let away = 0, picked = false, placed = false;
        for (let t = 0; t <= 26 * SIM_HZ; t++) {
          w = stepWorld(w, visitInputs(dog, index, t), ctx);
          const d = w.dogs[dog] as SimDog;
          nearest = Math.min(nearest, clearance(space(first(w)), space(w.dogs[roster[1]!] as SimDog)));
          picked ||= w.events.some((e) => e.kind === 'pickup' && e.dog === dog);
          placed ||= w.events.some((e) => e.kind === 'drop' && e.dog === dog);
          const off = Math.abs(angleDelta(headingTo(d.pos, viewerPoint(ctx.layout)), d.heading));
          away = off > 110 * Math.PI / 180 ? away + 1 : 0;
          longest = Math.max(longest, away);
          if (t === 6 * SIM_HZ) {
            expect(d.petting).toBeNull();
            expect(d.mind.closeUntil).toBeCloseTo(w.t + 20, 6);
            if (reaching) {
              expect(picked && placed).toBe(true);
              expect(d.holding).toBeNull();
              pickups++;
            }
          }
        }
        expect((w.dogs[dog] as SimDog).mind.routine.kind).not.toBe('attend');
        visits++;
      }
    }
    expect(longest * SIM_DT).toBeLessThanOrEqual(3.5);
    // Same head space and millimetre tolerance as heads.test.ts.
    expect(nearest).toBeGreaterThanOrEqual(FOOTPRINT_GAP_M - 0.001);
    expect(visits).toBe(60);
    expect(pickups).toBeGreaterThan(0);
  }, 45_000);

  it.each(['room', ...views] as const)('keeps the companion in view through the Pet key visit in %s', (view) => {
    const ctx = fakeContext(DOG_PACKS, { features: { 'home.closeUp': view } });
    const roster = DOG_PACKS.map((p) => p.id);
    const dog = roster[1]!, start = 62.25 * SIM_HZ;
    let w = createWorld(ctx, { seed: 80, roster });
    let away = 0, longest = 0, contact = 0, looking = 0;
    while (w.tick < 88 * SIM_HZ) {
      const t = w.tick - start, inputs: Intent[] = [];
      if (w.tick === 0) for (const dog of roster) inputs.push({ kind: 'call', dog });
      if (t === 0 && view !== 'room') inputs.push(attend(dog));
      if (t === 90 || t === 180) {
        inputs.push({ kind: 'pet', dog, phase: t === 90 ? 'start' : 'end', region: 'back', strokeSpeed: 120 });
      }
      w = stepWorld(w, inputs, ctx);
      if (w.tick < 60 * SIM_HZ) continue;
      if (w.dogs[dog]!.petting) contact++;
      const companion = first(w);
      // In this visit a short coast in idle led straight into a look around.
      // Count both, including the first 31 steps while the position still changes.
      const walking = companion.action === 'walk' || companion.action === 'trot' || companion.action === 'run';
      const off = Math.abs(angleDelta(headingTo(companion.pos, viewerPoint(ctx.layout)), companion.heading));
      if (w.t >= 73 && w.t < 78 && companion.mind.body.gesture === 'look_around') {
        if (!looking && view !== 'room') expect(off).toBeLessThanOrEqual(80 * Math.PI / 180 + ALIGN_RAD);
        looking++;
      }
      away = !walking && off > 110 * Math.PI / 180 ? away + 1 : 0;
      longest = Math.max(longest, away);
    }
    expect(contact).toBe(90);
    if (view === 'room') expect(longest).toBe(24);
    else expect(looking).toBe(3 * SIM_HZ);
    expect(longest).toBeLessThanOrEqual(3.5 * SIM_HZ);
  });

  it.each(views.flatMap((view) => [
    { view, seed: 7, visit: 3, moment: 'giving room' },
    { view, seed: 4, visit: 4, moment: 'watching the visitor' },
  ]))('keeps the companion in view through a look around and $moment in $view', ({ view, seed, visit }) => {
    const ctx = close(DOG_PACKS, view), roster = DOG_PACKS.map((p) => p.id);
    const index = visit - 1, start = (5 + index * 36) * SIM_HZ, viewer = viewerPoint(ctx.layout);
    const visitor = roster[1]!;
    let w = createWorld(ctx, { seed, roster });
    let contact = 0, looking = 0, away = 0, longest = 0, beside = false, watching = false;
    while (w.tick <= start + 26 * SIM_HZ) {
      const current = Math.floor((w.tick - 5 * SIM_HZ) / (36 * SIM_HZ));
      const t = w.tick - (5 + current * 36) * SIM_HZ;
      const dog = roster[(seed + current) % roster.length]!;
      w = stepWorld(w, current < 0 ? [] : visitInputs(dog, current, t), ctx);
      if (current !== index) continue;
      const d = w.dogs[visitor] as SimDog;
      if (d.petting) contact++;
      if (t === 6 * SIM_HZ) expect(d.mind.closeUntil).toBeCloseTo(w.t + 20, 6);
      const companion = first(w);
      if (companion.mind.body.gesture === 'look_around') {
        looking++;
        beside ||= d.mind.routine.kind === 'space';
        watching ||= companion.mind.routine.kind === 'watch' && companion.mind.routine.target === visitor;
      }
      // Include every idle step on either side of the complete gesture.
      const walking = companion.action === 'walk' || companion.action === 'trot' || companion.action === 'run';
      const off = Math.abs(angleDelta(headingTo(companion.pos, viewer), companion.heading));
      away = !walking && off > 110 * Math.PI / 180 ? away + 1 : 0;
      longest = Math.max(longest, away);
    }
    expect(contact).toBe(6 * SIM_HZ);
    expect(looking).toBe(3 * SIM_HZ);
    expect(visit === 3 ? beside : watching).toBe(true);
    expect(longest).toBeLessThanOrEqual(3.5 * SIM_HZ);
  });

  // Loose toys lie beside the companion in each of these. A dog carrying a toy off is walking too.
  it.each(views.flatMap((view) => [{ view, seed: 2, visit: 2 }, { view, seed: 4, visit: 1 }, { view, seed: 6, visit: 2 }, { view, seed: 12, visit: 4 }]))(
    'the companion soon turns from a toy beside it in session $seed, visit $visit in $view', ({ view, seed, visit }) => {
      const ctx = close(DOG_PACKS, view), roster = DOG_PACKS.map((p) => p.id), viewer = viewerPoint(ctx.layout);
      const walks: ReadonlySet<string> = new Set(['walk', 'trot', 'run', 'carry']);
      let w = createWorld(ctx, { seed, roster });
      let away = 0, longest = 0;
      while (w.tick <= (5 + 36 * (visit - 1) + 26) * SIM_HZ) {
        const index = Math.floor((w.tick - 5 * SIM_HZ) / (36 * SIM_HZ));
        const t = w.tick - (5 + index * 36) * SIM_HZ;
        w = stepWorld(w, index < 0 ? [] : visitInputs(roster[(seed + index) % roster.length]!, index, t), ctx);
        if (index !== visit - 1) continue;
        const d = w.dogs[roster[(seed + visit) % roster.length]!]!;
        const off = Math.abs(angleDelta(headingTo(d.pos, viewer), d.heading));
        away = !walks.has(d.action) && off > 110 * Math.PI / 180 ? away + 1 : 0;
        longest = Math.max(longest, away);
      }
      expect(longest).toBeLessThanOrEqual(3.5 * SIM_HZ);
    });

  it.each(views)('the companion finds a clear place to rest on the fifth visit in %s', (view) => {
    const ctx = close(DOG_PACKS, view), roster = DOG_PACKS.map((p) => p.id);
    const gap = comfortRadius(DOG_PACKS[1]!);
    let w = approachingPair(createWorld(ctx, { seed: 12, roster }));
    let stepsAside = 0, choices = 0, settled = false;
    const occupied: number[] = [];
    for (let t = 0; t < 26 * SIM_HZ; t++) {
      const before = (w.dogs[roster[1]!] as SimDog).mind.routine;
      w = stepWorld(w, visitInputs(roster[0]!, 4, t), ctx);
      const visitor = first(w);
      if (visitor.mind.routine.kind !== 'attend') continue;
      const companion = w.dogs[roster[1]!] as SimDog;
      const rest = companion.mind.routine;
      if (rest.kind === 'space' && before.kind === 'rest') stepsAside++;
      if (rest.kind !== 'rest' || stepsAside === 0) continue;
      if (before.kind !== 'rest') {
        choices++;
        if (rest.goal && distance(rest.goal, visitor.pos) < gap) occupied.push(w.tick);
      }
      if (rest.settledAt !== null && distance(companion.pos, visitor.pos) >= gap) settled = true;
    }
    expect(choices).toBeGreaterThan(0);
    expect(occupied).toEqual([]);
    expect(stepsAside).toBe(1);
    expect(settled).toBe(true);
  });

  it.each(views)('brings a carried toy round beside another on the fifth visit in %s', (view) => {
    const ctx = close(DOG_PACKS, view), roster = DOG_PACKS.map((p) => p.id);
    const seed = 7, dog = roster[1]!, pack = DOG_PACKS[1]!, viewer = viewerPoint(ctx.layout);
    let w = createWorld(ctx, { seed, roster });
    for (let index = 0; index < 4; index++) {
      const start = (5 + 36 * index) * SIM_HZ;
      while (w.tick < start) w = stepWorld(w, [], ctx);
      const who = roster[(seed + index) % roster.length]!;
      while (w.tick < start + 36 * SIM_HZ) w = stepWorld(w, visitInputs(who, index, w.tick - start), ctx);
    }
    const held = w.dogs[dog]!.holding;
    expect(held).not.toBeNull();
    expect(restingToyBodies(w.toys, null)).toHaveLength(1);
    let contact = 0, drops = 0, away = 0, longest = 0, travel = 0, closest = Infinity, passing = 0;
    // Include every step, even while turning with the toy or setting it down.
    for (let t = 0; t <= 26 * SIM_HZ; t++) {
      const prev = w.dogs[dog] as SimDog;
      const loose = restingToyBodies(w.toys, null, true).map((n) => ({ ...n, paws: false }));
      w = stepWorld(w, visitInputs(dog, 4, t), ctx);
      const d = w.dogs[dog] as SimDog;
      const off = Math.abs(angleDelta(headingTo(d.pos, viewer), d.heading));
      away = off > 110 * Math.PI / 180 ? away + 1 : 0;
      longest = Math.max(longest, away);
      if (d.petting) contact++;
      if (w.events.some((e) => e.kind === 'drop' && e.dog === dog && e.toy === held)) drops++;
      if (t < 26 * SIM_HZ) {
        const moved = distance(prev.pos, d.pos);
        if (moved > 0) {
          expect(prev.holding).toBe(held);
          expect(distance(d.pos, viewer)).toBeLessThan(distance(prev.pos, viewer));
          expect(isFree(d.pos, pack.radius, ctx.layout)).toBe(true);
          expect(moved).toBeLessThanOrEqual(pack.walkSpeed * SIM_DT + 1e-9);
          travel += moved;
        }
        expect(Math.abs(angleDelta(prev.heading, d.heading))).toBeLessThanOrEqual(3 * SIM_DT + 1e-9);
        const self = withHead(pack, prev.holding !== null, HEAD_DOWN.has(prev.action));
        expect(footprintsAllow(prev, d, self, loose)).toBe(true);
        if (prev.holding) {
          // (A turn past that toy, brain.ts turnPastToys, is finished first, and its paws are clear of the toy. Its head is within a second, and stays so.)
          const room = Math.min(...loose.map((toy) => clearance({ pos: d.pos, heading: d.heading, footprint: self }, toy)));
          if (prev.mind.turnStep?.over || (passing > 0 && closest === Infinity && room < FOOTPRINT_GAP_M)) passing++;
          else closest = Math.min(closest, room);
        }
      }
      if (t === 6 * SIM_HZ) {
        expect(d.petting).toBeNull();
        expect(d.mind.closeUntil).toBeCloseTo(w.t + 20, 6);
        expect(d.holding).toBeNull();
      }
    }
    expect(contact).toBe(6 * SIM_HZ);
    expect(drops).toBe(1);
    expect(passing * SIM_DT).toBeLessThanOrEqual(1);
    expect(closest).toBeGreaterThanOrEqual(FOOTPRINT_GAP_M);
    expect(closest).toBeLessThan(Infinity);
    expect(travel).toBeLessThan(pack.radius);
    expect(longest * SIM_DT).toBeLessThanOrEqual(3.5);
    expect((w.dogs[dog] as SimDog).mind.routine.kind).not.toBe('attend');
  });

  it.each(views)('turns beside a resting toy on a second touch in %s', (view) => {
    const ctx = close(DOG_PACKS, view), roster = DOG_PACKS.map((p) => p.id);
    const a = roster[0]!, b = roster[1]!;
    // Ordinary tap first. The first close entry is on the second touch.
    const before = runFor(createWorld(ctx, { seed: 8, roster }), ctx, 41, ({ tick }) => {
      const t = tick - 5 * SIM_HZ;
      if (t < 0 || t > 6 * SIM_HZ || t % 15) return [];
      const touch: Intent = { kind: 'pet', dog: a, phase: t === 0 ? 'start' : t === 6 * SIM_HZ ? 'end' : 'move',
        region: 'head', strokeSpeed: 80 };
      return t === 0 ? [{ kind: 'tap-dog', dog: a }, touch] : [touch];
    }).world;
    const start = before.dogs[b]!.pos;
    let away = 0, longest = 0, held = 0;
    runFor(before, ctx, 26 + SIM_DT, ({ tick }) => {
      const t = tick - before.tick;
      if (t > 6 * SIM_HZ || t % 15) return [];
      const touch: Intent = { kind: 'pet', dog: b, phase: t === 0 ? 'start' : t === 6 * SIM_HZ ? 'end' : 'move',
        region: 'back', strokeSpeed: 0 };
      return t === 0 ? [attend(b), touch] : [touch];
    }, (prev, w) => {
      const d = w.dogs[b]!;
      // Check the full body including the muzzle against every actual toy
      // radius. Even beginning beside a toy, the turn only opens the gap.
      const toys = restingToyBodies(w.toys, null, true).map((n) => ({ ...n, paws: false }));
      expect(footprintsAllow(prev.dogs[b]!, d, withHead(DOG_PACKS[1]!, false), toys)).toBe(true);
      const off = Math.abs(angleDelta(headingTo(d.pos, viewerPoint(ctx.layout)), d.heading));
      away = off > 110 * Math.PI / 180 ? away + 1 : 0;
      longest = Math.max(longest, away);
      if (d.petting) held++;
      if (held === 6 * SIM_HZ && d.petting) {
        expect(off).toBeLessThan(Math.PI / 3);
        expect(d.pos).toEqual(start);
      }
    });
    expect(held).toBe(6 * SIM_HZ);
    expect(longest * SIM_DT).toBeLessThanOrEqual(3.5);
  });

  it('respects the comfort bounds during varied entries, strokes, care and play', () => {
    const ctx = close(DOG_PACKS), roster = DOG_PACKS.map((p) => p.id);
    let frames = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const play = randomPlay(137 * seed, roster);
      runFor(createWorld(ctx, { seed, roster }), ctx, 60, (w) => {
        const inputs = play(w);
        return inputs.flatMap((i) => i.kind === 'tap-dog' || (i.kind === 'pet' && i.phase === 'start') ? [attend(i.dog), i] : [i]);
      }, (_, w) => {
        for (const dog of Object.values(w.dogs)) {
          if (!MOOD_IDS.includes(dog.mood) || WANT_IDS.some((k) => !(dog.wants[k] >= 0 && dog.wants[k] <= WANT_CAP))) {
            throw Error(`Check comfort bounds at seed ${seed}, step ${Math.round(w.t / SIM_DT)}`);
          }
          frames++;
        }
      });
    }
    expect(frames).toBe(6 * 60 * SIM_HZ * roster.length);
  }, 45_000);
});
