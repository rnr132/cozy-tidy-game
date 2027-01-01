import { Coverage, type AlphaMask, type MaskSet } from '../src/level/coverage';
import { chooseHint } from '../src/level/hint';
import { newGame, tapItem } from '../src/rules/game';
import type { PlacedItem } from '../src/rules/types';
import { lv } from './helpers';

const solid = (w: number, h: number): AlphaMask => ({ w, h, bits: new Uint8Array(w * h).fill(1) });
const ring = (n: number, wall: number): AlphaMask => {
  const m = solid(n, n);
  for (let y = wall; y < n - wall; y++) for (let x = wall; x < n - wall; x++) m.bits[y * n + x] = 0;
  return m;
};
/** Left column solid only: tells rotation and flip apart. */
const leftBar = (w: number, h: number, bar: number): AlphaMask => {
  const m: AlphaMask = { w, h, bits: new Uint8Array(w * h) };
  for (let y = 0; y < h; y++) for (let x = 0; x < bar; x++) m.bits[y * w + x] = 1;
  return m;
};
const at = (id: number, type: string, x: number, y: number, extra: Partial<PlacedItem> = {}): PlacedItem => ({
  id, type, look: 0, x, y, rotation: 0, flip: false, ...extra,
});
const all = (items: PlacedItem[]) => new Set(items.map((i) => i.id));
// One cell is 6 units, so a 20-cell square is 120 units wide.
const masks: MaskSet = new Map([
  ['box-0', solid(20, 20)],
  ['ring-0', ring(30, 5)],
  ['thin-0', solid(4, 40)],
  ['bar-0', leftBar(20, 20, 5)],
]);

describe('pick', () => {
  const items = [at(0, 'box', 300, 600), at(1, 'box', 360, 600)];
  const cov = new Coverage(items, masks);

  test('takes the upper of two overlapping items, then the lower one', () => {
    expect(cov.pick(330, 600, 0, all(items))).toBe(1);
    expect(cov.pick(330, 600, 0, new Set([0]))).toBe(0);
  });
  test('falls through the hole in an item to the one beneath', () => {
    const r = [at(0, 'box', 300, 600), at(1, 'ring', 300, 600)];
    const c = new Coverage(r, masks);
    expect(c.pick(300, 600, 0, all(r))).toBe(0);
    expect(c.pick(225, 600, 0, all(r))).toBe(1);
  });
  test('forgives a near miss within the radius only', () => {
    // item 0 spans x 240-360; 30 units to the left of it is 210
    expect(cov.pick(210, 600, 36, new Set([0]))).toBe(0);
    expect(cov.pick(210, 600, 24, new Set([0]))).toBeNull();
  });
  test('a near miss takes the closest item', () => {
    const two = [at(0, 'box', 300, 600), at(1, 'box', 460, 600)]; // gap 360-400
    const c = new Coverage(two, masks);
    expect(c.pick(370, 600, 36, all(two))).toBe(0);
    expect(c.pick(392, 600, 36, all(two))).toBe(1);
  });
  test('ignores taps outside the room', () => {
    expect(cov.pick(-500, 600, 36, all(items))).toBeNull();
    expect(cov.pick(300, 9000, 36, all(items))).toBeNull();
  });
});

test('visibleFraction of a half covered item is a half', () => {
  const items = [at(0, 'box', 300, 600), at(1, 'box', 360, 600)];
  const cov = new Coverage(items, masks);
  expect(Math.abs(cov.visibleFraction(0, all(items)) - 0.5)).toBeLessThan(0.05);
  expect(cov.visibleFraction(0, new Set([0]))).toBe(1);
});

