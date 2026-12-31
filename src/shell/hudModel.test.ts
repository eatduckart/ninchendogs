import { describe, expect, it } from 'vitest';
import { ITEM_IDS } from '../game/ids';
import { createWorld } from '../sim/world';
import { fakeContext, fakePack } from '../sim/testing';
import type { World } from '../sim/types';
import { BOOTING_HUD, chipsFor, patchHud, pendingToysFor } from './hudModel';

const packs = [fakePack('dog-a', 'picky'), fakePack('dog-b', 'food-lover')];
const ctx = fakeContext(packs);
const world = createWorld(ctx, { seed: 7, roster: ['dog-b', 'dog-a'] });

const withDog = (w: World, id: string, patch: Partial<World['dogs'][string]>): World =>
  ({ ...w, dogs: { ...w.dogs, [id]: { ...w.dogs[id], ...patch } } });

describe('HUD chips', () => {
  it('lists the dogs at home in roster order, from their packs', () => {
    const chips = chipsFor(world, ctx.packs, (pack) => pack.defaultOutfit);
    expect(chips.map((c) => [c.id, c.name])).toEqual([['dog-b', 'Test dog-b'], ['dog-a', 'Test dog-a']]);
    expect(chips.every((c) => c.want === null && c.mood === 'content' && c.outfit === 'none' && c.holding === null)).toBe(true);
  });

  it("carries the pack's identity mark, or null when the pack has none", () => {
    const marked = fakeContext([fakePack('dog-a', 'picky', { mark: { url: '/dogs/dog-a/mark.webp?v=1' } }), packs[1]]);
    const chips = chipsFor(world, marked.packs, (pack) => pack.defaultOutfit);
    expect(chips.map((c) => [c.id, c.mark])).toEqual([['dog-b', null], ['dog-a', '/dogs/dog-a/mark.webp?v=1']]);
  });

  it('names a want only once it is noticeable (for the screen-reader description alone)', () => {
    const ready = withDog(world, 'dog-a', { wants: { ...world.dogs['dog-a'].wants, snack: 0.6 } });
    expect(chipsFor(ready, ctx.packs, () => 'none').find((c) => c.id === 'dog-a')?.want).toBe('snack');
  });
});

it('shows waiting toy choices once in picker order, with a pickup taking precedence', () => {
  const asked = { to: { x: 1, z: 0 }, camera: null, tryAt: 1, until: 2 };
  const still = { pos: { x: 0, z: 0 }, inFlight: null, heldBy: null };
  const toys: World['toys'] = {
    ...world.toys,
    ball: { ...still, asked },
    macaron: { ...still, asked, heldBy: 'dog-a' },
  };
  expect(pendingToysFor({ toys }, (toy) => toy === 'rope' || toy === 'macaron')).toEqual(['ball', 'rope']);
  expect(pendingToysFor({ toys }, (toy) => toy === 'ball')).toEqual(['ball']);
});

