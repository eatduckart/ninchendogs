/**
 * A dog that sits just in front of the player's place to look up at the player (begging, called over,
 * staying a while after bringing a toy back) faces out toward the viewer (the camera), not across the screen at
 * the player's place: the frame audits found a begging dog there turned about 40 degrees to one side of
 * the camera, so its head sat at the edge of its sideways turn to look at the viewer, a twisted, cocked
 * head. A dog already sitting there when it begins to beg keeps the heading it sat with, so every
 * routine that sits there faces the same way. Checked against the home camera's real framings
 * (scenes/home/camera.ts) on a phone, a folding phone opened out and a wide screen.
 */
import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { fitFarFraming, fitNearFraming } from '../scenes/home/camera';
import { HOME } from '../scenes/home/layout';
import { startBeg } from './habits';
import { angleDelta, distance, headingTo } from './math';
import { startPlayer } from './plan';
import { nextRandom } from './rng';
import type { Routine, SimDog } from './state';
import { fakeContext, fakePack } from './testing';
import type { Intent, LookTarget, Vec2, World } from './types';
import { createWorld, stepWorld } from './world';

const DEG = Math.PI / 180;
/** Within the body's own turning tolerance (body.ts FACE_TOLERANCE, 0.2 rad) of out toward the viewer. */
const WITHIN_DEG = 12;

/** How far each dog's heading is from the camera, in every framing and aspect. */
function expectFacingViewer(dogs: readonly SimDog[]): void {
  for (const aspect of [786 / 1704, 0.9, 16 / 9]) {
    for (const fit of [fitFarFraming(aspect, HOME), fitNearFraming(aspect, HOME)]) {
      for (const d of dogs) {
        const off = Math.abs(angleDelta(d.heading, headingTo(d.pos, { x: fit.position.x, z: fit.position.z })));
        expect(off / DEG, `${d.id} at (${d.pos.x.toFixed(2)}, ${d.pos.z.toFixed(2)}), aspect ${aspect.toFixed(2)}`).toBeLessThan(WITHIN_DEG);
      }
    }
  }
}

function startWith(packs: readonly DogPack[], seed: number, routine: () => Routine, route?: 'closer'): { ctx: ReturnType<typeof fakeContext>; w: World } {
  const ctx = fakeContext(packs, route ? { features: { 'move.sideBySide': route } } : {});
  const w = createWorld(ctx, { seed, roster: packs.map((p) => p.id) });
  const dogs = Object.fromEntries(Object.entries(w.dogs).map(([id, d]) => [id, { ...(d as SimDog), mind: { ...(d as SimDog).mind, routine: routine() } }]));
  return { ctx, w: { ...w, dogs } };
}

describe('a greeting at the player\'s feet faces the viewer', () => {
  it.each([undefined, 'closer'] as const)('asking for attention with 2 at home (room %s)', (route) => {
    const packs = ['a', 'b'].map((id) => fakePack(id, 'food-lover', { habits: [{ kind: 'begging' }] }));
    const start = startWith(packs, 5, () => startBeg(0), route);
    let w = start.w;
    for (let i = 0; i < 60 * 8; i++) w = stepWorld(w, [], start.ctx);
    const dogs = Object.values(w.dogs) as SimDog[];
    for (const d of dogs) expect(d.posture, d.id).toBe('sit');
    expectFacingViewer(dogs);
  });

  it.each([undefined, 'closer'] as const)('called over, sitting with the player after the greeting, with 2 at home (room %s)', (route) => {
    const packs = ['a', 'b'].map((id) => fakePack(id, 'steady'));
    const start = startWith(packs, 9, () => startPlayer(0, true), route);
    let w = start.w;
    let sat: SimDog[] | null = null;
    for (let i = 0; i < 60 * 14 && !sat; i++) {
      w = stepWorld(w, [], start.ctx);
      const dogs = Object.values(w.dogs) as SimDog[];
      if (dogs.every((d) => d.mind.routine.kind === 'player' && d.posture === 'sit' && d.posturePhase === 'hold')) sat = dogs;
    }
    expect(sat, 'both dogs sitting at the player\'s feet').not.toBeNull();
    expectFacingViewer(sat ?? []);
  });

  it('begging after first sitting there with the player: the same heading, so no twist', () => {
    const packs = [fakePack('a', 'food-lover', { habits: [{ kind: 'begging' }] })];
    const start = startWith(packs, 4, () => startPlayer(0, false));
    let w = start.w;
    for (let i = 0; i < 60 * 6; i++) w = stepWorld(w, [], start.ctx);
    expect((w.dogs.a as SimDog).posture, 'sitting with the player first').toBe('sit');
    w = stepWorld(w, [{ kind: 'care-open' }], start.ctx);
    for (let i = 0; i < 60 * 4; i++) w = stepWorld(w, [], start.ctx);
    const dog = w.dogs.a as SimDog;
    expect(dog.mind.routine.kind).toBe('beg');
    expect(dog.posture).toBe('sit');
    expectFacingViewer([dog]);
  });

  it('bringing a toy back, then staying with the player', () => {
    const steady = fakePack('a', 'steady');
    const pack = fakePack('a', 'steady', { personality: { ...steady.personality, sociability: 1 } });
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const ctx = fakeContext([pack]);
      let w = createWorld(ctx, { seed, roster: ['a'] });
      w = stepWorld(w, [{ kind: 'toss-toy', toy: 'ball', to: { x: -0.6, z: -0.9 } }], ctx);
      const r0 = (w.dogs.a as SimDog).mind.routine;
      if (r0.kind !== 'toy' || !r0.toPlayer) continue;
      let dropped = -1;
      for (let i = 0; i < 60 * 25 && dropped < 0; i++) {
        w = stepWorld(w, [], ctx);
        const d = w.dogs.a as SimDog;
        const r = d.mind.routine;
        if (r.kind === 'toy' && r.stage === 'drop' && r.toPlayer) dropped = i;
      }
      expect(dropped, `seed ${seed}: the toy brought back to the player`).toBeGreaterThanOrEqual(0);
      // Set down, it stays a while with the player, settled where it stands.
      for (let i = 0; i < 60 * 2; i++) w = stepWorld(w, [], ctx);
      const d = w.dogs.a as SimDog;
      expect(d.mind.routine.kind, 'staying with the player').toBe('player');
      expect(d.holding).toBeNull();
      expectFacingViewer([d]);
      return;
    }
    throw new Error('no seed sent the dog to bring the toy back');
  });
});

