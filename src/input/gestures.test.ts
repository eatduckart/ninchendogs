// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PickResult } from '../engine/types';
import type { Intent } from '../sim/types';
import { GESTURE } from './gestureMachine';
import { attachGestures, type ToyDrag } from './gestures';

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
    const floorAt = vi.fn<ToyDrag['floorAt']>(() => at);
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

    it('uses the moving hand at lift for one aim and ignores a second touch', () => {
      vi.advanceTimersByTime(20);
      canvas.dispatchEvent(pointer('pointermove', 120, 90));
      canvas.dispatchEvent(pointer('pointermove', 240, 190, 2));
      canvas.dispatchEvent(pointer('pointerup', 220, 180, 2));
      vi.advanceTimersByTime(30);
      canvas.dispatchEvent(pointer('pointerup', 170, 65));
      expect(floorAt).toHaveBeenCalledTimes(1);
      expect(floorAt).toHaveBeenCalledWith(170, 65, { dx: 70, dy: -35, metres: 0.6 });
      expect(intents).toEqual([{ kind: 'toss-toy', toy: 'ball', to: at, aim: at }]);
      expect(aiming.mock.calls).toEqual([['ball'], [null]]);
    });

    it('reads a quick single movement even when the first change arrives with the lift', () => {
      vi.advanceTimersByTime(50);
      canvas.dispatchEvent(pointer('pointerup', 130));
      expect(floorAt).toHaveBeenCalledWith(130, 100, { dx: 30, dy: 0, metres: expect.any(Number) });
      const extra = floorAt.mock.calls[0][2]!.metres;
      expect(extra).toBeGreaterThan(0);
      expect(extra).toBeLessThan(0.6);
    });

    it.each([
      ['a slow drag', 60, 112, 30, 118],
      ['a slow finish on a short drag', 20, 138, 30, 143],
      ['a rest', 30, 175, 80, 175],
      ['a slow finish', 30, 175, 50, 178],
      ['one late movement', 120, 300, 5, 300],
      ['a turn back', 30, 175, 30, 155],
      ['a turn back past the starting point', 30, 140, 30, 55],
      ['a small last movement after a hold', 200, 160, 20, 168],
      ['equal timestamps', 0, 150, 0, 200],
    ] as const)('keeps the point under the finger after %s', (_, first, mid, second, end) => {
      vi.advanceTimersByTime(first);
      canvas.dispatchEvent(pointer('pointermove', mid));
      vi.advanceTimersByTime(second);
      canvas.dispatchEvent(pointer('pointerup', end));
      expect(floorAt.mock.calls).toEqual([[end, 100]]);
      expect(intents).toEqual([{ kind: 'toss-toy', toy: 'ball', aim: at, to: at }]);
    });

    it('sets a quick movement aside on cancellation before the next drag', () => {
      vi.advanceTimersByTime(25);
      canvas.dispatchEvent(pointer('pointermove', 185));
      canvas.dispatchEvent(pointer('pointercancel', 185));
      canvas.dispatchEvent(pointer('pointerup', 190));
      expect(floorAt).not.toHaveBeenCalled();
      expect(intents).toEqual([]);
      pick.mockReturnValueOnce({ kind: 'toy', toy: 'ball', at: floor.at });
      canvas.dispatchEvent(pointer('pointerdown', 190));
      vi.advanceTimersByTime(60);
      canvas.dispatchEvent(pointer('pointerup', 202));
      expect(floorAt.mock.calls).toEqual([[202, 100]]);
      expect(intents).toEqual([{ kind: 'toss-toy', toy: 'ball', aim: at, to: at }]);
    });

    it('reads the last movement after a long hold, including the last move before lifting in place', () => {
      vi.advanceTimersByTime(500);
      canvas.dispatchEvent(pointer('pointermove', 140));
      vi.advanceTimersByTime(60);
      canvas.dispatchEvent(pointer('pointermove', 230));
      vi.advanceTimersByTime(12);
      canvas.dispatchEvent(pointer('pointerup', 230));
      expect(floorAt).toHaveBeenCalledWith(230, 100, { dx: 90, dy: 0, metres: 0.6 });
    });

    it.each([80, 100, 200])('keeps the exact point after a %i ms pause and a small slide at lift', gap => {
      vi.advanceTimersByTime(100);
      canvas.dispatchEvent(pointer('pointermove', 200));
      vi.advanceTimersByTime(gap);
      canvas.dispatchEvent(pointer('pointermove', 203));
      vi.advanceTimersByTime(8);
      canvas.dispatchEvent(pointer('pointermove', 214));
      canvas.dispatchEvent(pointer('pointerup', 214));
      expect(floorAt.mock.calls).toEqual([[214, 100]]);
    });

    it.each([
      [80, 8, 80, false], [80, 8, 10, false], [100, 34, 10, false],
      [200, 34, 200, false], [200, 34, 10, false], [200, 35, 10, true], [200, 35, 200, true],
    ] as const)('reads a pause of %i ms then movement of %i ms with %i ms samples', (gap, span, step, flick) => {
      vi.advanceTimersByTime(100);
      canvas.dispatchEvent(pointer('pointermove', 200));
      // Some browsers keep reporting the resting position.
      for (let t = step; t < gap; t += step) {
        vi.advanceTimersByTime(step);
        canvas.dispatchEvent(pointer('pointermove', 200));
      }
      vi.advanceTimersByTime(step);
      canvas.dispatchEvent(pointer('pointermove', 203));
      vi.advanceTimersByTime(span);
      canvas.dispatchEvent(pointer('pointermove', 253));
      vi.advanceTimersByTime(42);
      canvas.dispatchEvent(pointer('pointerup', 253));
      if (flick) expect(floorAt).toHaveBeenCalledWith(253, 100, { dx: 50, dy: 0, metres: 0.6 });
      else expect(floorAt.mock.calls).toEqual([[253, 100]]);
    });

    it('recognises a pause that began before the movement window', () => {
      vi.advanceTimersByTime(100);
      canvas.dispatchEvent(pointer('pointermove', 200));
      for (const gap of [33, 33]) {
        vi.advanceTimersByTime(gap);
        canvas.dispatchEvent(pointer('pointermove', 200));
      }
      vi.advanceTimersByTime(9);
      canvas.dispatchEvent(pointer('pointermove', 203));
      vi.advanceTimersByTime(28);
      canvas.dispatchEvent(pointer('pointerup', 293));
      expect(floorAt.mock.calls).toEqual([[293, 100]]);
    });

    function moveAt(ms: number, x: number, y = 100): void {
      vi.advanceTimersByTime(ms - performance.now());
      canvas.dispatchEvent(pointer('pointermove', x, y));
    }

    function liftAt(ms: number, x: number, y = 100): void {
      vi.advanceTimersByTime(ms - performance.now());
      canvas.dispatchEvent(pointer('pointerup', x, y));
    }

    it.each([
      [0.2, 0], [0.5, 0], [1, 0], [0, 0.2], [0, 0.5], [0, 1], [0.6, 0.8], [0.8, 0.6],
    ] as const)('keeps the exact point after a resting drift of (%s, %s) px', (dx, dy) => {
      moveAt(100, 200);
      moveAt(130, 200 + dx * 0.6, 100 + dy * 0.6);
      moveAt(160, 200 + dx, 100 + dy);
      moveAt(176, 212, 100 + dy);
      moveAt(184, 226, 100 + dy);
      liftAt(192, 226, 100 + dy);
      expect(floorAt.mock.calls).toEqual([[226, 100 + dy]]);
    });

    it.each([[1, false], [1.01, true]] as const)('measures %s px from the first resting point', (drift, flick) => {
      moveAt(100, 200);
      moveAt(140, 200 + drift);
      moveAt(176, 213);
      moveAt(184, 226);
      liftAt(192, 226);
      if (flick) expect(floorAt.mock.calls[0][2]?.metres).toBeGreaterThan(0);
      else expect(floorAt.mock.calls).toEqual([[226, 100]]);
    });

    it('lets a moving hand leave the first resting point in two small steps', () => {
      moveAt(100, 200);
      moveAt(120, 200.6);
      moveAt(140, 201.2);
      moveAt(176, 213);
      liftAt(184, 226);
      expect(floorAt.mock.calls[0][2]?.metres).toBeGreaterThan(0);
    });

    it('counts a diagonal step of one pixel as resting at any position on the canvas', () => {
      const angle = Math.PI / 90;
      const x = 100 + Math.cos(angle), y = 100 + Math.sin(angle);
      moveAt(40, x, y);
      moveAt(76, x + 13, y);
      liftAt(84, x + 63, y);
      expect(floorAt.mock.calls).toEqual([[x + 63, y]]);
    });

    it.each([99, 100, 101])('keeps a short slow drag precise when the hand lifts at %i ms', end => {
      for (const [ms, x] of [[20, 102], [40, 104], [60, 106], [80, 108]]) moveAt(ms, x);
      expect(aiming).not.toHaveBeenCalled();
      moveAt(90, 111);
      liftAt(end, 123);
      expect(floorAt.mock.calls).toEqual([[123, 100]]);
    });

    it.each([[100, 0], [101, 0], [116, 0], [116, 42]])('keeps a slow 60 Hz approach through %i ms and a %i ms lift delay', (end, delay) => {
      for (const [ms, x] of [[17, 102], [33, 104], [50, 106], [67, 108], [83, 109.5], [100, 111]]) {
        moveAt(ms + end - 116, x);
      }
      if (delay) moveAt(end, 123);
      liftAt(end + delay, 123);
      expect(floorAt.mock.calls).toEqual([[123, 100]]);
    });

    it('keeps the exact point after crossing the tap area in 120 ms and sliding 12 px in 8 ms', () => {
      for (let x = 2; x <= 12; x += 2) moveAt(x * 10, 100 + x);
      liftAt(128, 124);
      expect(floorAt.mock.calls).toEqual([[124, 100]]);
    });

    it('keeps a slow start precise when the tap area takes longer to cross', () => {
      for (const [ms, y] of [[40, 98], [80, 96], [120, 94], [160, 92], [180, 88]]) moveAt(ms, 100, y);
      liftAt(199, 100, 75);
      expect(floorAt.mock.calls).toEqual([[100, 75]]);
    });

    it('keeps the exact point when the only move beyond the tap area is a late lift', () => {
      moveAt(80, 108);
      liftAt(115, 140);
      expect(floorAt.mock.calls).toEqual([[140, 100]]);
    });

    it('reads the full moving start when only 34 ms of aiming remain', () => {
      moveAt(40, 101.01);
      moveAt(76, 114.01);
      liftAt(110, 164.01);
      expect(floorAt).toHaveBeenCalledWith(164.01, 100, { dx: expect.closeTo(64.01), dy: 0, metres: expect.any(Number) });
      expect(floorAt.mock.calls[0][2]!.metres).toBeCloseTo(0.6 * (64010 / 110 - 300) / 800, 7);
    });

    it('uses the first movement after a rest for both time and distance', () => {
      moveAt(50, 99.5);
      moveAt(70, 103);
      moveAt(105, 105);
      moveAt(140, 109);
      moveAt(150, 112);
      liftAt(180, 167);
      expect(floorAt).toHaveBeenCalledWith(167, 100, { dx: 64, dy: 0, metres: expect.any(Number) });
      expect(floorAt.mock.calls[0][2]!.metres).toBeCloseTo(0.6 * (64000 / 110 - 300) / 800, 7);
    });

    it.each([0, 42])('keeps a turn inside the tap area through a %i ms lift delay', delay => {
      moveAt(30, 108);
      moveAt(50, 100);
      expect(aiming).not.toHaveBeenCalled();
      moveAt(62, 89);
      if (delay) moveAt(90, 40);
      liftAt(90 + delay, 40);
      expect(floorAt.mock.calls).toEqual([[40, 100]]);
    });

    it('keeps an early turn in view even when the hand moves forward again before pickup', () => {
      moveAt(20, 107);
      moveAt(42, 104);
      moveAt(55, 120);
      liftAt(72, 165);
      expect(floorAt.mock.calls).toEqual([[165, 100]]);
    });

    it.each([0.2, 0.5, 1])('allows a %s px drift during a rest before a fresh flick', drift => {
      moveAt(20, 100 - drift);
      moveAt(50, 100);
      moveAt(60, 112);
      liftAt(100, 162);
      expect(floorAt).toHaveBeenCalledWith(162, 100, { dx: 50, dy: 0, metres: 0.6 });
    });

    it('recognises a turn just outside the resting circle before pickup', () => {
      moveAt(20, 98.99);
      moveAt(50, 100);
      moveAt(60, 112);
      liftAt(100, 162);
      expect(floorAt.mock.calls).toEqual([[162, 100]]);
    });

    it('reads a fresh flick once a turn in the tap area is outside the movement window', () => {
      moveAt(10, 108);
      moveAt(20, 100);
      moveAt(110, 112);
      liftAt(170, 202);
      expect(floorAt).toHaveBeenCalledWith(202, 100, { dx: 90, dy: 0, metres: 0.6 });
    });

    it('keeps the exact point when the sample limit could hide a turn in the tap area', () => {
      moveAt(10, 104);
      for (let i = 0; i < 180; i++) moveAt(20, 100 + i / 20);
      moveAt(32, 112);
      liftAt(54, 145);
      expect(floorAt.mock.calls).toEqual([[145, 100]]);
    });

    it.each([[0, 8], [0.5, 34], [1, 35]] as const)('reads a rest of %s px at the press then %i ms of movement', (drift, span) => {
      moveAt(50, 100 + drift);
      expect(aiming).not.toHaveBeenCalled();
      moveAt(60, 112);
      liftAt(60 + span, 162);
      if (span === 35) expect(floorAt).toHaveBeenCalledWith(162, 100, { dx: 50, dy: 0, metres: 0.6 });
      else expect(floorAt.mock.calls).toEqual([[162, 100]]);
    });

    it('gives a restart its full time when it begins inside the tap area', () => {
      moveAt(60, 100.2);
      moveAt(80, 103);
      expect(aiming).not.toHaveBeenCalled();
      moveAt(98, 128);
      liftAt(115, 153);
      expect(floorAt).toHaveBeenCalledWith(153, 100, { dx: 50, dy: 0, metres: 0.6 });
    });

    it('recognises a gap after an early movement inside the tap area', () => {
      moveAt(16, 103);
      moveAt(66, 120);
      liftAt(82, 165);
      expect(floorAt.mock.calls).toEqual([[165, 100]]);
    });

    it.each([50, 60])('keeps the exact point after a %i ms gap and a brief restart', gap => {
      moveAt(100, 200);
      moveAt(100 + gap, 260);
      liftAt(120 + gap, 280);
      expect(floorAt.mock.calls).toEqual([[280, 100]]);
    });

    it('reads a single step into the lift when nothing reports a rest', () => {
      moveAt(100, 200);
      liftAt(160, 253);
      expect(floorAt.mock.calls[0][2]?.metres).toBeCloseTo(0.4375, 7);
    });

    it('still reads a short flick straight from the press', () => {
      vi.advanceTimersByTime(10);
      canvas.dispatchEvent(pointer('pointermove', 120));
      vi.advanceTimersByTime(8);
      canvas.dispatchEvent(pointer('pointerup', 134));
      expect(floorAt).toHaveBeenCalledWith(134, 100, { dx: 34, dy: 0, metres: 0.6 });
    });

    it('reads a flick that starts gently inside the tap area and speeds up', () => {
      for (const [t, x] of [[16, 103], [33, 108], [50, 120], [66, 140], [83, 165]]) {
        vi.advanceTimersByTime(t - performance.now());
        canvas.dispatchEvent(pointer('pointermove', x));
        if (x <= 110) expect(aiming).not.toHaveBeenCalled();
      }
      canvas.dispatchEvent(pointer('pointerup', 165));
      expect(aiming.mock.calls).toEqual([['ball'], [null]]);
      expect(floorAt).toHaveBeenCalledWith(165, 100, { dx: 65, dy: 0, metres: expect.any(Number) });
      expect(floorAt.mock.calls[0][2]!.metres).toBeCloseTo(0.6 * (65000 / 83 - 300) / 800, 7);
    });

    it.each([49, 50, 66, 80])('keeps the press in a flick that first crosses the tap area at %i ms', t => {
      vi.advanceTimersByTime(t);
      canvas.dispatchEvent(pointer('pointermove', 120));
      vi.advanceTimersByTime(20);
      canvas.dispatchEvent(pointer('pointerup', 165));
      expect(floorAt).toHaveBeenCalledWith(165, 100, { dx: 65, dy: 0, metres: expect.any(Number) });
      expect(floorAt.mock.calls[0][2]!.metres).toBeCloseTo(0.6 * (65000 / (t + 20) - 300) / 800, 7);
    });

    it.each([30, 60, 120, 240, 500, 1000])('keeps a steady flick at the same strength at %i samples per second', hz => {
      for (let i = 1; i <= hz / 10; i++) {
        const t = Math.round(i * 1000 / hz);
        vi.advanceTimersByTime(t - performance.now());
        canvas.dispatchEvent(pointer('pointermove', 100 + t * 0.7));
      }
      canvas.dispatchEvent(pointer('pointerup', 170));
      const flick = floorAt.mock.calls[0][2]!;
      expect(flick.metres).toBeCloseTo(0.3, 7);
      expect(flick.dx).toBeGreaterThan(0);
      expect(flick.dy).toBe(0);
    });

    it('remembers a turn back with a move every 2 ms', () => {
      vi.advanceTimersByTime(300);
      for (let t = 0; t <= 100; t += 2) {
        if (t) vi.advanceTimersByTime(2);
        canvas.dispatchEvent(pointer('pointermove', 150 + Math.abs(t - 20)));
      }
      canvas.dispatchEvent(pointer('pointerup', 230));
      expect(floorAt.mock.calls).toEqual([[230, 100]]);
    });

    it('remembers a turn at 240 Hz through 42 ms of stationary touches', () => {
      vi.advanceTimersByTime(300);
      for (let i = 0; i <= 34; i++) {
        const t = Math.round(i * 1000 / 240);
        vi.advanceTimersByTime(300 + t - performance.now());
        const x = 150 + 1.2 * Math.abs(Math.min(t, 100) - 14);
        canvas.dispatchEvent(pointer('pointermove', x));
      }
      canvas.dispatchEvent(pointer('pointerup', 253.2));
      expect(floorAt.mock.calls).toEqual([[253.2, 100]]);
    });

    it('keeps the exact point when a burst of moves could hide a turn', () => {
      vi.advanceTimersByTime(300);
      for (let t = 0; t <= 100; t++) {
        vi.advanceTimersByTime(1);
        canvas.dispatchEvent(pointer('pointermove', 150 + t));
        canvas.dispatchEvent(pointer('pointermove', 150 + t));
      }
      canvas.dispatchEvent(pointer('pointerup', 250));
      expect(floorAt.mock.calls).toEqual([[250, 100]]);
    });

    it.each([0, 16, 33, 37, 42, 50, 80])('distinguishes a lift delivered %i ms after the last moving touch from a rest', gap => {
      // A phone-sized browser delivered an upward flick with the lift 37 ms after the final move.
      vi.advanceTimersByTime(300);
      canvas.dispatchEvent(pointer('pointermove', 195, 676));
      vi.advanceTimersByTime(27);
      canvas.dispatchEvent(pointer('pointermove', 195, 619));
      vi.advanceTimersByTime(33);
      canvas.dispatchEvent(pointer('pointermove', 195, 537));
      vi.advanceTimersByTime(gap);
      canvas.dispatchEvent(pointer('pointerup', 195, 537));
      if (gap >= 50) expect(floorAt.mock.calls).toEqual([[195, 537]]);
      else {
        const flick = floorAt.mock.calls[0][2];
        expect(flick).toMatchObject({ dx: 0, metres: 0.6 });
        expect(flick!.dy).toBeLessThan(0);
      }
    });

    it.each([[0, 0], [34, 0], [49, 34]])('keeps a turn back in view when the lift arrives %i ms later', (gap, repeat) => {
      // A touch moved up past the intended point and came back down 34 px in one draw.
      vi.advanceTimersByTime(300);
      canvas.dispatchEvent(pointer('pointermove', 195, 679));
      vi.advanceTimersByTime(31);
      canvas.dispatchEvent(pointer('pointermove', 195, 622));
      vi.advanceTimersByTime(34);
      canvas.dispatchEvent(pointer('pointermove', 195, 506));
      vi.advanceTimersByTime(33);
      canvas.dispatchEvent(pointer('pointermove', 195, 540));
      if (repeat) {
        vi.advanceTimersByTime(repeat);
        canvas.dispatchEvent(pointer('pointermove', 195, 540));
      }
      vi.advanceTimersByTime(gap - repeat);
      canvas.dispatchEvent(pointer('pointerup', 195, 540));
      expect(floorAt.mock.calls).toEqual([[195, 540]]);
      expect(intents).toEqual([{ kind: 'toss-toy', toy: 'ball', aim: at, to: at }]);
    });

    it('lets a change of direction settle even when the last movement alone would be fast', () => {
      vi.advanceTimersByTime(30);
      canvas.dispatchEvent(pointer('pointermove', 162));
      vi.advanceTimersByTime(30);
      canvas.dispatchEvent(pointer('pointermove', 136));
      vi.advanceTimersByTime(22);
      canvas.dispatchEvent(pointer('pointerup', 81));
      expect(floorAt.mock.calls).toEqual([[81, 100]]);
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
