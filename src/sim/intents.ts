/**
 * What the player does (Intents) and what the dogs notice (Stimuli). Intents change bowls,
 * toys and the dogs' routines; a call always gets a response. Stimuli give distractible
 * dogs (low focus) a chance to drop what they are doing; focused dogs finish their task, and a
 * food-loving dog at its bowl hardly notices anything at all. A call, tap or stroke is the player
 * reaching out to that dog (Mind.attendedAt), and pack habits answer some of these moments.
 */
import { isFoodId, isToyId, type FoodId, type ToyId } from '../game/ids';
import { activeHabit, type DogId, type DogPack } from '../dogs/types';
import { perchHeightAt } from '../scenes/home/layout';
import { begReady, isNewSpot, keepAwayReady, shyReady, startApproach, startBeg, startKeepAway, withSpot } from './habits';
import { viewerFrom, wakeSeconds } from './body';
import { ahead, angleDelta, clamp, distance, forwardOf, headingTo, isFiniteVec } from './math';
import { reachablePoint, settlePoint, standOff } from './navigation';
import { recordCare, stablePosture, startFood, startLook, startPlayer, startToy, startWater, toward, TURN_BACK_S, WATCH_YAW_RAD, withinWatch, type Scratch } from './plan';
import { fetchOdds } from './practice';
import { nextRandom } from './rng';
import { liftHand, settleWithPlayer, sitsDuringVisit, tuckedDuringVisit } from './routines';
import type { Mind, Routine, SimDog } from './state';
import { flightSeconds, rollSeconds } from './tossArc';
import { floorMotion, lyingToys, rearsUp, tossBody, tossPath } from './tossPath';
import { SIGHT_AFTER_S } from './toyBodies';
import { SIM_HZ, type Intent, type LookTarget, type SimContext, type TossCamera, type ToyState, type Vec2 } from './types';

export interface Stimulus {
  readonly kind: 'toy' | 'call' | 'move';
  readonly at: Vec2;
  /** The dog the stimulus is about (called or moving); it does not distract itself. */
  readonly source: DogId | null;
  readonly toy: ToyId | null;
}

export interface IntentEnv {
  readonly ctx: SimContext;
  readonly now: number;
  readonly order: readonly DogId[];
  readonly dogs: Record<DogId, SimDog>;
  readonly scratch: Scratch;
  readonly stimuli: Stimulus[];
}

/** A hand that comes just as a close visit ends carries it on. */
const STAY_GRACE_S = 0.5;
const TAP_BOOST = 0.03;
/** The game opens by calling every dog over in its first step (shell/game.ts startWorld). */
const OPENING_STEP_S = 1 / SIM_HZ;
/** paw-grumble: the paw stays tucked away this long, so the stroke that found it gets one grumble. */
const PAW_TUCK_S = 6;
/**
 * paw-grumble: told at most once in this long. Between times, and for a dog lying down or napping,
 * a stroke on the back paws is simply a stroke along the back, answered as warmly as any other.
 */
const PAW_GRUMBLE_GAP_S = 300;
/**
 * The player reaching out to this dog (a call, tap or stroke, a toy tossed for it, food it comes
 * for): it now feels attended to, and any unanswered attention-barks are behind it. Play it chose
 * for itself does not count.
 */
const attended = (now: number): Partial<Mind> => ({ attendedAt: now, asks: 0 });

/**
 * The player reaching out to a dog (a call, a tap on it, a stroke) always gets the same warm answer:
 * a shy or puzzled moment gives way at once, and a shy look from where it stands ends, so it comes
 * closer, curious.
 */
function warmed(dog: SimDog, now: number): Partial<Mind> {
  const hold = dog.mind.moodHold;
  const cool = hold !== null && hold.until > now && (hold.mood === 'shy' || hold.mood === 'puzzled');
  const r = dog.mind.routine;
  return {
    ...(cool ? { moodHold: null } : {}),
    ...(r.kind === 'approach' && r.stage === 'watch' ? { routine: { ...r, stage: 'near' as const } } : {}),
  };
}

/** Slow strokes feel best: up to about 120 px/s is ideal, very fast swipes count a little. */
export const strokeQuality = (pxPerSecond: number): number =>
  Number.isFinite(pxPerSecond) ? clamp(1 - (Math.abs(pxPerSecond) - 120) / 900, 0.2, 1) : 0.5;

const largestRadius = (e: IntentEnv): number => Math.max(0.05, ...e.order.map((id) => packOf(e, id).radius));

const packOf = (e: IntentEnv, id: DogId): DogPack => e.ctx.packs.get(id) as DogPack;

function update(e: IntentEnv, id: DogId, patch: Partial<Omit<SimDog, 'mind'>>, mind: Partial<Mind> = {}): void {
  const dog = e.dogs[id];
  e.dogs[id] = { ...dog, ...patch, mind: { ...dog.mind, ...mind } };
}

/** Busy in a way a fleeting interest should not cut: being petted, carrying a toy, answering a call, a game of chase. */
function engaged(dog: SimDog): boolean {
  const r = dog.mind.routine;
  return dog.petting !== null || dog.holding !== null || (r.kind === 'player' && r.called && r.stage === 'go') || r.kind === 'dodge';
}

