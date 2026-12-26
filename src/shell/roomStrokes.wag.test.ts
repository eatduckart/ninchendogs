import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { expect, it } from 'vitest';
import { moodChannels } from '../engine/moodLayer';
import { createRoomWag } from '../engine/roomWag';
import { GESTURE, IDLE, pointerDown, pointerHeld, pointerUp } from '../input/gestureMachine';
import { fakeContext, fakePack } from '../sim/testing';
import { SIM_DT, type Intent } from '../sim/types';
import { createWorld, stepWorld } from '../sim/world';
import { tickClock } from './clock';
import { FRESH_PACE, pace } from './pacing';
import { createRoomStrokes } from './roomStrokes';

const ctx = fakeContext([fakePack('a'), fakePack('b')]);
const home = createWorld(ctx, { roster: ['a', 'b'], seed: 1 });
const camera = new Vector3(0, 1, 2);
const base = moodChannels({ tailWag: 0.25 });
type Pet = Extract<Intent, { kind: 'pet' }>;
const key = (phase: Pet['phase'], dog = 'a'): Pet => ({ kind: 'pet', dog, phase, region: 'back', strokeSpeed: 120 });

function actor(dog = 'a') {
  const wag = createRoomWag();
  const state = { ...home.dogs[dog], posture: 'stand' as const, holding: null, lookAt: 'player' as const };
  return {
    hold(n = 90, since = 0) {
      const held = { ...state, petting: { since, region: 'back' as const } };
      for (let i = 0; i < n; i++) {
        wag.step({ state: held, camera, lookTarget: camera, simDt: SIM_DT, wallDt: SIM_DT }, base);
      }
    },
    release(lifts?: ReadonlyMap<string, number>) {
      const frame = {
        state: { ...state, petting: null }, camera, lookTarget: camera, simDt: SIM_DT, wallDt: SIM_DT, roomLiftMs: lifts?.get(dog),
      };
      return wag.step(frame, base).tailWag - base.tailWag;
    },
  };
}

it.each([undefined, 'interrupted'] as const)('a contact ending with %s cannot answer by itself', end => {
  const input = createRoomStrokes();
  const a = actor();
  input.pet(key('start'), 0);
  a.hold();
  input.pet(key('end'), 1500, end);
  expect(a.release(input.takeLifts())).toBe(0);
});

it('gives a marked key end to the right dog on one draw only', () => {
  const input = createRoomStrokes();
  const a = actor(), b = actor('b');
  input.pet(key('start'), 0);
  a.hold();
  b.hold();
  input.pet(key('end'), 1500, 'lift');
  const lifts = input.takeLifts();
  expect(b.release(lifts)).toBe(0);
  expect(a.release(lifts)).toBeGreaterThan(0);
  const late = actor();
  late.hold();
  expect(late.release(input.takeLifts())).toBe(0);
});

it.each(['pointer', 'key'])('eases into another %s stroke on the rise, peak and fall', method => {
  const back = { kind: 'dog', dog: 'a', region: 'back', at: { x: 0, z: 0 } } as const;
  const down = pointerDown(IDLE, 1, { t: 0, x: 100, y: 100 }, back);
  const held = pointerHeld(down.state, GESTURE.holdMs);
  const up = pointerUp(held.state, 1, { t: GESTURE.holdMs + 1500, x: 100, y: 100 });
  const start = method === 'key' ? [key('start')] : held.intents;
  const end = method === 'key' ? [key('end')] : up.intents;
  for (const gap of [9, 18, 27]) {
    const input = createRoomStrokes();
    const wag = createRoomWag();
    let world = home, previous = 0;
    const next = 90 + gap;
    for (let i = 0; i <= next + 40; i++) {
      const intents = i === 0 || i === next ? start : i === 90 ? end : [];
      for (const event of intents) {
        if (event.kind === 'pet') input.pet(event, i * 1000 / 60, event.phase === 'end' ? 'lift' : undefined);
      }
      world = stepWorld(world, intents, ctx);
      const state = { ...world.dogs.a, posture: 'stand' as const, lookAt: 'player' as const, holding: null };
      const roomLiftMs = input.takeLifts()?.get('a') ?? null;
      const now = wag.step({ state, camera, lookTarget: camera, simDt: SIM_DT, wallDt: SIM_DT, roomLiftMs }, base);
      const added = now.tailWag - base.tailWag;
      if (i === next) expect(previous).toBeGreaterThan(0);
      if (i >= next) {
        expect(state.petting).not.toBeNull();
        expect(previous - added).toBeLessThanOrEqual(0.25 * Math.PI / 0.625 * SIM_DT);
        expect(added).toBeLessThanOrEqual(previous);
      }
      previous = added;
    }
    expect(previous).toBe(0);
  }
});

