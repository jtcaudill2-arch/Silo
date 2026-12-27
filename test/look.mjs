#!/usr/bin/env node
/**
 * look.mjs — what the player sees and touches: the lit rooms, the camera, the
 * order card, the top bar, the messages, and whether the words can be read.
 *
 * Plain node, on the stand-in page in fakepage.mjs. Layout and real taps are
 * test/browser.mjs and test/mobile.mjs.
 *
 * Run: node test/look.mjs
 */

import { readFileSync } from 'node:fs';

import { FakeNode, byId, canvas, resized } from './fakepage.mjs';

const { BAL } = await import('../src/config/balance.js');
const { Store } = await import('../src/core/store.js');
const { registerCoreReducers } = await import('../src/core/reducers.js');
const { createNewGame } = await import('../src/core/newgame.js');
const { Game } = await import('../src/core/game.js');
const { autoAssign } = await import('../src/sim/jobs.js');
const { getRoom } = await import('../src/data/rooms.js');
const { manifestFor } = await import('../src/data/sections.js');
const { startExcavation } = await import('../src/sim/build.js');
const { isLit, roomProgress, digProgress } = await import('../src/render/lit.js');
const { citizensInView } = await import('../src/render/citizens.js');
const { SiloRenderer, FLOOR_H, WORLD_W, SLOT_W } = await import('../src/render/canvas.js');
const fx = await import('../src/render/fx.js');
const { Shell } = await import('../src/ui/shell.js');
const { toast } = await import('../src/ui/dom.js');

const failures = [];
const check = (cond, good, bad = good) => {
  if (cond) console.log(`ok   ${good}`);
  else { failures.push(bad); console.log(`FAIL ${bad}`); }
};

registerCoreReducers();
const silo = (seed = 0x51102024) => {
  const store = new Store(createNewGame({ seed, now: 1_700_000_000_000 }));
  store.silent = true;
  const game = new Game(store);
  store.dispatchAll(autoAssign(store.state));
  return { store, game, s: store.state };
};
const rooms = (s) => Object.values(s.silo.rooms);

// ---- 1. one answer to "is it lit" ------------------------------------------
{
  const { s, game } = silo();
  game.runCycles(2);
  const room = rooms(s).find((r) => getRoom(r.type).staff && r.staff.some((x) => x != null) && r.powered);
  const with_ = (patch) => isLit(s, { ...room, ...patch });
  check(with_({}), 'a powered, crewed room is lit');
  const dark = { 'no power': { powered: false }, 'never restored': { found: true }, 'nobody at a post': { staff: [] },
    'still being built': { buildingUntilCycle: s.clock.cycle + 3 }, 'broken down': { condition: 0 } };
  for (const [why, patch] of Object.entries(dark)) check(!with_(patch), `dark with ${why}`, `a room counts as lit with ${why}`);

  // People stand in lit rooms, or are on the stair. Checked over a whole day,
  // then again with rooms going dark under their feet.
  const cam = { camY: -BAL.render.fx.floatRise, worldTime: 0, time: 0, viewWorldH: () => 700, visibleFloorRange: () => ({ from: 1, to: 12 }) };
  let seen = 0, wrong = 0;
  const look = () => {
    for (const p of citizensInView(s, cam)) {
      seen++;
      const floor = s.silo.floors[Math.floor(p.y / FLOOR_H - 0.01)];
      const at = s.silo.rooms[floor?.slots[Math.floor(p.x / SLOT_W)]];
      const onStair = Math.abs(p.x - WORLD_W / 2) <= BAL.render.stairWidth / 2 + 2;
      if (!onStair && at && !isLit(s, at)) wrong++;
    }
  };
  for (let i = 0; i < 16; i++) { game.runCycles(1); cam.worldTime += 7000; look(); }
  for (let i = 0; i < 24; i++) {
    rooms(s).forEach((r, j) => { r.powered = i < 12 ? r.floor === 1 + (i % 3) : (j + i) % 3 !== 0; });
    s.clock.cycle++; // a new shift, so nobody is asked twice
    cam.worldTime += 9000; look();
  }
  check(seen > 100 && wrong === 0, `nobody stands in a dark room (${seen} people looked at)`, `${wrong} of ${seen} people stood in a dark room`);
}

