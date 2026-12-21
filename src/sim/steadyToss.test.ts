import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { TOY_IDS } from '../game/ids';
import { distance } from './math';
import { fakeContext } from './testing';
import { flightPoint, flightSeconds, rollSeconds } from './tossArc';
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
