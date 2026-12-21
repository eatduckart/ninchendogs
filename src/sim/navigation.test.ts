import { assert, describe, expect, it } from 'vitest';
import { HOME, type HomeLayout } from '../scenes/home/layout';
import { stepBody, type BodyFrame, type Desire } from './body';
import { angleDelta, distance, headingTo } from './math';
import { ALIGN_M, ALIGN_RAD, alignRoute, backOut, clearLine, hop, hopEnd, isFree, mealPoint, perchEntry, perchRoute, propExit, settlePoint, standOff } from './navigation';
import { mealFitPack } from './testing';
import { SIM_DT, type Vec2 } from './types';

const RADIUS = 0.207;
const REACH = 0.26;
const BOWLS = ['food-bowl', 'water-bowl'] as const;
const obstacleAt = (spot: Vec2) => HOME.obstacles.find((o) => distance(o, spot) < 0.05)!;
const without = (layout: HomeLayout, prop: Vec2): HomeLayout => ({ ...layout, obstacles: layout.obstacles.filter((o) => o !== prop) });

describe('meal points', () => {
  it.each(BOWLS)('the %s meal point lies on its facing line, exactly the reach from the spot', (id) => {
    const spot = HOME.spots[id];
    const at = mealPoint(HOME, spot, REACH, HOME.player);
    expect(distance(at, spot)).toBeCloseTo(REACH, 12);
    expect(Math.abs(angleDelta(headingTo(at, spot), spot.facing!))).toBeLessThan(1e-9);
    // Inside the bowl's circle on purpose: steering alone could never stand there.
    const o = obstacleAt(spot);
    expect(distance(at, o)).toBeLessThan(o.r + RADIUS);
  });

  it.each(BOWLS)('the glide into the %s crosses no prop but the bowl itself', (id) => {
    const spot = HOME.spots[id];
    const approach = standOff(HOME, spot, RADIUS, HOME.player);
    const at = mealPoint(HOME, spot, REACH, HOME.player);
    expect(clearLine(approach, at, RADIUS, without(HOME, obstacleAt(spot)))).toBe(true);
  });
});

describe('stepping out of a prop', () => {
  it('names nothing for any settled or free point', () => {
    for (let x = HOME.floor.minX; x <= HOME.floor.maxX; x += 0.05) {
      for (let z = HOME.floor.minZ; z <= HOME.floor.maxZ; z += 0.05) {
        const p = settlePoint({ x, z }, RADIUS, HOME);
        if (isFree(p, RADIUS, HOME)) expect(propExit(p, RADIUS, HOME), `${x.toFixed(2)}, ${z.toFixed(2)}`).toBeNull();
      }
    }
  });

  it('names nothing on a perch or along a hop onto one', () => {
    for (const perch of HOME.perches ?? []) {
      const entry = perchEntry(HOME, perch, RADIUS);
      assert.isNotNull(entry);
      const spot = HOME.spots[perch.spot];
      for (let t = 0; t <= 1; t += 0.05) {
        const p = { x: entry.x + (spot.x - entry.x) * t, z: entry.z + (spot.z - entry.z) * t };
        expect(propExit(p, RADIUS, HOME), `${perch.spot} at ${t.toFixed(2)}`).toBeNull();
      }
    }
  });

  it.each(BOWLS)('from the %s meal point, the way out is the ordinary stand-off', (id) => {
    const spot = HOME.spots[id];
    const out = propExit(mealPoint(HOME, spot, REACH, HOME.player), RADIUS, HOME);
    expect(out).not.toBeNull();
    expect(distance(out!, standOff(HOME, spot, RADIUS, HOME.player))).toBeLessThan(1e-6);
    // Not a hop onto a seat either.
    expect(hopEnd(out!, RADIUS, HOME)).toBeNull();
  });

  it('a route from inside a prop leads straight out only when asked to', () => {
    const at = mealPoint(HOME, HOME.spots['food-bowl'], REACH, HOME.player);
    const goal = { x: 0, z: 0.5 };
    expect(perchRoute(at, goal, RADIUS, HOME)).toEqual({ target: goal, hop: false });
    const out = perchRoute(at, goal, RADIUS, HOME, true);
    expect(out.hop).toBe(true);
    expect(out.exit).toBe(true);
    expect(distance(out.target, standOff(HOME, HOME.spots['food-bowl'], RADIUS, HOME.player))).toBeLessThan(1e-6);
  });
});

