import { describe, expect, it } from 'vitest';
import type { PickResult } from '../engine/types';
import { fakeContext, fakePack } from '../sim/testing';
import type { Intent } from '../sim/types';
import { createWorld, stepWorld } from '../sim/world';
import {
  GESTURE,
  IDLE,
  flickAtLift,
  pointerCancel,
  pointerDown,
  pointerHeld,
  pointerMove,
  pointerStill,
  pointerUp,
  strokeSpeed,
  type GestureState,
  type PointerSample,
} from './gestureMachine';

const head: PickResult = { kind: 'dog', dog: 'a', region: 'head', at: { x: 0, z: 0 } };
const back: PickResult = { kind: 'dog', dog: 'a', region: 'back', at: { x: 0, z: 0.1 } };
const other: PickResult = { kind: 'dog', dog: 'b', region: 'head', at: { x: 1, z: 0 } };
const floor: PickResult = { kind: 'floor', at: { x: 0.4, z: 0.2 } };
const bowl: PickResult = { kind: 'prop', prop: 'water-bowl', at: { x: -0.62, z: 0.72 } };
const paws: PickResult = { kind: 'dog', dog: 'a', region: 'paws', at: { x: 0, z: 0.2 } };
const sofa: PickResult = { kind: 'prop', prop: 'sofa', at: { x: -0.98, z: -0.88 } };
const none: PickResult = { kind: 'none' };
const at = (x: number, y: number, t: number): PointerSample => ({ x, y, t });

/** Feeds a sequence of events and collects every intent. */
function play(events: ((state: GestureState) => { state: GestureState; intents: readonly Intent[] })[]): { state: GestureState; intents: Intent[] } {
  let state: GestureState = IDLE;
  const intents: Intent[] = [];
  for (const event of events) {
    const step = event(state);
    state = step.state;
    intents.push(...step.intents);
  }
  return { state, intents };
}

