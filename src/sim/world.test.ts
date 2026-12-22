import { afterEach, describe, expect, it, vi } from 'vitest';
import { MOOD_IDS, resolveAction, type DogPack } from '../dogs/types';
import { WANT_IDS } from '../game/ids';
import { perchHeightAt } from '../scenes/home/layout';
import { contactCue } from './body';
import { SHY_BOLDNESS } from './habits';
import { distance } from './math';
import { mealPoint, propExit, standOff } from './navigation';
import type { SimDog } from './state';
import { fakeContext, fakePack, randomPlay, runFor } from './testing';
import { SIM_DT, WANT_CAP, type SimContext, type Vec2 } from './types';
import { NOTICE_AT, noticeableWant } from './wants';
import { createWorld, stepWorld } from './world';

/**
 * Three profiles carrying every habit the brain reads; the steady one naps on the sofa seat. The
 * picky one's pickup and drop make contact part-way through their clips; the others at the end.
 */
const packs = (): DogPack[] => [
  fakePack('a', 'picky', {
    actions: {
      ...fakePack('a').actions,
      pickup: { kind: 'once', clip: { clip: 'pickup', seconds: 0.5 }, contactSeconds: 0.25, tags: ['play'] },
      drop: { kind: 'once', clip: { clip: 'drop', seconds: 0.45 }, contactSeconds: 0.2, tags: ['play'] },
    },
    sounds: { greet: 'huff', bark: 'bark', grumble: 'huff' },
    habits: [{ kind: 'attention-bark', gesture: 'look_around' }, { kind: 'keep-away' }, { kind: 'paw-grumble' }, { kind: 'paws-up-greet' }, { kind: 'lap-rest' }],
  }),
  fakePack('b', 'food-lover', { habits: [{ kind: 'begging' }, { kind: 'play-flee' }, { kind: 'touching-nap' }, { kind: 'come-along', arrivesWith: 'walks' }] }),
  fakePack('c', 'steady', { preferences: { ...fakePack('c').preferences, napSpot: 'sofa' } }),
];
const ROSTER = ['a', 'b', 'c'];

it('keeps room visits and button tosses identical with release options absent or off', () => {
  const roster = packs();
  const plain = fakeContext(roster);
  const features = { 'home.closeUp': 'room', 'play.dragToss': 'button' } as const;
  const off = fakeContext(roster, { features });
  expect(plain.features).toBeUndefined();
  expect(off.features).toBe(features);
  const start = createWorld(plain, { seed: 7, roster: ROSTER });
  const button = { kind: 'toss-toy', toy: 'ball', to: { x: 0.1, z: 0 } } as const;
  for (const ctx of [plain, off]) {
    expect(stepWorld(start, [{ kind: 'attend', dog: 'a' }], ctx)).toEqual(stepWorld(start, [], plain));
    expect(stepWorld(start, [{ ...button, aim: { x: 0.3, z: -0.5 } }], ctx)).toEqual(stepWorld(start, [button], plain));
  }
});

/** The same three, with the food lover meeting its bowls in a meal pose. */
const withMealFit = (): DogPack[] =>
  packs().map((p) => (p.id === 'b' ? { ...p, radius: 0.207, walkSpeed: 0.28, meal: { reachM: 0.26, clipAimsHead: true } } : p));
const ROSTERS = [['three ordinary packs', packs], ['one pack with a meal fit', withMealFit]] as const;

/** Inside a prop's circle only on a perch, a hop, or (with a meal fit) the straight glide to or from its meal pose at a bowl. */
function insideOnlyWhereAllowed(pos: Vec2, pack: DogPack, layout: SimContext['layout']): boolean {
  if (propExit(pos, pack.radius, layout) === null) return true;
  if (!pack.meal) return false;
  return (['food-bowl', 'water-bowl'] as const).some((id) => {
    const spot = layout.spots[id];
    const a = standOff(layout, spot, pack.radius, spot), b = mealPoint(layout, spot, pack.meal!.reachM, spot);
    const abx = b.x - a.x, abz = b.z - a.z, len2 = abx * abx + abz * abz;
    const t = Math.min(1, Math.max(0, ((pos.x - a.x) * abx + (pos.z - a.z) * abz) / len2));
    return distance(pos, { x: a.x + abx * t, z: a.z + abz * t }) <= 0.08;
  });
}

const randomIntents = (seed: number) => randomPlay(seed, ROSTER);

afterEach(() => {
  vi.useRealTimers();
});

