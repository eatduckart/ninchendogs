import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { MOOD_IDS, type DogPack } from '../dogs/types';
import { WANT_IDS } from '../game/ids';
import { comfortRadius } from './brain';
import { clearance, FOOTPRINT_GAP_M, HEAD_DOWN, headSpace, withHead } from './footprint';
import { angleDelta, distance, headingTo } from './math';
import { footprintsAllow } from './navigation';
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
