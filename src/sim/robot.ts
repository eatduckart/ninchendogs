/**
 * The robot player: a seeded player that uses the whole simulation about the way a person does, and
 * the written rules it checks at every step. robot.test.ts runs it briefly in every pull request and
 * for hours at night (.github/workflows/night.yml); src/shell/robot.test.ts plays through the real shell.
 *
 * Every rule gives a reading, and a reading above the rule's ceiling is reported with its seed and a
 * line that plays the same run again. A ceiling is not the ideal: it stands a little above `worst`,
 * the largest reading in 444 hours of play on 2026-12-21, so play can only get better from here.
 * (Servings let be and dry trips to the water: measured again in 141 hours on 2026-12-23, round toys to a bowl.)
 * When a correction lands, measure again (robot.test.ts says how) and lower both.
 */
import { GATE_SWITCHES, gateValue, RELEASE_SWITCHES } from '../config/gates';
import { RELEASE_SET } from '../dev/releaseSet';
import { DOG_PACKS } from '../dogs/registry';
import { MOOD_IDS, resolveAction, type DogId, type DogPack } from '../dogs/types';
import { FOOD_IDS, ITEM_IDS, TOY_IDS, WANT_IDS, type ToyId } from '../game/ids';
import type { Arrangement } from '../game/items';
import { applyEvents } from '../save/apply';
import { emptySave } from '../save/schema';
import type { Save } from '../save/types';
import { buildLayout, destinations } from '../scenes/home/arrangement';
import { fitFarFraming, fitNearFraming, followFraming } from '../scenes/home/camera';
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { homeFor } from '../scenes/home/roomSize';
import { clearance, footprint, FOOTPRINT_GAP_M, HEAD_DOWN, headSpace, passingSpace, spine, type Footprint, type Placed } from './footprint';
import { angleDelta, distance, headingTo } from './math';
import { mealPoint, propExit, standOff } from './navigation';
import { viewerPoint } from './plan';
import { nextRandom, streamSeed } from './rng';
import type { SimDog, SimWorld } from './state';
import { SIM_DT, SIM_HZ, WANT_CAP, type Intent, type PetRegion, type SimContext, type SimEvent, type TossCamera, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

// --- The home it plays in ---

export type Switches = Readonly<Record<string, string>>;

const settled = GATE_SWITCHES.map(({ key }) => [key, gateValue(key, false)] as const);
const TODAY: Switches = Object.fromEntries(settled);
/** The home before the January release: the usual room, no shop, nothing to arrange, and petting in the room. */
const DECEMBER: Switches = {
  ...TODAY, 'economy.wallet': 'off', 'economy.shop': 'off', 'home.arrange': 'off', 'home.room': 'today', 'home.closeUp': 'room',
};

/** Every option of every open switch that is not today's, as `key=option`. */
export const SINGLES: readonly string[] = GATE_SWITCHES.filter((s) => !s.decided)
  .flatMap((s) => s.options.filter((o) => o.id !== s.provisional).map((o) => `${s.key}=${o.id}`));

/** One switch at one of its options, today's included. */
function choice(name: string): Switches {
  const [key, option] = name.split('=') as [string, string | undefined];
  if (option === undefined || !GATE_SWITCHES.some((s) => s.key === key && s.options.some((o) => o.id === option))) {
    throw new Error(`Unknown switch set: ${name}. Use today, december, jan3, all, each or key=option, joined with + to add to a set.`);
  }
  return { [key]: option };
}

/**
 * `today`, `december` (today's game before the January set), `jan3` (the January set), `all` (every release switch on), `each` (one switch, a new one each seed) or
 * `key=option`. A choice joined on with + goes on top of the set before it, as in `all+home.room=today`.
 */
export function switchesFor(name: string, seed: number): { readonly name: string; readonly values: Switches } {
  const plus = name.lastIndexOf('+');
  if (plus > 0) return { name, values: { ...switchesFor(name.slice(0, plus), seed).values, ...choice(name.slice(plus + 1)) } };
  if (name === 'each') return switchesFor(SINGLES[seed % SINGLES.length] as string, seed);
  if (name === 'today') return { name, values: TODAY };
  if (name === 'december') return { name, values: DECEMBER };
  if (name === 'jan3') return { name, values: { ...TODAY, ...RELEASE_SET } };
  if (name === 'all') return { name, values: { ...TODAY, ...Object.fromEntries(RELEASE_SWITCHES.map((s) => [s.key, s.recommended])) } };
  return { name, values: { ...TODAY, ...choice(name) } };
}

/** Seeded draws from a stream of its own, so the dogs' streams are never touched. */
export function draws(seed: number, key: string) {
  let s = streamSeed(seed >>> 0, key);
  const draw = (): number => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
  const between = (lo: number, hi: number): number => lo + (hi - lo) * draw();
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(draw() * items.length)] as T;
  return { draw, between, pick };
}

