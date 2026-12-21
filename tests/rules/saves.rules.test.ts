/**
 * Cloud save rules (firestore.rules), checked against the Firestore emulator with the
 * demo project only. Run with `npm run test:rules`.
 */
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FOOD_IDS } from '../../src/game/ids';
import { ITEM_IDS, MAX_OWNED } from '../../src/game/items';
import { LABEL_MAX, MAX_DOGS, MAX_ITEM_IDS, MAX_SEEN, parseSave } from '../../src/save/schema';
import type { DogProgress, SaveV1 } from '../../src/save/types';

const PROJECT_ID = 'demo-ninchendogs';
const OWNER = 'player-one';
const OTHER = 'player-two';
const NEWCOMER = 'player-three';

/** The rules' own pantry cap, well above one entry per food. */
const PANTRY_CAP = 32;

type Data = Record<string, unknown>;

let env: RulesTestEnvironment;

beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('The rules tests need the Firestore emulator. Run them with: npm run test:rules');
  }
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

const progress: DogProgress = {
  bond: 3, meals: 1, drinks: 1, pets: 4, plays: 0, outfit: 'seasonal', outfitChosenAt: 0,
};

/** A complete save. Typing it as SaveV1 keeps its fields exactly in step with the contract. */
function validSave(changes: Data = {}): Data {
  const save: SaveV1 = {
    schema: 1,
    rev: 1,
    updatedAt: 1_765_800_000_000,
    createdAt: 1_765_700_000_000,
    device: 'device-test',
    build: 'abc1234',
    householdId: null,
    dogs: { 'dog-a': progress },
    pantry: { salmon: 2 },
    seen: ['first-care'],
  };
  return { ...save, ...changes };
}

const savePath = (uid: string, slot = 'main'): string => `users/${uid}/saves/${slot}`;
const signedIn = (uid: string) => env.authenticatedContext(uid).firestore();
const visitor = () => env.unauthenticatedContext().firestore();

/** Sets up what a test starts from, with the rules switched off. */
async function seed(path: string, data: Data): Promise<void> {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data);
  });
}

const without = (data: Data, key: string): Data =>
  Object.fromEntries(Object.entries(data).filter(([k]) => k !== key));
const mapOf = (count: number, value: unknown): Data =>
  Object.fromEntries(Array.from({ length: count }, (_, n) => [`key-${n}`, value]));
const listOf = (count: number): string[] => Array.from({ length: count }, (_, n) => `hint-${n}`);

/** Each turns a valid save into one the rules must refuse. */
const BAD_SHAPES: readonly (readonly [string, (save: Data) => Data])[] = [
  ['an unknown field', (s) => ({ ...s, extra: true })],
  ...Object.keys(validSave()).map((key) => [`a missing ${key}`, (s: Data) => without(s, key)] as const),
  ['schema 2 without wallet fields', (s) => ({ ...s, schema: 2 })],
  ['schema as text', (s) => ({ ...s, schema: '1' })],
  ['a negative rev', (s) => ({ ...s, rev: -1 })],
  ['a fractional rev', (s) => ({ ...s, rev: 2.5 })],
  ['rev as text', (s) => ({ ...s, rev: '2' })],
  ['a fractional updatedAt', (s) => ({ ...s, updatedAt: 1.5 })],
  ['a negative createdAt', (s) => ({ ...s, createdAt: -1 })],
  ['createdAt as text', (s) => ({ ...s, createdAt: '2026-12-15' })],
  [`a device id over ${LABEL_MAX} characters`, (s) => ({ ...s, device: 'd'.repeat(LABEL_MAX + 1) })],
  ['a device id that is not text', (s) => ({ ...s, device: 7 })],
  [`a build over ${LABEL_MAX} characters`, (s) => ({ ...s, build: 'b'.repeat(LABEL_MAX + 1) })],
  [`a household id over ${LABEL_MAX} characters`, (s) => ({ ...s, householdId: 'h'.repeat(LABEL_MAX + 1) })],
  ['a household id that is not text', (s) => ({ ...s, householdId: 12 })],
  ['dogs as a list', (s) => ({ ...s, dogs: [] })],
  [`more than ${MAX_DOGS} dogs`, (s) => ({ ...s, dogs: mapOf(MAX_DOGS + 1, progress) })],
  ['pantry as a number', (s) => ({ ...s, pantry: 3 })],
  [`more than ${PANTRY_CAP} pantry entries`, (s) => ({ ...s, pantry: mapOf(PANTRY_CAP + 1, 1) })],
  ['seen as a map', (s) => ({ ...s, seen: { welcome: true } })],
  [`more than ${MAX_SEEN} seen entries`, (s) => ({ ...s, seen: listOf(MAX_SEEN + 1) })],
];

