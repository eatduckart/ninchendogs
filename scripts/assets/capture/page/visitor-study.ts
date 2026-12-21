/** A prop-only study of the bird on the actual window sill, in the game's room and light. */
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { createEngine } from '../../../../src/engine/gameView';
import { hardwareScalingLevel } from '../../../../src/engine/quality';
import { BIRD_PERCH_Z, BIRD_VISIT_SECONDS, birdMomentAt } from '../../../../src/scenes/home/birdSchedule';
import { buildGardenBird } from '../../../../src/scenes/home/gardenBird';
import { HOME, WINDOW } from '../../../../src/scenes/home/layout';
import { createHomeLighting } from '../../../../src/scenes/home/lighting';
import { createHomeMaterials } from '../../../../src/scenes/home/materials';
import { HOME_PALETTE } from '../../../../src/scenes/home/palette';
import { buildRoom } from '../../../../src/scenes/home/room';

const canvas = document.querySelector<HTMLCanvasElement>('#study')!;
const engine = createEngine(canvas);
engine.setHardwareScalingLevel(hardwareScalingLevel('balanced', window.devicePixelRatio));
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
scene.detachControl();
scene.clearColor = Color4.FromHexString(`${HOME_PALETTE.clear}FF`);
const hour = Number(new URLSearchParams(location.search).get('hour') ?? '13');
const materials = createHomeMaterials(scene, true);
createHomeLighting(scene, materials, 'balanced', () => new Date(2026, 11, 21, hour));
buildRoom(scene, HOME, materials);
const bird = buildGardenBird(scene, materials.blob);
const perch = { y: WINDOW.sill, z: HOME.wallZ + BIRD_PERCH_Z };
const camera = new TargetCamera('window study', new Vector3(0, 1.26, 1.95), scene);
camera.setTarget(new Vector3(0, 0.96, HOME.wallZ));
camera.fov = 0.50;
camera.minZ = 0.03;
scene.activeCamera = camera;
engine.resize();

const study = {
  seconds: BIRD_VISIT_SECONDS,
  async frame(direction: -1 | 1, seconds: number): Promise<string> {
    bird.show(birdMomentAt(seconds, direction), perch);
    await scene.whenReadyAsync();
    engine.beginFrame();
    scene.render();
    engine.endFrame();
    return canvas.toDataURL('image/png').split(',')[1];
  },
};
Object.assign(window, { visitorStudy: study });
