/**
 * Small fake dog packs for simulation tests. They are deliberately not real dogs: three
 * personality profiles that exercise pickiness, food drive, focus and crowd tolerance, with
 * clip timings unlike any real pack so tests prove durations come from pack data.
 */
import { MOOD_IDS, type ActionBinding, type DogPack, type MoodPose, type Personality } from '../dogs/types';
import { HOME } from '../scenes/home/layout';
import { SIM_HZ, type Intent, type SimContext, type SimEvent, type World } from './types';
import { stepWorld } from './world';

const loop = (clip: string, seconds: number): ActionBinding => ({ kind: 'loop', clip: { clip, seconds }, tags: ['calm'] });
const once = (clip: string, seconds: number): ActionBinding => ({ kind: 'once', clip: { clip, seconds }, tags: ['social'] });
const posture = (name: string, enter: number, exit: number): ActionBinding => ({
  kind: 'posture',
  enter: { clip: `${name}_in`, seconds: enter },
  hold: { clip: `${name}_hold`, seconds: 2 },
  exit: { clip: `${name}_out`, seconds: exit },
  tags: ['rest'],
});

const MOODS = Object.fromEntries(MOOD_IDS.map((m) => [m, {} as MoodPose])) as DogPack['moods'];

const BASE: Personality = {
  sociability: 0.5, playfulness: 0.5, learnRate: 0.5, focus: 0.5, foodDrive: 0.5,
  energy: 0.5, boldness: 0.5, pickiness: 0.3, crowdTolerance: 0.5,
};

export type FakeProfile = 'picky' | 'food-lover' | 'steady';

const PROFILES: Readonly<Record<FakeProfile, Partial<Personality>>> = {
  /** Sociable, playful, easily distracted, polite about ordinary food. */
  picky: { sociability: 0.85, playfulness: 0.85, focus: 0.2, foodDrive: 0.35, energy: 0.75, boldness: 0.75, pickiness: 0.85, crowdTolerance: 0.75 },
  /** Calm, focused, loves every meal, likes a little room. */
  'food-lover': { sociability: 0.45, playfulness: 0.4, focus: 0.85, foodDrive: 0.95, energy: 0.3, boldness: 0.35, pickiness: 0.05, crowdTolerance: 0.15 },
  steady: {},
};

export function fakePack(id: string, profile: FakeProfile = 'steady', overrides: Partial<DogPack> = {}): DogPack {
  return {
    id,
    name: `Test ${id}`,
    gentle: true,
    model: { url: `/dogs/${id}/model.glb`, sha256: '0'.repeat(64), bytes: 1, triangles: 1, visualYaw: 0, heightM: 0.4, rig: 'meshy-quadruped-v1' },
    bones: { root: 'root', neck: 'neck', head: 'head' },
    morphs: {},
    actions: {
      idle: loop('idle', 3),
      walk: loop('walk', 1.1),
      trot: loop('trot', 0.7),
      sit: posture('sit', 0.55, 0.45),
      lie: posture('lie', 0.85, 0.7),
      eat: loop('eat', 2),
      greet: once('greet', 1.35),
      sniff: loop('sniff', 2),
      pickup: once('pickup', 0.5),
      drop: once('drop', 0.45),
      look_around: once('look', 1.9),
      stretch: once('stretch', 1.25),
    },
    moods: MOODS,
    outfits: [],
    defaultOutfit: 'none',
    personality: { ...BASE, ...PROFILES[profile] },
    wantRates: { snack: 0.06, drink: 0.07, attention: 0.08, play: 0.07, rest: 0.05, tidy: 0 },
    preferences: { favouriteFood: 'salmon', ordinaryFood: 'kibble', favouriteToy: 'ball', napSpot: 'bed-1', sunbeamLover: profile === 'food-lover' },
    sounds: { greet: 'huff' },
    walkSpeed: 0.3,
    radius: 0.2,
    ...overrides,
  };
}

export function fakeContext(packs: readonly DogPack[]): SimContext {
  return { packs: new Map(packs.map((p) => [p.id, p])), layout: HOME };
}

/** Runs the sim for `seconds`, feeding intents chosen per step, and collects every event. */
export function runFor(
  world: World,
  ctx: SimContext,
  seconds: number,
  intents: (w: World) => readonly Intent[] = () => [],
  onStep?: (prev: World, next: World) => void,
): { readonly world: World; readonly events: readonly SimEvent[] } {
  const events: SimEvent[] = [];
  let w = world;
  const steps = Math.round(seconds * SIM_HZ);
  for (let i = 0; i < steps; i++) {
    const next = stepWorld(w, intents(w), ctx);
    events.push(...next.events);
    onStep?.(w, next);
    w = next;
  }
  return { world: w, events };
}