const walletSave = (changes: Data = {}): Data =>
  validSave({ schema: 2, earned: 33, owned: { 'linen-box': { count: 1, paid: 7 } }, placement: null, ...changes });

describe('wallet records', () => {
  it.each(['main', 'preview'])('takes the first record and a larger one on %s, then refuses a lower schema even at a higher revision', async (slot) => {
    const ref = doc(signedIn(OWNER), savePath(OWNER, slot));
    await assertSucceeds(setDoc(ref, validSave()));
    await assertSucceeds(setDoc(ref, walletSave({ rev: 2 })));
    await assertFails(setDoc(ref, validSave({ rev: 3 })));
    await assertFails(setDoc(ref, walletSave({ rev: 3, earned: 30 })));
    await assertFails(setDoc(ref, walletSave({ rev: 3, owned: {} })));
    await assertSucceeds(setDoc(ref, walletSave({ rev: 3, earned: 36, placement: { chosenAt: 7, placed: [] } })));
    expect((await getDoc(ref)).data()).toMatchObject({ schema: 2, rev: 3, earned: 36 });
  });

  it('fits both a create and an update at every upper bound', async () => {
    const ref = doc(signedIn(OWNER), savePath(OWNER));
    const owned = mapOf(MAX_ITEM_IDS - ITEM_IDS.length, { count: MAX_OWNED, paid: 12 });
    for (const id of ITEM_IDS) owned[id] = { count: MAX_OWNED, paid: 44 };
    const placed = Array.from({ length: 12 }, (_, i) => ({ piece: 'linen-box', cell: { x: i, z: 0 }, turns: 0, copy: i + 1 }));
    const full = walletSave({
      earned: Number.MAX_SAFE_INTEGER, owned,
      dogs: mapOf(MAX_DOGS, progress), seen: listOf(MAX_SEEN), placement: { chosenAt: 44, placed },
    });
    expect(parseSave(full)).not.toBeNull();
    await assertSucceeds(setDoc(ref, full));
    await assertSucceeds(setDoc(ref, { ...full, rev: 2 }));
  });

  it('retains every owned id and bounds its count, including ids beyond this catalogue', async () => {
    const ref = doc(signedIn(OWNER), savePath(OWNER));
    const ids = [...ITEM_IDS, 'future-item'];
    const owned = Object.fromEntries(ids.map((id) => [id, { count: 4, paid: 15 }]));
    await assertSucceeds(setDoc(ref, walletSave({ owned })));
    for (const id of ids) {
      await assertFails(updateDoc(ref, { rev: 2, owned: without(owned, id) }));
      for (const count of [0, MAX_OWNED + 1, 2.5]) {
        await assertFails(updateDoc(ref, { rev: 2, ['owned.' + id + '.count']: count }));
      }
    }
    await assertSucceeds(updateDoc(ref, { rev: 2, 'owned.linen-box': { count: 5, paid: 20 } }));
  });

  it('keeps the per-id checks in step with the shared bounds', () => {
    const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
    const indices = [...rules.matchAll(/v\[(\d+)\]\.count/g)].map((match) => Number(match[1]));
    expect(indices).toEqual(Array.from({ length: MAX_ITEM_IDS }, (_, index) => index));
    const counts = rules.match(/\]\.hasOnly\(\[([\d,\s]+)\]\)/)?.[1]?.split(',').map(Number);
    expect(counts).toEqual(Array.from({ length: MAX_OWNED }, (_, index) => index + 1));
  });

  it('applies the same owner and slot rules to the second schema', async () => {
    await assertFails(setDoc(doc(visitor(), savePath(OWNER)), walletSave()));
    await assertFails(setDoc(doc(signedIn(OTHER), savePath(OWNER)), walletSave()));
    await assertFails(setDoc(doc(signedIn(OWNER), savePath(OWNER, 'sandbox')), walletSave()));
    await assertSucceeds(setDoc(doc(signedIn(OWNER), savePath(OWNER)), walletSave()));
  });

  it('refuses malformed or oversized wallet fields and a stored balance', async () => {
    const ref = doc(signedIn(OWNER), savePath(OWNER));
    const examples = [
      { earned: -1 }, { earned: 1.5 }, { earned: '2' }, { balance: 4 }, { owned: [] }, { owned: null },
      { owned: mapOf(129, { count: 1, paid: 0 }) }, { placement: 1 }, { placement: { chosenAt: -1, placed: [] } },
      { placement: { chosenAt: 1, placed: {} } }, { placement: { chosenAt: 1, placed: listOf(13) } },
      { placement: { chosenAt: 1, placed: [], extra: 1 } },
    ];
    for (const patch of examples) await assertFails(setDoc(ref, walletSave(patch)));
    for (const key of ['earned', 'owned', 'placement']) await assertFails(setDoc(ref, without(walletSave(), key)));
  });

  it('checks the count on a single id and throughout a full map', async () => {
    const ref = doc(signedIn(OWNER), savePath(OWNER));
    for (const count of [0, -1, 100, 1.5, '1', null]) {
      await assertFails(setDoc(ref, walletSave({ owned: { item: { count, paid: 0 } } })));
    }
    const full = mapOf(128, { count: 1, paid: 0 });
    for (const index of [0, 45, 99, 127]) {
      await assertFails(setDoc(ref, walletSave({ owned: { ...full, ['key-' + index]: { count: 100, paid: 0 } } })));
    }
    await assertSucceeds(setDoc(ref, walletSave({ owned: full })));
    await assertFails(updateDoc(ref, { 'owned.key-68.count': 100, rev: 2 }));
  });
});

