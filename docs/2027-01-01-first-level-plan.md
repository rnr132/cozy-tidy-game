# First Finished Level Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One salon level (75 items, 13 bins) with final art, sound and motion, playable on the user's phone for review.

**Architecture:** A pure rules engine returns events; the view animates those events and never decides outcomes. One coverage grid answers "what is visible here?" for tapping, hints, the solver and the level maker. Python tools generate, check and export art; the game loads only exported files.

**Tech Stack:** TypeScript 7.1, Vite 8.4, Vitest 5.1, PixiJS 8.24, GSAP 3.15, @fontsource/baloo-2 6.0. Python 3.13 with Pillow and NumPy for art tools. Playwright is preinstalled; do not add it.

**Spec:** `docs/2026-12-30-cozy-tidy-game-design.md`

**Scope:** Steps 1 and 2 of the spec's "Order of work". A second plan covers the other rooms and levels, the rooms screen, saving, the first-level teaching glow, offline install and hosting. It is written after the user approves this level, because their feedback will change it.

## Global Constraints

- Root is `/home/user/cozy-tidy-game`. Every path below is relative to it.
- No ads, tracking, accounts, purchases, lives, energy or timers.
- Tray has 7 slots. The level is lost when the 7th fills.
- Help is **hint (3)** and **undo (3)** per attempt. No other help exists, and neither works after a loss.
- Bin totals are 5 to 7. One bin per category per level. Three bins open at once.
- Room space is 1080 x 1920 units. One coverage cell is 6 units. Items sit inside the play area `{x:30, y:400, w:1020, h:1400}`.
- Near-miss radius is 12 points. Visible response to a tap within 100 ms.
- Art spend stops at an estimated $20.00 in total. 1K image = $0.0336, 2K image = $0.0504.
- Never send Tidy House screenshots to the image service. Never write an API key to a file, log or commit.
- All random choices take a seed.
- Commit after every task.

## Review Focus

1. **Double tap on one item.** It counts once. (Task 1, Task 8)
2. **Fast taps while a bin is being swapped.** Each tap is judged on the rules state, and the picture catches up. (Task 8)
3. **Rotating or resizing while items are in flight.** Everything lands in the right place. (Task 8)
4. **An image fails to load on a weak connection.** A retry button appears and the level does not start with items missing. (Task 7)
5. **Sound is blocked or interrupted, such as by a call.** The game plays on silently without an error. (Task 9)

## Files

| File | Responsibility |
|---|---|
| `src/rules/types.ts`, `src/rules/game.ts` | State, tapping, bins, tray, undo, win, loss |
| `src/level/coverage.ts` | What is visible, tappable and covering what |
| `src/level/hint.ts` | Which item a hint points to |
| `src/level/solver.ts` | Winning order; casual-player loss rate |
| `src/level/maker.ts`, `tools/make-level.ts` | Proposes and accepts levels |
| `src/rng.ts` | Seeded random numbers |
| `src/view/layout.ts` | Screen geometry |
| `src/view/assets.ts`, `board.ts`, `hud.ts`, `director.ts` | Loading, room, bins and tray, animating events |
| `src/ui/panels.ts` | Settings, lost and room-clean panels (HTML) |
| `src/audio/sounds.ts` | Sounds made in code |
| `tools/art/*.py` | Image service, budget, checks, export |
| `public/art/salon/` | Exported images, `manifest.json`, `zones.json` |
| `public/levels/salon-3.json` | The level |
| `e2e/*.cjs` | Real-browser checks |

---

### Task 1: Rules engine

**Files:** Create project config, `src/rng.ts`, `src/rules/types.ts`, `src/rules/game.ts`. Test: `tests/rules.test.ts`.

**Interfaces — Produces:**