describe('backing out of a meal pose', () => {
  it.each(BOWLS)('from the %s meal point it backs out facing the bowl, eased, and lands exactly on the stand-off', (id) => {
    const spot = HOME.spots[id];
    const walk = 0.28;
    let pos = mealPoint(HOME, spot, REACH, HOME.player);
    const heading = headingTo(pos, spot);
    const out = propExit(pos, RADIUS, HOME)!;
    let steps = 0, lastLeft = distance(pos, out);
    while (distance(pos, out) > 0 && steps < 600) {
      const s = backOut(pos, heading, out, walk, RADIUS, [], SIM_DT);
      // Never turns while inside, never faster than half a stroll, never past the point or back.
      expect(s.heading).toBe(heading);
      expect(distance(pos, s.pos)).toBeLessThanOrEqual(walk * 0.5 * SIM_DT + 1e-12);
      const left = distance(s.pos, out);
      expect(left).toBeLessThanOrEqual(lastLeft);
      lastLeft = left;
      pos = s.pos;
      steps++;
    }
    expect(pos).toEqual(out);
    expect(steps * SIM_DT).toBeLessThan(1.5);
  });

  it('a dog already facing out walks out as in a hop', () => {
    const at = mealPoint(HOME, HOME.spots['food-bowl'], REACH, HOME.player);
    const out = propExit(at, RADIUS, HOME)!;
    const facingOut = headingTo(at, out);
    expect(backOut(at, facingOut, out, 0.28, RADIUS, [], SIM_DT)).toEqual(hop(at, facingOut, out, 0.28, RADIUS, [], SIM_DT));
  });
});

describe('gliding into a final pose', () => {
  it.each(BOWLS)('the glide into the %s eases out and lands exactly, never faster than a stroll', (id) => {
    const spot = HOME.spots[id];
    const walk = 0.28;
    const goal = mealPoint(HOME, spot, REACH, HOME.player);
    let pos = standOff(HOME, spot, RADIUS, HOME.player);
    let heading = headingTo(pos, goal);
    const route = alignRoute(pos, goal, RADIUS, HOME);
    expect(route).toEqual({ target: goal, hop: true });
    let lastSpeed = Infinity, steps = 0, lastLeft = distance(pos, goal);
    while (distance(pos, goal) > 0 && steps < 600) {
      const s = hop(pos, heading, goal, walk, RADIUS, [], SIM_DT, true);
      const left = distance(s.pos, goal);
      expect(distance(pos, s.pos)).toBeLessThanOrEqual(walk * SIM_DT + 1e-12);
      // Never past the goal, never back.
      expect(left).toBeLessThanOrEqual(lastLeft);
      // Over the last 7 cm the pace only ever slows.
      if (lastLeft < 0.07) expect(s.speed).toBeLessThanOrEqual(lastSpeed + 1e-12);
      lastSpeed = s.speed;
      lastLeft = left;
      pos = s.pos;
      heading = s.heading;
      steps++;
    }
    expect(pos).toEqual(goal);
    // Under about a second and a half, from walking pace to a still stop.
    expect(steps * SIM_DT).toBeLessThan(1.5);
  });

  it('without the ease, a hop is exactly as it was', () => {
    const from = { x: 0.2, z: 0.1 }, to = { x: 0.5, z: 0.3 };
    const plain = hop(from, headingTo(from, to), to, 0.3, RADIUS, [], SIM_DT);
    expect(hop(from, headingTo(from, to), to, 0.3, RADIUS, [], SIM_DT, false)).toEqual(plain);
    const travel = 0.3 * SIM_DT;
    expect(distance(from, plain.pos)).toBeCloseTo(travel, 12);
  });

  it('the body reaches the pose exactly, turns square, and only then shows the loop', () => {
    const pack = mealFitPack('a');
    const spot = HOME.spots['food-bowl'];
    const goal = mealPoint(HOME, spot, REACH, HOME.player);
    const face = headingTo(goal, spot);
    const desire: Desire = { posture: 'stand', goal, gait: 'walk', face, loop: 'eat', lookAt: null, align: true };
    let frame: BodyFrame = {
      pos: { x: 0.4, z: 0.4 }, heading: Math.PI, speed: 0, action: 'idle', actionStartedAt: 0, posturePhase: null, posture: 'stand',
      body: { until: 0, contactAt: 0, gesture: null, queue: [] },
    };
    let now = 0, steps = 0, firstEat = -1;
    while (steps < 60 * 20) {
      now += SIM_DT;
      const res = stepBody(frame, desire, { pack, layout: HOME, neighbours: [], holding: false, now });
      if (res.action === 'eat' && firstEat < 0) {
        firstEat = steps;
        expect(res.pos).toEqual(goal);
        expect(Math.abs(angleDelta(res.heading, face))).toBeLessThanOrEqual(ALIGN_RAD);
      }
      if (firstEat < 0) expect(res.action === 'eat').toBe(false);
      if (res.action !== 'walk' && res.action !== 'eat' && distance(res.pos, goal) <= ALIGN_M) expect(res.action).toBe('idle');
      frame = res;
      steps++;
      if (firstEat >= 0 && steps > firstEat + 30) break;
    }
    expect(firstEat).toBeGreaterThan(0);
    expect(frame.pos).toEqual(goal);
    expect(frame.heading).toBeCloseTo(face, 12);
    expect(frame.action).toBe('eat');
  });
});
