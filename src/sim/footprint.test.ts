import { describe, expect, it } from 'vitest';
import { gripReach as bodyGripReach } from './body';
import {
  CARRY_M, clearance, closestPair, contact, footprint, FOOTPRINT_GAP_M, gripReach, HALF_WIDTH_SHARE, headSpace, MUZZLE_M, noseTip, passingSpace, spine,
  type Footprint, type Placed,
} from './footprint';
import { distance } from './math';
import { fakePack } from './testing';
import type { Vec2 } from './types';

const v = (x: number, z: number): Vec2 => ({ x, z });
const at = (x: number, z: number, heading: number, fp: Footprint): Placed => ({ pos: v(x, z), heading, footprint: fp });

/** Brute force: the nearest pair of points over a fine sampling of both segments. */
function sampled(p1: Vec2, q1: Vec2, p2: Vec2, q2: Vec2): number {
  let best = Infinity;
  for (let i = 0; i <= 400; i++) {
    const a = v(p1.x + (q1.x - p1.x) * (i / 400), p1.z + (q1.z - p1.z) * (i / 400));
    for (let j = 0; j <= 400; j++) best = Math.min(best, distance(a, v(p2.x + (q2.x - p2.x) * (j / 400), p2.z + (q2.z - p2.z) * (j / 400))));
  }
  return best;
}

describe('a footprint comes from the pack data alone', () => {
  it('reaches the nose ahead, the rump behind, and is half a radius wide each side', () => {
    const pack = fakePack('a', 'steady', { radius: 0.22, gripReachM: 0.24 });
    const fp = footprint(pack, false);
    expect(fp.halfWidth).toBeCloseTo(0.22 * HALF_WIDTH_SHARE, 12);
    expect(fp.front + fp.halfWidth).toBeCloseTo(0.24 + MUZZLE_M, 12);
    expect(fp.rear + fp.halfWidth).toBeCloseTo(0.22, 12);
  });

  it('reaches a little further while a toy is carried, by less than the gap two dogs keep', () => {
    const pack = fakePack('a');
    const free = footprint(pack, false), carrying = footprint(pack, true);
    expect(carrying.front - free.front).toBeCloseTo(CARRY_M - MUZZLE_M, 12);
    expect(carrying.front - free.front).toBeLessThan(FOOTPRINT_GAP_M);
    expect(carrying.rear).toBe(free.rear);
    expect(carrying.halfWidth).toBe(free.halfWidth);
  });

  it('keeps at least the usual nose reach and the same head, with measured room at the sides and back', () => {
    const body = { rearM: 0.34, halfWidthM: 0.14 };
    const pack = fakePack('a', 'steady', { radius: 0.21, body });
    for (const holding of [true, false]) {
      for (const low of [true, false]) {
        const usual = headSpace(pack, holding, low);
        const passing = passingSpace(pack, holding, low);
        expect(passing.head).toEqual(usual.head);
        expect(passing.front + passing.halfWidth).toBeGreaterThanOrEqual(usual.front + usual.halfWidth - 1e-12);
        expect(passing.front).toBeGreaterThanOrEqual(usual.head!.front);
        expect(passing.rear + passing.halfWidth).toBeCloseTo(body.rearM, 12);
        expect(passing.halfWidth).toBe(body.halfWidthM);
        expect(usual.rear + usual.halfWidth).toBeCloseTo(pack.radius, 12);
      }
    }
  });

  it('uses the longer reach when the nose or carried toy extends beyond the head segment', () => {
    const pack = fakePack('a', 'steady', {
      gripReachM: 0.24, body: { rearM: 0.31, halfWidthM: 0.14 },
      head: { reachM: 0.27, lowReachM: 0.34, halfWidthM: 0.16 },
    });
    for (const holding of [true, false]) {
      const space = passingSpace(pack, holding, false);
      expect(space.front).toBeGreaterThan(space.head!.front);
      expect(space.front + space.halfWidth).toBeCloseTo(0.24 + (holding ? CARRY_M : MUZZLE_M), 12);
      const low = passingSpace(pack, holding, true);
      expect(low.front).toBe(low.head!.front);
    }
  });

  it('falls back to the default grip reach, the same one the body uses', () => {
    const pack = fakePack('a', 'steady', { radius: 0.2 });
    expect(gripReach(pack)).toBeCloseTo(0.22, 12);
    expect(bodyGripReach(pack)).toBe(gripReach(pack));
  });

  it('lays its spine along the heading, and the nose tip at the front of the capsule', () => {
    const fp: Footprint = { front: 0.15, rear: 0.1, halfWidth: 0.1 };
    const [rear, front] = spine(v(1, 2), Math.PI / 2, fp);
    expect(rear.x).toBeCloseTo(0.9, 12);
    expect(rear.z).toBeCloseTo(2, 12);
    expect(front.x).toBeCloseTo(1.15, 12);
    expect(front.z).toBeCloseTo(2, 12);
    const tip = noseTip(v(1, 2), Math.PI / 2, fp);
    expect(tip.x).toBeCloseTo(1.25, 12);
    expect(tip.z).toBeCloseTo(2, 12);
  });
});