/** On its way over for the opening hello, called in the first step and not reached out to again since. */
function comingToSayHello({ mind: { routine: r, attendedAt } }: SimDog): boolean {
  return r.kind === 'player' && r.called && r.stage === 'go' && attendedAt <= OPENING_STEP_S;
}

/** A new serving replaces the previous one, including any interest held through a greeting. */
function serveFood(e: IntentEnv, food: FoodId): void {
  const { scratch, ctx, now } = e;
  scratch.bowls = { ...scratch.bowls, food, foodLeft: 1 };
  scratch.events.push({ kind: 'cue', dog: null, cue: 'bowl' });
  const scores = e.order.map((id) => {
    const pack = packOf(e, id);
    const score = pack.personality.foodDrive * 0.6 + e.dogs[id].wants.snack + (food === pack.preferences.favouriteFood ? 0.3 : 0);
    return { id, score };
  });
  // When everyone's just eaten, the keenest still comes. A dog already at the bowl
  // considers the new serving afresh, including its sniff, even when its snack want is low.
  const keenest = scores.reduce((best, dog) => dog.score > best.score ? dog : best, scores[0]);
  for (const { id, score } of scores) {
    const dog = e.dogs[id];
    const { radius, preferences } = packOf(e, id);
    const stillThere = dog.mind.ateServing && distance(dog.pos, standOff(ctx.layout, ctx.layout.spots['food-bowl'], radius, dog.pos)) <= radius;
    const comes = score > 0.35 || id === keenest.id || stillThere || dog.mind.routine.kind === 'food';
    const pendingServing = comes && engaged(dog);
    // A dog already waiting for a taste gets first turn at its favourite.
    // Leave a dog already heading for the bowl, sniffing or eating its place.
    if (scratch.eater === null && comes && !pendingServing && dog.mind.routine.kind === 'beg' && food === preferences.favouriteFood) {
      scratch.eater = id;
    }
    update(e, id, {}, {
      ateServing: false, pendingServing,
      ...(comes && !pendingServing ? { routine: startFood(now), ...attended(now) } : {}),
    });
  }
}

/** Let a greeting, stroke or toy in the mouth finish first. Only the current serving can wait. */
export function resumeServings(e: IntentEnv): void {
  const { now, scratch } = e;
  for (const id of e.order) {
    const dog = e.dogs[id];
    if (!dog.mind.pendingServing) continue;
    const { body, ateServing } = dog.mind;
    if (scratch.bowls.food === null || scratch.bowls.foodLeft <= 0 || ateServing) {
      update(e, id, {}, { pendingServing: false });
      continue;
    }
    // If another dog already has the bowl, wait here. Only set off if it becomes
    // available with food still in it, leaving the other dog room for its meal.
    if (scratch.eater !== null && scratch.eater !== id) continue;
    if (!engaged(dog) && !(body.gesture && body.until > now) && body.queue.length === 0) {
      update(e, id, {}, { pendingServing: false, routine: startFood(now), ...attended(now) });
    }
  }
}

/** A sniff and the first bite belong together, including the step the eat loop begins. */
function beforeFirstBite(dog: SimDog): boolean {
  const r = dog.mind.routine;
  return r.kind === 'food' && (r.stage === 'sniff' || (r.stage === 'eat' && !dog.mind.ateServing));
}

/** A dog that cares about food finishes its meal before anything else. */
function absorbedInMeal(dog: SimDog, pack: DogPack): boolean {
  const r = dog.mind.routine;
  return r.kind === 'food' && r.stage === 'eat' && pack.personality.foodDrive >= 0.5;
}

function closeUp(ctx: SimContext): boolean {
  const view = ctx.features?.['home.closeUp'];
  return view === 'close-up' || view === 'close-up-expressions';
}