/** One to three pieces from the shop or the room, each somewhere it may stand. */
function arranged(seed: number, packs: readonly DogPack[], features: SimContext['features'], base: HomeLayout): HomeLayout {
  const { between, pick } = draws(seed, 'robot:room');
  const owned = Object.fromEntries(ITEM_IDS.map((id) => [id, { count: 1 }]));
  const company = { owned, radii: packs.map((p) => p.radius) };
  let layout = base;
  let placed: Arrangement = [];
  for (let n = Math.floor(between(1, 4)); n > 0; n--) {
    const piece = pick([...ITEM_IDS, 'bed-1', 'bed-2', 'rug', 'toy-basket'] as const);
    if (placed.some((p) => p.piece === piece)) continue;
    const spots = destinations(base, { piece, copy: 1, turns: pick([0, 1] as const) }, { ...company, current: layout });
    if (spots.length === 0) continue;
    placed = [...placed, pick(spots)];
    layout = buildLayout(base, placed, company, features);
  }
  return layout;
}

/** Usually everyone is home; now and then one dog alone. The room and fetch practice follow the switches. */
export function robotHome(seed: number, switches: Switches): { readonly ctx: SimContext; readonly roster: readonly DogId[] } {
  const { draw, pick } = draws(seed, 'robot:home');
  const packs = draw() < 0.12 ? [pick(DOG_PACKS)] : DOG_PACKS;
  const { 'dogs.newMoods': newMoods, ...rest } = switches;
  const features: SimContext['features'] = {
    ...rest,
    ...(switches['play.fetchPractice'] === 'practice' ? { practice: Object.fromEntries(packs.map((p) => [p.id, draw()])) } : {}),
  };
  const base = homeFor(features);
  return {
    ctx: {
      packs: new Map(packs.map((p) => [p.id, p])), features, newMoods: newMoods === 'proposed',
      layout: switches['home.arrange'] === 'on' ? arranged(seed, packs, features, base) : base,
    },
    roster: packs.map((p) => p.id),
  };
}

// --- The player ---

/** What the player does next. The shell's robot turns the same choices into buttons and gestures. */
export type Play = (world: World) => readonly Intent[];

const REGIONS: readonly PetRegion[] = ['head', 'chin', 'back', 'back', 'belly', 'paws'];
/** The cover and open screens of a folding phone, an ordinary phone, and a desktop window. */
const SCREENS = [0.39, 0.46, 0.8, 1.6] as const;

/**
 * One person at the phone: a hello to everyone, then something every 4 to 14 seconds, now and then a
 * flurry of quick taps, and now and then a minute or more just watching. Strokes have a real start,
 * moves and end (a few lose their end, as when the screen turns), and a toss is judged in the view on
 * the player's screen.
 */
