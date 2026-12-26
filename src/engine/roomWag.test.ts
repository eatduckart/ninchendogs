import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { TOY_IDS } from '../game/ids';
import { createRoomStrokes } from '../shell/roomStrokes';
import { fakeContext } from '../sim/testing';
import { SIM_DT, SIM_HZ, type DogState, type Intent } from '../sim/types';
import { createWorld, stepWorld } from '../sim/world';
import { moodChannels, seatedTail } from './moodLayer';
import { createRoomWag } from './roomWag';

const roster = DOG_PACKS.map(pack => pack.id);
const home = createWorld(fakeContext(DOG_PACKS), { seed: 80, roster });
const camera = new Vector3(0, 1, 2);
const timing = { wallDt: SIM_DT, simDt: SIM_DT, camera, lookTarget: camera.clone() };

for (const [index, pack] of DOG_PACKS.entries()) {
  it.each(['stand', 'sit'] as const)(`one slow stroke adds only a small wag in %s · pack ${index + 1}`, posture => {
    const wag = createRoomWag();
    const state: DogState = {
      ...home.dogs[pack.id], posture, posturePhase: posture === 'sit' ? 'hold' : null,
      action: posture === 'sit' ? 'sit' : 'idle', speed: 0, lookAt: 'player', holding: null, petting: null,
    };
    const base = moodChannels(pack.moods.content);
    const contact = { ...state, petting: { since: 0, region: 'back' as const } };
    for (let i = 0; i < 90; i++) {
      expect(wag.step({ ...timing, state: contact }, base)).toBe(base);
    }
    const seat = posture === 'sit' ? 1 : 0;
    const gain = seat ? pack.seatedTailGain ?? 1 : 1;
    for (let i = 1; i <= 90; i++) {
      const answer = wag.step({ ...timing, state, roomLiftMs: i === 1 ? 1500 : null }, base);
      const extra = i <= 37 ? 0.25 * Math.sin(Math.PI * (i / 60) / 0.625) ** 2 : 0;
      expect(answer.tailWag).toBeCloseTo(base.tailWag + extra, 10);
      expect(answer).toEqual({ ...base, tailWag: answer.tailWag });
      const shown = seatedTail(answer, seat, pack.seatedTailGain);
      expect(shown.tailWag).toBeCloseTo((base.tailWag + extra) * gain, 10);
      if (!extra) expect(answer).toBe(base);
    }
  });
}

const standing: DogState = {
  ...home.dogs[roster[0]], posture: 'stand', action: 'idle', posturePhase: null, speed: 0,
  lookAt: 'player', holding: null, petting: null,
};
const calm = moodChannels({ tailWag: 0.3, lidClose: 0.2, earLift: 0.1 });

function study(dog = standing) {
  const wag = createRoomWag();
  const input = createRoomStrokes();
  const pet = { kind: 'pet', dog: dog.id, region: 'back' } as const;
  let framesHeld = 0;
  let touching = false;
  const now = () => framesHeld * 1000 / SIM_HZ;
  return {
    hold(frames: number, speed = 80, since = 0, simDt = SIM_DT) {
      const state = { ...dog, petting: { region: 'back' as const, since } };
      input.pet({ ...pet, phase: touching ? 'move' : 'start', strokeSpeed: speed }, now());
      touching = true;
      if (simDt > 0) framesHeld += frames;
      for (let i = 0; i < frames; i++) {
        expect(wag.step({ ...timing, state, simDt }, calm)).toBe(calm);
      }
    },
    release(state = dog, base = calm, simDt = SIM_DT, lookTarget: Vector3 | null = timing.lookTarget) {
      if (touching) input.pet({ ...pet, phase: 'end', strokeSpeed: 0 }, now(), 'lift');
      touching = false;
      return wag.step({ ...timing, state, simDt, lookTarget, roomLiftMs: input.takeLifts()?.get(dog.id) }, base);
    },
  };
}

