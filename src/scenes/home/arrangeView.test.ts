/**
 * Arranging the room (G15) asks the camera for the whole floor, `askTossView('widen')`, for as long as the
 * tray is open. These hold that view for arranging, whatever a toss asks for: without it, places a piece
 * can go to are out of the picture.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { tossFrame } from '../../engine/tossFrame';
import type { TossViewAsk } from '../../engine/types';
import { ITEM_IDS } from '../../game/ids';
import { offers } from './arrangement';
import { boundsOf } from './grid';
import { createHomeScene } from './homeScene';
import { HOME } from './layout';
import { silentCanvas } from './silentCanvas';

/** The phones and the unfolded screen, with the top bar and the open tray as measured on the built game. */
const SCREENS = [[320, 568, 231], [360, 780, 213], [390, 844, 213], [884, 1104, 213]] as const;
/** Both dogs by the rug, where a call brings them. */
const subjects = [{ x: 0.1, z: 0.5, y: 0, height: 0.5 }, { x: -0.3, z: 0.4, y: 0, height: 0.375 }];

describe('the whole floor while the room is arranged', () => {
  let engine: NullEngine | null = null;
  afterEach(() => {
    engine?.dispose();
    engine = null;
  });

  /** Every corner of every place offered for any piece, in CSS pixels. */
  function corners(width: number, height: number, bottomPx: number, ask: TossViewAsk) {
    silentCanvas();
    engine?.dispose();
    engine = new NullEngine({ renderWidth: width, renderHeight: height, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 4 });
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const home = createHomeScene(scene, HOME, 'low', { 'home.arrange': 'on' });
    home.fit(width / height);
    for (let i = 0; i < 6 * 60; i++) home.frameCamera(subjects, 1 / 60, false, tossFrame({ toys: {} }, ask), { heightPx: height, topPx: 52, bottomPx });
    const view = home.camera.getViewMatrix(true).multiply(home.camera.getProjectionMatrix(true));
    const owned = Object.fromEntries(ITEM_IDS.map((id) => [id, { count: 1 }]));
    const company = { owned, radii: [0.22, 0.2], current: HOME };
    return ITEM_IDS.flatMap((piece) => ([0, 1] as const).flatMap((turns) => offers(HOME, { piece, copy: 1, turns }, company))).flatMap(({ at }) => {
      const b = boundsOf(HOME, at);
      return [[b.minX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.minZ], [b.maxX, b.maxZ]].map(([x, z]) => {
        const p = Vector3.TransformCoordinates(new Vector3(x, 0, z), view);
        return { x: (p.x + 1) / 2 * width, y: (1 - p.y) / 2 * height };
      });
    });
  }

  it.each(SCREENS)('shows every place a piece can go to, clear of the tray, at %i × %i', (width, height, bottomPx) => {
    const seen = corners(width, height, bottomPx, 'widen');
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter(({ x, y }) => x < 0 || x > width || y < 52 || y > height - bottomPx)).toEqual([]);
  });

  it.each(SCREENS)('which the ordinary view would not, at %i × %i', (width, height, bottomPx) => {
    expect(corners(width, height, bottomPx, 'follow').some(({ x }) => x < 0 || x > width)).toBe(true);
  });
});
