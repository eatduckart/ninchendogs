import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { flightPoint } from '../../sim/tossArc';
import type { ToyFlight, ToyState, World } from '../../sim/types';
import { createHomeScene, type HomeScene } from './homeScene';
import { HOME } from './layout';

/**
 * The room paints a few textures on a 2D canvas; a NullEngine in Node has none, so a canvas that
 * accepts every drawing call and draws nothing stands in for it here.
 */
function silentCanvas(): void {
  if ('OffscreenCanvas' in globalThis) return;
  const quiet: unknown = new Proxy(function quietCall() {}, {
    get: (_target, key) => (key === Symbol.toPrimitive ? () => 0 : quiet),
    set: () => true,
    apply: () => quiet,
  });
  (globalThis as Record<string, unknown>).OffscreenCanvas = class {
    constructor(public width: number, public height: number) {}
    getContext(): unknown {
      return quiet;
    }
  };
}

const world = (t: number, ball: ToyState): World => ({
  t, tick: Math.round(t * 60), dogs: {}, order: [], bowls: { food: null, foodLeft: 0, water: 1 }, toys: { ball }, events: [],
});

describe('a tossed toy as the home scene draws it', () => {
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
    return { scene, home: createHomeScene(scene, HOME, 'low', 'follow') };
  };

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

describe('the player\'s view, as a toss is sent with it', () => {
  let engine: NullEngine | null = null;
  afterEach(() => {
    engine?.dispose();
    engine = null;
  });

  it('is the screen\'s shape and the framing the camera holds, with where it is easing to only while it may move by itself', () => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const subjects = [{ x: 0.3, z: -0.2, y: 0, height: 0.5 }];
    const wide = createHomeScene(scene, HOME, 'low', 'wide');
    wide.fit(0.46);
    wide.frameCamera(subjects, 1 / 60, false);
    expect(wide.tossCamera()).toEqual({ aspect: 0.46, zoom: 1, pan: 0, goal: null });
    const follow = createHomeScene(scene, HOME, 'low', 'follow');
    follow.fit(16 / 9);
    follow.frameCamera(subjects, 1 / 60, false);
    const moving = follow.tossCamera();
    expect(moving.aspect).toBeCloseTo(16 / 9);
    expect(moving.goal).not.toBeNull();
    // Under reduced motion it holds one framing: nothing to ease to.
    follow.frameCamera(subjects, 1 / 60, true);
    expect(follow.tossCamera().goal).toBeNull();
  });
});