it('keeps a short accepted contact quiet even after a long slow input', () => {
  const input = createRoomStrokes();
  const a = actor();
  input.pet(key('start'), 0);
  a.hold(45);
  a.hold(45, 0.75);
  input.pet(key('end'), 1500, 'lift');
  expect(a.release(input.takeLifts())).toBe(0);
});

it.each(['new press', 'close-up', 'pause', 'new home', 'interruption'] as const)(
  'clears an undrawn lift on %s',
  change => {
    const input = createRoomStrokes();
    const a = actor();
    input.pet(key('start'), 0);
    a.hold();
    input.pet(key('end'), 1500, 'lift');
    if (change === 'new press') input.pet(key('start'), 1500);
    if (change === 'close-up') {
      input.setCloseUp(true);
      input.setCloseUp(false);
    }
    if (change === 'pause') {
      input.setPaused(true);
      input.setPaused(false);
    }
    if (change === 'new home') input.reset();
    if (change === 'interruption') input.pet(key('end'), 1500, 'interrupted');
    expect(a.release(input.takeLifts())).toBe(0);
    if (change === 'new press') {
      a.hold(6, 1.5);
      input.pet(key('end'), 1600, 'lift');
      expect(a.release(input.takeLifts())).toBe(0);
    }
  },
);

it('a repeated key extends one stroke and can end with a second dog on the same draw', () => {
  const input = createRoomStrokes();
  const a = actor(), b = actor('b');
  input.pet(key('start'), 0);
  input.pet(key('move'), 600);
  input.pet(key('start', 'b'), 600);
  a.hold(126);
  b.hold();
  input.pet(key('end', 'b'), 2100, 'lift');
  input.pet(key('end'), 2100, 'lift');
  const lifts = input.takeLifts();
  expect(lifts?.get('a')).toBe(2100);
  expect(lifts?.get('b')).toBe(1500);
  expect(a.release(lifts)).toBeGreaterThan(0);
  expect(b.release(lifts)).toBeGreaterThan(0);
  expect(input.takeLifts()).toBeUndefined();
});

it('a key expiring while away never answers on the first frame back', () => {
  const input = createRoomStrokes();
  const a = actor();
  input.pet(key('start'), 0);
  a.hold(84);
  // The key ends at frame time 1500. Active play stands at 1400 while the page is hidden.
  input.setPaused(true);
  input.setPaused(false);
  input.pet(key('end'), 1400, 'lift');
  expect(a.release(input.takeLifts())).toBe(0);
});

it('a rebuilt home can begin fresh with the same id and no end from the earlier one', () => {
  const input = createRoomStrokes();
  input.pet(key('start'), 0);
  input.reset();
  const a = actor();
  input.pet(key('start'), 0);
  a.hold();
  input.pet(key('end'), 1500, 'lift');
  expect(a.release(input.takeLifts())).toBeGreaterThan(0);
});

it('an overlapping contact never gives a lift even if both ends carry one', () => {
  const input = createRoomStrokes();
  const a = actor();
  input.pet(key('start'), 0);
  input.pet({ ...key('start'), strokeSpeed: 0 }, 300);
  a.hold();
  input.pet(key('end'), 1500, 'lift');
  expect(input.takeLifts()).toBeUndefined();
  input.pet(key('end'), 1600, 'lift');
  expect(a.release(input.takeLifts())).toBe(0);
});

it.each([121, -1, NaN])('a move at %s between draws starts a fresh slow count', speed => {
  for (const remaining of [1199, 1200]) {
    const input = createRoomStrokes();
    const a = actor();
    const hand = (phase: Pet['phase'], strokeSpeed: number): Pet => ({
      ...key(phase), region: 'head', strokeSpeed,
    });
    input.pet(hand('start', 0), 0);
    input.pet(hand('move', speed), 295);
    input.pet(hand('move', 80), 300);
    a.hold();
    input.pet(hand('end', 0), 300 + remaining, 'lift');
    expect(a.release(input.takeLifts()) > 0).toBe(remaining === 1200);
  }
});

it('a fresh press before a draw replaces only that dog’s release', () => {
  const input = createRoomStrokes();
  const a = actor(), b = actor('b');
  for (const dog of ['a', 'b']) input.pet(key('start', dog), 0);
  a.hold();
  b.hold();
  for (const dog of ['a', 'b']) input.pet(key('end', dog), 1500, 'lift');
  input.pet(key('start'), 1501);
  const lifts = input.takeLifts();
  expect(a.release(lifts)).toBe(0);
  expect(b.release(lifts)).toBeGreaterThan(0);
});

it('keeps a quick final movement delivered with the lift quiet', () => {
  const input = createRoomStrokes();
  const a = actor();
  input.pet({ ...key('start'), strokeSpeed: 0 }, 0);
  a.hold();
  input.pet({ ...key('end'), strokeSpeed: 121 }, 1500, 'lift');
  expect(a.release(input.takeLifts())).toBe(0);
});

