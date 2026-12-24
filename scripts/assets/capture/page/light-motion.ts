/** A capture-only study of the approved room as the visual clock changes. */
import { EngineStore } from '@babylonjs/core/Engines/engineStore';
import { DOG_PACKS } from '../../../../src/dogs/registry';
import { createGameView } from '../../../../src/engine/gameView';
import { HOME } from '../../../../src/scenes/home/layout';
import { SIDE_LAMP_ID } from '../../../../src/scenes/home/sideLamps';
import { createWorld } from '../../../../src/sim/world';
import type { GameFeatures } from '../../../../src/config/gates';
import { lampClock } from './lamp-clock';

const canvas = document.querySelector<HTMLCanvasElement>('#study')!;
const query = new URLSearchParams(location.search);
const startHour = Number(query.get('hour') ?? '8');
const localTime = new Date(2026, 11, 21, startHour);
const lamps = query.has('lamps');
const visitor = query.has('visitor');
const fineClock = lamps || visitor;
const wholeFloor = query.get('camera') === 'far';
const features: GameFeatures = {
  'home.outside': 'pocket-park', 'home.daylight': lamps ? 'local-clock-lamps' : 'local-clock',
  'home.outsideLife': visitor ? 'bird' : 'still',
};
const ctx = { layout: HOME, packs: new Map(DOG_PACKS.map((pack) => [pack.id, pack])), features };
const world = createWorld(ctx, { seed: 42, roster: DOG_PACKS.map((pack) => pack.id) });
// Anchor the fine clock before the view takes its first wall reading.
const origin = performance.now();
let wallMs = origin;
const useStudyTime = () => Object.defineProperty(performance, 'now', { configurable: true, value: () => wallMs });
if (fineClock) useStudyTime();
const view = await createGameView(canvas, DOG_PACKS, { layout: HOME, features, quality: 'balanced', reducedMotion: lamps && wholeFloor, lightingTime: () => localTime, timeoutMs: 120_000 });
for (const pack of DOG_PACKS) view.setOutfit(pack.id, pack.defaultOutfit, localTime);
if (!lamps && wholeFloor) view.askTossView('widen');
// A manually stepped capture clock controls view wall seconds, not the game clock.
// Hold the ordinary starting idle scene, letting the existing idle, gaze and vitals advance.
if (!fineClock) {
  wallMs = performance.now();
  useStudyTime();
}
let elapsed = 0;
const output = document.createElement('canvas');
output.width = Math.round(canvas.clientWidth * devicePixelRatio);
output.height = Math.round(canvas.clientHeight * devicePixelRatio);
const painter = output.getContext('2d')!;
const fps = 24;
function render() {
  const current = { ...world, t: elapsed, tick: Math.round(elapsed * 60) };
  view.render(current, current, 0);
}
const bird = EngineStore.LastCreatedScene!.getTransformNodeByName('bird-garden');
const clock = fineClock ? lampClock((seconds) => {
  elapsed = seconds;
  wallMs = origin + seconds * 1000;
  render();
  return { dogs: view.debug.probe().dogs, visitor: !!bird?.isEnabled() };
}) : null;
function draw() {
  if (clock) return clock.frame();
  wallMs += 1000 / fps;
  elapsed += 1 / fps;
  render();
}
// Observe the actual scene. The visitor's own clock, direction and visibility checks stay in charge.
function readRoom() {
  const scene = EngineStore.LastCreatedScene!;
  // The floor receives both pairs of lamps. The garden has its own, separate lights.
  const floor = scene.getMeshByName('floor: honey oak floor')!;
  const active = floor.lightSources.filter((light) => light.isEnabled());
  const sun = active.find((light) => light.name === 'window sun');
  const casters = !lamps && floor.receiveShadows && sun?.shadowEnabled
    ? sun.getShadowGenerator()?.getShadowMap()?.renderList : null;
  return {
    daylight: active.filter((light) => !light.name.startsWith(SIDE_LAMP_ID)).map((light) => light.intensity),
    lamps: active.filter((light) => light.name.startsWith(SIDE_LAMP_ID)).map((light) => light.intensity),
    shadows: DOG_PACKS.filter(({ id }) => {
      if (!lamps) {
        const root = scene.getTransformNodeByName(`dog ${id}`);
        return root && casters?.some((mesh) => mesh.isEnabled() && mesh.isVisible && mesh.isDescendantOf(root));
      }
      const mesh = scene.getMeshByName(`soft shadow under dog ${id}`);
      return mesh?.isEnabled() && mesh.isVisible && mesh.visibility > 0;
    }).length,
    visitor: bird?.isEnabled() ? {
      x: bird.position.x, y: bird.position.y, perched: scene.getMeshByName('garden bird contact shadow')?.isEnabled(),
    } : null,
  };
}
// Settle the camera and the standing idles before any recorded frame.
for (let n = 0; n < 120; n++) draw();
Object.assign(window, { lightStudy: {
  fps,
  timing: () => clock?.report(),
  subjects: DOG_PACKS.map((pack) => ({ id: pack.id, breath: pack.morphs.breath })),
  // Draw one ordinary second at a time during the quiet lead-in, without encoding it.
  waitSecond() {
    for (let n = 0; n < fps; n++) draw();
    return elapsed;
  },
  frame(minute: number) {
    localTime.setHours(0, 0, Math.round(minute * 60), 0);
    draw();
    painter.drawImage(canvas, 0, 0, output.width, output.height);
    return { png: output.toDataURL('image/png').split(',')[1], probe: view.debug.probe(), room: fineClock ? readRoom() : undefined };
  },
  framing: () => view.debug.framing(),
} });
