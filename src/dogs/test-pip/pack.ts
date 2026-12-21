/**
 * A developer-only test dog, built from an unrelated model with its own rig, clip names and
 * proportions. It proves a third dog loads through the same pack contract with no engine
 * change. Only devPacks() in src/dogs/registry.ts lists it; players never see it.
 */
import type { ClipRef, DogPack } from '../types';
import model from './model.generated.json';

const clipSeconds = new Map(model.animations.map((a) => [a.name, a.seconds]));
const clip = (name: string): ClipRef => ({ clip: name, seconds: clipSeconds.get(name) ?? 0 });

export const pack: DogPack = {
  id: 'test-pip',
  name: 'Pip',
  gentle: true,
  model: {
    url: model.url,
    sha256: model.sha256,
    bytes: model.bytes,
    triangles: model.triangles,
    visualYaw: 0,
    heightM: 0.5,
    // Its own skeleton, named after the same scheme. The engine measures every bone axis from
    // the bind pose, so nothing is calibrated per rig; the mood poses below simply stay small.
    rig: 'custom',
  },
  bones: {
    root: 'root',
    neck: 'neck',
    head: 'head',
    jaw: 'jaw',
    earL: 'ear.L',
    earR: 'ear.R',
    tail: ['tail_base', 'tail_01', 'tail_02', 'tail_03'],
    carrySocket: 'mouth_socket',
  },
  // Its eyes close through two per-eye targets, driven together. It has no lid grades or breath
  // shape, so sleepy eyes show through the blink keys alone, and its chest bone breathes instead
  // (on real time, so it keeps breathing while paused, even lying with its eyes closed).
  morphs: { blink: ['blink.L', 'blink.R'] },
  // Never bound: startle and recovery (a flinch and its follow-up), tug, and the turn clips.
  actions: {
    idle: { kind: 'loop', clip: clip('idle'), tags: ['calm'] },
    walk: { kind: 'loop', clip: clip('walk'), metresPerSecond: 0.35, tags: ['calm'] },
    trot: { kind: 'loop', clip: clip('trot'), metresPerSecond: 1.35, tags: ['active'] },
    run: { kind: 'loop', clip: clip('run'), metresPerSecond: 1.8, tags: ['active'] },
    carry: { kind: 'loop', clip: clip('carry'), metresPerSecond: 1.1, tags: ['play', 'active'] },
    sit: { kind: 'posture', enter: clip('sit_entry'), hold: clip('sit_hold'), exit: clip('sit_exit'), tags: ['calm'] },
    // The rest hold keeps both eyes shut for the whole clip.
    lie: { kind: 'posture', enter: clip('rest_entry'), hold: clip('rest_hold'), exit: clip('rest_exit'), tags: ['calm', 'rest', 'eyes-closed'] },
    // No eating clip exists: the head-down retrieve stands in at the bowl.
    eat: { kind: 'loop', clip: clip('retrieve'), tags: ['food'] },
    play_bounce: { kind: 'loop', clip: clip('play_bow_hold'), tags: ['play'] },
    greet: { kind: 'once', clip: clip('sniff_greeting'), tags: ['social', 'calm'] },
    pickup: { kind: 'once', clip: clip('retrieve'), tags: ['play'] },
    drop: { kind: 'once', clip: clip('drop'), tags: ['play'] },
  },
  moods: {
    happy: { earLift: 0.1, tailHeight: 0.3, tailWag: 0.4 },
    excited: { earLift: 0.3, tailHeight: 0.4, tailWag: 0.6, breathRate: 1.2 },
    curious: { earLift: 0.3, headTilt: 0.1, tailHeight: 0.2, tailWag: 0.2 },
    focused: { earLift: 0.3, tailHeight: 0.15, tailWag: 0.05, blinkRate: 0.8 },
    content: { tailHeight: 0.1, tailWag: 0.15, breathRate: 0.9 },
    proud: { earLift: 0.2, headPitch: 0.1, tailHeight: 0.35, tailWag: 0.25 },
    playful: { earLift: 0.3, headTilt: 0.1, tailHeight: 0.35, tailWag: 0.5 },
    sleepy: { earLift: -0.15, headPitch: -0.05, tailWag: 0, lidClose: 0.5, blinkRate: 0.6, breathRate: 0.75 },
    bored: { earLift: -0.1, tailHeight: -0.1, tailWag: 0.05 },
    puzzled: { earLift: 0.2, headTilt: 0.25, tailWag: 0.1 },
    watchful: { earLift: 0.3, tailHeight: 0.1, tailWag: 0, blinkRate: 0.8 },
    shy: { earLift: -0.1, headPitch: -0.05, tailHeight: 0.05, tailWag: 0.1 },
    mischievous: { earLift: 0.3, headTilt: 0.15, tailHeight: 0.3, tailWag: 0.5, bounce: 0.15 },
  },
  outfits: [],
  defaultOutfit: 'none',
  personality: {
    sociability: 0.6,
    playfulness: 0.7,
    learnRate: 0.5,
    focus: 0.5,
    foodDrive: 0.6,
    energy: 0.7,
    boldness: 0.6,
    pickiness: 0.3,
    crowdTolerance: 0.6,
  },
  wantRates: { snack: 0.04, drink: 0.03, attention: 0.04, play: 0.05, rest: 0.03, tidy: 0 },
  drink: { wantPerMinute: 0.09, visitSeconds: [3, 4], bowlPerSecond: 0.05 },
  preferences: {
    favouriteFood: 'biscuit',
    ordinaryFood: 'kibble',
    favouriteToy: 'rope',
    napSpot: 'bed-2',
    sunbeamLover: false,
  },
  sounds: { snuffle: 'snuffle' },
  walkSpeed: 0.35,
  radius: 0.22,
  body: { rearM: 0.365, halfWidthM: 0.17 },
  // Its head as drawn at its furthest in any clip (src/dogs/engine.test.ts measures it).
  head: { reachM: 0.31, lowReachM: 0.385, halfWidthM: 0.145 },
  // No habits and no identity mark: it is a stand-in for proving the pack contract.
  habits: [],
};
