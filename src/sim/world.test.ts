import { afterEach, describe, expect, it, vi } from 'vitest';
import { MOOD_IDS, type DogPack } from '../dogs/types';
import { WANT_IDS } from '../game/ids';
import { perchHeightAt } from '../scenes/home/layout';
import { SHY_BOLDNESS } from './habits';
import { distance } from './math';
import type { SimDog } from './state';
import { fakeContext, fakePack, randomPlay, runFor } from './testing';
import { SIM_DT, WANT_CAP } from './types';
import { NOTICE_AT, noticeableWant } from './wants';
import { createWorld, stepWorld } from './world';

/** Three profiles carrying every habit the brain reads; the steady one naps on the sofa seat. */
const packs = (): DogPack[] => [
  fakePack('a', 'picky', {
    sounds: { greet: 'huff', bark: 'bark', grumble: 'huff' },
    habits: [{ kind: 'attention-bark', gesture: 'look_around' }, { kind: 'keep-away' }, { kind: 'paw-grumble' }, { kind: 'paws-up-greet' }, { kind: 'lap-rest' }],
  }),
  fakePack('b', 'food-lover', { habits: [{ kind: 'begging' }, { kind: 'play-flee' }, { kind: 'touching-nap' }, { kind: 'come-along', arrivesWith: 'walks' }] }),
  fakePack('c', 'steady', { preferences: { ...fakePack('c').preferences, napSpot: 'sofa' } }),
];
const ROSTER = ['a', 'b', 'c'];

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
  it('is deterministic: the same seed and intents give the same world', () => {
    const ctx = fakeContext(packs());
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

  it('keeps every dog inside the gentle rules through minutes of random play', () => {
    const problems = new Set<string>();
    const check = (ok: boolean, what: string): void => {
      if (!ok) problems.add(what);
    };
    for (let seed = 1; seed <= 6; seed++) {
      const ctx = fakeContext(packs());
      const { floor } = ctx.layout;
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
          check(distance(a.pos, b.pos) <= pack.walkSpeed * 1.9 * SIM_DT + 1e-9, 'moves no faster than a trot');
          check(pack.preferences.napSpot === 'sofa' || perchHeightAt(ctx.layout, b.pos) === 0, 'only its nap goer is on the seat');
          check((MOOD_IDS as readonly string[]).includes(b.mood), `mood ${b.mood}`);
          for (const w of WANT_IDS) check(b.wants[w] >= 0 && b.wants[w] <= WANT_CAP, `want ${w} in range`);
          check(b.attentive >= 0 && b.attentive <= 1, 'attentive in range');
          check([b.pos.x, b.pos.z, b.heading, b.speed, b.actionStartedAt].every(Number.isFinite), 'finite numbers');
          check(b.pos.x >= floor.minX && b.pos.x <= floor.maxX && b.pos.z >= floor.minZ && b.pos.z <= floor.maxZ, 'on the floor');
          check(pack.actions[b.action] !== undefined, `action ${b.action} bound`);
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
    const steps = 3000;
    const started = timer.bigint();
    for (let i = 0; i < steps; i++) world = stepWorld(world, input(world), ctx);
    const msPerStep = Number(timer.bigint() - started) / 1e6 / steps;
    expect(msPerStep).toBeLessThan(0.2);
  });
});
