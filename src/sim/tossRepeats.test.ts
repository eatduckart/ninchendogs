import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { ASK_WAIT_S } from './intents';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import { VIEW_ASPECT } from './tossPath';
import { SIM_HZ, type Intent, type World } from './types';
import { createWorld, stepWorld } from './world';

const target = (x: number, z: number, zoom = 1) => ({
  to: { x, z }, camera: { aspect: VIEW_ASPECT, zoom, pan: 0, goal: null },
});
const toss = (request: ReturnType<typeof target>): Intent => ({ kind: 'toss-toy', toy: 'ball', ...request });
const targets = [target(-0.45, -0.45), target(0.85, -0.45), target(-0.1, 0.15), target(0.54, -0.77)];
const launched = (w: World) => w.events.some((e) => e.kind === 'cue' && e.cue === 'squeak');
const answered = (w: World) => w.events.some((e) => e.kind === 'no-room' && e.toy === 'ball');

describe('successive toy requests', () => {
  it.each([1, 2, 3, 4])('preserves the order of %i selection(s) arriving on one step', (count) => {
    const ctx = fakeContext(DOG_PACKS);
    const start = createWorld(ctx, { seed: 7, roster: DOG_PACKS.map((p) => p.id) });
    const choices = targets.slice(0, count);
    let launches = 0;
    const result = runFor(start, ctx, 6, (w) => w.tick === 0 ? choices.map(toss) : [], (_, next) => {
      if (!launched(next)) return;
      launches++;
      const pending = next.toys.ball?.asked;
      const upcoming = choices.slice(launches);
      if (!upcoming.length) {
        expect(pending).toBeFalsy();
        return;
      }
      expect(pending).toMatchObject({ ...upcoming[0], tryAt: 0, until: null });
      if (upcoming.length === 1) expect(pending).not.toHaveProperty('more');
      else expect(pending?.more).toEqual(upcoming.slice(1));
    });
    expect(launches).toBe(count);
    expect(result.events.some((e) => e.kind === 'no-room')).toBe(false);
  });

  it('a visitor watching one toss follows its own toy as soon as it sets off', () => {
    const context = fakeContext(DOG_PACKS);
    const start = createWorld(context, { seed: 3, roster: DOG_PACKS.map((p) => p.id) });
    const camera = { aspect: 390 / 844, zoom: 1, pan: 0, goal: null };
    const before = runFor(start, context, 1.5, (w) =>
      w.tick === 0 ? [{ kind: 'toss-toy', toy: 'ball', to: targets[0].to, camera }] : []).world;
    let w = stepWorld(before, [{ kind: 'toss-toy', toy: 'rope', to: { x: 0.55, z: -0.3 }, camera }], context);
    const fetcher = w.order.find((id) => {
      const r = (w.dogs[id] as SimDog).mind.routine;
      return r.kind === 'toy' && r.toy === 'rope' && r.stage === 'chase';
    });
    expect(fetcher).toBeDefined();
    expect((before.dogs[fetcher!] as SimDog).mind.tossWatch?.toy).toBe('ball');
    const flight = w.toys.rope?.then ?? w.toys.rope?.inFlight;
    expect(flight).toBeTruthy();
    const landing = flight!.startedAt + flight!.duration;
    while (w.t < landing) {
      expect(w.dogs[fetcher!].lookAt, `tick ${w.tick}`).toEqual({ toy: 'rope' });
      w = stepWorld(w, [], context);
    }
  });

  const ctx = fakeContext([fakePack('a', 'picky')]);
  const base = createWorld(ctx, { seed: 1, roster: ['a'] });
  const near = target(-0.8, -0.4, 0);
  const far = target(0.8, -0.4);

  /** The ball lies beside a dog in the close view. In the wider view there can be room. */
  function beside(z: number): World {
    const dog = base.dogs.a as SimDog;
    const a: SimDog = { ...dog, pos: { x: -0.4, z }, heading: 0, mind: { ...dog.mind, routine: { kind: 'idle', until: 60 } } };
    return { ...base, dogs: { a }, toys: { ball: { pos: { x: -0.4 - 0.2, z }, heldBy: null, inFlight: null } } };
  }

  it('keeps the first view and wait when a later request could go at once', () => {
    const start = beside(0.5);
    expect(launched(stepWorld(start, [toss(far)], ctx))).toBe(true);
    const first = stepWorld(start, [toss(near)], ctx);
    const before = first.toys.ball?.asked;
    expect(before?.until).toBeCloseTo(first.t + ASK_WAIT_S);
    let w = stepWorld(first, [toss(far)], ctx);
    expect(w.toys.ball?.asked).toEqual({ ...before, more: [far] });
    expect(first.toys.ball?.asked).not.toHaveProperty('more');
    while (w.tick < first.tick + ASK_WAIT_S * SIM_HZ) {
      expect(w.toys.ball?.asked).toMatchObject({ ...near, until: before?.until, more: [far] });
      expect(launched(w) || answered(w)).toBe(false);
      w = stepWorld(w, [], ctx);
    }
    expect(answered(w)).toBe(true);
    expect(w.toys.ball?.asked).toEqual({ ...far, tryAt: 0, until: null });
    w = stepWorld(w, [], ctx);
    expect(launched(w)).toBe(true);
    expect(w.toys.ball?.asked).toBeFalsy();
  });

  it('gives each request a fresh wait for clear floor and exactly one answer', () => {
    const replies: number[] = [];
    const result = runFor(beside(0), ctx, 5, (w) => w.tick === 0 ? [toss(near), toss(far)] : [], (_, next) => {
      if (answered(next)) replies.push(next.tick);
    });
    const turn = 1 + ASK_WAIT_S * SIM_HZ;
    expect(replies).toEqual([turn, 2 * turn]);
    expect(result.world.toys.ball?.asked).toBeFalsy();
  });

  it('pickup answers the whole queue at contact, before the next try, and a drop keeps the toy down', () => {
    const start = stepWorld(base, [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.6, z: -0.6 } }], ctx);
    // Find the contact step, then ask twice a few steps before it.
    let before = start;
    const lead = 4;
    const history: World[] = [];
    while (!before.toys.ball?.heldBy && before.tick < 10 * SIM_HZ) {
      history.push(before);
      before = stepWorld(before, [], ctx);
    }
    expect(before.toys.ball?.heldBy).toBe('a');
    let w = stepWorld(history.at(-lead)!, [toss(target(-0.5, -0.4, 0)), toss(far)], ctx);
    const asked = w.toys.ball?.asked;
    expect(asked?.tryAt).toBeGreaterThan(before.t);
    expect(asked?.more).toEqual([far]);
    while (w.tick < before.tick) w = stepWorld(w, [], ctx);
    expect(w.events).toContainEqual({ kind: 'pickup', dog: 'a', toy: 'ball' });
    expect(w.toys.ball?.heldBy).toBe('a');
    expect(w.toys.ball?.asked).toBeNull();
    // A world already holding the toy also clears a pending request before its scheduled try.
    const held = { ...w, toys: { ...w.toys, ball: { ...w.toys.ball!, asked } } };
    w = stepWorld(held, [toss(near)], ctx);
    expect(w.toys.ball?.asked).toBeNull();
    const result = runFor(w, ctx, 20, () => []);
    expect(result.events).toContainEqual({ kind: 'drop', dog: 'a', toy: 'ball' });
    expect(result.events.some((e) => e.kind === 'no-room' || (e.kind === 'cue' && e.cue === 'squeak'))).toBe(false);
  });
});