export function applyIntent(e: IntentEnv, intent: Intent): void {
  const { now, scratch, ctx } = e;
  switch (intent.kind) {
    case 'call': {
      const dog = e.dogs[intent.dog];
      if (!dog) return;
      e.stimuli.push({ kind: 'call', at: ctx.layout.player, source: dog.id, toy: null });
      // keep-away: holding a toy, a dog with the habit answers by trotting off with it, to be caught.
      if (keepAwayReady(dog, packOf(e, dog.id))) {
        keepAway(e, dog);
        return;
      }
      // Always the same warm answer, however long it has been since the player last reached out.
      const r = dog.mind.routine;
      const routine = r.kind === 'player' && r.stage === 'stay'
        ? { ...r, called: true, stageUntil: now + 6, until: now + 8 }
        : startPlayer(now, true);
      // Come when called, then return to a serving that was just being sniffed.
      update(e, dog.id, {}, {
        ...warmed(dog, now), routine, glance: { at: 'player', until: now + 1.5 }, ...attended(now),
        pendingServing: dog.mind.pendingServing || beforeFirstBite(dog),
        // (Where it stepped off a toy no longer does for its place with the player: plan.ts steppedOffAt.)
        offFrom: null,
      });
      return;
    }
    case 'attend':
    case 'tap-dog': {
      const entry = intent.kind === 'attend';
      const dog = e.dogs[intent.dog];
      if (!dog || (entry && !closeUp(ctx))) return;
      const pack = packOf(e, dog.id);
      if (!closeUp(ctx) && keepAwayReady(dog, pack)) {
        keepAway(e, dog);
        return;
      }
      // A tap is always met warmly (a napping dog wakes brightly), however long it has been. A warm
      // moment already showing (a greeting, a proud drop) carries on; anything else gives way to happy.
      const warm = warmed(dog, now);
      // A dog already getting up for a bowl, a call or play keeps its destination.
      const r = dog.mind.routine;
      const napping = stablePosture(dog) === 'nap' && (r.kind === 'rest' || r.kind === 'idle' || r.kind === 'look');
      // Keep the quiet response for two seconds after the dog gets up, right where it is.
      const until = now + wakeSeconds(dog, pack, now) + 2;
      const running = 'moodHold' in warm ? null : dog.mind.moodHold;
      const hold = running && running.until > now ? running : { mood: 'happy' as const, until };
      // Entry may come alongside a tap in either order. Only the tap earns its usual boost.
      update(e, dog.id, entry ? {} : { attentive: Math.min(1, dog.attentive + TAP_BOOST) }, {
        ...warm,
        ...(entry ? settleWithPlayer(dog, now) : napping ? { routine: { kind: 'look', at: 'player', wake: true, until } } : {}),
        glance: { at: 'player', until },
        wagUntil: Math.max(dog.mind.wagUntil, until - 0.5),
        moodHold: hold,
        ...attended(now),
      });
      return;
    }
    case 'pet': {
      const dog = e.dogs[intent.dog];
      if (!dog) return;
      // Only while its stay lasts, or just as it ends: long after a visit a stroke in the room is one like any other.
      // (Later in the close view the shell asks for the stay again, shell/game.ts.)
      const close = (dog.mind.closeUntil ?? -Infinity) + STAY_GRACE_S > now && closeUp(ctx);
      const tucked = tuckedDuringVisit(dog, now);
      const clearTuck = dog.mind.tuckedTouch ? { tuckedTouch: false } : {};
      if (intent.phase === 'end') {
        // A trailing pointer-up alone cannot start a stay or replace a new request.
        const lift = close && (dog.petting || tucked);
        update(e, dog.id, { petting: null }, { strokeCounted: false, ...clearTuck, ...(lift ? liftHand(dog, now) : {}) });
        return;
      }
      // An uninterrupted stroke can pause at a tucked paw, then continue along the back.
      // Count its first accepted contact, even if that comes after the starting touch.
      const counted = intent.phase === 'move' && dog.mind.strokeCounted;
      let region = intent.region;
      if (region === 'paws' && activeHabit(packOf(e, dog.id), 'paw-grumble')) {
        const at = dog.mind.pawGrumbledAt;
        // Keep the visit going without interrupting the sit or counting another stroke.
        if (at >= 0 && now - at < PAW_TUCK_S && dog.petting === null && intent.phase === 'move') {
          if (close && tucked) update(e, dog.id, {}, liftHand(dog, now));
          return;
        }
        const posture = stablePosture(dog);
        if ((at < 0 || now - at >= PAW_GRUMBLE_GAP_S) && (posture === 'stand' || posture === 'sit')) {
          pawGrumble(e, dog, counted, close);
          return;
        }
        region = 'back';
      }
      const quality = strokeQuality(intent.strokeSpeed);
      const touch = { ...warmed(dog, now), ...clearTuck, ...(close ? settleWithPlayer(dog, now) : {}) };
      if (dog.petting === null) {
        update(e, dog.id, { petting: { region, since: now } }, {
          ...touch, petInputAt: now, strokeQuality: quality, strokeCounted: true, ...attended(now),
        });
        scratch.events.push({ kind: 'petted', dog: dog.id, region });
        recordCare(scratch, dog.id, 'pet', !counted);
        scratch.events.push({ kind: 'cue', dog: dog.id, cue: 'pat' });
        return;
      }
      update(e, dog.id, { petting: { region, since: dog.petting.since } }, {
        ...touch, petInputAt: now, strokeQuality: dog.mind.strokeQuality * 0.8 + quality * 0.2, ...attended(now),
      });
      return;
    }
    case 'care-open': {
      // begging: a food-loving dog comes to sit by the player, looking up, until it is fed.
      for (const id of e.order) {
        const dog = e.dogs[id];
        if (!begReady(dog, packOf(e, id))) continue;
        if (dog.mind.routine.kind !== 'beg') scratch.events.push({ kind: 'habit', dog: id, habit: 'begging' });
        update(e, id, {}, { routine: startBeg(now), offFrom: null, glance: { at: 'player', until: now + 1.5 } });
      }
      return;
    }
    case 'serve-food': {
      if (isFoodId(intent.food)) serveFood(e, intent.food);
      return;
    }
    case 'serve-water': {
      const alreadyFull = scratch.bowls.water === 1;
      scratch.bowls = { ...scratch.bowls, water: 1 };
      scratch.events.push({ kind: 'cue', dog: null, cue: 'water' });
      if (alreadyFull) scratch.events.push({ kind: 'water-served' });
      for (const id of e.order) {
        const dog = e.dogs[id];
        // A top-up never restarts a drink or draws a dog out of a nap.
        const r = dog.mind.routine;
        if (r.kind === 'water' || r.kind === 'food' || dog.posture === 'nap' || (r.kind === 'rest' && r.posture === 'nap')) continue;
        if (dog.wants.drink >= 0.3 && !engaged(dog)) {
          update(e, id, {}, { routine: startWater(now, 'pour') });
        } else if (alreadyFull) {
          const glance = dog.mind.glance;
          // Leave a tap or an ongoing watch alone. The brain checks the dog's current
          // activity and angle on every step, including this one.
          if (!glance || glance.until <= now || glance.water) {
            update(e, id, {}, { glance: { at: ctx.layout.spots['water-bowl'], until: now + 1.5, water: true } });
          }
        }
      }
      return;
    }
    case 'toss-toy':
      tossToy(e, intent.toy, intent.to, intent.camera ?? null, intent.aim);
      return;
    case 'tap-floor':
      tapFloor(e, intent.at);
      return;
  }
}

