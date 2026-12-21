/** Three little landscapes in metres, measured away from the window's outer sill. */
export const OUTSIDE_LOOKS = ['pocket-park', 'cottage-garden', 'courtyard'] as const;
export type OutsideLook = (typeof OUTSIDE_LOOKS)[number];

export type GardenColour = 'lawn' | 'lawnShade' | 'path' | 'pathEdge' | 'trunk' | 'buildingWindow' | 'window-lit'
  | 'stone' | 'stoneShade' | 'roof' | 'planter'
  | `leaf-${0 | 1 | 2 | 3 | 4}` | `flower-${0 | 1 | 2 | 3 | 4}` | `building-${0 | 1 | 2}`;
type Triple = readonly [number, number, number];

export interface GardenSolid {
  readonly id: string;
  readonly kind: 'box' | 'cylinder' | 'crown' | 'gable';
  /** x, height above the garden ground, distance behind the window. */
  readonly at: Triple;
  readonly size: Triple;
  readonly colour: GardenColour;
  readonly sides?: number;
  readonly yaw?: number;
}

export interface GardenPath {
  readonly id: string;
  readonly kind: 'ribbon';
  /** x, distance behind the window, full width. */
  readonly points: readonly Triple[];
  readonly colour: GardenColour;
  readonly elevation: number;
}
export type GardenPiece = GardenSolid | GardenPath;

const solid = (id: string, kind: GardenSolid['kind'], at: Triple, size: Triple, colour: GardenColour, sides?: number, yaw?: number): GardenSolid =>
  ({ id, kind, at, size, colour, sides, yaw });
const ribbon = (id: string, points: readonly Triple[], colour: GardenColour, elevation = 0.01): GardenPath =>
  ({ id, kind: 'ribbon', points, colour, elevation });

function tree(id: string, x: number, z: number, height: number, crown: number): GardenPiece[] {
  const foot = height * 0.40;
  return [
    solid(`${id}-trunk`, 'cylinder', [x, foot / 2, z], [crown * 0.18, foot, crown * 0.18], 'trunk', 7),
    solid(`${id}-lower-crown`, 'crown', [x, foot + crown * 0.23, z], [crown * 1.15, crown * 0.85, crown], 'leaf-1', 2),
    solid(`${id}-outer-crown`, 'crown', [x - crown * 0.29, foot + crown * 0.46, z + crown * 0.06], [crown * 0.90, crown * 0.92, crown * 0.84], 'leaf-0', 2),
    solid(`${id}-inner-crown`, 'crown', [x + crown * 0.30, foot + crown * 0.43, z - crown * 0.08], [crown * 0.85, crown * 0.90, crown * 0.86], 'leaf-2', 2),
    solid(`${id}-top-crown`, 'crown', [x, height - crown * 0.36, z + crown * 0.04], [crown * 0.91, crown * 0.79, crown * 0.89], 'leaf-4', 2),
  ];
}

/** Low, rounded foliage with cheerful groups of little flowers sitting among the leaves. */
function flowerbed(id: string, x: number, z: number, width: number, blooms: GardenColour): GardenPiece[] {
  return [
    solid(`${id}-foliage`, 'crown', [x, 0.17, z], [width, 0.40, width * 0.64], 'leaf-3', 2),
    solid(`${id}-foliage-front`, 'crown', [x - width * 0.24, 0.20, z - width * 0.13], [width * 0.67, 0.35, width * 0.52], 'leaf-0'),
    ...[-0.26, -0.02, 0.25].flatMap((dx, i) => [-0.06, 0.06, 0].map((offset, lobe) => solid(`${id}-bloom-${i}-${lobe}`, 'crown',
      [x + (dx + offset) * width, 0.35 + (i % 2) * 0.05, z + (i % 2 ? 0.10 : -0.08) + (lobe === 2 ? 0.075 : 0)],
      [width * 0.17, width * 0.15, width * 0.15], blooms))),
  ];
}