it('keeps the slow time together only within one active stroke', () => {
  for (const touch of [
    [[71]], // Just short of 1.2 seconds.
    [[90, 121]], // Just over the slow speed.
    [[42], [1, 121], [42]], // A quick movement between slower ones.
    [[42], [42, 80, 0.7]], // Two starts in adjacent draws.
    [[42], [45, 80, 0, 0]], // A pause adds no time.
    [[90, -1]], [[90, NaN]],
  ]) {
    const s = study();
    for (const [frames, speed, since, dt] of touch) s.hold(frames, speed, since, dt);
    for (let i = 0; i < 45; i++) expect(s.release()).toBe(calm);
  }
});

it('counts player time at different simulation rates and caps even a lively tail', () => {
  const lively = moodChannels({ tailWag: 0.92 });
  for (const rate of [0.5, 1, 2, 8]) {
    const s = study();
    s.hold(72, 120, 0, SIM_DT * rate);
    const values = Array.from({ length: 60 }, () => s.release(standing, lively, SIM_DT * rate).tailWag);
    expect(Math.max(...values)).toBe(1);
    expect(values.at(-1)).toBe(lively.tailWag);
  }
});

it('keeps rest, a carried toy and a lift during pause quiet, even on the next step', () => {
  for (const pose of [
    { posture: 'lie' }, { posture: 'nap' }, { posture: 'belly_up' }, { holding: TOY_IDS[0] },
    { paused: true },
  ] as const) {
    const s = study();
    s.hold(90);
    const first = 'paused' in pose ? s.release(standing, calm, 0) : s.release({ ...standing, ...pose });
    expect(first).toBe(calm);
    expect(s.release()).toBe(calm);
  }
});

// Recorded visit on 2026-12-26. Recheck the turn timing on an approved sim change.
it('keeps the seed 80 room turn free of a new wag after the Pet key lifts', () => {
  const ctx = fakeContext(DOG_PACKS, { features: { 'home.closeUp': 'room' } });
  const dog = roster[1];
  const down = 63.75 * SIM_HZ, lift = 65.25 * SIM_HZ;
  let world = createWorld(ctx, { seed: 80, roster });
  const wag = createRoomWag();
  let contact = 0;
  while (world.tick < lift + 90) {
    const inputs: Intent[] = world.tick === 0 ? roster.map(dog => ({ kind: 'call', dog })) : [];
    if (world.tick === down || world.tick === lift) {
      inputs.push({ kind: 'pet', dog, phase: world.tick === down ? 'start' : 'end', region: 'back', strokeSpeed: 120 });
    }
    world = stepWorld(world, inputs, ctx);
    if (world.tick <= down) continue;
    const state = world.dogs[dog];
    if (state.petting) contact++;
    if (world.tick === lift) expect(state.lookAt).toBe('player');
    if (world.tick === lift + 1) expect(state.lookAt).toMatchObject({ x: expect.any(Number), z: expect.any(Number) });
    const base = moodChannels(DOG_PACKS[1].moods[state.mood]);
    const roomLiftMs = world.tick === lift + 1 ? 1500 : null;
    const lookTarget = state.lookAt === 'player' ? camera : null;
    expect(wag.step({ ...timing, state, roomLiftMs, lookTarget }, base)).toBe(base);
  }
  expect(contact).toBe(90);
});

it('leaves a new point, a toy, a neutral gaze and a one-shot look as they are', () => {
  for (const pose of [
    { lookAt: { x: -1, z: 0 } }, { lookAt: { toy: TOY_IDS[0] } },
    { lookAt: null }, { lookAt: null, action: 'look_around' },
  ] as const) {
    const s = study();
    s.hold(90);
    expect(s.release({ ...standing, ...pose })).toBe(calm);
    expect(s.release()).toBe(calm);
  }
});

it('requires the gaze to reach the player even when the simulation asks for the player', () => {
  for (const target of [null, new Vector3(2, 0, 1)]) {
    const s = study();
    s.hold(90);
    expect(s.release(standing, calm, SIM_DT, target)).toBe(calm);
    expect(s.release()).toBe(calm);
  }
});

