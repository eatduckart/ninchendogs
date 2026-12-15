/**
 * Loki as the owner described him at gate G1 (2026-12-15), with his real pack in the real home:
 * curious, shy at first, cat-like and tricky; he hopes for a taste whenever food might appear,
 * skips off and circles back when the other dog bounces at him to play, and naps against someone
 * familiar. Barking at strangers and coming along on trips wait for walks. Left out on purpose:
 * greeting strangers, and anything that would make him look hurt, sad or cross.
 */
import { describe, expect, it } from 'vitest';
import { distance } from '../../sim/math';
import type { SimDog } from '../../sim/state';
import { fakeContext, randomPlay, runFor } from '../../sim/testing';
import type { Intent, SimEvent, World } from '../../sim/types';
import { createWorld } from '../../sim/world';
import { DOG_PACKS, packById } from '../registry';
import { MOOD_IDS } from '../types';
import { pack } from './pack';

const ctx = fakeContext(DOG_PACKS);
/** Gate G1's proposed shy and mischievous moments, as the owner will see them when the switch is flipped. */
const proposed = fakeContext(DOG_PACKS, { newMoods: true });
const ROSTER = DOG_PACKS.map((p) => p.id);
const other = ROSTER.find((id) => id !== 'loki')!;
const patch = (world: World, id: string, fn: (dog: SimDog) => SimDog): World =>
  ({ ...world, dogs: { ...world.dogs, [id]: fn(world.dogs[id] as SimDog) } });
const once = (intents: readonly Intent[]) => {
  let sent = false;
  return (): readonly Intent[] => (sent ? [] : ((sent = true), intents));
};
const moodsOf = (events: readonly SimEvent[]) => events.flatMap((e) => (e.kind === 'mood' && e.dog === 'loki' ? [e.mood] : []));
const idle = (dog: SimDog, x: number, z: number): SimDog => ({ ...dog, pos: { x, z }, mind: { ...dog.mind, routine: { kind: 'idle', until: 999 } } });