```ts
export type Look = 0 | 1 | 2;
// Array order is layer order: later items are on top. id equals the array index.
// x and y are the item's centre in room units; rotation is in degrees.
export interface PlacedItem { id: number; type: string; look: Look; x: number; y: number; rotation: number; flip: boolean }
export interface BinSpec { type: string; label: string; total: number }
export interface Level { id: string; room: string; items: PlacedItem[]; bins: BinSpec[] }
export interface OpenBin extends BinSpec { got: number }
export interface GameState {
  level: Level; remaining: ReadonlySet<number>; open: readonly (OpenBin | null)[];
  nextBin: number; tray: readonly number[]; hintsLeft: number; undosLeft: number;
  status: 'playing' | 'won' | 'lost';
}
export type GameEvent =
  | { kind: 'toBin'; item: number; slot: number }
  | { kind: 'toTray'; item: number; index: number }
  | { kind: 'binComplete'; slot: number }
  | { kind: 'binOpen'; slot: number; bin: BinSpec }
  | { kind: 'trayToBin'; item: number; slot: number }
  | { kind: 'undo'; item: number }
  | { kind: 'won' } | { kind: 'lost' };
export interface Step { state: GameState; events: GameEvent[] }

export function validateLevel(level: Level): string[];       // empty when valid
export function newGame(level: Level): GameState;             // throws if invalid
export function tapItem(state: GameState, item: number): Step;
export function undo(state: GameState): Step;
export function spendHint(state: GameState): GameState;
export function mulberry32(seed: number): () => number;       // src/rng.ts
```

Invalid or ignored actions return the same state and no events. States are never mutated. When items leave the tray, the rest shift left.

- [ ] **Step 1:** Scaffold: `git init`, `package.json` scripts `dev`, `build`, `test` (`vitest run`), `make-level`; strict `tsconfig.json`; `vite.config.ts` with `base: './'`; `.gitignore` for `node_modules`, `dist`, `art/raw`, `__pycache__`.
- [ ] **Step 2: Write failing tests.** Use a helper `lv('A5 B5 C5 D5')` that builds a level with those bins in order and items numbered bin by bin (A is 0 to 4, B is 5 to 9, and so on).

```ts
test('matching item goes to its bin', () => {
  const s = tapItem(newGame(lv('A5 B5 C5 D5')), 0);
  expect(s.events).toEqual([{ kind: 'toBin', item: 0, slot: 0 }]);
  expect(s.state.open[0]!.got).toBe(1);
});
test('other item goes to the tray', () => {
  expect(tapItem(newGame(lv('A5 B5 C5 D5')), 15).events).toEqual([{ kind: 'toTray', item: 15, index: 0 }]);
});
test('same item twice counts once', () => {
  const a = tapItem(newGame(lv('A5 B5 C5 D5')), 0).state;
  const b = tapItem(a, 0);
  expect(b.events).toEqual([]); expect(b.state).toBe(a);
});
test('next bin pulls matches from the tray', () => {
  const s = play(lv('A5 B5 C5 D5'), [15, 16, 0, 1, 2, 3, 4]);
  expect(s.events.map(e => e.kind)).toEqual(['toBin', 'binComplete', 'binOpen', 'trayToBin', 'trayToBin']);
  expect(s.state.tray).toEqual([]); expect(s.state.open[0]).toMatchObject({ type: 'D', got: 2 });
});
test('a bin filled entirely from the tray completes and opens the next', () => {
  const s = play(lv('A5 B5 C5 D5 E5'), [15, 16, 17, 18, 19, 0, 1, 2, 3, 4]);
  expect(s.state.open[0]).toMatchObject({ type: 'E', got: 0 });
});
test('sixth tray item is safe, seventh loses', () => {
  const six = play(lv('A5 B5 C5 D5 E5'), [15, 16, 17, 18, 19, 20]).state;
  expect(six.status).toBe('playing');
  const lost = tapItem(six, 21);
  expect(lost.state.status).toBe('lost'); expect(lost.events.at(-1)).toEqual({ kind: 'lost' });
  expect(undo(lost.state).events).toEqual([]);
  expect(tapItem(lost.state, 0).events).toEqual([]);
});
test('undo returns the last tray item and runs out after 3', () => {
  let s = tapItem(newGame(lv('A5 B5 C5 D5')), 15).state;
  for (let i = 0; i < 3; i++) { s = undo(s).state; expect(s.remaining.has(15)).toBe(true); s = tapItem(s, 15).state; }
  expect(s.undosLeft).toBe(0); expect(undo(s).events).toEqual([]);
});
test('undo with an empty tray costs nothing', () => {
  const s = newGame(lv('A5 B5 C5')); expect(undo(s).state).toBe(s);
});
test('sorting everything wins', () => {
  expect(play(lv('A5 B5 C5'), [...Array(15).keys()]).state.status).toBe('won');
});
test('validateLevel rejects count mismatch, duplicate bins and totals outside 5-7', () => { /* one expect(...).not.toEqual([]) for each */ });
```

