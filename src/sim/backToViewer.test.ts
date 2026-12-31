/**
 * A dog that is stroked or called, stands about or rests never stays with its back to the viewer while it
 * has room to turn, which reads as turning away or waiting at the window (the portrayal checklist, 8.2 and
 * 8.4). Walking, eating, drinking and playing are free. A lying toy that holds its turn it steps clear of
 * first; a turn another dog holds still waits.
 */
import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { TOY_IDS } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { gestureSeconds } from './body';
import { clearance, footprint, FOOTPRINT_GAP_M, headSpace, passingSpace, pawsOf } from './footprint';
import { angleDelta, distance, headingTo } from './math';
import { viewerPoint } from './plan';
import { nextRandom } from './rng';
import type { Mind, SimDog } from './state';
import { fakeContext } from './testing';
import { RESTING_TOY } from './toyBodies';
import { SIM_HZ, type Intent, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

const DEG = Math.PI / 180;
const BACK = 110 * DEG;
/** The longest step to where it can turn (navigation TURN_SPOT_M, and the last of a step). */
const LONGEST_STEP_M = 0.2 + 0.005;
const AT: Vec2 = { x: 0.2, z: -0.4 };
const toViewer = headingTo(AT, viewerPoint(HOME));
const roster = DOG_PACKS.map((p) => p.id);
const ctx = { ...fakeContext(DOG_PACKS), newMoods: false };
const offViewer = (d: SimDog): number => Math.abs(angleDelta(headingTo(d.pos, viewerPoint(HOME)), d.heading));
const packOf = (id: string) => DOG_PACKS.find((p) => p.id === id)!;
const each = DOG_PACKS.map((p, i) => [i + 1, p] as const);
const sides = each.flatMap(([slot, p]) => (['ball', 'rope'] as const).flatMap((toy) => [[slot, toy, 'left', -1, p], [slot, toy, 'right', 1, p]] as const));
const stroke = (dog: string, i: number): readonly Intent[] =>
  i % 12 === 0 ? [{ kind: 'pet', dog, region: 'back', phase: i ? 'move' : 'start', strokeSpeed: 80 }] : [];

/** One dog at home, standing at AT with its back to the viewer. */
function turnedAway(pack: (typeof DOG_PACKS)[number], mind: Partial<Mind>, toys: World['toys'] = {}): { readonly home: typeof ctx; readonly w: World } {
  const home = { ...fakeContext([pack]), newMoods: false };
  const w = createWorld(home, { seed: 1, roster: [pack.id] });
  const dog = w.dogs[pack.id] as SimDog;
  const heading = angleDelta(0, toViewer + 170 * DEG);
  return { home, w: { ...w, toys, dogs: { [pack.id]: { ...dog, pos: AT, heading, mind: { ...dog.mind, ...mind } } as SimDog } } };
}

describe('a turn on the spot let be for the other dog', () => {
  const [pack, other] = DOG_PACKS;
  /** The first dog idles turned away, by `turn` degrees; the other stands right by it, `way` degrees round, stroked. */
  const pair = (turn: number, way: number, gap: number): World => {
    const heading = angleDelta(0, toViewer + turn * DEG), self = { pos: AT, heading, footprint: headSpace(pack!, false, false) };
    const near = (r: number): Vec2 => ({ x: AT.x + Math.sin(way * DEG) * r, z: AT.z + Math.cos(way * DEG) * r });
    let r = 0.1;
    while (clearance(self, { pos: near(r), heading: toViewer, footprint: headSpace(other!, false, false) }) < gap) r += 0.002;
    const w = createWorld(ctx, { seed: 1, roster }), a = w.dogs[pack!.id] as SimDog, b = w.dogs[other!.id] as SimDog;
    return { ...w, toys: {}, dogs: {
      [a.id]: { ...a, pos: AT, heading, mind: { ...a.mind, greeted: true, routine: { kind: 'idle', until: 60 } } } as SimDog,
      [b.id]: { ...b, pos: near(r), heading: toViewer, mind: { ...b.mind, greeted: true, routine: { kind: 'player', stage: 'stay', called: false, stageUntil: 60, until: 60 } } } as SimDog,
    } };
  };
  const scenes = [[130, 30, 0.05], [170, 30, 0.05], [-170, 330, 0.032]] as const;

  it.each(scenes)('is made in good time once the other has walked off (turned %i degrees, the other at %i)', (turn, way, gap) => {
    let w = pair(turn, way, gap), letBe = Infinity, away = 0, longest = 0;
    for (let i = 0; i < 8 * SIM_HZ; i++) {
      const off = w.t >= letBe + 0.5;
      if (off && w.dogs[other!.id]!.petting) {
        const b = w.dogs[other!.id] as SimDog, goal = { x: AT.x + (b.pos.x - AT.x) * 4, z: AT.z + (b.pos.z - AT.z) * 4 };
        w = { ...w, dogs: { ...w.dogs, [b.id]: { ...b, petting: null, mind: { ...b.mind, routine: { kind: 'wander', goal, then: 'look', until: 60 } } } as SimDog } };
      }
      w = stepWorld(w, off ? [] : stroke(other!.id, i), ctx);
      const d = w.dogs[pack!.id] as SimDog;
      if (d.mind.giveWay?.turn) letBe = Math.min(letBe, w.t);
      away = offViewer(d) > BACK ? away + 1 : 0;
      longest = Math.max(longest, away);
    }
    expect(letBe).toBeLessThan(3);
    expect(longest / SIM_HZ).toBeLessThanOrEqual(3.5);
  });

  it.each(scenes)('is not begun over and over while the other stays (turned %i degrees, the other at %i)', (turn, way, gap) => {
    let w = pair(turn, way, gap), since = -1, times = 0;
    for (let i = 0; i < 15 * SIM_HZ; i++) {
      w = stepWorld(w, stroke(other!.id, i), ctx);
      const g = (w.dogs[pack!.id] as SimDog).mind.giveWay;
      if (g && g.since !== since) { since = g.since; times++; }
    }
    expect(times).toBeGreaterThan(0);
    expect(times).toBeLessThanOrEqual(5);
  });
});

describe('a turn on the spot beside a lying toy', () => {
  /** Where a toy lies right by its hind end, to the left (-1) or right (1) of it. */
  const beside = (pack: (typeof DOG_PACKS)[number], side: number): Vec2 => {
    const heading = angleDelta(0, toViewer + 170 * DEG), fp = footprint(pack, false);
    const out = side * (fp.halfWidth + RESTING_TOY.halfWidth + FOOTPRINT_GAP_M + 0.002), back = -fp.rear;
    return { x: AT.x + Math.cos(heading) * out + Math.sin(heading) * back, z: AT.z - Math.sin(heading) * out + Math.cos(heading) * back };
  };

  it.each(sides)('is made with room to spare while the dog is stroked (pack %i, the %s to its %s)', (_slot, toy, _name, side, pack) => {
    const at = beside(pack, side);
    const { home, w: start } = turnedAway(pack, { routine: { kind: 'idle', until: 60 } }, { [toy]: { pos: at, heldBy: null, inFlight: null } });
    const lying = { pos: at, heading: 0, footprint: RESTING_TOY };
    const gap = (d: SimDog): number => clearance({ ...d, footprint: footprint(pack, false) }, lying);
    let w = start, faced = Infinity;
    for (let i = 0; i < 6 * SIM_HZ; i++) {
      const next = stepWorld(w, stroke(pack.id, i), home);
      const a = w.dogs[pack.id] as SimDog, b = next.dogs[pack.id] as SimDog;
      expect(Math.abs(angleDelta(a.heading, b.heading))).toBeLessThanOrEqual(3 / SIM_HZ + 1e-9);
      // It steps without turning, and turns without stepping.
      expect(a.heading === b.heading || distance(a.pos, b.pos) < 1e-9).toBe(true);
      expect(gap(b), 'its room from the toy').toBeGreaterThanOrEqual(FOOTPRINT_GAP_M - 1e-6);
      if (offViewer(b) < 5 * DEG) faced = Math.min(faced, next.t);
      w = next;
    }
    expect(faced, 'facing the viewer').toBeLessThanOrEqual(3.5);
    expect(distance((w.dogs[pack.id] as SimDog).pos, AT), 'how far it stepped').toBeLessThanOrEqual(LONGEST_STEP_M);
    expect(w.toys[toy]?.pos).toEqual(at);
  });

  it('is made while the dog is stroked again later, with its toys lying about it', () => {
    // A played session (seed 8): the first dog stroked at 5 s, the other at 41 s. It stood 23 s with its back to the viewer.
    let w = createWorld(ctx, { seed: 8, roster }), longest = 0;
    const spell: Record<string, number> = {};
    for (let i = 0; i < 120 * SIM_HZ; i++) {
      const [dog, k] = i < 24 * SIM_HZ ? [roster[0]!, i - 5 * SIM_HZ] : [roster[1]!, i - 41 * SIM_HZ];
      const end: Intent = { kind: 'pet', dog, region: 'back', phase: 'end', strokeSpeed: 80 };
      w = stepWorld(w, k === 6 * SIM_HZ ? [end] : k >= 0 && k < 6 * SIM_HZ ? stroke(dog, k) : [], ctx);
      for (const id of roster) {
        const d = w.dogs[id] as SimDog;
        const still = d.posture === 'stand' && d.speed < 0.02 && !d.mind.stuck;
        spell[id] = still && offViewer(d) > BACK ? (spell[id] ?? 0) + 1 / SIM_HZ : 0;
        longest = Math.max(longest, spell[id]!);
      }
    }
    expect(longest).toBeLessThanOrEqual(3.5);
  });

  it('is not begun by a bowl when a toy beside the dog is in its way back', () => {
    // A played session (seed 9, 88 s): stroked at the food bowl with the ball beside it, it set off six times in 4 s and never moved.
    const pack = DOG_PACKS[1]!;
    const { home, w: start } = turnedAway(pack, { routine: { kind: 'idle', until: 60 } }, { ball: { pos: { x: -0.235, z: 0.308 }, heldBy: null, inFlight: null } });
    let w: World = { ...start, dogs: { [pack.id]: { ...start.dogs[pack.id]!, pos: { x: -0.241, z: 0.1 }, heading: -87 * DEG } as SimDog } };
    // (Since 2026-12-25 one turn past the ball is right, too: it sets off once, and comes round.)
    let starts = 0, moved = 0;
    for (let i = 0; i < 5 * SIM_HZ; i++) {
      const was = w.dogs[pack.id] as SimDog;
      w = stepWorld(w, stroke(pack.id, i), home);
      const d = w.dogs[pack.id] as SimDog;
      if (d.mind.turnStep && !was.mind.turnStep) starts++;
      moved = Math.max(moved, distance(d.pos, { x: -0.241, z: 0.1 }));
    }
    const turned = Math.abs(angleDelta(-87 * DEG, (w.dogs[pack.id] as SimDog).heading)) > 45 * DEG;
    expect(starts === 0 || (starts === 1 && (moved > 0.05 || turned)), `${starts} starts, ${(moved * 100).toFixed(1)} cm`).toBe(true);
  });

  it('is made by stepping back from a bowl when that gives it room', () => {
    const pack = DOG_PACKS.find((p) => p.meal)!, bowl = HOME.spots['food-bowl'], pos = { x: bowl.x + pack.meal!.reachM, z: bowl.z };
    const home = { ...fakeContext([pack]), newMoods: false }, start = createWorld(home, { seed: 1, roster: [pack.id] }), dog = start.dogs[pack.id] as SimDog;
    let faced = Infinity;
    let w: World = {
      ...start, toys: { ball: { pos: { x: pos.x + 0.3 * Math.sin(210 * DEG), z: pos.z + 0.3 * Math.cos(210 * DEG) }, heldBy: null, inFlight: null } },
      dogs: { [pack.id]: { ...dog, pos, heading: -90 * DEG, mind: { ...dog.mind, greeted: true, routine: { kind: 'idle', until: 60 } } } as SimDog },
    };
    for (let i = 0; i < 6 * SIM_HZ; i++) {
      w = stepWorld(w, stroke(pack.id, i), home);
      if (offViewer(w.dogs[pack.id] as SimDog) < 5 * DEG) faced = Math.min(faced, w.t);
    }
    expect(faced).toBeLessThanOrEqual(3.5);
  });

  it('never goes round past its back to the player when the turn is a small one', () => {
    // A played session (seed 84, 181 s): stroked about 60 degrees off, it went the other 300 degrees round.
    const pack = DOG_PACKS[1]!;
    const toys = Object.fromEntries(([['ball', { x: -0.211, z: 0.551 }], ['macaron', { x: -0.522, z: 0.703 }], ['purple-chicken', { x: -0.059, z: 0.95 }]] as const)
      .map(([toy, pos]) => [toy, { pos, heldBy: null, inFlight: null }]));
    const { home, w: start } = turnedAway(pack, { routine: { kind: 'idle', until: 60 } }, toys);
    let w: World = { ...start, dogs: { [pack.id]: { ...start.dogs[pack.id]!, pos: { x: -0.258, z: 0.287 }, heading: -0.978 } as SimDog } };
    const from = offViewer(w.dogs[pack.id] as SimDog);
    let most = 0;
    for (let i = 0; i < 6 * SIM_HZ; i++) {
      w = stepWorld(w, stroke(pack.id, i), home);
      most = Math.max(most, offViewer(w.dogs[pack.id] as SimDog));
    }
    expect(from).toBeLessThan(75 * DEG);
    expect(most / DEG, 'degrees from the viewer').toBeLessThanOrEqual(from / DEG + 5);
  });

  it('still waits for another dog', () => {
    const [pack, other] = DOG_PACKS;
    const { w: single } = turnedAway(pack!, { routine: { kind: 'idle', until: 60 } });
    const both = createWorld(ctx, { seed: 1, roster });
    const idle = both.dogs[other!.id] as SimDog;
    let w: World = {
      ...both, toys: { ball: { pos: { x: AT.x - 0.24, z: AT.z }, heldBy: null, inFlight: null } },
      dogs: {
        [pack!.id]: single.dogs[pack!.id]!,
        [other!.id]: { ...idle, pos: { x: AT.x + 0.32, z: AT.z }, heading: toViewer, posture: 'lie', posturePhase: 'hold', action: 'lie',
          mind: { ...idle.mind, routine: { kind: 'rest', posture: 'lie', goal: null, facing: toViewer, hold: 60, settledAt: 0, until: 60 } } } as SimDog,
      },
    };
    const gap = (v: World): number => {
      const d = v.dogs[pack!.id] as SimDog, o = v.dogs[other!.id] as SimDog;
      return clearance({ ...d, footprint: footprint(pack!, false) }, { ...o, footprint: footprint(other!, false) });
    };
    const from = gap(w);
    for (let i = 0; i < 6 * SIM_HZ; i++) {
      w = stepWorld(w, stroke(pack!.id, i), ctx);
      expect(gap(w)).toBeGreaterThanOrEqual(Math.min(from, FOOTPRINT_GAP_M) - 1e-6);
    }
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
    // The limit of seated.test.ts. As there, a look around (which always plays to its end) is not counted in the
    // longest spell; how often a spell passes the limit is counted with it.
    const most = 3.5;
    let longest = 0, where = '', standing = 0, long = 0, longestInAll = 0, waits = 0, made = 0, dropped = 0, over = 0, brushed = 0, farthest = 0;
    // How far it is over a toy lying out, and over the rim of a bowl, the basket or a bed (its legs, hind end and tail).
    const overToy = (d: SimDog, w: World): number => Math.max(0, ...TOY_IDS.map((id) => w.toys[id]).flatMap((t) => !t || t.heldBy || t.inFlight ? [] :
      [-clearance({ ...d, footprint: footprint(packOf(d.id), d.holding !== null) }, { pos: t.pos, heading: 0, footprint: RESTING_TOY })]));
    const overRim = (d: SimDog): number => {
      const drawn = passingSpace(packOf(d.id), false, false), legs = { front: pawsOf(footprint(packOf(d.id), false)).front, rear: drawn.rear, halfWidth: drawn.halfWidth };
      return Math.max(0, ...HOME.obstacles.map((o) => -clearance({ ...d, footprint: legs }, { pos: o, heading: 0, footprint: { front: 0, rear: 0, halfWidth: o.r } })));
    };
    for (const played of [true, false]) {
      for (let seed = 1; seed <= 30; seed++) {
        const act = company(seed);
        const spell: Record<string, number> = {}, inAll: Record<string, number> = {}, wait: Record<string, number> = {};
        const past: Record<string, boolean> = {};
        const from: Record<string, { readonly toy: number; readonly rim: number; readonly d: SimDog } | null> = {};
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
            // A turn that waits, and one made with a step or the other way round (Mind.turnStep) from start to end.
            // (The time it lets the turn be for the other dog is part of the wait: Mind.giveWay.)
            const letBe = d.mind.giveWay?.turn === true && d.mind.giveWay.keep > w.t;
            const waiting = d.posture === 'stand' && d.speed < 0.02 && !d.mind.stuck && (d.mind.turnHeldFor > 0 || letBe) && offViewer(d) > BACK && r !== 'toy' && r !== 'food' && r !== 'water';
            wait[id] = waiting ? (wait[id] ?? 0) + 1 / SIM_HZ : 0;
            if (Math.abs(wait[id]! - most) < 0.5 / SIM_HZ) waits++;
            past[id] = d.mind.turnStep ? d.mind.turnStep.over === true : past[id] ?? false;
            if (d.mind.turnStep) {
              const at = { toy: overToy(d, w), rim: overRim(d), d }, start = (from[id] ??= at);
              // (A turn past the toys, Mind.turnStep over, is an ordinary turn on the spot as if they were not there: turnCloseToy.test.ts.)
              if (!d.mind.turnStep.over) {
                over = Math.max(over, at.toy - start.toy);
                brushed = Math.max(brushed, at.rim - start.rim);
              }
            } else if (from[id]) {
              const { d: was } = from[id]!;
              if (!past[id]) farthest = Math.max(farthest, distance(was.pos, d.pos));
              if (past[id]) { /* Its step off has its own limit, navigation.ts STEP_OFF_ON_M. */ } else if (distance(was.pos, d.pos) < 0.01 && Math.abs(angleDelta(was.heading, d.heading)) < 5 * DEG) dropped++;
              else made++;
              from[id] = null;
            }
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
    console.info(`${made} turns made with a step or the other way round, ${dropped} begun and dropped at once; ${waits} waited over ${most} s; at most ${(over * 100).toFixed(1)} cm further over a toy and ${(brushed * 100).toFixed(1)} cm over a rim`);
    expect(made).toBeGreaterThan(50);
    // (Its walk plays forward while it steps back, so a long step slides its paws: navigation TURN_SPOT_M.)
    expect(farthest, 'the longest step').toBeLessThanOrEqual(LONGEST_STEP_M);
    expect(dropped, 'begun and dropped at once, a start and stop on the spot').toBeLessThanOrEqual(5);
    // (8 before it stepped clear or went the other way round. Until 2026-12-22 a turn let be was not counted, and this
    // was 2; counted whole, it was 3 then too.)
    expect(waits, 'turns that wait over the limit').toBeLessThanOrEqual(3);
    expect(over, 'further over a toy than it stood').toBeLessThanOrEqual(0.005);
    expect(brushed, 'further over a rim than it stood').toBeLessThanOrEqual(0.005);
    expect(standing).toBeGreaterThan(5000);
    expect(longest, where).toBeLessThanOrEqual(most);
    // (With the look around counted in: 16 times and 4.77 s before the time was counted across clips, 4 and 3.68 s after.)
    expect(long, 'spells over the limit').toBeLessThanOrEqual(6);
  }, 60_000);
});
