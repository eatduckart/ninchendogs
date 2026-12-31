import { describe, expect, it } from 'vitest';
import { stepBody } from './body';
import { setDownHeading } from './fetch';
import { gaveWayAt } from './plan';
import { HOME } from '../scenes/home/layout';
import { DOG_PACKS } from '../dogs/registry';
import { resolveAction } from '../dogs/types';
import { FOOD_IDS, TOY_IDS, type FoodId, type ToyId } from '../game/ids';
import { angleDelta, distance } from './math';
import { nextRandom } from './rng';
import type { SimDog } from './state';
import { fakeContext, fakePack } from './testing';
import { SIM_DT, type Intent, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

/**
 * The review of the toss fixes (2026-12-18) found a dog showing its walk on the spot for 15 s when meals and
 * tosses mixed: held up on a goal the brain added (backing out of its bowl), its hold was never counted. And
 * the recordings showed a gait flipping walk and trot on one spot, rocking its heading. Whatever holds a dog
 * up, and whatever its goal, it never shows a gait for long while it gets nowhere.
 */
const GAITS = new Set(['walk', 'trot', 'carry', 'run']);
/** Getting nowhere: no further than this from anywhere it was in the last WINDOW_S, nor turned round more than TURNED_RAD (that is setting off). */
const NOWHERE_M = 0.05;
const WINDOW_S = 0.8;
const TURNED_RAD = 1;

function mixedPlay(seed: number): (w: World) => readonly Intent[] {
  let s = (seed * 7919) >>> 0 || 1;
  const draw = (): number => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
  let step = 0;
  return () => {
    step++;
    const intents: Intent[] = [];
    if (step % (60 * 25) === 60) intents.push({ kind: 'serve-food', food: FOOD_IDS[Math.floor(draw() * FOOD_IDS.length)] as FoodId });
    if (step % (60 * 40) === 90) intents.push({ kind: 'serve-water' });
    if (step > 600 && step % (60 * 6) === 0) {
      intents.push({ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 1.6 - 0.8, z: draw() * 0.9 - 0.9 }, camera: { aspect: 786 / 1704, zoom: 1, pan: 0, goal: null } });
    }
    return intents;
  };
}

// Both checks use the same deterministic play. Keep just the observations from each
// 120-second run, with the original ten seeds for movement and twelve for meals.
function observeMixedPlay(ctx = fakeContext(DOG_PACKS)) {
  const roster = DOG_PACKS.map((p) => p.id);
  const span = Math.round(WINDOW_S / SIM_DT);
  let longest = 0, where = '', gaitSteps = 0;
  let careRoutines = 0, gaveWay = 0;
  const left: string[] = [];
  for (let seed = 1; seed <= 12; seed++) {
    let w = createWorld(ctx, { seed, roster });
    const play = mixedPlay(seed);
    const trail: Record<string, { pos: Vec2; heading: number }[]> = {};
    const run: Record<string, number> = {};
    for (let i = 0; i < 60 * 120; i++) {
      const prev = w;
      w = stepWorld(w, play(w), ctx);
      for (const id of roster) {
        const a = prev.dogs[id] as SimDog, d = w.dogs[id] as SimDog;
        const ra = a.mind.routine, rb = d.mind.routine;
        const care = (r: SimDog['mind']['routine']): boolean => r.kind === 'food' || r.kind === 'water';
        if (care(rb) && !care(ra)) careRoutines++;
        if (d.mind.giveWay && d.mind.giveWay !== a.mind.giveWay) gaveWay++;
        // Count an early end on the way to the bowl only when giving way, excluding a switch to a toy.
        if ((ra.kind === 'food' || ra.kind === 'water') && rb.kind !== ra.kind && rb.kind !== 'toy' && (ra.stage === 'go' || ra.stage === 'wait') && (a.mind.giveWay || d.mind.giveWay)) {
          left.push(`seed ${seed}, dog ${roster.indexOf(id) + 1}, t ${w.t.toFixed(2)}, ${ra.kind} at ${ra.stage}`);
        }

        if (seed > 10) continue;
        const pack = ctx.packs.get(id)!;
        const t = (trail[id] ??= []);
        t.push({ pos: d.pos, heading: d.heading });
        if (t.length > span) t.shift();
        const gait = d.posture === 'stand' && [...GAITS].some((g) => d.action === resolveAction(pack, g as never));
        if (gait) gaitSteps++;
        const turned = Math.abs(angleDelta((t[0] as { heading: number }).heading, d.heading));
        const nowhere = gait && t.length === span && t.every((p) => distance(p.pos, d.pos) < NOWHERE_M) && turned < TURNED_RAD;
        run[id] = nowhere ? (run[id] ?? 0) + SIM_DT : 0;
        if ((run[id] ?? 0) > longest) {
          longest = run[id] ?? 0;
          where = `seed ${seed}, dog ${roster.indexOf(id) + 1}, t ${w.t.toFixed(2)}, ${d.mind.routine.kind}`;
        }
      }
    }
  }
  return { longest, where, gaitSteps, careRoutines, gaveWay, left };
}

