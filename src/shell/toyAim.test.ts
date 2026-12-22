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

  it('keeps the tested strip of floor and ignores a lift beyond the canvas', () => {
    const rect = { left: 0, top: 0, width: 390, height: 844 };
    const camera = { aspect: 390 / 844, zoom: 1, pan: 0, goal: null };
    expect(floorAim(HOME, camera, rect, 195, 3)?.z).toBe(-0.9);
    expect(floorAim(HOME, camera, rect, 195, 840)?.z).toBe(0.1);
    expect(floorAim(HOME, camera, rect, 391, 360)).toBeNull();
    expect(floorAim(HOME, camera, { ...rect, width: 0 }, 0, 380)).toBeNull();
    expect(floorAim(HOME, camera, rect, NaN, 100)).toBeNull();
  });

  it('fits and bounds the point in the same room as the toss', () => {
    const rect = { left: 0, top: 0, width: 1280, height: 800 };
    const camera = { aspect: 1.6, zoom: 1, pan: 0, goal: null };
    const layout = { ...HOME, floor: { ...HOME.floor, minX: -1.8, maxX: 1.8 } };
    expect(floorAim(layout, camera, rect, 0, 420)?.x).toBe(layout.floor.minX);
    expect(floorAim(layout, camera, rect, 1280, 420)?.x).toBe(layout.floor.maxX);
  });
});
