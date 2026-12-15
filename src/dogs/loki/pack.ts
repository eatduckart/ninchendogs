/**
 * Loki as data. Systems read these numbers and bindings; nothing outside this folder names him.
 * Clip names are exact animation names in public/dogs/loki/model.glb. Every duration, the model
 * URL, hash and size come from model.generated.json (written by scripts/assets/optimize-glb.mjs),
 * so they cannot drift from the file that ships. src/dogs/contract.test.ts checks it all.
 * Every binding and pose here is calm or happy, and his tail never drops below -0.3.
 */
import type { ClipRef, DogPack, OutfitDef, OutfitRender } from '../types';
// Only the hash is imported, so the receipt's notes stay in the repository, out of the shipped bundle.
import { sha256 as markSha256 } from './mark.receipt.json';
import model from './model.generated.json';

const clipSeconds = new Map(model.animations.map((a) => [a.name, a.seconds]));
const clip = (name: string): ClipRef => ({ clip: name, seconds: clipSeconds.get(name) ?? 0 });

/**
 * Wardrobe render data (OutfitDef.render), read by the engine. The sweater is the garment; it
 * keeps the fitted coat underneath it, and its palette tile picks one of the four palettes that
 * sit side by side in its atlas. Going without shows the natural coat alone.
 */
const SWEATER = 'Loki_StandardSweater';
const FITTED_COAT = 'Loki20_Coat';
const NATURAL_COAT = 'Loki_NaturalCoat';
const sweater = (uOffset: number): OutfitRender => ({
  garments: [SWEATER],
  show: [FITTED_COAT],
  hide: [NATURAL_COAT],
  palette: { material: 'Loki_StandardSweater_Knit', uOffset, uScale: 0.125 },
});

const outfits: readonly OutfitDef[] = [
  { id: 'none', labelKey: 'outfit.none', render: { show: [NATURAL_COAT], hide: [FITTED_COAT, SWEATER] } },
  { id: 'everyday', labelKey: 'outfit.everyday', months: [3, 4, 5, 6, 7, 8, 9, 11], render: sweater(0.0625) },
  { id: 'halloween', labelKey: 'outfit.halloween', months: [10], render: sweater(0.8125) },
  { id: 'christmas', labelKey: 'outfit.christmas', months: [12], render: sweater(0.5625) },
  { id: 'winter', labelKey: 'outfit.winter', months: [1, 2], render: sweater(0.3125) },
];

