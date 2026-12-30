import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOOD_IDS } from '../game/ids';
import { createSaveSession, type SaveSession } from '../shell/saveSession';
import { FakeClock } from '../ui/test-fakes';
import { applyEvents } from './apply';
import { COUNTER_KEYS, DOG_POOL, randomSave, seeded } from './fixtures';
import { mergeSaves } from './merge';
import { canonicalJson, emptySave, parseSave } from './schema';
import { openMemoryStore } from './store';
import { UnwritableJoin, codeOf, createCloudSync, reconcileCloud, type CloudSaves, type CloudSlot, type CloudSyncDeps } from './sync';
import type { Save } from './types';

const feed = (dog = 'dog-a') => (s: Save): Save => applyEvents(s, [{ kind: 'care', dog, what: 'meal' }], 1_000);
const meals = (s: Save | null | undefined, dog = 'dog-a'): number => s?.dogs[dog]?.meals ?? 0;
const withPantry = (s: Save, count: number): Save => ({ ...s, pantry: { ...s.pantry, [FOOD_IDS[1]]: count } });

/**
 * One doc per slot, with firestore.rules' semantics: a create must be a save the game can read,
 * an update must raise rev, and removing a missing doc succeeds. `interfere` runs once between
 * the first decide and its commit, as another device writing meanwhile; the transaction then
 * runs decide again on the newer doc, as the SDK does.
 */
class FakeCloud implements CloudSaves {
  readonly docs = new Map<CloudSlot, unknown>();
  readonly writes: { readonly slot: CloudSlot; readonly save: Save }[] = [];
  readonly slotsAsked: CloudSlot[] = [];
  failures: unknown[] = [];
  interfere: ((slot: CloudSlot) => void) | null = null;
  /** When set, exchange waits for it before reading. */
  hold: Promise<void> | null = null;

  async exchange(slot: CloudSlot, decide: (raw: unknown) => Save | null): Promise<void> {
    this.slotsAsked.push(slot);
    if (this.hold) await this.hold;
    await Promise.resolve();
    const failure = this.failures.shift();
    if (failure) throw failure;
    for (let attempt = 0; attempt < 5; attempt++) {
      const stored = this.docs.get(slot);
      const next = decide(stored === undefined ? undefined : structuredClone(stored));
      if (this.interfere) {
        const interfere = this.interfere;
        this.interfere = null;
        interfere(slot);
        continue;
      }
      if (next) this.put(slot, next);
      return;
    }
    throw Object.assign(new Error('contention'), { code: 'aborted' });
  }

  /** A write as the rules allow it (another device's, too). */
  put(slot: CloudSlot, save: Save): void {
    const stored = this.docs.get(slot);
    if (!parseSave(save)) throw Object.assign(new Error('refused'), { code: 'permission-denied' });
    if (stored !== undefined && !(save.rev > (stored as Save).rev)) throw Object.assign(new Error('refused'), { code: 'permission-denied' });
    this.docs.set(slot, structuredClone(save));
    this.writes.push({ slot, save });
  }

  async removeSlots(slots: readonly CloudSlot[]): Promise<void> {
    for (const slot of slots) this.docs.delete(slot);
  }

  doc(slot: CloudSlot = 'main'): Save | undefined {
    return this.docs.get(slot) as Save | undefined;
  }
}

const offline = () => Object.assign(new Error('offline'), { code: 'unavailable' });

let clock: FakeClock;

function device(name: string, seed?: Save): SaveSession {
  const writer = { device: name, build: 'build-1', now: () => clock.now };
  return createSaveSession(openMemoryStore(seed ?? emptySave(name, 'build-1', 0), writer), writer);
}

function syncFor(session: SaveSession, cloud: FakeCloud, extra: Partial<CloudSyncDeps> = {}) {
  const onPulled = vi.fn();
  const sync = createCloudSync({
    slot: 'main',
    cloud,
    session,
    writer: { device: 'device-a', build: 'build-1', now: () => clock.now },
    onPulled,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    ...extra,
  });
  return { sync, onPulled };
}

