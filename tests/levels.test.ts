import { readdirSync, readFileSync } from 'node:fs';
import { Coverage } from '../src/level/coverage';
import { masksFrom } from '../src/level/masks';
import { casualLossRate, solve } from '../src/level/solver';
import { newGame, tapItem, validateLevel } from '../src/rules/game';
import type { Level } from '../src/rules/types';

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

describe.each(readdirSync('public/levels'))('%s', (file) => {
  const level = json(`public/levels/${file}`) as Level & { solution: number[] };
  const cov = new Coverage(level.items, masksFrom(json(`public/art/${level.room}/manifest.json`)));

  test('is valid and can be won without help', () => {
    expect(validateLevel(level)).toEqual([]);
    expect(solve(level, cov)).not.toBeNull();
    let s = newGame(level);
    for (const t of level.solution) {
      expect(cov.isReachable(t, s.remaining)).toBe(true);
      s = tapItem(s, t).state;
    }
    expect(s.status).toBe('won');
  });
  test('is a real challenge for a casual player', () => {
    const rate = casualLossRate(level, cov, 300, 11);
    expect(rate).toBeGreaterThan(0.12);
    expect(rate).toBeLessThan(0.68);
  });
});
