import { describe, expect, it } from 'vitest';
import type { DogPack } from '../dogs/types';
import { HOME } from '../scenes/home/layout';
import { stepBody, type BodyFrame, type Desire } from './body';
import { mouthPoint } from './fetch';
import { clearance, closestPair, footprint, noseTip, spine, type Placed } from './footprint';
import { angleDelta, distance, headingTo } from './math';
import { arrived, mealPoint, steer, type Neighbour } from './navigation';
import { GIVE_UP_S, startFood, startToy, TRAVEL_S } from './plan';
import type { Routine, SimDog } from './state';
import { fakeContext, fakePack, mealFitPack, randomPlay, runFor } from './testing';
import { SIM_DT, type SimContext, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

/** The walking turn rate in navigation.ts: no turn in one step is ever larger. */
const MAX_TURN_PER_STEP = 4.5 * SIM_DT;
/** Trotting is the fastest any dog moves (body.ts). */
const TROT_FACTOR = 1.9;

/** A long-bodied walker that carries toys, and a dog of a slightly different size it meets. */
const walkerPack = (): DogPack => fakePack('a', 'steady', { radius: 0.22, gripReachM: 0.24 });
const otherPack = (): DogPack => mealFitPack('b', 'food-lover', { gripReachM: 0.23 });

const standing = (pos: Vec2, heading: number): BodyFrame => ({
  pos, heading, speed: 0, action: 'idle', actionStartedAt: 0, posturePhase: null, posture: 'stand',
  body: { until: 0, contactAt: 0, gesture: null, queue: [] },
});

const placed = (pack: DogPack, f: { readonly pos: Vec2; readonly heading: number }, holding: boolean): Placed =>
  ({ pos: f.pos, heading: f.heading, footprint: footprint(pack, holding) });

const neighbour = (pack: DogPack, f: { readonly pos: Vec2; readonly heading: number }, holding: boolean): Neighbour =>
  ({ ...placed(pack, f, holding), radius: pack.radius });

/** How far a point lies outside a body's footprint (negative inside it). */
function outside(p: Vec2, body: Placed): number {
  const [rear, front] = spine(body.pos, body.heading, body.footprint);
  return closestPair(p, p, rear, front).distance - body.footprint.halfWidth;
}

const walkTo = (goal: Vec2, face: Desire['face'] = null): Desire =>
  ({ posture: 'stand', goal, gait: 'walk', face, loop: 'idle', lookAt: null });

const stayAt = (face: number): Desire => ({ posture: 'stand', goal: null, gait: 'walk', face, loop: 'idle', lookAt: null });

describe('a dog carrying a toy walks up behind another and toward a point just past it', () => {
  // The other dog stands on open floor facing the window; the walker comes up straight behind it.
  const still: BodyFrame = standing({ x: -0.1, z: 0.1 }, Math.PI);
  const start = { x: -0.1, z: 0.8 }, goal = { x: -0.1, z: -0.45 };

  it('with circles round the centres alone, its muzzle would reach into the other’s rump (the case seen in the audit)', () => {
    const walker = walkerPack(), other = otherPack();
    let pos = start, heading = headingTo(start, goal), least = Infinity;
    for (let i = 0; i < 60 * 10; i++) {
      // No footprint of its own: only the circle spacing it had before.
      const s = steer(pos, heading, goal, walker.walkSpeed, walker.radius, [neighbour(other, still, false)], HOME, SIM_DT);
      pos = s.pos;
      heading = s.heading;
      least = Math.min(least, outside(noseTip(pos, heading, footprint(walker, true)), placed(other, still, false)));
    }
    expect(least).toBeLessThan(0);
  });

  it('keeps its muzzle and the toy outside the other’s body all the way, goes round, and arrives', () => {
    const walker = walkerPack(), other = otherPack();
    let a = standing(start, headingTo(start, goal));
    let arrivedAt = -1;
    for (let i = 0; i < 60 * 12; i++) {
      const before = a;
      a = stepBody(a, walkTo(goal), { pack: walker, layout: HOME, neighbours: [neighbour(other, still, false)], holding: true, now: (i + 1) * SIM_DT });
      const body = placed(other, still, false);
      expect(outside(noseTip(a.pos, a.heading, footprint(walker, true)), body)).toBeGreaterThanOrEqual(0);
      // The toy rides at the grip: it and its 4 cm of reach stay outside too.
      expect(outside(mouthPoint(a.pos, a.heading, walker), body)).toBeGreaterThanOrEqual(0.04);
      expect(clearance(placed(walker, a, true), body)).toBeGreaterThanOrEqual(0);
      expect(distance(before.pos, a.pos)).toBeLessThanOrEqual(walker.walkSpeed * SIM_DT + 1e-9);
      expect(Math.abs(angleDelta(before.heading, a.heading))).toBeLessThanOrEqual(MAX_TURN_PER_STEP + 1e-9);
      if (arrivedAt < 0 && arrived(a.pos, goal)) arrivedAt = (i + 1) * SIM_DT;
    }
    expect(arrivedAt).toBeGreaterThan(0);
    expect(arrivedAt).toBeLessThan(9);
  });

  it('up behind a dog in its meal pose, which then backs out toward it and walks off, neither body ever reaches into the other', () => {
    const walker = walkerPack(), other = otherPack();
    const bowl = HOME.spots['food-bowl'];
    const meal = mealPoint(HOME, bowl, other.meal!.reachM, HOME.player);
    const face = headingTo(meal, bowl);
    // On the line the eater backs out along: the walker starts a metre behind its meal point and
    // walks up to stand just behind its rump (half a metre behind the meal point, which circle
    // spacing alone allows with the muzzle and the toy inside the rump), then sets off past the bowl.
    const behind = (metres: number): Vec2 => ({ x: meal.x - Math.sin(face) * metres, z: meal.z - Math.cos(face) * metres });
    const waitAt = behind(0.5), aGoal = { x: -0.45, z: 0.5 }, bGoal = { x: 0.5, z: 0 };
    let a = standing(behind(1), face), b = standing(meal, face);
    let aAt = -1, bAt = -1;
    for (let i = 0; i < 60 * 20; i++) {
      const now = (i + 1) * SIM_DT;
      // It eats for two seconds, then leaves: straight back out of the bowl (toward the walker), then off.
      const bDesire: Desire = now < 2 ? { ...walkTo(meal, face), loop: 'eat', align: true } : walkTo(bGoal);
      b = stepBody(b, bDesire, { pack: other, layout: HOME, neighbours: [neighbour(walker, a, true)], holding: false, now });
      a = stepBody(a, walkTo(now < 4 ? waitAt : aGoal), { pack: walker, layout: HOME, neighbours: [neighbour(other, b, false)], holding: true, now });
      const aBody = placed(walker, a, true), bBody = placed(other, b, false);
      expect(outside(noseTip(a.pos, a.heading, aBody.footprint), bBody)).toBeGreaterThanOrEqual(0);
      expect(outside(noseTip(b.pos, b.heading, bBody.footprint), aBody)).toBeGreaterThanOrEqual(0);
      expect(clearance(aBody, bBody)).toBeGreaterThanOrEqual(0);
      if (aAt < 0 && arrived(a.pos, aGoal)) aAt = now;
      if (bAt < 0 && arrived(b.pos, bGoal)) bAt = now;
    }
    // Nobody waits for ever: both get where they were going.
    expect(aAt).toBeGreaterThan(0);
    expect(bAt).toBeGreaterThan(0);
  });
});

describe('turning on the spot beside another dog', () => {
  it('holds a turn that would swing its muzzle into the other’s body, then finishes it once the other walks on', () => {
    const turner = walkerPack(), other = otherPack();
    // Side by side, the turner's rump toward the other's flank; it would like to face the other way round.
    let a = standing({ x: 0.36, z: 0 }, Math.PI / 2);
    let b = standing({ x: 0, z: 0 }, 0);
    const want = -Math.PI / 2;
    let heldFor = 0, lastHeading = a.heading;
    for (let i = 0; i < 60 * 10; i++) {
      const now = (i + 1) * SIM_DT;
      const leaving = now >= 4;
      b = stepBody(b, leaving ? walkTo({ x: -0.9, z: 0.5 }) : stayAt(0), { pack: other, layout: HOME, neighbours: [neighbour(turner, a, false)], holding: false, now });
      a = stepBody(a, stayAt(want), { pack: turner, layout: HOME, neighbours: [neighbour(other, b, false)], holding: false, now });
      const aBody = placed(turner, a, false), bBody = placed(other, b, false);
      expect(outside(noseTip(a.pos, a.heading, aBody.footprint), bBody)).toBeGreaterThanOrEqual(0);
      expect(clearance(aBody, bBody)).toBeGreaterThanOrEqual(0);
      // It stands still while it turns, and the turn only ever goes one way: held, never rocked to and fro.
      expect(a.pos).toEqual({ x: 0.36, z: 0 });
      const turn = angleDelta(lastHeading, a.heading);
      expect(turn).toBeLessThanOrEqual(1e-12);
      expect(-turn).toBeLessThanOrEqual(3 * SIM_DT + 1e-9);
      if (!leaving && Math.abs(turn) < 1e-12) heldFor += SIM_DT;
      lastHeading = a.heading;
      if (now > 3.9 && now < 4) {
        // Held short of facing the other dog while it is still there.
        expect(Math.abs(angleDelta(a.heading, want))).toBeGreaterThan(0.3);
      }
    }
    expect(heldFor).toBeGreaterThan(1);
    expect(Math.abs(angleDelta(a.heading, want))).toBeLessThan(0.01);
  });
});

/** A dog that stays where it is put: settled and unbothered by company close by. */
const settledPack = (): DogPack =>
  fakePack('a', 'steady', { radius: 0.22, gripReachM: 0.239, walkSpeed: 0.32, personality: { ...fakePack('a').personality, crowdTolerance: 1 } });
const moverPack = (): DogPack => mealFitPack('b', 'food-lover', { gripReachM: 0.232 });

/**
 * Two dogs in a world: 'a' resting (sitting or lying, held there for minutes) at `rest` facing
 * `facing`, and 'b' standing at `start` (facing +z unless given) busy with `routine`; a ball on the
 * floor where asked, and its favourite food served when asked.
 */
function scene(o: {
  readonly rest: Vec2; readonly facing: number; readonly posture?: 'sit' | 'lie'; readonly start: Vec2; readonly startHeading?: number;
  readonly routine: Routine; readonly ball?: Vec2; readonly food?: boolean; readonly turner?: DogPack;
}): { readonly world: World; readonly ctx: SimContext } {
  const ctx = fakeContext([settledPack(), o.turner ?? moverPack()]);
  const w = createWorld(ctx, { seed: 1, roster: ['a', 'b'] });
  const a = w.dogs.a as SimDog, b = w.dogs.b as SimDog;
  const posture = o.posture ?? 'sit';
  const resting: SimDog = {
    ...a, pos: o.rest, heading: o.facing, posture, posturePhase: 'hold', action: posture,
    mind: { ...a.mind, routine: { kind: 'rest', posture, goal: null, facing: o.facing, hold: 999, settledAt: 0, until: 9999 } },
  };
  const busy: SimDog = { ...b, pos: o.start, heading: o.startHeading ?? 0, mind: { ...b.mind, routine: o.routine } };
  return {
    ctx,
    world: {
      ...w,
      dogs: { a: resting, b: busy },
      toys: o.ball ? { ball: { pos: o.ball, heldBy: null, inFlight: null } } : {},
      bowls: o.food ? { food: 'salmon', foodLeft: 1, water: 1 } : w.bowls,
    },
  };
}

/** What happened to 'b' over a run: each step's dog, and when it left its first routine (or -1). */
function follow(start: { readonly world: World; readonly ctx: SimContext }, seconds: number, left: (b: SimDog) => boolean) {
  let w = start.world, leftAt = -1, least = Infinity;
  const steps: SimDog[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    w = stepWorld(w, [], start.ctx);
    const a = w.dogs.a as SimDog, b = w.dogs.b as SimDog;
    steps.push(b);
    least = Math.min(least, clearance(placed(start.ctx.packs.get('a')!, a, false), placed(start.ctx.packs.get('b')!, b, b.holding !== null)));
    if (leftAt < 0 && left(b)) leftAt = w.t;
  }
  return { steps, leftAt, least };
}

/** The longest run (s) of steps on which a dog stands exactly still showing a travelling gait. */
function longestStillTravel(steps: readonly SimDog[]): number {
  let run = 0, longest = 0;
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1]!, b = steps[i]!;
    const still = a.pos.x === b.pos.x && a.pos.z === b.pos.z && a.heading === b.heading;
    run = still && (b.action === 'walk' || b.action === 'trot' || b.action === 'carry') ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest * SIM_DT;
}

