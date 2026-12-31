import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { resolveAction, type DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { homeFor } from '../scenes/home/roomSize';
import { stepBody } from './body';
import { mouthPoint, toyContact } from './fetch';
import { settlesShort } from './brain';
import { planRoutine } from './plans';
import { clearance, gripReach, headSpace } from './footprint';
import { distance } from './math';
import { nextRandom } from './rng';
import { chooseRoutine } from './routines';
import { startToy, toward, type Draft, type PlanEnv } from './plan';
import type { Routine, SimDog } from './state';
import { fakeContext, fakePack } from './testing';
import { TOY_SIZE_M, VIEW_ASPECT } from './tossPath';
import type { Intent, TossCamera, Vec2, World } from './types';
import { createWorld, stepWorld } from './world';

/**
 * Round 3's recorded tosses (the toss audit) found fetches that did not finish: a chase that stood
 * still short of the toy and gave up, a chase that trod on the spot against the food bowl for seconds,
 * tosses no dog went after, a dog carrying one toy that never answered the next, and a dog sent off
 * after something else half way. A disc ends in a catch or a pick-up (the portrayal rules): every toss here
 * is answered by a fetch, a chase ends in a pick-up whenever the toy can be reached, and a dog that
 * cannot get on never treads on the spot.
 */

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

const wide: TossCamera = { aspect: VIEW_ASPECT, zoom: 1, pan: 0, goal: null };

/** What a dog's planner reads and writes for one step, for a dog alone in `world`. */
const planEnv = (dog: SimDog, pack: DogPack, world: World): PlanEnv => ({
  dog, pack, layout: HOME, now: 0.1, index: 0, count: 1, others: [], radiusOf: () => pack.radius, bodies: [],
  scratch: { bowls: world.bowls, toys: { ...world.toys }, events: [], eater: null, drinker: null },
});
const draftOf = (dog: SimDog): Draft => ({
  routine: dog.mind.routine, wants: dog.wants, attentive: dog.attentive, rng: dog.rng, body: dog.mind.body, greeted: dog.mind.greeted,
  moodHold: dog.mind.moodHold, wagUntil: dog.mind.wagUntil, ateServing: dog.mind.ateServing, holding: dog.holding,
});

/** One dog in the room with `routine`, at `pos` facing `heading`, the toys as given. */
function alone(pack: DogPack, pos: Vec2, heading: number, routine: Routine, toys: World['toys'], seed = 4): { world: World; ctx: ReturnType<typeof fakeContext> } {
  const ctx = fakeContext([pack]);
  const w = createWorld(ctx, { seed, roster: [pack.id] });
  const dog = w.dogs[pack.id] as SimDog;
  return { ctx, world: { ...w, toys, dogs: { [pack.id]: { ...dog, pos, heading, mind: { ...dog.mind, routine } } } } };
}

// G15, 2026-12-21. The exact set-downs in the wider room with the steadier arc, isolated from
// the timing of the throw. Calm fetch seed 4 between the beds, busy play seed 1 at the front edge.
describe('a ball set down beside the rope in the wider room', () => {
  const layout = homeFor({ 'home.room': 'wider' });
  for (const { place, pack, pos, heading, rope } of [
    {
      place: 'between the beds', pack: fakePack('a', 'steady', { radius: 0.207, gripReachM: 0.232 }),
      pos: { x: 0.8013039929884439, z: -0.3748763213657857 }, heading: 1.7037937629464923,
      rope: { x: 1.1560419899471892, z: -0.36144079131239343 },
    },
    {
      place: 'at the front edge', pack: fakePack('c', 'picky'),
      pos: { x: 0.4233972776358926, z: 0.7347782041267708 }, heading: 0.9826066440908996,
      rope: { x: 0.7500000000000002, z: 0.85 },
    },
  ]) {
    it(`leaves space ${place} and stays just below the muzzle`, () => {
      const mouth = mouthPoint(pos, heading, pack);
      const { world } = alone(pack, pos, heading, startToy(0, 'ball', false, null), {
        ball: { pos: mouth, heldBy: pack.id, inFlight: null },
        rope: { pos: rope, heldBy: null, inFlight: null },
      });
      const dog: SimDog = { ...world.dogs[pack.id] as SimDog, holding: 'ball' };
      const env = { ...planEnv(dog, pack, world), layout };
      toyContact(env, draftOf(dog), 'drop', pos, heading);
      const ball = env.scratch.toys.ball!;
      expect(ball.heldBy).toBeNull();
      expect(distance(ball.pos, rope)).toBeGreaterThanOrEqual(TOY_SIZE_M.ball + TOY_SIZE_M.rope);
      expect(distance(ball.pos, mouth)).toBeLessThanOrEqual(0.1);
      expect(distance(ball.pos, pos)).toBeGreaterThanOrEqual(pack.radius);
      expect(layout.bedUnder(ball.pos, TOY_SIZE_M.ball)).toBeNull();
      expect(env.scratch.toys.rope?.pos).toEqual(rope);
    });
  }
});

describe('a dog going after a toy', () => {
  it('never settles short of where it picks the toy up: held up a moment near it, it goes on', () => {
    // Round 3: a chase held up for a moment while the toy flew counted as "near enough" once it was
    // within 0.6 m, stood still there and gave up four seconds later, the toy lying in the open.
    for (const pack of DOG_PACKS) {
      const ball: Vec2 = { x: 0.3, z: -0.1 }, from: Vec2 = { x: 0.3, z: 0.35 };
      const { world } = alone(pack, from, Math.PI, startToy(0, 'ball', true, null), { ball: { pos: ball, heldBy: null, inFlight: null } });
      const standAt = toward(ball, from, gripReach(pack));
      const dog = world.dogs[pack.id] as SimDog;
      // Held up for a while just now, 0.2 m short of where it stands to pick the toy up.
      const held = { ...dog, mind: { ...dog.mind, stuck: { goal: standAt, from, seconds: 1.6, best: distance(from, standAt) } } };
      const chase = planRoutine(planEnv(held, pack, world), draftOf(held));
      expect(chase.goal, 'the dog fetching the toy').not.toBeNull();
      expect(chase.firm, 'the dog fetching the toy').toBe(true);
      expect(settlesShort({ ...chase, goal: standAt }, held, pack, HOME), 'the dog fetching the toy').toBe(false);
      // (A loose goal, as ever, is settled for there.)
      expect(settlesShort({ ...chase, goal: standAt, firm: undefined }, held, pack, HOME), 'the dog fetching the toy').toBe(true);
    }
  });

  it('is never sent off after something else half way: neither the other dog setting off nor another toss takes it from its toy', () => {
    // Round 3: a distractible dog chasing a toy turned to watch the other dog set off, or ran after the
    // next toss, and its own toy was left lying unfetched.
    const packs = [fakePack('a', 'picky'), fakePack('b', 'steady')];
    const ctx = fakeContext(packs);
    let chases = 0;
    for (let seed = 1; seed <= 30; seed++) {
      let w = createWorld(ctx, { seed, roster: ['a', 'b'] });
      const a = w.dogs.a as SimDog, b = w.dogs.b as SimDog;
      w = {
        ...w,
        toys: { ball: { pos: { x: -0.4, z: -0.6 }, heldBy: null, inFlight: null } },
        dogs: {
          a: { ...a, pos: { x: 0.4, z: 0.4 }, mind: { ...a.mind, routine: startToy(0, 'ball', true, null) } },
          // The other dog sets off at once, and a new toy is tossed as the first one is chased.
          b: { ...b, pos: { x: -0.8, z: 0.5 }, mind: { ...b.mind, routine: { kind: 'wander', goal: { x: 0.9, z: -0.5 }, then: 'sniff', until: 30 } } },
        },
      };
      chases++;
      for (let step = 0; step < 60 * 3; step++) {
        const intents: Intent[] = step === 20 ? [{ kind: 'toss-toy', toy: 'rope', to: { x: 0.6, z: -0.3 }, camera: wide }] : [];
        w = stepWorld(w, intents, ctx);
        const r = (w.dogs.a as SimDog).mind.routine;
        if (w.toys.ball?.heldBy === 'a') break;
        expect(r.kind === 'toy' && r.toy === 'ball', `seed ${seed}, t ${w.t.toFixed(2)}: ${r.kind}`).toBe(true);
      }
    }
    expect(chases).toBe(30);
  });

  it('never goes after a toy lying free that another dog is already after (two dogs at one toy meet nose to nose)', () => {
    const packs = [fakePack('a', 'picky'), fakePack('b', 'picky')];
    const ctx = fakeContext(packs);
    const w = createWorld(ctx, { seed: 3, roster: ['a', 'b'] });
    const chaser = { ...(w.dogs.b as SimDog), mind: { ...(w.dogs.b as SimDog).mind, routine: startToy(0, 'ball', true, null) } };
    const toys = { ball: { pos: { x: 0.2, z: -0.2 }, heldBy: null, inFlight: null } };
    let toyChoices = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const dog = { ...(w.dogs.a as SimDog), rng: seed * 7919, wants: { ...(w.dogs.a as SimDog).wants, play: 0.7 } };
      const { routine } = chooseRoutine(dog, { pack: packs[0]!, layout: HOME, now: 1, bowls: w.bowls, toys, others: [chaser], index: 0, count: 2 });
      if (routine.kind === 'toy') toyChoices++;
    }
    expect(toyChoices).toBe(0);
  });
});

