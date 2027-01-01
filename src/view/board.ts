import { Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { ROOM_H, ROOM_W } from '../level/coverage';
import { theme } from '../theme';
import type { LoadedLevel } from './assets';
import type { Layout } from './layout';
import type { Motion } from './motion';

const rad = Math.PI / 180;

/** The room and the items still lying in it. */
export class Board {
  readonly container = new Container();
  private readonly room = new Container();
  private readonly backdrop: Sprite;
  private readonly pile = new Container();
  private readonly halo = new Graphics();
  private readonly sides: Sprite[];
  private readonly sprites: Sprite[];
  private readonly shadows: Sprite[];
  private layout!: Layout;
  glowing: number | null = null;

  constructor(private readonly data: LoadedLevel, private readonly motion: Motion) {
    const { level, room, textures, sizes } = data;
    this.backdrop = new Sprite({ texture: room, width: ROOM_W, height: ROOM_H });
    // On wide screens the room's outermost columns are stretched to fill the sides.
    const edge = (x: number) =>
      new Sprite(new Texture({ source: room.source, frame: new Rectangle(x, 0, 2, room.height) }));
    this.sides = [edge(0), edge(room.width - 2)];
    // A bright ring with a soft edge; the item inside keeps its own colours.
    for (let r = 1; r <= 5; r++) this.halo.circle(0, 0, 150).stroke({ color: 0xfff3b0, alpha: 0.2, width: 16 + r * 10 });
    this.halo.circle(0, 0, 150).stroke({ color: theme.ink, width: 20 }).circle(0, 0, 150).stroke({ color: theme.amber, width: 11 });
    this.halo.visible = false;

    this.sprites = level.items.map((item) => {
      const key = `${item.type}-${item.look}`;
      const sprite = new Sprite({ texture: textures.get(key)!, anchor: 0.5 });
      sprite.zIndex = item.id;
      // The picture is a little denser than one pixel per unit; `unit` undoes that.
      const unit = sizes[key].w / sprite.texture.width;
      sprite.scale.set(item.flip ? -unit : unit, unit);
      sprite.position.set(item.x, item.y);
      sprite.rotation = item.rotation * rad;
      return sprite;
    });
    // Each item's own outline, darkened and nudged down, shown only while it lies in the room.
    this.shadows = this.sprites.map((s) => {
      const shadow = new Sprite({ texture: s.texture, anchor: 0.5, tint: 0x000000, alpha: 0.24 });
      shadow.zIndex = s.zIndex - 0.5;
      shadow.scale.copyFrom(s.scale);
      shadow.position.set(s.x + 5, s.y + 11);
      shadow.rotation = s.rotation;
      s.on('removed', () => void (shadow.visible = false));
      return shadow;
    });
    this.pile.sortableChildren = true;
    this.pile.addChild(...this.shadows, ...this.sprites);
    this.room.addChild(this.backdrop, this.pile, this.halo);
    this.container.addChild(...this.sides, this.room);
  }

  resize(l: Layout): void {
    this.layout = l;
    this.room.position.set(l.roomX, l.roomY);
    this.room.scale.set(l.scale);
    this.backdrop.width = ROOM_W * l.widen;
    this.backdrop.x = (ROOM_W * (1 - l.widen)) / 2;
    const left = l.roomX + this.backdrop.x * l.scale;
    const right = left + ROOM_W * l.widen * l.scale;
    this.sides.forEach((s, i) => {
      s.position.set(i ? right - 1 : 0, l.roomY);
      s.width = Math.max(0, i ? l.width - right + 1 : left + 1);
      s.height = ROOM_H * l.scale;
    });
  }

  get shadowsShown(): number {
    return this.shadows.filter((s) => s.visible).length;
  }

  sprite(id: number): Sprite {
    return this.sprites[id];
  }

  /** Where an item lies in the room, in screen points. `size` is points per room unit. */
  home(id: number) {
    const item = this.data.level.items[id];
    const l = this.layout;
    return { x: l.roomX + item.x * l.scale, y: l.roomY + item.y * l.scale, size: l.scale, rotation: item.rotation * rad };
  }

  unit(id: number): number {
    const item = this.data.level.items[id];
    const key = `${item.type}-${item.look}`;
    return this.data.sizes[key].w / this.data.textures.get(key)!.width;
  }

  longest(id: number): number {
    const item = this.data.level.items[id];
    const { w, h } = this.data.sizes[`${item.type}-${item.look}`];
    return Math.max(w, h);
  }

  flipped(id: number): boolean {
    return this.data.level.items[id].flip;
  }

  putBack(id: number): void {
    const item = this.data.level.items[id];
    const s = this.sprites[id];
    const unit = this.unit(id);
    this.pile.addChild(s);
    this.shadows[id].visible = true;
    s.alpha = 1;
    s.position.set(item.x, item.y);
    s.rotation = item.rotation * rad;
    s.scale.set(item.flip ? -unit : unit, unit);
  }

  isHome(id: number): boolean {
    return this.sprites[id].parent === this.pile;
  }

  glow(id: number): void {
    this.clearGlow();
    this.glowing = id;
    const item = this.data.level.items[id];
    this.halo.position.set(item.x, item.y);
    this.halo.visible = true;
    this.halo.alpha = 1;
    this.motion.stopFor(this.halo.scale);
    // Just wide enough to go round the item.
    const fit = (this.longest(id) / 2 + 18) / 150;
    this.halo.scale.set(fit);
    if (this.motion.reduced) return;
    this.halo.scale.set(fit * 0.94);
    this.motion.to(this.halo.scale, { x: fit * 1.1, y: fit * 1.1, duration: 0.5, yoyo: true, repeat: -1, ease: 'sine.inOut' });
    const s = this.sprites[id];
    this.motion.to(s, { rotation: item.rotation * rad + 0.09, duration: 0.14, yoyo: true, repeat: 7, ease: 'sine.inOut' });
  }

  /** Shows that an item is stuck: it shakes, and what lies on it stirs. */
  refuse(id: number, covers: readonly number[]): void {
    for (const other of [id, ...covers]) {
      const s = this.sprites[other];
      const item = this.data.level.items[other];
      const turn = item.rotation * rad;
      this.motion.stopFor(s);
      s.x = item.x;
      s.rotation = turn;
      if (this.motion.reduced) {
        if (other === id) continue;
        s.tint = 0xffc98a;
        this.motion.to({}, { duration: 0.35, onComplete: () => void (s.tint = 0xffffff) });
      } else if (other === id) {
        this.motion.to(s, { x: item.x + 7, duration: 0.045, yoyo: true, repeat: 5, ease: 'sine.inOut' });
      } else {
        this.motion.to(s, { rotation: turn + 0.1, duration: 0.07, yoyo: true, repeat: 3, ease: 'sine.inOut' });
      }
    }
  }

  clearGlow(): void {
    if (this.glowing === null) return;
    this.motion.stopFor(this.halo.scale);
    this.motion.stopFor(this.sprites[this.glowing]);
    if (this.isHome(this.glowing)) this.sprites[this.glowing].rotation = this.home(this.glowing).rotation;
    this.halo.visible = false;
    this.glowing = null;
  }
}