/** Steps on which the heading turns back the other way from the step before. */
function reversals(steps: readonly SimDog[]): number {
  let count = 0;
  for (let i = 2; i < steps.length; i++) {
    const before = angleDelta(steps[i - 2]!.heading, steps[i - 1]!.heading), now = angleDelta(steps[i - 1]!.heading, steps[i]!.heading);
    if (before * now < -1e-12) count++;
  }
  return count;
}

describe('held up beside another dog, a routine still ends gracefully', () => {
  it('a fetch toward a toy just past a seated dog goes round or waits, never trotting on the spot, and picks up or gives up in time', () => {
    // The toy lies just off the seated dog's flank; the way to it runs into the seated body.
    const run = follow(scene({
      rest: { x: 0.15, z: 0.2 }, facing: -Math.PI / 2, start: { x: -0.9, z: 0.7 }, routine: startToy(0, 'ball', true, null), ball: { x: 0.1498, z: 0.008 },
    }), 30, (b) => b.mind.routine.kind !== 'toy' || b.mind.routine.stage !== 'chase');
    expect(run.leftAt).toBeGreaterThan(0);
    expect(run.leftAt).toBeLessThan(GIVE_UP_S + 5);
    // Its heading never rocks to and fro while it chases (the trot on the spot this replaced did so for 40 s).
    expect(reversals(run.steps.slice(0, Math.round(run.leftAt * 60)))).toBeLessThan(20);
    expect(run.least).toBeGreaterThanOrEqual(0);
  });

  it('a dog going to its meal pose beside a seated dog eats, or ends its visit, rather than standing short of the bowl', () => {
    const run = follow(scene({ rest: { x: -0.2, z: 0.5 }, facing: Math.PI / 2, start: { x: 0.6, z: -0.7 }, routine: startFood(0), food: true }), 30,
      (b) => b.mind.routine.kind !== 'food' || b.action === 'eat');
    expect(run.leftAt).toBeGreaterThan(0);
    expect(longestStillTravel(run.steps)).toBeLessThan(GIVE_UP_S + 1);
    expect(run.least).toBeGreaterThanOrEqual(0);
  });

  it('a turn on the spot blocked for good by a dog lying still ends its routine after GIVE_UP_S, and the next routine starts', () => {
    // Side by side, rump toward the lying dog's flank: turning round to sit facing the other way would
    // swing its head into the lying dog, which never moves.
    const settle: Routine = { kind: 'rest', posture: 'sit', goal: null, facing: -Math.PI / 2, hold: 60, settledAt: null, until: 200 };
    const run = follow(scene({
      rest: { x: 0, z: 0 }, facing: 0, posture: 'lie', start: { x: 0.36, z: 0 }, startHeading: Math.PI / 2, routine: settle,
      turner: fakePack('b', 'steady', { radius: 0.22, gripReachM: 0.24, personality: { ...fakePack('b').personality, crowdTolerance: 1 } }),
    }), 20, (b) => b.mind.routine.kind !== 'rest' || b.mind.routine.until !== settle.until);
    const heldFrom = run.steps.findIndex((b) => b.mind.turnHeldFor > 0) * SIM_DT;
    expect(heldFrom).toBeGreaterThan(0);
    expect(run.leftAt).toBeGreaterThan(heldFrom);
    expect(run.leftAt - heldFrom).toBeLessThanOrEqual(GIVE_UP_S + 3 * SIM_DT);
    // Every hold ends by GIVE_UP_S (one step to notice it), whatever comes next.
    expect(Math.max(...run.steps.map((b) => b.mind.turnHeldFor))).toBeLessThanOrEqual(GIVE_UP_S + 2 * SIM_DT);
    expect(run.least).toBeGreaterThanOrEqual(0);
  });
});

