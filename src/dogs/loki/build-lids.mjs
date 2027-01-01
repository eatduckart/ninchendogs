/**
 * Rebuild this pack with "node src/dogs/loki/build-lids.mjs" (or "npm run assets:dogs -- loki")
 * from the repo root.
 * Start with the unedited G5 source and the regular phone recipe. Fit just the lids
 * afterwards, so their new rest positions cannot move the quantization grid used
 * by every skinned point in the dog. The approved clips drive the same four keys.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL, URL } from 'node:url';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { createIO, sha256 } from '../../../scripts/assets/glb-io.mjs';
import { buildDog } from '../../../scripts/assets/optimize-glb.mjs';
import { closeCheek } from './close-cheek.mjs';

const EXPECTED_SOURCE_SHA256 = '5108508ae6e1c2074662d6e3a02aa512ef0ecdfdb33a09a3ca9212f0fa358631';
const EXPECTED_BASE_SHA256 = '7bb1e1d3d6b3a97542301a2a212ebc3666504aebaae1cefa75137acdbef74c97';

// Each eye has its own orientation. From the original lash rings in the bind pose,
// use the centre of the closed line (mm), its tangent, the direction it opens,
// and the outward normal. Keep this fit tied to the exact source below.
const eyes = [
  {
    side: 'L',
    centre: [-106.9164435, 289.870609, -180.4463138],
    across: [0.7779825, -0.1030861, -0.6197714],
    up: [-0.0145598, 0.9832249, -0.1818155],
    out: [-0.6281173, -0.150473, -0.7634308],
  },
  {
    side: 'R',
    centre: [-32.7864085, 280.6741468, -187.3991641],
    across: [0.9472976, -0.1105375, 0.3006805],
    up: [0.1800605, 0.9600151, -0.2143577],
    out: [0.2649633, -0.2572012, -0.9293234],
  },
];

function orient(eye, [x, y, z], origin) {
  return origin.map((a, i) => a + x * eye.across[i] + y * eye.up[i] + z * eye.out[i]);
}

// u goes from -1 to 1 across a lid. v runs from the closing edge back to
// the coat, or across the thin lash ribbon. All dimensions here are in mm.
function point(u, v, upper, lash, t) {
  const x = u * (lash ? 13.6 : 23);
  const bend = (x / 14) ** 2;
  const seam = -2.25 + 2.24 * bend;
  const opening = upper ? (1 - t) * (15.8 - 3.8 * bend) : -(1 - t ** 5) * (11.9 - 1.24 * bend);
  // Hold the upper fold against the brow until the lash clears the eye. The
  // offsets are for rest, quarter, half, three-quarter and closed respectively.
  const lift = upper ? [-1.6 + 1.35 * bend, 1.2, 2.35, 1, 0][t * 4] : 0;
  const edge = seam + opening + lift;
  const arch = upper && t > 0 ? 3.5 * (1 - t) ** 2 : 0;
  const z = arch - 0.25 - 0.0085 * x * x;
  const tuck = t === 0 ? 7.15 + 0.007 * x * x : 0;
  if (lash) {
    const radius = 0.76 * (1 - 0.93 * Math.abs(u) ** 3);
    return [x, edge + radius * (2 * v - 1), z + 0.45 - 0.0008 * edge * edge - tuck];
  }

  // The lower fold comes up late. Overlap under the lash when closed and
  // return to the same buried perimeter at every step, even at oblique angles.
  const y = (edge + (upper ? -0.5 : 1.5) * t ** 3) * (1 - v) + v * (upper ? 24 : -21);
  const roll = t === 0 ? 0 : (upper ? 4.55 + 2 * arch : 1.88) * v;
  const inset = upper ? tuck * (1 - 0.13 * v) ** 2 : (t === 0 ? 5.5 : (1 - t) * 3) + 0.2;
  const depth = z - 0.0008 * y * y + roll - inset;
  return [x, y, -13 + (depth + 13) * (1 - u ** 8) * (1 - v ** 9)];
}

function tint(u, v, upper, lash) {
  if (lash) {
    const fade = 0.87 + 0.95 * Math.abs(2 * v - 1) ** 2 + 0.6 * u ** 4;
    return [0.34, 0.265, 0.225].map((x) => x * fade);
  }
  const shade = 0.995 - (upper ? 0.071 : 0.157) * (1 - v) ** 3 - 0.014 * v
    - 0.013 * Math.abs(u) - 0.086 * (upper ? v * v : 0) + 0.004 * Math.sin(24 * u + v);
  return [1, 0.992, 0.967].map((x) => x * (shade * (upper ? 0.908 : 1.012)));
}

function surface(eye, lash) {
  const cols = lash ? 20 : 22;
  const rows = lash ? 4 : 5;
  const positions = Array.from({ length: 5 }, () => []);
  const normals = [], colours = [], uvs = [], indices = [];
  for (const upper of lash ? [true] : [true, false]) {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const u = 2 * i / cols - 1;
        const v = j / rows;
        const n = colours.length;
        colours.push(tint(u, v, upper, lash));
        // Small patch of forehead fur, in fractions of the original coat atlas.
        uvs.push([(226 + 18 * u) / 640, (182 + (upper ? -13 : 13) * v) / 640]);
        const normal = orient(eye, [u * 0.17, 0.04 + 0.15 * (upper ? v : -v), 1], [0, 0, 0]);
        normals.push(normal.map((x) => x / Math.hypot(...normal)));
        for (const [k, pose] of positions.entries()) {
          pose.push(orient(eye, point(u, v, upper, lash, k / 4), eye.centre).map((x) => x * 0.001));
        }
        if (i && j) {
          const a = n - cols - 2, b = a + 1, c = n - 1;
          indices.push(...(upper ? [a, c, b, b, c, n] : [a, b, c, b, n, c]));
        }
      }
    }
  }
  return { positions, normals, colours, uvs, indices };
}

// The head's bind transform times its inverse bind maps the signed 16-bit
// position grid to model metres. Morph offsets use only its uniform scale.
function grid(skin) {
  const head = skin.listJoints().findIndex((n) => n.getName() === 'head');
  assert(head >= 0);
  const m = skin.listJoints()[head].getWorldMatrix();
  const inv = skin.getInverseBindMatrices().getElement(head, []);
  const shift = [0, 1, 2].map((k) =>
    m[12 + k] + m[k] * inv[12] + m[4 + k] * inv[13] + m[8 + k] * inv[14]);
  const scale = Math.hypot(...inv.slice(0, 3));
  const pack = (v, base) => v.map((x, i) => (x - base[i]) / scale);
  return { head, shift, pack };
}

function fit(doc, eye, lash, coat, { head, shift, pack }) {
  const name = 'Loki21_' + (lash ? 'Lash_' : 'Lid_') + eye.side;
  const mesh = doc.getRoot().listNodes().find((node) => node.getName() === name).getMesh();
  assert.deepEqual(mesh.getExtras().targetNames, ['LidQuarter', 'LidHalf', 'LidThreeQuarter', 'Blink']);
  const [p] = mesh.listPrimitives();
  const previous = [p.getIndices(), ...p.listAttributes(), ...p.listTargets().flatMap((t) => t.listAttributes())];
  const { positions, normals, colours, uvs, indices } = surface(eye, lash);
  const buffer = p.getIndices().getBuffer();
  const data = (a, type = 'VEC3') => doc.createAccessor().setType(type).setArray(a).setBuffer(buffer);
  const signed = (vs) => data(Int16Array.from(vs.flat(), (x) => {
    assert(Math.abs(x) <= 1, 'Check the head grid.');
    return Math.round(x * 32767);
  })).setNormalized(true);

  const [rest, ...steps] = positions;
  p.setIndices(data(new Uint16Array(indices), 'SCALAR'));
  p.setAttribute('POSITION', signed(rest.map((v) => pack(v, shift))));
  p.setAttribute('NORMAL', signed(normals));
  p.setAttribute('COLOR_0', data(Uint8Array.from(colours.flat(), (n) => Math.round(Math.min(1, n) * 255))).setNormalized(true));
  p.setAttribute('JOINTS_0', data(new Uint8Array(rest.flatMap(() => [head, 0, 0, 0])), 'VEC4'));
  p.setAttribute('WEIGHTS_0', data(new Uint8Array(rest.flatMap(() => [255, 0, 0, 0])), 'VEC4').setNormalized(true));

  const material = p.getMaterial().setBaseColorFactor([1, 1, 1, 1]);
  if (!lash) {
    // Keep the separate lid material for the cel renderer's outline order.
    p.setAttribute('TEXCOORD_0', data(new Float32Array(uvs.flat()), 'VEC2'));
    const info = coat.getBaseColorTextureInfo();
    material.setBaseColorTexture(coat.getBaseColorTexture());
    material.getBaseColorTextureInfo().setMagFilter(info.getMagFilter()).setMinFilter(info.getMinFilter());
  }
  for (const [k, target] of p.listTargets().entries()) {
    target.setAttribute('POSITION', signed(steps[k].map((v, n) => pack(v, rest[n]))));
    // Keep the fur shading stable through the fold.
    target.setAttribute('NORMAL', data(new Float32Array(normals.length * 3)));
  }
  for (const a of previous) if (a.listParents().length === 1) a.dispose();
}

/**
 * Applies the approved coat-coloured eyelids and shaded lash line on top of the
 * base quantized model, then closes the small opening on the cheek (close-cheek.mjs).
 * Purely in memory; returns the finished bytes.
 * Called by scripts/assets/optimize-glb.mjs (via recipe.json "finish") and by the CLI below.
 */
export async function finishModel(io, base, { sourceBytes }) {
  assert.equal(sha256(sourceBytes), EXPECTED_SOURCE_SHA256);
  assert.equal(base.manifest.sha256, EXPECTED_BASE_SHA256);
  const doc = await io.readBinary(base.bytes);
  const root = doc.getRoot();
  const bind = grid(root.listSkins()[0]);
  const coat = root.listMaterials().find((m) => m.getName() === 'BakedMaterial');
  for (const eye of eyes) {
    fit(doc, eye, false, coat, bind);
    fit(doc, eye, true, coat, bind);
  }
  closeCheek(doc);

  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  return io.writeBinary(doc);
}

async function main(argv) {
  if (argv.length && (argv.length !== 2 || argv[0] !== '--out' || !argv[1])) {
    throw new Error('Expected --out <directory> or no arguments.');
  }
  const { sources } = JSON.parse(await readFile(new URL('../../../assets-source/dogs/SOURCES.json', import.meta.url), 'utf8'));
  await buildDog(await createIO(), 'loki', sources, { outRoot: argv[1] });
}

const invoked = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href.toLowerCase() : '';
if (invoked === import.meta.url.toLowerCase()) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exitCode = 1;
  });
}
