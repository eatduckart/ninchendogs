import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import type { DogState } from '../sim/types';
import { angleDelta, interpolateDog, lerpAngle, poseSteadier, safeAlpha, yawForHeading, type DogPose } from './interpolate';

const dog = (x: number, z: number, heading: number, speed = 0): DogState => ({
  id: 'a', pos: { x, z }, heading, speed, action: 'idle', actionStartedAt: 0, posturePhase: null, posture: 'stand',
  mood: 'content', wants: { snack: 0, drink: 0, attention: 0, play: 0, rest: 0, tidy: 0 }, attentive: 0,
  lookAt: null, holding: null, petting: null, rng: 1,
});

describe('interpolation', () => {
  it('turns the short way round across the seam at PI', () => {
    expect(angleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2);
    expect(lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5)).toBeCloseTo(Math.PI);
    expect(lerpAngle(0.2, -0.2, 0.25)).toBeCloseTo(0.1);
  });

  it('interpolates position, heading and speed between two sim states', () => {
    const pose = interpolateDog(dog(0, 0, 0, 0.2), dog(1, -2, Math.PI / 2, 0.4), 0.25);
    expect(pose.x).toBeCloseTo(0.25);
    expect(pose.z).toBeCloseTo(-0.5);
    expect(pose.heading).toBeCloseTo(Math.PI / 8);
    expect(pose.speed).toBeCloseTo(0.25);
  });

  it('draws the current state alone when the dog has just appeared or alpha is odd', () => {
    expect(interpolateDog(undefined, dog(1, 2, 3), 0)).toMatchObject({ x: 1, z: 2, heading: 3 });
    expect(safeAlpha(Number.NaN)).toBe(1);
    expect(safeAlpha(-1)).toBe(0);
    expect(safeAlpha(7)).toBe(1);
  });

  it('turns a model that faces -Z to the sim heading (forward = sin h, cos h)', () => {
    for (const heading of [0, 0.7, Math.PI / 2, Math.PI, -2.4]) {
      const forward = Vector3.TransformNormal(new Vector3(0, 0, -1), Matrix.RotationY(yawForHeading(heading)));
      expect(forward.x).toBeCloseTo(Math.sin(heading));
      expect(forward.z).toBeCloseTo(Math.cos(heading));
    }
  });

  // A dog held up on its way can choose the other side at each step: about four degrees and a few millimetres one way
  // and back, drawn as a shimmer.
  describe('a dog that goes to and fro from step to step', () => {
    const STEP = 1 / 60, TURN = 0.075, WALK = 0.0025;
    type Spot = readonly [x: number, z: number, heading: number];
    /** What is drawn for a run of spots: `every` steps to a picture, or `perStep` pictures to a step. */
    const drawn = (run: readonly Spot[], { alpha = 0.9, every = 1, perStep = 1, plain = false } = {}): DogPose[] => {
      const steady = poseSteadier(), out: DogPose[] = [];
      for (let i = 1; i < run.length; i += every) for (let k = 0; k < perStep; k++) {
        const a = perStep === 1 ? alpha : (k + 0.3) / perStep, prev = dog(...run[i - 1]!), curr = dog(...run[i]!);
        out.push(plain ? interpolateDog(prev, curr, a) : steady((i - 1) * STEP, i * STEP, prev, curr, a));
      }
      return out;
    };
    /** From each picture to the next: how far it turns (radians) and how far it goes (metres). */
    const changes = (a: readonly DogPose[]) => a.slice(1).map((p, i) => ({ turn: Math.abs(angleDelta(a[i]!.heading, p.heading)), way: Math.hypot(p.x - a[i]!.x, p.z - a[i]!.z) }));
    const most = (a: readonly DogPose[], of: 'turn' | 'way'): number => Math.max(...changes(a).map((c) => c[of]));
    /** How far a picture lies aside from the average of itself and the two either side, on average: any quick swing shows. */
    const sway = (a: readonly DogPose[], of: (p: DogPose) => number): number => {
      const aside = a.slice(2, -2).map((p, i) => Math.abs(of(p) - a.slice(i, i + 5).reduce((sum, q) => sum + of(q), 0) / 5));
      return aside.reduce((sum, d) => sum + d, 0) / aside.length;
    };
    const spots = (n: number, at: (i: number) => number): Spot[] => Array.from({ length: n }, (_, i) => [at(i) * WALK, 0, 1 + at(i) * TURN]);

    // Recorded on main at b7db562: the scripted person, seed 14, the first dog for two seconds from 62.95 s (x and z in
    // hundredths of a millimetre, the heading in ten-thousandths of a radian). Held up on its way to its food, it goes to
    // and fro and turns round as it does. Play may change; this moment stays.
    const PLAYED: Spot[] = [
      '-30287 65835 -97, -30287 65835 -97, -30396 65757 -847, -30504 65680 -1597, -30612 65601 -2347, -30720 65523 -3097, -30828 65444 -3847, -30935 65365 -4597',
      '-31042 65285 -5347, -31149 65205 -6097, -31255 65125 -6847, -31361 65044 -7597, -31467 64963 -8347, -31683 64796 -9097, -31909 64620 -9847, -32142 64434 -10597',
      '-32384 64239 -11347, -32635 64034 -12097, -32892 63818 -12847, -33158 63592 -13597, -33430 63356 -14347, -33710 63109 -15097, -33996 62852 -15847, -34289 62583 -16597',
      '-34587 62303 -17347, -34891 62011 -18097, -35201 61708 -18847, -35053 61914 -18097, -34904 62119 -17347, -34752 62322 -16597, -34599 62523 -15847, -34444 62724 -15097',
      '-34286 62922 -14347, -34127 63119 -13597, -33966 63315 -12847, -33803 63508 -12097, -33637 63701 -11347, -33470 63891 -10597, -33301 64080 -9847, -33130 64266 -9097',
      '-32957 64452 -8347, -32782 64635 -7597, -32606 64816 -6847, -32427 64996 -6097, -32246 65173 -5347, -31858 65546 -4597, -31448 65922 -3847, -31015 66300 -3097',
      '-30560 66677 -2347, -30080 67051 -1597, -29579 67432 -847, -29797 67304 -1597, -29294 67669 -847, -29513 67542 -1597, -29732 67415 -2347, -29249 67758 -1597',
      '-29469 67631 -2347, -29687 67504 -3097, -29905 67375 -3847, -29466 67690 -3097, -29685 67562 -3847, -29903 67432 -4597, -29696 67579 -3847, -29914 67450 -4597',
      '-29707 67596 -3847, -29925 67467 -4597, -29718 67613 -3847, -29936 67483 -4597, -29729 67629 -3847, -29946 67500 -4597, -29739 67645 -3847, -29957 67515 -4597',
      '-29749 67661 -3847, -29967 67531 -4597, -29759 67676 -3847, -29976 67546 -4597, -29768 67691 -3847, -29986 67561 -4597, -30202 67429 -5347, -29996 67576 -4597',
      '-30213 67445 -5347, -30006 67591 -4597, -30223 67460 -5347, -30439 67328 -6097, -30646 67182 -6847, -30856 67041 -7597, -30652 67191 -6847, -30862 67050 -7597',
      '-30658 67199 -6847, -30868 67058 -7597, -30664 67207 -6847, -30874 67066 -7597, -30669 67215 -6847, -30879 67074 -7597, -30674 67223 -6847, -30885 67081 -7597',
      '-30680 67230 -6847, -30890 67089 -7597, -31099 66946 -8347, -30896 67098 -7597, -31106 66955 -8347, -30902 67106 -7597, -31112 66963 -8347, -30908 67114 -7597',
      '-31117 66972 -8347, -30914 67123 -7597, -31123 66980 -8347, -30920 67131 -7597, -31129 66988 -8347, -30925 67138 -7597, -31134 66995 -8347, -30931 67146 -7597',
      '-31140 67003 -8347, -30936 67153 -7597, -31145 67010 -8347, -30941 67160 -7597, -31150 67017 -8347, -30946 67168 -7597, -31155 67024 -8347, -30951 67174 -7597',
    ].join(', ').split(', ').map((s) => s.split(' ').map(Number)).map(([x, z, h]) => [x! / 1e5, z! / 1e5, h! / 1e4]);

    it.each([
      ['each step back on the last', [0, 1]],
      ['two steps one way and two back', [0, 1, 2, 1]],
    ] as const)('is drawn still when it goes %s', (_, way) => {
      const run = spots(60, (i) => way[i % way.length]!);
      for (const how of [{ alpha: 0 }, { alpha: 0.9 }, { perStep: 2 }, { every: 2 }]) {
        const seen = drawn(run, how).slice(12);
        expect(most(seen, 'turn')).toBeLessThan(1e-9);
        expect(most(seen, 'way')).toBeLessThan(1e-9);
      }
      expect(most(drawn(run, { plain: true }), 'turn')).toBeGreaterThan(TURN * 0.7);
    });

    it('leaves a turn, a walk, a stand and small changes exactly as they were', () => {
      const runs = [spots(30, (i) => i), spots(30, () => 1), spots(30, (i) => (i % 2) * 0.03)];
      for (const run of runs) for (const how of [{ alpha: 0.9 }, { perStep: 2 }, { every: 2 }]) expect(drawn(run, how)).toEqual(drawn(run, { ...how, plain: true }));
    });

    it('draws a single change of mind hardly later, without a jump, then as ever', () => {
      const run = spots(60, (i) => (i < 20 ? i : 40 - i));
      const seen = drawn(run), plain = drawn(run, { plain: true });
      expect(most(seen, 'turn')).toBeLessThan(TURN * 1.15);
      seen.forEach((p, i) => expect(Math.abs(angleDelta(p.heading, plain[i]!.heading))).toBeLessThanOrEqual(TURN + 1e-9));
      expect(seen.slice(42)).toEqual(plain.slice(42));
    });

    it('goes from to and fro straight into a turn without a jump, and is soon drawn as ever, also at 30 pictures a second', () => {
      const run = [...spots(40, (i) => i % 2), ...spots(60, (i) => 2 + i)];
      for (const every of [1, 2]) {
        const seen = drawn(run, { every }), plain = drawn(run, { every, plain: true });
        expect(most(seen, 'turn')).toBeLessThan(TURN * every * 1.15);
        expect(most(seen, 'way')).toBeLessThan(WALK * every * 1.15);
        expect(seen.slice(62 / every)).toEqual(plain.slice(62 / every));
      }
    });

    /** How far each picture's place lies from the line between the two steps it is drawn from (metres). */
    const aside = (run: readonly Spot[], alpha: number): number[] => drawn(run, { alpha }).map((p, i) => {
      const [x, z] = run[i]!, [toX, toZ] = run[i + 1]!, dx = toX - x, dz = toZ - z, length = dx * dx + dz * dz;
      const k = length > 0 ? Math.min(1, Math.max(0, ((p.x - x) * dx + (p.z - z) * dz) / length)) : 0;
      return Math.hypot(p.x - x - dx * k, p.z - z - dz * k);
    });

    it('is always drawn somewhere between the two steps', () => {
      const fro = spots(40, (i) => i % 2), walks = spots(40, (i) => 2 + i * 3), stands = spots(40, () => 1);
      for (const run of [PLAYED, [...fro, ...walks], [...fro, ...stands]]) for (const alpha of [0, 0.5, 0.9]) {
        expect(Math.max(...aside(run, alpha))).toBeLessThan(1e-9);
        drawn(run, { alpha }).forEach((p, i) => {
          const turn = angleDelta(run[i]![2], run[i + 1]![2]), done = angleDelta(run[i]![2], p.heading);
          expect(Math.abs(done)).toBeLessThanOrEqual(Math.abs(turn) + 1e-9);
          expect(done * turn).toBeGreaterThanOrEqual(-1e-9);
        });
      }
    });

    it('walks on exactly as ever while its heading turns back once', () => {
      const run = Array.from({ length: 60 }, (_, i): Spot => [i * 0.01, 0, (i < 20 ? i : 40 - i) * TURN]);
      const seen = drawn(run), plain = drawn(run, { plain: true });
      expect(seen.map((p) => p.x)).toEqual(plain.map((p) => p.x));
      seen.slice(1).forEach((p, i) => expect(p.x).toBeGreaterThan(seen[i]!.x));
    });

    it('never goes backward as it walks on from going to and fro', () => {
      const run = [...spots(40, (i) => i % 2), ...spots(40, (i) => 2 + i * 3)];
      for (const alpha of [0, 0.5, 0.9]) {
        const seen = drawn(run, { alpha }).slice(38);
        seen.slice(1).forEach((p, i) => expect(p.x).toBeGreaterThanOrEqual(seen[i]!.x - 1e-9));
      }
    });

    it('starts afresh for a dog put somewhere else, a new session and one that just appeared', () => {
      const steady = poseSteadier(), at = (i: number): DogState => dog((i % 2) * WALK, 0, (i % 2) * TURN);
      for (let i = 1; i < 20; i++) steady((i - 1) * STEP, i * STEP, at(i - 1), at(i), 0.9);
      expect(steady(19 * STEP, 20 * STEP, at(19), dog(1, 1, 2), 1)).toMatchObject({ x: 1, z: 1, heading: 2 });
      for (let i = 21; i < 40; i++) steady((i - 1) * STEP, i * STEP, at(i - 1), at(i), 0.9);
      expect(steady(0, STEP, dog(0.5, 0, 1), dog(0.5, 0, 1), 0.9)).toMatchObject({ x: 0.5, z: 0, heading: 1 });
      expect(poseSteadier()(0, STEP, undefined, dog(0.3, 0.2, 1), 0.2)).toEqual(interpolateDog(undefined, dog(0.3, 0.2, 1), 0.2));
    });

    it('is drawn calmly in a played moment, never far from where it is', () => {
      const plain = drawn(PLAYED, { plain: true }), seen = drawn(PLAYED);
      // (It really turns round in the first second, then it is held up.)
      for (const of of [(p: DogPose) => p.heading, (p: DogPose) => p.x]) expect(sway(seen.slice(55), of)).toBeLessThan(sway(plain.slice(55), of) / 5);
      expect(most(seen, 'turn')).toBeLessThan(most(plain, 'turn') * 1.15);
      expect(most(seen, 'way')).toBeLessThan(most(plain, 'way') * 1.15);
      seen.forEach((p, i) => {
        expect(Math.abs(angleDelta(p.heading, plain[i]!.heading))).toBeLessThanOrEqual(TURN * 1.5 + 1e-3);
        expect(Math.hypot(p.x - plain[i]!.x, p.z - plain[i]!.z)).toBeLessThan(0.01);
      });
    });
  });
});
