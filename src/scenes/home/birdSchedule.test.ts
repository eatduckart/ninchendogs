import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../../dogs/registry';
import { fakeContext } from '../../sim/testing';
import type { Intent, World } from '../../sim/types';
import { createWorld, stepWorld } from '../../sim/world';
import { BIRD_VISIT_SECONDS, birdMomentAt, birdPerchVisible, clearForBird, createBirdSchedule } from './birdSchedule';
import { blendFit, fitFarFraming, fitNearFraming, FOLLOW, panLimit, wallReach } from './camera';
import { HOME } from './layout';

const ctx = fakeContext(DOG_PACKS);
const roster = DOG_PACKS.map((p) => p.id);
const start = (): World => createWorld(ctx, { roster, seed: 42 });
const clearWorld = (): World => {
  const original = start();
  return { ...original, dogs: Object.fromEntries(roster.map((id, i) => [id, {
    ...original.dogs[id], pos: { x: (i - 0.5) * 0.7, z: 0.65 }, heading: 0, lookAt: 'player' as const,
  }])) };
};

describe('a quiet garden visit', () => {
  it('starts after the first minute and follows a deterministic, independent visual clock', () => {
    const a = createBirdSchedule(7), b = createBirdSchedule(7);
    let visible = 0, started = false;
    for (let i = 0; i < 2800; i++) {
      const left = a.step(0.1, true), right = b.step(0.1, true);
      expect(left).toEqual(right);
      if (i < 600) expect(left).toBeNull();
      if (left) { visible++; started = true; }
      if (started && !left) break;
    }
    expect(visible).toBeGreaterThan(50);
    expect(visible).toBeLessThanOrEqual(Math.ceil(BIRD_VISIT_SECONDS * 10));
  });

  it('waits for a clear moment at a due opportunity, and clears immediately mid-visit', () => {
    const clock = createBirdSchedule(32);
    for (let i = 0; i < 300; i++) expect(clock.step(1, false)).toBeNull();
    expect(clock.step(0, true)).toBeNull();
    expect(clock.step(0.3, true)).toBeNull();
    expect(clock.step(0.5, true)).not.toBeNull();
    expect(clock.step(0.01, false)).toBeNull();
    expect(clock.step(10, true)).toBeNull();
  });

  it('gives a change of who is home a quiet minute without restarting the visit clock', () => {
    const clock = createBirdSchedule(8);
    for (let i = 0; i < 300; i++) clock.step(1, false);
    clock.settle();
    for (let i = 0; i < 59; i++) expect(clock.step(1, true)).toBeNull();
    expect(clock.step(1, true)).not.toBeNull();
  });

  it('uses the room opening for the route and the visible perch', () => {
    const opening = { ...HOME.window, halfWidth: 1.6, sill: 8 };
    const view = fitNearFraming(390 / 844, HOME);
    expect(birdMomentAt(0, 1, opening).x).toBeLessThan(-opening.halfWidth);
    expect(birdMomentAt(BIRD_VISIT_SECONDS, 1, opening).x).toBeGreaterThan(opening.halfWidth);
    expect(birdPerchVisible(view, 390 / 844, { ...HOME, window: opening })).toBe(false);
    expect(birdPerchVisible(view, 390 / 844, HOME)).toBe(true);
  });

  it('uses a continuous horizontal route with a still perch for several seconds', () => {
    for (const direction of [-1, 1] as const) {
      const first = birdMomentAt(0, direction), middle = birdMomentAt(BIRD_VISIT_SECONDS / 2, direction);
      const end = birdMomentAt(BIRD_VISIT_SECONDS, direction);
      expect(first.x * direction).toBeLessThan(-HOME.window.halfWidth);
      expect(middle.x).toBe(0);
      expect(middle.flying).toBe(false);
      expect(end.x * direction).toBeGreaterThan(HOME.window.halfWidth);
      let x = first.x * direction;
      for (let i = 1; i <= 100; i++) {
        const moment = birdMomentAt(i * BIRD_VISIT_SECONDS / 100, direction);
        expect(moment.x * direction).toBeGreaterThanOrEqual(x - 1e-8);
        x = moment.x * direction;
      }
    }
  });
});

