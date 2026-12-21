import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { MOOD_IDS, type DogPack } from '../dogs/types';
import { WANT_IDS } from '../game/ids';
import { distance } from './math';
import type { Routine, SimDog } from './state';
import { fakeContext, fakePack, randomPlay, runFor } from './testing';
import { SIM_DT, SIM_HZ, WANT_CAP, type Intent, type World } from './types';
import { createWorld, stepWorld } from './world';

const views = ['close-up', 'close-up-expressions'] as const;
const close = (packs: readonly DogPack[], view: typeof views[number] = 'close-up') =>
  fakeContext(packs, { features: { 'home.closeUp': view } });
const first = (w: World) => w.dogs[w.order[0]!] as SimDog;
const attend = (dog: string): Intent => ({ kind: 'attend', dog });
const stroke = (dog: string, phase: 'start' | 'move' | 'end'): Intent =>
  ({ kind: 'pet', dog, phase, region: 'head', strokeSpeed: 90 });

function visiting(packs: readonly DogPack[], routine: Routine = { kind: 'idle', until: 1 }): World {
  const w = createWorld(close(packs), { seed: 7, roster: packs.map((p) => p.id) });
  const dog = first(w);
  return { ...w, toys: {}, dogs: { ...w.dogs, [dog.id]: {
    ...dog, pos: { x: 0, z: 0.36 }, heading: 0, mind: { ...dog.mind, routine },
  } } };
}

