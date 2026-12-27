#!/usr/bin/env node
/**
 * flow.mjs — the first hours: what the levels hold, what the orders say, and
 * that no shortage is a trap.
 *
 * Run: node test/flow.mjs
 */

import { readFileSync } from 'node:fs';
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { BAL } from '../src/config/balance.js';
import { manifestFor } from '../src/data/sections.js';
import { getItem } from '../src/data/items.js';
import { affordable, canBuild, build, canRepair, repair, repairCost, siteAt } from '../src/sim/build.js';
import { inService } from '../src/sim/economy.js';
import { autoAssign } from '../src/sim/jobs.js';
import { carryOut, directives, topDirective, directiveVerb } from '../src/sim/directives.js';
import { targets } from '../src/sim/sorties.js';
import { exportSave, importSave } from '../src/core/save.js';
import { unlocked, lockReason, UNLOCKS } from '../src/sim/unlocks.js';
import { followOrder, answerAll } from './autopilot.mjs';

let failed = 0;
const check = (label, bad) => {
  if (bad) failed++;
  console.log(bad ? `FAIL  ${label}: ${bad}` : `ok    ${label}`);
};

registerCoreReducers();
const SHIFTS = BAL.time.CYCLES_PER_DAY;
const SLOTS = BAL.silo.slotsPerFloor;

function silo(seed = 1) {
  const store = createStore(createNewGame({ seed, now: 1_700_000_000_000 }));
  store.silent = true;
  store.dispatchAll(autoAssign(store.state));
  return { store, s: store.state, game: new Game(store) };
}

/** Let everybody in and press the order's button twice a shift. */
function obey({ store, s, game }, days, look = () => {}) {
  for (let shift = 0; shift < days * SHIFTS; shift++) {
    store.dispatchAll(answerAll(s));
    for (let press = 0; press < 2; press++) {
      look(s);
      const actions = followOrder(s, topDirective(s));
      if (!actions) break;
      look(s, actions);
      store.dispatchAll(actions);
    }
    game.runCycles(1);
  }
}

const rooms = (s, type) => Object.values(s.silo.rooms).filter((r) => r.type === type);
const lit = (s, type) => rooms(s, type).some(inService);

// ------------------------------------------------------------- the levels ---

const plan = Array.from({ length: BAL.silo.totalFloors }, (_, i) => manifestFor(i + 1));
const firstOn = (...types) => plan.findIndex((m) => m.some((r) => types.includes(r.type))) + 1;

{
  const WANT = [
    ['laboratory', 5], ['armory', 5], ['airlock', 7], ['suit_bay', 7],
    ['barracks|training_yard', 7], ['sheriffs_office', 8], ['radio_room', 9],
  ];
  const late = WANT.map(([t, by]) => [t, firstOn(...t.split('|')), by]).filter(([, at, by]) => !(at > 0 && at <= by));
  check('every system stands on level 9 or above', late.map(([t, at, by]) => `${t} is on ${at || 'no level'}, wanted by ${by}`).join('; '));
}
{
  const free = plan.map((m) => SLOTS - m.reduce((n, r) => n + r.width, 0));
  const near = free.slice(3, 10).filter((n) => n > 0).length;
  const all = free.slice(3).filter((n) => n > 0).length;
  check('some levels have a bare bay, and none has more than one',
    near < 3 ? `only ${near} of levels 4 to 10` : all < 40 ? `only ${all} levels`
      : free.slice(3).some((n) => n < 0 || n > 1) ? 'a level is short or overfull' : null);

  const dull = plan.map((m, i) => [i + 1, m.filter((r) => ['residences', 'storage_depot'].includes(r.type)).reduce((n, r) => n + r.width, 0)])
    .filter(([n, bays]) => n > 3 && bays > SLOTS / 2);
  check('no level is mostly beds and shelves', dull.map(([n, bays]) => `level ${n} has ${bays} bays`).join(', '));
}
{
  // Build in the bare bay of level 4, the first a player meets.
  const { store, s, game } = silo();
  store.dispatch({ type: 'EXCAVATION_START', floor: 4, untilCycle: s.clock.cycle + 1 });
  game.runCycles(2);
  const floor = s.silo.floors[3];
  const slot = floor.slots.findIndex((id) => id == null);
  store.dispatch({ type: 'RESOURCE_SET', values: { scrap: 900, parts: 90 } });
  if (floor.excavated && slot >= 0) store.dispatchAll(build(s, 4, slot, 'residences'));
  check('the bare bay on level 4 can be built in',
    !floor.excavated ? 'level 4 never opened' : slot < 0 ? 'there is none'
      : floor.slots[slot] == null ? `refused: ${canBuild(s, 4, slot, 'residences').reason}` : null);
}

