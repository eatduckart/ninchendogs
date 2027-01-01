import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { angleDelta, distance, headingTo } from './math';
import { WATCH_YAW_RAD } from './plan';
import { nextRandom } from './rng';
import type { Routine, SimDog } from './state';
import { fakeContext } from './testing';
import { inPlainView, tossBody, tossView } from './tossPath';
import type { Intent, LookTarget, Vec2, World } from './types';
import { createWorld, stepWorld } from './world';

/** The most focused of the real packs: the one that hardly ever drops what it is doing for a toss, and only watches. */
const focused = (): DogPack => [...DOG_PACKS].sort((a, b) => b.personality.focus - a.personality.focus)[0] as DogPack;
const other = (): DogPack => DOG_PACKS.find((p) => p.id !== focused().id) as DogPack;

const isToy = (at: LookTarget | null): at is { readonly toy: ToyId } => typeof at === 'object' && at !== null && 'toy' in at;

const set = (w: World, id: string, patch: Partial<SimDog>, routine: Routine): World => {
  const dog = w.dogs[id] as SimDog;
  return { ...w, dogs: { ...w.dogs, [id]: { ...dog, ...patch, mind: { ...dog.mind, ...patch.mind, routine } } } };
};

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

describe('a dog watching a toss', () => {
  it.each(['today', 'wider'] as const)('follows the toy with its head only while the toy is where it can see it with a turn of its head, in the %s room', (size) => {
    const ctx = fakeContext(DOG_PACKS, { features: { 'home.room': size, ...(size === 'wider' && { 'play.dragToss': 'drag' as const }) } });
    const { floor } = ctx.layout;
    const roster = DOG_PACKS.map((p) => p.id);
    let watching = 0;
    for (let seed = 1; seed <= 8; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const draw = seeded(seed * 4099);
      for (let step = 0; step < 60 * 50; step++) {
        const toy = (): ToyId => TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId;
        // In the wider room every toss is a drag, to anywhere on the floor. (These seeds never meet the choice
        // between a flight and a low lob into view: tossPath.test.ts has that.)
        const aim = (): Vec2 => ({ x: floor.minX + draw() * (floor.maxX - floor.minX), z: floor.minZ + draw() * (floor.maxZ - floor.minZ) });
        const drag = (): Intent => { const to = aim(); return { kind: 'toss-toy', toy: toy(), to, aim: to }; };
        const intents: Intent[] = draw() >= 0.012 ? []
          : size === 'wider' ? [drag()] : [{ kind: 'toss-toy', toy: toy(), to: { x: draw() * 1.6 - 0.8, z: draw() * 0.9 - 0.6 } }];
        const next = stepWorld(w, intents, ctx);
        for (const id of roster) {
          const at = next.dogs[id]?.lookAt ?? null;
          if (!isToy(at)) continue;
          const toy = next.toys[at.toy];
          if (!toy || toy.heldBy) continue;
          const dog = w.dogs[id] as SimDog;
          // A toy passing right over it (well above) has no way round to look: plan withinWatch counts it as seen.
          if (distance(dog.pos, toy.pos) < 0.05) continue;
          // The dog fetching it follows it wherever it flies, its body already turning toward it (tossGaze below).
          const r = (next.dogs[id] as SimDog).mind.routine;
          if (r.kind === 'toy' && r.toy === at.toy) continue;
          watching++;
          // Judged from where it stood as it chose to look (the toy has moved on by one step since).
          expect(Math.abs(angleDelta(dog.heading, headingTo(dog.pos, toy.pos))), `seed ${seed}, t ${next.t.toFixed(2)}`).toBeLessThanOrEqual(WATCH_YAW_RAD + 0.1);
        }
        w = next;
      }
    }
    expect(watching).toBeGreaterThan(500);
  });

  it.each(['default', 'today', 'wider'] as const)('turns at ease to watch a toss behind it in the %s room, head up', (size) => {
    const ctx = size === 'default' ? fakeContext(DOG_PACKS) : fakeContext(DOG_PACKS, { features: { 'home.room': size } });
    const roster = DOG_PACKS.map((p) => p.id);
    const me = focused().id;
    let cases = 0;
    for (let seed = 1; seed <= 10; seed++) {
      let w = createWorld(ctx, { seed, roster });
      // Standing at ease, facing the window (its back to the room), the other dog well away to the side.
      w = set(w, me, { pos: { x: 0.25, z: -0.35 }, heading: Math.PI, speed: 0 }, { kind: 'idle', until: 100 });
      w = set(w, other().id, { pos: { x: -0.25, z: 0.45 }, heading: 0, speed: 0 }, { kind: 'idle', until: 100 });
      const bodies = DOG_PACKS.map((pack) => tossBody(pack, w.dogs[pack.id] as SimDog, ctx.layout));
      const toss: Vec2 = { x: 0.3, z: 0.25 };
      w = stepWorld(w, [{ kind: 'toss-toy', toy: 'ball', to: toss }], ctx);
      const flight = w.toys.ball?.inFlight;
      const dog = w.dogs[me] as SimDog;
      if (!flight || dog.mind.routine.kind !== 'look') continue;
      cases++;
      // It is curious, turning its body toward where the toy lands, and comes to watch the toy itself.
      expect(dog.mood).toBe('curious');
      let watched = 0, facing = Infinity;
      const landing = flight.to;
      for (let step = 0; step < 60 * 2.5; step++) {
        w = stepWorld(w, [], ctx);
        const d = w.dogs[me] as SimDog;
        if (isToy(d.lookAt)) watched++;
        facing = Math.min(facing, Math.abs(angleDelta(d.heading, headingTo(d.pos, landing))));
        expect(['curious', 'happy', 'playful', 'excited', 'watchful', 'content']).toContain(d.mood);
      }
      expect(watched).toBeGreaterThan(10);
      expect(facing).toBeLessThan(WATCH_YAW_RAD / 2);
      expect(inPlainView(landing, tossView(ctx.layout, bodies), bodies)).toBe(true);
    }
    expect(cases).toBeGreaterThan(5);
  });

  it('does not look half away at a toy thrown behind it while it sits: it keeps its own calm gaze', () => {
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    const me = focused().id;
    let cases = 0;
    for (let seed = 1; seed <= 6; seed++) {
      let w = createWorld(ctx, { seed, roster });
      // Sitting facing the player, the toss landing well behind it.
      w = set(w, me, { pos: { x: 0.1, z: 0.35 }, heading: 0, speed: 0 },
        { kind: 'rest', posture: 'sit', goal: null, facing: 0, hold: 60, settledAt: null, until: 100 });
      w = set(w, other().id, { pos: { x: -0.9, z: 0.4 }, heading: 0, speed: 0 }, { kind: 'idle', until: 100 });
      for (let step = 0; step < 60 * 4 && (w.dogs[me] as SimDog).posture !== 'sit'; step++) w = stepWorld(w, [], ctx);
      expect((w.dogs[me] as SimDog).posture).toBe('sit');
      w = stepWorld(w, [{ kind: 'toss-toy', toy: 'rope', to: { x: 0.1, z: -0.6 } }], ctx);
      const flight = w.toys.rope?.inFlight;
      if (!flight || (w.dogs[me] as SimDog).mind.routine.kind === 'toy') continue;
      cases++;
      for (let step = 0; step < 60 * 2; step++) {
        const before = w.dogs[me] as SimDog;
        w = stepWorld(w, [], ctx);
        const d = w.dogs[me] as SimDog;
        expect(d.posture).toBe('sit');
        const toy = w.toys.rope;
        if (isToy(d.lookAt) && toy) {
          expect(Math.abs(angleDelta(before.heading, headingTo(before.pos, toy.pos)))).toBeLessThanOrEqual(WATCH_YAW_RAD + 0.1);
        }
      }
    }
    expect(cases).toBeGreaterThan(3);
  });

  it('turns back to face the player once a toss it turned round to watch has landed, before doing anything else', () => {
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    for (const pack of DOG_PACKS) {
      let w = createWorld(ctx, { seed: 4, roster });
      const me = pack.id;
      // It has turned round to watch a toss land behind it (its back to the player), and the toy is down.
      const landing: Vec2 = { x: 0.2, z: -1.0 };
      w = set(w, me, { pos: { x: 0.2, z: 0 }, heading: Math.PI, speed: 0 }, { kind: 'look', at: landing, until: 0.5, then: 'player' });
      w = set(w, roster.find((id) => id !== me) as string, { pos: { x: -1.0, z: 0.5 }, heading: 0, speed: 0 }, { kind: 'idle', until: 100 });
      let turnedBack = false, faced = Infinity;
      for (let step = 0; step < 60 * 3; step++) {
        w = stepWorld(w, [], ctx);
        const d = w.dogs[me] as SimDog;
        const r = d.mind.routine;
        if (w.t > 0.5 && w.t < 2.4) {
          // Straight into a look back at the player: never settling down or wandering off with its back turned.
          expect(r.kind, `the dog turning back, t ${w.t.toFixed(2)}`).toBe('look');
          if (r.kind === 'look') expect(r.at).toBe('player');
          turnedBack = true;
        }
        faced = Math.min(faced, Math.abs(angleDelta(d.heading, headingTo(d.pos, HOME.player))));
      }
      expect(turnedBack).toBe(true);
      expect(faced, 'the dog turning back').toBeLessThan(WATCH_YAW_RAD / 2);
    }
  });
});