describe('settling with the player in close-up', () => {
  it.each(views)('stays through a long stroke and returns to its plans about 20 s after release in %s', (view) => {
    for (const pack of DOG_PACKS) {
      const id = pack.id, ctx = close([pack], view);
      const start = visiting([pack], { kind: 'wander', goal: { x: 0.9, z: 0.5 }, then: 'look', until: 8 });
      const entered = stepWorld(start, [attend(id)], ctx);
      expect(first(entered).mind.routine.kind).toBe('attend');
      expect(first(entered).rng).toBe(first(start).rng);
      expect(entered.playerCare ?? 0).toBe(0);
      let travel = 0;
      const measure = (_: World, w: World) => { travel = Math.max(travel, distance(first(w).pos, first(start).pos)); };
      const touching = runFor(entered, ctx, 24, (w) => w === entered ? [stroke(id, 'start')] :
        w.tick % 12 === 0 ? [stroke(id, 'move')] : [], measure);
      expect(touching.events.filter((e) => e.kind === 'petted')).toHaveLength(1);
      expect(first(touching.world).petting?.region).toBe('head');
      const lifted = stepWorld(touching.world, [stroke(id, 'end')], ctx);
      expect(first(lifted).petting).toBeNull();
      const staying = runFor(lifted, ctx, 19.95, undefined, measure).world;
      expect(first(staying).mind.routine.kind).toBe('attend');
      expect(travel).toBeLessThan(0.001);
      const free = runFor(staying, ctx, 0.1).world;
      expect(first(free).mind.routine.kind).not.toBe('attend');
      // The camera still follows. Another stroke can begin without entering the view again.
      const again = stepWorld(free, [stroke(id, 'start')], ctx);
      expect(first(again).mind.routine.kind).toBe('attend');
    }
  });

  it('wakes brightly on a tap or the start of a stroke and finishes getting up in place', () => {
    for (const pack of DOG_PACKS) {
      const ctx = close([pack]), id = pack.id;
      const start = visiting([pack], { kind: 'rest', posture: 'nap', goal: null, facing: 0, hold: 45, settledAt: null, until: 60 });
      const nap = runFor(start, ctx, 6).world;
      expect(first(nap).posture).toBe('nap');
      expect(first(nap).posturePhase).toBe('hold');
      const tap: Intent = { kind: 'tap-dog', dog: id };
      for (const entry of [[attend(id), tap], [tap, attend(id)], [attend(id), stroke(id, 'start')], [attend(id)]]) {
        const awake = stepWorld(nap, entry, ctx);
        expect(first(awake).mind.routine.kind).toBe('attend');
        expect(first(awake).mood).toBe('happy');
        expect(first(awake).posturePhase).toBe('exit');
        const { world: up, events } = runFor(awake, ctx, 6);
        expect(first(up).posture).toBe('stand');
        expect(first(up).pos).toEqual(first(nap).pos);
        expect(first(up).lookAt).toBe('player');
        expect(first(up).petting).toBeNull();
        expect(events.some((e) => e.kind === 'greet')).toBe(false);
      }
    }
  });

  it('makes room after sustained crowding and answers a fresh call', () => {
    const a = fakePack('a', 'food-lover'), b = fakePack('b', 'picky');
    const ctx = close([a, b]), w = visiting([a, b]), other = w.dogs.b as SimDog;
    const near = { ...other, pos: { x: 0.55, z: 0.36 }, heading: 0,
      mind: { ...other.mind, routine: { kind: 'idle', until: 30 } as const } };
    const start = stepWorld({ ...w, dogs: { a: first(w), b: near } }, [attend(a.id)], ctx);
    expect(first(runFor(start, ctx, 1.8).world).mind.routine.kind).toBe('attend');
    const apart = runFor(start, ctx, 2.4).world;
    expect(first(apart).mind.routine.kind).toBe('space');
    expect(distance(first(apart).pos, near.pos)).toBeGreaterThan(0.55);
    const stroked = runFor(start, ctx, 2.4, (w) => [stroke(a.id, w === start ? 'start' : 'move')]).world;
    expect(first(stroked).mind.routine.kind).toBe('space');
    expect(distance(first(stroked).pos, near.pos)).toBeGreaterThan(0.55);
    const solo = close([a]);
    const entry = stepWorld(visiting([a]), [attend(a.id)], solo);
    const answer = runFor(entry, solo, 8, (w) => w === entry ? [{ kind: 'call', dog: a.id }] : []);
    expect(answer.events.filter((e) => e.kind === 'greet')).toHaveLength(1);
  });

  it('keeps a tap warm and lets a carried toy settle without beginning another game', () => {
    const a = fakePack('a', 'picky', { habits: [{ kind: 'keep-away' }] });
    const ctx = close([a]);
    const start = visiting([a]);
    let w = stepWorld(start, [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.5, z: -0.6 } }], ctx);
    for (let i = 0; i < 12 * SIM_HZ; i++) {
      const r = first(w).mind.routine;
      if (first(w).holding === 'ball' && r.kind === 'toy' && (r.stage === 'carry' || r.stage === 'slip')) break;
      w = stepWorld(w, [], ctx);
    }
    const tap: Intent = { kind: 'tap-dog', dog: a.id };
    expect(stepWorld(w, [tap], fakeContext([a])).events.some((e) => e.kind === 'habit' && e.habit === 'keep-away')).toBe(true);
    for (const inputs of [[tap, attend(a.id)], [attend(a.id), tap]]) {
      const entered = stepWorld(w, inputs, ctx);
      expect(first(entered).attentive).toBeGreaterThan(first(w).attentive);
      expect(entered.events.some((e) => e.kind === 'habit' && e.habit === 'keep-away')).toBe(false);
      const after = runFor(entered, ctx, 4).world;
      expect(first(after).holding).toBeNull();
      expect(after.toys.ball?.heldBy).toBeNull();
      expect(first(after).mind.routine.kind).toBe('attend');
    }
  });

  it('keeps the stay when a companion moves, and watches a fresh toss to the companion', () => {
    const a = fakePack('a', 'steady', { personality: { ...fakePack('a').personality, playfulness: 0, focus: 0 } });
    const b = fakePack('b', 'picky');
    const ctx = close([a, b]);
    const start = stepWorld(createWorld(ctx, { seed: 2, roster: ['a', 'b'] }), [attend('a')], ctx);
    const other = start.dogs.b as SimDog;
    const moving = { ...other, mind: { ...other.mind, startedMovingAt: start.t } };
    const seen = stepWorld({ ...start, dogs: { a: first(start), b: moving } }, [], ctx);
    expect(first(seen).mind.routine.kind).toBe('attend');
    expect(first(seen).rng).toBe(first(start).rng);
    const tossed = stepWorld(seen, [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.55, z: 0.3 } }], ctx);
    expect((tossed.dogs.b as SimDog).mind.routine.kind).toBe('toy');
    expect(first(tossed).mind.tossWatch?.toy).toBe('ball');
  });

  it('keeps a sip or a mouthful already begun, then settles gently with the player', () => {
    const a = fakePack('a', 'food-lover'), ctx = close([a]);
    for (const kind of ['eat', 'drink'] as const) {
      const start = visiting([a]);
      const dog = first(start);
      let w = stepWorld({ ...start, dogs: { a: { ...dog, wants: { ...dog.wants, drink: 0.6 } } } }, [
        kind === 'eat' ? { kind: 'serve-food', food: a.preferences.favouriteFood } : { kind: 'serve-water' },
      ], ctx);
      for (let i = 0; i < 12 * SIM_HZ && !w.events.some((e) => e.kind === kind); i++) w = stepWorld(w, [], ctx);
      expect(w.events.some((e) => e.kind === kind)).toBe(true);
      const entry = stepWorld(w, [attend('a')], ctx);
      expect(first(entry).mind.routine.kind).toBe(kind === 'eat' ? 'food' : 'water');
      const after = runFor(entry, ctx, 10);
      expect(after.events.some((e) => e.kind === kind)).toBe(false);
      expect(first(after.world).mind.routine.kind).toBe('attend');
    }
  });

  it('respects the comfort bounds during varied entries, strokes, care and play', () => {
    const ctx = close(DOG_PACKS), roster = DOG_PACKS.map((p) => p.id);
    let frames = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const play = randomPlay(137 * seed, roster);
      runFor(createWorld(ctx, { seed, roster }), ctx, 60, (w) => {
        const inputs = play(w);
        return inputs.flatMap((i) => i.kind === 'tap-dog' || (i.kind === 'pet' && i.phase === 'start') ? [attend(i.dog), i] : [i]);
      }, (_, w) => {
        for (const dog of Object.values(w.dogs)) {
          if (!MOOD_IDS.includes(dog.mood) || WANT_IDS.some((k) => !(dog.wants[k] >= 0 && dog.wants[k] <= WANT_CAP))) {
            throw Error(`Check comfort bounds at seed ${seed}, step ${Math.round(w.t / SIM_DT)}`);
          }
          frames++;
        }
      });
    }
    expect(frames).toBe(6 * 60 * SIM_HZ * roster.length);
  }, 45_000);
});