function keepAway(e: IntentEnv, dog: SimDog): void {
  const { now, ctx, scratch } = e;
  const { routine, rng } = startKeepAway(dog, packOf(e, dog.id), ctx.layout, now);
  update(e, dog.id, { rng }, { routine, glance: { at: 'player', until: now + 1 }, wagUntil: now + 1, ...attended(now) });
  scratch.events.push({ kind: 'habit', dog: dog.id, habit: 'keep-away' });
}

/**
 * paw-grumble: one short, soft grumble, and the paw is tucked away (a standing dog that is at ease
 * sits down, which tucks its back paws under it). It is content again at once; the next stroke there
 * is a stroke along the back, and the grumble is told at most once in PAW_GRUMBLE_GAP_S.
 */
function pawGrumble(e: IntentEnv, dog: SimDog, strokeCounted: boolean, close: boolean): void {
  const { now, scratch, ctx } = e;
  const cue = packOf(e, dog.id).sounds.grumble;
  if (cue) scratch.events.push({ kind: 'cue', dog: dog.id, cue });
  scratch.events.push({ kind: 'habit', dog: dog.id, habit: 'paw-grumble' });
  const visit: Partial<Mind> = close ? { ...settleWithPlayer(dog, now), tuckedTouch: true } : {};
  const r = visit.routine ?? dog.mind.routine;
  const atEase = r.kind === 'idle' || r.kind === 'sniff' || r.kind === 'look' || r.kind === 'watch' ||
    // (With the toy of a game still in its mouth it sets that down first, as in the room.)
    (r.kind === 'attend' && r.game === undefined) || (r.kind === 'player' && r.stage === 'stay');
  const tuck: Partial<Mind> = atEase && stablePosture(dog) === 'stand'
    ? { routine: { kind: 'rest', posture: 'sit', goal: null, facing: headingTo(dog.pos, viewerFrom(ctx.layout.player)), hold: 4, settledAt: null, until: now + 8 } satisfies Routine }
    : {};
  update(e, dog.id, { petting: null }, {
    pawGrumbledAt: now, moodHold: { mood: 'content', until: now + 2.5 }, glance: { at: 'player', until: now + 1.5 },
    ...visit, ...tuck, strokeCounted, ...attended(now),
  });
}

function tossToy(e: IntentEnv, toy: ToyId, to: Vec2, camera: TossCamera | null, aim?: Vec2): void {
  const { scratch } = e;
  if (!isToyId(toy) || !isFiniteVec(to)) return;
  const current = scratch.toys[toy];
  // A toy a dog is holding stays with that dog (the toy picker shows it with that dog).
  if (current?.heldBy) return;
  // Keep the release point with this request through every wait, including behind another toss.
  const target = e.ctx.features?.['play.dragToss'] === 'drag' && aim && isFiniteVec(aim)
    ? { to, camera, aim } : { to, camera };
  // Leave the first request and its wait intact, even if a new target would be clear now.
  if (current?.asked) {
    const asked = current.asked;
    const more = [...(asked.more ?? []), target];
    scratch.toys[toy] = { ...current, asked: { ...asked, more } };
    return;
  }
  // One still on its way somewhere (in the air, rolling back to the hand, nosed aside) is tossed as it
  // comes to rest (stepWorld): the toss waits its turn, it is never dropped.
  const asked = { ...target, tryAt: 0, until: null };
  if (current?.inFlight) scratch.toys[toy] = { ...current, asked };
  else tryToss(e, toy, asked);
}

/** No clear way just now: a toss is tried again this often... */
const ASK_RETRY_S = 0.2;
/** ...for at most this long, while the dogs round it move on. */
export const ASK_WAIT_S = 2;

/**
 * A toss that found no clear way waits for one (ToyState.asked): tried again every ASK_RETRY_S, until
 * `until` (ASK_WAIT_S from now when the wait begins). Past that, or for a toy not yet out in the room,
 * it is said ('no-room'): a toss is never dropped without a word.
 */
