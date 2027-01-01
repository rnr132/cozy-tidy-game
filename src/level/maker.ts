import { mulberry32 } from '../rng';
import type { BinSpec, Level, Look, PlacedItem } from '../rules/types';
import { CELL, Coverage, ROOM_W, type AlphaMask, type MaskSet } from './coverage';
import { casualLossRate, solve } from './solver';

/** Items stay inside this part of the room, clear of the bins and buttons. Wider rooms have a wider one. */
export const PLAY_AREA = { x: 30, y: 400, w: 1020, h: 1400 };
const MAX_TURN = 25;

/** An area of the room where item centres may go. Heavier zones get more piles. */
export interface Zone {
  name: string;
  polygon: [number, number][];
  weight: number;
}

export interface LevelSpec {
  id: string;
  room: string;
  width?: number;
  bins: BinSpec[];
  zones: Zone[];
  /** Accepted share of casual attempts lost. */
  lossBand: [number, number];
  /** No spot in the zones may be further than this from an item, in room units. */
  maxBare?: number;
  /** Range for how strongly items of early bins rise to the top, 0 to 1. Large levels are only fair in a narrow one. */
  help?: [number, number];
}

type Random = () => number;
type Point = [number, number];

function shuffle<T>(list: readonly T[], random: Random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function inside([x, y]: Point, polygon: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function pointIn(polygon: Point[], random: Random): Point {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (;;) {
    const p: Point = [x0 + random() * (x1 - x0), y0 + random() * (y1 - y0)];
    if (inside(p, polygon)) return p;
  }
}

/** Moves a centre just enough for the whole turned item to fit the play area. */
function clampToPlayArea([x, y]: Point, rotation: number, mask: AlphaMask, roomW: number): Point {
  const a = (rotation * Math.PI) / 180;
  const halfW = ((Math.abs(mask.w * Math.cos(a)) + Math.abs(mask.h * Math.sin(a))) * CELL) / 2;
  const halfH = ((Math.abs(mask.w * Math.sin(a)) + Math.abs(mask.h * Math.cos(a))) * CELL) / 2;
  const { x: left, y: top, h } = PLAY_AREA;
  const w = PLAY_AREA.w + roomW - ROOM_W;
  return [
    Math.round(Math.min(left + w - halfW - 1, Math.max(left + halfW + 1, x))),
    Math.round(Math.min(top + h - halfH - 1, Math.max(top + halfH + 1, y))),
  ];
}

/** A cluttered room. It may be too easy, too hard or impossible: `makeLevel` decides. */
export function proposeLevel(spec: LevelSpec, masks: MaskSet, seed: number): Level {
  const random = mulberry32(seed);
  const bins = shuffle(spec.bins, random);
  const totalWeight = spec.zones.reduce((sum, z) => sum + z.weight, 0);
  const pickZone = () => {
    let r = random() * totalWeight;
    return spec.zones.find((z) => (r -= z.weight) < 0) ?? spec.zones[0];
  };
  // Each pile takes the emptiest of a few random places, so clutter reaches the whole room.
  const piles: { zone: Zone; centre: Point }[] = [];
  const count = bins.reduce((sum, b) => sum + b.total, 0);
  const pileCount = Math.round(count * (0.35 + random() * 0.14));
  while (piles.length < pileCount) {
    const options = Array.from({ length: 24 }, () => {
      const zone = pickZone();
      const centre = pointIn(zone.polygon, random);
      const gap = Math.min(...piles.map((p) => Math.hypot(p.centre[0] - centre[0], p.centre[1] - centre[1])), 1e6);
      return { zone, centre, gap };
    });
    piles.push(options.reduce((a, b) => (b.gap > a.gap ? b : a)));
  }
  const spread = 22 + random() * 30;
  // How strongly early bins' items rise to the top of the piles. With no help at all,
  // piles this dense are nearly always lost.
  const [least, most] = spec.help ?? [0, 1];
  const help = least + random() * (most - least);

  // Deal items to the piles in turn so that none is left bare.
  let dealt = Math.floor(random() * pileCount);
  const deal = shuffle(piles, random);
  const loose = bins.flatMap((bin, order) => {
    const firstLook = Math.floor(random() * 3);
    return Array.from({ length: bin.total }, (_, n) => {
      const look = ((firstLook + n) % 3) as Look;
      const rotation = Math.round((random() * 2 - 1) * MAX_TURN);
      const pile = deal[dealt++ % pileCount];
      let centre = pile.centre;
      for (let tries = 0; tries < 20; tries++) {
        const distance = spread * Math.sqrt(-2 * Math.log(1 - random()));
        const angle = random() * Math.PI * 2;
        const p: Point = [pile.centre[0] + Math.cos(angle) * distance, pile.centre[1] + Math.sin(angle) * distance];
        if (inside(p, pile.zone.polygon)) {
          centre = p;
          break;
        }
      }
      const [x, y] = clampToPlayArea(centre, rotation, masks.get(`${bin.type}-${look}`)!, spec.width ?? ROOM_W);
      const height = (1 - order / bins.length) * help + random() * (1 - help);
      return { height, type: bin.type, look, x, y, rotation, flip: random() < 0.5 };
    });
  });
  const items: PlacedItem[] = loose
    .sort((a, b) => a.height - b.height)
    .map(({ type, look, x, y, rotation, flip }, id) => ({ id, type, look, x, y, rotation, flip }));
  return { id: spec.id, room: spec.room, ...(spec.width && { width: spec.width }), items, bins };
}

/** How far the emptiest spot in the zones is from the nearest item. */
export function barePatch(level: Level, zones: readonly Zone[]): number {
  const step = 30;
  let widest = 0;
  for (const { polygon } of zones) {
    const xs = polygon.map((p) => p[0]);
    const ys = polygon.map((p) => p[1]);
    for (let y = Math.min(...ys) + 1; y < Math.max(...ys); y += step)
      for (let x = Math.min(...xs) + 1; x < Math.max(...xs); x += step)
        if (inside([x, y], polygon)) widest = Math.max(widest, Math.min(...level.items.map((i) => Math.hypot(i.x - x, i.y - y))));
  }
  return widest;
}

/** The first proposal that can be won without help and that a casual player loses often enough. */
export function makeLevel(
  spec: LevelSpec,
  masks: MaskSet,
  seed: number,
  tries: number,
): { level: Level; solution: number[]; lossRate: number } | null {
  const [low, high] = spec.lossBand;
  for (let i = 0; i < tries; i++) {
    const level = proposeLevel(spec, masks, seed * 100_003 + i);
    if (spec.maxBare && barePatch(level, spec.zones) > spec.maxBare) continue;
    const cov = new Coverage(level.items, masks);
    // Most layouts are always or never lost, which a handful of games shows.
    const few = casualLossRate(level, cov, 8, 3);
    if ((few === 0 && low > 0.2) || (few === 1 && high < 0.8)) continue;
    const rough = casualLossRate(level, cov, 30, 1);
    if (rough < low - 0.15 || rough > high + 0.15) continue;
    const lossRate = casualLossRate(level, cov, 200, 2);
    if (lossRate < low || lossRate > high) continue;
    const solution = solve(level, cov);
    if (solution) return { level, solution, lossRate };
  }
  return null;
}