describe('Loki, as the family knows him', () => {
  it('is in the roster with his purple chicken and the sunbeam as his favourites', () => {
    expect(packById('loki')).toBe(pack);
    expect(pack.preferences).toMatchObject({ favouriteFood: 'chicken', ordinaryFood: 'kibble', favouriteToy: 'purple-chicken', napSpot: 'sunbeam' });
    expect(pack.habits?.filter((h) => 'arrivesWith' in h).map((h) => h.kind)).toEqual(['stranger-bark', 'come-along']);
  });

  it('stays within the gentle moods through long, busy days, and never grumbles', () => {
    for (const seed of [1, 2, 3]) {
      const run = runFor(createWorld(ctx, { seed, roster: ROSTER }), ctx, 240, randomPlay(seed * 17, ROSTER));
      for (const mood of moodsOf(run.events)) expect(MOOD_IDS).toContain(mood);
      const habits = run.events.flatMap((e) => (e.kind === 'habit' && e.dog === 'loki' ? [e.habit] : []));
      for (const habit of habits) expect(['begging', 'play-flee', 'touching-nap']).toContain(habit);
    }
  });

  it('watches something new from a little way off, shyly, before coming over to sniff it', () => {
    const world = patch(patch(createWorld(proposed, { seed: 5, roster: ROSTER }), 'loki', (dog) => idle(dog, -0.9, -0.7)), other, (dog) => idle(dog, 0.9, 0.3));
    const run = runFor(world, proposed, 14, once([{ kind: 'tap-floor', at: { x: -0.1, z: -0.5 } }]));
    const moods = moodsOf(run.events);
    expect(moods[0]).toBe('shy');
    expect(moods).toContain('curious');
    // Held (the game's reading until the owner confirms it): the same moment is simply curious.
    const held = moodsOf(runFor(world, ctx, 14, once([{ kind: 'tap-floor', at: { x: -0.1, z: -0.5 } }])).events);
    expect(held).not.toContain('shy');
    expect(held).toContain('curious');
  });

  it('answers a call and a tap as warmly after any while as at once, and is never shy of his purple chicken', () => {
    for (const wait of [0, 130, 900]) {
      const before = patch(runFor(createWorld(proposed, { seed: 3, roster: ROSTER }), proposed, wait).world, 'loki', (dog) => idle(dog, 0.2, -0.9));
      const called = runFor(before, proposed, 10, once([{ kind: 'call', dog: 'loki' }]));
      expect(moodsOf(called.events), `after ${wait} s`).not.toContain('shy');
      expect(moodsOf(called.events).some((mood) => mood === 'excited' || mood === 'happy'), `after ${wait} s`).toBe(true);
      const tapped = runFor(before, proposed, 3, once([{ kind: 'tap-dog', dog: 'loki' }]));
      expect(moodsOf(tapped.events), `after ${wait} s`).not.toContain('shy');
    }
    const start = patch(createWorld(proposed, { seed: 4, roster: ROSTER }), 'loki', (dog) => idle(dog, -0.4, -0.5));
    const tossed = runFor(start, proposed, 4, once([{ kind: 'toss-toy', toy: pack.preferences.favouriteToy, to: { x: 0.4, z: -0.3 } }]));
    expect(moodsOf(tossed.events)).not.toContain('shy');
  });

  it('skips off mischievously when invited to play, circles back, and is playful', () => {
    let world = createWorld(proposed, { seed: 6, roster: ROSTER });
    world = patch(world, 'loki', (dog) => idle(dog, 0.6, -0.3));
    world = patch(world, other, (dog) => ({ ...dog, pos: { x: -0.7, z: -0.3 }, mind: { ...dog.mind, routine: { kind: 'invite', target: 'loki', stage: 'go', stageUntil: 0, until: 14 } } }));
    const run = runFor(world, proposed, 14);
    expect(run.events).toContainEqual({ kind: 'habit', dog: 'loki', habit: 'play-flee' });
    const moods = moodsOf(run.events);
    expect(moods).toContain('mischievous');
    expect(moods.lastIndexOf('playful')).toBeGreaterThan(moods.indexOf('mischievous'));
    // Held: the same skip is playful throughout.
    const held = runFor(world, ctx, 14);
    expect(held.events).toContainEqual({ kind: 'habit', dog: 'loki', habit: 'play-flee' });
    expect(moodsOf(held.events)).not.toContain('mischievous');
    expect(moodsOf(held.events)).toContain('playful');
  });

  it('comes to sit looking up whenever Care opens, until he has his food', () => {
    const run = runFor(createWorld(ctx, { seed: 7, roster: ROSTER }), ctx, 8, once([{ kind: 'care-open' }]));
    expect(run.events).toContainEqual({ kind: 'habit', dog: 'loki', habit: 'begging' });
    const loki = run.world.dogs.loki as SimDog;
    expect(loki.posture).toBe('sit');
    expect(loki.lookAt).toBe('player');
    expect(distance(loki.pos, ctx.layout.player)).toBeLessThan(0.7);
    const fed = runFor(run.world, ctx, 20, once([{ kind: 'serve-food', food: 'chicken' }]));
    expect(fed.events).toContainEqual({ kind: 'eat', dog: 'loki', food: 'chicken' });
  });

  it('naps pressed up against the player when sleepy after a fuss', () => {
    let napped: SimDog | null = null;
    for (let seed = 1; seed <= 8 && !napped; seed++) {
      const world = patch(createWorld(ctx, { seed, roster: ['loki'] }), 'loki', (dog) => ({
        ...dog, wants: { ...dog.wants, rest: 0.65 }, mind: { ...dog.mind, petInputAt: 0.01 },
      }));
      runFor(world, ctx, 60, () => [], (_, next) => {
        const dog = next.dogs.loki as SimDog;
        if (!napped && dog.posture === 'nap' && dog.posturePhase === 'hold') napped = dog;
      });
    }
    expect(napped).not.toBeNull();
    expect(distance(napped!.pos, ctx.layout.player)).toBeLessThan(0.35);
  });
});
