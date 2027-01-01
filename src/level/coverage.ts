import type { PlacedItem } from '../rules/types';

export const ROOM_W = 1080;
export const ROOM_H = 1920;
export const CELL = 6;
const GRID_W = ROOM_W / CELL;
const GRID_H = ROOM_H / CELL;

/** An item counts as reachable when this much of it shows... */
const MIN_FRACTION = 0.25;
/** ...and some square this many cells wide (32 points on a small phone) is at least half filled by it. */
const WINDOW = 16;
const MIN_IN_WINDOW = (WINDOW * WINDOW) / 2;

/** Unrotated shape, one entry per cell; 1 = solid. */
export interface AlphaMask {
  w: number;
  h: number;
  bits: Uint8Array;
}
/** Keyed by `${type}-${look}`. */
export type MaskSet = ReadonlyMap<string, AlphaMask>;

interface Shape {
  /** Bounding box in grid cells; right and bottom are exclusive. */
  x0: number;
  y0: number;
  w: number;
  h: number;
  solid: Uint8Array;
  count: number;
}

interface Covered {
  /** Items above this one that overlap it, topmost first. */
  covers: number[];
  /** Per solid cell, which covers hide it: one bit per cover, `words` numbers per cell. */
  words: number;
  hiddenBy: Uint32Array;
  /** Box-local position of each solid cell. */
  cells: Uint32Array;
  /** Answers already worked out, by which covers remain. */
  seen: Map<string, { fraction: number; reachable: boolean }>;
}

function rasterise(item: PlacedItem, mask: AlphaMask): Shape {
  const angle = (item.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const halfW = ((Math.abs(mask.w * cos) + Math.abs(mask.h * sin)) * CELL) / 2;
  const halfH = ((Math.abs(mask.w * sin) + Math.abs(mask.h * cos)) * CELL) / 2;
  const x0 = Math.max(0, Math.floor((item.x - halfW) / CELL));
  const y0 = Math.max(0, Math.floor((item.y - halfH) / CELL));
  const w = Math.max(0, Math.min(GRID_W, Math.ceil((item.x + halfW) / CELL)) - x0);
  const h = Math.max(0, Math.min(GRID_H, Math.ceil((item.y + halfH) / CELL)) - y0);
  const solid = new Uint8Array(w * h);
  let count = 0;
  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      const dx = (x0 + cx + 0.5) * CELL - item.x;
      const dy = (y0 + cy + 0.5) * CELL - item.y;
      let u = (dx * cos + dy * sin) / CELL;
      const v = (-dx * sin + dy * cos) / CELL;
      if (item.flip) u = -u;
      const mx = Math.floor(u + mask.w / 2);
      const my = Math.floor(v + mask.h / 2);
      if (mx >= 0 && my >= 0 && mx < mask.w && my < mask.h && mask.bits[my * mask.w + mx]) {
        solid[cy * w + cx] = 1;
        count++;
      }
    }
  }
  return { x0, y0, w, h, solid, count };
}

const solidAt = (s: Shape, gx: number, gy: number): boolean => {
  const x = gx - s.x0;
  const y = gy - s.y0;
  return x >= 0 && y >= 0 && x < s.w && y < s.h && s.solid[y * s.w + x] === 1;
};

/** Answers "what can be seen here?" for tapping, hints, the solver and the level maker. */
export class Coverage {
  private readonly shapes: Shape[];
  private readonly covered: Covered[];

  constructor(items: readonly PlacedItem[], masks: MaskSet) {
    this.shapes = items.map((item) => {
      const mask = masks.get(`${item.type}-${item.look}`);
      if (!mask) throw new Error(`No shape for ${item.type}-${item.look}`);
      return rasterise(item, mask);
    });
    this.covered = this.shapes.map((_, id) => this.findCovers(id));
  }

  private findCovers(id: number): Covered {
    const s = this.shapes[id];
    const cells: number[] = [];
    for (let i = 0; i < s.solid.length; i++) if (s.solid[i]) cells.push(i);
    const covers: number[] = [];
    for (let other = this.shapes.length - 1; other > id; other--) {
      const o = this.shapes[other];
      if (o.x0 >= s.x0 + s.w || s.x0 >= o.x0 + o.w || o.y0 >= s.y0 + s.h || s.y0 >= o.y0 + o.h) continue;
      if (cells.some((c) => solidAt(o, s.x0 + (c % s.w), s.y0 + Math.floor(c / s.w)))) covers.push(other);
    }
    const words = Math.ceil(covers.length / 32);
    const hiddenBy = new Uint32Array(cells.length * words);
    cells.forEach((c, i) => {
      covers.forEach((other, bit) => {
        if (solidAt(this.shapes[other], s.x0 + (c % s.w), s.y0 + Math.floor(c / s.w)))
          hiddenBy[i * words + (bit >>> 5)] |= 1 << (bit & 31);
      });
    });
    return { covers, words, hiddenBy, cells: Uint32Array.from(cells), seen: new Map() };
  }

