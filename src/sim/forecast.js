/**
 * forecast.js — what a refit, a restore or a rank would do, before it is paid for.
 *
 * It does the work on a copy of the silo with the same reducers the game uses,
 * finishes it, and runs one shift of the real economy over the copy. So a
 * number printed here is the number the silo gets, not an estimate of it.
 */

import { BAL } from '../config/balance.js';
import { ROOM_LIST, getRoom } from '../data/rooms.js';
import { cityReducers, siloReducers } from '../core/reducers.js';
import { simulateCycle, computeCaps, roomCapability, inService, staffSlots, underWork } from './economy.js';
import { employableCitizens } from './jobs.js';
import { readEnvironment } from './population.js';
import { effects, speedMultiplier } from './research.js';
import { dial } from './difficulty.js';
import { refit, refitPlan, siteAt, siteBlocked, widestOn, wideHelps, joinNeighbours, canRestore } from './build.js';
import { boosts, layoutFactor } from './layout.js';

// ---------------------------------------------------------------- a copy ---

/**
 * A copy of the silo that room reducers can be run on without anyone noticing.
 * Only one floor changes, so only its rooms and the people involved are copied.
 */
function copyOf(state, floorN, people = []) {
  const rooms = { ...state.silo.rooms };
  const citizens = { ...state.citizens };
  const touched = new Set(people);
  for (const r of Object.values(rooms)) {
    if (r.floor !== floorN) continue;
    rooms[r.id] = { ...r, staff: [...r.staff] };
    for (const cid of r.staff) touched.add(cid);
  }
  for (const cid of touched) if (citizens[cid]) citizens[cid] = { ...citizens[cid] };
  const floors = [...state.silo.floors];
  floors[floorN - 1] = { ...floors[floorN - 1], slots: [...floors[floorN - 1].slots] };
  return {
    ...state,
    citizens,
    ui: { ...state.ui },
    silo: { ...state.silo, rooms, floors, powerPriority: [...state.silo.powerPriority] },
  };
}

/** Run room actions on the copy, finish the work and join what joins. */
function carryOut(copy, actions, floor, slot) {
  for (const a of actions) cityReducers[a.type]?.(copy, a);
  const id = copy.silo.floors[floor - 1].slots[slot];
  const room = copy.silo.rooms[id];
  room.buildingUntilCycle = 0;
  for (const a of joinNeighbours(copy, id)) cityReducers[a.type]?.(copy, a);
  return room;
}

// ------------------------------------------------------------- readings ---

/** The state of the silo as numbers a player would recognise, all per shift. */
export function reading(state) {
  const by = {};
  for (const a of simulateCycle(state)) by[a.type] = a;
  const { powered, generation, demand } = by.POWER_STATE;
  // Whether a room is lit is decided by the shift, so ask about people after it.
  const lit = { ...state, silo: { ...state.silo, rooms: {} } };
  for (const [id, r] of Object.entries(state.silo.rooms)) {
    lit.silo.rooms[id] = powered[id] === undefined ? r : { ...r, powered: powered[id] };
  }
  const env = readEnvironment(lit);
  const net = {};
  for (const [k, f] of Object.entries(by.FLOWS_SET.flows)) if (k !== 'power') net[k] = f.in - f.out;
  return {
    net,
    // Whole numbers, the cautious way round, as the top bar has it.
    power: Math.floor(generation) - Math.ceil(demand),
    generation,
    demand,
    powered,
    air: by.AIR_DELTA.capacity,
    beds: env.housing,
    pop: env.pop,
    research: by.RESEARCH_POINTS?.amount || 0,
    wear: Object.values(state.silo.rooms)
      .filter((r) => inService(r) && powered[r.id] && getRoom(r.type)?.provides?.maintenance)
      .reduce((n, r) => n + BAL.silo.condition.maintenanceRestorePerCyclePerCrew * roomCapability(state, r), 0),
    caps: computeCaps(state),
  };
}

const NAMES = {
  power: 'Spare power', food: 'Food', water: 'Water', scrap: 'Scrap', parts: 'Parts', fuel: 'Fuel',
  meds: 'Meds', filters: 'Filters', alloy: 'Alloy', ammo: 'Ammo', ore: 'Ore', coolant: 'Coolant',
  beds: 'Beds', air: 'Air for', research: 'Research', wear: 'Upkeep', store: 'Scrap store',
};

