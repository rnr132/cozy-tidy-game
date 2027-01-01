import { newGame, spendHint, tapItem, undo, validateLevel } from '../src/rules/game';
import { lv, play } from './helpers';

test('matching item goes to its bin', () => {
  const s = tapItem(newGame(lv('A5 B5 C5 D5')), 0);
  expect(s.events).toEqual([{ kind: 'toBin', item: 0, slot: 0 }]);
  expect(s.state.open[0]!.got).toBe(1);
  expect(s.state.remaining.has(0)).toBe(false);
});

test('other item goes to the tray', () => {
  const s = tapItem(newGame(lv('A5 B5 C5 D5')), 15);
  expect(s.events).toEqual([{ kind: 'toTray', item: 15, index: 0 }]);
  expect(s.state.tray).toEqual([15]);
});

test('same item twice counts once', () => {
  const a = tapItem(newGame(lv('A5 B5 C5 D5')), 0).state;
  const b = tapItem(a, 0);
  expect(b.events).toEqual([]);
  expect(b.state).toBe(a);
});

test('next bin pulls matches from the tray', () => {
  const s = play(lv('A5 B5 C5 D5'), [15, 16, 0, 1, 2, 3, 4]);
  expect(s.events.map((e) => e.kind)).toEqual(['toBin', 'binComplete', 'binOpen', 'trayToBin', 'trayToBin']);
  expect(s.state.tray).toEqual([]);
  expect(s.state.open[0]).toMatchObject({ type: 'D', got: 2 });
});

test('items left in the tray keep their order when others are pulled out', () => {
  // E, D, F in the tray; bin D opens and takes only the middle one.
  const s = play(lv('A5 B5 C5 D5 E5 F5'), [20, 15, 25, 0, 1, 2, 3, 4]);
  expect(s.state.tray).toEqual([20, 25]);
});

test('a bin filled entirely from the tray completes and opens the next', () => {
  const s = play(lv('A5 B5 C5 D5 E5'), [15, 16, 17, 18, 19, 0, 1, 2, 3, 4]);
  expect(s.state.open[0]).toMatchObject({ type: 'E', got: 0 });
  expect(s.events.filter((e) => e.kind === 'binComplete')).toHaveLength(2);
});

test('a slot stays empty once the bins run out', () => {
  const s = play(lv('A5 B5 C5'), [0, 1, 2, 3, 4]);
  expect(s.state.open[0]).toBeNull();
  expect(s.state.status).toBe('playing');
});

test('sixth tray item is safe, seventh loses', () => {
  const six = play(lv('A5 B5 C5 D5 E5'), [15, 16, 17, 18, 19, 20]).state;
  expect(six.status).toBe('playing');
  const lost = tapItem(six, 21);
  expect(lost.state.status).toBe('lost');
  expect(lost.events.at(-1)).toEqual({ kind: 'lost' });
  expect(undo(lost.state).events).toEqual([]);
  expect(tapItem(lost.state, 0).events).toEqual([]);
  expect(spendHint(lost.state)).toBe(lost.state);
});

test('with six in the tray, a matching item is still safe', () => {
  const s = play(lv('A5 B5 C5 D5 E5'), [15, 16, 17, 18, 19, 20, 0]);
  expect(s.state.status).toBe('playing');
});

test('undo returns the last tray item and runs out after 3', () => {
  let s = tapItem(newGame(lv('A5 B5 C5 D5')), 15).state;
  for (let i = 0; i < 3; i++) {
    const u = undo(s);
    expect(u.events).toEqual([{ kind: 'undo', item: 15 }]);
    expect(u.state.remaining.has(15)).toBe(true);
    s = tapItem(u.state, 15).state;
  }
  expect(s.undosLeft).toBe(0);
  expect(undo(s).events).toEqual([]);
});

test('undo with an empty tray costs nothing', () => {
  const s = newGame(lv('A5 B5 C5'));
  expect(undo(s).state).toBe(s);
});

test('a fourth hint cannot be spent', () => {
  let s = newGame(lv('A5 B5 C5'));
  for (let i = 0; i < 3; i++) s = spendHint(s);
  expect(s.hintsLeft).toBe(0);
  expect(spendHint(s)).toBe(s);
});

test('sorting everything wins', () => {
  const s = play(lv('A5 B5 C5'), [...Array(15).keys()]);
  expect(s.state.status).toBe('won');
  expect(s.events.at(-1)).toEqual({ kind: 'won' });
});

describe('validateLevel', () => {
  test('accepts a good level', () => expect(validateLevel(lv('A5 B6 C7'))).toEqual([]));
  test('rejects a bin whose total differs from the item count', () => {
    const l = lv('A5 B5 C5');
    l.bins[0].total = 6;
    expect(validateLevel(l)).not.toEqual([]);
  });
  test('rejects two bins for one category', () => {
    const l = lv('A5 B5 C5');
    l.bins.push({ ...l.bins[0] });
    expect(validateLevel(l)).not.toEqual([]);
  });
  test.each(['A4 B5 C5', 'A10 B5 C5'])('rejects totals outside 5-9: %s', (s) => {
    expect(validateLevel(lv(s))).not.toEqual([]);
  });
  test('rejects an item with no bin', () => {
    const l = lv('A5 B5 C5');
    l.items.push({ ...l.items[0], id: 15, type: 'Z' });
    expect(validateLevel(l)).not.toEqual([]);
  });
  test('rejects ids that do not match their position', () => {
    const l = lv('A5 B5 C5');
    l.items[3].id = 9;
    expect(validateLevel(l)).not.toEqual([]);
  });
  test('newGame refuses an invalid level', () => expect(() => newGame(lv('A4 B5 C5'))).toThrow());
});
