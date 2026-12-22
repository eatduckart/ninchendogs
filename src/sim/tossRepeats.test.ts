import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { ASK_WAIT_S } from './intents';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import { flightShows, FLOOR_LOBS_M, tossLaunches, tossView, VIEW_ASPECT } from './tossPath';
import { SIM_HZ, type Intent, type World } from './types';
import { createWorld, stepWorld } from './world';

const target = (x: number, z: number, zoom = 1) => ({
  to: { x, z }, camera: { aspect: VIEW_ASPECT, zoom, pan: 0, goal: null },
});
const toss = (request: ReturnType<typeof target>): Intent => ({ kind: 'toss-toy', toy: 'ball', ...request });
const targets = [target(-0.45, -0.45), target(0.85, -0.45), target(-0.1, 0.15), target(0.54, -0.77)];
const launched = (w: World) => w.events.some((e) => e.kind === 'cue' && e.cue === 'squeak');
const answered = (w: World) => w.events.some((e) => e.kind === 'no-room' && e.toy === 'ball');

describe('waiting for a clear throw from the hand', () => {
  const ctx = fakeContext(DOG_PACKS, { features: { 'play.dragToss': 'drag' } });
  const base = createWorld(ctx, { seed: 1, roster: DOG_PACKS.map(p => p.id) });
  const dogs = Object.fromEntries(base.order.map((id, i) => {
    const dog = base.dogs[id] as SimDog;
    return [id, { ...dog, pos: i ? { x: 0.3, z: -0.3 } : { x: -0.2, z: 0 }, mind: { ...dog.mind, routine: { kind: 'idle', until: 60 } } }];
  }));
  const spot = { x: 0.5, z: 0.4 };
  const ball = { pos: spot, heldBy: null, inFlight: null };
  const start = { ...base, dogs, toys: { ...base.toys, ball } };
  const to = { x: 0, z: -0.3 };
  const camera = { aspect: 390 / 844, zoom: 0, pan: 0, goal: null };
  const drag = { kind: 'toss-toy', toy: 'ball', to, aim: to, camera } as const;

  it('follows the point under the hand even when the button target is elsewhere', () => {
    const camera = { aspect: 390 / 844, zoom: 1, pan: 0, goal: null };
    const button = { kind: 'toss-toy', toy: 'ball', to: { x: -0.7, z: -0.5 }, camera } as const;
    const aim = { x: 0.65, z: -0.25 };
    const fromHand = { ...base, toys: {} };
    const reference = stepWorld(fromHand, [{ ...button, to: aim }], ctx).toys.ball!.inFlight!;
    expect(reference.arc).toBeGreaterThan(0);
    expect(stepWorld(fromHand, [button], ctx).toys.ball?.inFlight?.to).not.toEqual(reference.to);
    const loose = { ...base, toys: { ball } };
    expect(stepWorld(loose, [{ ...button, aim }], ctx).toys.ball?.inFlight).toEqual(reference);
  });

  it('keeps a soft toy’s low flight from the hand', () => {
    const next = stepWorld(start, [{ ...drag, toy: 'purple-chicken' }], ctx);
    const toy = next.toys['purple-chicken']!;
    expect(toy.then).toBeFalsy();
    expect(toy.inFlight?.height).toBe(0);
    expect(FLOOR_LOBS_M).toContain(toy.inFlight?.arc);
    expect(toy.inFlight?.from).not.toEqual(start.toys['purple-chicken']?.pos);
  });

  it('looks past the nearest slide for a soft toy that can fly on the first try', () => {
    const view = { ...camera, aspect: 1.6, pan: -0.13, lift: 0.15 };
    const placed = { ...base, dogs: Object.fromEntries(base.order.map((id, i) => [
      id, { ...dogs[id], pos: i ? { x: -0.29, z: -0.02 } : { x: 0.43, z: 0.27 }, heading: i ? -1.57 : 2.35 },
    ])), toys: {} };
    const toy = 'purple-chicken';
    const button = { kind: 'toss-toy', toy, to, camera: view } as const;
    const usual = stepWorld(placed, [button], ctx);
    const slide = usual.toys[toy]!.inFlight!;
    expect(slide.motion).toBe('slide');
    expect(slide.to.z).toBeCloseTo(0.45);
    expect(stepWorld(placed, [button], fakeContext(DOG_PACKS))).toEqual(usual);

    // The same hand can reach the next clear patch with a low flight.
    const loose = { ...placed, toys: { [toy]: ball } };
    const w = stepWorld(loose, [{ ...button, aim: to }], ctx);
    const lifted = w.toys[toy]!;
    expect(lifted.asked).toBeFalsy();
    expect(lifted.then).toBeFalsy();
    expect(lifted.inFlight?.motion).toBeUndefined();
    expect(lifted.inFlight?.height).toBe(0);
    expect(FLOOR_LOBS_M).toContain(lifted.inFlight?.arc);
    expect(lifted.inFlight!.to.z).toBeGreaterThan(slide.to.z);
    expect(flightShows(lifted.inFlight!, 0, tossView(ctx.layout, [], view), true)).toBe(true);
  });

  it.each(['today', 'steady'] as const)('lobs a dragged ball into a partway view where the button rolls it in (%s)', (feel) => {
    const context = fakeContext(DOG_PACKS, { features: { 'play.dragToss': 'drag', 'play.tossFeel': feel } });
    const partway = { ...camera, aspect: 884 / 1104, zoom: 0.1 };
    const button = { kind: 'toss-toy', toy: 'ball', to, camera: partway } as const;
    const fromHand = { ...base, dogs };
    const ordinary = stepWorld(fromHand, [button], context);
    expect(ordinary.toys.ball?.inFlight?.motion).toBe('roll');
    expect(stepWorld(fromHand, [button], fakeContext(DOG_PACKS, { features: { 'play.tossFeel': feel } }))).toEqual(ordinary);
    const w = stepWorld(start, [{ ...button, aim: to }], context);
    const flight = w.toys.ball!.inFlight!;
    expect(launched(w)).toBe(true);
    expect(w.toys.ball?.then).toBeFalsy();
    expect(flight.height).toBe(0);
    expect(flight.motion).toBeUndefined();
    expect(FLOOR_LOBS_M).toContain(flight.arc);
    const view = tossView(ctx.layout, [], partway);
    expect(tossLaunches(ctx.layout, view, true).map(h => h.from)).toContainEqual(flight.from);
    expect(flightShows(flight, 0, view, true)).toBe(true);
  });

  // The closer partway framing from seed 3 at 16 s, with both subjects still near the hand.
  const close = { ...start, dogs: Object.fromEntries(base.order.map((id, i) => [
    id, { ...dogs[id], pos: i ? { x: 0.205, z: 0.565 } : { x: -0.452, z: 0.491 }, heading: i ? 2.028 : -0.02 },
  ])) };
  const partway = { ...camera, zoom: 0.13, lift: 0.2 };
  const waiting = { ...drag, camera: partway };

  it('keeps the aim through retries and promotion when even a low lob has no room', () => {
    const wide = { to, aim: to, camera: { ...camera, zoom: 1 } };
    const later = { to: { x: 0.3, z: -0.45 }, camera };
    const button = { kind: 'toss-toy', toy: 'ball', ...later } as const;
    const fromHand = stepWorld({ ...base, dogs }, [{ ...button, to }], ctx);
    expect(fromHand.toys.ball?.inFlight?.motion).toBe('roll');
    let w = stepWorld(close, [waiting, { ...drag, ...wide }, button], ctx);
    const until = w.t + ASK_WAIT_S;
    for (let i = 0; i < ASK_WAIT_S * SIM_HZ; i++) {
      expect(w.toys.ball?.asked).toMatchObject({ to, aim: to, camera: partway, until, more: [wide, later] });
      expect(w.toys.ball?.pos).toEqual(spot);
      expect(launched(w) || answered(w)).toBe(false);
      w = stepWorld(w, [], ctx);
    }
    expect(answered(w)).toBe(true);
    expect(w.toys.ball?.pos).toEqual(spot);
    expect(w.toys.ball?.asked).toEqual({ ...wide, tryAt: 0, until: null, more: [later] });
    w = stepWorld(w, [], ctx);
    expect(launched(w)).toBe(true);
    expect(w.toys.ball?.inFlight?.arc).toBeGreaterThan(0);
    expect(w.toys.ball?.then).toBeFalsy();
    expect(w.toys.ball?.asked).toEqual({ ...later, tryAt: 0, until: null });
  });

  it('waits through a nudge during a retry and gives one answer at the new spot', () => {
    const first = stepWorld(close, [waiting], ctx);
    const nudged = { x: 0.68, z: 0.45 };
    const inFlight = { from: spot, to: nudged, motion: 'roll' as const, startedAt: first.t, duration: 0.35, height: 0, arc: 0 };
    const moving = { ...first.toys.ball!, inFlight, sight: null };
    const w = { ...first, toys: { ...first.toys, ball: moving } };
    const result = runFor(w, ctx, ASK_WAIT_S + 0.25, () => [], (_, next) => {
      if (next.t < first.t + ASK_WAIT_S) expect(next.toys.ball?.asked).toMatchObject({ aim: to, camera: partway });
    });
    expect(result.events.filter(e => e.kind === 'no-room' || (e.kind === 'cue' && e.cue === 'squeak')))
      .toEqual([{ kind: 'no-room', toy: 'ball' }]);
    expect(result.world.toys.ball).toMatchObject({ pos: nudged, inFlight: null, asked: null });
  });

  it('keeps a drag through an earlier flight and leaves a button request alone', () => {
    const wide = { ...drag, camera: { ...camera, zoom: 1 } };
    const rolling = stepWorld({ ...base, dogs }, [{ kind: 'toss-toy', toy: 'ball', to, camera }], ctx);
    const next = stepWorld(rolling, [wide], ctx);
    expect(next.toys.ball?.inFlight).toEqual(rolling.toys.ball?.inFlight);
    expect(next.toys.ball?.asked).toEqual({ to, aim: to, camera: wide.camera, tryAt: 0, until: null });
    const off = fakeContext(DOG_PACKS);
    const button = { kind: 'toss-toy', toy: 'ball', to, camera: wide.camera } as const;
    expect(stepWorld(rolling, [wide], off)).toEqual(stepWorld(rolling, [button], ctx));
    expect(stepWorld(rolling, [{ ...wide, aim: { x: NaN, z: 0 } }], ctx)).toEqual(stepWorld(rolling, [button], ctx));
  });
});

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