describe('a garden visit with the room clear', () => {
  it('requires the complete perch to be visible within the actual shape and HUD', () => {
    for (const aspect of [340 / 844, 360 / 844, 390 / 844, 884 / 1104, 1, 1280 / 900, 1920 / 1080]) {
      const near = fitNearFraming(aspect, HOME), far = fitFarFraming(aspect, HOME);
      expect(birdPerchVisible(near, aspect, HOME)).toBe(true);
      expect(birdPerchVisible(far, aspect, HOME)).toBe(true);
      for (const zoom of [0, 0.25, 0.5, 0.75, 1]) {
        const base = blendFit(near, far, zoom);
        const limit = panLimit(base, aspect, HOME, wallReach(far, aspect, HOME));
        for (const pan of [-limit, 0, limit]) for (const lift of [0.65 - base.position.y, 0, FOLLOW.maxLift]) {
          const fit = blendFit(near, far, zoom, pan, lift);
          // The same fit with a covered window must decline the visit.
          expect(birdPerchVisible(fit, aspect, HOME, { heightPx: 844, topPx: 600, bottomPx: 244 })).toBe(false);
        }
      }
    }
    const wide = fitNearFraming(1.6, HOME);
    const out = { ...wide, position: { ...wide.position, x: 10 }, target: { ...wide.target, x: 10 } };
    expect(birdPerchVisible(out, 1.6, HOME)).toBe(false);
  });

  it('skips any nearby or back-facing dog, a look toward the back wall, and a toss', () => {
    const current = clearWorld();
    const id = roster[0];
    const withDog = (patch: Partial<World['dogs'][string]>): World => ({ ...current, dogs: { ...current.dogs, [id]: { ...current.dogs[id], ...patch } } });
    expect(clearForBird(current, HOME.wallZ)).toBe(true);
    expect(clearForBird(withDog({ pos: { x: 0, z: HOME.wallZ + 0.55 } }), HOME.wallZ)).toBe(false);
    expect(clearForBird(withDog({ heading: Math.PI }), HOME.wallZ)).toBe(false);
    expect(clearForBird(withDog({ lookAt: { x: 0, z: HOME.wallZ } }), HOME.wallZ)).toBe(false);
    const toss = { pos: { x: 0.5, z: 0 }, heldBy: null, inFlight: { from: { x: 0.4, z: 0.2 }, to: { x: 0.1, z: 0 }, startedAt: 0, duration: 1, height: 0, arc: 0.3 } };
    expect(clearForBird({ ...current, toys: { ball: toss } }, HOME.wallZ)).toBe(false);
  });

  it('samples the opportunities in ordinary active care over several seeded room visits', () => {
    let starts = 0, shown = 0, possible = 0;
    for (const seed of [1, 7, 42, 77]) {
      let world = createWorld(ctx, { roster, seed });
      const clock = createBirdSchedule(seed);
      let wasShown = false;
      for (let tick = 0; tick < 60 * 600; tick++) {
        const intents: readonly Intent[] = tick % 1800 === 0 ? roster.map((dog) => ({ kind: 'call', dog }))
          : tick % 1800 === 240 ? [{ kind: 'serve-food', food: 'kibble' }] : [];
        const next = stepWorld(world, intents, ctx);
        const allowed = clearForBird(world, HOME.wallZ) && clearForBird(next, HOME.wallZ);
        if (allowed) possible++;
        const moment = clock.step(1 / 60, allowed);
        if (moment) {
          expect(allowed).toBe(true);
          expect(tick).toBeGreaterThan(60 * 60);
          if (!wasShown) starts++;
          shown++;
        }
        wasShown = moment !== null;
        world = next;
      }
    }
    expect(possible).toBeGreaterThan(0);
    expect(starts).toBeGreaterThan(0);
    expect(starts).toBeLessThanOrEqual(16);
    expect(shown).toBeLessThanOrEqual(starts * Math.ceil(BIRD_VISIT_SECONDS * 60));
    console.log('Four 10-minute room visits: ', { clearSeconds: Math.round(possible / 60), starts, visibleSeconds: Math.round(shown / 60) });
  }, 30_000);
});
