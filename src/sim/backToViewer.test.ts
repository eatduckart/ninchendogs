/**
 * A dog that is stroked or called, stands about or rests never stays with its back to the viewer, which
 * reads as turning away or waiting at the window (the portrayal checklist, 8.2 and 8.4). Walking, eating,
 * drinking and playing are free.
 */
import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { TOY_IDS } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { gestureSeconds } from './body';
import { clearance, footprint, FOOTPRINT_GAP_M } from './footprint';
import { angleDelta, headingTo } from './math';
import { viewerPoint } from './plan';
import { nextRandom } from './rng';
import type { Mind, SimDog } from './state';
import { fakeContext } from './testing';
import { RESTING_TOY } from './toyBodies';
import { SIM_HZ, type Intent, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

const DEG = Math.PI / 180;
const BACK = 110 * DEG;
const AT: Vec2 = { x: 0.2, z: -0.4 };
const toViewer = headingTo(AT, viewerPoint(HOME));
const roster = DOG_PACKS.map((p) => p.id);
const ctx = { ...fakeContext(DOG_PACKS), newMoods: false };
const offViewer = (d: SimDog): number => Math.abs(angleDelta(headingTo(d.pos, viewerPoint(HOME)), d.heading));
const each = DOG_PACKS.map((p, i) => [i + 1, p] as const);
const sides = each.flatMap(([slot, p]) => [[slot, 'left', -1, p], [slot, 'right', 1, p]] as const);

/** One dog at home, standing at AT with its back to the viewer. */
function turnedAway(pack: (typeof DOG_PACKS)[number], mind: Partial<Mind>, toys: World['toys'] = {}): { readonly home: typeof ctx; readonly w: World } {
  const home = { ...fakeContext([pack]), newMoods: false };
  const w = createWorld(home, { seed: 1, roster: [pack.id] });
  const dog = w.dogs[pack.id] as SimDog;
  const heading = angleDelta(0, toViewer + 170 * DEG);
  return { home, w: { ...w, toys, dogs: { [pack.id]: { ...dog, pos: AT, heading, mind: { ...dog.mind, ...mind } } as SimDog } } };
}

describe('a turn on the spot beside a lying toy', () => {
  /** Where a toy lies right by its hind end, to the left (-1) or right (1) of it. */
  const beside = (pack: (typeof DOG_PACKS)[number], heading: number, side: number): Vec2 => {
    const fp = footprint(pack, false);
    const out = side * (fp.halfWidth + RESTING_TOY.halfWidth + FOOTPRINT_GAP_M + 0.002);
    const back = -fp.rear;
    return {
      x: AT.x + Math.cos(heading) * out + Math.sin(heading) * back,
      z: AT.z - Math.sin(heading) * out + Math.cos(heading) * back,
    };
  };

  it.each(sides)('waits a moment at the most and then goes calmly on while the dog is stroked (pack %i, toy to its %s)', (_slot, _name, side, pack) => {
    const heading = angleDelta(0, toViewer + 170 * DEG);
    const ball = { pos: beside(pack, heading, side), heldBy: null, inFlight: null };
    const { home, w: start } = turnedAway(pack, { routine: { kind: 'idle', until: 60 } }, { ball });
    expect(clearance({ ...(start.dogs[pack.id] as SimDog), footprint: footprint(pack, false) }, { pos: ball.pos, heading: 0, footprint: RESTING_TOY }))
      .toBeGreaterThanOrEqual(FOOTPRINT_GAP_M);
    let w = start, faced = Infinity, waits = 0, turning = true;
    for (let i = 0; i < 6 * SIM_HZ; i++) {
      const phase = i === 0 ? 'start' : 'move';
      const next = stepWorld(w, i % 12 === 0 ? [{ kind: 'pet', dog: pack.id, region: 'back', phase, strokeSpeed: 80 }] : [], home);
      const a = w.dogs[pack.id] as SimDog, b = next.dogs[pack.id] as SimDog;
      const step = Math.abs(angleDelta(a.heading, b.heading));
      expect(step).toBeLessThanOrEqual(3 / SIM_HZ + 1e-9);
      expect(b.pos).toEqual(AT);
      if (offViewer(b) < 5 * DEG) faced = Math.min(faced, next.t);
      if (faced === Infinity && step === 0 && turning) waits++;
      turning = step > 0;
      w = next;
    }
    expect(faced, 'facing the viewer').toBeLessThanOrEqual(3);
    expect(waits, 'times it waits, never step by step').toBe(1);
  });

  it('still waits for another dog', () => {
    const [pack, other] = DOG_PACKS;
    const { w: alone } = turnedAway(pack!, { routine: { kind: 'idle', until: 60 } });
    const both = createWorld(ctx, { seed: 1, roster });
    const beside = { x: AT.x + 0.32, z: AT.z };
    const idle = both.dogs[other!.id] as SimDog;
    let w: World = {
      ...both, toys: { ball: { pos: { x: AT.x - 0.24, z: AT.z }, heldBy: null, inFlight: null } },
      dogs: {
        [pack!.id]: alone.dogs[pack!.id]!,
        [other!.id]: { ...idle, pos: beside, heading: toViewer, posture: 'lie', posturePhase: 'hold', action: 'lie',
          mind: { ...idle.mind, routine: { kind: 'rest', posture: 'lie', goal: null, facing: toViewer, hold: 60, settledAt: 0, until: 60 } } } as SimDog,
      },
    };
    const gap = (v: World): number => {
      const d = v.dogs[pack!.id] as SimDog, o = v.dogs[other!.id] as SimDog;
      return clearance({ ...d, footprint: footprint(pack!, false) }, { ...o, footprint: footprint(other!, false) });
    };
    const from = gap(w);
    let held = 0;
    for (let i = 0; i < 6 * SIM_HZ; i++) {
      w = stepWorld(w, i % 12 === 0 ? [{ kind: 'pet', dog: pack!.id, region: 'back', phase: i ? 'move' : 'start', strokeSpeed: 80 }] : [], ctx);
      expect(gap(w)).toBeGreaterThanOrEqual(Math.min(from, FOOTPRINT_GAP_M) - 1e-6);
      held = Math.max(held, (w.dogs[pack!.id] as SimDog).mind.turnHeldFor);
    }
    expect(held, 'seconds it waits').toBeGreaterThan(0);
  });
});

describe('a dog standing with its back to the viewer', () => {
  it.each(each)('turns round in good time when a look around leads into a sniff (pack %i)', (_slot, pack) => {
    const look = gestureSeconds(pack, 'look_around');
    const { home, w: start } = turnedAway(pack, {
      routine: { kind: 'sniff', until: 20 }, body: { until: look, contactAt: 0, gesture: 'look_around', queue: [] },
    });
    let w = start, away = 0;
    while (offViewer(w.dogs[pack.id] as SimDog) > BACK && w.t < 10) {
      w = stepWorld(w, [], home);
      away += 1 / SIM_HZ;
    }
    expect(away).toBeLessThanOrEqual(Math.max(look, 1.5) + 0.5);
  });

  /** Someone playing gently: a stroke, a call or a toss every few seconds. */
  function company(seed: number): (w: World) => readonly Intent[] {
    let s = seed * 7919, next = 5, stroke: { readonly dog: string; readonly end: number } | null = null;
    const draw = (): number => {
      const [u, after] = nextRandom(s);
      s = after;
      return u;
    };
    const pet = (dog: string, phase: 'start' | 'move' | 'end'): Intent => ({ kind: 'pet', dog, region: 'back', phase, strokeSpeed: 80 });
    return (w) => {
      if (stroke) {
        const { dog, end } = stroke;
        if (w.t < end) return w.tick % 12 === 0 ? [pet(dog, 'move')] : [];
        stroke = null;
        next = w.t + 1 + draw() * 6;
        return [pet(dog, 'end')];
      }
      if (w.t < next) return [];
      next = w.t + 2 + draw() * 7;
      const u = draw(), dog = roster[Math.floor(draw() * roster.length)]!;
      if (u < 0.4) {
        stroke = { dog, end: w.t + 2 + draw() * 5 };
        return [pet(dog, 'start')];
      }
      if (u < 0.65) return [{ kind: 'call', dog }];
      return [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)]!, to: { x: draw() * 2 - 1, z: draw() * 1.4 - 0.7 } }];
    };
  }

  it('is turned round again within a few seconds, over many sessions, played with and alone', () => {
    // The longest look around plays out, a toy may hold the turn for its short wait, and the turn takes a moment.
    const most = Math.max(...DOG_PACKS.map((p) => gestureSeconds(p, 'look_around'))) + 1.5 + 0.5;
    let longest = 0, where = '', standing = 0, long = 0;
    for (const played of [true, false]) {
      for (let seed = 1; seed <= 30; seed++) {
        const act = company(seed);
        const spell: Record<string, number> = {};
        let w = createWorld(ctx, { seed, roster });
        for (let i = 0; i < 150 * SIM_HZ; i++) {
          w = stepWorld(w, i === 0 ? roster.map((dog) => ({ kind: 'call', dog })) : played ? act(w) : [], ctx);
          for (const id of roster) {
            const d = w.dogs[id] as SimDog, r = d.mind.routine.kind;
            // (A dog held up on its way somewhere is still walking: Mind.stuck.)
            const still = d.posture === 'stand' && d.posturePhase === null && d.speed < 0.02 && !d.mind.stuck &&
              (d.petting !== null || (r !== 'toy' && r !== 'food' && r !== 'water'));
            if (still) standing++;
            spell[id] = still && offViewer(d) > BACK ? (spell[id] ?? 0) + 1 / SIM_HZ : 0;
            if (Math.abs(spell[id]! - 3.5) < 0.5 / SIM_HZ) long++;
            if (spell[id]! > longest) {
              longest = spell[id]!;
              where = `seed ${seed}${played ? ' with company' : ' alone'}, dog ${roster.indexOf(id) + 1}, t ${w.t.toFixed(2)}, ${r}`;
            }
          }
        }
      }
    }
    console.info(`its back to the viewer for at most ${longest.toFixed(2)} s of ${most.toFixed(2)} s (${where}); over 3.5 s ${long} times in 60 sessions`);
    expect(standing).toBeGreaterThan(5000);
    expect(longest, where).toBeLessThanOrEqual(most);
    // (Only now and then does a long look around run into a held turn: 26 times before the fix, 6 after.)
    expect(long, 'spells over 3.5 s').toBeLessThanOrEqual(10);
  }, 60_000);
});