let mixed: ReturnType<typeof observeMixedPlay> | undefined;

describe('a dog held up on its way', () => {
  it('never shows its walk or trot for long while it gets nowhere, with meals and tosses mixed', () => {
    const { longest, where, gaitSteps } = (mixed ??= observeMixedPlay());
    console.info(`mixed play: a gait shown while getting nowhere for at most ${longest.toFixed(2)} s past ${WINDOW_S} s (${where}); ${gaitSteps} gait steps`);
    expect(gaitSteps).toBeGreaterThan(20_000);
    // (Past the 0.8 s window it takes to see it, from a standstill: within a second more it stands, its idle shown.)
    expect(longest, where).toBeLessThanOrEqual(1);
  }, 120_000);

  it('keeps the same travel and care bounds in the wider room', () => {
    const ctx = fakeContext(DOG_PACKS, { features: { 'home.room': 'wider' } });
    const { longest, where, gaitSteps, careRoutines, gaveWay, left } = observeMixedPlay(ctx);
    console.info(`Wider room: longest walk in one place ${longest.toFixed(2)} s over ${gaitSteps} steps`);
    expect(gaitSteps).toBeGreaterThan(20_000);
    expect(longest, where).toBeLessThanOrEqual(1);
    expect(careRoutines).toBeGreaterThan(70);
    expect(gaveWay).toBeGreaterThan(20);
    expect(left).toEqual([]);
  }, 120_000);
});

describe('giving way to another dog', () => {
  it('never makes a dog leave its meal or its drink, with meals and tosses mixed', () => {
    // The review of the spacing fixes (2026-12-18): a dog that gave way on its way to the bowl let its meal be,
    // and two dogs once let theirs be at the same moment (turning from the bowl, 8.2; tension over food, 8.12).
    const { careRoutines, gaveWay, left } = (mixed ??= observeMixedPlay());
    console.info(`meals and drinks: ${careRoutines} begun, ${gaveWay} times a dog gave way, ${left.length} let be as it gave way`);
    // (2026-12-18: 80 with tosses judged in the tuned follow framing; it was over 80.)
    expect(careRoutines).toBeGreaterThan(70);
    expect(gaveWay).toBeGreaterThan(20);
    expect(left).toEqual([]);
  }, 120_000);

  it('counts as having got there only close to where it was going', () => {
    // The review: giving way anywhere on the way back with a toy counted as having reached the player, so the
    // toy went down, and the proud sit came, wherever it gave way.
    const ctx = fakeContext([fakePack('a')]);
    const dog = createWorld(ctx, { seed: 1, roster: ['a'] }).dogs.a as SimDog;
    const goal = { x: 0, z: 0.56 };
    const giving = (pos: Vec2): SimDog => ({ ...dog, pos, mind: { ...dog.mind, giveWay: { goal, to: pos, since: 1, until: 1, keep: 9, turn: false } } });
    expect(gaveWayAt(giving({ x: 0, z: 0.2 }), goal)).toBe(true);
    expect(gaveWayAt(giving({ x: 0, z: -0.6 }), goal)).toBe(false);
  });
});