- [ ] **Step 3:** Run `npm test`. Expected: fails, module not found.
- [ ] **Step 4:** Implement. After any bin reaches its total, loop: `binComplete`, then `binOpen` with the next bin, then `trayToBin` for each match in tray order; repeat if that bin is now full. Check for a win after the loop.
- [ ] **Step 5:** Run `npm test`. Expected: all pass. Commit `add rules engine`.

### Task 2: Coverage and hints

**Files:** Create `src/level/coverage.ts`, `src/level/hint.ts`. Test: `tests/coverage.test.ts`.

**Interfaces — Consumes:** `PlacedItem`, `GameState`. **Produces:**

```ts
export interface AlphaMask { w: number; h: number; bits: Uint8Array } // unrotated, one entry per 6-unit cell, 1 = solid
export type MaskSet = ReadonlyMap<string, AlphaMask>;                 // key `${type}-${look}`
export class Coverage {
  constructor(items: readonly PlacedItem[], masks: MaskSet);
  pick(x: number, y: number, radius: number, remaining: ReadonlySet<number>): number | null; // room units
  visibleFraction(id: number, remaining: ReadonlySet<number>): number;
  reachable(remaining: ReadonlySet<number>): number[];
  coversOf(id: number, remaining: ReadonlySet<number>): number[];    // items hiding part of id, topmost first
}
export type Hint = { kind: 'match' | 'uncover'; item: number };
export function chooseHint(state: GameState, cov: Coverage): Hint | null;
```

Reachable means at least 25% visible, and some 16 x 16 cell window in which at least half the cells are this item and visible. 16 cells is 96 units, or 32 points on the narrowest supported phone (360 points wide). An item with nothing over it is always reachable.

- [ ] **Step 1: Write failing tests** with solid square masks:
  - `pick` returns the upper of two overlapping items, and the lower one once the upper is removed.
  - `pick` ignores the hole in a ring-shaped mask and returns the item beneath.
  - `pick` at 30 units from an item returns it with radius 36 and `null` with radius 24.
  - `visibleFraction` is `0.5` (within 0.05) for a half-covered square.
  - `reachable` excludes an item that is 80% covered and includes a thin 4 x 40 cell item with nothing over it.
  - A mask rotated 90 degrees and one that is flipped cover the expected cells.
  - `chooseHint` returns `match` when a matching item is reachable. When the only matches are buried, it returns `uncover` with an item that is itself reachable.
- [ ] **Step 2:** Run `npm test -- coverage`. Expected: fails.
- [ ] **Step 3:** Implement. Precompute each item's cells once; build the owner grid (topmost remaining item per cell) per call and cache it by the `remaining` set. For `uncover`, take the matching item with the highest visible fraction and follow `coversOf` upward until a reachable item is found.
- [ ] **Step 4:** Run the tests. Expected: pass. Commit `add coverage grid and hints`.

### Task 3: Solver and casual player

**Files:** Create `src/level/solver.ts`. Test: `tests/solver.test.ts`.

**Interfaces — Consumes:** Tasks 1 and 2. **Produces:**

```ts
export function solve(level: Level, cov: Coverage, opts?: { beam?: number }): number[] | null; // tap order, default beam 200
export function casualLossRate(level: Level, cov: Coverage, runs: number, seed: number): number; // 0 to 1
```

- [ ] **Step 1: Write failing tests:**
  - A flat level with no overlaps is solved, and replaying the result through `tapItem` ends in `won`.
  - A level where every item of the first three bins lies under 7 items from later bins returns `null`.
  - A level that needs exactly two tray moves is solved.
  - `casualLossRate` is `0` for the flat level, `1` for the impossible one, and equal for equal seeds.
- [ ] **Step 2:** Run `npm test -- solver`. Expected: fails.
- [ ] **Step 3:** Implement. Sending a reachable matching item to its bin can never hurt, so always do that first. Only tray moves branch. Run a beam search over those, scoring by tray size, matching items newly reachable, and how soon the trayed item's bin opens. The casual player takes a random reachable match, or else a random reachable item, and never uses help.
- [ ] **Step 4:** Run the tests. Expected: pass. Commit `add solver`.