// ---------------------------------------------------------- without research ---

{
  const { store, s, game } = silo();
  const put = (type, floor) => {
    const room = Object.values(s.silo.rooms).find((r) => r.type === 'residences' && r.floor <= 3) || rooms(s, 'storage_depot')[0];
    store.dispatch({ type: 'ROOM_PATCH', id: room.id, patch: { type, condition: 100, found: false, powered: true } });
    return room;
  };
  const before = UNLOCKS.filter((u) => unlocked(s, u.id)).map((u) => u.id);
  put('radio_room');
  game.runDays(1);
  check('a working Radio Room needs no research',
    before.includes('radio') ? 'the panel was open already' : !unlocked(s, 'radio') ? `radio tier ${s.world.radioTier}, ${lockReason(s, 'radio')}` : null);
  check('the first suit needs no research', getItem('suit_1').unlock || null);
}

// ------------------------------------------------------------- the orders ---

{
  const problems = new Map();
  const note = (d, what) => problems.set(`${d.id}: ${what}`, `"${d.text}" / "${d.why}"`);
  const PLAIN = new Set(['excavate', 'restore', 'repair', 'upgrade', 'refit', 'demolish', 'call', 'clear', 'shore', 'assign', 'research', 'open', 'wake', 'do']);
  const seen = new Set();
  let moves = 0;
  let days = 0;

  const inspect = (s, actions) => {
    if (actions) {
      moves += actions.filter((a) => a.type === 'CITIZEN_ASSIGN' && s.citizens[a.citizenId]?.job).length;
      return;
    }
    const deep = s.silo.floors.filter((f) => f.excavated).length;
    for (const d of directives(s)) {
      seen.add(d.id);
      if (d.text.length >= 40) note(d, `text is ${d.text.length} long`);
      if (/\b(floor|level) \d/i.test(d.text)) note(d, 'text names its floor');
      if (/\bwait\b/i.test(`${d.text} ${d.why}`)) note(d, 'tells the player to wait');
      if (d.why.length > 90) note(d, `why is ${d.why.length} long`);
      if (!/^[A-Z0-9].*[^.]\.$/.test(d.why)) note(d, 'why is not a sentence');
      if (/[.!?] \S/.test(d.why)) note(d, 'why is more than one sentence');
      if (/[—–]|undefined|NaN|null/.test(d.text + d.why)) note(d, 'stray characters');
      if (/\ba [AEIOU]/.test(d.text + d.why)) note(d, 'a before a vowel');

      const about = s.silo.rooms[d.roomId]?.type;
      if (d.verb === 'restore' && d.kind && about !== d.kind && !/power/.test(d.why)) note(d, `points at the ${about}`);

      const v = directiveVerb(s, d);
      if (!v || !PLAIN.has(v.verb) || !v.label || v.label.length > 14) note(d, `verb ${JSON.stringify(v)}`);
      else if ((d.blocked || d.wait) && v.verb !== 'open') note(d, 'offers a button it cannot honour');
      else if (['restore', 'repair', 'upgrade', 'demolish'].includes(v.verb) && !s.silo.rooms[v.roomId]) note(d, 'points at no room');
      else if (v.verb === 'refit' && !siteAt(s, v)) note(d, 'points at nothing to refit');
      else if (v.verb === 'shore' && !v.floor) note(d, 'points at no floor');
      else if (v.verb === 'research' && !v.research) note(d, 'names no research');
      else if (v.verb === 'do' && !carryOut(s, d).length) note(d, 'has a button that does nothing');
      else if (d.cost && !d.wait && !affordable(s, d.cost) && !d.blocked) note(d, 'costs more than there is and does not say so');
      else if (v.verb === 'open' && !unlocked(s, v.panel)) note(d, `opens ${v.panel}, which is still shut`);
      if (d.id === 'hideouts' && deep < 20) note(d, `rips a room out on level ${deep}`);
    }
  };
  for (const seed of [4, 5]) {
    const run = silo(seed);
    obey(run, 45, inspect);
    days += 45;
  }
  // Things a good player seldom meets.
  const broken = silo(6);
  obey(broken, 25, inspect);
  const { store, s, game } = broken;
  const upset = [
    ['a brownout', () => rooms(s, 'generator_hall').forEach((r) => store.dispatch({ type: 'ROOM_PATCH', id: r.id, patch: { condition: 12 } }))],
    ['a raid', () => { s.world.pendingRaid = { siloId: 5, day: s.clock.day, strength: 9000 }; }],
    ['empty stores', () => store.dispatch({ type: 'RESOURCE_SET', values: { scrap: 0, parts: 0, water: 30, food: 30, fuel: 5, filters: 0 } })],
    ['a failing floor', () => { s.silo.floors[4].integrity = 20; }],
    ['nobody armed', () => { s.military.squadIds.forEach((id) => { s.military.squads[id].members = []; }); }],
  ];
  for (const [, upsetIt] of upset) { upsetIt(); inspect(s); game.runCycles(1); inspect(s); }

  for (const [what, text] of [...problems].slice(0, 12)) console.log(`      ${what}  ${text}`);
  check(`${seen.size} kinds of order are short, plain and followable`, problems.size ? `${problems.size} problems` : seen.size < 25 ? `only ${seen.size} kinds seen` : null);
  check('people are not shuffled from room to room', moves / days > 3 ? `${(moves / days).toFixed(1)} moves a day` : null);

  // Some orders take a rare silo to meet, so read their words as well.
  const source = readFileSync(new URL('../src/sim/directives.js', import.meta.url), 'utf8');
  // An order whose verb the shell does not know is an order with no button.
  const shell = readFileSync(new URL('../src/ui/shell.js', import.meta.url), 'utf8');
  const wired = shell.slice(shell.indexOf('  verbAction(v, d) {'), shell.indexOf('}[v.verb]'));
  const verbs = [...new Set([...source.matchAll(/verb: '([a-z]+)'/g)].map((m) => m[1]))];
  const dead = verbs.filter((v) => !new RegExp(`^\\s+${v}: \\(\\) =>`, 'm').test(wired));
  check(`all ${verbs.length} kinds of order have a button that does something`, verbs.length < 10 ? 'too few found, so the pattern is stale' : dead.join(', '));
  const said = [...source.matchAll(/text: '([^']+)'/g), ...source.matchAll(/open\('\w+', '([^']+)'/g)].map((m) => m[1]);
  const long = said.filter((t) => t.length >= 40);
  check(`all ${said.length} fixed titles fit the card`, said.length < 15 ? 'too few found, so the pattern is stale' : long.join(' / '));

  // The shell asks again on every repaint. It once took 60 ms by day 40.
  let best = Infinity;
  for (let i = 0; i < 20; i++) {
    const t = performance.now();
    directives(s);
    best = Math.min(best, performance.now() - t);
  }
  check('working the orders out is quick', best > 25 ? `${best.toFixed(0)} ms at best` : null);
}