describe('a wait for room to put the head down', () => {
  it('counts only for the one-shot it began for: a set-down let be passes none of its wait to the next pickup', () => {
    // The review: the wait was cleared only as a one-shot started, so a set-down that waited and was let be
    // passed its wait on, and the next pickup went down at once with another dog's head right there.
    const pack = fakePack('a');
    const other = { pos: { x: 0, z: 0.42 }, radius: pack.radius, heading: Math.PI, footprint: { front: 0.2, rear: 0.1, halfWidth: 0.08, head: { back: 0, front: 0.2, halfWidth: 0.1 } }, dog: true };
    const frame = {
      pos: { x: 0, z: 0 }, heading: 0, speed: 0, action: 'idle' as const, actionStartedAt: 0, posturePhase: null, posture: 'stand' as const,
      body: { until: 0, contactAt: 0, gesture: null, queue: ['pickup' as const], roomWait: 1.9, roomWaitFor: 'drop' as const },
    };
    const world = { pack, layout: HOME, neighbours: [other], holding: false, now: 5 };
    const desire = { posture: 'stand' as const, goal: null, gait: 'walk' as const, face: null, loop: 'idle' as const, lookAt: null };
    const res = stepBody(frame, desire, world);
    // It waits for room, afresh: the pickup has not started.
    expect(res.body.gesture).toBeNull();
    expect(res.body.roomWait).toBeCloseTo(SIM_DT);
    expect(res.body.roomWaitFor).toBe('pickup');
  });
});


describe('setting a toy down among others', () => {
  it('turns a little first when another toy lies right ahead of its muzzle, so it never sets one into another', () => {
    // The busy-play check (2026-12-18): with toys brought back to the player's feet, one was set 1.5 mm into another.
    const pack = DOG_PACKS[0]!;
    const ctx = fakeContext([pack]);
    const w = createWorld(ctx, { seed: 1, roster: [pack.id] });
    const dog = { ...(w.dogs[pack.id] as SimDog), pos: { x: 0, z: 0 }, heading: 0, holding: 'rope' as const };
    const env = (toys: World['toys']) => ({
      dog, pack, layout: HOME, now: 1, index: 0, count: 1, others: [], radiusOf: () => pack.radius, bodies: [],
      scratch: { bowls: w.bowls, toys, events: [], eater: null, drinker: null },
    });
    // Open floor ahead: it sets the toy down as it stands.
    expect(setDownHeading(dog.pos, 0, pack, 'rope', env({}))).toBe(0);
    // A toy lying right where the rope would go: it turns, and only a little.
    const at = (a: number, d: number) => ({ pos: { x: Math.sin(a) * d, z: Math.cos(a) * d }, heldBy: null, inFlight: null });
    const turned = setDownHeading(dog.pos, 0, pack, 'rope', env({ ball: at(0, 0.42), macaron: at(-0.45, 0.42), 'purple-chicken': at(0.4, 0.5) }));
    expect(turned).not.toBe(0);
    expect(Math.abs(turned)).toBeLessThanOrEqual(1.05 + 1e-9);
  });
});

describe('a reach down to pick a toy up', () => {
  it('is never left waiting in the queue once nothing wants it: a dog called away never puts its head down at nothing later', () => {
    // The toss audit (2026-12-18) saw a pickup at nothing; the heads check found one played long after, into the other dog's face.
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    const w0 = createWorld(ctx, { seed: 4, roster });
    const id = roster[0]!;
    const dog = w0.dogs[id] as SimDog;
    const queued: World = { ...w0, dogs: { ...w0.dogs, [id]: { ...dog, mind: { ...dog.mind, routine: { kind: 'idle', until: 99 }, body: { ...dog.mind.body, queue: ['pickup'] } } } } };
    const next = stepWorld(queued, [], ctx);
    const d = next.dogs[id] as SimDog;
    expect(d.mind.body.queue).not.toContain('pickup');
    expect(d.mind.body.gesture).not.toBe('pickup');
  });
});
