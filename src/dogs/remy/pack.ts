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
    rig: 'meshy-quadruped-v1',
  },
  bones: {
    root: 'root',
    neck: 'neck1',
    head: 'head',
    jaw: 'jaw_01',
    earL: 'head_04',
    earR: 'head_06',
    tail: ['tail1', 'tail2', 'tail4'],
    carrySocket: 'CarrySocket',
  },
  morphs: { blink: ['Blink'], breath: 'Breath', lids: ['Quarter', 'Half', 'ThreeQuarter'] },
  // Unbound on purpose (fallbacks apply): drink, chew, petted, bark, wag, stretch.
  actions: {
    idle: { kind: 'loop', clip: clip('carried_idle'), tags: ['calm'] },
    walk: { kind: 'loop', clip: clip('carried_walk'), metresPerSecond: 0.32, tags: ['calm'] },
    trot: { kind: 'loop', clip: clip('carried_trot'), metresPerSecond: 0.65, tags: ['active'] },
    run: { kind: 'loop', clip: clip('carried_run'), metresPerSecond: 1.55, tags: ['active'] },
    carry: { kind: 'loop', clip: clip('carried_carry'), metresPerSecond: 0.32, tags: ['play', 'calm'] },
    sit: { kind: 'posture', enter: clip('authored_sit_down'), hold: clip('authored_sit'), exit: clip('authored_rise_sit'), tags: ['calm'] },
    lie: { kind: 'posture', enter: clip('authored_lie_down'), hold: clip('authored_rest'), exit: clip('authored_rise'), tags: ['calm', 'rest'] },
    // The curl keeps the eyes closed. The side pose stays out and belly_up uses the lie fallback.
    nap: { kind: 'posture', enter: clip('carried_curl_down'), hold: clip('carried_curled_sleep'), exit: clip('carried_curl_rise'), tags: ['rest', 'eyes-closed'] },
    sniff: { kind: 'loop', clip: clip('carried_sniff'), tags: ['calm'] },
    eat: { kind: 'loop', clip: clip('carried_eat'), tags: ['food'] },
    play_bounce: { kind: 'loop', clip: clip('carried_play_bounce'), tags: ['play', 'active'] },
    greet: { kind: 'once', clip: clip('authored_paws_up'), tags: ['social', 'active'] },
    look_around: { kind: 'once', clip: clip('carried_idle_look'), tags: ['calm'] },
    // Contact at the middle of the low hold, frames 20 to 26 at 30 fps (assets-source/dogs/remy/recipe.json grip.hold).
    pickup: { kind: 'once', clip: clip('carried_pickup'), contactSeconds: 23 / 30, tags: ['play'] },
    drop: { kind: 'once', clip: clip('carried_drop'), contactSeconds: 23 / 30, tags: ['play'] },
    shake_off: { kind: 'once', clip: clip('carried_idle_shake'), tags: ['active'] },
    // yawn stays unbound until the face work (gate G8): opening this model's mouth only stretches
    // the snout, as the owner saw at G5. It falls back to idle.
    blink: { kind: 'once', clip: clip('carried_blink'), tags: ['calm', 'eyes-closed'] },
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
  drink: { wantPerMinute: 0.072, visitSeconds: [5.5, 6.2], bowlPerSecond: 0.053 },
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
  // His carry grip at contact sits this far ahead of his centre (scripts/assets/meshy/check-grip.mjs).
  gripReachM: 0.239,
  // His head as drawn, ears and coat included, at its furthest in any clip (src/dogs/engine.test.ts measures
  // it): his long ears swing wide as he looks round, and his head reaches well forward as it goes down.
  head: { reachM: 0.33, lowReachM: 0.385, halfWidthM: 0.17 },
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
