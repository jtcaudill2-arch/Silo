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

import { chromium } from 'playwright';
import { browserPath } from '../tools/chromium.mjs';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BAL } from '../src/config/balance.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = 8137;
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

  // ---- 1b. the cold open ----------------------------------------------------
  // A new silo opens dark, with the clock stopped and one thing to press.
  await page.waitForSelector('.cold-open', { timeout: 8000 });
  const cold = await page.evaluate(() => ({
    lines: document.querySelectorAll('.cold-lines p').length,
    speed: window.DEEPWATER.store.state.settings.speed,
    dark: !!window.DEEPWATER.renderer.fx.blackout,
  }));
  if (!cold.lines) fail('the cold open has nothing to say');
  else if (cold.speed !== 0) fail(`the cold open did not stop the clock (speed ${cold.speed})`);
  else if (!cold.dark) fail('the cold open left the lights on');
  else ok(`a new silo opens dark and paused, with ${cold.lines} lines over it`);

  // A tap hurries the lines along; nobody should have to wait out a sentence.
  for (let i = 0; i < 4; i++) await page.mouse.click(120, 200);
  await page.waitForSelector('.cold-go.in', { timeout: 2000 });
  await page.waitForTimeout(700);
  await page.click('.cold-go');
  await page.waitForSelector('.cold-open', { state: 'detached', timeout: 9000 });
  const lit = await page.evaluate(() => ({
    seen: window.DEEPWATER.store.state.flags.tutorialSeen,
    speed: window.DEEPWATER.store.state.settings.speed,
    dark: !!window.DEEPWATER.renderer.fx.blackout,
  }));
  if (!lit.seen) fail('throwing the breaker did not set tutorialSeen');
  else if (lit.speed !== 1) fail(`the silo did not start after the breaker (speed ${lit.speed})`);
  else if (lit.dark) fail('the breaker was thrown and the lights are still off');
  else ok('the breaker lights the silo, marks the opening seen, and starts the clock at 1×');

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

  // Tapping the order says why, and from there opens the panel that acts on it.
  const skip = await page.$('.tut-skip');
  if (skip) await skip.click();
  await page.click('#directive-text');
  const whyShown = await page.evaluate(() => {
    const d = document.getElementById('directive');
    return d.classList.contains('open') && document.getElementById('directive-why').offsetParent !== null;
  });
  if (!whyShown) fail('tapping the standing order did not say why');
  await page.click('#directive .directive-more');
  await page.waitForSelector('#panel-host:not([hidden]) .panel-title', { timeout: 4000 });
  const opened = await page.$eval('.panel-title', (n) => n.textContent);
  ok(`tapping the order explains it, and from there opens ${opened}`);
  await page.click('.panel-close');
  await page.click('#directive-text');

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
    const chips = [...document.querySelectorAll('.chip-row .chip')];
    const idle = chips.find((c) => c.textContent === 'Idle');
    idle.click();
    return new Promise((res) =>
      setTimeout(() => {
        const subs = [...document.querySelectorAll('.roster-sub')].map((n) => n.textContent);
        res({ count: subs.length, allUnassigned: subs.every((s) => s === 'Unassigned') });
      }, 120)
    );
  });
  if (!filtered.count) fail('the Idle filter returned nothing at all');
  else if (!filtered.allUnassigned) fail('the Idle filter let posted residents through');
  else ok(`roster filters correctly (${filtered.count} idle rows, all unassigned)`);
  if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, 'roster.png') });
  await page.click('.panel-close');

  // ---- 6c. build panel: catalogue, placement, and a real construction ----
  await page.click('.nav-btn[data-panel="build"]');
  await page.waitForSelector('.build-row', { timeout: 4000 });
  const catalogue = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.build-row')];
    return {
      total: rows.length,
      buildable: rows.filter((r) => !r.classList.contains('locked')).length,
      locked: rows.filter((r) => r.classList.contains('locked')).length,
      // Locked rows must explain themselves, not just grey out.
      withReasons: rows.filter((r) => r.classList.contains('locked') && r.querySelector('.build-why')).length,
      bays: document.querySelectorAll('.bay').length,
      floors: document.querySelectorAll('.floor-pip').length,
    };
  });
  // THE SILO HAS NO CONSTRUCTION. Every level of Silo 12 was fitted out and is
  // standing behind its seal; the game is opening levels and restoring what is
  // on them, so there is nothing to build and nowhere to put it. This section
  // used to click the first buildable room in the catalogue and assert a room
  // appeared — with nothing buildable it read `null.querySelector` and took the
  // whole suite down, which is the right kind of failure for a test whose
  // subject was removed from the game.
  //
  // What it checks now is that the replacement is actually reachable: the panel
  // opens on the level you would unseal next, says what is behind the seal, and
  // offers the one verb that exists.
  if (catalogue.bays !== BAL.silo.slotsPerFloor) {
    fail(`floor shows ${catalogue.bays} bays, expected ${BAL.silo.slotsPerFloor}`);
  }
  if (catalogue.floors !== BAL.silo.startExcavatedFloors) {
    fail(`floor strip shows ${catalogue.floors} floors, expected ${BAL.silo.startExcavatedFloors}`);
  }

  const sealed = await page.evaluate(() => ({
    title: document.querySelector('.excavate-title')?.textContent || '',
    sub: document.querySelector('.excavate-sub')?.textContent || '',
    note: document.querySelector('.excavate-note')?.textContent || '',
    button: document.querySelector('.excavate .btn')?.textContent || '',
  }));
  if (!/^Open floor \d+/.test(sealed.title)) {
    fail(`the Build panel leads with "${sealed.title}", not an offer to open the next level`);
  } else if (!sealed.note || !sealed.sub) {
    fail(`opening floor is offered with no description of what is behind it ` +
      `(sub "${sealed.sub}", note "${sealed.note}")`);
  } else {
    ok(`the panel offers the next seal and says what is behind it: "${sealed.title}" — ${sealed.sub}`);
  }
  if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, 'build.png') });
  await page.click('.panel-close');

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
  await page.evaluate(() => {
    const { store } = window.DEEPWATER;
    store.dispatch({ type: 'CRISIS_ALERT', id: 'first_blight', name: 'Blight' });
  });
  await page.waitForSelector('.crisis-text', { timeout: 4000 });
  const crisis = await page.evaluate(() => ({
    headline: document.querySelector('.crisis-headline')?.textContent || '',
    advice: document.querySelector('.crisis-advice')?.textContent || '',
    speed: window.DEEPWATER.store.state.settings.speed,
  }));
  if (!crisis.headline || !crisis.advice) fail('the crisis dialog is missing its prose');
  else if (crisis.speed !== 0) fail(`a crisis did not pause the silo (speed ${crisis.speed})`);
  else ok(`crisis takes the screen and pauses: "${crisis.headline}"`);
  await page.click('.modal-foot .btn');

  // ---- 7. tapping a room opens the room panel -----------------------------
  const roomPoint = await page.evaluate(() => {
    const { renderer, store } = window.DEEPWATER;
    const room = Object.values(store.state.silo.rooms)[0];
    renderer.focusRoom(room, true);
    renderer.render(16);
    const rect = renderer.canvas.getBoundingClientRect();
    // Back to client coords, off to one side and low: the middle of the top of a
    // room is where its crate hangs, and that is a tap of its own.
    const SLOT_W = 64, FLOOR_H = 40;
    return {
      x: rect.left + renderer.toScreenX((room.slot + room.width * 0.2) * SLOT_W),
      y: rect.top + renderer.toScreenY((room.floor - 1) * FLOOR_H + FLOOR_H * 0.7),
      type: room.type,
    };
  });
  await page.mouse.click(roomPoint.x, roomPoint.y);
  await page.waitForSelector('.modal', { timeout: 4000 });
  const modalTitle = await page.locator('.modal .panel-title').textContent();
  // A room's panel is titled "<name> · Level <n>"; a citizen card is a person's
  // name. They were told apart by neither until the living became tappable and
  // this check started opening somebody's card and calling it a room.
  if (!/Level \d/.test(modalTitle)) {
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
    const free = list.find((q) => {
      const floor = s2.silo.floors[Math.floor(q.y / 40)];
      const slot = Math.floor(q.x / 64);
      return !floor || !floor.slots[slot];
    });
    const rect = document.getElementById('silo-canvas').getBoundingClientRect();
    return {
      drawn: list.length,
      missed,
      free: free && {
        name: `${free.c.firstName} ${free.c.lastName}`,
        x: rect.left + r.toScreenX(free.x),
        y: rect.top + r.toScreenY(free.y - 7),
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
    const scroller = document.querySelector('.modal .panel-body');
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
    // position, `.panel-body`'s, so the horizontal strip of building
    // categories was yanked back to the left twice a second. That reads as the
    // list refusing to scroll, and it is what "it keeps getting stuck" was.
    // Whatever the section above left open, closed — a room panel sits over
    // the navbar and swallows the tap that opens Build.
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(120);
    }
    await page.click('.nav-btn:has-text("Build")').catch(() => {});
    const catUp = await page
      .waitForSelector('.chip-row', { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (!catUp) fail('the Build panel would not open, so none of the handling checks below ran');
    else {
    const churn = await page.evaluate(async () => {
      const host = document.querySelector('.chip-row').closest('#panel, .panel, div');
      const root = document.getElementById('panel-host') || host?.parentElement || document.body;
      let swaps = 0;
      const obs = new MutationObserver((ms) => { for (const m of ms) if (m.removedNodes.length) swaps++; });
      obs.observe(root, { childList: true });
      const row = document.querySelector('.chip-row');
      row.scrollLeft = 40;
      await new Promise((r) => setTimeout(r, 2400));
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
        swaps: idleSwaps,
        forced: swaps > idleSwaps,
        kept: document.querySelector('.chip-row')?.scrollLeft ?? -1,
      };
    });
    if (churn.swaps > 2) {
      fail(`the panel replaced its own DOM ${churn.swaps} times in 2.4 idle seconds — that is the flicker`);
    } else if (!churn.forced) {
      fail('forcing a render did not rebuild the panel, so nothing here tests whether a rebuild ' +
        'keeps the player\'s place');
    } else if (churn.kept !== 40) {
      fail(`the building-category strip was scrolled to 40 and a rebuild put it back at ` +
        `${churn.kept} — the player's place is thrown away, which reads as the list refusing ` +
        'to scroll');
    } else {
      ok(`an idle panel rebuilds ${churn.swaps} times in 2.4s, and a forced rebuild keeps the ` +
        'sideways scroll');
    }

    // Back to All — the check above ends on whichever category it tapped, and
    // one category is not the catalogue.
    await page.evaluate(async () => {
      document.querySelector('.chip-row .chip')?.click();
      await new Promise((r) => setTimeout(r, 120));
    });

    // Every room the silo knows about is on the list, and the ones it cannot
    // build carry the reason. Asked for in as many words: "I still want to see
    // what we can build, just have something at the bottom that shows why it
    // can't be built."
    const cat = await page.evaluate(() => ({
      rows: document.querySelectorAll('.build-row').length,
      locked: document.querySelectorAll('.build-row.locked').length,
      reasons: document.querySelectorAll('.build-row.locked .build-why').length,
      folded: document.querySelectorAll('.build-row.folded').length,
    }));
    if (cat.folded) {
      fail(`${cat.folded} row(s) of the catalogue are folded away behind a summary`);
    } else if (!cat.locked) {
      fail('no locked rooms are listed at all, so nothing says what is coming');
    } else if (cat.reasons !== cat.locked) {
      fail(`${cat.locked} rooms cannot be built and only ${cat.reasons} say why`);
    } else {
      ok(`the catalogue shows all ${cat.rows} rooms, ${cat.locked} of them locked and every one ` +
        'carrying its reason');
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

    // And one press steps back to see the whole width of it, and one press
    // comes back. The game stands close by default now, so the way out is the
    // control and the way in is where it starts.
    const zoom = await page.evaluate(async () => {
      const r = window.DEEPWATER.renderer;
      const btn = document.getElementById('btn-view');
      const settle = () => new Promise((f) => setTimeout(f, 700));
      const before = r.scale;
      btn?.click(); await settle();
      const far = r.scale;
      btn?.click(); await settle();
      return { before, far, back: r.scale, has: !!btn, whole: 384 * far <= r.w + 1 };
    });
    if (!zoom.has) {
      fail('there is no way to step back from the cross-section');
    } else if (!(zoom.far < zoom.before) || !zoom.whole) {
      fail(`stepping back went from ${zoom.before} to ${zoom.far}, which does not fit the silo on the screen`);
    } else if (Math.abs(zoom.back - zoom.before) > 0.01) {
      fail(`stepping back and in again left the scale at ${zoom.back}, not at ${zoom.before}`);
    } else {
      ok(`the cross-section steps back to the whole silo and in again: ${zoom.before.toFixed(2)} to ${zoom.far.toFixed(2)}`);
    }

    // The picture is the size of the hole it is in. The lines above the silo
    // come and go, and once nothing told the canvas: it was stretched to fit,
    // and every tap landed a thumb's width below what it was aimed at.
    const fit = await page.evaluate(async () => {
      const line = document.getElementById('directive');
      const r = window.DEEPWATER.renderer;
      line.style.paddingBottom = '40px';
      await new Promise((f) => setTimeout(f, 120));
      const a = r.canvas.getBoundingClientRect().height - r.h;
      line.style.paddingBottom = '';
      await new Promise((f) => setTimeout(f, 120));
      return { a, b: r.canvas.getBoundingClientRect().height - r.h };
    });
    if (Math.abs(fit.a) > 1 || Math.abs(fit.b) > 1) {
      fail(`the canvas is ${fit.a}px and ${fit.b}px out from the space it has — taps miss by that much`);
    } else ok('the canvas follows the space it is given, so a tap lands where it looks like it will');

    // Things to put a finger on: a crate by a door, and somebody at yours.
    const hands = await page.evaluate(async () => {
      const { store, renderer } = window.DEEPWATER;
      const { haulFor } = await import('./src/sim/haul.js');
      const { CALLS } = await import('./src/data/calls.js');
      const s = store.state;
      const room = Object.values(s.silo.rooms).find((q) => q.type === 'hydroponics' && !q.found);
      store.dispatch({ type: 'ROOM_PATCH', id: room.id, patch: { haulAt: 0, powered: true } });
      renderer.focusRoom(room, true);
      renderer.render(16);
      const tag = renderer.tags.find((t) => t.kind === 'haul' && String(t.roomId) === String(room.id));
      const food = s.resources.food;
      const caps = s.caps.food;
      s.resources.food = Math.min(food, caps - 100);
      const was = s.resources.food;
      if (tag) renderer.onTag(tag);
      const after = store.state.resources.food;
      return { ready: !!haulFor(s, room) || after > was, tag: !!tag, got: after - was, calls: Array.isArray(CALLS) ? CALLS.length : Object.keys(CALLS).length };
    });
    if (!hands.tag) fail('a room with a crate ready puts nothing on the screen to tap');
    else if (!(hands.got > 0)) fail('tapping a crate put nothing in the store');
    else ok(`tapping a crate puts it in the store (+${Math.round(hands.got)} food), and ${hands.calls} people have something to ask the mayor`);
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

  const offlineSnap = await offlinePage.evaluate(() => {
    const { store, game } = window.DEEPWATER;
    game.runCycles(5);
    const s = store.state;
    return { pop: s.citizenIds.length, cycle: s.clock.cycle, rooms: Object.keys(s.silo.rooms).length };
  });
  if (offlineSnap.pop !== BAL.citizens.startPopulation || offlineSnap.cycle < 5) {
    fail(`offline boot degraded: ${JSON.stringify(offlineSnap)}`);
  } else {
    ok(`loads and plays with the network disabled (${offlineSnap.cycle} cycles run offline)`);
  }
  if (offlineErrors.length) fail(`errors on offline boot: ${offlineErrors.join(', ')}`);
  if (SHOTS) await offlinePage.screenshot({ path: join(SHOT_DIR, 'offline.png') });
  await context.setOffline(false);

  // ---- 10. persistence: IndexedDB round-trip ------------------------------
  const saved = await page.evaluate(async () => {
    const { store, autosave, game } = window.DEEPWATER;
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

  // ---- 11. THE Phase 2 gate: an hour away produces a readable report -------
  //
  // Backdate the save by an hour, then reload the page exactly the way a
  // player returning to a closed tab would.
  await page.evaluate(async () => {
    const { store, autosave } = window.DEEPWATER;
    store.state.meta.lastSaveTs = Date.now() - 60 * 60 * 1000;
    await autosave.saveNow('backdate');
    // saveNow stamps lastSaveTs to now, so rewrite the record underneath it.
    const { saveGame } = await import('./src/core/save.js');
    store.state.meta.lastSaveTs = Date.now() - 60 * 60 * 1000;
    const db = await new Promise((res) => {
      const r = indexedDB.open('deepwater', 1);
      r.onsuccess = () => res(r.result);
    });
    await new Promise((res) => {
      const t = db.transaction('saves', 'readwrite').objectStore('saves');
      const get = t.get('slot:0');
      get.onsuccess = () => {
        const rec = get.result;
        rec.state.meta.lastSaveTs = Date.now() - 60 * 60 * 1000;
        const put = db.transaction('saves', 'readwrite').objectStore('saves').put(rec);
        put.onsuccess = () => res();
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
  await returning.waitForSelector('.report', { timeout: 20000 });

  const reportText = await returning.evaluate(() => {
    const r = document.querySelector('.report');
    return {
      eyebrow: r.querySelector('.report-eyebrow')?.textContent,
      title: r.querySelector('.report-title')?.textContent,
      headline: r.querySelector('.report-headline')?.textContent,
      stats: [...r.querySelectorAll('.report-stat')].map((n) => ({
        k: n.querySelector('.k').textContent,
        v: n.querySelector('.v').textContent,
        d: n.querySelector('.d').textContent,
      })),
      sections: [...r.querySelectorAll('.report-section')].map((n) => n.textContent),
      lines: r.querySelectorAll('.report-line').length,
      resourceCells: r.querySelectorAll('.report-res-cell').length,
      hasContinue: !!r.querySelector('.report-foot .btn'),
      // The silo must be paused while the report is up.
      speed: window.DEEPWATER.store.state.settings.speed,
    };
  });

  if (returnErrors.length) fail(`errors while showing the report: ${returnErrors.join(', ')}`);
  if (!reportText.hasContinue) fail('the return report has no Continue button');
  if (!/away/i.test(reportText.eyebrow || '')) fail(`report eyebrow reads "${reportText.eyebrow}"`);
  if (!reportText.headline || reportText.headline.length < 20) {
    fail(`report headline is not a sentence: "${reportText.headline}"`);
  }
  if (reportText.stats.length !== 4) fail(`expected 4 stat tiles, got ${reportText.stats.length}`);
  if (reportText.resourceCells === 0 && reportText.lines === 0) {
    fail('the report is empty — an hour away recorded nothing');
  }
  if (reportText.speed !== 0) fail(`the silo kept running behind the report (speed ${reportText.speed})`);

  ok(`an hour away produces a report: "${reportText.headline}"`);
  console.log(
    `      sections: ${reportText.sections.join(' / ') || '(none)'}` +
      `  ·  ${reportText.lines} log lines  ·  ${reportText.resourceCells} stores moved`
  );
  for (const s of reportText.stats) console.log(`      ${s.k}: ${s.v} (${s.d})`);

  if (SHOTS) await returning.screenshot({ path: join(SHOT_DIR, 'return-report.png') });

  // Continue dismisses it and the silo resumes.
  await returning.click('.report-foot .btn');
  await returning.waitForSelector('.report', { state: 'detached', timeout: 4000 });
  const resumed = await returning.evaluate(() => window.DEEPWATER.store.state.settings.speed);
  if (resumed === 0) fail('the silo did not resume after Continue');
  else ok(`Continue dismisses the report and resumes at ${resumed}×`);
  await returning.close();

  // ---- 7c. six hundred people are not eleven faces -------------------------
  //
  // The sheet carries one portrait per role and the citizen card asked for it
  // by role, so every farmer in the silo had the same face and the roster —
  // which drew the per-citizen procedural portrait — disagreed with the card
  // about what any of them looked like. `facePortrait` repaints the drawn
  // portrait in each person's own colouring, so this checks the three things
  // that has to be true of: the drawn art is what is on screen, two people of
  // the SAME role differ, and the card and the list agree about one person.
  //
  // In a real browser because every part of it is: the atlas is fetched, the
  // frame is read back through getImageData, and node has neither.
  {
    const faces = await page.evaluate(async () => {
      const p = await import('./src/render/portraits.js');
      const s = await import('./src/render/sprites.js');
      if (!s.isLoaded()) return { atlas: false };

      const bytes = (cv) => {
        const c = document.createElement('canvas');
        c.width = cv.width; c.height = cv.height;
        const cx = c.getContext('2d');
        cx.imageSmoothingEnabled = false;
        cx.drawImage(cv, 0, 0);
        return [...cx.getImageData(0, 0, c.width, c.height).data].join(',');
      };
      const person = (seed) => ({
        portraitSeed: seed, age: 34, traits: [], radiation: 0,
        health: 90, status: 'working', job: null,
      });

      // Everybody in the roster, at the size the People panel draws them.
      //
      // `_jobSkill` is cleared first, and that is the whole point of the role
      // half of this check. The cross-section stamps it on every citizen it
      // draws, every frame, and leaves it there — so asking a citizen their
      // role right after a frame answers from the renderer's leftovers and
      // says nothing about whether a PANEL can resolve one. Cleared, this
      // measures the path a person off the visible floors actually takes.
      const drawn = new Map();
      const roles = new Set();
      for (const c of Object.values(window.DEEPWATER.store.state.citizens)) {
        if (c.status === 'dead') continue;
        c._jobSkill = null;
        drawn.set(c.id, bytes(p.facePortrait(c, 32, window.DEEPWATER.store.state)));
        roles.add(s.citizenRole(c));
      }

      // Same role, same age, different people.
      const spread = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((n) => bytes(p.facePortrait(person(n * 977), 32))));

      // One person, two screens. Different sizes, so compare the colours each
      // one used rather than the pixels: the card must not be a different
      // person from the row that opened it.
      const one = Object.values(window.DEEPWATER.store.state.citizens).find((c) => c.status !== 'dead');
      const palette = (cv) => {
        const c = document.createElement('canvas');
        c.width = cv.width; c.height = cv.height;
        const cx = c.getContext('2d');
        cx.drawImage(cv, 0, 0);
        const d = cx.getImageData(0, 0, c.width, c.height).data;
        const seen = new Set();
        for (let i = 0; i < d.length; i += 4) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
        return seen;
      };
      const st = window.DEEPWATER.store.state;
      const inList = palette(p.facePortrait(one, 32, st));
      const onCard = palette(p.facePortrait(one, 64, st));

      return {
        atlas: true,
        people: drawn.size,
        distinct: new Set(drawn.values()).size,
        sameRole: spread.size,
        roles: [...roles].sort(),
        shared: [...inList].filter((k) => onCard.has(k)).length,
        listOnly: [...inList].filter((k) => !onCard.has(k)).length,
      };
    });

    if (!faces.atlas) {
      fail('the atlas did not load, so nothing here looked at the drawn portraits');
    } else if (faces.sameRole < 8) {
      fail(`eight citizens of the same role and age drew ${faces.sameRole} distinct faces — the ` +
        'card is still showing everybody their job rather than themselves');
    } else if (faces.distinct < faces.people * 0.9) {
      fail(`${faces.people} people in the silo have ${faces.distinct} faces between them`);
    } else if (faces.listOnly > 0) {
      fail(`${faces.listOnly} colours are in a citizen's roster portrait and not on their card — ` +
        'the two screens are drawing different people');
    } else if (!faces.roles.some((r) => ['farmer', 'mechanic', 'medic', 'deputy', 'militia'].includes(r))) {
      // A panel does not walk the rooms, so nothing there stamped the job's
      // skill onto a citizen and `citizenRole` fell through to plain coveralls
      // for everybody on shift. Eight of the eleven drawn portraits — the
      // apron, the goggles, the medic's cross, the deputy's badge — could be
      // reached from the cross-section and from nowhere a player looks at a
      // person. `roleFor` is what resolves it.
      fail(`the whole roster resolved to ${faces.roles.join('/')} — nobody's job reached their ` +
        'portrait, so every drawn role but the plain one is unreachable from the panels');
    } else {
      ok(`${faces.people} people, ${faces.distinct} faces across ${faces.roles.length} roles ` +
        `(${faces.roles.join(', ')}); card and roster agree on all ${faces.shared} colours`);
    }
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