describe('every toss is answered', () => {
  it('by a fetch from the keenest free dog, even when no dog is keen at once', () => {
    // Round 3: a toss could pass with no dog going after it at all (each dog's draw declined it).
    const pack = fakePack('a', 'steady', { personality: { ...fakePack('a').personality, playfulness: 0.36 } });
    const ctx = fakeContext([pack]);
    for (let seed = 1; seed <= 40; seed++) {
      const w = stepWorld(createWorld(ctx, { seed, roster: ['a'] }), [{ kind: 'toss-toy', toy: 'rope', to: { x: 0.3, z: -0.4 }, camera: wide }], ctx);
      const r = (w.dogs.a as SimDog).mind.routine;
      expect(r.kind === 'toy' && r.toy === 'rope', `seed ${seed}`).toBe(true);
    }
  });

  it('by a dog carrying a toy back: once that is set down, it goes after the new one', () => {
    // Round 3: with the only free dog carrying the rope home, the next toss lay untouched to the end.
    const pack = fakePack('a', 'picky');
    const carrying = { ...(startToy(0, 'rope', true, null) as Extract<Routine, { kind: 'toy' }>), stage: 'carry' as const };
    const { world, ctx } = alone(pack, { x: 0, z: 0 }, 0, carrying, { rope: { pos: { x: 0, z: 0.22 }, heldBy: 'a', inFlight: null } });
    let w: World = { ...world, dogs: { a: { ...(world.dogs.a as SimDog), holding: 'rope' } } };
    w = stepWorld(w, [{ kind: 'toss-toy', toy: 'ball', to: { x: -0.4, z: -0.5 }, camera: wide }], ctx);
    let droppedAt = -1, setOffAt = -1;
    for (let step = 0; step < 60 * 25 && setOffAt < 0; step++) {
      w = stepWorld(w, [], ctx);
      if (droppedAt < 0 && w.events.some((e) => e.kind === 'drop' && e.toy === 'rope')) droppedAt = w.t;
      const r = (w.dogs.a as SimDog).mind.routine;
      if (droppedAt >= 0 && r.kind === 'toy' && r.toy === 'ball') setOffAt = w.t;
    }
    expect(droppedAt).toBeGreaterThan(0);
    // It goes after the new toy about as soon as the rope is down (after a moment's pause by the player).
    expect(setOffAt).toBeGreaterThan(0);
    expect(setOffAt - droppedAt).toBeLessThan(2);
  });
});

