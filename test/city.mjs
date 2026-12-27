/**
 * city.mjs — refits, neighbours, ranks and restores.
 *
 * The rule under test is that a number on a button is the number the silo
 * gets. So most of this forecasts a change, does it through the real store,
 * and compares.
 */

import { createNewGame } from '../src/core/newgame.js';
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { migrate } from '../src/core/save.js';
import { Game } from '../src/core/game.js';
import { BAL } from '../src/config/balance.js';
import { ROOM_LIST, getRoom } from '../src/data/rooms.js';
import { NEIGHBOURS } from '../src/data/neighbours.js';
import { autoAssign } from '../src/sim/jobs.js';
import { staffSlots, roomCapability, computeCaps, simulateCycle, powerPicture } from '../src/sim/economy.js';
import { readEnvironment } from '../src/sim/population.js';
import { layoutFactor, links, boosts } from '../src/sim/layout.js';
import {
  siteAt, siteBlocked, refit, refitPlan, restore, canRestore, upgrade, canUpgrade, canDemolish, demolish, joinNeighbours, excavationCost,
} from '../src/sim/build.js';
import {
  reading, yields, afterUpgrade, forecastRefit, forecastRestore, forecastStrip, headline, onlyOne, refitOptions, serves, worthRefitting, USES,
} from '../src/sim/forecast.js';

registerCoreReducers();