it('eases out from either side of the peak when attention moves, with no second peak', () => {
  const turning = { ...standing, lookAt: { x: 1, z: -1 } };
  for (const turn of [3, 12, 18, 19, 25, 36]) {
    const s = study();
    s.hold(90);
    let previous = calm.tailWag;
    for (let i = 1; i <= 45; i++) {
      const now = s.release(i === turn ? turning : standing).tailWag;
      // The steepest part of this same 0.625 s, quarter-strength pulse.
      expect(Math.abs(now - previous)).toBeLessThanOrEqual(0.25 * Math.PI / 0.625 * SIM_DT);
      if (i >= turn) expect(now).toBeLessThanOrEqual(previous);
      previous = now;
    }
    expect(previous).toBe(calm.tailWag);
  }
});

it.each([18, 9, 19, 27])('eases an existing response into a new stroke after %i draws', gap => {
  const limit = 0.25 * Math.PI / 0.625 * SIM_DT;
  for (const pack of DOG_PACKS) {
    for (const seat of [0, 1]) {
      const free: DogState = {
        ...standing, id: pack.id, posture: seat ? 'sit' : 'stand', action: seat ? 'sit' : 'idle',
        posturePhase: seat ? 'hold' : null,
      };
      for (const length of [4, 71, 72]) {
        const wag = createRoomWag();
        const step = (state: DogState, roomLiftMs: number | null = null) =>
          wag.step({ ...timing, state, roomLiftMs }, calm);
        const first = { ...free, petting: { since: 0, region: 'back' as const } };
        for (let i = 0; i < 90; i++) step(first);
        let previous = step(free, 1500);
        for (let i = 1; i < gap; i++) previous = step(free);
        expect(previous.tailWag).toBeGreaterThan(calm.tailWag);

        const next = { ...free, petting: { since: (90 + gap) * SIM_DT, region: 'back' as const } };
        const shown = (value: typeof calm) => seatedTail(value, seat, pack.seatedTailGain).tailWag;
        for (let i = 0; i < length; i++) {
          const now = step(next);
          expect(previous.tailWag - now.tailWag).toBeLessThanOrEqual(limit);
          expect(shown(previous) - shown(now)).toBeLessThanOrEqual(limit);
          expect(now.tailWag).toBeLessThanOrEqual(previous.tailWag);
          expect(shown(now)).toBeLessThanOrEqual(shown(previous));
          previous = now;
        }
        // A short touch leaves only the falling side, even if the hand was down longer.
        let last = previous.tailWag;
        for (let i = 0; i < 38; i++) {
          const now = step(free, i === 0 ? 1500 : null);
          if (length < 72) expect(now.tailWag).toBeLessThanOrEqual(last);
          else if (i === 0) expect(now.tailWag).toBeGreaterThan(calm.tailWag);
          last = now.tailWag;
        }
        expect(last).toBe(calm.tailWag);
      }
    }
  }
});

it.each([1, 0.98, 0.6])('eases from the amount actually added to a tail at %s when the gaze moves', strength => {
  for (const pack of DOG_PACKS) {
    const state = { ...standing, id: pack.id, posture: 'sit' as const, action: 'sit' as const, posturePhase: 'hold' as const };
    const s = study(state);
    s.hold(90);
    const turn = 12;
    let previous = 0, beforeGain = 0, afterGain = 0;
    for (let i = 1; i <= 38; i++) {
      // As the ordinary tail settles there is more headroom, even during the turn.
      const ordinary = strength - Math.max(0, i - turn + 1) * 0.01;
      const base = moodChannels({ tailWag: ordinary });
      const result = s.release(i === turn ? { ...state, lookAt: null } : state, base);
      const added = result.tailWag - ordinary;
      const shown = seatedTail(result, 1, pack.seatedTailGain).tailWag;
      const shownBase = seatedTail(base, 1, pack.seatedTailGain).tailWag;
      if (i >= turn) {
        expect(added).toBeLessThanOrEqual(beforeGain + 1e-12);
        expect(shown - shownBase).toBeLessThanOrEqual(afterGain + 1e-12);
        expect(Math.abs(result.tailWag - previous)).toBeLessThanOrEqual(0.01 + 0.25 * Math.PI / 0.625 * SIM_DT);
      }
      previous = result.tailWag;
      beforeGain = added;
      afterGain = shown - shownBase;
    }
    expect(beforeGain).toBe(0);
    expect(afterGain).toBe(0);
  }
});
