import { describe, expect, expectTypeOf, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { startToy, startWater } from './plan';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import type { Intent, SimContext, SimEvent, World } from './types';
import { createWorld, stepWorld } from './world';

const water: Intent = { kind: 'serve-water' };
const toss = (toy: 'ball' | 'rope'): Intent => ({ kind: 'toss-toy', toy, to: { x: 0.5, z: -0.6 } });

/** Count when care happens, including any care the dogs chose on their own. */
function visit(start: World, ctx: SimContext, seconds: number, inputs: Record<number, readonly Intent[]>) {
  const moments: number[] = [];
  const run = runFor(start, ctx, seconds, ({ tick }) => inputs[tick] ?? [], (_, next) => {
    if (!next.playerCare) return;
    expect(next.playerCare).toBe(1);
    expect(next.events.some((e) => e.kind === 'care')).toBe(true);
    moments.push(next.tick);
  });
  // Re-run the same visit with the optional wallet. Every event it receives must correspond
  // to an action already counted for the invitation. The visits themselves stay identical.
  const on = { ...ctx, features: { ...ctx.features, 'economy.wallet': 'on' as const } };
  const counted: number[] = [];
  const replay = runFor(start, on, seconds, ({ tick }) => inputs[tick] ?? [], (_, next) => {
    const list = next.playerCareKinds;
    if (!list || list.length !== (next.playerCare ?? 0)) throw new Error('Check the care list for this step');
    for (const event of list) {
      expect(next.events).toContainEqual(event);
      counted.push(next.tick);
    }
  });
  expect(counted).toEqual(moments);
  expect(replay.events).toEqual(run.events);
  return { moments, care: run.events.filter((e) => e.kind === 'care').map((e) => e.what) };
}

describe('care started by the player', () => {
  it('can identify the care kind and recipient for each completed player action', () => {
    type Care = Extract<SimEvent, { kind: 'care' }>;
    expectTypeOf<World['playerCareKinds']>().toEqualTypeOf<readonly Care[] | undefined>();
    const ctx = fakeContext([fakePack('a')]);
    const w = createWorld(ctx, { seed: 1, roster: ['a'] });
    expect(w.playerCareKinds).toBeUndefined();
  });

  it('keeps the ordered list on just the step when each stroke begins', () => {
    const packs = [fakePack('a'), fakePack('b')];
    const ctx = fakeContext(packs, { features: { 'economy.wallet': 'on' } });
    const off = fakeContext(packs, { features: { 'economy.wallet': 'off' } });
    const initial = createWorld(ctx, { seed: 3, roster: ['a', 'b'] });
    const strokes: Intent[] = ['b', 'a'].map((dog) => ({ kind: 'pet', dog, phase: 'start', region: 'back', strokeSpeed: 45 }));
    const next = stepWorld(initial, strokes, ctx);
    expect(next.playerCare).toBe(2);
    expect(next.playerCareKinds).toEqual([
      { kind: 'care', dog: 'b', what: 'pet' },
      { kind: 'care', dog: 'a', what: 'pet' },
    ]);
    expect(stepWorld(next, [], ctx).playerCareKinds).toEqual([]);
    expect(next.playerCareKinds).toHaveLength(2);
    expect(stepWorld(next, [], off)).not.toHaveProperty('playerCareKinds');
    const unchanged = stepWorld(initial, strokes, off);
    expect(unchanged).toEqual(stepWorld(initial, strokes, fakeContext(packs)));
    expect(unchanged).not.toHaveProperty('playerCareKinds');
    expect(next).toEqual({ ...unchanged, playerCareKinds: next.playerCareKinds });
  });

  it('keeps the two solo games from the opening visit out of the offer', () => {
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((pack) => pack.id);
    const start = createWorld(ctx, { seed: 1, roster });
    const hello: Intent[] = roster.map((dog) => ({ kind: 'call', dog }));
    const quiet = visit(start, ctx, 90, { 0: hello });
    expect(quiet.care).toEqual(['play', 'play']);
    expect(quiet.moments).toEqual([]);
    const meal = visit(start, ctx, 26, { 0: hello, 180: [{ kind: 'serve-food', food: 'salmon' }] });
    expect(meal.care).toEqual(['meal', 'play']);
    expect(meal.moments).toHaveLength(1);
  });

  it('counts one pour when two dogs come for water and keeps both drinks', () => {
    const ctx = fakeContext([fakePack('a'), fakePack('b', 'picky')]);
    const w = createWorld(ctx, { seed: 13, roster: ['a', 'b'] });
    const dogs = Object.fromEntries(w.order.map((id) => {
      const dog = w.dogs[id];
      return [id, { ...dog, wants: { ...dog.wants, drink: 0.6 } }];
    }));
    const run = visit({ ...w, dogs }, ctx, 20, { 0: [water] });
    expect(run.care).toEqual(['drink', 'drink']);
    expect(run.moments).toHaveLength(1);
  });

  it('topping up while a dog is already walking to water keeps the visit its own', () => {
    const ctx = fakeContext([fakePack('a')]);
    const w = createWorld(ctx, { seed: 13, roster: ['a'] });
    const dog = w.dogs.a as SimDog;
    const a = { ...dog, wants: { ...dog.wants, drink: 0.6 }, mind: { ...dog.mind, routine: startWater(0) } };
    const run = visit({ ...w, dogs: { a } }, ctx, 8, { 1: [water] });
    expect(run.care).toEqual(['drink']);
    expect(run.moments).toEqual([]);
  });

  it('keeps a second throw for after the first game, including play away from the hand', () => {
    const ctx = fakeContext([fakePack('a')]);
    const w = createWorld(ctx, { seed: 5, roster: ['a'] });
    const run = visit(w, ctx, 28, { 0: [toss('ball')], 120: [toss('rope')] });
    expect(run.care).toEqual(['play', 'play']);
    expect(run.moments).toHaveLength(2);
  });

  it('a throw during a chase counts once and a later game with the same toy stays separate', () => {
    const ctx = fakeContext([fakePack('a')]);
    const w = createWorld(ctx, { seed: 1, roster: ['a'] });
    const dog = w.dogs.a as SimDog;
    const a = { ...dog, mind: { ...dog.mind, routine: startToy(0, 'ball', true, null) } };
    const run = visit({ ...w, dogs: { a } }, ctx, 75, { 0: [toss('ball')] });
    expect(run.care).toEqual(['play', 'play']);
    expect(run.moments).toHaveLength(1);
  });
});