export function robotPlayer(seed: number, ctx: SimContext, roster: readonly DogId[]): Play {
  const { draw, between, pick } = draws(seed, 'robot:player');
  const aspect = pick(SCREENS);
  const near = fitNearFraming(aspect, ctx.layout), far = fitFarFraming(aspect, ctx.layout);
  const { floor } = ctx.layout;
  const waiting: { readonly tick: number; readonly intent: Intent }[] = roster.map((dog) => ({ tick: 0, intent: { kind: 'call', dog } }));
  let next = Math.round(between(1, 8) * SIM_HZ), flurry = 0;

  const camera = (w: World): TossCamera => {
    const wide: TossCamera = { aspect, zoom: 1, pan: 0, lift: 0, goal: null };
    if (draw() < 0.7) return wide;
    const f = followFraming(near, far, aspect, ctx.layout, w.order.map((id) => {
      const { pos } = w.dogs[id]!;
      return { x: pos.x, z: pos.z, y: perchHeightAt(ctx.layout, pos), height: (ctx.packs.get(id) as DogPack).model.heightM };
    }));
    // Now and then the camera is still on its way out as the toy goes.
    return { aspect, ...f, goal: draw() < 0.3 ? { zoom: 1, pan: 0, lift: 0 } : null };
  };
  /** Adds what one action sends, from `at` on, and returns the tick it is over. */
  const act = (w: World, at: number): number => {
    const dog = pick(roster);
    const send = (intent: Intent, later = 0): number => {
      waiting.push({ tick: at + later, intent });
      return at + later;
    };
    const point = () => ({ x: between(floor.minX, floor.maxX), z: between(floor.minZ, floor.maxZ) });
    const choice = draw();
    if (choice < 0.26) {
      const region = pick(REGIONS), speed = between(0, 400), length = Math.round(between(1, 5) * SIM_HZ);
      // A slow stroke sends moves many times a second; a hand resting still, one a second.
      const every = speed < 40 ? SIM_HZ : 5;
      send({ kind: 'pet', dog, region, phase: 'start', strokeSpeed: speed });
      for (let t = every; t < length; t += every) {
        send({ kind: 'pet', dog, region: draw() < 0.05 ? pick(REGIONS) : region, phase: 'move', strokeSpeed: every === SIM_HZ ? 0 : speed * between(0.6, 1.4) }, t);
      }
      return draw() < 0.05 ? at + length : send({ kind: 'pet', dog, region, phase: 'end', strokeSpeed: speed }, length);
    }
    if (choice < 0.4) return send({ kind: 'call', dog });
    if (choice < 0.5) return send({ kind: 'tap-dog', dog });
    if (choice < 0.62) {
      send({ kind: 'care-open' });
      // Sometimes the picker is only looked at.
      return draw() < 0.15 ? at : send({ kind: 'serve-food', food: pick(FOOD_IDS) }, Math.round(between(0.5, 3) * SIM_HZ));
    }
    if (choice < 0.7) return send({ kind: 'serve-water' });
    if (choice < 0.89) {
      const aimed = ctx.features?.['play.dragToss'] === 'drag' && draw() < 0.5 ? point() : null;
      const to = aimed ?? { x: between(floor.minX, floor.maxX) * 0.6, z: between(floor.minZ * 0.5, 0.3) };
      return send({ kind: 'toss-toy', toy: pick(TOY_IDS), to, ...(aimed ? { aim: aimed } : {}), camera: camera(w) });
    }
    if (choice < 0.97) return send({ kind: 'tap-floor', at: point() });
    if (choice < 0.98) return send({ kind: 'attend', dog });
    for (const id of roster) send({ kind: 'call', dog: id });
    return at;
  };
  return (w) => {
    if (w.tick >= next) {
      const over = act(w, w.tick);
      if (flurry > 0) flurry--;
      else if (draw() < 0.08) flurry = Math.round(between(3, 9));
      const pause = flurry > 0 ? between(0.05, 1.2) : draw() < 0.07 ? between(40, 180) : between(4, 14);
      next = over + Math.max(1, Math.round(pause * SIM_HZ));
    }
    const now = waiting.filter((i) => i.tick <= w.tick);
    if (now.length === 0) return [];
    waiting.splice(0, waiting.length, ...waiting.filter((i) => i.tick > w.tick));
    return now.map((i) => i.intent);
  };
}

// --- The rules ---

export interface Step {
  readonly prev: SimWorld;
  readonly next: SimWorld;
  readonly events: readonly SimEvent[];
  readonly sent: readonly Intent[];
  readonly ctx: SimContext;
  /** The save before and after this step's care was counted. */
  readonly before: Save;
  readonly after: Save;
}
/** Gives a reading, and the dog it is about when there is one. */
type Say = (reading: number, dog?: DogId) => void;
type Follow = () => (step: Step, say: Say) => void;

export interface Rule {
  readonly name: string;
  readonly unit: string;
  /** The largest reading in the measured play. */
  readonly worst: number;
  /** A reading above this is reported. */
  readonly ceiling: number;
  /** Starts afresh for each run and reads every step of it. */
  readonly follow: Follow;
}

const packOf = (s: Step, id: DogId): DogPack => s.ctx.packs.get(id) as DogPack;
const placed = (d: SimDog, fp: Footprint): Placed => ({ pos: d.pos, heading: d.heading, footprint: fp });

/** A reading for each dog from this step and the one before. */
const eachDog = (read: (now: SimDog, was: SimDog, pack: DogPack, s: Step) => number): Follow => () => (s, say) => {
  for (const id of s.next.order) say(read(s.next.dogs[id]!, s.prev.dogs[id]!, packOf(s, id), s), id);
};

/** How long something about a dog has stayed the same: `key` names it, null when it is not so. */
const lasting = (key: (now: SimDog, was: SimDog, pack: DogPack, s: Step) => string | null): Follow => () => {
  const since = new Map<DogId, { readonly key: string; readonly t: number }>();
  return (s, say) => {
    for (const id of s.next.order) {
      const now = key(s.next.dogs[id]!, s.prev.dogs[id]!, packOf(s, id), s);
      const was = since.get(id);
      if (now === null) since.delete(id);
      else if (was?.key !== now) since.set(id, { key: now, t: s.next.t });
      else say(s.next.t - was.t, id);
    }
  };
};

/** Counts moments, and reads how many there were in the last ten minutes. */
const often = () => {
  let times: number[] = [];
  return (t: number, say: Say, dog?: DogId): void => {
    times = [...times.filter((was) => t - was < 600), t];
    say(times.length, dog);
  };
};

