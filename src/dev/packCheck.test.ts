import { describe, expect, it } from 'vitest';
import { MOOD_IDS, REQUIRED_ACTIONS, type DogPack, type MoodId, type MoodPose } from '../dogs/types';
import { WANT_IDS, type WantId } from '../game/ids';
import { packChecks } from './packCheck';

const clip = (name: string) => ({ clip: name, seconds: 1 });

/** A made-up, complete and gentle pack; each test bends one part of it. */
function examplePack(): DogPack {
  return {
    id: 'example',
    name: 'Example',
    gentle: true,
    model: { url: '/dogs/example/model.glb', sha256: '0'.repeat(64), bytes: 1, triangles: 1, visualYaw: 0, heightM: 0.4, rig: 'meshy-quadruped-v1' },
    bones: { root: 'root', neck: 'neck', head: 'head' },
    morphs: { blink: ['Blink'] },
    actions: {
      idle: { kind: 'loop', clip: clip('idle'), tags: ['calm'] },
      walk: { kind: 'loop', clip: clip('walk'), tags: ['active'] },
      sit: { kind: 'posture', enter: clip('a'), hold: clip('b'), exit: clip('c'), tags: ['calm'] },
      lie: { kind: 'posture', enter: clip('a'), hold: clip('b'), exit: clip('c'), tags: ['rest'] },
      eat: { kind: 'loop', clip: clip('eat'), tags: ['food'] },
      greet: { kind: 'once', clip: clip('greet'), tags: ['social'] },
    },
    moods: Object.fromEntries(MOOD_IDS.map((m) => [m, m === 'sleepy' ? { lidClose: 0.6 } : { tailHeight: 0.2 }])) as Record<MoodId, MoodPose>,
    outfits: [{ id: 'scarf', labelKey: 'outfit.scarf', render: {} }],
    defaultOutfit: 'scarf',
    personality: { sociability: 0, playfulness: 1, learnRate: 0.5, focus: 0.5, foodDrive: 0.5, energy: 0.5, boldness: 0.5, pickiness: 0.5, crowdTolerance: 0.5 },
    wantRates: Object.fromEntries(WANT_IDS.map((w) => [w, 0.01])) as Record<WantId, number>,
    preferences: { favouriteFood: 'salmon', ordinaryFood: 'kibble', favouriteToy: 'ball', napSpot: 'bed-1', sunbeamLover: false },
    sounds: {},
    walkSpeed: 0.5,
    radius: 0.2,
    body: { rearM: 0.2, halfWidthM: 0.1 },
  };
}

const verdicts = (pack: DogPack) => Object.fromEntries(packChecks(pack).map((c) => [c.label, c]));

describe('pack check', () => {
  it('passes a complete, gentle pack and lists the actions that fall back', () => {
    const checks = packChecks(examplePack());
    expect(checks.every((c) => c.ok)).toBe(true);
    expect(verdicts(examplePack())['Fallbacks']?.detail).toMatch(/^19 borrow a clip: trot → walk, run → walk,/);
    expect(verdicts(examplePack())['Required actions']?.detail).toBe(`all ${REQUIRED_ACTIONS.length} bound`);
  });

  it('names required actions that are still unbound', () => {
    const pack = examplePack();
    const { greet: _greet, ...rest } = pack.actions;
    const check = verdicts({ ...pack, actions: rest })['Required actions'];
    expect(check).toMatchObject({ ok: false, detail: 'still to bind: greet' });
  });

  it('asks for a blink shape, and says where breathing comes from', () => {
    const pack = examplePack();
    expect(verdicts(pack)['Signs of life']).toMatchObject({ ok: true, detail: 'blinks; breathes through its chest bone' });
    expect(verdicts({ ...pack, morphs: { blink: ['Blink'], breath: 'Breath' } })['Signs of life']?.detail).toBe('blinks; breathes through its breath shape');
    expect(verdicts({ ...pack, morphs: {} })['Signs of life']).toMatchObject({ ok: false, detail: 'still to name a blink shape' });
  });

  it('holds a model to the phone budget, or to its recorded allowance', () => {
    const pack = examplePack();
    const big = { ...pack.model, bytes: 4_000_000, triangles: 30_000 };
    expect(verdicts({ ...pack, model: big })['Phone budget']?.ok).toBe(false);
    const allowed = { ...big, budgetAllowance: { bytes: 4_100_000, triangles: 31_000, reason: 'until a gate slims it' } };
    expect(verdicts({ ...pack, model: allowed })['Phone budget']).toMatchObject({ ok: true });
  });

  it('flags any binding that carries a banned content tag', () => {
    const pack = examplePack();
    const actions = { ...pack.actions, bark: { kind: 'once' as const, clip: clip('bark'), tags: ['vocal', 'scared'] as const } };
    expect(verdicts({ ...pack, actions })['Content tags']).toMatchObject({ ok: false, detail: 'not allowed: bark (scared)' });
  });

  it('flags missing moods, tucked tails and lids that close outside sleepy', () => {
    const pack = examplePack();
    const { bored: _bored, ...moods } = pack.moods;
    const bent = { ...moods, happy: { tailHeight: -0.9 }, curious: { lidClose: 0.4 } } as Record<MoodId, MoodPose>;
    const checks = verdicts({ ...pack, moods: bent });
    expect(checks['Moods']).toMatchObject({ ok: false, detail: 'still to pose: bored' });
    expect(checks['Mood poses']).toMatchObject({ ok: false, detail: 'to soften: happy, curious' });
  });

  it('flags an unknown default outfit and traits outside 0 to 1', () => {
    const pack = examplePack();
    const checks = verdicts({ ...pack, defaultOutfit: 'cape', personality: { ...pack.personality, energy: 1.5, focus: Number.NaN } });
    expect(checks['Default outfit']?.ok).toBe(false);
    expect(checks['Personality']).toMatchObject({ ok: false, detail: 'outside 0 to 1: focus, energy' });
    expect(verdicts({ ...pack, defaultOutfit: 'seasonal' })['Default outfit']?.ok).toBe(true);
    expect(verdicts({ ...pack, defaultOutfit: 'none' })['Default outfit']?.ok).toBe(true);
  });
});
