import 'pixi.js/unsafe-eval';
import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-700.css';
import './style.css';
import { Application, Container } from 'pixi.js';
import { Sounds } from './audio/sounds';
import { CELL, Coverage } from './level/coverage';
import { chooseHint } from './level/hint';
import { newGame, spendHint, tapItem, undo } from './rules/game';
import type { GameState, Step } from './rules/types';
import { theme } from './theme';
import { Panels } from './ui/panels';
import { loadLevel, type LoadedLevel } from './view/assets';
import { Board } from './view/board';
import { Director } from './view/director';
import { Hud } from './view/hud';
import { binRect, computeLayout, toRoom, type Layout } from './view/layout';
import { Motion } from './view/motion';

const LEVEL = 'salon-3';
const NEAR_MISS = 12; // points

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage');
const titleRow = $('title-row');
const help = $('help');
const undoButton = $<HTMLButtonElement>('undo');
const hintButton = $<HTMLButtonElement>('hint');

const app = new Application();
const sounds = new Sounds();
const panels = new Panels($('panels'), [stage, titleRow, help]);
const settings = { sound: true, still: matchMedia('(prefers-reduced-motion: reduce)').matches };

/** One attempt at a level, from first tap to win or loss. */
interface Attempt {
  state: GameState;
  scene: Container;
  motion: Motion;
  board: Board;
  hud: Hud;
  director: Director;
}
let data: LoadedLevel;
let coverage: Coverage;
let layout: Layout;
let attempt: Attempt | null = null;