/** How long a dog has stayed within 10 cm of one place while `is` holds. A break shorter than half a second does not count. */
const inOnePlace = (is: (now: SimDog, s: Step) => boolean): Follow => () => {
  const since = new Map<DogId, { readonly pos: Vec2; readonly t: number; readonly last: number }>();
  return (s, say) => {
    for (const id of s.next.order) {
      const d = s.next.dogs[id]!, was = since.get(id), now = s.next.t, yes = is(d, s);
      if (was && distance(d.pos, was.pos) < 0.1 && (yes || now - was.last < 0.5)) {
        if (!yes) continue;
        since.set(id, { ...was, last: now });
        say(now - was.t, id);
      } else if (yes) since.set(id, { pos: d.pos, t: now, last: now });
      else since.delete(id);
    }
  };
};

/** How far two dogs come inside the gap they keep (3 cm, footprint.ts); past 0.03 one reaches into the other. */
const intoEachOther = (space: (pack: DogPack, d: SimDog) => Footprint): Follow => () => (s, say) => {
  const { order, dogs } = s.next;
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      const [a, b] = [dogs[order[i]!]!, dogs[order[j]!]!];
      say(FOOTPRINT_GAP_M - clearance(placed(a, space(packOf(s, a.id), a)), placed(b, space(packOf(s, b.id), b))), b.id);
    }
  }
};

const low = (d: SimDog): boolean => HEAD_DOWN.has(d.action);
const holds = (d: SimDog): boolean => d.holding !== null;

/** How far any part of a dog, its head included, reaches past the back or side walls. */
const pastTheWalls = eachDog((d, _was, pack, { ctx: { layout } }) => {
  const space = headSpace(pack, holds(d), low(d));
  const parts = [{ ends: spine(d.pos, d.heading, space), r: space.halfWidth }];
  if (space.head) parts.push({ ends: spine(d.pos, d.heading, { front: space.head.front, rear: 0, halfWidth: 0 }), r: space.head.halfWidth });
  return Math.max(...parts.flatMap(({ ends, r }) => ends.map((p) => Math.max(Math.abs(p.x) - layout.roomHalfWidth, layout.wallZ - p.z) + r)));
});

const offTheFloor = eachDog(({ pos }, _was, _pack, { ctx: { layout: { floor } } }) =>
  Math.max(floor.minX - pos.x, pos.x - floor.maxX, floor.minZ - pos.z, pos.z - floor.maxZ, 0));

/** How far inside a prop a dog stands where it may not: not on a perch or a hop, nor on the short glide to its meal. */
const insideAProp = eachDog(({ pos }, _was, pack, { ctx: { layout } }) => {
  if (propExit(pos, pack.radius, layout) === null) return 0;
  const depth = Math.max(...layout.obstacles.map((o) => o.r + pack.radius - distance(pos, o)));
  if (!pack.meal) return depth;
  const { reachM } = pack.meal;
  return Math.min(depth, ...(['food-bowl', 'water-bowl'] as const).map((id) => {
    const spot = layout.spots[id];
    const a = standOff(layout, spot, pack.radius, spot), b = mealPoint(layout, spot, reachM, spot);
    const glide: Footprint = { front: distance(a, b), rear: 0, halfWidth: 0 };
    return clearance({ pos: a, heading: headingTo(a, b), footprint: glide }, { pos, heading: 0, footprint: { front: 0, rear: 0, halfWidth: 0 } });
  }));
});

const finite = eachDog((d) => [d.pos.x, d.pos.z, d.heading, d.speed, d.attentive, d.actionStartedAt].filter((v) => !Number.isFinite(v)).length);
const steps = eachDog((d, was, pack) => distance(d.pos, was.pos) / SIM_DT - pack.walkSpeed * 1.9);
const turns = eachDog((d, was) => Math.abs(angleDelta(was.heading, d.heading)) / SIM_DT);
const moods = eachDog((d, _was, _pack, s) =>
  ((MOOD_IDS as readonly string[]).includes(d.mood) && (s.ctx.newMoods || (d.mood !== 'shy' && d.mood !== 'mischievous')) ? 0 : 1));
const wantsInRange = eachDog((d) => Math.max(...WANT_IDS.map((w) => (Number.isFinite(d.wants[w]) ? Math.max(-d.wants[w], d.wants[w] - WANT_CAP) : 1))));
/** Beyond the pack's own rate for the play time that passed: nothing rises when no time was played. */
const wantsRise = eachDog((d, was, pack, s) => Math.max(...WANT_IDS.map((w) => d.wants[w] - was.wants[w] - (pack.wantRates[w] / 60) * (s.next.t - s.prev.t))));

const everyoneHome: Follow = () => ({ prev, next }, say) => {
  say(prev.order.filter((id) => !next.dogs[id] || !next.order.includes(id)).length);
};

/** The most any earned count of any dog fell from one save to the next. */
export function earnedFell(before: Save, after: Save): number {
  if (before === after) return 0;
  return Math.max(0, ...Object.entries(before.dogs).flatMap(([id, was]) =>
    (['bond', 'meals', 'drinks', 'pets', 'plays'] as const).map((k) => was[k] - (after.dogs[id]?.[k] ?? 0))));
}
const earned: Follow = () => (s, say) => say(earnedFell(s.before, s.after));

