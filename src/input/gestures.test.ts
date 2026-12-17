// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PickResult } from '../engine/types';
import type { Intent } from '../sim/types';
import { GESTURE } from './gestureMachine';
import { attachGestures } from './gestures';

const head: PickResult = { kind: 'dog', dog: 'a', region: 'head', at: { x: 0, z: 0 } };

/** A pointer event with the fields the wiring reads; its time stamp follows the faked clock. */
function pointer(type: string, x = 100, y = 100): Event {
  const event = new Event(type, { bubbles: true });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    isPrimary: { value: true },
    pointerType: { value: 'touch' },
    button: { value: 0 },
    clientX: { value: x },
    clientY: { value: y },
    timeStamp: { value: performance.now() },
  });
  return event;
}

describe('gesture wiring: a still hand on a dog', () => {
  let canvas: HTMLCanvasElement;
  let intents: Intent[];
  let detach: () => void;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    canvas = document.createElement('canvas');
    canvas.setPointerCapture = () => {};
    document.body.appendChild(canvas);
    intents = [];
    detach = attachGestures(canvas, { pick: () => head }, (intent) => intents.push(intent));
  });

  afterEach(() => {
    detach();
    canvas.remove();
    vi.useRealTimers();
  });

  const pets = (): string[] => intents.map((i) => (i.kind === 'pet' ? `${i.phase}:${i.strokeSpeed}` : i.kind));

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
});
