/**
 * What the home camera is told about a toss each frame (gate G2 'home.tossView'): held while a toy
 * the player tossed waits to go or is in the air (it was judged in this view, sim/tossPath), and
 * otherwise what the shell asked (TossViewAsk). Pure, so the game view and the tests share it.
 */
import type { Vec2, World } from '../sim/types';
import type { TossViewAsk } from './types';

export interface TossFrame {
  /** A toy the player tossed waits to go or is in the air: the camera holds the view it was judged in. */
  readonly hold: boolean;
  /** Ease out to the whole floor (the player chooses a toy, or a toss waits for that view). */
  readonly widen: boolean;
  /** Come to rest where it is (a toss waits for the camera to stand still). */
  readonly still: boolean;
  /** Where the tossed toys in the air come down (absent with none): kept in view should a hold give way to a dog. */
  readonly landing?: readonly Vec2[];
}

/** Whether a toy the player tossed waits to go or is in the air (its flight is followed while it is in sight). */
export function tossHolds(world: Pick<World, 'toys'>): boolean {
  return Object.values(world.toys).some((toy) => !!toy && (!!toy.asked || (!!toy.sight && (!!toy.inFlight || !!toy.then))));
}

/** The camera's toss flags for a frame of `world`, with the shell's ask. */
export function tossFrame(world: Pick<World, 'toys'>, ask: TossViewAsk): TossFrame {
  const landing = Object.values(world.toys).flatMap((toy) => {
    const last = toy?.sight ? toy.then ?? toy.inFlight : null;
    return last ? [last.to] : [];
  });
  return { hold: tossHolds(world), widen: ask === 'widen', still: ask === 'still', ...(landing.length > 0 ? { landing } : {}) };
}
