import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEvents } from '../save/apply';
import { openSaveStore } from '../save/store';
import type { SaveV1 } from '../save/types';
import { createSaveSession } from './saveSession';

const writer = { device: 'device-a', build: 'build-1', now: () => 1_000 };
const feed = (s: SaveV1): SaveV1 => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 1_000);
const meals = (s: SaveV1): number => s.dogs['dog-a']?.meals ?? 0;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('the session save', () => {
  it('writes the real save until a cheat moves it to the sandbox', async () => {
    const session = createSaveSession(await openSaveStore('main', { ...writer, writeDelayMs: 5 }), writer);
    session.active().update(feed);
    expect(session.inSandbox()).toBe(false);
    expect(meals(session.real.current())).toBe(1);

    session.enterSandbox();
    session.enterSandbox();
    expect(session.inSandbox()).toBe(true);
    expect(meals(session.active().current())).toBe(1);
    session.active().update(feed);
    session.active().update(feed);
    expect(meals(session.active().current())).toBe(3);
    expect(meals(session.real.current())).toBe(1);

    await session.real.flush();
    const again = await openSaveStore('main', writer);
    expect(meals(again.current())).toBe(1);
  });

  it('resets the sandbox to the real progress, leaving the real save alone', async () => {
    const session = createSaveSession(await openSaveStore('main', writer), writer);
    session.active().update(feed);
    session.resetSandbox();
    expect(session.inSandbox()).toBe(false);
    session.enterSandbox();
    session.active().update(feed);
    session.resetSandbox();
    expect(meals(session.active().current())).toBe(1);
    expect(meals(session.real.current())).toBe(1);
  });

  it('loads a copy into the real save, and into the sandbox too while one is in use', async () => {
    const source = await openSaveStore('preview', writer);
    source.update(feed);
    source.update(feed);
    const text = await source.exportBlob().text();

    const session = createSaveSession(await openSaveStore('main', writer), writer);
    session.enterSandbox();
    expect(await session.importText(text)).toBe(true);
    expect(meals(session.real.current())).toBe(2);
    expect(meals(session.active().current())).toBe(2);
    expect(await session.importText('not a copy')).toBe(false);
  });

  it('joins a save from elsewhere into the real save and the sandbox, and writes nothing when it adds nothing', async () => {
    const session = createSaveSession(await openSaveStore('main', { ...writer, writeDelayMs: 5 }), writer);
    session.active().update(feed);
    await session.real.flush();
    const before = session.real.current();
    expect(session.mergeIn(before)).toBe(false);
    expect(session.real.current()).toBe(before);
    expect(session.real.status.value).toBe('saved');

    session.enterSandbox();
    session.active().update(feed);
    const elsewhere = feed(feed(feed(before)));
    expect(session.mergeIn(elsewhere)).toBe(true);
    expect(meals(session.real.current())).toBe(4);
    expect(meals(session.active().current())).toBe(4);
    expect(session.mergeIn(elsewhere)).toBe(false);
  });
});
