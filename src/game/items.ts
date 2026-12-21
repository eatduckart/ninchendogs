/** Shared by the room, shop and saves. Item ids are permanent and append-only. */
import type { SpotId } from './ids';

export const ITEM_IDS = ['linen-box', 'book-stack', 'low-shelf', 'striped-runner', 'round-weave'] as const;
export type ItemId = (typeof ITEM_IDS)[number];
export const isItemId = (v: unknown): v is ItemId => (ITEM_IDS as readonly unknown[]).includes(v);

const MOVABLE = ['bed-1', 'bed-2', 'rug', 'toy-basket'] as const satisfies readonly SpotId[];
export type PieceId = ItemId | (typeof MOVABLE)[number];
export const MAX_PLACED = 12;
export const MAX_OWNED = 99;

export const CELL_M = 0.3;

interface Piece {
  readonly id: SpotId | ItemId;
  readonly labelKey: SpotId | ItemId;
  readonly price: number;
  readonly shape: 'round' | 'box' | 'oval' | 'flat' | 'wall';
  readonly footprint: { readonly x: number; readonly z: number };
  readonly height: number;
  readonly blocksWalking: boolean;
  readonly perch: boolean;
  readonly spot: SpotId | null;
  readonly fixed: boolean;
}

function original(id: SpotId, shape: Piece['shape'], x: number, z: number, height: number, perch = false) {
  return { id, labelKey: id, price: 0, shape, footprint: { x, z }, height, perch, spot: id,
    blocksWalking: shape !== 'flat' && shape !== 'wall', fixed: !(MOVABLE as readonly string[]).includes(id) } as const;
}

function item(id: ItemId, price: number, shape: Piece['shape'], x: number, z: number, height: number) {
  return { id, labelKey: id, price, shape, footprint: { x, z }, height,
    blocksWalking: shape !== 'flat', perch: false, spot: null, fixed: false } as const;
}

/** The original spots keep their exact measurements until moved. Prices and shop looks await G14. */
export const PIECES = {
  'food-bowl': original('food-bowl', 'round', 1, 1, 0.09),
  'water-bowl': original('water-bowl', 'round', 1, 1, 0.09),
  rug: original('rug', 'flat', 6, 4, 0.006),
  'bed-1': original('bed-1', 'oval', 3, 3, 0.14, true),
  'bed-2': original('bed-2', 'oval', 3, 3, 0.14, true),
  sunbeam: original('sunbeam', 'flat', 6, 5, 0),
  window: original('window', 'wall', 8, 1, 2.55),
  'toy-basket': original('toy-basket', 'round', 2, 2, 0.21),
  sofa: original('sofa', 'box', 3, 6, 0.67, true),
  'linen-box': item('linen-box', 4, 'box', 1, 1, 0.18),
  'book-stack': item('book-stack', 3, 'box', 1, 1, 0.13),
  'low-shelf': item('low-shelf', 8, 'box', 2, 1, 0.26),
  'striped-runner': item('striped-runner', 5, 'flat', 2, 1, 0.009),
  'round-weave': item('round-weave', 2, 'flat', 1, 1, 0.009),
} as const satisfies Record<SpotId | ItemId, Piece>;

export interface Placement {
  readonly piece: PieceId;
  /** One-based within its item id. The original furniture has just one copy. */
  readonly copy: number;
  /** Leftmost, backmost cell after turning, relative to the middle cell of the room. */
  readonly cell: { readonly x: number; readonly z: number };
  readonly turns: 0 | 1 | 2 | 3;
}

/** An omitted original stays as authored. A bought copy without a placement is in storage. */
export type Arrangement = readonly Placement[];

function record(v: unknown, keys: readonly string[]): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
    && Object.keys(v).length === keys.length && keys.every((key) => Object.hasOwn(v, key));
}

/** Structural checks for a saved list. Floor space, reach and current company are checked in the room. */
export function isArrangement(value: unknown): value is Arrangement {
  if (!Array.isArray(value) || value.length > MAX_PLACED) return false;
  const used = new Set<string>();
  for (const v of value) {
    if (!record(v, ['piece', 'copy', 'cell', 'turns'])) return false;
    const { piece, copy, cell, turns } = v;
    if (typeof piece !== 'string' || typeof copy !== 'number' || !Number.isInteger(copy) || copy < 1 || copy > MAX_OWNED) return false;
    if (!isItemId(piece) && (!(MOVABLE as readonly string[]).includes(piece) || copy !== 1)) return false;
    if (!record(cell, ['x', 'z']) || !Number.isSafeInteger(cell.x) || !Number.isSafeInteger(cell.z)) return false;
    if (typeof turns !== 'number' || !Number.isInteger(turns) || turns < 0 || turns > 3) return false;
    const key = `${piece}:${copy}`;
    if (used.has(key)) return false;
    used.add(key);
  }
  return true;
}
