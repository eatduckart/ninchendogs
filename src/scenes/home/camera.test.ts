import { describe, expect, it } from 'vitest';
import {
  blendFit,
  createCameraDirector,
  fitNearFraming,
  fitFarFraming,
  followFraming,
  framingFit,
  FOLLOW,
  FAR_FIT,
  panLimit,
  pitchForAspect,
  roomFraming,
  roomSubjects,
  shapeChanged,
  projectToScreen,
  tossCameraOf,
  easeToward,
  wallReach,
  type CameraFit,
  type FramingSubject,
} from './camera';
import { HOME } from './layout';
import { homeFor } from './roomSize';

/** Portrait phone, Fold cover screen, unfolded Fold, tablet portrait, desktop. */
const ASPECTS = [390 / 844, 0.42, 0.89, 0.75, 1440 / 900, 16 / 9];
/** A 390 x 844 phone, the unfolded Fold and a desktop window. */
const SCREENS = [[390, 844], [884, 1104], [1440, 900]] as const;
const frontCorners = [
  { x: HOME.floor.minX, y: 0, z: HOME.floor.maxZ },
  { x: HOME.floor.maxX, y: 0, z: HOME.floor.maxZ },
];
/** On-screen height in CSS px of a dog `height` tall standing at (x, z). */
const dogPx = (fit: CameraFit, aspect: number, screenHeight: number, x: number, z: number, height: number): number =>
  (projectToScreen(fit, aspect, { x, y: 0, z }).y - projectToScreen(fit, aspect, { x, y: height, z }).y) * screenHeight;
const rug = HOME.spots.rug;

describe('the far framing (the whole floor)', () => {
  it.each(ASPECTS)('keeps the whole walkable floor on screen at aspect %f', (aspect) => {
    const fit = fitFarFraming(aspect, HOME);
    for (const corner of [...frontCorners, { x: HOME.floor.minX, y: 0, z: HOME.floor.minZ }, { x: HOME.floor.maxX, y: 0, z: HOME.floor.minZ }]) {
      const p = projectToScreen(fit, aspect, corner);
      expect(p.depth).toBeGreaterThan(0);
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(1);
    }
  });

  it.each(ASPECTS)('keeps the floor above the Care button and the top clear at aspect %f', (aspect) => {
    const fit = fitFarFraming(aspect, HOME);
    for (const corner of frontCorners) expect(projectToScreen(fit, aspect, corner).y).toBeLessThan(FOLLOW.safe.bottom - 0.1);
    const backHead = { x: 0, y: FAR_FIT.dogHeight, z: HOME.floor.minZ };
    expect(projectToScreen(fit, aspect, backHead).y).toBeGreaterThanOrEqual(FAR_FIT.topClear - 1e-9);
  });

  it('fills the width on portrait phones, with the dogs low, just above the Care button, and the window above them', () => {
    const aspect = 390 / 844;
    const fit = fitFarFraming(aspect, HOME);
    const left = projectToScreen(fit, aspect, frontCorners[0]);
    expect(left.x).toBeLessThan(0.15);
    // A dog's body at the very corner still has screen beside it.
    expect(projectToScreen(fit, aspect, { ...frontCorners[0], x: HOME.floor.minX - 0.22 }).x).toBeGreaterThan(0);
    const middle = projectToScreen(fit, aspect, { x: 0, y: 0.3, z: (HOME.floor.minZ + HOME.floor.maxZ) / 2 });
    expect(middle.y).toBeGreaterThan(0.5);
    expect(middle.y).toBeLessThan(0.7);
    const arch = projectToScreen(fit, aspect, { x: 0, y: HOME.window.spring + HOME.window.halfWidth, z: HOME.wallZ });
    expect(arch.y).toBeGreaterThan(0.1);
    expect(arch.y).toBeLessThan(middle.y - 0.25);
  });

  it('stands toward +Z and looks slightly down, steeper on tall screens', () => {
    const fit = fitFarFraming(0.46, HOME);
    expect(fit.position.z).toBeGreaterThan(HOME.floor.maxZ);
    expect(fit.position.y).toBeGreaterThan(1);
    expect(fit.target.y).toBeLessThan(fit.position.y);
    expect(pitchForAspect(0.46)).toBeGreaterThan(pitchForAspect(1.78));
  });

  it('copes with a zero-height canvas without producing nonsense', () => {
    const fit = fitFarFraming(Number.POSITIVE_INFINITY, HOME);
    expect(Number.isFinite(fit.position.y)).toBe(true);
    expect(Number.isFinite(fitNearFraming(Number.NaN, HOME).position.y)).toBe(true);
  });
});

describe('the near framing (follow at its nearest)', () => {
  it('shows each dog about three times taller on a 390 x 844 phone, the window still reading at the top', () => {
    const aspect = 390 / 844;
    const far = fitFarFraming(aspect, HOME);
    const near = fitNearFraming(aspect, HOME);
    for (const height of [0.5, 0.375]) {
      const ratio = dogPx(near, aspect, 844, rug.x, rug.z, height) / dogPx(far, aspect, 844, rug.x, rug.z, height);
      expect(ratio).toBeGreaterThan(2.7);
      expect(ratio).toBeLessThan(3.4);
      // About a quarter larger than the near framing before G2's follow-up (107 and 81 px on the rug).
      expect(dogPx(near, aspect, 844, rug.x, rug.z, height)).toBeGreaterThan(1.24 * 107 * (height / 0.5));
    }
    // The arch's crown is just cut by the top edge; where the arch springs from its sides is well in view.
    const arch = projectToScreen(near, aspect, { x: 0, y: HOME.window.spring + HOME.window.halfWidth, z: HOME.wallZ });
    expect(arch.y).toBeLessThan(0);
    expect(arch.y).toBeGreaterThan(-0.1);
    const spring = projectToScreen(near, aspect, { x: 0, y: HOME.window.spring, z: HOME.wallZ });
    expect(spring.y).toBeGreaterThan(0.15);
    expect(spring.y).toBeLessThan(0.35);
  });

  it.each(SCREENS)('comes nearer and lower than the far framing and keeps the front of the floor above the Care button on %i x %i', (w, h) => {
    const aspect = w / h;
    const far = fitFarFraming(aspect, HOME);
    const near = fitNearFraming(aspect, HOME);
    expect(near.position.y).toBeLessThan(far.position.y);
    expect(Math.hypot(near.position.y, near.position.z - rug.z)).toBeLessThan(Math.hypot(far.position.y, far.position.z - rug.z));
    expect(dogPx(near, aspect, h, rug.x, rug.z, 0.5)).toBeGreaterThan(1.2 * dogPx(far, aspect, h, rug.x, rug.z, 0.5));
    expect(projectToScreen(near, aspect, { x: 0, y: 0, z: HOME.floor.maxZ }).y).toBeLessThanOrEqual(0.8 + 1e-6);
  });

  it.each(SCREENS)('frames the middle of the rug, and the bowls and the basket within a slide, on %i x %i', (w, h) => {
    const aspect = w / h;
    const near = fitNearFraming(aspect, HOME);
    const far = fitFarFraming(aspect, HOME);
    const onScreen = (fit: CameraFit, x: number, z: number): boolean => {
      const p = projectToScreen(fit, aspect, { x, y: 0, z });
      return p.x >= 0 && p.x <= 1 && p.y < 0.85;
    };
    for (const x of [rug.x - 0.5, rug.x, rug.x + 0.5]) expect(onScreen(near, x, rug.z)).toBe(true);
    const limit = panLimit(near, aspect, HOME, wallReach(far, aspect, HOME));
    for (const id of ['food-bowl', 'water-bowl', 'toy-basket'] as const) {
      const spot = HOME.spots[id];
      const slid = blendFit(near, far, 0, Math.max(-limit, Math.min(limit, spot.x)));
      expect(onScreen(slid, spot.x, spot.z), id).toBe(true);
    }
  });

  it('keeps where the arch springs in view on the unfolded Fold and on a desktop, the crown only a little past the top', () => {
    for (const aspect of [884 / 1104, 1440 / 900]) {
      const near = fitNearFraming(aspect, HOME);
      expect(projectToScreen(near, aspect, { x: 0, y: HOME.window.spring, z: HOME.wallZ }).y).toBeGreaterThan(0);
      expect(projectToScreen(near, aspect, { x: 0, y: HOME.window.spring + HOME.window.halfWidth, z: HOME.wallZ }).y).toBeGreaterThan(-0.3);
    }
  });
});

const phone = 390 / 844;
const dog = (x: number, z: number, height = 0.5, y = 0): FramingSubject => ({ x, z, y, height });
const allInside = (fit: CameraFit, aspect: number, subjects: readonly FramingSubject[]): boolean =>
  subjects.every((s) => [s.y, s.y + s.height].every((y) => {
    const p = projectToScreen(fit, aspect, { x: s.x, y, z: s.z });
    return p.x > 0 && p.x < 1 && p.y > 0 && p.y < FOLLOW.safe.bottom + 1e-6;
  }));

