import { ROOM_W } from '../level/coverage';
import { PLAY_AREA } from '../level/maker';
import { TRAY_SLOTS } from '../rules/game';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Screen geometry in points. `scale` is points per room unit. */
export interface Layout {
  width: number;
  height: number;
  scale: number;
  roomX: number;
  roomY: number;
  /** Width of the room in room units. */
  roomW: number;
  /** The room's picture is widened by this much, so that short screens need less filling at the sides. */
  widen: number;
  /** Title row, bins and tray. */
  hud: Rect;
  buttons: Rect;
}

const TITLE_H = 36;
const BIN_H = 84;
const TRAY_PAD = 5;
const GAP = 8;
const BUTTONS_H = 56;
const MAX_HUD_W = 520;
/** At least this much of the room's width, in room units, is in sight; the rest is a drag away. */
const SPAN = 900;

const slotSize = (hudW: number) => (hudW - TRAY_PAD * 2 - 4 * (TRAY_SLOTS - 1)) / TRAY_SLOTS;

export function computeLayout(w: number, h: number, inset: { top: number; bottom: number }, roomW = ROOM_W): Layout {
  const hudW = Math.min(w - 20, MAX_HUD_W);
  const hud = { x: (w - hudW) / 2, y: inset.top + 4, w: hudW, h: TITLE_H + BIN_H + GAP + slotSize(hudW) + TRAY_PAD * 2 };
  const buttons = { x: hud.x, y: h - inset.bottom - 4 - BUTTONS_H, w: hudW, h: BUTTONS_H };
  const top = hud.y + hud.h + 2;
  const free = buttons.y - 4 - top;
  const scale = Math.min(w / SPAN, free / PLAY_AREA.h);
  // Rest the play area on the button bar, so spare height shows more wall behind the bins.
  const playTop = top + Math.max(0, free - PLAY_AREA.h * scale);
  return {
    width: w,
    height: h,
    scale,
    widen: Math.min(1.2, Math.max(1, w / (roomW * scale))),
    roomW,
    roomX: (w - roomW * scale) / 2,
    roomY: playTop - PLAY_AREA.y * scale,
    hud,
    buttons,
  };
}

export const toRoom = (l: Layout, x: number, y: number) => ({ x: (x - l.roomX) / l.scale, y: (y - l.roomY) / l.scale });

export function binRect(l: Layout, slot: number): Rect {
  const w = (l.hud.w - GAP * 2) / 3;
  return { x: l.hud.x + slot * (w + GAP), y: l.hud.y + TITLE_H, w, h: BIN_H };
}

export function trayRect(l: Layout): Rect {
  const y = l.hud.y + TITLE_H + BIN_H + GAP;
  return { x: l.hud.x, y, w: l.hud.w, h: l.hud.y + l.hud.h - y };
}

export function slotRect(l: Layout, index: number): Rect {
  const tray = trayRect(l);
  const size = slotSize(l.hud.w);
  return { x: tray.x + TRAY_PAD + index * (size + 4), y: tray.y + TRAY_PAD, w: size, h: size };
}

export const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
