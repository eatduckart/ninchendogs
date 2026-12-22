/** A capture-only study of the approved room as the visual clock changes. */
import { DOG_PACKS } from '../../../../src/dogs/registry';
import { createGameView } from '../../../../src/engine/gameView';
import { HOME } from '../../../../src/scenes/home/layout';
import { createWorld } from '../../../../src/sim/world';
import type { GameFeatures } from '../../../../src/config/gates';

const canvas = document.querySelector<HTMLCanvasElement>('#study')!;
const query = new URLSearchParams(location.search);
const startHour = Number(query.get('hour') ?? '8');
const localTime = new Date(2026, 11, 21, startHour);
const features: GameFeatures = { 'home.outside': 'pocket-park', 'home.daylight': 'local-clock', 'home.outsideLife': 'still' };
const ctx = { layout: HOME, packs: new Map(DOG_PACKS.map((pack) => [pack.id, pack])), features };
const world = createWorld(ctx, { seed: 42, roster: DOG_PACKS.map((pack) => pack.id) });
const view = await createGameView(canvas, DOG_PACKS, { layout: HOME, features, quality: 'balanced', reducedMotion: false, lightingTime: () => localTime, timeoutMs: 120_000 });
for (const pack of DOG_PACKS) view.setOutfit(pack.id, pack.defaultOutfit, localTime);
if (query.get('camera') === 'far') view.askTossView('widen');
// A manually stepped capture clock controls view wall seconds, not the game clock.
// Hold the ordinary starting idle scene, letting the existing idle, gaze and vitals advance.
let wallMs = performance.now();
Object.defineProperty(performance, 'now', { configurable: true, value: () => wallMs });
let elapsed = 0;
const output = document.createElement('canvas');
output.width = Math.round(canvas.clientWidth * devicePixelRatio);
output.height = Math.round(canvas.clientHeight * devicePixelRatio);
const painter = output.getContext('2d')!;
const fps = 24;
function draw() {
  wallMs += 1000 / fps;
  elapsed += 1 / fps;
  const current = { ...world, t: elapsed, tick: Math.round(elapsed * 60) };
  view.render(current, current, 0);
}
// Settle the camera and the standing idles before any recorded frame.
for (let n = 0; n < 120; n++) draw();
Object.assign(window, { lightStudy: {
  fps,
  subjects: DOG_PACKS.map((pack) => ({ id: pack.id, breath: pack.morphs.breath })),
  frame(minute: number) {
    localTime.setHours(0, 0, Math.round(minute * 60), 0);
    draw();
    painter.drawImage(canvas, 0, 0, output.width, output.height);
    return { png: output.toDataURL('image/png').split(',')[1], probe: view.debug.probe() };
  },
  framing: () => view.debug.framing(),
} });