describe('the follow framing', () => {
  it('comes all the way to the near framing when the dogs are together on the rug', () => {
    const framing = followFraming(fitNearFraming(phone, HOME), fitFarFraming(phone, HOME), phone, HOME, [dog(-0.15, -0.1), dog(0.2, 0, 0.375)]);
    expect(framing.zoom).toBe(0);
  });

  it('slides toward a dog curled on the sofa and keeps the other in view', () => {
    const near = fitNearFraming(phone, HOME);
    const far = fitFarFraming(phone, HOME);
    const seat = HOME.spots.sofa;
    const subjects = [dog(seat.x, seat.z, 0.5, 0.35), dog(0.45, -0.55, 0.375)];
    const framing = followFraming(near, far, phone, HOME, subjects);
    expect(framing.pan).toBeLessThan(0);
    expect(framing.zoom).toBeLessThan(0.5);
    const fit = framingFit(near, far, framing);
    expect(allInside(fit, phone, subjects)).toBe(true);
  });

  it.each([[-1.3, 0.9, 1.3, -1.1], [1.3, 0.9, -1.3, 0.9], [0, -1.15, 0, 0.95]])(
    'keeps dogs at (%f, %f) and (%f, %f), far apart, both on screen',
    (ax, az, bx, bz) => {
      const near = fitNearFraming(phone, HOME);
      const far = fitFarFraming(phone, HOME);
      const subjects = [dog(ax, az), dog(bx, bz, 0.375)];
      const framing = followFraming(near, far, phone, HOME, subjects);
      expect(allInside(framingFit(near, far, framing), phone, subjects)).toBe(true);
    },
  );

  it.each(SCREENS)('never slides to show more of a side wall than the far framing does, and a glimpse more, on %i x %i', (w, h) => {
    const aspect = w / h;
    const near = fitNearFraming(aspect, HOME);
    const far = fitFarFraming(aspect, HOME);
    const halfSeen = (fit: CameraFit): number => {
      const corner = projectToScreen(fit, aspect, { x: fit.position.x, y: 0, z: HOME.wallZ });
      return corner.depth * Math.tan(fit.fov / 2) * aspect;
    };
    const reach = wallReach(far, aspect, HOME);
    expect(reach).toBeLessThanOrEqual(halfSeen(far) + 0.3 + 1e-9);
    for (const x of [-1.35, 1.35]) {
      for (const z of [-1.1, 0.9]) {
        const framing = followFraming(near, far, aspect, HOME, [dog(x, z, 0.375)]);
        // The slide's reach is measured before the camera rises; risen, it sees a few centimetres more.
        const slid = blendFit(near, far, framing.zoom, framing.pan);
        const risen = framingFit(near, far, framing);
        expect(Math.abs(framing.pan)).toBeLessThanOrEqual(panLimit(blendFit(near, far, framing.zoom), aspect, HOME, reach) + 1e-9);
        expect(Math.abs(slid.position.x) + halfSeen(slid)).toBeLessThanOrEqual(Math.max(reach, halfSeen(slid)) + 1e-6);
        expect(Math.abs(risen.position.x) + halfSeen(risen)).toBeLessThanOrEqual(Math.max(reach, halfSeen(slid)) + 0.1);
      }
    }
  });

  it('is the near framing at zoom 0 and the far one at zoom 1', () => {
    const near = fitNearFraming(phone, HOME);
    const far = fitFarFraming(phone, HOME);
    expect(blendFit(near, far, 0).position).toEqual(near.position);
    expect(blendFit(near, far, 1).position.y).toBeCloseTo(far.position.y, 9);
    expect(blendFit(near, far, 1).pitch).toBeCloseTo(far.pitch, 9);
  });

  it.each(SCREENS)('sets the dogs low, just above the Care button, with the window above them, on %i x %i', (w, h) => {
    const aspect = w / h;
    const near = fitNearFraming(aspect, HOME);
    const far = fitFarFraming(aspect, HOME);
    for (const subjects of [[dog(-0.15, -0.1), dog(0.2, 0, 0.375)], [dog(-0.25, 0.56), dog(0.25, 0.56, 0.375)]]) {
      const framing = followFraming(near, far, aspect, HOME, subjects);
      expect(framing.lift).toBeGreaterThan(0);
      const fit = framingFit(near, far, framing);
      expect(allInside(fit, aspect, subjects)).toBe(true);
      for (const s of subjects) {
        // Feet in the lowest quarter above the Care button: little bare floor below the dogs.
        const feet = projectToScreen(fit, aspect, { x: s.x, y: 0, z: s.z }).y;
        expect(feet).toBeGreaterThan(0.74);
        expect(feet).toBeLessThan(FOLLOW.safe.bottom);
      }
      // The window's arch is in view above them.
      expect(projectToScreen(fit, aspect, { x: 0, y: HOME.window.spring, z: HOME.wallZ }).y).toBeGreaterThan(0);
    }
  });

  it('never rises past what keeps a dog at the front of the floor above the Care button', () => {
    const near = fitNearFraming(phone, HOME);
    const far = fitFarFraming(phone, HOME);
    const front = [dog(-0.3, HOME.floor.maxZ), dog(0.3, HOME.floor.maxZ, 0.375)];
    const framing = followFraming(near, far, phone, HOME, front);
    expect(allInside(framingFit(near, far, framing), phone, front)).toBe(true);
    const rug = followFraming(near, far, phone, HOME, [dog(-0.15, -0.1), dog(0.2, 0, 0.375)]);
    expect(framing.lift).toBeLessThan(rug.lift);
  });
});

describe('resizing', () => {
  it('cuts to the new framing only for a new screen shape: the first fit, a rotation, a fold', () => {
    expect(shapeChanged(null, 0.46)).toBe(true);
    expect(shapeChanged(390 / 844, 844 / 390)).toBe(true);
    expect(shapeChanged(390 / 844, 884 / 1104)).toBe(true);
    // A phone's address bar sliding away, or a change of quality at the same size, keeps easing.
    expect(shapeChanged(390 / 844, 390 / 800)).toBe(false);
    expect(shapeChanged(390 / 844, 390 / 844)).toBe(false);
  });
});

describe('easing', () => {
  const limits = { maxSpeed: 0.5, maxAccel: 1, settleTime: 0.8 };
  const dt = 1 / 60;

  it('settles on the goal without overshooting, never past its top speed, gathering and shedding speed gently', () => {
    let state = { value: 0, velocity: 0 };
    let largestKick = 0;
    let fastest = 0;
    let arrivedAt = -1;
    for (let i = 0; i < 60 * 10; i++) {
      const next = easeToward(state.value, 1, state.velocity, limits, dt);
      expect(next.value).toBeLessThanOrEqual(1);
      largestKick = Math.max(largestKick, Math.abs(next.velocity - state.velocity));
      fastest = Math.max(fastest, Math.abs(next.velocity));
      state = next;
      if (arrivedAt < 0 && state.value === 1 && state.velocity === 0) arrivedAt = i;
    }
    expect(fastest).toBeLessThanOrEqual(limits.maxSpeed + 1e-12);
    // The speed changes by at most the acceleration limit each frame: no jolt.
    expect(largestKick).toBeLessThanOrEqual(limits.maxAccel * dt + 1e-12);
    // And it arrives: still, exactly on the goal, not creeping forever.
    expect(arrivedAt).toBeGreaterThan(0);
  });

  it('turns back smoothly when the goal moves behind it', () => {
    let state = { value: 0, velocity: 0.5 };
    let largestKick = 0;
    for (let i = 0; i < 60 * 10; i++) {
      const next = easeToward(state.value, -0.5, state.velocity, limits, dt);
      largestKick = Math.max(largestKick, Math.abs(next.velocity - state.velocity));
      state = next;
    }
    expect(largestKick).toBeLessThanOrEqual(limits.maxAccel * dt + 1e-12);
    expect(state.value).toBeCloseTo(-0.5, 3);
  });

  it('stays put when there is nowhere to go or no time has passed', () => {
    expect(easeToward(0.4, 0.4, 0, limits, dt)).toEqual({ value: 0.4, velocity: 0 });
    expect(easeToward(0.1, 0.9, 0.2, limits, 0)).toEqual({ value: 0.1, velocity: 0.2 });
  });
});

