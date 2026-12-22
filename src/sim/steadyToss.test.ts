import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { TOY_IDS } from '../game/ids';
import { angleDelta, distance, headingTo } from './math';
import { viewerPoint } from './plan';
import type { SimDog } from './state';
import { fakeContext, fakePack } from './testing';
import { flightPoint, flightSeconds, rollSeconds } from './tossArc';
import { SIGHT_AFTER_S } from './toyBodies';
import { FLOOR_LOBS_M, MAX_ARC_M } from './tossPath';
import type { Intent, ToyFlight } from './types';
import { createWorld, stepWorld } from './world';

describe('a steadier landing', () => {
  it('uses one pull between the duration limits and bounds the shortest and tallest arcs', () => {
    for (const span of [0.35, 0.95, 2.1]) {
      expect(flightSeconds(span)).toBe(0.4 + 0.22 * span);
      for (const arc of [...FLOOR_LOBS_M, 0.25, 0.48, 0.6]) {
        const duration = flightSeconds(span, arc);
        const pull = 8 * arc / (duration * duration);
        expect(Math.abs(pull / 4 - 1)).toBeLessThan(0.01);
      }
      expect(flightSeconds(span, 0.05)).toBe(0.45);
      expect(flightSeconds(span, MAX_ARC_M)).toBe(1.1);
    }
  });

  it.each([
    [1, 120, 'ball', 'roll', false],
    [4, 90, 'purple-chicken', 'slide', true],
    // (Three seconds in, before either dog has chosen anything much, so nothing they do later moves it. Until 2026-12-21 this was
    // seed 5 at step 720, where a dog now stands elsewhere and the toss waits its turn.)
    [7, 180, 'purple-chicken', 'lob', true],
    // (Both dogs have moved about by now.)
    [11, 1680, 'purple-chicken', 'lob', true],
  ] as const)('keeps the path and times each leg and the view for seed %i at step %i', (seed, at, toy, first, twoLegs) => {
    const usual = fakeContext(DOG_PACKS);
    const steady = fakeContext(DOG_PACKS, { features: { 'play.tossFeel': 'steady' } });
    let w = createWorld(usual, { seed, roster: DOG_PACKS.map((p) => p.id) });
    while (w.tick < at) w = stepWorld(w, [], usual);
    const toss: Intent = { kind: 'toss-toy', toy, to: { x: 0, z: -0.3 } };
    const a = stepWorld(w, [toss], usual).toys[toy]!;
    const b = stepWorld(w, [toss], steady).toys[toy]!;
    expect(b.inFlight!.motion ?? 'lob').toBe(first);
    expect(Boolean(b.then)).toBe(twoLegs);
    expect(Boolean(a.then)).toBe(twoLegs);
    expect(b.inFlight!.startedAt).toBe(a.inFlight!.startedAt);
    let time = a.inFlight!.startedAt;
    for (const part of twoLegs ? ['inFlight', 'then'] as const : ['inFlight'] as const) {
      const before = a[part]!, after = b[part]!;
      const span = distance(before.from, before.to);
      const airborne = part === 'then' || first === 'lob';
      if (airborne) expect(before.arc).toBeGreaterThan(0);
      else expect(before.arc).toBe(0);
      const duration = airborne ? flightSeconds(span, before.arc) : rollSeconds(span);
      expect(after).toEqual({ ...before, startedAt: time, duration });
      time += duration;
    }
    expect(b.sight).toEqual({ eye: a.sight!.eye, until: time + SIGHT_AFTER_S });
  });

  // (Until 2026-12-22 also seed 5 at step 720, where a dog now walks by the toy and the toss waits its turn.)
  it.each([[4, 90], [7, 180], [11, 1680]])('takes a dragged toy straight from the hand in place of two legs at seed %i step %i', (seed, tick) => {
    const plain = fakeContext(DOG_PACKS);
    let w = createWorld(plain, { seed, roster: DOG_PACKS.map((p) => p.id) });
    while (w.tick < tick) w = stepWorld(w, [], plain);
    const button = { kind: 'toss-toy', toy: 'purple-chicken', to: { x: 0, z: -0.3 } } as const;
    const drag = { ...button, aim: button.to };
    const otherToys = { ...w.toys };
    delete otherToys[button.toy];
    for (const timing of ['today', 'steady'] as const) {
      const off = fakeContext(DOG_PACKS, { features: { 'play.tossFeel': timing } });
      const on = fakeContext(DOG_PACKS, { features: { 'play.tossFeel': timing, 'play.dragToss': 'drag' } });
      const familiar = stepWorld(w, [button], off);
      expect(familiar.toys[button.toy]?.then).toBeTruthy();
      expect(stepWorld(w, [button], on)).toEqual(familiar);
      expect(stepWorld(w, [drag], off)).toEqual(familiar);
      const hand = stepWorld({ ...w, toys: otherToys }, [button], off).toys[button.toy]!;
      expect(hand.inFlight!.arc).toBeGreaterThan(0);
      expect(stepWorld(w, [drag], on).toys[button.toy]).toEqual(hand);
    }
  });

  it.each(['today', 'steady'] as const)('keeps the companion turned into the room at pickup after a low return with %s timing', (timing) => {
    const ctx = fakeContext(DOG_PACKS, { features: { 'play.tossFeel': timing, 'play.fetchPractice': 'today' } });
    const roster = DOG_PACKS.map((p) => p.id);
    let w = createWorld(ctx, { seed: 7, roster });
    // Replay the low two-part toss with the camera sampled at 360 × 780.
    while (w.tick < 882) w = stepWorld(w, [], ctx);
    const toss: Intent = {
      kind: 'toss-toy', toy: 'purple-chicken', to: { x: 0.4188590704404183, z: 0.10279777626345993 },
      camera: { aspect: 360 / 780, zoom: 1, pan: -1.4901161193847646e-8, lift: 0, goal: null },
    };
    w = stepWorld(w, [toss], ctx);
    const companion = roster.find((id) => (w.dogs[id] as SimDog).mind.routine.kind === 'space');
    if (!companion) throw Error('Expected a walk for space at the start of the toss');
    expect((w.dogs[companion] as SimDog).mind.tossWatch?.toy).toBe(toss.toy);
    const start = w.dogs[companion]!.pos;
    while (w.tick < 1450 && !w.events.some((e) => e.kind === 'pickup' && e.toy === toss.toy)) w = stepWorld(w, [], ctx);
    expect(w.events.some((e) => e.kind === 'pickup' && e.toy === toss.toy && e.dog !== companion)).toBe(true);
    const dog = w.dogs[companion]!;
    const view = headingTo(dog.pos, viewerPoint(ctx.layout));
    expect(Math.abs(angleDelta(view, dog.heading))).toBeLessThanOrEqual(110 * Math.PI / 180);
    expect(dog.pos.z).toBeGreaterThanOrEqual(start.z);
  });

  it('keeps making room after watching a steady toss when the other dog is still close', () => {
    const ctx = fakeContext([fakePack('a', 'food-lover'), fakePack('b')], { features: { 'play.tossFeel': 'steady' } });
    const w = createWorld(ctx, { seed: 1, roster: ['a', 'b'] });
    const a = w.dogs.a as SimDog;
    const routine = { kind: 'space', goal: { x: 0.7, z: 0.7 }, until: 3 } as const;
    const mind = { ...a.mind, routine, tossWatch: { toy: 'ball', until: 0.01 } as const };
    const dogs = {
      a: { ...a, pos: { x: 0.5, z: 0.05 }, mind },
      b: { ...w.dogs.b!, pos: { x: 0, z: 0.05 } },
    };
    const next = stepWorld({ ...w, dogs }, [], ctx);
    expect((next.dogs.a as SimDog).mind.routine).toEqual(routine);
  });

  it('changes only timing on the selected path, including a toy already on the floor', () => {
    const plain = fakeContext(DOG_PACKS);
    const today = fakeContext(DOG_PACKS, { features: { 'play.tossFeel': 'today' } });
    const steady = fakeContext(DOG_PACKS, { features: { 'play.tossFeel': 'steady' } });
    const roster = DOG_PACKS.map((p) => p.id);
    let flights = 0, fromFloor = 0, changed = 0;
    for (const toy of TOY_IDS) {
      for (const x of [-0.7, 0, 0.7]) {
        const start = createWorld(plain, { seed: 7, roster });
        const input: Intent[] = [{ kind: 'toss-toy', toy, to: { x, z: -0.45 } }];
        const off = stepWorld(start, input, plain);
        expect(stepWorld(start, input, today)).toEqual(off);
        const current = off.toys[toy], timed = stepWorld(start, input, steady).toys[toy];
        expect(timed?.sight?.eye).toEqual(current?.sight?.eye);
        for (const part of ['inFlight', 'then'] as const) {
          const before = current?.[part], after = timed?.[part];
          if (!after || !before) {
            expect(after).toEqual(before);
            continue;
          }
          const at = (f: ToyFlight, u: number) => flightPoint({ ...f, startedAt: 0 }, f.duration * u);
          for (const u of [0, 0.25, 0.5, 0.75, 1]) {
            const a = at(before, u), b = at(after, u);
            for (const key of ['x', 'z', 'lift', 'spin'] as const) expect(b[key]).toBeCloseTo(a[key], 10);
          }
          expect({ ...after, startedAt: before.startedAt, duration: before.duration }).toEqual(before);
          const span = distance(after.from, after.to);
          if (after.motion) expect(after.duration).toBe(rollSeconds(span));
          else {
            expect(after.duration).toBe(flightSeconds(span, after.arc));
            if (after.duration !== before.duration) changed++;
            flights++;
            if (start.toys[toy]) fromFloor++;
          }
        }
        if (timed?.then && timed.inFlight) expect(timed.then.startedAt).toBe(timed.inFlight.startedAt + timed.inFlight.duration);
      }
    }
    expect(flights).toBeGreaterThan(0);
    expect(fromFloor).toBeGreaterThan(0);
    expect(changed).toBeGreaterThan(0);
  });
});
