import type { PlacedItem } from '../rules/types';

/** Width of a room whose level does not say otherwise. */
export const ROOM_W = 1080;
export const ROOM_H = 1920;
export const CELL = 6;
const GRID_H = ROOM_H / CELL;

/** An item can be picked up once this much of it is clear; the rest allows for a bare touch at the edge. */
const CLEAR = 0.9;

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
}

interface Covered {
  /** Items above this one that overlap it, topmost first. */
  covers: number[];
  /** Per solid cell, which covers hide it: one bit per cover, `words` numbers per cell. */
  words: number;
  hiddenBy: Uint32Array;
  /** Box-local position of each solid cell. */
  cells: Uint32Array;
  /** Visible shares already worked out, by which covers remain. */
  seen: Map<string, number>;
}

function rasterise(item: PlacedItem, mask: AlphaMask): Shape {
  const angle = (item.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const halfW = ((Math.abs(mask.w * cos) + Math.abs(mask.h * sin)) * CELL) / 2;
  const halfH = ((Math.abs(mask.w * sin) + Math.abs(mask.h * cos)) * CELL) / 2;
  const x0 = Math.max(0, Math.floor((item.x - halfW) / CELL));
  const y0 = Math.max(0, Math.floor((item.y - halfH) / CELL));
  const w = Math.max(0, Math.ceil((item.x + halfW) / CELL) - x0);
  const h = Math.max(0, Math.min(GRID_H, Math.ceil((item.y + halfH) / CELL)) - y0);
  const solid = new Uint8Array(w * h);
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
      }
    }
  }
  return { x0, y0, w, h, solid };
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

  /** How much of an item shows, from 0 to 1. */
  visibleFraction(id: number, remaining: ReadonlySet<number>): number {
    const c = this.covered[id];
    const present = new Uint32Array(c.words);
    let any = false;
    c.covers.forEach((other, bit) => {
      if (remaining.has(other)) {
        present[bit >>> 5] |= 1 << (bit & 31);
        any = true;
      }
    });
    if (!any) return 1;
    const key = present.join();
    let answer = c.seen.get(key);
    if (answer === undefined) c.seen.set(key, (answer = this.measure(id, present)));
    return answer;
  }

  private measure(id: number, present: Uint32Array): number {
    const { cells, hiddenBy, words } = this.covered[id];
    let visible = 0;
    cells.forEach((_, i) => {
      for (let w = 0; w < words; w++) if (hiddenBy[i * words + w] & present[w]) return;
      visible++;
    });
    return cells.length ? visible / cells.length : 0;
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

  /** True when nothing lies on top of the item, so it can be picked up. */
  isReachable(id: number, remaining: ReadonlySet<number>): boolean {
    return this.visibleFraction(id, remaining) >= CLEAR;
  }

  reachable(remaining: ReadonlySet<number>): number[] {
    return [...remaining].filter((id) => this.isReachable(id, remaining)).sort((a, b) => a - b);
  }

  /** Items hiding part of `id`, topmost first. */
  coversOf(id: number, remaining: ReadonlySet<number>): number[] {
    return this.covered[id].covers.filter((other) => remaining.has(other));
  }
}