// ---- 2. progress on the room itself, and the figures that rise off it -------
{
  const { s, store, game } = silo();
  const room = rooms(s).find((r) => r.type === 'hydroponics' && !r.found);
  check(roomProgress(s, room) === null, 'a room with no work on it has no bar');
  room.upgradingUntilCycle = s.clock.cycle + 4;
  const since = s.clock.cycle, ks = [];
  for (let i = 0; i < 4; i++) { ks.push(roomProgress(s, room, since)); s.clock.cycle++; }
  check(ks[0].k === 0 && ks.every((p, i) => !i || p.k > ks[i - 1].k) && ks[3].shifts === 1 && ks[0].kind === 'upgrade',
    'the bar fills shift by shift and counts them down', `upgrade progress went ${ks.map((p) => p && `${p.k}/${p.shifts}`)}`);
  check(roomProgress(s, room, since) === null, 'and is gone when the work is');
  s.clock.cycle = since; room.upgradingUntilCycle = 0;

  game.runCycles(3);
  store.dispatch({ type: 'RESOURCE_DELTA', deltas: { scrap: 5000, parts: 500, alloy: 200 } });
  store.dispatchAll(startExcavation(s));
  const d0 = digProgress(s); game.runCycles(1); const d1 = digProgress(s);
  check(d0?.k === 0 && d1?.k > 0 && d1.k < 1, 'a level being opened shows how far along it is', `the dig read ${d0?.k} then ${d1?.k}`);

  fx.clearFloats();
  const makers = rooms(s).filter((r) => isLit(s, r));
  const n = fx.floatHarvest(s, makers);
  room.upgradingUntilCycle = s.clock.cycle + 4;
  fx.clearFloats();
  check(n > 1 && fx.floatHarvest(s, makers) === n - 1, 'a figure rises off each room that made something, and never over a bar',
    `floats: ${n} before the upgrade, ${fx.floatCount()} during it`);
  fx.clearFloats();
  check(fx.floatHarvest(s, rooms(s).map((r) => ({ ...r, powered: false }))) === 0, 'and none off a dark one');
}

