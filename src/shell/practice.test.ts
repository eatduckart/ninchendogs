import { expect, it } from 'vitest';
import { applyEvents } from '../save/apply';
import { mergeSaves } from '../save/merge';
import { emptySave } from '../save/schema';
import { fakePack } from '../sim/testing';
import { withPractice } from './practice';

it('takes the larger play count on a join and keeps practice out of saves and the room options', () => {
  const pack = fakePack('a');
  const played = (count: number) => applyEvents(emptySave('device', 'build', 0),
    Array(count).fill({ kind: 'care', dog: pack.id, what: 'play' }), 100);
  const little = played(3), more = played(50);
  const features = { 'play.fetchPractice': 'practice' } as const;
  const today = { 'play.fetchPractice': 'today' } as const;
  expect(withPractice(today, [pack], () => { throw Error('Practice is off'); })).toBe(today);
  expect(withPractice(features, [pack], () => undefined)).toBe(features);
  expect(withPractice(features, [pack], () => played(0))).toBe(features);
  for (const joined of [mergeSaves(little, more), mergeSaves(more, little)]) {
    expect(joined.dogs.a.plays).toBe(50);
    const session = withPractice(features, [pack], () => joined);
    expect(session.practice?.a).toBeCloseTo(1 - Math.exp(-2), 12);
    expect(session.practice?.a).toBeGreaterThan(withPractice(features, [pack], () => little).practice?.a ?? 0);
    expect(joined.dogs.a).not.toHaveProperty('practice');
    expect(features).not.toHaveProperty('practice');
  }
});