describe('createWorld', () => {
  it('starts every dog calm, content to mildly ready, with fixed values', () => {
    const ctx = fakeContext(packs());
    const world = createWorld(ctx, { seed: 1, roster: ROSTER });
    expect(world.order).toEqual(ROSTER);
    expect(world.events).toEqual([]);
    for (const id of ROSTER) {
      const dog = world.dogs[id];
      expect(dog.mood).toBe('content');
      expect(dog.attentive).toBe(0);
      expect(noticeableWant(dog)).toBeNull();
      for (const w of WANT_IDS) expect(dog.wants[w]).toBeLessThan(NOTICE_AT);
    }
  });

  it('ignores unknown and repeated roster ids', () => {
    const ctx = fakeContext(packs());
    expect(createWorld(ctx, { seed: 1, roster: ['b', 'missing', 'b', 'a'] }).order).toEqual(['b', 'a']);
  });

  it('time away changes nothing: the same session after a day or five years is identical', () => {
    const ctx = fakeContext(packs());
    const session = () => runFor(createWorld(ctx, { seed: 9, roster: ROSTER }), ctx, 20, randomIntents(4)).world;
    // Epoch milliseconds for a December morning; the system clock is moved, the sim never looks.
    const DAY_MS = 86_400_000;
    const morning = 1_798_189_200_000;
    vi.useFakeTimers();
    vi.setSystemTime(morning);
    const now = session();
    for (const gapDays of [0, 1, 30, 365, 5 * 365]) {
      vi.setSystemTime(morning + gapDays * DAY_MS);
      expect(session()).toEqual(now);
    }
  });
});

