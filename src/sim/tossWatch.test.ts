import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { resolveAction, type DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { contactCue, gestureSeconds } from './body';
import { mouthPoint } from './fetch';
import { angleDelta, distance, headingTo } from './math';
import { WATCH_YAW_RAD } from './plan';
import { nextRandom } from './rng';
import type { Routine, SimDog } from './state';
import { fakeContext } from './testing';
import type { Intent, LookTarget, Vec2, World } from './types';
import { createWorld, stepWorld } from './world';

/**
 * The dog that is not fetching a toss watches it from where it is: it never walks off or turns its
 * back to the player within a few seconds of a toss (the toss audit: after about one toss in six, the
 * other dog turned away and wandered off), unless it is off to do something it can be seen doing on
 * purpose (its meal or a drink, answering a call, a toy game of its own).
 *
 * Every framing of the home camera stands toward +z, square to the back wall, a few metres behind the
 * player's place (scenes/home/camera.ts): a dog faces the player when it faces out toward there.
 */
const VIEWER: Vec2 = { x: HOME.player.x, z: HOME.player.z + 3 };
/** How far round from facing the player a dog faces: 0 facing out of the screen, pi with its back to the player. */
const awayFromPlayer = (d: Pick<SimDog, 'pos' | 'heading'>): number => Math.abs(angleDelta(headingTo(d.pos, VIEWER), d.heading));

const isToy = (at: LookTarget | null): at is { readonly toy: ToyId } => typeof at === 'object' && at !== null && 'toy' in at;

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

const set = (w: World, id: string, patch: Partial<SimDog>, routine: Routine): World => {
  const dog = w.dogs[id] as SimDog;
  return { ...w, dogs: { ...w.dogs, [id]: { ...dog, ...patch, mind: { ...dog.mind, routine } } } };
};

/** Off to do something it can be seen doing on purpose: a meal or a drink, a call, a toy game of its own, carrying. */
const purposeful = (d: SimDog): boolean => {
  const r = d.mind.routine;
  return d.holding !== null || r.kind === 'food' || r.kind === 'water' || r.kind === 'toy' || r.kind === 'dodge' ||
    (r.kind === 'player' && r.called) || d.petting !== null;
};

/** The watcher's states a toss may find it in: each settled there before the toss. */
const STATES: Record<string, { readonly pos: Vec2; readonly heading: number; readonly routine: Routine; readonly posture?: 'sit' | 'lie' }> = {
  'sitting facing the player': { pos: { x: 0.35, z: 0.3 }, heading: 0, posture: 'sit', routine: { kind: 'rest', posture: 'sit', goal: null, facing: 0, hold: 60, settledAt: null, until: 100 } },
  'lying facing the player': { pos: { x: 0.35, z: 0.3 }, heading: 0, posture: 'lie', routine: { kind: 'rest', posture: 'lie', goal: null, facing: 0, hold: 60, settledAt: null, until: 100 } },
  'walking toward the back of the room': { pos: { x: 0.35, z: 0.4 }, heading: 0.2, routine: { kind: 'wander', goal: { x: 0.6, z: -1.0 }, then: 'sniff', until: 100 } },
  'standing at ease, about to wander off': { pos: { x: 0.35, z: 0.3 }, heading: 0, routine: { kind: 'idle', until: 1.6 } },
  'sniffing the floor': { pos: { x: 0.35, z: 0.3 }, heading: 0.4, routine: { kind: 'sniff', until: 1.6 } },
};

describe('the dog not fetching a toss', () => {
  for (const [state, setup] of Object.entries(STATES)) {
    it(`watches it from where it is, never walking off or turning its back to the player (${state})`, () => {
      const ctx = fakeContext(DOG_PACKS);
      const roster = DOG_PACKS.map((p) => p.id);
      let cases = 0, looked = 0, watchedCases = 0;
      for (const watcher of DOG_PACKS) {
        const fetcher = DOG_PACKS.find((p) => p.id !== watcher.id) as DogPack;
        for (let seed = 1; seed <= 12; seed++) {
          let w = createWorld(ctx, { seed, roster });
          w = set(w, fetcher.id, { pos: { x: -0.5, z: 0.2 }, heading: 0, speed: 0 }, { kind: 'idle', until: 100 });
          w = set(w, watcher.id, { pos: setup.pos, heading: setup.heading, speed: 0 }, setup.routine);
          // Settle into the posture first (sitting or lying down takes a moment).
          for (let i = 0; i < 90; i++) w = stepWorld(w, [], ctx);
          const before = w.dogs[watcher.id] as SimDog;
          if (setup.posture && before.posture !== setup.posture) continue;
          w = stepWorld(w, [{ kind: 'toss-toy', toy: 'ball', to: { x: -0.4 + seed * 0.07, z: -0.55 } }], ctx);
          const flight = w.toys.ball?.then ?? w.toys.ball?.inFlight;
          const f = w.dogs[fetcher.id] as SimDog, me = w.dogs[watcher.id] as SimDog;
          // Only tosses the other dog went after.
          if (!flight || f.mind.routine.kind !== 'toy' || me.mind.routine.kind === 'toy') continue;
          cases++;
          const startAway = awayFromPlayer(me);
          const until = flight.startedAt + flight.duration + 2.5;
          const lookedBefore = looked;
          while (w.t < until) {
            const prev = w.dogs[watcher.id] as SimDog;
            w = stepWorld(w, [], ctx);
            const d = w.dogs[watcher.id] as SimDog;
            const where = `the dog watching the toss, seed ${seed}, t ${w.t.toFixed(2)}`;
            // It stays where it is: no walking off (a step or two to finish a turn at most).
            expect(d.speed, where).toBeLessThan(0.02);
            expect(distance(d.pos, before.pos), where).toBeLessThan(0.1);
            // It never turns further from the player than it already was, or than side-on.
            expect(awayFromPlayer(d), where).toBeLessThanOrEqual(Math.max(startAway, Math.PI / 2) + 0.05);
            // Its head is on the toy where it can see it with a turn of its head, and on the player otherwise.
            const toy = w.toys.ball;
            if (isToy(d.lookAt)) {
              looked++;
              // (A toy passing right over it has no way round to look: plan withinWatch counts it as seen.)
              if (toy && !toy.heldBy && distance(prev.pos, toy.pos) >= 0.05) expect(Math.abs(angleDelta(prev.heading, headingTo(prev.pos, toy.pos))), where).toBeLessThanOrEqual(WATCH_YAW_RAD + 0.1);
            } else if (d.lookAt !== null) {
              expect(d.lookAt, where).toBe('player');
            }
          }
          if (looked > lookedBefore) watchedCases++;
        }
      }
      expect(cases).toBeGreaterThan(4);
      // Its head goes to the toy in most of them (a toss landing right behind a dog facing the player is watched with a look at the player).
      expect(watchedCases).toBeGreaterThan(cases / 2);
    });
  }

  /**
   * Busy with something of its own as a toy goes up (the review of the toss fixes: such a dog was left out
   * of watching, and once its own moment was over it set off on something new, walking toward the window
   * with its back to the player): that goes on as it was, and once it is over it watches from there.
   */
  const BUSY: Record<string, (w: World, me: DogPack, pos: Vec2) => World> = {
    'setting its own toy down at the end of a game': (w, me, pos) => {
      w = { ...w, toys: { ...w.toys, rope: { pos: mouthPoint(pos, 0, me), heldBy: me.id, inFlight: null } } };
      return set(w, me.id, { pos, heading: 0, speed: 0, holding: 'rope', action: resolveAction(me, 'idle') },
        { kind: 'toy', toy: 'rope', stage: 'play', toPlayer: false, detour: null, points: [], leg: 0, teased: false, stageUntil: w.t + 0.3, until: w.t + 30 });
    },
    'reaching down for the very toy the player tosses': (w, me, pos) => {
      w = { ...w, toys: { ...w.toys, ball: { pos: mouthPoint(pos, 0, me), heldBy: null, inFlight: null } } };
      w = set(w, me.id, { pos, heading: 0, speed: 0, action: resolveAction(me, 'pickup'), actionStartedAt: w.t },
        { kind: 'toy', toy: 'ball', stage: 'pickup', toPlayer: true, detour: null, points: [], leg: 0, teased: false, stageUntil: 0, until: w.t + 30 });
      const d = w.dogs[me.id] as SimDog;
      const body = { until: w.t + gestureSeconds(me, 'pickup'), contactAt: w.t + (contactCue(me, 'pickup') ?? gestureSeconds(me, 'pickup')), gesture: 'pickup' as const, queue: [] };
      return { ...w, dogs: { ...w.dogs, [me.id]: { ...d, mind: { ...d.mind, body } } } };
    },
  };
  for (const [state, setup] of Object.entries(BUSY)) {
    it(`carries on with what it is busy with, then watches from where it is, never walking off (${state})`, () => {
      const ctx = fakeContext(DOG_PACKS);
      const roster = DOG_PACKS.map((p) => p.id);
      let cases = 0, over = 0;
      for (const watcher of DOG_PACKS) {
        const fetcher = DOG_PACKS.find((p) => p.id !== watcher.id) as DogPack;
        for (let seed = 1; seed <= 12; seed++) {
          let w = createWorld(ctx, { seed, roster });
          w = set(w, fetcher.id, { pos: { x: -0.6, z: 0.2 }, heading: 0, speed: 0 }, { kind: 'idle', until: 100 });
          w = setup(w, watcher, { x: 0.45 - seed * 0.02, z: 0.25 });
          w = stepWorld(w, [{ kind: 'toss-toy', toy: 'ball', to: { x: -0.4 + seed * 0.07, z: -0.55 } }], ctx);
          const flight = w.toys.ball?.then ?? w.toys.ball?.inFlight;
          const me = w.dogs[watcher.id] as SimDog;
          // Only tosses the other dog went after, this one still busy with its own.
          if (!flight || (w.dogs[fetcher.id] as SimDog).mind.routine.kind !== 'toy') continue;
          if (me.mind.routine.kind === 'toy' && me.mind.routine.toy === 'ball' && me.mind.routine.stage === 'chase') continue;
          cases++;
          const until = flight.startedAt + flight.duration + 2.5;
          /** Where it was, and how far it faced from the player, as its own moment ended. */
          let done: { readonly pos: Vec2; readonly away: number } | null = null;
          while (w.t < until) {
            w = stepWorld(w, [], ctx);
            const d = w.dogs[watcher.id] as SimDog;
            const busy = d.mind.routine.kind === 'toy' || d.holding !== null || d.mind.body.gesture !== null;
            if (busy) continue;
            done ??= { pos: d.pos, away: awayFromPlayer(d) };
            over++;
            const where = `the dog watching the toss, seed ${seed}, t ${w.t.toFixed(2)}`;
            // Its own moment over, it stays where it is, never turning further from the player than side-on.
            expect(d.speed, where).toBeLessThan(0.02);
            expect(distance(d.pos, done.pos), where).toBeLessThan(0.1);
            expect(awayFromPlayer(d), where).toBeLessThanOrEqual(Math.max(done.away, Math.PI / 2) + 0.05);
          }
        }
      }
      expect(cases).toBeGreaterThan(8);
      // (Most of them are over in time to watch.)
      expect(over).toBeGreaterThan(cases * 30);
    });
  }

  it('never also sets off after a toy another dog is already fetching', () => {
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    let tosses = 0;
    for (let seed = 1; seed <= 30; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const draw = seeded(seed * 911);
      for (let step = 0; step < 60 * 40; step++) {
        const intents: Intent[] = draw() < 0.008 ? [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 1.6 - 0.8, z: draw() * 0.9 - 0.9 } }] : [];
        if (intents.length) tosses++;
        w = stepWorld(w, intents, ctx);
        for (const toy of TOY_IDS) {
          if (!w.toys[toy]?.inFlight && !w.toys[toy]?.then) continue;
          const chasing = roster.filter((id) => {
            const r = (w.dogs[id] as SimDog).mind.routine;
            return r.kind === 'toy' && r.toy === toy && r.stage === 'chase';
          });
          expect(chasing.length, `seed ${seed}, t ${w.t.toFixed(2)}, ${toy}`).toBeLessThanOrEqual(1);
        }
      }
    }
    expect(tosses).toBeGreaterThan(100);
  }, 60_000);

  it('in calm play, hardly ever turns its back to the player within three seconds of a toss', () => {
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    let windows = 0, turned = 0;
    for (let seed = 1; seed <= 64; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const draw = seeded(seed * 7907);
      /** Each dog not fetching the last toss: how far from the player it faced at the toss, and the most since. */
      const watching = new Map<string, { start: number; most: number; until: number; purpose: boolean }>();
      const close = (id: string): void => {
        const o = watching.get(id);
        if (!o) return;
        watching.delete(id);
        if (o.start > Math.PI / 2 || o.purpose) return;
        windows++;
        if (o.most > (2 * Math.PI) / 3) turned++;
      };
      for (let step = 0; step < 60 * 80; step++) {
        // A toss every five and a half seconds, cycling the toys, to a spot the shell might pick.
        const tossing = step % 330 === 200;
        const toy = TOY_IDS[Math.floor(step / 330) % TOY_IDS.length] as ToyId;
        const intents: Intent[] = tossing
          ? [{ kind: 'toss-toy', toy, to: { x: HOME.floor.minX * 0.6 + (HOME.floor.maxX - HOME.floor.minX) * 0.6 * draw(), z: HOME.floor.minZ * 0.5 + (0.3 - HOME.floor.minZ * 0.5) * draw() } }]
          : [];
        const next = stepWorld(w, intents, ctx);
        if (tossing && (next.toys[toy]?.inFlight?.startedAt === next.t || next.toys[toy]?.then)) {
          for (const id of roster) {
            close(id);
            const d = next.dogs[id] as SimDog;
            const r = d.mind.routine;
            if (r.kind === 'toy' && r.toy === toy) continue;
            watching.set(id, { start: awayFromPlayer(d), most: awayFromPlayer(d), until: next.t + 3, purpose: purposeful(d) });
          }
        }
        for (const [id, o] of watching) {
          const d = next.dogs[id] as SimDog;
          o.most = Math.max(o.most, awayFromPlayer(d));
          o.purpose ||= purposeful(d);
          if (next.t >= o.until) close(id);
        }
        w = next;
      }
    }
    expect(windows).toBeGreaterThan(100);
    console.info(`turned its back after ${turned} of ${windows} tosses`);
    // The toss audit's model found about one in six; a turn away now comes only with something done on purpose.
    // (More seeds than before: since every toss is answered by a fetch, the other dog is more often busy
    // with a toy of its own, and those windows do not count.)
    expect(turned / windows).toBeLessThanOrEqual(0.02);
  }, 60_000);
});
