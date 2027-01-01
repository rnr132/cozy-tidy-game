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
      const full = await still();
      const { open: bins, types } = await g.game('state');
      const other = (await g.game('reachable')).find((id) => !bins.some((b) => b?.type === types[id]));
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