// ---- 3. the camera ----------------------------------------------------------
{
  const { s, store } = silo();
  const glass = canvas({ left: 16, top: 115, width: 374, height: 625 });
  const r = new SiloRenderer(glass, store);
  r.frameLit();
  const range = r.visibleFloorRange();
  check(r.camY < -20 && r.isClose && range.from === 1 && range.to >= 6, 'opens close, on the lit levels, with sky above them', `opened at ${r.camY}, close ${r.isClose}, floors ${range.from}-${range.to}`);

  let blurred = 0, steps = 0;
  for (let z = 1; z <= BAL.render.maxZoom; z += 0.2, steps++) {
    r.setZoom(z);
    const k = r.scale * r.dpr;
    if (Math.abs(k - Math.round(k)) > 1e-6) blurred++;
  }
  check(steps >= 5 && !blurred, 'every zoom is a whole number of pixels', `${blurred} of ${steps} zooms blur the art`);
  const glide = () => { r.toggleView(); for (let i = 0; i < 40 && r.glide; i++) r.stepGlide(16); return r.scale; };
  r.setZoom(1);
  r.focusFloor(100, true);
  const near = glide();
  check(r.isClose && r.visibleFloorRange().from <= r.deepest(), 'stepping in from deep rock ends on an open level', `it ended on floor ${r.visibleFloorRange().from}`);
  check(glide() < near && Math.abs(glide() - near) < 1e-6, 'one button steps back and in again');
  // The room it is sent to is on the glass, across as well as down.
  const lost = rooms(s).filter((room) => {
    r.focusRoom(room, true);
    const x = (room.slot + room.width / 2) * SLOT_W, y = (room.floor - 0.5) * FLOOR_H;
    return Math.abs(x - r.camX) * r.scale > r.w / 2 || (y - r.camY) * r.scale < 0 || (y - r.camY) * r.scale > r.h;
  });
  check(!lost.length, 'a room it is sent to is on the glass', `${lost.length} are not`);
  r.camX = r.clampX(1e6);
  const right = r.camX + r.w / 2 / r.scale;
  check(right < WORLD_W + 40 && right >= WORLD_W, 'panning sideways stops at the wall', `the view runs to ${Math.round(right)} of ${WORLD_W}`);

  // A tap names the bay under it, before and after the layout moves the glass.
  const tap = (n, slot) => {
    const b = glass.rect;
    return r.hitTest(b.left + b.width / 2 + ((slot + 0.5) * SLOT_W - r.camX) * r.scale, b.top + ((n - 0.5) * FLOOR_H - r.camY) * r.scale);
  };
  const lands = () => [[1, 2], [2, 3], [3, 2]].every(([n, sl]) => { r.focusFloor(n, true); const h = tap(n, sl); return h?.floor === n && h.slot === sl; });
  const before = lands();
  glass.rect = { left: 16, top: 280, width: 374, height: 460 };
  resized();
  check(r.h === 460 && glass.height === 920, 'the glass is measured again when the layout moves', `the canvas is still ${r.h} tall`);
  check(before && lands(), 'and a tap lands on the bay under it both times');
}