function arrange(): void {
  const safe = getComputedStyle($('safe'));
  const w = window.innerWidth;
  const h = window.innerHeight;
  layout = computeLayout(w, h, { top: parseFloat(safe.paddingTop) || 0, bottom: parseFloat(safe.paddingBottom) || 0 });
  app.renderer.resize(w, h);
  const put = (el: HTMLElement, r: { x: number; y: number; w: number }) =>
    Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px` });
  put(titleRow, layout.hud);
  document.body.style.setProperty('--bins-top', `${binRect(layout, 0).y}px`);
  put(help, { ...layout.buttons, y: layout.buttons.y + 2 });
  if (!attempt) return;
  attempt.board.resize(layout);
  attempt.hud.resize(layout);
  attempt.director.resize(layout);
}

function refreshHelp(): void {
  const s = attempt?.state;
  const set = (button: HTMLButtonElement, name: string, left: number, usable: boolean) => {
    button.disabled = !usable || left === 0;
    button.setAttribute('aria-label', `${name}, ${left} left`);
    button.querySelector('b')!.textContent = String(left);
  };
  const playing = s?.status === 'playing';
  document.body.classList.toggle('won', s?.status === 'won');
  set(undoButton, 'Undo', s?.undosLeft ?? 0, playing && s!.tray.length > 0);
  set(hintButton, 'Hint', s?.hintsLeft ?? 0, playing);
}

function begin(): void {
  if (attempt) {
    attempt.motion.stopAll();
    attempt.scene.destroy({ children: true });
  }
  const state = newGame(data.level);
  const motion = new Motion();
  motion.reduced = settings.still;
  const board = new Board(data, motion);
  const hud = new Hud(motion);
  const director = new Director(board, hud, motion, state.open, (cue) => sounds.play(cue));
  const scene = new Container();
  scene.addChild(board.container, hud.container, director.layer);
  app.stage.addChild(scene);
  attempt = { state, scene, motion, board, hud, director };
  arrange();
  refreshHelp();
}

function advance(step: Step): void {
  const a = attempt!;
  if (!step.events.length) return;
  a.board.clearGlow();
  a.state = step.state;
  a.director.play(step.events);
  refreshHelp();
  if (a.state.status === 'playing') return;
  void a.director.idle().then(async () => {
    // A beat to take in the full tray, or the tidy room.
    await new Promise((r) => setTimeout(r, a.state.status === 'lost' ? 650 : 350));
    if (attempt !== a) return;
    if (a.state.status === 'lost') return panels.lost(a.state.remaining.size, begin);
    a.hud.tidyAway();
    panels.won(begin);
  });
}

function press(x: number, y: number): void {
  if (!attempt || panels.isOpen) return;
  const p = toRoom(layout, x, y);
  const id = coverage.pick(p.x, p.y, NEAR_MISS / layout.scale, attempt.state.remaining);
  if (id !== null) advance(tapItem(attempt.state, id));
}

stage.addEventListener('pointerdown', (e) => {
  sounds.unlock();
  // Taps on the bins, tray and bar are not taps on the room behind them.
  if (e.clientY > layout.hud.y + layout.hud.h && e.clientY < layout.buttons.y - 7) press(e.clientX, e.clientY);
});
undoButton.addEventListener('click', () => {
  sounds.unlock();
  if (attempt) advance(undo(attempt.state));
});
hintButton.addEventListener('click', () => {
  if (!attempt) return;
  const hint = chooseHint(attempt.state, coverage);
  if (!hint) return;
  attempt.state = spendHint(attempt.state);
  attempt.board.glow(hint.item);
  refreshHelp();
});
$('settings').addEventListener('click', () =>
  panels.settings(settings, {
    sound: (on) => sounds.setOn((settings.sound = on)),
    still: (on) => {
      settings.still = on;
      document.body.classList.toggle('still', on);
      if (attempt) attempt.motion.reduced = on;
    },
    restart: begin,
  }),
);
window.addEventListener('resize', () => layout && arrange());

async function start(): Promise<void> {
  try {
    data = await loadLevel(LEVEL);
  } catch {
    panels.failed(start);
    return;
  }
  coverage = new Coverage(data.level.items, data.masks);
  $('level-name').textContent = 'Salon 3';
  begin();
  if (new URLSearchParams(location.search).has('debug')) exposeForChecks();
}

/** A handle for the browser checks, present only with ?debug in the address. */
function exposeForChecks(): void {
  const now = () => attempt!;
  Object.assign(window, {
    __tidy: {
      ready: true,
      state: () => {
        const { remaining, level, open, tray, status, hintsLeft, undosLeft } = now().state;
        return { remaining: [...remaining], types: level.items.map((i) => i.type), open, tray, status, hintsLeft, undosLeft };
      },
      solution: () => data.level.solution,
      reachable: () => coverage.reachable(now().state.remaining),
      /** The visible point of an item that lies deepest inside it. */
      pointOf: (id: number) => {
        const item = data.level.items[id];
        const is = (x: number, y: number) => coverage.pick(x, y, 0, now().state.remaining) === id;
        for (const margin of [4, 3, 2, 1, 0])
          for (let dy = -150; dy <= 150; dy += CELL)
            for (let dx = -150; dx <= 150; dx += CELL) {
              const [x, y, m] = [item.x + dx, item.y + dy, margin * CELL];
              if (is(x, y) && is(x - m, y) && is(x + m, y) && is(x, y - m) && is(x, y + m))
                return { x: layout.roomX + x * layout.scale, y: layout.roomY + y * layout.scale };
            }
        throw new Error(`item ${id} cannot be seen`);
      },
      press,
      idle: () => now().director.idle(),
      shadowsShown: () => now().board.shadowsShown,
      layoutKey: () => now().state.level.items.map((i) => `${i.type}${i.x},${i.y}`).join(' '),
      scaleOf: (id: number) => Math.abs(now().board.sprite(id).getGlobalTransform().d),
      view: () => ({
        ...now().director.snapshot(),
        bins: now().hud.bins.map((b) => b.spec && { label: b.spec.label, got: b.got, total: b.spec.total }),
        trayTone: now().hud.tone,
        glowing: now().board.glowing,
        roomItems: data.level.items.filter((i) => now().board.isHome(i.id)).length,
      }),
    },
  });
}

await app.init({
  width: window.innerWidth,
  height: window.innerHeight,
  background: theme.band,
  antialias: true,
  autoDensity: true,
  resolution: Math.min(window.devicePixelRatio || 1, 3),
  preference: 'webgl',
});
stage.append(app.canvas);
await document.fonts.load(`700 16px ${theme.font}`).catch(() => {});
arrange();
await start();
