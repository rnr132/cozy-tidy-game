const assert = require('node:assert/strict');
const { open, run } = require('./lib.cjs');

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
  'two quick taps on one spot collect an item once': withGame({}, async (g) => {
    const id = (await g.game('solution'))[0];
    const p = await g.game('pointOf', id);
    const type = (await g.game('state')).types[id];
    await g.page.evaluate(({ x, y }) => window.__tidy.press(x, y), p);
    const once = await g.game('state');
    assert.equal(once.open.find((b) => b.type === type).got, 1);
    // The second tap may take whatever was underneath, but never the same item again.
    await g.page.evaluate(({ x, y }) => window.__tidy.press(x, y), p);
    const twice = await g.game('state');
    assert.equal(twice.remaining.includes(id), false);
    assert.ok(75 - twice.remaining.length <= 2);
    assert.equal(new Set([...twice.tray]).size, twice.tray.length);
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
