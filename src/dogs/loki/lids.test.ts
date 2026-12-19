import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { expect, it } from 'vitest';
import recipe from '../../../assets-source/dogs/loki/recipe.json';
import { pack } from './pack';

// The general model build runs this pack's finishing module through recipe.json, so
// rebuilding via npm run assets:dogs cannot overwrite the approved lids.
it('wires the eyelid finishing step into the model recipe', () => {
  expect(recipe.finish.module).toBe('src/dogs/loki/build-lids.mjs');
  expect(recipe.finish.sha256).toBe(pack.model.sha256);
});

// Check what the browser receives, even if a fresh manifest was written alongside the model.
it('uses the coat texture on both lids and a shaded lash at every blink step', async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const top = (await io.read('public' + pack.model.url.split('?')[0])).getRoot();
  const part = (name: string) => top.listNodes().find((node) => node.getName() === name)?.getMesh();
  const coat = part('Loki_NaturalCoat')?.listPrimitives()[0]?.getMaterial()?.getBaseColorTexture();
  expect(coat).toBeTruthy();
  for (const side of ['L', 'R']) {
    const lid = part('Loki21_Lid_' + side);
    const lash = part('Loki21_Lash_' + side);
    const surface = lid?.listPrimitives()[0];
    expect(surface?.getMaterial()?.getBaseColorTexture(), 'Rebuild with node src/dogs/loki/build-lids.mjs').toBe(coat);
    expect(surface?.getAttribute('TEXCOORD_0')).toBeTruthy();
    for (const mesh of [lid, lash]) {
      const prim = mesh?.listPrimitives()[0];
      expect(prim?.getAttribute('COLOR_0')).toBeTruthy();
      expect(prim?.listTargets().map((t) => t.getName())).toEqual([
        ...(pack.morphs.lids ?? []), ...(pack.morphs.blink ?? []),
      ]);
    }
  }
});
