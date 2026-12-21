import { describe, expect, it } from 'vitest';
import { SPOT_IDS } from '../../game/ids';
import { HOME, HOP_LIFT, perchHeightAt } from './layout';

const seat = HOME.perches?.[0];
const distance = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
/** Dog centres are kept at least this far from obstacle centres (the obstacle plus a small dog's radius). */
const SMALL_DOG = 0.1;

describe('the home floor plan', () => {
  it('places every spot inside the room, on the walkable floor', () => {
    for (const id of SPOT_IDS) {
      const spot = HOME.spots[id];
      expect(spot, id).toBeDefined();
      expect(spot.x, id).toBeGreaterThanOrEqual(HOME.floor.minX);
      expect(spot.x, id).toBeLessThanOrEqual(HOME.floor.maxX);
      expect(spot.z, id).toBeGreaterThanOrEqual(HOME.floor.minZ);
      expect(spot.z, id).toBeLessThanOrEqual(HOME.floor.maxZ);
    }
  });

  it('stands the sofa against the left wall, inside the room', () => {
    expect(HOME.sofa.centre.x - HOME.sofa.depth / 2).toBeGreaterThanOrEqual(-HOME.roomHalfWidth - 1e-9);
    expect(HOME.sofa.centre.x - HOME.sofa.depth / 2).toBeLessThan(-HOME.roomHalfWidth + 0.05);
    expect(HOME.sofa.centre.z - HOME.sofa.length / 2).toBeGreaterThan(HOME.wallZ);
  });

  it('keeps the bowls, the basket and the player spot clear of the sofa', () => {
    const front = HOME.sofa.centre.x + HOME.sofa.depth / 2;
    const end = HOME.sofa.centre.z + HOME.sofa.length / 2;
    for (const id of ['food-bowl', 'water-bowl', 'toy-basket'] as const) {
      const spot = HOME.spots[id];
      expect(spot.x > front + 0.1 || spot.z > end + 0.1, id).toBe(true);
    }
    expect(HOME.player.x).toBeGreaterThan(front);
  });
});

describe('the sofa seat', () => {
  it('is a perch that holds the sofa spot, at the seat height, inside the sofa', () => {
    expect(seat).toBeDefined();
    if (!seat) return;
    const spot = HOME.spots[seat.spot];
    expect(seat.spot).toBe('sofa');
    expect(spot.x).toBeGreaterThanOrEqual(seat.minX);
    expect(spot.x).toBeLessThanOrEqual(seat.maxX);
    expect(spot.z).toBeGreaterThanOrEqual(seat.minZ);
    expect(spot.z).toBeLessThanOrEqual(seat.maxZ);
    expect(perchHeightAt(HOME, spot)).toBe(seat.height);
    expect(seat.maxX).toBeLessThan(HOME.sofa.centre.x + HOME.sofa.depth / 2);
    expect(seat.height).toBeLessThan(HOME.sofa.height);
  });

  it('rises from the floor to the seat smoothly, in a hop no higher than the seat plus a little', () => {
    if (!seat) return;
    const z = HOME.spots.sofa.z;
    let last = perchHeightAt(HOME, { x: seat.maxX + seat.ramp + 0.05, z });
    expect(last).toBe(0);
    let highest = 0;
    for (let x = seat.maxX + seat.ramp; x >= seat.maxX - 0.05; x -= 0.002) {
      const y = perchHeightAt(HOME, { x, z });
      expect(Math.abs(y - last)).toBeLessThan(0.02);
      highest = Math.max(highest, y);
      last = y;
    }
    expect(last).toBe(seat.height);
    expect(highest).toBeLessThanOrEqual(seat.height + HOP_LIFT);
  });

  it('is on the floor everywhere a wandering dog can stand', () => {
    for (let x = HOME.floor.minX; x <= HOME.floor.maxX; x += 0.05) {
      for (let z = HOME.floor.minZ; z <= HOME.floor.maxZ; z += 0.05) {
        const p = { x, z };
        const clear = HOME.obstacles.every((o) => distance(p, o) >= o.r + SMALL_DOG);
        if (clear) expect(perchHeightAt(HOME, p), `${x.toFixed(2)}, ${z.toFixed(2)}`).toBe(0);
      }
    }
  });

  it('has an obstacle centred on its spot, so a dog sent there first stands just in front of the seat', () => {
    const spot = HOME.spots.sofa;
    const under = HOME.obstacles.find((o) => distance(o, spot) < 0.05);
    expect(under).toBeDefined();
    if (!under || !seat || spot.facing === undefined) return;
    const reach = under.r + SMALL_DOG + 0.01;
    const stand = { x: spot.x - Math.sin(spot.facing) * reach, z: spot.z - Math.cos(spot.facing) * reach };
    expect(stand.x).toBeGreaterThan(seat.maxX);
  });
});