### Task 4: Level maker

**Files:** Create `src/level/maker.ts`, `tools/make-level.ts`. Test: `tests/maker.test.ts`.

**Interfaces — Consumes:** Tasks 1 to 3. **Produces:**

```ts
export interface Zone { name: string; polygon: [number, number][]; weight: number }   // where item centres may go
export interface LevelSpec { id: string; room: string; bins: BinSpec[]; zones: Zone[]; lossBand: [number, number] }
export function proposeLevel(spec: LevelSpec, masks: MaskSet, seed: number): Level;
export function makeLevel(spec: LevelSpec, masks: MaskSet, seed: number, tries: number):
  { level: Level; solution: number[]; lossRate: number } | null;
```

- [ ] **Step 1: Write failing tests** using 75 ellipse-mask items in 13 bins (10 of 6, 3 of 5) and one rectangular zone:
  - The same seed gives an identical level.
  - Every item's cells lie inside the play area, and `validateLevel` returns `[]`.
  - `makeLevel` returns a level whose `solution` replays to `won` and whose `lossRate` is within `[0.2, 0.6]` over 200 runs.
- [ ] **Step 2:** Run `npm test -- maker`. Expected: fails.
- [ ] **Step 3:** Implement. Place items in loose piles around random centres in the zones, rotation within 25 degrees, random flip. Order the bins so items of early bins tend to lie lower in the piles. Use 30 casual runs to reject quickly and 200 to accept.
- [ ] **Step 4:** Run the tests. Expected: pass in under 60 seconds.
- [ ] **Step 5:** Add the command `npm run make-level -- <spec.json> <seed>`, which writes `public/levels/<id>.json` and prints the loss rate and solution length. Commit `add level maker`.

### Task 5: Art tools

**Files:** Create `tools/art/client.py`, `budget.py`, `process.py`, `contact_sheet.py`. Test: `tools/art/test_art.py` (run with `python3 -m unittest`).

**Interfaces — Produces:**

```python
# budget.py — ledger in art/ledger.json
LIMIT_USD = 20.00; COST = {"1K": 0.0336, "2K": 0.0504}
def spend(size: str, note: str) -> float          # records, returns new total; raises BudgetExceeded before passing LIMIT_USD
# client.py
def generate(prompt: str, refs: list[Path], size: str, aspect: str, transparent: bool, out: Path) -> Path
# process.py
def check_item(img: Image, palette: list[tuple[int,int,int]]) -> list[str]   # problems; empty when good
def export_item(img: Image, longest_units: int, out: Path) -> dict            # {"w","h","mask"}; w and h in room units, mask is base64 bits
```

- [ ] **Step 1: Write failing tests** using drawn sample images:
  - `check_item` passes a clean shape with a dark outline.
  - It reports each of: opaque background, white halo, two separate objects, shape touching the image edge, and colours far from the palette.
  - `export_item` trims to the shape, saves WebP at 1.25 pixels per unit, and returns a mask matching the shape at 6 units per cell.
  - `spend` raises once the total would pass 20.00 and leaves the ledger unchanged.
  - `generate`, with the network call replaced, calls `spend` before sending and writes the decoded image.
- [ ] **Step 2:** Run the tests. Expected: fails.
- [ ] **Step 3:** Implement. `POST https://generativelanguage.googleapis.com/v1beta/interactions` with header `Api-Revision: 2026-05-20`, model `gemini-nano-banana-3`, and `response_format` of `type: image`, `aspect_ratio`, `image_size`, plus `background: transparent` and `mime_type: image/png` for items. Use `urllib`, which honours the proxy. Send no key: the environment adds it. Retry 429 and 5xx three times with increasing waits. Read the image from the `model_output` step.
- [ ] **Step 4:** Run the tests. Expected: pass. Commit `add art tools`.

### Task 6: Style choice, then salon art

**Needs:** the user's Gemini key saved through the secure form.

**Files:** Create `art/style/`, `art/prompts/salon.json`, `art/originals/salon/`, `public/art/salon/*`.

**Interfaces — Produces:** `public/art/salon/manifest.json` as `{ room: "room.webp", items: { "<type>-<look>": { file, w, h, mask } } }`, and `zones.json` as `Zone[]`.

