// npm run make-level -- <spec.json> <seed> [tries]
// The spec holds id, room, bins and lossBand; zones come from the room's art folder.
import { readFileSync, writeFileSync } from 'node:fs';
import { makeLevel, type LevelSpec } from '../src/level/maker';
import { masksFrom } from '../src/level/masks';

const [specPath, seed = '1', tries = '600'] = process.argv.slice(2);
if (!specPath) {
  console.error('usage: npm run make-level -- <spec.json> <seed> [tries]');
  process.exit(2);
}
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const base = json(specPath) as Omit<LevelSpec, 'zones'>;
const art = `public/art/${base.room}`;
const made = makeLevel({ ...base, zones: json(`${art}/zones.json`) }, masksFrom(json(`${art}/manifest.json`)), Number(seed), Number(tries));
if (!made) {
  console.error(`No level in ${tries} tries had a loss rate of ${base.lossBand.join(' to ')} and a win without help.`);
  process.exit(1);
}
const out = `public/levels/${base.id}.json`;
writeFileSync(out, JSON.stringify({ ...made.level, solution: made.solution }));
console.log(`${out}: ${made.level.items.length} items, ${made.level.bins.length} bins, casual loss rate ${made.lossRate}, solution ${made.solution.length} taps`);
