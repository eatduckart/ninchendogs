import { describe, expect, it } from 'vitest';
import {
  blendFit,
  createCameraDirector,
  fitCloseCamera,
  fitHomeCamera,
  followFraming,
  FOLLOW,
  HOME_FIT,
  panLimit,
  pitchForAspect,
  roomFraming,
  roomSubjects,
  shapeChanged,
  projectToScreen,
  smoothDamp,
  type CameraFit,
  type FramingSubject,
} from './camera';
import { HOME, ROOM_HALF_WIDTH, WINDOW_TOP_Y } from './layout';

/** Portrait phone, Fold cover screen, unfolded Fold, tablet portrait, desktop. */
const ASPECTS = [390 / 844, 0.42, 0.89, 0.75, 1440 / 900, 16 / 9];
/** The screens gate G2 is compared on: a 390 x 844 phone, the unfolded Fold and a desktop window. */
const SCREENS = [[390, 844], [884, 1104], [1440, 900]] as const;
const frontCorners = [
  { x: HOME.floor.minX, y: 0, z: HOME.floor.maxZ },
  { x: HOME.floor.maxX, y: 0, z: HOME.floor.maxZ },
];
/** On-screen height in CSS px of a dog `height` tall standing at (x, z). */
const dogPx = (fit: CameraFit, aspect: number, screenHeight: number, x: number, z: number, height: number): number =>
  (projectToScreen(fit, aspect, { x, y: 0, z }).y - projectToScreen(fit, aspect, { x, y: height, z }).y) * screenHeight;
const rug = HOME.spots.rug;

describe('home camera fit', () => {
  it.each(ASPECTS)('keeps the whole walkable floor on screen at aspect %f', (aspect) => {
    const fit = fitHomeCamera(aspect, HOME);
    for (const corner of [...frontCorners, { x: HOME.floor.minX, y: 0, z: HOME.floor.minZ }, { x: HOME.floor.maxX, y: 0, z: HOME.floor.minZ }]) {
      const p = projectToScreen(fit, aspect, corner);
      expect(p.depth).toBeGreaterThan(0);
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(1);
    }
  });

  it.each(ASPECTS)('leaves the bottom quarter for the care tray and the top clear at aspect %f', (aspect) => {
    const fit = fitHomeCamera(aspect, HOME);
    for (const corner of frontCorners) expect(projectToScreen(fit, aspect, corner).y).toBeLessThan(0.75);
    const backHead = { x: 0, y: HOME_FIT.dogHeight, z: HOME.floor.minZ };
    expect(projectToScreen(fit, aspect, backHead).y).toBeGreaterThanOrEqual(HOME_FIT.topClear - 1e-9);
  });

  it('fills the width on portrait phones, with the dogs in the upper middle', () => {
    const aspect = 390 / 844;
    const fit = fitHomeCamera(aspect, HOME);
    const left = projectToScreen(fit, aspect, frontCorners[0]);
    expect(left.x).toBeLessThan(0.1);
    const middle = projectToScreen(fit, aspect, { x: 0, y: 0.3, z: (HOME.floor.minZ + HOME.floor.maxZ) / 2 });
    expect(middle.y).toBeGreaterThan(0.35);
    expect(middle.y).toBeLessThan(0.65);
  });

  it('stands toward +Z and looks slightly down, steeper on tall screens', () => {
    const fit = fitHomeCamera(0.46, HOME);
    expect(fit.position.z).toBeGreaterThan(HOME.floor.maxZ);
    expect(fit.position.y).toBeGreaterThan(1);
    expect(fit.target.y).toBeLessThan(fit.position.y);
    expect(pitchForAspect(0.46)).toBeGreaterThan(pitchForAspect(1.78));
  });

  it('copes with a zero-height canvas without producing nonsense', () => {
    const fit = fitHomeCamera(Number.POSITIVE_INFINITY, HOME);
    expect(Number.isFinite(fit.position.y)).toBe(true);
    expect(Number.isFinite(fitCloseCamera(Number.NaN, HOME).position.y)).toBe(true);
  });
});

