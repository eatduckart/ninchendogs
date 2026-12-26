import { describe, expect, it } from 'vitest';
import { projectToScreen } from '../scenes/home/camera';
import { HOME } from '../scenes/home/layout';
import { tossView } from '../sim/tossPath';
import { floorAim } from './toyAim';

describe('the place the finger points to on the floor', () => {
  it.each([[340, 780], [360, 780], [390, 844], [412, 1011], [884, 1104], [1280, 800]])(
    'reads the drawn floor through pan, lift and widening at %i × %i', (width, height) => {
      const rect = { left: 13, top: 23, width, height };
      const aspect = width / height;
      for (const zoom of [0, 0.4, 1]) {
        const camera = { aspect, zoom, pan: 0.12, lift: 0.08, goal: { zoom: 1, pan: 0 } };
        const { fit } = tossView(HOME, [], camera);
        for (const x of [-0.25, 0, 0.25]) for (const z of [-0.85, -0.4, 0.05]) {
          const p = projectToScreen(fit, aspect, { x, y: 0, z });
          const aim = floorAim(HOME, camera, rect, rect.left + p.x * width, rect.top + p.y * height);
          expect(aim?.x).toBeCloseTo(x, 7);
          expect(aim?.z).toBeCloseTo(z, 7);
        }
      }
    },
  );

  it.each([[340, 780], [360, 780], [390, 844], [412, 1011], [884, 1104], [1280, 800]])(
    'keeps the on-screen direction and the extra distance as the view widens at %i × %i', (width, height) => {
      const rect = { left: 13, top: 23, width, height };
      const aspect = width / height;
      for (const zoom of [0, 0.4, 1]) {
        const camera = { aspect, zoom, pan: 0.12, lift: 0.08, goal: { zoom: 1, pan: 0 } };
        const { fit } = tossView(HOME, [], { ...camera, goal: null });
        const p = projectToScreen(fit, aspect, { x: -0.16, y: 0, z: -0.37 });
        const x = rect.left + p.x * width, y = rect.top + p.y * height;
        const base = floorAim(HOME, camera, rect, x, y)!;
        for (const [dx, dy] of [[40, 0], [-56, -13], [0, 100], [63, -23]]) {
          const aim = floorAim(HOME, camera, rect, x, y, { dx, dy, metres: 0.26 })!;
          const q = projectToScreen(fit, aspect, { x: aim.x, y: 0, z: aim.z });
          const vx = (q.x - p.x) * width, vy = (q.y - p.y) * height;
          expect(vx * dy - vy * dx).toBeCloseTo(0, 6);
          expect(vx * dx + vy * dy).toBeGreaterThan(0);
          expect(Math.hypot(aim.x - base.x, aim.z - base.z)).toBeCloseTo(0.26, 7);
        }
      }
    },
  );

  it('stops along the same line at the edge of the floor strip', () => {
    const rect = { left: 0, top: 0, width: 1280, height: 800 };
    const camera = { aspect: 1.6, zoom: 1, pan: 0, goal: null };
    const { fit } = tossView(HOME, [], camera);
    const p = projectToScreen(fit, camera.aspect, { x: 0.12, y: 0, z: -0.82 });
    const flick = { dx: -47, dy: -35, metres: 0.6 };
    const aim = floorAim(HOME, camera, rect, p.x * rect.width, p.y * rect.height, flick)!;
    expect(aim.z).toBeCloseTo(-0.9, 8);
    expect(aim.x).toBeLessThan(0.12);
    const q = projectToScreen(fit, camera.aspect, { x: aim.x, y: 0, z: aim.z });
    expect((q.x - p.x) * rect.width * flick.dy).toBeCloseTo((q.y - p.y) * rect.height * flick.dx, 6);
    expect(floorAim(HOME, camera, rect, 640, 0, flick)).toEqual(floorAim(HOME, camera, rect, 640, 0));
    expect(floorAim(HOME, camera, rect, -1, 460, flick)).toBeNull();
  });

  it('ends a diagonal flick at a side wall without turning or stepping beyond it', () => {
    const rect = { left: 0, top: 0, width: 1280, height: 800 };
    const camera = { aspect: 1.6, zoom: 1, pan: 0, goal: null };
    const layout = { ...HOME, floor: { ...HOME.floor, minX: -1.8, maxX: 1.8 } };
    const { fit } = tossView(layout, [], camera);
    for (const side of [-1, 1]) {
      const p = projectToScreen(fit, camera.aspect, { x: side * 1.74, y: 0, z: -0.47 });
      const aim = floorAim(layout, camera, rect, p.x * rect.width, p.y * rect.height, { dx: side * 56, dy: 9, metres: 0.6 })!;
      expect(aim.x).toBeCloseTo(side * 1.8, 7);
      expect(aim.z).toBeGreaterThan(-0.47);
      const q = projectToScreen(fit, camera.aspect, { ...aim, y: 0 });
      expect((q.x - p.x) * rect.width * 9).toBeCloseTo((q.y - p.y) * rect.height * side * 56, 6);
    }
  });

  it('keeps the tested strip of floor and ignores a lift beyond the canvas', () => {
    const rect = { left: 0, top: 0, width: 390, height: 844 };
    const camera = { aspect: 390 / 844, zoom: 1, pan: 0, goal: null };
    expect(floorAim(HOME, camera, rect, 195, 3)?.z).toBe(-0.9);
    expect(floorAim(HOME, camera, rect, 195, 840)?.z).toBe(0.1);
    expect(floorAim(HOME, camera, rect, 391, 360)).toBeNull();
    expect(floorAim(HOME, camera, { ...rect, width: 0 }, 0, 380)).toBeNull();
    expect(floorAim(HOME, camera, rect, NaN, 100)).toBeNull();
  });

  it('starts a flick toward the room from the nearest edge when lifting beyond the floor', () => {
    const rect = { left: 0, top: 0, width: 390, height: 844 };
    const camera = { aspect: 390 / 844, zoom: 1, pan: 0, goal: null };
    expect(floorAim(HOME, camera, rect, 195, 3, { dx: 0, dy: 60, metres: 0.6 })?.z).toBeCloseTo(-0.3, 8);
    expect(floorAim(HOME, camera, rect, 195, 840, { dx: 0, dy: -60, metres: 0.6 })?.z).toBeCloseTo(-0.5, 8);
  });

  it('fits and bounds the point in the same room as the toss', () => {
    const rect = { left: 0, top: 0, width: 1280, height: 800 };
    const camera = { aspect: 1.6, zoom: 1, pan: 0, goal: null };
    const layout = { ...HOME, floor: { ...HOME.floor, minX: -1.8, maxX: 1.8 } };
    expect(floorAim(layout, camera, rect, 0, 420)?.x).toBe(layout.floor.minX);
    expect(floorAim(layout, camera, rect, 1280, 420)?.x).toBe(layout.floor.maxX);
  });
});
