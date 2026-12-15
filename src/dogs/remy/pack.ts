/**
 * Remy as data. Systems read these numbers and bindings; nothing outside this folder names him.
 * Clip names are exact animation names in public/dogs/remy/model.glb. Every duration, the model
 * URL, hash and size come from model.generated.json (written by scripts/assets/optimize-glb.mjs),
 * so they cannot drift from the file that ships. src/dogs/contract.test.ts checks it all.
 */
import type { ClipRef, DogPack } from '../types';
// Only the hash is imported, so the receipt's notes stay in the repository, out of the shipped bundle.
import { sha256 as markSha256 } from './mark.receipt.json';
import model from './model.generated.json';

const clipSeconds = new Map(model.animations.map((a) => [a.name, a.seconds]));
const clip = (name: string): ClipRef => ({ clip: name, seconds: clipSeconds.get(name) ?? 0 });

export const pack: DogPack = {
  id: 'remy',
  name: 'Remy',
  gentle: true,
  model: {
    url: model.url,
    sha256: model.sha256,
    bytes: model.bytes,
    triangles: model.triangles,
    visualYaw: 0,
    heightM: 0.5,
    rig: 'custom',
    // Above the phone budget for now; the contract test holds it here and asks to lower it.
    budgetAllowance: {
      bytes: 4_520_000,
      triangles: 46_500,
      reason: 'The approved model as built today. The Meshy re-rig (G5) and the texture refinement (G17) bring it under the phone budget.',
    },
  },
  bones: {
    root: 'root',
    neck: 'neck',
    head: 'head',
    jaw: 'jaw',
    earL: 'ear.L',
    earR: 'ear.R',
    tail: ['tail_01', 'tail_02', 'tail_03'],
    carrySocket: 'CarrySocket',
  },
  morphs: { blink: ['Blink'], breath: 'Breath', lids: ['Quarter', 'Half', 'ThreeQuarter'] },
  // Unbound on purpose (fallbacks apply): drink, chew, petted, bark, wag, stretch.
  actions: {
    idle: { kind: 'loop', clip: clip('idle'), tags: ['calm'] },
    walk: { kind: 'loop', clip: clip('walk'), metresPerSecond: 0.32, tags: ['calm'] },
    trot: { kind: 'loop', clip: clip('trot'), metresPerSecond: 0.65, tags: ['active'] },
    run: { kind: 'loop', clip: clip('run'), metresPerSecond: 1.55, tags: ['active'] },
    carry: { kind: 'loop', clip: clip('carry'), metresPerSecond: 0.32, tags: ['play', 'calm'] },
    sit: { kind: 'posture', enter: clip('sit_down'), hold: clip('sit'), exit: clip('rise_sit'), tags: ['calm'] },
    lie: { kind: 'posture', enter: clip('lie_down'), hold: clip('rest'), exit: clip('rise'), tags: ['calm', 'rest'] },
    // Both holds keep the eyes shut for the whole clip (measured from their lid keys).
    nap: { kind: 'posture', enter: clip('curl_down'), hold: clip('curled_sleep'), exit: clip('curl_rise'), tags: ['rest', 'eyes-closed'] },
    belly_up: {
      kind: 'posture',
      enter: clip('belly_up_wiggle'),
      hold: clip('belly_up_nap'),
      exit: clip('belly_up_rise'),
      tags: ['play', 'rest', 'eyes-closed'],
    },
    sniff: { kind: 'loop', clip: clip('sniff'), tags: ['calm'] },
    eat: { kind: 'loop', clip: clip('eat'), tags: ['food'] },
    play_bounce: { kind: 'loop', clip: clip('play_bounce'), tags: ['play', 'active'] },
    greet: { kind: 'once', clip: clip('paws_up'), tags: ['social', 'active'] },
    look_around: { kind: 'once', clip: clip('idle_look'), tags: ['calm'] },
    pickup: { kind: 'once', clip: clip('pickup'), tags: ['play'] },
    drop: { kind: 'once', clip: clip('drop'), tags: ['play'] },
    shake_off: { kind: 'once', clip: clip('idle_shake'), tags: ['active'] },
    // yawn stays unbound until the face work (gate G8): opening this model's mouth only stretches
    // the snout, as the owner saw at G5. It falls back to idle.
    blink: { kind: 'once', clip: clip('blink'), tags: ['calm', 'eyes-closed'] },
  },
  // Bold and bouncy: big wags and a high tail, ears up for anything new.
  moods: {
    happy: { earLift: 0.2, tailHeight: 0.5, tailWag: 0.7 },
    excited: { earLift: 0.7, headPitch: 0.15, tailHeight: 0.7, tailWag: 1, breathRate: 1.3 },
    curious: { earLift: 0.6, headTilt: 0.25, headPitch: 0.1, tailHeight: 0.35, tailWag: 0.3 },
    focused: { earLift: 0.6, headPitch: 0.05, tailHeight: 0.25, tailWag: 0.1, blinkRate: 0.7 },
    content: { earLift: -0.1, tailHeight: 0.15, tailWag: 0.25, breathRate: 0.9 },
    proud: { earLift: 0.4, headPitch: 0.25, tailHeight: 0.65, tailWag: 0.4 },
    playful: { earLift: 0.5, headTilt: 0.15, tailHeight: 0.6, tailWag: 0.9 },
    sleepy: { earLift: -0.3, headPitch: -0.15, tailHeight: -0.1, tailWag: 0, lidClose: 0.5, blinkRate: 0.6, breathRate: 0.75 },
    bored: { earLift: -0.2, headPitch: -0.1, tailHeight: -0.15, tailWag: 0.05, blinkRate: 1.1 },
    puzzled: { earLift: 0.3, headTilt: 0.45, tailHeight: 0.1, tailWag: 0.15 },
    watchful: { earLift: 0.5, headPitch: 0.05, tailHeight: 0.15, tailWag: 0, blinkRate: 0.8 },
    // Every pack poses every mood. His boldness keeps shyness out of his day (gate G1).
    shy: { earLift: -0.2, headTilt: 0.1, headPitch: -0.08, tailHeight: 0.1, tailWag: 0.15 },
    mischievous: { earLift: 0.65, headTilt: 0.3, headPitch: 0.1, tailHeight: 0.6, tailWag: 0.85, bounce: 0.3 },
  },
  outfits: [],
  defaultOutfit: 'none',
  // From the owner's "who they are" sheet (gate G1, 2026-12-15): outgoing, loves attention, quick
  // to play and to learn (he knows sit and paw), easily distracted, a picky eater, and never shy.
  personality: {
    sociability: 0.95,
    playfulness: 0.9,
    learnRate: 0.85,
    focus: 0.25, // easily distracted
    foodDrive: 0.45,
    energy: 0.85,
    boldness: 0.9,
    pickiness: 0.85,
    crowdTolerance: 0.8,
  },
  // Per minute of active play. Washing arrives later, so nothing asks to be tidied yet.
  wantRates: { snack: 0.03, drink: 0.03, attention: 0.06, play: 0.06, rest: 0.03, tidy: 0 },
  // Gate G1: salmon over everyday kibble, his plush macaron ball, and the couch, curled up in a
  // ball (his nap posture is the curl).
  preferences: {
    favouriteFood: 'salmon',
    ordinaryFood: 'kibble',
    favouriteToy: 'macaron',
    napSpot: 'sofa',
    sunbeamLover: false,
  },
  // One soft synthetic bark when he would love attention; his paw grumble is the soft huff.
  sounds: { greet: 'huff', snuffle: 'snuffle', happy: 'huff', bark: 'bark', grumble: 'huff' },
  walkSpeed: 0.32,
  radius: 0.22,
  // Gate G1, his habits: he barks for attention, likes being chased with a toy in his mouth, grumbles
  // when his back paws are touched, stands up and leans on people to say hello, and likes a lap.
  habits: [
    // His little invitation bounce goes with the bark.
    { kind: 'attention-bark', gesture: 'play_bounce' },
    { kind: 'keep-away' },
    { kind: 'paw-grumble' },
    { kind: 'paws-up-greet' },
    { kind: 'lap-rest' },
  ],
  // Gate G6: his approved identity mark from the earlier game (see mark.receipt.json).
  mark: { url: `/dogs/remy/mark.webp?v=${markSha256.slice(0, 12)}` },
};