describe('space for Care and captions', () => {
  const subjects = [dog(-0.3, 0.85), dog(0.3, 0.82, 0.375)];
  const closed = { heightPx: 844, topPx: 52, bottomPx: 108 };
  const tray = { ...closed, bottomPx: 202 };
  const large = { ...closed, topPx: 60, bottomPx: 408 };
  const frame = { subjects, layout: HOME, dt: 1 / 60, reducedMotion: false };

  it.each([340, 360, 390])('keeps the original closed view and clears each taller layout at %i CSS pixels wide', (width) => {
    const aspect = width / closed.heightPx;
    const camera = createCameraDirector();
    const original = createCameraDirector().step({ ...frame, aspect });
    expect(camera.step({ ...frame, aspect, hud: closed })).toEqual(original);
    const advance = (hud: typeof closed, count: number) => {
      let fit = camera.step({ ...frame, aspect, hud });
      for (let i = 1; i < count; i++) fit = camera.step({ ...frame, aspect, hud });
      return fit;
    };
    const first = advance(tray, 1);
    expect(Math.abs(first.position.y - original.position.y)).toBeLessThan(0.005);
    for (const hud of [tray, { ...tray, bottomPx: 222 }, { ...large, bottomPx: 316 }, large,
      { ...large, topPx: 84, bottomPx: 462 }, { ...large, topPx: 198, bottomPx: 342 }]) {
      const fit = advance(hud, 120);
      for (const s of subjects) {
        for (const x of [s.x - 0.25, s.x + 0.25]) {
          for (const z of [s.z - 0.25, s.z + 0.25]) {
            for (const y of [0, s.height * 1.15]) {
              const p = projectToScreen(fit, aspect, { x, y, z });
              expect(p.x).toBeGreaterThan(0);
              expect(p.x).toBeLessThan(1);
              expect(p.y * hud.heightPx).toBeGreaterThan(hud.topPx);
              expect(p.y * hud.heightPx).toBeLessThan(hud.heightPx - hud.bottomPx);
            }
          }
        }
      }
    }
    expect(advance(closed, 900)).toEqual(original);
  });

  it.each([
    { start: closed, open: tray, picker: tray, after: 18 },
    { start: { ...large, bottomPx: 150 }, open: { ...large, bottomPx: 353 }, picker: large, after: 60 },
  ])('keeps making room for a fast Toy choice above $picker.bottomPx px of controls', ({ start, open, picker, after }) => {
    const camera = createCameraDirector();
    const aspect = 340 / closed.heightPx;
    const ask = { ...frame, aspect, widen: true, hud: picker };
    let fit = camera.step({ ...frame, aspect, hud: start });
    let velocity = { x: 0, y: 0, z: 0 };
    let change = 0;
    let lowest = 0;
    for (let i = 0; i < 4 * 60; i++) {
      // Toy is tapped just 100 ms after Care opens, while the picture is still rising.
      const last = fit.position;
      fit = camera.step(i < 6 ? { ...frame, aspect, hud: open } : ask);
      const { x, y, z } = fit.position;
      const v = { x: (x - last.x) * 60, y: (y - last.y) * 60, z: (z - last.z) * 60 };
      change = Math.max(change, Math.hypot(v.x - velocity.x, v.y - velocity.y, v.z - velocity.z));
      velocity = v;
      if (i >= after) {
        for (const s of subjects) {
          const p = projectToScreen(fit, aspect, { ...s, z: s.z + s.height / 2 });
          lowest = Math.max(lowest, p.y * picker.heightPx);
        }
      }
    }
    expect(lowest).toBeLessThan(picker.heightPx - picker.bottomPx);
    expect(change).toBeLessThan(0.25);
    expect(camera.widened).toBe(true);
    expect(fit).toEqual(createCameraDirector().step(ask));
    expect(camera.step(ask)).toEqual(fit);
  });

  it.each([340, 360, 390])('leaves room for reopening Care during a toss and throughout the return at %i px', (width) => {
    const aspect = width / closed.heightPx;
    const camera = createCameraDirector();
    const shot = (bottomPx: number, widen = false, hold = false) => camera.step({
      ...frame, aspect, widen, hold, hud: { ...large, bottomPx },
    });
    // At double text size the two-row drawer is taller than Toy. The next line can wrap on reopening.
    shot(353);
    for (let i = 0; i < 4 * 60; i++) shot(316, true);
    expect(camera.widened).toBe(true);
    const held = camera.framing;
    shot(189, false, true);
    let last = shot(392, false, true).position;
    let speed = { x: 0, y: 0, z: 0 };
    let change = 0;
    let lowest = 0;
    for (let i = 0; i < 14 * 60; i++) {
      const holding = i < 90;
      const fit = shot(392, false, holding);
      if (holding) expect(camera.framing).toEqual(held);
      const { x, y, z } = fit.position;
      const v = { x: (x - last.x) * 60, y: (y - last.y) * 60, z: (z - last.z) * 60 };
      change = Math.max(change, Math.hypot(v.x - speed.x, v.y - speed.y, v.z - speed.z));
      speed = v;
      last = fit.position;
      for (const s of subjects) {
        const p = projectToScreen(fit, aspect, { ...s, z: s.z + s.height / 2 });
        lowest = Math.max(lowest, p.y * large.heightPx);
      }
    }
    expect(lowest).toBeLessThan(large.heightPx - 392);
    expect(change).toBeLessThan(0.25);
    expect(camera.framing.zoom).toBeLessThan(held.zoom);
  });

  // A notice can appear on focus, or fit alongside the tray. A 248 px top edge and
  // 387 px drawer together need a taller screen. The HUD checks their deferral at 844.
  it.each([
    { width: 340, heightPx: 844, top: 60, notice: 306, bottom: 353 },
    { width: 340, heightPx: 844, top: 84, notice: 281, bottom: 387 },
    { width: 360, heightPx: 844, top: 60, notice: 198, bottom: 353 },
    { width: 390, heightPx: 844, top: 84, notice: 136, bottom: 387 },
    { width: 390, heightPx: 960, top: 84, notice: 248, bottom: 387 },
  ])('keeps room for Care when the top bar returns to $notice px at $width × $heightPx', ({ width, heightPx, top, notice, bottom }) => {
    const aspect = width / heightPx;
    const camera = createCameraDirector();
    const shot = (topPx: number, bottomPx: number, widen = false, hold = false) =>
      camera.step({ ...frame, aspect, widen, hold, hud: { heightPx, topPx, bottomPx } });

    // The open tray tucks a notice away. It comes back when choosing a ball closes the tray.
    for (let i = 0; i < 30; i++) shot(top, bottom);
    for (let i = 0; i < 20; i++) shot(top, bottom - 37, true);
    for (let i = 0; i < 4 * 60; i++) shot(notice, bottom - 203, true);
    expect(camera.widened).toBe(true);
    const held = camera.framing;
    const waiting = shot(notice, bottom - 203, true);
    // Opening Care again during flight can also bring a second caption line.
    const during = shot(top, bottom + 39, false, true);
    expect(camera.framing).toEqual(held);
    expect(during).toEqual(waiting);
    for (const s of subjects) {
      const head = projectToScreen(waiting, aspect, { ...s, y: s.height * 1.15, z: s.z - s.height / 2 });
      const feet = projectToScreen(during, aspect, { ...s, z: s.z + s.height / 2 });
      expect(head.y * heightPx).toBeGreaterThan(notice);
      expect(feet.y * heightPx).toBeLessThan(heightPx - bottom - 39);
    }
  });

  it.each([340, 360, 390])('fits the whole floor between safe areas, a long line and every pending note at %i px', (width) => {
    const hud = { ...large, topPx: 84, bottomPx: 559 };
    const aspect = width / hud.heightPx;
    const fit = createCameraDirector().step({ ...frame, aspect, hud, reducedMotion: true });
    for (const s of roomSubjects(HOME)) {
      for (const z of [s.z - s.height / 2, s.z + s.height / 2]) {
        for (const y of [s.y, s.y + s.height * 1.15]) {
          const p = projectToScreen(fit, aspect, { x: s.x, z, y });
          expect(p.y * hud.heightPx).toBeGreaterThan(hud.topPx);
          expect(p.y * hud.heightPx).toBeLessThan(hud.heightPx - hud.bottomPx);
        }
      }
    }
  });

  it('keeps one still whole-floor view through ordinary controls and passing captions with reduced motion', () => {
    const camera = createCameraDirector();
    const still = (hud: typeof closed, dogs = subjects) => camera.step({ ...frame, aspect: phone, subjects: dogs, hud, reducedMotion: true });
    const room = still(closed);
    expect(still(tray)).toEqual(room);
    const roomy = still(large);
    expect(camera.widened).toBe(true);
    expect(camera.resting).toBe(true);
    for (const subject of roomSubjects(HOME)) {
      const p = projectToScreen(roomy, phone, { ...subject, z: subject.z + 0.25 });
      expect(p.y * large.heightPx).toBeLessThan(large.heightPx - large.bottomPx);
    }
    for (const hud of [tray, large, closed, large]) expect(still(hud, [dog(1.2, -0.5)])).toEqual(roomy);
  });
});

