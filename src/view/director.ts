import { Container, Graphics } from 'pixi.js';
import { AMBER_AT, RED_AT, TRAY_SLOTS } from '../rules/game';
import type { BinSpec, GameEvent, OpenBin } from '../rules/types';
import { theme } from '../theme';
import type { Board } from './board';
import type { Hud } from './hud';
import { binRect, centre, slotRect, type Layout } from './layout';
import type { Motion } from './motion';

/** Moments worth hearing now, and feeling once vibration is added. */
export type Cue = 'tap' | 'blocked' | 'binLand' | 'trayLand' | 'binComplete' | 'undo' | 'won' | 'lost';

interface Spot {
  x: number;
  y: number;
  size: number;
  rotation: number;
}

interface Slot {
  /** Which bin in this slot is on screen, counting from 0, and which one the rules are on. */
  shown: number;
  ruled: number;
  /** Bins still to appear; null closes the slot. */
  coming: (BinSpec | null)[];
  waiting: { bin: number; then: () => void }[];
}

const LIFT = 0.08;
const FLY = 0.32;
const SQUASH = 0.12;
const FADE = 0.06;

/**
 * Plays rule events as movement. The rules are always ahead of the picture:
 * taps are never held up, and every flight aims at a place looked up on each frame.
 */
export class Director {
  /** Flying and tray items, in screen points, above everything else. */
  readonly layer = new Container();
  private readonly trayIds: number[] = [];
  private readonly landed = new Set<number>();
  private readonly flights = new Map<number, { tween: gsap.core.Tween }>();
  private readonly slots: Slot[];
  private layout!: Layout;
  private pending = 0;
  private resting: (() => void)[] = [];

  constructor(
    private readonly board: Board,
    private readonly hud: Hud,
    private readonly motion: Motion,
    open: readonly (OpenBin | null)[],
    private readonly onCue: (cue: Cue) => void,
  ) {
    this.slots = open.map(() => ({ shown: 0, ruled: 0, coming: [], waiting: [] }));
    open.forEach((bin, i) => hud.bins[i].show(bin));
  }

  play(events: GameEvent[]): void {
    for (const e of events) {
      switch (e.kind) {
        case 'toBin':
          this.onCue('tap');
          this.toBin(e.item, e.slot);
          break;
        case 'toTray':
          this.onCue('tap');
          this.toTray(e.item);
          break;
        case 'binComplete':
          this.slots[e.slot].ruled++;
          this.slots[e.slot].coming.push(null);
          break;
        case 'binOpen':
          this.slots[e.slot].coming[this.slots[e.slot].coming.length - 1] = e.bin;
          break;
        case 'trayToBin':
          this.begin();
          this.whenOpen(e.slot, this.slots[e.slot].ruled, () => {
            this.leaveTray(e.item);
            this.toBin(e.item, e.slot, this.slots[e.slot].shown);
            this.end();
          });
          break;
        case 'undo':
          this.onCue('undo');
          this.leaveTray(e.item);
          this.fly(e.item, () => this.board.home(e.item), () => this.board.putBack(e.item));
          break;
        case 'won':
          void this.idle().then(() => this.onCue('won'));
          break;
        case 'lost':
          void this.idle().then(() => {
            this.onCue('lost');
            this.hud.wobble(this.layer);
          });
          break;
      }
    }
  }

  resize(l: Layout): void {
    this.layout = l;
    this.landed.forEach((id) => this.settle(id));
  }

  /** The room was moved or zoomed; bins and tray are where they were. */
  look(l: Layout): void {
    this.layout = l;
  }

  /** Resolves when nothing is moving between places. */
  idle(): Promise<void> {
    return this.pending ? new Promise((done) => this.resting.push(done)) : Promise.resolve();
  }

  /** What the player currently sees, for checks. */
  snapshot() {
    return {
      tray: [...this.trayIds],
      traySpots: [...this.landed].map((id) => {
        const s = this.board.sprite(id);
        const to = centre(slotRect(this.layout, this.trayIds.indexOf(id)));
        return { x: s.x, y: s.y, slotX: to.x, slotY: to.y };
      }),
    };
  }

  private begin(): void {
    this.pending++;
  }

  private end(): void {
    if (--this.pending) return;
    const done = this.resting;
    this.resting = [];
    done.forEach((d) => d());
  }

  private whenOpen(slot: number, bin: number, then: () => void): void {
    const s = this.slots[slot];
    if (s.shown >= bin) then();
    else s.waiting.push({ bin, then });
  }

  private toBin(id: number, slot: number, bin = this.slots[slot].ruled): void {
    const target = (): Spot => {
      const r = binRect(this.layout, slot);
      return { x: r.x + r.w / 2, y: r.y + 16, size: 26 / this.board.longest(id), rotation: 0 };
    };
    this.begin();
    this.fly(id, target, () =>
      this.whenOpen(slot, bin, () => {
        this.board.sprite(id).removeFromParent();
        this.onCue('binLand');
        const view = this.hud.bins[slot];
        view.land();
        if (view.got === view.spec?.total) this.nextBin(slot);
        this.end();
      }),
    );
  }

  private nextBin(slot: number): void {
    const s = this.slots[slot];
    this.begin();
    this.onCue('binComplete');
    this.sparkle(slot);
    this.hud.bins[slot].swap(s.coming.shift() ?? null, () => {
      s.shown++;
      const ready = s.waiting.filter((w) => w.bin <= s.shown);
      s.waiting = s.waiting.filter((w) => w.bin > s.shown);
      ready.forEach((w) => w.then());
      this.end();
    });
  }

