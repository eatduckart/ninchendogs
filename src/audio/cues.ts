/**
 * Every sound cue in the game, synthesised in code: never a recording, never speech. Each cue
 * is one short, quiet, dry buffer (no echo, no reverb) that starts and ends at silence.
 *
 * bark, snuffle and squeak are the approved synthetic cues of the earlier game, ported sample
 * for sample; cues.test.ts pins their hashes, so changing them needs the owner's approval.
 * huff, bowl, water and pat are new: soft and brief, with no sustained tone, steady tick or low
 * thump of the kinds the audio checklist rules out (the portrayal guide in docs/, section 8.5).
 */
import type { ContentTag } from '../dogs/types';
import type { SoundCue } from '../sim/types';

export type CueBus = 'effects' | 'dogSounds';

export interface CueSynth {
  readonly seconds: number;
  /** The same cue never starts again sooner than this: one sound per event, dog cues stay occasional. */
  readonly minGapMs: number;
  /** Honest description for the review checklist; the test rejects banned tags. */
  readonly tags: readonly ContentTag[];
  /**
   * The bus it plays on, so each Sound setting quiets only its own kind: 'dogSounds' for a dog's
   * own voice and breath, 'effects' for the home around them (bowls, water, toys, a pat).
   */
  readonly bus: CueBus;
  /**
   * A pack may give it as a dog's own sound (a `SoundCueId`). Heard from a dog, such a cue plays
   * on the dogs' bus whatever its usual bus is, so the Dog sounds switch always quiets it.
   */
  readonly voiced: boolean;
  readonly render: (out: Float32Array, sampleRate: number, seconds: number) => void;
}

export const CUE_SYNTHS: Readonly<Record<SoundCue, CueSynth>> = {
  bark: { seconds: 0.32, minGapMs: 3000, tags: ['vocal', 'social'], bus: 'dogSounds', voiced: true, render: renderBark },
  snuffle: { seconds: 0.28, minGapMs: 1000, tags: ['calm'], bus: 'dogSounds', voiced: true, render: renderSnuffle },
  // The thrown toy's squeak plays with the effects; a pack that gives it as a dog's sound plays it with the dogs.
  squeak: { seconds: 0.21, minGapMs: 350, tags: ['play'], bus: 'effects', voiced: true, render: renderSqueak },
  huff: { seconds: 0.26, minGapMs: 1500, tags: ['calm'], bus: 'dogSounds', voiced: true, render: renderHuff },
  bowl: { seconds: 0.45, minGapMs: 600, tags: ['food'], bus: 'effects', voiced: false, render: renderBowl },
  water: { seconds: 0.62, minGapMs: 900, tags: ['food'], bus: 'effects', voiced: false, render: renderWater },
  // A pat is the player's hand, so it stays with the effects even though it is heard from a dog.
  pat: { seconds: 0.16, minGapMs: 450, tags: ['social', 'calm'], bus: 'effects', voiced: false, render: renderPat },
};

/** The bus a cue plays on: a dog's own sound (`fromDog`, a cue a pack may voice) goes with the dogs. */
export function cueBus(cue: SoundCue, fromDog: boolean): CueBus {
  const synth = CUE_SYNTHS[cue];
  return fromDog && synth.voiced ? 'dogSounds' : synth.bus;
}

export function synthesizeCue(cue: SoundCue, sampleRate: number): Float32Array<ArrayBuffer> {
  const synth = CUE_SYNTHS[cue];
  const out = new Float32Array(Math.ceil(sampleRate * synth.seconds));
  synth.render(out, sampleRate, synth.seconds);
  return out;
}

// --- Approved cues: keep every expression and its order, or the samples change. ---

/** Seed of the approved noise stream; part of what makes the approved cues sample-identical. */
const APPROVED_SEED = 0x4c6f6b69;

const bell = (u: number): number => Math.sin(Math.PI * u) ** 2;

function renderBark(out: Float32Array, sampleRate: number, seconds: number): void {
  const noise = noiseStream(APPROVED_SEED);
  let filtered = 0, phase = 0;
  for (let i = 0; i < out.length; i++) {
    const u = i / sampleRate / seconds;
    filtered += 0.12 * (noise() - filtered);
    phase += 2 * Math.PI * (260 - 85 * u) / sampleRate;
    const grain = Math.sin(phase) + 0.3 * Math.sin(phase * 2.04) + 0.15 * Math.sin(phase * 3.1);
    out[i] = 0.19 * bell(u) * (grain * 0.65 + filtered * 0.8) * Math.exp(-u * 2.2);
  }
}

function renderSnuffle(out: Float32Array, sampleRate: number, seconds: number): void {
  const noise = noiseStream(APPROVED_SEED);
  let filtered = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate, u = t / seconds;
    filtered += 0.12 * (noise() - filtered);
    out[i] = 0.14 * bell(u) * filtered * (1 + 0.3 * Math.sin(t * 90));
  }
}

function renderSqueak(out: Float32Array, sampleRate: number, seconds: number): void {
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const u = i / sampleRate / seconds;
    phase += 2 * Math.PI * (980 + 260 * Math.sin(Math.PI * u)) / sampleRate;
    out[i] = 0.045 * bell(u) * (Math.sin(phase) + 0.16 * Math.sin(2 * phase));
  }
}

// --- New cues. Fixed seeds keep each cue the same on every play and every device. ---

// Levels put the new cues beside the approved ones (RMS near snuffle and bark); pat is softest.
const HUFF_LEVEL = 0.6;
const BOWL_LEVEL = 0.12;
const WATER_LEVEL = 0.17;
const PAT_LEVEL = 0.09;

