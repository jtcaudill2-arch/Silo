#!/usr/bin/env node
/**
 * browser.mjs — end-to-end smoke test in a real browser.
 *
 * Checks the things the headless sim harness structurally cannot:
 *   - the page boots with no console errors and no unhandled rejections
 *   - the canvas actually draws something (not a black rectangle)
 *   - the service worker installs and precaches
 *   - the game still loads and plays with the network hard-disabled,
 *     which is the Phase 0 acceptance criterion
 *   - panels open, and the resource strip is live
 *
 * Usage: node test/browser.mjs [--headed] [--shots]
 */

import { takeTheDesk } from './opening.mjs';
import { chromium } from 'playwright';
import { browserPath } from '../tools/chromium.mjs';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BAL } from '../src/config/balance.js';
import { freePort } from '../tools/port.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = Number(process.env.PORT || await freePort());
const BASE = `http://localhost:${PORT}/`;
const EXEC = browserPath();
const SHOTS = process.argv.includes('--shots');
const SHOT_DIR = join(ROOT, '.shots');

const failures = [];
const fail = (m) => failures.push(m);
const ok = (m) => console.log(`  ✓ ${m}`);

/**
 * Get past the title screen, the way a player does.
 *
 * Every launch opens on it now, so every page this file opens has to go
 * through it. The primary button is Continue when there is a save and New silo
 * when there is not, and it stays disabled until the save layer has answered —
 * which is what makes waiting on it a reliable signal rather than a race.
 */
async function enterSilo(page) {
  await page.waitForSelector('#title-primary:not([disabled])', { timeout: 20000 });
  const label = await page.$eval('#title-primary .title-btn-label', (n) => n.textContent);
  await page.click('#title-primary');
  await page.waitForSelector('#title', { state: 'detached', timeout: 10000 });
  return label;
}

// ---- dev server ------------------------------------------------------------
const server = spawn(process.execPath, [join(ROOT, 'tools/serve.mjs')], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('server did not start')), 8000);
  server.stdout.on('data', (d) => {
    if (String(d).includes('http://')) {
      clearTimeout(t);
      res();
    }
  });
  server.on('error', rej);
});

