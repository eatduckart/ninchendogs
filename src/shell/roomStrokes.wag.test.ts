import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { expect, it } from 'vitest';
import { moodChannels } from '../engine/moodLayer';
import { createRoomWag } from '../engine/roomWag';
import { fakeContext, fakePack } from '../sim/testing';
import { SIM_DT, type Intent } from '../sim/types';
import { createWorld } from '../sim/world';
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
        state: { ...state, petting: null }, camera, lookTarget: camera, simDt: SIM_DT, wallDt: SIM_DT, lifts,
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