describe('dogs keep their bodies apart through minutes of random play', () => {
  const trio = (): DogPack[] => [walkerPack(), otherPack(), fakePack('c', 'picky')];

  it.each([2, 3])('with %i dogs over several seeds: no overlap, moves and turns within their limits, nobody held up for ever', (count) => {
    const problems = new Set<string>();
    const check = (ok: boolean, what: string): void => {
      if (!ok) problems.add(what);
    };
    let least = Infinity, longestHeld = 0, longestTurnHeld = 0, longestStill = 0;
    const stillFor = new Map<string, number>();
    for (let seed = 1; seed <= 5; seed++) {
      const packs = trio().slice(0, count);
      const ctx = fakeContext(packs);
      const roster = packs.map((p) => p.id);
      runFor(createWorld(ctx, { seed, roster }), ctx, 150, randomPlay(seed * 17, roster), (prev, next) => {
        for (const id of roster) {
          const a = prev.dogs[id] as SimDog, b = next.dogs[id] as SimDog;
          const pack = ctx.packs.get(id) as DogPack;
          // settlePoint sets a centre a micrometre clear of a prop's rim, so a step that slides round a
          // bowl can come out up to a micrometre longer than the trot allows.
          check(distance(a.pos, b.pos) <= pack.walkSpeed * TROT_FACTOR * SIM_DT + 1e-6, 'moves no faster than a trot');
          check(Math.abs(angleDelta(a.heading, b.heading)) <= MAX_TURN_PER_STEP + 1e-9, 'turns no faster than a walking turn');
          // Held up short of a goal (not moving, not there): it settles, gives up or moves on before long.
          longestHeld = Math.max(longestHeld, b.mind.stuck?.seconds ?? 0);
          // A turn on the spot held by another body, and standing exactly still while showing a travelling gait.
          longestTurnHeld = Math.max(longestTurnHeld, b.mind.turnHeldFor);
          const still = a.pos.x === b.pos.x && a.pos.z === b.pos.z && a.heading === b.heading && (b.action === 'walk' || b.action === 'trot' || b.action === 'carry');
          stillFor.set(id, still ? (stillFor.get(id) ?? 0) + SIM_DT : 0);
          longestStill = Math.max(longestStill, stillFor.get(id) ?? 0);
        }
        for (let i = 0; i < roster.length; i++) {
          for (let j = i + 1; j < roster.length; j++) {
            const x = next.dogs[roster[i]!] as SimDog, y = next.dogs[roster[j]!] as SimDog;
            const c = clearance(placed(ctx.packs.get(x.id)!, x, x.holding !== null), placed(ctx.packs.get(y.id)!, y, y.holding !== null));
            least = Math.min(least, c);
          }
        }
      });
    }
    expect([...problems]).toEqual([]);
    // Overlap by no more than 2 mm, ever.
    expect(least).toBeGreaterThanOrEqual(-0.002);
    // Held-up goals end through `reached` (1.5 s), GIVE_UP_S (4 s) or the routine's own end, within the
    // time a routine allows to cross the room twice. (The longest here is 9 s with three dogs; the
    // circle spacing alone gave nearly 11 s on the same seeds.)
    expect(longestHeld).toBeLessThan(TRAVEL_S);
    // A held turn ends its routine after GIVE_UP_S, and nobody stands still showing a walk for long.
    expect(longestTurnHeld).toBeLessThanOrEqual(GIVE_UP_S + 2 * SIM_DT);
    expect(longestStill).toBeLessThan(GIVE_UP_S + 2);
  });
});
