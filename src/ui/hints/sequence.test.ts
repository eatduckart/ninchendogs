import { describe, expect, test } from 'vitest';
import { createOnceStore, HINTS_KEY } from '../storage';
import { FakeClock, MemoryStorage } from '../test-fakes';
import { createHintSequence, HINT_FIRST_MS, HINT_GAP_MS, HINT_SHOWN_MS } from './sequence';

type Id = 'pet' | 'food' | 'call' | 'card';

function setup(storage: Pick<Storage, 'getItem' | 'setItem'> | null = new MemoryStorage(), sticky: readonly Id[] = ['card']) {
  const clock = new FakeClock();
  const shown: (Id | null)[] = [];
  const seq = createHintSequence<Id>(['pet', 'food', 'call', 'card'], {
    store: createOnceStore(storage),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    now: clock.read,
    sticky,
    onChange: (id) => shown.push(id),
  });
  const current = () => shown.at(-1) ?? null;
  return { clock, shown, seq, current, storage };
}

const throwing = {
  getItem(): string | null {
    throw new Error('SecurityError');
  },
  setItem(): void {
    throw new Error('SecurityError');
  },
};

describe('first-run hints', () => {
  test('one at a time: each shows, stays a while, then the next follows a pause', () => {
    const { clock, seq, current } = setup();
    seq.start();
    clock.advanceTo(HINT_FIRST_MS - 1);
    expect(current()).toBeNull();
    clock.advanceTo(HINT_FIRST_MS);
    expect(current()).toBe('pet');
    clock.advanceBy(HINT_SHOWN_MS);
    expect(current()).toBeNull();
    clock.advanceBy(HINT_GAP_MS);
    expect(current()).toBe('food');
  });

  test('doing what a hint teaches hides it at once', () => {
    const { clock, seq, current } = setup();
    seq.start();
    clock.advanceTo(HINT_FIRST_MS + 100);
    seq.done('pet');
    expect(current()).toBeNull();
    clock.advanceBy(HINT_GAP_MS);
    expect(current()).toBe('food');
  });

  test('doing it before its hint shows skips the hint for this session only', () => {
    const storage = new MemoryStorage();
    const first = setup(storage);
    first.seq.start();
    first.seq.done('food');
    first.clock.advanceTo(HINT_FIRST_MS);
    expect(first.current()).toBe('pet');
    first.clock.advanceBy(HINT_SHOWN_MS + HINT_GAP_MS);
    expect(first.current()).toBe('call');
    expect(storage.getItem(HINTS_KEY)).toBe(JSON.stringify(['pet', 'call']));

    const later = setup(storage);
    later.seq.start();
    later.clock.advanceTo(HINT_FIRST_MS);
    expect(later.current()).toBe('food');
  });

  test('each hint shows at most once per device', () => {
    const storage = new MemoryStorage();
    const first = setup(storage, []);
    first.seq.start();
    first.clock.advanceTo(60_000);
    expect(first.shown.filter(Boolean)).toEqual(['pet', 'food', 'call', 'card']);

    const again = setup(storage, []);
    again.seq.start();
    again.clock.advanceTo(60_000);
    expect(again.shown).toEqual([]);
    expect(again.clock.pending).toBe(0);
  });

  test('countdowns stop while paused and resume with what was left', () => {
    const { clock, seq, current } = setup();
    seq.start();
    clock.advanceTo(1000);
    seq.setPaused(true);
    expect(clock.pending).toBe(0);
    clock.advanceTo(10_000);
    expect(current()).toBeNull();
    seq.setPaused(false);
    clock.advanceTo(10_000 + HINT_FIRST_MS - 1001);
    expect(current()).toBeNull();
    clock.advanceBy(1);
    expect(current()).toBe('pet');
    seq.setPaused(true);
    clock.advanceBy(HINT_SHOWN_MS * 3);
    expect(current()).toBe('pet');
  });

  test('a card with its own button stays until it is dismissed', () => {
    const storage = new MemoryStorage();
    storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'food', 'call']));
    const { clock, seq, current } = setup(storage);
    seq.start();
    clock.advanceTo(HINT_FIRST_MS);
    expect(current()).toBe('card');
    clock.advanceBy(HINT_SHOWN_MS * 10);
    expect(current()).toBe('card');
    seq.done('card');
    expect(current()).toBeNull();
  });

  test('starting twice does not restart the first countdown', () => {
    const { clock, seq, current } = setup();
    seq.start();
    clock.advanceTo(2000);
    seq.start();
    clock.advanceTo(HINT_FIRST_MS);
    expect(current()).toBe('pet');
  });

  test('works without storage, and when storage throws', () => {
    for (const storage of [null, throwing]) {
      const { clock, seq, current } = setup(storage);
      seq.start();
      clock.advanceTo(HINT_FIRST_MS);
      expect(current()).toBe('pet');
    }
  });

  test('unreadable saved ids count as none seen', () => {
    const storage = new MemoryStorage();
    storage.setItem(HINTS_KEY, '{not json');
    const { clock, seq, current } = setup(storage);
    seq.start();
    clock.advanceTo(HINT_FIRST_MS);
    expect(current()).toBe('pet');
  });

  test('dispose cancels whatever is pending', () => {
    const { clock, seq, shown } = setup();
    seq.start();
    seq.dispose();
    expect(clock.pending).toBe(0);
    clock.advanceTo(60_000);
    expect(shown).toEqual([]);
  });
});
