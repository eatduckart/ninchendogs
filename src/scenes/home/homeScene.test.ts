import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameFeatures } from '../../config/gates';
import { flightPoint } from '../../sim/tossArc';
import { tossView } from '../../sim/tossPath';
import type { ToyFlight, ToyState, World } from '../../sim/types';
import { blendFit, fitFarFraming, fitNearFraming, projectToScreen, roomFraming } from './camera';
import { closeUpFit } from './closeUp';
import * as closeUp from './closeUp';
import { createHomeScene, type HomeScene } from './homeScene';
import { HOME } from './layout';
import { silentCanvas } from './silentCanvas';

const world = (t: number, ball: ToyState): World => ({
  t, tick: Math.round(t * 60), dogs: {}, order: [], bowls: { food: null, foodLeft: 0, water: 1 }, toys: { ball }, events: [],
});

describe('a tossed toy as the home scene draws it', () => {
  let engine: NullEngine | null = null;
  afterEach(() => {
    engine?.dispose();
    engine = null;
  });

  const build = (features?: GameFeatures): { scene: Scene; home: HomeScene } => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    return { scene, home: createHomeScene(scene, HOME, 'low', features, undefined, [], closeUp) };
  };

  it('keeps the options chosen for this scene', () => {
    const features = { 'home.daylight': 'daytime', 'home.outside': 'painted' } as const;
    expect(build(features).home.features).toBe(features);
  });

  describe('touching a toy on the floor', () => {
    const pos = { x: 0, z: 0.05 };
    const resting = { pos, heldBy: null, inFlight: null };
    const ray = (at = pos) => ({ origin: { ...at, y: 3 }, direction: { x: 0, y: -1, z: 0 } });
    const draw = (home: HomeScene, curr: World, prev = curr) =>
      home.update({ prev, curr, simTime: curr.t, alpha: 1, gripOf: () => null });

    it.each([undefined, 'button', 'drag'] as const)('picks the drawn toy only for drag, with option %s', option => {
      const { home } = build(option ? { 'play.dragToss': option } : undefined);
      draw(home, world(1, resting));
      const hit = option === 'drag' ? { kind: 'toy', toy: 'ball' } : { kind: 'floor' };
      expect(home.pick(ray())).toMatchObject({ ...hit, at: pos });
      // A small ball still has 44 CSS pixels of room for the finger.
      const edge = { ...pos, x: 0.08 };
      expect(home.pick(ray(edge), 0.0014)).toMatchObject({ ...hit, at: edge });
      expect(home.pick(ray({ ...pos, x: 0.2 }), 0.0014)?.kind).toBe('floor');
    });

    it('picks the nearer centre when two touch areas overlap', () => {
      const { home } = build({ 'play.dragToss': 'drag' });
      const rope = { ...resting, pos: { ...pos, x: 0.26 } };
      draw(home, { ...world(1, resting), toys: { ball: resting, rope } });
      const at = (x: number) => home.pick(ray({ ...pos, x }), 0.003);
      expect(at(0.1)).toMatchObject({ kind: 'toy', toy: 'ball' });
      expect(at(0.16)).toMatchObject({ kind: 'toy', toy: 'rope' });
    });

    it.each(['button', 'drag'] as const)('checks the hand separately for each loose toy on each draw with %s', option => {
      const { scene, home } = build({ 'play.dragToss': option });
      const ball = scene.getTransformNodeByName('toy ball')!;
      const disc = scene.getMeshByName('soft shadow under toy ball')!;
      const rope = { ...resting, pos: { ...pos, x: 0.5 } };
      const curr = { ...world(1, resting), toys: { ball: resting, rope } };
      draw(home, curr);
      expect(ball.isEnabled() && disc.isEnabled()).toBe(true);
      const at = ball.position.clone();
      const hand = new Set<string>();
      const toyInHand = (id: string) => hand.has(id);
      // The hand changes between draws of the very same sim step.
      for (const held of [['ball'], ['ball', 'rope'], ['rope'], []]) {
        hand.clear();
        for (const id of held) hand.add(id);
        home.update({ prev: curr, curr, alpha: 1, simTime: curr.t, gripOf: () => null, toyInHand });
        const visible = option === 'button' || !held.includes('ball');
        expect(ball.isEnabled()).toBe(visible);
        expect(disc.isEnabled()).toBe(visible);
        expect(home.pick(ray())?.kind).toBe(option === 'drag' && visible ? 'toy' : 'floor');
        const ropeVisible = option === 'button' || !held.includes('rope');
        expect(scene.getTransformNodeByName('toy rope')!.isEnabled()).toBe(ropeVisible);
        expect(scene.getMeshByName('soft shadow under toy rope')!.isEnabled()).toBe(ropeVisible);
        expect(home.pick(ray(rope.pos))?.kind).toBe(option === 'drag' && ropeVisible ? 'toy' : 'floor');
        if (visible) expect(ball.position).toEqual(at);
      }
    });

    it('shows the launch and a toy being taken even if the gesture is still present', () => {
      const { scene, home } = build({ 'play.dragToss': 'drag' });
      const ball = scene.getTransformNodeByName('toy ball')!;
      const grip = new TransformNode('front grip', scene);
      grip.position.set(0.1, 0.25, 0.2);
      const frame = (prev: World, curr: World) => {
        home.update({ prev, curr, simTime: curr.t, alpha: 1, gripOf: () => grip, toyInHand: () => true });
        return ball.isEnabled();
      };
      const down = world(1, resting);
      draw(home, down);
      expect(frame(down, down)).toBe(false);
      const flight = { from: { x: 0, z: 2.7 }, to: pos, startedAt: 1.1, duration: 0.6, height: 0.6, arc: 0.3 };
      const sight = { eye: { x: 0, y: 2, z: 4 }, until: 3 };
      expect(frame(down, world(1.1, { ...resting, inFlight: flight, sight }))).toBe(true);
      expect(ball.position.z).toBe(flight.from.z);
      draw(home, down);
      expect(frame(down, down)).toBe(false);
      const held = { ...resting, heldBy: 'dog-a' };
      expect(frame(down, world(1.2, held))).toBe(true);
      expect(ball.position.z).toBeCloseTo(grip.position.z);
      expect(frame(world(1.2, held), world(1.6, held))).toBe(true);
      expect(ball.position.z).toBeCloseTo(grip.position.z);
    });

    it('keeps a nudge in the hand until cancellation, then shows its current position and shadow', () => {
      const { scene, home } = build({ 'play.dragToss': 'drag' });
      const ball = scene.getTransformNodeByName('toy ball')!;
      const disc = scene.getMeshByName('soft shadow under toy ball')!;
      const inFlight: ToyFlight = { from: pos, to: { ...pos, x: 0.24 }, startedAt: 1, duration: 0.5, height: 0, arc: 0, motion: 'roll' };
      const curr = world(1.25, { ...resting, inFlight, sight: null });
      const frame = { prev: curr, curr, simTime: curr.t, alpha: 1, gripOf: () => null };
      home.update({ ...frame, toyInHand: () => true });
      expect(ball.isEnabled()).toBe(false);
      expect(disc.isEnabled()).toBe(false);
      home.update({ ...frame, toyInHand: () => false });
      expect(ball.isEnabled()).toBe(true);
      expect(disc.isEnabled()).toBe(true);
      expect(ball.position.x).toBeGreaterThan(pos.x);
      expect(ball.position.x).toBeLessThan(inFlight.to.x);
    });

    it('offers only a settled toy, never a grip, handoff, request, flight, landing step or perch', () => {
      const { home } = build({ 'play.dragToss': 'drag' });
      const held = world(1, { ...resting, heldBy: 'dog-a' });
      const down = world(2, resting);
      const flight = world(4, { ...resting, inFlight: { from: pos, to: pos, startedAt: 4, duration: 0.5, height: 0, arc: 0.3 } });
      draw(home, held);
      expect(home.pick(ray())?.kind).toBe('floor');
      draw(home, down, held);
      expect(home.pick(ray())?.kind).toBe('floor');
      draw(home, world(3, resting), down);
      expect(home.pick(ray())?.kind).toBe('toy');
      draw(home, world(3.1, { ...resting, asked: { to: pos, camera: null, tryAt: 3.2, until: null } }));
      expect(home.pick(ray())?.kind).toBe('floor');
      draw(home, flight);
      expect(home.pick(ray())?.kind).toBe('floor');
      draw(home, world(4.5, resting), flight);
      expect(home.pick(ray())?.kind).toBe('floor');
      draw(home, world(5, { ...resting, pos: HOME.spots.sofa }));
      expect(home.pick(ray(HOME.spots.sofa))?.kind).not.toBe('toy');
      draw(home, { ...world(6, resting), toys: {} });
      expect(home.pick(ray())?.kind).toBe('floor');
    });
  });

  /** Plays a world forward frame by frame (four frames to a sim step), giving each toy position drawn. */
  const play = (home: HomeScene, ball: TransformNode, states: readonly World[]): Array<{ x: number; y: number; z: number }> => {
    const drawn: Array<{ x: number; y: number; z: number }> = [];
    for (let i = 1; i < states.length; i++) {
      const prev = states[i - 1] as World, curr = states[i] as World;
      for (const alpha of [0.25, 0.5, 0.75, 1]) {
        home.update({ prev, curr, alpha, simTime: prev.t + (curr.t - prev.t) * alpha, gripOf: () => null });
        drawn.push({ x: ball.position.x, y: ball.position.y, z: ball.position.z });
      }
    }
    return drawn;
  };

  /** The sim's own record of a flight, step by step (as world.ts flyToys keeps it). */
  const steps = (lying: ToyState | null, flight: ToyFlight, until: number): World[] => {
    const out: World[] = [];
    if (lying) out.push(world(flight.startedAt - 1 / 60, lying));
    for (let t = flight.startedAt; t <= until + 1e-9; t += 1 / 60) {
      const u = Math.min(1, (t - flight.startedAt) / flight.duration);
      out.push(world(t, u >= 1 ? { pos: flight.to, heldBy: null, inFlight: null } : { pos: flightPoint(flight, t), heldBy: null, inFlight: flight }));
    }
    return out;
  };

  it('starts a toy tossed from where it lies on its spot, and never shows a second of it or a jump', () => {
    const { scene, home } = build();
    const lying = { x: 0.3, z: -0.4 };
    const flight: ToyFlight = { from: lying, to: { x: -0.2, z: -0.6 }, startedAt: 2, duration: 0.6, height: 0, arc: 0.3 };
    const ball = scene.getTransformNodeByName('toy ball') as TransformNode;
    expect(ball).toBeTruthy();
    // One of each toy, and nothing else named for it.
    expect(scene.transformNodes.filter((n) => n.name.startsWith('toy ball'))).toHaveLength(1);
    const drawn = play(home, ball, steps({ pos: lying, heldBy: null, inFlight: null }, flight, 2.8));
    expect(drawn[0]?.x).toBeCloseTo(lying.x);
    expect(drawn[0]?.z).toBeCloseTo(lying.z);
    for (let i = 1; i < drawn.length; i++) {
      const a = drawn[i - 1] as { x: number; y: number; z: number }, b = drawn[i] as { x: number; y: number; z: number };
      // A quarter of a sim step apart: never more than a couple of centimetres.
      expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), `frame ${i}`).toBeLessThan(0.03);
    }
  });

  it('reaches the end of its arc the moment it lands, with no step across the floor on the frame it lands', () => {
    const { scene, home } = build();
    // A flight that does not end on a sim step: it lands part-way between two.
    const flight: ToyFlight = { from: { x: 0, z: 2.7 }, to: { x: -0.2, z: -0.6 }, startedAt: 2, duration: 1.11, height: 0.6, arc: 0.4 };
    const ball = scene.getTransformNodeByName('toy ball') as TransformNode;
    const drawn = play(home, ball, steps(null, flight, 3.3));
    // Near the end of the flight the toy moves about 5 cm a sim step: a quarter of that a frame.
    const late = drawn.slice(Math.floor(drawn.length * 0.6));
    for (let i = 1; i < late.length; i++) {
      const a = late[i - 1] as { x: number; z: number }, b = late[i] as { x: number; z: number };
      expect(Math.hypot(b.x - a.x, b.z - a.z), `frame ${i}`).toBeLessThan(0.02);
    }
    const last = drawn[drawn.length - 1] as { x: number; z: number };
    expect(last.x).toBeCloseTo(flight.to.x);
    expect(last.z).toBeCloseTo(flight.to.z);
  });
});