const round = (v, digits) => {
  const k = 10 ** digits;
  return Math.round(v * k) / k || 0;
};

/** The numbers a kind of room is there for. */
function gives(type) {
  const def = getRoom(type);
  const p = def?.provides || {};
  return [
    ...Object.keys(def?.produces || {}),
    p.airCapacity && 'air', p.housing && 'beds', p.research && 'research', p.maintenance && 'wear', p.depot && 'store',
  ].filter(Boolean);
}

/**
 * What moved between two readings: [{ key, name, from, to, good, must }],
 * biggest news first. `must` marks a loss the player has to be shown whatever
 * else moved: spare power, what the room that is going (`gone`) was for, and
 * anything that was covered and now falls short.
 */
export function changes(a, b, room, state, gone) {
  const out = [];
  const makes = room ? gives(room.type) : [];
  const lost = gone ? gives(gone) : [];
  // Compared the way they are printed, so nothing ever reads "0.3 to 0.3".
  const put = (key, from, to, digits, weight, need = 0) => {
    const f = round(from, digits);
    const t = round(to, digits);
    const must = t < f && (lost.includes(key) || (f >= need && t < need) || key === 'power');
    if (f === t || !(weight || must)) return;
    const name = need && t < need ? `${NAMES[key]} for ${need} people` : NAMES[key] || key;
    out.push({ key, name, from: f, to: t, good: t > f, weight, must });
  };
  const roomy = (have) => have > b.pop * 1.4;
  for (const k of Object.keys(b.net)) {
    const small = Math.abs(b.net[k] - (a.net[k] || 0)) < 0.5;
    put(k, a.net[k] || 0, b.net[k], 1, makes.includes(k) ? 10 : small ? 1 : b.net[k] < 0 ? 5 : 3);
  }
  put('power', a.power, b.power, 0, makes.includes('power') ? 10 : b.power < 0 ? 8 : 2);
  put('beds', a.beds, b.beds, 0, b.beds < b.pop ? 9 : room?.type === 'residences' ? 7 : roomy(b.beds) ? 1 : 6, b.pop);
  put('air', a.air, b.air, 0, b.air < b.pop ? 9 : room?.type === 'air_filtration' ? 7 : roomy(b.air) ? 1 : 6, b.pop);
  put('research', a.research, b.research, 1, 10);
  put('wear', a.wear, b.wear, 1, 7);
  const full = (b.caps.scrap || 0) < (state?.resources.scrap || 0) * 1.3;
  put('store', a.caps.scrap || 0, b.caps.scrap || 0, 0, room?.type === 'storage_depot' ? 7 : full ? 6 : 0);
  return out.sort((x, y) => y.weight - x.weight || Math.abs(y.to - y.from) - Math.abs(x.to - x.from));
}

/** The changes worth printing: every loss that must be said, then the biggest up to `most`, one at least. Gains first. */
export function headline(list, most) {
  const room = most - list.filter((c) => c.must).length;
  const rest = list.filter((c) => !c.must).slice(0, Math.max(1, room));
  return list.filter((c) => c.must || rest.includes(c)).sort((a, b) => b.good - a.good);
}

/** One line for a room whose use is not a number. */
export const USES = {
  clinic: 'Heals the sick and the hurt',
  cafeteria: 'Lifts everyone\'s mood',
  sheriffs_office: 'Keeps order and catches thieves',
  holding_cells: 'Helps hold the airlock in a raid',
  schoolhouse: 'Children grow up skilled',
  radio_room: 'Talks to the other silos',
  airlock: 'The way outside',
  suit_bay: 'Makes suits for going outside',
  armory: 'Holds and mends weapons',
  barracks: 'Trained people to hold the airlock',
  training_yard: 'Soldiers get better',
  archive: 'Every lab works faster',
  maintenance_bay: 'Rooms wear out slower',
  storage_depot: 'Holds more of everything',
};

