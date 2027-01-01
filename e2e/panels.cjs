const assert = require('node:assert/strict');
const { ITEMS, open, run } = require('./lib.cjs');

const withGame = (opts, body) => async () => {
  const g = await open(opts);
  try {
    await g.ready();
    await body(g, (name) => g.page.getByRole('button', { name }));
    assert.deepEqual(g.errors, []);
  } finally {
    await g.close();
  }
};
const fillTray = async (g, n) => {
  for (let i = 0; i < n; i++) {
    const s = await g.game('state');
    const wanted = s.open.filter(Boolean).map((b) => b.type);
    await g.tap((await g.game('reachable')).find((x) => !wanted.includes(s.types[x])));
  }
};
const win = async (g) => {
  for (const id of await g.game('solution')) await g.tap(id);
};

run('panels', {
  'losing shows what was left, and trying again starts the same layout afresh': withGame({}, async (g, button) => {
    const first = await g.game('layoutKey');
    await button(/^Undo/).isDisabled().then((d) => assert.equal(d, true));
    await fillTray(g, 1);
    await button(/^Undo/).click();
    await button(/^Hint/).click();
    await fillTray(g, 7);
    await g.page.getByText(`${ITEMS - 7} items left`).waitFor();
    await button('Try again').click();
    const s = await g.game('state');
    assert.equal(s.status, 'playing');
    assert.equal(s.remaining.length, ITEMS);
    assert.deepEqual([s.hintsLeft, s.undosLeft], [3, 3]);
    assert.equal(await g.game('layoutKey'), first);
    await g.game('idle');
    assert.deepEqual((await g.game('view')).tray, []);
    await g.tap((await g.game('solution'))[0]);
    assert.equal((await g.game('state')).remaining.length, ITEMS - 1);
  }),
  'winning shows the clean room and offers another go': withGame({}, async (g, button) => {
    await win(g);
    await button('Play again').waitFor({ timeout: 15_000 });
    await button('Play again').click();
    assert.equal((await g.game('state')).remaining.length, ITEMS);
  }),
  'undo and hint count down and stop at zero': withGame({}, async (g, button) => {
    assert.equal(await button('Undo, 3 left').isDisabled(), true); // nothing in the tray yet
    for (const left of [2, 1, 0]) {
      await fillTray(g, 1);
      await button(/^Undo/).click();
      await button(`Undo, ${left} left`).waitFor();
    }
    await fillTray(g, 1);
    assert.equal(await button('Undo, 0 left').isDisabled(), true);
    for (const left of [2, 1, 0]) {
      await button(/^Hint/).click();
      const { glowing } = await g.game('view');
      assert.ok(glowing !== null);
      await button(`Hint, ${left} left`).waitFor();
      // Asking again while it still glows is free.
      if (left) await button(/^Hint/).click();
      await button(`Hint, ${left} left`).waitFor();
      assert.equal((await g.game('view')).glowing, glowing);
      await g.tap(glowing);
    }
    assert.equal(await button('Hint, 0 left').isDisabled(), true);
  }),
  'undo while the item is still flying puts it back': withGame({}, async (g, button) => {
    await fillTray(g, 1);
    await button(/^Undo/).click();
    await g.game('idle');
    assert.deepEqual((await g.game('view')).tray, []);
    assert.equal((await g.game('view')).roomItems, ITEMS);
  }),
  'a tap on any button unlocks sound': withGame(
    { before: (page) => page.addInitScript(() => { window.resumed = 0; AudioContext.prototype.resume = async () => void window.resumed++; Object.defineProperty(AudioContext.prototype, 'state', { get: () => 'suspended' }); }) },
    async (g, button) => {
      await button(/^Hint/).click();
      assert.ok((await g.page.evaluate(() => window.resumed)) > 0);
    },
  ),
  'settings change sound and motion, and can restart': withGame({ reducedMotion: 'reduce' }, async (g, button) => {
    await g.tap((await g.game('solution'))[0]);
    await button('Settings').click();
    assert.equal(await g.page.getByRole('switch', { name: 'Reduce motion' }).isChecked(), true);
    const sound = g.page.getByRole('switch', { name: 'Sound' });
    assert.equal(await sound.isChecked(), true);
    await sound.click();
    assert.equal(await sound.isChecked(), false);
    await button('Restart level').click();
    assert.equal((await g.game('state')).remaining.length, ITEMS);
    assert.equal(await sound.isVisible(), false);
  }),
  'the room cannot be tapped through an open panel': withGame({}, async (g, button) => {
    const p = await g.game('pointOf', (await g.game('solution'))[0]);
    await button('Settings').click();
    await g.page.touchscreen.tap(p.x, p.y);
    assert.equal((await g.game('state')).remaining.length, ITEMS);
  }),
  'the game plays on when the phone has no sound': withGame(
    { before: (page) => page.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; }) },
    async (g) => { await fillTray(g, 1); await g.tap((await g.game('solution'))[0]); },
  ),
  'the game plays on when sound is refused': withGame(
    { before: (page) => page.addInitScript(() => { AudioContext.prototype.resume = () => Promise.reject(new Error('interrupted')); }) },
    async (g) => { await fillTray(g, 1); await g.tap((await g.game('solution'))[0]); await g.page.waitForTimeout(300); },
  ),
});