describe('the camera director', () => {
  const frame = (subjects: readonly FramingSubject[], dt = 1 / 60, reducedMotion = false) =>
    ({ aspect: phone, layout: HOME, subjects, dt, reducedMotion });

  it('cuts straight to the dogs on the first frame they are placed, wherever they are', () => {
    const director = createCameraDirector();
    director.step(frame([]));
    const apart = [dog(-1.3, 0.9), dog(1.3, -1.1, 0.375)];
    const fit = director.step(frame(apart));
    expect(director.framing).toEqual(followFraming(fitNearFraming(phone, HOME), fitFarFraming(phone, HOME), phone, HOME, apart));
    expect(allInside(fit, phone, apart)).toBe(true);
  });

  /** The camera's fastest speed and the largest change of its velocity from one frame to the next, m/s. */
  const pace = () => {
    let last: CameraFit | null = null;
    let velocity: { x: number; y: number; z: number } | null = null;
    const seen = { fastest: 0, jolt: 0 };
    return {
      seen,
      add(fit: CameraFit, dt = 1 / 60) {
        if (last) {
          const v = { x: (fit.position.x - last.position.x) / dt, y: (fit.position.y - last.position.y) / dt, z: (fit.position.z - last.position.z) / dt };
          seen.fastest = Math.max(seen.fastest, Math.hypot(v.x, v.y, v.z));
          if (velocity) seen.jolt = Math.max(seen.jolt, Math.hypot(v.x - velocity.x, v.y - velocity.y, v.z - velocity.z));
          velocity = v;
        }
        last = fit;
      },
    };
  };
  /** A dog's whole body (its navigation circle at its feet and head) on screen. */
  const bodyOnScreen = (fit: CameraFit, aspect: number, s: FramingSubject & { radius: number }): boolean =>
    [s.y, s.y + s.height].every((y) => [[-1, 0], [1, 0], [0, -1], [0, 1]].every(([dx, dz]) => {
      const p = projectToScreen(fit, aspect, { x: s.x + dx! * s.radius, y, z: s.z + dz! * s.radius });
      return p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
    }));
  const { minX, maxX, maxZ } = HOME.floor;

  it.each([[390, 844], [360, 780], [412, 915], [412, 1011], [884, 1104], [1280, 800]] as const)(
    'keeps both dogs whole on screen, every frame, when they trot apart to the front corners at once on %i x %i',
    (w, h) => {
      const aspect = w / h;
      for (const [fromZ, toZ] of [[0.56, maxZ], [0.56, 0.75], [-0.05, maxZ], [-0.05, 0.6]] as const) {
        const director = createCameraDirector();
        // From their hello places (or the rug) straight out to the corners at a trot, 0.61 m/s.
        const at = (k: number) => [
          { x: -0.25 + (minX + 0.25) * k, z: fromZ + (toZ - fromZ) * k, y: 0, height: 0.5, radius: 0.22 },
          { x: 0.25 + (maxX - 0.25) * k, z: fromZ + (toZ - fromZ) * k, y: 0, height: 0.375, radius: 0.207 },
        ];
        for (let i = 0; i < 600; i++) director.step({ aspect, layout: HOME, subjects: at(0), dt: 1 / 60, reducedMotion: false });
        const frames = Math.ceil((Math.hypot(maxX - 0.25, toZ - fromZ) / 0.61) * 60);
        const seen = pace();
        let pan = 0;
        for (let i = 1; i <= frames + 240; i++) {
          const dogs = at(Math.min(1, i / frames));
          const fit = director.step({ aspect, layout: HOME, subjects: dogs, dt: 1 / 60, reducedMotion: false });
          seen.add(fit);
          pan = Math.max(pan, Math.abs(director.framing.pan));
          for (const s of dogs) expect(bodyOnScreen(fit, aspect, s), `${w}x${h} from z ${fromZ}, frame ${i}`).toBe(true);
        }
        // Catching up briskly but without a whip, and the slide stays near the middle (the dogs
        // part evenly), never swinging to one side while the view widens.
        expect(seen.seen.fastest).toBeLessThan(3.6);
        expect(seen.seen.jolt).toBeLessThan(0.25);
        expect(pan).toBeLessThan(0.15);
      }
    },
  );

  it('eases out to keep both dogs in view when they appear far apart at once, without a jump between frames', () => {
    const director = createCameraDirector();
    const together = [dog(-0.15, -0.1), dog(0.2, 0, 0.375)];
    const apart = [dog(-1.3, 0.9), dog(1.3, -1.1, 0.375)];
    const seen = pace();
    seen.add(director.step(frame(together)));
    let last: CameraFit | null = null;
    for (let i = 0; i < 60 * 10; i++) seen.add((last = director.step(frame(apart))));
    expect(seen.seen.fastest).toBeLessThan(3.6);
    expect(seen.seen.jolt).toBeLessThan(0.25);
    expect(director.framing.zoom).toBeGreaterThan(0.3);
    expect(allInside(last!, phone, apart)).toBe(true);
  });

  it.each([['calm', false], ['hurried', true]] as const)('keeps to its %s bounds: slide, rise, and how fast the dogs grow or shrink on screen', (_, hurried) => {
    // With the hurry switched off (its bounds set to the calm ones), every move keeps the calm pace.
    const calm = { ...FOLLOW, hurryScaleRate: FOLLOW.maxScaleRate, hurryPanSpeed: FOLLOW.maxPanSpeed, hurryZoomSpeed: FOLLOW.maxZoomSpeed, hurryAccel: FOLLOW.maxAccel, hurryLiftSpeed: FOLLOW.maxLiftSpeed, hurrySettle: FOLLOW.settleTime };
    const most = { slide: 0, rise: 0, widen: 0, nearer: 0 };
    for (const aspect of [phone, 884 / 1104]) {
      const director = createCameraDirector(hurried ? FOLLOW : calm);
      const near = fitNearFraming(aspect, HOME);
      const far = fitFarFraming(aspect, HOME);
      const scaleAt = (zoom: number): number => {
        const fit = blendFit(near, far, zoom);
        return projectToScreen(fit, aspect, { x: rug.x, y: 0, z: rug.z }).y - projectToScreen(fit, aspect, { x: rug.x, y: 0.5, z: rug.z }).y;
      };
      // The dogs turn up somewhere new every few seconds: together on the rug, at opposite corners,
      // by the sofa, at the front, on the rug again.
      const places: FramingSubject[][] = [
        [dog(-0.15, -0.1), dog(0.2, 0, 0.375)],
        [dog(-1.3, 0.9), dog(1.3, -1.1, 0.375)],
        [dog(-1.2, -0.8), dog(-0.9, -0.5, 0.375)],
        [dog(-0.15, -0.1), dog(0.2, 0, 0.375)],
        [dog(1.2, 0.9), dog(0.9, 0.8, 0.375)],
        [dog(-0.15, -0.6), dog(0.2, -0.5, 0.375)],
      ];
      director.step({ aspect, layout: HOME, subjects: places[0]!, dt: 1 / 60, reducedMotion: false });
      let before = director.framing;
      for (const subjects of places) {
        for (let i = 0; i < 60 * 10; i++) {
          director.step({ aspect, layout: HOME, subjects, dt: 1 / 60, reducedMotion: false });
          const now = director.framing;
          most.slide = Math.max(most.slide, Math.abs(now.pan - before.pan) * 60);
          most.rise = Math.max(most.rise, Math.abs(now.lift - before.lift) * 60);
          const rate = Math.log(scaleAt(now.zoom) / scaleAt(before.zoom)) * 60;
          most.widen = Math.max(most.widen, -rate);
          most.nearer = Math.max(most.nearer, rate);
          before = now;
        }
      }
    }
    // Calm: sliding under 1.2 m/s, rising or coming down under 0.6 m/s, the dogs shrinking by under
    // 45 percent a second as the view widens. Hurried: up to 2 m/s, 1.2 m/s and 110 percent. Either
    // way the dogs grow by under 15 percent a second as the view comes nearer.
    const bounds = hurried ? { slide: 2, rise: 1.2, widen: 1.1 } : { slide: 1.2, rise: 0.6, widen: 0.45 };
    expect(most.slide).toBeLessThanOrEqual(bounds.slide + 1e-6);
    expect(most.rise).toBeLessThanOrEqual(bounds.rise + 1e-6);
    expect(most.widen).toBeLessThanOrEqual(bounds.widen * 1.05);
    expect(most.nearer).toBeLessThanOrEqual(0.15 * 1.05);
    // And the moves are big enough to reach those bounds.
    expect(most.widen).toBeGreaterThan(0.6 * bounds.widen);
    expect(most.slide).toBeGreaterThan(0.6 * bounds.slide);
    expect(most.rise).toBeGreaterThan(0.6 * bounds.rise);
  });

  it('stays finite and between its near and far framings, whatever its bounds and frame times', () => {
    const variants = [FOLLOW, { ...FOLLOW, hurryAccel: 5, hurryZoomSpeed: 3, hurryWithin: 0.2 }, { ...FOLLOW, maxAccel: 1, hurryAccel: 2 }];
    for (const options of variants) {
      for (const dt of [1 / 120, 1 / 60, 1 / 30, 0.1]) {
        const director = createCameraDirector(options);
        const at = (k: number) => [dog(-0.25 + (minX + 0.25) * k, 0.56 + (maxZ - 0.56) * k), dog(0.25 + (maxX - 0.25) * k, 0.56 + (maxZ - 0.56) * k, 0.375)];
        for (let t = 0; t < 10; t += dt) director.step(frame(at(0), dt));
        for (let t = 0; t < 8; t += dt) {
          const fit = director.step(frame(at(Math.min(1, t / 1.9)), dt));
          expect(Number.isFinite(fit.position.x + fit.position.y + fit.position.z)).toBe(true);
          expect(director.framing.zoom).toBeGreaterThanOrEqual(0);
          expect(director.framing.zoom).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('follows: frames the dogs at once on the first frame with dogs, then holds still while they stay in view', () => {
    const director = createCameraDirector();
    director.step(frame([]));
    const first = director.step(frame([dog(-0.2, -0.1), dog(0.25, 0.05, 0.375)]));
    expect(director.framing.zoom).toBe(0);
    // A small shuffle inside the frame moves nothing.
    const after = director.step(frame([dog(-0.1, -0.05), dog(0.2, 0.1, 0.375)]));
    expect(after.position).toEqual(first.position);
  });

  it('follows a dog walking to the sofa gently, keeping it in view, and settles beside it', () => {
    const director = createCameraDirector();
    const seat = HOME.spots.sofa;
    const other = dog(0.45, -0.55, 0.375);
    director.step(frame([dog(0, 0), other]));
    let last = director.framing;
    let fastest = 0;
    for (let i = 0; i <= 240; i++) {
      const t = i / 240;
      const walker = dog(t * seat.x, t * seat.z, 0.5, t > 0.9 ? 0.35 : 0);
      const fit = director.step(frame([walker, other]));
      const feet = projectToScreen(fit, phone, { x: walker.x, y: walker.y, z: walker.z });
      expect(feet.x).toBeGreaterThan(0);
      expect(feet.x).toBeLessThan(1);
      const now = director.framing;
      fastest = Math.max(fastest, Math.abs(now.pan - last.pan) * 60, Math.abs(now.zoom - last.zoom) * 60);
      last = now;
    }
    for (let i = 0; i < 60 * 6; i++) director.step(frame([dog(seat.x, seat.z, 0.5, 0.35), other]));
    expect(director.framing.pan).toBeLessThan(-0.1);
    // Never faster than half a metre (or half a near-to-far zoom) a second.
    expect(fastest).toBeLessThan(0.5);
  });

  it('holds still while dogs set well apart shuffle about, even when the framing is between near and far', () => {
    for (const aspect of [phone, 884 / 1104]) {
      const at = (jitter: number): FramingSubject[] => [dog(-0.5 + jitter, -0.6), dog(0.45 - jitter, 0.3 + jitter, 0.375)];
      const director = createCameraDirector();
      const step = (subjects: readonly FramingSubject[]) => director.step({ aspect, layout: HOME, subjects, dt: 1 / 60, reducedMotion: false });
      step(at(0));
      for (let i = 0; i < 60 * 8; i++) step(at(0));
      const settled = director.framing;
      let moved = 0;
      for (let i = 0; i < 600; i++) {
        const before = director.framing;
        step(at(0.05 * Math.sin(i / 7)));
        const after = director.framing;
        if (after.zoom !== before.zoom || after.pan !== before.pan) moved++;
      }
      if (aspect === phone) expect(settled.zoom).toBeGreaterThan(0);
      expect(moved, `aspect ${aspect.toFixed(2)}`).toBe(0);
    }
  });

  it('comes down as the dogs walk to the front, and rises again to set them low only once they have settled', () => {
    const director = createCameraDirector();
    const pair = (z: number) => [dog(-0.25, z), dog(0.25, z, 0.375)];
    director.step(frame(pair(-0.3)));
    for (let i = 0; i < 60 * 6; i++) director.step(frame(pair(-0.3)));
    const back = director.framing.lift;
    // A stroll to the front: the camera comes down so their feet stay above the Care button.
    for (let i = 1; i <= 240; i++) {
      const fit = director.step(frame(pair(-0.3 + (1.2 * i) / 240)));
      expect(allInside(fit, phone, pair(-0.3 + (1.2 * i) / 240))).toBe(true);
    }
    for (let i = 0; i < 60 * 6; i++) director.step(frame(pair(0.9)));
    const front = director.framing.lift;
    expect(front).toBeLessThan(back - 0.1);
    // Back to the rug: while they walk, the camera does not rise; a few seconds after they settle, it does.
    for (let i = 1; i <= 240; i++) director.step(frame(pair(0.9 - (1.2 * i) / 240)));
    expect(director.framing.lift).toBeLessThan(front + 0.02);
    for (let i = 0; i < 60 * 10; i++) director.step(frame(pair(-0.3)));
    expect(director.framing.lift).toBeGreaterThan(front + 0.1);
  });

  it('re-aims, with room to spare, once a dog walks well out toward the edge', () => {
    const director = createCameraDirector();
    director.step(frame([dog(-0.15, -0.1), dog(0.2, 0, 0.375)]));
    expect(director.framing.zoom).toBe(0);
    let fit = director.step(frame([dog(-0.15, -0.1), dog(0.2, 0, 0.375)]));
    for (let i = 0; i < 60 * 8; i++) fit = director.step(frame([dog(-0.15, -0.1), dog(0.55, -0.4, 0.375)]));
    expect(director.framing.zoom).toBeGreaterThan(0);
    expect(allInside(fit, phone, [dog(-0.15, -0.1), dog(0.55, -0.4, 0.375)])).toBe(true);
  });

  it('under reduced motion never moves by itself: it holds one framing for the whole floor, and a new screen shape is a cut', () => {
    const director = createCameraDirector();
    const calm = (subjects: readonly FramingSubject[]) => director.step(frame(subjects, 1 / 60, true));
    const first = calm([dog(-0.15, -0.1), dog(0.2, 0, 0.375)]);
    const room = roomFraming(fitNearFraming(phone, HOME), fitFarFraming(phone, HOME), phone, HOME);
    expect(director.framing).toEqual(room);
    for (let i = 0; i < 600; i++) {
      const t = i / 600;
      const fit = calm([dog(-0.6 + 1.1 * t, -0.9 + 1.4 * t), dog(0.4 - t, 0.3 - t, 0.375)]);
      expect(fit.position).toEqual(first.position);
    }
    // Every place a dog can be stays in view of that one framing.
    expect(allInside(blendFit(fitNearFraming(phone, HOME), fitFarFraming(phone, HOME), room.zoom, room.pan), phone,
      roomSubjects(HOME).map((s) => ({ ...s, height: 0.5 })))).toBe(true);
    // A new screen shape (the Fold opened) cuts straight to that shape's whole-floor framing.
    const fold = 884 / 1104;
    director.snap();
    director.step({ aspect: fold, layout: HOME, subjects: [dog(-0.15, -0.1)], dt: 1 / 60, reducedMotion: true });
    expect(director.framing).toEqual(roomFraming(fitNearFraming(fold, HOME), fitFarFraming(fold, HOME), fold, HOME));
  });

  it('leaving reduced motion, it eases in from the whole-floor framing toward the dogs', () => {
    const director = createCameraDirector();
    const dogs = [dog(-0.15, -0.1), dog(0.2, 0, 0.375)];
    director.step(frame(dogs, 1 / 60, true));
    const room = director.framing.zoom;
    director.step(frame(dogs));
    expect(director.framing.zoom).toBeLessThan(room);
    expect(director.framing.zoom).toBeGreaterThan(room - 0.1);
    for (let i = 0; i < 60 * 10; i++) director.step(frame(dogs));
    expect(director.framing.zoom).toBeCloseTo(0, 2);
  });
});

describe('the camera while a toss is in the air', () => {
  it('holds the framing the toss was judged in while both dogs are inside it: no easing and no re-aim until the toy is down, then follows again', () => {
    const director = createCameraDirector();
    const aspect = 786 / 1704;
    const back = [{ x: -0.3, z: -0.8, y: 0, height: 0.5 }, { x: 0.3, z: -0.8, y: 0, height: 0.375 }];
    for (let i = 0; i < 400; i++) director.step({ aspect, layout: HOME, subjects: back, dt: 1 / 60, reducedMotion: false });
    // The dogs move about inside the picture while the toy flies: the framing stays exactly where it was.
    const inside = [{ x: -0.2, z: -0.95, y: 0, height: 0.5 }, { x: 0.2, z: -0.7, y: 0, height: 0.375 }];
    const front = [{ x: -0.3, z: 0.6, y: 0, height: 0.5 }, { x: 0.3, z: 0.6, y: 0, height: 0.375 }];
    const held = director.step({ aspect, layout: HOME, subjects: inside, dt: 1 / 60, reducedMotion: false, hold: true });
    for (let i = 0; i < 90; i++) {
      expect(director.step({ aspect, layout: HOME, subjects: i % 40 < 20 ? inside : back, dt: 1 / 60, reducedMotion: false, hold: true })).toEqual(held);
    }
    // Down: it follows them to the front of the room, setting off gently from rest.
    const first = director.step({ aspect, layout: HOME, subjects: front, dt: 1 / 60, reducedMotion: false, hold: false });
    expect(Math.hypot(first.position.x - held.position.x, first.position.y - held.position.y, first.position.z - held.position.z)).toBeLessThan(0.005);
    let after = first;
    for (let i = 0; i < 120; i++) after = director.step({ aspect, layout: HOME, subjects: front, dt: 1 / 60, reducedMotion: false, hold: false });
    expect(after).not.toEqual(held);
  });

  const phone = 390 / 844;
  const still = { x: -0.25, z: 0.3, y: 0, height: 0.5, radius: 0.22 };
  /** Whether a whole dog's box is in the picture. */
  const whole = (fit: CameraFit, s: FramingSubject): boolean => [-1, 1].every((dx) => [-1, 1].every((dz) => [0, 1.15 * s.height].every((y) => {
    const reach = Math.max(0.5 * s.height, s.radius ?? 0);
    const p = projectToScreen(fit, phone, { x: s.x + dx * reach, y, z: s.z + dz * reach });
    return p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  })));

  it.each([[1, 0], [-1, 0], [1, 0.4]])('gives way calmly when a dog walks to the edge of the held picture (heading %d, %d), and keeps both dogs and the landing place in it', (dx, dz) => {
    const director = createCameraDirector();
    let walker = { x: 0.3, z: 0, y: 0, height: 0.375, radius: 0.207 };
    const other = { ...still, x: dx > 0 ? -0.25 : 0.75 };
    const step = (hold: boolean, landing?: readonly { x: number; z: number }[]) =>
      director.step({ aspect: phone, layout: HOME, subjects: [other, walker], dt: 1 / 60, reducedMotion: false, hold, landing });
    for (let i = 0; i < 600; i++) step(false);
    const landing = [{ x: 0.05, z: -0.6 }];
    let last = step(true, landing);
    const held = last;
    let velocity = { x: 0, y: 0, z: 0 }, moved = 0, zoom = director.framing.zoom, jolt = 0, fastest = 0;
    // An unhurried walk, 0.5 m a second, for as long as the longest wait and flight.
    for (let i = 0; i < 3.5 * 60; i++) {
      walker = { ...walker, x: Math.max(HOME.floor.minX, Math.min(HOME.floor.maxX, walker.x + dx * 0.5 / 60)), z: Math.min(0.9, walker.z + dz * 0.5 / 60) };
      const fit = step(true, landing);
      const v = { x: (fit.position.x - last.position.x) * 60, y: (fit.position.y - last.position.y) * 60, z: (fit.position.z - last.position.z) * 60 };
      jolt = Math.max(jolt, Math.hypot(v.x - velocity.x, v.y - velocity.y, v.z - velocity.z));
      fastest = Math.max(fastest, Math.hypot(v.x, v.y, v.z));
      velocity = v;
      last = fit;
      moved = Math.max(moved, Math.hypot(fit.position.x - held.position.x, fit.position.y - held.position.y, fit.position.z - held.position.z));
      expect(whole(fit, walker), `the walker at ${i}`).toBe(true);
      expect(whole(fit, other), `the other at ${i}`).toBe(true);
      const down = projectToScreen(fit, phone, { x: 0.05, y: 0.04, z: -0.6 });
      expect(down.x > 0.05 && down.x < 0.95 && down.y > 0.05 && down.y < 0.95, `the landing place at ${i}`).toBe(true);
      // It never comes nearer while the toy is on its way.
      expect(director.framing.zoom).toBeGreaterThanOrEqual(zoom - 1e-9);
      zoom = director.framing.zoom;
    }
    expect(moved).toBeGreaterThan(0.05);
    // The follow's own calm bounds: no jump, no whip.
    expect(jolt).toBeLessThan(0.25);
    expect(fastest).toBeLessThan(3.6);
    // The dog stops: the view comes to rest with both inside, and holds there.
    for (let i = 0; i < 360; i++) step(true, landing);
    const at = director.framing;
    expect(director.resting).toBe(true);
    for (let i = 0; i < 60; i++) step(true, landing);
    expect(director.framing).toEqual(at);
  });

  it.each([[1280, 800], [1600, 900], [1024, 768]])('on a wide screen (%i x %i) keeps the feet of a dog trotting to the front above 0.87 of the height, a toss holding the view or not, also with the Pet and Call keys on top', (w, h) => {
    const wide = w / h;
    const lows = new Map<number, number>();
    for (const topPx of [52, 104]) for (const from of [0.2, 0.45, 0.6]) for (const heldFor of [0, 0.3, 0.6, 0.9, 1.2]) {
      const hud = { heightPx: h, topPx, bottomPx: 108 };
      const director = createCameraDirector();
      let runner = { x: -0.35, z: from, y: 0, height: 0.5, radius: 0.22 };
      const other = { x: 0.35, z: 0.1, y: 0, height: 0.375, radius: 0.207 };
      const step = (hold: boolean) => director.step({ aspect: wide, layout: HOME, subjects: [runner, other], dt: 1 / 60, reducedMotion: false, hold, hud });
      for (let i = 0; i < 900; i++) step(false);
      expect(director.framing.zoom, 'near enough for the front edge to come quickly').toBeLessThan(0.3);
      let last = step(heldFor > 0), velocity = { x: 0, y: 0, z: 0 }, lowest = 0, jolt = 0;
      for (let i = 0; i < 150; i++) {
        // From rest to a trot of 0.6 m a second in a sixth of a second, up to the front edge of the floor.
        runner = { ...runner, z: Math.min(HOME.floor.maxZ, runner.z + 0.6 * Math.min(1, i / 10) / 60) };
        const fit = step(i < heldFor * 60);
        const reach = Math.max(0.5 * runner.height, runner.radius);
        lowest = Math.max(lowest, projectToScreen(fit, wide, { x: runner.x - reach, y: 0, z: runner.z + reach }).y);
        const v = { x: (fit.position.x - last.position.x) * 60, y: (fit.position.y - last.position.y) * 60, z: (fit.position.z - last.position.z) * 60 };
        jolt = Math.max(jolt, Math.hypot(v.x - velocity.x, v.y - velocity.y, v.z - velocity.z));
        velocity = v;
        last = fit;
      }
      expect(lowest, `from ${from}, held for ${heldFor} s`).toBeLessThan(FOLLOW.safe.bottom + 0.01);
      expect(jolt, `from ${from}, held for ${heldFor} s`).toBeLessThan(0.25);
      lows.set(topPx, Math.max(lows.get(topPx) ?? 0, lowest));
    }
    // Controls along the top take none of the floor kept clear at the bottom.
    expect(lows.get(104)! - lows.get(52)!).toBeLessThan(0.002);
  });

  it('does not give way for the controls: a line or a tray that grows during a flight leaves the held picture alone', () => {
    const director = createCameraDirector();
    const dogs = [still, { x: 0.3, z: 0.35, y: 0, height: 0.375, radius: 0.207 }];
    const step = (hold: boolean, bottomPx: number) =>
      director.step({ aspect: phone, layout: HOME, subjects: dogs, dt: 1 / 60, reducedMotion: false, hold, hud: { heightPx: 844, topPx: 52, bottomPx } });
    for (let i = 0; i < 600; i++) step(false, 108);
    const held = step(true, 108);
    for (let i = 0; i < 90; i++) expect(step(true, 280)).toEqual(held);
  });
});

describe('the camera widening for a toss (gate G2 home.tossView)', () => {
  // Open the picker at different points on the way in. On the two short approaches
  // the slide continues after the zoom. Keep those measured 60 Hz finishes intact.
  it.each([
    { width: 390, height: 844, lead: 36, finish60: null },
    { width: 412, height: 1011, lead: 37, finish60: null },
    { width: 412, height: 1011, lead: 0, finish60: 3.565002604655685 },
    { width: 412, height: 1011, lead: 3, finish60: 3.60965305349287 },
  ].flatMap((size) => [30, 60, 90, 120].map((hz) => ({ ...size, hz }))))(
    'settles before holding a toss at $width × $height and $hz Hz (lead $lead)', ({ width, height, lead, finish60, hz }) => {
      const camera = createCameraDirector();
      const dt = 1 / hz;
      const frame = {
        layout: HOME, aspect: width / height, dt, reducedMotion: false,
        subjects: [
          { x: -0.29821232030863176, z: 0.48223373153807003, y: 0, height: 0.5, radius: 0.22 },
          { x: -0.049139878041049384, z: 0.95, y: 0, height: 0.375, radius: 0.207 },
        ],
      };
      let now = camera.step({ ...frame, widen: true }).position;
      const wide = camera.framing.zoom;
      for (let i = 0; i < 4 * hz && camera.framing.zoom === wide; i++) now = camera.step(frame).position;
      expect(camera.framing.zoom).toBeLessThan(wide);
      for (let i = 0; i < Math.round(lead * hz / 60); i++) now = camera.step(frame).position;
      const near = fitNearFraming(frame.aspect, HOME);
      const far = fitFarFraming(frame.aspect, HOME);
      const centre = blendFit(near, far, wide).position;
      let last = now;
      let finish = 0;
      expect(camera.widened).toBe(false);
      for (let i = 0; i < 5 * hz && !camera.widened; i++) {
        const before = camera.framing.zoom;
        last = now;
        now = camera.step({ ...frame, widen: true }).position;
        if (before !== wide && camera.framing.zoom === wide) {
          const p = blendFit(near, far, before).position;
          finish = Math.hypot(centre.x - p.x, centre.y - p.y, centre.z - p.z) / dt / dt;
          expect(finish).toBeLessThanOrEqual(camera.widened ? FOLLOW.maxAccel : FOLLOW.maxAccel * 1.1);
        }
      }
      expect(finish).toBeGreaterThan(0);
      if (hz === 60 && finish60 !== null) expect(finish).toBeCloseTo(finish60, 10);
      expect(camera.widened).toBe(true);
      expect(camera.step({ ...frame, hold: true }).position).toEqual(now);
      const speed = Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z) / dt;
      expect(speed / dt).toBeLessThanOrEqual(FOLLOW.maxAccel);
    },
  );

  // At step 1020 of the sixth Toy-button run the view has come closer for 37 frames.
  // The two subjects can stay here throughout. Check the last step into the hold in metres.
  it.each([30, 60, 90, 120])('settles before holding a wider-room toss at %i Hz', (hz) => {
    const camera = createCameraDirector();
    const dt = 1 / hz;
    const frame = {
      layout: homeFor({ 'home.room': 'wider' }), aspect: 390 / 844, dt, reducedMotion: false,
      subjects: [
        { x: -0.29821232030863176, z: 0.48223373153807003, y: 0, height: 0.5, radius: 0.22 },
        { x: -0.049139878041049384, z: 0.95, y: 0, height: 0.375, radius: 0.207 },
      ],
    };
    camera.step({ ...frame, widen: true });
    const wide = camera.framing.zoom;
    for (let i = 0; i < 4 * hz && camera.framing.zoom === wide; i++) camera.step(frame);
    expect(camera.framing.zoom).toBeLessThan(wide);
    for (let i = 0; i < 0.6 * hz; i++) camera.step(frame);
    let now = camera.step({ ...frame, widen: true }).position;
    let last = now;
    expect(camera.widened).toBe(false);
    for (let i = 1; i < 5 * hz && !camera.widened; i++) {
      last = now;
      now = camera.step({ ...frame, widen: true }).position;
    }
    expect(camera.widened).toBe(true);
    expect(camera.step({ ...frame, hold: true }).position).toEqual(now);
    const speed = Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z) / dt;
    expect(speed / dt).toBeLessThanOrEqual(FOLLOW.maxAccel);
  });

  // A toss can start mid-slide. The side wall approaches as the frame widens.
  it.each([[1.5, 1.15, 0.45, 12], [1.6, 1.35, 0.75, 18], [1.9, 1.35, 0.95, 0], [2.2, 1.35, 0.45, 30]] as const)(
    'finishes a landscape toss calmly from either side at aspect %f',
    (aspect, x, z, lead) => {
      for (const side of [-1, 1]) {
        const camera = createCameraDirector();
        const frame = (dx: number, dz: number, widen: boolean) => camera.step({
          aspect, layout: HOME, dt: 1 / 60, reducedMotion: false, widen,
          subjects: [
            { x: side * dx, z: dz, y: 0, height: 0.5, radius: 0.22 },
            { x: side * dx * 0.65, z: dz - 0.2, y: 0, height: 0.375, radius: 0.185 },
          ],
        });
        let previous = frame(lead ? 0 : x, lead ? 0 : z, false).position;
        let velocity = [0, 0, 0];
        let jolt = 0;
        for (let i = -lead; i < 4.5 * 60 && !camera.widened; i++) {
          const now = frame(x, z, i >= 0).position;
          const next = (['x', 'y', 'z'] as const).map((k) => (now[k] - previous[k]) * 60);
          if (i >= 0) jolt = Math.max(jolt, Math.hypot(...next.map((v, k) => v - velocity[k]!)));
          previous = now;
          velocity = next;
        }
        expect(camera.widened).toBe(true);
        expect(jolt).toBeLessThan(0.25);
      }
    },
  );

  /** How tall a half-metre dog on the rug shows, as a share of the screen: the picture's scale. */
  const rugScale = (fit: CameraFit, aspect: number): number => {
    const { x, z } = HOME.spots.rug;
    return projectToScreen(fit, aspect, { x, y: 0, z }).y - projectToScreen(fit, aspect, { x, y: 0.5, z }).y;
  };
  const starts: Record<string, FramingSubject[]> = {
    'near the player': [{ x: -0.2, z: 0.5, y: 0, height: 0.5, radius: 0.2 }, { x: 0.2, z: 0.45, y: 0, height: 0.375, radius: 0.16 }],
    'off to one side': [{ x: 1.1, z: 0.1, y: 0, height: 0.5, radius: 0.2 }, { x: 0.8, z: -0.2, y: 0, height: 0.375, radius: 0.16 }],
    'at the back': [{ x: -0.3, z: -0.8, y: 0, height: 0.5, radius: 0.2 }, { x: 0.3, z: -0.8, y: 0, height: 0.375, radius: 0.16 }],
  };

  for (const [width, height] of [[390, 844], [884, 1104]] as const) {
    for (const [where, dogs] of Object.entries(starts)) {
      it(`eases out to the whole floor within its calm bounds and comes to rest there, without a jolt (${width}x${height}, dogs ${where})`, () => {
        const aspect = width / height;
        const near = fitNearFraming(aspect, HOME), far = fitFarFraming(aspect, HOME);
        const director = createCameraDirector();
        for (let i = 0; i < 400; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt: 1 / 60, reducedMotion: false });
        expect(director.widened).toBe(false);
        const dt = 1 / 60;
        let last = director.framing;
        let lastV = { zoom: 0, pan: 0, lift: 0 };
        let frames = 0;
        // Each bound as the director's own (calm, the dogs standing well inside the frame), with a hair for rounding.
        const over = (v: number, bound: number): number => Math.max(0, v - bound * 1.02 - 1e-9);
        let worst = 0;
        for (; frames < 6 * 60 && !director.widened; frames++) {
          director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false, widen: true });
          const now = director.framing;
          const a = blendFit(near, far, last.zoom), b = blendFit(near, far, now.zoom);
          const v = {
            zoom: Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y, b.position.z - a.position.z) / dt,
            pan: Math.abs(now.pan - last.pan) / dt,
            lift: Math.abs(now.lift - last.lift) / dt,
          };
          const scale = Math.abs(Math.log(rugScale(b, aspect) / rugScale(a, aspect))) / dt;
          worst = Math.max(worst,
            over(v.zoom, FOLLOW.maxZoomSpeed), over(scale, FOLLOW.maxScaleRate), over(v.pan, FOLLOW.maxPanSpeed), over(v.lift, FOLLOW.maxLiftSpeed),
            over(Math.abs(v.zoom - lastV.zoom) / dt, FOLLOW.maxAccel * 1.1), over(Math.abs(v.pan - lastV.pan) / dt, FOLLOW.maxAccel), over(Math.abs(v.lift - lastV.lift) / dt, FOLLOW.maxAccel));
          last = now;
          lastV = v;
        }
        expect(worst).toBe(0);
        // There within a few seconds, at the whole-floor framing, and still: the speed it arrived at is
        // what one frame of its calm braking takes away.
        expect(director.widened).toBe(true);
        expect(frames).toBeLessThan(4.5 * 60);
        expect(director.framing).toEqual(roomFraming(near, far, aspect, HOME));
        expect(lastV.zoom + lastV.pan + lastV.lift).toBeLessThan(FOLLOW.maxAccel * 1.1 * dt);
        const still = director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false, widen: true });
        expect(director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false, widen: true })).toEqual(still);
        expect(director.widened).toBe(true);
      });
    }
  }

  it('keeps a dog walking out to the side whole on screen as the view widens', () => {
    const aspect = 390 / 844;
    const director = createCameraDirector();
    const dt = 1 / 60;
    const resting: FramingSubject = { x: 0, z: -0.3, y: 0, height: 0.375, radius: 0.16 };
    let walker: FramingSubject = { x: 0.2, z: 0.6, y: 0, height: 0.5, radius: 0.2 };
    for (let i = 0; i < 300; i++) director.step({ aspect, layout: HOME, subjects: [walker, resting], dt, reducedMotion: false });
    let worst = 0;
    // It walks out toward the side wall at a trot; a second in, the player opens the toy picker.
    for (let i = 0; i < 5 * 60; i++) {
      walker = { ...walker, x: Math.min(HOME.floor.maxX, walker.x + 0.6 * dt) };
      const fit = director.step({ aspect, layout: HOME, subjects: [walker, resting], dt, reducedMotion: false, widen: i >= 60 });
      for (const s of [walker, resting]) {
        const reach = Math.max(0.5 * s.height, s.radius ?? 0);
        for (const x of [s.x - reach, s.x + reach]) {
          for (const z of [s.z - reach, s.z + reach]) {
            for (const y of [s.y, s.y + 1.15 * s.height]) {
              const p = projectToScreen(fit, aspect, { x, y, z });
              worst = Math.max(worst, -p.x, p.x - 1, -p.y, p.y - 1);
            }
          }
        }
      }
    }
    expect(worst).toBeLessThanOrEqual(0);
    expect(director.widened).toBe(true);
  });

  it('follows the dogs again once it is no longer asked, from the whole floor, lazily', () => {
    const aspect = 390 / 844;
    const near = fitNearFraming(aspect, HOME), far = fitFarFraming(aspect, HOME);
    const director = createCameraDirector();
    const dogs = starts['near the player']!;
    for (let i = 0; i < 400; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt: 1 / 60, reducedMotion: false });
    const following = director.framing;
    for (let i = 0; i < 6 * 60 && !director.widened; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt: 1 / 60, reducedMotion: false, widen: true });
    const wide = director.framing;
    expect(wide).toEqual(roomFraming(near, far, aspect, HOME));
    // The toy is down: it stays wide while the dogs could be followed nearer for a moment...
    for (let i = 0; i < 60; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt: 1 / 60, reducedMotion: false });
    expect(director.framing).toEqual(wide);
    expect(director.widened).toBe(false);
    // ...then comes nearer again, back to following them.
    for (let i = 0; i < 20 * 60; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt: 1 / 60, reducedMotion: false });
    expect(director.framing.zoom).toBeCloseTo(following.zoom, 2);
  });
});