/** What a silo cannot do with none of these at all. The rest show as numbers. */
const WITHOUT = {
  airlock: 'Nobody can go outside without one.',
  radio_room: 'Nobody can call for settlers without one.',
  suit_bay: 'No suits can be made without one.',
  armory: 'No weapons can be made or mended without one.',
  clinic: 'Nobody is treated for radiation without one.',
  laboratory: 'All research stops without one.',
  cafeteria: 'Everyone is less happy without one.',
  sheriffs_office: 'Nobody keeps order without one.',
  schoolhouse: 'Children learn slowly without one.',
  training_yard: 'Squads cannot train without one.',
  maintenance_bay: 'Nobody slows the wear on rooms without one.',
};

/** "This is your only Airlock. ..." if this is the last one working, or null. */
export function onlyOne(state, room) {
  const why = room && inService(room) && !underWork(state, room) && WITHOUT[room.type];
  if (!why) return null;
  const spare = Object.values(state.silo.rooms).some((r) => r.id !== room.id && r.type === room.type && inService(r) && !underWork(state, r));
  return spare ? null : `This is your only ${getRoom(room.type).name}. ${why}`;
}

// ------------------------------------------------------------ one room ---

/**
 * What one room makes or gives in a shift as it stands: [{ key, name, value }].
 * `value` is after crew, rank, condition, width, neighbours and research.
 */
export function yields(state, room) {
  const def = getRoom(room.type);
  if (!def) return [];
  const e = effects(state);
  const cap = roomCapability(state, room);
  const p = def.provides || {};
  const out = [];
  const add = (key, value, name = NAMES[key] || key) => out.push({ key, name, value });
  const boost = { food: e.foodYield, water: e.waterYield, alloy: e.alloyYield };
  for (const [k, v] of Object.entries(def.produces || {})) {
    if (k === 'power') add(k, v * cap, 'Power');
    else add(k, v * cap * (1 + (boost[k] || 0)) * dial(state, 'income'));
  }
  if (p.airCapacity) {
    add('air', p.airCapacity * room.level * room.width * layoutFactor(state, room) * (cap > 0 ? 1 : 0.55));
  }
  if (p.housing) add('beds', Math.floor(p.housing * room.level * room.width * layoutFactor(state, room)));
  if (p.research) add('research', BAL.research.pointsPerLabPerCycleBase * cap * speedMultiplier(state));
  if (p.maintenance) add('wear', BAL.silo.condition.maintenanceRestorePerCyclePerCrew * cap);
  if (p.depot) add('store', BAL.resources.depotCapBonus.scrap * room.level * room.width);
  return out;
}

/** The same room one rank up, everything else as it is. */
export function afterUpgrade(state, room) {
  return yields(state, { ...room, level: room.level + 1 });
}

/** What a rank adds to a room that makes nothing, in the same shape as `yields`. */
export function serves(state, room) {
  const p = getRoom(room.type)?.provides || {};
  const beside = layoutFactor(state, room);
  const D = BAL.raid.defence;
  const out = [];
  const add = (key, name, value, unit = '') => out.push({ key, name, value, unit });
  if (p.airlock) add('out', 'People out at once', p.deconCapacity * room.level);
  if (p.healing) add('patients', 'Patients at once', room.level * room.width * 4);
  if (p.training) add('trainees', 'Soldiers trained at once', Math.floor(room.level * room.width * 2 * beside));
  if (p.militaryHousing) add('reserves', 'Trained people at the door', D.reservesPerBarracksLevel * room.level);
  if (p.order) add('order', 'Order a day', BAL.order.sheriffBonusPerLevel * room.level * beside);
  if (p.moraleBonusPerCycle) add('mood', 'Mood a day', BAL.citizens.morale.cafeteriaBonusPerLevel * room.level * (room.width / 2) * beside);
  if (p.researchBonus) add('labs', 'Every lab faster by', 100 * p.researchBonus * room.level * beside, '%');
  if (p.cells) add('door', 'Stronger door by', 100 * D.holding_cells * room.level, '%');
  return out;
}

// ------------------------------------------------------ refit, restore ---

