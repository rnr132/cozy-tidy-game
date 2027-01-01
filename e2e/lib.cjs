// Shared by the browser checks. They play the built game in `dist`, so build first.
// One server and browser per script; checks run three at a time.
const { chromium } = require('playwright');

let shared;
async function start() {
  const { preview } = await import('vite');
  const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  return { url: server.resolvedUrls.local[0], browser: await chromium.launch() };
}

async function open({ width = 390, height = 844, before, query = '?debug', reducedMotion = 'no-preference' } = {}) {
  const { url, browser } = await (shared ??= start());
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, reducedMotion });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  if (before) await before(page, context);
  await page.goto(url + query, { waitUntil: 'commit' });
  const close = () => context.close();
  const ready = () => page.waitForFunction(() => window.__tidy?.ready && !window.__tidy.gliding(), null, { timeout: 12_000 });
  const game = (fn, ...args) => page.evaluate(([f, a]) => window.__tidy[f](...a), [fn, args]);
  let last = null;
  const tap = async (id) => {
    await game('show', id);
    const p = await game('pointOf', id);
    // A second tap on one spot only counts after a moment, as for a person.
    if (last && Math.hypot(p.x - last.x, p.y - last.y) <= 12) await page.waitForTimeout(Math.max(0, last.t + 320 - Date.now()));
    await page.touchscreen.tap(p.x, p.y);
    last = { ...p, t: Date.now() };
  };
  return { page, errors, close, ready, game, tap };
}

async function run(name, checks) {
  let failed = 0;
  const queue = Object.entries(checks);
  const worker = async () => {
    for (let next; (next = queue.shift()); ) {
      const [title, check] = next;
      try {
        await check();
        console.log(`ok   ${name}: ${title}`);
      } catch (e) {
        failed++;
        console.log(`FAIL ${name}: ${title}\n     ${String(e.stack ?? e).split('\n').slice(0, 4).join('\n     ')}`);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  process.exit(failed ? 1 : 0);
}

/** How many items the level starts with. */
const ITEMS = require('../public/levels/salon-3.json').items.length;

/** Serves the level in a room of this width, with the clutter spread out to match. */
const wide = (width) => (page) =>
  page.route('**/salon-3.json', async (route) => {
    const level = await (await route.fetch()).json();
    const by = width / (level.width ?? 1080);
    await route.fulfill({ json: { ...level, width, items: level.items.map((i) => ({ ...i, x: i.x * by })) } });
  });

module.exports = { ITEMS, wide, open, run };
