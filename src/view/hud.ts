import { Container, Graphics, Text } from 'pixi.js';
import { TRAY_SLOTS } from '../rules/game';
import type { BinSpec } from '../rules/types';
import { theme } from '../theme';
import { binRect, slotRect, trayRect, type Layout } from './layout';
import type { Motion } from './motion';

export type Tone = 'calm' | 'amber' | 'red';

/** One labelled box. Its origin is the middle of its base, so squashes look grounded. */
export class BinView {
  readonly container = new Container();
  private readonly art = new Graphics();
  private readonly pill = new Graphics();
  private readonly label = new Text({
    text: '',
    anchor: 0.5,
    style: { fontFamily: theme.font, fontWeight: '700', fontSize: 16, lineHeight: 16, fill: theme.ink, align: 'center', wordWrap: true },
  });
  private readonly count = new Text({
    text: '',
    anchor: 0.5,
    style: { fontFamily: theme.font, fontWeight: '700', fontSize: 15, fill: theme.ink },
  });
  private w = 0;
  private h = 0;
  private baseY = 0;
  spec: BinSpec | null = null;
  got = 0;

  constructor(private readonly motion: Motion) {
    this.container.addChild(this.art, this.label, this.pill, this.count);
  }

  place(x: number, y: number, w: number, h: number): void {
    this.baseY = y + h;
    this.container.position.set(x + w / 2, this.baseY);
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    const rim = 20;
    const line = { color: theme.ink, width: 2.5, alignment: 0.5 };
    this.art
      .clear()
      // The open inside, darker towards the front.
      .poly([-w / 2 + 9, -h + 2, w / 2 - 9, -h + 2, w / 2 - 2, -h + rim, -w / 2 + 2, -h + rim]).fill(theme.inside).stroke(line)
      .poly([-w / 2 + 7, -h + 11, w / 2 - 7, -h + 11, w / 2 - 4, -h + rim, -w / 2 + 4, -h + rim]).fill({ color: theme.ink, alpha: 0.3 })
      // The front, shaded on the right and along the base.
      .roundRect(-w / 2 + 5, -h + rim, w - 10, h - rim - 9, 7).fill(theme.cream)
      .rect(w / 2 - 15, -h + rim, 9, h - rim - 15).fill(theme.shade)
      .roundRect(-w / 2 + 6, -18, w - 12, 8, 6).fill(theme.shade)
      .roundRect(-w / 2 + 5, -h + rim, w - 10, h - rim - 9, 7).stroke(line)
      // The wooden rim, with a gleam.
      .roundRect(-w / 2 + 1, -h + rim - 3, w - 2, 11, 5.5).fill(theme.wood).stroke(line)
      .roundRect(-w / 2 + 8, -h + rim - 0.5, w * 0.42, 2.5, 1.25).fill({ color: 0xffffff, alpha: 0.65 });
    this.label.position.set(0, -h / 2 + 5);
    this.label.style.wordWrapWidth = w - 16;
    this.write();
  }

  show(spec: BinSpec | null): void {
    this.spec = spec;
    this.got = 0;
    this.container.visible = spec !== null;
    this.write();
  }

  private write(): void {
    if (!this.spec || !this.w) return;
    this.label.text = this.spec.label;
    this.label.scale.set(Math.min(1, (this.w - 14) / this.label.width || 1));
    this.count.text = `${this.got}/${this.spec.total}`;
    const w = 52;
    this.pill.clear().roundRect(-w / 2, -21, w, 21, 10.5).fill(this.got === this.spec.total ? theme.amber : 0xffffff).stroke({ color: theme.ink, width: 2 });
    this.count.position.set(0, -10.5);
  }

  /** An item dropped in. */
  land(): void {
    this.got++;
    this.write();
    if (this.motion.reduced) return;
    this.motion.stopFor(this.container.scale);
    this.container.scale.set(1.07, 0.9);
    this.motion.to(this.container.scale, { x: 1, y: 1, duration: 0.32, ease: 'elastic.out(1.1, 0.5)' });
  }

