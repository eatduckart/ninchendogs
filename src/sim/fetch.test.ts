import { describe, expect, it } from 'vitest';
import type { DogPack } from '../dogs/types';
import { gripReach } from './body';
import { mouthPoint } from './fetch';
import { HOME } from '../scenes/home/layout';
import { settlePoint } from './navigation';
import { toward } from './plan';
import { angleDelta, distance } from './math';
import type { SimDog } from './state';
import { fakeContext, fakePack, runFor } from './testing';
import { SIM_DT, type Intent, type Vec2, type World } from './types';
import { createWorld } from './world';

const ARRIVE_M = 0.05;
const TIME_SLACK = SIM_DT + 1e-6;

const tossOnce = (to: Vec2) => {
  let sent = false;
  return (): readonly Intent[] => {
    if (sent) return [];
    sent = true;
    return [{ kind: 'toss-toy', toy: 'ball', to }];
  };
};

/** A playful test dog whose pickup and drop make contact part-way through their clips. */
function cuedPack(overrides: Partial<DogPack> = {}): DogPack {
  const base = fakePack('a', 'picky');
  return fakePack('a', 'picky', {
    actions: {
      ...base.actions,
      pickup: { kind: 'once', clip: { clip: 'pickup', seconds: 0.5 }, contactSeconds: 0.25, tags: ['play'] },
      drop: { kind: 'once', clip: { clip: 'drop', seconds: 0.45 }, contactSeconds: 0.2, tags: ['play'] },
    },
    ...overrides,
  });
}

interface Handoff {
  readonly kind: 'pickup' | 'drop';
  readonly prev: World;
  readonly next: World;
  /** Seconds from the gesture's start to the handoff step. */
  readonly at: number;
  /** Seconds the gesture played in all, once it ended. */
  played: number | null;
}

/** Plays one fetch and records each handoff and how long its gesture went on playing. */
function playFetch(pack: DogPack, seed: number, to: Vec2, seconds = 25) {
  const ctx = fakeContext([pack]);
  const handoffs: Handoff[] = [];
  const gestureSteps: { readonly prev: SimDog; readonly next: SimDog }[] = [];
  runFor(createWorld(ctx, { seed, roster: ['a'] }), ctx, seconds, tossOnce(to), (prev, next) => {
    const a = prev.dogs.a as SimDog, b = next.dogs.a as SimDog;
    const before = prev.toys.ball?.heldBy ?? null, after = next.toys.ball?.heldBy ?? null;
    const gesture = a.mind.body.gesture;
    if (before === null && after === 'a') handoffs.push({ kind: 'pickup', prev, next, at: next.t - a.actionStartedAt, played: null });
    if (before === 'a' && after === null) handoffs.push({ kind: 'drop', prev, next, at: next.t - a.actionStartedAt, played: null });
    if (gesture === 'pickup' || gesture === 'drop') {
      // Steps while the gesture plays on (the step it ends may already walk off).
      if (b.mind.body.gesture === gesture) gestureSteps.push({ prev: a, next: b });
      const open = handoffs.at(-1);
      if (b.mind.body.gesture !== gesture && open && open.kind === gesture && open.played === null) open.played = next.t - a.actionStartedAt;
    }
  });
  return { handoffs, gestureSteps };
}

