import { describe, expect, it } from 'vitest';
import type { DogPack } from '../dogs/types';
import type { SimDog } from './state';
import { fakeContext, fakePack, randomPlay, runFor } from './testing';
import type { Intent, World } from './types';
import { createWorld } from './world';

/**
 * Packs that leave the optional meal fit out keep their recorded behaviour step for step. The
 * fingerprints below were recorded from the sim as it was before bowls learned the meal fit (the
 * same runs on the committed tree give the same values), so any drift in the default path shows
 * here. A fingerprint covers what the engine and the player see of every dog on every step
 * (position, heading, speed, action, posture, mood, gaze, wants, held toy), the bowls, the toys and
 * every event; the brain's private notes are left out on purpose. A deliberate change to how every
 * dog behaves records them again and says so in its PR.
 *
 * Recorded again on purpose once (2026-12-16): the runs with two or three dogs changed when dogs
 * began keeping their oriented footprints apart (footprint.ts), so they now give each other's long
 * bodies room and walk round them differently; three of them again the same day, when a hold beside
 * another dog (a turn on the spot it cannot make yet, stepping to and fro in one place, a glide into
 * a meal pose) began to end the routine in time, and steering stopped swapping its way round a body
 * with every small turn. A dog alone had no neighbour to keep clear of then, so the single-dog runs
 * were unchanged and matched the values recorded before the meal fit.
 *
 * The two random-play runs were recorded again on purpose (2026-12-17) when a toss learned to keep
 * clear of every dog (tossPath.ts): several of their tosses used to fly straight across a dog, and
 * now take a clear way to clear floor instead, while dogs keep clear of a toy in the air. With the tosses
 * left out, both runs give exactly the same steps as before the change, so nothing else moved.
 *
 * Recorded again on purpose (2026-12-17, the toss audit): four runs changed, for two reasons and no
 * others. (1) A toy lying on the floor is now a small body every dog but the one fetching it walks
 * round (tossPath restingToyBodies), and the favourite toys lie by the basket from the start, so a
 * dog whose way passes them steps round them: 'a food lover at the bowl', 'two food lovers take
 * turns' and 'three dogs in random play, seed 2'. With that one change switched off, those three give
 * exactly the values recorded before, and the other runs never pass close to a toy. (2) A toss now
 * leaves the player's hand on a three-dimensional arc and a dog watches the toy itself (glance at the
 * toy, a turn to face it, a curious moment): both random-play runs. With their tosses left out (and
 * the toys lying still, as in (1)), both give exactly the same steps as before this change.
 *
 * Recorded again on purpose (2026-12-17, the review of the toss audit): only the two random-play
 * runs changed, both through their tosses: a toss is judged in the player's own view; a toy lying in
 * view hops from where it lies or rolls back to the hand first; a dog keeps out of the player's line
 * of sight to a tossed toy until a little after it lands; a dog held up beside a toy noses it aside
 * rather than stepping over it, and one already over a toy may only step off it; and a dog that
 * turned round to watch a toss turns back to the player. The six runs without tosses give exactly
 * the values recorded before.
 */

