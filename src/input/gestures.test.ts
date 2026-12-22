// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PickResult } from '../engine/types';
import type { Intent } from '../sim/types';
import { GESTURE } from './gestureMachine';
import { attachGestures } from './gestures';

const head: PickResult = { kind: 'dog', dog: 'a', region: 'head', at: { x: 0, z: 0 } };
const back: PickResult = { kind: 'dog', dog: 'a', region: 'back', at: { x: 0, z: 0.1 } };
const floor: PickResult = { kind: 'floor', at: { x: 0.4, z: 0.2 } };

/** A pointer event with the fields the wiring reads; its time stamp follows the faked clock. */
function pointer(type: string, x = 130, y = 100, id = 1): Event {
  const event = new Event(type, { bubbles: true });
  Object.defineProperties(event, {
    pointerId: { value: id },
    isPrimary: { value: id === 1 },
    pointerType: { value: 'touch' },
    button: { value: 0 },
    clientX: { value: x },
    clientY: { value: y },
    timeStamp: { value: performance.now() },
  });
  return event;
}

describe('gesture wiring', () => {
  let canvas: HTMLCanvasElement;
  let intents: Intent[];
  let detach: () => void;
  const pick = vi.fn((x: number): PickResult => x >= 150 ? back : x >= 125 ? head : floor);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    canvas = document.createElement('canvas');
    canvas.setPointerCapture = () => {};
    document.body.appendChild(canvas);
    intents = [];
    pick.mockClear();
    detach = attachGestures(canvas, { pick }, (intent) => intents.push(intent));
  });

  afterEach(() => {
    detach();
    canvas.remove();
    vi.useRealTimers();
  });

  const pets = (): string[] => intents.map((i) => (i.kind === 'pet' ? `${i.phase}:${i.strokeSpeed}` : i.kind));

  describe('a touch that starts on a floor toy', () => {
    const aiming = vi.fn();
    const at = { x: 0.26, z: -0.42 };
    const floorAt = vi.fn(() => at);
    beforeEach(() => {
      detach();
      aiming.mockClear();
      floorAt.mockClear();
      pick.mockReturnValueOnce({ kind: 'toy', toy: 'ball', at: floor.at });
      detach = attachGestures(canvas, { pick }, i => intents.push(i), { aiming, floorAt });
      canvas.dispatchEvent(pointer('pointerdown', 100));
    });

    it('uses the point under the lifting finger and keeps the hand off the dogs', () => {
      canvas.dispatchEvent(pointer('pointermove', 110));
      expect(aiming).not.toHaveBeenCalled();
      canvas.dispatchEvent(pointer('pointermove', 130));
      canvas.dispatchEvent(pointer('pointermove', 155));
      canvas.dispatchEvent(pointer('pointerdown', 160, 100, 2));
      canvas.dispatchEvent(pointer('pointerup', 160, 100, 2));
      expect(aiming.mock.calls).toEqual([['ball']]);
      expect(intents).toEqual([]);
      vi.advanceTimersByTime(1500);
      canvas.dispatchEvent(pointer('pointerup', 183, 219));
      canvas.dispatchEvent(pointer('lostpointercapture'));
      expect(aiming.mock.calls).toEqual([['ball'], [null]]);
      expect(floorAt.mock.calls).toEqual([[183, 219]]);
      expect(pick).toHaveBeenCalledTimes(1);
      expect(intents).toEqual([{ kind: 'toss-toy', toy: 'ball', aim: at, to: at }]);
    });

    it('reads a short flick even when the browser delivers its movement with the lift', () => {
      canvas.dispatchEvent(pointer('pointerup', 114, 105));
      expect(intents).toEqual([{ kind: 'toss-toy', toy: 'ball', aim: at, to: at }]);
      expect(aiming.mock.calls).toEqual([['ball'], [null]]);
    });

    it('keeps a quick tap on the floor', () => {
      canvas.dispatchEvent(pointer('pointerup', 105));
      expect(intents).toEqual([{ kind: 'tap-floor', at: floor.at }]);
      expect(aiming).not.toHaveBeenCalled();
    });

    it.each(['pointercancel', 'lostpointercapture', 'blur', 'hidden', 'fold', 'detach'])('ends the aim on %s with no toss', action => {
      canvas.dispatchEvent(pointer('pointermove', 138));
      if (action === 'blur') window.dispatchEvent(new Event('blur'));
      else if (action === 'hidden') {
        const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        visible.mockRestore();
      } else if (action === 'fold') {
        const width = window.innerWidth;
        window.innerWidth = width / 2;
        window.dispatchEvent(new Event('resize'));
        window.innerWidth = width;
      } else if (action === 'detach') detach();
      else canvas.dispatchEvent(pointer(action));
      canvas.dispatchEvent(pointer('pointerup', 150));
      expect(aiming.mock.calls).toEqual([['ball'], [null]]);
      expect(intents).toEqual([]);
      expect(floorAt).not.toHaveBeenCalled();
    });
  });

  it('keeps the petting alive while the finger rests, never leaving a gap near the sim timeout', () => {
    canvas.dispatchEvent(pointer('pointerdown'));
    vi.advanceTimersByTime(GESTURE.holdMs);
    expect(pets()).toEqual(['start:0']);
    vi.advanceTimersByTime(5000);
    const moves = intents.filter((i) => i.kind === 'pet' && i.phase === 'move');
    expect(moves.length).toBeGreaterThanOrEqual(4);
    expect(moves.every((i) => i.kind === 'pet' && i.strokeSpeed === 0)).toBe(true);
  });

  it('stops the gentle ticks on release, with one clean end', () => {
    canvas.dispatchEvent(pointer('pointerdown'));
    vi.advanceTimersByTime(GESTURE.holdMs + 1500);
    canvas.dispatchEvent(pointer('pointerup'));
    const count = intents.length;
    expect(intents.at(-1)).toMatchObject({ kind: 'pet', phase: 'end' });
    vi.advanceTimersByTime(5000);
    expect(intents.length).toBe(count);
  });

  it('ends the stroke gently when the pointer capture is lost', () => {
    canvas.dispatchEvent(pointer('pointerdown'));
    vi.advanceTimersByTime(GESTURE.holdMs + 1500);
    canvas.dispatchEvent(pointer('lostpointercapture'));
    const count = intents.length;
    expect(intents.at(-1)).toMatchObject({ kind: 'pet', phase: 'end' });
    vi.advanceTimersByTime(5000);
    expect(intents.length).toBe(count);
  });

  it('ends the stroke gently when the finger lifts over something other than the canvas', () => {
    const hud = document.createElement('div');
    document.body.appendChild(hud);
    canvas.dispatchEvent(pointer('pointerdown'));
    vi.advanceTimersByTime(GESTURE.holdMs + 1500);
    hud.dispatchEvent(pointer('pointerup'));
    const count = intents.length;
    expect(intents.at(-1)).toMatchObject({ kind: 'pet', phase: 'end' });
    vi.advanceTimersByTime(5000);
    expect(intents.length).toBe(count);
    // The next touch starts a new stroke.
    canvas.dispatchEvent(pointer('pointerdown'));
    vi.advanceTimersByTime(GESTURE.holdMs);
    expect(intents.at(-1)).toMatchObject({ kind: 'pet', phase: 'start' });
    hud.remove();
  });

  it('hears a release on the canvas once, with one clean end', () => {
    canvas.dispatchEvent(pointer('pointerdown'));
    vi.advanceTimersByTime(GESTURE.holdMs + 1500);
    canvas.dispatchEvent(pointer('pointerup'));
    canvas.dispatchEvent(pointer('lostpointercapture'));
    expect(intents.filter((i) => i.kind === 'pet' && i.phase === 'end')).toHaveLength(1);
  });

  it('stops the gentle ticks when the window loses focus', () => {
    canvas.dispatchEvent(pointer('pointerdown'));
    vi.advanceTimersByTime(GESTURE.holdMs + 1500);
    window.dispatchEvent(new Event('blur'));
    const count = intents.length;
    expect(intents.at(-1)).toMatchObject({ kind: 'pet', phase: 'end' });
    vi.advanceTimersByTime(5000);
    expect(intents.length).toBe(count);
  });

  for (const approach of [[130], [115, 130], [115, 120, 130]]) {
    it(`starts one stroke with no tap when the pointer slides onto a dog on move ${approach.length}`, () => {
      canvas.dispatchEvent(pointer('pointerdown', 100));
      for (const x of approach) {
        vi.advanceTimersByTime(30);
        canvas.dispatchEvent(pointer('pointermove', x));
      }
      vi.advanceTimersByTime(30);
      canvas.dispatchEvent(pointer('pointerup', 130));
      expect(intents).toMatchObject([
        { kind: 'pet', dog: 'a', region: 'head', phase: 'start' },
        { kind: 'pet', dog: 'a', region: 'head', phase: 'end' },
      ]);
    });
  }

  it('continues the stroke where the finger rests after sliding onto a dog', () => {
    canvas.dispatchEvent(pointer('pointerdown', 100));
    vi.advanceTimersByTime(30);
    canvas.dispatchEvent(pointer('pointermove', 115));
    vi.advanceTimersByTime(30);
    canvas.dispatchEvent(pointer('pointermove', 130));
    vi.advanceTimersByTime(30);
    canvas.dispatchEvent(pointer('pointermove', 155));
    vi.advanceTimersByTime(GESTURE.stillPetMs * 1.5);
    canvas.dispatchEvent(pointer('pointerup', 155));
    vi.advanceTimersByTime(3000);
    expect(intents).toMatchObject([
      { kind: 'pet', region: 'head', phase: 'start' },
      { kind: 'pet', region: 'back', phase: 'move', strokeSpeed: Math.round(25 / 0.03) },
      { kind: 'pet', region: 'back', phase: 'move', strokeSpeed: 0 },
      { kind: 'pet', region: 'back', phase: 'end' },
    ]);
  });

  it('keeps simple floor and dog taps intact without extra picks inside slop', () => {
    // Right at the limit, even a finger now over a dog still taps where it began.
    canvas.dispatchEvent(pointer('pointerdown', 125 - GESTURE.slopPx));
    canvas.dispatchEvent(pointer('pointermove', 125));
    canvas.dispatchEvent(pointer('pointerup', 125));
    expect(intents).toEqual([{ kind: 'tap-floor', at: floor.at }]);
    expect(pick).toHaveBeenCalledTimes(1);

    intents.length = 0;
    pick.mockClear();
    canvas.dispatchEvent(pointer('pointerdown', 130));
    canvas.dispatchEvent(pointer('pointermove', 133));
    canvas.dispatchEvent(pointer('pointerup', 133));
    expect(intents).toEqual([{ kind: 'tap-dog', dog: 'a' }]);
    expect(pick).toHaveBeenCalledTimes(1);
  });

  it('recognises a diagonal slide just beyond the tap distance', () => {
    canvas.dispatchEvent(pointer('pointerdown', 125 - GESTURE.slopPx, 100));
    canvas.dispatchEvent(pointer('pointermove', 125, 101));
    canvas.dispatchEvent(pointer('pointerup', 125, 101));
    expect(pets()).toEqual(['start:0', 'end:0']);
  });

  it('ignores a second finger over a dog while the first slides along the floor', () => {
    canvas.dispatchEvent(pointer('pointerdown', 100));
    canvas.dispatchEvent(pointer('pointermove', 115));
    pick.mockClear();
    canvas.dispatchEvent(pointer('pointerdown', 130, 100, 2));
    canvas.dispatchEvent(pointer('pointermove', 155, 100, 2));
    canvas.dispatchEvent(pointer('pointerup', 155, 100, 2));
    expect(pick).not.toHaveBeenCalled();
    canvas.dispatchEvent(pointer('pointerup', 115));
    expect(intents).toEqual([]);
  });

  it('sends nothing for a drag that never reaches a dog, or an edge cancel before reaching one', () => {
    canvas.dispatchEvent(pointer('pointerdown', 20));
    vi.advanceTimersByTime(30);
    canvas.dispatchEvent(pointer('pointermove', 60));
    vi.advanceTimersByTime(30);
    canvas.dispatchEvent(pointer('pointerup', 80));
    expect(intents).toEqual([]);

    canvas.dispatchEvent(pointer('pointerdown', 4));
    vi.advanceTimersByTime(20);
    canvas.dispatchEvent(pointer('pointermove', 40));
    canvas.dispatchEvent(pointer('pointercancel', 40));
    canvas.dispatchEvent(pointer('pointermove', 130));
    canvas.dispatchEvent(pointer('pointerup', 130));
    expect(intents).toEqual([]);
  });

  it('ends cleanly when a browser edge gesture cancels the pointer after sliding onto a dog', () => {
    canvas.dispatchEvent(pointer('pointerdown', 4));
    vi.advanceTimersByTime(30);
    canvas.dispatchEvent(pointer('pointermove', 130));
    vi.advanceTimersByTime(1500);
    canvas.dispatchEvent(pointer('pointercancel', 130));
    canvas.dispatchEvent(pointer('lostpointercapture', 130));
    vi.advanceTimersByTime(3000);
    expect(intents).toMatchObject([
      { kind: 'pet', phase: 'start' },
      { kind: 'pet', phase: 'move', strokeSpeed: 0 },
      { kind: 'pet', phase: 'end' },
    ]);
  });
});