// The intent goes to the next step. Its original active time belongs to the hand.
function pacedStrokes(cadence: 'full' | 'eased' = 'full', heldMs = 1500) {
  const input = createRoomStrokes();
  let world = home;
  const starts = home.order.map(id => key('start', id));
  for (const intent of starts) input.pet(intent, 0);
  for (let i = 0; i < Math.round(heldMs / (1000 * SIM_DT)); i++) {
    world = stepWorld(world, i === 0 ? starts : [], ctx);
  }
  const held = () => world.order.filter(id => world.dogs[id].petting);
  expect(held()).toEqual(['a', 'b']);

  // Frame times below are relative to the last draw while both strokes are held.
  let pacing = pace({ ...FRESH_PACE, cadence }, 0).state;
  let carry = 0, last = 0;
  type End = 'lift' | 'interrupted';
  const pending: Pet[] = [];
  return {
    input,
    pet(intent: Pet, at: number, end?: End) {
      pending.push(intent);
      input.pet(intent, heldMs + at, end, world.tick + 1);
    },
    frame(now: number, elapsed = now - last) {
      const tick = tickClock(carry, elapsed);
      carry = tick.carry;
      last = now;
      for (let i = 0; i < tick.steps; i++) {
        world = stepWorld(world, pending.splice(0), ctx);
      }
      const { draw, state } = pace(pacing, now);
      pacing = state;
      const lifts = draw ? [...(input.takeLifts(world.tick) ?? [])] : [];
      return { steps: tick.steps, draw, held: held(), lifts };
    },
  };
}

it('draws a held contact when the lift is still waiting for its step', () => {
  const f = pacedStrokes();
  f.pet(key('end'), 0, 'lift');
  expect(f.frame(15)).toEqual({ steps: 0, draw: true, held: ['a', 'b'], lifts: [] });
  expect(f.frame(34)).toEqual({ steps: 2, draw: true, held: ['b'], lifts: [['a', 1500]] });
  expect(f.frame(50).lifts).toEqual([]);
});

it('carries a stepped lift through a skipped draw to the next draw, even with no new step', () => {
  const f = pacedStrokes();
  f.pet(key('end'), 0, 'lift');
  expect(f.frame(15)).toEqual({ steps: 0, draw: true, held: ['a', 'b'], lifts: [] });
  expect(f.frame(17)).toEqual({ steps: 1, draw: false, held: ['b'], lifts: [] });
  f.pet(key('end', 'b'), 20, 'lift');
  expect(f.frame(32)).toEqual({ steps: 0, draw: true, held: ['b'], lifts: [['a', 1500]] });
  expect(f.frame(50)).toEqual({ steps: 2, draw: true, held: [], lifts: [['b', 1520]] });
  expect(f.frame(67).lifts).toEqual([]);
});

it('keeps a single lift across several steps between draws at 30 Hz', () => {
  const f = pacedStrokes('eased');
  f.pet(key('end'), 0, 'lift');
  expect(f.frame(17)).toEqual({ steps: 1, draw: false, held: ['b'], lifts: [] });
  expect(f.frame(51)).toEqual({ steps: 2, draw: true, held: ['b'], lifts: [['a', 1500]] });
  expect(f.frame(67).lifts).toEqual([]);
});

it.each(['interruption', 'new press'])('retires just one undrawn lift on a pending %s', change => {
  const f = pacedStrokes();
  f.frame(15);
  for (const id of home.order) f.pet(key('end', id), 16, 'lift');
  expect(f.frame(17)).toEqual({ steps: 1, draw: false, held: [], lifts: [] });
  if (change === 'new press') f.pet(key('start'), 20);
  else f.pet(key('end'), 20, 'interrupted');
  expect(f.frame(32)).toEqual({ steps: 0, draw: true, held: [], lifts: [['b', 1516]] });
  expect(f.frame(50)).toEqual({ steps: 2, draw: true, held: change === 'new press' ? ['a'] : [], lifts: [] });
});

it('keeps a key that expired while paused or hidden quiet across the zero-elapsed return draw', () => {
  const f = pacedStrokes('full', 1400);
  f.input.setPaused(true);
  f.input.setPaused(false);
  // The key was due after another 100 ms of frame time. Active time has not moved.
  f.pet(key('end'), 0, 'lift');
  expect(f.frame(4000, 0)).toEqual({ steps: 0, draw: true, held: ['a', 'b'], lifts: [] });
  expect(f.frame(4017)).toEqual({ steps: 1, draw: true, held: ['b'], lifts: [] });
  expect(f.frame(4034).lifts).toEqual([]);
});
