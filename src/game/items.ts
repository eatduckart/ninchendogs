/** Shared by the room, shop and saves. Item ids are permanent and append-only. */
import type { SpotId } from './ids';

export const ITEM_IDS = ['linen-box', 'book-stack', 'low-shelf', 'striped-runner', 'round-weave'] as const;
export type ItemId = (typeof ITEM_IDS)[number];
export const isItemId = (v: unknown): v is ItemId => (ITEM_IDS as readonly unknown[]).includes(v);

const MOVABLE = ['bed-1', 'bed-2', 'rug', 'toy-basket'] as const satisfies readonly SpotId[];
export type PieceId = ItemId | (typeof MOVABLE)[number];
export const MAX_PLACED = 12;
export const MAX_OWNED = 99;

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
