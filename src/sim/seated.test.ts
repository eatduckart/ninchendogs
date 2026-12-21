/**
 * How a dog sits, and where sleepy shows (the seated-pose audit, 2026-12-18). The faces-up audit of a calm
 * session under the follow camera found a dog sitting about 40 s on end, side-on and then three-quarters
 * away from the viewer toward the window and the basket, its head a little bowed toward another dog lying
 * on the floor, its eyes reading half closed under the brow: close to waiting at a window (the portrayal
 * checklist, 8.4) and to a downcast, turned-away look (8.2, 8.3). In the sim it was one sit carried from
 * routine to routine: a sit where it stood, kept at whatever heading the dog had (only turned off the back
 * wall), then a watch of the other dog that lasted 26 to 31 s (it was given a travel allowance it never
 * used). Sleepy, an allowed mood, showed on any dog not busy once it was tired: standing, sitting up and
 * getting up, half-closed lids and all.
 *
 * Now a sitting dog faces out toward the viewer (brain.ts seatedHeading), a watch lasts a few seconds,
 * sleepy shows only on a dog lying down or napping (mood.ts), a tired dog lies down or naps rather than
 * sitting up (routines.ts), and a dog never settles right against a bowl or the basket (restPlace), so
 * getting up again never swings its hind end over it.
 */
import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { resolveAction, type DogPack } from '../dogs/types';
import { fitFarFraming, fitNearFraming } from '../scenes/home/camera';
import { HOME } from '../scenes/home/layout';
import { facesBackWall, SEATED_VIEW_RAD, seatedHeading } from './brain';
import { angleDelta, distance, headingTo } from './math';
import { isFree } from './navigation';
import { SLEEPY_AT } from './mood';
import { viewerPoint, WATCH_YAW_RAD } from './plan';
import { chooseRoutine, PROP_REST_GAP_M, restPlace } from './routines';
import type { SimDog } from './state';
import { fakeContext, fakePack } from './testing';
import { SIM_HZ, type SimContext, type World } from './types';
import { createWorld, stepWorld } from './world';

const DEG = Math.PI / 180;
/** Turned further than this from the camera, a dog sits side-on or further round: its face seen side-on under the brow. */
const TURNED_AWAY = 75 * DEG;
/** The longest a seated dog may stay turned that far away (a moment as it settles or looks round). */
const AWAY_MAX_S = 3;
/** The home camera on a portrait phone: far and near (the follow framing lies between them). */
const CAMERAS = [fitFarFraming(786 / 1704, HOME), fitNearFraming(786 / 1704, HOME)].map((fit) => ({ x: fit.position.x, z: fit.position.z }));
/** How far round from the camera a dog's body faces, the further of the two framings. */
const offCamera = (d: Pick<SimDog, 'pos' | 'heading'>): number =>
  Math.max(...CAMERAS.map((c) => Math.abs(angleDelta(headingTo(d.pos, c), d.heading))));

const fakePacks = (): DogPack[] => [fakePack('a', 'picky'), fakePack('b', 'food-lover'), fakePack('c', 'steady')];
const homes = (): { readonly name: string; readonly ctx: SimContext; readonly roster: string[] }[] => [
  { name: 'the real dogs', ctx: fakeContext(DOG_PACKS), roster: DOG_PACKS.map((p) => p.id) },
  { name: 'fake dogs', ctx: fakeContext(fakePacks()), roster: ['a', 'b', 'c'] },
];

/** A calm session: the game's opening calls, then no input at all; `tired` starts every dog ready for a rest. */
function calmSession(ctx: SimContext, roster: readonly string[], seed: number, seconds: number, tired: boolean, each: (w: World) => void): void {
  let w = createWorld(ctx, { seed, roster });
  if (tired) w = { ...w, dogs: Object.fromEntries(Object.entries(w.dogs).map(([id, d]) => [id, { ...d, wants: { ...d.wants, rest: 0.6 } }])) };
  let intents = w.order.map((dog) => ({ kind: 'call', dog }) as const);
  for (let i = 0; i < seconds * SIM_HZ; i++) {
    w = stepWorld(w, intents, ctx);
    intents = [];
    each(w);
  }
}