/** Distant simple buildings, with a few selected windows that take on the warm evening colour. */
function building(id: string, x: number, z: number, w: number, h: number, variant: 0 | 1 | 2, cottage = false): GardenPiece[] {
  const depth = cottage ? 0.90 : 1.2;
  const out: GardenPiece[] = [solid(`${id}-walls`, 'box', [x, h / 2, z], [w, h, depth], `building-${variant}`)];
  if (cottage) out.push(solid(`${id}-roof`, 'gable', [x, h + 0.23, z], [w + 0.20, 0.46, depth + 0.20], 'roof'));
  else out.push(solid(`${id}-cornice`, 'box', [x, h + 0.055, z], [w + 0.10, 0.11, depth + 0.08], 'stoneShade'));
  const rows = cottage ? 1 : 3, cols = cottage ? 2 : 3;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const side = (i - (cols - 1) / 2) * w / (cols + 0.4);
    const level = h * (cottage ? 0.66 : 0.25 + j * 0.25);
    const colour = (i + j * 2 + variant) % 5 === 1 ? 'window-lit' : 'buildingWindow';
    out.push(solid(`${id}-window-${j}-${i}`, 'box', [x + side, level, z - depth / 2 - 0.012],
      [w * 0.17, h * (cottage ? 0.22 : 0.13), 0.018], colour));
  }
  return out;
}

const parkWalk: readonly Triple[] = [[0.10, 0.05, 0.85], [0.2, 1.1, 0.78], [0.1, 2.2, 0.73], [-0.35, 3.4, 0.68],
  [-0.42, 4.8, 0.62], [-0.02, 6.1, 0.57], [0.45, 7.6, 0.50], [0.52, 9, 0.47]];

const pocketPark = (): GardenPiece[] => [
  ribbon('walk-edge', parkWalk.map(([x, z, w]) => [x, z, w + 0.095]), 'pathEdge', 0.006),
  ribbon('walk', parkWalk, 'path'),
  ...tree('front-tree-west', -1.58, 1.55, 2.14, 1.02),
  ...tree('front-tree-east', 1.60, 2.1, 2.53, 1.18),
  ...tree('far-tree-west', -2.50, 5.6, 3.45, 1.65),
  ...tree('far-tree-east', 2.90, 6.1, 3.55, 1.66),
  ...flowerbed('west-flowerbed', -1.05, 0.95, 0.89, 'flower-0'),
  ...flowerbed('east-flowerbed', 1.03, 1.22, 0.92, 'flower-3'),
  ...flowerbed('west-far-flowerbed', -1.46, 3.1, 0.98, 'flower-4'),
  ...flowerbed('east-far-flowerbed', 1.40, 3.4, 0.98, 'flower-1'),
  ...building('west-building', -2.6, 11.4, 2.2, 3.0, 0),
  ...building('middle-building', 0, 12.1, 2.7, 3.8, 1),
  ...building('east-building', 2.7, 11.7, 2.5, 3.3, 2),
];