export const pack: DogPack = {
  id: 'loki',
  name: 'Loki',
  gentle: true,
  model: {
    url: model.url,
    sha256: model.sha256,
    bytes: model.bytes,
    triangles: model.triangles,
    // The stored mesh stands about 30 degrees off-axis; this turns his body to face -Z.
    visualYaw: -0.5352737379558496,
    heightM: 0.375,
    rig: 'custom',
    // Part of his approved look in the earlier game.
    coatGrade: true,
    // Within the byte budget; above the triangle budget while the sweater is worn. The contract
    // test holds it here and asks to lower it.
    budgetAllowance: {
      bytes: 3 * 1024 * 1024,
      triangles: 47_900,
      reason: 'The sweater adds about 20k triangles while worn. Slimming it or loading it on demand, with the Meshy re-rig (G5), brings it under the phone budget.',
    },
  },
  bones: {
    root: 'root',
    neck: 'neck',
    head: 'head',
    jaw: 'jaw',
    earL: 'ear.L',
    earR: 'ear.R',
    tail: ['tail.base', 'tail.tip'],
    carrySocket: 'CarrySocket',
  },
  morphs: { blink: ['Blink'], breath: 'Breath', lids: ['LidQuarter', 'LidHalf', 'LidThreeQuarter'] },
  // Unbound on purpose (fallbacks apply): nap, belly_up, drink, petted, play_bounce, wag,
  // shake_off, yawn, stretch.
  actions: {
    idle: { kind: 'loop', clip: clip('idle'), tags: ['calm'] },
    walk: { kind: 'loop', clip: clip('walk_regular'), metresPerSecond: 0.42, tags: ['calm'] },
    trot: { kind: 'loop', clip: clip('trot'), metresPerSecond: 1, tags: ['active'] },
    run: { kind: 'loop', clip: clip('sprint'), metresPerSecond: 1.8, tags: ['active'] },
    carry: { kind: 'loop', clip: clip('carry'), metresPerSecond: 1.2, tags: ['play', 'active'] },
    sit: { kind: 'posture', enter: clip('sit_down'), hold: clip('sit'), exit: clip('rise_sit'), tags: ['calm'] },
    lie: { kind: 'posture', enter: clip('settle'), hold: clip('rest'), exit: clip('rise'), tags: ['calm', 'rest'] },
    sniff: { kind: 'loop', clip: clip('sniff'), tags: ['calm'] },
    eat: { kind: 'loop', clip: clip('eat'), tags: ['food'] },
    // Authored for chewing a held toy.
    chew: { kind: 'loop', clip: clip('chew'), tags: ['calm', 'play'] },
    // The paws-up greeting.
    greet: { kind: 'once', clip: clip('greet'), tags: ['social', 'active'] },
    look_around: { kind: 'once', clip: clip('attention'), tags: ['calm'] },
    pickup: { kind: 'once', clip: clip('pickup'), tags: ['play'] },
    drop: { kind: 'once', clip: clip('drop'), tags: ['play'] },
    bark: { kind: 'once', clip: clip('bark'), tags: ['vocal'] },
    blink: { kind: 'once', clip: clip('blink'), tags: ['calm', 'eyes-closed'] },
  },
  // Steady and quietly attentive: smaller wags, long looks, a relaxed tail.
  moods: {
    happy: { earLift: 0.15, tailHeight: 0.35, tailWag: 0.5 },
    excited: { earLift: 0.5, headPitch: 0.1, tailHeight: 0.5, tailWag: 0.8, breathRate: 1.2 },
    curious: { earLift: 0.45, headTilt: 0.15, headPitch: 0.05, tailHeight: 0.2, tailWag: 0.2 },
    focused: { earLift: 0.55, tailHeight: 0.2, tailWag: 0.05, blinkRate: 0.6 },
    content: { earLift: -0.1, tailHeight: 0.05, tailWag: 0.2, breathRate: 0.9 },
    proud: { earLift: 0.3, headPitch: 0.2, tailHeight: 0.45, tailWag: 0.3 },
    playful: { earLift: 0.4, headTilt: 0.1, tailHeight: 0.4, tailWag: 0.7 },
    sleepy: { earLift: -0.25, headPitch: -0.1, tailHeight: -0.1, tailWag: 0, lidClose: 0.5, blinkRate: 0.6, breathRate: 0.75 },
    bored: { earLift: -0.15, headPitch: -0.05, tailHeight: -0.2, tailWag: 0.05 },
    puzzled: { earLift: 0.25, headTilt: 0.35, tailHeight: 0.05, tailWag: 0.1 },
    watchful: { earLift: 0.45, headPitch: 0.05, tailHeight: 0.1, tailWag: 0, blinkRate: 0.8 },
    // Gate G1, moods that are most him. Shy is gently reserved: ears eased back a little, head a
    // touch low, tail level with a small wag, eyes blinking as usual; never cowering or tucked.
    shy: { earLift: -0.2, headTilt: 0.1, headPitch: -0.1, tailHeight: 0.05, tailWag: 0.12 },
    // Cat-like and tricky: ears up, a quick tilt, a little bounce.
    mischievous: { earLift: 0.55, headTilt: 0.3, headPitch: 0.05, tailHeight: 0.45, tailWag: 0.6, bounce: 0.2 },
  },
  outfits,
  defaultOutfit: 'seasonal',
  // From the owner's "who they are" sheet (gate G1, 2026-12-15): curious, shy at first, cat-like and
  // tricky; locked on to food; likes his space; steady to learn (he knows sit).
  personality: {
    sociability: 0.55,
    playfulness: 0.55,
    learnRate: 0.35,
    focus: 0.9, // locked on, above all for food
    foodDrive: 0.95,
    energy: 0.45,
    boldness: 0.35,
    pickiness: 0.05,
    crowdTolerance: 0.35,
  },
  // Per minute of active play. Washing arrives later, so nothing asks to be tidied yet.
  wantRates: { snack: 0.06, drink: 0.03, attention: 0.035, play: 0.03, rest: 0.04, tidy: 0 },
  preferences: {
    favouriteFood: 'chicken',
    ordinaryFood: 'kibble',
    favouriteToy: 'purple-chicken',
    napSpot: 'sunbeam',
    sunbeamLover: true,
  },
  sounds: { greet: 'snuffle', snuffle: 'snuffle', bark: 'bark', happy: 'huff' },
  walkSpeed: 0.28,
  radius: 0.207,
  // Gate G1, his habits: he begs for human food, skips off when the other dog bounces at him to
  // play, and naps touching someone familiar. Barking at strangers and coming along on trips wait
  // for walks. Left out on purpose: greeting strangers.
  habits: [
    { kind: 'begging' },
    { kind: 'play-flee' },
    { kind: 'touching-nap' },
    { kind: 'stranger-bark', arrivesWith: 'walks' },
    { kind: 'come-along', arrivesWith: 'walks' },
  ],
  // Gate G6: the original candidate, used as drawn (see mark.receipt.json).
  mark: { url: `/dogs/loki/mark.webp?v=${markSha256.slice(0, 12)}` },
};