/** The camera's toss flags for a frame (engine/tossFrame.ts). */
const toss = (hold: boolean, widen = false, still = false) => ({ hold, widen, still });

describe('the player\'s view, as a toss is sent with it', () => {
  let engine: NullEngine | null = null;
  afterEach(() => {
    engine?.dispose();
    engine = null;
  });

  it.each(['close-up', 'close-up-expressions', 'room', undefined] as const)(
    'uses the selected subject only in a closer view (%s) and keeps a toss in the room', (mode) => {
      silentCanvas();
      engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      const home = createHomeScene(scene, HOME, 'low', { 'home.closeUp': mode }, undefined, [], closeUp);
      const hud = { topPx: 52, bottomPx: 108, heightPx: 844 };
      const subjects = [{ id: 'a', x: -0.25, z: 0.4, y: 0, height: 0.5 }, { id: 'b', x: 0.55, z: -0.3, y: 0, height: 0.375 }];
      const selected = subjects[1];
      home.fit(390 / 844);
      home.frameCamera(subjects, 1 / 60, true, undefined, hud);
      const room = home.camera.position.clone();
      const camera = home.tossCamera();
      home.frameCamera(subjects, 1 / 60, true, undefined, hud, selected.id);
      if (!mode || mode === 'room') {
        expect(home.camera.position).toEqual(room);
        expect(home.tossViewReady()).toBe(true);
        return;
      }
      const close = closeUpFit(selected, HOME, hud);
      expect(home.camera.position).toMatchObject(close.position);
      expect(home.camera.fov).toBeCloseTo(close.fov);
      expect(home.tossViewReady()).toBe(false);
      expect(home.tossCamera()).toEqual(camera);
      home.frameCamera(subjects, 1 / 60, true, undefined, hud, subjects[0].id);
      expect(home.camera.position).toMatchObject(closeUpFit(subjects[0], HOME, hud).position);
      home.frameCamera(subjects, 1 / 60, true, undefined, hud, 'another');
      expect(home.camera.position).toEqual(room);
      for (const flags of [toss(true), toss(false, true), toss(false, false, true)]) {
        home.frameCamera(subjects, 1 / 60, true, flags, hud, selected.id);
        expect(home.camera.position).toEqual(room);
        expect(home.tossViewReady()).toBe(true);
      }
    },
  );

  it.each([true, false])('keeps the selected view clear as a companion crosses it (reduced %s)', (reduced) => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const home = createHomeScene(scene, HOME, 'low', { 'home.closeUp': 'close-up' }, undefined, [], closeUp);
    const hud = { heightPx: 844, topPx: 8, bottomPx: 108 };
    const subject = { id: 'a', ...HOME.spots.sunbeam, y: 0, height: 0.375, radius: 0.207 };
    const clear = closeUpFit(subject, HOME, hud);
    const dt = 1 / 60;
    home.fit(390 / 844);
    let previous: Vector3 | undefined;
    let velocity = Vector3.Zero();
    for (let i = 0; i <= 480; i++) {
      const x = Math.min(0.95, Math.max(-0.25, 0.35 + (i - 240) * dt * 0.6));
      const other = { id: 'b', x, z: 0.56, y: 0, height: 0.5, radius: 0.22 };
      home.frameCamera([other, subject], dt, reduced, undefined, hud, subject.id);
      const position = home.camera.position.clone();
      if (i >= 130 && previous) {
        const view = home.camera.getViewMatrix(true).multiply(home.camera.getProjectionMatrix(true));
        const edge = (y: number) => Vector3.TransformCoordinates(new Vector3(subject.x, y, subject.z), view).y;
        const free = hud.heightPx - hud.topPx - hud.bottomPx;
        const share = (edge(subject.height) - edge(0)) * hud.heightPx / (2 * free);
        expect(share).toBeGreaterThanOrEqual(0.55);
        expect(share).toBeLessThanOrEqual(0.65);
        const speed = position.subtract(previous).scale(1 / dt);
        expect(speed.subtract(velocity).length()).toBeLessThan(0.25);
        velocity = speed;
      }
      previous = position;
      if (i === 240) expect(position.y).toBeGreaterThan(0.857);
      if (i === 480) expect(position).toMatchObject(clear.position);
    }
  });

  it.each([false, true])('passes both headings and reaches through the crossing (reduced %s)', (reduced) => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const home = createHomeScene(scene, HOME, 'low', { 'home.closeUp': 'close-up' }, undefined, [], closeUp);
    const hud = { heightPx: 844, topPx: 8, bottomPx: 108 };
    const dog = { id: 'a', ...HOME.spots.sunbeam, y: 0, height: 0.375, radius: 0.207, heading: HOME.spots.sunbeam.facing,
      reach: { reachM: 0.255, lowReachM: 0.3, halfWidthM: 0.13 } };
    const other = { id: 'b', x: 0, z: 0.56, y: 0, height: 0.5, radius: 0.22, heading: Math.PI / 2,
      reach: { reachM: 0.33, lowReachM: 0.385, halfWidthM: 0.17 } };
    const straight = closeUpFit(dog, HOME, hud);
    const bearing = (p: { x: number; z: number }) => Math.atan2(p.x - dog.x, p.z - dog.z);
    const axis = bearing(straight.position);
    const dt = 1 / 60;
    home.fit(390 / 844);
    let previous: Vector3 | undefined;
    let velocity = Vector3.Zero();
    let left = 0, right = 0;
    for (let i = 0; i <= 540; i++) {
      other.x = Math.min(1.15, Math.max(-0.46, 0.34 + (i - 270) * dt * 0.6));
      home.frameCamera([other, dog], dt, reduced, undefined, hud, dog.id);
      const position = home.camera.position.clone();
      if (i > 130 && previous) {
        const speed = position.subtract(previous).scale(1 / dt);
        expect(speed.subtract(velocity).length()).toBeLessThan(0.25);
        velocity = speed;
        const angle = bearing(position) - axis;
        left = Math.min(left, angle);
        right = Math.max(right, angle);
        expect(Math.abs(position.x)).toBeLessThan(HOME.roomHalfWidth);
        expect(Math.abs(angle)).toBeLessThan(Math.PI / 2);
        const view = home.camera.getViewMatrix(true).multiply(home.camera.getProjectionMatrix(true));
        const edge = (y: number) => Vector3.TransformCoordinates(new Vector3(dog.x, y, dog.z), view).y;
        const share = (edge(dog.height) - edge(0)) * hud.heightPx / (2 * (hud.heightPx - hud.topPx - hud.bottomPx));
        expect(share).toBeGreaterThanOrEqual(0.55);
        expect(share).toBeLessThanOrEqual(0.65);
      }
      previous = position;
    }
    // One continuous move to one side of the line, then back to the player.
    expect(Math.max(-left, right)).toBeGreaterThan(0.1);
    expect(Math.min(-left, right)).toBeLessThan(0.01);
    expect(home.camera.position).toMatchObject(straight.position);
    // A stationary approach, with the two subjects supplied in either order.
    other.x = 0.34;
    for (const pair of [[other, dog], [dog, other]]) {
      const goal = closeUpFit(dog, HOME, hud, undefined, pair);
      for (let i = 0; i < 240; i++) home.frameCamera(pair, dt, reduced, undefined, hud, dog.id);
      expect(home.camera.position).toMatchObject(goal.position);
      expect(Math.abs(bearing(goal.position) - axis)).toBeGreaterThan(0.1);
    }
  });

  it.each([false, true])('aims at the resting pose on the same draw (reduced %s)', (reduced) => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const home = createHomeScene(scene, HOME, 'low', { 'home.closeUp': 'close-up' }, undefined, [], closeUp);
    const hud = { heightPx: 844, topPx: 8, bottomPx: 108 };
    const dog = { id: 'a', x: 0.00895014, z: -0.3411721, y: 0, height: 0.5, heading: -1.42753327,
      reach: { reachM: 0.33, lowReachM: 0.385, halfWidthM: 0.17 } };
    const closeHead = { x: -0.02244595, y: 0.30906215, z: -0.31440803 };
    const state = world(3.8, { pos: { x: 0, z: 0 }, heldBy: null, inFlight: null });
    home.fit(390 / hud.heightPx);
    home.frameCamera([dog], 1 / 60, reduced, undefined, hud);
    for (let i = 0; i < (reduced ? 1 : 180); i++) {
      home.frameCamera([dog], 1 / 60, reduced, undefined, hud, dog.id);
      const eye = home.camera.position.clone();
      home.update({ prev: state, curr: state, alpha: 1, simTime: state.t, gripOf: () => null, closeHead });
      expect(home.camera.position).toEqual(eye);
    }
    const projection = Matrix.PerspectiveFovRH(home.camera.fov, 390 / hud.heightPx, 0.1, 60);
    const view = home.camera.getViewMatrix(true).multiply(projection);
    const edge = new Vector3(0.11706131, 0.22673032, -0.3261818);
    expect(Math.abs(Vector3.TransformCoordinates(edge, view).x)).toBeLessThan(1);
  });

  it.each([true, false])('is done with a close view before the room camera rests, as the dogs walk on (reduced %s)', (reduced) => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const home = createHomeScene(scene, HOME, 'low', { 'home.closeUp': 'close-up' }, undefined, [], closeUp);
    home.fit(390 / 844);
    let later = 0;
    for (let k = 0; k < 12; k++) {
      const a = { id: 'a', x: -0.8 + (k % 8) * 0.2, y: 0, z: -0.2 + (k % 5) * 0.2, height: 0.4 };
      const b = { id: 'b', x: 0.9 - (k % 7) * 0.25, y: 0, z: 0.5 - (k % 6) * 0.2, height: 0.5 };
      /** From the way back on both walk, past each other. */
      const draw = (walked: number, id?: string) => home.frameCamera(
        [{ ...a, x: Math.min(1, a.x + walked) }, { ...b, x: Math.max(-1, b.x - walked) }], 1 / 60, reduced, undefined, undefined, id);
      for (let i = 0; i < 240; i++) draw(0);
      expect(home.closeViewDone()).toBe(true);
      for (let i = 0; i < 180; i++) {
        draw(0, 'a');
        expect(home.closeViewDone()).toBe(false);
      }
      const before = home.tossCamera();
      let done = -1, moving = 0;
      for (let i = 0; i < 240; i++) {
        draw(i * 0.35 / 60);
        if (done < 0 && home.closeViewDone()) done = i;
        // Once the room's own it stays so, at rest or not.
        if (done >= 0) expect(home.closeViewDone()).toBe(true);
        if (done >= 0 && !home.tossViewReady()) {
          moving++;
          // A throw is aimed through the room as it is now, still moving, and not through the one before the visit.
          expect(home.tossCamera()).not.toEqual(before);
        }
      }
      expect(done).toBeGreaterThanOrEqual(0);
      expect(done).toBeLessThan(2 * 60);
      if (moving > 60) later++;
    }
    // (With reduced motion the room's camera cuts, so it is always at rest.)
    if (reduced) expect(later).toBe(0);
    else expect(later).toBeGreaterThan(3);
  });

  it.each([true, false])('frames the pose just drawn through a greeting and Back (reduced %s)', (reduced) => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const home = createHomeScene(scene, HOME, 'low', { 'home.closeUp': 'close-up' }, undefined, [], closeUp);
    const hud = { heightPx: 844, topPx: 8, bottomPx: 108 };
    const subject = { id: 'a', x: 0.291, y: 0, z: 0.535, height: 0.375, heading: -0.674 };
    const head = { x: 0.371, y: 0.527, z: 0.4 };
    const state = world(3.8, { pos: { x: 0, z: 0 }, heldBy: null, inFlight: null });
    const frame = { prev: state, curr: state, alpha: 1, simTime: state.t, gripOf: () => null, closeHead: head };
    home.fit(390 / 844);
    const draw = (id?: string) => {
      home.frameCamera([subject], 1 / 60, reduced, undefined, hud, id);
      const position = home.camera.position.clone();
      home.update(frame);
      expect(home.camera.position).toEqual(position);
      home.camera.getViewMatrix(true);
      return home.camera.getTarget().clone();
    };
    const room = draw();
    let last = room;
    for (let i = 0; i < (reduced ? 1 : 180); i++) last = draw(subject.id);
    const standing = closeUpFit(subject, HOME, hud);
    expect(last.y).toBeGreaterThan(standing.target.y + 0.08);
    expect(last.x).toBeGreaterThan(standing.target.x);
    const back = draw();
    if (reduced) expect(back).toEqual(room);
    else expect(Vector3.Distance(back, last)).toBeLessThan(0.05);
    for (let i = 0; i < 240; i++) last = draw();
    expect(last).toEqual(room);
    expect(home.tossViewReady()).toBe(true);
  });

  it.each([[884, 1104, true], [1280, 800, true], [340, 780, false]] as const)(
    'holds the room reference through a close view and a resize to %i × %i (widen %s)', (width, height, widen) => {
      silentCanvas();
      engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      const home = createHomeScene(scene, HOME, 'low', { 'home.closeUp': 'close-up' }, undefined, [], closeUp);
      const subjects = [{ id: 'a', x: 0.25, z: 0.3, y: 0, height: 0.5 }];
      home.fit(390 / 844);
      for (let i = 0; i < 300; i++) home.frameCamera(subjects, 1 / 60, false);
      const room = home.tossCamera();
      for (let i = 0; i < 210; i++) home.frameCamera(subjects, 1 / 60, false, undefined, undefined, 'a');
      const near = home.camera.position.clone();
      expect(home.tossViewReady()).toBe(false);
      home.fit(width / height);
      expect(home.camera.position).toEqual(near);
      const request = toss(false, widen, !widen);
      let previous = near;
      let velocity = Vector3.Zero();
      let frames = 0;
      while (!home.tossViewReady() && frames < 360) {
        expect(home.tossCamera()).toEqual(room);
        home.frameCamera(subjects, 1 / 60, false, request);
        const speed = home.camera.position.subtract(previous).scale(60);
        expect(speed.subtract(velocity).length()).toBeLessThan(0.25);
        previous = home.camera.position.clone();
        velocity = speed;
        frames++;
      }
      expect(frames).toBeGreaterThan(20);
      expect(home.tossViewReady()).toBe(true);
      const sent = home.tossCamera();
      expect(sent.aspect).toBeCloseTo(width / height);
      expect(home.camera.position).toMatchObject(tossView(HOME, [], sent).fit.position);
    },
  );

  it('is the screen\'s shape and the very framing drawn, with where it is easing to only while it still eases', () => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const drawn = (home: HomeScene): { x: number; y: number; z: number } => ({ x: home.camera.position.x, y: home.camera.position.y, z: home.camera.position.z });
    const subjects = [{ x: 0.3, z: -0.2, y: 0, height: 0.5 }, { x: -0.2, z: -0.4, y: 0, height: 0.375 }];
    const home = createHomeScene(scene, HOME, 'low');
    home.fit(0.46);
    for (let i = 0; i < 600; i++) home.frameCamera(subjects, 1 / 60, false);
    // Settled on the dogs: the view the sim judges a toss in is the one on screen, and nothing to ease to.
    const still = home.tossCamera();
    expect(still.aspect).toBeCloseTo(0.46);
    expect(still.goal).toBeNull();
    expect(tossView(HOME, [], still).fit.position).toEqual(expect.objectContaining({ x: expect.closeTo(drawn(home).x, 9), y: expect.closeTo(drawn(home).y, 9), z: expect.closeTo(drawn(home).z, 9) }));
    // A dog runs off to the side: the camera sets off after it, and says where it is going.
    const apart = [{ x: 1.3, z: 0.5, y: 0, height: 0.5 }, { x: -0.2, z: -0.4, y: 0, height: 0.375 }];
    for (let i = 0; i < 12; i++) home.frameCamera(apart, 1 / 60, false);
    const moving = home.tossCamera();
    expect(moving.goal).not.toBeNull();
    expect(tossView(HOME, [], moving).fit.position.x).toBeCloseTo(drawn(home).x, 9);
    // Held for the toss while it moves: it comes to rest within its calm braking bound (never stopping
    // dead in a frame), where the view sent with the toss said it would, and stays there.
    const goal = moving.goal!;
    const resting = tossView(HOME, [], { ...moving, zoom: goal.zoom, pan: goal.pan, lift: goal.lift, goal: null }).fit.position;
    let last = drawn(home);
    let lastSpeed = Math.abs(moving.goal!.pan - moving.pan) > 0 ? -1 : 0;
    let worstChange = 0;
    for (let i = 0; i < 90; i++) {
      home.frameCamera(subjects, 1 / 60, false, toss(true));
      const now = drawn(home);
      const speed = Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z) * 60;
      if (lastSpeed >= 0) worstChange = Math.max(worstChange, Math.abs(speed - lastSpeed) * 60);
      lastSpeed = speed;
      last = now;
    }
    // Each of the zoom, the slide and the rise sheds speed within its own bound (hurried here: a dog ran
    // toward the edge), so the camera's speed as a whole changes by under three of them a second, each second.
    expect(worstChange).toBeLessThan(3 * 6);
    expect(Math.hypot(last.x - resting.x, last.y - resting.y, last.z - resting.z)).toBeLessThan(0.03);
    const at = drawn(home);
    for (let i = 0; i < 30; i++) home.frameCamera(subjects, 1 / 60, false, toss(true));
    expect(drawn(home)).toEqual(at);
    // Standing still for a toss to be judged, it stays wherever the dogs go.
    for (let i = 0; i < 30; i++) home.frameCamera(apart, 1 / 60, false, toss(false, false, true));
    expect(drawn(home)).toEqual(at);
    // Under reduced motion it holds one framing: nothing to ease to.
    home.frameCamera(subjects, 1 / 60, true);
    expect(home.tossCamera().goal).toBeNull();
  });

  it('uses the new tray on the first draw after folding during flight, then holds that framing', () => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const home = createHomeScene(scene, HOME, 'low');
    const subjects = [{ x: 0.3, z: 0.7, y: 0, height: 0.5 }, { x: -0.3, z: 0.6, y: 0, height: 0.375 }];
    const wide = { heightPx: 844, topPx: 52, bottomPx: 261 };
    const cover = { ...wide, bottomPx: 353 };
    home.fit(736 / 844);
    home.frameCamera(subjects, 1 / 60, false, toss(true), wide);
    home.fit(340 / 844);
    // The resize event may arrive before the new drawer measurement.
    home.frameCamera(subjects, 1 / 60, false, toss(true), cover);
    const camera = home.tossCamera();
    const fit = tossView(HOME, [], camera).fit;
    for (const s of subjects) {
      const feet = projectToScreen(fit, 340 / 844, { ...s, z: s.z + s.height / 2 });
      expect(feet.y * 844).toBeLessThan(844 - 392);
    }
    home.frameCamera(subjects, 1 / 60, false, toss(true), { ...cover, bottomPx: 392 });
    expect(home.tossCamera()).toEqual(camera);
  });

  it.each([true, false])('judges a toss in the drawn view over enlarged controls, widen %s', (widen) => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const home = createHomeScene(scene, HOME, 'low');
    const subjects = [{ x: 0.3, z: 0.7, y: 0, height: 0.5 }, { x: -0.3, z: 0.6, y: 0, height: 0.375 }];
    const hud = { heightPx: 844, topPx: 60, bottomPx: 408 };
    home.fit(340 / hud.heightPx);
    home.frameCamera(subjects, 1 / 60, false, toss(false), hud);
    const ask = toss(false, widen, !widen);
    for (let i = 0; i < 5 * 60; i++) home.frameCamera(subjects, 1 / 60, false, ask, hud);
    expect(home.tossViewReady()).toBe(true);
    const camera = home.tossCamera();
    expect(camera.lift).toBeLessThan(0);
    expect(camera.goal).toBeNull();
    const judged = tossView(HOME, [], camera).fit.position;
    expect(home.camera.position.asArray()).toEqual([judged.x, judged.y, judged.z]);
    // The controls have closed while the toy flies.
    for (let i = 0; i < 60; i++) home.frameCamera(subjects, 1 / 60, false, toss(true), { ...hud, bottomPx: 150 });
    expect(home.tossCamera()).toEqual(camera);
  });

  it('widened for a toss (gate G2 home.tossView), is ready only once it stands still at the whole floor, and that is the view the toss is judged in and drawn while it flies', () => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const drawn = (home: HomeScene): { x: number; y: number; z: number } => ({ x: home.camera.position.x, y: home.camera.position.y, z: home.camera.position.z });
    const subjects = [{ x: 0.1, z: 0.5, y: 0, height: 0.5 }, { x: -0.2, z: 0.4, y: 0, height: 0.375 }];
    const home = createHomeScene(scene, HOME, 'low');
    home.fit(0.46);
    for (let i = 0; i < 400; i++) home.frameCamera(subjects, 1 / 60, false);
    // Standing still as asked (following the dogs): a toss waiting only for the camera to rest could go.
    expect(home.tossViewReady()).toBe(true);
    // The picker opens: it eases out, and is not ready while it is still on its way.
    home.frameCamera(subjects, 1 / 60, false, toss(false, true));
    expect(home.tossViewReady()).toBe(false);
    let frames = 1;
    for (; frames < 6 * 60 && !home.tossViewReady(); frames++) home.frameCamera(subjects, 1 / 60, false, toss(false, true));
    expect(home.tossViewReady()).toBe(true);
    const view = home.tossCamera();
    expect(view.goal).toBeNull();
    expect(view.zoom).toBe(1);
    const at = drawn(home);
    expect(tossView(HOME, [], view).fit.position).toEqual(expect.objectContaining({ x: expect.closeTo(at.x, 9), y: expect.closeTo(at.y, 9), z: expect.closeTo(at.z, 9) }));
    // The toss is sent and the toy flies: the camera holds that very view, wherever the dogs run.
    const running = [{ x: 1.2, z: 0.7, y: 0, height: 0.5 }, { x: -1.1, z: -0.9, y: 0, height: 0.375 }];
    for (let i = 0; i < 90; i++) home.frameCamera(running, 1 / 60, false, toss(true, i < 1));
    expect(drawn(home)).toEqual(at);
    // A refit between frames keeps the wider view it was asked for, rather than re-aiming at the dogs.
    home.frameCamera(subjects, 1 / 60, false, toss(false, true));
    home.fit(0.46);
    expect(drawn(home)).toEqual(at);
  });

  it.each([['flies', toss(true)], ['waits for the wider view', toss(false, true)]] as const)(
    'folded or turned while a toss %s, cuts to the whole floor of the new shape (where the toy goes stays in view)',
    (_, flags) => {
      silentCanvas();
      engine = new NullEngine();
      const scene = new Scene(engine);
      scene.useRightHandedSystem = true;
      const subjects = [{ x: 0.1, z: 0.5, y: 0, height: 0.5 }, { x: -0.2, z: 0.4, y: 0, height: 0.375 }];
      const home = createHomeScene(scene, HOME, 'low');
      home.fit(390 / 844);
      for (let i = 0; i < 400; i++) home.frameCamera(subjects, 1 / 60, false);
      for (let i = 0; i < 30; i++) home.frameCamera(subjects, 1 / 60, false, flags);
      // Unfolded: the new shape's whole-floor framing at once, and it stays there while the toss lasts.
      const unfolded = 884 / 1104;
      home.fit(unfolded);
      const near = fitNearFraming(unfolded, HOME), far = fitFarFraming(unfolded, HOME);
      const room = roomFraming(near, far, unfolded, HOME);
      const expected = blendFit(near, far, room.zoom, room.pan, room.lift).position;
      const at = { x: home.camera.position.x, y: home.camera.position.y, z: home.camera.position.z };
      expect(at.x).toBeCloseTo(expected.x, 6);
      expect(at.y).toBeCloseTo(expected.y, 6);
      expect(at.z).toBeCloseTo(expected.z, 6);
      for (let i = 0; i < 30; i++) home.frameCamera(subjects, 1 / 60, false, flags);
      expect(home.camera.position.x).toBeCloseTo(expected.x, 6);
      expect(home.camera.position.y).toBeCloseTo(expected.y, 6);
      expect(home.camera.position.z).toBeCloseTo(expected.z, 6);
      expect(home.tossViewReady()).toBe(true);
    },
  );
});

