import 'pixi.js/unsafe-eval';
import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-700.css';
import './style.css';
import { Application, Container } from 'pixi.js';
import { Sounds } from './audio/sounds';
import { CELL, Coverage, ROOM_W } from './level/coverage';
import { chooseHint } from './level/hint';
import { newGame, spendHint, tapItem, undo } from './rules/game';
import type { GameState, Step } from './rules/types';
import { theme } from './theme';
import { Panels } from './ui/panels';
import { loadLevel, type LoadedLevel } from './view/assets';
import { Board } from './view/board';
import { applyView, centreOn, clampView, START, viewArea, zoomAt, type View } from './view/camera';
import { Director } from './view/director';
import { Gestures } from './view/gestures';
import { Hud } from './view/hud';
import { binRect, computeLayout, toRoom, type Layout } from './view/layout';
import { Motion } from './view/motion';

const LEVEL = 'salon-3';
const NEAR_MISS = 12; // points
/** A second tap this soon (ms) and this close (points) is part of a double tap, not a new choice. */
const DOUBLE_TAP = { ms: 280, points: 12 };
const BUTTON_ZOOM = 2;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage');
const titleRow = $('title-row');
const help = $('help');
const undoButton = $<HTMLButtonElement>('undo');
const hintButton = $<HTMLButtonElement>('hint');
const zoomButton = $<HTMLButtonElement>('zoom');
const query = new URLSearchParams(location.search);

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
let data: LoadedLevel | undefined;
let coverage: Coverage;
/** Where everything is when zoomed out, and the same with the room as the player sees it now. */
let layout: Layout;
let seen: Layout;
let view: View = START;
let lastPick = { x: 0, y: 0, time: -Infinity };
let attempt: Attempt | null = null;
const level = () => data!.level;

