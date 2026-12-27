#!/usr/bin/env node
/**
 * hands.mjs — what is done on the silo itself: crates, people asleep behind the
 * seals, the signs, and picking somebody up. None of it happens unless a finger
 * does it, so none of the campaigns would notice it breaking.
 *
 * Plain node, on the stand-in page in fakepage.mjs.
 *
 * Run: node test/hands.mjs
 */

import { canvas } from './fakepage.mjs';

const { BAL } = await import('../src/config/balance.js');
const { Store } = await import('../src/core/store.js');
const { registerCoreReducers } = await import('../src/core/reducers.js');
const { createNewGame, rehydrate } = await import('../src/core/newgame.js');
const { migrate } = await import('../src/core/save.js');
const { Game } = await import('../src/core/game.js');
const { autoAssign } = await import('../src/sim/jobs.js');
const { getRoom } = await import('../src/data/rooms.js');
const { manifestFor, sleepersOn } = await import('../src/data/sections.js');
const crates = await import('../src/sim/crates.js');
const sleepers = await import('../src/sim/sleepers.js');
const { inService } = await import('../src/sim/economy.js');
const { fullName } = await import('../src/sim/population.js');
const { SiloRenderer, SLOT_W, FLOOR_H } = await import('../src/render/canvas.js');
const { signsInView, drawSigns, signAt, canCarry } = await import('../src/render/signs.js');
const { citizensInView } = await import('../src/render/citizens.js');

