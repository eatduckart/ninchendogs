import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { HOME } from '../scenes/home/layout';
import { headingTo } from './math';
import { bowlPlaces } from './plan';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import type { Intent, World } from './types';
import { createWorld, stepWorld } from './world';

/** A dog on its way to the water keeps on and drinks; it does not set off while the other one rests in its place. */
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
    let turnedOff = 0;
    for (let seed = 1; seed <= 80; seed++) {
      let w = onItsWay(seed, { x: 0.9, z: 0.5 }, { routine: { kind: 'wander', goal: { x: 0.9, z: -0.6 }, then: 'sniff', until: 20 } });
      for (let i = 0; i < 60 && mindOf(w, first).routine.kind === 'water'; i++) w = stepWorld(w, [], ctx);
      if (mindOf(w, first).routine.kind !== 'water') turnedOff++;
    }
    expect(turnedOff).toBe(0);
  });

  it('is not begun while the other dog rests where this one would drink, and is once it has moved on', () => {
    const place = { x: bowl.x + 0.3, z: bowl.z };
    let begun = 0, after = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const w = onItsWay(seed, place, {
        routine: { kind: 'rest', posture: 'lie', goal: null, facing: null, hold: 60, settledAt: 0, until: 60 },
      }, { posture: 'lie', posturePhase: 'hold', heading: 0 });
      // The first dog, thirsty, is just choosing what to do next.
      const a = w.dogs[first] as SimDog;
      const choosing = (from: World): World => ({ ...from, dogs: { ...from.dogs, [first]: { ...a, mind: { ...a.mind, routine: { kind: 'idle', until: 0 } } } } });
      if (mindOf(stepWorld(choosing(w), [], ctx), first).routine.kind === 'water') begun++;
      const movedOn = { ...w, dogs: { ...w.dogs, [second]: { ...(w.dogs[second] as SimDog), pos: { x: 0.9, z: 0.5 } } } };
      if (mindOf(stepWorld(choosing(movedOn), [], ctx), first).routine.kind === 'water') after++;
    }
    expect(begun).toBe(0);
    expect(after).toBeGreaterThan(5);
  });

  it('ends calmly when the other dog settles there meanwhile', () => {
    const start = onItsWay(3, { x: bowl.x + 0.3, z: bowl.z }, {
      routine: { kind: 'rest', posture: 'lie', goal: null, facing: null, hold: 60, settledAt: 0, until: 60 },
    }, { posture: 'lie', posturePhase: 'hold', heading: 0 });
    const next = stepWorld(start, [], ctx);
    expect(mindOf(next, first).routine.kind).not.toBe('water');
    // It is still thirsty, so it comes back to the water by itself later.
    expect(next.dogs[first]!.wants.drink).toBeGreaterThan(0.6);
  });

  it('is made for a refill from the player, though the other dog rests there', () => {
    let going = 0, counted = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let w = onItsWay(seed, { x: bowl.x + 0.38, z: bowl.z + 0.1 }, {
        greeted: true, routine: { kind: 'rest', posture: 'lie', goal: null, facing: null, hold: 2, settledAt: 0, until: 2 },
      }, { posture: 'lie', posturePhase: 'hold', heading: 0 });
      const a = w.dogs[first] as SimDog;
      w = { ...w, bowls: { ...w.bowls, water: 0.4 }, dogs: { ...w.dogs, [first]: { ...a, mind: { ...a.mind, greeted: true, routine: { kind: 'idle', until: 30 } } } } };
      for (let i = 0; i < 60 * 25; i++) {
        w = stepWorld(w, i === 0 ? [{ kind: 'serve-water' }] : [], ctx);
        if (i === 60 && mindOf(w, first).routine.kind === 'water') going++;
        // The drink that answers a refill counts for the player.
        if (w.playerCare) { counted++; break; }
      }
    }
    expect(going).toBe(20);
    expect(counted).toBeGreaterThan(15);
  });

  it.each(DOG_PACKS.map((p, i) => [i + 1, p] as const))('is never let be once the dog is there, though the other one sits down by the food bowl (pack %i)', (_slot, pack) => {
    const other = roster.find((id) => id !== pack.id)!;
    const base = onItsWay(3, { x: 0.9, z: 0.5 }, {});
    const d = base.dogs[pack.id] as SimDog, o = base.dogs[other] as SimDog, food = HOME.spots['food-bowl'];
    const place = bowlPlaces({ layout: ctx.layout, pack, dog: d, others: [o], radiusOf: (id: string) => ctx.packs.get(id)!.radius } as unknown as Parameters<typeof bowlPlaces>[0], 'water-bowl');
    for (const off of [-60, -30, 30, 60]) {
      let w: World = {
        ...base, toys: {}, dogs: {
          [pack.id]: { ...d, pos: place.at, heading: place.face + (off * Math.PI) / 180, wants: { ...d.wants, drink: 0.7 }, mind: { ...d.mind, greeted: true, routine: { kind: 'water', stage: 'go', stageUntil: 0, started: false, until: 30 } } },
          [other]: { ...o, pos: { x: food.x + 0.42, z: food.z + 0.03 }, posture: 'sit', posturePhase: 'hold', wants: { ...o.wants, drink: 0 }, mind: { ...o.mind, greeted: true, routine: { kind: 'rest', posture: 'sit', goal: null, facing: null, hold: 60, settledAt: 0, until: 60 } } },
        },
      };
      for (let i = 0; i < 60 && !w.events.some((e) => e.kind === 'drink' && e.dog === pack.id); i++) w = stepWorld(w, [], ctx);
      expect(mindOf(w, pack.id).routine.kind, `${off} degrees off`).toBe('water');
    }
  });

  it('ends in a drink over long sessions with light play', () => {
    let visits = 0;
    const early: string[] = [], long: string[] = [];
    for (let seed = 13; seed <= 36; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const open = new Map<string, boolean>(), since = new Map<string, number>();
      for (let i = 0; i < 60 * 420; i++) {
        const intents: readonly Intent[] = i === 0 ? roster.map((dog) => ({ kind: 'call', dog })) : i % 600 === 0 ? [{ kind: 'tap-dog', dog: roster[(i / 600) % 2]! }] : [];
        w = stepWorld(w, intents, ctx);
        roster.forEach((id, n) => {
          const visiting = mindOf(w, id).routine.kind === 'water';
          if (visiting && !open.has(id)) { visits++; open.set(id, false); since.set(id, w.t); }
          if (visiting && w.events.some((e) => e.kind === 'drink' && e.dog === id)) open.set(id, true);
          if (!visiting && open.has(id)) {
            const what = `seed ${seed}, dog ${n + 1}, t ${w.t.toFixed(0)}`;
            if (!open.get(id)) early.push(what);
            // Without a drink it is mostly over within 13 s.
            if (!open.get(id) && w.t - since.get(id)! > 13) long.push(what);
            open.delete(id);
          }
        });
      }
    }
    expect(visits).toBeGreaterThan(30);
    // (2026-12-22, on main at 06eb6f5: 13 before, 8 now. Over 96 sessions 186 of 222 trips end in a drink, 187 of 235 before;
    // of the others 4 last longer than 13 s, 18 s at most, where 10 did before, 30 s at most.)
    // (A little room in both, for the draws other work on the walks and turns moves; still below what it was.)
    expect(early.length, early.join('; ')).toBeLessThanOrEqual(10);
    expect(long.length, long.join('; ')).toBeLessThanOrEqual(1);
  }, 120_000);
});
