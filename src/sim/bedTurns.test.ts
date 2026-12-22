import { assert, describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { HOME, perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { facesBackWall } from './brain';
import { angleDelta, distance, headingTo } from './math';
import { perchEntry } from './navigation';
import { viewerPoint } from './plan';
import { chooseRoutine } from './routines';
import type { Routine, SimDog } from './state';
import { fakeContext, runFor } from './testing';
import { SIM_HZ, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

const beds = ['bed-1', 'bed-2'] as const;
const spots = HOME.spots;
const pair = DOG_PACKS.slice(0, 2);
const roster = pair.map((p) => p.id);
const ctx = fakeContext(pair, { features: { 'rest.beds': 'beds-in-turn' } });
const byIndex = (w: World, i: number): SimDog => w.dogs[roster[i]!] as SimDog;
const bedAt = (p: Vec2 | null) => beds.find((id) => p && distance(p, spots[id]) < 0.06);
const headingFor = (dog: SimDog) => dog.mind.routine.kind === 'rest' ? bedAt(dog.mind.routine.goal) : undefined;
// The walk ends on settling. Count idle frames on the way too, including
// a pause by a toy. Use integral ticks at the 3.5 s boundary.
const fromViewer = (dog: SimDog): number => Math.abs(angleDelta(headingTo(dog.pos, viewerPoint(HOME)), dog.heading));
const countTurn = (dog: SimDog, ticks: number): number => {
  const settled = dog.posture !== 'stand' && dog.posturePhase === 'hold';
  return (settled || dog.action === 'idle') && fromViewer(dog) > 110 * Math.PI / 180 ? ticks + 1 : 0;
};
const wait: Routine = { kind: 'idle', until: 60 };

function expectRest(routine: Routine, label: string): asserts routine is Extract<Routine, { kind: 'rest' }> {
  expect(routine.kind, label).toBe('rest');
}

function pairAt(a: Vec2, b: Vec2, aRoutine: Routine = wait, bRoutine: Routine = wait): World {
  const w = createWorld(ctx, { roster, seed: 5 });
  const dogs = Object.fromEntries([a, b].map((pos, i) => {
    const d = byIndex(w, i);
    return [d.id, { ...d, pos, mind: { ...d.mind, routine: i ? bRoutine : aRoutine } }];
  }));
  return { ...w, dogs, toys: {} };
}

const rest = (goal: Vec2): Routine => ({ kind: 'rest', goal, facing: 0, posture: 'lie', settledAt: null, hold: 40, until: 60 });

describe('beds in turn', () => {
  it.each([1, 2, 3, 4, 5, 6])('makes room on the floor and both pads during quiet visit %i', (seed) => {
    const used = new Set<string>(), floor = new Set<number>(), pad = new Set<number>();
    let shared = 0, offCentre = 0, turned = 0, longest = 0;
    const away = [0, 0];
    const w = createWorld(ctx, { seed, roster });
    runFor(w, ctx, 300, undefined, (_before, after) => {
      const claimed = new Set<string>();
      for (let i = 0; i < pair.length; i++) {
        const dog = byIndex(after, i);
        const bed = bedAt(dog.pos), going = headingFor(dog);
        away[i] = going || bed ? countTurn(dog, away[i]!) : 0;
        longest = Math.max(longest, away[i]!);
        const place = bed ?? going;
        if (place) {
          if (claimed.has(place)) shared++;
          claimed.add(place);
        }
        if (dog.posture === 'stand' || dog.posturePhase !== 'hold') continue;
        const height = perchHeightAt(HOME, dog.pos);
        if (height === 0) floor.add(i);
        if (going && bed !== going) offCentre++;
        if (!bed) continue;
        if (height !== perchHeightAt(HOME, spots[bed])) offCentre++;
        if (facesBackWall(dog.heading) || fromViewer(dog) > Math.PI / 2) turned++;
        pad.add(i);
        used.add(bed);
      }
    });
    expect({ shared, offCentre, turned }, `visit ${seed}`).toEqual({ shared: 0, offCentre: 0, turned: 0 });
    expect.soft(longest / SIM_HZ, `idle or settled on visit ${seed}`).toBeLessThanOrEqual(3.5);
    expect([floor.size, pad.size, used.size], `visit ${seed}`).toEqual([2, 2, 2]);
  }, 60_000);

  it('on a bed turn chooses the other free bed with the same draw and passes over a busy step', () => {
    // Keep invitations on the same cooldown. A companion settling down is no
    // longer available for play, which would otherwise change the draw itself.
    const first = spots['bed-1'], second = spots['bed-2'];
    const entrance = perchEntry(HOME, HOME.perches!.find((p) => p.spot === 'bed-2')!, pair[1]!.radius);
    assert.isNotNull(entrance);
    const w = pairAt({ x: 0, z: 0.5 }, { x: -0.6, z: 0.65 });
    const a = byIndex(w, 0), b = byIndex(w, 1);
    const env = { pack: pair[0]!, layout: HOME, now: 5, bowls: w.bowls, toys: w.toys, others: [b], index: 0, count: 2 };
    let seen = 0;
    for (let rng = 1; rng <= 120; rng++) {
      const dog = { ...a, rng, mind: { ...a.mind, invitedAt: 4, lastRest: 'floor' as const, lastBed: 'bed-1' as const } };
      const original = chooseRoutine(dog, env);
      if (original.routine.kind !== 'rest') continue;
      const choose = (pos: Vec2, routine: Routine) => {
        const other = { ...b, pos, mind: { ...b.mind, routine } };
        const next = chooseRoutine(dog, { ...env, bedsInTurn: true, others: [other] });
        const sameVisit = chooseRoutine(dog, { ...env, others: [other] });
        expect(next.rng).toBe(sameVisit.rng);
        expect(next.rng).toBe(original.rng);
        expectRest(next.routine, 'a turn to rest');
        expect(next.routine.posture).toBe('lie');
        return next.routine.goal;
      };
      expect(choose(b.pos, wait)).toEqual(second);
      const afterBed = chooseRoutine({ ...dog, mind: { ...dog.mind, lastRest: 'bed' } }, { ...env, bedsInTurn: true });
      expectRest(afterBed.routine, 'a familiar place after a bed');
      expect(afterBed.routine.goal, 'the favourite spot').toEqual(spots[env.pack.preferences.napSpot]);
      expect(choose(second, rest(second))).toEqual(first);
      expect(choose(b.pos, rest(second))).toEqual(first);
      expect(choose(entrance, rest(entrance))).toEqual(first);
      seen++;
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('uses the remaining bed or the floor when a bed has been put away', () => {
    const { 'bed-2': second, ...one } = spots;
    const { 'bed-1': first, ...none } = one;
    const w = pairAt({ x: 0, z: 0.5 }, { x: -0.6, z: 0.65 });
    const a = byIndex(w, 0);
    const env = { pack: pair[0]!, now: 5, bowls: w.bowls, toys: w.toys, others: [], index: 0, count: 1, bedsInTurn: true };
    for (const available of [one, none]) {
      const layout: HomeLayout = {
        ...HOME, spots: available,
        obstacles: HOME.obstacles.filter((o) => distance(o, second) > 0 && (available === one || distance(o, first) > 0)),
        perches: HOME.perches?.filter((p) => p.spot !== 'bed-2' && (available === one || p.spot !== 'bed-1')),
      };
      let turns = 0;
      for (let rng = 1; rng <= 120; rng++) {
        const dog = { ...a, rng, mind: { ...a.mind, lastRest: 'floor' as const, lastBed: 'bed-1' as const } };
        const r = chooseRoutine(dog, { ...env, layout }).routine;
        if (r.kind !== 'rest') continue;
        expect(bedAt(r.goal), 'only an available pad').toBe(available === one ? 'bed-1' : undefined);
        if (available === none && r.goal) expect(distance(r.goal, spots.rug)).toBeLessThan(0.42);
        turns++;
      }
      expect(turns).toBeGreaterThan(0);
    }
  });

  it('curls up when tired and passes a companion at the first step without a wait', () => {
    const place = spots['bed-1'];
    const entrance = perchEntry(HOME, HOME.perches!.find((p) => p.spot === 'bed-1')!, pair[0]!.radius);
    assert.isNotNull(entrance);
    const w = pairAt({ x: 0, z: 0.2 }, entrance, wait, rest(entrance));
    const a = byIndex(w, 0), companion = byIndex(w, 1);
    const env = { pack: pair[0]!, layout: HOME, now: 5, bowls: w.bowls, toys: w.toys, others: [companion], index: 0, count: 2 };
    let seen = 0;
    for (let rng = 1; rng <= 120; rng++) {
      const dog = { ...a, rng, wants: { ...a.wants, rest: 0.7 },
        mind: { ...a.mind, lastRest: 'floor' as const, lastBed: 'bed-2' as const } };
      const ordinary = chooseRoutine(dog, env);
      if (ordinary.routine.kind !== 'rest' || ordinary.routine.touching) continue;
      const next = chooseRoutine(dog, { ...env, bedsInTurn: true });
      expect(next.rng).toBe(ordinary.rng);
      expectRest(next.routine, 'a quiet turn');
      expect(next.routine.posture, 'a sleepy curl').toBe('nap');
      expect(next.routine.goal, 'the second pad').toEqual(spots['bed-2']);
      const free = chooseRoutine(dog, { ...env, bedsInTurn: true, others: [] }).routine;
      expectRest(free, 'a quiet turn with the first step clear');
      expect(free.goal, 'the first pad').toEqual(place);
      seen++;
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('answers a call once and comes down, from either bed or the neighbouring sunbeam', () => {
    for (const bed of beds) for (const i of [0, 1]) {
      const points = [spots[bed], spots.sunbeam] as const;
      const a = points[i]!, b = points[1 - i]!;
      const w = pairAt(a, b, rest(a), rest(b));
      const up = runFor(w, ctx, 5).world;
      for (const k of [0, 1]) {
        const d = byIndex(up, k);
        expect(d.posturePhase).toBe('hold');
        expect(d.mind.routine.kind).toBe('rest');
        expect(distance(d.pos, k ? b : a)).toBeLessThan(0.06);
        const down = runFor(up, ctx, 14, (state) => state === up ? [{ kind: 'call', dog: d.id }] : []);
        expect(down.events.filter((e) => e.kind === 'greet' && e.dog === d.id).length, 'one greeting').toBe(1);
        expect(distance(byIndex(down.world, k).pos, d.pos)).toBeGreaterThan(0.65);
      }
    }
  });

  it.each(beds)('notices a companion in motion while keeping the walk to %s', (id) => {
    const start = pairAt({ x: -0.81, z: 0.91 }, { x: -1.09, z: 0.44 }, rest(spots[id]));
    // The companion starts moving on the preceding tick. Keep the movement
    // draw identical with either setting and change only the walk to a bed.
    const step = id === 'bed-1' ? 45 : 33;
    const before = runFor(start, ctx, (step - 1) / SIM_HZ).world;
    const walking = byIndex(before, 0);
    const other = byIndex(before, 1);
    expect(walking.action, 'first on the way to the bed').toBe('walk');
    expect(other.mind.startedMovingAt, 'second starts moving').toBe(before.t);
    const off = byIndex(stepWorld(before, [], fakeContext(pair)), 0);
    expect(off.mind.routine.kind, 'first watches in the ordinary room').toBe('watch');
    expect(off.rng, 'takes the movement draw').not.toBe(walking.rng);
    const on = byIndex(stepWorld(before, [], ctx), 0);
    expect(on.rng, 'same draw on the bed walk').toBe(off.rng);
    expectRest(on.mind.routine, 'first keeps the chosen bed');
    expect(headingFor(on), 'chosen bed number').toBe(id);
    expect(on.mind.routine.settledAt, 'still walking').toBeNull();
    expect(on.mind.routine.goal?.x, 'bed centre across').toBe(spots[id].x);
    expect(on.mind.routine.goal?.z, 'bed centre along').toBe(spots[id].z);
    const at = on.mind.glance?.at;
    const point = at && typeof at === 'object' && 'x' in at ? at : null;
    expect(point?.x, 'second position across').toBe(other.pos.x);
    expect(point?.z, 'second position along').toBe(other.pos.z);
    const toRug = { ...walking, mind: { ...walking.mind, routine: rest(spots.rug) } };
    const rug = { ...before, dogs: { ...before.dogs, [walking.id]: toRug } };
    expect(byIndex(stepWorld(rug, [], ctx), 0).mind.routine.kind, 'ordinary movement on the rug').toBe('watch');
    const called = stepWorld(before, [{ kind: 'call', dog: walking.id }], ctx);
    expect(headingFor(byIndex(called, 0)), 'a call comes first').toBeUndefined();
  });

  const approaches = [
    { x: 0, z: 0.15 }, { x: 0.18, z: 0.69 }, { x: -0.64, z: 0.62 },
    { x: 0, z: -0.56 }, { x: 1.05, z: 0.89 }, { x: -0.13, z: 0.82 },
    { x: 0.28, z: -0.07 }, { x: 0.45, z: -0.55 }, { x: -0.81, z: 0.91 }, { x: 0.3, z: 0.71 },
  ];

  it.each(beds)('steps in and faces the room within 14 seconds at %s', (id) => {
    const bed = spots[id];
    const aside = { x: -1.09, z: 0.44 };
    const results = [];
    for (const i of [0, 1]) {
      for (const start of approaches) {
        let w = i ? pairAt(aside, start, wait, rest(bed)) : pairAt(start, aside, rest(bed));
        let longest = 0, away = 0;
        for (let j = 0; j < 14 * SIM_HZ; j++) {
          w = stepWorld(w, [], ctx);
          const dog = byIndex(w, i);
          away = countTurn(dog, away);
          longest = Math.max(longest, away);
          if (dog.posturePhase === 'hold' && dog.posture !== 'stand') {
            expect(fromViewer(dog)).toBeLessThanOrEqual(Math.PI / 2);
          }
        }
        const d = byIndex(w, i);
        results.push({ longest, i, start, arrived: d.posture === 'lie' && d.posturePhase === 'hold' &&
          distance(d.pos, bed) < 0.06 && perchHeightAt(HOME, d.pos) === perchHeightAt(HOME, bed) && !facesBackWall(d.heading) });
      }
    }
    expect(results.filter((r) => !r.arrived)).toEqual([]);
    expect(Math.max(...results.map((r) => r.longest)) / SIM_HZ).toBeLessThanOrEqual(3.5);
  });
});
