import { expect, it } from 'vitest';
import {
  GESTURE, IDLE, pointerCancel, pointerDown, pointerHeld, pointerMove, pointerStill, pointerUp,
} from '../input/gestureMachine';
import { fakeContext, fakePack } from '../sim/testing';
import type { Intent } from '../sim/types';
import { createWorld, stepWorld } from '../sim/world';
import { createRoomStrokes } from './roomStrokes';

type Pet = Extract<Intent, { kind: 'pet' }>;
const key = (phase: Pet['phase'], dog = 'a'): Pet => ({
  kind: 'pet', dog, region: 'back', phase, strokeSpeed: 120,
});
const back = { kind: 'dog', dog: 'a', region: 'back', at: { x: 0, z: 0 } } as const;
const at = (t: number, x = 0) => ({ x, y: 0, t });

function hold(t: number) {
  const down = pointerDown(IDLE, 1, at(t - GESTURE.holdMs), back);
  return pointerHeld(down.state, t);
}

it('a cancelled hold and a still lift can give exactly the same end', () => {
  const start = hold(400);
  const still = pointerStill(start.state, 1400);
  const cancel = pointerCancel(still.state, 1);
  const up = pointerUp(still.state, 1, at(1900));
  expect(cancel.intents).toEqual([{ ...key('end'), strokeSpeed: 0 }]);
  expect(cancel.intents).toEqual(up.intents);
  expect(pointerUp(cancel.state, 1, at(1910)).intents).toEqual([]);
});

it('an overlapping key or pointer can be the first lift in the same stream of intents', () => {
  // The key began at 0. If it repeats at 1420, it continues past 1500.
  const start = hold(1380);
  const move = pointerMove(start.state, 1, at(1420, 4.8), back);
  const next = pointerMove(move.state, 1, at(1460, 12), back);
  const keyEnds = [key('start'), ...start.intents, ...move.intents, ...next.intents, key('end')];
  const only = pointerMove(start.state, 1, at(1460, 12), back);
  const up = pointerUp(only.state, 1, at(1500, 14.4));
  const handLifts = [key('start'), ...start.intents, key('move'), ...only.intents, ...up.intents];
  expect(keyEnds).toEqual(handLifts);
  expect(next.intents).toEqual([{ ...key('move'), strokeSpeed: 150 }]);

  // One stream leaves a hand at 150, the other a key at 120. Both clear sim petting.
  const ctx = fakeContext([fakePack('a')]);
  let world = createWorld(ctx, { seed: 1, roster: ['a'] });
  for (const input of keyEnds.slice(0, -1)) world = stepWorld(world, [input], ctx);
  expect(world.dogs.a.petting).not.toBeNull();
  expect(stepWorld(world, [keyEnds.at(-1)!], ctx).dogs.a.petting).toBeNull();
});

it('a repeated Pet extends one contact and ends only once', () => {
  const strokes = createRoomStrokes();
  strokes.pet(key('start'), 500);
  strokes.pet(key('move'), 1400);
  expect(strokes.takeLifts()).toBeUndefined();
  strokes.pet(key('end'), 2900, 'lift');
  expect(strokes.takeLifts()).toEqual(new Map([['a', 2400]]));
  strokes.pet(key('end'), 2910, 'lift');
  strokes.pet(key('move'), 2920);
  expect(strokes.takeLifts()).toBeUndefined();
});

it('tracks slow input separately in active milliseconds for each contact', () => {
  const strokes = createRoomStrokes();
  const hand = (phase: Pet['phase'], strokeSpeed: number): Pet => ({ ...key(phase), region: 'head', strokeSpeed });
  strokes.pet(hand('start', 0), 200);
  strokes.pet(key('start', 'b'), 400);
  strokes.pet(hand('move', 175), 700);
  // Even with no time between moves, only the last slow stretch counts.
  strokes.pet(hand('move', 85), 700);
  strokes.pet(hand('end', 0), 800, 'lift');
  strokes.pet(key('end', 'b'), 1900, 'lift');
  expect(strokes.takeLifts()).toEqual(new Map([['a', 100], ['b', 1500]]));
});

it('marks only the overlap uncertain until its last lift and starts fresh next time', () => {
  const strokes = createRoomStrokes();
  strokes.pet(key('start'), 0);
  strokes.pet(key('start', 'b'), 100);
  strokes.pet({ ...key('start'), strokeSpeed: 0 }, 1380);
  strokes.pet(key('move'), 1420);
  strokes.pet({ ...key('move'), strokeSpeed: 150 }, 1460);
  strokes.pet(key('end'), 1500, 'lift');
  expect(strokes.takeLifts()).toBeUndefined();
  strokes.pet(key('end', 'b'), 1600, 'lift');
  expect(strokes.takeLifts()).toEqual(new Map([['b', 1500]]));
  strokes.pet(key('move'), 1640);
  strokes.pet(key('end'), 2920, 'lift');
  expect(strokes.takeLifts()).toBeUndefined();
  strokes.pet(key('start'), 3000);
  strokes.pet(key('end'), 3050, 'lift');
  expect(strokes.takeLifts()).toEqual(new Map([['a', 50]]));
});

it('keeps contacts spanning either edge of a close-up out of the room', () => {
  const strokes = createRoomStrokes();
  strokes.pet(key('start'), 0);
  strokes.setCloseUp(true);
  strokes.pet(key('start', 'b'), 1300);
  strokes.setCloseUp(false);
  strokes.pet(key('move'), 1400);
  strokes.pet(key('end'), 1500, 'lift');
  expect(strokes.takeLifts()).toBeUndefined();

  // A second contact begins in the room before the close-up hand lifts.
  strokes.pet(key('start', 'b'), 1800);
  strokes.pet(key('end', 'b'), 2800, 'lift');
  expect(strokes.takeLifts()).toBeUndefined();
  strokes.pet(key('end', 'b'), 3300, 'lift');
  expect(strokes.takeLifts()).toBeUndefined();
  strokes.pet(key('start', 'b'), 4000);
  strokes.pet(key('end', 'b'), 4500, 'lift');
  expect(strokes.takeLifts()).toEqual(new Map([['b', 500]]));
});
