import { describe, expect, it } from 'vitest';
import type { ToyFlight, ToyState, World } from '../sim/types';
import { tossFrame, tossHolds } from './tossFrame';

const flight = { from: { x: 0, z: 1 }, to: { x: 0, z: 0 }, height: 0.3, arc: 0.4, startedAt: 0, duration: 1 } as unknown as ToyFlight;
const toy = (state: Partial<ToyState>): ToyState => ({ pos: { x: 0, z: 0 }, heldBy: null, inFlight: null, ...state } as ToyState);
const world = (...toys: ToyState[]): Pick<World, 'toys'> => ({ toys: Object.fromEntries(toys.map((t, i) => [`toy-${i}`, t])) as World['toys'] });
const sight = { eye: { x: 0, y: 1, z: 2 }, until: 3 };
const asked = { to: { x: 0, z: 0 }, camera: null, tryAt: 1, until: null };

describe('what the home camera is told about a toss each frame', () => {
  it('holds while a toy the player tossed waits to go, is in the air, or is about to hop on', () => {
    expect(tossHolds(world(toy({ asked })))).toBe(true);
    expect(tossHolds(world(toy({ sight, inFlight: flight })))).toBe(true);
    expect(tossHolds(world(toy({ sight, then: flight })))).toBe(true);
  });

  it('does not hold for toys at rest, toys the dogs nudge along, or a toss already down', () => {
    expect(tossHolds(world())).toBe(false);
    expect(tossHolds(world(toy({}), toy({ heldBy: 'dog-a' })))).toBe(false);
    expect(tossHolds(world(toy({ inFlight: flight })))).toBe(false);
    expect(tossHolds(world(toy({ sight })))).toBe(false);
  });

  it('passes on what the shell asked, with the hold first', () => {
    expect(tossFrame(world(), 'follow')).toEqual({ hold: false, widen: false, still: false });
    expect(tossFrame(world(), 'widen')).toEqual({ hold: false, widen: true, still: false });
    expect(tossFrame(world(), 'still')).toEqual({ hold: false, widen: false, still: true });
    expect(tossFrame(world(toy({ asked })), 'widen')).toEqual({ hold: true, widen: true, still: false });
  });

  it('says where each tossed toy in the air comes down, the toss after a roll back included', () => {
    const to = { x: 0.4, z: -0.6 };
    expect(tossFrame(world(toy({ sight, inFlight: { ...flight, to } })), 'follow').landing).toEqual([to]);
    expect(tossFrame(world(toy({ sight, inFlight: flight, then: { ...flight, to } })), 'follow').landing).toEqual([to]);
    // A toy a dog noses aside holds nothing, and one still waiting for a way has nowhere yet.
    expect(tossFrame(world(toy({ inFlight: flight })), 'follow').landing).toBeUndefined();
    expect(tossFrame(world(toy({ asked })), 'follow').landing).toBeUndefined();
  });
});
