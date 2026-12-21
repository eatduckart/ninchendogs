/**
 * Procedural surfaces for the diorama, painted on 2D canvases: plaster grain, oak planks, the
 * rug's weave, wicker, the sunny park through the window, the sunbeam and soft blob shadows.
 * Deterministic (seeded), so every device and every load shows the same room.
 */
import { HOME_PALETTE as P, PARK_PALETTE as PARK } from './palette';
import type { ParkPalette } from './daylight';

export type Paint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/** mulberry32. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rgba = (hex: string, alpha: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

/** Fine speckle that keeps large flat surfaces from looking like plastic. */
function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number, count: number, ink: string, strength: number): void {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = rgba(ink, strength * (0.4 + rand() * 0.6));
    const size = 1 + rand() * 2;
    ctx.fillRect(rand() * w, rand() * h, size, size);
  }
}

/**
 * Fine grain only: broad soft clouding would be stepped into visible blotches by the soft cel
 * light bands, so plaster keeps its texture at the scale of a brush, not a stain.
 */
export const paintPlaster: Paint = (ctx, w, h) => {
  const rand = seeded(53);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, rand, Math.round((w * h) / 300), '#5F4E36', 0.03);
};

function paintBoard(ctx: CanvasRenderingContext2D, left: number, y: number, width: number, length: number, seed: number): void {
  const rand = seeded(seed);
  const tone = 0.88 + rand() * 0.2;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(left, y, width, length);
  ctx.fillStyle = rgba('#7A5232', Math.max(0, (1 - tone) * 0.9 + 0.02));
  ctx.fillRect(left, y, width, length);
  for (let g = 0; g < 7; g++) {
    const x = left + rand() * width;
    ctx.strokeStyle = rgba('#6A4827', 0.04 + rand() * 0.06);
    ctx.lineWidth = 0.6 + rand();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + rand() * 6 - 3, y + length * 0.3, x + rand() * 6 - 3, y + length * 0.7, x + rand() * 4 - 2, y + length);
    ctx.stroke();
  }
  ctx.fillStyle = rgba(P.oakSeam, 0.55);
  ctx.fillRect(left, y + length - 2, width, 2);
}

/** Oak planks running toward the window, with staggered ends and quiet grain. */
export const paintPlanks: Paint = (ctx, w, h) => {
  // This pattern separates adjacent joints by at least a board's width, even between tiles.
  const rand = seeded(756);
  const planks = 14;
  const width = w / planks;
  ctx.globalAlpha = 1;
  for (let i = 0; i < planks; i++) {
    // Two lengths fill one repeat. Redraw the first board one tile down with the same grain.
    const left = i * width;
    const length = h * (0.45 + rand() * 0.1);
    const start = -length * (0.08 + rand() * 0.84);
    paintBoard(ctx, left, start, width, length, 2 * i);
    paintBoard(ctx, left, start + length, width, h - length, 2 * i + 1);
    paintBoard(ctx, left, start + h, width, length, 2 * i);
    ctx.fillStyle = rgba(P.oakSeam, 0.6);
    ctx.fillRect(left, 0, 2, h);
  }
};

export const paintRug: Paint = (ctx, w, h) => {
  const rand = seeded(31);
  ctx.fillStyle = P.rug;
  ctx.fillRect(0, 0, w, h);
  const band = Math.round(w * 0.07);
  ctx.strokeStyle = P.rugBorder;
  ctx.lineWidth = band * 0.45;
  ctx.strokeRect(band, band, w - band * 2, h - band * 2);
  ctx.strokeStyle = rgba(P.rugBorder, 0.7);
  ctx.lineWidth = 3;
  ctx.strokeRect(band * 1.8, band * 1.8, w - band * 3.6, h - band * 3.6);
  for (let i = 0; i < w; i += 3) {
    ctx.fillStyle = rgba(P.rugWeave, i % 2 ? 0.08 : 0.05);
    ctx.fillRect(i, 0, 1, h);
    ctx.fillRect(0, i, w, 1);
  }
  speckle(ctx, w, h, rand, Math.round((w * h) / 120), '#4F6672', 0.06);
};

export const paintWicker: Paint = (ctx, w, h) => {
  ctx.fillStyle = P.wicker;
  ctx.fillRect(0, 0, w, h);
  const rows = 12;
  const cell = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < rows; c++) {
      const x = c * cell;
      const y = r * cell;
      ctx.fillStyle = rgba(P.wickerDark, (r + c) % 2 ? 0.35 : 0.12);
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
    ctx.fillStyle = rgba(P.wickerDark, 0.5);
    ctx.fillRect(0, r * cell, w, 1.5);
  }
};