Items, 3 looks each, with longest side in units: Hair Dryers 260, Hairbrushes 250, Scissors 210, Spray Bottles 250, Hand Mirrors 250, Claw Clips 180, Rolled Towels 250, Nail Polish 170, Perfume 180, Mugs 180, Sunglasses 210, Headphones 250, Potted Plants 260.

- [ ] **Step 1:** Make one test image and confirm it is transparent and that the ledger shows one charge.
- [ ] **Step 2:** Make three style sheets at 2K. Each shows the same six items (hair dryer, towel, mug, sunglasses, perfume, plant) and a salon corner. All follow the spec's style section; they vary in shading softness, outline weight and palette warmth.
- [ ] **Step 3: STOP. Show the three sheets to the user and wait for their choice.** Save the chosen sheet and a 24-colour palette taken from it in `art/style/`.
- [ ] **Step 4:** Make the 39 items at 1K, each with the chosen sheet as reference. Each prompt names one object, its look, the isometric angle and light from the top left, and asks for no shadow, text, logo or second object. Redo any that fail `check_item`.
- [ ] **Step 5:** Make the clean room at 2K, 9:16, with the same reference: open floor, chairs, a counter and a wash basin, no loose items, and a calm upper wall behind the bins. Draw `zones.json` for the floor, counter and chairs.
- [ ] **Step 6:** View a sheet of all 39 items on the room at phone size. Redo anything that differs in outline, angle, light or scale, or that cannot be recognised at 44 points.
- [ ] **Step 7:** Export. Check that every manifest entry exists on disk and that `public/art/salon` is under 8 MB. Commit `add salon art`.
- [ ] **Step 8:** Run `make-level` for `salon-3`: 75 items, 13 bins (Scissors, Nail Polish and Claw Clips have 5, the rest 6), loss band 0.2 to 0.6. Add `tests/levels.test.ts`, which loads every file in `public/levels`, validates it, solves it and checks its loss rate. Expected: pass. Commit `add salon level`.

### Task 7: Board on screen

Until Task 6 is done, use generated placeholder shapes with the same manifest format.

**Files:** Create `index.html`, `src/main.ts`, `src/view/layout.ts`, `src/view/assets.ts`, `src/view/board.ts`. Test: `tests/layout.test.ts`, `e2e/board.cjs`.

**Interfaces — Consumes:** Tasks 1 and 2, manifest and level files. **Produces:**

```ts
export interface Layout { scale: number; roomX: number; roomY: number; hud: Rect; buttons: Rect } // scale = points per unit
export function computeLayout(w: number, h: number, inset: { top: number; bottom: number }): Layout;
export function toRoom(l: Layout, x: number, y: number): { x: number; y: number };
export async function loadLevel(url: string): Promise<{ level: Level; textures: Map<string, Texture>; masks: MaskSet }>; // rejects if any image fails
export class Board { sprite(id: number): Container; onTap: (id: number) => void; resize(l: Layout): void; glow(id: number): void }
```

- [ ] **Step 1: Write failing layout tests** for 390 x 844 (insets 47, 34), 375 x 667 (20, 0), 430 x 932 (59, 34) and 820 x 1180 (24, 20): the play area lies fully between `hud` and `buttons`, the room is centred, and `toRoom` reverses the mapping.
- [ ] **Step 2:** Implement `layout.ts`. Fit the room to the width, then shrink if the play area would not fit. Fill any gaps with the room's edge colours. Tests pass.
- [ ] **Step 3:** Implement loading and the board. Import `pixi.js/unsafe-eval` and turn image workers off, because the review page blocks both. Route taps through `Coverage.pick` with a radius of `12 / scale`, not through Pixi's own hit testing. Cap resolution at 3.
- [ ] **Step 4:** Write `e2e/board.cjs` at 390 x 844 with touch. Tapping the computed visible point of 10 items picks each one. With one image request blocked, a **Try again** button appears and no board is shown; unblocking and pressing it starts the level.
- [ ] **Step 5:** Run `npm test` and `node e2e/board.cjs`. Look at a screenshot. Commit `add board`.

### Task 8: Bins, tray and motion

**Files:** Create `src/view/hud.ts`, `src/view/director.ts`. Modify `src/main.ts`. Test: `e2e/play.cjs`.

**Interfaces — Consumes:** `GameEvent`, `Board`, `Layout`. **Produces:**

