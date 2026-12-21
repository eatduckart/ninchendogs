import { describe, expect, it } from 'vitest';
import { paintPlanks } from './paint';

interface Board {
  x: number;
  y: number;
  width: number;
  length: number;
  tint: string;
  grain: number[][];
}

/** Record each board's base, tint and grain in board-local coordinates before the canvas clips it. */
function oak(size: number): Board[] {
  const boards: Board[] = [];
  let current: Board;
  let start: number[];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 0,
    fillRect(x: number, y: number, width: number, height: number) {
      if (this.fillStyle === '#ffffff') {
        current = { x, y, width, length: height, tint: '', grain: [] };
        boards.push(current);
      } else if (height === current.length && width === current.width) current.tint = this.fillStyle;
    },
    beginPath() {},
    moveTo(x: number, y: number) {
      start = [x, y - current.y];
    },
    bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) {
      current.grain.push([...start, x1, y1 - current.y, x2, y2 - current.y, x3, y3 - current.y, this.lineWidth]);
    },
    stroke() {},
  };
  paintPlanks(ctx as unknown as CanvasRenderingContext2D, size, size);
  return boards;
}

describe('the painted oak tile', () => {
  it.each([512, 1024])('continues each board and its grain across the %d px tile boundary', (size) => {
    const boards = oak(size);
    expect(boards).toEqual(oak(size));
    const columns = [...new Set(boards.map((b) => b.x))];
    expect(columns).toHaveLength(14);
    const joints: number[][] = [];
    for (const x of columns) {
      const column = boards.filter((b) => b.x === x).sort((a, b) => a.y - b.y);
      joints.push(column.slice(1).map((b) => b.y));
      const first = column[0], end = column[column.length - 1];
      expect(first.y).toBeLessThan(0);
      expect(end.y + end.length).toBeGreaterThan(size);
      expect(end.y - first.y).toBeCloseTo(size, 6);
      expect(first.length).toBe(end.length);
      expect(first.tint).not.toBe('');
      expect(first.tint).toBe(end.tint);
      expect(first.grain).toHaveLength(7);
      expect(end.grain).toHaveLength(first.grain.length);
      first.grain.forEach((curve, i) => curve.forEach((v, j) => expect(end.grain[i][j]).toBeCloseTo(v, 6)));
      let covered = 0;
      for (let i = 0; i < column.length; i++) {
        const board = column[i];
        expect(board.width).toBeCloseTo(size / 14, 6);
        if (i > 0) {
          const previous = column[i - 1];
          expect(previous.y + previous.length).toBeCloseTo(board.y, 6);
        }
        covered += Math.min(board.y + board.length, size) - Math.max(0, board.y);
      }
      expect(covered).toBeCloseTo(size, 6);
    }
    // Keep neighbouring ends staggered, including where the tile repeats sideways.
    for (const [i, row] of joints.entries()) {
      const next = joints[(i + 1) % joints.length];
      for (const a of row) {
        for (const b of next) {
          const apart = Math.abs(a - b);
          expect(Math.min(apart, size - apart)).toBeGreaterThan(size / 14);
        }
      }
    }
  });
});