const browser = await chromium.launch({
  executablePath: EXEC,
  headless: !process.argv.includes('--headed'),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

try {
  const context = await browser.newContext({ viewport: { width: 412, height: 892 } });
  const page = await context.newPage();

  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

  // ---- 1. boot -------------------------------------------------------------
  await page.goto(BASE, { waitUntil: 'load' });

  // The title screen, which is what a launch actually opens on. It has to be
  // up and offering something before the game behind it is reachable, and it
  // has to get out of the way on one tap.
  const titleUp = await page.waitForSelector('#title', { timeout: 15000 }).then(() => true);
  const titleShot = await page.evaluate(() => {
    const t = document.getElementById('title');
    const c = t.querySelector('.title-canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) {
      seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
      if (seen.size > 8) break;
    }
    return {
      name: t.querySelector('.title-word')?.textContent,
      level: t.querySelector('.title-level')?.textContent,
      colours: seen.size,
    };
  });
  if (!titleUp || titleShot.name !== 'DEEPWATER') fail(`title screen reads "${titleShot.name}"`);
  else if (titleShot.colours < 4) {
    fail(`the title backdrop looks blank (${titleShot.colours} distinct colours sampled)`);
  } else ok(`title screen is up and drawing (${titleShot.colours}+ colours, ${titleShot.level})`);

  const startedWith = await enterSilo(page);
  ok(`one tap on "${startedWith}" opens the silo`);

  await page.waitForSelector('#app:not([hidden])', { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById('boot'), { timeout: 15000 });
  ok('boots and removes the boot screen');

  if (errors.length) fail(`console errors on boot:\n      ${errors.join('\n      ')}`);
  else ok('no console errors on boot');

  // ---- 1b. the opening ------------------------------------------------------
  // A new silo opens dark, with the clock stopped and one switch to throw.
  const cold = await takeTheDesk(page);
  if (cold.lines.length !== 3 || !cold.dark) fail(`the silo opens on ${cold.lines.length} lines, dark: ${cold.dark}`);
  else if (cold.speed !== 0 || cold.cycle !== 0) fail(`the opening did not stop the clock (speed ${cold.speed}, shift ${cold.cycle})`);
  else ok(`opens in the dark with the clock stopped: "${cold.button}", then "${cold.heading}"`);
  const desk = await page.evaluate(() => ({
    seen: window.DEEPWATER.store.state.flags.tutorialSeen,
    speed: window.DEEPWATER.store.state.settings.speed,
    bar: getComputedStyle(document.getElementById('directive')).visibility,
  }));
  if (!desk.seen) fail('the opening did not set tutorialSeen');
  else if (desk.speed !== 1 || desk.bar !== 'visible') fail(`the silo did not start after the opening (speed ${desk.speed}, bar ${desk.bar})`);
  else ok('the lights come on, and it runs at 1×');

  // The guide has the standing order until it is done or skipped. Driving it is
  // test/goals.mjs; here it is skipped.
  await page.click('.tut-skip');
  await page.waitForSelector('.tut-skip', { state: 'hidden', timeout: 4000 });

  // ---- 1c. the first morning is small -------------------------------------
  // The game has 13 resources, 9 panels, 29 rooms and 48 research nodes, and
  // showing all of it at once was the single loudest complaint from playing
  // it. What a new player meets should be a fraction of that, and it should
  // grow as the silo does.
  // Counted as *rendered*, not as `!node.hidden`. Those disagreed once: the
  // hidden property was set correctly on all of them while every counter and
  // locked panel stayed on screen, because `[hidden]` is a user-agent rule and
  // loses to the author `display: flex` on .res and .nav-btn.
  const firstLook = await page.evaluate(() => ({
    resources: [...document.querySelectorAll('.res')].filter((n) => n.offsetParent !== null).length,
    panels: [...document.querySelectorAll('.nav-btn')].filter((n) => n.offsetParent !== null).length,
    order: document.getElementById('directive').hidden
      ? null
      : document.getElementById('directive-text').textContent,
  }));
  if (firstLook.resources > 7) fail(`${firstLook.resources} resource counters on the first morning`);
  else if (firstLook.panels > 5) fail(`${firstLook.panels} panels on the first morning`);
  else ok(`first morning is ${firstLook.resources} counters and ${firstLook.panels} panels`);
  if (!firstLook.order) fail('no standing order on the first morning');
  else ok(`standing order reads: "${firstLook.order}"`);

  // Tapping the order unfolds the whole reason; the way into a panel is a
  // button inside it. Folded, the row stays small.
  const folded = await page.$eval('#directive', (n) => n.getBoundingClientRect().height);
  if (folded > 76) fail(`the standing order is ${Math.round(folded)}px tall, over 76`);
  await page.click('#directive-main');
  await page.waitForTimeout(150);
  const unfolded = await page.evaluate(() => {
    const why = document.getElementById('directive-why');
    return { tall: document.getElementById('directive').getBoundingClientRect().height, cut: why.scrollWidth > why.clientWidth + 1 };
  });
  if (unfolded.tall <= folded) fail(`tapping the order did not unfold it (${unfolded.tall}px)`);
  else if (unfolded.cut) fail('the reason is still cut off with the order unfolded');
  else ok(`the order is ${Math.round(folded)}px folded, and tapping it shows the whole reason`);
  await page.click('#directive-main');

  // ---- 2. state is live ----------------------------------------------------
  const snap = await page.evaluate(() => {
    const s = window.DEEPWATER.store.state;
    return {
      pop: s.citizenIds.length,
      rooms: Object.keys(s.silo.rooms).length,
      working: s.citizenIds.filter((i) => s.citizens[i].status === 'working').length,
      food: s.resources.food,
      seed: s.meta.seed,
    };
  });
  // Read from the balance config rather than pinned: the starting population
  // is a design decision that has already moved once (180 -> 44), and a test
  // that hardcodes it fails for the change rather than for a defect.
  if (snap.pop !== BAL.citizens.startPopulation) {
    fail(`expected ${BAL.citizens.startPopulation} residents, got ${snap.pop}`);
  }
  // The opening has been cut down twice — six rooms running a food deficit,
  // then eight that fed themselves, now five that also fit in a player's head.
  // What matters here is that the silo booted with a life-support spine, not
  // what this month's count is, so assert the floor rather than the number.
  if (snap.rooms < 4) fail(`expected the starting silo to have rooms, got ${snap.rooms}`);
  if (snap.working < 10) fail(`expected the silo to be staffed, only ${snap.working} working`);
  ok(`state live: ${snap.pop} residents, ${snap.rooms} rooms, ${snap.working} posted`);

  // ---- 3. the canvas actually drew ----------------------------------------
  const drew = await page.evaluate(() => {
    const c = document.getElementById('silo-canvas');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) {
      seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
      if (seen.size > 6) break;
    }
    return seen.size;
  });
  if (drew < 4) fail(`silo canvas looks blank (${drew} distinct colours sampled)`);
  else ok(`silo canvas is drawing (${drew}+ distinct colours)`);

  const gaugeDrew = await page.evaluate(() => {
    const c = document.getElementById('gauge-canvas');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 13) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return seen.size;
  });
  if (gaugeDrew < 3) fail(`depth gauge looks blank (${gaugeDrew} colours)`);
  else ok(`depth gauge is drawing (${gaugeDrew} distinct colours)`);

  // ---- 4. time advances ----------------------------------------------------
  const t0 = await page.evaluate(() => window.DEEPWATER.store.state.clock.tick);
  await page.evaluate(() => window.DEEPWATER.game.runCycles(3));
  const t1 = await page.evaluate(() => window.DEEPWATER.store.state.clock.tick);
  if (t1 <= t0) fail(`clock did not advance (${t0} -> ${t1})`);
  else ok(`clock advances (tick ${t0} -> ${t1})`);

  // ---- 5. resource strip is live ------------------------------------------
  const strip = await page.evaluate(() => {
    const n = document.querySelector('.res[data-res="food"] .res-val');
    const d = document.querySelector('.res[data-res="food"] .res-delta');
    return { val: n?.textContent, delta: d?.textContent };
  });
  if (!strip.val || strip.val === '0') fail(`food counter reads "${strip.val}"`);
  else ok(`resource strip live: food ${strip.val} (${strip.delta}/cycle)`);

  // ---- 6. panels open ------------------------------------------------------
  await page.click('.nav-btn[data-panel="resources"]');
  await page.waitForSelector('#panel-host:not([hidden]) .panel-title', { timeout: 4000 });
  await page.click('.tabs .tab:nth-child(2)'); // power priority
  await page.waitForSelector('.priority-row', { timeout: 4000 });
  const rows = await page.locator('.priority-row').count();
  if (rows !== snap.rooms) fail(`power priority shows ${rows} rooms, silo has ${snap.rooms}`);
  else ok(`power priority list renders all ${rows} rooms`);
  if (SHOTS) {
    await mkdir(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: join(SHOT_DIR, 'power-priority.png') });
  }

  await page.click('.panel-close');

  // ---- 6b. the roster: windowed list, portraits, citizen cards ------------
  await page.click('.nav-btn[data-panel="population"]');
  await page.waitForSelector('.roster-row', { timeout: 4000 });
  const roster = await page.evaluate(() => {
    const rows = document.querySelectorAll('.roster-row');
    const total = window.DEEPWATER.store.state.citizenIds.length;
    const portraits = document.querySelectorAll('.roster-row .portrait-sm');
    // A portrait that drew nothing is a blank canvas; sample one for pixels.
    let inked = 0;
    if (portraits[0]) {
      const d = portraits[0].getContext('2d').getImageData(0, 0, portraits[0].width, portraits[0].height).data;
      const seen = new Set();
      for (let i = 0; i < d.length; i += 4) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
      inked = seen.size;
    }
    return { rendered: rows.length, total, portraits: portraits.length, colours: inked };
  });
  if (roster.rendered === 0) fail('roster rendered no rows');
  else if (roster.rendered >= roster.total) {
    fail(`roster rendered all ${roster.rendered} rows — the list is not windowed`);
  } else {
    ok(`roster windows ${roster.rendered} of ${roster.total} rows`);
  }
  if (roster.colours < 4) fail(`portraits look blank (${roster.colours} colours)`);
  else ok(`procedural portraits drawing (${roster.colours} distinct colours)`);

  await page.click('.roster-row');
  await page.waitForSelector('.modal .card-name', { timeout: 4000 });
  const card = await page.evaluate(() => {
    const m = document.querySelector('.modal');
    return {
      name: m.querySelector('.card-name')?.textContent,
      sub: m.querySelector('.card-sub')?.textContent,
      skills: m.querySelectorAll('.skill-row').length,
      stats: m.querySelectorAll('.stat-pip').length,
      sections: [...m.querySelectorAll('.section-label')].map((n) => n.textContent),
    };
  });
  if (card.skills !== 7) fail(`citizen card shows ${card.skills} skills, expected 7`);
  if (card.stats !== 5) fail(`citizen card shows ${card.stats} attributes, expected 5`);
  if (!/\w+ \w+/.test(card.name || '')) fail(`citizen card name looks wrong: "${card.name}"`);
  else ok(`citizen card: ${card.name} — ${card.sub}`);
  if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, 'citizen-card.png') });
  await page.click('.modal-foot .btn');

  // Filters must actually filter.
  const filtered = await page.evaluate(() => {
    // Somebody has to be idle for there to be a list, and in some silos nobody is.
    const { store } = window.DEEPWATER;
    const busy = store.state.citizenIds.map((id) => store.state.citizens[id]).find((c) => c.job && c.squadId == null);
    if (busy) store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: busy.id, roomId: null });
    const chips = [...document.querySelectorAll('.chip-row .chip')];
    const idle = chips.find((c) => c.textContent === 'Idle');
    idle.click();
    return new Promise((res) =>
      setTimeout(() => {
        const subs = [...document.querySelectorAll('.roster-sub')].map((n) => n.textContent);
        res({ count: subs.length, allUnassigned: subs.every((s) => s === 'No post') });
      }, 120)
    );
  });
  if (!filtered.count) fail('the Idle filter returned nothing at all');
  else if (!filtered.allUnassigned) fail('the Idle filter let posted residents through');
  else ok(`roster filters correctly (${filtered.count} idle rows, all unassigned)`);
  if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, 'roster.png') });
  await page.click('.panel-close');

  // ---- 6c. levels panel, and a refit from start to finish -----------------
  await page.click('.nav-btn[data-panel="build"]');
  await page.waitForSelector('.city-level', { timeout: 4000 });
  const next = await page.evaluate(() => ({
    title: document.querySelector('.city-level-name')?.textContent || '',
    rooms: document.querySelector('.city-level-rooms')?.textContent || '',
    bays: document.querySelectorAll('.city-level .city-bay').length,
    buttons: [...document.querySelectorAll('.city-level button')].map((b) => b.textContent),
  }));
  if (next.bays !== BAL.silo.slotsPerFloor || !next.rooms) fail(`the next level shows ${next.bays} bays and "${next.rooms}"`);
  else if (next.buttons.length !== 1 || !/Open level \d+.*scrap/.test(next.buttons[0])) fail(`the next level offers ${JSON.stringify(next.buttons)}, not one button with a price`);
  else ok(`Levels leads with the next seal: ${next.title}, ${next.rooms}, "${next.buttons[0]}"`);
  if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, 'levels.png') });
  await page.click('.panel-close');

  const refit = await page.evaluate(async () => {
    const { store, shell } = window.DEEPWATER;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const depot = Object.values(store.state.silo.rooms).find((r) => r.type === 'storage_depot' && r.floor === 1);
    shell.onOpenRoom(depot.id);
    await wait(80);
    document.querySelector('.modal .city-refit').click();
    await wait(80);
    // One bay, so it does not put every idle hand to work: the roster is read next.
    document.querySelector('.city-width-n').click();
    await wait(80);
    const rows = () => [...document.querySelectorAll('.city-option')];
    const short = rows().length;
    const priced = rows().filter((r) => /\d/.test(r.querySelector('.city-price')?.textContent || '')).length;
    document.querySelector('.city-all').click();
    await wait(80);
    const locked = rows().filter((r) => r.classList.contains('locked'));
    const mute = locked.filter((r) => !r.querySelector('.city-why')?.textContent).length;
    const pick = rows()[1];
    pick.click();
    await wait(80);
    const go = document.querySelector('.city-sheet .city-go');
    const label = go.textContent;
    const had = store.state.resources.scrap;
    go.click();
    await wait(80);
    const built = Object.values(store.state.silo.rooms).find((r) => r.floor === 1 && r.buildingUntilCycle);
    return { short, priced, all: rows().length, locked: locked.length, mute, label, name: pick.querySelector('.city-option-name')?.firstChild.textContent, paid: had - store.state.resources.scrap, built: built?.type, sheet: !!document.querySelector('.city-sheet') };
  });
  const price = Number(/(\d+) scrap/.exec(refit.label)?.[1]);
  if (refit.short < 5 || refit.short > 6 || refit.priced !== refit.short) fail(`the refit sheet opens on ${refit.short} rooms, ${refit.priced} of them priced`);
  else if (!refit.locked || refit.mute) fail(`${refit.locked} rooms are locked and ${refit.mute} do not say why`);
  else if (!refit.built || refit.sheet || refit.paid !== price) fail(`"${refit.label}" built ${refit.built} for ${refit.paid} scrap`);
  else ok(`a depot on floor 1 refitted from its card: "${refit.label}", ${refit.paid} scrap paid`);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(120);

  // ---- 6d. research panel -------------------------------------------------
  // The panel is locked until a Laboratory exists — nothing else in the silo
  // produces research points. Verify the lock, then satisfy it.
  const lockedBefore = await page.evaluate(
    () => document.querySelector('.nav-btn[data-panel="research"]').disabled
  );
  if (!lockedBefore) fail('research was reachable with no Laboratory built');
  else ok('research is locked until a Laboratory exists, and says why');

  await page.evaluate(async () => {
    const { store, game } = window.DEEPWATER;
    // Placed, not built. The silo has no construction any more — every level
    // was fitted out by the builders and is standing behind its seal — so the
    // way a player gets a Laboratory is to open a Technical Level and restore
    // the one on it. That is seven openings from the start, which is a fine
    // game and a terrible fixture, so this puts one on an open floor directly.
    // Opened and commissioned, which is the only route there is. There are no
    // spare bays to place one into either — every level in the silo arrives
    // furnished, so a floor with a free slot does not exist.
    const { manifestFor } = await import('./src/data/sections.js');
    let target = null;
    for (let n = 1; n <= 40 && !target; n++) {
      if (manifestFor(n).some((r) => r.type === 'laboratory')) target = n;
    }
    if (!target) throw new Error('browser fixture: no Technical Level in the first forty floors');
    for (let n = store.state.silo.floors.filter((f) => f.excavated).length + 1; n <= target; n++) {
      store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: n, outcome: {}, manifest: manifestFor(n) });
    }
    const lab = Object.values(store.state.silo.rooms).find((r) => r.type === 'laboratory');
    store.dispatch({ type: 'ROOM_PATCH', id: lab.id, patch: { found: false, condition: 100, powered: true } });
    game.runCycles(1);
  });
  await page.waitForTimeout(300);

  await page.click('.nav-btn[data-panel="research"]');
  await page.waitForSelector('.node-row', { timeout: 4000 });
  const tree = await page.evaluate(() => {
    const branches = document.querySelectorAll('.tabs .tab').length;
    const nodes = [...document.querySelectorAll('.node-row')];
    return {
      branches,
      nodes: nodes.length,
      startable: nodes.filter((n) => !n.classList.contains('locked') && !n.disabled).length,
      // Nodes gated on wasteland material must say so in toxin, not just grey.
      artifactGated: document.querySelectorAll('.node-why.rad').length,
    };
  });
  if (tree.branches !== 6) fail(`research shows ${tree.branches} branches, expected 6`);
  if (tree.nodes === 0) fail('research branch rendered no nodes');
  ok(`research tree: ${tree.branches} branches, ${tree.nodes} nodes in view, ${tree.startable} startable`);

  const started = await page.evaluate(async () => {
    const { store } = window.DEEPWATER;
    const node = [...document.querySelectorAll('.node-row')].find(
      (n) => !n.classList.contains('locked') && !n.disabled
    );
    if (!node) return { ok: false, why: 'nothing startable' };
    node.click();
    await new Promise((r) => setTimeout(r, 150));
    const begin = [...document.querySelectorAll('.modal-foot .btn')].find((b) => b.textContent === 'Begin');
    if (!begin) return { ok: false, why: 'no Begin button' };
    begin.click();
    await new Promise((r) => setTimeout(r, 150));
    return { ok: !!store.state.research.active, id: store.state.research.active?.id };
  });
  if (!started.ok) fail(`could not start research: ${started.why}`);
  else ok(`started research from the panel (${started.id})`);

  // The artifact gate has to be legible from the tree itself, before the
  // player has ever launched an expedition — that's what makes "the tech
  // tree pulls you outside" a visible rule rather than a design note.
  const gateVisible = await page.evaluate(async () => {
    const tabs = [...document.querySelectorAll('.tabs .tab')];
    const surface = tabs.find((t) => t.textContent.includes('Surface'));
    surface?.click();
    await new Promise((r) => setTimeout(r, 220));
    const chips = [...document.querySelectorAll('.node-meta .chip.rad')];
    // And the panel should say plainly that no research substitutes for it.
    const prose = [...document.querySelectorAll('.note')].map((n) => n.textContent).join(' ');
    return {
      chips: chips.length,
      first: chips[0]?.textContent || '',
      mentionsWasteland: /wasteland|another silo|recovered/i.test(prose),
    };
  });
  if (!gateVisible.chips) {
    fail('no research node visibly gated on recovered material — the tree does not pull the player outside');
  } else if (!gateVisible.mentionsWasteland) {
    fail('artifact gates are shown but never explained');
  } else {
    ok(`artifact gates visible on ${gateVisible.chips} nodes (e.g. "${gateVisible.first}") and explained`);
  }
  if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, 'research.png') });
  await page.click('.panel-close');

  await page.click('.nav-btn[data-panel="log"]');
  await page.waitForSelector('.log-entry', { timeout: 4000 });
  ok('log panel renders entries');

  // The three ways out, shown as progress rather than as a walkthrough.
  await page.click('.tabs .tab:last-child');
  await page.waitForSelector('.ending-row', { timeout: 4000 });
  const ends = await page.$$eval('.ending-row', (rows) =>
    rows.map((r) => r.querySelector('.k')?.textContent + ' ' + r.querySelector('.v')?.textContent)
  );
  if (ends.length !== 3) fail(`expected 3 endings in the log panel, found ${ends.length}`);
  else ok(`ending progress listed: ${ends.join(', ')}`);
  await page.click('.panel-close');

  // ---- 6a2. Escape dismisses the innermost thing --------------------------
  // It used to close the panel and strand the dialog on top of it, which left
  // a keyboard user with no way to dismiss a citizen card at all.
  await page.click('.nav-btn[data-panel="population"]');
  await page.click('.roster-controls .chip:text-is("All")').catch(() => page.click('text="All"'));
  await page.waitForSelector('.roster-row', { timeout: 4000 });
  await page.click('.roster-row');
  await page.waitForSelector('.modal', { timeout: 4000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal', { state: 'detached', timeout: 4000 });
  const afterEsc = await page.evaluate(() => ({
    modal: !!document.querySelector('.modal'),
    panel: !document.getElementById('panel-host').hidden,
  }));
  if (afterEsc.modal) fail('Escape did not close the dialog');
  else if (!afterEsc.panel) fail('Escape closed the panel out from under the dialog');
  else ok('Escape closes the dialog and leaves the panel open');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('panel-host').hidden, { timeout: 4000 });
  ok('a second Escape closes the panel');

  // ---- 6a3. the surface grows with the silo -------------------------------
  // Placed here rather than beside the first-morning check because it has to
  // complete research to prove the point, and an earlier assertion depends on
  // research being untouched.
  await page.evaluate(() => {
    const { store } = window.DEEPWATER;
    for (const id of ['antibiotics', 'radio_range_1', 'env_suit_1']) {
      store.dispatch({ type: 'RESEARCH_COMPLETE', id });
    }
    store.dispatch({ type: 'RADIO_TIER', tier: 1 });
    store.dispatch({ type: 'SQUAD_CREATE', name: 'Bell' });
  });
  await page.waitForTimeout(400);
  const later = await page.evaluate(() => ({
    resources: [...document.querySelectorAll('.res')].filter((n) => !n.hidden).length,
    panels: [...document.querySelectorAll('.nav-btn')].filter((n) => !n.hidden).length,
  }));
  if (later.panels <= firstLook.panels) {
    fail(`panels did not appear as the silo grew (${firstLook.panels} -> ${later.panels})`);
  } else {
    ok(`surface grows with the silo: ${firstLook.panels} panels -> ${later.panels}, ` +
       `${firstLook.resources} counters -> ${later.resources}`);
  }

  // ---- 6b. a scripted crisis stops the clock and puts its prose up --------
  await page.evaluate(async () => {
    const { store } = window.DEEPWATER;
    const { raise } = await import('/src/sim/decisions.js');
    store.dispatch({ type: 'SETTING_SET', settings: { speed: 1 } });
    store.dispatchAll(raise(store.state, 'crisis_first_blight', { food: 40 }));
  });
  await page.waitForSelector('.decision-title', { timeout: 4000 });
  const crisis = await page.evaluate(async () => {
    const { store } = window.DEEPWATER;
    const before = store.state.clock.tick;
    await new Promise((r) => setTimeout(r, 1200));
    return {
      headline: document.querySelector('.decision-title')?.textContent || '',
      options: document.querySelectorAll('.decision-option').length,
      ran: store.state.clock.tick - before,
    };
  });
  if (!crisis.headline || crisis.options < 2) fail('the crisis has no words or no choices');
  else if (crisis.ran !== 0) fail('a crisis did not stop the clock');
  else ok(`crisis takes the screen and pauses: "${crisis.headline}", ${crisis.options} ways out`);
  await page.click('.decision-option');

  // Two in the same shift. A card that opens by itself takes no notice of a
  // thumb already on its way down, the second waits for the first, and the
  // clock waits for both.
  await page.waitForTimeout(100);
  const pair = await page.evaluate(async (settle) => {
    const { store, game } = window.DEEPWATER;
    const { raise } = await import('/src/sim/decisions.js');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const look = () => ({
      cards: document.querySelectorAll('.decision').length,
      title: document.querySelector('.decision-title')?.textContent,
      asked: store.state.decisions.open.filter((d) => /tithe|blight/.test(d.kind)).length,
      held: game.loop.held,
    });
    const tap = () => document.querySelector('.decision-option:not([disabled])').click();
    const seen = [];
    store.dispatchAll([...raise(store.state, 'crisis_first_blight', { food: 40 }), ...raise(store.state, 'tithe')]);
    await wait(30);
    tap();
    seen.push(look());
    for (let i = 0; i < 2; i++) {
      await wait(settle + 200);
      tap();
      await wait(30);
      seen.push(look());
    }
    return seen;
  }, BAL.legibility.cardSettleMs);
  const [early, one, both] = pair;
  if (early.cards !== 1 || early.asked !== 2) fail(`a tap as the card opened answered it: ${JSON.stringify(early)}`);
  else if (one.cards !== 1 || one.asked !== 1 || one.title === early.title || !one.held) fail(`the second question did not wait for the first: ${JSON.stringify(one)}`);
  else if (both.cards || both.asked || both.held) fail(`the clock did not start again after the last question: ${JSON.stringify(both)}`);
  else ok('two urgent questions come one at a time, ignore a tap too soon, and hold the clock until the last');

  // ---- 7. tapping a room opens the room panel -----------------------------
  const roomPoint = await page.evaluate(() => {
    const { renderer, store } = window.DEEPWATER;
    const room = Object.values(store.state.silo.rooms)[0];
    renderer.focusRoom(room, true);
    renderer.render(16);
    const rect = renderer.canvas.getBoundingClientRect();
    // Convert the room's world position back to client coords.
    const SLOT_W = 64, FLOOR_H = 48;
    const wx = (room.slot + room.width / 2) * SLOT_W;
    const wy = (room.floor - 1) * FLOOR_H + FLOOR_H / 2;
    return {
      x: rect.left + rect.width / 2 + (wx - renderer.camX) * renderer.scale,
      y: rect.top + (wy - renderer.camY) * renderer.scale,
      type: room.type,
    };
  });
  await page.mouse.click(roomPoint.x, roomPoint.y);
  await page.waitForSelector('.modal', { timeout: 4000 });
  const modalTitle = await page.locator('.modal .panel-title').textContent();
  // A room's card says which floor it is on along the bottom; a citizen card is
  // a person. They were told apart by neither until the living became tappable and
  // this check started opening somebody's card and calling it a room.
  if (!(await page.locator('.modal .city-where').count())) {
    fail(`tapping a room opened "${modalTitle}", which is not a room — a citizen standing in the ` +
      'bay took the tap meant for it');
  } else {
    ok(`tapping a room opens its panel ("${modalTitle}")`);
  }

  // And a person, ahead of the room they are standing in.
  //
  // The cross-section answered to a room and to a grave: you could tap
  // somebody's death marker and be told their name and what killed them, and
  // you could not tap the person beside it. Everyone alive was scenery, which
  // is most of "the characters feel lifeless" — the game builds a card with a
  // portrait, traits, relationships and a written history, and the only way to
  // it was a list two taps deep in another panel. Measured over five 300-day
  // campaigns: 647 living citizens, every one carrying a history, 1183 written
  // lines between them, and that card the only reader.
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(200);
  // A day, so the silo has an off shift and somebody is between floors.
  await page.evaluate(() => window.DEEPWATER.game.runDays(1));
  await page.waitForTimeout(200);
  const people = await page.evaluate(async () => {
    const m = await import('./src/render/citizens.js');
    const { BAL } = await import('./src/config/balance.js');
    const r = window.DEEPWATER.renderer;
    const s2 = window.DEEPWATER.store.state;
    const list = m.citizensInView(s2, r);
    if (!list.length) return null;

    // The hit test itself, on every drawn person: asked at their own feet, it
    // has to answer with them. Deterministic, unlike a tap — which depends on
    // somebody happening to be off shift at that second.
    let missed = 0;
    for (const q of list) {
      const found = m.citizenAt(s2, q.x, q.y - 7, r);
      if (!found) missed++;
    }

    // And a real tap, when there is somebody a tap can reach: a bay belongs to
    // its room, so this is the stair, a corridor, an idle floor — where the
    // off-shift half of the silo is, and the half that had no way to be
    // reached at all before.
    const rect = document.getElementById('silo-canvas').getBoundingClientRect();
    const free = list.find((q) => {
      const floor = s2.silo.floors[Math.floor(q.y / BAL.render.floorHeight)];
      const slot = Math.floor(q.x / 64);
      const onStair = q.stair && Math.abs(q.x - 192) <= BAL.render.stairWidth / 2;
      if (floor && floor.slots[slot] && !onStair) return false;
      const at = document.elementFromPoint(rect.left + rect.width / 2 + (q.x - r.camX) * r.scale, rect.top + (q.y - 7 - r.camY) * r.scale);
      return at?.id === 'silo-canvas'; // not under a message or a button
    });
    return {
      drawn: list.length,
      missed,
      free: free && {
        name: `${free.c.firstName} ${free.c.lastName}`,
        x: rect.left + rect.width / 2 + (free.x - r.camX) * r.scale,
        y: rect.top + (free.y - 7 - r.camY) * r.scale,
      },
    };
  });
  if (!people) {
    fail('nobody is drawn on the cross-section, so tapping a person cannot be checked');
  } else if (people.missed) {
    fail(`${people.missed} of ${people.drawn} people on screen cannot be found by the hit test at ` +
      'their own position — the living are still untouchable');
  } else {
    let tapped = null;
    if (people.free) {
      await page.mouse.click(people.free.x, people.free.y);
      await page.waitForTimeout(400);
      tapped = await page.evaluate(() => document.querySelector('.modal .panel-title')?.textContent || null);
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(150);
    }
    if (people.free && !tapped) {
      fail(`tapping ${people.free.name}, who has no room under them, opened nothing`);
    } else if (tapped && !tapped.includes(people.free.name.split(' ')[0])) {
      fail(`tapping ${people.free.name} opened "${tapped}" instead`);
    } else if (tapped) {
      ok(`the living can be touched: all ${people.drawn} are findable, and tapping one opened "${tapped}"`);
    } else {
      ok(`the living can be touched: all ${people.drawn} on screen are findable by the hit test ` +
        '(nobody was outside a bay this second, so the tap itself went unchecked)');
    }
  }

  // Put the room panel back: the section below is mid-conversation with it, and
  // this check borrowed the screen.
  await page.mouse.click(roomPoint.x, roomPoint.y);
  await page.waitForSelector('.modal', { timeout: 4000 });

  // And the panel opens on something to *do*, above the fold.
  //
  // Every verb it offers already existed — repair, upgrade, crew, strip — and
  // every one sat below a screen of readout, so tapping a room gave a report
  // and left the acting to whoever scrolled. That is most of what "it feels
  // like a sit and wait game" is: the game was mostly read. Measured against
  // the scroller's own height rather than a pixel constant, because the panel
  // is a different height on every room.
  const acts = await page.evaluate(() => {
    const row = document.querySelector('.modal .room-acts');
    if (!row) return { row: false };
    const scroller = document.querySelector('.modal .modal-body');
    const r = row.getBoundingClientRect();
    const s2 = scroller ? scroller.getBoundingClientRect() : r;
    return {
      row: true,
      buttons: [...row.querySelectorAll('button')].map((b) => b.textContent.trim()),
      enabled: [...row.querySelectorAll('button:not([disabled])')].length,
      primaries: row.querySelectorAll('button.primary').length,
      // Wholly inside the visible part of the scroller, with no scrolling.
      visible: r.top >= s2.top - 1 && r.bottom <= s2.bottom + 1,
      titled: [...row.querySelectorAll('button')].every((b) => !!b.title),
    };
  });
  if (!acts.row) {
    fail('the room panel offers no action row, so every verb is still below a screen of readout');
  } else if (!acts.visible) {
    fail('the room panel\'s actions are below the fold — a player has to scroll before they can act');
  } else if (acts.primaries > 1) {
    fail(`${acts.primaries} actions are styled primary at once; a row of three loud buttons is a row of none`);
  } else if (!acts.titled) {
    fail('an action in the room panel carries no price or reason, so it is a button with a secret');
  } else {
    ok(`the room panel leads with what to do: ${acts.buttons.join(', ')} (${acts.enabled} available)`);
  }
  if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, 'room-panel.png') });
  await page.click('.modal-foot .btn');

  if (SHOTS) {
    await page.screenshot({ path: join(SHOT_DIR, 'silo-view.png') });
    console.log(`  screenshots → ${SHOT_DIR}`);
  }

  // ---- 7b. the four things a player reported about handling ---------------
  //
  // All four came back from a session on a real phone and none of them were
  // things the suite could have asked about, because none of them are about
  // what the game computes — they are about what it feels like under a thumb.
  // Asserted here because this is the only file with a real browser, a real
  // frame loop and a real finger.
  {
    // The panel rebuilt itself wholesale every 500ms whether anything had
    // changed or not, which is the flicker; and it restored exactly one scroll
    // position, `.panel-body`'s, so a horizontal strip of filters
    // was yanked back to the left twice a second. That reads as the
    // list refusing to scroll, and it is what "it keeps getting stuck" was.
    // Whatever the section above left open, closed — a room panel sits over
    // the navbar and swallows the tap that opens People.
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(120);
    }
    await page.click('.nav-btn[data-panel="build"]').catch(() => {});
    await page.waitForSelector('.city-level', { timeout: 5000 });
    const idle = await page.evaluate(async () => {
      let swaps = 0;
      const obs = new MutationObserver((ms) => { for (const m of ms) if (m.removedNodes.length) swaps++; });
      obs.observe(document.getElementById('panel-host'), { childList: true });
      await new Promise((r) => setTimeout(r, 2400));
      obs.disconnect();
      return swaps;
    });
    await page.click('.nav-btn[data-panel="population"]').catch(() => {});
    const catUp = await page
      .waitForSelector('.chip-row', { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (!catUp) fail('the People panel would not open, so none of the handling checks below ran');
    else {
    const churn = await page.evaluate(async () => {
      const host = document.querySelector('.chip-row').closest('#panel, .panel, div');
      const root = document.getElementById('panel-host') || host?.parentElement || document.body;
      let swaps = 0;
      const obs = new MutationObserver((ms) => { for (const m of ms) if (m.removedNodes.length) swaps++; });
      obs.observe(root, { childList: true });
      // Whichever strip of chips is too wide for the phone, pushed as far as it goes.
      const strips = () => [...document.querySelectorAll('.chip-row')];
      const at = strips().findIndex((n) => n.scrollWidth > n.clientWidth);
      if (at >= 0) strips()[at].scrollLeft = 999;
      const want = strips()[at]?.scrollLeft || 0;
      const idleSwaps = swaps;
      // Now cause a real one. An idle panel that never rebuilds proves nothing
      // about whether a rebuild keeps the player's place — and a forced render
      // will not do it either, because an identical tree is correctly skipped.
      // Picking a category is the genuine article: it changes which rows are
      // listed, so the panel really is replaced, and it is the exact gesture
      // that was reported as getting stuck.
      const chips = document.querySelectorAll('.chip-row .chip');
      chips[chips.length - 1]?.click();
      await new Promise((r) => setTimeout(r, 120));
      obs.disconnect();
      return {
        forced: swaps > idleSwaps,
        want,
        kept: strips()[at]?.scrollLeft ?? -1,
      };
    });
    if (idle > 2) {
      fail(`the panel replaced its own DOM ${idle} times in 2.4 idle seconds — that is the flicker`);
    } else if (!churn.forced) {
      fail('forcing a render did not rebuild the panel, so nothing here tests whether a rebuild ' +
        'keeps the player\'s place');
    } else if (!churn.want || churn.kept !== churn.want) {
      fail(`the filter strip was scrolled to ${churn.want} and a rebuild put it back at ` +
        `${churn.kept} — the player's place is thrown away, which reads as the list refusing ` +
        'to scroll');
    } else {
      ok(`an idle panel rebuilds ${idle} times in 2.4s, and a forced rebuild keeps the ` +
        'sideways scroll');
    }

    await page.keyboard.press('Escape').catch(() => {});

    // The people walk at the silo's speed, not the wall clock's. The renderer
    // was handed real milliseconds while the sim advanced by `dt * speed`, so
    // turning the clock up made the numbers race and left the silo strolling.
    //
    // Driven through `game.frame` rather than by setting a speed and holding a
    // stopwatch. A stopwatch was tried and is not reliable here: `on('crisis')`
    // pauses the silo and restores the speed it captured, crises fire while the
    // suite is running, and the measurement came back 1x with the loop reading
    // 1 — a real property of this fixture and nothing to do with the renderer.
    // One frame with the two clocks visibly different says the thing exactly.
    const clocks = await page.evaluate(() => {
      const r = window.DEEPWATER.renderer, g = window.DEEPWATER.game;
      const t0 = r.time, w0 = r.worldTime;
      // Through the Loop's own hook, not `game.frame` — the wiring that was
      // broken is the arrow between them, and calling `frame` directly steps
      // over exactly the line that was wrong.
      g.loop.onFrame(16, 64); // one 16ms frame of a silo running at 4x
      return { real: Math.round(r.time - t0), world: Math.round(r.worldTime - w0) };
    });
    if (clocks.world !== 64) {
      fail(`a 16ms frame at 4x advanced the silo's clock by ${clocks.world}ms — the renderer is ` +
        'still being handed wall-clock time, so the people do not move faster when the clock is ' +
        'turned up');
    } else if (clocks.real !== 16) {
      fail(`the same frame moved the interface clock by ${clocks.real}ms rather than 16 — the ` +
        'placement pulse and the lamp flicker would race with the game speed');
    } else {
      ok('the people run on the silo\'s clock and the interface runs on the wall clock ' +
        `(one 16ms frame at 4x: ${clocks.world}ms of silo, ${clocks.real}ms of interface)`);
    }

    // And there is a way to get closer. A citizen is twelve pixels tall on a
    // phone; without this every frame of baked art is too small to look at.
    const zoom = await page.evaluate(async () => {
      const r = window.DEEPWATER.renderer;
      const go = document.getElementById('btn-view');
      const settle = async () => { while (r.glide) await new Promise((f) => requestAnimationFrame(f)); return r.scale; };
      const before = r.scale;
      const close = r.isClose;
      go?.click();
      const after = await settle();
      go?.click();
      return { before, close, after, back: await settle(), whole: r.fitScale, button: !!go };
    });
    if (!zoom.button) fail('there is no view button on the cross-section');
    else if (!zoom.close) fail(`a silo opens standing back, at ${zoom.before}`);
    else if (!(zoom.after < zoom.before)) fail(`stepping back left the scale at ${zoom.after} from ${zoom.before}`);
    else if (Math.abs(zoom.back - zoom.before) > 0.001) fail(`stepping back and in again left the scale at ${zoom.back}, not ${zoom.before}`);
    else ok(`one button steps back and in: ${zoom.before.toFixed(2)} to ${zoom.after.toFixed(2)} and back`);
    }
  }

  // ---- 8. service worker installs -----------------------------------------
  const swState = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return 'none';
    await navigator.serviceWorker.ready;
    return reg.active ? 'active' : reg.installing ? 'installing' : 'waiting';
  });
  if (swState !== 'active') fail(`service worker is "${swState}", expected active`);
  else ok('service worker installed and active');

  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    if (!keys.length) return 0;
    const c = await caches.open(keys[0]);
    return (await c.keys()).length;
  });
  if (cached < 20) fail(`only ${cached} entries precached — offline boot will fail`);
  else ok(`${cached} entries precached`);

  // ---- 9. THE Phase 0 criterion: loads and plays fully offline -------------
  await context.setOffline(true);
  const offlinePage = await context.newPage();
  const offlineErrors = [];
  offlinePage.on('pageerror', (e) => offlineErrors.push(e.message));
  await offlinePage.goto(BASE, { waitUntil: 'load' });
  // The title screen has to come up offline too — it is served from the
  // precache like everything else, and it is the only way in.
  await enterSilo(offlinePage);
  await offlinePage.waitForSelector('#app:not([hidden])', { timeout: 15000 });
  await offlinePage.waitForFunction(() => !!window.DEEPWATER, { timeout: 15000 });

  const pack = await offlinePage.evaluate(() => fetch('./assets/rooms/generator_hall.pack').then((r) => r.ok, () => false));
  if (!pack) fail('no room pictures with the network disabled'); else ok('room pictures are there with the network disabled');

  const offlineSnap = await offlinePage.evaluate(() => {
    const { store, game } = window.DEEPWATER;
    game.runCycles(5);
    const s = store.state;
    return { pop: s.citizenIds.length, cycle: s.clock.cycle, rooms: Object.keys(s.silo.rooms).length };
  });
  // One silo in twelve loses somebody to old age by the fourth day.
  if (offlineSnap.pop < BAL.citizens.startPopulation - 2 || offlineSnap.cycle < 5) {
    fail(`offline boot degraded: ${JSON.stringify(offlineSnap)}`);
  } else {
    ok(`loads and plays with the network disabled (${offlineSnap.cycle} cycles run offline)`);
  }
  if (offlineErrors.length) fail(`errors on offline boot: ${offlineErrors.join(', ')}`);
  if (SHOTS) await offlinePage.screenshot({ path: join(SHOT_DIR, 'offline.png') });
  await context.setOffline(false);

  // ---- 10. persistence: IndexedDB round-trip ------------------------------
  const saved = await page.evaluate(async () => {
    const { store, autosave, game, shell } = window.DEEPWATER;
    shell.setSpeed(0); // or a shift can go by between writing the number and saving it
    game.runDays(2);
    store.state.__marker = 'round-trip'; // stripped on save; must not persist
    store.state.resources.scrap = 777;
    const summary = await autosave.saveNow('test');
    return { summary, day: store.state.clock.day, pop: store.state.citizenIds.length };
  });
  if (!saved.summary) fail('autosave returned no summary — the save did not land');
  else ok(`autosave wrote slot 0 (day ${saved.summary.day}, ${saved.summary.population} residents)`);

  const reloaded = await page.evaluate(async () => {
    const { loadGame } = await import('./src/core/save.js');
    const rec = await loadGame(0);
    return {
      found: !!rec,
      day: rec?.state.clock.day,
      pop: rec?.state.citizenIds.length,
      scrap: rec?.state.resources.scrap,
      chitsCap: rec?.state.caps.chits,
      stripped: rec?.state.__marker === undefined,
      usedBackup: rec?.usedBackup,
    };
  });
  if (!reloaded.found) fail('save did not come back out of IndexedDB');
  else if (reloaded.day !== saved.day || reloaded.pop !== saved.pop) {
    fail(`save round-trip changed the silo: ${JSON.stringify(reloaded)} vs ${JSON.stringify(saved)}`);
  } else if (Math.round(reloaded.scrap) !== 777) {
    fail(`resources did not survive the round-trip (scrap ${reloaded.scrap})`);
  } else if (reloaded.chitsCap !== Infinity) {
    fail(`the uncapped chits cap did not survive IndexedDB (got ${reloaded.chitsCap})`);
  } else if (!reloaded.stripped) {
    fail('transient __ fields were written to the save');
  } else {
    ok('IndexedDB round-trip is lossless (Infinity caps survive, transients stripped)');
  }

  // ---- 11. nothing happens while the game is shut ---------------------------
  //
  // Backdate the save by an hour, then come back the way a player does. The
  // silo has to be on the shift it was left on, with nothing in the way.
  const left = await page.evaluate(async () => {
    const { store, autosave, shell } = window.DEEPWATER;
    shell.setSpeed(1);
    await autosave.saveNow('backdate');
    const db = await new Promise((res) => {
      const r = indexedDB.open('deepwater', 1);
      r.onsuccess = () => res(r.result);
    });
    return new Promise((res) => {
      const saves = db.transaction('saves', 'readwrite').objectStore('saves');
      const get = saves.get('slot:0');
      get.onsuccess = () => {
        const rec = get.result;
        rec.state.meta.lastSaveTs = Date.now() - 60 * 60 * 1000;
        saves.put(rec).onsuccess = () => res({ cycle: rec.state.clock.cycle, people: rec.state.citizenIds.length });
      };
    });
  });

  const returning = await context.newPage();
  const returnErrors = [];
  returning.on('pageerror', (e) => returnErrors.push(e.message));
  await returning.goto(BASE, { waitUntil: 'load' });
  // A returning player's title screen offers the silo back by name, with the
  // day and the headcount on the button — the point of the screen for anybody
  // who is not launching it for the first time.
  const cont = await returning.waitForSelector('#title-primary:not([disabled])', { timeout: 20000 })
    .then(() =>
      returning.evaluate(() => ({
        label: document.querySelector('#title-primary .title-btn-label')?.textContent,
        sub: document.querySelector('#title-primary .title-btn-sub')?.textContent,
      }))
    );
  if (cont.label !== 'Continue') fail(`a save exists but the title offers "${cont.label}"`);
  else if (!/Day \d+ · \d+ resident/.test(cont.sub || '')) {
    fail(`Continue does not say what it is continuing: "${cont.sub}"`);
  } else ok(`title offers the save back: "${cont.label} — ${cont.sub}"`);
  await enterSilo(returning);
  await returning.waitForTimeout(600);
  const back = await returning.evaluate(() => ({
    cycle: window.DEEPWATER.store.state.clock.cycle,
    people: window.DEEPWATER.store.state.citizenIds.length,
    report: !!document.querySelector('.report'),
  }));
  if (returnErrors.length) fail(`errors on coming back: ${returnErrors.join(', ')}`);
  else if (back.cycle - left.cycle > 1 || back.people !== left.people) {
    fail(`an hour away moved the silo: shift ${left.cycle} to ${back.cycle}, ${left.people} to ${back.people} people`);
  } else if (back.report) fail('coming back put a report in the way');
  else ok(`an hour away changes nothing: still shift ${back.cycle}, ${back.people} people`);
  await returning.close();

  // Everybody has a face of their own, in the clothes of the job they hold,
  // and it is the same face on the card as in the list.
  {
    const faces = await page.evaluate(async () => {
      const p = await import('./src/render/portraits.js');
      const st = window.DEEPWATER.store.state;
      const read = (c, px) => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 48;
        const cx = cv.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingQuality = 'high';
        cx.drawImage(p.facePortrait(c, px, st), 0, 0, 48, 48);
        return cx.getImageData(0, 0, 48, 48).data;
      };
      const apart = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += Math.abs(a[i] - b[i]); return n / a.length; };
      const people = Object.values(st.citizens).filter((c) => c.status !== 'dead');
      const roles = new Set();
      const list = people.map((c) => {
        roles.add(p.roleOf(c, st));
        return read(c, 32);
      });
      const twins = [];
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (apart(list[i], list[j]) < 2) twins.push(`${people[i].id} and ${people[j].id}`);
      // Drawn at another size the lines fall differently, so ask whose it is most like.
      const cards = people.map((c) => read(c, 104));
      const strangers = people.filter((c, i) => cards.some((_, j) => j !== i && apart(list[i], cards[j]) <= apart(list[i], cards[i]))).map((c) => c.id);
      return { people: people.length, twins, strangers, roles: [...roles].sort() };
    });
    if (faces.twins.length) fail(`${faces.twins.length} pairs of people have the same face (${faces.twins[0]})`);
    else if (faces.strangers.length) fail(`the face on the card is somebody else's in the list (${faces.strangers.join(', ')})`);
    else if (!faces.roles.some((r) => ['farmer', 'mechanic', 'engineer', 'medic', 'deputy', 'militia', 'scientist'].includes(r))) fail(`everybody in the lists is dressed as ${faces.roles.join('/')}: no job has reached a portrait`);
    else ok(`${faces.people} people, no two alike, across ${faces.roles.length} kinds of clothes (${faces.roles.join(', ')}); card and list agree`);
  }

  // Every picture a question, a warning or a menu can show, drawn for real.
  {
    const blank = await page.evaluate(async () => {
      const [{ sceneFor, foe, thumb }, { ROOMS }, { ENEMIES }] = await Promise.all([import('./src/ui/cityParts.js'), import('./src/data/rooms.js'), import('./src/data/encounters.js')]);
      const host = document.body.appendChild(document.createElement('div')), bad = [];
      const things = [['skyline', () => sceneFor('skyline')]];
      for (const id of Object.keys(ROOMS)) things.push([`room ${id}`, () => sceneFor(`cutaway_${id}`)]);
      for (const id of Object.keys(ENEMIES)) things.push([`threat ${id}`, () => sceneFor(`threat_${id}`)], [`one ${id}`, () => foe(id)]);
      const shown = [];
      for (const [name, make] of things) {
        try { shown.push([name, host.appendChild(make())]); } catch (e) { bad.push(`${name}: ${e.message}`); }
      }
      for (let i = 0; i < 60 && host.querySelector('[data-part]'); i++) await new Promise((ok) => setTimeout(ok, 100));
      for (const [name, node] of shown) {
        const all = node.matches('canvas') ? [node] : [...node.querySelectorAll('canvas')];
        for (const c of all) {
          if (c.dataset.part) { bad.push(`${name}: never finished`); break; }
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, tones = new Set();
          for (let i = 0; i < d.length; i += 44) if (d[i + 3] > 200) tones.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4);
          if (tones.size < 10) { bad.push(`${name}: ${tones.size} tones`); break; }
        }
        if (!all.length) bad.push(`${name}: nothing drawn`);
      }
      // Half a room refitted: the new one, and what is left of the old one either side of it.
      const { floorStrip } = await import('./src/ui/cityParts.js');
      const strip = floorStrip(window.DEEPWATER.store.state, 1, { rooms: [{ type: 'residences', slot: 0, width: 4, level: 1, powered: true }], ghost: { type: 'clinic', slot: 1, width: 1, level: 1 } });
      const hung = [...strip.children].map((c) => c.querySelector('.city-room')?.style.width || '-').join(' ');
      if (hung !== '100% 100% 200% - - -') bad.push(`a split room is drawn as ${hung}`);
      host.remove();
      return { bad, n: things.length };
    });
    if (blank.bad.length) fail(`${blank.bad.length} of ${blank.n} menu pictures are blank: ${blank.bad.slice(0, 5).join('; ')}`);
    else ok(`all ${blank.n} pictures the menus can show are there`);
  }

  // ---- 12. manifest is installable ----------------------------------------
  const manifest = await page.evaluate(async () => {
    const res = await fetch('./manifest.webmanifest');
    return res.json();
  });
  const need = ['name', 'short_name', 'start_url', 'display', 'icons'];
  const missing = need.filter((k) => !manifest[k]);
  if (missing.length) fail(`manifest missing: ${missing.join(', ')}`);
  else if (!manifest.icons.some((i) => i.sizes === '512x512')) fail('manifest has no 512px icon');
  else ok('manifest is complete and installable');

  // ---- 11. the ending screen ---------------------------------------------
  // Last, deliberately: GAME_OVER is terminal state and anything asserted
  // after it would be measuring a finished silo.
  await page.evaluate(() => {
    window.DEEPWATER.store.dispatch({
      type: 'GAME_OVER',
      reason: 'ending',
      ending: 'surface',
      text: 'Surface reached.',
    });
  });
  await page.waitForSelector('.report.ending', { timeout: 4000 });
  const end = await page.evaluate(() => ({
    title: document.querySelector('.ending .report-title')?.textContent || '',
    prose: document.querySelectorAll('.ending-prose').length,
    stats: document.querySelectorAll('.ending .report-stat').length,
    won: !!document.querySelector('.ending-won'),
  }));
  if (end.title !== 'Surface') fail(`ending screen titled "${end.title}", expected "Surface"`);
  else if (!end.prose) fail('the ending screen showed no prose');
  else if (!end.stats) fail('the ending screen showed no campaign numbers');
  else if (!end.won) fail('a victory ending was styled as a loss');
  else ok(`ending screen: "${end.title}", ${end.prose} paragraphs, ${end.stats} figures`);
  if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, 'ending.png') });

  // Every menu and every tab, in a silo far enough along to have them all.
  {
    const own = await browser.newContext({ viewport: { width: 412, height: 892 } });
    const grown = await own.newPage(), wrong = [];
    grown.on('pageerror', (e) => wrong.push(e.message));
    grown.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await grown.goto(BASE, { waitUntil: 'load' });
    await enterSilo(grown);
    await takeTheDesk(grown, (sel) => grown.click(sel));
    const seen = await grown.evaluate(async () => {
      const D = window.DEEPWATER, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), out = [], icons = new Set();
      D.tutorial?.stop?.(); D.shell.setSpeed(0); D.game.battleHandler = null;
      const { followOrder, answerAll } = await import('/test/autopilot.mjs');
      const { topDirective } = await import('./src/sim/directives.js');
      for (let i = 0; i < 16 * 8 && !D.store.state.meta.gameOver; i++) {
        D.store.dispatchAll(answerAll(D.store.state));
        for (let k = 0; k < 3; k++) { const a = followOrder(D.store.state, topDirective(D.store.state)); if (!a) break; D.store.dispatchAll(a); }
        D.game.runCycles(1);
      }
      await wait(300);
      for (const b of document.querySelectorAll('#navbar .nav-btn:not([disabled])')) {
        const name = b.dataset.panel;
        if (D.shell.current !== name) D.shell.open(name);
        await wait(120);
        const n = document.querySelectorAll('.panel .tabs .tab').length;
        for (let t = 0; t < Math.max(1, n); t++) {
          document.querySelectorAll('.panel .tabs .tab')[t]?.click();
          await wait(120);
          out.push(`${name} ${t}`);
          for (const i of document.querySelectorAll('.panel .icon, .panel .emblem')) if (i.offsetParent && getComputedStyle(i).backgroundImage === 'none' && getComputedStyle(i).maskImage === 'none') icons.add(`${name}: ${i.className}`);
        }
        D.shell.close?.();
      }
      return { out, icons: [...icons] };
    });
    await own.close();
    if (wrong.length) fail(`opening every menu went wrong: ${wrong.slice(0, 3).join('; ')}`);
    else if (seen.out.length < 15) fail(`only ${seen.out.length} menu screens opened: ${seen.out.join(', ')}`);
    else if (seen.icons.length) fail(`${seen.icons.length} icons have no picture: ${seen.icons.slice(0, 5).join('; ')}`);
    else ok(`all ${seen.out.length} menu screens open cleanly in a grown silo, every icon drawn`);
  }

  if (errors.length) {
    console.log('\n  console errors seen:');
    for (const e of [...new Set(errors)].slice(0, 10)) console.log('    ' + e);
  }
} finally {
  await browser.close();
  server.kill();
}

console.log('');
if (failures.length) {
  for (const f of failures) console.error(`  FAIL  ${f}`);
  console.error(`\n  ${failures.length} failure(s)\n`);
  process.exit(1);
}
console.log('  PASS — browser smoke test\n');
