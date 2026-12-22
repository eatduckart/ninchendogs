import { describe, expect, it } from 'vitest';
import type { ToyState } from '../sim/types';
import { createTossQueue, TOSS_STILL_WAIT_MS, TOSS_VIEW_WAIT_MS } from './tossQueue';

const ball = { toy: 'ball' } as const;
const rope = { toy: 'rope' } as const;
const macaron = { toy: 'macaron' } as const;

describe('the tosses on their way to the sim (gate G2 home.tossView)', () => {
  it('keeps the first request for each toy through dispatch, until a step or pickup', () => {
    const drag = { ...ball, aim: { x: 0.5, z: -0.3 } };
    const q = createTossQueue<typeof drag | typeof ball | typeof rope>('stay');
    q.ask(drag, 1);
    q.ask(rope, 2);
    q.ask(ball, 3);
    expect(q.first('ball')).toBe(drag);
    // An unavailable view can keep just the drag waiting. No later choice of that toy passes it.
    expect(q.due(4, true, {}, request => request !== drag)).toEqual([rope]);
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

  it.each(['widen', 'stay'] as const)('gives the picker and a different toy their usual view beside a held drag in %s', mode => {
    const drag = { ...ball, aim: { x: 0.5, z: -0.3 } };
    const q = createTossQueue<typeof drag | typeof ball | typeof rope>(mode);
    const toyView = mode === 'widen' ? 'widen' : 'still';
    const later = TOSS_VIEW_WAIT_MS + TOSS_STILL_WAIT_MS;
    const button = (request: typeof drag | typeof ball | typeof rope) => request !== drag;
    q.ask(drag, 0);
    expect(q.cameraAsk(1)).toBe(toyView);
    expect(q.due(2, true, {}, button)).toEqual([]);
    expect(q.cameraAsk(later)).toBe('still');
    q.choosing(true);
    expect(q.cameraAsk(later + 1)).toBe(mode === 'widen' ? 'widen' : 'follow');
    q.choosing(false);
    q.ask(rope, later + 2);
    expect(q.due(later + 3, false, {}, button)).toEqual([]);
    expect(q.cameraAsk(later + 4)).toBe(toyView);
    expect(q.due(later + 5, true, {}, button)).toEqual([rope]);
    q.stepped();
    expect(q.cameraAsk(later + 6)).toBe('still');
    expect(q.due(later + 7, false, {}, () => true)).toEqual([drag]);
    q.stepped();
    expect(q.due(later + 8, true)).toEqual([]);
  });

  it('keeps the first camera wait through its closing two seconds before giving the next toy its own view', () => {
    const drag = { ...ball, aim: { x: 0.5, z: -0.3 } };
    const q = createTossQueue<typeof drag | typeof rope>('widen');
    const end = TOSS_VIEW_WAIT_MS + TOSS_STILL_WAIT_MS;
    const button = (request: typeof drag | typeof rope) => request !== drag;
    q.ask(drag, 0);
    q.ask(rope, TOSS_VIEW_WAIT_MS);
    expect(q.cameraAsk(TOSS_VIEW_WAIT_MS)).toBe('still');
    expect(q.due(end - 1, false, {}, button)).toEqual([]);
    expect(q.cameraAsk(end - 1)).toBe('still');
    expect(q.due(end, false, {}, button)).toEqual([]);
    expect(q.cameraAsk(end)).toBe('widen');
    expect(q.due(end + 1, true, {}, button)).toEqual([rope]);
  });

  it('can give a new choice its view while two drags wait, then send both once in order', () => {
    const first = { ...ball, aim: { x: 0.5, z: -0.3 } };
    const next = { ...rope, aim: { x: -0.1, z: -0.2 } };
    const q = createTossQueue<typeof first | typeof next | typeof macaron>('widen');
    const later = TOSS_VIEW_WAIT_MS + TOSS_STILL_WAIT_MS + 1;
    q.ask(first, 0);
    q.ask(next, 1);
    expect(q.due(later, false, {}, () => false)).toEqual([]);
    expect(q.cameraAsk(later)).toBe('still');
    q.ask(macaron, later + 1);
    expect(q.cameraAsk(later + 1)).toBe('widen');
    expect(q.due(later + 2, true, {}, request => request === macaron)).toEqual([macaron]);
    q.stepped();
    expect(q.due(later + 3, false, {}, () => true)).toEqual([first, next]);
    q.stepped();
    expect(q.due(later + 4, true)).toEqual([]);
  });

  it('keeps a held toy ahead of its own later request without delaying a different toy', () => {
    const drag = { ...ball, aim: { x: 0.5, z: -0.3 } };
    const q = createTossQueue<typeof drag | typeof ball | typeof rope>('widen');
    const later = TOSS_VIEW_WAIT_MS + TOSS_STILL_WAIT_MS;
    q.ask(drag, 0);
    q.ask(ball, 1);
    q.cameraAsk(2);
    expect(q.due(3, true, {}, request => request !== drag)).toEqual([]);
    expect(q.cameraAsk(later, true)).toBe('widen');
    q.ask(rope, later + 1);
    expect(q.cameraAsk(later + 2)).toBe('widen');
    expect(q.due(later + 3, true, {}, request => request !== drag)).toEqual([rope]);
    q.stepped();
    expect(q.due(later + 4, false, {}, () => true)).toEqual([drag]);
    q.stepped();
    expect(q.due(later + 5, false, {}, () => true)).toEqual([ball]);
  });

  it('widen: asks for the wider view while the picker is open, and lets a toss go once the camera stands in it', () => {
    const q = createTossQueue('widen');
    expect(q.cameraAsk(0)).toBe('follow');
    q.choosing(true);
    expect(q.cameraAsk(10)).toBe('widen');
    q.ask(rope, 20);
    q.choosing(false);
    expect(q.due(20, false)).toEqual([]);
    expect(q.cameraAsk(30)).toBe('widen');
    expect(q.due(40, true)).toEqual([rope]);
    // Handed over and not yet stepped: the camera keeps that view.
    expect(q.cameraAsk(41)).toBe('widen');
    q.stepped();
    expect(q.cameraAsk(42)).toBe('follow');
  });

  it('widen: a camera standing still in the follow view does not serve; the wider view must have been asked', () => {
    const q = createTossQueue('widen');
    q.cameraAsk(0);
    q.ask(ball, 0);
    expect(q.due(0, true)).toEqual([]);
    expect(q.cameraAsk(1)).toBe('widen');
    expect(q.due(2, true)).toEqual([ball]);
  });

  it('widen: a wider view slow to come gives way to the camera resting where it is, and the toss goes once it does', () => {
    const q = createTossQueue('widen');
    q.ask(ball, 0);
    expect(q.cameraAsk(TOSS_VIEW_WAIT_MS - 1)).toBe('widen');
    expect(q.due(TOSS_VIEW_WAIT_MS - 1, false)).toEqual([]);
    expect(q.cameraAsk(TOSS_VIEW_WAIT_MS)).toBe('still');
    expect(q.due(TOSS_VIEW_WAIT_MS + 1, false)).toEqual([]);
    expect(q.due(TOSS_VIEW_WAIT_MS + 2, true)).toEqual([ball]);
    expect(q.cameraAsk(TOSS_VIEW_WAIT_MS + 3)).toBe('still');
  });

  it('never keeps a toss waiting past its longest', () => {
    const widen = createTossQueue('widen');
    widen.ask(ball, 0);
    expect(widen.due(TOSS_VIEW_WAIT_MS + TOSS_STILL_WAIT_MS - 1, false)).toEqual([]);
    expect(widen.due(TOSS_VIEW_WAIT_MS + TOSS_STILL_WAIT_MS, false)).toEqual([ball]);
    const stay = createTossQueue('stay');
    stay.ask(ball, 0);
    expect(stay.due(TOSS_STILL_WAIT_MS - 1, false)).toEqual([]);
    expect(stay.due(TOSS_STILL_WAIT_MS, false)).toEqual([ball]);
  });

  it('stay: never asks for the wider view; a toss waits only for the camera to rest where it is', () => {
    const q = createTossQueue('stay');
    q.choosing(true);
    expect(q.cameraAsk(0)).toBe('follow');
    q.ask(rope, 0);
    expect(q.cameraAsk(1)).toBe('still');
    expect(q.due(2, false)).toEqual([]);
    expect(q.due(3, true)).toEqual([rope]);
    q.stepped();
    expect(q.cameraAsk(4)).toBe('follow');
    // Already standing still as it follows: at once.
    q.ask(ball, 10);
    expect(q.due(10, true)).toEqual([ball]);
  });

  it('keeps each target in order while a toy flies or waits for a clear spot, with other toys free to go', () => {
    const q = createTossQueue<typeof ball | typeof rope>('stay');
    const first = { ...ball, to: { x: 1, z: 0 } };
    const second = { ...ball, to: { x: 2, z: 0 } };
    const third = { ...ball, to: { x: 3, z: 0 } };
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

  it('gives a new choice its own camera wait even while another waits for a clear spot', () => {
    const q = createTossQueue('stay');
    const asked = { to: { x: 1, z: 0 }, camera: null, tryAt: 3, until: 4 };
    q.ask(ball, 0);
    q.ask(rope, TOSS_STILL_WAIT_MS);
    const toys = { ball: { pos: asked.to, heldBy: null, inFlight: null, asked } };
    expect(q.due(TOSS_STILL_WAIT_MS, false, toys)).toEqual([]);
    expect(q.due(TOSS_STILL_WAIT_MS + 1, true, toys)).toEqual([rope]);
    expect(q.pending('ball')).toBe(true);
  });

  it('keeps the camera until the last sent toy is picked up between sim steps', () => {
    const q = createTossQueue('widen');
    q.ask(ball, 0);
    q.ask(rope, 1);
    q.cameraAsk(2);
    expect(q.due(3, true)).toEqual([ball, rope]);
    q.pickedUp('rope');
    expect(q.pending('rope')).toBe(false);
    expect(q.cameraAsk(4)).toBe('widen');
    q.pickedUp('ball');
    expect(q.pending('ball')).toBe(false);
    expect(q.cameraAsk(5)).toBe('follow');
  });

  it('lets a dog keep a toy picked up in the wait, even when set down before the next draw', () => {
    const q = createTossQueue('widen');
    q.ask(ball, 0);
    q.ask(rope, 1);
    q.ask(ball, 2);
    q.cameraAsk(3);
    q.pickedUp('ball');
    expect(q.pending('ball')).toBe(false);
    expect(q.due(4, true)).toEqual([rope]);
    q.stepped();
    expect(q.due(5, true)).toEqual([]);
  });

  it('sends different toys together, oldest first, and forgets them all on a new home', () => {
    const q = createTossQueue('widen');
    q.cameraAsk(0);
    q.ask(ball, 0);
    q.ask(rope, 5);
    q.cameraAsk(6);
    expect(q.due(7, true)).toEqual([ball, rope]);
    q.ask(macaron, 8);
    q.clear();
    expect(q.pending('macaron')).toBe(false);
    expect(q.pending('ball')).toBe(false);
    expect(q.due(9, true)).toEqual([]);
    expect(q.cameraAsk(9)).toBe('follow');
  });
});
