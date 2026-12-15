import { describe, expect, it } from 'vitest';
import { fitHomeCamera, HOME_FIT, pitchForAspect, projectToScreen } from './camera';
import { HOME } from './layout';

/** Portrait phone, Fold cover screen, unfolded Fold, tablet portrait, desktop. */
const ASPECTS = [390 / 844, 0.42, 0.89, 0.75, 1440 / 900, 16 / 9];
const frontCorners = [
  { x: HOME.floor.minX, y: 0, z: HOME.floor.maxZ },
  { x: HOME.floor.maxX, y: 0, z: HOME.floor.maxZ },
];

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
  });
});
