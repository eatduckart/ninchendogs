import { describe, expect, it } from 'vitest';
import type { ToyState } from '../sim/types';
import { createTossQueue, TOSS_STILL_WAIT_MS } from './tossQueue';

const ball = { toy: 'ball' } as const;
const rope = { toy: 'rope' } as const;
const macaron = { toy: 'macaron' } as const;
const drag = { ...ball, aim: { x: 0.5, z: -0.3 } };
type Toss = typeof drag | typeof ball | typeof rope | typeof macaron;
const usable = () => true;
const unusable = () => false;

describe('the tosses on their way to the sim (gate G2 home.tossView)', () => {
  it('keeps the follow view until a toss is asked for, then asks the camera only to rest', () => {
    const q = createTossQueue<Toss>();
    expect(q.cameraAsk()).toBe('follow');
    q.ask(rope, 0);
    expect(q.cameraAsk()).toBe('still');
    // However long it waits, nothing asks for a wider view.
    expect(q.due(1900, false)).toEqual([]);
    expect(q.cameraAsk()).toBe('still');
    expect(q.due(1901, true)).toEqual([rope]);
    // Handed over and not yet stepped: the camera keeps the view the toss is judged in.
    expect(q.cameraAsk()).toBe('still');
    q.stepped();
    expect(q.cameraAsk()).toBe('follow');
  });

  it.each([true, false])('lets a released drag go at once, the camera at rest or not (%s)', (resting) => {
    const q = createTossQueue<Toss>();
    q.ask(drag, 100);
    expect(q.due(100, resting, {}, usable)).toEqual([drag]);
    q.stepped();
    expect(q.due(101, true, {}, usable)).toEqual([]);
  });

  it('keeps a drag for the first usable view, however long that takes, and lets other toys go', () => {
    const q = createTossQueue<Toss>();
    q.ask(drag, 0);
    expect(q.due(0, true, {}, unusable)).toEqual([]);
    q.ask(rope, 1);
    expect(q.due(2, true, {}, unusable)).toEqual([rope]);
    q.stepped();
    expect(q.due(60_000, true, {}, unusable)).toEqual([]);
    expect(q.cameraAsk()).toBe('still');
    expect(q.due(60_001, false, {}, usable)).toEqual([drag]);
    q.stepped();
    expect(q.cameraAsk()).toBe('follow');
  });

  it('sends a button toss at once when the camera rests, and past its longest wait even when it does not', () => {
    const q = createTossQueue<Toss>();
    q.ask(ball, 10);
    expect(q.due(10, true)).toEqual([ball]);
    q.stepped();
    q.ask(rope, 20);
    expect(q.due(20 + TOSS_STILL_WAIT_MS - 1, false)).toEqual([]);
    expect(q.due(20 + TOSS_STILL_WAIT_MS, false)).toEqual([rope]);
  });

  it('keeps the first request for each toy through dispatch, until a step or pickup', () => {
    const q = createTossQueue<Toss>();
    q.ask(drag, 1);
    q.ask(rope, 2);
    q.ask(ball, 3);
    expect(q.first('ball')).toBe(drag);
    // An unavailable view can keep just the drag waiting. No later choice of that toy passes it.
    expect(q.due(4, true, {}, unusable)).toEqual([rope]);
    expect(q.due(5, true)).toEqual([drag]);
    expect(q.first('ball')).toBe(drag);
    expect(q.first('rope')).toBe(rope);
    q.pickedUp('rope');
    expect(q.first('rope')).toBeUndefined();
    q.stepped();
    expect(q.first('ball')).toBe(ball);
    q.clear();
    expect(q.first('ball')).toBeUndefined();
  });

  it('sends two drags kept through a fold once each, in order', () => {
    const next = { ...rope, aim: { x: -0.1, z: -0.2 } };
    const q = createTossQueue<Toss>();
    q.ask(drag, 0);
    q.ask(next, 1);
    expect(q.due(2, false, {}, unusable)).toEqual([]);
    q.ask(macaron, 3);
    expect(q.due(4, true, {}, unusable)).toEqual([macaron]);
    q.stepped();
    expect(q.due(5, false, {}, usable)).toEqual([drag, next]);
    q.stepped();
    expect(q.due(6, true)).toEqual([]);
  });

  it('keeps each target in order while a toy flies or waits for a clear spot, with other toys free to go', () => {
    const first = { ...ball, to: { x: 1, z: 0 } };
    const second = { ...ball, to: { x: 2, z: 0 } };
    const third = { ...ball, to: { x: 3, z: 0 } };
    const q = createTossQueue<typeof first | typeof rope>();
    q.ask(first, 0);
    q.ask(second, 1);
    q.ask(rope, 2);
    expect(q.due(3, true)).toEqual([first, rope]);
    expect(q.pending('rope')).toBe(true);
    // A new selection before the next sim step must not send another toss of the same toy.
    q.ask(third, 4);
    expect(q.due(4, true)).toEqual([]);
    q.stepped();
    expect(q.pending('rope')).toBe(false);
    expect(q.pending('ball')).toBe(true);
    const still: ToyState = { pos: first.to, heldBy: null, inFlight: null };
    const inFlight = { from: first.to, to: first.to, startedAt: 0, duration: 1, height: 0.1, arc: 0.1 };
    const asked = { to: first.to, camera: null, tryAt: 3, until: 4 };
    expect(q.due(10, true, { ball: { ...still, inFlight } })).toEqual([]);
    expect(q.due(2500, false, { ball: { ...still, asked } })).toEqual([]);
    expect(q.due(2510, true, { ball: still })).toEqual([second]);
    q.stepped();
    expect(q.due(2520, true, { ball: still })).toEqual([third]);
    q.stepped();
    expect(q.pending('ball')).toBe(false);
  });

  it('keeps a drag in hand while its toy is still being nosed aside, then sends it at rest', () => {
    const q = createTossQueue<Toss>();
    const at = { x: 0, z: 0 };
    const moving: ToyState = { pos: at, heldBy: null, inFlight: { from: at, to: at, startedAt: 0, duration: 0.4, height: 0, arc: 0, motion: 'roll' } };
    q.ask(drag, 0);
    expect(q.due(0, true, { ball: moving }, usable)).toEqual([]);
    expect(q.due(400, false, { ball: { ...moving, inFlight: null } }, usable)).toEqual([drag]);
  });

  it('gives a new choice its own camera wait even while another waits for a clear spot', () => {
    const q = createTossQueue<Toss>();
    const asked = { to: { x: 1, z: 0 }, camera: null, tryAt: 3, until: 4 };
    q.ask(ball, 0);
    q.ask(rope, TOSS_STILL_WAIT_MS);
    const toys = { ball: { pos: asked.to, heldBy: null, inFlight: null, asked } };
    expect(q.due(TOSS_STILL_WAIT_MS, false, toys)).toEqual([]);
    expect(q.due(TOSS_STILL_WAIT_MS + 1, true, toys)).toEqual([rope]);
    expect(q.pending('ball')).toBe(true);
  });

  it('keeps the camera until the last sent toy is picked up between sim steps', () => {
    const q = createTossQueue<Toss>();
    q.ask(ball, 0);
    q.ask(rope, 1);
    expect(q.due(3, true)).toEqual([ball, rope]);
    q.pickedUp('rope');
    expect(q.pending('rope')).toBe(false);
    expect(q.cameraAsk()).toBe('still');
    q.pickedUp('ball');
    expect(q.pending('ball')).toBe(false);
    expect(q.cameraAsk()).toBe('follow');
  });

  it('lets a dog keep a toy picked up in the wait, even when set down before the next draw', () => {
    const q = createTossQueue<Toss>();
    q.ask(ball, 0);
    q.ask(rope, 1);
    q.ask(ball, 2);
    q.pickedUp('ball');
    expect(q.pending('ball')).toBe(false);
    expect(q.due(4, true)).toEqual([rope]);
    q.stepped();
    expect(q.due(5, true)).toEqual([]);
  });

  it('sends different toys together, oldest first, and forgets them all on a new home', () => {
    const q = createTossQueue<Toss>();
    q.ask(ball, 0);
    q.ask(rope, 5);
    expect(q.due(7, true)).toEqual([ball, rope]);
    q.ask(macaron, 8);
    q.clear();
    expect(q.pending('macaron')).toBe(false);
    expect(q.pending('ball')).toBe(false);
    expect(q.due(9, true)).toEqual([]);
    expect(q.cameraAsk()).toBe('follow');
  });
});
