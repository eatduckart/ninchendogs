/**
 * Small fake dog packs for simulation tests. They are deliberately not real dogs: three
 * personality profiles that exercise pickiness, food drive, focus and crowd tolerance, with
 * clip timings unlike any real pack so tests prove durations come from pack data.
 */
import { MOOD_IDS, type ActionBinding, type DogPack, type MoodPose, type Personality } from '../dogs/types';
import { FOOD_IDS, TOY_IDS } from '../game/ids';
import { homeFor } from '../scenes/home/roomSize';
import { nextRandom } from './rng';
import { SIM_HZ, type Intent, type PetRegion, type SimContext, type SimEvent, type World } from './types';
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
  /** Sociable, playful, easily distracted, curious about ordinary food. */
  picky: { sociability: 0.85, playfulness: 0.85, focus: 0.2, foodDrive: 0.35, energy: 0.75, boldness: 0.75, pickiness: 0.85, crowdTolerance: 0.75 },
  /** Calm, focused, loves every meal, likes a little room. */
  'food-lover': { sociability: 0.45, playfulness: 0.4, focus: 0.85, foodDrive: 0.95, energy: 0.3, boldness: 0.35, pickiness: 0.05, crowdTolerance: 0.15 },
  steady: {},
};

export function fakePack(id: string, profile: FakeProfile = 'steady', overrides: Partial<DogPack> = {}): DogPack {
  const radius = overrides.radius ?? 0.2;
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
    radius,
    body: { rearM: radius, halfWidthM: radius / 2 },
    ...overrides,
  };
}

/**
 * A fake pack with a meal fit: it eats (and, through the eat clip, drinks) from a pose inside the
 * bowl's circle, and its eat clip aims the head itself. Sizes like a real pack that uses one.
 */
export function mealFitPack(id: string, profile: FakeProfile = 'steady', overrides: Partial<DogPack> = {}): DogPack {
  return fakePack(id, profile, { radius: 0.207, walkSpeed: 0.28, meal: { reachM: 0.26, clipAimsHead: true }, ...overrides });
}

/** `newMoods` turns on gate G1's proposed shy and mischievous moments (off, as in the game until the owner confirms). */
export function fakeContext(packs: readonly DogPack[], options: Pick<SimContext, 'newMoods' | 'features'> = {}): SimContext {
  return {
    packs: new Map(packs.map((p) => [p.id, p])),
    layout: homeFor(options.features),
    ...(options.newMoods ? { newMoods: true } : {}),
    ...(options.features ? { features: options.features } : {}),
  };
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

const REGIONS: readonly PetRegion[] = ['head', 'chin', 'back', 'belly', 'paws'];

/**
 * A seeded stream of player input for the given dogs (about two actions a second), including
 * malformed values and unknown dogs the sim must shrug off.
 */
export function randomPlay(seed: number, roster: readonly string[]): (w: World) => readonly Intent[] {
  let s = seed >>> 0 || 1;
  const draw = (): number => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(draw() * items.length)] as T;
  const point = () => (draw() < 0.05 ? { x: Number.NaN, z: 9 } : { x: draw() * 3.6 - 1.8, z: draw() * 3 - 1.5 });
  return () => {
    if (draw() > 0.03) return [];
    const dog = draw() < 0.03 ? 'nobody' : pick(roster);
    switch (Math.floor(draw() * 9)) {
      case 0: return [{ kind: 'call', dog }];
      case 1: return [{ kind: 'tap-dog', dog }];
      case 2: return [{ kind: 'pet', dog, region: pick(REGIONS), phase: pick(['start', 'move', 'move', 'end'] as const), strokeSpeed: draw() * 1500 }];
      case 3: return [{ kind: 'serve-food', food: pick(FOOD_IDS) }];
      case 4: return [{ kind: 'serve-water' }];
      case 5: return [{ kind: 'toss-toy', toy: pick(TOY_IDS), to: point() }];
      case 6: return [{ kind: 'tap-floor', at: point() }];
      case 7: return [{ kind: 'call', dog }, { kind: 'pet', dog, region: 'head', phase: 'start', strokeSpeed: 60 }];
      case 8: return [{ kind: 'care-open' }];
      default: return [];
    }
  };
}