describe('a sitting dog faces out toward the viewer', () => {
  it('never stays sitting turned side-on or further from the camera for more than a moment, nor facing the back wall', () => {
    for (const { name, ctx, roster } of homes()) {
      for (const tired of [false, true]) {
        let longest = 0, worst = '', sat = 0, backWall = 0;
        for (let seed = 1; seed <= 10; seed++) {
          const away: Record<string, number> = {};
          calmSession(ctx, roster, seed, 120, tired, (w) => {
            for (const id of w.order) {
              const d = w.dogs[id] as SimDog;
              const seated = d.posture === 'sit' && d.posturePhase !== 'exit';
              if (seated) sat++;
              if (seated && facesBackWall(d.heading)) backWall++;
              away[id] = seated && offCamera(d) > TURNED_AWAY ? (away[id] ?? 0) + 1 / SIM_HZ : 0;
              if (away[id]! > longest) {
                longest = away[id]!;
                worst = `${name}${tired ? ', tired' : ''}, seed ${seed}, ${id} at t ${w.t.toFixed(1)}: ${d.mind.routine.kind}, ${(offCamera(d) / DEG).toFixed(0)} degrees from the camera`;
              }
            }
          });
        }
        console.info(`${name}${tired ? ', tired' : ''}: ${(sat / SIM_HZ).toFixed(0)} s seated; longest turned away ${longest.toFixed(1)} s ${worst}`);
        expect(sat, 'the dogs do sit in a calm session').toBeGreaterThan(30 * SIM_HZ);
        expect(backWall, 'steps sitting facing the back wall').toBe(0);
        expect(longest, worst).toBeLessThanOrEqual(AWAY_MAX_S);
      }
    }
  }, 120_000);

  it('turns no further from the viewer than SEATED_VIEW_RAD as it sits, whatever it would like to face', () => {
    for (const pos of [{ x: -1.2, z: -0.9 }, { x: 1.2, z: 0.5 }, { x: 0, z: -1 }, { x: 0.4, z: 0.6 }]) {
      const toViewer = headingTo(pos, viewerPoint(HOME));
      for (let wanted = -Math.PI; wanted < Math.PI; wanted += 0.1) {
        const h = seatedHeading(wanted, pos, HOME);
        expect(Math.abs(angleDelta(toViewer, h))).toBeLessThanOrEqual(SEATED_VIEW_RAD + 1e-9);
        // Already within it, it keeps what it would like.
        if (Math.abs(angleDelta(toViewer, wanted)) <= SEATED_VIEW_RAD) expect(h).toBe(wanted);
      }
    }
  });
});

describe('watching another dog', () => {
  it('lasts a few seconds, not half a minute', () => {
    const { ctx, roster } = homes()[0]!;
    let watches = 0, longest = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const started: Record<string, { readonly at: number; readonly until: number }> = {};
      calmSession(ctx, roster, seed, 120, false, (w) => {
        for (const id of w.order) {
          const r = (w.dogs[id] as SimDog).mind.routine;
          const was = started[id];
          // One watch: from when it is chosen to its end (a new watch chosen at once has its own deadline).
          if (r.kind === 'watch' && (!was || was.until !== r.until)) {
            if (was) longest = Math.max(longest, w.t - was.at);
            started[id] = { at: w.t, until: r.until };
            watches++;
          } else if (r.kind !== 'watch' && was) {
            longest = Math.max(longest, w.t - was.at);
            delete started[id];
          }
        }
      });
    }
    // At most 12 s at the calmest pace (routines lingerOf: 1.4 for the calmest dog).
    const most = 12 * Math.max(...DOG_PACKS.map((p) => 1.4 - p.personality.energy));
    console.info(`${watches} watches, the longest ${longest.toFixed(1)} s (at most ${most.toFixed(1)} s)`);
    expect(watches).toBeGreaterThan(5);
    expect(longest).toBeLessThanOrEqual(most + 0.1);
  }, 60_000);
});

describe('watching another dog from a sit', () => {
  it('looks at it only within a turn of its head, else out at the player', () => {
    const { ctx, roster } = homes()[0]!;
    let looks = 0, players = 0;
    const beyond: string[] = [];
    for (let seed = 1; seed <= 10; seed++) {
      calmSession(ctx, roster, seed, 120, false, (w) => {
        for (const id of w.order) {
          const d = w.dogs[id] as SimDog;
          if (d.mind.routine.kind !== 'watch' || d.posture !== 'sit' || d.posturePhase !== 'hold' || d.mind.glance) continue;
          const at = d.lookAt;
          if (at === 'player') players++;
          if (typeof at !== 'object' || at === null || !('x' in at)) continue;
          looks++;
          const off = Math.abs(angleDelta(d.heading, headingTo(d.pos, at)));
          if (off > WATCH_YAW_RAD + 0.05) beyond.push(`seed ${seed}, ${id} at t ${w.t.toFixed(2)}: ${(off / DEG).toFixed(0)} degrees round`);
        }
      });
    }
    expect(looks, 'seated watches of another dog').toBeGreaterThan(SIM_HZ * 10);
    expect(beyond.slice(0, 3)).toEqual([]);
    console.info(`seated watching: ${(looks / SIM_HZ).toFixed(0)} s looking at the other dog, ${(players / SIM_HZ).toFixed(0)} s at the player`);
  }, 60_000);
});

