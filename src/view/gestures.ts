/** Further than this, in points, and a touch is a drag instead of a tap. */
const SLOP = 10;
/** In ms: a finger that rested this long before letting go does not flick, and the stretch of the drag that gives the speed. */
const FLICK = { rest: 100, stretch: 120 };

interface Touch {
  startX: number;
  startY: number;
  x: number;
  y: number;
  dragging: boolean;
}

export interface Handlers {
  /** Whether a touch starting here belongs to the room. */
  accepts(x: number, y: number): boolean;
  /** A finger came down on the room. */
  hold(): void;
  tap(x: number, y: number, time: number): void;
  /** The picture follows the fingers from one spot to another, growing by `factor`. */
  move(fromX: number, fromY: number, toX: number, toY: number, factor: number): void;
  /** One finger let go while dragging, at this speed in points per ms. */
  flick(vx: number, vy: number): void;
}

/** Tells taps, drags and pinches apart. Two thumbs tapping at once are two taps, not a pinch. */
export class Gestures {
  private readonly touches = new Map<number, Touch>();
  /** Where a single dragging finger was lately. */
  private trail: { x: number; y: number; time: number }[] = [];

  constructor(target: HTMLElement, private readonly on: Handlers) {
    target.addEventListener('pointerdown', (e) => {
      if (!on.accepts(e.clientX, e.clientY)) return;
      on.hold();
      this.trail = [];
      this.touches.set(e.pointerId, { startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, dragging: false });
    });
    // On the window, so that a finger sliding over a button is not lost.
    window.addEventListener('pointermove', (e) => this.moved(e));
    window.addEventListener('pointerup', (e) => {
      const t = this.touches.get(e.pointerId);
      this.touches.delete(e.pointerId);
      if (!t) return;
      if (!t.dragging) return on.tap(t.startX, t.startY, e.timeStamp);
      const last = this.trail.at(-1);
      const first = last && this.trail.find((p) => last.time - p.time < FLICK.stretch)!;
      this.trail = [];
      if (!last || !first || this.touches.size || e.timeStamp - last.time > FLICK.rest) return;
      const ms = last.time - first.time;
      if (ms > 0) on.flick((last.x - first.x) / ms, (last.y - first.y) / ms);
    });
    window.addEventListener('pointercancel', (e) => this.touches.delete(e.pointerId));
    target.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (on.accepts(e.clientX, e.clientY)) on.move(e.clientX, e.clientY, e.clientX, e.clientY, Math.exp(-e.deltaY / 300));
      },
      { passive: false },
    );
    // Safari would otherwise zoom the whole page.
    for (const kind of ['gesturestart', 'gesturechange']) document.addEventListener(kind, (e) => e.preventDefault(), { passive: false });
  }

  private moved(e: PointerEvent): void {
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    if (!t.dragging && Math.hypot(e.clientX - t.startX, e.clientY - t.startY) <= SLOP) return;
    // Once one finger drags, the others belong to the same gesture.
    const before = this.grip();
    this.touches.forEach((other) => (other.dragging = true));
    t.x = e.clientX;
    t.y = e.clientY;
    const after = this.grip();
    if (this.touches.size === 1) this.trail.push({ x: t.x, y: t.y, time: e.timeStamp });
    this.on.move(before.x, before.y, after.x, after.y, before.spread && after.spread ? after.spread / before.spread : 1);
  }

  /** Middle of the first two fingers and the distance between them. */
  private grip(): { x: number; y: number; spread: number } {
    const [a, b] = [...this.touches.values()];
    if (!b) return { x: a.x, y: a.y, spread: 0 };
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  }
}