/** Toys two dogs hold at once, or that a dog holds without the toy being with it, or no longer in the world. */
const oneMouthEach: Follow = () => ({ prev, next }, say) => {
  let wrong = 0;
  for (const id of TOY_IDS) {
    const by = next.order.filter((d) => next.dogs[d]!.holding === id);
    if ((prev.toys[id] && !next.toys[id]) || by.length > 1 || (by[0] && next.toys[id]?.heldBy !== by[0])) wrong++;
  }
  say(wrong);
};
/** Toys still marked as with a dog that no longer holds them: nobody can pick those up or toss them again. */
const setAside: Follow = () => {
  const count = often();
  return ({ prev, next }, say) => {
    const aside = (w: SimWorld, id: ToyId): DogId | null => {
      const by = w.toys[id]?.heldBy ?? null;
      return by !== null && w.dogs[by]?.holding !== id ? by : null;
    };
    for (const id of TOY_IDS) {
      const by = aside(next, id);
      if (by !== null && aside(prev, id) === null) count(next.t, say, by);
    }
  };
};
/** How far from the floor dogs walk on a toy lies once it is at rest. */
const toysInReach: Follow = () => ({ next, ctx: { layout: { floor } } }, say) => {
  for (const id of TOY_IDS) {
    const toy = next.toys[id];
    if (!toy || toy.heldBy || toy.inFlight) continue;
    const { x, z } = toy.pos;
    say(Number.isFinite(x + z) ? Math.max(floor.minX - x, x - floor.maxX, floor.minZ - z, z - floor.maxZ) : Infinity);
  }
};
const toysInTheAir: Follow = () => {
  const since = new Map<ToyId, number>();
  return ({ next }, say) => {
    for (const id of TOY_IDS) {
      if (!next.toys[id]?.inFlight) since.delete(id);
      else if (!since.has(id)) since.set(id, next.t);
      else say(next.t - since.get(id)!);
    }
  };
};

const bowls: Follow = () => ({ next: { bowls: b } }, say) => {
  const over = (v: number): number => (Number.isFinite(v) ? Math.max(-v, v - 1) : 1);
  say(Math.max(over(b.foodLeft), over(b.water), (b.food === null) === (b.foodLeft === 0) ? 0 : 1));
};
const oneAtABowl: Follow = () => ({ next }, say) => {
  const at = (kind: 'food' | 'water', stage: string): number =>
    next.order.filter((id) => { const r = next.dogs[id]!.mind.routine; return r.kind === kind && r.stage === stage; }).length;
  say(Math.max(at('food', 'eat'), at('water', 'drink')));
};

/**
 * From a call to its greeting, its game of keep-away, or the dog there beside the player. A stroke or a
 * later request takes its place. `unanswered` counts the calls a dog turned from before any of those.
 */
const callAnswered = (unanswered: boolean): Follow => () => {
  const asked = new Map<DogId, number>(), count = often();
  return ({ prev, next, events, sent }, say) => {
    for (const i of sent) if (i.kind === 'call' && next.dogs[i.dog] && !asked.has(i.dog)) asked.set(i.dog, prev.t);
    for (const [id, at] of asked) {
      const d = next.dogs[id]!, r = d.mind.routine;
      const answered = events.some((e) => (e.kind === 'greet' || (e.kind === 'habit' && e.habit === 'keep-away')) && e.dog === id) ||
        (r.kind === 'player' && r.stage === 'stay');
      const another = d.petting !== null || r.kind === 'food' || r.kind === 'beg' || (r.kind === 'toy' && r.tossed === true) || (r.kind === 'water' && r.pouredAt !== undefined);
      const coming = r.kind === 'player' && r.stage === 'go';
      if (!unanswered) say(next.t - at, id);
      else if (!answered && !another && !coming) count(next.t, say, id);
      if (answered || another || !coming) asked.delete(id);
    }
  };
};
/** From a toss to the toy setting off (its squeak), the line for no room, or a dog picking that toy up. */
const tossAnswered = (silent: boolean): Follow => () => {
  const asked = new Map<ToyId, number[]>();
  return ({ prev, next, events, sent }, say) => {
    for (const i of sent) {
      // A toy in a dog's mouth stays there, and the picker shows it.
      if (i.kind === 'toss-toy' && !prev.toys[i.toy]?.heldBy) asked.set(i.toy, [...(asked.get(i.toy) ?? []), prev.t]);
    }
    let answers = events.filter((e) => e.kind === 'cue' && e.cue === 'squeak' && e.dog === null).length;
    for (const [toy, times] of asked) {
      const now = next.toys[toy]?.asked;
      const left = now ? 1 + (now.more?.length ?? 0) : 0;
      if (!silent && times.length > 0) say(next.t - times[0]!);
      if (left >= times.length) continue;
      const answered = times.splice(0, times.length - left).length;
      if (events.some((e) => e.kind === 'pickup' && e.toy === toy)) continue;
      const said = events.filter((e) => e.kind === 'no-room' && e.toy === toy).length;
      const flew = Math.min(answers, answered - said);
      answers -= flew;
      if (silent) say(answered - said - flew);
    }
  };
};
/**
 * From a serving to its first mouthful. A new serving takes the place of the one before. `letBe` counts
 * the servings nobody was coming for any more before a first mouthful, unless the player had just asked
 * for something else.
 */
