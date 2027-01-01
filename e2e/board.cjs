const assert = require('node:assert/strict');
const { open, run } = require('./lib.cjs');

run('board', {
  'tapping the visible part of an item picks that item': async () => {
    const g = await open();
    try {
      await g.ready();
      for (let i = 0; i < 10; i++) {
        const before = await g.game('state');
        // Spread the sample over the layers, and stay clear of a seventh tray item.
        const wanted = before.open.filter(Boolean).map((b) => b.type);
        const reachable = await g.game('reachable');
        const safe = before.tray.length < 5 ? reachable : reachable.filter((id) => wanted.includes(before.types[id]));
        const id = safe[(i * 7) % safe.length];
        await g.tap(id);
        const after = await g.game('state');
        assert.deepEqual(before.remaining.filter((x) => !after.remaining.includes(x)), [id]);
      }
      assert.deepEqual(g.errors, []);
    } finally {
      await g.close();
    }
  },
  'an image that fails to load offers a retry instead of a broken level': async () => {
    let blocked = true;
    const g = await open({
      before: (page) => page.route('**/mug-1.webp', (r) => (blocked ? r.abort() : r.continue())),
    });
    try {
      const retry = g.page.getByRole('button', { name: 'Try again' });
      await retry.waitFor({ timeout: 20_000 });
      assert.equal(await g.page.evaluate(() => Boolean(window.__tidy?.ready)), false);
      blocked = false;
      await retry.click();
      await g.ready();
      assert.equal(await retry.isVisible(), false);
    } finally {
      await g.close();
    }
  },
  'a download that hangs offers a retry, with a loading note until then': async () => {
    let blocked = true;
    const held = [];
    const g = await open({
      query: '?debug&patience=1500',
      before: (page) => page.route('**/mug-1.webp', (r) => (blocked ? void held.push(r) : r.continue())),
    });
    try {
      await g.page.getByText('Opening the salon').waitFor();
      assert.equal(await g.page.getByRole('button', { name: 'Settings' }).isVisible(), false);
      const retry = g.page.getByRole('button', { name: 'Try again' });
      await retry.waitFor({ timeout: 10_000 });
      blocked = false;
      await retry.click();
      await g.ready();
      assert.equal(await g.page.getByText('Opening the salon').isVisible(), false);
      assert.deepEqual(g.errors, []);
    } finally {
      await g.close();
    }
  },
  'a font that hangs does not hold up the game': async () => {
    const g = await open({ before: (page) => page.route('**/*.woff2', () => {}) });
    try {
      await g.ready();
    } finally {
      await g.close();
    }
  },
  'a bin that is being swapped while the screen changes ends up in place': async () => {
    const g = await open();
    try {
      await g.ready();
      const solution = await g.game('solution');
      for (const id of solution) {
        const before = (await g.game('state')).open.map((b) => b?.type).join();
        await g.tap(id);
        if ((await g.game('state')).open.map((b) => b?.type).join() !== before) break;
      }
      // Catch the swap under way, then move the bins down, as a changed notch area does.
      await g.page.evaluate(async () => {
        const t = window.__tidy;
        while (!t.binsMoved()) await new Promise((r) => requestAnimationFrame(r));
        document.getElementById('safe').style.paddingTop = '59px';
        window.dispatchEvent(new Event('resize'));
      });
      await g.game('idle');
      await g.page.waitForTimeout(600);
      assert.equal(await g.game('binsMoved'), false);
    } finally {
      await g.close();
    }
  },
  'an item takes its shadow along, and undo brings both back exactly': async () => {
    const g = await open({ reducedMotion: 'reduce' });
    try {
      await g.ready();
      const room = { clip: { x: 0, y: 200, width: 390, height: 570 } };
      const still = async () => {
        await g.game('idle');
        await g.page.waitForTimeout(400);
        return (await g.page.screenshot(room)).toString('base64');
      };
      const { open: bins, types } = await g.game('state');
      const other = (await g.game('reachable')).find((id) => !bins.some((b) => b?.type === types[id]));
      await g.game('show', other);
      const full = await still();
      await g.tap(other);
      assert.notEqual(await still(), full);
      await g.page.getByRole('button', { name: /^Undo/ }).click();
      assert.equal(await still(), full);
      for (const id of await g.game('solution')) await g.tap(id);
      await g.page.getByText('All tidy!').waitFor();
      assert.equal(await g.game('shadowsShown'), 0);
    } finally {
      await g.close();
    }
  },
});
