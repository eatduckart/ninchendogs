/**
 * The first visits after the January set is on for everyone (gates G14 and G15), on the real save store:
 * a save from the December game, a new guest, two devices of one player, and a step back to the release before.
 * That release reads the later save shape and has no shop: its care writer is told nothing about dollars.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { PIECES } from '../game/items';
import { arrangeRoom } from '../save/apply';
import { connectSaveDb, lastGoodKey, STORE_NAME } from '../save/db';
import { exportText } from '../save/exportFile';
import { canonicalJson, emptySave, parseSave } from '../save/schema';
import december from '../save/schema1.fixture.json';
import { openSaveStore } from '../save/store';
import { createCloudSync, type CloudSaves } from '../save/sync';
import type { Save, SaveV1 } from '../save/types';
import { WELCOME, withWallet } from '../save/wallet';
import type { SimEvent } from '../sim/types';
import { createCareWriter } from './saveCare';
import { createSaveSession, type SaveSession } from './saveSession';
import { createShop } from './shop';

type Care = Extract<SimEvent, { kind: 'care' }>;
type What = Care['what'];
const GUEST = 'main:guest:abc';
const PIECE = 'book-stack', PRICE = PIECES[PIECE].price;
/** Months of care, in the very shape the December game writes. */
const LONG: SaveV1 = {
  ...december, schema: 1, rev: 4_812,
  dogs: {
    'dog-a': { ...december.dogs['dog-a'], bond: 4_100, meals: 610, drinks: 540, pets: 2_350, plays: 600 },
    'dog-b': { ...december.dogs['dog-b'], bond: 3_960, meals: 590, drinks: 520, pets: 2_270, plays: 580 },
  },
};
const writer = (device: string, build = 'january') => ({ device, build, now: () => Date.now(), writeDelayMs: 60_000 });
const rest = ({ rev: _r, updatedAt: _u, device: _d, build: _b, schema: _s, ...save }: SaveV1) => save;

async function onDevice<T>(factory: IDBFactory, work: () => Promise<T>): Promise<T> {
  vi.stubGlobal('indexedDB', factory);
  return work();
}
async function put(save: Save, key = GUEST): Promise<void> {
  const db = (await connectSaveDb(() => undefined))!;
  await db.put(STORE_NAME, key, 'main:current-guest');
  await db.put(STORE_NAME, save, key);
  await db.put(STORE_NAME, save, lastGoodKey(key as typeof GUEST));
  db.close();
}
async function raw(key = GUEST): Promise<Save> {
  const db = (await connectSaveDb(() => undefined))!;
  const save = await db.get(STORE_NAME, key) as Save;
  db.close();
  return save;
}

