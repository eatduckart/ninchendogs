import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../../dogs/registry';
import { cameraUpFrom } from '../../engine/faceLevel';
import { faceHeading } from '../../sim/body';
import { headReach } from '../../sim/footprint';
import { besidePlayer, inFrontOfPlayer } from '../../sim/plan';
import { createCameraDirector, type CameraFit, type FramingSubject } from './camera';
import { closeUpFit, createCloseUpCamera } from './closeUp';
import { HOME, perchHeightAt } from './layout';

const SCREENS = [[340, 780], [390, 844], [360, 780], [412, 1011], [884, 1104], [1280, 800]] as const;
const PLACES = [
  HOME.spots.rug, HOME.spots.sofa, HOME.spots['bed-2'], HOME.spots.sunbeam,
  ...[HOME.floor.minX, HOME.floor.maxX].flatMap((x) => [HOME.floor.minZ, HOME.floor.maxZ].map((z) => ({ x, z }))),
];

function subject(at: { x: number; z: number }, height: number): FramingSubject {
  return { ...at, y: perchHeightAt(HOME, at), height };
}

// Read the same right-handed projection as the drawn camera, including its turn toward the player.
function onScreen(fit: CameraFit, aspect: number, dog: FramingSubject) {
  const view = Matrix.LookAtRH(new Vector3(fit.position.x, fit.position.y, fit.position.z),
    new Vector3(fit.target.x, fit.target.y, fit.target.z), Vector3.Up());
  const transform = view.multiply(Matrix.PerspectiveFovRH(fit.fov, aspect, 0.1, 60));
  const at = (lift: number, ahead = 0, heading = 0) => {
    const point = new Vector3(dog.x + ahead * Math.sin(heading), dog.y + lift, dog.z + ahead * Math.cos(heading));
    const p = Vector3.TransformCoordinates(point, transform);
    return { x: (1 + p.x) / 2, y: (1 - p.y) / 2 };
  };
  return { feet: at(0), head: at(dog.height), at };
}

