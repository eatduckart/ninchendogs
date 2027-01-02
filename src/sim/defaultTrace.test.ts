import { describe, expect, it } from 'vitest';
import type { DogPack } from '../dogs/types';
import { buildLayout } from '../scenes/home/arrangement';
import type { SimDog } from './state';
import { fakeContext, fakePack, randomPlay, runFor } from './testing';
import type { Intent, SimContext, World } from './types';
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
 * G4, 2026-12-19. A full bowl now gets a caption and an available dog can look at the bowl.
 * The five traces with water changed only by those refill events and 20 gaze samples in
 * seed 5. The three meal traces are unchanged.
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
 *
 * Recorded again on purpose (2026-12-17, the fixes from the review of the recorded tosses): all eight
 * runs changed. The single-dog runs first part where a dog turns to face the player: it now faces the
 * camera (the player stands at the front of the room, the camera behind and above), so a dog sitting
 * or looking at the player is seen face on rather than turned a little aside ('a picky dog passes'
 * at 5.8 s, 'fresh water for a dog not yet thirsty' at 5.7 s); and 'a food lover at the bowl' first
 * parts at 10.5 s walking past the favourite toys, which now lie far enough apart from the start never
 * to lie into each other, and a toy lying out now only pushes a dog heading toward it. The runs with
 * two or three dogs also give each dog's head room round the other dogs (footprint.ts headSpace),
 * let a dog turn round the long way past another's head, and stand rather than walk on the spot when
 * held up; the random-play runs change through their tosses as well: a dog not fetching watches the
 * toss (Mind.tossWatch), a toss is judged against the dogs' outlines on screen, the furniture and the
 * other toys, waits for room or is said to have no room, rolls or slides along the floor without
 * turning over, and a toy is set down clear of the muzzle. Steps, meals and drinks are unchanged, but
 * for 'three dogs in random play, seed 2', where one meal is now eaten (none was before; the dogs are
 * in different places by the time food is served).
 *
 * Recorded again on purpose (2026-12-18, the fixes from the review of those fixes): four runs changed,
 * and the four single-dog runs give exactly the values recorded before. 'two food lovers take turns'
 * and 'two thirsty dogs take turns' differ only in where a dog looks (every step is the same apart from
 * the gaze, compared step by step against the tree before this change): a dog getting up from sitting
 * or lying with somewhere to go now looks where it is going, or straight ahead, where its gaze was left
 * empty and its head to its rising clip (first at 14.87 s and 3.50 s). Both random-play runs first part
 * at their first toss (9.28 s and 9.03 s): a dog busy with something of its own at a toss now watches
 * from where it is if that is over before the toy is down (Mind.tossWatch after), and every dog keeps out
 * of the floor where it would be seen under, behind or in front of a toy still in the air (toyBodies
 * flightSightBodies), the dog fetching it until it is nearly down (seed 5 also noses a toy aside later
 * in the run, now stepping up to it and meeting it with its nose, Mind.nudge). Steps and drinks are
 * unchanged; 'three dogs in random play' now eats 4 meals for seed 5 (5 before) and none for
 * seed 2 (1 before), the dogs being elsewhere by the time food is served.
 *
 * On main the same day (2026-12-18, G8 round 2), the picky dog's run alone, then two thirsty dogs and both
 * random-play runs, were recorded again when a dog sitting just in front of the player's place began
 * facing out toward the viewer (plan.ts viewerPoint) rather than the player's place a hand's width away.
 * This branch already faced the viewer whenever a dog faces the player (body.ts faceHeading), so joining
 * the two (2026-12-18) changes no step here: every run gives exactly this branch's values, checked step by
 * step against the branch before the join.
 *
 * Recorded again on purpose (2026-12-18, tosses, toys and fetch after round 3's recordings): three runs
 * changed, and the other five give exactly the values recorded before (compared step by step against the
 * tree before this change). 'two food lovers take turns' first parts at 15.68 s and 'three dogs in random
 * play, seed 5' at 2.47 s, only in which clip shows: a dog held up and all but still on its way (slower
 * than 2 cm/s for half a second, or stepping to and fro within a few centimetres) now shows its idle,
 * never a walk or trot on the spot (body.ts). 'three dogs in random play, seed 2' first parts at 0.80 s,
 * as a dog sets off after the ball: it now heads for the side of the toy it can stand at to pick it up
 * (fetch.ts pickupStand), never settles short of it, and goes round what is in its way. Steps and drinks
 * are unchanged; 'three dogs in random play, seed 5' now eats 3 meals (4 before), the dogs being elsewhere
 * by the time food is served.
 *
 * Recorded again on purpose (2026-12-18, spacing between dogs): the four runs with two or three dogs
 * changed, and the four single-dog runs give exactly the values recorded before (compared step by step
 * against the tree before this change). Each dog now keeps its head as drawn clear of the other dogs
 * (footprint.ts headSpace: a second capsule from its middle out to where its head reaches, as wide as the
 * head with its ears; for these test packs, which have no DogPack.head, the head reaches 6 cm past the nose
 * and three quarters of the radius to either side), so steering eases dogs apart a little differently from
 * the first steps: 'two food lovers take turns' and 'two thirsty dogs take turns' first part at 0.02 s (the
 * second dog's speed as the two set off side by side), both random-play runs at 0.80 s (the first dog's
 * trot past the others). Held up right against another dog, a dog now goes round, steps calmly back, or lets
 * its goal be within about a second (brain.ts giveWay), and a dog about to put its head down waits for room
 * for it (body.ts waitForRoom). Steps and drinks are unchanged; 'three dogs in random play' now eats 2 meals
 * for seed 5 (3 before) and 2 for seed 2 (none before), the dogs being elsewhere by the time food is served.
 *
 * Recorded again on purpose (2026-12-18, the seated-pose audit): five runs changed, and 'a food lover at the
 * bowl', 'a picky dog passes' and 'fresh water for a dog not yet thirsty' give exactly the values recorded
 * before (compared step by step against the tree before this change). A dog that sits now faces out toward
 * the viewer, turned no more than 45 degrees from it (brain.ts seatedHeading), so a dog waiting its turn at a
 * bowl, watching another dog or sitting where it is turns to a heading nearer the camera before it sits:
 * 'two food lovers take turns' first parts at 1.40 s (the second dog turns a little further before it sits
 * to wait for the bowl), 'two thirsty dogs take turns' at 1.68 s and 'three dogs in random play, seed 5' at
 * 1.32 s (each is already turned near enough, so it sits a little sooner), 'three dogs in random play, seed 2' at 51.53 s (a sit where
 * it stands, now facing 52 rather than 75 degrees round). 'a thirsty dog drinks' first parts at 10.83 s,
 * where a watch now ends after its few seconds (it had a travel allowance of 20 s it never used,
 * routines.ts). A dog also never sits or lies down right against a bowl or the basket (routines.ts
 * restPlace), and sleepy shows only lying down or napping (mood.ts). Steps and drinks are unchanged; 'three
 * dogs in random play, seed 5' now counts 7 meals (2 before): one dog is at the bowl eating while the random
 * play serves food again and again, and every fresh serving it starts on counts.
 *
 * Recorded again on purpose (2026-12-18, toss round 4: the review's fixes and the recorded audits): five
 * runs changed, and 'a food lover at the bowl', 'a picky dog passes' and 'fresh water for a dog not yet
 * thirsty' give exactly the values recorded before (compared step by step against the tree before this
 * change). A dog sitting with nothing else to look at now looks at the player (brain.ts idleGaze), where it
 * was left to its clip's head: 'two food lovers take turns' first parts at 7.73 s, 'a thirsty dog drinks'
 * at 10.83 s and 'two thirsty dogs take turns' at 17.50 s, in each only in what a seated dog looks at. A dog
 * really getting somewhere always shows its gait, and one getting nowhere on its way shows its idle,
 * whatever its goal (body.ts BodyClock.drift and BodyClock.trail): 'three dogs in random play, seed 5'
 * first parts at 2.33 s (a dog rising from a sit to come to the player shows its trot at once, where it slid
 * along in its idle for two frames), and 'three dogs in random play, seed 2' at 3.25 s (a dog rocking on one
 * spot on its way to a toy shows its idle). Steps and drinks are unchanged; 'three dogs in random play,
 * seed 5' now counts 4 meals (7 before), the dogs being elsewhere when the food is served again.
 *
 * Recorded again on purpose (2026-12-18, main's toss round 4 joined with the decided G2 camera): only the
 * two random-play runs changed, and the six others give exactly the values recorded before (compared step
 * by step against main d4db8cf). These tosses bring no camera of their own, so each is judged in the
 * portrait phone's follow framing on the dogs (tossPath tossView), and that framing is now the tuned
 * Follow: nearer the dogs and raised to set them lower, between new near and far ends. 'three dogs in
 * random play, seed 5' first parts at 9.28 s: the ball, which flew from the hand before, finds nothing
 * through the air clear in that nearer view and rolls in along the floor; 'three dogs in random play, seed
 * 2' at 0.85 s: the rope leaves a hand nearer the room (under the nearer camera) for the same landing spot.
 * Steps and drinks are unchanged; seed 5 now counts 5 meals (4 before) and seed 2 none (2 before), the
 * dogs being elsewhere when the food is served.
 *
 * Recorded again on purpose (2026-12-19, servings). Compared step by step with 75c2905, five runs
 * are unchanged. A picky dog now eats after sniffing at 3.07 s (one meal). In random play, seed 5
 * first differs at 2.33 s as a dog keeps heading for food when a neighbour moves, and seed 2 at
 * 25.92 s as a dog remembers its serving after a greeting. Dogs coming out of a greeting or a stroke
 * let a dog already claiming the bowl finish first. These runs count four and two meals respectively
 * (five and zero before), with the same step and drink counts. In seed 5 a call at 6.92 s
 * interrupts a sniff. At 13.17 s the dog remembers the serving after its greeting.
 *
 * Recorded again on purpose (2026-12-19, repeated tosses). Against 5f84535 only random play
 * seed 5 changes, first at 37.48 s when a second request for the ball waits behind the first.
 * The second toss takes a clear path at 41.28 s. The fourth meal now begins at 63.98 s, just
 * beyond the minute recorded here. The extra twelve seconds below cover the end of that meal.
 *
 * Recorded again on purpose (2026-12-21, turning round). The time a dog stands with its back to the
 * viewer now counts across clips (brain.ts Mind.backTurnedFor). Compared step by step, only random play
 * seed 2 changes, first at 51.50 s, where a dog that has been sniffing turns round a little sooner.
 *
 * Recorded again on purpose (2026-12-21, one try at a toy that does not move, for each activity or new call:
 * state.ts Mind.nosed). Only random play seed 2 changes, first at 21.57 s: a dog going to the player lets a toy be.
 *
 * Recorded again on purpose (2026-12-21, turning beside a lying toy: brain.ts TURN_STEP_S). A dog whose turn a
 * toy holds makes it where there is room. Only the two play runs change, each first where a stroked dog's turn
 * is held: seed 5 at 26.95 s and seed 2 at 13.37 s. Seed 5's last serving now starts at 64.15 s and ends at 71.15 s.
 *
 * Recorded again on purpose (2026-12-21, no stalled chase: fetch.ts `reaching`). Only random play seed 2 changes,
 * first at 2.80 s, where a dog within a stretch of its toy turns to it instead of setting off again.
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
  features: SimContext['features'],
  packs: readonly DogPack[],
  seed: number,
  seconds: number,
  intents: (w: World) => readonly Intent[],
  start: (w: World) => World = (w) => w,
  started?: string[],
): string {
  const arrange = features?.['home.arrange'];
  const base = fakeContext(packs, { features });
  const box = { piece: 'linen-box', copy: 1, cell: { x: -4, z: 3 }, turns: 0 } as const;
  const company = { owned: { 'linen-box': { count: 1 } }, radii: packs.map((p) => p.radius) };
  const ctx = { ...base, layout: buildLayout(base.layout, [box], company, features) };
  if (arrange === 'on') expect(ctx.layout.placed).toEqual([box]);
  let running = '';
  let steps = 0, meals = 0, drinks = 0;
  runFor(start(createWorld(ctx, { seed, roster: packs.map((p) => p.id) })), ctx, seconds, intents, (_, next) => {
    running = hash(running + JSON.stringify(seen(next)));
    if (started) {
      for (const event of next.playerCareKinds ?? []) started.push(`${next.tick} ${event.dog} ${event.what}`);
    }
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

const runs = (features?: SimContext['features'], started?: string[]): Record<string, () => string> => ({
  'a food lover at the bowl, seed 3': () => trace(features, [fakePack('a', 'food-lover')], 3, 16, onFirstStep([{ kind: 'serve-food', food: 'kibble' }]), undefined, started),
  'a picky dog sniffs and eats, seed 7': () => trace(features, [fakePack('a', 'picky')], 7, 14, onFirstStep([{ kind: 'serve-food', food: 'kibble' }]), undefined, started),
  'two food lovers take turns, seed 11': () =>
    trace(features, [fakePack('a', 'food-lover'), fakePack('b', 'food-lover')], 11, 20, onFirstStep([{ kind: 'serve-food', food: 'kibble' }]), undefined, started),
  'fresh water for a dog not yet thirsty, seed 29': () => trace(features, [fakePack('a', 'steady')], 29, 14, onFirstStep([{ kind: 'serve-water' }]), undefined, started),
  'a thirsty dog drinks, seed 29': () => trace(features, [fakePack('a', 'steady')], 29, 14, onFirstStep([{ kind: 'serve-water' }]), thirsty, started),
  'two thirsty dogs take turns, seed 13': () =>
    trace(features, [fakePack('a', 'steady'), fakePack('b', 'picky')], 13, 20, onFirstStep([{ kind: 'serve-water' }]), thirsty, started),
  'three dogs in random play, seed 5': () => trace(features, trio(), 5, 60, randomPlay(77, ['a', 'b', 'c']), undefined, started),
  'three dogs in random play, seed 2': () => trace(features, trio(), 2, 60, randomPlay(62, ['a', 'b', 'c']), undefined, started),
});
const RUNS = runs();

// 2026-12-23, round toys to a bowl (brain.ts roundToys, world.ts stepsPast). A dog going to a bowl with toys near its
// way goes round them, or past them in one walk, and one waiting its turn does not settle right by the bowl because of
// toys. Only the runs of random play change, with every set of features. Each first parts at a dog on its way to its
// food (seed 5 at 32.37 s and seed 2 at 39.07 s, the same with practice and with the linen box for seed 2; seed 2 at
// 24.30 s with the steady landing) or to where it waits (seed 5 at 29.38 s with the steady landing and with the linen
// box). No run has fewer meals; three of them have more.
/** Recorded before the meal fit (again with the footprints, the clear tosses, the toss audit and its review, as above); a pack without one must reproduce these exactly. */
const RECORDED: Record<string, string> = {
  'a food lover at the bowl, seed 3': '960 steps, 1 meals, 0 drinks: 107grrb0aun',
  'a picky dog sniffs and eats, seed 7': '840 steps, 1 meals, 0 drinks: 5zdfb1pmjw',
  'two food lovers take turns, seed 11': '1200 steps, 1 meals, 0 drinks: 1vtjrlh2n9r',
  'fresh water for a dog not yet thirsty, seed 29': '840 steps, 0 meals, 0 drinks: 2ble9mthcxt',
  'a thirsty dog drinks, seed 29': '840 steps, 0 meals, 1 drinks: 1e8qgu65l38',
  'two thirsty dogs take turns, seed 13': '1200 steps, 0 meals, 2 drinks: 27hh6gtpkuy',
  // 2026-12-21, turning beside a lying toy. Before: '3600 steps, 3 meals, 0 drinks: 2dyasccz8f3'.
  // 2026-12-23, round toys to a bowl. Before: '3600 steps, 3 meals, 0 drinks: 11n911i9dsw'.
  'three dogs in random play, seed 5': '3600 steps, 3 meals, 0 drinks: 1v7m8pm6q9b',
  // 2026-12-21, turning round. Before: '3600 steps, 2 meals, 0 drinks: 2cbzc4r3g1f'.
  // 2026-12-21, one try at a toy that does not move. Before: '3600 steps, 2 meals, 0 drinks: 1rq6pequz4p'.
  // 2026-12-21, turning beside a lying toy. Before: '3600 steps, 3 meals, 0 drinks: 202hktno40u'.
  // 2026-12-21, no stalled chase. Before: '3600 steps, 3 meals, 0 drinks: 1xx3532quf1'.
  // 2026-12-23, round toys to a bowl. Before: '3600 steps, 2 meals, 0 drinks: 1ljv7zkcf6k'.
  'three dogs in random play, seed 2': '3600 steps, 2 meals, 0 drinks: 2f68om0y254',
};

// G15. The sides, sofa and beds each stand 30 cm further out, and the gap this leaves behind the bowls is closed.
// 2026-12-31, first recorded on main.
const WIDER: Record<string, string> = {
  ...RECORDED,
  'a food lover at the bowl, seed 3': '960 steps, 1 meals, 0 drinks: fngbg3tosq',
  'two food lovers take turns, seed 11': '1200 steps, 1 meals, 0 drinks: 17etn7a4bwu',
  'fresh water for a dog not yet thirsty, seed 29': '840 steps, 0 meals, 0 drinks: 22smyev5v4',
  'two thirsty dogs take turns, seed 13': '1200 steps, 0 meals, 2 drinks: y4jt4g56f8',
  'three dogs in random play, seed 5': '3600 steps, 0 meals, 0 drinks: wo3jz7ypep',
  'three dogs in random play, seed 2': '3600 steps, 2 meals, 0 drinks: dj2r1rg2yv',
};
describe('room to either side', () => {
  it('has at least nine tenths as many meals in busy play, and at most one more serving left once it is quiet', () => {
    const packs = trio(), roster = packs.map((p) => p.id);
    const play = (size: 'today' | 'wider') => {
      const ctx = fakeContext(packs, { features: { 'home.room': size } });
      let meals = 0, left = 0;
      for (let seed = 100; seed < 130; seed++) {
        const minute = runFor(createWorld(ctx, { seed, roster }), ctx, 60, randomPlay(seed + 7, roster));
        meals += minute.events.filter((e) => e.kind === 'eat').length;
        if (runFor(minute.world, ctx, 40).world.bowls.food) left++;
      }
      return { meals, left };
    };
    const usual = play('today'), wider = play('wider');
    expect(usual.meals).toBeGreaterThan(100);
    expect(wider.meals).toBeGreaterThan(usual.meals * 0.9);
    expect(wider.left).toBeLessThanOrEqual(usual.left + 1);
  }, 60_000);

  it.each(Object.keys(RUNS))('%s', (name) => {
    expect(runs({ 'home.room': 'today' })[name]!(), name).toBe(RECORDED[name]);
    expect(runs({ 'home.room': 'wider' })[name]!(), name).toBe(WIDER[name]);
  });
});

describe('packs without a meal fit behave exactly as before', () => {
  it('finishes the last serving after the back-to-back ball requests in seed 5', () => {
    const ctx = fakeContext(trio());
    const roster = ['a', 'b', 'c'];
    const minute = runFor(createWorld(ctx, { seed: 5, roster }), ctx, 60, randomPlay(77, roster));
    expect(minute.world.bowls.food).toBe('kibble');
    const after = runFor(minute.world, ctx, 12);
    expect(after.events.filter((e) => e.kind === 'eat')).toHaveLength(1);
    expect([...minute.events, ...after.events].filter((e) => e.kind === 'eat')).toHaveLength(4);
    expect(after.world.bowls.food).toBeNull();
    expect(after.world.bowls.foodLeft).toBe(0);
  });

  it.each(Object.keys(RUNS))('%s', (name) => {
    expect(RUNS[name]!(), name).toBe(RECORDED[name]);
    const off = { 'play.fetchPractice': 'today', 'play.tossFeel': 'today', 'play.dragToss': 'button', practice: { a: 1, b: 1, c: 1 } } as const;
    expect(runs(off)[name]!(), name).toBe(RECORDED[name]);
    expect(runs({ 'play.dragToss': 'drag' })[name]!(), name).toBe(RECORDED[name]);
    expect(runs({ 'home.arrange': 'off' })[name]!(), name).toBe(RECORDED[name]);
    expect(runs({ 'home.closeUp': 'room' })[name]!(), name).toBe(RECORDED[name]);
    expect(runs({ 'home.closeUp': 'close-up' })[name]!(), name).toBe(RECORDED[name]);
    expect(runs({ 'home.closeUp': 'close-up-expressions' })[name]!(), name).toBe(RECORDED[name]);
  });
});

// 2026-12-22, G24. A drag goes straight from the hand. Ordinary button runs stay as recorded.
it('records a lift from the floor with three dogs', () => {
  const features = { 'play.dragToss': 'drag' } as const;
  const to = { x: -0.6, z: 0.05 };
  const camera = { aspect: 390 / 844, zoom: 1, pan: 0, goal: null };
  const toss = { kind: 'toss-toy', toy: 'ball', to, camera } as const;
  // Recorded with the button from the hand, before a visible ball could be dragged.
  const fromHand = '360 steps, 0 meals, 0 drinks: 1lirwd4d8d5';
  const lift = onFirstStep([{ ...toss, aim: to }]);
  const ball = { pos: { x: 0.55, z: 0.32 }, inFlight: null, heldBy: null };
  expect(trace(features, trio(), 7, 6, lift, w => ({ ...w, toys: { ball } }))).toBe(fromHand);
});

// 2026-12-21, G24. Fully practised, steady timing, then both together.
const practice = { 'play.fetchPractice': 'practice', practice: { a: 1, b: 1, c: 1 } } as const;
const steady = { 'play.tossFeel': 'steady' } as const;
describe.each([
  ['practice', practice, {
    ...RECORDED,
    // 2026-12-21, turning beside a lying toy (first at 26.95 s, as with the switches off). Before: '3600 steps, 3 meals, 0 drinks: 1i9qnw8cny2'.
    // 2026-12-23, round toys to a bowl. Before: '3600 steps, 5 meals, 0 drinks: 6ud7ju5874'.
    'three dogs in random play, seed 5': '3600 steps, 5 meals, 0 drinks: 1ny45zair3',
  }],
  ['steady', steady, {
    ...RECORDED,
    // 2026-12-23, round toys to a bowl. Before: '3600 steps, 4 meals, 0 drinks: attb0lscxv'.
    'three dogs in random play, seed 5': '3600 steps, 5 meals, 0 drinks: 111kcdm7kd8',
    // 2026-12-21, turning round. Before: '3600 steps, 3 meals, 0 drinks: 1jctjmywxin'.
    // 2026-12-21, turning beside a lying toy (first at 12.62 s) and no stalled chase (2.58 s). Before: '3600 steps, 2 meals, 0 drinks: n87zaylenr'.
    // 2026-12-23, round toys to a bowl. Before: '3600 steps, 3 meals, 0 drinks: i2e3isho9l'.
    'three dogs in random play, seed 2': '3600 steps, 3 meals, 0 drinks: mo1znzfttw',
  }],
  ['both', { ...practice, ...steady }, {
    ...RECORDED,
    // 2026-12-23, round toys to a bowl. Before: '3600 steps, 4 meals, 0 drinks: 1e2cyebj83j'.
    'three dogs in random play, seed 5': '3600 steps, 5 meals, 0 drinks: 26awh9q9cmo',
    // 2026-12-21, turning round. Before: '3600 steps, 3 meals, 0 drinks: 7l00ud1qxx'.
    // 2026-12-21, turning beside a lying toy (first at 12.62 s) and no stalled chase (2.58 s). Before: '3600 steps, 2 meals, 0 drinks: n87zaylenr'.
    // 2026-12-23, round toys to a bowl. Before: '3600 steps, 3 meals, 0 drinks: i2e3isho9l'.
    'three dogs in random play, seed 2': '3600 steps, 3 meals, 0 drinks: mo1znzfttw',
  }],
] as const)('fetch and landing with %s', (_, features, recorded) => {
  it.each(Object.keys(RUNS))('%s', (name) => {
    expect(runs(features)[name]!(), name).toBe((recorded as Record<string, string>)[name]);
  });
});

// 2026-12-21, G15. A single linen box at the front left, along the edge of the floor.
// In seed 11 the two dogs making room first take a different step at 10.63 s. The play runs
// first part at a wander at 7.65 s (seed 5) and a toss at 9.77 s (seed 2). Seed 5's last
// serving starts at 77.22 s and finishes at 84.22 s, beyond the recorded minute, covered below.
//
// 2026-12-21, turning round (as above). Only the two play runs change: seed 5 first at 43.78 s, as a dog
// on its way to the bowl stands with its back to the viewer, and seed 2 at 17.98 s, as one stands idle.
// Each turns round a little sooner. The dogs are then elsewhere as food is served, so the meals differ:
// seed 5's last serving starts at 57.68 s and finishes at 64.68 s.
//
// 2026-12-21, turning beside a lying toy (as above). Only play seed 2 changes, first at 48.62 s: a dog with the
// player makes a held turn.
//
// 2026-12-21, no stalled chase (as above): seed 2 changes first at 2.80 s.
const ARRANGED: Record<string, string> = {
  ...RECORDED,
  'two food lovers take turns, seed 11': '1200 steps, 1 meals, 0 drinks: em9k5vwfub',
  // 2026-12-21, turning round. Before: '3600 steps, 0 meals, 0 drinks: x8repbrk45'.
  // 2026-12-23, round toys to a bowl. Before: '3600 steps, 3 meals, 0 drinks: qbmi0m4161'.
  'three dogs in random play, seed 5': '3600 steps, 4 meals, 0 drinks: 1e8gg7otile',
  // 2026-12-21, turning round. Before: '3600 steps, 2 meals, 0 drinks: 21efgejq8b9'.
  // 2026-12-21, turning beside a lying toy. Before: '3600 steps, 1 meals, 0 drinks: ujzj1208d4'.
  // 2026-12-21, no stalled chase. Before: '3600 steps, 1 meals, 0 drinks: d7g800ac83'.
  // 2026-12-23, round toys to a bowl. Before: '3600 steps, 2 meals, 0 drinks: 147ivtt5nd5'.
  'three dogs in random play, seed 2': '3600 steps, 2 meals, 0 drinks: janzansxda',
};
describe('a room with a linen box', () => {
  it('finishes the last serving after a busy minute in seed 5', () => {
    const packs = trio();
    const base = fakeContext(packs, { features: { 'home.arrange': 'on' } });
    const layout = buildLayout(base.layout, [{ piece: 'linen-box', copy: 1, cell: { x: -4, z: 3 }, turns: 0 }], {
      owned: { 'linen-box': { count: 1 } }, radii: packs.map((p) => p.radius),
    }, base.features);
    const ctx = { ...base, layout };
    const roster = packs.map((p) => p.id);
    const minute = runFor(createWorld(ctx, { seed: 5, roster }), ctx, 60, randomPlay(77, roster));
    expect(minute.world.bowls.food).toBe('kibble');
    // (Until 2026-12-21 it began 17 s after the minute; now it is under way as the minute ends.)
    // (2026-12-23, round toys to a bowl: 4 first bites in the minute, 3 before.)
    expect(minute.events.filter((e) => e.kind === 'eat')).toHaveLength(4);
    expect(minute.world.bowls.foodLeft).toBeGreaterThan(0);
    expect(minute.world.bowls.foodLeft).toBeLessThan(1);
    const after = runFor(minute.world, ctx, 7);
    expect(after.world.bowls.food).toBeNull();
    expect(after.world.bowls.foodLeft).toBe(0);
  });

  it.each(Object.keys(RUNS))('%s', (name) => {
    expect(runs({ 'home.arrange': 'on' })[name]!(), name).toBe(ARRANGED[name]);
  });
});

// G20, 2026-12-21. The nine random inputs above do not enter close-up. This visit
// enters by a tap, renews with a stroke, then includes the return to ordinary play.
it.each(['close-up', 'close-up-expressions'] as const)('records a stay with a companion in %s', (view) => {
  const visit = trace({ 'home.closeUp': view }, trio().slice(0, 2), 4, 32, ({ tick }) => {
    if (tick === 0) return [{ kind: 'attend', dog: 'a' }, { kind: 'tap-dog', dog: 'a' }];
    if (tick < 180 || tick > 360 || tick % 15 !== 0) return [];
    const phase = tick === 180 ? 'start' : tick === 360 ? 'end' : 'move';
    return [{ kind: 'pet', dog: 'a', region: 'head', phase, strokeSpeed: 85 }];
  });
  // Recorded again 2026-12-21 after #111 (was 2fpqs8nmo39). Step 1866, 31.10 s,
  // is the first change. The standing time now carries across clips, so the
  // first dog starts turning as its look around ends, after the stay.
  expect(visit).toBe('1920 steps, 0 meals, 0 drinks: vimoh4lpvf');
});

// 2026-12-23. Keep the Dec 24 guest choices and their eight visits independent
// of later decisions. With fetch practice set to 'today', the shell supplies
// no practice map. Practice is zero for a, b and c.
const DEC_24_GUEST = {
  'home.closeUp': 'room',
  'hud.sceneControls': 'outline',
  'move.toys': 'walk-round',
  'move.sideBySide': 'today',
  'rest.beds': 'favourites',
  'care.waterBowl': 'steady',
  'play.dragToss': 'drag',
  'play.tossFeel': 'today',
  'play.fetchPractice': 'today',
  'care.foodLook': 'pieces',
  'care.pour': 'pour',
  'home.outside': 'pocket-park',
  'home.outsideLife': 'still',
  'home.daylight': 'local-clock',
  'economy.wallet': 'off',
  'economy.shop': 'off',
  'home.room': 'today',
  'home.arrange': 'off',
  'captions.variety': 'today',
} as const;

// The visits match the ordinary runs. Keep this dated record even if those change.
const DEC_24_VISITS = {
  'a food lover at the bowl, seed 3': '960 steps, 1 meals, 0 drinks: 107grrb0aun',
  'a picky dog sniffs and eats, seed 7': '840 steps, 1 meals, 0 drinks: 5zdfb1pmjw',
  'two food lovers take turns, seed 11': '1200 steps, 1 meals, 0 drinks: 1vtjrlh2n9r',
  'fresh water for a dog not yet thirsty, seed 29': '840 steps, 0 meals, 0 drinks: 2ble9mthcxt',
  'a thirsty dog drinks, seed 29': '840 steps, 0 meals, 1 drinks: 1e8qgu65l38',
  'two thirsty dogs take turns, seed 13': '1200 steps, 0 meals, 2 drinks: 27hh6gtpkuy',
  // 2026-12-23, round toys to a bowl. Before: '3600 steps, 3 meals, 0 drinks: 11n911i9dsw'.
  'three dogs in random play, seed 5': '3600 steps, 3 meals, 0 drinks: 1v7m8pm6q9b',
  // 2026-12-23, round toys to a bowl. Before: '3600 steps, 2 meals, 0 drinks: 1ljv7zkcf6k'.
  'three dogs in random play, seed 2': '3600 steps, 2 meals, 0 drinks: 2f68om0y254',
};
describe('the Dec 24 guest choices', () => {
  it.each(Object.entries(DEC_24_VISITS))('%s', (name, recorded) => {
    expect(runs(DEC_24_GUEST)[name]!(), name).toBe(recorded);
  });
});

const JANUARY_3_GUEST = {
  ...DEC_24_GUEST, 'economy.wallet': 'on', 'economy.shop': 'on', 'home.arrange': 'on', 'home.room': 'wider',
  'home.closeUp': 'close-up',
} as const;

// 2027-01-02, the close view is on as well. Nobody taps for it in these visits, and not one of them moves.
// 2026-12-31, the January set decided on: the wider room, with a linen box in it. The Dec 24 visits above stay as they are.
const JANUARY_3_VISITS: Record<string, string> = {
  'a food lover at the bowl, seed 3': '960 steps, 1 meals, 0 drinks: fngbg3tosq',
  'a picky dog sniffs and eats, seed 7': '840 steps, 1 meals, 0 drinks: 5zdfb1pmjw',
  'two food lovers take turns, seed 11': '1200 steps, 1 meals, 0 drinks: 17etn7a4bwu',
  'fresh water for a dog not yet thirsty, seed 29': '840 steps, 0 meals, 0 drinks: 22smyev5v4',
  'a thirsty dog drinks, seed 29': '840 steps, 0 meals, 1 drinks: 1e8qgu65l38',
  'two thirsty dogs take turns, seed 13': '1200 steps, 0 meals, 2 drinks: sqc01cxkcj',
  'three dogs in random play, seed 5': '3600 steps, 0 meals, 0 drinks: khmos7l4kt',
  'three dogs in random play, seed 2': '3600 steps, 1 meals, 0 drinks: 1i19avzrj1e',
};
describe('the January 3 guest choices', () => {
  it.each(Object.keys(RUNS))('%s', (name) => {
    expect(runs(JANUARY_3_GUEST)[name]!(), name).toBe(JANUARY_3_VISITS[name]);
  });
});

/** 2026-12-26, G14. On dddc291, each step with a player action had exactly that many care
 * events. Keep the steps, dogs and actions separate from the movement fingerprint. */
const PLAYER_CARE: Record<string, readonly string[]> = {
  'a food lover at the bowl, seed 3': ['48 a meal'],
  'a picky dog sniffs and eats, seed 7': ['185 a meal'],
  'two food lovers take turns, seed 11': ['44 a meal'],
  'fresh water for a dog not yet thirsty, seed 29': [],
  'a thirsty dog drinks, seed 29': ['65 a drink'],
  'two thirsty dogs take turns, seed 13': ['19 a drink'],
  'three dogs in random play, seed 5': [
    '513 a pet', '679 c pet', '733 b pet', '1023 c pet', '1210 b pet',
    '1507 c pet', '1587 a pet', '1855 b pet', '2134 b pet', '2461 b meal',
    '2470 a play', '2475 a pet', '2558 b meal', '2773 b meal', '3155 b pet',
    '3579 a pet',
  ],
  'three dogs in random play, seed 2': [
    '111 a pet', '332 b play', '481 b pet', '721 a pet', '749 c pet',
    '952 c pet', '1111 a pet', '1476 a pet', '1752 a pet', '1778 b meal',
    '2532 a pet', '2561 b meal', '3040 a pet', '3526 c pet',
  ],
};

const ARRANGED_CARE: Record<string, readonly string[]> = {
  ...PLAYER_CARE,
  'three dogs in random play, seed 5': [
    '513 a pet', '679 c pet', '733 b pet', '1023 c pet', '1210 b pet',
    '1507 c pet', '1587 a pet', '1855 b pet', '2134 b pet', '2324 b meal',
    '2475 a pet', '2558 b meal', '2773 b meal', '3155 b pet', '3478 b meal',
    '3579 a pet',
  ],
  'three dogs in random play, seed 2': [
    '111 a pet', '332 b play', '481 b pet', '721 a pet', '749 c pet',
    '952 c pet', '1111 a pet', '1476 a pet', '1752 a pet', '1781 b meal',
    '2532 a pet', '2562 b meal', '3040 a pet', '3526 c pet',
  ],
};

describe.each([
  { room: 'ordinary room', features: {}, trace: RECORDED, care: PLAYER_CARE },
  { room: 'room with a linen box', features: { 'home.arrange': 'on' }, trace: ARRANGED, care: ARRANGED_CARE },
] as const)('player actions with the wallet on in the $room', ({ features, trace, care }) => {
  it.each(Object.keys(RUNS))('%s', (name) => {
    const started: string[] = [];
    expect(runs({ ...features, 'economy.wallet': 'on' }, started)[name]!(), name).toBe(trace[name]);
    expect(started).toEqual(care[name]);
  });
});