export function tryToss(e: IntentEnv, toy: ToyId, asked: NonNullable<ToyState['asked']>): void {
  const { now, scratch } = e;
  const aim = e.ctx.features?.['play.dragToss'] === 'drag' ? asked.aim : undefined;
  if (!launchToss(e, toy, aim ?? asked.to, asked.camera, !!aim)) {
    const current = scratch.toys[toy];
    const until = asked.until ?? now + ASK_WAIT_S;
    if (current && now + 1e-9 < until) {
      scratch.toys[toy] = { ...current, asked: { ...asked, tryAt: now + ASK_RETRY_S, until } };
      return;
    }
    scratch.events.push({ kind: 'no-room', toy });
  }
  // The head was answered by a launch or a line. Start at most one toss per toy this
  // step. The next target's wait for clear floor begins only after any flight lands.
  const current = scratch.toys[toy];
  if (!current) return;
  if (asked.more?.length) {
    const [next, ...more] = asked.more;
    scratch.toys[toy] = { ...current, asked: { ...next, tryAt: 0, until: null, ...(more.length ? { more } : {}) } };
  } else if (current.asked) {
    scratch.toys[toy] = { ...current, asked: null };
  }
}

/**
 * Tosses `toy` toward `requested`, judged in the player's view at the toss (tossPath): from the hand,
 * or hopping from where it lies in view, or rolled back to the hand first, or, when nothing through
 * the air is clear, rolled in along the floor. False, and nothing changes, when no way at all is clear
 * just now (the dogs right round it): the toss then waits for one (tryToss). A dragged toy is
 * already in the hand and waits for a flight, including a low lob, never a roll.
 */
function launchToss(e: IntentEnv, toy: ToyId, requested: Vec2, camera: TossCamera | null, dragged: boolean): boolean {
  const { now, scratch, ctx } = e;
  // Toys leave the player's hand (or, lying where the player can see them, the spot they lie on) and
  // land where a dog can stand, so every toss can end in a pick-up, and the toy's whole way there
  // keeps clear of every dog (tossPath.ts): over a dog only well above it, never through one, never
  // drawn over or behind one, and never landing out of sight behind one, all as the player's own view
  // shows it; and clear of the furniture and every other toy lying out.
  const bodies = e.order.map((id) => ({ ...tossBody(packOf(e, id), e.dogs[id], ctx.layout, rearsUp(e.dogs[id])), watches: turnsToWatch(e.dogs[id]) }));
  const lying = scratch.toys[toy]?.pos ?? null;
  const path = tossPath(requested, largestRadius(e), ctx.layout, bodies, { camera, lying, dragged, toy, toys: lyingToys(scratch.toys, toy) });
  // A drag searches only for flights. Keep the same safeguard here at launch.
  if (!path || (dragged && path.roll)) return false;
  const { from, to, height, arc, eye, back } = path;
  const motion = floorMotion(toy);
  // Rolled in along the floor (nothing through the air was clear), or tossed through the air.
  const steady = ctx.features?.['play.tossFeel'] === 'steady';
  const duration = path.roll ? rollSeconds(distance(from, to)) : flightSeconds(distance(from, to), steady ? arc : undefined);
  // A toy lying in view right beside a dog first rolls along the floor back to the player's hand, straight away from that dog.
  // (A low hop over another toy lying on that way, when rolling along the floor would meet it.)
  const roll = back ? {
    from: back.from, to: back.to, startedAt: now,
    duration: back.arc > 0
      ? flightSeconds(distance(back.from, back.to), steady ? back.arc : undefined)
      : rollSeconds(distance(back.from, back.to)),
    height: perchHeightAt(ctx.layout, back.from), arc: back.arc,
    ...(back.arc > 0 ? {} : { motion }),
  } : null;
  const toss = { from, to, startedAt: now + (roll?.duration ?? 0), duration, height, arc, ...(path.roll ? { motion } : {}) };
  // Until a little after it lands, every dog but the one fetching it keeps out of the player's line of sight to it.
  const landing = toss.startedAt + toss.duration;
  const sight = { eye, until: landing + SIGHT_AFTER_S };
  scratch.toys[toy] = roll
    ? { pos: roll.from, heldBy: null, inFlight: roll, then: toss, sight }
    : { pos: from, heldBy: null, inFlight: toss, then: null, sight };
  scratch.events.push({ kind: 'cue', dog: null, cue: 'squeak' });
  e.stimuli.push({ kind: 'toy', at: to, source: null, toy });

  // A dog already on its way to this toy goes on after it, watching it fly: no second dog sets off too.
  for (const id of e.order) {
    const r = e.dogs[id].mind.routine;
    if (r.kind !== 'toy' || r.toy !== toy || r.stage !== 'chase') continue;
    update(e, id, {}, { routine: { ...r, tossed: true }, glance: { at: { toy }, until: landing }, ...attended(now) });
    return true;
  }
  // The keenest free dog gets the first chance to fetch; each draw uses that dog's own stream. A dog in a
  // game with a toy of its own (after one, or carrying one back) finishes it first: it is never sent off
  // after another toy half way, which would leave its own lying unfetched.
  const playful = (dog: SimDog): boolean => packOf(e, dog.id).personality.playfulness >= 0.35;
  const keenness = (dog: SimDog): number => packOf(e, dog.id).personality.playfulness + dog.wants.play * 0.5 - distance(dog.pos, to) * 0.1;
  const byKeenness = (dogs: readonly SimDog[]): SimDog[] =>
    dogs.map((dog) => ({ dog, score: keenness(dog) })).sort((a, b) => b.score - a.score).map(({ dog }) => dog);
  const candidates = byKeenness(e.order.map((id) => e.dogs[id])
    .filter((dog) => playful(dog) && !engaged(dog) && dog.mind.routine.kind !== 'toy' && !absorbedInMeal(dog, packOf(e, dog.id))));
  let goer: SimDog | null = null;
  for (const dog of candidates) {
    const p = packOf(e, dog.id).personality;
    const [u, r1] = nextRandom(dog.rng);
    update(e, dog.id, { rng: r1 });
    if (u < 0.35 + p.playfulness * 0.65) {
      goer = e.dogs[dog.id];
      break;
    }
  }
  // None of them keen at once: the keenest goes all the same, so a toss is always answered by a fetch;
  // unless (gate G1, proposed) the toy is new to it and it is shy of it for a moment: it goes after it
  // once its shy look is over (Mind.nextToy).
  const first = candidates[0];
  if (!goer && first && shyOfNew(e, first, toy)) {
    update(e, first.id, {}, { nextToy: toy, ...attended(now) });
    return true;
  }
  goer ??= first ? e.dogs[first.id] : null;
  // Pick by playfulness as usual. If that dog is sniffing the serving, keep the toy
  // in mind for after the meal, as it would with another toy in its mouth.
  if (goer && beforeFirstBite(goer)) {
    update(e, goer.id, {}, { nextToy: toy, ...attended(now) });
    return true;
  }
  if (goer) {
    const pack = packOf(e, goer.id);
    const odds = fetchOdds(goer, pack, ctx.features);
    const [v, r2] = nextRandom(goer.rng);
    const [w, r3] = nextRandom(r2);
    const sideways = forwardOf(headingTo(goer.pos, to) + Math.PI / 2);
    const mid = toward(goer.pos, to, distance(goer.pos, to) / 2);
    const toPlayer = v < odds.bring;
    const detour = w < (toPlayer ? odds.detour : odds.soloDetour)
      ? settlePoint({ x: mid.x + sideways.x * 0.4, z: mid.z + sideways.z * 0.4 }, pack.radius, ctx.layout)
      : null;
    // It watches the toy fly (where it can see it without turning away) as it sets off after it.
    update(e, goer.id, { rng: r3 }, { routine: startToy(now, toy, toPlayer, detour, 'toss'), glance: { at: { toy }, until: landing }, nextToy: null, ...attended(now) });
    return true;
  }
  // Every dog that would fetch it busy with a toy or just starting a meal: the keenest
  // goes after this one next, as soon as it is free (Mind.nextToy, brain.ts).
  const busy = byKeenness(e.order.map((id) => e.dogs[id]).filter((dog) => playful(dog) && dog.petting === null &&
    (dog.holding !== null || dog.mind.routine.kind === 'toy' || beforeFirstBite(dog))));
  const later = busy[0];
  if (later) update(e, later.id, {}, { nextToy: toy, ...attended(now) });
  return true;
}