/** One soft breath out through the nose, a little darker as it ends. No hiss, no rasp. */
function renderHuff(out: Float32Array, sampleRate: number): void {
  const noise = noiseStream(0x1b873593);
  const shape = smoother(3), floor = smoother(1);
  const low = coefficient(260, sampleRate);
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    const breath = shape(noise(), coefficient(1500 - 700 * u, sampleRate));
    out[i] = HUFF_LEVEL * (1 - Math.exp(-u * 22)) * Math.exp(-u * 4.5) * (breath - floor(breath, low));
  }
  softenEdges(out, sampleRate);
}

/** A small pour of kibble: dry little clicks, quick at first, then thinning out. */
function renderBowl(out: Float32Array, sampleRate: number, seconds: number): void {
  const pick = unitStream(0xcc9e2d51);
  const pieces: { at: number; hz: number; level: number }[] = [];
  let at = 0.01;
  while (at < seconds - 0.06) {
    pieces.push({ at, hz: 2100 + 1500 * pick(), level: (0.55 + 0.45 * pick()) * (1 - 0.6 * at / seconds) });
    at += 0.008 + 0.03 * pick() * (0.35 + at / seconds);
  }
  const grit = noiseStream(0x27d4eb2f);
  const smooth = coefficient(2500, sampleRate);
  let low = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate;
    const n = grit();
    low += smooth * (n - low);
    let sum = 0;
    for (const piece of pieces) {
      const dt = t - piece.at;
      if (dt < 0 || dt > 0.05) continue;
      const ring = Math.sin(2 * Math.PI * piece.hz * dt) + 0.55 * Math.sin(2 * Math.PI * 1.53 * piece.hz * dt);
      sum += piece.level * (0.6 * ring * Math.exp(-dt / 0.009) + 0.9 * (n - low) * Math.exp(-dt / 0.0018));
    }
    out[i] = BOWL_LEVEL * sum;
  }
  softenEdges(out, sampleRate);
}

/** Water poured into a bowl: a soft trickle with a few rising bubbles. */
function renderWater(out: Float32Array, sampleRate: number, seconds: number): void {
  const noise = noiseStream(0x85ebca6b);
  const pick = unitStream(0x165667b1);
  const bubbles = Array.from({ length: 9 }, () => ({
    at: 0.05 + (seconds - 0.25) * pick(),
    hz: 520 + 700 * pick(),
    level: 0.6 + 0.4 * pick(),
  }));
  const shape = smoother(2), floor = smoother(1);
  const hi = coefficient(2400, sampleRate), lo = coefficient(550, sampleRate);
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate, u = i / out.length;
    const trickle = shape(noise(), hi);
    const pour = Math.min(1, u / 0.1) * Math.min(1, (1 - u) / 0.35);
    const swirl = 1 + 0.35 * Math.sin(2 * Math.PI * 7.3 * t) * Math.sin(2 * Math.PI * 1.9 * t + 0.5);
    let sum = 0.55 * (trickle - floor(trickle, lo)) * swirl * pour * pour;
    for (const bubble of bubbles) {
      const dt = t - bubble.at;
      if (dt < 0 || dt > 0.07) continue;
      // A bubble's pitch rises as it closes: the part of the sound that reads as water.
      sum += 0.5 * bubble.level * Math.exp(-dt / 0.014) * Math.sin(2 * Math.PI * bubble.hz * (dt + 7 * dt * dt));
    }
    out[i] = WATER_LEVEL * sum;
  }
  softenEdges(out, sampleRate);
}

/** A hand stroking fur: a soft brush with a little warmth, never a thump. */
function renderPat(out: Float32Array, sampleRate: number): void {
  const noise = noiseStream(0xc2b2ae35);
  const shape = smoother(2), floor = smoother(1);
  const hi = coefficient(2600, sampleRate), lo = coefficient(420, sampleRate);
  for (let i = 0; i < out.length; i++) {
    const brush = shape(noise(), hi);
    out[i] = PAT_LEVEL * bell(i / out.length) * (brush - floor(brush, lo));
  }
  softenEdges(out, sampleRate);
}

// --- Helpers ---

/** Deterministic white noise in [-1, 1): the earlier game's linear congruential stream. */
function noiseStream(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x80000000 - 1;
  };
}

function unitStream(seed: number): () => number {
  const noise = noiseStream(seed);
  return () => (noise() + 1) / 2;
}

/** One-pole low-pass coefficient for a corner frequency, so timbre is the same at any sample rate. */
function coefficient(hz: number, sampleRate: number): number {
  return 1 - Math.exp(-2 * Math.PI * hz / sampleRate);
}

/** Chained one-pole low-passes (6 dB per octave each): soft tops instead of hiss. */
function smoother(stages: number): (x: number, a: number) => number {
  const y = new Float64Array(stages);
  return (x, a) => {
    let v = x;
    for (let s = 0; s < stages; s++) {
      y[s] += a * (v - y[s]);
      v = y[s];
    }
    return v;
  };
}

/** Raised-cosine fades so a buffer begins and ends at exact silence (no click). */
function softenEdges(out: Float32Array, sampleRate: number): void {
  const n = Math.min(Math.floor(out.length / 2), Math.round(sampleRate * 0.006));
  for (let k = 0; k < n; k++) {
    const w = 0.5 - 0.5 * Math.cos(Math.PI * k / n);
    out[k] *= w;
    out[out.length - 1 - k] *= w;
  }
}