/** Lets every promise the timers set going finish. */
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  clock = new FakeClock();
  clock.now = 1_000;
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('reconcileCloud', () => {
  const writer = { device: 'device-a', build: 'build-1' };

  it('writes the device save when there is no online copy', () => {
    const local = feed()(emptySave('device-a', 'build-1', 0));
    const decision = reconcileCloud(local, undefined, writer, 5_000);
    expect(decision.kind).toBe('joined');
    if (decision.kind !== 'joined') return;
    expect(decision.cloud).toBeNull();
    expect(decision.write?.rev).toBeGreaterThanOrEqual(1);
    expect(parseSave(decision.write)).not.toBeNull();
  });

  it('leaves a newer schema and an unreadable doc alone', () => {
    const local = emptySave('device-a', 'build-1', 0);
    expect(reconcileCloud(local, { ...local, schema: 3, rev: 4 }, writer, 5)).toEqual({ kind: 'newer' });
    expect(reconcileCloud(local, { ...local, pantry: { 'a-food-from-later': 1 } }, writer, 5)).toEqual({ kind: 'unreadable' });
    expect(reconcileCloud(local, 'not a save', writer, 5)).toEqual({ kind: 'unreadable' });
  });

  it('writes nothing when the online copy already holds everything', () => {
    const cloud = { ...feed()(emptySave('device-b', 'build-1', 0)), rev: 7 };
    const decision = reconcileCloud(emptySave('device-a', 'build-1', 0), cloud, writer, 5);
    expect(decision).toMatchObject({ kind: 'joined', write: null });
  });

  it('stamps every write strictly above the stored rev', () => {
    const cloud = { ...emptySave('device-b', 'build-1', 0), rev: 40 };
    const local = { ...feed()(emptySave('device-a', 'build-1', 0)), rev: 3 };
    const decision = reconcileCloud(local, cloud, writer, 5);
    expect(decision.kind === 'joined' && decision.write?.rev).toBe(41);
  });

  it('names its own code, and only ever reports codes', () => {
    expect(codeOf(new UnwritableJoin('x'))).toBe('join-outside-schema');
    expect(codeOf({ code: 'auth/network-request-failed' })).toBe('auth/network-request-failed');
    expect(codeOf(new Error('someone@example.com'))).toBe('unknown');
    expect(codeOf({ code: 'a message with spaces and an email someone@example.com' })).toBe('unknown');
  });
});

