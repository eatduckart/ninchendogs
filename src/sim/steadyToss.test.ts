import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { TOY_IDS } from '../game/ids';
import { distance } from './math';
import { fakeContext } from './testing';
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
    [5, 720, 'purple-chicken', 'lob', true],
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
