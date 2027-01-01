export type Look = 0 | 1 | 2;

/**
 * Array order is layer order: later items are on top. `id` equals the array index.
 * `x` and `y` are the item's centre in room units; rotation is in degrees.
 */
export interface PlacedItem {
  id: number;
  type: string;
  look: Look;
  x: number;
  y: number;
  rotation: number;
  flip: boolean;
}

export interface BinSpec {
  type: string;
  label: string;
  total: number;
}

export interface Level {
  id: string;
  room: string;
  /** Width of the room in room units, when it is not the usual 1080. */
  width?: number;
  items: PlacedItem[];
  bins: BinSpec[];
}

export interface OpenBin extends BinSpec {
  got: number;
}

export interface GameState {
  level: Level;
  remaining: ReadonlySet<number>;
  open: readonly (OpenBin | null)[];
  nextBin: number;
  tray: readonly number[];
  hintsLeft: number;
  undosLeft: number;
  status: 'playing' | 'won' | 'lost';
}

export type GameEvent =
  | { kind: 'toBin'; item: number; slot: number }
  | { kind: 'toTray'; item: number; index: number }
  | { kind: 'binComplete'; slot: number }
  | { kind: 'binOpen'; slot: number; bin: BinSpec }
  | { kind: 'trayToBin'; item: number; slot: number }
  | { kind: 'undo'; item: number }
  | { kind: 'won' }
  | { kind: 'lost' };

export interface Step {
  state: GameState;
  events: GameEvent[];
}
