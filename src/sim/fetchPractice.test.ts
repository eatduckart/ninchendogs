import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { MOOD_IDS, type DogPack } from '../dogs/types';
import { WANT_IDS } from '../game/ids';
import { noticeStimuli } from './intents';
import { fetchOdds } from './practice';
import { nextRandom } from './rng';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import { WANT_CAP, type Intent, type SimContext, type World } from './types';
import { createWorld, stepWorld } from './world';

const toss: Intent = { kind: 'toss-toy', toy: 'ball', to: { x: 0.25, z: -0.5 } };

const play = (pack: DogPack, practice?: number) => fakeContext([pack], practice === undefined ? {} : {
  features: { 'play.fetchPractice': 'practice', practice: { [pack.id]: practice } },
});

function single(pack: DogPack, rng: number, attentive: number): World {
  const w = createWorld(play(pack), { roster: [pack.id], seed: 4 });
  const d = w.dogs[pack.id];
  return { ...w, dogs: { [d.id]: { ...d, rng, attentive } }, toys: {} };
}

function choice(w: World, ctx: SimContext, queued: boolean) {
  const id = w.order[0]!;
  const d = w.dogs[id] as SimDog;
  const start: World = queued ? {
    ...w,
    dogs: { [id]: { ...d, mind: { ...d.mind, nextToy: 'ball', routine: { kind: 'idle', until: 0 } } } as SimDog },
    toys: { ball: { pos: { x: 0.25, z: -0.5 }, heldBy: null, inFlight: null } },
  } : w;
  const next = stepWorld(start, queued ? [] : [toss], ctx);
  const dog = next.dogs[id] as SimDog, r = dog.mind.routine;
  if (r.kind !== 'toy' || !r.tossed) throw Error('Expected a game with the tossed toy');
  return { returns: r.toPlayer, detour: r.detour !== null, rng: dog.rng };
}

describe('fetch practice', () => {
  it('adds a little to the return chance with either practice or attention and caps it at 98%', () => {
    for (const pack of DOG_PACKS) {
      const id = pack.id;
      const odds = (practice: number, attentive: number) =>
        fetchOdds({ id, attentive }, pack, { 'play.fetchPractice': 'practice', practice: { [id]: practice } });
      const fresh = odds(0, 0);
      expect(fresh).toEqual(fetchOdds({ id, attentive: 1 }, pack, { 'play.fetchPractice': 'today', practice: { [id]: 1 } }));
      expect(odds(1, 0).bring).toBeGreaterThan(fresh.bring);
      expect(odds(0, 1).bring).toBeGreaterThan(fresh.bring);
      expect(odds(1, 1).detour).toBeLessThan(fresh.detour);
      for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) {
        const p = i / 20, a = j / 20;
        const current = odds(p, a);
        expect(current.bring).toBeLessThanOrEqual(0.98);
        if (i) expect(current.bring).toBeGreaterThanOrEqual(odds((i - 1) / 20, a).bring);
        if (j) expect(current.bring).toBeGreaterThanOrEqual(odds(p, (j - 1) / 20).bring);
      }
    }
  });

  it('uses one draw for noticing a toy and choosing the ending', () => {
    const pack = fakePack('a', 'steady');
    const rng = 51;
    const [draw, next] = nextRandom(rng);
    // With this focus the toy attracts attention on 20% of draws. This draw
    // lies between the two return thresholds within that share.
    const w = single(pack, rng, 0);
    const start = w.dogs.a as SimDog;
    const usual = play(pack), learned = play(pack, 1);
    const chance = (1 - pack.personality.focus) ** 2 * 0.8;
    expect(draw).toBeGreaterThan(chance * fetchOdds(start, pack, usual.features).bring);
    expect(draw).toBeLessThan(chance * fetchOdds(start, pack, learned.features).bring);
    for (const [ctx, toPlayer] of [[usual, false], [learned, true]] as const) {
      const dogs = { a: start };
      noticeStimuli({
        ctx, now: w.t, order: w.order, dogs,
        scratch: { bowls: w.bowls, toys: {}, events: [], eater: null, drinker: null },
        stimuli: [{ kind: 'toy', toy: 'ball', source: null, at: { x: 0.25, z: -0.5 } }],
      });
      expect(dogs.a.rng).toBe(next);
      expect(dogs.a.mind.routine).toMatchObject({ kind: 'toy', toy: 'ball', tossed: true, toPlayer });
    }
  });

  it.each([false, true])('uses the same draw and keeps both endings for each pack, queued %s', (queued) => {
    for (const pack of DOG_PACKS) {
      const ordinary = play(pack);
      const fresh = play(pack, 0), halfway = play(pack, 0.5), practised = play(pack, 1);
      const counts = [0, 0, 0, 0];
      let rng = 1042, extraDraws = 0, fewer = 0, longer = 0;
      for (let i = 0; i < 512; i++) {
        [, rng] = nextRandom(rng);
        const w = single(pack, rng, 0);
        const today = choice(w, ordinary, queued);
        const outcomes = [choice(w, fresh, queued), choice(w, halfway, queued),
          choice(w, practised, queued), choice(single(pack, rng, 1), practised, queued)];
        if (today.returns !== outcomes[0].returns || today.detour !== outcomes[0].detour) fewer++;
        for (const [index, o] of outcomes.entries()) {
          if (o.returns) counts[index]++;
          if (o.rng !== today.rng) extraDraws++;
          if (index && outcomes[index - 1].returns && !o.returns) fewer++;
          if (today.returns && !today.detour && o.detour) longer++;
        }
      }
      expect({ extraDraws, fewer, longer }).toEqual({ extraDraws: 0, fewer: 0, longer: 0 });
      expect(counts[0]).toBeGreaterThan(0);
      expect(counts[3]).toBeLessThan(512);
      expect(counts[3]).toBeGreaterThan(counts[0]);
    }
  }, 60_000);

  it.each(['today', 'steady'] as const)('keeps moods and wants in bounds at both ends of practice with %s timing', (timing) => {
    const roster = DOG_PACKS.map((p) => p.id);
    for (const practice of [0, 1]) {
      const ctx = fakeContext(DOG_PACKS, { features: {
        'play.fetchPractice': 'practice', 'play.tossFeel': timing, practice: Object.fromEntries(roster.map((id) => [id, practice])),
      } });
      for (let seed = 1; seed <= 3; seed++) {
        const start = createWorld(ctx, { seed, roster });
        runFor(start, ctx, 60, (w) => w.tick % 720 === 0 ? [toss] : [], (_, next) => {
          for (const dog of Object.values(next.dogs)) {
            if (!MOOD_IDS.includes(dog.mood) || WANT_IDS.some((id) => !(dog.wants[id] >= 0 && dog.wants[id] <= WANT_CAP))) {
              throw Error(`Check comfort bounds at step ${next.tick}`);
            }
          }
        });
      }
    }
  }, 30_000);
});
