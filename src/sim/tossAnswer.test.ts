import { describe, expect, expectTypeOf, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { TOY_IDS, type ToyId } from '../game/ids';
import { fitFarFraming, fitNearFraming, followFraming } from '../scenes/home/camera';
import { HOME, perchHeightAt } from '../scenes/home/layout';
import { nextRandom } from './rng';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import { VIEW_ASPECT } from './tossPath';
import type { Intent, TossCamera, ToyState, World } from './types';
import { createWorld, stepWorld } from './world';

/**
 * A toss the player asks for is never silently refused (the toss audit found tosses that simply did
 * not happen when no clear way was found). It goes; or, the toy still in the air or no clear way just
 * then, it waits and goes as soon as it can; or, when no way clears in time, the guide says there is no
 * clear spot for it (a 'no-room' event, captioned). A toy in a dog's mouth is shown as with that dog,
 * so it is not offered.
 */
const WAIT_S = 2;
const SLACK_S = 0.3;

it('allows the same optional drag aim on each waiting toss and omits it for the Toy button', () => {
  type Waiting = NonNullable<ToyState['asked']>;
  type Next = NonNullable<Waiting['more']>[number];
  type Aim = Pick<Extract<Intent, { kind: 'toss-toy' }>, 'aim'>;
  expectTypeOf<Pick<Waiting, 'aim'>>().toEqualTypeOf<Aim>();
  expectTypeOf<Pick<Next, 'aim'>>().toEqualTypeOf<Aim>();

  const ctx = fakeContext(DOG_PACKS, { features: { 'play.dragToss': 'drag' } });
  const start = createWorld(ctx, { seed: 4, roster: DOG_PACKS.map(p => p.id) });
  const button = { kind: 'toss-toy', toy: 'ball', to: { x: 0, z: -0.3 } } as const;
  const { asked } = stepWorld(start, [button, button, button], ctx).toys.ball!;
  expect(asked).toBeDefined();
  expect(asked).not.toHaveProperty('aim');
  expect(asked!.more).toHaveLength(1);
  expect(asked!.more![0]).not.toHaveProperty('aim');
});

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

const near = fitNearFraming(VIEW_ASPECT, HOME), far = fitFarFraming(VIEW_ASPECT, HOME);

function cameraFor(mode: 'far' | 'follow', w: World): TossCamera {
  if (mode === 'far') return { aspect: VIEW_ASPECT, zoom: 1, pan: 0, goal: null };
  const subjects = w.order.map((id) => {
    const d = w.dogs[id] as SimDog;
    const pack = DOG_PACKS.find((p) => p.id === id);
    return { x: d.pos.x, z: d.pos.z, y: perchHeightAt(HOME, d.pos), height: pack?.model.heightM ?? 0.4 };
  });
  const f = followFraming(near, far, VIEW_ASPECT, HOME, subjects);
  return { aspect: VIEW_ASPECT, zoom: f.zoom, pan: f.pan, lift: f.lift, goal: null };
}

// The follow framing leaves less room, and the share that goes swings from 70% to 82% between groups of six
// sessions, so it is measured over 44 (2026-12-21: 79.9% over 60 sessions before the turn-round correction, 79.7% with it).
describe.each([['far', 6], ['follow', 44]] as const)('a toss the player asks for (%s framing)', (mode, sessions) => {
  it.each([undefined, 0, 0.5, 1])('goes, waits and then goes, or is said to have no room, practice %s', (practice) => {
    const roster = DOG_PACKS.map((p) => p.id);
    const ctx = fakeContext(DOG_PACKS, practice === undefined ? {} : { features: {
      'play.fetchPractice': 'practice', practice: Object.fromEntries(roster.map((id) => [id, practice])),
    } });
    let asked = 0, went = 0, said = 0, picked = 0;
    for (let seed = 1; seed <= sessions; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const draw = seeded(seed * 6007);
      /** Each toss not yet answered: the toy, and when it was asked for. */
      const open = new Map<ToyId, number>();
      /** When each toss still waiting, asked while its toy was in the air, saw that toy come to rest. */
      const landed = new Map<ToyId, number>();
      // Let even the last request finish. The wait bound below applies until every answer arrives.
      const inputSteps = 60 * 75;
      for (let step = 0; step < inputSteps || (open.size > 0 && step < inputSteps + 60 * 10); step++) {
        const intents: Intent[] = [];
        const u = step < inputSteps ? draw() : 1;
        if (u < 0.01) {
          const toy = TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId;
          // As the Care sheet offers it: not a toy a dog is holding, nor one already waiting to go.
          if (!w.toys[toy]?.heldBy && !open.has(toy)) {
            asked++;
            open.set(toy, w.t);
            landed.delete(toy);
            intents.push({ kind: 'toss-toy', toy, to: { x: draw() * 2.4 - 1.2, z: draw() * 1.8 - 1.2 }, camera: cameraFor(mode, w) });
          }
        } else if (u < 0.013) intents.push({ kind: 'call', dog: roster[Math.floor(draw() * roster.length)] as string });
        const next = stepWorld(w, intents, ctx);
        for (const [toy, since] of open) {
          const t = next.toys[toy];
          // Count only a new launch. A prior roll continuing into its own flight is the same request.
          if (t?.inFlight && t.sight && t.inFlight.startedAt === next.t && t.inFlight !== w.toys[toy]?.then) {
            expect(t.asked).toBeFalsy();
            went++;
            open.delete(toy);
          } else if (next.events.some((e) => e.kind === 'no-room' && e.toy === toy)) {
            said++;
            open.delete(toy);
          } else if (t?.heldBy) {
            // A dog picked it up meanwhile (on its way after it already): it is with that dog now, and the
            // guide says so as it happens ("<name> picks up the <toy>."), so this too is never without a word.
            expect(next.events.some((e) => e.kind === 'pickup' && e.toy === toy), `seed ${seed}, ${toy} picked up at ${next.t.toFixed(2)}`).toBe(true);
            picked++;
            open.delete(toy);
          } else {
            // Still waiting: never longer than the rest of its flight (when it was in the air) and the wait for room.
            // (Asked while it was in the air, its wait starts as it comes to rest, after that flight is over too.)
            const flight = w.toys[toy]?.inFlight ? (w.toys[toy]?.then ?? w.toys[toy]?.inFlight)! : null;
            if (flight) landed.set(toy, Math.max(landed.get(toy) ?? since, flight.startedAt + flight.duration));
            const landing = landed.get(toy) ?? since;
            expect(next.t - Math.max(since, landing), `seed ${seed}, ${toy} asked at ${since.toFixed(2)}`).toBeLessThan(WAIT_S + SLACK_S);
          }
        }
        w = next;
      }
      expect(open.size, `seed ${seed}`).toBe(0);
    }
    expect(went + picked + said).toBe(asked);
    expect(asked).toBeGreaterThan(sessions * 25);
    // (2026-12-18: in the tuned follow framing, nearer and lower on the dogs, 186 of 233 went: 0.75, was 0.8.)
    expect(went).toBeGreaterThan(asked * 0.75);
    console.info(`${mode}: ${asked} tosses asked for: ${went} went, ${said} said to have no room, ${picked} picked up by a dog first`);
  }, 120_000);
});
