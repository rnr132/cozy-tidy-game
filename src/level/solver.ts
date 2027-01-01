import { newGame, tapItem } from '../rules/game';
import type { GameState, Level } from '../rules/types';
import { mulberry32 } from '../rng';
import type { Coverage } from './coverage';

interface Node {
  state: GameState;
  taps: readonly number[];
  score: number;
}

const wantedTypes = (state: GameState) => new Set(state.open.flatMap((b) => (b ? [b.type] : [])));

/** Sends every reachable match to its bin. This can never hurt, so it needs no search. */
function sortMatches(state: GameState, taps: readonly number[], cov: Coverage): { state: GameState; taps: number[] } {
  const done = [...taps];
  for (;;) {
    const wanted = wantedTypes(state);
    const next = [...state.remaining].find(
      (id) => wanted.has(state.level.items[id].type) && cov.isReachable(id, state.remaining),
    );
    if (next === undefined) return { state, taps: done };
    state = tapItem(state, next).state;
    done.push(next);
  }
}

/** Lower is better: few tray items, wanted soon, little left to dig, much already sorted. */
function rate(state: GameState, cov: Coverage, binOrder: Map<string, number>): number {
  const typeOf = (id: number) => state.level.items[id].type;
  const wait = state.tray.reduce((sum, id) => sum + Math.max(0, binOrder.get(typeOf(id))! - state.nextBin + 1), 0);
  const wanted = wantedTypes(state);
  let dig = Infinity;
  for (const id of state.remaining)
    if (wanted.has(typeOf(id))) dig = Math.min(dig, cov.coversOf(id, state.remaining).length);
  return state.tray.length * 2 + wait * 0.5 + (Number.isFinite(dig) ? dig : 0) * 2 + state.remaining.size * 0.25;
}

function search(level: Level, cov: Coverage, beam: number): number[] | null {
  const binOrder = new Map(level.bins.map((b, i) => [b.type, i]));
  let nodes: Node[] = [{ ...sortMatches(newGame(level), [], cov), score: 0 }];
  while (nodes.length) {
    const next = new Map<string, Node>();
    for (const { state, taps } of nodes) {
      if (state.status === 'won') return [...taps];
      // Only tray moves are left. One that uncovers nothing just fills the tray.
      const useful = new Set([...state.remaining].flatMap((id) => cov.coversOf(id, state.remaining)));
      for (const id of useful) {
        if (!cov.isReachable(id, state.remaining)) continue;
        const moved = tapItem(state, id).state;
        if (moved.status === 'lost') continue;
        const settled = sortMatches(moved, [...taps, id], cov);
        const key = [...settled.state.remaining].join();
        if (!next.has(key)) next.set(key, { ...settled, score: rate(settled.state, cov, binOrder) });
      }
    }
    nodes = [...next.values()].sort((a, b) => a.score - b.score).slice(0, beam);
  }
  return null;
}

/** A winning tap order that never uses help, or null if none was found. */
export function solve(level: Level, cov: Coverage, opts: { beam?: number } = {}): number[] | null {
  const widest = opts.beam ?? 200;
  for (const beam of [1, 10, 50].filter((b) => b < widest).concat(widest)) {
    const taps = search(level, cov, beam);
    if (taps) return taps;
  }
  return null;
}

/**
 * Share of attempts lost by someone who sorts any match they can reach, guesses
 * when there is none, and never uses help.
 */
export function casualLossRate(level: Level, cov: Coverage, runs: number, seed: number): number {
  const random = mulberry32(seed);
  const choose = (ids: number[]) => ids[Math.floor(random() * ids.length)];
  const start = newGame(level);
  let losses = 0;
  for (let run = 0; run < runs; run++) {
    let state = start;
    while (state.status === 'playing') {
      const reachable = cov.reachable(state.remaining);
      const wanted = wantedTypes(state);
      const matches = reachable.filter((id) => wanted.has(level.items[id].type));
      state = tapItem(state, choose(matches.length ? matches : reachable)).state;
    }
    if (state.status === 'lost') losses++;
  }
  return losses / runs;
}