  /** Leaves, then comes back as the next bin. `opened` runs once the new bin can take items. */
  swap(next: BinSpec | null, opened: () => void): void {
    const { container: c, motion } = this;
    motion.stopFor(c.scale);
    c.scale.set(1);
    const leave = motion.reduced ? { alpha: 0, duration: 0.12 } : { alpha: 0, y: this.baseY - 46, duration: 0.17, delay: 0.12, ease: 'power2.in' };
    motion.to(c, {
      ...leave,
      onComplete: () => {
        this.show(next);
        // Looked up now: the screen may have changed meanwhile.
        c.y = this.baseY;
        if (!next) return opened();
        if (!motion.reduced) {
          c.scale.set(0.7);
          motion.to(c.scale, { x: 1, y: 1, duration: 0.18, ease: 'back.out(2.2)' });
        }
        motion.to(c, { alpha: 1, duration: 0.12, onComplete: opened });
      },
    });
  }
}

export class Hud {
  readonly container = new Container();
  readonly bins: BinView[];
  private readonly band = new Graphics();
  private readonly dock = new Graphics();
  private readonly tray = new Graphics();
  readonly trayBox = new Container();
  private layout!: Layout;
  tone: Tone = 'calm';

  constructor(private readonly motion: Motion) {
    this.bins = [0, 1, 2].map(() => new BinView(motion));
    this.trayBox.addChild(this.tray);
    this.container.addChild(this.band, this.dock, this.trayBox, ...this.bins.map((b) => b.container));
  }

  resize(l: Layout): void {
    this.layout = l;
    const line = { color: theme.ink, width: 2.5 };
    const edge = Math.max(binRect(l, 0).y + 34, l.roomY);
    this.band.clear()
      .rect(0, 0, l.width, edge).fill(theme.band)
      .rect(0, edge - 9, l.width, 9).fill(theme.trim)
      .rect(0, edge - 9, l.width, 2.5).fill({ color: 0xffffff, alpha: 0.35 })
      .moveTo(0, edge).lineTo(l.width, edge).stroke(line);
    const top = l.buttons.y - 7;
    this.dock.clear()
      .rect(0, top, l.width, l.height - top).fill(theme.band)
      .rect(0, top, l.width, 9).fill(theme.trim)
      .rect(0, top + 1, l.width, 2.5).fill({ color: 0xffffff, alpha: 0.35 })
      .moveTo(0, top).lineTo(l.width, top).stroke(line);
    this.bins.forEach((b, i) => {
      const r = binRect(l, i);
      b.place(r.x, r.y, r.w, r.h);
    });
    this.drawTray();
  }

  setTone(tone: Tone): void {
    if (tone === this.tone) return;
    this.tone = tone;
    this.drawTray();
  }

  private drawTray(): void {
    const l = this.layout;
    const r = trayRect(l);
    const colour = { calm: theme.calm, amber: theme.amber, red: theme.red }[this.tone];
    this.tray.clear().roundRect(r.x, r.y, r.w, r.h, 14).fill(colour).stroke({ color: theme.ink, width: 2.5 })
      .roundRect(r.x + 10, r.y + 2.5, r.w - 20, 2, 1).fill({ color: 0xffffff, alpha: 0.5 });
    for (let i = 0; i < TRAY_SLOTS; i++) {
      const s = slotRect(l, i);
      // Each slot is a shallow dip: shaded at the top, where the edge blocks the light.
      this.tray
        .roundRect(s.x, s.y, s.w, s.h, 9).fill(theme.shade)
        .roundRect(s.x + 1, s.y + 5, s.w - 2, s.h - 6, 8).fill(theme.cream)
        .roundRect(s.x, s.y, s.w, s.h, 9).stroke({ color: theme.ink, width: 1.75 });
    }
  }

  /** Clears the way for the finished room. */
  tidyAway(): void {
    this.motion.to(this.trayBox, { alpha: 0, duration: 0.25 });
  }

  wobble(also: Container): void {
    if (this.motion.reduced) return;
    for (const c of [this.trayBox, also])
      this.motion.to(c, { x: 7, duration: 0.05, yoyo: true, repeat: 7, ease: 'sine.inOut', onComplete: () => void (c.x = 0) });
  }
}