/** Gate G1, proposed: whether `dog` would be shy of `toy` for a moment, as something new (noticeStimuli's shy look). */
function shyOfNew(e: IntentEnv, dog: SimDog, toy: ToyId): boolean {
  const pack = packOf(e, dog.id);
  return e.ctx.newMoods === true && shyReady(dog, pack) && !dog.mind.seenToys.includes(toy) && toy !== pack.preferences.favouriteToy;
}

function tapFloor(e: IntentEnv, requested: Vec2): void {
  const { now, ctx } = e;
  if (!isFiniteVec(requested)) return;
  const at = settlePoint(requested, 0, ctx.layout);
  let nearest: SimDog | null = null;
  for (const id of e.order) {
    const dog = e.dogs[id];
    const r = dog.mind.routine;
    if (engaged(dog) || (r.kind === 'food' && (r.stage === 'sniff' || r.stage === 'eat'))) continue;
    if (!nearest || distance(dog.pos, at) < distance(nearest.pos, at)) nearest = dog;
  }
  if (!nearest) return;
  const pack = packOf(e, nearest.id);
  const seenSpots = withSpot(nearest, at);
  // Gate G1, proposed: a spot the player has not pointed to before is something new, and a shy dog
  // watches it from here for a moment first (only the first few times a session), then comes closer,
  // curious. A spot it already knows, or the gate held, gets the ordinary look.
  if (ctx.newMoods === true && shyReady(nearest, pack) && isNewSpot(nearest, at)) {
    const { routine, rng } = startApproach(nearest, pack, at, ctx.layout, now);
    update(e, nearest.id, { rng }, { routine, glance: { at, until: now + 1.5 }, seenSpots, shyMoments: nearest.mind.shyMoments + 1 });
    return;
  }
  const [u, rng] = nextRandom(nearest.rng);
  const goes = u < 0.3 + pack.personality.boldness * 0.7;
  const goal = reachablePoint(toward(at, nearest.pos, pack.radius * 1.1), pack.radius, ctx.layout);
  const routine = goes ? { kind: 'wander' as const, goal, then: 'sniff' as const, until: now + 15 } : startLook(now, at, 2.5);
  update(e, nearest.id, { rng }, { routine, glance: { at, until: now + 1.5 }, seenSpots });
}

/** A dog watching a thrown toy keeps watching it this long after it lands. */
export const WATCH_AFTER_S = 0.6;

/** Routines a standing dog is at ease in, and may turn round from to watch a thrown toy. */
export const turnsToWatch = (dog: SimDog): boolean => {
  const k = dog.mind.routine.kind;
  return stablePosture(dog) === 'stand' && dog.holding === null && (k === 'idle' || k === 'sniff' || k === 'wander' || k === 'look');
};