// -------------------------------------------------------------- the traps ---

{
  const { store, s } = silo();
  // Written out, not read from the balance file, or emptying that list passes.
  const LIFE = ['generator_hall', 'water_reclaimer', 'air_filtration', 'hydroponics', 'recycling', 'workshop'];
  const price = (type) => repairCost({ id: 0, type, floor: 4, slot: 0, width: 2, level: 1, condition: 15, found: true, staff: [] }, 85);
  const free = LIFE.filter((type) => (price(type).parts || 0) > 0 || !(price(type).scrap > 0));
  check('restoring what keeps people alive takes no parts, though a Laboratory does', !(price('laboratory').parts > 0) ? 'nothing takes parts, so this proves nothing' : free.join(', '));
  const worn = repairCost({ id: 0, type: 'laboratory', floor: 5, slot: 0, width: 2, level: 1, condition: 60, found: false, staff: [] }, 40);
  check('and mending any room that is already running takes none', worn.parts > 0 ? `${worn.parts} parts` : !(worn.scrap > 0) ? 'it is free' : null);
  const hall = rooms(s, 'generator_hall')[0];
  store.dispatch({ type: 'ROOM_PATCH', id: hall.id, patch: { condition: 20 } });
  store.dispatch({ type: 'RESOURCE_SET', values: { parts: 0, scrap: 400 } });
  const mend = canRepair(s, hall.id);
  if (mend.ok) store.dispatchAll(repair(s, hall.id));
  check('a worn generator can be repaired with no parts', !mend.ok ? mend.reason : hall.condition < 90 ? `it only reached ${hall.condition}%` : null);
}
{
  const stuck = [];
  for (const seed of [1, 2]) {
    const run = silo(seed);
    obey(run, 8);
    const { store, s } = run;
    store.dispatch({ type: 'RESOURCE_SET', values: { scrap: 0, parts: 0 } });
    for (const type of ['generator_hall', 'recycling', 'workshop']) {
      for (const r of rooms(s, type)) if (inService(r)) store.dispatch({ type: 'ROOM_PATCH', id: r.id, patch: { condition: 25 } });
    }
    const people = s.citizenIds.length;
    obey(run, 20);
    const plant = s.power;
    if (plant.generation < plant.demand * 0.95) stuck.push(`seed ${seed}: ${Math.round(plant.generation)} power for ${Math.round(plant.demand)}`);
    if (!lit(s, 'recycling') || !(s.flows.scrap.in > 5)) stuck.push(`seed ${seed}: no salvage coming in`);
    if (!(s.flows.parts.in > 0)) stuck.push(`seed ${seed}: no parts coming in`);
    if (s.citizenIds.length < people) stuck.push(`seed ${seed}: ${people - s.citizenIds.length} people lost`);
  }
  check('a silo with nothing left and everything worn gets back on its feet', stuck.join('; '));
}
{
  // Nobody pressing anything, no salvage room, no scrap.
  const { store, s, game } = silo();
  for (const r of rooms(s, 'recycling')) store.dispatch({ type: 'ROOM_PATCH', id: r.id, patch: { condition: 0, powered: false } });
  store.dispatch({ type: 'RESOURCE_SET', values: { scrap: 0 } });
  game.runDays(3);
  const got = s.resources.scrap;
  check('people strip scrap by hand when there is none', got < 30 ? `${got.toFixed(0)} scrap after three days` : null);
}
{
  // Water going down is said while there is time, with something to press.
  const { store, s, game } = silo();
  for (const r of rooms(s, 'water_reclaimer')) store.dispatch({ type: 'ROOM_PATCH', id: r.id, patch: { condition: 8 } });
  store.dispatch({ type: 'RESOURCE_SET', values: { water: 200 } });
  game.runCycles(2);
  const warned = directives(s).find((d) => d.id === 'runway_water');
  const drop = s.flows.water.out - s.flows.water.in;
  const days = s.resources.water / (drop * SHIFTS);
  check('water running out is the order, days ahead', drop <= 0 ? 'the fixture is not losing water'
    : !warned ? `${days.toFixed(1)} days left and no order says so`
      : days < 2 ? `only ${days.toFixed(1)} days ahead` : topDirective(s).id !== 'runway_water' ? `the top order is ${topDirective(s).id}`
        : !followOrder(s, warned) ? 'and it has nothing to press' : null);
}

{
  // Loading a save must not lose what the stores were doing.
  const { s, game } = silo();
  game.runDays(1);
  const back = importSave(exportSave(s));
  check('the flows are still there after a save is loaded', JSON.stringify(back.flows) === JSON.stringify(s.flows) && s.flows.scrap ? null : JSON.stringify(back.flows));
}
{
  // The bar may name a target to rob. Never one of the silos on good terms.
  const wrong = [];
  let named = 0;
  for (const seed of [1, 2, 3]) {
    const run = silo(seed);
    obey(run, 25, (s, actions) => {
      const d = actions && topDirective(s);
      if (d?.id !== 'sortie') return;
      const t = targets(s).find((x) => x.id === d.target);
      const them = s.world.silos[t.siloId];
      named++;
      if (t.kind !== 'aid' && ['radio', 'trade', 'allied'].includes(them.contact) && (them.reputation || 0) >= 0) wrong.push(`seed ${seed} day ${s.clock.day}: ${t.kind} of ${them.name}`);
    });
  }
  check('no order robs a silo on good terms', named < 3 ? `only ${named} sorties were ordered` : wrong.join('; '));
}

console.log(failed ? `\n${failed} FAILED` : '\nall ok');
process.exit(failed ? 1 : 0);
