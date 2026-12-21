import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../../dogs/registry';
import { cameraUpFrom } from '../../engine/faceLevel';
import { faceHeading } from '../../sim/body';
import { createCameraDirector, type CameraFit, type FramingSubject } from './camera';
import { closeUpFit, createCloseUpCamera } from './closeUp';
import { HOME, perchHeightAt, ROOM_HALF_WIDTH } from './layout';

const SCREENS = [[390, 844], [360, 780], [412, 1011], [884, 1104], [1280, 800]] as const;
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
  const at = (lift: number) => {
    const p = Vector3.TransformCoordinates(new Vector3(dog.x, dog.y + lift, dog.z), transform);
    return { x: (1 + p.x) / 2, y: (1 - p.y) / 2 };
  };
  return { feet: at(0), head: at(dog.height) };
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
        expect(Math.abs(fit.position.x)).toBeLessThan(ROOM_HALF_WIDTH);
        expect(fit.position.z).toBeGreaterThan(Math.max(HOME.wallZ, dog.z));
        const { x, y, z } = dog;
        expect(cameraUpFrom({ x, y: y + 0.85 * dog.height, z }, fit.position)).toBeLessThanOrEqual(Math.PI / 6);
        expect((fit.position.x - x) * (HOME.player.x - x) + (fit.position.z - z) * (HOME.player.z - z)).toBeGreaterThan(0);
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
          margin = Math.min(margin, head.x, 1 - head.x, head.y, 1 - feet.y, ROOM_HALF_WIDTH - Math.abs(fit.position.x));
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
    expect(widest).toBeLessThan(ROOM_HALF_WIDTH);
    expect(camera.busy).toBe(false);
  });
});