function arrange(): void {
  const safe = getComputedStyle($('safe'));
  const w = window.innerWidth;
  const h = window.innerHeight;
  layout = computeLayout(w, h, { top: parseFloat(safe.paddingTop) || 0, bottom: parseFloat(safe.paddingBottom) || 0 }, data?.level.width ?? ROOM_W);
  app.renderer.resize(w, h);
  const put = (el: HTMLElement, r: { x: number; y: number; w: number }) =>
    Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px` });
  put(titleRow, layout.hud);
  document.body.style.setProperty('--bins-top', `${binRect(layout, 0).y}px`);
  put(help, { ...layout.buttons, y: layout.buttons.y + 2 });
  view = clampView(layout, view);
  seen = applyView(layout, view);
  if (!attempt) return;
  attempt.board.resize(seen);
  attempt.hud.resize(layout);
  attempt.director.resize(seen);
}

function look(to: View): void {
  view = clampView(layout, to);
  seen = applyView(layout, view);
  zoomButton.classList.toggle('in', view.zoom > 1);
  zoomButton.setAttribute('aria-label', view.zoom > 1 ? 'Zoom out' : 'Zoom in');
  attempt?.board.resize(seen);
  attempt?.director.look(seen);
}

const glide = { t: 0 };
/** Moves to another view smoothly. Fingers on the room take over at once. */
function glideTo(target: View, duration = 0.28, ease = 'power2.out'): void {
  if (!attempt) return;
  const from = view;
  const to = clampView(layout, target);
  attempt.motion.stopFor(glide);
  if (attempt.motion.reduced) return look(to);
  glide.t = 0;
  const mix = (a: number, b: number) => a + (b - a) * glide.t;
  attempt.motion.to(glide, {
    t: 1,
    duration,
    ease,
    onUpdate: () => look({ zoom: mix(from.zoom, to.zoom), x: mix(from.x, to.x), y: mix(from.y, to.y) }),
  });
}

const middle = () => {
  const a = viewArea(layout);
  return { x: a.x + a.w / 2, y: a.y + a.h / 2 };
};
/** The same spot, closer by or further away. */
const zoomed = (zoom: number) => zoomAt(layout, view, middle().x, middle().y, zoom);

const inSight = (id: number, margin: number) => {
  const item = level().items[id];
  const a = viewArea(layout);
  const x = seen.roomX + item.x * seen.scale;
  const y = seen.roomY + item.y * seen.scale;
  return x > a.x + margin && x < a.x + a.w - margin && y > a.y + margin && y < a.y + a.h - margin;
};
/** Slides an item into view if it is out of sight. */
function reveal(id: number): void {
  const { x, y } = level().items[id];
  if (!inSight(id, 30)) glideTo(centreOn(layout, view.zoom, x, y), 0.5, 'power2.inOut');
}

/** Slides once from one end to the middle, to show that the room goes on beyond the screen. */
function showRoom(): void {
  if (settings.still || level().width === undefined) return;
  look({ ...START, x: Infinity });
  glideTo(START, 1.5, 'power2.inOut');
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
  document.body.classList.remove('loading');
  view = START;
  const state = newGame(level());
  const motion = new Motion();
  motion.reduced = settings.still;
  const board = new Board(data!, motion);
  const hud = new Hud(motion);
  const director = new Director(board, hud, motion, state.open, (cue) => sounds.play(cue));
  const scene = new Container();
  scene.addChild(board.container, hud.container, director.layer);
  app.stage.addChild(scene);
  attempt = { state, scene, motion, board, hud, director };
  arrange();
  look(START);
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
  glideTo(zoomed(1));
  void a.director.idle().then(async () => {
    // A beat to take in the full tray, or the tidy room.
    await new Promise((r) => setTimeout(r, a.state.status === 'lost' ? 650 : 350));
    if (attempt !== a) return;
    if (a.state.status === 'lost') return panels.lost(a.state.remaining.size, begin);
    a.hud.tidyAway();
    panels.won(begin);
  });
}

function press(x: number, y: number, time = Infinity): void {
  if (!attempt || panels.isOpen) return;
  if (time - lastPick.time < DOUBLE_TAP.ms && Math.hypot(x - lastPick.x, y - lastPick.y) <= DOUBLE_TAP.points) return;
  const { remaining, status } = attempt.state;
  if (status !== 'playing') return;
  const p = toRoom(seen, x, y);
  const id = coverage.pick(p.x, p.y, NEAR_MISS / seen.scale, remaining);
  if (id === null) return;
  if (!coverage.isReachable(id, remaining)) {
    attempt.board.refuse(id, coverage.coversOf(id, remaining));
    return sounds.play('blocked');
  }
  lastPick = { x, y, time };
  advance(tapItem(attempt.state, id));
}

// Phones differ in which of these they accept as permission to play sound.
for (const kind of ['pointerdown', 'pointerup', 'touchend', 'click']) document.addEventListener(kind, () => sounds.unlock(), true);

new Gestures(stage, {
  // Touches on the bins, tray and bar are not touches on the room behind them.
  accepts: (_, y) => {
    const a = viewArea(layout);
    return Boolean(attempt) && !panels.isOpen && y > a.y && y < a.y + a.h;
  },
  hold: () => attempt?.motion.stopFor(glide),
  tap: press,
  move: (fromX, fromY, toX, toY, factor) => {
    const moved = { ...view, x: view.x + toX - fromX, y: view.y + toY - fromY };
    look(zoomAt(layout, moved, toX, toY, view.zoom * factor));
  },
  flick: (vx, vy) => {
    const speed = Math.hypot(vx, vy);
    if (speed < 0.15 || settings.still) return;
    // The ease starts at four times its average speed, so the room leaves the finger as fast as the finger moved.
    const to = clampView(layout, { ...view, x: view.x + vx * 275, y: view.y + vy * 275 });
    const distance = Math.hypot(to.x - view.x, to.y - view.y);
    if (distance < 1) return; // already at the end of the room
    glideTo(to, Math.min(1.1, (4 * distance) / speed / 1000), 'power3.out');
  },
});
undoButton.addEventListener('click', () => {
  if (!attempt) return;
  const { remaining } = attempt.state;
  advance(undo(attempt.state));
  const back = [...attempt.state.remaining].find((id) => !remaining.has(id));
  if (back !== undefined) reveal(back);
});
hintButton.addEventListener('click', () => {
  if (!attempt) return;
  const hint = chooseHint(attempt.state, coverage);
  if (!hint) return;
  // Asking again while it still glows is free.
  if (attempt.board.glowing !== hint.item) attempt.state = spendHint(attempt.state);
  attempt.board.glow(hint.item);
  refreshHelp();
  reveal(hint.item);
});
zoomButton.addEventListener('click', () => glideTo(zoomed(view.zoom > 1 ? 1 : BUTTON_ZOOM)));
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

// Without the font the game still works, so a slow one does not hold it up for long.
const font = Promise.race([
  document.fonts.load(`700 16px ${theme.font}`).catch(() => {}),
  new Promise((done) => setTimeout(done, 2500)),
]);

async function start(): Promise<void> {
  try {
    data = await loadLevel(LEVEL, Number(query.get('patience')) || undefined);
  } catch {
    panels.failed(start);
    return;
  }
  await font;
  coverage = new Coverage(level().items, data.masks);
  $('level-name').textContent = 'Salon 3';
  begin();
  showRoom();
  if (query.has('debug')) exposeForChecks();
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
      solution: () => level().solution,
      reachable: () => coverage.reachable(now().state.remaining),
      /** The visible point of an item that lies deepest inside it. */
      pointOf: (id: number) => {
        const item = level().items[id];
        const is = (x: number, y: number) => coverage.pick(x, y, 0, now().state.remaining) === id;
        for (const margin of [4, 3, 2, 1, 0])
          for (let dy = -150; dy <= 150; dy += CELL)
            for (let dx = -150; dx <= 150; dx += CELL) {
              // The middle of a cell, so that rounding on the way to the screen cannot change the item.
              const middle = (v: number) => (Math.floor(v / CELL) + 0.5) * CELL;
              const [x, y, m] = [middle(item.x + dx), middle(item.y + dy), margin * CELL];
              if (is(x, y) && is(x - m, y) && is(x + m, y) && is(x, y - m) && is(x, y + m))
                return { x: seen.roomX + x * seen.scale, y: seen.roomY + y * seen.scale };
            }
        throw new Error(`item ${id} cannot be seen`);
      },
      press,
      /** Brings an item into view at once. */
      show: (id: number) => {
        now().motion.stopFor(glide);
        const { x, y } = level().items[id];
        if (!inSight(id, 45)) look(centreOn(layout, view.zoom, x, y));
      },
      inSight: (id: number) => inSight(id, 0),
      /** The part of the room in sight, from left to right, in room units. */
      span: () => [toRoom(seen, 0, 0).x, toRoom(seen, layout.width, 0).x],
      gliding: () => now().motion.moving(glide),
      zoomLevel: () => view.zoom,
      covered: () => [...now().state.remaining].filter((id) => !coverage.isReachable(id, now().state.remaining)),
      idle: () => now().director.idle(),
      binsMoved: () => now().hud.bins.some((b, i) => b.container.visible && Math.abs(b.container.y - binRect(layout, i).y - binRect(layout, i).h) > 0.5),
      shadowsShown: () => now().board.shadowsShown,
      layoutKey: () => now().state.level.items.map((i) => `${i.type}${i.x},${i.y}`).join(' '),
      scaleOf: (id: number) => Math.abs(now().board.sprite(id).getGlobalTransform().d),
      view: () => ({
        ...now().director.snapshot(),
        bins: now().hud.bins.map((b) => b.spec && { label: b.spec.label, got: b.got, total: b.spec.total }),
        trayTone: now().hud.tone,
        glowing: now().board.glowing,
        roomItems: level().items.filter((i) => now().board.isHome(i.id)).length,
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
arrange();
await start();