describe('a dog held up on its way', () => {
  it('shows its idle, never a walk or trot on the spot, once it has stayed put a moment trying to get on', () => {
    // Round 3: a dog pressed against the food bowl trotted on the spot for 3.7 s, its legs cycling
    // while it stood still (stepping a few millimetres to and fro, its heading rocking).
    const pack = DOG_PACKS[0] as DogPack;
    const frame = { pos: { x: 0, z: -0.2 }, heading: Math.PI, speed: 0, action: resolveAction(pack, 'trot'), actionStartedAt: 0, posturePhase: null, posture: 'stand' as const, body: { until: 0, contactAt: 0, gesture: null, queue: [] } };
    const desire = { posture: 'stand' as const, goal: { x: 0.05, z: -1.0 }, gait: 'trot' as const, face: null, loop: 'idle' as const, lookAt: null };
    // Held up on one spot for a second (Mind.onSpot): its idle shows, whatever small step it still tries.
    const held = stepBody(frame, desire, { pack, layout: HOME, neighbours: [], holding: false, now: 1, heldFor: 1, heldHere: 1 });
    expect(held.action).toBe(resolveAction(pack, 'idle'));
    // Just setting off (never held), it trots as ever.
    const off = stepBody(frame, desire, { pack, layout: HOME, neighbours: [], holding: false, now: 1 });
    expect(off.action).toBe(resolveAction(pack, 'trot'));
  });
});