describe('patchHud', () => {
  const chips = chipsFor(world, ctx.packs, () => 'none');
  const ready = patchHud(BOOTING_HUD, { phase: 'ready', dogs: chips });
  const owned = { 'linen-box': 1, 'book-stack': 0, 'low-shelf': 2, 'striped-runner': 0, 'round-weave': 3 };

  it('keeps a shop reading across other updates and lets the caller clear it', () => {
    const shop = { visit: 7, balance: 0, owned };
    const open = patchHud(ready, { shop });
    expect(open.shop).toEqual(shop);
    expect(patchHud(open, { careMoments: 1 }).shop).toBe(open.shop);
    const waiting = patchHud(open, { shop: { ...shop, balance: null } });
    expect(waiting.shop?.balance).toBeNull();
    expect(patchHud(waiting, { shop }).shop?.balance).toBe(0);
    const cleared = patchHud(waiting, { shop: null });
    expect(cleared.shop).toBeNull();
    expect(patchHud(cleared, { shop: null })).toBe(cleared);
  });

  it('reuses an arranging view only while nothing in it changed, and clears it on null', () => {
    const arranging = {
      stored: [{ item: 'linen-box', count: 1 }], room: [{ piece: 'low-shelf', copy: 1 }],
      held: { piece: 'low-shelf', copy: 1, inRoom: true, canPutAway: true, place: { number: 1, of: 2 } }, note: null,
    } as const;
    const open = patchHud(ready, { arranging, canArrange: true });
    expect(open).toMatchObject({ arranging, canArrange: true });
    expect(patchHud(open, { arranging: structuredClone(arranging) })).toBe(open);
    expect(patchHud(open, { careMoments: 1 })).toMatchObject({ arranging, canArrange: true });
    const moved = { ...arranging, held: { ...arranging.held, place: { number: 2, of: 2 } } };
    expect(patchHud(open, { arranging: moved }).arranging).toBe(moved);
    const done = patchHud(open, { arranging: null });
    expect(done.arranging).toBeNull();
    expect(patchHud(done, { arranging: null })).toBe(done);
    const reloaded = patchHud(done, { canArrange: false });
    expect(reloaded.canArrange).toBe(false);
    expect(patchHud(reloaded, { canArrange: false })).toBe(reloaded);
  });

  it('reads an absent arranging view as none, so a home that is never arranged keeps its HUD', () => {
    expect(ready).not.toHaveProperty('arranging', null);
    expect(patchHud(ready, { arranging: null })).toBe(ready);
    expect(patchHud(ready, { canArrange: false })).toBe(ready);
  });

  it('reuses a shop reading only for the same visit, balance and counts', () => {
    const shop = { visit: 7, balance: 12, owned };
    const open = patchHud(ready, { shop });
    const copy = { ...shop, owned: { ...owned } };
    expect(patchHud(open, { shop: copy })).toBe(open);
    expect(patchHud(open, { shop: copy, caption: 'A line.' }).shop).toBe(open.shop);
    expect(patchHud(open, { shop: { ...copy, visit: 8 } }).shop?.visit).toBe(8);
    expect(patchHud(open, { shop: { ...copy, balance: 9 } }).shop?.balance).toBe(9);
    for (const id of ITEM_IDS) {
      const changed = { ...owned, [id]: 4 };
      expect(patchHud(open, { shop: { ...copy, owned: changed } }).shop?.owned).toEqual(changed);
    }
  });

  it('carries room choices and can clear a close-up without changing the roster', () => {
    expect(ready.closeUp).toBeNull();
    const features = { 'home.closeUp': 'close-up' } as const;
    const close = patchHud(ready, { features, closeUp: 'dog-a' });
    expect(close.closeUp).toBe('dog-a');
    expect(close.features).toBe(features);
    expect(patchHud(close, { features, closeUp: 'dog-a' })).toBe(close);
    expect(patchHud(close, { caption: 'A line.' }).closeUp).toBe('dog-a');
    const room = patchHud(close, { closeUp: null });
    expect(room.closeUp).toBeNull();
    expect(room.features).toBe(features);
    expect(room.dogs).toBe(ready.dogs);
  });

  it('carries the water level for focus without a caption or a redraw within the same level', () => {
    expect(ready.waterLevel).toBeNull();
    let hud = ready;
    for (const waterLevel of ['full', 'partway', 'low', 'full', null] as const) {
      const next = patchHud(hud, { waterLevel });
      expect(next.waterLevel).toBe(waterLevel);
      expect(next.caption).toBeNull();
      expect(next.dogs).toBe(ready.dogs);
      expect(patchHud(next, { waterLevel })).toBe(next);
      expect(patchHud(next, { careMoments: 1 }).waterLevel).toBe(waterLevel);
      hud = next;
    }
  });

  it('hands back the same model when nothing visible changed', () => {
    expect(patchHud(ready, { dogs: chipsFor(world, ctx.packs, () => 'none') })).toBe(ready);
    // Attentive moves continuously; the HUD only sees steps a player could notice.
    const nudged = withDog(world, 'dog-a', { attentive: 0.001 });
    expect(patchHud(ready, { dogs: chipsFor(nudged, ctx.packs, () => 'none') })).toBe(ready);
  });

  it('keeps the same dogs array when only the caption changes', () => {
    const next = patchHud(ready, { caption: 'A line.', dogs: chipsFor(world, ctx.packs, () => 'none') });
    expect(next).not.toBe(ready);
    expect(next.dogs).toBe(ready.dogs);
    expect(patchHud(next, { caption: null }).caption).toBeNull();
  });

  it('carries the care moments count, and keeps the same model while it is unchanged', () => {
    expect(BOOTING_HUD.careMoments).toBe(0);
    expect(patchHud(ready, { careMoments: 0 })).toBe(ready);
    const two = patchHud(ready, { careMoments: 2 });
    expect(two.careMoments).toBe(2);
    expect(two.dogs).toBe(ready.dogs);
    expect(patchHud(two, { caption: 'A line.' }).careMoments).toBe(2);
  });

  it('keeps pending toys across updates and responds when a different toy waits', () => {
    const first = patchHud(ready, { pendingToys: ['ball'] });
    expect(first.pendingToys).toEqual(['ball']);
    expect(patchHud(first, { pendingToys: ['ball'] })).toBe(first);
    expect(patchHud(first, { caption: 'A line.' }).pendingToys).toBe(first.pendingToys);
    const next = patchHud(first, { pendingToys: ['rope'] });
    expect(next.pendingToys).toEqual(['rope']);
    expect(patchHud(next, { pendingToys: [] }).pendingToys).toEqual([]);
  });

  it('takes a new roster only when a name or mark changes', () => {
    const roster = [{ id: 'dog-a', name: 'Test dog-a', mark: null }];
    const withRoster = patchHud(ready, { roster });
    expect(patchHud(withRoster, { roster: [{ id: 'dog-a', name: 'Test dog-a', mark: null }] })).toBe(withRoster);
    const marked = patchHud(withRoster, { roster: [{ id: 'dog-a', name: 'Test dog-a', mark: '/dogs/dog-a/mark.webp?v=1' }] });
    expect(marked.roster[0].mark).toBe('/dogs/dog-a/mark.webp?v=1');
  });

  it('takes new chips when a mood or a want changes, so the screen-reader description stays current', () => {
    const happy = withDog(world, 'dog-b', { mood: 'happy' });
    const moved = patchHud(ready, { dogs: chipsFor(happy, ctx.packs, () => 'none') });
    expect(moved.dogs).not.toBe(ready.dogs);
    expect(moved.dogs[0].mood).toBe('happy');
    const wanting = withDog(world, 'dog-b', { wants: { ...world.dogs['dog-b'].wants, snack: 0.6 } });
    expect(patchHud(ready, { dogs: chipsFor(wanting, ctx.packs, () => 'none') }).dogs[0].want).toBe('snack');
  });

  it('takes new chips when an outfit changes', () => {
    const next = patchHud(ready, { dogs: chipsFor(world, ctx.packs, () => 'seasonal') });
    expect(next.dogs).not.toBe(ready.dogs);
    expect(next.dogs[0].outfit).toBe('seasonal');
  });
});