let failed = 0;
const check = (cond, good, bad = '') => { if (!cond) failed++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${good}${cond || !bad ? '' : ` (${bad})`}`); };

registerCoreReducers();
const silo = (seed = 0x51102024, levels = 0) => {
  const store = new Store(createNewGame({ seed, now: 1_700_000_000_000 }));
  store.silent = true;
  const game = new Game(store);
  store.dispatchAll(autoAssign(store.state));
  for (let n = BAL.silo.startExcavatedFloors + 1; n <= levels; n++) {
    store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: n, outcome: {}, manifest: manifestFor(n), sleepers: sleepersOn(n) });
  }
  return { store, game, s: store.state };
};
const rooms = (s) => Object.values(s.silo.rooms);
const badNumber = (node, path = '') => {
  if (typeof node === 'number') return Number.isNaN(node) ? path : null;
  if (!node || typeof node !== 'object') return null;
  for (const [k, v] of Object.entries(node)) { const at = badNumber(v, `${path}.${k}`); if (at) return at; }
  return null;
};

// ---- 1. crates ---------------------------------------------------------------
{
  const { store, game, s } = silo(7, 6);
  let most = 0, dark = 0;
  for (let i = 0; i < 40; i++) {
    game.runCycles(1);
    const at = rooms(s).filter((r) => r.crate);
    most = Math.max(most, at.length);
    dark += at.filter((r) => r.found || !inService(r)).length;
  }
  check(most > 1 && most <= BAL.crates.most, 'crates wait, and only so many', `${most} at once, ${BAL.crates.most} allowed`);
  check(!dark, 'and never in a dark room');
  const room = rooms(s).find((r) => r.crate && r.crate.key !== 'research');
  const { key, amount } = room.crate;
  s.resources[key] = 0;
  store.dispatchAll(crates.collect(s, room.id));
  check(amount > 0 && s.resources[key] === amount && !room.crate, 'one goes into the stores');
  check(!crates.collect(s, room.id).length, 'once');
  check(!badNumber(s), 'and every number is still a number', badNumber(s));

  // Worth reaching for, and not a second economy.
  const a = silo(7), b = silo(7);
  let taken = 0;
  for (let i = 0; i < 80; i++) {
    a.game.runCycles(1); b.game.runCycles(1);
    for (const r of rooms(b.s).filter((x) => x.crate)) { if (r.crate.key === 'scrap') taken += r.crate.amount; b.store.dispatchAll(crates.collect(b.s, r.id)); }
  }
  const made = 80 * (a.s.flows.scrap?.in || 0);
  check(taken > 0 && taken < made * 0.6, 'taking them all is worth having and no second living', `${Math.round(taken)} scrap in crates against ${Math.round(made)} made`);
}

// ---- 2. people behind the seals ------------------------------------------------
{
  const { store, s } = silo(7, 6);
  check(BAL.silo.startExcavatedFloors > 0 && [1, 2, 3].every((n) => !sleepersOn(n)) && sleepersOn(4) > 0, 'nobody sleeps on the lit levels, and somebody does on the first one down');
  const levels = Array.from({ length: BAL.silo.totalFloors }, (_, i) => sleepersOn(i + 1));
  const with_ = levels.filter(Boolean).length;
  check(with_ >= 20 && with_ <= 60 && Math.max(...levels) <= 4, 'and now and then all the way down', `${with_} levels`);

  const n = sleepers.levelsAsleep(s)[0];
  const faces = sleepers.peopleAsleep(s, n).map((c) => fullName(c));
  const { count, cost } = sleepers.canWake(s, n);
  const [was, food, water] = [s.citizenIds.length, s.resources.food, s.resources.water];
  store.dispatchAll(sleepers.wake(s, n));
  const up = s.citizenIds.slice(-count).map((x) => s.citizens[x]);
  check(s.citizenIds.length === was + count && new Set(s.citizenIds).size === was + count && !s.silo.floors[n - 1].sleepers, 'waking a level gets everybody on it up, once');
  check(up.map((c) => fullName(c)).join() === faces.join(), 'and they are the people on the sheet');
  check(s.resources.food === food - cost.food && s.resources.water === water - cost.water && cost.food > 0, 'it costs food and water');
  check(up.every((c) => c.age >= BAL.citizens.workingAgeMin && canCarry(s, c)), 'and every one of them can work');
  const m = sleepers.levelsAsleep(s)[0];
  s.resources.food = 1;
  check(m && !sleepers.canWake(s, m).ok && sleepers.canWake(s, m).reason && !sleepers.wake(s, m).length, 'nobody is woken into an empty larder');
  s.resources.food = 500;
  s.air.capacity = s.citizenIds.length;
  check(!sleepers.canWake(s, m).ok, 'or into air that is spoken for');
}

// ---- 3. the signs ---------------------------------------------------------------
{
  const { store, s } = silo(7, 6);
  const glass = canvas({ left: 0, top: 160, width: 390, height: 560 });
  const r = new SiloRenderer(glass, store);
  const view = () => { r._drawnCamX = r._drawnCamY = undefined; r.signs = signsInView(s, r); drawSigns(glass.getContext(), s, r, r.signs); return r.signs; };
  s.silo.floors[5].occupied = null;
  const kinds = () => new Set(view().map((x) => x.kind));
  r.frameLit();
  check(kinds().has('name'), 'close up, a room says what it is');
  r.focusFloor(5, true);
  const all = view();
  check(all.some((x) => x.kind === 'light') && all.some((x) => x.kind === 'wake'), 'dark rooms and sleepers have signs', [...kinds()].join(' '));
  const buttons = all.filter((x) => x.kind !== 'name');
  check(buttons.every((x) => x.box.w >= BAL.feel.tapBox && x.box.h >= BAL.feel.tapBox), 'and every one is big enough for a thumb');
  check(all.filter((x) => x.kind === 'name').every((x) => !x.box), 'a name is not a button');
  const light = all.find((x) => x.kind === 'light');
  check(signAt(all, light.box.x + light.box.w / 2, light.box.y + light.box.h / 2) === light, 'a tap finds the sign under it');
  r.advised = light.roomId;
  check(view().filter((x) => x.kind === 'light' && !x.quiet).length === 1, 'only the room on the order bar is lit up solid');

  const door = view().find((x) => x.kind === 'door');
  check(door?.floor === 7, 'the next seal has its price on it');
  store.dispatch({ type: 'FLOOR_PATCH', n: 5, patch: { occupied: { enemy: 'raider', count: 3, level: 1, since: 0, tries: 0 } } });
  check(view().some((x) => x.kind === 'clear' && x.floor === 5) && !view().some((x) => x.kind === 'light' && x.floor === 5), 'a level somebody holds offers a fight and nothing else');

  const far = rooms(s).find((x) => x.floor === 1 && inService(x));
  store.dispatch({ type: 'ROOM_PATCH', id: far.id, patch: { crate: { key: 'scrap', amount: 5 } } });
  r.focusFloor(12, true);
  const jump = view().find((x) => x.kind === 'jump');
  check(jump?.way === 'up' && jump.roomId === far.id, 'a crate out of sight has an arrow to it');
  r.setZoom(1); r.focusFloor(2, true);
  check(!kinds().has('name') && !kinds().has('light') && kinds().has('crate'), 'standing back there are only doors, people and crates', [...kinds()].join(' '));
}

// ---- 4. picking somebody up ------------------------------------------------------
{
  const { store, game, s } = silo(7);
  game.runCycles(1);
  const glass = canvas({ left: 0, top: 160, width: 390, height: 560 });
  const r = new SiloRenderer(glass, store);
  r.frameLit();
  const got = [];
  r.onLift = (c) => got.push(['lift', c.id]);
  r.onDrop = (id, hit, moved) => got.push(['drop', id, hit?.roomId, moved]);
  r.onTap = () => got.push(['tap']);
  const p = citizensInView(s, r).find((q) => canCarry(s, q.c) && Math.abs(q.x - r.camX) * r.scale < 150 && (q.y - r.camY) * r.scale > 60);
  const at = { x: r.w / 2 + (p.x - r.camX) * r.scale, y: 160 + (p.y - 7 - r.camY) * r.scale };
  const wait = (ms) => new Promise((f) => setTimeout(f, ms));

  glass.fire('pointerdown', at.x, at.y);
  await wait(BAL.feel.holdMs + 40);
  check(got[0]?.[0] === 'lift' && r.carry, 'a finger held on somebody picks them up', JSON.stringify(got));
  const to = rooms(s).find((x) => getRoom(x.type).staff && inService(x) && x.id !== s.citizens[r.carry.id].job?.roomId);
  r.focusRoom(to, true);
  const drop = { x: r.w / 2 + ((to.slot + to.width / 2) * SLOT_W - r.camX) * r.scale, y: 160 + ((to.floor - 0.5) * FLOOR_H - r.camY) * r.scale };
  const cam = r.camY;
  glass.fire('pointermove', drop.x, drop.y);
  check(r.camY === cam, 'and the silo does not drag along with them');
  glass.fire('pointerup', drop.x, drop.y);
  check(got[1]?.[0] === 'drop' && got[1][2] === to.id && got[1][3] && !r.carry, 'letting go puts them in the room under it', JSON.stringify(got[1]));

  got.length = 0;
  glass.fire('pointerdown', drop.x, drop.y);
  glass.fire('pointermove', drop.x + 20, drop.y + 60);
  await wait(BAL.feel.holdMs + 40);
  glass.fire('pointerup', drop.x + 20, drop.y + 60);
  check(!got.length && !r.carry, 'a drag is still a drag');
  glass.fire('pointerdown', drop.x, drop.y);
  glass.fire('pointerup', drop.x, drop.y);
  check(got[0]?.[0] === 'tap', 'and a tap is still a tap', JSON.stringify(got));
}

// ---- 5. a silo from the other build that called itself 22 --------------------------
{
  const { s } = silo(7, 5);
  const old = JSON.parse(JSON.stringify(s));
  for (const k of ['goals', 'decisions', 'incidents', 'rivals', 'sorties']) delete old[k];
  old.calls = { pending: null, next: 3, history: [], due: [], answered: 0 };
  old.silo.floors[3].sleepers = 3;
  Object.values(old.silo.rooms)[0].haulAt = 4;
  const back = rehydrate(migrate(old, 22));
  check(back.goals && back.rivals && back.decisions && !back.calls && back.silo.floors[3].sleepers === 3 && !('haulAt' in Object.values(back.silo.rooms)[0]), 'a save from the other build 22 gets what it is missing and keeps its sleepers');
  const store = new Store(back); store.silent = true;
  new Game(store).runDays(3);
  check(store.state.clock.day >= 3 && !badNumber(store.state), 'and plays on', badNumber(store.state));
}

console.log(failed ? `\n${failed} failed` : '\nall ok');
process.exit(failed ? 1 : 0);
