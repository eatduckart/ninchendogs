import { describe, expect, it } from 'vitest';
import { restPlace } from '../../sim/routines';
import { propVolumes } from '../../sim/tossPath';
import { fitNearFraming, panLimit, wallReach } from './camera';
import { HOME } from './layout';

describe('the floor plan shared by the room and the simulation', () => {
  // Measured before moving the dimensions into the layout on 2026-12-21.
  it.each([
    [390, 844, 1.0557099988423202, 3.150400310747145],
    [340, 810, 1.0557099988423202, 3.150400310747145],
    [360, 780, 1.0557099988423202, 3.150400310747145],
    [884, 1104, 1.0557099988423202, 3.150400310747145],
    [1280, 800, 0.6826740991946375, 2.3728872528006324],
  ])('keeps the approved near camera at %i by %i', (width, height, y, z) => {
    const fit = fitNearFraming(width / height, HOME);
    expect(fit.position.x).toBe(0);
    expect(fit.position.y).toBeCloseTo(y, 12);
    expect(fit.position.z).toBeCloseTo(z, 12);
    expect(fit.pitch).toBeCloseTo(0.17453292519943295, 12);
    expect(fit.fov).toBeCloseTo(0.8726646259971648, 12);
  });

  it('takes the arch and the room on either side from the given layout', () => {
    const aspect = 390 / 844;
    const near = fitNearFraming(aspect, HOME);
    const other = { ...HOME, roomHalfWidth: 2.3, window: { halfWidth: 1.2, spring: 1.3, sill: 0.4 } };
    expect(fitNearFraming(aspect, other)).not.toEqual(near);
    expect(wallReach(near, aspect, other)).toBe(2.3);
    expect(panLimit(near, aspect, other) - panLimit(near, aspect, HOME)).toBeCloseTo(0.6, 12);
  });

  it('checks each layout’s sofa separately when judging a toss', () => {
    const sofa = { centre: { x: -1.2, z: -0.4 }, length: 1.5, depth: 0.8, height: 0.7 };
    const other = { ...HOME, sofa };
    const box = propVolumes(other).find((p) => p.kind === 'box');
    expect(box).toEqual({
      kind: 'box', minX: sofa.centre.x - 0.4, maxX: sofa.centre.x + 0.4,
      minZ: sofa.centre.z - 0.75, maxZ: sofa.centre.z + 0.75, height: sofa.height,
    });
    expect(propVolumes(HOME)).not.toContainEqual(box);
  });

  it('uses the beds and reach of the current floor plan for a place to rest', () => {
    const at = { x: 0, z: 0.25 };
    const other = { ...HOME, bedReach: 0.24, spots: { ...HOME.spots, 'bed-2': at } };
    const beside = { x: 0, z: 0.56 };
    expect(HOME.bedUnder(beside, 0.1)).toBeNull();
    expect(other.bedUnder(beside, 0.1)).toBe(at);
    expect(other.bedUnder({ x: 0, z: 0.61 }, 0.1)).toBeNull();
    expect(restPlace(beside, 'lie', 0.1, other)?.z).toBeCloseTo(0.25 + 0.24 + 0.1 + 0.05, 12);
  });
});
