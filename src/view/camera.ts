import type { Layout, Rect } from './layout';

/** How the player looks at the room. Without any change, its middle is in sight. A point p of the plain layout is drawn at `zoom * p + (x, y)`. */
export interface View {
  zoom: number;
  x: number;
  y: number;
}

export const START: View = { zoom: 1, x: 0, y: 0 };
export const MAX_ZOOM = 3;

const limit = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** The window onto the room: between the tray and the bar with the buttons. */
export function viewArea(l: Layout): Rect {
  const y = l.hud.y + l.hud.h;
  return { x: 0, y, w: l.width, h: l.buttons.y - 7 - y };
}

/** Keeps the zoom in range and the window filled, and lets a room that is wider than the screen slide from end to end. */
export function clampView(l: Layout, v: View): View {
  const a = viewArea(l);
  const zoom = limit(v.zoom, 1, MAX_ZOOM);
  const left = Math.min(a.x, l.roomX);
  const right = Math.max(a.x + a.w, l.roomX + l.roomW * l.scale);
  const room = 1 - zoom;
  return {
    zoom,
    x: limit(v.x, a.x + a.w - right * zoom, a.x - left * zoom),
    y: limit(v.y, (a.y + a.h) * room, a.y * room),
  };
}

/** Zooms while the spot at (px, py) stays where it is. */
export function zoomAt(l: Layout, v: View, px: number, py: number, zoom: number): View {
  const to = limit(zoom, 1, MAX_ZOOM);
  const by = to / v.zoom;
  return clampView(l, { zoom: to, x: px - (px - v.x) * by, y: py - (py - v.y) * by });
}

/** A view at this zoom with a point of the room as close to the middle as the edges allow. */
export function centreOn(l: Layout, zoom: number, roomX: number, roomY: number): View {
  const a = viewArea(l);
  const at = { x: l.roomX + roomX * l.scale, y: l.roomY + roomY * l.scale };
  return clampView(l, { zoom, x: a.x + a.w / 2 - at.x * zoom, y: a.y + a.h / 2 - at.y * zoom });
}

/** The layout with the room moved and scaled; bins, tray and buttons stay where they are. */
export function applyView(l: Layout, v: View): Layout {
  return { ...l, scale: l.scale * v.zoom, roomX: l.roomX * v.zoom + v.x, roomY: l.roomY * v.zoom + v.y };
}