const cottageGarden = (): GardenPiece[] => [
  ribbon('garden-path', [[0, 0.05, 0.70], [-0.2, 1.2, 0.70], [0.12, 2.4, 0.70], [0.36, 3.6, 0.65], [0.1, 5.1, 0.61]], 'lawnShade'),
  ...Array.from({ length: 7 }, (_, i) => solid(`stepping-stone-${i}`, 'cylinder',
    [0.25 * Math.sin(i * 0.65 - 1), 0.035, 0.22 + i * 0.55], [0.56, 0.07, 0.33], 'stone', 7, i % 2 ? 0.16 : -0.12)),
  ...flowerbed('west-camellias', -0.98, 1.0, 1.00, 'flower-2'),
  ...flowerbed('east-violas', 0.99, 0.82, 0.96, 'flower-1'),
  ...flowerbed('west-cream-bed', -1.05, 2.05, 0.93, 'flower-4'),
  ...flowerbed('east-blue-bed', 1.18, 2.3, 1.07, 'flower-0'),
  ...flowerbed('west-far-bed', -1.10, 3.32, 1.18, 'flower-3'),
  ...flowerbed('east-far-bed', 1.32, 3.85, 1.00, 'flower-2'),
  solid('west-border-wall', 'box', [-2.3, 0.36, 3.8], [0.24, 0.72, 6.3], 'stoneShade'),
  solid('east-border-wall', 'box', [2.3, 0.36, 3.8], [0.24, 0.72, 6.3], 'stoneShade'),
  ...tree('garden-tree-west', -2.5, 5.8, 2.65, 1.35),
  ...tree('garden-tree-east', 2.55, 6.45, 2.85, 1.52),
  ...building('cottage-west', -1.30, 8.9, 2.6, 2.6, 2, true),
  ...building('cottage-east', 1.8, 10.0, 2.8, 2.85, 0, true),
];

function courtyardPot(id: string, x: number, z: number): GardenPiece[] {
  return [
    solid(`${id}-base`, 'cylinder', [x, 0.25, z], [0.62, 0.50, 0.62], 'planter', 12),
    solid(`${id}-rim`, 'cylinder', [x, 0.49, z], [0.70, 0.12, 0.70], 'pathEdge', 12),
    solid(`${id}-leaves`, 'crown', [x, 0.82, z], [0.78, 0.91, 0.78], 'leaf-1', 2),
    solid(`${id}-upper-leaves`, 'crown', [x - 0.06, 1.16, z + 0.03], [0.66, 0.64, 0.67], 'leaf-2', 2),
  ];
}

const courtyard = (): GardenPiece[] => [
  ribbon('paving-edge', [[0, 0.04, 2.5], [0, 3.0, 3.0], [0, 3.85, 3.1]], 'stoneShade', 0.007),
  ...Array.from({ length: 5 }, (_, row) => Array.from({ length: 3 }, (_, col) => solid(`paving-${row}-${col}`, 'box',
    [(col - 1) * 0.80, 0.025, 0.4 + row * 0.76], [0.76, 0.04, 0.72], (row + col) % 3 === 0 ? 'stoneShade' : 'stone'))).flat(),
  ...courtyardPot('west-pot', -1.13, 1.4), ...courtyardPot('east-pot', 1.15, 1.85),
  solid('west-raised-bed', 'box', [-1.65, 0.24, 3.7], [0.88, 0.48, 2.2], 'stoneShade'),
  solid('east-raised-bed', 'box', [1.65, 0.24, 3.7], [0.88, 0.48, 2.2], 'stoneShade'),
  ...[-1, 1].flatMap((side) => [0, 1, 2].map((i) => solid(`${side < 0 ? 'west' : 'east'}-hedge-${i}`, 'crown',
    [side * 1.65, 0.65, 2.95 + i * 0.72], [0.85, 0.73, 0.91], i === 1 ? 'leaf-2' : 'leaf-1', 2))),
  solid('garden-wall', 'box', [0, 0.70, 6.4], [7.2, 1.4, 0.3], 'building-2'),
  solid('wall-cap', 'box', [0, 1.42, 6.4], [7.3, 0.16, 0.39], 'stoneShade'),
  ...tree('wall-tree-west', -2.8, 7.6, 3.2, 1.52),
  ...tree('wall-tree-east', 2.8, 7.9, 3.4, 1.52),
  ...building('courtyard-building-west', -1.5, 12.8, 2.75, 4.6, 1),
  ...building('courtyard-building-east', 1.8, 13.0, 2.9, 4.2, 0),
];

export const OUTSIDE_RECIPES: Readonly<Record<OutsideLook, () => GardenPiece[]>> = {
  'pocket-park': pocketPark, 'cottage-garden': cottageGarden, courtyard,
};