/*
 * Around a toss (the toss work, 2026-12-18): the toss audit found a dog, as it set off after a toss, with
 * its head dropping to the floor spot where the toy would land while the toy was still in the air.
 */
const isPoint = (at: LookTarget | null): at is Vec2 => typeof at === 'object' && at !== null && 'x' in at;

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

describe('a dog setting off after a toss', () => {
  it.each([undefined, 'closer'] as const)('follows the toy itself up its arc while it flies, never looking down at the spot it will land on until it is down (room %s)', (route) => {
    const ctx = fakeContext(DOG_PACKS, route ? { features: { 'move.sideBySide': route } } : {});
    const roster = DOG_PACKS.map((p) => p.id);
    let flying = 0, landed = 0;
    for (let seed = 1; seed <= 10; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const draw = seeded(seed * 3301);
      for (let step = 0; step < 60 * 40; step++) {
        const intents: Intent[] = draw() < 0.01
          ? [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 1.6 - 0.8, z: draw() * 0.9 - 0.9 } }]
          : [];
        w = stepWorld(w, intents, ctx);
        for (const id of roster) {
          const d = w.dogs[id] as SimDog;
          const r = d.mind.routine;
          if (r.kind !== 'toy' || r.stage !== 'chase' || r.detour) continue;
          const toy = w.toys[r.toy];
          if (!toy) continue;
          if (toy.inFlight || toy.then) {
            flying++;
            // Its head is on the toy (or eased out for a gesture), never on the floor where the toy will come down
            // (rising to go after it with the toy past the other dog's head, it may look straight ahead instead).
            const down = (toy.then ?? toy.inFlight)!.to;
            if (isPoint(d.lookAt)) expect(distance(d.lookAt, down), `${id}, seed ${seed}, t ${w.t.toFixed(2)}`).toBeGreaterThan(0.6);
          } else if (isPoint(d.lookAt)) landed++;
        }
      }
    }
    expect(flying).toBeGreaterThan(300);
    expect(landed).toBeGreaterThan(300);
  });

  it('getting up from sitting or lying to go after it, always has somewhere to look: never left to its clip with its head down', () => {
    // The review of the toss fixes: a dog sent after a toss while it sat or lay rose for a second or two
    // with no gaze at all (its way to the toy, or the toy itself past the other dog's head), its head
    // following its rising clip, down and to one side.
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    let rising = 0;
    for (let seed = 1; seed <= 6; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const draw = seeded(seed * 4441);
      for (let step = 0; step < 60 * 60; step++) {
        const u = draw();
        const intents: Intent[] = u < 0.009
          ? [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 1.6 - 0.8, z: draw() * 1.0 - 0.9 } }]
          : u < 0.012 ? [{ kind: 'call', dog: roster[Math.floor(draw() * roster.length)] as string }] : [];
        w = stepWorld(w, intents, ctx);
        for (const id of roster) {
          const d = w.dogs[id] as SimDog;
          const r = d.mind.routine;
          if (r.kind !== 'toy' || r.stage !== 'chase' || d.posture === 'stand' || d.posture === 'nap' || d.mind.body.gesture !== null) continue;
          rising++;
          expect(d.lookAt, `${id}, seed ${seed}, t ${w.t.toFixed(2)}, ${d.posture} ${d.posturePhase}`).not.toBeNull();
        }
      }
    }
    expect(rising).toBeGreaterThan(300);
  });
});