const servingAnswered = (letBe: boolean): Follow => () => {
  const count = often();
  let at: number | null = null;
  return ({ prev, next, events, sent }, say) => {
    if (sent.some((i) => i.kind === 'serve-food')) at = prev.t;
    if (at === null) return;
    const coming = next.order.some((id) => { const m = next.dogs[id]!.mind; return m.routine.kind === 'food' || m.pendingServing; });
    const eaten = events.some((e) => e.kind === 'eat');
    if (!letBe) say(next.t - at);
    else if (!eaten && !coming && sent.every((i) => i.kind === 'pet')) count(next.t, say);
    if (eaten || !coming) at = null;
  };
};
/** Trips to the water that ended by themselves before a sip. */
const dryTrips: Follow = () => {
  const count = often();
  return ({ prev, next }, say) => {
    for (const id of next.order) {
      const was = prev.dogs[id]!.mind.routine, d = next.dogs[id]!;
      if (was.kind === 'water' && !was.started && d.mind.routine.kind === 'idle' && !d.petting) count(next.t, say, id);
    }
  };
};
const strokeAnswered: Follow = () => ({ prev, next, events, sent }, say) => {
  for (const i of sent) {
    if (i.kind !== 'pet' || i.phase !== 'start' || !next.dogs[i.dog] || prev.dogs[i.dog]?.petting) continue;
    say(events.some((e) => (e.kind === 'petted' || (e.kind === 'habit' && e.habit === 'paw-grumble')) && e.dog === i.dog) ? 0 : 1, i.dog);
  }
};

const GAITS: ReadonlySet<string> = new Set(['walk', 'trot', 'carry']);
const MOVING_MPS = 0.02;
const awayFromViewer = (d: SimDog, layout: HomeLayout): number =>
  (Math.abs(angleDelta(headingTo(d.pos, viewerPoint(layout)), d.heading)) * 180) / Math.PI;

