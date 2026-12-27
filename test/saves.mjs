/**
 * saves.mjs — leaving and coming back, in a browser: closing the page, a save
 * this version cannot open, settings that outlive a silo, and a screen that is
 * only drawn again when something on it has changed.
 */

import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath } from '../tools/chromium.mjs';
import { takeTheDesk } from './opening.mjs';
import { freePort } from '../tools/port.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = Number(process.env.PORT || await freePort());
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };

let failed = 0;
const ok = (cond, name, got = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || got === '' ? '' : ` (${got})`}`);
  if (!cond) failed++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = createServer((req, res) => {
  const path = req.url.split('?')[0].slice(1) || 'index.html';
  try {
    const body = readFileSync(join(ROOT, path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'text/plain' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(PORT, r));
const browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });

/** Somebody with a phone of their own, so nothing carries over between parts. */
async function player() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block', acceptDownloads: true });
  const open = async () => {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(`http://localhost:${PORT}/`);
    await page.waitForSelector('#title-primary:not([disabled])');
    return page;
  };
  const enter = async (page) => {
    await page.tap('#title-primary');
    await page.waitForSelector('#title', { state: 'detached' });
    await sleep(300);
  };
  /** Straight into a silo that has been going a while, guide and note done with. */
  const settle = async (page) => {
    await enter(page);
    if (await page.locator('.cold-open').count()) await takeTheDesk(page, (sel) => page.tap(sel));
    await page.evaluate(() => {
      DEEPWATER.store.dispatch({ type: 'FLAG_SET', flags: { tutorialSeen: true, tutorialStep: -1, goalsSeen: true } });
      DEEPWATER.game.battleHandler = null;
    });
    await sleep(400);
    await page.evaluate(() => document.querySelector('.tut-skip')?.click());
    await sleep(200);
  };
  return { context, open, enter, settle, close: () => context.close() };
}

const where = (page) => page.evaluate(() => {
  const s = DEEPWATER.store.state;
  return `${s.clock.tick} ${Math.round(s.resources.scrap)}`;
});
/** Every record in the database, and `change` run on each as it goes by. */
const records = (page, change = '') => page.evaluate((body) => new Promise((resolve) => {
  const req = indexedDB.open('deepwater');
  req.onsuccess = () => {
    const t = req.result.transaction('saves', 'readwrite');
    const store = t.objectStore('saves');
    const all = store.getAll();
    all.onsuccess = () => {
      const edit = new Function('r', body);
      for (const r of all.result) if (body) store.put((edit(r), r));
    };
    t.oncomplete = () => resolve(all.result.map((r) => ({ key: r.key, day: r.state.clock.day, version: r.schemaVersion })));
  };
}), change);
const title = (page) => page.evaluate(() => document.querySelector('.title-menu').innerText);