describe('sleepy, and a tired dog', () => {
  it('shows sleepy only lying down or napping, never sitting up, standing or getting up', () => {
    for (const { name, ctx, roster } of homes()) {
      let sleepy = 0;
      const elsewhere: string[] = [];
      for (let seed = 1; seed <= 6; seed++) {
        calmSession(ctx, roster, seed, 120, true, (w) => {
          for (const id of w.order) {
            const d = w.dogs[id] as SimDog;
            if (d.mood !== 'sleepy') continue;
            sleepy++;
            if (!(d.posture === 'lie' || d.posture === 'nap') || d.posturePhase === 'exit') {
              elsewhere.push(`${name}, seed ${seed}, ${id} at t ${w.t.toFixed(2)}: ${d.posture} ${d.posturePhase ?? ''}`);
            }
          }
        });
      }
      expect(sleepy, `${name}: tired dogs do rest sleepily`).toBeGreaterThan(60 * SIM_HZ);
      expect(elsewhere.slice(0, 5)).toEqual([]);
    }
  }, 60_000);

  it('lies down or naps rather than sitting up', () => {
    for (const pack of [...DOG_PACKS, ...fakePacks()]) {
      const ctx = fakeContext([pack]);
      const base = createWorld(ctx, { seed: 1, roster: [pack.id] }).dogs[pack.id] as SimDog;
      const dog: SimDog = { ...base, wants: { ...base.wants, rest: SLEEPY_AT } };
      let rng = 7, rests = 0;
      for (let i = 0; i < 400; i++) {
        const next = chooseRoutine({ ...dog, rng }, { pack, layout: HOME, now: 10, bowls: { food: null, foodLeft: 0, water: 0 }, toys: {}, others: [], index: 0, count: 1 });
        rng = next.rng;
        const r = next.routine;
        if (r.kind !== 'rest') continue;
        rests++;
        expect(r.posture, pack.id).not.toBe('sit');
        // Lying down, it goes to the rug (or a sunbeam it loves) and faces out into the room (a nap spot has its own way to face).
        if (r.posture === 'lie') {
          expect(r.goal, pack.id).not.toBeNull();
          const inSun = distance(r.goal!, HOME.spots.sunbeam) < 0.3;
          expect(inSun || distance(r.goal!, HOME.spots.rug) < 0.5, pack.id).toBe(true);
          const facing = inSun ? HOME.spots.sunbeam.facing! : headingTo(r.goal!, viewerPoint(HOME));
          expect(Math.abs(angleDelta(facing, r.facing ?? Math.PI)), pack.id).toBeLessThan(0.01);
        }
      }
      expect(rests, pack.id).toBeGreaterThan(100);
    }
  });
});

describe('sitting or lying down beside a bowl or the basket', () => {
  it('settles just clear of it first, so getting up never swings its hind end over it', () => {
    const props = HOME.obstacles.filter((o) => o.r <= 0.2 && distance(o, HOME.spots.sofa) > 0.05);
    expect(props.length).toBeGreaterThanOrEqual(3);
    let tried = 0;
    for (const prop of props) {
      for (const posture of ['sit', 'lie'] as const) {
        for (let a = 0; a < 2 * Math.PI; a += Math.PI / 8) {
          const radius = 0.207;
          const pos = { x: prop.x + Math.sin(a) * (prop.r + radius + 0.005), z: prop.z + Math.cos(a) * (prop.r + radius + 0.005) };
          // Only where a dog can stand (not into the sofa or past the walls).
          if (!isFree(pos, radius, HOME)) continue;
          tried++;
          const goal = restPlace(pos, posture, radius, HOME);
          expect(goal, `${posture} at ${pos.x.toFixed(2)}, ${pos.z.toFixed(2)}`).not.toBeNull();
          // Arriving anywhere near the goal (5 cm) still leaves its hind end clear of every small prop.
          for (const o of props) expect(distance(goal!, o) - 0.05).toBeGreaterThanOrEqual(o.r + radius + PROP_REST_GAP_M - 1e-6);
        }
      }
    }
    expect(tried).toBeGreaterThan(20);
  });
});

