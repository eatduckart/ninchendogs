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
 * with every small turn. A dog alone has no neighbour to keep clear of, so the single-dog runs are
 * unchanged and still match the values recorded before the meal fit. Once more (2026-12-18), the
 * picky dog's run alone: sitting hopefully just in front of the player's place after passing on the
 * food, a dog now faces out toward the viewer (plan.ts viewerPoint) rather than turning on the spot to
 * the player's place a hand's width away, so it sits a moment sooner with a slightly different heading;
 * only its heading, action, posture and posture phase differ, from 5.77 s on. The same day, a dog that
 * comes over to sit with the player likewise faces out toward the viewer, so the runs where that
 * happens were recorded again: two thirsty dogs (one comes over to the player afterwards) and both
 * random-play runs, whose later choices follow from those headings (seed 5 now has six meals, one more).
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

/** Recorded before the meal fit (the multi-dog runs again with the footprints); a pack without one must reproduce these exactly. */
const RECORDED: Record<string, string> = {
  'a food lover at the bowl, seed 3': '960 steps, 1 meals, 0 drinks: gh7eq2hgbd',
  'a picky dog passes, seed 7': '840 steps, 0 meals, 0 drinks: i42m9obpjy',
  'two food lovers take turns, seed 11': '1200 steps, 1 meals, 0 drinks: 27k7gqj3x5b',
  'fresh water for a dog not yet thirsty, seed 29': '840 steps, 0 meals, 0 drinks: 1dnmmndsmr9',
  'a thirsty dog drinks, seed 29': '840 steps, 0 meals, 1 drinks: 2cjj5ts7ov6',
  'two thirsty dogs take turns, seed 13': '1200 steps, 0 meals, 2 drinks: 1pqpmfp1zdx',
  'three dogs in random play, seed 5': '3600 steps, 6 meals, 0 drinks: 26rznfmgbuj',
  'three dogs in random play, seed 2': '3600 steps, 1 meals, 0 drinks: ugyhgcd3lq',
};

describe('packs without a meal fit behave exactly as before', () => {
  it.each(Object.keys(RUNS))('%s', (name) => {
    expect(RUNS[name]!(), name).toBe(RECORDED[name]);
  });
});