describe('cloud saves', () => {
  it('uses saves the game itself would read', () => {
    expect(parseSave(validSave())).not.toBeNull();
  });

  it('lets the owner create, read, update and delete their own save', async () => {
    const ref = doc(signedIn(OWNER), savePath(OWNER));
    await assertSucceeds(setDoc(ref, validSave()));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(setDoc(ref, validSave({ rev: 2 })));
    await assertSucceeds(deleteDoc(ref));
  });

  it('lets the owner list their own saves', async () => {
    await seed(savePath(OWNER), validSave());
    await seed(savePath(OWNER, 'preview'), validSave());
    await assertSucceeds(getDocs(collection(signedIn(OWNER), `users/${OWNER}/saves`)));
  });

  it('keeps a separate preview slot and refuses every other slot name', async () => {
    const db = signedIn(OWNER);
    await assertSucceeds(setDoc(doc(db, savePath(OWNER, 'preview')), validSave()));
    for (const slot of ['sandbox', 'backup', 'Main']) {
      await assertFails(setDoc(doc(db, savePath(OWNER, slot)), validSave()));
      await assertFails(getDoc(doc(db, savePath(OWNER, slot))));
    }
  });

  it('accepts the largest save the game itself can read, so every device save can sync', async () => {
    const largest = validSave({
      rev: 0,
      updatedAt: 0,
      createdAt: 0,
      device: 'd'.repeat(LABEL_MAX),
      build: 'b'.repeat(LABEL_MAX),
      householdId: 'h'.repeat(LABEL_MAX),
      dogs: mapOf(MAX_DOGS, progress),
      pantry: Object.fromEntries(FOOD_IDS.map((food) => [food, 3])),
      seen: listOf(MAX_SEEN),
    });
    expect(parseSave(largest)).not.toBeNull();
    await assertSucceeds(setDoc(doc(signedIn(OWNER), savePath(OWNER)), largest));
  });

  it('accepts an update only when rev goes up', async () => {
    const ref = doc(signedIn(OWNER), savePath(OWNER));
    await assertSucceeds(setDoc(ref, validSave({ rev: 5 })));
    await assertFails(setDoc(ref, validSave({ rev: 5 })));
    await assertFails(setDoc(ref, validSave({ rev: 4 })));
    await assertFails(updateDoc(ref, { seen: ['first-care', 'first-walk'] }));
    await assertSucceeds(setDoc(ref, validSave({ rev: 6 })));
    await assertSucceeds(updateDoc(ref, { rev: 7, seen: ['first-care', 'first-walk'] }));
  });

  it("never lets another player read, change or remove someone else's save", async () => {
    await seed(savePath(OWNER), validSave());
    const db = signedIn(OTHER);
    const ref = doc(db, savePath(OWNER));
    await assertFails(getDoc(ref));
    await assertFails(setDoc(ref, validSave({ rev: 2 })));
    await assertFails(deleteDoc(ref));
    await assertFails(setDoc(doc(db, savePath(NEWCOMER)), validSave()));
    await assertFails(getDocs(collection(db, `users/${OWNER}/saves`)));
    await assertFails(getDocs(collectionGroup(db, 'saves')));
  });

  it('turns away anyone who is not signed in', async () => {
    await seed(savePath(OWNER), validSave());
    const db = visitor();
    await assertFails(getDoc(doc(db, savePath(OWNER))));
    await assertFails(setDoc(doc(db, savePath(OWNER)), validSave({ rev: 2 })));
    await assertFails(setDoc(doc(db, savePath(NEWCOMER)), validSave()));
    await assertFails(deleteDoc(doc(db, savePath(OWNER))));
  });

  it('keeps every other path closed, even to a signed-in player', async () => {
    const db = signedIn(OWNER);
    const paths = [`users/${OWNER}`, `users/${OWNER}/settings/main`, `saves/${OWNER}`, `${savePath(OWNER)}/history/1`];
    for (const path of paths) {
      await assertFails(getDoc(doc(db, path)));
      await assertFails(setDoc(doc(db, path), validSave()));
    }
  });

  describe('deleting the online copy', () => {
    it('lets the owner delete both slots, even one that was never written', async () => {
      await seed(savePath(OWNER), validSave());
      await seed(savePath(OWNER, 'preview'), validSave());
      const db = signedIn(OWNER);
      await assertSucceeds(deleteDoc(doc(db, savePath(OWNER, 'preview'))));
      await assertSucceeds(deleteDoc(doc(db, savePath(OWNER))));
      await assertSucceeds(deleteDoc(doc(db, savePath(OWNER, 'preview'))));
      await assertSucceeds(deleteDoc(doc(db, savePath(OWNER))));
    });

    it('lets any device start the save again from rev 0 after a delete', async () => {
      await seed(savePath(OWNER), validSave({ rev: 40 }));
      const ref = doc(signedIn(OWNER), savePath(OWNER));
      await assertSucceeds(deleteDoc(ref));
      await assertSucceeds(setDoc(ref, validSave({ rev: 0 })));
      await assertSucceeds(setDoc(ref, validSave({ rev: 1 })));
    });

    it('refuses deleting the sandbox or any other slot name', async () => {
      const db = signedIn(OWNER);
      for (const slot of ['sandbox', 'backup', 'Main']) {
        await assertFails(deleteDoc(doc(db, savePath(OWNER, slot))));
      }
    });

    it("never lets another player delete someone else's preview slot", async () => {
      await seed(savePath(OWNER, 'preview'), validSave());
      await assertFails(deleteDoc(doc(signedIn(OTHER), savePath(OWNER, 'preview'))));
      await assertFails(deleteDoc(doc(visitor(), savePath(OWNER, 'preview'))));
    });
  });

  describe('the sync transaction (read, join, write a higher rev)', () => {
    it('commits a write that raises rev, as src/save/sync.ts does', async () => {
      await seed(savePath(OWNER), validSave({ rev: 7 }));
      const db = signedIn(OWNER);
      const ref = doc(db, savePath(OWNER));
      await assertSucceeds(runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const stored = snap.data() as Data;
        tx.set(ref, validSave({ rev: (stored.rev as number) + 1, seen: ['first-care', 'first-walk'] }));
      }));
      const after = await getDoc(ref);
      expect(after.data()?.rev).toBe(8);
    });

    it('creates the online copy in a transaction when there is none', async () => {
      const db = signedIn(OWNER);
      const ref = doc(db, savePath(OWNER, 'preview'));
      await assertSucceeds(runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        expect(snap.exists()).toBe(false);
        tx.set(ref, validSave({ rev: 1 }));
      }));
    });

    it('refuses a transaction that keeps or lowers rev', async () => {
      await seed(savePath(OWNER), validSave({ rev: 7 }));
      const db = signedIn(OWNER);
      const ref = doc(db, savePath(OWNER));
      for (const rev of [7, 6]) {
        await assertFails(runTransaction(db, async (tx) => {
          await tx.get(ref);
          tx.set(ref, validSave({ rev }));
        }));
      }
    });
  });

  describe('refuses a badly shaped save', () => {
    it.each(BAD_SHAPES)('on create: %s', async (_shape, corrupt) => {
      await assertFails(setDoc(doc(signedIn(OWNER), savePath(OWNER)), corrupt(validSave())));
    });

    it.each(BAD_SHAPES)('on update: %s', async (_shape, corrupt) => {
      await seed(savePath(OWNER), validSave({ rev: 1 }));
      // rev goes up unless the case itself breaks rev, so the shape is what gets refused.
      await assertFails(setDoc(doc(signedIn(OWNER), savePath(OWNER)), corrupt(validSave({ rev: 2 }))));
    });
  });
});