describe('reachable', () => {
  const pair = (dx: number) => [at(0, 'box', 300, 600), at(1, 'box', 300 + dx, 600)];
  const reach = (items: PlacedItem[]) => new Coverage(items, masks).reachable(all(items));

  test('leaves out an item with something on top of it', () => {
    expect(reach(pair(24))).toEqual([1]); // 80% covered
    expect(reach(pair(96))).toEqual([1]); // 20% covered
  });
  test('frees an item once what lies on top is gone', () => {
    const items = pair(60);
    expect(new Coverage(items, masks).reachable(new Set([0]))).toEqual([0]);
  });
  test('lets a bare touch at the edge pass', () => {
    expect(reach(pair(114))).toEqual([0, 1]); // 5% covered
  });
  test('is not blocked by the hole of a ring lying around it', () => {
    const small: MaskSet = new Map([...masks, ['dot-0', solid(8, 8)]]);
    const items = [at(0, 'dot', 300, 600), at(1, 'ring', 300, 600)];
    expect(new Coverage(items, small).reachable(all(items))).toEqual([0, 1]);
  });
  test('treats thin items like any other', () => {
    expect(reach([at(0, 'thin', 300, 600), at(1, 'box', 300, 735)])).toEqual([1]); // 20% covered
    expect(reach([at(0, 'thin', 300, 600)])).toEqual([0]);
  });
});

test('rotation is clockwise and flip mirrors left to right', () => {
  // The bar is the left quarter. Turned 90 degrees clockwise it is the top quarter.
  const turned = new Coverage([at(0, 'bar', 300, 600, { rotation: 90 })], masks);
  expect(turned.pick(345, 549, 0, new Set([0]))).toBe(0);
  expect(turned.pick(255, 645, 0, new Set([0]))).toBeNull();
  const flipped = new Coverage([at(0, 'bar', 300, 600, { flip: true })], masks);
  expect(flipped.pick(350, 600, 0, new Set([0]))).toBe(0);
  expect(flipped.pick(250, 600, 0, new Set([0]))).toBeNull();
});

test('coversOf lists what hides an item, topmost first', () => {
  const items = [at(0, 'box', 300, 600), at(1, 'box', 330, 600), at(2, 'box', 270, 600), at(3, 'box', 800, 600)];
  expect(new Coverage(items, masks).coversOf(0, all(items))).toEqual([2, 1]);
});

describe('chooseHint', () => {
  // A5 B5 C5 D5: bins A, B and C are open; D (15-19) is not.
  const level = lv('A5 B5 C5 D5');
  const boxMasks: MaskSet = new Map('ABCD'.split('').map((t) => [`${t}-0`, solid(20, 20)]));
  const spread = (id: number) => ({ x: 100 + (id % 5) * 200, y: 500 + Math.floor(id / 5) * 200 });

  test('points to a reachable match', () => {
    level.items.forEach((i) => Object.assign(i, spread(i.id)));
    const hint = chooseHint(newGame(level), new Coverage(level.items, boxMasks))!;
    expect(hint.kind).toBe('match');
    expect(hint.item).toBeLessThan(15);
  });
  test('points to a reachable cover when every match is buried', () => {
    // Everything is stacked in one place: 0 at the bottom, 19 on top.
    level.items.forEach((i) => Object.assign(i, { x: 500, y: 800 }));
    expect(chooseHint(newGame(level), new Coverage(level.items, boxMasks))).toEqual({ kind: 'uncover', item: 19 });
  });
  test('never points to an item that cannot be picked up', () => {
    // Matches lie under a stack; whatever is hinted must be on top of it.
    level.items.forEach((i) => Object.assign(i, { x: 500 + (i.id % 3) * 40, y: 800 }));
    const cov = new Coverage(level.items, boxMasks);
    const state = newGame(level);
    expect(cov.isReachable(chooseHint(state, cov)!.item, state.remaining)).toBe(true);
  });
  test('gives nothing once the game is over', () => {
    const l = lv('A5 B5 C5');
    let s = newGame(l);
    for (let i = 0; i < 15; i++) s = tapItem(s, i).state;
    expect(chooseHint(s, new Coverage(l.items, boxMasks))).toBeNull();
  });
});