export const RULES: readonly Rule[] = [
  { name: 'everyone stays home', unit: 'dogs', worst: 0, ceiling: 0, follow: everyoneHome },
  { name: 'positions and headings are numbers', unit: 'values', worst: 0, ceiling: 0, follow: finite },
  { name: 'on the floor of the room', unit: 'm outside', worst: 0, ceiling: 0, follow: offTheFloor },
  { name: 'clear of the walls', unit: 'm past', worst: 0.085, ceiling: 0.1, follow: pastTheWalls },
  { name: 'clear of the furniture', unit: 'm inside', worst: 0.0426, ceiling: 0.05, follow: insideAProp },
  { name: 'bodies apart', unit: 'm into the gap', worst: 0, ceiling: 0.005, follow: intoEachOther((p, d) => footprint(p, holds(d))) },
  { name: 'heads apart', unit: 'm into the gap', worst: 0.0539, ceiling: 0.07, follow: intoEachOther((p, d) => headSpace(p, holds(d), low(d))) },
  { name: 'coats apart', unit: 'm into the gap', worst: 0.248, ceiling: 0.26, follow: intoEachOther((p, d) => passingSpace(p, holds(d), low(d))) },
  { name: 'moves no faster than a trot', unit: 'm/s over', worst: 0.0000603, ceiling: 0.0001, follow: steps },
  { name: 'turns calmly', unit: 'rad/s', worst: 4.5, ceiling: 4.51, follow: turns },
  { name: 'moods are approved ones', unit: 'moods', worst: 0, ceiling: 0, follow: moods },
  { name: 'wants stay mild', unit: 'outside', worst: 0, ceiling: 0, follow: wantsInRange },
  { name: 'wants rise only with play', unit: 'over its rate', worst: 0, ceiling: 1e-9, follow: wantsRise },
  { name: 'earned counts only grow', unit: 'fell', worst: 0, ceiling: 0, follow: earned },
  { name: 'each toy with one dog at most', unit: 'toys', worst: 0, ceiling: 0, follow: oneMouthEach },
  { name: 'toys can always be played with', unit: 'toys set aside in ten minutes', worst: 0, ceiling: 0, follow: setAside },
  { name: 'toys rest within reach', unit: 'm past the floor', worst: 0.239, ceiling: 0.25, follow: toysInReach },
  { name: 'toys come down', unit: 's in the air', worst: 5.59, ceiling: 7, follow: toysInTheAir },
  { name: 'bowls between empty and full', unit: 'outside', worst: 0, ceiling: 0, follow: bowls },
  { name: 'one dog at a bowl', unit: 'dogs', worst: 1, ceiling: 1, follow: oneAtABowl },
  { name: 'a call is answered', unit: 's', worst: 50, ceiling: 62, follow: callAnswered(false) },
  { name: 'a called dog comes', unit: 'calls unanswered in ten minutes', worst: 6, ceiling: 7, follow: callAnswered(true) },
  { name: 'a toss is answered', unit: 's', worst: 6.39, ceiling: 8, follow: tossAnswered(false) },
  { name: 'no toss goes without a word', unit: 'tosses', worst: 0, ceiling: 0, follow: tossAnswered(true) },
  { name: 'a serving is enjoyed', unit: 's', worst: 150, ceiling: 180, follow: servingAnswered(false) },
  { name: 'a serving is not let be', unit: 'servings let be in ten minutes', worst: 3, ceiling: 6, follow: servingAnswered(true) },
  { name: 'trips to the water end in a sip', unit: 'dry trips in ten minutes', worst: 4, ceiling: 6, follow: dryTrips },
  { name: 'a stroke is answered at once', unit: 'strokes', worst: 0, ceiling: 0, follow: strokeAnswered },
  { name: 'one routine at a time ends', unit: 's', worst: 50, ceiling: 61, follow: lasting((d) => `${d.mind.routine.kind} ${d.mind.routine.until}`) },
  { name: 'no routine runs past its end', unit: 's past', worst: 0, ceiling: 0.02, follow: eachDog((d, _was, _pack, s) => s.next.t - d.mind.routine.until) },
  { name: 'a toy is set down again', unit: 's held', worst: 55.4, ceiling: 65, follow: lasting((d) => d.holding) },
  { name: 'held up on the way', unit: 's', worst: 90.7, ceiling: 110, follow: eachDog((d) => d.mind.stuck?.seconds ?? 0) },
  { name: 'held in a turn', unit: 's', worst: 4.02, ceiling: 4.1, follow: eachDog((d) => d.mind.turnHeldFor) },
  { name: 'never walks on the spot', unit: 's', worst: 0.49, ceiling: 0.55, follow: lasting((d, was) =>
    (GAITS.has(d.action) && d.pos.x === was.pos.x && d.pos.z === was.pos.z && d.heading === was.heading ? d.action : null)) },
  { name: 'one-shots end', unit: 's', worst: 3, ceiling: 3.1, follow: lasting((d) => (d.mind.body.gesture ? `${d.mind.body.gesture} ${d.actionStartedAt}` : null)) },
  { name: 'one-shots get their turn', unit: 's waiting', worst: 2.99, ceiling: 3.6, follow: lasting((d) => d.mind.body.queue[0] ?? null) },
  { name: 'sitting down and getting up end', unit: 's', worst: 3, ceiling: 3.1, follow: lasting((d) => (d.posturePhase === 'enter' || d.posturePhase === 'exit' ? `${d.posture} ${d.posturePhase}` : null)) },
  { name: 'a stroke ends when the hand lifts', unit: 's after', worst: 2.5, ceiling: 2.55, follow: eachDog((d, _was, _pack, s) => (d.petting ? s.next.t - d.mind.petInputAt : 0)) },
  { name: 'standing still facing away', unit: 's', worst: 111, ceiling: 135, follow: inOnePlace((d, s) => d.posture === 'stand' && awayFromViewer(d, s.ctx.layout) > 110) },
  { name: 'gets somewhere when it steps', unit: 's', worst: 79.3, ceiling: 95, follow: inOnePlace((d) => d.posture === 'stand' && d.speed >= MOVING_MPS) },
  { name: 'moves on before long', unit: 's standing in one place', worst: 159, ceiling: 190, follow: inOnePlace((d) => d.posture === 'stand' && !d.petting) },
  { name: 'rests facing the room', unit: 'degrees from the viewer', worst: 109.4, ceiling: 112, follow: eachDog((d, _was, _pack, s) =>
    (d.posture !== 'stand' && d.posturePhase === 'hold' && !d.petting ? awayFromViewer(d, s.ctx.layout) : 0)) },
  { name: 'actions are ones the pack has', unit: 'actions', worst: 0, ceiling: 0, follow: eachDog((d, _was, pack) => (resolveAction(pack, d.action) === d.action && pack.actions[d.action] ? 0 : 1)) },
];

// --- A run ---

export interface Reading { readonly value: number; readonly tick: number; readonly dog?: DogId; readonly doing: string }
export interface Finding extends Reading { readonly rule: string; readonly unit: string; readonly ceiling: number }

