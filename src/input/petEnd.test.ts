// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import type { PickResult } from '../engine/types';
import { GESTURE } from './gestureMachine';
import { attachGestures, type ToyDrag } from './gestures';

const at = { x: 0, z: 0 };
const back: PickResult = { kind: 'dog', dog: 'a', region: 'back', at };
const pet = (phase: 'start' | 'move' | 'end', strokeSpeed: number) => ({
  kind: 'pet', dog: 'a', region: 'back', phase, strokeSpeed,
});

function input(target: PickResult = back) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
  const orientation = Object.assign(new EventTarget(), { type: 'portrait-primary' });
  vi.stubGlobal('screen', { orientation });
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  canvas.setPointerCapture = () => {};
  const send = vi.fn<Parameters<typeof attachGestures>[2]>();
  const aiming = vi.fn<ToyDrag['aiming']>();
  const floorAt = vi.fn<ToyDrag['floorAt']>(() => at);
  const detach = attachGestures(canvas, { pick: () => target }, send, { aiming, floorAt });
  const fire = (type: string, x = 100, where: EventTarget = canvas, pointerId = 1) => {
    const e = new PointerEvent(type, {
      bubbles: true, pointerId, isPrimary: pointerId === 1, pointerType: 'touch', clientX: x, clientY: 90,
    });
    Object.defineProperty(e, 'timeStamp', { value: performance.now() });
    where.dispatchEvent(e);
  };
  const close = () => {
    detach();
    canvas.remove();
  };
  return { send, fire, close, aiming, floorAt, orientation };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each(['canvas', 'elsewhere', 'cancel'] as const)('keeps the moving stroke speeds on %s', end => {
  const { fire, send, close } = input();
  fire('pointerdown');
  vi.advanceTimersByTime(GESTURE.holdMs + 50);
  fire('pointermove', 106);
  vi.advanceTimersByTime(50);
  fire(end === 'cancel' ? 'pointercancel' : 'pointerup', 118, end === 'elsewhere' ? document.body : undefined);
  close();
  expect(send.mock.calls.map(([intent]) => intent)).toEqual([
    pet('start', 0), pet('move', 120), pet('end', end === 'canvas' ? 180 : 120),
  ]);
});

it.each(['pointerup', 'pointercancel', 'lostpointercapture'] as const)('leaves a toy drag on its own path on %s', end => {
  const { fire, send, aiming, floorAt, close } = input({ kind: 'toy', toy: 'ball', at });
  fire('pointerdown');
  vi.advanceTimersByTime(20);
  fire('pointermove', 120);
  vi.advanceTimersByTime(30);
  fire(end, 170);
  close();
  expect(aiming.mock.calls).toEqual([['ball'], [null]]);
  const lifted = end === 'pointerup';
  expect(floorAt.mock.calls).toEqual(lifted ? [[170, 90, { dx: 70, dy: 0, metres: 0.6 }]] : []);
  expect(send.mock.calls).toEqual(lifted ? [[{ kind: 'toss-toy', toy: 'ball', to: at, aim: at }]] : []);
});

it.each([
  ['pointerup', 'lift'],
  ['up elsewhere', 'lift'],
  ['pointercancel', 'interrupted'],
  ['cancel elsewhere', 'interrupted'],
  ['lostpointercapture', 'interrupted'],
  ['blur', 'interrupted'],
  ['hidden', 'interrupted'],
  ['fold', 'interrupted'],
  ['rotate', 'interrupted'],
  ['detach', 'interrupted'],
])('marks the last pet intent once on %s', (end, reason) => {
  const { fire, send, close, orientation } = input();
  fire('pointerdown');
  vi.advanceTimersByTime(GESTURE.holdMs + 1500);
  fire('pointerup', 100, document.body, 2);
  fire('pointercancel', 100, document.body, 2);
  fire('lostpointercapture', 100, undefined, 2);
  const countBefore = send.mock.calls.length;
  switch (end) {
    case 'up elsewhere': fire('pointerup', 100, document.body); break;
    case 'cancel elsewhere': fire('pointercancel', 100, document.body); break;
    case 'blur': window.dispatchEvent(new Event('blur')); break;
    case 'hidden':
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      break;
    case 'fold':
      vi.stubGlobal('innerWidth', window.innerWidth / 2);
      window.dispatchEvent(new Event('resize'));
      break;
    case 'rotate':
      orientation.type = 'landscape-primary';
      orientation.dispatchEvent(new Event('change'));
      break;
    case 'detach': close(); break;
    default: fire(end);
  }
  const countAtEnd = send.mock.calls.length;
  // The browser can also report the capture change or a later release.
  fire('lostpointercapture');
  fire('pointerup', 100, document.body);
  vi.advanceTimersByTime(5000);
  if (end !== 'detach') close();
  expect(countBefore).toBe(2);
  expect(countAtEnd).toBe(3);
  expect(send.mock.calls).toEqual([[pet('start', 0)], [pet('move', 0)], [pet('end', 0), reason]]);
});
