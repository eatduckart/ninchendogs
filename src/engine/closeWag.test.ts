import { describe, expect, it } from 'vitest';
import type { DogState } from '../sim/types';
import { createCloseWag } from './closeWag';
import { NEUTRAL_MOOD } from './moodLayer';

type Input = Parameters<ReturnType<typeof createCloseWag>['step']>[0];
const DT = 1 / 60;

/** A dog standing by the player. `hand` strokes at that speed, or is away when null. */
function input(hand: number | null, patch: Partial<Input> = {}, state: Partial<DogState> = {}): Input {
  return {
    state: { posture: 'stand', posturePhase: null, holding: null, lookAt: 'player', petting: hand === null ? null : { region: 'head', since: 1 }, ...state } as DogState,
    pose: { x: 0, z: 0, heading: 0, speed: 0 }, stroke: hand === null ? null : { strokeSpeed: hand, source: 'pointer' },
    simDt: DT, wallDt: DT, reducedMotion: false, near: true, ...patch,
  };
}

/** Plays the seconds and returns each frame's answer. */
function play(wag: ReturnType<typeof createCloseWag>, seconds: number, at: Input) {
  return Array.from({ length: Math.round(seconds / DT) }, () => wag.step(at, NEUTRAL_MOOD));
}
const most = (frames: ReturnType<typeof play>, of: (f: ReturnType<typeof play>[number]) => number) => Math.max(...frames.map(of));
const tail = (f: ReturnType<typeof play>[number]) => f.channels.tailWag;

