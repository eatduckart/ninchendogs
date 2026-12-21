import { describe, expect, test } from 'vitest';
import { createOnceStore, HINTS_KEY } from '../storage';
import { FakeClock, MemoryStorage } from '../test-fakes';
import { createSignInOffer, offerable, SIGN_IN_AFTER_CARE_MOMENTS, SIGN_IN_CALM_MS, SIGN_IN_CARD, type SignInOfferInput } from './signInOffer';

const ready: SignInOfferInput = { careMoments: SIGN_IN_AFTER_CARE_MOMENTS, status: 'signed-out', unavailable: null, calm: true };

function setup(storage = new MemoryStorage()) {
  const clock = new FakeClock();
  const changes: boolean[] = [];
  const offer = createSignInOffer({
    store: createOnceStore(storage),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    onChange: (showing) => changes.push(showing),
  });
  const showing = () => changes.at(-1) ?? false;
  return { clock, offer, changes, showing, storage };
}

describe('the sign-in card', () => {
  test('waits for the first care session: two care moments this visit', () => {
    const { clock, offer, showing } = setup();
    offer.update({ ...ready, careMoments: 0 });
    offer.update({ ...ready, careMoments: 1 });
    clock.advanceBy(SIGN_IN_CALM_MS * 10);
    expect(showing()).toBe(false);
    offer.update(ready);
    clock.advanceBy(SIGN_IN_CALM_MS - 1);
    expect(showing()).toBe(false);
    clock.advanceBy(1);
    expect(showing()).toBe(true);
  });

  test('needs a calm home for the whole wait, and starts the wait again after anything else shows', () => {
    const { clock, offer, showing } = setup();
    offer.update(ready);
    clock.advanceBy(SIGN_IN_CALM_MS - 100);
    offer.update({ ...ready, calm: false });
    clock.advanceBy(SIGN_IN_CALM_MS * 5);
    expect(showing()).toBe(false);
    expect(clock.pending).toBe(0);
    offer.update(ready);
    clock.advanceBy(SIGN_IN_CALM_MS - 1);
    expect(showing()).toBe(false);
    clock.advanceBy(1);
    expect(showing()).toBe(true);
  });

  test('repeated updates while waiting do not restart the wait', () => {
    const { clock, offer, showing } = setup();
    offer.update(ready);
    clock.advanceBy(2000);
    offer.update({ ...ready, careMoments: 5 });
    clock.advanceBy(SIGN_IN_CALM_MS - 2000);
    expect(showing()).toBe(true);
  });

  test('a second open tab remembers Later before or during its own quiet wait', () => {
    const storage = new MemoryStorage();
    const first = setup(storage);
    const waiting = setup(storage);
    const playing = setup(storage);
    waiting.offer.update(ready);
    waiting.clock.advanceBy(SIGN_IN_CALM_MS - 1);
    first.offer.update(ready);
    first.clock.advanceBy(SIGN_IN_CALM_MS);
    expect(first.showing()).toBe(true);
    first.offer.dismiss();
    waiting.clock.advanceBy(1);
    expect(waiting.changes).toEqual([]);
    playing.offer.update(ready);
    expect(playing.clock.pending).toBe(0);
    playing.clock.advanceBy(SIGN_IN_CALM_MS);
    expect(playing.changes).toEqual([]);
  });

  test('is recorded when it shows, so Later or a reload never brings it back', () => {
    const storage = new MemoryStorage();
    const first = setup(storage);
    first.offer.update(ready);
    first.clock.advanceBy(SIGN_IN_CALM_MS);
    expect(first.showing()).toBe(true);
    expect(JSON.parse(storage.getItem(HINTS_KEY) ?? '[]')).toContain(SIGN_IN_CARD);
    first.offer.dismiss();
    expect(first.showing()).toBe(false);
    first.offer.update({ ...ready, careMoments: 9 });
    first.clock.advanceBy(60_000);
    expect(first.showing()).toBe(false);

    const again = setup(storage);
    again.offer.update(ready);
    again.clock.advanceBy(60_000);
    expect(again.changes).toEqual([]);
    expect(again.clock.pending).toBe(0);
  });

  test('keeps the first-run hints already recorded on this device', () => {
    const storage = new MemoryStorage();
    storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'card']));
    const { clock, offer } = setup(storage);
    offer.update(ready);
    clock.advanceBy(SIGN_IN_CALM_MS);
    expect(JSON.parse(storage.getItem(HINTS_KEY) ?? '[]')).toEqual(['pet', 'card', SIGN_IN_CARD]);
  });

  test('is offered when signed out, or in a messaging app’s browser; never to a local copy, a restoring device or a signed-in player', () => {
    expect(offerable({ status: 'signed-out', unavailable: null })).toBe(true);
    expect(offerable({ status: 'unavailable', unavailable: 'in-app' })).toBe(true);
    expect(offerable({ status: 'unavailable', unavailable: 'local' })).toBe(false);
    expect(offerable({ status: 'unavailable', unavailable: 'guest-only' })).toBe(false);
    expect(offerable({ status: 'signed-in', unavailable: 'guest-only' })).toBe(false);
    expect(offerable({ status: 'preparing', unavailable: null })).toBe(false);
    expect(offerable({ status: 'signing-in', unavailable: null })).toBe(false);
    expect(offerable({ status: 'signed-in', unavailable: null })).toBe(false);
    for (const status of ['preparing', 'signed-in'] as const) {
      const { clock, offer, showing } = setup();
      offer.update({ ...ready, status });
      clock.advanceBy(60_000);
      expect(showing()).toBe(false);
    }
    const local = setup();
    local.offer.update({ ...ready, status: 'unavailable', unavailable: 'local' });
    local.clock.advanceBy(60_000);
    expect(local.showing()).toBe(false);
  });

  test('once up it stays while sign-in gets ready or runs, and closes when the player is signed in', () => {
    const { clock, offer, showing } = setup();
    offer.update(ready);
    clock.advanceBy(SIGN_IN_CALM_MS);
    offer.update({ ...ready, status: 'preparing', calm: false });
    offer.update({ ...ready, status: 'signing-in' });
    expect(showing()).toBe(true);
    offer.update({ ...ready, status: 'signed-in' });
    expect(showing()).toBe(false);
  });

  test('a disposed offer never shows', () => {
    const { clock, offer, changes } = setup();
    offer.update(ready);
    offer.dispose();
    clock.advanceBy(60_000);
    expect(changes).toEqual([]);
  });
});
