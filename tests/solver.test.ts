import { Coverage, type MaskSet } from '../src/level/coverage';
import { casualLossRate, solve } from '../src/level/solver';
import { newGame, tapItem } from '../src/rules/game';
import type { Level } from '../src/rules/types';
import { lv } from './helpers';

const box = { w: 20, h: 20, bits: new Uint8Array(400).fill(1) };
const masks: MaskSet = new Map('ABCDEF'.split('').map((t) => [`${t}-0`, box]));
const pile = { x: 500, y: 800 };
/** Places every item apart from the others, then stacks the given ones in one pile. */
function arrange(level: Level, piled: number[] = []): { level: Level; cov: Coverage } {
  level.items.forEach((i) =>
    Object.assign(i, piled.includes(i.id) ? pile : { x: 80 + (i.id % 6) * 130, y: 1000 + Math.floor(i.id / 6) * 130 }),
  );
  return { level, cov: new Coverage(level.items, masks) };
}
function replay(level: Level, cov: Coverage, taps: number[]) {
  let s = newGame(level);
  let trayMoves = 0;
  for (const t of taps) {
    expect(cov.isReachable(t, s.remaining)).toBe(true);
    const step = tapItem(s, t);
    trayMoves += step.events.filter((e) => e.kind === 'toTray').length;
    s = step.state;
  }
  return { status: s.status, trayMoves };
}
const upTo = (n: number) => [...Array(n).keys()];

const flat = arrange(lv('A5 B5 C5 D5 E5'));
// All of A, B and C under all ten of D and E: ten tray moves are needed and seven lose.
const impossible = arrange(lv('A5 B5 C5 D5 E5'), upTo(25));
// All of A, B and C under two of D; the other three D lie free.
const twoMoves = arrange(lv('A5 B5 C5 D5'), upTo(17));

test('solves a level with no overlaps', () => {
  expect(replay(flat.level, flat.cov, solve(flat.level, flat.cov)!)).toEqual({ status: 'won', trayMoves: 0 });
});

test('gives up on a level that cannot be won', () => {
  expect(solve(impossible.level, impossible.cov)).toBeNull();
});

test('uses the tray to dig when it has to', () => {
  expect(replay(twoMoves.level, twoMoves.cov, solve(twoMoves.level, twoMoves.cov)!)).toEqual({ status: 'won', trayMoves: 2 });
});

test('finds the one pile worth digging', () => {
  // Left pile: A, B, C under five D. Right pile: E under six F that help with nothing yet.
  const level = lv('A5 B5 C5 D5 E5 F6');
  arrange(level, upTo(20));
  level.items.slice(20).forEach((i) => Object.assign(i, { x: 800, y: 400 }));
  const cov = new Coverage(level.items, masks);
  expect(replay(level, cov, solve(level, cov)!).status).toBe('won');
});

describe('casual player', () => {
  test('never loses a flat level', () => expect(casualLossRate(flat.level, flat.cov, 50, 1)).toBe(0));
  test('always loses an impossible one', () => expect(casualLossRate(impossible.level, impossible.cov, 50, 1)).toBe(1));
  test('sometimes loses when guessing badly can be fatal', () => {
    // Every match is under 4 of D; a second pile of E and F only wastes tray slots.
    const level = lv('A5 B5 C5 D5 E5 F5');
    arrange(level, upTo(19));
    level.items.slice(20).forEach((i) => Object.assign(i, { x: 800, y: 400 }));
    const cov = new Coverage(level.items, masks);
    const rate = casualLossRate(level, cov, 400, 7);
    expect(rate).toBeGreaterThan(0.05);
    expect(rate).toBeLessThan(0.95);
    expect(casualLossRate(level, cov, 400, 7)).toBe(rate);
  });
});