describe('a toy\'s shadow and its way along the floor', () => {
  let engine: NullEngine | null = null;
  afterEach(() => {
    engine?.dispose();
    engine = null;
  });

  const build = (): { scene: Scene; home: HomeScene } => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    return { scene, home: createHomeScene(scene, HOME, 'high') };
  };

  const at = (t: number, toy: string, state: ToyState): World => ({
    t, tick: Math.round(t * 60), dogs: {}, order: [], bowls: { food: null, foodLeft: 0, water: 1 }, toys: { [toy]: state }, events: [],
  });

  it('casts no shadow of its own into the sun\'s shadow map: a soft disc on the floor right under it shows where it is, fainter the higher it flies', () => {
    const { scene, home } = build();
    // The toss audit: high in a toss, a toy's sun shadow slid across empty floor far from it.
    const toyMeshes = new Set(scene.meshes.filter((m) => /^toy /.test(m.name) || m.parent?.name.startsWith('toy ')));
    expect(toyMeshes.size).toBeGreaterThan(0);
    const casters = scene.lights.flatMap((light) => {
      const shadows = (light as unknown as { getShadowGenerator?: () => { getShadowMap: () => { renderList: unknown[] | null } | null } | null }).getShadowGenerator?.();
      return shadows?.getShadowMap()?.renderList ?? [];
    });
    expect(casters.length).toBeGreaterThan(0);
    for (const mesh of casters) expect(toyMeshes.has(mesh as never), (mesh as { name: string }).name).toBe(false);
    // In the air: the disc stays under the toy, fainter at the top of its arc than near the floor.
    const flight: ToyFlight = { from: { x: 0, z: 2.7 }, to: { x: -0.2, z: -0.6 }, startedAt: 1, duration: 1.2, height: 0.6, arc: 0.6 };
    const disc = scene.getMeshByName('soft shadow under toy ball');
    const ball = scene.getTransformNodeByName('toy ball') as TransformNode;
    expect(disc).toBeTruthy();
    let low = Infinity, high = -Infinity;
    for (let t = 1; t <= 2.3; t += 1 / 60) {
      const state: ToyState = { pos: { x: 0, z: 0 }, heldBy: null, inFlight: flight };
      home.update({ prev: at(t - 1 / 60, 'ball', state), curr: at(t, 'ball', state), alpha: 1, simTime: t, gripOf: () => null });
      expect(disc!.isEnabled()).toBe(true);
      expect(disc!.position.x).toBeCloseTo(ball.position.x, 6);
      expect(disc!.position.z).toBeCloseTo(ball.position.z, 6);
      const lift = flightPoint(flight, t).lift;
      if (lift > 0.8) low = Math.min(low, disc!.visibility);
      if (lift < 0.1) high = Math.max(high, disc!.visibility);
    }
    expect(low).toBeLessThan(high);
  });

  it('keeps its shadow while a dog takes it up from the floor, fading it with the handoff; and leaves none behind when it is not in the room', () => {
    // The review of the toss fixes: the disc vanished the moment a dog gripped the toy, with the toy
    // still easing up from the floor, and a toy no longer in the room would have left its disc behind.
    const { scene, home } = build();
    const disc = scene.getMeshByName('soft shadow under toy ball');
    expect(disc).toBeTruthy();
    const grip = new TransformNode('grip of dog-a', scene);
    grip.position.set(0.1, 0.25, 0.2);
    const lying: ToyState = { pos: { x: 0.1, z: 0.4 }, heldBy: null, inFlight: null };
    const held: ToyState = { ...lying, heldBy: 'dog-a' };
    const frame = (t: number, prev: ToyState, curr: ToyState): void =>
      home.update({ prev: at(t - 1 / 60, 'ball', prev), curr: at(t, 'ball', curr), alpha: 1, simTime: t, gripOf: () => grip });
    frame(1, lying, lying);
    const full = disc!.visibility;
    expect(disc!.isEnabled()).toBe(true);
    // Gripped: the toy is still down where it lay as the handoff begins, its shadow under it...
    frame(1 + 1 / 60, lying, held);
    expect(disc!.isEnabled()).toBe(true);
    expect(disc!.visibility).toBeGreaterThan(full * 0.5);
    // ...fading as it comes up to the mouth, and none of its own once it is there.
    let last = disc!.visibility;
    for (let t = 1 + 2 / 60; t < 1.3; t += 1 / 60) {
      frame(t, held, held);
      if (disc!.isEnabled()) expect(disc!.visibility).toBeLessThanOrEqual(last + 1e-9);
      last = disc!.isEnabled() ? disc!.visibility : 0;
    }
    expect(disc!.isEnabled()).toBe(false);
    // A toy no longer in the room: no disc left lying where it was.
    frame(2, lying, lying);
    expect(disc!.isEnabled()).toBe(true);
    home.update({ prev: at(2, 'ball', lying), curr: { ...at(2 + 1 / 60, 'ball', lying), toys: {} }, alpha: 1, simTime: 2 + 1 / 60, gripOf: () => grip });
    expect(disc!.isEnabled()).toBe(false);
  });

  it('slides or rolls along the floor when nosed aside or rolled back, never turning over end on end', () => {
    const { scene, home } = build();
    for (const [toy, motion] of [['rope', 'slide'], ['ball', 'roll']] as const) {
      const flight: ToyFlight = { from: { x: 0.2, z: -0.3 }, to: { x: 0.55, z: -0.4 }, startedAt: 1, duration: 0.45, height: 0, arc: 0, motion };
      const node = scene.getTransformNodeByName(`toy ${toy}`) as TransformNode;
      let rest: Quaternion | null = null;
      for (let t = 1 - 1 / 60; t <= 1.6; t += 1 / 60) {
        const state: ToyState = t < 1.45 ? { pos: flight.from, heldBy: null, inFlight: flight } : { pos: flight.to, heldBy: null, inFlight: null };
        home.update({ prev: at(t - 1 / 60, toy, state), curr: at(t, toy, state), alpha: 1, simTime: t, gripOf: () => null });
        const q = (node.rotationQuaternion as Quaternion).clone();
        rest ??= q;
        // The toy's own up stays up (a slide), or turns only about the level axis across its way (a roll): never end over end along it.
        const up = new Vector3(0, 1, 0).applyRotationQuaternion(q);
        if (motion === 'slide') expect(up.y, `${toy} at ${t.toFixed(2)}`).toBeGreaterThan(0.999);
        else {
          const across = new Vector3(0.1, 0, 0.35).normalize();
          expect(Math.abs(Vector3.Dot(up, across)), `${toy} at ${t.toFixed(2)}`).toBeLessThan(1e-6);
        }
        expect(Math.abs(flightPoint(flight, t).spin)).toBe(0);
      }
      // It comes to rest just as it lies: no turn left over when it stops.
      const end = (node.rotationQuaternion as Quaternion).clone();
      expect(Math.abs(Quaternion.Dot(end, rest!))).toBeGreaterThan(0.999);
    }
  });
});
