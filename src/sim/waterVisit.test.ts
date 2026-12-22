import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { HOME } from '../scenes/home/layout';
import { headingTo } from './math';
import type { SimDog } from './state';
import { fakeContext, runFor } from './testing';
import type { Intent, World } from './types';
import { createWorld, stepWorld } from './world';

/** A dog on its way to the water keeps on, waits its turn when someone is in its place, and drinks. */
const ctx = { ...fakeContext(DOG_PACKS), newMoods: false };
const roster = DOG_PACKS.map((p) => p.id);
const [first, second] = roster as [string, string];
const bowl = HOME.spots['water-bowl'];
const mindOf = (w: World, id: string) => (w.dogs[id] as SimDog).mind;

/** Both dogs stand about, the first a few steps from the water and on its way to it. */
function onItsWay(seed: number, otherAt: { x: number; z: number }, other: Partial<SimDog['mind']>, body: Partial<SimDog> = {}): World {
  const w = createWorld(ctx, { seed, roster });
  const a = w.dogs[first] as SimDog, b = w.dogs[second] as SimDog;
  const at = { x: 0.35, z: 0.15 };
  return {
    ...w,
    dogs: {
      [first]: {
        ...a, pos: at, heading: headingTo(at, bowl), wants: { ...a.wants, drink: 0.7 },
        mind: { ...a.mind, routine: { kind: 'water', stage: 'go', stageUntil: 0, started: false, until: 30 } },
      },
      [second]: { ...b, pos: otherAt, ...body, mind: { ...b.mind, ...other } },
    },
  };
}

describe('a visit to the water', () => {
  it('goes on when the other dog sets off meanwhile', () => {
    let left = 0;
    for (let seed = 1; seed <= 80; seed++) {
      let w = onItsWay(seed, { x: 0.9, z: 0.5 }, { routine: { kind: 'wander', goal: { x: 0.9, z: -0.6 }, then: 'sniff', until: 20 } });
      for (let i = 0; i < 60 && mindOf(w, first).routine.kind === 'water'; i++) w = stepWorld(w, [], ctx);
      if (mindOf(w, first).routine.kind !== 'water') left++;
    }
    expect(left).toBe(0);
  });

  it('waits its turn when the other dog rests in its place, and drinks once it has gone', () => {
    const place = { x: bowl.x + 0.3, z: bowl.z };
    const start = onItsWay(3, place, {
      routine: { kind: 'rest', posture: 'lie', goal: null, facing: null, hold: 9, settledAt: 0, until: 9 },
    }, { posture: 'lie', posturePhase: 'hold', heading: 0 });
    const stages: string[] = [];
    // The other dog is called away after nine seconds.
    const away = ({ tick }: World): readonly Intent[] => (tick === 9 * 60 ? [{ kind: 'call', dog: second }] : []);
    const { events } = runFor(start, ctx, 24, away, (_, next) => {
      const r = mindOf(next, first).routine;
      if (r.kind === 'water' && stages.at(-1) !== r.stage) stages.push(r.stage);
    });
    expect(stages[0]).toBe('wait');
    expect(events.filter((e) => e.kind === 'drink' && e.dog === first)).toHaveLength(1);
  });

  it('ends in a drink over long sessions with light play', () => {
    let visits = 0;
    const early: string[] = [];
    for (let seed = 13; seed <= 36; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const open = new Map<string, boolean>();
      for (let i = 0; i < 60 * 420; i++) {
        const intents: readonly Intent[] = i === 0 ? roster.map((dog) => ({ kind: 'call', dog })) : i % 600 === 0 ? [{ kind: 'tap-dog', dog: roster[(i / 600) % 2]! }] : [];
        w = stepWorld(w, intents, ctx);
        roster.forEach((id, n) => {
          const visiting = mindOf(w, id).routine.kind === 'water';
          if (visiting && !open.has(id)) { visits++; open.set(id, false); }
          if (visiting && w.events.some((e) => e.kind === 'drink' && e.dog === id)) open.set(id, true);
          if (!visiting && open.has(id)) {
            if (!open.get(id)) early.push(`seed ${seed}, dog ${n + 1}, t ${w.t.toFixed(0)}`);
            open.delete(id);
          }
        });
      }
    }
    expect(visits).toBeGreaterThan(30);
    // (2026-12-21: 11 before. Over 48 sessions 23 of 119 ended without a drink, and 8 of 104 now, most of
    // those with a toy lying where the dog would stand.)
    expect(early.length, early.join('; ')).toBeLessThanOrEqual(1);
  }, 120_000);
});