describe('enjoying a long slow stroke, seen from near', () => {
  it('begins after two seconds, grows softly, and sways the body by two degrees at most', () => {
    const wag = createCloseWag();
    const before = play(wag, 1.95, input(80));
    expect(most(before, tail)).toBe(0);
    const after = play(wag, 6, input(80));
    expect(most(after, tail)).toBeGreaterThan(0.2);
    expect(most(after, (f) => Math.abs(f.sway))).toBeGreaterThan(0.015);
    expect(most(after, (f) => Math.abs(f.sway))).toBeLessThanOrEqual(0.035);
    const steps = after.map((f, i) => Math.abs(tail(f) - (i ? tail(after[i - 1]!) : 0)));
    expect(Math.max(...steps)).toBeLessThan(0.02);
    // It never bounces or moves the head under the hand.
    expect(after.every((f) => f.hop === 0 && f.channels.headPitch === 0 && f.channels.earLift === 0)).toBe(true);
  });

  it('a stroke of twenty seconds is not a loop: no two seconds of it are alike', () => {
    const wag = createCloseWag();
    play(wag, 4, input(80));
    const full = play(wag, 20, input(80)).map(tail);
    const seconds = Array.from({ length: 20 }, (_, i) => full[i * 60]!);
    expect(Math.max(...seconds) - Math.min(...seconds)).toBeGreaterThan(0.1);
    for (let lag = 2; lag <= 10; lag++) {
      const apart = seconds.slice(lag).reduce((sum, v, i) => sum + Math.abs(v - seconds[i]!), 0) / (20 - lag);
      expect(apart, `${lag} s later`).toBeGreaterThan(0.01);
    }
  });

  it('answers once as the hand lifts, with one small hop up and down, and is done within a second', () => {
    const wag = createCloseWag();
    play(wag, 4, input(80));
    const lifted = play(wag, 4, input(null));
    const hops = lifted.map((f) => f.hop), top = hops.indexOf(Math.max(...hops));
    expect(hops[top]).toBeGreaterThan(0.7);
    // Up once and down once.
    expect(hops.every((v, i) => i === 0 || (i <= top ? v >= hops[i - 1]! : v <= hops[i - 1]!))).toBe(true);
    expect(Math.max(...hops.slice(60))).toBe(0);
    expect(lifted.at(-1)).toEqual({ channels: NEUTRAL_MOOD, sway: 0, hop: 0 });
  });

  it('is there for a sitting dog too, who does not bounce', () => {
    const wag = createCloseWag(), sitting = { posture: 'sit', posturePhase: 'hold' } as const;
    expect(most(play(wag, 6, input(80, {}, sitting)), tail)).toBeGreaterThan(0.2);
    const lifted = play(wag, 2, input(null, {}, { ...sitting, petting: null }));
    expect(most(lifted, (f) => f.channels.earLift)).toBeGreaterThan(0.3);
    expect(most(lifted, (f) => f.hop)).toBe(0);
  });

  it.each([
    ['the camera leaves, or moves over to the other dog', input(null, { near: false })],
    ['the dog takes its first step', input(null, { pose: { x: 0, z: 0, heading: 0, speed: 0.3 } })],
    ['it begins to sit', input(null, {}, { posture: 'sit', posturePhase: 'enter' })],
    ['it begins to lie down', input(null, {}, { posture: 'lie', posturePhase: 'enter' })],
    ['it takes up a toy', input(null, {}, { holding: 'ball' })],
    ['a new stroke begins', input(80, {}, { petting: { region: 'back', since: 99 } })],
    ['the game is paused', input(null, { simDt: 0 })],
  ] as const)('eases its answer to the lifted hand out from where it is when %s', (_, next) => {
    for (const after of [0.02, 0.1, 0.2, 0.3, 0.4, 0.5]) {
      const wag = createCloseWag();
      play(wag, 4, input(80));
      const shown = play(wag, after, input(null)).at(-1)!, out = play(wag, 1, next);
      const all = [shown, ...out].map((f) => ({ ...f.channels, hop: f.hop, sway: f.sway * 10 }));
      for (let i = 1; i < all.length; i++) for (const key of Object.keys(all[0]!) as (keyof (typeof all)[0])[]) {
        expect(Math.abs(all[i]![key] - all[i - 1]![key]), `${key}, ${after} s after the lift, frame ${i}`).toBeLessThan(0.1);
      }
      // No second answer, and all quiet again within the second.
      const tops = all.map((f) => f.earLift);
      expect(Math.max(...tops.slice(30))).toBeLessThan(0.3);
      expect(out.at(-1)!.hop).toBe(0);
      expect(out.at(-1)!.channels.earLift).toBe(0);
    }
  });

  it('says nothing to a short or a quick stroke, and one hasty report does not end a slow one', () => {
    const short = createCloseWag();
    expect(most([...play(short, 1.5, input(80)), ...play(short, 2, input(null))], tail)).toBe(0);
    const quick = createCloseWag();
    expect(most([...play(quick, 6, input(500)), ...play(quick, 2, input(null))], tail)).toBe(0);
    const hasty = createCloseWag();
    play(hasty, 1.5, input(80));
    play(hasty, 0.1, input(500));
    expect(most(play(hasty, 2, input(80)), tail)).toBeGreaterThan(0.1);
  });

  it('eases out when the hand turns quick, the dog walks on or the camera leaves, and stays away from a toy in the mouth', () => {
    for (const next of [input(500), input(80, { pose: { x: 0, z: 0, heading: 0, speed: 0.3 } }), input(80, { near: false })]) {
      const wag = createCloseWag();
      const was = tail(play(wag, 5, input(80)).at(-1)!);
      const out = play(wag, 3, next);
      expect(tail(out[0]!)).toBeGreaterThan(0.8 * was);
      expect(tail(out.at(-1)!)).toBe(0);
    }
    const carrying = createCloseWag();
    expect(most(play(carrying, 6, input(80, {}, { holding: 'ball' })), tail)).toBe(0);
  });

  it('keeps the body still with reduced motion, and waits while the game is paused', () => {
    const calm = createCloseWag();
    const frames = [...play(calm, 5, input(80, { reducedMotion: true })), ...play(calm, 1, input(null, { reducedMotion: true }))];
    expect(frames.every((f) => f.sway === 0 && f.hop === 0)).toBe(true);
    const paused = createCloseWag();
    expect(most(play(paused, 5, input(80, { simDt: 0 })), tail)).toBe(0);
  });

  it('leaves the dogs in the room exactly as they are', () => {
    const wag = createCloseWag();
    for (const f of play(wag, 5, input(80, { near: false, stroke: null }))) expect(f.channels).toBe(NEUTRAL_MOOD);
  });
});
