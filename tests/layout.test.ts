import { PLAY_AREA } from '../src/level/maker';
import { binRect, computeLayout, slotRect, toRoom } from '../src/view/layout';

const phones = [
  ['iPhone 15', 390, 844, 47, 34],
  ['iPhone SE', 375, 667, 20, 0],
  ['iPhone Pro Max', 430, 932, 59, 34],
  ['iPad', 820, 1180, 24, 20],
] as const;

describe.each(phones)('%s', (_name, w, h, top, bottom) => {
  const l = computeLayout(w, h, { top, bottom }, 3000);
  const play = {
    top: l.roomY + PLAY_AREA.y * l.scale,
    bottom: l.roomY + (PLAY_AREA.y + PLAY_AREA.h) * l.scale,
  };

  test('no item can sit under the bins, tray or buttons', () => {
    expect(play.top).toBeGreaterThanOrEqual(l.hud.y + l.hud.h);
    expect(play.bottom).toBeLessThanOrEqual(l.buttons.y);
  });
  test('the room is centred and reaches behind the button bar', () => {
    expect(l.roomX + 1500 * l.scale).toBeCloseTo(w / 2, 5);
    expect(l.roomY + 1920 * l.scale).toBeGreaterThanOrEqual(l.buttons.y);
  });
  test('the room is wider than the screen, and the part in sight is not cramped', () => {
    expect(3000 * l.scale).toBeGreaterThan(w * 1.9);
    expect(w / l.scale).toBeGreaterThanOrEqual(900 - 1e-6);
  });
  test('controls stay clear of the notch and home bar', () => {
    expect(l.hud.y).toBeGreaterThanOrEqual(top);
    expect(l.buttons.y + l.buttons.h).toBeLessThanOrEqual(h - bottom);
  });
  test('three bins and seven slots fit side by side on screen', () => {
    const rows = [[0, 1, 2].map((i) => binRect(l, i)), [0, 1, 2, 3, 4, 5, 6].map((i) => slotRect(l, i))];
    for (const row of rows) {
      expect(row[0].x).toBeGreaterThanOrEqual(0);
      expect(row.at(-1)!.x + row.at(-1)!.w).toBeLessThanOrEqual(w);
      for (let i = 1; i < row.length; i++) expect(row[i].x).toBeGreaterThanOrEqual(row[i - 1].x + row[i - 1].w);
    }
    expect(rows[0][0].y + rows[0][0].h).toBeLessThanOrEqual(rows[1][0].y);
    expect(rows[1][0].y + rows[1][0].h).toBeLessThanOrEqual(l.hud.y + l.hud.h);
  });
  test('a screen point maps back to the room', () => {
    const p = toRoom(l, l.roomX + 300 * l.scale, l.roomY + 900 * l.scale);
    expect(p.x).toBeCloseTo(300, 6);
    expect(p.y).toBeCloseTo(900, 6);
  });
});