/** What a refit would change. `plan` comes back with it. */
export function forecastRefit(state, target, typeId, opts = {}) {
  const plan = refitPlan(state, target, typeId, opts);
  if (!plan.def) return { plan, changes: [], beside: [] };
  const before = opts.before || reading(state);
  const copy = copyOf(state, plan.floor, plan.crew);
  // Money and research decide whether it can be done, not what it would do.
  const actions = plan.ok ? refit(state, target, typeId, opts) : [pretend(state, plan)];
  const room = carryOut(copy, actions.filter((a) => cityReducers[a.type]), plan.floor, plan.slot);
  const after = reading(copy);
  return {
    plan,
    before,
    after,
    room,
    lit: after.powered[room.id] !== false,
    darkens: darkens(copy, before, after, room),
    makes: yields(copy, room),
    joins: room.width > plan.width ? room.width : 0,
    changes: changes(before, after, room, state, plan.room && inService(plan.room) ? plan.room.type : null),
    beside: boosts(copy, room),
    helps: helped(copy, room),
  };
}

/** What ripping a room out for nothing would change. */
export function forecastStrip(state, roomId) {
  const old = state.silo.rooms[roomId];
  const before = reading(state);
  const copy = copyOf(state, old.floor);
  siloReducers.ROOM_REMOVE(copy, { id: roomId });
  const after = reading(copy);
  const all = changes(before, after, null, state, inService(old) ? old.type : null);
  return { changes: all.filter((c) => c.must || c.weight > 2), darkens: darkens(copy, before, after) };
}

function pretend(state, plan) {
  return {
    type: 'ROOM_REFIT',
    oldId: plan.room?.id ?? null,
    keep: plan.keep,
    crew: plan.crew,
    room: {
      type: plan.def.id, floor: plan.floor, slot: plan.slot, width: plan.width, level: 1,
      condition: BAL.silo.condition.start, staff: [], powered: false, found: false, breached: false,
      buildingUntilCycle: 0, upgradingUntilCycle: 0,
    },
  };
}

/** Rooms that are lit now and would not be. */
function darkens(copy, before, after, room) {
  return Object.keys(after.powered)
    .filter((id) => id !== room?.id && before.powered[id] && after.powered[id] === false)
    .map((id) => copy.silo.rooms[id]);
}

/** Rooms next door that this one makes better or worse. */
function helped(state, room) {
  const slots = state.silo.floors[room.floor - 1].slots;
  const out = [];
  for (const id of [slots[room.slot - 1], slots[room.slot + room.width]]) {
    const other = id == null ? null : state.silo.rooms[id];
    if (!other || !inService(other)) continue;
    const b = boosts(state, other).find((x) => x.room.id === room.id);
    if (b) out.push({ ...b, room: other });
  }
  return out;
}

/** What switching a dark room on would change, with whoever is free posted to it. */
export function forecastRestore(state, roomId, opts = {}) {
  const check = canRestore(state, roomId);
  const before = opts.before || reading(state);
  const copy = copyOf(state, state.silo.rooms[roomId].floor, check.crew);
  const room = copy.silo.rooms[roomId];
  Object.assign(room, { found: false, breached: false, condition: BAL.silo.condition.start });
  for (const a of joinNeighbours(copy, roomId)) cityReducers[a.type]?.(copy, a);
  for (const cid of check.crew || []) {
    room.staff.push(cid);
    Object.assign(copy.citizens[cid], { job: { roomId }, status: 'working' });
  }
  const after = reading(copy);
  return {
    check,
    before,
    after,
    room,
    lit: after.powered[room.id] !== false,
    darkens: darkens(copy, before, after, room),
    makes: yields(copy, room),
    changes: changes(before, after, room, state),
    beside: boosts(copy, room),
    helps: helped(copy, room),
    posts: staffSlots(getRoom(room.type), room),
  };
}

// -------------------------------------------------------------- ranking ---

