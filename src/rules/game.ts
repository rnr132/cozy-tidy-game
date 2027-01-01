import type { GameEvent, GameState, Level, OpenBin, Step } from './types';

export const TRAY_SLOTS = 7;
/** The tray warns at these counts: two slots left, then one. */
export const AMBER_AT = 5;
export const RED_AT = 6;
export const OPEN_BINS = 3;
export const HINTS = 3;
export const UNDOS = 3;
const MIN_TOTAL = 5;
const MAX_TOTAL = 9;

/** Problems with a level; empty when it can be played. */
export function validateLevel(level: Level): string[] {
  const problems: string[] = [];
  const counts = new Map<string, number>();
  level.items.forEach((item, i) => {
    if (item.id !== i) problems.push(`item at position ${i} has id ${item.id}`);
    counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
  });
  const seen = new Set<string>();
  for (const bin of level.bins) {
    if (seen.has(bin.type)) problems.push(`more than one bin for ${bin.type}`);
    seen.add(bin.type);
    if (bin.total < MIN_TOTAL || bin.total > MAX_TOTAL) problems.push(`bin ${bin.type} holds ${bin.total}`);
    const n = counts.get(bin.type) ?? 0;
    if (n !== bin.total) problems.push(`bin ${bin.type} holds ${bin.total} but the room has ${n}`);
  }
  for (const type of counts.keys()) if (!seen.has(type)) problems.push(`no bin for ${type}`);
  return problems;
}

export function newGame(level: Level): GameState {
  const problems = validateLevel(level);
  if (problems.length) throw new Error(`Level ${level.id}: ${problems.join('; ')}`);
  return {
    level,
    remaining: new Set(level.items.map((i) => i.id)),
    open: Array.from({ length: OPEN_BINS }, (_, i) => (level.bins[i] ? { ...level.bins[i], got: 0 } : null)),
    nextBin: Math.min(OPEN_BINS, level.bins.length),
    tray: [],
    hintsLeft: HINTS,
    undosLeft: UNDOS,
    status: 'playing',
  };
}

export function tapItem(state: GameState, item: number): Step {
  if (state.status !== 'playing' || !state.remaining.has(item)) return { state, events: [] };

  const { level } = state;
  const typeOf = (id: number) => level.items[id].type;
  const remaining = new Set(state.remaining);
  remaining.delete(item);
  const open: (OpenBin | null)[] = state.open.map((b) => (b ? { ...b } : null));
  let tray = [...state.tray];
  let nextBin = state.nextBin;
  let status: GameState['status'] = 'playing';
  const events: GameEvent[] = [];

  const slot = open.findIndex((b) => b?.type === typeOf(item));
  if (slot < 0) {
    events.push({ kind: 'toTray', item, index: tray.length });
    tray.push(item);
    if (tray.length >= TRAY_SLOTS) {
      status = 'lost';
      events.push({ kind: 'lost' });
    }
  } else {
    events.push({ kind: 'toBin', item, slot });
    let bin = open[slot]!;
    bin.got++;
    // A new bin may be filled by what is already in the tray, so this can repeat.
    while (bin.got === bin.total) {
      events.push({ kind: 'binComplete', slot });
      const spec = level.bins[nextBin];
      if (!spec) {
        open[slot] = null;
        break;
      }
      nextBin++;
      bin = open[slot] = { ...spec, got: 0 };
      events.push({ kind: 'binOpen', slot, bin: spec });
      for (const id of tray.filter((t) => typeOf(t) === spec.type)) {
        events.push({ kind: 'trayToBin', item: id, slot });
        bin.got++;
      }
      tray = tray.filter((t) => typeOf(t) !== spec.type);
    }
    if (open.every((b) => b === null)) {
      status = 'won';
      events.push({ kind: 'won' });
    }
  }
  return { state: { ...state, remaining, open, nextBin, tray, status }, events };
}

export function undo(state: GameState): Step {
  const item = state.tray.at(-1);
  if (state.status !== 'playing' || item === undefined || state.undosLeft === 0) return { state, events: [] };
  return {
    state: {
      ...state,
      remaining: new Set(state.remaining).add(item),
      tray: state.tray.slice(0, -1),
      undosLeft: state.undosLeft - 1,
    },
    events: [{ kind: 'undo', item }],
  };
}

export function spendHint(state: GameState): GameState {
  if (state.status !== 'playing' || state.hintsLeft === 0) return state;
  return { ...state, hintsLeft: state.hintsLeft - 1 };
}