/** A small, stable 53-bit string hash (cyrb53), enough to tell two traces apart. */
function hash(text: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const seen = (w: World): unknown => ({
  t: w.t,
  bowls: w.bowls,
  toys: w.toys,
  events: w.events,
  dogs: w.order.map((id) => {
    const d = w.dogs[id] as SimDog;
    return [id, d.pos, d.heading, d.speed, d.action, d.actionStartedAt, d.posture, d.posturePhase, d.mood, d.lookAt, d.wants, d.attentive, d.holding, d.petting];
  }),
});

function trace(
  packs: readonly DogPack[],
  seed: number,
  seconds: number,
  intents: (w: World) => readonly Intent[],
  start: (w: World) => World = (w) => w,
): string {
  const ctx = fakeContext(packs);
  let running = '';
  let steps = 0, meals = 0, drinks = 0;
  runFor(start(createWorld(ctx, { seed, roster: packs.map((p) => p.id) })), ctx, seconds, intents, (_, next) => {
    running = hash(running + JSON.stringify(seen(next)));
    steps++;
    meals += next.events.filter((e) => e.kind === 'eat').length;
    drinks += next.events.filter((e) => e.kind === 'drink').length;
  });
  // Steps, meals and drinks are spelled out, so a reader sees each run does what its name says.
  return `${steps} steps, ${meals} meals, ${drinks} drinks: ${running}`;
}

const onFirstStep = (intents: readonly Intent[]) => {
  let sent = false;
  return (): readonly Intent[] => {
    if (sent) return [];
    sent = true;
    return intents;
  };
};

/** Every dog a little thirsty, so fresh water draws them over. */
const thirsty = (w: World): World => ({
  ...w,
  dogs: Object.fromEntries(w.order.map((id) => {
    const d = w.dogs[id] as SimDog;
    return [id, { ...d, wants: { ...d.wants, drink: 0.6 } }];
  })),
});

const trio = (): DogPack[] => [fakePack('a', 'picky'), fakePack('b', 'food-lover'), fakePack('c', 'steady')];

const RUNS: Record<string, () => string> = {
  'a food lover at the bowl, seed 3': () => trace([fakePack('a', 'food-lover')], 3, 16, onFirstStep([{ kind: 'serve-food', food: 'kibble' }])),
  'a picky dog passes, seed 7': () => trace([fakePack('a', 'picky')], 7, 14, onFirstStep([{ kind: 'serve-food', food: 'kibble' }])),
  'two food lovers take turns, seed 11': () =>
    trace([fakePack('a', 'food-lover'), fakePack('b', 'food-lover')], 11, 20, onFirstStep([{ kind: 'serve-food', food: 'kibble' }])),
  'fresh water for a dog not yet thirsty, seed 29': () => trace([fakePack('a', 'steady')], 29, 14, onFirstStep([{ kind: 'serve-water' }])),
  'a thirsty dog drinks, seed 29': () => trace([fakePack('a', 'steady')], 29, 14, onFirstStep([{ kind: 'serve-water' }]), thirsty),
  'two thirsty dogs take turns, seed 13': () =>
    trace([fakePack('a', 'steady'), fakePack('b', 'picky')], 13, 20, onFirstStep([{ kind: 'serve-water' }]), thirsty),
  'three dogs in random play, seed 5': () => trace(trio(), 5, 60, randomPlay(77, ['a', 'b', 'c'])),
  'three dogs in random play, seed 2': () => trace(trio(), 2, 60, randomPlay(62, ['a', 'b', 'c'])),
};

/** Recorded before the meal fit (again with the footprints, the clear tosses and the toss audit, as above); a pack without one must reproduce these exactly. */
const RECORDED: Record<string, string> = {
  'a food lover at the bowl, seed 3': '960 steps, 1 meals, 0 drinks: 149egptch4',
  'a picky dog passes, seed 7': '840 steps, 0 meals, 0 drinks: loa4a79okf',
  'two food lovers take turns, seed 11': '1200 steps, 1 meals, 0 drinks: 24l8igzr8qp',
  'fresh water for a dog not yet thirsty, seed 29': '840 steps, 0 meals, 0 drinks: 1dnmmndsmr9',
  'a thirsty dog drinks, seed 29': '840 steps, 0 meals, 1 drinks: 2cjj5ts7ov6',
  'two thirsty dogs take turns, seed 13': '1200 steps, 0 meals, 2 drinks: kvk55jqpy',
  'three dogs in random play, seed 5': '3600 steps, 5 meals, 0 drinks: 3k4c8rzxml',
  'three dogs in random play, seed 2': '3600 steps, 0 meals, 0 drinks: 1g26zu1z2rw',
};

describe('packs without a meal fit behave exactly as before', () => {
  it.each(Object.keys(RUNS))('%s', (name) => {
    expect(RUNS[name]!(), name).toBe(RECORDED[name]);
  });
});