/**
 * Whether a dog stops to watch a toss it is not fetching (Mind.tossWatch): every dog but one asleep,
 * being stroked, carrying a toy, or busy with something it can be seen doing on purpose (going to or
 * at its food or water, its own toy game, answering a call, a game of chase). A dog resting,
 * sitting by the player or begging stays as it is and watches from there.
 */
export function watchesToss(dog: SimDog): boolean {
  const r = dog.mind.routine;
  if (dog.petting !== null || dog.holding !== null || stablePosture(dog) === 'nap' || (r.kind === 'rest' && r.posture === 'nap')) return false;
  if (r.kind === 'food' || r.kind === 'water' || r.kind === 'toy' || r.kind === 'dodge') return false;
  return !(r.kind === 'player' && r.called && r.stage === 'go');
}

/**
 * The heading a standing dog turns to, to watch a toy land at `at`: toward it, but never more than a
 * right angle from facing the player (so it never turns its back to watch), only when the toy then lies
 * where it can watch it with a turn of its head (plan WATCH_YAW_RAD), and never by a turn that swings
 * it round through facing straight away from the player. A dog already facing more than a right angle
 * from the player that cannot turn that way toward the toy turns to face the player instead. Null when
 * it stays as it is (a toss landing right behind a dog that faces the player: its head goes to the player).
 */
export function watchHeading(pos: Vec2, heading: number, at: Vec2, player: Vec2): number | null {
  const toLanding = headingTo(pos, at);
  const toViewer = headingTo(pos, viewerFrom(player));
  const target = toViewer + clamp(angleDelta(toViewer, toLanding), -Math.PI / 2, Math.PI / 2);
  const turn = angleDelta(heading, target), back = angleDelta(heading, toViewer + Math.PI);
  const throughBack = Math.sign(back) === Math.sign(turn) && Math.abs(back) < Math.abs(turn);
  if (Math.abs(angleDelta(target, toLanding)) <= WATCH_YAW_RAD && !throughBack) return target;
  return Math.abs(angleDelta(toViewer, heading)) > Math.PI / 2 ? toViewer : null;
}

/**
 * Gives each dog a chance to be distracted by each stimulus, in roster order. A dog that is not
 * distracted still glances at it. A thrown toy is watched with interest (curious): the dog follows
 * the toy itself through the air with its eyes and head (LookTarget toy, drawn along the toy's arc),
 * but only while it is where the dog can see it with a turn of its head (WATCH_YAW_RAD, brain.ts),
 * and on the player otherwise. Every dog that watches a toss it is not fetching (watchesToss) stays
 * where it is, facing the room, until a little after the toy lands and it has turned back to the
 * player (Mind.tossWatch, brain.ts): it never sets off or wanders away with its back to the player. A
 * dog busy with something of its own at the toss (its own toy, its meal, a drink, a call; never one
 * asleep) carries on with it, and if that is over before then, it watches from where it is too.
 * A standing dog at ease whose way the toy is going is off to one side turns its body toward where
 * the toy lands (a look), never more than a right angle from the player (watchHeading), and turns back
 * to the player once it has landed; a dog sitting or lying down does not turn. A second dog never
 * sets off after a toy another dog is already fetching: it watches instead. Nothing makes a dog look
 * half away from a toss. (With gate G1's proposed shy look switched on, a toy new to the dog gets its
 * brief shy look in place of the curious watch.)
 */