describe('stepWorld', () => {
  it.each(ROSTERS)('is deterministic with %s: the same seed and intents give the same world', (_, roster) => {
    const ctx = fakeContext(roster());
    const run = (seed: number) => runFor(createWorld(ctx, { seed, roster: ROSTER }), ctx, 60, randomIntents(77)).world;
    const first = run(5);
    expect(run(5)).toEqual(first);
    expect(run(6)).not.toEqual(first);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
  });

  it('advances exactly one fixed step and reports only that step’s events', () => {
    const ctx = fakeContext(packs());
    const w0 = createWorld(ctx, { seed: 2, roster: ROSTER });
    const w1 = stepWorld(w0, [{ kind: 'serve-food', food: 'salmon' }], ctx);
    expect(w1.tick).toBe(1);
    expect(w1.t).toBeCloseTo(SIM_DT, 12);
    expect(w1.events).toContainEqual({ kind: 'cue', dog: null, cue: 'bowl' });
    const w2 = stepWorld(w1, [], ctx);
    expect(w2.events).not.toContainEqual({ kind: 'cue', dog: null, cue: 'bowl' });
    expect(w0.bowls.food).toBeNull();
  });

  const visits = ROSTERS.flatMap(([name, roster]) => [false, true].map((bedsInTurn) => ({ name, roster, bedsInTurn })));
  it.each(visits)('keeps the gentle rules during random play with $name and beds in turn set to $bedsInTurn', ({ roster, bedsInTurn }) => {
    const problems = new Set<string>();
    const check = (ok: boolean, what: string): void => {
      if (!ok) problems.add(what);
    };
    for (let seed = 1; seed <= 6; seed++) {
      const ctx = fakeContext(roster(), bedsInTurn ? { features: { 'rest.beds': 'beds-in-turn' } } : {});
      const { floor } = ctx.layout;
      const pads = { ...ctx.layout, perches: ctx.layout.perches?.filter((p) => p.spot.startsWith('bed-')) };
      const sounds = new Map<string, number>();
      runFor(createWorld(ctx, { seed, roster: ROSTER }), ctx, 150, randomIntents(seed * 31), (prev, next) => {
        check(next.events.length < 40, 'events are only this step');
        for (const e of next.events) {
          if (e.kind !== 'habit' || (e.habit !== 'attention-bark' && e.habit !== 'paw-grumble')) continue;
          // One attention-bark a minute at most; one grumble per tucked paw.
          const key = `${e.dog}:${e.habit}`, gap = e.habit === 'attention-bark' ? 60 : 6;
          check(next.t - (sounds.get(key) ?? -Infinity) >= gap - 1e-9, `${e.habit} not repeated`);
          sounds.set(key, next.t);
        }
        for (const id of next.order) {
          const a = prev.dogs[id] as SimDog, b = next.dogs[id] as SimDog;
          const pack = ctx.packs.get(id) as DogPack;
          check(pack.personality.boldness < SHY_BOLDNESS || b.mood !== 'shy', 'only a reserved dog is shy');
          // No jumps: never faster than a trot, onto and off the sofa seat included.
          // settlePoint sets a centre a micrometre clear of a prop's rim, so a step that slides round one can
          // come out up to a micrometre longer than the trot allows (as keepApart.test.ts allows).
          check(distance(a.pos, b.pos) <= pack.walkSpeed * 1.9 * SIM_DT + 1e-6, 'moves no faster than a trot');
          const overPad = bedsInTurn && perchHeightAt(pads, b.pos) > 0;
          check(pack.preferences.napSpot === 'sofa' || overPad || perchHeightAt(ctx.layout, b.pos) === 0, 'only a rest spot or hop is elevated');
          check((MOOD_IDS as readonly string[]).includes(b.mood), `mood ${b.mood}`);
          for (const w of WANT_IDS) check(b.wants[w] >= 0 && b.wants[w] <= WANT_CAP, `want ${w} in range`);
          check(b.attentive >= 0 && b.attentive <= 1, 'attentive in range');
          check([b.pos.x, b.pos.z, b.heading, b.speed, b.actionStartedAt].every(Number.isFinite), 'finite numbers');
          check(b.pos.x >= floor.minX && b.pos.x <= floor.maxX && b.pos.z >= floor.minZ && b.pos.z <= floor.maxZ, 'on the floor');
          check(pack.actions[b.action] !== undefined, `action ${b.action} bound`);
          check(insideOnlyWhereAllowed(b.pos, pack, ctx.layout), 'inside a prop only on a perch, a hop or a meal glide');
          // Never sits or lies down with its front in a bowl.
          check(b.posture === 'stand' || propExit(b.pos, pack.radius, ctx.layout) === null, 'rests only outside a prop');
          // Posture chains: leaving a posture always plays its exit; entering always plays its enter.
          if (a.posture !== 'stand' && b.posture !== a.posture) {
            check(a.posturePhase === 'exit', 'posture left through its exit');
            // Straight on into the next posture's enter is fine; skipping either half is not.
            if (b.posture !== 'stand') check(b.posturePhase === 'enter', 'next posture entered');
          }
          if (a.posture === 'stand' && b.posture !== 'stand') check(b.posturePhase === 'enter', 'posture entered');
          // A running one-shot or phase is never cut.
          if (a.mind.body.until > next.t) check(b.action === a.action && b.posturePhase === a.posturePhase, 'one-shot not cut');
          if (b.holding !== null) check(next.toys[b.holding]?.heldBy === id, 'held toy follows its dog');
          // Toys change hands only at a pickup's or drop's contact: mid-clip with a cue, else as it ends.
          const handed = a.holding === null && b.holding !== null ? 'pickup' : a.holding !== null && b.holding === null ? 'drop' : null;
          if (handed !== null) {
            check(a.mind.body.gesture === handed, `${handed} hands over during its gesture`);
            if (contactCue(pack, handed) !== null) check(b.action === resolveAction(pack, handed), `${handed} clip plays on after contact`);
          }
        }
        for (const e of next.events) if (e.kind === 'mood') check((MOOD_IDS as readonly string[]).includes(e.mood), 'mood event');
      });
    }
    expect([...problems]).toEqual([]);
  });

  it('posture phases last as long as the pack’s clips say', () => {
    const ctx = fakeContext([fakePack('a')]);
    let world = createWorld(ctx, { seed: 3, roster: ['a'] });
    // Settle into a sit, then call: the exit lasts exactly the pack's sit-exit seconds.
    const dog = world.dogs.a as SimDog;
    const sitting: SimDog = { ...dog, mind: { ...dog.mind, routine: { kind: 'rest', posture: 'sit', goal: null, facing: null, hold: 60, settledAt: null, until: 99 } } };
    world = { ...world, dogs: { a: sitting } };
    const phases: { phase: string | null; at: number }[] = [];
    let step = 0;
    runFor(world, ctx, 6, () => (++step === 3 * 60 ? [{ kind: 'call', dog: 'a' }] : []), (prev, next) => {
      if (prev.dogs.a.posturePhase !== next.dogs.a.posturePhase) phases.push({ phase: next.dogs.a.posturePhase, at: next.t });
    });
    const enter = phases.find((p) => p.phase === 'enter');
    const hold = phases.find((p) => p.phase === 'hold');
    const exit = phases.find((p) => p.phase === 'exit');
    const after = phases.find((p) => exit && p.at > exit.at);
    expect(enter && hold && exit && after).toBeTruthy();
    expect(hold!.at - enter!.at).toBeCloseTo(0.55, 1);
    expect(after!.at - exit!.at).toBeCloseTo(0.45, 1);
  });

  it('steps three dogs in well under 0.2 ms on average', () => {
    const ctx = fakeContext(packs());
    const input = randomIntents(12);
    let world = runFor(createWorld(ctx, { seed: 8, roster: ROSTER }), ctx, 10, input).world;
    // Only this benchmark reads a timer: Node's monotonic clock, never the sim.
    const timer = (globalThis as unknown as { process: { hrtime: { bigint(): bigint } } }).process.hrtime;
    // The best of three stretches of 1000 steps, one after another, so other test files running alongside
    // (the full suite runs them in parallel) do not decide it: the bound itself is unchanged.
    const steps = 1000;
    let msPerStep = Infinity;
    for (let run = 0; run < 3; run++) {
      const started = timer.bigint();
      for (let i = 0; i < steps; i++) world = stepWorld(world, input(world), ctx);
      msPerStep = Math.min(msPerStep, Number(timer.bigint() - started) / 1e6 / steps);
    }
    expect(msPerStep).toBeLessThan(0.2);
  });
});
