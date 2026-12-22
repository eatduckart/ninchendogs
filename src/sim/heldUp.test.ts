/**
 * A dog held up on its way does something that reads as its own choice within a few seconds: it goes
 * round, steps past, noses a toy aside, or lets that goal be. It never stays stepping on one spot,
 * which reads as wanting to come and not managing (the portrayal checklist, 8.2).
 */
import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { resolveAction } from '../dogs/types';
import type { ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { angleDelta, headingTo } from './math';
import { viewerPoint } from './plan';
import type { Mind, SimDog } from './state';
import { fakeContext } from './testing';
import { SIM_HZ, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

const roster = DOG_PACKS.map((p) => p.id);
const ctx = { ...fakeContext(DOG_PACKS), newMoods: false };
const DEG = Math.PI / 180;

/** Both dogs home, the toys lying where given, dog 1 as given and dog 2 resting out of the way. */
function scene(toys: Partial<Record<ToyId, Vec2>>, pos: Vec2, heading: number, mind: Partial<Mind>, other: Vec2 = { x: 0.505, z: -0.292 }): World {
  const w = createWorld(ctx, { seed: 1, roster });
  const [a, b] = roster.map((id) => w.dogs[id] as SimDog);
  return {
    ...w,
    toys: Object.fromEntries(Object.entries(toys).map(([toy, at]) => [toy, { pos: at, heldBy: null, inFlight: null }])),
    dogs: {
      [a!.id]: { ...a!, pos, heading, mind: { ...a!.mind, greeted: true, ...mind } },
      [b!.id]: { ...b!, pos: other, heading: 0, posture: 'lie', posturePhase: 'hold', action: 'lie',
        mind: { ...b!.mind, greeted: true, routine: { kind: 'rest', posture: 'lie', goal: null, facing: 0, hold: 90, settledAt: 0, until: 90 } } } as SimDog,
    },
  };
}

describe('a dog held up on its way', () => {
  it('within a stretch of the toy it goes after, turns to it and picks it up', () => {
    // A played session (2026-12-21): it stood 36 s here, setting off and stopping twice a second.
    let w = scene(
      { 'purple-chicken': { x: 0.05, z: 0.95 }, macaron: { x: -0.084, z: 0.083 }, ball: { x: -0.064, z: 0.615 }, rope: { x: -0.671, z: 0.591 } },
      { x: -0.16, z: 0.871 }, 136 * DEG,
      { routine: { kind: 'toy', stage: 'chase', toy: 'purple-chicken', detour: null, toPlayer: true, stageUntil: 0, points: [], leg: 0, teased: false, side: -2.2644, until: 60 } },
    );
    while (w.t < 10 && (w.dogs[roster[0]!] as SimDog).holding === null) w = stepWorld(w, [], ctx);
    expect((w.dogs[roster[0]!] as SimDog).holding).toBe('purple-chicken');
    expect(w.t).toBeLessThan(5);
  });

  it.each(['elsewhere', 'here, for a dog that has gone'])('turns to its toy and picks it up, though a moment ago it let a turn be %s', (where) => {
    const pos = { x: -0.1, z: 0.1 }, to = where === 'elsewhere' ? { x: -0.7, z: 0.6 } : pos;
    let w = scene({ ball: { x: 0.1, z: 0.1 } }, pos, -90 * DEG, {
      routine: { kind: 'toy', stage: 'chase', toy: 'ball', detour: null, toPlayer: true, stageUntil: 0, points: [], leg: 0, teased: false, reaching: true, until: 60 },
      giveWay: { goal: null, to, from: to, since: 0, until: 0, keep: 3, turn: true },
    });
    while (w.t < 5 && w.dogs[roster[0]!]!.holding === null) w = stepWorld(w, [], ctx);
    expect(w.dogs[roster[0]!]!.holding).toBe('ball');
  });

  it('comes to its toy afresh once that is tossed again', () => {
    const chase = { kind: 'toy', stage: 'chase', toy: 'ball', detour: null, toPlayer: true, stageUntil: 0, points: [], leg: 0, teased: false, reaching: true, until: 60 } as const;
    let w = scene({ ball: { x: 0.1, z: 0.1 } }, { x: -0.1, z: 0.1 }, -90 * DEG, { routine: chase });
    const reaching = (at: World): boolean => { const r = (at.dogs[roster[0]!] as SimDog).mind.routine; return r.kind === 'toy' && r.reaching === true; };
    w = stepWorld(w, [], ctx);
    expect(reaching(w)).toBe(true);
    w = stepWorld(w, [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.7, z: -0.4 } }], ctx);
    for (let t = 0; t < 3 * SIM_HZ && !w.toys.ball?.inFlight; t++) w = stepWorld(w, [], ctx);
    expect(w.toys.ball?.inFlight).toBeTruthy();
    w = stepWorld(w, [], ctx);
    expect((w.dogs[roster[0]!] as SimDog).mind.routine.kind).toBe('toy');
    expect(reaching(w)).toBe(false);
  });

  it('picks up the toy it stands facing, though it let an earlier turn be a moment ago', () => {
    // It lets a toy be when its turn to it is held by the other dog; facing the toy already, there is no turn to let be.
    let w = scene({ ball: { x: 0.1, z: 0.1 } }, { x: -0.5, z: 0.5 }, 2.2, { routine: { kind: 'toy', stage: 'chase', toy: 'ball', detour: null, toPlayer: true, stageUntil: 0, points: [], leg: 0, teased: false, until: 60 } });
    let before = w;
    const stage = (at: World): string => { const r = (at.dogs[roster[0]!] as SimDog).mind.routine; return r.kind === 'toy' ? r.stage : r.kind; };
    for (let t = 0; t < 10 * SIM_HZ && stage(w) === 'chase'; t++) { before = w; w = stepWorld(w, [], ctx); }
    expect(stage(w)).toBe('pickup');
    const dog = before.dogs[roster[0]!] as SimDog;
    const letBe = { goal: null, to: dog.pos, since: before.t - 1, until: before.t - 0.5, keep: before.t + 2, turn: true };
    const next = stepWorld({ ...before, dogs: { ...before.dogs, [dog.id]: { ...dog, mind: { ...dog.mind, giveWay: letBe } } as SimDog } }, [], ctx);
    expect(stage(next)).toBe('pickup');
  });

  it('never idles beside the toy it goes after with its back to the viewer (seed 7, no input after the opening)', () => {
    // It drew idle here from 15.9 to 22.0 s, up to 149 degrees from the viewer and going nowhere. An idle pose is standing about, whatever its routine.
    const idle = resolveAction(DOG_PACKS[0]!, 'idle');
    let w = createWorld(ctx, { seed: 7, roster }), spell = 0, longest = 0;
    for (let i = 0; i < 24.3 * SIM_HZ; i++) {
      w = stepWorld(w, i ? [] : roster.map((dog) => ({ kind: 'call', dog })), ctx);
      const d = w.dogs[roster[0]!] as SimDog;
      const away = Math.abs(angleDelta(headingTo(d.pos, viewerPoint(HOME)), d.heading)) > 110 * DEG;
      spell = d.action === idle && away ? spell + 1 / SIM_HZ : 0;
      longest = Math.max(longest, spell);
    }
    expect(longest).toBeLessThanOrEqual(3.5);
  });

  it('called over and held with its back to the viewer, lets that be, turns and looks at the player from where it is', () => {
    // From a calm session (seed 2): the other dog lies across its way beside the sofa.
    const [first, second] = roster, w0 = scene({ macaron: { x: -0.371, z: -0.501 }, 'purple-chicken': { x: 0.36, z: -0.92 } }, { x: -0.726, z: 0.56 }, 162 * DEG,
      { routine: { kind: 'player', stage: 'go', called: true, stageUntil: 0, until: 60 } }, { x: -0.308, z: 0.647 });
    // (The second dog is the one on its way here.)
    const [a, b] = [w0.dogs[first!] as SimDog, w0.dogs[second!] as SimDog];
    let w: World = { ...w0, dogs: {
      [second!]: { ...b, pos: a.pos, heading: a.heading, posture: 'stand', posturePhase: null, action: 'idle', mind: { ...b.mind, routine: a.mind.routine } } as SimDog,
      [first!]: { ...a, pos: b.pos, heading: 10 * DEG, posture: 'lie', posturePhase: 'hold', action: 'lie', mind: { ...a.mind, routine: b.mind.routine } } as SimDog,
    } };
    const off = (d: SimDog): number => Math.abs(angleDelta(headingTo(d.pos, viewerPoint(HOME)), d.heading));
    while (w.t < 10 && off(w.dogs[second!] as SimDog) > 110 * DEG) w = stepWorld(w, [], ctx);
    expect(w.t).toBeLessThanOrEqual(3.5);
    expect((w.dogs[second!] as SimDog).mind.routine).toMatchObject({ kind: 'look', at: 'player' });
  });

  it('lets a toy be only once its nose has come down to it, not when it ran out of time waiting for room', () => {
    const ball = { x: 0.1, z: 0.2 };
    const nudge = { toy: 'ball', stage: 'push', at: ball, way: 0, kind: 'idle', routineUntil: 60, until: 0.2 } as const;
    let w = scene({ ball }, { x: 0.1, z: -0.1 }, 0, { routine: { kind: 'idle', until: 60 }, nudge });
    while (w.t < 0.5) w = stepWorld(w, [], ctx);
    const { nudge: after, nosed } = (w.dogs[roster[0]!] as SimDog).mind;
    expect(after?.stage).toBe('done');
    expect(nosed?.toys ?? []).toEqual([]);
  });

  it('at a bowl keeps facing it while it waits its turn, its back to the viewer or not', () => {
    const at = HOME.spots['food-bowl'], pos = { x: at.x, z: at.z + 0.4 };
    let w = scene({}, pos, Math.PI, { routine: { kind: 'food', stage: 'wait', stageUntil: 0, until: 60 } });
    w = { ...w, bowls: { food: 'kibble', foodLeft: 1, water: 1 } };
    for (let i = 0; i < 4 * SIM_HZ; i++) {
      w = stepWorld(w, [], ctx);
      if ((w.dogs[roster[0]!] as SimDog).mind.routine.kind !== 'food') break;
      expect((w.dogs[roster[0]!] as SimDog).mind.backTurnedFor ?? 0).toBe(0);
    }
  });
});
