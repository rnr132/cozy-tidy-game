import { newGame, tapItem } from '../src/rules/game';
import type { GameEvent, GameState, Level, Step } from '../src/rules/types';

/** `lv('A5 B6')` is a level with those bins in order and items numbered bin by bin. */
export function lv(spec: string): Level {
  const bins = spec.split(' ').map((s) => ({ type: s[0], label: s[0], total: Number(s.slice(1)) }));
  const items = bins
    .flatMap((b) => Array.from({ length: b.total }, () => b.type))
    .map((type, id) => ({ id, type, look: 0 as const, x: 100 + id * 10, y: 500, rotation: 0, flip: false }));
  return { id: 'test', room: 'test', items, bins };
}

/** Taps items in order; returns the final state and the events of the last tap. */
export function play(level: Level, taps: number[]): Step {
  let state: GameState = newGame(level);
  let events: GameEvent[] = [];
  for (const t of taps) ({ state, events } = tapItem(state, t));
  return { state, events };
}