/** What a dog was busy with at a reading, in the brain's own words. */
function doing(world: SimWorld, dog: DogId | undefined): string {
  if (dog === undefined || !world.dogs[dog]) return '';
  const { action, posture, mind: { routine } } = world.dogs[dog];
  return `${routine.kind}${'stage' in routine ? ` ${routine.stage}` : ''}, ${posture}, ${action}`;
}

/** Reads every rule at every step it is shown, and keeps the largest readings and the first time each was not kept. */
export function watchRules(rules: readonly Rule[] = RULES) {
  const readers = rules.map((rule) => ({ rule, read: rule.follow() }));
  const worst = new Map<string, Reading>();
  const findings: Finding[] = [];
  return {
    worst: worst as ReadonlyMap<string, Reading>,
    findings,
    see(s: Step): void {
      for (const { rule, read } of readers) {
        read(s, (value, dog) => {
          const was = worst.get(rule.name);
          if (was && value <= was.value) return;
          const reading: Reading = { value, tick: s.next.tick, dog, doing: doing(s.next, dog) };
          worst.set(rule.name, reading);
          if (value <= rule.ceiling) return;
          // The step it was first not kept, with the largest reading it went on to.
          const at = findings.findIndex((f) => f.rule === rule.name);
          if (at < 0) findings.push({ ...reading, rule: rule.name, unit: rule.unit, ceiling: rule.ceiling });
          else findings[at] = { ...findings[at]!, value };
        });
      }
    },
  };
}

export interface RobotOptions {
  readonly seed: number;
  /** A set or a single switch, as switchesFor reads it. */
  readonly switches: string;
  readonly seconds: number;
  readonly rules?: readonly Rule[];
  /** The whole-run proof plays a world with one thing changed. */
  readonly step?: typeof stepWorld;
}

export interface RobotRun {
  readonly seed: number;
  readonly switches: string;
  readonly seconds: number;
  readonly worst: ReadonlyMap<string, Reading>;
  readonly findings: readonly Finding[];
  readonly world: World;
  readonly save: Save;
  readonly played: number;
}

/** One seeded run, a stretch at a time, so a long one can let the test runner breathe. */
export function startRobot(o: RobotOptions): { readonly more: (steps: number) => boolean; readonly result: () => RobotRun } {
  const { name, values } = switchesFor(o.switches, o.seed);
  const { ctx, roster } = robotHome(o.seed, values);
  const play = robotPlayer(o.seed, ctx, roster);
  const step = o.step ?? stepWorld;
  const watch = watchRules(o.rules);
  const total = Math.round(o.seconds * SIM_HZ);
  let world = createWorld(ctx, { seed: o.seed, roster }) as SimWorld;
  let save: Save = emptySave('robot', 'robot', 0);
  let played = 0, stopped = false;
  return {
    more(count) {
      for (let i = 0; i < count && played < total && !stopped; i++) {
        try {
          const sent = play(world);
          const next = step(world, sent, ctx) as SimWorld;
          const after = applyEvents(save, next.events, 0);
          watch.see({ prev: world, next, events: next.events, sent, ctx, before: save, after });
          world = next;
          save = after;
          played++;
        } catch (error) {
          stopped = true;
          watch.findings.push({ rule: 'every step finishes', unit: 'step', ceiling: 0, value: 1, tick: world.tick + 1, doing: String(error) });
        }
      }
      return played < total && !stopped;
    },
    result: () => ({ seed: o.seed, switches: name, seconds: o.seconds, worst: watch.worst, findings: watch.findings, world, save, played }),
  };
}

export function robotRun(o: RobotOptions): RobotRun {
  const run = startRobot(o);
  run.more(Infinity);
  return run.result();
}

const PLACES = ['first', 'second', 'third'];
const short = (v: number): string => String(Number(v.toPrecision(3)));

/** One line for each finding: its seed, step and rule, and how to play it again. Dogs go by their place at home. */
export function report(run: Pick<RobotRun, 'seed' | 'switches' | 'seconds' | 'findings' | 'world'>, file = 'src/sim/robot.test.ts'): readonly string[] {
  const about = (f: Finding): string => (f.dog === undefined ? 'the room' : `the ${PLACES[run.world.order.indexOf(f.dog)] ?? 'next'} dog`);
  return run.findings.map((f) =>
    `robot: seed ${run.seed}, switches ${run.switches}, step ${f.tick} (${(f.tick / SIM_HZ).toFixed(1)} s), ${about(f)}: "${f.rule}" read ${short(f.value)} ${f.unit}, ` +
    `at most ${short(f.ceiling)} expected${f.doing ? ` (${f.doing})` : ''}. Play it again: ` +
    `ROBOT_SEED=${run.seed} ROBOT_SWITCHES=${run.switches} ROBOT_SESSION=${run.seconds} npx vitest run ${file}`);
}
