import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { activeHabit, type DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { angleDelta, distance, headingTo } from './math';
import { nextRandom } from './rng';
import type { Routine, SimDog } from './state';
import { fakeContext } from './testing';
import type { Intent, LookTarget, Vec2, World } from './types';
import { createWorld, stepWorld } from './world';

/**
 * Where a dog's face points around a toss, as the sim asks for it (the engine draws the head from
 * these): the toss audit found a dog begging at the player's feet sitting angled across at them, its
 * head twisted to the edge of its turn to look up at the camera, and then, as it set off after a toss,
 * its head dropping to the floor spot where the toy would land while the toy was still in the air.
 *
 * Every framing of the home camera stands toward +z, square to the back wall, a few metres behind the
 * player's place (scenes/home/camera.ts): a dog faces the player when it faces out toward there.
 */
const VIEWER: Vec2 = { x: HOME.player.x, z: HOME.player.z + 3 };
const awayFromPlayer = (d: Pick<SimDog, 'pos' | 'heading'>): number => Math.abs(angleDelta(headingTo(d.pos, VIEWER), d.heading));
const isPoint = (at: LookTarget | null): at is Vec2 => typeof at === 'object' && at !== null && 'x' in at;

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

const set = (w: World, id: string, patch: Partial<SimDog>, routine: Routine): World => {
  const dog = w.dogs[id] as SimDog;
  return { ...w, dogs: { ...w.dogs, [id]: { ...dog, ...patch, mind: { ...dog.mind, routine } } } };
};

describe('a dog sitting at the player\'s feet', () => {
  const beggars = DOG_PACKS.filter((p) => activeHabit(p, 'begging'));

  it.each(beggars.map((p) => [p.id, p] as const))('begs facing out toward the player, not across at their feet (%s pack)', (_id, pack) => {
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    let w = createWorld(ctx, { seed: 3, roster });
    // The other dog well out of the way; the begging dog off to one side of the room.
    const other = DOG_PACKS.find((p) => p.id !== pack.id) as DogPack;
    w = set(w, other.id, { pos: { x: -1.0, z: -0.6 }, heading: 0, speed: 0 }, { kind: 'rest', posture: 'lie', goal: null, facing: 0, hold: 999, settledAt: null, until: 999 });
    w = set(w, pack.id, { pos: { x: 0.8, z: -0.4 }, heading: 0, speed: 0 }, { kind: 'idle', until: 0.5 });
    w = stepWorld(w, [{ kind: 'care-open' }], ctx);
    let sat = 0;
    for (let step = 0; step < 60 * 12; step++) {
      w = stepWorld(w, [], ctx);
      const d = w.dogs[pack.id] as SimDog;
      if (d.mind.routine.kind !== 'beg' || d.posture !== 'sit' || d.posturePhase !== 'hold') continue;
      sat++;
      // Its body faces out of the screen (within about ten degrees), so its head looks at the player without a twist.
      expect(awayFromPlayer(d), `t ${w.t.toFixed(2)}`).toBeLessThan((10 * Math.PI) / 180);
    }
    expect(sat).toBeGreaterThan(60);
  });

  it('sits facing out toward the player after bringing a toy back, whichever side of the player it sits', () => {
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    let stays = 0;
    for (let seed = 1; seed <= 6; seed++) {
      let w = createWorld(ctx, { seed, roster });
      for (const pack of DOG_PACKS) {
        // Each dog in its short, hopeful sit after a fetch.
        const dog = w.dogs[pack.id] as SimDog;
        w = set(w, pack.id, { pos: { x: dog.pos.x, z: 0.2 } }, { kind: 'player', stage: 'stay', called: false, stageUntil: 6, until: 8 });
      }
      for (let step = 0; step < 60 * 6; step++) {
        w = stepWorld(w, [], ctx);
        for (const pack of DOG_PACKS) {
          const d = w.dogs[pack.id] as SimDog;
          if (d.mind.routine.kind !== 'player' || d.posture !== 'sit' || d.posturePhase !== 'hold') continue;
          stays++;
          expect(awayFromPlayer(d), `${pack.id}, seed ${seed}, t ${w.t.toFixed(2)}`).toBeLessThan((10 * Math.PI) / 180);
        }
      }
    }
    expect(stays).toBeGreaterThan(200);
  });
});

describe('a dog setting off after a toss', () => {
  it('follows the toy itself up its arc while it flies, never looking down at the spot it will land on until it is down', () => {
    const ctx = fakeContext(DOG_PACKS);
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