describe('the close framing', () => {
  it('shows each dog about two and a half times taller on a 390 x 844 phone, the arch still in view', () => {
    const aspect = 390 / 844;
    const wide = fitHomeCamera(aspect, HOME);
    const close = fitCloseCamera(aspect, HOME);
    for (const height of [0.5, 0.375]) {
      const ratio = dogPx(close, aspect, 844, rug.x, rug.z, height) / dogPx(wide, aspect, 844, rug.x, rug.z, height);
      expect(ratio).toBeGreaterThan(2.2);
      expect(ratio).toBeLessThan(2.8);
    }
    const arch = projectToScreen(close, aspect, { x: 0, y: WINDOW_TOP_Y, z: HOME.wallZ });
    expect(arch.y).toBeGreaterThan(0);
    expect(arch.y).toBeLessThan(0.12);
  });

  it.each(SCREENS)('comes nearer and lower than wide and keeps the front of the floor above the Care button on %i x %i', (w, h) => {
    const aspect = w / h;
    const wide = fitHomeCamera(aspect, HOME);
    const close = fitCloseCamera(aspect, HOME);
    expect(close.position.y).toBeLessThan(wide.position.y);
    expect(Math.hypot(close.position.y, close.position.z - rug.z)).toBeLessThan(Math.hypot(wide.position.y, wide.position.z - rug.z));
    expect(dogPx(close, aspect, h, rug.x, rug.z, 0.5)).toBeGreaterThan(1.2 * dogPx(wide, aspect, h, rug.x, rug.z, 0.5));
    expect(projectToScreen(close, aspect, { x: 0, y: 0, z: HOME.floor.maxZ }).y).toBeLessThanOrEqual(0.8 + 1e-6);
  });

  it.each(SCREENS)('frames the rug, the bowls and the basket across the screen on %i x %i', (w, h) => {
    const aspect = w / h;
    const close = fitCloseCamera(aspect, HOME);
    const edges = [
      { x: rug.x - 0.85, z: rug.z }, { x: rug.x + 0.85, z: rug.z },
      ...(['food-bowl', 'water-bowl', 'toy-basket'] as const).map((id) => HOME.spots[id]),
    ];
    for (const edge of edges) {
      const p = projectToScreen(close, aspect, { x: edge.x, y: 0, z: edge.z });
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
      expect(p.y).toBeLessThan(0.85);
    }
  });

  it('keeps the arch on screen on the unfolded Fold, and on a desktop lets it rise only a little past the top', () => {
    const fold = fitCloseCamera(884 / 1104, HOME);
    expect(projectToScreen(fold, 884 / 1104, { x: 0, y: WINDOW_TOP_Y, z: HOME.wallZ }).y).toBeGreaterThan(0);
    const desk = fitCloseCamera(1440 / 900, HOME);
    expect(projectToScreen(desk, 1440 / 900, { x: 0, y: WINDOW_TOP_Y, z: HOME.wallZ }).y).toBeGreaterThan(-0.25);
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
  it('comes all the way to the close framing when the dogs are together on the rug', () => {
    const framing = followFraming(fitCloseCamera(phone, HOME), fitHomeCamera(phone, HOME), phone, HOME, [dog(-0.15, -0.1), dog(0.2, 0, 0.375)]);
    expect(framing.zoom).toBe(0);
  });

  it('slides toward a dog curled on the sofa and keeps the other in view', () => {
    const close = fitCloseCamera(phone, HOME);
    const wide = fitHomeCamera(phone, HOME);
    const seat = HOME.spots.sofa;
    const subjects = [dog(seat.x, seat.z, 0.5, 0.35), dog(0.45, -0.55, 0.375)];
    const framing = followFraming(close, wide, phone, HOME, subjects);
    expect(framing.pan).toBeLessThan(0);
    expect(framing.zoom).toBeLessThan(0.5);
    const fit = blendFit(close, wide, framing.zoom, framing.pan);
    expect(allInside(fit, phone, subjects)).toBe(true);
  });

  it.each([[-1.3, 0.9, 1.3, -1.1], [1.3, 0.9, -1.3, 0.9], [0, -1.15, 0, 0.95]])(
    'keeps dogs at (%f, %f) and (%f, %f), far apart, both on screen',
    (ax, az, bx, bz) => {
      const close = fitCloseCamera(phone, HOME);
      const wide = fitHomeCamera(phone, HOME);
      const subjects = [dog(ax, az), dog(bx, bz, 0.375)];
      const framing = followFraming(close, wide, phone, HOME, subjects);
      expect(allInside(blendFit(close, wide, framing.zoom, framing.pan), phone, subjects)).toBe(true);
    },
  );

  it.each(SCREENS)('never slides the frame past the room corners on %i x %i', (w, h) => {
    const aspect = w / h;
    const close = fitCloseCamera(aspect, HOME);
    const wide = fitHomeCamera(aspect, HOME);
    for (const x of [-1.35, 1.35]) {
      const framing = followFraming(close, wide, aspect, HOME, [dog(x, -1.1, 0.375)]);
      const fit = blendFit(close, wide, framing.zoom, framing.pan);
      const corner = projectToScreen(fit, aspect, { x: fit.position.x, y: 0, z: HOME.wallZ });
      const halfSeen = corner.depth * Math.tan(fit.fov / 2) * aspect;
      expect(Math.abs(framing.pan)).toBeLessThanOrEqual(panLimit(blendFit(close, wide, framing.zoom), aspect, HOME) + 1e-9);
      if (halfSeen < ROOM_HALF_WIDTH) expect(Math.abs(fit.position.x) + halfSeen).toBeLessThanOrEqual(ROOM_HALF_WIDTH + 1e-6);
    }
  });

  it('is the close framing at zoom 0 and the wide one at zoom 1', () => {
    const close = fitCloseCamera(phone, HOME);
    const wide = fitHomeCamera(phone, HOME);
    expect(blendFit(close, wide, 0).position).toEqual(close.position);
    expect(blendFit(close, wide, 1).position.y).toBeCloseTo(wide.position.y, 9);
    expect(blendFit(close, wide, 1).pitch).toBeCloseTo(wide.pitch, 9);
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
  it('settles on the goal without overshooting, with no jump in speed', () => {
    let state = { value: 0, velocity: 0 };
    let lastVelocity = 0;
    let largestKick = 0;
    for (let i = 0; i < 600; i++) {
      state = smoothDamp(state.value, 1, state.velocity, 1.1, 1 / 60);
      expect(state.value).toBeLessThanOrEqual(1);
      largestKick = Math.max(largestKick, Math.abs(state.velocity - lastVelocity));
      lastVelocity = state.velocity;
    }
    expect(state.value).toBeCloseTo(1, 3);
    // From rest to a goal 1 away over about a second: the speed changes by a few hundredths per frame at most.
    expect(largestKick).toBeLessThan(0.06);
  });

  it('stays put when there is nowhere to go or no time has passed', () => {
    expect(smoothDamp(0.4, 0.4, 0, 1, 1 / 60)).toEqual({ value: 0.4, velocity: 0 });
    expect(smoothDamp(0.1, 0.9, 0.2, 1, 0)).toEqual({ value: 0.1, velocity: 0.2 });
  });
});

describe('the camera director', () => {
  const frame = (subjects: readonly FramingSubject[], dt = 1 / 60, reducedMotion = false) =>
    ({ aspect: phone, layout: HOME, subjects, dt, reducedMotion });

  it('shows each fixed framing exactly once it settles', () => {
    const director = createCameraDirector('close');
    expect(director.step(frame([])).position).toEqual(fitCloseCamera(phone, HOME).position);
    director.setMode('wide');
    for (let i = 0; i < 60 * 12; i++) director.step(frame([]));
    expect(director.step(frame([])).position.y).toBeCloseTo(fitHomeCamera(phone, HOME).position.y, 2);
  });

  it('eases from one framing to another without a jump between frames', () => {
    const director = createCameraDirector('wide');
    let last = director.step(frame([]));
    director.setMode('close');
    let largest = 0;
    for (let i = 0; i < 60 * 10; i++) {
      const next = director.step(frame([]));
      largest = Math.max(largest, Math.hypot(next.position.y - last.position.y, next.position.z - last.position.z));
      last = next;
    }
    expect(largest).toBeLessThan(0.12);
    expect(last.position.y).toBeCloseTo(fitCloseCamera(phone, HOME).position.y, 2);
  });

  it('follows: frames the dogs at once on the first frame with dogs, then holds still while they stay in view', () => {
    const director = createCameraDirector('follow');
    director.step(frame([]));
    const first = director.step(frame([dog(-0.2, -0.1), dog(0.25, 0.05, 0.375)]));
    expect(director.framing.zoom).toBe(0);
    // A small shuffle inside the frame moves nothing.
    const after = director.step(frame([dog(-0.1, -0.05), dog(0.2, 0.1, 0.375)]));
    expect(after.position).toEqual(first.position);
  });

  it('follows a dog walking to the sofa gently, keeping it in view, and settles beside it', () => {
    const director = createCameraDirector('follow');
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
    // Never faster than about a metre (or a whole close-to-wide zoom) a second.
    expect(fastest).toBeLessThan(1);
  });

  it('holds still while dogs set well apart shuffle about, even when the framing is between close and wide', () => {
    for (const aspect of [phone, 884 / 1104]) {
      const at = (jitter: number): FramingSubject[] => [dog(-0.5 + jitter, -0.6), dog(0.45 - jitter, 0.3 + jitter, 0.375)];
      const director = createCameraDirector('follow');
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

  it('re-aims, with room to spare, once a dog walks well out toward the edge', () => {
    const director = createCameraDirector('follow');
    director.step(frame([dog(-0.15, -0.1), dog(0.2, 0, 0.375)]));
    expect(director.framing.zoom).toBe(0);
    let fit = director.step(frame([dog(-0.15, -0.1), dog(0.2, 0, 0.375)]));
    for (let i = 0; i < 60 * 8; i++) fit = director.step(frame([dog(-0.15, -0.1), dog(0.55, -0.4, 0.375)]));
    expect(director.framing.zoom).toBeGreaterThan(0);
    expect(allInside(fit, phone, [dog(-0.15, -0.1), dog(0.55, -0.4, 0.375)])).toBe(true);
  });

  it('under reduced motion never moves by itself: follow holds one framing for the whole floor, and a new framing is a cut', () => {
    const director = createCameraDirector('follow');
    const calm = (subjects: readonly FramingSubject[]) => director.step(frame(subjects, 1 / 60, true));
    const first = calm([dog(-0.15, -0.1), dog(0.2, 0, 0.375)]);
    const room = roomFraming(fitCloseCamera(phone, HOME), fitHomeCamera(phone, HOME), phone, HOME);
    expect(director.framing).toEqual(room);
    for (let i = 0; i < 600; i++) {
      const t = i / 600;
      const fit = calm([dog(-0.6 + 1.1 * t, -0.9 + 1.4 * t), dog(0.4 - t, 0.3 - t, 0.375)]);
      expect(fit.position).toEqual(first.position);
    }
    // Every place a dog can be stays in view of that one framing.
    expect(allInside(blendFit(fitCloseCamera(phone, HOME), fitHomeCamera(phone, HOME), room.zoom, room.pan), phone,
      roomSubjects(HOME).map((s) => ({ ...s, height: 0.5 })))).toBe(true);
    // A change of framing cuts straight to it.
    director.setMode('close');
    calm([]);
    expect(director.framing).toEqual({ zoom: 0, pan: 0 });
    director.setMode('wide');
    calm([]);
    expect(director.framing).toEqual({ zoom: 1, pan: 0 });
  });

  it('leaving reduced motion, follow eases in from the whole-floor framing toward the dogs', () => {
    const director = createCameraDirector('follow');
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
  it('holds the framing the toss was judged in: no easing and no re-aim until the toy is down, then follows again', () => {
    const director = createCameraDirector('follow');
    const aspect = 786 / 1704;
    const back = [{ x: -0.3, z: -0.8, y: 0, height: 0.5 }, { x: 0.3, z: -0.8, y: 0, height: 0.375 }];
    for (let i = 0; i < 400; i++) director.step({ aspect, layout: HOME, subjects: back, dt: 1 / 60, reducedMotion: false });
    // The dogs run to the front of the room while the toy flies: the framing stays exactly where it was.
    const front = [{ x: -0.3, z: 0.6, y: 0, height: 0.5 }, { x: 0.3, z: 0.6, y: 0, height: 0.375 }];
    const held = director.step({ aspect, layout: HOME, subjects: front, dt: 1 / 60, reducedMotion: false, hold: true });
    for (let i = 0; i < 90; i++) {
      expect(director.step({ aspect, layout: HOME, subjects: front, dt: 1 / 60, reducedMotion: false, hold: true })).toEqual(held);
    }
    // Down: it follows them again.
    let after = held;
    for (let i = 0; i < 120; i++) after = director.step({ aspect, layout: HOME, subjects: front, dt: 1 / 60, reducedMotion: false, hold: false });
    expect(after).not.toEqual(held);
  });
});
