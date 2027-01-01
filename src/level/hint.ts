import type { GameState } from '../rules/types';
import type { Coverage } from './coverage';

export interface Hint {
  kind: 'match' | 'uncover';
  item: number;
}

/** A reachable item that fits an open bin or, failing that, one to move out of the way. */
export function chooseHint(state: GameState, cov: Coverage): Hint | null {
  if (state.status !== 'playing') return null;
  const wanted = new Set(state.open.flatMap((b) => (b ? [b.type] : [])));
  const matches = [...state.remaining]
    .filter((id) => wanted.has(state.level.items[id].type))
    .sort((a, b) => cov.visibleFraction(b, state.remaining) - cov.visibleFraction(a, state.remaining));
  if (!matches.length) return null;

  const clear = matches.find((id) => cov.isReachable(id, state.remaining));
  if (clear !== undefined) return { kind: 'match', item: clear };

  // Climb from the best buried match to something that can be picked up. Covers always
  // sit on a higher layer, so this ends.
  let item = matches[0];
  while (!cov.isReachable(item, state.remaining)) item = cov.coversOf(item, state.remaining)[0];
  return { kind: 'uncover', item };
}