try {
  // ---- closing the page loses nothing ---------------------------------------
  {
    const me = await player();
    let page = await me.open();
    await me.settle(page);
    /** A day goes by, something is bought, and the page goes away on the spot. */
    const leave = async (how) => {
      // The day is drawn first: a browser gives a closing page half a second,
      // and on a slow machine drawing a whole day can use all of it.
      await page.evaluate(() => DEEPWATER.game.runDays(1));
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 300))));
      const left = await page.evaluate(() => {
        DEEPWATER.store.dispatch({ type: 'RESOURCE_DELTA', deltas: { scrap: -7 } });
        const s = DEEPWATER.store.state;
        return `${s.clock.tick} ${Math.round(s.resources.scrap)}`;
      });
      if (how === 'reload') await page.reload();
      else {
        await page.close();
        page = await me.open();
      }
      await page.waitForSelector('#title-primary:not([disabled])');
      const back = await where(page);
      await me.enter(page);
      return { left, back };
    };
    const reloaded = await leave('reload');
    ok(reloaded.back === reloaded.left, 'reloading straight after a purchase keeps it', `left at ${reloaded.left}, back at ${reloaded.back}`);
    // Past that half second the browser ends the page whatever it is doing, so
    // one close in a busy moment proves nothing. A game that does not write on
    // the way out loses all three.
    const closed = [];
    while (closed.length < 3 && !closed.some((c) => c.back === c.left)) closed.push(await leave('close'));
    ok(closed.some((c) => c.back === c.left), 'closing straight after a purchase keeps it', closed.map((c) => `left at ${c.left}, back at ${c.back}`).join('; '));
    // A copy from before the last save, as a full phone would leave behind.
    const now = await page.evaluate(async () => {
      const { saveGame, saveLast } = await import('./src/core/save.js');
      DEEPWATER.autosave.stop();
      const s = DEEPWATER.store.state;
      saveLast(s);
      const old = localStorage.getItem('deepwater:last:0');
      DEEPWATER.game.runDays(1);
      await saveGame(s);
      localStorage.setItem('deepwater:last:0', old);
      return `${s.clock.tick} ${Math.round(s.resources.scrap)}`;
    });
    await page.reload();
    await page.waitForSelector('#title-primary:not([disabled])');
    ok(await where(page) === now, 'an old copy never wins over a newer save', `${await where(page)} for ${now}`);
    await me.close();
  }

  // ---- settings belong to the player ----------------------------------------
  {
    const me = await player();
    let page = await me.open();
    const looks = (p) => p.evaluate(() => {
      const s = DEEPWATER.store.state.settings;
      return [s.reducedMotion && document.body.classList.contains('reduced-motion'), s.largeText && document.documentElement.classList.contains('large-text')].join();
    });
    await page.tap('#title-settings');
    for (const name of ['Larger text', 'Reduced motion']) await page.locator('.policy', { hasText: name }).tap();
    await page.close();
    page = await me.open();
    ok(await looks(page) === 'true,true', 'settings chosen before there is a silo are there next time', await looks(page));
    await me.settle(page);
    await page.tap('#btn-settings');
    await page.locator('button', { hasText: 'Start a new silo' }).tap();
    await Promise.all([page.waitForNavigation(), page.locator('button', { hasText: 'Begin again' }).tap()]);
    await page.waitForSelector('#title-primary:not([disabled])');
    ok(/new silo/i.test(await title(page)) && await looks(page) === 'true,true', 'and starting again from Settings keeps them', await looks(page));
    await me.close();
  }

  // ---- a save that will not open --------------------------------------------
  {
    const me = await player();
    let page = await me.open();
    await me.settle(page);
    await page.evaluate(async () => {
      const { saveGame } = await import('./src/core/save.js');
      DEEPWATER.autosave.stop();
      DEEPWATER.game.runDays(3);
      await saveGame(DEEPWATER.store.state);
      await saveGame(DEEPWATER.store.state);
    });
    // Only the newest is bad: the one before it is played, and it says so.
    const good = (await records(page))[0].version;
    await records(page, "if (r.key === 'slot:0') r.schemaVersion = 99");
    await page.reload();
    await page.waitForSelector('.title-kept:not([hidden])');
    ok(/continue/i.test(await title(page)) && /Another save could not be opened/.test(await title(page)), 'the save before a bad one can be played on', await title(page));
    // The next version can open it after all.
    await records(page, `if (r.key === 'slot:0') r.schemaVersion = ${good}`);
    await page.reload();
    await page.waitForSelector('#title-primary:not([disabled])');
    ok(!/could not be opened/.test(await title(page)), 'and nothing is said once the bad one opens again', await title(page));
    await records(page, "if (r.key === 'slot:0') r.schemaVersion = 99");
    await page.reload();
    await page.waitForSelector('.title-kept:not([hidden])');
    await me.enter(page);
    ok(await page.evaluate(() => /last save could not be opened/.test(document.getElementById('toast-root').textContent)), 'and the player is told which one it is');

    // Both are bad, and a new silo is started over them.
    await page.evaluate(() => { DEEPWATER.autosave.stop(); localStorage.removeItem('deepwater:last:0'); });
    await records(page, 'r.schemaVersion = 99');
    await page.reload();
    await page.waitForSelector('.title-kept:not([hidden])');
    ok(/Your silo could not be opened by this version. It has been kept./.test(await title(page)) && !/continue/i.test(await title(page)), 'a save that will not open is said to be kept', await title(page));
    await me.settle(page);
    await page.evaluate(async () => {
      const { saveGame } = await import('./src/core/save.js');
      for (let i = 0; i < 3; i++) await saveGame(DEEPWATER.store.state);
    });
    const kept = (await records(page)).filter((r) => /kept/.test(r.key));
    ok(kept.length && kept.every((r) => r.version === 99 && r.day === 3), 'and is still there after a new silo has saved over it', JSON.stringify(kept));
    await page.reload();
    await page.waitForSelector('.title-kept:not([hidden])');
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('.title-kept button').tap()]);
    const out = JSON.parse(readFileSync(await file.path(), 'utf8'));
    ok(file.suggestedFilename() === 'deepwater-day3.json' && out.schemaVersion === 99 && out.state.clock.day === 3, 'Export hands it over as it was', file.suggestedFilename());
    await me.close();
  }

  // ---- the dark at the start -------------------------------------------------
  {
    const me = await player();
    let page = await me.open();
    await me.enter(page);
    await page.waitForSelector('.cold-open');
    await page.close();
    page = await me.open();
    await me.enter(page);
    ok(await page.locator('.cold-open').count() === 1, 'an app closed in the dark at the start opens in the dark again');
    await me.close();
  }

  // ---- drawing only what has changed ----------------------------------------
  {
    const me = await player();
    const page = await me.open();
    await me.settle(page);
    const drawn = (speed) => page.evaluate(async (n) => {
      const { shell } = DEEPWATER;
      shell.setSpeed(n);
      await new Promise((r) => setTimeout(r, 600));
      const draw = shell.renderChrome;
      let count = 0;
      shell.renderChrome = function (...a) { count++; return draw.apply(this, a); };
      await new Promise((r) => setTimeout(r, 2000));
      delete shell.renderChrome;
      return count / 2;
    }, speed);
    const paused = await drawn(0);
    ok(paused === 0, 'a paused silo does not redraw its bars', `${paused} a second`);
    const running = await drawn(1);
    ok(running > 0 && running <= 5, 'and a running one does it about once a second', `${running} a second`);

    // With the clock stopped, what a tap changes still has to reach the screen.
    await page.evaluate(() => { DEEPWATER.shell.setSpeed(0); DEEPWATER.shell.open('log'); });
    await sleep(600);
    await page.evaluate(() => {
      DEEPWATER.store.dispatch({ type: 'LOG', entry: { kind: 'alert', text: 'A bell rang on level two.' } });
      DEEPWATER.store.dispatch({ type: 'RESOURCE_DELTA', deltas: { scrap: 40 } });
    });
    await sleep(1500);
    const seen = await page.evaluate(() => ({
      log: /A bell rang/.test(document.getElementById('panel')?.innerText || document.body.innerText),
      scrap: document.querySelector('[data-res="scrap"]')?.innerText || document.getElementById('resources')?.innerText || '',
      has: Math.round(DEEPWATER.store.state.resources.scrap),
    }));
    ok(seen.log, 'an open panel still catches up while paused');
    ok(seen.scrap.includes(String(seen.has)), 'and a counter still rolls to its number', `${seen.scrap} for ${seen.has}`);
    await me.close();
  }
} finally {
  await browser.close();
  server.closeAllConnections?.();
  server.close();
}

console.log(failed ? `\n${failed} failed` : '\nAll save checks pass.');
process.exit(failed ? 1 : 0);