  private look(id: number, remaining: ReadonlySet<number>): { fraction: number; reachable: boolean } {
    const c = this.covered[id];
    const present = new Uint32Array(c.words);
    let any = false;
    c.covers.forEach((other, bit) => {
      if (remaining.has(other)) {
        present[bit >>> 5] |= 1 << (bit & 31);
        any = true;
      }
    });
    if (!any) return { fraction: 1, reachable: true };
    const key = present.join();
    let answer = c.seen.get(key);
    if (!answer) c.seen.set(key, (answer = this.measure(id, present)));
    return answer;
  }

  private measure(id: number, present: Uint32Array): { fraction: number; reachable: boolean } {
    const s = this.shapes[id];
    const c = this.covered[id];
    // Running totals of visible cells, so any square can be counted in one step.
    const stride = s.w + 1;
    const sums = new Uint32Array(stride * (s.h + 1));
    let visible = 0;
    c.cells.forEach((cell, i) => {
      for (let w = 0; w < c.words; w++) if (c.hiddenBy[i * c.words + w] & present[w]) return;
      visible++;
      sums[(Math.floor(cell / s.w) + 1) * stride + (cell % s.w) + 1] = 1;
    });
    const fraction = s.count ? visible / s.count : 0;
    if (fraction < MIN_FRACTION) return { fraction, reachable: false };
    for (let y = 1; y <= s.h; y++)
      for (let x = 1; x <= s.w; x++)
        sums[y * stride + x] += sums[(y - 1) * stride + x] + sums[y * stride + x - 1] - sums[(y - 1) * stride + x - 1];
    for (let y = 0; y <= Math.max(0, s.h - WINDOW); y++) {
      const y2 = Math.min(s.h, y + WINDOW);
      for (let x = 0; x <= Math.max(0, s.w - WINDOW); x++) {
        const x2 = Math.min(s.w, x + WINDOW);
        const n = sums[y2 * stride + x2] - sums[y * stride + x2] - sums[y2 * stride + x] + sums[y * stride + x];
        if (n >= MIN_IN_WINDOW) return { fraction, reachable: true };
      }
    }
    return { fraction, reachable: false };
  }

  private topAt(gx: number, gy: number, remaining: ReadonlySet<number>): number | null {
    for (let id = this.shapes.length - 1; id >= 0; id--)
      if (remaining.has(id) && solidAt(this.shapes[id], gx, gy)) return id;
    return null;
  }

  /** The item under a point, or the closest visible one within `radius`. All in room units. */
  pick(x: number, y: number, radius: number, remaining: ReadonlySet<number>): number | null {
    const gx = Math.floor(x / CELL);
    const gy = Math.floor(y / CELL);
    const direct = this.topAt(gx, gy, remaining);
    if (direct !== null) return direct;
    const reach = Math.ceil(radius / CELL);
    let best: number | null = null;
    let bestDistance = Infinity;
    for (let cy = gy - reach; cy <= gy + reach; cy++) {
      for (let cx = gx - reach; cx <= gx + reach; cx++) {
        const distance = Math.hypot((cx + 0.5) * CELL - x, (cy + 0.5) * CELL - y);
        if (distance > radius || distance >= bestDistance) continue;
        const id = this.topAt(cx, cy, remaining);
        if (id !== null) {
          best = id;
          bestDistance = distance;
        }
      }
    }
    return best;
  }

  visibleFraction(id: number, remaining: ReadonlySet<number>): number {
    return this.look(id, remaining).fraction;
  }

  isReachable(id: number, remaining: ReadonlySet<number>): boolean {
    return this.look(id, remaining).reachable;
  }

  reachable(remaining: ReadonlySet<number>): number[] {
    return [...remaining].filter((id) => this.isReachable(id, remaining)).sort((a, b) => a - b);
  }

  /** Items hiding part of `id`, topmost first. */
  coversOf(id: number, remaining: ReadonlySet<number>): number[] {
    return this.covered[id].covers.filter((other) => remaining.has(other));
  }
}