describe('a toy set down', () => {
  it('never lands under another dog standing right ahead of the one setting it down', () => {
    // Found on the way: called while it played, a dog set its rope down right under the other dog's chest.
    const packs = [fakePack('a', 'steady', { radius: 0.22, gripReachM: 0.239 }), fakePack('b', 'steady', { radius: 0.22, gripReachM: 0.239 })];
    const ctx = fakeContext(packs);
    const [carrierPack, otherPack] = packs as [DogPack, DogPack];
    let w = createWorld(ctx, { seed: 5, roster: packs.map((p) => p.id) });
    const carrier = w.dogs[carrierPack.id] as SimDog, other = w.dogs[otherPack.id] as SimDog;
    const playing = { ...(startToy(0, 'rope', false, null) as Extract<Routine, { kind: 'toy' }>), stage: 'play' as const, stageUntil: 100 };
    w = {
      ...w,
      toys: { rope: { pos: { x: 0.2, z: 0.3 }, heldBy: carrierPack.id, inFlight: null } },
      dogs: {
        [carrierPack.id]: { ...carrier, pos: { x: 0, z: 0 }, heading: 0, holding: 'rope', mind: { ...carrier.mind, routine: playing } },
        [otherPack.id]: { ...other, pos: { x: 0, z: 0.52 }, heading: Math.PI / 2, mind: { ...other.mind, routine: { kind: 'idle', until: 100 } } },
      },
    };
    // Called: anything but toy play sets the toy down first.
    w = stepWorld(w, [{ kind: 'call', dog: carrierPack.id }], ctx);
    for (let step = 0; step < 60 * 2 && w.toys.rope?.heldBy; step++) w = stepWorld(w, [], ctx);
    const rope = w.toys.rope;
    expect(rope?.heldBy ?? null).toBeNull();
    const o = w.dogs[otherPack.id] as SimDog;
    const lies = { pos: rope!.pos, heading: 0, footprint: { front: 0, rear: 0, halfWidth: 0.12 } };
    expect(clearance(lies, { pos: o.pos, heading: o.heading, footprint: headSpace(otherPack, false, false) })).toBeGreaterThanOrEqual(0);
  });
});

describe('calm fetch, toss after toss', () => {
  it('ends nearly every chase in a pick-up, never treads on the spot, and answers every toss', () => {
    // As the recorder plays: Care opens, then a toy is tossed every five and a half seconds, cycling the
    // toys a dog is not holding, in the wide framing. Round 3's model of this: 40 to 45 in every hundred
    // tosses were picked up before the toy was tossed again, and dogs trod on the spot for up to 10 s.
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    let judged = 0, picked = 0, chased = 0, longestTread = 0;
    for (let seed = 1; seed <= 8; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const draw = seeded(seed * 7919 + 17);
      const tread = new Map<string, number>();
      const open: { toy: ToyId; picked: boolean; chased: boolean; went: boolean; at: number; closed: boolean }[] = [];
      for (let step = 1; step <= 60 * 90; step++) {
        const intents: Intent[] = [];
        const t = step / 60;
        if (step % 330 === 144) intents.push({ kind: 'care-open' });
        if (step % 330 === 180) {
          const free = TOY_IDS.filter((id) => !w.toys[id]?.heldBy);
          const toy = free[Math.floor(step / 330) % free.length] as ToyId;
          for (const o of open) if (o.toy === toy) o.closed = true;
          open.push({ toy, picked: false, chased: false, went: false, at: t, closed: false });
          intents.push({ kind: 'toss-toy', toy, to: { x: HOME.floor.minX * 0.6 + (HOME.floor.maxX - HOME.floor.minX) * 0.6 * draw(), z: HOME.floor.minZ * 0.5 + (0.3 - HOME.floor.minZ * 0.5) * draw() }, camera: wide });
        }
        w = stepWorld(w, intents, ctx);
        for (const o of open) {
          if (o.closed) continue;
          if (w.events.some((e) => e.kind === 'pickup' && e.toy === o.toy)) o.picked = true;
          if (w.toys[o.toy]?.sight) o.went = true;
          if (roster.some((id) => { const r = (w.dogs[id] as SimDog).mind.routine; return r.kind === 'toy' && r.toy === o.toy; })) o.chased = true;
        }
        for (const id of roster) {
          const d = w.dogs[id] as SimDog, pack = DOG_PACKS.find((p) => p.id === id) as DogPack;
          const loco = d.action === resolveAction(pack, 'walk') || d.action === resolveAction(pack, 'trot');
          const n = loco && d.speed < 0.02 ? (tread.get(id) ?? 0) + 1 / 60 : 0;
          tread.set(id, n);
          longestTread = Math.max(longestTread, n);
        }
      }
      // Each toss with at least 12 s left in the run, judged until that toy is tossed again.
      for (const o of open) {
        if ((!o.closed && 90 - o.at < 12) || !o.went) continue;
        judged++;
        if (o.picked) picked++;
        if (o.chased) chased++;
      }
    }
    console.info(`calm fetch: ${judged} tosses that went; ${chased} chased, ${picked} picked up before tossed again; longest trot on the spot ${longestTread.toFixed(2)} s`);
    expect(judged).toBeGreaterThan(80);
    // (93 to 94 in every hundred since the soft toys came in by a low lob rather than sliding along the floor,
    // 2026-12-18: the rest wait for a dog still busy with a toy of its own; 97 to 99 before. Over 16 seeds, 94.)
    expect(chased / judged).toBeGreaterThan(0.92);
    expect(picked / judged).toBeGreaterThan(0.7);
    expect(longestTread).toBeLessThanOrEqual(0.55);
  }, 60_000);
});