```ts
export type Cue = 'tap' | 'binLand' | 'trayLand' | 'binComplete' | 'undo' | 'won' | 'lost';
export class Director {
  constructor(board: Board, hud: Hud, onCue: (cue: Cue) => void);  // sound now, vibration later
  play(events: GameEvent[]): void;   // never blocks input
  resize(l: Layout): void;
  setReducedMotion(on: boolean): void;
  idle(): Promise<void>;
}
```

- [ ] **Step 1: Write failing `e2e/play.cjs`** against a debug handle (`window.__tidy`, present only with `?debug`):
  - Tapping the level's stored solution at 60 ms intervals ends in `won`, with bin counts on screen equal to the rules state.
  - Two taps on the same point within 50 ms collect that item once.
  - A viewport change from 390 x 844 to 430 x 932 in mid-flight leaves every tray item centred in its slot within 1 point.
  - The tray border is normal at 4 items, amber at 5 and red at 6, and the lost state follows at 7.
  - The tapped sprite has changed scale within 100 ms.
- [ ] **Step 2:** Implement the bins (label, count, swap) and the tray. Counts change when an item lands.
- [ ] **Step 3:** Implement motion: lift 80 ms, arc 320 ms, squash on landing 120 ms, bin swap 350 ms. Flights aim at a slot, not a fixed point, so a resize corrects them. Reduced motion uses 120 ms fades.
- [ ] **Step 4:** Run `node e2e/play.cjs`. Expected: pass. Commit `add bins, tray and motion`.

### Task 9: Help, panels and sound

**Files:** Create `src/ui/panels.ts`, `src/audio/sounds.ts`. Modify `src/main.ts`. Test: `e2e/panels.cjs`.

**Interfaces — Consumes:** `Cue`, `undo`, `spendHint`, `chooseHint`. **Produces:**

```ts
export class Sounds { unlock(): void; play(cue: Cue): void; setOn(on: boolean): void } // never throws
```

- [ ] **Step 1: Write failing `e2e/panels.cjs`:**
  - Losing shows the number of items left and **Try again**. Pressing it restores the same layout with 3 hints and 3 undos.
  - Winning shows the clean room with **Play again**. (**Back to rooms** and **Next** arrive with the rooms screen in the second plan.)
  - Undo and Hint show their remaining uses and are disabled at 0. Undo is also disabled when the tray is empty.
  - A hint glows around an item and is not spent when nothing can be hinted.
  - With `AudioContext` removed, and again with one whose `resume` rejects, the level still plays and logs no error.
  - Settings offers sound, reduced motion and restart. Reduced motion starts from the phone's setting.
- [ ] **Step 2:** Implement panels in HTML with 44-point buttons and visible focus. Implement the two help buttons.
- [ ] **Step 3:** Implement the seven sounds in Web Audio: soft pops and wooden taps, a three-note rise for a full bin, a short warm phrase for winning, and a gentle falling pair for losing. Repeated landings vary slightly in pitch.
- [ ] **Step 4:** Run `npm test` and all `e2e` scripts. Expected: pass. Commit `add help, panels and sound`.

### Task 10: Polish and phone review

- [ ] **Step 1:** Play the level through at 390 x 844 and 375 x 667 and view screenshots at start, mid-level, red tray, lost and won. Fix anything that looks unfinished next to the target: cramped labels, unclear items, flat landings.
- [ ] **Step 2:** Measure the frame rate in the browser here and report it only as a rough check. This container has no phone graphics chip, so 60 fps must be confirmed on the user's phone.
- [ ] **Step 3:** Run every test again, then `npm run build`. Publish `dist` as a private page with the files tool. Open it and check that the level loads, plays and has no blocked files.
- [ ] **Step 4: STOP. Give the user the link.** Ask about art quality, how taps feel, difficulty, and whether 3 hints and 3 undos is right. Their answers feed the second plan.

## Spec coverage

| Spec section | Where |
|---|---|
| How a level plays, losing, help, tapping | Tasks 1, 2, 7, 8, 9 |
| Art, service and cost | Tasks 5, 6 |
| Sound, motion, place for vibration later | Tasks 8, 9 |
| Level maker, solver, difficulty | Tasks 3, 4, 6 |
| Other rooms and levels, rooms screen, saving, teaching glow, offline, hosting | Second plan |