  private traySpot(id: number): Spot {
    // For a moment an item may arrive before others have left, so hold it at the last slot.
    const r = slotRect(this.layout, Math.min(TRAY_SLOTS - 1, Math.max(0, this.trayIds.indexOf(id))));
    return { ...centre(r), size: (r.w * 0.84) / this.board.longest(id), rotation: 0 };
  }

  private toTray(id: number): void {
    this.trayIds.push(id);
    this.tone();
    this.fly(id, () => this.traySpot(id), () => {
      this.landed.add(id);
      this.settle(id);
      this.onCue('trayLand');
      if (this.motion.reduced) return;
      const s = this.board.sprite(id);
      const { x, y } = s.scale;
      s.scale.set(x * 1.16, y * 0.82);
      this.motion.to(s.scale, { x, y, duration: SQUASH, ease: 'back.out(3)' });
    });
  }

  private leaveTray(id: number): void {
    const at = this.trayIds.indexOf(id);
    if (at < 0) return;
    this.trayIds.splice(at, 1);
    this.landed.delete(id);
    this.motion.stopFor(this.board.sprite(id));
    this.motion.stopFor(this.board.sprite(id).scale);
    this.tone();
    // The rest shuffle along.
    for (const other of this.landed) {
      const to = this.traySpot(other);
      const s = this.board.sprite(other);
      this.motion.stopFor(s);
      if (this.motion.reduced) s.position.set(to.x, to.y);
      else this.motion.to(s, { x: to.x, y: to.y, duration: 0.18, ease: 'power2.out' });
    }
  }

  private tone(): void {
    const n = this.trayIds.length;
    this.hud.setTone(n >= RED_AT ? 'red' : n >= AMBER_AT ? 'amber' : 'calm');
  }

  private settle(id: number): void {
    const s = this.board.sprite(id);
    this.motion.stopFor(s);
    this.motion.stopFor(s.scale);
    this.pose(id, this.traySpot(id));
  }

  private pose(id: number, p: Spot): void {
    const s = this.board.sprite(id);
    const size = this.board.unit(id) * p.size;
    s.position.set(p.x, p.y);
    s.rotation = p.rotation;
    s.scale.set(this.board.flipped(id) ? -size : size, size);
  }

  /** Moves an item from wherever it is now. A new flight replaces one still under way. */
  private fly(id: number, target: () => Spot, done: () => void): void {
    const sprite = this.board.sprite(id);
    const earlier = this.flights.get(id);
    if (earlier) {
      this.motion.stop(earlier.tween);
      this.flights.delete(id);
      this.end();
    }
    this.motion.stopFor(sprite);
    const from: Spot = this.board.isHome(id)
      ? this.board.home(id)
      : { x: sprite.x, y: sprite.y, size: Math.abs(sprite.scale.y) / this.board.unit(id), rotation: sprite.rotation };
    this.layer.addChild(sprite);
    this.pose(id, from);
    this.begin();
    const flight = { tween: undefined as unknown as gsap.core.Tween };
    const finish = () => {
      this.flights.delete(id);
      this.pose(id, target());
      sprite.alpha = 1;
      done();
      this.end();
    };
    const clock = { t: 0 };
    if (this.motion.reduced) {
      flight.tween = this.motion.to(clock, {
        t: 1,
        duration: FADE * 2,
        ease: 'none',
        onUpdate: () => {
          this.pose(id, clock.t < 0.5 ? from : target());
          sprite.alpha = Math.abs(1 - clock.t * 2);
        },
        onComplete: finish,
      });
    } else {
      const total = LIFT + FLY;
      const arc = 34 + Math.random() * 22;
      flight.tween = this.motion.to(clock, {
        t: 1,
        duration: total,
        ease: 'none',
        onUpdate: () => {
          const lift = Math.min(1, (clock.t * total) / LIFT);
          const raw = Math.max(0, (clock.t * total - LIFT) / FLY);
          const go = raw < 0.5 ? 2 * raw * raw : 1 - (2 - 2 * raw) ** 2 / 2;
          const to = target();
          const mix = (a: number, b: number) => a + (b - a) * go;
          this.pose(id, {
            x: mix(from.x, to.x),
            y: mix(from.y - lift * 9, to.y) - Math.sin(Math.PI * go) * arc,
            size: mix(from.size * (1 + 0.16 * lift), to.size),
            rotation: mix(from.rotation, to.rotation),
          });
        },
        onComplete: finish,
      });
    }
    this.flights.set(id, flight);
  }

  private sparkle(slot: number): void {
    if (this.motion.reduced) return;
    const r = binRect(this.layout, slot);
    for (let i = 0; i < 12; i++) {
      const colour = [theme.amber, theme.coral, 0xffffff][i % 3];
      const star = new Graphics().star(0, 0, 5, 7, 3.2).fill(colour).stroke({ color: theme.ink, width: 1.2 });
      star.position.set(r.x + r.w / 2, r.y + 24);
      this.layer.addChild(star);
      const angle = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
      const reach = 44 + Math.random() * 30;
      this.motion.to(star, {
        x: star.x + Math.cos(angle) * reach,
        y: star.y + Math.sin(angle) * reach * 0.8,
        rotation: 2.5,
        alpha: 0,
        duration: 0.6,
        ease: 'power2.out',
        onComplete: () => star.destroy(),
      });
    }
  }
}
