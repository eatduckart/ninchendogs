import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { drawnProps } from './fetch';
import { clearance, headSpace } from './footprint';
import { angleDelta, distance } from './math';
import { isFree } from './navigation';
import { startToy } from './plan';
import { report, robotHome, robotPlayer, robotRun, switchesFor } from './robot';
import type { SimDog } from './state';
import { fakeContext, runFor } from './testing';
import type { Intent, SimContext, World } from './types';
import { TOY_SIZE_M } from './tossPath';
import { createWorld, stepWorld } from './world';

/** A dog carries one toy at a time: it sets down what it has before it goes after another. */
const ctx = fakeContext(DOG_PACKS);
/** The furniture on the floor as drawn: the basket's rim and the beds' long ends lie past the circles dogs walk round. */
const PROPS = drawnProps(HOME);
/** Room between a dog's lowered head and the nearest bowl, basket or bed as drawn (less than 0: over it). */
function headRoom(w: World, id: string): number {
  const d = w.dogs[id] as SimDog, pack = DOG_PACKS.find((p) => p.id === id)!;
  const self = { pos: d.pos, heading: d.heading, footprint: headSpace(pack, d.holding !== null, true) };
  return Math.min(...PROPS.map((o) => clearance(self, { pos: o, heading: 0, footprint: { front: 0, rear: 0, halfWidth: o.r } })));
}
/** Room between a toy, however it lies, and the nearest of them. */
const toyRoom = (w: World, toy: ToyId): number => Math.min(...PROPS.map((o) => distance(w.toys[toy]!.pos, o) - o.r - TOY_SIZE_M[toy]));
const heldBy = (w: World, id: string): string[] => Object.entries(w.toys).filter(([, t]) => t?.heldBy === id).map(([toy]) => toy);

/** One dog at home with the ball in its mouth, on its way to a second toy (across the rug). */
function carrying(id: string, seed: number, pos = { x: 0.1, z: 0.4 }, heading = 0, second = { x: 0.1, z: -0.45 }): World {
  const w = createWorld(ctx, { seed, roster: [id] });
  const dog = w.dogs[id] as SimDog;
  const other: ToyId = 'macaron';
  return {
    ...w,
    toys: { ...w.toys, ball: { ...w.toys.ball!, pos, heldBy: id, inFlight: null }, [other]: { ...w.toys[other]!, pos: second, heldBy: null, inFlight: null } },
    dogs: { [id]: { ...dog, pos, heading, holding: 'ball', mind: { ...dog.mind, routine: startToy(0, other, true, null) } } },
  };
}