describe('coming closer in the room', () => {
  it('stands in line with the direction of a stroke, even right by the player', () => {
    for (const at of [...PLACES, { x: -0.37, z: 0.63 }, { x: 0.02, z: HOME.floor.maxZ }]) {
      const dog = subject(at, 0.5);
      const { position } = closeUpFit(dog, HOME);
      expect(Math.atan2(position.x - dog.x, position.z - dog.z)).toBeCloseTo(faceHeading('player', dog, HOME.player)!, 5);
    }
  });

  it.each(SCREENS)('frames both standing heights inside the available space at %i × %i', (width, heightPx) => {
    for (const pack of DOG_PACKS) for (const place of PLACES) {
      const dog = subject(place, pack.model.heightM);
      for (const [topPx, bottomPx] of [[52, 108], [24, 84], [0, 0], [84, 260]]) {
        const fit = closeUpFit(dog, HOME, { heightPx, topPx, bottomPx });
        const { head, feet } = onScreen(fit, width / heightPx, dog);
        const share = (feet.y - head.y) * heightPx / (heightPx - topPx - bottomPx);
        expect(share).toBeGreaterThanOrEqual(0.55);
        expect(share).toBeLessThanOrEqual(0.65);
        expect(head.y * heightPx).toBeGreaterThan(topPx);
        expect(feet.y * heightPx).toBeLessThan(heightPx - bottomPx);
        expect(head.x).toBeCloseTo(0.5);
        expect(feet.x).toBeCloseTo(0.5);
        expect(Math.abs(fit.position.x)).toBeLessThan(HOME.roomHalfWidth);
        expect(fit.position.z).toBeGreaterThan(Math.max(HOME.wallZ, dog.z));
        const { x, y, z } = dog;
        expect(cameraUpFrom({ x, y: y + 0.85 * dog.height, z }, fit.position)).toBeLessThanOrEqual(Math.PI / 6);
        expect((fit.position.x - x) * (HOME.player.x - x) + (fit.position.z - z) * (HOME.player.z - z)).toBeGreaterThan(0);
      }
    }
  });

  it.each(SCREENS)('sees the front feet past a companion by the player at %i × %i', (width, heightPx) => {
    const hud = { heightPx, topPx: 8, bottomPx: 108 };
    const sun = HOME.spots.sunbeam;
    const turn = faceHeading('player', sun, HOME.player)!;
    // The outlines at the sunbeam and the player's places, measured in both orders.
    // The closest foot reaches 21.6 cm forward. The high point of the nearer back
    // sits up to 23.6 cm behind its centre.
    for (const [height, radius, otherHeight, otherRadius, rear, back, headY] of [
      [0.375, 0.207, 0.5, 0.22, 0.236, 0.4, 0.186],
      [0.5, 0.22, 0.375, 0.207, 0.19, 0.324, 0.309],
    ]) {
      const dog = { ...subject(sun, height), radius, heading: sun.facing };
      const player = inFrontOfPlayer(HOME, otherRadius, 1, 2);
      const line = { x: dog.x + (player.z - dog.z) * Math.tan(turn), z: player.z };
      for (const place of [line, player, besidePlayer(HOME, { radius: otherRadius }, 1, 2)]) {
        const other = { ...subject(place, otherHeight), radius: otherRadius };
        const fit = closeUpFit(dog, HOME, hud, undefined, [dog, other]);
        const { x, y, z } = fit.position;
        const distance = Math.hypot(x - dog.x, z - dog.z);
        const depth = (other.x - dog.x) * Math.sin(turn) + (other.z - dog.z) * Math.cos(turn);
        const ray = (y - dog.y) * (depth - rear - 0.216) / (distance - 0.216);
        expect(ray).toBeGreaterThan(back);
        expect(Math.atan2(x - dog.x, z - dog.z)).toBeCloseTo(turn);
        expect(Math.abs(x)).toBeLessThan(HOME.roomHalfWidth);
        expect(z).toBeGreaterThan(HOME.wallZ);
        const headAt = { x: dog.x + 0.2 * Math.sin(turn), y: headY, z: dog.z + 0.2 * Math.cos(turn) };
        expect(cameraUpFrom(headAt, fit.position)).toBeLessThanOrEqual(Math.PI / 6);
        const { head, feet } = onScreen(fit, width / heightPx, dog);
        const share = (feet.y - head.y) * heightPx / (heightPx - hud.topPx - hud.bottomPx);
        expect(share).toBeGreaterThanOrEqual(0.55);
        expect(share).toBeLessThanOrEqual(0.65);
        expect(head.y * heightPx).toBeGreaterThan(hud.topPx);
        expect(feet.y * heightPx).toBeLessThan(heightPx - hud.bottomPx);
        expect(closeUpFit(dog, HOME, hud, undefined, [other, dog])).toEqual(fit);
      }
      const clear = closeUpFit(dog, HOME, hud);
      for (const place of [inFrontOfPlayer(HOME, otherRadius, 0, 2), { x: sun.x, z: sun.z - 0.5 }]) {
        const other = { ...subject(place, otherHeight), radius: otherRadius };
        expect(closeUpFit(dog, HOME, hud, undefined, [dog, other])).toEqual(clear);
      }
    }
  });

  it.each(SCREENS)('brings the taller standing pose nearer at %i × %i without changing the smaller view', (width, heightPx) => {
    const hud = { heightPx, topPx: 52, bottomPx: 108 };
    for (const pack of DOG_PACKS) {
      const base = subject(HOME.spots.sunbeam, pack.model.heightM);
      const dog = { ...base, heading: faceHeading('player', base, HOME.player)!, radius: pack.radius, reach: headReach(pack) };
      const fit = closeUpFit(dog, HOME, hud);
      const { head, feet } = onScreen(fit, width / heightPx, dog);
      const share = (feet.y - head.y) * heightPx / (heightPx - hud.topPx - hud.bottomPx);
      if (dog.height === 0.375) {
        expect(share).toBeCloseTo(0.555, 2);
        expect(Math.hypot(fit.position.x - dog.x, fit.position.z - dog.z)).toBeCloseTo(1.65);
      } else {
        expect(share).toBeGreaterThan(0.6);
      }
      expect(head.y * heightPx).toBeGreaterThan(hud.topPx);
      expect(feet.y * heightPx).toBeLessThan(heightPx - hud.bottomPx);
    }
  });

  it('keeps the angle down through a forward sniff with a companion nearby', () => {
    const sun = HOME.spots.sunbeam;
    const heading = faceHeading('player', sun, HOME.player)!;
    const forward = (d: number) => ({ x: sun.x + d * Math.sin(heading), z: sun.z + d * Math.cos(heading) });
    // Lowest forward rays of the two shipped sniff clips, measured at 60 Hz.
    for (const [height, distance, y, reach] of [
      [0.375, 0.67, 0.117097869515419, 0.20563500590501743],
      [0.5, 0.66, 0.13100890815258026, 0.22596178129084],
    ]) {
      const pack = DOG_PACKS.find(p => p.model.heightM === height)!;
      const companion = DOG_PACKS.find(p => p !== pack)!;
      const dog = { ...subject(sun, height), heading, radius: pack.radius, reach: headReach(pack) };
      const other = { ...subject(forward(distance), companion.model.heightM),
        heading, radius: companion.radius, reach: headReach(companion) };
      const { position } = closeUpFit(dog, HOME, undefined, undefined, [dog, other]);
      expect(cameraUpFrom({ ...forward(reach), y }, position)).toBeLessThanOrEqual(Math.PI / 6);
    }
  });

  it.each(SCREENS)('leaves room for both heads at the player and at close quarters at %i × %i', (width, heightPx) => {
    const sun = HOME.spots.sunbeam;
    const turn = faceHeading('player', sun, HOME.player)!;
    const hud = { heightPx, topPx: 8, bottomPx: 108 };
    const along = (d: number) => ({ x: sun.x + d * Math.sin(turn), z: sun.z + d * Math.cos(turn) });
    for (const pack of DOG_PACKS) {
      const near = DOG_PACKS.find(other => other !== pack)!;
      const dog = { ...subject(sun, pack.model.heightM), heading: sun.facing, radius: pack.radius, reach: headReach(pack) };
      const front = inFrontOfPlayer(HOME, near.radius, 1, 2);
      const line = along((front.z - sun.z) / Math.cos(turn));
      // Same three places as the straight approach above, this time with room
      // for a greeting. The last two come from the two closest clear footprints.
      const close = along(dog.height === 0.5 ? 0.66 : 0.67);
      for (const place of [front, line, besidePlayer(HOME, near, 1, 2), close, along(0.5)]) {
        const across = Math.hypot(place.x - sun.x, place.z - sun.z) < 0.6;
        const heading = across ? turn + Math.PI / 2 : faceHeading('player', place, HOME.player)!;
        const other = { ...subject(place, near.model.heightM), heading, radius: near.radius, reach: headReach(near) };
        const fit = closeUpFit(dog, HOME, hud, undefined, [dog, other]);
        const { x, y, z } = fit.position;
        const bearing = Math.atan2(x - dog.x, z - dog.z);
        // A greeting rises through the ray above the back. At that height the
        // two head widths must fit beside each other across the sightline.
        const gap = Math.abs((other.x - dog.x) * Math.cos(bearing) - (other.z - dog.z) * Math.sin(bearing));
        expect(gap).toBeGreaterThan(dog.reach.halfWidthM + other.reach.halfWidthM);
        expect(Math.abs(bearing - turn)).toBeLessThan(Math.PI / 2);
        expect(Math.abs(x)).toBeLessThan(HOME.roomHalfWidth);
        expect(z).toBeGreaterThan(dog.z);
        expect(Math.atan2(y - dog.y, Math.hypot(x - dog.x, z - dog.z))).toBeLessThanOrEqual(Math.PI / 6);
        expect(closeUpFit(dog, HOME, hud, undefined, [other, dog])).toEqual(fit);
        const { head, feet, at } = onScreen(fit, width / heightPx, dog);
        const share = (feet.y - head.y) * heightPx / (heightPx - hud.topPx - hud.bottomPx);
        expect(share).toBeGreaterThanOrEqual(0.55);
        expect(share).toBeLessThanOrEqual(0.65);
        for (const elevation of [dog.height * 0.2, dog.height * 0.85]) {
          const muzzle = at(elevation, dog.reach.lowReachM, dog.heading);
          expect(muzzle.x).toBeGreaterThan(0);
          expect(muzzle.x).toBeLessThan(1);
          expect(muzzle.y * heightPx).toBeGreaterThan(hud.topPx);
          expect(muzzle.y * heightPx).toBeLessThan(heightPx - hud.bottomPx);
        }
        expect(head.y * heightPx).toBeGreaterThan(hud.topPx);
        expect(feet.y * heightPx).toBeLessThan(heightPx - hud.bottomPx);
        expect(Math.min(head.x, feet.x)).toBeGreaterThan(0);
        expect(Math.max(head.x, feet.x)).toBeLessThan(1);
      }
    }
  });

  it('keeps the ordinary face angle at the two closer views beside the player', () => {
    const sun = HOME.spots.sunbeam;
    const pack = DOG_PACKS.find(p => p.model.heightM === 0.375)!;
    const other = DOG_PACKS.find(p => p !== pack)!;
    const viewer = faceHeading('player', sun, HOME.player)!;
    // The standing and resting head positions at the same moments on the live clock.
    for (const [place, heading, head] of [
      [{ x: 0.35, z: 0.669 }, viewer, { x: 0.42448, y: 0.31105, z: -0.38424 }],
      [{ x: 0.33775281, z: 0.56 }, sun.facing, { x: 0.37911, y: 0.17962, z: -0.38541 }],
    ] as const) {
      const dog = { ...subject(sun, pack.model.heightM), heading, radius: pack.radius, reach: headReach(pack) };
      const near = { ...subject(place, other.model.heightM), heading: faceHeading('player', place, HOME.player)!,
        radius: other.radius, reach: headReach(other) };
      const clear = closeUpFit(dog, HOME);
      const fit = closeUpFit(dog, HOME, undefined, undefined, [dog, near]);
      expect(cameraUpFrom(head, fit.position)).toBeLessThanOrEqual(cameraUpFrom(head, clear.position)!);
    }
  });

  it('stays on one side as the companion approaches the wall on visit two of seed 10', () => {
    const pack = DOG_PACKS.find(p => p.model.heightM === 0.375)!;
    const near = DOG_PACKS.find(p => p !== pack)!;
    const dog = { x: 0.409738, z: -0.525407, y: 0, heading: -0.43643,
      height: pack.model.heightM, radius: pack.radius, reach: headReach(pack), id: pack.id };
    const hud = { heightPx: 1011, topPx: 8, bottomPx: 108 };
    const turn = faceHeading('player', dog, HOME.player)!;
    const dt = 1 / 60;
    const camera = createCloseUpCamera();
    const straight = closeUpFit(dog, HOME, hud);
    // Knots of the walk toward the resting subject, then the turn into a sniff.
    const knots = [
      [748, -0.130549, -0.221281, 0.603803], [762, -0.084167, -0.163154, 0.736488],
      [782, -0.004688, -0.092928, 0.951545], [795, 0.054567, -0.057616, 1.105073],
      [815, 0.154686, -0.023133, 1.362129], [821, 0.186108, -0.017919, 1.437517],
      [830, 0.233762, -0.014362, 1.540826], [840, 0.286923, -0.015352, 1.62082],
      [847, 0.317372, -0.017175, 1.633077], [862, 0.314577, -0.01701, 0.958077],
      [900, 0.30745, -0.016992, -0.091923], [950, 0.299831, 0.03347, -0.091923],
      [1030, 0.299831, 0.03347, -0.091923], [1060, 0.299831, 0.03347, -0.091923],
      [1073, 0.280468, 0.031636, -0.691923], [1074, 0.280468, 0.031636, -0.691923],
    ];
    let previous = straight.position;
    let velocity = Vector3.Zero();
    let widest = 0;
    for (let i = 1; i < knots.length; i++) {
      const a = knots[i - 1]!, b = knots[i]!;
      for (let tick = a[0]!; tick < b[0]!; tick++) {
        const progress = (tick - a[0]!) / (b[0]! - a[0]!);
        const between = (j: number) => a[j]! + progress * (b[j]! - a[j]!);
        const other = { x: between(1), z: between(2), y: 0, heading: between(3),
          height: near.model.heightM, radius: near.radius, reach: headReach(near) };
        const goal = camera.visit(dog, HOME, hud, [dog, other], dt);
        const frame = camera.step(straight, goal, dt, true, dog.id);
        const p = frame.position;
        const pace = new Vector3(p.x - previous.x, p.y - previous.y, p.z - previous.z).scale(1 / dt);
        if (tick > 748) expect(pace.subtract(velocity).length()).toBeLessThan(0.25);
        velocity = tick === 748 ? Vector3.Zero() : pace;
        previous = p;
        const angle = Math.atan2(p.x - dog.x, p.z - dog.z) - turn;
        widest = Math.max(widest, angle);
        expect(angle).toBeGreaterThan(-0.001);
        expect(p.z).toBeGreaterThan(dog.z);
        // Until 2027-01 it swung on round to the wall, up to 90 degrees, and showed the side of the head under the
        // hand. Now the companion may stand in front of it for a moment instead.
        expect(angle).toBeLessThan(50 * Math.PI / 180 + 0.01);
        expect(Math.abs(p.x)).toBeLessThan(HOME.roomHalfWidth);
        const { head, feet } = onScreen(frame, 412 / hud.heightPx, dog);
        const share = (feet.y - head.y) * hud.heightPx / (hud.heightPx - hud.topPx - hud.bottomPx);
        expect(share).toBeGreaterThanOrEqual(0.55);
        expect(share).toBeLessThanOrEqual(0.65);
      }
    }
    expect(widest).toBeGreaterThan(0.8);
  });

  it('takes the clear side when the way it had begun ends behind a companion standing side-on', () => {
    const pack = DOG_PACKS.find(p => p.model.heightM === 0.375)!, near = DOG_PACKS.find(p => p !== pack)!;
    const dog = { x: -0.33, z: -0.51, y: 0, heading: 0.2, height: pack.model.heightM, radius: pack.radius, reach: headReach(pack), id: pack.id };
    const hud = { heightPx: 844, topPx: 12, bottomPx: 104 }, dt = 1 / 60;
    const turn = faceHeading('player', dog, HOME.player)!;
    const camera = createCloseUpCamera();
    const aside = (x: number, z: number, heading: number) => {
      const other = { x, z, y: 0, heading, height: near.model.heightM, radius: near.radius, reach: headReach(near) };
      const p = camera.step(closeUpFit(dog, HOME, hud), camera.visit(dog, HOME, hud, [dog, other], dt), dt, false, dog.id).position;
      return Math.atan2(p.x - dog.x, p.z - dog.z) - turn;
    };
    // It comes from the left and walks across in front, then looks round there (seed 8, 2026-12-31).
    for (let i = 0; i < 240; i++) aside(-0.5 + i * 0.63 / 240, -0.05, 1.5);
    let angle = 0;
    for (let i = 0; i < 180; i++) angle = aside(0.13, -0.12, -1.43);
    expect(angle).toBeLessThan(0);
    expect(angle).toBeGreaterThan(-50 * Math.PI / 180);
  });

  it.each([
    [0.5, -0.5, -0.5, -1, 0.45, 0.24], [0.5, 0, -0.2, 1, 0.35, 0.23], [0.375, -0.33, -0.2, 1, 0.45, 0.27], [0.375, 0, -0.5, -1, 0.45, 0.25],
  ])('goes over to the side it has chosen, without turning back part-way as the companion shifts a little (%f m, %f, %f)', (heightM, x, z, side, ahead, across) => {
    const pack = DOG_PACKS.find(p => p.model.heightM === heightM)!, near = DOG_PACKS.find(p => p !== pack)!;
    const dog = { x, z, y: 0, heading: 0, height: heightM, radius: pack.radius, reach: headReach(pack), id: pack.id };
    const hud = { heightPx: 844, topPx: 12, bottomPx: 104 }, dt = 1 / 60;
    const camera = createCloseUpCamera();
    const draw = (over: number) => {
      const other = { x: x + side * over, z: z + ahead, y: 0, heading: -side * 1.5, height: near.model.heightM, radius: near.radius, reach: headReach(near) };
      camera.step(closeUpFit(dog, HOME, hud), camera.visit(dog, HOME, hud, [dog, other], dt), dt, false, dog.id);
      return camera.sideStep.angle;
    };
    for (let i = 0; i < 120; i++) draw(-0.5 + i * (across + 0.5) / 120);
    const first = draw(across);
    let last = first, travelled = 0;
    for (let i = 0; i < 240; i++) {
      const now = draw(across + 0.012 * Math.sin(3 * Math.PI * i * dt));
      travelled += Math.abs(now - last);
      last = now;
    }
    // It may follow that small shift, or change over once. Turning back on the way took twice the travel.
    expect((travelled - Math.abs(last - first)) * 180 / Math.PI).toBeLessThan(60);
  });

  it('keeps a free player line and stays inside the room near either wall', () => {
    for (const sign of [-1, 1]) for (const pack of DOG_PACKS) {
      const near = DOG_PACKS.find(p => p !== pack)!;
      const place = { x: sign * 1.04, z: -0.8 };
      const turn = faceHeading('player', place, HOME.player)!;
      const dog = { ...subject(place, pack.model.heightM), heading: turn, radius: pack.radius, reach: headReach(pack) };
      const companion = (depth: number, across: number) => ({
        ...subject({ x: place.x + depth * Math.sin(turn) + across * Math.cos(turn),
          z: place.z + depth * Math.cos(turn) - across * Math.sin(turn) }, near.model.heightM),
        radius: near.radius, reach: headReach(near), heading: turn + sign * Math.PI / 2,
      });
      for (const other of [companion(-0.6, 0), companion(0.65, -0.8 * sign)]) {
        expect(closeUpFit(dog, HOME, undefined, undefined, [dog, other])).toEqual(closeUpFit(dog, HOME));
      }
      for (const side of [-0.08, 0, 0.08]) {
        const other = companion(0.5, side);
        const { position } = closeUpFit(dog, HOME, undefined, undefined, [dog, other]);
        const bearing = Math.atan2(position.x - dog.x, position.z - dog.z);
        expect(Math.abs(position.x)).toBeLessThan(HOME.roomHalfWidth);
        expect(position.z).toBeGreaterThan(dog.z);
        expect(Math.abs(bearing - turn)).toBeLessThan(Math.PI / 2);
        expect((position.x - dog.x) * sign).toBeLessThan(0);
      }
    }
  });

  it('separates the head and low muzzle from the nearer back on the third visit in seed 3', () => {
    // The companion already overlaps the room view when the visit starts.
    // Check the close view at entry, while setting the toy down and after the turn.
    const pack = DOG_PACKS.find(p => p.model.heightM === 0.375)!;
    const near = DOG_PACKS.find(p => p !== pack)!;
    const other = { x: 0.040063, z: 0.224764, y: 0, heading: -0.0109,
      height: near.model.heightM, radius: near.radius, reach: headReach(near) };
    const hud = { heightPx: 844, topPx: 8, bottomPx: 108 };
    for (const heading of [0.191876, 0.041876, -0.038244]) {
      const dog = { x: 0.161654, z: -0.324911, y: 0, heading,
        height: pack.model.heightM, radius: pack.radius, reach: headReach(pack) };
      const fit = closeUpFit(dog, HOME, hud, undefined, [other, dog]);
      const { position } = fit;
      const edge = (body: typeof dog, distance: number, radius: number) => {
        const dx = body.x + distance * Math.sin(body.heading) - position.x;
        const dz = body.z + distance * Math.cos(body.heading) - position.z;
        return { angle: Math.atan2(dx, -dz), half: Math.asin(radius / Math.hypot(dx, dz)) };
      };
      const back = edge(other, other.reach.halfWidthM - other.height / 2, other.reach.halfWidthM);
      const { halfWidthM, reachM, lowReachM } = dog.reach;
      for (const part of [edge(dog, 0, halfWidthM), edge(dog, reachM - halfWidthM, halfWidthM), edge(dog, lowReachM, 0)]) {
        expect(Math.abs(part.angle - back.angle)).toBeGreaterThan(part.half + back.half);
      }
      const nose = onScreen(fit, 390 / 844, dog).at(0.2 * dog.height, lowReachM, heading);
      expect(nose.x).toBeGreaterThan(0);
      expect(nose.x).toBeLessThan(1);
      expect(nose.y * hud.heightPx).toBeLessThan(hud.heightPx - hud.bottomPx);
    }
  });

  it('takes the shorter clear way past the broadside companion on the third visit in seed 9', () => {
    // The measured head and coat first separate at 16.9° on the right
    // and 21.2° on the left. The companion walks on across the line.
    const pack = DOG_PACKS.find(p => p.model.heightM === 0.375)!;
    const near = DOG_PACKS.find(p => p !== pack)!;
    const dog = { x: 0.407375, z: -0.525339, y: 0, heading: -0.167004,
      height: pack.model.heightM, radius: pack.radius, reach: headReach(pack) };
    const other = { x: 0.291061, z: 0.506738, y: 0, heading: 1.307192,
      height: near.model.heightM, radius: near.radius, reach: headReach(near) };
    const { position } = closeUpFit(dog, HOME, undefined, undefined, [other, dog]);
    const turn = faceHeading('player', dog, HOME.player)!;
    const angle = Math.atan2(position.x - dog.x, position.z - dog.z) - turn;
    expect(angle).toBeGreaterThanOrEqual(16.9 * Math.PI / 180);
    expect(angle).toBeLessThan(Math.PI / 2);
  });

  it('keeps the resting face clear during the fourth visit in seed 12', () => {
    // The two peaks of the foreground crossing during the stay, steps 652 and 687.
    const pack = DOG_PACKS.find(p => p.model.heightM === 0.375)!;
    const near = DOG_PACKS.find(p => p !== pack)!;
    const dog = { x: -0.280057, z: -0.598685, y: 0, heading: -1.063725,
      height: pack.model.heightM, radius: pack.radius, reach: headReach(pack) };
    for (const [x, z, heading] of [[-0.298603, 0.357683, -3.103662], [-0.270953, 0.32745, 3.093995]]) {
      const other = { x, z, y: 0, heading, height: near.model.heightM, radius: near.radius, reach: headReach(near) };
      const hud = { heightPx: 844, topPx: 8, bottomPx: 108 };
      const { position } = closeUpFit(dog, HOME, hud, undefined, [other, dog]);
      // Compare the inward edges of the two projected head capsules. The
      // foreground dog is facing back toward the subject here.
      const edge = (p: typeof dog, distance: number) => {
        const dx = p.x + distance * Math.sin(p.heading) - position.x;
        const dz = p.z + distance * Math.cos(p.heading) - position.z;
        return { angle: Math.atan2(dx, -dz), half: Math.asin(p.reach.halfWidthM / Math.hypot(dx, dz)) };
      };
      for (const d of [0, dog.reach.reachM - dog.reach.halfWidthM]) {
        const a = edge(dog, d);
        const b = edge(other, other.reach.reachM - other.reach.halfWidthM);
        expect(Math.abs(a.angle - b.angle)).toBeGreaterThan(a.half + b.half);
      }
    }
  });

  // The head can be back above the feet while the body is still turned.
  // Head bone and outer vertices of the posed head triangles, in world metres.
  it.each([
    { visit: '4/4 at 422', height: 0.375, x: -1.30434745, z: 0.73604314, heading: 1.07589915, angle: 0,
      bone: [-1.247082, 0.31374812, 0.79143411],
      edges: [[-1.36088075, 0.26844835, 0.83072986], [-1.16134225, 0.2849074, 0.7060811]] },
    { visit: '6/5 at 536', height: 0.5, x: -0.32528507, z: -0.52140784, heading: 1.42801952, angle: 0,
      bone: [-0.2852501, 0.30760103, -0.4981401],
      edges: [[-0.43049719, 0.22164247, -0.4985909], [-0.1613172, 0.24497242, -0.54533392]] },
    { visit: '8/4 at 1069', height: 0.375, x: 0.451087, z: -0.50052061, heading: -0.22491251, angle: 1.18045343,
      bone: [0.42998347, 0.31203076, -0.41685852],
      edges: [[0.34215389, 0.27792307, -0.36203344], [0.49101605, 0.29594025, -0.52613746]] },
    { visit: '10/5 at 769', height: 0.5, x: 0.31914387, z: -0.41961833, heading: 1.30899694, angle: 0,
      bone: [0.35610127, 0.30759636, -0.39170226],
      edges: [[0.21196871, 0.22162679, -0.40961331], [0.4847823, 0.24511246, -0.42404303]] },
    { visit: '12/3 at 588', height: 0.5, x: 0.00895014, z: -0.3411721, heading: -1.42753327, angle: 0,
      bone: [-0.02244595, 0.30906215, -0.31440803],
      edges: [[-0.15100776, 0.25385594, -0.36338718], [0.11706131, 0.22673032, -0.3261818]] },
  ] as const)('keeps both sides of the resting head in view on $visit', ({ height, x, z, heading, angle, bone, edges }) => {
    const reach = headReach(DOG_PACKS.find(pack => pack.model.heightM === height)!);
    const dog = { x, z, y: 0, height, heading, reach };
    const headAt = { x: bone[0], y: bone[1], z: bone[2] };
    for (const [width, heightPx] of SCREENS) {
      const hud = { heightPx, topPx: 8, bottomPx: 108 };
      const step = { angle, rate: 0 };
      const fit = closeUpFit(dog, HOME, hud, headAt, [], step);
      const before = closeUpFit(dog, HOME, hud, undefined, [], step);
      expect(fit.position).toEqual(before.position);
      expect(fit.fov).toBe(before.fov);
      expect(cameraUpFrom(headAt, fit.position)).toBeLessThanOrEqual(Math.PI / 6);
      const { at, head, feet } = onScreen(fit, width / heightPx, dog);
      const share = (feet.y - head.y) * heightPx / (heightPx - hud.topPx - hud.bottomPx);
      expect(share).toBeGreaterThanOrEqual(0.55);
      expect(share).toBeLessThanOrEqual(0.65);
      for (const [px, y, pz] of edges) {
        const point = at(y, Math.hypot(px - x, pz - z), Math.atan2(px - x, pz - z));
        expect(point.x).toBeGreaterThan(0);
        expect(point.x).toBeLessThan(1);
        expect(point.y * heightPx).toBeGreaterThan(hud.topPx);
        expect(point.y * heightPx).toBeLessThan(heightPx - hud.bottomPx);
      }
    }
  });

  it.each(SCREENS)('keeps the muzzle in frame through a turn at %i × %i', (width, heightPx) => {
    const aspect = width / heightPx;
    const hud = { heightPx, topPx: 8, bottomPx: 108 };
    const dt = 1 / 60;
    // During the seed 7 stroll the middle stayed centred, but the muzzle reached
    // the edge. Check both directions with the head reach measured for each pack.
    for (const pack of DOG_PACKS) for (const sign of [-1, 1]) {
      const dog = subject({ x: sign * 0.3, z: 0.52 }, pack.model.heightM);
      const viewer = faceHeading('player', dog, HOME.player)!;
      const reach = headReach(pack);
      const camera = createCloseUpCamera();
      const room = createCameraDirector().step({ aspect, layout: HOME, subjects: [dog], dt, reducedMotion: false, hud });
      const straight = closeUpFit(dog, HOME, hud);
      camera.step(room, straight, dt, true);
      let edge = 1;
      let centre = 1;
      for (let i = 0; i < 90; i++) {
        const heading = viewer + sign * i * dt * 4.5;
        const turning = { ...dog, heading, reach };
        const goal = closeUpFit(turning, HOME, hud);
        expect(goal.position).toEqual(straight.position);
        const frame = camera.step(room, goal, dt, false);
        const { head, feet, at } = onScreen(frame, aspect, dog);
        const nose = at(dog.height * 0.8, reach.reachM, heading);
        const low = at(dog.height * 0.2, reach.lowReachM, heading);
        const eye = at(dog.height * 0.85, reach.reachM - reach.halfWidthM / 2, heading);
        for (const point of [eye, nose, low]) {
          edge = Math.min(edge, point.x, 1 - point.x, point.y - hud.topPx / heightPx, 1 - hud.bottomPx / heightPx - point.y);
        }
        centre = Math.min(centre, feet.x, 1 - feet.x);
        const share = (feet.y - head.y) * heightPx / (heightPx - hud.topPx - hud.bottomPx);
        expect(share).toBeGreaterThanOrEqual(0.55);
        expect(share).toBeLessThanOrEqual(0.65);
      }
      expect(edge).toBeGreaterThan(0);
      expect(centre).toBeGreaterThan(0);
    }
  });

  it.each(SCREENS)('makes room for the tall greeting on entry and the return to standing at %i × %i', (width, heightPx) => {
    const aspect = width / heightPx;
    const hud = { heightPx, topPx: 8, bottomPx: 108 };
    // Seed 7, key entry at 2.3 s. The head moves back as it rises, opposite the
    // standing reach. Samples are the head bone and the extent of the coat around it.
    const greetings = [
      { x: -0.367, z: 0.626, height: 0.5, heading: -0.023, half: 0.15, crown: 0.1,
        samples: [[-0.353, 0.654, 0.384], [-0.332, 0.653, 0.391], [-0.361, 0.627, 0.503], [-0.367, 0.531, 0.666]] },
      { x: 0.291, z: 0.535, height: 0.375, heading: -0.674, half: 0.13, crown: 0.08,
        samples: [[0.3, 0.503, 0.491], [0.371, 0.527, 0.4], [0.288, 0.495, 0.506], [0.247, 0.458, 0.558]] },
    ];
    for (const { samples, half, crown, ...body } of greetings) {
      const reach = headReach(DOG_PACKS.find((pack) => pack.model.heightM === body.height)!);
      const dog = { ...body, y: 0, reach };
      const standing = closeUpFit(dog, HOME, hud);
      for (const [x, y, z] of samples) {
        const headAt = { x, y, z };
        const fit = closeUpFit(dog, HOME, hud, headAt);
        expect(fit.position).toEqual(standing.position);
        expect(fit.fov).toBe(standing.fov);
        expect(cameraUpFrom(headAt, fit.position)).toBeLessThanOrEqual(Math.PI / 6);
        const { feet, head, at } = onScreen(fit, aspect, dog);
        const share = (feet.y - head.y) * heightPx / (heightPx - hud.topPx - hud.bottomPx);
        expect(share).toBeGreaterThanOrEqual(0.55);
        expect(share).toBeLessThanOrEqual(0.65);
        expect(feet.y * heightPx).toBeLessThan(heightPx - hud.bottomPx);
        for (const dx of [-half, 0, half]) {
          const across = x + dx - dog.x;
          const point = at(y + crown, Math.hypot(across, z - dog.z), Math.atan2(across, z - dog.z));
          expect(point.y * heightPx).toBeGreaterThan(hud.topPx);
          expect(point.x).toBeGreaterThan(0);
          expect(point.x).toBeLessThan(1);
        }
      }
    }
  });

  it.each(SCREENS)('tracks the eyes and muzzle on a sideways stroll at %i × %i', (width, heightPx) => {
    const aspect = width / heightPx;
    const hud = { heightPx, topPx: 8, bottomPx: 108 };
    const dt = 1 / 60;
    for (const pack of DOG_PACKS) for (const sign of [-1, 1]) {
      const start = subject({ x: -sign * 0.35, z: 0.2 }, pack.model.heightM);
      const heading = sign * Math.PI / 2;
      const reach = headReach(pack);
      const dog = { ...start, heading, reach };
      const camera = createCloseUpCamera();
      const room = createCameraDirector().step({ aspect, layout: HOME, subjects: [dog], dt, reducedMotion: false, hud });
      camera.step(room, closeUpFit(dog, HOME, hud), dt, true);
      let edge = 1;
      let change = 0;
      let velocity = Vector3.Zero();
      let last = closeUpFit(dog, HOME, hud);
      for (let i = 1; i <= 120; i++) {
        const next = { ...dog, x: start.x + sign * pack.walkSpeed * dt * i };
        const fit = camera.step(room, closeUpFit(next, HOME, hud), dt, false);
        const speed = new Vector3(fit.position.x - last.position.x,
          fit.position.y - last.position.y, fit.position.z - last.position.z).scale(1 / dt);
        change = Math.max(change, speed.subtract(velocity).length());
        velocity = speed;
        last = fit;
        const { at } = onScreen(fit, aspect, next);
        for (const offset of [reach.reachM, reach.reachM - reach.halfWidthM / 2]) {
          const point = at(dog.height * 0.85, offset, heading);
          edge = Math.min(edge, point.x, 1 - point.x, point.y - hud.topPx / heightPx, 1 - hud.bottomPx / heightPx - point.y);
        }
      }
      expect(change).toBeLessThan(0.25);
      expect(edge).toBeGreaterThan(0);
    }
  });

  it.each(SCREENS)('leaves room for a head turning back ahead of the body at %i × %i', (width, heightPx) => {
    const aspect = width / heightPx;
    const hud = { heightPx, topPx: 8, bottomPx: 108 };
    const dt = 1 / 60;
    for (const pack of DOG_PACKS) for (const sign of [-1, 1]) {
      const dog = subject({ x: sign * 0.537, z: -0.461 }, pack.model.heightM);
      const viewer = faceHeading('player', dog, HOME.player)!;
      const reach = headReach(pack);
      const camera = createCloseUpCamera();
      const room = createCameraDirector().step({ aspect, layout: HOME, subjects: [dog], dt, reducedMotion: false, hud });
      let frame = room;
      // Seed 7, 15.55 s. The gaze is already at the player with 0.45 rad left
      // in the body turn. Project the near outline at head depth on either side.
      for (let i = 10; i >= 0; i--) {
        const heading = viewer + sign * (0.45 + i * 3 * dt);
        frame = camera.step(room, closeUpFit({ ...dog, heading, reach }, HOME, hud), dt, i === 10);
      }
      const { at } = onScreen(frame, aspect, dog);
      const edge = at(0.82 * dog.height, Math.hypot(0.068, 0.159) * dog.height / 0.375,
        viewer - sign * Math.atan2(0.068, 0.159));
      expect(edge.x).toBeGreaterThan(0);
      expect(edge.x).toBeLessThan(1);
      expect(edge.y * heightPx).toBeGreaterThan(hud.topPx);
      expect(edge.y * heightPx).toBeLessThan(heightPx - hud.bottomPx);
    }
  });

  // Seed 7, second subject at 11.395 s. The world advances 83.53 ms as the
  // camera gets 11.70 ms, just after its 100 ms step. Keep both clocks as read.
  it.each([true, false])('keeps the walking subject at size through a late draw (reduced motion %s)', (reduced) => {
    const aspect = 1280 / 800;
    const hud = { heightPx: 800, topPx: 8, bottomPx: 108 };
    const reach = headReach(DOG_PACKS.find(p => p.model.heightM === 0.375)!);
    // Camera seconds, interpolated x and z, heading.
    const steps = [
      [0.015700000047683717, 0.3412801928990817, 0.14063539268551958, 3.0053941002149243],
      [0.016299999952316284, 0.34191511731726265, 0.13606210104817984, 3.0036535043937302],
      [0.016800000071525573, 0.3425694733431493, 0.1314066621984686, 3.0019408139822588],
      [0.1, 0.3438849743599731, 0.12220949218447688, 2.9987443992454823],
      [0.011699999928474427, 0.347311112143304, 0.09908374955883464, 2.9919318641293984],
      [0.014600000023841857, 0.3480174648828495, 0.09443496140014068, 2.9907963783471683],
      [0.01660000002384186, 0.34872448155349456, 0.08981444735462041, 2.989752075574014],
    ].map(([dt, x, z, heading]) => ({ dt, dog: { ...subject({ x, z }, 0.375), heading, reach } }));
    const camera = createCloseUpCamera();
    const first = steps[0].dog;
    const room = createCameraDirector().step({ aspect, layout: HOME, subjects: [first], dt: 1 / 60, reducedMotion: reduced, hud });
    const entry = closeUpFit(first, HOME, hud);
    let last = camera.step(room, entry, 1 / 60, true, 'a');
    let speed = Vector3.Zero();
    for (const { dt, dog } of steps.slice(1)) {
      const fit = camera.step(room, closeUpFit(dog, HOME, hud), dt, reduced, 'a');
      const { feet, head } = onScreen(fit, aspect, dog);
      const share = (feet.y - head.y) * 800 / (800 - hud.topPx - hud.bottomPx);
      expect(share).toBeGreaterThanOrEqual(0.55);
      expect(share).toBeLessThanOrEqual(0.65);
      const pace = new Vector3(fit.position.x - last.position.x, fit.position.y - last.position.y,
        fit.position.z - last.position.z).scale(1 / dt);
      expect(pace.subtract(speed).length()).toBeLessThan(0.25);
      expect(Math.abs(fit.fov - last.fov)).toBeLessThan(2 * dt);
      speed = pace;
      last = fit;
    }
  });

  it('keeps the standing height steady while a trot carries on into the room', () => {
    const aspect = 390 / 844;
    const hud = { heightPx: 844, topPx: 8, bottomPx: 108 };
    const dt = 1 / 60;
    for (const pack of DOG_PACKS) {
      const dog = subject({ x: 0, z: 0.4 }, pack.model.heightM);
      const camera = createCloseUpCamera();
      const room = createCameraDirector().step({ aspect, layout: HOME, subjects: [dog], dt, reducedMotion: false, hud });
      camera.step(room, closeUpFit(dog, HOME, hud), dt, true);
      let z = dog.z;
      for (let i = 1; i <= 90; i++) {
        z -= 0.61 * dt * Math.min(i / 10, 1);
        const next = { ...dog, z };
        const frame = camera.step(room, closeUpFit(next, HOME, hud), dt, false);
        const { feet, head } = onScreen(frame, aspect, next);
        const share = (feet.y - head.y) * 844 / (844 - hud.topPx - hud.bottomPx);
        expect(share).toBeGreaterThanOrEqual(0.55);
        expect(share).toBeLessThanOrEqual(0.65);
      }
    }
  });

  it.each(SCREENS)('keeps the subject in view and eases both ways at %i × %i', (width, heightPx) => {
    const aspect = width / heightPx;
    const hud = { heightPx, topPx: 52, bottomPx: 108 };
    const dt = 1 / 60;
    for (const at of PLACES) {
      const dog = subject(at, 0.375);
      const subjects = [dog, subject({ x: -0.85 * dog.x, z: 0.5 }, 0.5)];
      const room = createCameraDirector().step({ aspect, layout: HOME, subjects, dt, reducedMotion: false, hud });
      const close = closeUpFit(dog, HOME, hud);
      const camera = createCloseUpCamera();
      let previous = camera.step(room, null, dt, false);
      let velocity = Vector3.Zero();
      let change = 0;
      let margin = 1;
      for (const goal of [close, null]) {
        for (let i = 0; i < 4 * 60; i++) {
          const fit = camera.step(room, goal, dt, false);
          const speed = new Vector3().copyFromFloats(fit.position.x - previous.position.x,
            fit.position.y - previous.position.y, fit.position.z - previous.position.z).scale(1 / dt);
          change = Math.max(change, speed.subtract(velocity).length());
          const { head, feet } = onScreen(fit, aspect, dog);
          margin = Math.min(margin, head.x, 1 - head.x, head.y, 1 - feet.y, HOME.roomHalfWidth - Math.abs(fit.position.x));
          velocity = speed;
          previous = fit;
        }
        expect(previous).toEqual(goal ?? room);
        expect(camera.busy).toBe(!!goal);
      }
      expect(change).toBeLessThan(0.25);
      expect(margin).toBeGreaterThan(0);
    }
  });

  it('cuts only under reduced motion, including a return partway through entry', () => {
    const dog = subject(HOME.spots.sofa, 0.5);
    const dt = 1 / 60;
    const room = createCameraDirector().step({ aspect: 0.46, layout: HOME, subjects: [dog], dt, reducedMotion: false });
    const close = closeUpFit(dog, HOME);
    const camera = createCloseUpCamera();
    expect(camera.step(room, null, dt, false)).toBe(room);
    expect(camera.step(room, close, dt, false)).not.toEqual(close);
    for (let i = 0; i < 12; i++) camera.step(room, close, dt, false);
    expect(camera.step(room, null, dt, false)).not.toEqual(room);
    expect(camera.busy).toBe(true);
    expect(camera.step(room, close, dt, true)).toEqual(close);
    expect(camera.step(room, null, dt, true)).toBe(room);
    expect(camera.busy).toBe(false);
  });

  // The two bends after the seed 7 tap at 7.1 s. Keep the measured positions
  // here so the camera still exercises them once the stay changes the walk.
  it.each([
    { at: 15.8, height: 0.5, path: [
      [0.05969, -0.71729], [0.05915, -0.71481], [0.05879, -0.71231], [0.05478, -0.71806], [0.05434, -0.71557],
    ] },
    { at: 13.55, height: 0.375, path: [
      [0.46508, -0.45053], [0.46868, -0.45344], [0.47234, -0.45629], [0.47119, -0.45648], [0.4748, -0.45919],
    ] },
  ])('bounds tracking between reduced-motion cuts through the bend at $at s', ({ path, height }) => {
    const camera = createCloseUpCamera();
    const dt = 1 / 60;
    const dogs = path.map(([x, z]) => subject({ x, z }, height));
    const room = createCameraDirector().step({ layout: HOME, aspect: 412 / 1011, subjects: [dogs[0]], dt, reducedMotion: true });
    expect(camera.step(room, null, dt, true)).toBe(room);
    const entry = closeUpFit(dogs[0], HOME);
    let last = camera.step(room, entry, dt, true, 'a');
    expect(last).toBe(entry);
    let speed = Vector3.Zero();
    for (const next of dogs.slice(1)) {
      const frame = camera.step(room, closeUpFit(next, HOME), dt, true, 'a');
      const pace = new Vector3(frame.position.x - last.position.x,
        frame.position.y - last.position.y, frame.position.z - last.position.z).scale(1 / dt);
      expect(pace.subtract(speed).length()).toBeLessThan(0.25);
      speed = pace;
      last = frame;
    }
    const other = closeUpFit(subject(HOME.spots.sofa, height), HOME);
    expect(camera.step(room, other, dt, true, 'b')).toBe(other);
    expect(camera.step(room, null, dt, true)).toBe(room);
    expect(camera.busy).toBe(false);
  });

  it('keeps the lens easing when a quick Back reverses near the new subject', () => {
    const camera = createCloseUpCamera();
    const dt = 1 / 60;
    const hud = { heightPx: 780, topPx: 52, bottomPx: 108 };
    const corner = subject({ x: HOME.floor.maxX, z: HOME.floor.maxZ }, 0.375);
    const rug = subject(HOME.spots.rug, 0.5);
    const room = createCameraDirector().step({
      layout: HOME, aspect: 340 / 780, subjects: [corner, rug], dt, reducedMotion: false, hud,
    });
    const close = closeUpFit(corner, HOME, hud);
    let previous = camera.step(room, closeUpFit(rug, HOME, hud), dt, true);
    for (let i = 0; i < 180; i++) {
      const frame = camera.step(room, i >= 17 && i < 27 ? null : close, dt, false);
      expect(Math.abs(frame.fov - previous.fov)).toBeLessThan(2 * dt);
      expect(Math.abs(frame.pitch - previous.pitch)).toBeLessThan(2 * dt);
      previous = frame;
    }
    expect(previous).toEqual(close);
  });

  it.each([30, 60, 120])('slows gently to a stop on coming close and on moving over, at %i pictures a second', (rate) => {
    const dt = 1 / rate;
    const hud = { heightPx: 844, topPx: 52, bottomPx: 108 };
    const [a, b] = DOG_PACKS.map((pack, i) => {
      const at = subject({ x: i ? 0.5 : -0.3, z: 0.3 }, pack.model.heightM);
      return { ...at, id: pack.id, heading: faceHeading('player', at, HOME.player)!, radius: pack.radius, reach: headReach(pack) };
    });
    const room = createCameraDirector().step({
      layout: HOME, aspect: 390 / 844, subjects: [a, b], dt, reducedMotion: false, hud,
    });
    const camera = createCloseUpCamera();
    for (const dog of [a, b]) {
      let previous: { x: number; y: number } | undefined;
      let speed = 0, fastest = 0;
      for (let i = 0; i < 3 * rate; i++) {
        const close = camera.visit(dog, HOME, hud, [a, b], dt);
        const { head } = onScreen(camera.step(room, close, dt, false, dog.id), 390 / 844, dog);
        // Picture heights a second. Once it slows down, no picture goes faster again by more than a hair.
        const now = previous ? Math.hypot((head.x - previous.x) * 390 / 844, head.y - previous.y) / dt : 0;
        fastest = Math.max(fastest, now);
        if (i > (dog === a ? 0.55 : 0.3) * rate) expect(now - speed).toBeLessThan(0.05);
        speed = now;
        previous = head;
      }
      expect(fastest).toBeGreaterThan(0.5);
      expect(speed).toBeLessThan(0.001);
      expect(camera.step(room, closeUpFit(dog, HOME, hud, undefined, [a, b]), dt, false, dog.id)).toEqual(closeUpFit(dog, HOME, hud, undefined, [a, b]));
    }
  });

  it('hands Back to Follow even while the room camera keeps panning', () => {
    const camera = createCloseUpCamera();
    const dt = 1 / 60;
    const dog = subject(HOME.spots.rug, 0.5);
    const room = createCameraDirector().step({ layout: HOME, aspect: 390 / 844, subjects: [dog], dt, reducedMotion: false });
    const close = closeUpFit(dog, HOME);
    let previous = camera.step(room, close, dt, true);
    let velocity = Vector3.Zero();
    for (let i = 1; i <= 240; i++) {
      const x = 0.3 * Math.sin(i * dt);
      const follow = { ...room, position: { ...room.position, x }, target: { ...room.target, x } };
      const frame = camera.step(follow, null, dt, false);
      const speed = new Vector3(frame.position.x - previous.position.x,
        frame.position.y - previous.position.y, frame.position.z - previous.position.z).scale(1 / dt);
      expect(speed.subtract(velocity).length()).toBeLessThan(0.25);
      if (i >= 180) expect(frame).toBe(follow);
      velocity = speed;
      previous = frame;
    }
    expect(camera.busy).toBe(false);
  });

  it.each([30, 60, 120])('keeps a gentle pace through a first fit, a fold and a change of subject at %i Hz', (hz) => {
    const camera = createCloseUpCamera();
    const director = createCameraDirector();
    const dt = 1 / hz;
    const subjects = [subject(HOME.spots.rug, 0.5), subject(HOME.spots.sunbeam, 0.375)];
    const frame = { layout: HOME, aspect: 390 / 844, dt, reducedMotion: false };
    camera.step(director.step({ ...frame, subjects: [] }), null, 0, false);
    const room = director.step({ ...frame, subjects });
    let previous = camera.step(room, null, dt, false);
    let velocity = Vector3.Zero();
    let change = 0;
    let widest = 0;
    for (let i = 0; i < 10 * hz; i++) {
      const time = i * dt;
      const aspect = time < 1.3 || time > 4 ? frame.aspect : 884 / 1104;
      const follow = director.step({ ...frame, aspect, subjects });
      const dog = time < 0.5 || (time > 0.75 && time < 2) ? subjects[0] : time >= 2 && time < 3.9 ? subjects[1] : null;
      const fit = camera.step(follow, dog ? closeUpFit(dog, HOME) : null, dt, false);
      const speed = new Vector3(fit.position.x - previous.position.x,
        fit.position.y - previous.position.y, fit.position.z - previous.position.z).scale(hz);
      change = Math.max(change, speed.subtract(velocity).length());
      widest = Math.max(widest, Math.abs(fit.position.x));
      velocity = speed;
      previous = fit;
    }
    expect(change).toBeLessThan(0.25);
    expect(widest).toBeLessThan(HOME.roomHalfWidth);
    expect(camera.busy).toBe(false);
  });
});
