import { describe, expect, it } from 'vitest';
import { createTossQueue, TOSS_STILL_WAIT_MS, TOSS_VIEW_WAIT_MS } from './tossQueue';

describe('the tosses on their way to the sim (gate G2 home.tossView)', () => {
  it('widen: asks for the wider view while the picker is open, and lets a toss go once the camera stands in it', () => {
    const q = createTossQueue<string>('widen');
    expect(q.cameraAsk(0)).toBe('follow');
    q.choosing(true);
    expect(q.cameraAsk(10)).toBe('widen');
    q.ask('rope', 20);
    q.choosing(false);
    expect(q.due(20, false)).toEqual([]);
    expect(q.cameraAsk(30)).toBe('widen');
    expect(q.due(40, true)).toEqual(['rope']);
    // Handed over and not yet stepped: the camera keeps that view.
    expect(q.cameraAsk(41)).toBe('widen');
    q.stepped();
    expect(q.cameraAsk(42)).toBe('follow');
  });

  it('widen: a camera standing still in the follow view does not serve; the wider view must have been asked', () => {
    const q = createTossQueue<string>('widen');
    q.cameraAsk(0);
    q.ask('ball', 0);
    expect(q.due(0, true)).toEqual([]);
    expect(q.cameraAsk(1)).toBe('widen');
    expect(q.due(2, true)).toEqual(['ball']);
  });

  it('widen: a wider view slow to come gives way to the camera resting where it is, and the toss goes once it does', () => {
    const q = createTossQueue<string>('widen');
    q.ask('ball', 0);
    expect(q.cameraAsk(TOSS_VIEW_WAIT_MS - 1)).toBe('widen');
    expect(q.due(TOSS_VIEW_WAIT_MS - 1, false)).toEqual([]);
    expect(q.cameraAsk(TOSS_VIEW_WAIT_MS)).toBe('still');
    expect(q.due(TOSS_VIEW_WAIT_MS + 1, false)).toEqual([]);
    expect(q.due(TOSS_VIEW_WAIT_MS + 2, true)).toEqual(['ball']);
    expect(q.cameraAsk(TOSS_VIEW_WAIT_MS + 3)).toBe('still');
  });

  it('never keeps a toss waiting past its longest', () => {
    const widen = createTossQueue<string>('widen');
    widen.ask('ball', 0);
    expect(widen.due(TOSS_VIEW_WAIT_MS + TOSS_STILL_WAIT_MS - 1, false)).toEqual([]);
    expect(widen.due(TOSS_VIEW_WAIT_MS + TOSS_STILL_WAIT_MS, false)).toEqual(['ball']);
    const stay = createTossQueue<string>('stay');
    stay.ask('ball', 0);
    expect(stay.due(TOSS_STILL_WAIT_MS - 1, false)).toEqual([]);
    expect(stay.due(TOSS_STILL_WAIT_MS, false)).toEqual(['ball']);
  });

  it('stay: never asks for the wider view; a toss waits only for the camera to rest where it is', () => {
    const q = createTossQueue<string>('stay');
    q.choosing(true);
    expect(q.cameraAsk(0)).toBe('follow');
    q.ask('rope', 0);
    expect(q.cameraAsk(1)).toBe('still');
    expect(q.due(2, false)).toEqual([]);
    expect(q.due(3, true)).toEqual(['rope']);
    q.stepped();
    expect(q.cameraAsk(4)).toBe('follow');
    // Already standing still as it follows: at once.
    q.ask('ball', 10);
    expect(q.due(10, true)).toEqual(['ball']);
  });

  it('sends every waiting toss together, oldest first, and forgets them all on a new home', () => {
    const q = createTossQueue<string>('widen');
    q.cameraAsk(0);
    q.ask('ball', 0);
    q.ask('rope', 5);
    q.cameraAsk(6);
    expect(q.due(7, true)).toEqual(['ball', 'rope']);
    q.ask('macaron', 8);
    q.clear();
    expect(q.due(9, true)).toEqual([]);
    expect(q.cameraAsk(9)).toBe('follow');
  });
});