// ---- 4. the order card -------------------------------------------------------
{
  const { s, store } = silo();
  const shell = Object.create(Shell.prototype);
  Object.assign(shell, { store, panels: new Map(), did: [] });
  for (const k of ['directive', 'directiveMain', 'directiveText', 'directiveWhy', 'directiveFloor', 'directiveAct', 'directiveMeta']) shell[k] = new FakeNode();
  for (const k of ['doRepair', 'doDemolish', 'doUpgrade', 'doExcavate']) shell[k] = (id) => shell.did.push([k, id]);
  store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: 4, outcome: {}, manifest: manifestFor(4) });
  const [a, b] = rooms(s).filter((r) => r.found);
  const act = (d) => { shell.did = []; const x = shell.directiveAction(d); x?.run(); return { label: x?.label, did: shell.did[0] }; };

  const gone = act({ id: 'crowding', verb: 'demolish', roomId: a.id, text: 'x' });
  check(gone.did?.[0] === 'doDemolish', 'an order to strip a room out goes through the question that asks first', `it did ${gone.did} under "${gone.label}"`);
  const lit1 = act({ id: 'restore', verb: 'restore', roomId: a.id, text: 'x' }), lit2 = act({ id: 'laboratory', verb: 'restore', roomId: b.id, text: 'x' });
  check(lit1.did?.[1] === a.id && lit2.did?.[1] === b.id && lit2.label === 'Restore', 'restore orders act on their own room');
  const table = shell.verbAction({ verb: 'upgrade', label: 'Upgrade', roomId: b.id }, {});
  table.run();
  check(shell.did.at(-1)[0] === 'doUpgrade' && shell.did.at(-1)[1] === b.id, 'a verb from the sim table does the same');

  // The same order moving on to the next room takes its button and floor along.
  const order = (r) => ({ id: 'restore', verb: 'restore', text: 'Restore the Residences', why: 'Same words.', roomId: r.id, weight: 50 });
  const far = { ...b, floor: 9 };
  s.silo.rooms[b.id] = far;
  shell.renderDirective(s, order(a));
  shell.renderDirective(s, order(far));
  shell.did = []; shell.directiveAct.querySelector('.act-btn').click();
  check(shell.did[0]?.[1] === b.id && shell.directiveFloor.textContent === 'Level 9', 'an order that moves on takes its button with it',
    `the button still did ${shell.did[0]} on ${shell.directiveFloor.textContent}`);
  s.silo.rooms[b.id] = b;
  shell.renderDirective(s, { id: 'excavate', text: 'Open level 4', why: '', floor: 4, weight: 50 });
  const once = shell.directiveFloor.hidden;
  shell.renderDirective(s, { id: 'repair', text: 'Repair the Workshop on level 3', why: '', floor: 3, weight: 50 });
  check(once && !shell.directiveFloor.hidden && shell.directiveText.textContent === 'Repair the Workshop', 'the floor is said once, in the title or on the chip');

  // Two bays on one level, one after the other: same words, another place.
  const went = [];
  shell.doRefit = (v) => went.push(v.slot);
  const bay = (slot, scrap) => ({ id: 'refit', verb: 'refit', text: 'Build Residences', why: 'Same words.', floor: 4, slot, room: 'residences', cost: { scrap }, weight: 50 });
  for (const slot of [1, 4]) {
    shell.renderDirective(s, bay(slot, 70));
    shell.directiveAct.querySelector('.act-btn').click();
  }
  check(went.join() === '1,4', 'an order for the next bay along opens that bay', `it opened ${went}`);
  const price = () => shell.directiveAct.querySelector('.act-cost')?.textContent;
  const asked = price();
  shell.renderDirective(s, bay(4, 90));
  check(/70\sscrap/.test(asked) && /90\sscrap/.test(price()), 'what it costs is beside the button, and stays right', `${asked}, then ${price()}`);
  // Nothing to press, but somewhere to look.
  const look = act({ id: 'power', verb: 'open', panel: 'resources', wait: true, look: true, text: 'x' });
  const none = act({ id: 'steady', verb: 'open', panel: 'log', wait: true, text: 'x' });
  check(look.label === 'Show me' && !none.label, 'an order with no action still shows the way, and only when there is one', `${look.label}, ${none.label}`);

  // The real card, over a week of orders: what is on it is always the order it
  // was drawn for, target included.
  let drawn = 0, stale = 0;
  const game = new Game(store);
  const { topDirective } = await import('../src/sim/directives.js');
  for (let i = 0; i < 80; i++) {
    game.runCycles(1);
    const d = topDirective(s);
    shell.renderDirective(s);
    if (!d) continue;
    drawn++;
    const btn = shell.directiveAct.querySelector('.act-btn');
    if (btn) { shell.did = []; btn.click(); if (d.roomId && shell.did[0]?.[1] !== undefined && shell.did[0][1] !== d.roomId) stale++; }
    if (shell.directiveWhy.textContent !== d.why) stale++;
    if (btn && d.roomId && s.silo.rooms[d.roomId]?.found) s.silo.rooms[d.roomId].found = false;
  }
  check(drawn > 20 && !stale, `the card always shows the order it is for (${drawn} shifts)`, `${stale} of ${drawn} shifts showed an old target`);
}