describe('the camera coming to rest for a toss (a hold, or standing still)', () => {
  const aspect = 390 / 844;
  const near = fitNearFraming(aspect, HOME), far = fitFarFraming(aspect, HOME);
  const dogs: FramingSubject[] = [{ x: -0.2, z: 0.5, y: 0, height: 0.5, radius: 0.2 }, { x: 0.2, z: 0.45, y: 0, height: 0.375, radius: 0.16 }];
  const dt = 1 / 60;
  /** Each part's own speed this frame: the zoom in metres along its way, the slide and the rise. */
  const partSpeeds = (a: { zoom: number; pan: number; lift: number }, b: { zoom: number; pan: number; lift: number }) => {
    const pa = blendFit(near, far, a.zoom).position, pb = blendFit(near, far, b.zoom).position;
    return {
      zoom: Math.sign(b.zoom - a.zoom) * Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z) / dt,
      pan: (b.pan - a.pan) / dt,
      lift: (b.lift - a.lift) / dt,
    };
  };
  /** A camera settled on the dogs, then widening for a toss for `frames` frames: moving, calmly. */
  const widening = (frames: number) => {
    const director = createCameraDirector();
    for (let i = 0; i < 400; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false });
    for (let i = 0; i < frames; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false, widen: true });
    return director;
  };

  it.each([['hold', { hold: true }], ['still', { still: true }], ['hold while still widening', { hold: true, widen: true }]] as const)(
    'a %s that finds it moving brings it to rest within its calm braking bound, where the toss\'s view said, and keeps it there',
    (_, flags) => {
      const director = widening(40);
      const view = tossCameraOf(director, aspect);
      expect(view.goal).not.toBeNull();
      let last = director.framing;
      // The speed it had: one more frame of widening, to measure from.
      director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false, widen: true });
      let lastV = partSpeeds(last, director.framing);
      expect(Math.hypot(lastV.zoom, lastV.pan, lastV.lift)).toBeGreaterThan(0.3);
      last = director.framing;
      const rest = director.restingAt;
      let worst = 0;
      for (let i = 0; i < 120; i++) {
        director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false, ...flags });
        const v = partSpeeds(last, director.framing);
        // The zoom's bound is in metres along its way: a hair over for the way bending.
        worst = Math.max(worst, Math.abs(v.zoom - lastV.zoom) / (FOLLOW.maxAccel * 1.1), Math.abs(v.pan - lastV.pan) / FOLLOW.maxAccel, Math.abs(v.lift - lastV.lift) / FOLLOW.maxAccel);
        last = director.framing;
        lastV = v;
      }
      // Never stopped dead in a frame (that was about 180 m/s/s): within the calm bound throughout.
      expect(worst).toBeLessThanOrEqual(1.0001);
      expect(director.resting).toBe(true);
      expect(director.framing.zoom).toBeCloseTo(rest.zoom, 2);
      expect(director.framing.pan).toBeCloseTo(rest.pan, 2);
      expect(director.framing.lift).toBeCloseTo(rest.lift, 2);
      expect(tossCameraOf(director, aspect).goal).toBeNull();
      // At rest it stays while it is asked to: wherever the dogs go as it stands still for a toss to
      // be judged, and while they are inside the picture as it holds for one.
      const at = director.framing;
      const off = 'still' in flags ? [{ ...dogs[0]!, x: 1.2 }, { ...dogs[1]!, z: -1 }] : [{ ...dogs[0]!, x: -0.3 }, { ...dogs[1]!, z: 0.3 }];
      for (let i = 0; i < 60; i++) director.step({ aspect, layout: HOME, subjects: off, dt, reducedMotion: false, ...flags });
      expect(director.framing).toEqual(at);
    },
  );

  it('hurried after a dog trotting out to the side, it rests exactly where it said, braking at that bound throughout', () => {
    const director = createCameraDirector();
    const resting: FramingSubject = { x: -0.2, z: 0.2, y: 0, height: 0.375, radius: 0.16 };
    let trotter: FramingSubject = { x: 0.1, z: 0.5, y: 0, height: 0.5, radius: 0.2 };
    for (let i = 0; i < 400; i++) director.step({ aspect, layout: HOME, subjects: [trotter, resting], dt, reducedMotion: false });
    // A trot toward the side wall: the camera hurries after it.
    for (let i = 0; i < 70; i++) {
      trotter = { ...trotter, x: trotter.x + 0.9 * dt };
      director.step({ aspect, layout: HOME, subjects: [trotter, resting], dt, reducedMotion: false });
    }
    const rest = director.restingAt;
    const here = director.framing;
    expect(Math.abs(rest.pan - here.pan) + Math.abs(rest.zoom - here.zoom)).toBeGreaterThan(0.02);
    for (let i = 0; i < 180; i++) {
      trotter = { ...trotter, x: Math.min(HOME.floor.maxX, trotter.x + 0.9 * dt) };
      director.step({ aspect, layout: HOME, subjects: [trotter, resting], dt, reducedMotion: false, still: true });
    }
    expect(director.resting).toBe(true);
    // Within a frame's travel of where it said, and never past it (its own estimate is never short), so
    // every view it passes through on its way was in the view the toss was judged with.
    for (const part of ['zoom', 'pan', 'lift'] as const) {
      expect(Math.abs(director.framing[part] - here[part])).toBeLessThanOrEqual(Math.abs(rest[part] - here[part]) + 1e-9);
    }
    expect(Math.abs(director.framing.pan - rest.pan)).toBeLessThan(0.02);
    expect(Math.abs(director.framing.zoom - rest.zoom)).toBeLessThan(0.01);
    expect(Math.abs(director.framing.lift - rest.lift)).toBeLessThan(0.01);
  });

  it('a toss sent while it moves is judged with every view on its way to rest: the place it rests is reported', () => {
    const director = widening(30);
    const view = tossCameraOf(director, aspect);
    const rest = director.restingAt;
    expect(view.goal).toEqual({ zoom: rest.zoom, pan: rest.pan, lift: rest.lift });
    // Moving outward, it rests further out than it stands.
    expect(rest.zoom).toBeGreaterThan(view.zoom);
  });

  it('a hold that finds it at rest stays exactly, even asked to widen meanwhile', () => {
    const director = createCameraDirector();
    for (let i = 0; i < 400; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false });
    const at = director.framing;
    expect(at.zoom).toBeLessThan(0.5);
    for (let i = 0; i < 120; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false, hold: true, widen: true });
    expect(director.framing).toEqual(at);
    expect(director.widened).toBe(false);
  });

  it.each([['flies', { hold: true, widen: false }], ['waits for the wider view', { hold: false, widen: true }], ['flies, widened', { hold: true, widen: true }]] as const)(
    'a fold or rotation while a toss %s cuts to the whole floor of the new shape, and stays there',
    (_, flags) => {
      const director = widening(20);
      for (let i = 0; i < 10; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false, ...flags });
      for (const next of [884 / 1104, 844 / 390]) {
        director.snap();
        director.step({ aspect: next, layout: HOME, subjects: dogs, dt, reducedMotion: false, ...flags });
        const room = roomFraming(fitNearFraming(next, HOME), fitFarFraming(next, HOME), next, HOME);
        expect(director.framing).toEqual(room);
        for (let i = 0; i < 30; i++) director.step({ aspect: next, layout: HOME, subjects: dogs, dt, reducedMotion: false, ...flags });
        expect(director.framing).toEqual(room);
        if (flags.widen) expect(director.widened).toBe(true);
      }
    },
  );

  it('standing still, a fold cuts to the follow framing of the new shape and stands there', () => {
    const director = widening(0);
    director.snap();
    const next = 884 / 1104;
    director.step({ aspect: next, layout: HOME, subjects: dogs, dt, reducedMotion: false, still: true });
    expect(director.framing).toEqual(followFraming(fitNearFraming(next, HOME), fitFarFraming(next, HOME), next, HOME, [...dogs, ...dogs]));
    expect(director.resting).toBe(true);
  });
});