describe('a dog sitting at rest', () => {
  it('looks at something: the player when it has nothing else to look at, never left to its clip head', () => {
    // The calm audit (2026-12-18): sitting at rest with no look of its own (between its glances), a dog was left
    // to its clip's head, lowered and turned aside with its eyes cast down, which read as downcast (8.2, 8.3).
    let seated = 0, unlooked = 0;
    for (const { ctx, roster } of homes()) {
      for (let seed = 1; seed <= 6; seed++) {
        calmSession(ctx, roster, seed, 90, false, (w) => {
          for (const id of roster) {
            const d = w.dogs[id] as SimDog;
            if (d.posture !== 'sit' || d.posturePhase !== 'hold') continue;
            seated++;
            if (d.lookAt === null) unlooked++;
          }
        });
      }
    }
    console.info(`seated at rest: ${unlooked} of ${seated} steps with nothing looked at`);
    expect(seated).toBeGreaterThan(5000);
    // (Only where a look would turn its head across the other dog's face close by: then straight ahead.)
    expect(unlooked / seated).toBeLessThan(0.02);
  }, 60_000);
});

describe('a dog standing about', () => {
  it('turns all the way to the clear side when the nearer turn has no room', () => {
    const ctx = fakeContext(fakePacks(), { features: { 'move.toys': 'walk-on' } });
    // A walk for space ends beside another dog. The short turn would bring their heads together.
    let facing = 0, held = 0;
    calmSession(ctx, ['a', 'b', 'c'], 8, 52, false, (w) => {
      if (w.t < 50) return;
      const d = w.dogs.b as SimDog;
      if (d.mind.turnHeldFor > 0) held++;
      facing = angleDelta(headingTo(d.pos, viewerPoint(HOME)), d.heading) / DEG;
    });
    expect(held).toBe(0);
    expect(facing).toBeCloseTo(-80, 1);
  });

  it.each([undefined, 'walk-round', 'walk-on'] as const)('never stays long with its back to the viewer, idle, sniffing or at play (floor toys %s)', (mode) => {
    // The toss audit (2026-12-18): a dog stood 4 to 5 s at the toy basket under the window with its back to
    // the room, at play with a toy or sniffing, which reads as turning away or waiting at the window (8.2, 8.4).
    let longest = 0, where = '', standing = 0;
    for (const { name, ctx: base, roster } of homes()) {
      const ctx = mode ? { ...base, features: { 'move.toys': mode } } : base;
      for (let seed = 1; seed <= 8; seed++) {
        const spell: Record<string, number> = {};
        calmSession(ctx, roster, seed, 120, false, (w) => {
          for (const id of roster) {
            const d = w.dogs[id] as SimDog;
            const pack = ctx.packs.get(id)!;
            const shown = (['idle', 'sniff', 'wag', 'play_bounce'] as const).some((loop) => d.action === resolveAction(pack, loop));
            const away = Math.abs(angleDelta(headingTo(d.pos, viewerPoint(HOME)), d.heading)) > 110 * DEG;
            // (Not a turn held up by the other dog's body, which waits for room, nor a dog at a toy it is after,
            // which faces it to pick it up: those are other matters.)
            const still = d.posture === 'stand' && d.posturePhase === null && d.speed < 0.02 && shown && d.mind.body.gesture === null &&
              d.mind.turnHeldFor === 0 && d.mind.routine.kind !== 'toy';
            if (still) standing++;
            spell[id] = still && away ? (spell[id] ?? 0) + 1 / SIM_HZ : 0;
            if ((spell[id] ?? 0) > longest) {
              longest = spell[id] ?? 0;
              where = `${name}, seed ${seed}, slot ${roster.indexOf(id) + 1}, t ${w.t.toFixed(2)}, ${d.mind.routine.kind}`;
            }
          }
        });
      }
    }
    console.info(`standing about with its back to the viewer: at most ${longest.toFixed(2)} s (${where}); ${standing} steps standing about`);
    expect(standing).toBeGreaterThan(5000);
    // (A moment to settle, BACK_TURN_S, the turn itself, and at most a held step or two before it: 6.8 s before the fix.)
    expect(longest, where).toBeLessThanOrEqual(3.5);
  }, 120_000);
});