describe('a dog that goes after another toy with one still in its mouth', () => {
  it.each(DOG_PACKS.map((p, i) => [i + 1, p.id] as const))('sets the first one down, then plays with the second (pack %i)', (_slot, id) => {
    let most = 0;
    const { world, events } = runFor(carrying(id, 5), ctx, 20, undefined, (_, next) => { most = Math.max(most, heldBy(next, id).length); });
    expect(most).toBe(1);
    const order = events.flatMap((e) => (e.kind === 'drop' || e.kind === 'pickup' ? [`${e.kind} ${e.toy}`] : []));
    expect(order.slice(0, 2)).toEqual(['drop ball', 'pickup macaron']);
    // The first toy lies on the floor again, for anyone to toss or pick up.
    expect(world.toys.ball?.heldBy === null || (world.dogs[id] as SimDog).holding === 'ball').toBe(true);
  });

  // Sessions of the robot player on today's switches, where a toy was still marked as with the dog after 21.6 and 42.8 s.
  it.each([[1381, 30], [1749, 50]])('keeps every toy within reach in a played session (seed %i)', (seed, seconds) => {
    expect(report(robotRun({ seed, switches: 'today', seconds }))).toEqual([]);
  });

  // Close beside the basket, a bed or a bowl, facing it: where the dogs stood in played sessions as the second toy took their fancy.
  it.each([
    ['the basket', 0.13, -0.812, -147], ['a bed', 0.459, -0.058, 69], ['the other bed', 0.5, -0.6, 125], ['the sofa', -1.048, 0.67, 140], ['the food bowl', -0.15, 0.1, -90],
  ] as const)('turns to where its head has room before it sets the first one down, beside %s', (_what, x, z, deg) => {
    for (const { id } of DOG_PACKS) {
      const start = carrying(id, 5, { x, z }, (deg * Math.PI) / 180, { x: 0.1, z: 0.3 });
      let w: World = { ...start, toys: { ball: start.toys.ball!, macaron: start.toys.macaron! } }, room = Infinity, put = false;
      expect(headRoom(w, id)).toBeLessThan(0);
      for (let i = 0; i < 60 * 8 && !(put && (w.dogs[id] as SimDog).mind.body.gesture !== 'drop'); i++) {
        w = stepWorld(w, [], ctx);
        if ((w.dogs[id] as SimDog).mind.body.gesture === 'drop') room = Math.min(room, headRoom(w, id));
        put ||= w.events.some((e) => e.kind === 'drop');
      }
      expect(put).toBe(true);
      expect(room).toBeGreaterThanOrEqual(0);
      expect(toyRoom(w, 'ball')).toBeGreaterThanOrEqual(0);
    }
  });

  /** The basket ahead and a third toy close by the dog's side toward it, which holds its turn. */
  function heldTurn(id: string): World {
    const start = carrying(id, 5, { x: 0.13, z: -0.812 }, (-147 * Math.PI) / 180, { x: 0.1, z: 0.3 });
    return { ...start, toys: { ball: start.toys.ball!, macaron: start.toys.macaron!, 'purple-chicken': { ...start.toys.macaron!, pos: { x: 0.1, z: -0.92 } } } };
  }

  it('plays on with the one it has when it cannot turn to such a place, and has room when it sets that down', () => {
    const { id } = DOG_PACKS[1]!;
    let w = heldTurn(id), room = Infinity, most = 0;
    for (let i = 0; i < 60 && heldBy(w, id).length > 0; i++) w = stepWorld(w, [], ctx);
    expect((w.dogs[id] as SimDog).mind.routine).toMatchObject({ kind: 'toy', toy: 'ball' });
    for (let i = 0; i < 60 * 45 && w.toys.ball!.heldBy === id; i++) {
      w = stepWorld(w, [], ctx);
      most = Math.max(most, heldBy(w, id).length);
      if ((w.dogs[id] as SimDog).mind.body.gesture === 'drop') room = Math.min(room, headRoom(w, id));
    }
    expect(w.toys.ball!.heldBy).toBeNull();
    expect(most).toBe(1);
    expect(room).toBeGreaterThanOrEqual(0);
  });

  it('keeps a toss of the other toy for after its own', () => {
    const { id } = DOG_PACKS[1]!;
    const { world } = runFor(heldTurn(id), ctx, 1, (w) => (w.tick === 2 ? [{ kind: 'toss-toy', toy: 'macaron', to: { x: 0.2, z: 0.5 } }] : []));
    expect((world.dogs[id] as SimDog).mind).toMatchObject({ routine: { kind: 'toy', toy: 'ball' }, nextToy: 'macaron' });
    const { events } = runFor(world, ctx, 40);
    expect(events.flatMap((e) => (e.kind === 'drop' || e.kind === 'pickup' ? [`${e.kind} ${e.toy}`] : [])).slice(0, 2)).toEqual(['drop ball', 'pickup macaron']);
  });

  // Every 5 cm and 15 degrees near a prop: a way to face that is only just wide enough was once found on one step and not on the next.
  it.each(DOG_PACKS.map((p, i) => [i + 1, p.id] as const))('turns one way only before it sets a toy down (pack %i)', (_slot, id) => {
    let turned = 0;
    const toAndFro: string[] = [];
    for (let x = -1.35; x <= 1.351; x += 0.05) for (let z = -1.15; z <= 0.951; z += 0.05) {
      if (!isFree({ x, z }, DOG_PACKS.find((p) => p.id === id)!.radius, HOME)) continue;
      for (let deg = 0; deg < 360; deg += 15) {
        const start = carrying(id, 5, { x, z }, (deg * Math.PI) / 180, { x: 0.1, z: 0.3 });
        if (headRoom(start, id) >= 0) continue;
        let w: World = { ...start, toys: { ball: start.toys.ball!, macaron: start.toys.macaron! } }, way = 0;
        for (let i = 0; i < 130; i++) {
          const was = w.dogs[id] as SimDog;
          w = stepWorld(w, [], ctx);
          const is = w.dogs[id] as SimDog, r = is.mind.routine;
          if (is.holding !== 'ball' || r.kind !== 'toy' || r.toy !== 'macaron' || is.mind.body.gesture === 'drop') break;
          const turn = Math.sign(angleDelta(was.heading, is.heading));
          if (turn && way && turn !== way) { toAndFro.push(`${x.toFixed(2)}, ${z.toFixed(2)}, ${deg}`); break; }
          if (turn) { way = turn; turned++; }
        }
      }
    }
    expect(turned).toBeGreaterThan(100);
    expect(toAndFro).toEqual([]);
  }, 60_000);

  // Every 10 cm and 45 degrees where there is no room as it stands, with each toy in its mouth, followed to where that toy lies.
  // (Behind the beds, by the wall, is a pocket no dog can walk into.)
  it.each(DOG_PACKS.flatMap((p, i) => (Object.keys(TOY_SIZE_M) as ToyId[]).map((toy) => [i + 1, toy, p] as const)))('has room for its head and the toy wherever it began (pack %i, %s)', (_slot, toy, pack) => {
    const id = pack.id, second: ToyId = toy === 'macaron' ? 'ball' : 'macaron', start = carrying(id, 5), dog = start.dogs[id] as SimDog, lying = start.toys.macaron!;
    const over: string[] = [];
    let starts = 0, playedOn = 0;
    for (let x = -1.35; x <= 1.351; x += 0.1) for (let z = -1.15; z <= 0.951; z += 0.1) for (let deg = 0; deg < 360; deg += 45) {
      const pos = { x, z }, heading = (deg * Math.PI) / 180;
      if (!isFree(pos, pack.radius, HOME) || (x > 1.2 && z > -0.5 && z < -0.25)) continue;
      let w: World = {
        ...start, toys: { [toy]: { ...lying, pos, heldBy: id }, [second]: { ...lying, pos: { x: 0.1, z: 0.3 } } },
        dogs: { [id]: { ...dog, pos, heading, holding: toy, mind: { ...dog.mind, routine: startToy(0, second, true, null) } } },
      };
      if (headRoom(w, id) >= 0.05) continue;
      starts++;
      let room = Infinity, played = false;
      for (let i = 0; i < 60 * 45 && w.toys[toy]!.heldBy === id; i++) {
        w = stepWorld(w, [], ctx);
        const d = w.dogs[id] as SimDog, r = d.mind.routine;
        played ||= r.kind === 'toy' && r.roomy !== undefined;
        if (d.mind.body.gesture === 'drop') room = Math.min(room, headRoom(w, id));
      }
      if (played) playedOn++;
      if (w.toys[toy]!.heldBy !== null || room < 0 || toyRoom(w, toy) < -0.001) over.push(`${x.toFixed(2)}, ${z.toFixed(2)}, ${deg}: head ${room.toFixed(3)}, toy ${toyRoom(w, toy).toFixed(3)}`);
    }
    expect(over).toEqual([]);
    expect(starts).toBeGreaterThan(200);
    expect(playedOn).toBeGreaterThan(20);
  }, 60_000);

  // Sessions where the head went over the basket's rim as the first toy was set down, and over a bed's rim after playing on.
  it.each([[1381, 30], [1749, 50], [1347, 150], [1886, 120]])('has room for its head in a played session (seed %i)', (seed, seconds) => {
    const { ctx: home, roster } = robotHome(seed, switchesFor('today', seed).values), play = robotPlayer(seed, home, roster);
    let w = createWorld(home, { seed, roster }), room = Infinity, looked = 0;
    for (let i = 0; i < seconds * 60; i++) {
      w = stepWorld(w, play(w), home);
      for (const id of roster) {
        const d = w.dogs[id] as SimDog, r = d.mind.routine;
        if (d.mind.body.gesture !== 'drop' || r.kind !== 'toy' || d.holding === null || (d.holding === r.toy && r.roomy === undefined)) continue;
        looked++;
        room = Math.min(room, headRoom(w, id));
      }
    }
    expect(looked).toBeGreaterThan(0);
    expect(room).toBeGreaterThanOrEqual(0);
  });

  // A close-up visit, then the ball: the toss is answered after the visit, and another toy takes the dog's fancy 11 s later.
  it.each(['close-up', 'close-up-expressions'])('sets the ball down after a close-up visit too (%s)', (option) => {
    const close = { ...ctx, features: { ...switchesFor('today', 139).values, 'home.closeUp': option } as SimContext['features'] };
    const roster = DOG_PACKS.map((p) => p.id), dog = roster[0]!;
    const stroke = { kind: 'pet', dog, region: 'head', strokeSpeed: 0 } as const;
    const at: Readonly<Record<number, readonly Intent[]>> = {
      1: roster.map((id) => ({ kind: 'call', dog: id })),
      300: [{ kind: 'serve-food', food: 'kibble' }],
      594: [{ kind: 'attend', dog }, { ...stroke, phase: 'start' }],
      595: [{ ...stroke, phase: 'end' }],
      597: [{ kind: 'toss-toy', toy: 'ball', to: { x: 0, z: -0.1375 }, camera: { aspect: 0.5, zoom: 1, pan: 0, goal: null } }],
    };
    let w = createWorld(close, { seed: 139, roster });
    let most = 0;
    const order: string[] = [];
    for (let tick = 1; tick <= 595 + 2600; tick++) {
      w = stepWorld(w, at[tick] ?? [], close);
      most = Math.max(most, heldBy(w, dog).length);
      for (const e of w.events) if ((e.kind === 'drop' || e.kind === 'pickup') && e.dog === dog) order.push(`${e.kind} ${e.toy}`);
    }
    expect(most).toBe(1);
    // Each toy it picks up is set down before the next one.
    expect(order.slice(0, 2)).toEqual(['pickup ball', 'drop ball']);
    order.forEach((e, i) => expect(e.startsWith(i % 2 ? 'drop' : 'pickup')).toBe(true));
  });
});
