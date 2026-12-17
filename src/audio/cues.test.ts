import { describe, expect, it } from 'vitest';
import { BANNED_TAGS, CONTENT_TAGS, type SoundCueId } from '../dogs/types';
import type { SoundCue } from '../sim/types';
import { CUE_SYNTHS, cueBus, synthesizeCue } from './cues';

/** Every SoundCue in the sim contract: `satisfies` fails the typecheck when one is added. */
const EVERY_CUE = { snuffle: true, bark: true, squeak: true, huff: true, bowl: true, water: true, pat: true } satisfies Record<SoundCue, true>;
/** Every sound a dog pack may name; indexing CUE_SYNTHS with these only typechecks while each is a SoundCue. */
const PACK_CUES = { snuffle: true, bark: true, squeak: true, huff: true } satisfies Record<SoundCueId, true>;

const CUES = Object.keys(EVERY_CUE) as SoundCue[];
const RATES = [22050, 44100, 48000];

function levels(samples: Float32Array): { peak: number; rms: number } {
  let peak = 0, sum = 0;
  for (const v of samples) {
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
  }
  return { peak, rms: Math.sqrt(sum / samples.length) };
}

async function sha256(samples: Float32Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', samples);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

describe('cue synths', () => {
  it('exist for every SoundCue, and only those', () => {
    expect(Object.keys(CUE_SYNTHS).sort()).toEqual([...CUES].sort());
  });

  it('cover every sound a dog pack can name', () => {
    for (const cue of Object.keys(PACK_CUES) as SoundCueId[]) expect(CUE_SYNTHS[cue].seconds).toBeGreaterThan(0);
  });

  it.each(CUES)('%s is short, quiet and finite, and starts and ends at silence', (cue) => {
    for (const rate of RATES) {
      const samples = synthesizeCue(cue, rate);
      const { peak, rms } = levels(samples);
      expect(samples.length).toBe(Math.ceil(rate * CUE_SYNTHS[cue].seconds));
      expect(samples.length / rate).toBeLessThan(0.7);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(peak).toBeLessThan(0.2);
      expect(rms).toBeGreaterThan(0.004);
      expect(rms).toBeLessThan(0.03);
      expect(Math.abs(samples[0])).toBe(0);
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(1e-6);
    }
  });

  it('keeps pat the softest of all', () => {
    const pat = levels(synthesizeCue('pat', 48000)).rms;
    for (const cue of CUES.filter((c) => c !== 'pat')) expect(pat).toBeLessThan(levels(synthesizeCue(cue, 48000)).rms);
  });

  it('renders the same samples every time', async () => {
    for (const cue of CUES) expect(await sha256(synthesizeCue(cue, 48000))).toBe(await sha256(synthesizeCue(cue, 48000)));
  });

  it('carries honest content tags and never a banned one', () => {
    for (const cue of CUES) {
      const { tags } = CUE_SYNTHS[cue];
      expect(tags.length).toBeGreaterThan(0);
      for (const tag of tags) {
        expect(CONTENT_TAGS).toContain(tag);
        expect(BANNED_TAGS).not.toContain(tag);
      }
    }
  });

  it('plays the dogs\' own sounds on their bus and everything else with the effects', () => {
    const dogSounds = CUES.filter((cue) => CUE_SYNTHS[cue].bus === 'dogSounds').sort();
    expect(dogSounds).toEqual(['bark', 'huff', 'snuffle']);
    for (const cue of CUES) expect(['effects', 'dogSounds']).toContain(CUE_SYNTHS[cue].bus);
  });

  it('plays any sound a pack may give a dog with the dogs when a dog makes it', () => {
    const voiced = Object.keys(PACK_CUES) as SoundCueId[];
    expect(CUES.filter((cue) => CUE_SYNTHS[cue].voiced).sort()).toEqual(voiced.sort());
    for (const cue of voiced) expect(cueBus(cue, true)).toBe('dogSounds');
    // The thrown toy's squeak and the player's pat stay with the effects.
    expect(cueBus('squeak', false)).toBe('effects');
    expect(cueBus('pat', true)).toBe('effects');
    expect(cueBus('bowl', false)).toBe('effects');
  });

  it('waits at least its own length before the same cue sounds again', () => {
    for (const cue of CUES) expect(CUE_SYNTHS[cue].minGapMs).toBeGreaterThanOrEqual(CUE_SYNTHS[cue].seconds * 1000);
  });
});

describe('approved cues', () => {
  /** SHA-256 of the Float32 samples the earlier game rendered for its approved cues. */
  const APPROVED: Record<'bark' | 'snuffle' | 'squeak', Record<number, string>> = {
    bark: {
      44100: '80f0fa3f1cde02cfc21aa6929c23ef9ab32666cc9fd58392c2c96f369e1b1b29',
      48000: '99bf79fe524024178d153537306d1ee77ef06adf95a88d286add51761de746fc',
    },
    snuffle: {
      44100: 'bb7a518e6ffa999835eb7c87db525186bbacdd4ef3c5dd0af4bd4bbc4bb7917c',
      48000: '9c09d4cca5b09a5ec41eb43c3958a4e83fa7bc8a1b54f532253b327ae714b1b6',
    },
    squeak: {
      44100: 'd14691e9c4317dbd56ecd1ee806f638cbb838b69e47a466570ba60fb3f36b633',
      48000: 'dca764f84901f278eb013f1d1e7bbd61bd930eb6775fbf3d1a90c44ec68289e8',
    },
  };

  it.each(Object.keys(APPROVED) as (keyof typeof APPROVED)[])('%s is sample-identical to the approved cue', async (cue) => {
    for (const [rate, hash] of Object.entries(APPROVED[cue])) expect(await sha256(synthesizeCue(cue, Number(rate)))).toBe(hash);
  });
});
