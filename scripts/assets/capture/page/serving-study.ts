/** Prop-only gate study, using the game engine, materials and serving sequence. */
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { Scene } from '@babylonjs/core/scene';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { createEngine } from '../../../../src/engine/gameView';
import { hardwareScalingLevel } from '../../../../src/engine/quality';
import { SPOT_IDS, type FoodId } from '../../../../src/game/ids';
import type { BowlState } from '../../../../src/sim/types';
import type { HomeLayout } from '../../../../src/scenes/home/layout';
import { createHomeLighting } from '../../../../src/scenes/home/lighting';
import { createHomeMaterials } from '../../../../src/scenes/home/materials';
import { HOME_PALETTE } from '../../../../src/scenes/home/palette';
import { buildProps } from '../../../../src/scenes/home/props';
import { buildServePour, createPourSequence } from '../../../../src/scenes/home/servePour';

const canvas = document.querySelector<HTMLCanvasElement>('#study')!;
const engine = createEngine(canvas);
engine.setHardwareScalingLevel(hardwareScalingLevel('balanced', window.devicePixelRatio));
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
scene.detachControl();
scene.clearColor = Color4.FromHexString(`${HOME_PALETTE.clear}FF`);
const materials = createHomeMaterials(scene);
const lighting = createHomeLighting(scene, materials, 'balanced');
const surface = CreateGround('oak floor study', { width: 4, height: 4 }, scene);
surface.material = materials.floor;
surface.receiveShadows = true;
const planks = materials.floor.diffuseTexture;
if (planks instanceof Texture) {
  planks.wrapU = planks.wrapV = Texture.WRAP_ADDRESSMODE;
  planks.uScale = planks.vScale = 2;
}
const bowlAt = { x: 0, z: 0 };
const layout = { spots: Object.fromEntries(SPOT_IDS.map((id) => [id, id === 'food-bowl' ? bowlAt : { x: 10, z: 10 }])) } as unknown as HomeLayout;
const props = buildProps(scene, layout, materials, 'pieces');
for (const mesh of props.casters) {
  if (mesh.position.x === bowlAt.x && mesh.position.z === bowlAt.z) lighting.add(mesh);
  else mesh.setEnabled(false);
}
const drawing = buildServePour(scene, bowlAt, materials);
const camera = new TargetCamera('bowl study', new Vector3(0.53, 0.68, 0.92), scene);
camera.setTarget(new Vector3(0.03, 0.25, 0));
camera.fov = 0.61;
camera.minZ = 0.03;
scene.activeCamera = camera;
engine.resize();

const empty: BowlState = { food: null, foodLeft: 0, water: 0 };
let sequence = createPourSequence();
let before = 0;
const study = {
  start(): void {
    sequence = createPourSequence();
    sequence.frame(empty, 0, true);
    before = 0;
  },
  async frame(food: FoodId, seconds: number): Promise<string> {
    const drawn = sequence.frame({ ...empty, food, foodLeft: 1 }, seconds - before, true);
    before = seconds;
    props.setBowls(drawn.bowls);
    drawing.show(drawn.pour);
    await scene.whenReadyAsync();
    engine.beginFrame();
    scene.render();
    engine.endFrame();
    return canvas.toDataURL('image/png').split(',')[1];
  },
};
Object.assign(window, { servingStudy: study });