describe('gestures', () => {
  it('aims only past ten pixels on a floor toy, even over a dog, and tosses once where the hand lifts', () => {
    const toy: PickResult = { kind: 'toy', toy: 'ball', at: { x: -0.1, z: 0 } };
    const press = pointerDown(IDLE, 1, at(100, 120, 0), toy);
    const edge = pointerMove(press.state, 1, at(106, 128, 10), head);
    expect(edge.state.kind).toBe('pressed');
    expect(pointerHeld(edge.state, 500).state).toEqual(edge.state);
    const aiming = pointerMove(edge.state, 1, at(106, 129, 520), head);
    const pastEdge = { ...at(106, 129, 520), stillFrom: at(106, 128, 10) };
    expect(aiming).toEqual({
      state: { kind: 'aiming', pointer: 1, toy: 'ball', samples: [pastEdge] },
      intents: [],
    });
    expect(pointerMove(aiming.state, 1, at(199, 165, 620), other)).toEqual({
      state: { kind: 'aiming', pointer: 1, toy: 'ball', samples: [pastEdge, at(199, 165, 620)] },
      intents: [],
    });
    expect(pointerMove(aiming.state, 2, at(120, 130, 550), other)).toEqual(aiming);
    expect(pointerStill(aiming.state, 2000)).toEqual(aiming);
    expect(pointerCancel(aiming.state, 2)).toEqual(aiming);
    const aim = { x: 0.62, z: -0.3 };
    expect(pointerUp(aiming.state, 2, at(193, 201, 2080), aim)).toEqual(aiming);
    const up = pointerUp(aiming.state, 1, at(201, 130, 2090), aim);
    expect(up).toEqual({ state: IDLE, intents: [{ kind: 'toss-toy', toy: 'ball', to: aim, aim }] });
    expect(pointerUp(up.state, 1, at(201, 130, 2100), aim)).toEqual({ state: IDLE, intents: [] });
  });

  it('bounds repeated samples and reads speed again once the full movement is visible', () => {
    const toy: PickResult = { kind: 'toy', toy: 'ball', at: { x: 0, z: 0 } };
    let state = pointerDown(IDLE, 1, at(100, 100, 0), toy).state;
    for (let i = 0; i < 200; i++) state = pointerMove(state, 1, at(140, 100, 300), none).state;
    state = pointerMove(state, 1, at(180, 100, 360), none).state;
    if (state.kind !== 'aiming') throw new Error('Expected a toy drag');
    expect(state.samples).toHaveLength(160);
    expect(flickAtLift(state.samples, at(230, 100, 400))).toBeUndefined();
    expect(flickAtLift(state.samples, at(230, 100, 401))?.metres).toBe(0.6);
  });

  it('includes the 35 ms movement and 50 ms rest boundaries on a fractional event clock', () => {
    const restart = [at(200, 100, 0), at(203, 100, 50.1)];
    expect(flickAtLift(restart, at(253, 100, 85.099))).toBeUndefined();
    expect(flickAtLift(restart, at(253, 100, 85.1))).toEqual({ dx: 50, dy: 0, metres: 0.6 });
    const rest = [at(100, 100, 10), at(160, 100, 51.1)];
    expect(flickAtLift(rest, at(160, 100, 101.099))?.metres).toBe(0.6);
    expect(flickAtLift(rest, at(160, 100, 101.1))).toBeUndefined();
  });

  it.each([0, 131058.3])('keeps a diagonal at 300 CSS px per second precise from %s ms', t => {
    const path = [at(170, 370, t), at(171.8, 372.4, t + 20)];
    // 7.2 px across and 9.6 down is 12 px in 40 ms. The last step alone is faster.
    expect(flickAtLift(path, at(177.2, 379.6, t + 40))).toBeUndefined();
    expect(flickAtLift(path, at(177.2001, 379.6, t + 40))?.metres).toBeGreaterThan(0);
  });

  it('keeps a final diagonal at 300 CSS px per second precise after a quicker step', () => {
    const path = [at(170, 370, 40), at(182, 386, 76)];
    expect(flickAtLift(path, at(185.6, 390.8, 96))).toBeUndefined();
    expect(flickAtLift(path, at(185.6001, 390.8, 96))?.metres).toBeGreaterThan(0);
  });

  it('includes a turn exactly 100 ms before lift on a fractional event clock', () => {
    const toy: PickResult = { kind: 'toy', toy: 'ball', at: { x: 0, z: 0 } };
    let state = pointerDown(IDLE, 1, at(100, 100, 45.8), toy).state;
    for (const [ms, x] of [[75.8, 108], [95.8, 100], [107.8, 89]]) {
      state = pointerMove(state, 1, at(x, 100, ms), none).state;
    }
    if (state.kind !== 'aiming') throw new Error('Expected a toy drag');
    expect(flickAtLift(state.samples, at(40, 100, 145.8))).toBeUndefined();
    expect(flickAtLift(state.samples, at(40, 100, 145.801))?.metres).toBe(0.6);
  });

  it('puts the aim away quietly on a cancellation or a lift beyond the canvas', () => {
    const toy: PickResult = { kind: 'toy', toy: 'rope', at: { x: 0.42, z: 0 } };
    const press = pointerDown(IDLE, 1, at(0, 0, 0), toy);
    const aiming = pointerMove(press.state, 1, at(12, 0, 20), floor);
    expect(aiming.state.kind).toBe('aiming');
    expect(pointerCancel(aiming.state)).toEqual({ state: IDLE, intents: [] });
    expect(pointerUp(aiming.state, 1, at(-5, 8, 300), null)).toEqual({ state: IDLE, intents: [] });
  });

  it('treats a quick tap on a floor toy as a floor tap', () => {
    const toy: PickResult = { kind: 'toy', toy: 'ball', at: { x: 0.1, z: -0.3 } };
    const { intents } = play([
      (s) => pointerDown(s, 1, at(0, 0, 0), toy),
      (s) => pointerUp(s, 1, at(0, 0, 80)),
    ]);
    expect(intents).toEqual([{ kind: 'tap-floor', at: toy.at }]);
  });

  it.each([
    { first: back, next: paws, care: 2, counted: [1, 0, 0, 0] },
    { first: paws, next: back, care: 1, counted: [0, 1, 0, 0] },
  ])('one stroke from $first.region past a tucked paw counts once toward the offer', ({ first, next, care, counted }) => {
    const ctx = fakeContext([fakePack('a', 'steady', { habits: [{ kind: 'paw-grumble' }] })]);
    let world = createWorld(ctx, { seed: 1, roster: ['a'] });
    const { intents } = play([
      (s) => pointerDown(s, 1, at(0, 0, 0), first),
      (s) => pointerMove(s, 1, at(20, 0, 100), first),
      (s) => pointerMove(s, 1, at(40, 0, 200), next),
      (s) => pointerMove(s, 1, at(60, 0, 300), back),
      (s) => pointerUp(s, 1, at(60, 0, 400)),
    ]);
    let earned = 0;
    const moments = intents.map((intent) => {
      world = stepWorld(world, [intent], ctx);
      earned += world.events.filter((e) => e.kind === 'care').length;
      return world.playerCare ?? 0;
    });
    expect(earned).toBe(care);
    expect(moments).toEqual(counted);
    const another = play([
      (s) => pointerDown(s, 2, at(0, 0, 500), back),
      (s) => pointerMove(s, 2, at(20, 0, 600), back),
      (s) => pointerUp(s, 2, at(20, 0, 700)),
    ]);
    expect(stepWorld(world, another.intents, ctx).playerCare).toBe(1);
  });

  it('a hand pressed just beside a dog that strokes onto it pets that dog, and a drag that never reaches a dog sends nothing', () => {
    const onto = play([
      (s) => pointerDown(s, 1, at(0, 0, 0), floor),
      (s) => pointerMove(s, 1, at(20, 0, 40), floor),
      (s) => pointerMove(s, 1, at(40, 0, 80), back),
      (s) => pointerMove(s, 1, at(60, 0, 120), back),
      (s) => pointerUp(s, 1, at(60, 0, 160)),
    ]);
    expect(onto.intents[0]).toEqual({ kind: 'pet', dog: 'a', region: 'back', phase: 'start', strokeSpeed: 0 });
    expect(onto.intents.at(-1)).toMatchObject({ kind: 'pet', dog: 'a', phase: 'end' });
    // Pressed beside it and moved straight onto it in the first move.
    expect(play([(s) => pointerDown(s, 1, at(0, 0, 0), floor), (s) => pointerMove(s, 1, at(30, 0, 40), head)]).intents)
      .toEqual([{ kind: 'pet', dog: 'a', region: 'head', phase: 'start', strokeSpeed: 0 }]);
    expect(play([
      (s) => pointerDown(s, 1, at(0, 0, 0), floor),
      (s) => pointerMove(s, 1, at(40, 0, 40), floor),
      (s) => pointerMove(s, 1, at(80, 0, 80), none),
      (s) => pointerUp(s, 1, at(80, 0, 120)),
    ]).intents).toEqual([]);
  });


  it('taps a dog', () => {
    const { intents, state } = play([(s) => pointerDown(s, 1, at(100, 100, 0), head), (s) => pointerUp(s, 1, at(102, 101, 120))]);
    expect(intents).toEqual([{ kind: 'tap-dog', dog: 'a' }]);
    expect(state).toBe(IDLE);
  });

  it('taps the floor, and a bowl counts as the floor where it stands', () => {
    expect(play([(s) => pointerDown(s, 1, at(0, 0, 0), floor), (s) => pointerUp(s, 1, at(0, 0, 90))]).intents)
      .toEqual([{ kind: 'tap-floor', at: { x: 0.4, z: 0.2 } }]);
    expect(play([(s) => pointerDown(s, 1, at(0, 0, 0), bowl), (s) => pointerUp(s, 1, at(0, 0, 90))]).intents)
      .toEqual([{ kind: 'tap-floor', at: { x: -0.62, z: 0.72 } }]);
    expect(play([(s) => pointerDown(s, 1, at(0, 0, 0), none), (s) => pointerUp(s, 1, at(0, 0, 90))]).intents).toEqual([]);
  });

  it('a tap on nothing the dogs care about (the wall, the window) sends no intent and leaves the hand free', () => {
    const up = pointerUp(pointerDown(IDLE, 1, at(0, 0, 0), none).state, 1, at(0, 0, 90));
    expect(up.intents).toEqual([]);
    expect(up.state).toEqual(IDLE);
  });

  it('taps a dog wherever the tap lands, its back paws too, so the dog notices', () => {
    expect(play([(s) => pointerDown(s, 1, at(100, 100, 0), paws), (s) => pointerUp(s, 1, at(101, 100, 100))]).intents)
      .toEqual([{ kind: 'tap-dog', dog: 'a' }]);
  });

  it('strokes the back paws as the paws, and slides on to the back', () => {
    const { intents } = play([
      (s) => pointerDown(s, 3, at(100, 200, 0), paws),
      (s) => pointerMove(s, 3, at(100, 215, 30), paws),
      (s) => pointerMove(s, 3, at(100, 180, 60), back),
      (s) => pointerUp(s, 3, at(100, 175, 80)),
    ]);
    expect(intents.map((i) => (i.kind === 'pet' ? `${i.phase}:${i.region}` : i.kind))).toEqual(['start:paws', 'move:back', 'end:back']);
  });

  it('taps the sofa as the floor at its seat, which invites a dog over', () => {
    expect(play([(s) => pointerDown(s, 1, at(0, 0, 0), sofa), (s) => pointerUp(s, 1, at(0, 0, 90))]).intents)
      .toEqual([{ kind: 'tap-floor', at: { x: -0.98, z: -0.88 } }]);
  });

  it('strokes a dog: start, moves with speed in px/s, end', () => {
    const { intents } = play([
      (s) => pointerDown(s, 7, at(100, 100, 0), head),
      (s) => pointerMove(s, 7, at(115, 100, 30), head),
      (s) => pointerMove(s, 7, at(130, 100, 60), back),
      (s) => pointerMove(s, 7, at(145, 100, 90), back),
      (s) => pointerUp(s, 7, at(150, 100, 100)),
    ]);
    expect(intents.map((i) => (i.kind === 'pet' ? `${i.phase}:${i.region}` : i.kind))).toEqual(['start:head', 'move:back', 'move:back', 'end:back']);
    const moves = intents.filter((i): i is Extract<Intent, { kind: 'pet' }> => i.kind === 'pet' && i.phase === 'move');
    expect(moves[0].strokeSpeed).toBe(500);
  });

  it('keeps the stroke on the first dog when it slides off or onto the other dog', () => {
    const { intents } = play([
      (s) => pointerDown(s, 1, at(0, 0, 0), head),
      (s) => pointerMove(s, 1, at(20, 0, 20), head),
      (s) => pointerMove(s, 1, at(40, 0, 40), other),
      (s) => pointerMove(s, 1, at(60, 0, 60), none),
      (s) => pointerUp(s, 1, at(60, 0, 70)),
    ]);
    expect(intents.every((i) => i.kind === 'pet' && i.dog === 'a' && i.region === 'head')).toBe(true);
    expect(intents.at(-1)).toMatchObject({ phase: 'end' });
  });

  it('pets with a still hand once a press is held', () => {
    const { intents, state } = play([
      (s) => pointerDown(s, 1, at(0, 0, 0), back),
      (s) => pointerHeld(s, GESTURE.holdMs - 1),
      (s) => pointerHeld(s, GESTURE.holdMs + 5),
    ]);
    expect(intents).toEqual([{ kind: 'pet', dog: 'a', region: 'back', phase: 'start', strokeSpeed: 0 }]);
    expect(state.kind).toBe('petting');
  });

  it('keeps petting alive with a still hand: a gentle move at speed 0 about once a second, then a clean end on release', () => {
    const { intents, state } = play([
      (s) => pointerDown(s, 1, at(0, 0, 0), head),
      (s) => pointerHeld(s, GESTURE.holdMs),
      (s) => pointerStill(s, GESTURE.holdMs + 250),
      (s) => pointerStill(s, GESTURE.holdMs + GESTURE.stillPetMs),
      (s) => pointerStill(s, GESTURE.holdMs + GESTURE.stillPetMs + 500),
      (s) => pointerStill(s, GESTURE.holdMs + 2 * GESTURE.stillPetMs),
      (s) => pointerUp(s, 1, at(0, 0, GESTURE.holdMs + 2 * GESTURE.stillPetMs + 100)),
    ]);
    expect(intents).toEqual([
      { kind: 'pet', dog: 'a', region: 'head', phase: 'start', strokeSpeed: 0 },
      { kind: 'pet', dog: 'a', region: 'head', phase: 'move', strokeSpeed: 0 },
      { kind: 'pet', dog: 'a', region: 'head', phase: 'move', strokeSpeed: 0 },
      { kind: 'pet', dog: 'a', region: 'head', phase: 'end', strokeSpeed: 0 },
    ]);
    expect(state).toBe(IDLE);
  });

  it('keeps a stroke alive when the hand comes to rest after moving, on the region it rests on', () => {
    const { intents } = play([
      (s) => pointerDown(s, 1, at(0, 0, 0), head),
      (s) => pointerMove(s, 1, at(30, 0, 30), head),
      (s) => pointerMove(s, 1, at(60, 0, 60), back),
      (s) => pointerStill(s, 60 + GESTURE.stillPetMs - 1),
      (s) => pointerStill(s, 60 + GESTURE.stillPetMs),
    ]);
    expect(intents.map((i) => (i.kind === 'pet' ? `${i.phase}:${i.region}:${i.strokeSpeed}` : i.kind)))
      .toEqual(['start:head:0', 'move:back:1000', 'move:back:0']);
  });

  it('a still tick changes nothing before petting starts or after it ends', () => {
    const pressed = pointerDown(IDLE, 1, at(0, 0, 0), head).state;
    expect(pointerStill(pressed, 5000)).toEqual({ state: pressed, intents: [] });
    expect(pointerStill(IDLE, 5000)).toEqual({ state: IDLE, intents: [] });
    const petting = pointerHeld(pressed, GESTURE.holdMs).state;
    const ended = pointerCancel(petting);
    expect(ended.intents).toEqual([{ kind: 'pet', dog: 'a', region: 'head', phase: 'end', strokeSpeed: 0 }]);
    expect(pointerStill(ended.state, 9000).intents).toEqual([]);
  });

  it('does not tap after a long press elsewhere, nor after a drag that started off the dogs (one that slides onto a dog strokes it)', () => {
    expect(play([(s) => pointerDown(s, 1, at(0, 0, 0), floor), (s) => pointerUp(s, 1, at(0, 0, 900))]).intents).toEqual([]);
    const onto = play([
      (s) => pointerDown(s, 1, at(0, 0, 0), floor),
      (s) => pointerMove(s, 1, at(60, 0, 40), head),
      (s) => pointerUp(s, 1, at(60, 0, 80)),
    ]).intents;
    expect(onto.some((i) => i.kind === 'tap-dog' || i.kind === 'tap-floor')).toBe(false);
    expect(onto.map((i) => (i.kind === 'pet' ? i.phase : i.kind))).toEqual(['start', 'end']);
  });

  it('listens to one pointer only: a second finger changes nothing', () => {
    const { intents } = play([
      (s) => pointerDown(s, 1, at(0, 0, 0), head),
      (s) => pointerDown(s, 2, at(300, 300, 10), floor),
      (s) => pointerUp(s, 2, at(300, 300, 50)),
      (s) => pointerUp(s, 1, at(1, 0, 80)),
    ]);
    expect(intents).toEqual([{ kind: 'tap-dog', dog: 'a' }]);
  });

  it('ends a stroke gently when the gesture is cancelled', () => {
    const { intents, state } = play([
      (s) => pointerDown(s, 1, at(0, 0, 0), head),
      (s) => pointerMove(s, 1, at(30, 0, 30), head),
      (s) => pointerCancel(s),
    ]);
    expect(intents.at(-1)).toMatchObject({ kind: 'pet', phase: 'end', dog: 'a' });
    expect(state).toBe(IDLE);
    expect(play([(s) => pointerDown(s, 1, at(0, 0, 0), head), (s) => pointerCancel(s, 1)]).intents).toEqual([]);
  });

  it('measures stroke speed over the recent path only', () => {
    expect(strokeSpeed([at(0, 0, 0), at(30, 40, 100)], 100)).toBe(500);
    expect(strokeSpeed([at(0, 0, 0), at(300, 0, 10), at(300, 0, 400)], 400)).toBe(0);
    expect(strokeSpeed([at(0, 0, 0)], 0)).toBe(0);
  });
});
