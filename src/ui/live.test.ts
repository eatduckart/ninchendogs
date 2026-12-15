import { expect, test } from 'vitest';
import { createLiveAnnouncer } from './live';

test('lines announced in the same tick are read together, and a later line replaces them', () => {
  const el = { textContent: '' };
  const scheduled: (() => void)[] = [];
  const announce = createLiveAnnouncer(el, (run) => {
    scheduled.push(run);
  });
  announce('Nova comes over to say hello.');
  announce('Juniper has a drink of fresh water.');
  expect(scheduled).toHaveLength(1);
  scheduled.shift()?.();
  expect(el.textContent).toBe('Nova comes over to say hello. Juniper has a drink of fresh water.');
  announce('Nova tucks into the salmon.');
  scheduled.shift()?.();
  expect(el.textContent).toBe('Nova tucks into the salmon.');
});

test('empty lines are ignored', () => {
  const el = { textContent: 'before' };
  const scheduled: (() => void)[] = [];
  const announce = createLiveAnnouncer(el, (run) => {
    scheduled.push(run);
  });
  announce('');
  expect(scheduled).toHaveLength(0);
  expect(el.textContent).toBe('before');
});
