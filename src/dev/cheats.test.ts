import { describe, expect, it } from 'vitest';
import { WANT_IDS } from '../game/ids';
import { WANT_CAP } from '../sim/types';
import { allWants, clampAttentive, clampWant, readSandbox, runCheat, withWant } from './cheats';

function sandboxHooks(options: { readonly startInSandbox?: boolean; readonly canEnter?: boolean } = {}) {
  const calls: string[] = [];
  let sandbox = options.startInSandbox ?? false;
  return {
    calls,
    hooks: {
      inSandbox: () => sandbox,
      enterSandbox: () => {
        calls.push('enter sandbox');
        if (options.canEnter ?? true) sandbox = true;
      },
    },
  };
}

describe('runCheat', () => {
  it('moves the session to the sandbox before the cheat runs', () => {
    const { hooks, calls } = sandboxHooks();
    expect(runCheat(hooks, () => calls.push('cheat'))).toBe(true);
    expect(calls).toEqual(['enter sandbox', 'cheat']);
  });

  it('does not enter again when the session is already in the sandbox', () => {
    const { hooks, calls } = sandboxHooks({ startInSandbox: true });
    expect(runCheat(hooks, () => calls.push('cheat'))).toBe(true);
    expect(calls).toEqual(['cheat']);
  });

  it('never runs the cheat when the sandbox could not be entered', () => {
    const { hooks, calls } = sandboxHooks({ canEnter: false });
    expect(runCheat(hooks, () => calls.push('cheat'))).toBe(false);
    expect(calls).toEqual(['enter sandbox']);
  });

  it('never runs the cheat when entering the sandbox throws', () => {
    const calls: string[] = [];
    const hooks = {
      inSandbox: () => false,
      enterSandbox: () => {
        throw new Error('the sandbox slot is busy');
      },
    };
    expect(() => runCheat(hooks, () => calls.push('cheat'))).toThrow('busy');
    expect(calls).toEqual([]);
  });

  it('reads a sandbox hook that cannot answer as not in use', () => {
    expect(readSandbox({ inSandbox: () => true })).toBe(true);
    expect(
      readSandbox({
        inSandbox: () => {
          throw new Error('not ready yet');
        },
      }),
    ).toBe(false);
  });
});

describe('gentle ranges', () => {
  it('keeps wants within 0..WANT_CAP', () => {
    expect(clampWant(5)).toBe(WANT_CAP);
    expect(clampWant(WANT_CAP)).toBe(WANT_CAP);
    expect(clampWant(0.3)).toBe(0.3);
    expect(clampWant(-1)).toBe(0);
    expect(clampWant(Number.NaN)).toBe(0);
    expect(clampWant(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('sets every want id at once, never above the cap', () => {
    const ready = allWants(1);
    expect(Object.keys(ready).sort()).toEqual([...WANT_IDS].sort());
    expect(Object.values(ready).every((v) => v === WANT_CAP)).toBe(true);
    expect(Object.values(allWants(0)).every((v) => v === 0)).toBe(true);
  });

  it('changes one want and leaves the others as they were', () => {
    const before = { ...allWants(0), drink: 0.2 };
    const after = withWant(before, 'snack', 9);
    expect(after).toEqual({ ...before, snack: WANT_CAP });
    expect(before.snack).toBe(0);
  });

  it('keeps attentive within 0..1', () => {
    expect(clampAttentive(2)).toBe(1);
    expect(clampAttentive(-0.5)).toBe(0);
    expect(clampAttentive(0.4)).toBe(0.4);
    expect(clampAttentive(Number.NaN)).toBe(0);
  });
});
