import { Coverage, type AlphaMask, type MaskSet } from '../src/level/coverage';
import { barePatch, makeLevel, PLAY_AREA, proposeLevel, type LevelSpec } from '../src/level/maker';
import { casualLossRate } from '../src/level/solver';
import { newGame, tapItem, validateLevel } from '../src/rules/game';

const ellipse = (w: number, h: number): AlphaMask => {
  const bits = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      bits[y * w + x] = ((x + 0.5 - w / 2) / (w / 2)) ** 2 + ((y + 0.5 - h / 2) / (h / 2)) ** 2 <= 1 ? 1 : 0;
  return { w, h, bits };
};
const types = 'ABCDEFGHIJKLM'.split('');
const masks: MaskSet = new Map(
  types.flatMap((t, i) => [0, 1, 2].map((look) => [`${t}-${look}`, ellipse(28 + (i % 4) * 4, 18 + (i % 5) * 4)] as const)),
);
const spec: LevelSpec = {
  id: 'test-75',
  room: 'test',
  bins: types.map((type, i) => ({ type, label: type, total: i < 3 ? 5 : 6 })),
  zones: [
    { name: 'floor', weight: 2, polygon: [[60, 900], [1020, 900], [1020, 1740], [60, 1740]] },
    { name: 'shelf', weight: 1, polygon: [[60, 450], [700, 450], [500, 880], [60, 880]] },
  ],
  lossBand: [0.2, 0.6],
};

test('the same seed gives the same level, another seed a different one', () => {
  expect(proposeLevel(spec, masks, 5)).toEqual(proposeLevel(spec, masks, 5));
  expect(proposeLevel(spec, masks, 6)).not.toEqual(proposeLevel(spec, masks, 5));
});

test('a proposed level is valid and stays inside the play area', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const level = proposeLevel(spec, masks, seed);
    expect(validateLevel(level)).toEqual([]);
    expect(level.items).toHaveLength(75);
    const outside = level.items.filter((i) => {
      const m = masks.get(`${i.type}-${i.look}`)!;
      const a = (i.rotation * Math.PI) / 180;
      // Exact half extents of a rotated ellipse, in room units.
      const hw = Math.hypot((m.w / 2) * Math.cos(a), (m.h / 2) * Math.sin(a)) * 6;
      const hh = Math.hypot((m.w / 2) * Math.sin(a), (m.h / 2) * Math.cos(a)) * 6;
      return i.x - hw < PLAY_AREA.x || i.x + hw > PLAY_AREA.x + PLAY_AREA.w || i.y - hh < PLAY_AREA.y || i.y + hh > PLAY_AREA.y + PLAY_AREA.h;
    });
    expect(outside).toEqual([]);
  }
});

test('clutter reaches every part of the room, not just a heap or two', () => {
  const { x, y, w, h } = PLAY_AREA;
  const everywhere = { ...spec, zones: [{ name: 'room', weight: 1, polygon: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][] }] };
  for (let seed = 1; seed <= 20; seed++) {
    const level = proposeLevel(everywhere, masks, seed);
    // Twelve tiles, three across and four down.
    const tiles = new Set(level.items.map((i) => `${Math.floor(((i.x - x) / w) * 3)},${Math.floor(((i.y - y) / h) * 4)}`));
    expect(tiles.size).toBeGreaterThanOrEqual(11);
  }
});

test('a level can ask for items of early bins to lie on top', () => {
  const rank = (help: [number, number]) => {
    const level = proposeLevel({ ...spec, help }, masks, 4);
    const early = new Set(level.bins.slice(0, 4).map((b) => b.type));
    const ids = level.items.filter((i) => early.has(i.type)).map((i) => i.id);
    return ids.reduce((a, b) => a + b) / ids.length;
  };
  expect(rank([1, 1])).toBeGreaterThan(rank([0, 0]) + 10);
});

test('a wide room is filled from end to end', () => {
  const wide = { ...spec, width: 3000, zones: [{ name: 'floor', weight: 1, polygon: [[40, 900], [2960, 900], [2960, 1740], [40, 1740]] as [number, number][] }] };
  const level = proposeLevel(wide, masks, 3);
  expect(level.width).toBe(3000);
  for (let from = 0; from < 3000; from += 500)
    expect(level.items.filter((i) => i.x >= from && i.x < from + 500).length).toBeGreaterThan(5);
  // Items far to the right cover each other as they do anywhere else.
  const pair = [{ ...level.items[0], id: 0, x: 2800, y: 1200 }, { ...level.items[0], id: 1, x: 2800, y: 1200 }];
  expect(new Coverage(pair, masks).reachable(new Set([0, 1]))).toEqual([1]);
});

test('a bare patch is measured from the emptiest spot to the nearest item', () => {
  const level = proposeLevel(spec, masks, 1);
  const floor = { name: 'floor', weight: 1, polygon: [[0, 0], [600, 0], [600, 600], [0, 600]] as [number, number][] };
  const corner = { ...level, items: [{ ...level.items[0], x: 0, y: 0 }] };
  expect(barePatch(corner, [floor])).toBeGreaterThan(800); // the far corner is 849 away
  const grid = { ...level, items: [0, 1, 2, 3].flatMap((i) => [0, 1, 2, 3].map((k) => ({ ...level.items[0], x: i * 200, y: k * 200 }))) };
  expect(barePatch(grid, [floor])).toBeLessThan(150); // the middle of a 200-wide square is 141 away
});

test('an accepted level leaves no bare patch wider than allowed', () => {
  const made = makeLevel({ ...spec, maxBare: 190 }, masks, 1, 800)!;
  expect(made).not.toBeNull();
  expect(barePatch(made.level, spec.zones)).toBeLessThanOrEqual(190);
});

test('uses all three looks of a category', () => {
  const level = proposeLevel(spec, masks, 3);
  for (const t of types) expect(new Set(level.items.filter((i) => i.type === t).map((i) => i.look)).size).toBe(3);
});

test('an accepted level can be won without help, yet a casual player often loses', () => {
  const made = makeLevel(spec, masks, 1, 400)!;
  expect(made).not.toBeNull();
  let s = newGame(made.level);
  const cov = new Coverage(made.level.items, masks);
  for (const t of made.solution) {
    expect(cov.isReachable(t, s.remaining)).toBe(true);
    s = tapItem(s, t).state;
  }
  expect(s.status).toBe('won');
  // Measured again with other luck, so allow a little drift around 0.2 to 0.6.
  const again = casualLossRate(made.level, cov, 400, 999);
  expect(again).toBeGreaterThan(0.12);
  expect(again).toBeLessThan(0.68);
});

test('gives up when no try fits', () => {
  expect(makeLevel({ ...spec, lossBand: [0.999, 0.9995] }, masks, 1, 2)).toBeNull();
});
