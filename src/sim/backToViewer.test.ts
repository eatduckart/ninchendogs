/**
 * A dog that is stroked or called, stands about or rests never stays with its back to the viewer while it
 * has room to turn, which reads as turning away or waiting at the window (the portrayal checklist, 8.2 and
 * 8.4). Walking, eating, drinking and playing are free. A turn another dog or a lying toy holds still waits.
 */
import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { TOY_IDS } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { gestureSeconds } from './body';
import { angleDelta, headingTo } from './math';
import { viewerPoint } from './plan';
import { nextRandom } from './rng';
import type { Mind, SimDog } from './state';
import { fakeContext } from './testing';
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

/** One dog at home, standing at AT with its back to the viewer. */
function turnedAway(pack: (typeof DOG_PACKS)[number], mind: Partial<Mind>): { readonly home: typeof ctx; readonly w: World } {
  const home = { ...fakeContext([pack]), newMoods: false };
  const w = createWorld(home, { seed: 1, roster: [pack.id] });
  const dog = w.dogs[pack.id] as SimDog;
  const heading = angleDelta(0, toViewer + 170 * DEG);
  return { home, w: { ...w, toys: {}, dogs: { [pack.id]: { ...dog, pos: AT, heading, mind: { ...dog.mind, ...mind } } as SimDog } } };
}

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
    // The limit of seated.test.ts. As there, a look around (which always plays to its end) is not counted in the
    // longest spell; how often a spell passes the limit is counted with it.
    const most = 3.5;
    let longest = 0, where = '', standing = 0, long = 0, longestInAll = 0;
    for (const played of [true, false]) {
      for (let seed = 1; seed <= 30; seed++) {
        const act = company(seed);
        const spell: Record<string, number> = {}, inAll: Record<string, number> = {};
        let w = createWorld(ctx, { seed, roster });
        for (let i = 0; i < 150 * SIM_HZ; i++) {
          w = stepWorld(w, i === 0 ? roster.map((dog) => ({ kind: 'call', dog })) : played ? act(w) : [], ctx);
          for (const id of roster) {
            const d = w.dogs[id] as SimDog, r = d.mind.routine.kind;
            // (A dog held up on its way somewhere is still walking: Mind.stuck. A held turn waits for room.)
            const still = d.posture === 'stand' && d.posturePhase === null && d.speed < 0.02 && !d.mind.stuck && d.mind.turnHeldFor === 0 &&
              (d.petting !== null || (r !== 'toy' && r !== 'food' && r !== 'water'));
            if (still) standing++;
            const away = still && offViewer(d) > BACK;
            inAll[id] = away ? (inAll[id] ?? 0) + 1 / SIM_HZ : 0;
            spell[id] = away && d.mind.body.gesture === null ? (spell[id] ?? 0) + 1 / SIM_HZ : 0;
            longestInAll = Math.max(longestInAll, inAll[id]!);
            if (Math.abs(inAll[id]! - most) < 0.5 / SIM_HZ) long++;
            if (spell[id]! > longest) {
              longest = spell[id]!;
              where = `seed ${seed}${played ? ' with company' : ' alone'}, dog ${roster.indexOf(id) + 1}, t ${w.t.toFixed(2)}, ${r}`;
            }
          }
        }
      }
    }
    console.info(`its back to the viewer for at most ${longest.toFixed(2)} s (${where}), ${longestInAll.toFixed(2)} s with a look around; over ${most} s ${long} times in 60 sessions`);
    expect(standing).toBeGreaterThan(5000);
    expect(longest, where).toBeLessThanOrEqual(most);
    // (With the look around counted in: 16 times and 4.77 s before the time was counted across clips, 4 and 3.68 s after.)
    expect(long, 'spells over the limit').toBeLessThanOrEqual(6);
  }, 60_000);
});