/** A soft canopy: overlapping blobs, lit from the upper left, darker beneath. */
function canopy(ctx: CanvasRenderingContext2D, rand: () => number, cx: number, cy: number, radius: number, park: ParkPalette): void {
  const blobs = 26;
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < blobs; i++) {
      const angle = rand() * Math.PI * 2;
      const distance = Math.sqrt(rand()) * radius * (1 - layer * 0.18);
      const x = cx + Math.cos(angle) * distance;
      const y = cy + Math.sin(angle) * distance * 0.85 - layer * radius * 0.08;
      const lit = (cx - x + (cy - y)) / (radius * 2);
      const shade = layer === 0 ? 3 : lit > 0.1 ? (rand() < 0.5 ? 4 : 2) : rand() < 0.5 ? 0 : 1;
      ctx.fillStyle = rgba(park.leaf[shade], 0.55 + rand() * 0.35);
      ctx.beginPath();
      ctx.arc(x, y, radius * (0.16 + rand() * 0.16), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function hydrangeaBush(ctx: CanvasRenderingContext2D, rand: () => number, cx: number, cy: number, width: number, park: ParkPalette): void {
  ctx.fillStyle = rgba(park.leaf[3], 0.85);
  ctx.beginPath();
  ctx.ellipse(cx, cy, width / 2, width * 0.28, 0, Math.PI, 0);
  ctx.fill();
  for (let i = 0; i < 18; i++) {
    const x = cx + (rand() - 0.5) * width * 0.85;
    const y = cy - rand() * width * 0.25;
    ctx.fillStyle = rgba(park.leaf[rand() < 0.5 ? 1 : 0], 0.8);
    ctx.beginPath();
    ctx.arc(x, y, width * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 9; i++) {
    const x = cx + (rand() - 0.5) * width * 0.8;
    const y = cy - width * 0.06 - rand() * width * 0.2;
    const colour = park.hydrangea[Math.floor(rand() * park.hydrangea.length)];
    for (let d = 0; d < 14; d++) {
      ctx.fillStyle = rgba(colour, 0.55 + rand() * 0.4);
      ctx.beginPath();
      ctx.arc(x + (rand() - 0.5) * width * 0.11, y + (rand() - 0.5) * width * 0.09, width * (0.012 + rand() * 0.012), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * The sunny park through the arched window: warm haze, brownstones far off in the middle, trees
 * framing both sides, a lawn with a winding brick path and hydrangea beds in front. The window
 * shows roughly the middle two thirds of this canvas, so the picture is composed for that.
 */
export function paintPark(ctx: CanvasRenderingContext2D, w: number, h: number, park: ParkPalette = PARK, windowLight = 0): void {
  const rand = seeded(19);
  const base = h * 0.56;
  const sky = ctx.createLinearGradient(0, 0, 0, base);
  sky.addColorStop(0, park.skyTop);
  sky.addColorStop(0.65, park.skyHaze);
  sky.addColorStop(1, park.horizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // Brownstones, far and soft, in the middle of the view.
  for (let i = 0; i < 5; i++) {
    const bw = w * (0.09 + rand() * 0.04);
    const x = w * (0.3 + i * 0.085) + (rand() - 0.5) * w * 0.02;
    const bh = h * (0.13 + rand() * 0.08);
    ctx.fillStyle = park.building[i % park.building.length];
    ctx.fillRect(x, base - bh, bw, bh);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 3; col++) {
        const wx = x + bw * (0.14 + col * 0.28), wy = base - bh + bh * (0.1 + row * 0.21);
        ctx.fillStyle = rgba(park.buildingWindow, 0.7);
        ctx.fillRect(wx, wy, bw * 0.14, bh * 0.1);
        if (windowLight > 0 && (i * 7 + row * 3 + col * 5) % 11 === 0) {
          ctx.fillStyle = rgba('#EBC28B', 0.85 * windowLight);
          ctx.fillRect(wx, wy, bw * 0.14, bh * 0.1);
        }
      }
    }
  }
  // Haze over the far buildings keeps them quiet behind the trees.
  const haze = ctx.createLinearGradient(0, base - h * 0.25, 0, base);
  haze.addColorStop(0, rgba(park.horizon, 0));
  haze.addColorStop(1, rgba(park.horizon, 0.45));
  ctx.fillStyle = haze;
  ctx.fillRect(0, base - h * 0.25, w, h * 0.25);
  // Lawn, with soft patches so it reads as grass rather than paint.
  const lawn = ctx.createLinearGradient(0, base, 0, h);
  lawn.addColorStop(0, park.lawn);
  lawn.addColorStop(1, park.lawnShade);
  ctx.fillStyle = lawn;
  ctx.fillRect(0, base, w, h - base);
  for (let i = 0; i < 90; i++) {
    const y = base + rand() * (h - base);
    ctx.fillStyle = rgba(rand() < 0.5 ? park.lawnShade : park.leaf[4], 0.18);
    ctx.beginPath();
    ctx.ellipse(rand() * w, y, w * (0.03 + rand() * 0.06), h * 0.01 * (1 + (y - base) / (h - base)), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // A winding brick path from the foreground toward the brownstones.
  ctx.fillStyle = park.path;
  ctx.strokeStyle = park.pathEdge;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.4, h);
  ctx.bezierCurveTo(w * 0.47, h * 0.84, w * 0.62, h * 0.72, w * 0.5, base + 4);
  ctx.lineTo(w * 0.53, base + 4);
  ctx.bezierCurveTo(w * 0.68, h * 0.72, w * 0.6, h * 0.86, w * 0.66, h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 220; i++) {
    const t = rand();
    ctx.fillStyle = rgba(park.pathEdge, 0.2);
    ctx.fillRect(w * (0.46 + 0.14 * rand()), base + 8 + t * (h - base), 4 + t * 9, 1.5 + t);
  }
  // Soft shade under the trees, then trunks, then canopies framing both sides.
  for (const x of [0.2, 0.8]) {
    ctx.fillStyle = rgba(park.lawnShade, 0.5);
    ctx.beginPath();
    ctx.ellipse(w * x, base + h * 0.05, w * 0.16, h * 0.03, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const [x, top, width] of [[0.2, 0.3, 0.024], [0.33, 0.4, 0.014], [0.8, 0.28, 0.024], [0.68, 0.42, 0.014]] as const) {
    ctx.strokeStyle = park.trunk;
    ctx.lineWidth = w * width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * x, base + h * 0.05);
    ctx.quadraticCurveTo(w * (x + 0.012), h * (top + 0.14), w * (x - 0.006), h * top);
    ctx.stroke();
  }
  for (const [x, y, r] of [[0.34, 0.34, 0.08], [0.67, 0.36, 0.08], [0.18, 0.22, 0.15], [0.06, 0.36, 0.12], [0.3, 0.16, 0.1], [0.82, 0.2, 0.15], [0.95, 0.36, 0.12], [0.7, 0.14, 0.1]] as const) {
    canopy(ctx, rand, w * x, h * y, w * r, park);
  }
  // Hydrangea beds either side of the path.
  for (const [x, y, s] of [[0.24, 0.66, 0.2], [0.12, 0.76, 0.26], [0.33, 0.8, 0.18], [0.77, 0.66, 0.2], [0.89, 0.76, 0.26], [0.71, 0.82, 0.18]] as const) {
    hydrangeaBush(ctx, rand, w * x, h * y, w * s, park);
  }
}

/** Three window panes of light, skewed across the floor, with soft edges. */
export const paintSunbeam: Paint = (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  const panes: [number, number][] = [[0.2, 0.33], [0.39, 0.61], [0.67, 0.8]];
  for (let step = 0; step < 14; step++) {
    const inset = step * w * 0.006;
    ctx.fillStyle = rgba(P.sunbeam, 0.045);
    for (const [from, to] of panes) {
      const left = w * from + inset;
      const right = w * to - inset;
      if (right <= left) continue;
      ctx.beginPath();
      ctx.moveTo(left, h * 0.92 - inset);
      ctx.lineTo(right, h * 0.92 - inset);
      ctx.lineTo(right + w * 0.12, h * 0.12 + inset);
      ctx.lineTo(left + w * 0.12, h * 0.12 + inset);
      ctx.closePath();
      ctx.fill();
    }
  }
};

/** A quiet patch of reflected warm light at floor level, with no hard rays or halo. */
export const paintLamplight: Paint = (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  const patch = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, w * 0.48);
  patch.addColorStop(0, rgba('#FFE6B0', 0.55));
  patch.addColorStop(0.45, rgba('#FFE6B0', 0.36));
  patch.addColorStop(1, rgba('#FFE6B0', 0));
  ctx.fillStyle = patch;
  ctx.fillRect(0, 0, w, h);
};

export const paintBlob: Paint = (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, rgba(P.blob, 0.42));
  g.addColorStop(0.55, rgba(P.blob, 0.22));
  g.addColorStop(1, rgba(P.blob, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
};