/** How good a change is for this silo today, in points. Costs are not in it. */
export function worthOf(state, f) {
  const C = BAL.city;
  const { before: a, after: b, room } = f;
  let score = 0;
  for (const [k, w] of Object.entries(C.worth)) {
    if (b.net[k] === undefined) continue;
    const gain = b.net[k] - (a.net[k] || 0);
    if (!gain) continue;
    const have = state.resources[k] || 0;
    const days = a.net[k] < 0 ? have / (-a.net[k] * BAL.time.CYCLES_PER_DAY) : Infinity;
    const mult = days < C.worryDays ? C.shortMult : a.net[k] < 0 ? 1 : have > (a.caps[k] || Infinity) * 0.9 ? 0.1 : C.plentyMult;
    score += gain * w * mult;
  }
  const spare = (r) => Math.max(0, Math.min(C.sparePower, r.power));
  const missing = (r) => Math.max(0, -r.power);
  score += (spare(b) - spare(a)) * C.worth.power - (missing(b) - missing(a)) * C.brownout;
  const room4 = (have, need) => Math.min(have, need + C.peopleRoom);
  score += (room4(b.beds, b.pop) - room4(a.beds, a.pop)) * C.perBed;
  score += (room4(b.air, b.pop) - room4(a.air, a.pop)) * C.perBreath;
  score += (b.research - a.research) * C.worth.research * ((state.research.points || 0) > C.pointsPlenty ? 0.05 : 1) + (b.wear - a.wear) * C.worth.wear;
  const first = C.firstOf[room.type];
  const have = Object.values(state.silo.rooms).some((r) => r.type === room.type && inService(r));
  if (first && !have) score += first;
  const def = getRoom(room.type);
  if (((def.staff && !room.staff.length) || !f.lit) && score > 0) score *= C.noCrew;
  return score;
}

/**
 * Every room this site could become, best first, with what each one does.
 * Locked rooms come last and carry their reason.
 */
export function refitOptions(state, target, opts = {}) {
  const site = siteAt(state, target);
  if (!site) return { site: null, blocked: 'There is nothing here to work on.', options: [] };
  const before = reading(state);
  const options = [];
  for (const def of ROOM_LIST) {
    if (site.room?.type === def.id) continue;
    const f = forecastRefit(state, target, def.id, { width: opts.width && widthFor(site, def, opts.width), before });
    const price = f.plan.net;
    const cost = Math.max(0, price.scrap || 0) + 4 * Math.max(0, price.parts || 0) + 5 * Math.max(0, price.alloy || 0);
    options.push({ ...f, def, locked: !f.plan.ok && !f.plan.dear, score: worthOf(state, f) - cost * BAL.city.perScrap });
  }
  const rank = (o) => (o.locked ? 2 : 0) + (o.plan.dear ? 1 : 0);
  options.sort((x, y) => rank(x) - rank(y) || y.score - x.score || x.def.name.localeCompare(y.def.name));
  return { site, blocked: siteBlocked(state, site), before, options };
}

/** As many bays as the people going spare could work. */
export function fittingWidth(state, site) {
  const free = employableCitizens(state).filter((c) => !c.job).length;
  return Math.max(1, Math.min(site.width, Math.floor(free / 2)));
}

/**
 * Shelves the silo is not filling, and what each would do more good as:
 * [{ room, best, full }]. `best` is a refit option, `full` how full the stores
 * are. Runs the economy a few dozen times, so ask once a shift, not once a frame.
 */
export function worthRefitting(state) {
  const caps = computeCaps(state);
  const fullest = ['scrap', 'food', 'water', 'parts'].reduce((m, k) => Math.max(m, (state.resources[k] || 0) / (caps[k] || 1)), 0);
  if (fullest > BAL.city.shelvesNeeded) return [];
  const depots = Object.values(state.silo.rooms)
    .filter((r) => r.type === 'storage_depot' && inService(r) && !siteBlocked(state, siteAt(state, { roomId: r.id })))
    .sort((a, b) => b.width - a.width);
  // One depot always stays.
  return depots.slice(0, Math.max(0, depots.length - 1)).slice(0, 2)
    .map((room) => ({
      room,
      best: refitOptions(state, { roomId: room.id }, { width: fittingWidth(state, room) }).options
        .find((o) => o.plan.ok && o.score > 0 && runs(o)),
      full: Math.round(fullest * 100),
    }))
    .filter(({ best }) => best);
}

/** Somebody to work it, and the power for it. More power is always welcome. */
function runs(o) {
  return (!o.plan.posts || o.plan.crew.length > 0) && (o.after.power >= 0 || o.after.power > o.before.power);
}

/** A room that gains nothing from more bays only ever takes one. */
function widthFor(site, def, width) {
  return wideHelps(def) ? Math.min(width, widestOn(site, def)) : 1;
}

export default { reading, changes, headline, yields, afterUpgrade, serves, onlyOne, forecastRefit, forecastStrip, forecastRestore, refitOptions, worthRefitting, fittingWidth, worthOf };