describe('toy handoff at the clip’s contact', () => {
  it('hands the toy over at the clip’s contact and plays the clip to its end', () => {
    let pickups = 0, drops = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { handoffs } = playFetch(cuedPack(), seed, { x: 0.6, z: -0.7 });
      for (const h of handoffs) {
        const dog = h.next.dogs.a as SimDog;
        const [contact, length] = h.kind === 'pickup' ? [0.25, 0.5] : [0.2, 0.45];
        expect(dog.action).toBe(h.kind);
        expect(Math.abs(h.at - contact)).toBeLessThanOrEqual(TIME_SLACK);
        if (h.played !== null) {
          expect(h.played).toBeGreaterThanOrEqual(length - 1e-6);
          expect(h.played).toBeLessThanOrEqual(length + TIME_SLACK);
        }
        if (h.kind === 'pickup') pickups += 1;
        else drops += 1;
      }
    }
    expect(pickups).toBeGreaterThanOrEqual(6);
    expect(drops).toBeGreaterThanOrEqual(6);
  });

  it('without contactSeconds the handoff stays at the clip’s end', () => {
    let handoffs = 0;
    for (let seed = 1; seed <= 8; seed++) {
      for (const h of playFetch(fakePack('a', 'picky'), seed, { x: 0.6, z: -0.7 }).handoffs) {
        const before = h.prev.dogs.a as SimDog;
        const length = h.kind === 'pickup' ? 0.5 : 0.45;
        expect(before.action).toBe(h.kind);
        expect(before.mind.body.gesture).toBe(h.kind);
        expect((h.next.dogs.a as SimDog).mind.body.gesture).not.toBe(h.kind);
        expect(h.at).toBeGreaterThanOrEqual(length - 1e-6);
        expect(h.at).toBeLessThanOrEqual(length + TIME_SLACK);
        handoffs += 1;
      }
    }
    expect(handoffs).toBeGreaterThanOrEqual(12);
  });

  it('the grip meets the toy at contact, with only a small, gentle ease before it', () => {
    const pack = cuedPack();
    // Open floor, near the back wall, near the water bowl, and out by the side wall.
    const points: readonly Vec2[] = [{ x: 0.6, z: -0.7 }, { x: 0.2, z: -1.0 }, { x: -0.2, z: -0.2 }, { x: 1.2, z: 0.5 }];
    let pickups = 0;
    for (const to of points) {
      for (let seed = 1; seed <= 8; seed++) {
        const { handoffs, gestureSteps } = playFetch(pack, seed, to);
        for (const h of handoffs) {
          const prevToy = h.prev.toys.ball!, nextToy = h.next.toys.ball!;
          const dog = h.next.dogs.a as SimDog;
          if (h.kind === 'pickup') {
            expect(distance(prevToy.pos, nextToy.pos)).toBeLessThanOrEqual(0.01);
            pickups += 1;
          } else if (distance(nextToy.pos, mouthPoint(dog.pos, dog.heading, pack)) < 1e-6) {
            // Set down where the grip let go, unless the floor's edge or a prop moved it aside.
            expect(distance(prevToy.pos, nextToy.pos)).toBeLessThanOrEqual(0.01);
          }
        }
        for (const s of gestureSteps) {
          expect(distance(s.prev.pos, s.next.pos)).toBeLessThanOrEqual(pack.walkSpeed * SIM_DT + 1e-9);
          expect(Math.abs(angleDelta(s.prev.heading, s.next.heading))).toBeLessThanOrEqual(3 * SIM_DT + 1e-9);
        }
      }
    }
    expect(pickups).toBeGreaterThanOrEqual(24);
  });

  it('stands at the pack’s grip reach', () => {
    const pack = cuedPack({ gripReachM: 0.3 });
    expect(gripReach(pack)).toBe(0.3);
    let pickups = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const ctx = fakeContext([pack]);
      /** The pickup under way had a prop in the way of its place (its reach then meets the toy as near as the prop allows). */
      let byProp = false;
      runFor(createWorld(ctx, { seed, roster: ['a'] }), ctx, 25, tossOnce({ x: 0.6, z: -0.7 }), (prev, next) => {
        const a = prev.dogs.a as SimDog, b = next.dogs.a as SimDog;
        // A pickup starting (not the same reach down nosing a toy aside: world.ts NUDGE_GESTURE, outside the toy's pickup stage).
        const picking = b.mind.routine.kind === 'toy' && b.mind.routine.stage === 'pickup';
        if (a.mind.body.gesture !== 'pickup' && b.mind.body.gesture === 'pickup' && picking && next.toys.ball?.heldBy === null) {
          // (Unless a prop is in the way of that place: a toy lying by a bed's rim is reached from as near as the rim allows.)
          const ideal = toward(next.toys.ball.pos, b.pos, 0.3);
          byProp = distance(settlePoint(ideal, pack.radius, HOME), ideal) > 1e-6;
          if (!byProp) expect(Math.abs(distance(b.pos, next.toys.ball.pos) - 0.3)).toBeLessThanOrEqual(ARRIVE_M);
        }
        if (prev.toys.ball?.heldBy === null && next.toys.ball?.heldBy === 'a') {
          if (!byProp) {
            expect(distance(prev.toys.ball.pos, next.toys.ball.pos)).toBeLessThanOrEqual(0.01);
            pickups += 1;
          }
        }
      });
    }
    expect(pickups).toBeGreaterThanOrEqual(6);
  });
});
