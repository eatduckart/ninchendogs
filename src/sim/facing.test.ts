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
import type { DogPack } from '../dogs/types';
import { fitCloseCamera, fitHomeCamera } from '../scenes/home/camera';
import { HOME } from '../scenes/home/layout';
import { startBeg } from './habits';
import { angleDelta, headingTo } from './math';
import { startPlayer } from './plan';
import type { Routine, SimDog } from './state';
import { fakeContext, fakePack } from './testing';
import type { World } from './types';
import { createWorld, stepWorld } from './world';

const DEG = Math.PI / 180;
/** Within the body's own turning tolerance (body.ts FACE_TOLERANCE, 0.2 rad) of out toward the viewer. */
const WITHIN_DEG = 12;

/** How far each dog's heading is from the camera, in every framing and aspect. */
function expectFacingViewer(dogs: readonly SimDog[]): void {
  for (const aspect of [786 / 1704, 0.9, 16 / 9]) {
    for (const fit of [fitHomeCamera(aspect, HOME), fitCloseCamera(aspect, HOME)]) {
      for (const d of dogs) {
        const off = Math.abs(angleDelta(d.heading, headingTo(d.pos, { x: fit.position.x, z: fit.position.z })));
        expect(off / DEG, `${d.id} at (${d.pos.x.toFixed(2)}, ${d.pos.z.toFixed(2)}), aspect ${aspect.toFixed(2)}`).toBeLessThan(WITHIN_DEG);
      }
    }
  }
}

function startWith(packs: readonly DogPack[], seed: number, routine: () => Routine): { ctx: ReturnType<typeof fakeContext>; w: World } {
  const ctx = fakeContext(packs);
  const w = createWorld(ctx, { seed, roster: packs.map((p) => p.id) });
  const dogs = Object.fromEntries(Object.entries(w.dogs).map(([id, d]) => [id, { ...(d as SimDog), mind: { ...(d as SimDog).mind, routine: routine() } }]));
  return { ctx, w: { ...w, dogs } };
}

describe('a dog at the player\'s feet faces out toward the viewer', () => {
  it('begging, with 2 at home', () => {
    const packs = ['a', 'b'].map((id) => fakePack(id, 'food-lover', { habits: [{ kind: 'begging' }] }));
    const start = startWith(packs, 5, () => startBeg(0));
    let w = start.w;
    for (let i = 0; i < 60 * 8; i++) w = stepWorld(w, [], start.ctx);
    const dogs = Object.values(w.dogs) as SimDog[];
    for (const d of dogs) expect(d.posture, d.id).toBe('sit');
    expectFacingViewer(dogs);
  });

  it('called over, sitting with the player after the greeting, with 2 at home', () => {
    const packs = ['a', 'b'].map((id) => fakePack(id, 'steady'));
    const start = startWith(packs, 9, () => startPlayer(0, true));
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
