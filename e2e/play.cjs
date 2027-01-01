const assert = require('node:assert/strict');
const { ITEMS, WIDTH, open, run } = require('./lib.cjs');

const trayOnly = async (g, n) => {
  for (let i = 0; i < n; i++) {
    const s = await g.game('state');
    const wanted = s.open.filter(Boolean).map((b) => b.type);
    const id = (await g.game('reachable')).find((x) => !wanted.includes(s.types[x]));
    await g.tap(id);
  }
};
const withGame = (opts, body) => async () => {
  const g = await open(opts);
  try {
    await g.ready();
    await body(g);
    assert.deepEqual(g.errors, []);
  } finally {
    await g.close();
  }
};

run('play', {
  'tapping fast through a whole winning game keeps the picture in step': withGame({}, async (g) => {
    const solution = await g.game('solution');
    for (const [i, id] of solution.entries()) {
      await g.tap(id);
      await g.page.waitForTimeout(60);
      if (i === 30) {
        await g.game('idle');
        const s = await g.game('state');
        const v = await g.game('view');
        assert.deepEqual(v.bins, s.open.map((b) => b && { label: b.label, got: b.got, total: b.total }));
        assert.deepEqual(v.tray, s.tray);
      }
    }
    await g.game('idle');
    assert.equal((await g.game('state')).status, 'won');
    assert.deepEqual((await g.game('view')).bins, [null, null, null]);
  }),
  'a double tap takes one item, and a quick tap elsewhere still counts': withGame({}, async (g) => {
    const press = (id, time) => g.page.evaluate(([item, ms]) => {
      const { x, y } = (window.spot ??= {})[item] ??= window.__tidy.pointOf(item);
      window.__tidy.press(x, y, ms);
    }, [id, time]);
    const left = async () => (await g.game('state')).remaining.length;
    const [a, ...rest] = (await g.game('reachable')).reverse();
    await g.page.evaluate((id) => void ((window.spot ??= {})[id] = window.__tidy.pointOf(id)), a);
    await press(a, 1000);
    await press(a, 1120);
    await press(a, 1240);
    assert.equal(await left(), ITEMS - 1);
    await press(rest.at(-1), 1260);
    assert.equal(await left(), ITEMS - 2);
  }),
  'an item with something on top of it stays put, whichever part is tapped': withGame({}, async (g) => {
    let tried = 0;
    for (const id of await g.game('covered')) {
      await g.game('show', id);
      const p = await g.page.evaluate((item) => { try { return window.__tidy.pointOf(item); } catch { return null; } }, id);
      if (!p) continue; // nothing of it shows
      await g.page.touchscreen.tap(p.x, p.y);
      if (++tried === 12) break;
    }
    assert.ok(tried >= 8, `only ${tried} covered items to try`);
    const s = await g.game('state');
    assert.equal(s.remaining.length, ITEMS);
    assert.deepEqual(s.tray, []);
    await g.page.waitForTimeout(500);
    assert.equal((await g.game('view')).roomItems, ITEMS);
  }),
  'pinching zooms, dragging moves, and taps still hit their item': withGame({}, async (g) => {
    const touch = await g.page.context().newCDPSession(g.page);
    const send = (type, points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    await send('touchStart', [[180, 500], [210, 500]]);
    for (const d of [20, 30, 40, 50]) await send('touchMove', [[195 - d, 500], [195 + d, 500]]);
    await send('touchEnd', []);
    const zoom = await g.game('zoomLevel');
    assert.ok(zoom > 1.8 && zoom <= 3, `zoom ${zoom}`);
    assert.equal((await g.game('state')).remaining.length, ITEMS, 'a pinch is not a tap');
    const some = (await g.game('reachable'))[0];
    const was = await g.game('pointOf', some);
    await send('touchStart', [[200, 500]]);
    for (const d of [10, 20, 30, 40]) await send('touchMove', [[200 + d, 500 + d]]);
    await send('touchEnd', []);
    const now = await g.game('pointOf', some);
    assert.ok(now.x > was.x + 10 && now.y > was.y + 10, JSON.stringify({ was, now }));
    assert.equal((await g.game('state')).remaining.length, ITEMS, 'a drag is not a tap');
    const inView = [];
    for (const id of await g.game('reachable')) {
      const p = await g.game('pointOf', id);
      if (p.x > 5 && p.x < 385 && p.y > 200 && p.y < 765) inView.push(id);
    }
    assert.ok(inView.length);
    await g.tap(inView[0]);
    assert.equal((await g.game('state')).remaining.includes(inView[0]), false);
  }),
  'a wide room opens by sliding from one end to the middle': async () => {
    const g = await open();
    try {
      await g.page.waitForFunction(() => window.__tidy?.ready);
      const [left] = await g.game('span');
      assert.ok(left < WIDTH / 4, `starts at ${left}`);
      await g.ready();
      const [from, to] = await g.game('span');
      assert.ok(Math.abs((from + to) / 2 - WIDTH / 2) < 2, `ends at ${from} to ${to}`);
      assert.deepEqual(g.errors, []);
    } finally {
      await g.close();
    }
  },
  'a finger slides a wide room from end to end, a flick carries on, and a touch stops it': withGame({}, async (g) => {
    const touch = await g.page.context().newCDPSession(g.page);
    const send = (type, points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const drag = async (from, to, pause) => {
      await send('touchStart', [[from, 500]]);
      for (let i = 1; i <= 8; i++) await send('touchMove', [[from + ((to - from) * i) / 8, 500]]);
      if (pause) {
        await g.page.waitForTimeout(150);
        await send('touchMove', [[to, 500]]);
      }
      await send('touchEnd', []);
    };
    // Held still before letting go: the room stays where the finger left it.
    const [start] = await g.game('span');
    await drag(300, 100, true);
    const [moved] = await g.game('span');
    assert.ok(moved > start + 400, `${start} to ${moved}`);
    await g.page.waitForTimeout(200);
    assert.equal((await g.game('span'))[0], moved);
    // Let go in full swing: it slides on, until touched.
    // Done inside the page without letting go of the thread: on a busy machine anything else is too slow to be a flick.
    const flick = () => g.page.evaluate(async () => {
      const t = window.__tidy;
      const finger = (kind, x) => document.querySelector('canvas').dispatchEvent(new PointerEvent(kind, { pointerId: 9, clientX: x, clientY: 500, bubbles: true }));
      finger('pointerdown', 100);
      for (let x = 120; x <= 260; x += 20) {
        for (const start = performance.now(); performance.now() - start < 8; );
        finger('pointermove', x);
      }
      finger('pointerup', 260);
      const [from] = t.span();
      await new Promise((r) => setTimeout(r, 300));
      return { by: from - t.span()[0], gliding: t.gliding() };
    });
    const slid = await flick();
    assert.ok(slid.by > 100 && slid.gliding, JSON.stringify(slid));
    await send('touchStart', [[200, 500]]);
    assert.equal(await g.game('gliding'), false);
    const [held] = await g.game('span');
    await g.page.waitForTimeout(150);
    assert.equal((await g.game('span'))[0], held);
    await send('touchMove', [[215, 500]]);
    await send('touchEnd', []);
    for (let i = 0; i < 12; i++) await drag(80, 360, true);
    assert.ok(Math.abs((await g.game('span'))[0]) < 1);
    await flick(); // against the end of the room, where there is nowhere to go
    assert.ok(Math.abs((await g.game('span'))[0]) < 1);
    assert.deepEqual(g.errors, []);
    for (let i = 0; i < 12; i++) await drag(360, 80, true);
    assert.ok(Math.abs((await g.game('span'))[1] - WIDTH) < 1);
    assert.equal((await g.game('state')).remaining.length, ITEMS, 'sliding takes nothing');
  }),
  'hint and undo slide the room to an item that is out of sight': withGame({}, async (g) => {
    const s = await g.game('state');
    const wanted = s.open.map((b) => b.type);
    const far = async (ids) => {
      for (const id of ids) if (!(await g.game('inSight', id))) return id;
    };
    const other = await far((await g.game('reachable')).filter((id) => !wanted.includes(s.types[id])));
    await g.tap(other);
    const { items } = require('../public/levels/salon-3.json');
    // Go to the other end before undoing.
    const ends = items.map((i) => i.id).sort((a, b) => items[a].x - items[b].x);
    await g.game('show', items[other].x > WIDTH / 2 ? ends[0] : ends.at(-1));
    assert.equal(await g.game('inSight', other), false);
    await g.page.getByRole('button', { name: /^Undo/ }).click();
    await g.page.waitForTimeout(700);
    assert.equal(await g.game('inSight', other), true);
    await g.page.getByRole('button', { name: /^Hint/ }).click();
    await g.page.waitForTimeout(700);
    assert.equal(await g.game('inSight', (await g.game('view')).glowing), true);
  }),
  'the zoom button goes in and out again': withGame({}, async (g) => {
    const before = await g.game('pointOf', (await g.game('reachable'))[0]);
    await g.page.getByRole('button', { name: 'Zoom in' }).click();
    await g.page.waitForTimeout(450);
    assert.equal(await g.game('zoomLevel'), 2);
    await g.page.getByRole('button', { name: 'Zoom out' }).click();
    await g.page.waitForTimeout(450);
    assert.deepEqual(await g.game('pointOf', (await g.game('reachable'))[0]), before);
  }),
  'turning or resizing mid-flight still lands everything in its slot': withGame({}, async (g) => {
    await trayOnly(g, 3);
    await g.page.setViewportSize({ width: 430, height: 932 });
    await g.page.waitForTimeout(100);
    await g.game('idle');
    const v = await g.game('view');
    assert.equal(v.traySpots.length, 3);
    for (const s of v.traySpots) assert.ok(Math.hypot(s.x - s.slotX, s.y - s.slotY) < 1, JSON.stringify(s));
  }),
  'the tray warns in amber at five and red at six, and the seventh loses': withGame({}, async (g) => {
    await trayOnly(g, 4);
    assert.equal((await g.game('view')).trayTone, 'calm');
    await trayOnly(g, 1);
    assert.equal((await g.game('view')).trayTone, 'amber');
    await trayOnly(g, 1);
    assert.equal((await g.game('view')).trayTone, 'red');
    await trayOnly(g, 1);
    assert.equal((await g.game('state')).status, 'lost');
  }),
  'a tapped item reacts within a tenth of a second': withGame({}, async (g) => {
    const id = (await g.game('solution'))[0];
    const ms = await g.page.evaluate(async (item) => {
      const t = window.__tidy;
      const p = t.pointOf(item);
      const was = t.scaleOf(item);
      const start = performance.now();
      t.press(p.x, p.y);
      while (Math.abs(t.scaleOf(item) - was) < was * 0.02 && performance.now() - start < 1000)
        await new Promise((r) => requestAnimationFrame(r));
      return performance.now() - start;
    }, id);
    assert.ok(ms < 100, `${ms} ms`);
  }),
  'with reduced motion items still arrive': withGame({ reducedMotion: 'reduce' }, async (g) => {
    await trayOnly(g, 2);
    await g.game('idle');
    assert.equal((await g.game('view')).traySpots.length, 2);
  }),
});