let failed = 0;
const check = (good, text, detail = '') => {
  if (!good) failed++;
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${text}${good || !detail ? '' : `: ${detail}`}`);
};
const same = (a, b) => Math.abs(a - b) < 1e-6;

function silo(seed = 7, days = 1) {
  const store = createStore(createNewGame({ seed, now: 1 }));
  store.silent = true;
  const game = new Game(store);
  store.dispatchAll(autoAssign(store.state));
  if (days) game.runDays(days);
  return { store, game, get s() { return store.state; } };
}
const rooms = (s, type) => Object.values(s.silo.rooms).filter((r) => !type || r.type === type);
const give = (g, res) => g.store.dispatch({ type: 'RESOURCE_DELTA', deltas: res });
const copy = (s) => JSON.parse(JSON.stringify(s));

/** Everything that must hold however the rooms have been moved about. */
function unsound(s) {
  for (const floor of s.silo.floors) {
    for (const [i, id] of floor.slots.entries()) {
      const r = id == null ? null : s.silo.rooms[id];
      if (id != null && !(r && r.floor === floor.n && i >= r.slot && i < r.slot + r.width)) return `floor ${floor.n} bay ${i} points at ${id}`;
    }
  }
  const list = s.silo.powerPriority;
  if (new Set(list).size !== list.length) return 'a room is in the power list twice';
  if (list.some((id) => !s.silo.rooms[id])) return 'the power list names a room that is gone';
  for (const r of rooms(s)) {
    const def = getRoom(r.type);
    const slots = s.silo.floors[r.floor - 1].slots;
    for (let i = 0; i < r.width; i++) if (slots[r.slot + i] !== r.id) return `${r.type} ${r.id} does not hold its own bays`;
    if (r.staff.length > staffSlots(def, r)) return `${r.type} has ${r.staff.length} people on ${staffSlots(def, r)} posts`;
    if (new Set(r.staff).size !== r.staff.length) return `${r.type} counts somebody twice`;
    if (r.found && r.staff.length) return `somebody works in the dark in the ${r.type}`;
    for (const cid of r.staff) if (s.citizens[cid]?.job?.roomId !== r.id) return `${cid} is on the ${r.type} list and works elsewhere`;
  }
  for (const id of s.citizenIds) {
    const c = s.citizens[id];
    if (c.job && !s.silo.rooms[c.job.roomId]?.staff.includes(id)) return `${id} works in a room that does not know them`;
  }
  return null;
}

/** Let the crew finish without letting anything else happen in between. */
function finish(g) {
  const until = Math.max(0, ...rooms(g.s).map((r) => Math.max(r.buildingUntilCycle || 0, r.upgradingUntilCycle || 0)));
  const now = g.s.clock.cycle;
  g.s.clock.cycle = Math.max(now, until);
  g.game.advanceConstruction(g.s.clock.cycle);
  g.s.clock.cycle = now;
}

function openLevel4(g) {
  g.store.dispatch({ type: 'EXCAVATION_START', floor: 4, untilCycle: g.s.clock.cycle });
  g.game.advanceConstruction(g.s.clock.cycle);
}

/** Where two readings differ, or null. */
function differ(want, got) {
  for (const k of ['power', 'air', 'beds', 'research', 'wear']) if (!same(want[k], got[k])) return `${k} promised ${want[k]}, got ${got[k]}`;
  for (const k of Object.keys(want.net)) if (!same(want.net[k], got.net[k])) return `${k} promised ${want.net[k]}, got ${got.net[k]}`;
  return null;
}

// ------------------------------------------------- 1. the promise is kept ---
{
  let tried = 0;
  let wrong = null;
  let broken = null;
  let unpaid = null;
  for (const seed of [3, 7]) {
    for (const width of [1, 3]) {
      const base = silo(seed);
      give(base, { scrap: 3000, parts: 300, alloy: 200 });
      const start = copy(base.s);
      for (const depot of rooms(start, 'storage_depot')) {
        for (const def of ROOM_LIST) {
          const g = base;
          g.store.replace(copy(start));
          const plan = refitPlan(g.s, { roomId: depot.id }, def.id, { width });
          if (!plan.ok) continue;
          const f = forecastRefit(g.s, { roomId: depot.id }, def.id, { width });
          const had = { ...g.s.resources };
          g.store.dispatchAll(refit(g.s, { roomId: depot.id }, def.id, { width }));
          for (const [k, v] of Object.entries(plan.net)) if (!same(had[k] - g.s.resources[k], v)) unpaid ??= `${def.id}: ${k} ${had[k] - g.s.resources[k]} for ${v}`;
          finish(g);
          tried++;
          const d = differ(f.after, reading(g.s));
          if (d) wrong ??= `seed ${seed}, ${def.id} x${width} on floor ${depot.floor}: ${d}`;
          const u = unsound(g.s);
          if (u) broken ??= `${def.id}: ${u}`;
        }
      }
    }
  }
  check(tried >= 100, `${tried} refits forecast, paid for and finished`);
  check(!wrong, 'each one changed the silo by exactly what the sheet said', wrong);
  check(!unpaid, 'each one cost exactly its price', unpaid);
  check(!broken, 'and left every bay, post and power rank in order', broken);
}

// The same through real shifts: wear and mood move a little, the promise holds.
{
  const g = silo(7, 0);
  g.game.runCycles(1);
  const depot = rooms(g.s, 'storage_depot').find((r) => r.floor === 1);
  const f = forecastRefit(g.s, { roomId: depot.id }, 'generator_hall', { width: 2 });
  g.store.dispatchAll(refit(g.s, { roomId: depot.id }, 'generator_hall', { width: 2 }));
  g.game.runCycles(f.plan.shifts + 1);
  const p = g.s.power;
  check(f.after.power - f.before.power > 10 && Math.abs(p.generation - p.demand - f.after.power) < 2,
    'a depot on floor 1 becomes the power it promised, shifts later',
    `promised ${f.after.power.toFixed(1)}, strip says ${(p.generation - p.demand).toFixed(1)}`);
}

// ------------------------------------------------------ 2. what can go ---
{
  const g = silo();
  give(g, { scrap: 5000, parts: 500, alloy: 200 });
  const water = rooms(g.s, 'water_reclaimer')[0];
  check(!refitPlan(g.s, { roomId: water.id }, 'cafeteria').ok && !canDemolish(g.s, water.id).ok && !refit(g.s, { roomId: water.id }, 'cafeteria').length,
    'the only water reclaimer cannot be ripped out');

  const depot = rooms(g.s, 'storage_depot').find((r) => r.width === 3);
  g.store.dispatchAll(refit(g.s, { roomId: depot.id }, 'water_reclaimer', { width: 1 }));
  check(!!siteBlocked(g.s, siteAt(g.s, { roomId: water.id })), 'not even while a second one is being fitted out');
  finish(g);
  check(!siteBlocked(g.s, siteAt(g.s, { roomId: water.id })), 'once the second one runs, it can');

  const locked = refitPlan(g.s, { roomId: depot.id }, 'chem_lab');
  check(!locked.ok && /Research/.test(locked.reason) && !refit(g.s, { roomId: depot.id }, 'chem_lab').length, 'a room nobody has researched stays locked and says so', locked.reason);

  // Taking one bay of three leaves the other two alone.
  const g2 = silo();
  give(g2, { scrap: 5000, parts: 500 });
  const three = rooms(g2.s, 'storage_depot').find((r) => r.width === 3);
  const capsBefore = computeCaps(g2.s).scrap;
  g2.store.dispatchAll(refit(g2.s, { roomId: three.id }, 'workshop', { width: 1 }));
  const left = g2.s.silo.rooms[three.id];
  check(left?.type === 'storage_depot' && left.width === 2 && same(capsBefore - computeCaps(g2.s).scrap, BAL.resources.depotCapBonus.scrap),
    'one bay of three goes and the other two still hold stores');

  // A crewed room: its people go to the new one or back in the pool.
  const g3 = silo();
  give(g3, { scrap: 5000, parts: 500 });
  const press = rooms(g3.s, 'recycling')[0];
  const crew = [...press.staff];
  const plan = refitPlan(g3.s, { roomId: press.id }, 'storage_depot');
  const worn = copy(g3.s);
  worn.silo.rooms[press.id].condition = 20;
  check(plan.salvage.scrap > 0 && plan.net.scrap === plan.cost.scrap - plan.salvage.scrap &&
    refitPlan(worn, { roomId: press.id }, 'storage_depot').salvage.scrap < plan.salvage.scrap,
  'the price counts what the old room is worth, and a worn room is worth less');
  g3.store.dispatchAll(refit(g3.s, { roomId: press.id }, 'storage_depot'));
  const now = g3.s.silo.rooms[press.id];
  check(crew.length > 0 && now.type === 'storage_depot' && !unsound(g3.s) && crew.every((id) => !g3.s.citizens[id].job && g3.s.citizens[id].status === 'idle'),
    'a refit that needs nobody lets the old crew go', unsound(g3.s));
  const g4 = silo();
  give(g4, { scrap: 5000, parts: 500 });
  const old = rooms(g4.s, 'recycling')[0];
  g4.store.dispatchAll(refit(g4.s, { roomId: old.id }, 'cafeteria'));
  check(g4.s.silo.rooms[old.id].staff.length === 2 && !unsound(g4.s), 'one that needs people comes with them', unsound(g4.s));
  check(g3.s.silo.powerPriority.includes(press.id), 'and the new room has a place in the power list');

  // Nothing is made while the fitters are in.
  const before = silo();
  give(before, { scrap: 5000, parts: 500 });
  const d = rooms(before.s, 'storage_depot').find((r) => r.width === 3);
  before.store.dispatchAll(refit(before.s, { roomId: d.id }, 'residences', { width: 1 }));
  const building = rooms(before.s, 'residences').find((r) => r.buildingUntilCycle);
  const without = copy(before.s);
  without.silo.floors[building.floor - 1].slots[building.slot] = null;
  delete without.silo.rooms[building.id];
  check(readEnvironment(before.s).housing === readEnvironment(without).housing && same(powerPicture(before.s).demand, powerPicture(without).demand),
    'a room being fitted out sleeps nobody and draws nothing');
}

// ------------------------------------------------ 3. dark rooms and bare bays ---
{
  const g = silo();
  give(g, { scrap: 6000, parts: 600, alloy: 200 });
  openLevel4(g);
  const dark = rooms(g.s).filter((r) => r.found);
  check(dark.length > 2, `floor 4 opens with ${dark.length} dark rooms`);
  const start = copy(g.s);

  let wrong = null;
  for (const r of dark) {
    g.store.replace(copy(start));
    const f = forecastRestore(g.s, r.id);
    g.store.dispatchAll(restore(g.s, r.id));
    const d = differ(f.after, reading(g.s));
    if (d) wrong ??= `${r.type}: ${d}`;
    if (unsound(g.s)) wrong ??= unsound(g.s);
    const lit = Object.values(g.s.silo.rooms).find((x) => x.floor === r.floor && r.slot >= x.slot && r.slot < x.slot + x.width);
    if (lit.found) wrong ??= `${r.type} is still dark`;
    if (f.check.crew.length !== lit.staff.length) wrong ??= `${r.type} promised ${f.check.crew.length} hands, got ${lit.staff.length}`;
  }
  check(!wrong, 'restoring any of them does what its card said, crew and all', wrong);

  g.store.replace(copy(start));
  const poor = copy(start);
  poor.resources.scrap = 1;
  check(!canRestore(poor, dark[0].id).ok && !restore(poor, dark[0].id).length, 'and never by halves: no money, no restore');

  const d0 = dark.find((r) => r.width >= 2);
  g.store.dispatchAll(refit(g.s, { roomId: d0.id }, 'cafeteria', { width: d0.width }));
  finish(g);
  const made = g.s.silo.rooms[g.s.silo.floors[3].slots[d0.slot]];
  check(made.type === 'cafeteria' && !made.found && !unsound(g.s), 'a dark room can be refitted without restoring it first', unsound(g.s));

  g.store.replace(copy(start));
  const spare = rooms(g.s, 'storage_depot').find((r) => r.floor === 2);
  g.store.dispatchAll(demolish(g.s, spare.id));
  const site = siteAt(g.s, { floor: 2, slot: spare.slot + 1 });
  const f = forecastRefit(g.s, { floor: 2, slot: spare.slot + 1 }, 'cafeteria', { width: 2 });
  g.store.dispatchAll(refit(g.s, { floor: 2, slot: spare.slot + 1 }, 'cafeteria', { width: 2 }));
  finish(g);
  check(!site.room && site.width === spare.width && !differ(f.after, reading(g.s)) && !unsound(g.s), 'an empty bay takes a room the same way', differ(f.after, reading(g.s)) || unsound(g.s));
}

// ---------------------------------------------------------- 4. neighbours ---
{
  const unknown = NEIGHBOURS.flatMap((n) => [n.a, n.b]).filter((t) => !getRoom(t));
  check(!unknown.length, 'every room in the neighbour table exists', unknown.join(', '));
  const wants = [['water_reclaimer', 'hydroponics'], ['generator_hall', 'recycling'], ['laboratory', 'archive'], ['clinic', 'chem_lab'], ['armory', 'training_yard'], ['residences', 'cafeteria']];
  const s = silo().s;
  const pair = (a, b, dark) => {
    const t = copy(s);
    const mk = (id, type, slot) => ({ ...rooms(t)[0], id, type, slot, width: 1, floor: 1, level: 1, condition: 100, staff: [], found: false, breached: false, powered: true, buildingUntilCycle: 0 });
    t.silo.rooms = { a: mk('a', a, 0), b: { ...mk('b', b, 1), found: !!dark } };
    t.silo.floors[0].slots = ['a', 'b', null, null, null, null];
    for (const f of t.silo.floors.slice(1)) f.slots = f.slots.map(() => null);
    return t;
  };
  const weak = wants.filter(([a, b]) => { const t = pair(a, b); return !(layoutFactor(t, t.silo.rooms.a) > 1 && layoutFactor(t, t.silo.rooms.b) > 1 && links(t, 1)[0]?.good); });
  check(!weak.length, 'the six pairs anyone would guess help each other, and the wall is marked', weak.join('; '));
  const noisy = pair('generator_hall', 'residences');
  check(layoutFactor(noisy, noisy.silo.rooms.b) < 1 && layoutFactor(noisy, noisy.silo.rooms.a) === 1 && links(noisy, 1)[0].good === false,
    'a generator beside beds costs beds and nothing else');
  const dim = pair('water_reclaimer', 'hydroponics', true);
  check(layoutFactor(dim, dim.silo.rooms.a) === 1 && !links(dim, 1).length, 'a dark room helps nobody');

  // And it reaches the economy, not just the card.
  const g = silo();
  const crop = rooms(g.s, 'hydroponics')[0];
  const tank = rooms(g.s, 'water_reclaimer')[0];
  const flow = (st) => simulateCycle(st).find((a) => a.type === 'FLOWS_SET').flows;
  const apart = copy(g.s);
  apart.silo.rooms[tank.id].type = 'storage_depot';
  const lift = roomCapability(g.s, crop) / roomCapability(apart, apart.silo.rooms[crop.id]);
  check(boosts(g.s, crop).length === 1 && same(lift, 1 + BAL.city.goodNeighbour), 'crops beside water grow a fifth more', `x${lift}`);
  check(same(yields(g.s, crop)[0].value, flow(g.s).food.in), 'and the card says what the shift then makes', `${yields(g.s, crop)[0].value} against ${flow(g.s).food.in}`);
}

// --------------------------------------------------------------- 5. ranks ---
{
  const odd = ROOM_LIST.filter((d) => d.staff && staffSlots(d, { width: 2, level: 5 }) !== staffSlots(d, { width: 2, level: 1 }));
  check(!odd.length, 'a rank never adds a post', odd.map((d) => d.id).join(', '));
  const flat = ROOM_LIST.filter((d) => d.staff && staffSlots(d, { width: 2, level: 1 }) !== 2 * staffSlots(d, { width: 1, level: 1 }));
  check(!flat.length, 'a bay always does', flat.map((d) => d.id).join(', '));

  // Nothing reads the rank of these three, so nobody is sold one.
  const h = silo();
  give(h, { scrap: 9000, parts: 900, alloy: 900 });
  const sold = ROOM_LIST.filter((d) => {
    const r = { ...rooms(h.s).find((x) => !x.found && x.level === 1), type: d.id };
    return canUpgrade({ ...h.s, silo: { ...h.s.silo, rooms: { ...h.s.silo.rooms, [r.id]: r } } }, r.id).ok === ['schoolhouse', 'radio_room', 'suit_bay'].includes(d.id);
  });
  check(!sold.length, 'a rank is only sold where it does something', sold.map((d) => d.id).join(', '));

  let wrong = null;
  const g = silo();
  give(g, { scrap: 9000, parts: 900 });
  for (const r of rooms(g.s).filter((x) => x.staff.length)) {
    const promise = afterUpgrade(g.s, r);
    const crew = r.staff.length;
    const had = { ...g.s.resources };
    const { cost } = canUpgrade(g.s, r.id);
    g.store.dispatchAll(upgrade(g.s, r.id));
    if (Object.keys(cost).some((k) => !same(had[k] - g.s.resources[k], cost[k]))) wrong ??= `${r.type} cost something else`;
    finish(g);
    const got = yields(g.s, g.s.silo.rooms[r.id]);
    promise.forEach((p, i) => { if (!same(p.value, got[i].value)) wrong ??= `${r.type} promised ${p.value} ${p.key}, gave ${got[i].value}`; });
    if (g.s.silo.rooms[r.id].level !== 2 || g.s.silo.rooms[r.id].staff.length !== crew) wrong ??= `${r.type} lost its crew or its rank`;
  }
  check(!wrong, 'the upgrade button delivers the number it shows, with the same people', wrong);
}

// ------------------------------------------------------- 6. two become one ---
{
  const g = silo();
  give(g, { scrap: 9000, parts: 900 });
  const depot = rooms(g.s, 'storage_depot').find((r) => r.width === 3);
  g.store.dispatchAll(refit(g.s, { roomId: depot.id }, 'residences', { width: 1 }));
  finish(g);
  const beds = rooms(g.s, 'residences').find((r) => r.floor === 1);
  check(beds.width === 4 && rooms(g.s, 'residences').filter((r) => r.floor === 1).length === 1 && !unsound(g.s),
    'a new room joins its own kind next door', `${beds.width} bays, ${unsound(g.s)}`);
  const apart = silo();
  give(apart, { scrap: 9000, parts: 900 });
  rooms(apart.s, 'residences').find((r) => r.floor === 1).level = 2;
  apart.store.dispatchAll(refit(apart.s, { roomId: rooms(apart.s, 'storage_depot').find((r) => r.width === 3).id }, 'residences', { width: 1 }));
  finish(apart);
  const two = rooms(apart.s, 'residences').filter((r) => r.floor === 1);
  check(two.length === 2, 'but not at a different rank');
  two.find((r) => r.level === 1).level = 2;
  apart.store.dispatchAll(joinNeighbours(apart.s, two[0].id));
  check(rooms(apart.s, 'residences').filter((r) => r.floor === 1).length === 1, 'until the ranks match');
}

// ------------------------------------------------- 7. a long careless game ---
{
  let n = 12345;
  const roll = (k) => { n = (n * 1103515245 + 12345) % 2147483648; return Math.floor((n / 2147483648) * k); };
  const g = silo(5);
  let broken = null;
  let done = 0;
  for (let i = 0; i < 160 && !broken; i++) {
    give(g, { scrap: 900, parts: 90, alloy: 40, food: 200, water: 200 });
    const all = rooms(g.s);
    const r = all[roll(all.length)];
    const move = roll(5);
    const act = move === 0 ? upgrade(g.s, r.id)
      : move === 1 ? restore(g.s, r.id)
        : move === 2 && roll(3) === 0 ? demolish(g.s, r.id)
          : refit(g.s, move === 3 ? { floor: 1 + roll(4), slot: roll(6) } : { roomId: r.id }, ROOM_LIST[roll(ROOM_LIST.length)].id, { width: 1 + roll(4) });
    if (act.length) done++;
    g.store.dispatchAll(act);
    broken = unsound(g.s);
    if (!broken) { g.game.runCycles(1 + roll(3)); broken = unsound(g.s); }
    if (i === 20) g.store.dispatch({ type: 'EXCAVATION_START', floor: 4, untilCycle: g.s.clock.cycle + 1 });
  }
  check(!broken && done > 60, `${done} refits, ranks, restores and strips at random never break the building`, broken);
}

// ------------------------------------------------------- 8. sheet and saves ---
{
  const s = silo(7, 0).s;
  const depot = rooms(s, 'storage_depot').find((r) => r.floor === 1);
  const { options } = refitOptions(s, { roomId: depot.id }, { width: 1 });
  const open = options.filter((o) => !o.locked);
  const rank = (o) => (o.locked ? 2 : o.plan.dear ? 1 : 0);
  check(open.length >= BAL.city.shortlist && options.every((o, i) => !i || rank(options[i - 1]) <= rank(o)) && options.filter((o) => o.locked).every((o) => o.plan.reason),
    `day one offers ${open.length} rooms, best first, locked ones last with a reason`);
  const dim = silo(4, 0).s;
  const tip = worthRefitting(dim);
  check(reading(dim).power < 0 && tip[0]?.best.def.id === 'generator_hall', 'a silo short of power is told which depot to make a Generator Hall');
  const full = copy(dim);
  full.resources.food = computeCaps(full).food;
  check(!worthRefitting(full).length && tip.length < rooms(dim, 'storage_depot').length, 'but never its last shelves, nor any once the stores are full');
  const said = [...NEIGHBOURS.map((n) => n.why), ...Object.values(USES), ...options.map((o) => o.plan.reason || '')];
  check(!said.some((t) => /[—–]|undefined|null/.test(t)), 'nothing on the sheet has a dash or a hole in it', said.find((t) => /[—–]|undefined|null/.test(t)));

  // An old save can have more people in a ranked-up room than it now has posts.
  const old = copy(silo().s);
  const hall = rooms(old, 'generator_hall')[0];
  hall.level = 4;
  const extra = old.citizenIds.filter((id) => !old.citizens[id].job && old.citizens[id].age >= 16).slice(0, 3);
  for (const id of extra) { hall.staff.push(id); old.citizens[id].job = { roomId: hall.id }; old.citizens[id].status = 'working'; }
  const st = migrate(old, 21);
  check(extra.length > 0 && !unsound(st) && st.silo.rooms[hall.id].staff.length === staffSlots(getRoom('generator_hall'), hall),
    'an old save lets the spare hands go', unsound(st));
}

// ------------------------------------------- 9. nothing pays to be torn out ---
{
  let paid = null;
  let odd = null;
  const g = silo();
  give(g, { scrap: 5000, parts: 500, alloy: 300 });
  openLevel4(g);
  const start = copy(g.s);
  const spot = rooms(start).find((r) => r.found && r.width > 1);
  const floorplan = (s, r) => s.silo.floors[r.floor - 1].slots.forEach((id, i, all) => { if (id === r.id && i >= r.slot + r.width) all[i] = null; });
  for (const def of ROOM_LIST) {
    for (const width of [1, 2]) {
      for (const condition of [5, 20, 39]) {
        const run = (lit) => {
          g.store.replace(copy(start));
          const r = g.s.silo.rooms[spot.id];
          Object.assign(r, { type: def.id, width, condition });
          floorplan(g.s, r);
          const had = { ...g.s.resources };
          if (lit) { g.store.dispatchAll(restore(g.s, r.id)); if (r.found) return null; }
          g.store.dispatchAll(demolish(g.s, r.id));
          return Object.fromEntries(Object.keys(had).map((k) => [k, g.s.resources[k] - had[k]]));
        };
        const dark = run(false);
        const lit = run(true);
        if (Object.entries(dark).some(([k, v]) => k !== 'scrap' && v)) odd ??= `${def.id} gives back ${JSON.stringify(dark)}`;
        if (lit && Object.keys(lit).some((k) => lit[k] > 0 || lit[k] > dark[k])) paid ??= `${def.id}, ${width} wide at ${condition}: ${lit.scrap} scrap, ${lit.parts} parts`;
      }
    }
  }
  check(!paid, 'turning a room on and stripping it never pays, whatever it is', paid);
  check(!odd, 'a stripped room gives back scrap and nothing else', odd);
  const dig = [2, 9].map((n) => { const s = copy(start); s.silo.floors.forEach((f) => { f.excavated = f.n <= n; }); return excavationCost(s).parts || 0; });
  check(!dig[0] && dig[1] > 0, `opening a deep level takes parts (${dig[1]} on level 10)`, String(dig));
}

// ------------------------------------------------- 10. the sheet says what goes ---
{
  const g = silo();
  const { s } = g;
  give(g, { scrap: 3000, parts: 300, alloy: 200 });
  const hall = rooms(s, 'generator_hall')[0];
  g.store.dispatchAll(refit(s, { roomId: rooms(s, 'storage_depot')[0].id }, 'generator_hall', { width: 1 })); // the last one cannot go
  finish(g);
  const lost = [];
  const hidden = refitOptions(s, { roomId: hall.id }, { width: hall.width }).options
    .filter((o) => !o.locked && o.after.power < o.before.power)
    .find((o) => { lost.push(o); return !headline(o.changes, 2).some((c) => c.key === 'power' && !c.good); });
  check(lost.length > 5 && !hidden, `all ${lost.length} rooms that could replace a Generator Hall show the power that goes`, hidden?.def.id);
  const strip = forecastStrip(s, hall.id);
  check(strip.changes.some((c) => c.key === 'power' && c.must && !c.good) && strip.darkens.length > 0, 'and so does stripping it, with the rooms that go dark');

  const gate = { id: 'gate', type: 'airlock', floor: 1, slot: 0, width: 1, level: 1, staff: [], powered: true, found: false, condition: 90 };
  s.silo.rooms.gate = gate;
  check(/^This is your only Airlock\. /.test(onlyOne(s, gate) || ''), 'the last Airlock is called the last Airlock');
  s.silo.rooms.other = { ...gate, id: 'other', found: true };
  check(!!onlyOne(s, gate), 'a dark one does not count');
  s.silo.rooms.other.found = false;
  check(!onlyOne(s, gate), 'a second working one does');
  check(serves(s, gate)[0].value < serves(s, { ...gate, level: 2 })[0].value, 'its next rank is worth a number');

  const flat = ROOM_LIST.filter((def) => {
    const r = { ...gate, id: 'flat', type: def.id, width: 2, staff: def.staff ? s.citizenIds.filter((id) => s.citizens[id].age > 20).slice(0, 2) : [] };
    s.silo.rooms.flat = r;
    const now = [...yields(s, r), ...serves(s, r)];
    const then = [...afterUpgrade(s, r), ...serves(s, { ...r, level: 2 })];
    const sold = !/add nothing/.test(canUpgrade(s, 'flat').reason || '');
    return sold && !then.some((b, i) => b.value > now[i].value);
  });
  delete s.silo.rooms.flat;
  check(!flat.length, 'no rank is sold that does nothing', flat.map((d) => d.id).join());

  let idle = null;
  let tips = 0;
  for (const seed of [3, 7, 11, 21]) {
    const t = silo(seed, 6).s;
    for (const { best } of worthRefitting(t)) { tips++; if (best.plan.posts && !best.plan.crew.length) idle ??= `${seed}: ${best.def.id}`; }
  }
  check(!idle, `none of ${tips} tips to refit a depot is for a room nobody would work in`, idle);
}

// ------------------------------------------------- 11. the card and the store ---
{
  let off = null;
  let n = 0;
  for (const difficulty of ['calm', 'standard', 'hard']) {
    const g = silo(7, 2);
    g.s.meta.difficulty = difficulty;
    for (const r of rooms(g.s).filter((x) => !x.found && x.powered && x.staff.length)) {
      const made = yields(g.s, r).filter((y) => g.s.resources[y.key] !== undefined && y.key !== 'power');
      const without = copy(g.s);
      for (const id of r.staff) without.citizens[id].job = null;
      without.silo.rooms[r.id].staff = [];
      for (const y of made) {
        const flow = (s) => simulateCycle(s).find((a) => a.type === 'FLOWS_SET').flows[y.key].in;
        const got = flow(g.s) - flow(without);
        n++;
        if (!same(got, y.value)) off ??= `${difficulty}: ${r.type} says ${y.value} ${y.key}, the store gets ${got}`;
      }
    }
  }
  check(!off && n > 6, 'the number on a room card is what reaches the store, on every difficulty', off);

  const g = silo(7, 2);
  give(g, { scrap: 3000, parts: 300, alloy: 200 });
  openLevel4(g);
  const dark = rooms(g.s).find((r) => r.found && canRestore(g.s, r.id).ok && forecastRestore(g.s, r.id).lit && getRoom(r.type).consumes?.power > 0);
  g.store.dispatchAll(restore(g.s, dark.id));
  check(!dark.found && dark.powered, `a restored ${getRoom(dark.type).name} is on at once when there is power for it`);
}

console.log(failed ? `\n${failed} failed` : '\nall good');
process.exit(failed ? 1 : 0);