describe('cloud sync', () => {
  it('creates the online copy from the device the first time, and leaves the device as it is', async () => {
    const cloud = new FakeCloud();
    const session = device('device-a');
    session.real.update(feed());
    const before = session.real.current();
    const { sync, onPulled } = syncFor(session, cloud);
    await sync.run('sign-in');
    expect(cloud.writes).toHaveLength(1);
    expect(cloud.doc()?.rev).toBeGreaterThanOrEqual(1);
    expect(meals(cloud.doc())).toBe(1);
    expect(session.real.current()).toBe(before);
    expect(onPulled).not.toHaveBeenCalled();
    expect(sync.state.value).toBe('synced');
    expect(sync.last.value).toMatchObject({ result: 'pushed', reason: 'sign-in', code: null });
  });

  it('pulls the online progress onto an empty device, writes nothing, and redraws once', async () => {
    const cloud = new FakeCloud();
    cloud.put('main', { ...withPantry(feed()(feed()(emptySave('device-b', 'build-1', 0))), 3), rev: 5 });
    const session = device('device-a');
    const { sync, onPulled } = syncFor(session, cloud);
    await sync.run('sign-in');
    expect(cloud.writes).toHaveLength(1);
    expect(meals(session.real.current())).toBe(2);
    expect(session.real.current().pantry[FOOD_IDS[1]]).toBe(3);
    expect(onPulled).toHaveBeenCalledTimes(1);
    expect(sync.last.value).toMatchObject({ result: 'pulled', cloudRev: 5 });
  });

  it('joins progress from both sides everywhere, with a strictly higher online rev', async () => {
    const cloud = new FakeCloud();
    cloud.put('main', { ...withPantry(emptySave('device-b', 'build-1', 0), 2), rev: 9 });
    const session = device('device-a');
    session.real.update(feed());
    const { sync, onPulled } = syncFor(session, cloud);
    await sync.run('sign-in');
    const online = cloud.doc();
    expect(online?.rev).toBeGreaterThan(9);
    expect(meals(online)).toBe(1);
    expect(online?.pantry[FOOD_IDS[1]]).toBe(2);
    expect(session.real.current().pantry[FOOD_IDS[1]]).toBe(2);
    expect(onPulled).toHaveBeenCalledTimes(1);
    expect(sync.last.value?.result).toBe('pushed-and-pulled');
  });

  it('writes once and then stays in step: no rev ping-pong while nothing changes', async () => {
    const cloud = new FakeCloud();
    const session = device('device-a');
    session.real.update(feed());
    const { sync } = syncFor(session, cloud);
    await sync.run('sign-in');
    const deviceRev = session.real.current().rev;
    await sync.run('visible');
    await sync.run('dev');
    expect(cloud.writes).toHaveLength(1);
    expect(session.real.current().rev).toBe(deviceRev);
    expect(sync.last.value?.result).toBe('in-step');
  });

  it('brings two devices taking turns to the same progress with a bounded number of writes', async () => {
    const cloud = new FakeCloud();
    const a = device('device-a');
    const b = device('device-b');
    const syncA = syncFor(a, cloud).sync;
    const syncB = syncFor(b, cloud).sync;
    a.real.update(feed('dog-a'));
    b.real.update(feed('dog-b'));
    for (let round = 0; round < 4; round++) {
      await syncA.run('changed');
      await syncB.run('changed');
    }
    expect(cloud.writes.length).toBeLessThanOrEqual(2);
    for (const save of [a.real.current(), b.real.current(), cloud.doc()]) {
      expect(meals(save, 'dog-a')).toBe(1);
      expect(meals(save, 'dog-b')).toBe(1);
    }
  });

  it.each([
    { schema: 3, aNewField: [1, 2] },
    { schema: 2, earned: 1, owned: {}, placement: { chosenAt: 2, placed: [], floor: 1 } },
    { schema: 2, earned: 4, owned: { 'later-piece': { count: 1, paid: 2 } },
      placement: { chosenAt: 2, placed: [{ piece: 'later-piece', copy: 1, turns: 0, cell: { x: 1, z: 2 } }] } },
  ])('leaves an online copy from a newer build exactly as it is, and the device too (case %#)', async (fields) => {
    const cloud = new FakeCloud();
    const future = { ...emptySave('device-b', 'build-9', 0), rev: 12, ...fields };
    cloud.docs.set('main', structuredClone(future));
    const session = device('device-a');
    session.real.update(feed());
    const before = session.real.current();
    const keepAside = vi.spyOn(session.real, 'keepAside');
    const { sync, onPulled } = syncFor(session, cloud);
    await sync.run('sign-in');
    expect(JSON.stringify(cloud.docs.get('main'))).toBe(JSON.stringify(future));
    expect(cloud.writes).toHaveLength(0);
    expect(session.real.current()).toBe(before);
    expect(sync.state.value).toBe('held');
    expect(sync.last.value).toMatchObject({ result: 'held-newer', cloudRev: 12 });
    expect(keepAside).not.toHaveBeenCalled();
    expect(onPulled).not.toHaveBeenCalled();
    expect(clock.pending).toBe(0);
  });

  it('sets an unreadable online copy aside on the device once and never overwrites it', async () => {
    const cloud = new FakeCloud();
    const odd = { ...emptySave('device-b', 'build-9', 0), rev: 3, pantry: { 'a-food-from-later': 2 } };
    cloud.docs.set('main', structuredClone(odd));
    const session = device('device-a');
    session.real.update(feed());
    const keepAside = vi.spyOn(session.real, 'keepAside').mockResolvedValue(true);
    const { sync } = syncFor(session, cloud);
    await sync.run('sign-in');
    session.real.update(feed());
    await sync.run('changed');
    expect(cloud.docs.get('main')).toEqual(odd);
    expect(cloud.writes).toHaveLength(0);
    expect(sync.state.value).toBe('held');
    expect(sync.last.value?.result).toBe('held-unreadable');
    expect(keepAside).toHaveBeenCalledTimes(1);
    expect(keepAside).toHaveBeenCalledWith('cloud-unreadable', odd);
    expect(meals(session.real.current())).toBe(2);
  });

  it("keeps the other device's progress when it writes during the transaction", async () => {
    const cloud = new FakeCloud();
    cloud.put('main', { ...emptySave('device-b', 'build-1', 0), rev: 1 });
    const session = device('device-a');
    session.real.update(feed());
    cloud.interfere = (slot) => cloud.put(slot, { ...withPantry(emptySave('device-b', 'build-1', 0), 4), rev: 2 });
    const { sync } = syncFor(session, cloud);
    await sync.run('changed');
    const online = cloud.doc();
    expect(online?.rev).toBe(3);
    expect(meals(online)).toBe(1);
    expect(online?.pantry[FOOD_IDS[1]]).toBe(4);
    expect(session.real.current().pantry[FOOD_IDS[1]]).toBe(4);
  });

  it('waits quietly while offline, retrying after 10, 20 and then 40 seconds', async () => {
    const cloud = new FakeCloud();
    cloud.failures = [offline(), offline(), offline()];
    const session = device('device-a');
    session.real.update(feed());
    const { sync } = syncFor(session, cloud);
    await sync.run('sign-in');
    expect(sync.state.value).toBe('waiting');
    expect(sync.last.value).toMatchObject({ result: 'not-reached', code: 'unavailable', reason: 'sign-in' });
    expect(cloud.slotsAsked).toHaveLength(1);

    clock.advanceBy(9_999);
    expect(cloud.slotsAsked).toHaveLength(1);
    clock.advanceBy(1);
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(2);
    expect(sync.last.value?.reason).toBe('retry');

    clock.advanceBy(19_999);
    expect(cloud.slotsAsked).toHaveLength(2);
    clock.advanceBy(1);
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(3);

    clock.advanceBy(39_999);
    expect(cloud.slotsAsked).toHaveLength(3);
    clock.advanceBy(1);
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(4);
    expect(sync.state.value).toBe('synced');
    expect(meals(cloud.doc())).toBe(1);
    expect(clock.pending).toBe(0);
  });

  it('caps the wait between retries at five minutes', async () => {
    const cloud = new FakeCloud();
    cloud.failures = Array.from({ length: 8 }, offline);
    const { sync } = syncFor(device('device-a'), cloud);
    await sync.run('sign-in');
    for (let i = 0; i < 6; i++) {
      clock.advanceBy(300_000);
      await flushPromises();
    }
    const asked = cloud.slotsAsked.length;
    clock.advanceBy(299_999);
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(asked);
    clock.advanceBy(1);
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(asked + 1);
  });

  it('runs on a change only when progress changed or the last attempt was not reached', async () => {
    const cloud = new FakeCloud();
    const session = device('device-a');
    const { sync } = syncFor(session, cloud);
    sync.runIfChanged('changed');
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(1);
    sync.runIfChanged('hidden');
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(1);
    session.real.update(feed());
    sync.runIfChanged('hidden');
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(2);

    cloud.failures = [offline()];
    session.real.update(feed());
    sync.runIfChanged('changed');
    await flushPromises();
    expect(sync.state.value).toBe('waiting');
    sync.runIfChanged('online');
    await flushPromises();
    expect(sync.state.value).toBe('synced');
    expect(meals(cloud.doc())).toBe(2);
  });

  it('checks for changes every 20 seconds while resumed, and not while paused', async () => {
    const cloud = new FakeCloud();
    const session = device('device-a');
    const { sync } = syncFor(session, cloud);
    await sync.run('sign-in');
    sync.resumeChecks();
    session.real.update(feed());
    clock.advanceBy(19_999);
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(1);
    clock.advanceBy(1);
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(2);
    sync.pauseChecks();
    session.real.update(feed());
    clock.advanceBy(60_000);
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(2);
    expect(clock.pending).toBe(0);
  });

  it('runs a sync asked for meanwhile once more, right after the one in flight', async () => {
    const cloud = new FakeCloud();
    let release = (): void => undefined;
    cloud.hold = new Promise((resolve) => {
      release = resolve;
    });
    const session = device('device-a');
    const { sync } = syncFor(session, cloud);
    const first = sync.run('sign-in');
    const second = sync.run('dev');
    const third = sync.run('dev');
    session.real.update(feed());
    cloud.hold = null;
    release();
    await Promise.all([first, second, third]);
    expect(cloud.slotsAsked).toHaveLength(2);
    expect(meals(cloud.doc())).toBe(1);
  });

  it('stops after the sync in flight and never runs again', async () => {
    const cloud = new FakeCloud();
    let release = (): void => undefined;
    cloud.hold = new Promise((resolve) => {
      release = resolve;
    });
    const session = device('device-a');
    session.real.update(feed());
    const { sync } = syncFor(session, cloud);
    void sync.run('sign-in');
    void sync.run('dev');
    let stopped = false;
    const stopping = sync.stop().then(() => {
      stopped = true;
    });
    await flushPromises();
    expect(stopped).toBe(false);
    cloud.hold = null;
    release();
    await stopping;
    expect(cloud.slotsAsked).toHaveLength(1);
    expect(cloud.writes).toHaveLength(1);
    await sync.run('dev');
    sync.runIfChanged('changed');
    sync.resumeChecks();
    clock.advanceBy(600_000);
    await flushPromises();
    expect(cloud.slotsAsked).toHaveLength(1);
  });

  it('schedules no retry once stopped, even when the last attempt was not reached', async () => {
    const cloud = new FakeCloud();
    cloud.failures = [offline()];
    const { sync } = syncFor(device('device-a'), cloud);
    const running = sync.run('sign-in');
    await sync.stop();
    await running;
    expect(clock.pending).toBe(0);
  });

  it('uploads the real save only, never the sandbox, and pulls into both', async () => {
    const cloud = new FakeCloud();
    cloud.put('main', { ...withPantry(emptySave('device-b', 'build-1', 0), 5), rev: 2 });
    const session = device('device-a');
    session.real.update(feed());
    session.enterSandbox();
    for (let i = 0; i < 6; i++) session.active().update(feed('dog-c'));
    const { sync } = syncFor(session, cloud);
    await sync.run('sign-in');
    expect(meals(cloud.doc(), 'dog-c')).toBe(0);
    expect(meals(cloud.doc())).toBe(1);
    expect(session.real.current().pantry[FOOD_IDS[1]]).toBe(5);
    expect(session.active().current().pantry[FOOD_IDS[1]]).toBe(5);
    expect(meals(session.active().current(), 'dog-c')).toBe(6);
  });

  it('uses the slot it was given, so a preview syncs to the preview slot', async () => {
    const cloud = new FakeCloud();
    const session = device('device-a');
    session.real.update(feed());
    const { sync } = syncFor(session, cloud, { slot: 'preview' });
    await sync.run('sign-in');
    expect(cloud.slotsAsked).toEqual(['preview']);
    expect(cloud.docs.has('main')).toBe(false);
    expect(meals(cloud.doc('preview'))).toBe(1);
  });

  for (const moment of ['before', 'after'] as const) {
    it(`sets a late sync aside if the session ends ${moment} its transaction decision`, async () => {
      const cloud = new FakeCloud();
      const session = device('device-a');
      session.real.update(feed());
      const remote = feed('dog-b')(emptySave('device-b', 'build-1', 0));
      let current = true;
      let proposed: Save | null = null;
      vi.spyOn(cloud, 'exchange').mockImplementation(async (_slot, decide) => {
        if (moment === 'before') current = false;
        proposed = decide(remote);
        current = false;
      });
      const { sync, onPulled } = syncFor(session, cloud, { isCurrent: () => current });
      await sync.run('sign-in');
      if (moment === 'before') expect(proposed).toBeNull();
      else expect(proposed).not.toBeNull();
      expect(meals(session.real.current(), 'dog-b')).toBe(0);
      expect(onPulled).not.toHaveBeenCalled();
      expect(sync.last.peek()).toBeNull();
      await sync.run('visible');
      expect(cloud.exchange).toHaveBeenCalledOnce();
      await sync.stop();
    });
  }

  it('does not reread on periodic local changes while held, while preserving explicit retry', async () => {
    for (const [label, heldDoc] of [
      ['newer schema', { ...emptySave('device-b', 'build-9', 0), schema: 3, rev: 12 }],
      ['unreadable copy', { ...emptySave('device-b', 'build-9', 0), rev: 3, pantry: { 'a-food-from-later': 2 } }],
    ] as const) {
      const cloud = new FakeCloud();
      cloud.docs.set('main', structuredClone(heldDoc));
      const session = device('device-a');
      vi.spyOn(session.real, 'keepAside').mockResolvedValue(true);
      const { sync } = syncFor(session, cloud);
      await sync.run('sign-in');
      expect(sync.state.value, label).toBe('held');
      sync.resumeChecks();

      session.real.update(feed());
      sync.runIfChanged('hidden');
      clock.advanceBy(60_000);
      await flushPromises();
      expect(cloud.slotsAsked, label).toHaveLength(1);
      expect(cloud.writes, label).toHaveLength(0);

      // Explicit retry still checks the online copy and recovers once readable.
      await sync.run('dev');
      expect(cloud.slotsAsked, label).toHaveLength(2);
      cloud.docs.delete('main');
      await sync.run('dev');
      expect(sync.state.value, label).toBe('synced');
      expect(meals(cloud.doc()), label).toBe(1);
      await sync.stop();
    }
  });

  it('keeps all progress: after a sync both sides hold at least what each side had', async () => {
    const r = seeded(20261217);
    for (let n = 0; n < 150; n++) {
      const cloudSave = { ...randomSave(r), device: 'device-b' };
      const local = randomSave(r);
      const cloud = new FakeCloud();
      cloud.docs.set('main', structuredClone(cloudSave));
      const session = device('device-a', local);
      const { sync } = syncFor(session, cloud);
      await sync.run('sign-in');
      const online = cloud.doc() as Save;
      const here = session.real.current();
      expect(parseSave(online)).not.toBeNull();
      for (const save of [online, here]) {
        for (const dog of DOG_POOL) {
          for (const key of COUNTER_KEYS) {
            const most = Math.max(cloudSave.dogs[dog]?.[key] ?? 0, local.dogs[dog]?.[key] ?? 0);
            expect(Object.hasOwn(save.dogs, dog) ? save.dogs[dog][key] : 0).toBeGreaterThanOrEqual(most);
          }
        }
        expect(new Set(save.seen)).toEqual(new Set([...cloudSave.seen, ...local.seen]));
      }
      expect(canonicalJson({ ...online, rev: 0, updatedAt: 0, device: '', build: '' }))
        .toBe(canonicalJson({ ...mergeSaves(local, cloudSave), rev: 0, updatedAt: 0, device: '', build: '' }));
    }
  });
});
