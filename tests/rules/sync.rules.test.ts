/**
 * Cloud sync end to end against the Firestore emulator and firestore.rules: the game's own
 * Firestore lite transaction (src/account/firebase.ts firestoreSaves) driven by its own sync
 * (src/save/sync.ts), signed in with emulator tokens. Run with `npm run test:rules`.
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { doc as fullDoc, getDoc as fullGetDoc, setDoc as fullSetDoc } from 'firebase/firestore';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore/lite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { firestoreSaves } from '../../src/account/firebase';
import { FOOD_IDS } from '../../src/game/ids';
import { ITEM_IDS, MAX_OWNED } from '../../src/game/items';
import { applyEvents } from '../../src/save/apply';
import { emptySave, MAX_ITEM_IDS } from '../../src/save/schema';
import { openMemoryStore } from '../../src/save/store';
import { createCloudSync, type CloudSaves, type CloudSlot } from '../../src/save/sync';
import type { Save } from '../../src/save/types';
import { spendable, WELCOME, withWallet } from '../../src/save/wallet';
import { createSaveSession, type SaveSession } from '../../src/shell/saveSession';

const PROJECT_ID = 'demo-ninchendogs';
const OWNER = 'player-one';
const OTHER = 'player-two';

let env: RulesTestEnvironment;
const apps: FirebaseApp[] = [];
let host = '127.0.0.1';
let port = 8085;

beforeAll(async () => {
  const address = process.env.FIRESTORE_EMULATOR_HOST;
  if (!address) throw new Error('The rules tests need the Firestore emulator. Run them with: npm run test:rules');
  const split = address.lastIndexOf(':');
  host = address.slice(0, split);
  port = Number(address.slice(split + 1));
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});

afterAll(async () => {
  await Promise.all(apps.map((app) => deleteApp(app)));
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

/** The cloud port as a device signed in as `uid` sees it (Firestore lite, as the game uses). */
function cloudFor(uid: string): CloudSaves {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'demo-api-key' }, `sync-${uid}-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, port, { mockUserToken: { sub: uid } });
  return firestoreSaves(db, uid);
}

function device(name: string): SaveSession {
  const writer = { device: name, build: 'build-1', now: () => 1_000 };
  return createSaveSession(openMemoryStore(emptySave(name, 'build-1', 0), writer), writer);
}

function syncFor(session: SaveSession, cloud: CloudSaves, slot: CloudSlot = 'main') {
  return createCloudSync({
    slot,
    cloud,
    session,
    writer: { device: 'device-test', build: 'build-1', now: () => 2_000 },
    onPulled: () => undefined,
    setTimeout: (run, ms) => setTimeout(run, ms) as unknown as number,
    clearTimeout: (handle) => clearTimeout(handle),
  });
}

const feed = (dog: string) => (s: Save): Save => applyEvents(s, [{ kind: 'care', dog, what: 'meal' }], 1_000);
const savePath = (uid: string, slot = 'main') => `users/${uid}/saves/${slot}`;

async function stored(path: string): Promise<Record<string, unknown> | undefined> {
  let data: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async (context) => {
    data = (await fullGetDoc(fullDoc(context.firestore(), path))).data();
  });
  return data;
}

async function seed(path: string, data: unknown): Promise<void> {
  await env.withSecurityRulesDisabled(async (context) => {
    await fullSetDoc(fullDoc(context.firestore(), path), data as Record<string, unknown>);
  });
}

describe('cloud sync against the emulator', () => {
  it('creates the online copy, and a second device joins in with a higher rev', async () => {
    const a = device('device-a');
    a.real.update(feed('dog-a'));
    const syncA = syncFor(a, cloudFor(OWNER));
    await syncA.run('sign-in');
    expect(syncA.state.value).toBe('synced');
    const first = await stored(savePath(OWNER));
    expect(first?.rev).toBeGreaterThanOrEqual(1);

    const b = device('device-b');
    b.real.update(feed('dog-b'));
    const syncB = syncFor(b, cloudFor(OWNER));
    await syncB.run('sign-in');
    expect(syncB.last.value?.result).toBe('pushed-and-pulled');
    const second = await stored(savePath(OWNER));
    expect(second?.rev).toBeGreaterThan(first?.rev as number);
    expect(b.real.current().dogs['dog-a']?.meals).toBe(1);

    await syncA.run('visible');
    expect(syncA.last.value?.result).toBe('pulled');
    expect(a.real.current().dogs['dog-b']?.meals).toBe(1);
    await syncA.run('dev');
    expect(syncA.last.value?.result).toBe('in-step');
  });

  it('joins both schemas and concurrent purchases without charging a second time on a repeat sync', async () => {
    const a = device('device-a');
    const b = device('device-b');
    const syncA = syncFor(a, cloudFor(OWNER));
    const syncB = syncFor(b, cloudFor(OWNER));
    const path = savePath(OWNER);
    a.real.update(feed('dog-a'));
    await syncA.run('sign-in');
    const original = await stored(path);
    expect(original).toMatchObject({ schema: 1, dogs: { 'dog-a': { meals: 1 } } });

    b.real.update((s) => ({
      ...withWallet(s), earned: 24, owned: { 'linen-box': { count: 2, paid: 8 } },
      placement: { chosenAt: 12, placed: [{ piece: 'linen-box', copy: 1, cell: { x: 2, z: 0 }, turns: 0 }] },
    }));
    await syncB.run('sign-in');
    expect(syncB.last.value?.result).toBe('pushed-and-pulled');
    const upgraded = await stored(path);
    expect(upgraded?.rev).toBeGreaterThan(original!.rev as number);
    expect(upgraded).toMatchObject({ schema: 2, earned: 24, dogs: { 'dog-a': { meals: 1 } } });

    // A has not seen B's wallet. Their greater count and greater total are on different devices.
    a.real.update((s) => ({
      ...withWallet(s), earned: 18,
      owned: { 'linen-box': { count: 3, paid: 6 }, 'book-stack': { count: 1, paid: 4 } },
      placement: { chosenAt: 13, placed: [] },
    }));
    await syncA.run('visible');
    const merged = await stored(path);
    const progress = {
      schema: 2, earned: 24, owned: { 'linen-box': { count: 3, paid: 8 }, 'book-stack': { count: 1, paid: 4 } },
      placement: { chosenAt: 13, placed: [] }, dogs: { 'dog-a': { meals: 1 } },
    };
    expect(merged).toMatchObject(progress);
    expect(merged?.rev).toBeGreaterThan(upgraded!.rev as number);
    expect(a.real.current()).toMatchObject(progress);
    await syncB.run('visible');
    expect(b.real.current()).toMatchObject(progress);
    await syncA.run('dev');
    await syncB.run('dev');
    expect(await stored(path)).toEqual(merged);
    expect(syncB.last.value?.result).toBe('in-step');
  });

  it('keeps both purchases and shows zero when two devices spend from the same starting amount', async () => {
    const a = device('device-a'), b = device('device-b');
    const syncA = syncFor(a, cloudFor(OWNER)), syncB = syncFor(b, cloudFor(OWNER));
    const shelf = { 'low-shelf': { count: 1, paid: 8 } };
    const boxes = { 'linen-box': { count: 2, paid: 8 } };
    a.real.update((s) => ({ ...withWallet(s), earned: 2, owned: shelf }));
    b.real.update((s) => ({ ...withWallet(s), earned: 3, owned: boxes }));
    expect(spendable(a.real.current())).toBe(WELCOME + 2 - 8);
    expect(spendable(b.real.current())).toBe(WELCOME + 3 - 8);

    await syncA.run('sign-in');
    await syncB.run('sign-in');
    await syncA.run('visible');
    const progress = { schema: 2, earned: 3, owned: { ...shelf, ...boxes } };
    const joined = await stored(savePath(OWNER));
    expect(joined).toMatchObject(progress);
    expect(joined).not.toHaveProperty('balance');
    expect(joined).not.toHaveProperty('spendable');
    for (const session of [a, b]) {
      expect(session.real.current()).toMatchObject(progress);
      expect(spendable(session.real.current())).toBe(0);
    }
    await syncB.run('visible');
    expect(await stored(savePath(OWNER))).toEqual(joined);
  });

  it('keeps the higher count and payment for every id in a full wallet on two devices', async () => {
    const ids = [...ITEM_IDS, ...Array.from({ length: MAX_ITEM_IDS - ITEM_IDS.length }, (_, i) => `item-${i}`)];
    const a = device('device-a'), b = device('device-b');
    const syncA = syncFor(a, cloudFor(OWNER)), syncB = syncFor(b, cloudFor(OWNER));
    for (const [side, session] of [a, b].entries()) {
      const owned = Object.fromEntries(ids.map((id, i) => [id, i % 2 === side
        ? { count: MAX_OWNED, paid: 3 } : { count: 2, paid: 10 }]));
      session.real.update((s) => ({ ...withWallet(s), earned: 2000 + side, owned }));
    }
    await syncA.run('sign-in');
    await syncB.run('sign-in');
    expect(syncB.last.value?.result).toBe('pushed-and-pulled');
    const joined = await stored(savePath(OWNER));
    const expected = Object.fromEntries(ids.map((id) => [id, { count: MAX_OWNED, paid: 10 }]));
    expect(joined?.owned).toEqual(expected);
    expect(joined?.earned).toBe(2001);
    await syncA.run('visible');
    for (const session of [a, b]) {
      expect(session.real.current()).toMatchObject({ schema: 2, earned: 2001, owned: expected });
    }
    await syncB.run('visible');
    expect(await stored(savePath(OWNER))).toEqual(joined);
    expect(syncB.last.value?.result).toBe('in-step');
  });

  it('keeps an existing second schema when another device updates only its original fields', async () => {
    const path = savePath(OWNER);
    const empty = withWallet(emptySave('device-b', 'build-1', 0));
    await seed(path, { ...empty, rev: 8 });
    const a = device('device-a');
    a.real.update(feed('dog-a'));
    const syncA = syncFor(a, cloudFor(OWNER));
    await syncA.run('sign-in');
    expect(syncA.state.value).toBe('synced');
    expect(await stored(path)).toMatchObject({ schema: 2, earned: 0, owned: {}, rev: 9, dogs: { 'dog-a': { meals: 1 } } });
  });

  it('keeps a preview in the preview slot', async () => {
    const session = device('device-a');
    session.real.update(feed('dog-a'));
    await syncFor(session, cloudFor(OWNER), 'preview').run('sign-in');
    expect(await stored(savePath(OWNER, 'preview'))).toBeDefined();
    expect(await stored(savePath(OWNER))).toBeUndefined();
  });

  it('leaves an online copy from a newer version, or one this version cannot read, exactly as it is', async () => {
    const base = { ...emptySave('device-b', 'build-9', 0), rev: 4 };
    const future = { ...base, schema: 3 };
    const incomplete = { ...base, schema: 2 };
    const wallet = { ...incomplete, earned: 7, owned: {}, placement: null };
    const bed = { piece: 'bed-3', copy: 1, turns: 0, cell: { x: 1, z: 0 } };
    const laterHome = { ...wallet, placement: { chosenAt: 9, placed: [bed] } };
    const odd = { ...base, pantry: { 'a-food-from-later': 1 } };
    for (const [slot, raw, result] of [
      ['main', future, 'held-newer'],
      ['preview', odd, 'held-unreadable'],
      ['main', incomplete, 'held-unreadable'],
      ['main', laterHome, 'held-newer'],
    ] as const) {
      await seed(savePath(OWNER, slot), raw);
      const session = device('device-a');
      session.real.update(feed('dog-a'));
      const sync = syncFor(session, cloudFor(OWNER), slot);
      await sync.run('sign-in');
      expect(sync.state.value).toBe('held');
      expect(sync.last.value?.result).toBe(result);
      expect(await stored(savePath(OWNER, slot))).toEqual(raw);
    }
  });

  it('joins a complete online wallet with the current visit', async () => {
    const wallet = { ...emptySave('device-b', 'build-9', 0), rev: 4, schema: 2, earned: 7, owned: {}, placement: null };
    const path = savePath(OWNER, 'preview');
    await seed(path, wallet);
    const session = device('device-a');
    session.real.update(feed('dog-a'));
    const sync = syncFor(session, cloudFor(OWNER), 'preview');
    await sync.run('sign-in');
    expect(sync.last.value?.result).toBe('pushed-and-pulled');
    expect(await stored(path)).toMatchObject({ schema: 2, earned: 7, dogs: { 'dog-a': { meals: 1 } } });
    expect(session.real.current()).toMatchObject({ schema: 2, earned: 7 });
  });

  it('starts again from the device after the online copy is deleted in one atomic batch', async () => {
    const session = device('device-a');
    session.real.update(feed('dog-a'));
    const cloud = cloudFor(OWNER);
    const sync = syncFor(session, cloud);
    await sync.run('sign-in');
    await sync.stop();
    await syncFor(session, cloud, 'preview').run('sign-in');
    expect(await stored(savePath(OWNER, 'main'))).toBeDefined();
    expect(await stored(savePath(OWNER, 'preview'))).toBeDefined();
    await cloud.removeSlots(['main', 'preview']);
    expect(await stored(savePath(OWNER, 'main'))).toBeUndefined();
    expect(await stored(savePath(OWNER, 'preview'))).toBeUndefined();
    session.real.update((s) => ({ ...s, pantry: { ...s.pantry, [FOOD_IDS[1]]: 2 } }));
    const again = syncFor(session, cloud);
    await again.run('sign-in');
    expect((await stored(savePath(OWNER)))?.pantry).toEqual({ [FOOD_IDS[1]]: 2 });
  });

  it('preview-scoped batch removal leaves the main slot untouched', async () => {
    const cloud = cloudFor(OWNER);
    await seed(savePath(OWNER, 'main'), { ...feed('dog-a')(emptySave('device-a', 'build-1', 0)), rev: 2 });
    await seed(savePath(OWNER, 'preview'), { ...feed('dog-b')(emptySave('device-a', 'build-1', 0)), rev: 1 });
    await cloud.removeSlots(['preview']);
    expect(await stored(savePath(OWNER, 'preview'))).toBeUndefined();
    expect((await stored(savePath(OWNER, 'main')))?.rev).toBe(2);
  });

  it('keeps a permitted copy when another deletion in the same batch is refused', async () => {
    const main = { ...feed('dog-a')(emptySave('device-a', 'build-1', 0)), rev: 2 };
    await seed(savePath(OWNER), main);
    // Deliberately send a slot the rules do not allow, alongside a permitted deletion.
    await expect(cloudFor(OWNER).removeSlots(['main', 'sandbox' as CloudSlot])).rejects.toMatchObject({ code: 'permission-denied' });
    expect(await stored(savePath(OWNER))).toEqual(main);
  });

  it("never reaches another player's saves", async () => {
    await seed(savePath(OWNER), { ...feed('dog-a')(emptySave('device-a', 'build-1', 0)), rev: 1 });
    await seed(savePath(OWNER, 'preview'), { ...feed('dog-b')(emptySave('device-a', 'build-1', 0)), rev: 1 });
    // The other player's token, pointed at the owner's path: the rules refuse it.
    const wrongPath = firestoreSavesFor(OTHER, OWNER);
    const session = device('device-b');
    const sync = syncFor(session, wrongPath);
    await sync.run('sign-in');
    expect(sync.last.value).toMatchObject({ result: 'not-reached', code: 'permission-denied' });
    await expect(wrongPath.removeSlots(['main'])).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(wrongPath.removeSlots(['main', 'preview'])).rejects.toMatchObject({ code: 'permission-denied' });
    expect(await stored(savePath(OWNER))).toBeDefined();
    expect(await stored(savePath(OWNER, 'preview'))).toBeDefined();
    await sync.stop();
  });
});

/** Saves at `pathUid`'s path, by a device signed in as `tokenUid`. */
function firestoreSavesFor(tokenUid: string, pathUid: string): CloudSaves {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'demo-api-key' }, `path-${tokenUid}-${pathUid}-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, port, { mockUserToken: { sub: tokenUid } });
  return firestoreSaves(db, pathUid);
}