describe('closest points of two segments', () => {
  it.each([
    ['parallel side by side', v(0, 0), v(1, 0), v(0, 0.5), v(1, 0.5), 0.5],
    ['parallel, end to end along a line', v(0, 0), v(1, 0), v(1.3, 0), v(2, 0), 0.3],
    ['parallel, overlapping along a line', v(0, 0), v(1, 0), v(0.5, 0), v(2, 0), 0],
    ['crossing', v(-1, 0), v(1, 0), v(0, -1), v(0, 1), 0],
    ['an end against a middle', v(0, 0), v(1, 0), v(0.5, 0.2), v(0.5, 1), 0.2],
    ['skew, ends nearest', v(0, 0), v(1, 0), v(1.3, 0.4), v(2, 1.5), 0.5],
    ['a point and a segment', v(0.5, 0.3), v(0.5, 0.3), v(0, 0), v(1, 0), 0.3],
    ['two points', v(0, 0), v(0, 0), v(0.3, 0.4), v(0.3, 0.4), 0.5],
  ] as const)('%s', (_, p1, q1, p2, q2, expected) => {
    const pair = closestPair(p1, q1, p2, q2);
    expect(pair.distance).toBeCloseTo(expected, 9);
    expect(distance(pair.a, pair.b)).toBeCloseTo(pair.distance, 12);
    // Symmetric.
    expect(closestPair(p2, q2, p1, q1).distance).toBeCloseTo(expected, 9);
  });

  it('agrees with brute-force sampling on random segments', () => {
    let s = 12345;
    const r = (): number => {
      s = (s * 1103515245 + 12345) % 2147483648;
      return s / 2147483648 * 2 - 1;
    };
    for (let i = 0; i < 60; i++) {
      const p1 = v(r(), r()), q1 = v(r(), r()), p2 = v(r(), r()), q2 = v(r(), r());
      expect(closestPair(p1, q1, p2, q2).distance).toBeCloseTo(sampled(p1, q1, p2, q2), 2);
    }
  });
});

describe('clearance between two footprints', () => {
  const fp: Footprint = { front: 0.15, rear: 0.1, halfWidth: 0.1 };

  it('head to rump: the gap between one nose and the other rump', () => {
    // A faces +x at the origin; B faces +x too, 0.6 m ahead: A's nose at 0.25, B's rump at 0.4.
    const a = at(0, 0, Math.PI / 2, fp), b = at(0.6, 0, Math.PI / 2, fp);
    expect(clearance(a, b)).toBeCloseTo(0.6 - 0.25 - 0.2, 12);
    const c = contact(a, b);
    expect(c.nx).toBeCloseTo(-1, 12);
    expect(c.nz).toBeCloseTo(0, 12);
  });

  it('side by side: the bodies’ widths only', () => {
    expect(clearance(at(0, 0, 0, fp), at(0.3, 0, 0, fp))).toBeCloseTo(0.1, 12);
  });

  it('overlapping bodies have negative clearance and still a way apart', () => {
    const c = contact(at(0, 0, 0, fp), at(0, 0, Math.PI / 2, fp));
    expect(c.clearance).toBeCloseTo(-0.2, 12);
    expect(Math.hypot(c.nx, c.nz)).toBeCloseTo(1, 12);
  });

  it('a circle round the centre misses what the capsule sees: a nose in a rump with centres 0.43 m apart', () => {
    const pack = fakePack('a', 'steady', { radius: 0.21, gripReachM: 0.235 });
    const walker = at(0, 0, Math.PI / 2, footprint(pack, true)), ahead = at(0.43, 0, Math.PI / 2, footprint(pack, false));
    expect(0.43).toBeGreaterThanOrEqual(pack.radius * 2);
    expect(clearance(walker, ahead)).toBeLessThan(0);
  });
});