/** One visit: the January game counts dollars, the release before only care. */
function play(session: SaveSession, release: 'january' | 'before') {
  const write = createCareWriter();
  return (...kinds: readonly What[]) => {
    for (const what of kinds) {
      const events: Care[] = [{ kind: 'care', dog: 'dog-a', what }];
      write(session.active(), release === 'january' ? { events, playerCareKinds: events } : { events });
    }
  };
}
async function visit(device = 'phone', release: 'january' | 'before' = 'january') {
  const opts = writer(device, release);
  const session = createSaveSession(await openSaveStore('main', opts), opts);
  return { session, care: play(session, release) };
}
const buy = (session: SaveSession) => {
  const shop = createShop(), { visit: now, owned } = shop.read(session);
  return shop.buy(session, { visit: now, id: PIECE, price: PRICE, owned: owned[PIECE] }, () => undefined);
};

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a save from the December game', () => {
  it('opens with every count as it was and the welcome dollars, and writes nothing until there is something new', async () => {
    await put(LONG);
    const before = canonicalJson(await raw());
    const { session } = await visit();
    expect(createShop().read(session)).toMatchObject({ balance: WELCOME, owned: { [PIECE]: 0 } });
    expect(rest(session.real.current() as SaveV1)).toEqual(rest(LONG));
    await session.real.flushDurable();
    expect(canonicalJson(await raw())).toBe(before);
  });

  it('gives no dollars for care from before, and one for each new moment', async () => {
    await put(LONG);
    const { session, care } = await visit();
    care('meal', 'drink', 'play');
    expect(session.real.walletBalance()).toBe(WELCOME + 3);
    expect((await session.real.flushDurable()).ok).toBe(true);
    const after = withWallet(await raw());
    expect(after).toMatchObject({ schema: 2, earned: 3, owned: {}, placement: null, pantry: LONG.pantry, seen: LONG.seen });
    expect(after.dogs['dog-a']).toEqual({ ...LONG.dogs['dog-a'], bond: 4_103, meals: 611, drinks: 541, plays: 601 });
    expect(after.dogs['dog-b']).toEqual(LONG.dogs['dog-b']);
  });

  it('keeps the welcome to ten however often it is opened', async () => {
    await put(LONG);
    for (let i = 0; i < 4; i++) {
      const { session, care } = await visit();
      expect(session.real.walletBalance()).toBe(WELCOME + i);
      care('meal');
      expect((await session.real.flushDurable()).ok).toBe(true);
    }
  });

  it('loads a December copy from a file beside a piece already bought, and nothing goes down', async () => {
    const { session, care } = await visit();
    care('meal');
    expect(buy(session)).toBe(true);
    expect(await session.importText(exportText(LONG, 1))).toBe(true);
    const now = withWallet(session.real.current());
    expect(now).toMatchObject({ earned: 1, owned: { [PIECE]: { count: 1, paid: PRICE } } });
    for (const [dog, entry] of Object.entries(LONG.dogs)) expect(now.dogs[dog]).toEqual(entry);
    expect(session.real.walletBalance()).toBe(WELCOME + 1 - PRICE);
  });
});

it('a new guest starts with the welcome dollars and the original save shape', async () => {
  const { session } = await visit();
  expect(session.real.walletBalance()).toBe(WELCOME);
  expect(session.real.current().schema).toBe(1);
});

describe('a step back to the release before, and forward again', () => {
  it('keeps dollars, pieces and the room, and still counts care meanwhile', async () => {
    await put(LONG);
    const first = await visit();
    first.care('meal', 'drink');
    expect(buy(first.session)).toBe(true);
    first.session.real.update((save) => arrangeRoom(save, [{ piece: PIECE, copy: 1, cell: { x: 2, z: 1 }, turns: 0 }], 5_000));
    expect((await first.session.real.flushDurable()).ok).toBe(true);
    const january = withWallet(await raw());

    const back = await visit('phone', 'before');
    expect(back.session.real.status.peek()).toBe('saved');
    expect(back.session.real.current()).toMatchObject({ dogs: january.dogs });
    back.care('meal', 'pet');
    expect((await back.session.real.flushDurable()).ok).toBe(true);
    const between = withWallet(await raw());
    expect(between).toMatchObject({ earned: january.earned, owned: january.owned, placement: january.placement });
    expect(between.dogs['dog-a'].bond).toBe(january.dogs['dog-a'].bond + 2);

    const again = await visit();
    expect(again.session.real.walletBalance()).toBe(WELCOME + 2 - PRICE);
    expect(withWallet(again.session.real.current()).placement).toEqual(january.placement);
    again.care('play');
    expect(again.session.real.walletBalance()).toBe(WELCOME + 3 - PRICE);
  });

  it('a copy saved in January opens whole in the release before', async () => {
    const { session, care } = await visit();
    care('meal');
    expect(buy(session)).toBe(true);
    const text = await session.real.exportBlob().text();
    vi.stubGlobal('indexedDB', new IDBFactory());
    const back = await visit('tablet', 'before');
    expect(await back.session.importText(text)).toBe(true);
    expect(back.session.real.current()).toMatchObject({ earned: 1, owned: { [PIECE]: { count: 1, paid: PRICE } }, dogs: { 'dog-a': { meals: 1 } } });
  });
});