describe('widening for a toss, part by part', () => {
  const aspect = 390 / 844;
  const near = fitNearFraming(aspect, HOME), far = fitFarFraming(aspect, HOME);
  const dt = 1 / 60;
  const dogs: FramingSubject[] = [{ x: -0.2, z: 0.5, y: 0, height: 0.5, radius: 0.2 }, { x: 0.2, z: 0.45, y: 0, height: 0.375, radius: 0.16 }];

  it('the rise keeps pace with the zoom, the same share of its way', () => {
    const director = createCameraDirector();
    for (let i = 0; i < 400; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false });
    const from = director.framing;
    const room = roomFraming(near, far, aspect, HOME);
    expect(Math.abs(from.lift - room.lift)).toBeGreaterThan(0.05);
    let checked = 0;
    for (let i = 0; i < 6 * 60 && !director.widened; i++) {
      director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false, widen: true });
      const zoomShare = (director.framing.zoom - from.zoom) / (room.zoom - from.zoom);
      const liftShare = (director.framing.lift - from.lift) / (room.lift - from.lift);
      if (zoomShare > 0.2 && zoomShare < 0.8) {
        checked++;
        expect(Math.abs(liftShare - zoomShare)).toBeLessThan(0.12);
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('keeps the rise to its calm top speed', () => {
    const options = { ...FOLLOW, maxLiftSpeed: 0.05 };
    const director = createCameraDirector(options);
    for (let i = 0; i < 400; i++) director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false });
    let last = director.framing.lift;
    let fastest = 0;
    for (let i = 0; i < 8 * 60; i++) {
      director.step({ aspect, layout: HOME, subjects: dogs, dt, reducedMotion: false, widen: true });
      fastest = Math.max(fastest, Math.abs(director.framing.lift - last) / dt);
      last = director.framing.lift;
    }
    expect(fastest).toBeGreaterThan(0.04);
    expect(fastest).toBeLessThanOrEqual(options.maxLiftSpeed * 1.0001);
  });
});

