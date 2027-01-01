import { applyView, centreOn, clampView, MAX_ZOOM, START, viewArea, zoomAt } from '../src/view/camera';
import { computeLayout, toRoom } from '../src/view/layout';

// Narrower than the screen, so without zooming there is nowhere to slide.
const l = computeLayout(390, 844, { top: 47, bottom: 34 }, 1000);
const area = viewArea(l);
const middle = { x: area.x + area.w / 2, y: area.y + area.h / 2 };

test('zoomed out, the view is the plain layout', () => {
  expect(applyView(l, START)).toEqual(l);
});
test('the spot under the fingers stays put while zooming', () => {
  const before = toRoom(applyView(l, START), middle.x + 40, middle.y - 30);
  const after = toRoom(applyView(l, zoomAt(l, START, middle.x + 40, middle.y - 30, 2)), middle.x + 40, middle.y - 30);
  expect(after.x).toBeCloseTo(before.x, 6);
  expect(after.y).toBeCloseTo(before.y, 6);
});
test('zoom stays within its limits, and zooming right out goes back to the start', () => {
  const far = zoomAt(l, START, middle.x, middle.y, 99);
  expect(far.zoom).toBe(MAX_ZOOM);
  const back = zoomAt(l, far, area.x, area.y, 0.01);
  expect(back.zoom).toBe(1);
  expect(back.x).toBeCloseTo(0, 6);
  expect(back.y).toBeCloseTo(0, 6);
});
test('a room that fits the screen does not slide', () => {
  expect(clampView(l, { zoom: 1, x: 50, y: 50 })).toEqual(START);
});
test('dragging never shows anything beyond the zoomed out picture', () => {
  for (const [dx, dy] of [[9999, 9999], [-9999, -9999]]) {
    const v = clampView(l, { zoom: 2, x: dx, y: dy });
    // The zoomed area still covers the whole window between tray and buttons.
    expect(area.x * 2 + v.x).toBeLessThanOrEqual(area.x + 1e-6);
    expect(area.y * 2 + v.y).toBeLessThanOrEqual(area.y + 1e-6);
    expect((area.x + area.w) * 2 + v.x).toBeGreaterThanOrEqual(area.x + area.w - 1e-6);
    expect((area.y + area.h) * 2 + v.y).toBeGreaterThanOrEqual(area.y + area.h - 1e-6);
  }
});
describe('a room wider than the screen', () => {
  const wide = computeLayout(390, 844, { top: 47, bottom: 34 }, 3000);
  const ends = (v: { zoom: number; x: number; y: number }) => {
    const s = applyView(wide, v);
    return { left: s.roomX, right: s.roomX + 3000 * s.scale };
  };
  test('starts in the middle and slides to both ends without zooming', () => {
    expect(toRoom(applyView(wide, START), 195, 500).x).toBeCloseTo(1500, 6);
    expect(ends(clampView(wide, { zoom: 1, x: 9999, y: 0 })).left).toBeCloseTo(0, 6);
    expect(ends(clampView(wide, { zoom: 1, x: -9999, y: 0 })).right).toBeCloseTo(390, 6);
  });
  test('still reaches both ends, and no further, when zoomed in', () => {
    expect(ends(clampView(wide, { zoom: 2, x: 99999, y: 0 })).left).toBeCloseTo(0, 6);
    expect(ends(clampView(wide, { zoom: 2, x: -99999, y: 0 })).right).toBeCloseTo(390, 6);
  });
  test('an item at the far end can be brought into view', () => {
    const s = applyView(wide, centreOn(wide, 1, 2950, 1200));
    expect(s.roomX + 2950 * s.scale).toBeGreaterThan(195);
    expect(s.roomX + 2950 * s.scale).toBeLessThan(390);
  });
});
test('an item can be brought into view', () => {
  const seen = applyView(l, centreOn(l, 2, 500, 1200));
  expect(seen.roomX + 500 * seen.scale).toBeCloseTo(middle.x, 6);
  expect(seen.roomY + 1200 * seen.scale).toBeGreaterThan(area.y);
  expect(seen.roomY + 1200 * seen.scale).toBeLessThan(area.y + area.h);
});