describe('one player on two devices, one of them still on the release before', () => {
  /** One record, with what firestore.rules asks of an update. */
  function online() {
    let doc: Save | undefined;
    // A sync keeps what goes wrong in it to itself, so these are noted here and looked at after each test.
    const refused: string[] = [];
    const ask = (ok: boolean, what: string) => { if (!ok) refused.push(what); };
    onTestFinished(() => expect(refused).toEqual([]));
    const cloud: CloudSaves = {
      async exchange(_slot, decide) {
        const next = decide(doc && structuredClone(doc));
        if (!next) return;
        ask(parseSave(next) !== null, 'a save the game can read');
        if (doc) {
          const now = withWallet(next), before = withWallet(doc);
          ask(next.rev > doc.rev, 'a higher rev');
          ask(next.schema >= doc.schema, 'no earlier shape');
          ask(now.earned >= before.earned, 'nothing earned goes down');
          ask(Object.keys(before.owned).every((id) => id in now.owned), 'every piece is still there');
        }
        doc = structuredClone(next);
      },
      async removeSlots() { doc = undefined; },
    };
    return { cloud, doc: () => doc, start: (save: Save) => { doc = save; } };
  }
  async function signedIn(name: string, release: 'january' | 'before', cloud: CloudSaves, device = new IDBFactory()) {
    return onDevice(device, async () => {
      const { session, care } = await visit(name, release);
      await session.selectPlayer('main', 'one');
      const sync = createCloudSync({
        slot: 'main', cloud, session, writer: writer(name, release), onPulled: () => undefined,
        setTimeout: () => 0, clearTimeout: () => undefined,
      });
      return { session, care, sync: () => sync.run('dev') };
    });
  }

  it('shares every count, leaves the dollars and pieces whole, and counts nothing twice', async () => {
    const { cloud, doc, start } = online();
    start(LONG);
    const phone = await signedIn('phone', 'january', cloud);
    const tabletItself = new IDBFactory();
    const tablet = await signedIn('tablet', 'before', cloud, tabletItself);
    await phone.sync();
    await tablet.sync();
    expect(phone.session.real.walletBalance()).toBe(WELCOME);

    phone.care('meal', 'drink', 'play');
    expect(buy(phone.session)).toBe(true);
    await phone.sync();
    await tablet.sync();
    // The earlier release carries what it has no shop for, and its own care adds no dollars.
    tablet.care('meal', 'meal');
    await tablet.sync();
    expect(withWallet(doc()!)).toMatchObject({ schema: 2, earned: 3, owned: { [PIECE]: { count: 1, paid: PRICE } } });
    for (let i = 0; i < 3; i++) {
      await phone.sync();
      await tablet.sync();
    }
    const settled = doc()!;
    await phone.sync();
    await tablet.sync();
    expect(doc()).toEqual(settled);
    expect(settled.dogs['dog-a']).toEqual({ ...LONG.dogs['dog-a'], bond: 4_105, meals: 613, drinks: 541, plays: 601 });
    expect(phone.session.real.walletBalance()).toBe(WELCOME + 3 - PRICE);

    // Once the tablet has the January game too, its own record shows the same dollars and piece, before any sync.
    expect((await tablet.session.real.flushDurable()).ok).toBe(true);
    const updated = await signedIn('tablet', 'january', cloud, tabletItself);
    expect(createShop().read(updated.session)).toMatchObject({ balance: WELCOME + 3 - PRICE, owned: { [PIECE]: 1 } });
    await updated.sync();
    expect(doc()).toEqual(settled);
    expect(createShop().read(updated.session)).toMatchObject({ balance: WELCOME + 3 - PRICE, owned: { [PIECE]: 1 } });
  });

  it('keeps every count when the device on the release before writes the first record', async () => {
    const { cloud, doc } = online();
    const tablet = await signedIn('tablet', 'before', cloud);
    tablet.care('meal');
    await tablet.sync();
    expect(doc()).toMatchObject({ schema: 1 });
    const phone = await signedIn('phone', 'january', cloud);
    phone.care('drink');
    await phone.sync();
    await tablet.sync();
    tablet.care('play');
    await tablet.sync();
    expect(doc()).toMatchObject({ schema: 2, earned: 1, dogs: { 'dog-a': { meals: 1, drinks: 1, plays: 1, bond: expect.any(Number) } } });
  });
});

it('an empty save is still the same small record the December game writes', () => {
  expect(Object.keys(emptySave('phone', 'january', 1)).sort()).toEqual(Object.keys(december).sort());
});