describe('the box a dog fills, for the follow framing', () => {
  it('reaches its navigation radius when that is wider than half its height', () => {
    // A short dog with a long body, walking near the side: its body, not just its height, stays in view.
    const subjects: FramingSubject[] = [{ x: 1.15, z: 0.4, y: 0, height: 0.2, radius: 0.42 }, { x: -0.2, z: 0.2, y: 0, height: 0.5, radius: 0.2 }];
    const near = fitNearFraming(phone, HOME), far = fitFarFraming(phone, HOME);
    const fit = framingFit(near, far, followFraming(near, far, phone, HOME, subjects));
    for (const s of subjects) {
      for (const dx of [-s.radius!, s.radius!]) {
        for (const dz of [-s.radius!, s.radius!]) {
          const p = projectToScreen(fit, phone, { x: s.x + dx, y: 0, z: s.z + dz });
          expect(p.x).toBeGreaterThanOrEqual(FOLLOW.safe.left - 1e-9);
          expect(p.x).toBeLessThanOrEqual(FOLLOW.safe.right + 1e-9);
          expect(p.y).toBeLessThanOrEqual(FOLLOW.safe.bottom + 1e-9);
        }
      }
    }
  });

  it('keeps every dog inside the screen with a hair to spare: the safe rectangle lies within it', () => {
    const { left, right, top, bottom } = FOLLOW.safe;
    expect(left).toBeGreaterThan(0);
    expect(top).toBeGreaterThan(0);
    expect(right).toBeLessThan(1);
    expect(bottom).toBeLessThan(1);
  });
});