export function noticeStimuli(e: IntentEnv): void {
  const { now } = e;
  for (const s of e.stimuli) {
    const thrown = s.kind === 'toy' && s.toy !== null ? s.toy : null;
    const flight = thrown ? e.scratch.toys[thrown]?.then ?? e.scratch.toys[thrown]?.inFlight ?? null : null;
    const lookAt: LookTarget = thrown ? { toy: thrown } : s.at;
    const watchUntil = flight ? flight.startedAt + flight.duration + WATCH_AFTER_S : now + 1.2;
    for (const id of e.order) {
      if (s.source === id) continue;
      // A toy this dog has not seen this session is something new; a shy dog is shy of it for a moment.
      // Never its own favourite toy, nor the toys lying out from the start (createWorld counts them seen).
      const newToy = s.kind === 'toy' && s.toy !== null && !e.dogs[id].mind.seenToys.includes(s.toy) &&
        s.toy !== packOf(e, id).preferences.favouriteToy;
      if (s.kind === 'toy' && s.toy !== null && !e.dogs[id].mind.seenToys.includes(s.toy)) {
        update(e, id, {}, { seenToys: [...e.dogs[id].mind.seenToys, s.toy] });
      }
      const dog = e.dogs[id];
      const r = dog.mind.routine;
      // The dog going after this toy follows it its own way (fetch.ts), and one going after a toy of its own
      // keeps its mind on that one: nothing it notices sends it off elsewhere half way (its toy would be left
      // lying unfetched). (One that was reaching for this toy as the player tossed it is not fetching it
      // now: it watches the toss like any other.)
      // During a stay, a companion setting off or being called need not draw this dog away.
      // A fresh toss still gets its usual watch when someone else fetches it.
      const visiting = r.kind === 'attend' || sitsDuringVisit(dog, now);
      if (dog.petting || (visiting && !thrown) || (s.kind !== 'move' && beforeFirstBite(dog)) ||
          (r.kind === 'toy' && (r.stage === 'chase' || (r.stage === 'pickup' && r.toy !== thrown)))) continue;
      // Watching a toss: the fetcher setting off is only glanced at, never turned to watch.
      if (s.kind === 'move' && dog.mind.tossWatch && dog.mind.tossWatch.until > now) continue;
      const pack = packOf(e, id);
      const p = pack.personality;
      const napping = r.kind === 'rest' && r.posture === 'nap';
      let chance = (1 - p.focus) ** 2 * (s.kind === 'move' ? 0.4 : 0.8);
      if (r.kind === 'food' && r.stage === 'eat') chance = p.foodDrive >= 0.7 ? 0 : chance * (1 - p.foodDrive);
      if (r.kind === 'player' && r.called) chance *= 0.3;
      if (napping) chance *= 0.2;
      if (dog.holding !== null || r.kind === 'dodge' || visiting) chance = 0;
      // A toy another dog is already fetching: watch it, never chase it too (two dogs at one toy meet nose to nose).
      const fetched = thrown !== null && e.order.some((other) => {
        const o = e.dogs[other].mind.routine;
        return other !== id && o.kind === 'toy' && o.toy === thrown;
      });
      if (fetched) chance = 0;
      // A thrown toy: stay and watch it (tossWatch); a standing dog at ease turns toward where it lands
      // when that is off to one side (and back to the player once it has landed). One busy with something
      // of its own (its own toy, its meal, a drink, a call) carries on, and watches from where it is if that
      // is over before the toy is down (tossWatch.after): it never sets off on something new meanwhile.
      const stays = thrown !== null && watchesToss(dog);
      const busy = thrown !== null && !stays && !napping && stablePosture(dog) !== 'nap';
      const sees = thrown !== null && !napping && withinWatch(dog, s.at);
      const heading = thrown !== null && !napping && !sees && turnsToWatch(dog) ? watchHeading(dog.pos, dog.heading, s.at, e.ctx.layout.player) : null;
      const turns = heading !== null;
      const running = dog.mind.moodHold !== null && dog.mind.moodHold.until > now;
      const interest = (sees || turns) && !running ? { moodHold: { mood: 'curious' as const, until: watchUntil } } : {};
      const turn = turns ? { routine: startLook(now, ahead(dog.pos, heading, 1), watchUntil - now, 'player') } : {};
      const hold = thrown && (stays || busy) ? { tossWatch: { toy: thrown, until: watchUntil + TURN_BACK_S, ...(busy ? { after: true } : {}) } } : {};
      // Gate G1, proposed (held as the game ships): a brief shy look at a new toy, only the first few
      // shy moments a session. Where the switch is on, it takes the place of the curious watch for
      // those two seconds; how that reads waits on the owner's G1 confirmation.
      const shyLook = e.ctx.newMoods === true && newToy && !napping && shyReady(dog, pack)
        ? { moodHold: { mood: 'shy' as const, until: now + 2 }, shyMoments: dog.mind.shyMoments + 1 }
        : {};
      const glance = !napping && s.kind !== 'move'
        ? { glance: { at: lookAt, until: watchUntil }, ...turn, ...interest, ...shyLook, ...hold }
        : {};
      if (chance <= 0) {
        // (A dog absorbed in its meal does not even glance up; it only watches from the bowl if it finishes first.)
        update(e, id, {}, r.kind !== 'food' || r.stage !== 'eat' ? glance : hold);
        continue;
      }
      const [u, rng] = nextRandom(dog.rng);
      // Notice the movement as usual without leaving a serving or a drink to watch the other dog walk,
      // and notice anything at all without turning back from the opening hello.
      if (u >= chance || (s.kind === 'move' && (r.kind === 'food' || r.kind === 'water')) || comingToSayHello(dog)) {
        update(e, id, { rng }, glance);
        continue;
      }
      const routine = s.kind === 'toy' && s.toy && p.playfulness >= 0.5
        ? startToy(now, s.toy, u < chance * fetchOdds(dog, pack, e.ctx.features).bring, null, 'toss')
        : s.kind === 'call'
          ? startPlayer(now, false)
          : s.kind === 'move' && s.source
            ? { kind: 'watch' as const, target: s.source, until: now + 2.5 }
            : startLook(now, s.at, 2, thrown ? 'player' : undefined);
      // Off after the toy itself: it is fetching now, not watching.
      const watching = routine.kind === 'toy' ? { tossWatch: null } : thrown ? hold : {};
      update(e, id, { rng }, { routine, glance: { at: lookAt, until: Math.max(now + 2, thrown ? watchUntil : 0) }, ...watching });
    }
  }
}

/** Dogs that set off from standing still during the previous step. */
export function movementStimuli(dogs: Readonly<Record<DogId, SimDog>>, order: readonly DogId[], previousT: number): Stimulus[] {
  const out: Stimulus[] = [];
  for (const id of order) {
    const dog = dogs[id];
    if (dog.mind.startedMovingAt === previousT && previousT > 0) out.push({ kind: 'move', at: dog.pos, source: id, toy: null });
  }
  return out;
}