// ---- 5. the top bar, speed, and one message at a time ------------------------
{
  const { s, store, game } = silo();
  game.runCycles(1);
  const shell = Object.create(Shell.prototype);
  Object.assign(shell, { store, game, strip: new FakeNode(), speedBtn: new FakeNode(), _flash: new Map(), _shownRes: new Map(), _rollUntil: new Map(), markDirty() {} });
  for (const v of [0, 1, 2, 4]) { const b = new FakeNode('button'); b.dataset.speed = String(v); shell.speedBtn.append(b); }
  const tile = (k) => shell._stripNodes.get(k);
  s.power = { ...s.power, generation: 42.7, demand: 47.2 };
  shell.renderStrip(s);
  check(tile('power').val.textContent === '−6' && tile('power').node.classList.contains('critical'), 'power reads what is spare, and is red when short',
    `power reads ${tile('power').val.textContent}`);
  check(!tile('food').node.classList.contains('critical') && parseFloat(tile('food').bar.style.width) > 0, 'a store in surplus has a bar and no colour');
  s.flows.water = { in: 0, out: 10 }; s.resources.water = 60;
  s.power = { ...s.power, generation: 60, demand: 40 };
  shell.renderStrip(s);
  check(tile('water').node.classList.contains('critical') && !tile('power').node.classList.contains('critical'), 'water a day from empty is red, power with room to spare is not');

  shell.setSpeed(4); shell.slowDown();
  const down = s.settings.speed;
  shell.setSpeed(0); shell.slowDown();
  check(down === 1 && s.settings.speed === 0, 'something urgent drops 4x to 1x and leaves a pause alone', `4x became ${down}, paused became ${s.settings.speed}`);

  const root = byId['toast-root'] = new FakeNode();
  toast('One'); toast('Two'); toast('One'); toast('Two');
  check(root.childNodes.length === 1 && root.textContent === 'One', 'messages come one at a time', `the screen holds "${root.textContent}"`);
  await new Promise((r) => setTimeout(r, 1700));
  const second = root.textContent;
  await new Promise((r) => setTimeout(r, 1700));
  check(second === 'Two' && root.textContent !== 'One', 'the next one follows, and a repeat is dropped', `then "${second}", then "${root.textContent}"`);
}

// ---- 6. can it be read -------------------------------------------------------
{
  const dir = new URL('../src/ui/', import.meta.url);
  const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
  const css = strip(readFileSync(new URL('styles.css', dir), 'utf8'));
  const small = [], offGrid = [];
  const all = ['styles.css', 'decision.css', 'battle.css'].map((f) => strip(readFileSync(new URL(f, dir), 'utf8'))).join('\n');
  for (const m of all.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const size = /font(?:-size)?:[^;]*?([\d.]+)px/.exec(m[2])?.[1];
    if (size && +size < 12) small.push(`${m[1].trim()} ${size}px`);
    if (size && /--font-display/.test(m[2]) && ![12, 16, 20, 40].includes(+size)) offGrid.push(`${m[1].trim()} ${size}px`);
  }
  check(!small.length, 'no text under 12px', `text under 12px: ${small.join(', ')}`);
  check(!offGrid.length, 'the pixel face only at sizes it is drawn for', `off the pixel grid: ${offGrid.join(', ')}`);

  const token = (n) => new RegExp(`--${n}:\\s*([^;]+);`).exec(css)?.[1].trim();
  const rgba = (v) => {
    if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)).concat(1);
    const p = v.match(/[\d.]+/g).map(Number);
    return [p[0], p[1], p[2], p[3] ?? 1];
  };
  const lum = (c) => c.slice(0, 3).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (fg, bg) => {
    const f = rgba(fg), b = rgba(bg);
    const on = [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3]));
    const [hi, lo] = [lum(on), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const poor = [];
  for (const fg of ['bone', 'bone-dim', 'bone-faint', 'sodium', 'danger', 'good']) {
    for (const bg of ['concrete-deep', 'concrete-deeper']) {
      const c = contrast(token(fg), token(bg));
      if (!(c >= 4.5)) poor.push(`${fg} on ${bg} ${c.toFixed(2)}`);
    }
  }
  check(!poor.length, 'every text colour is 4.5:1 or better on both backgrounds', `hard to read: ${poor.join(', ')}`);
  const muddy = [...css.matchAll(/([^{}]+)\{[^{}]*[;{\s]color:\s*var\(--(rust|verdigris)\)/g)].map((m) => m[1].trim());
  check(!muddy.length, 'no sentence is written in the dark rust or green', `dark text colours on: ${muddy.join(', ')}`);
}

console.log(failures.length ? `\nFAIL look: ${failures.length}` : '\nPASS look');
process.exit(failures.length ? 1 : 0);
