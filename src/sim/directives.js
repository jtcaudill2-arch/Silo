/**
 * directives.js — the standing order: one line saying what to do next.
 *
 * `directives(state)` returns every order that applies, best first;
 * `topDirective` is the one on the card. An order is a plain object:
 *
 *   id        which order it is
 *   text      under 40 characters. The floor is never in it: the card shows
 *             `floor` as a chip.
 *   why       one sentence, at most 90 characters
 *   verb      what the button does, see `directiveVerb`
 *   panel     where the rest of it lives
 *   roomId, floor, research   what it points at
 *   cost      what following it takes out of the stores, if anything
 *   blocked   "23 scrap" when the silo is that much short of it
 *   wait      true when there is nothing to press
 *   weight    rank; the shared numbers are in BAL.directives
 *
 * The button on the card and the simulated player in test/obedient.mjs both go
 * through `directiveVerb`, so what is measured is what is played.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { getItem, itemsOfKind } from '../data/items.js';
import { getResearch } from '../data/research.js';
import { PLAYER_SILO_ID as PLAYER } from '../data/silos.js';
import { POLICIES } from '../data/policies.js';
import { NODE_LIST as DOCTRINE_NODES } from '../data/doctrine.js';
import { manifestFor } from '../data/sections.js';
import { canTake as canTakeDoctrine } from './doctrine.js';
import { readEnvironment } from './population.js';
import {
  canBuild, canExcavate, excavationCost, nextFloorToExcavate, canRepair, canShore, canUpgrade,
  upgradeCost, strainedFloors, affordable, canDemolish, refitPlan,
} from './build.js';
import { hideouts, canTogglePolicy } from './order.js';
import { staffSlots, inService, roomCapability, computeCaps, powerPicture } from './economy.js';
import { readySquads, squadMembers, canCraft, canFormSquad, unassignedGear } from './military.js';
import { BANDS, canLaunch, riskPreview } from './expedition.js';
import { evaluate, hasTreaty, refusal } from './diplomacy.js';
import { openGoals } from './goals.js';
import { canLaunchRun, breachPierce } from './conquest.js';
import { defenders as raidDefenders, forecast as raidForecast } from './raid.js';
import { employableCitizens, openSlots, autoAssign, lender, lendingPool } from './jobs.js';
import {
  available as availableResearch, canStart, isComplete, missingArtifacts, missingRequirements,
} from './research.js';
import { unlocked } from './unlocks.js';
import { canCall } from './arrivals.js';
import { canSend, chances, targets } from './sorties.js';
import * as occupied from './occupied.js';

const D = BAL.directives;
const W = D.weight;

/** What makes each thing a silo dies without, and how the shortage reads. */
const LIFELINES = [
  { key: 'water', room: 'water_reclaimer', noun: 'Water' },
  { key: 'food', room: 'hydroponics', noun: 'Food' },
  { key: 'fuel', room: 'recycling', noun: 'Fuel' },
  { key: 'filters', room: 'chem_lab', noun: 'Filters', atMost: 58 }, // nobody dies of it
];

/** Why the first of each kind is worth having. The end of "…, and" sentences. */
const FIRST_WHY = {
  recycling: 'Salvage pays for everything else, and nothing here brings any in.',
  workshop: 'Restoring a room takes parts, and nothing here makes them.',
  laboratory: 'Research starts here, and every deeper level needs it.',
  armory: 'Guns and vests are made here, and somebody will try the door.',
  airlock: 'It is the way out, and salvage, parts and people are all outside.',
  suit_bay: 'Suits are made here, and nobody lives long outside without one.',
  radio_room: 'Nineteen other silos are out there, and this lets you talk to them.',
  clinic: 'People who are hurt or sick get better here instead of worse.',
  training_yard: 'A trained squad holds the door, and an untrained one gets hurt.',
  maintenance_bay: 'Its crew mends worn rooms, so you do not have to.',
  sheriffs_office: 'Deputies stop thefts, and more people means more of them.',
  schoolhouse: 'Children who go to school start work already skilled.',
  chem_lab: 'It makes medicine and air filters, and the stores only shrink.',
  cafeteria: 'People who eat together are happier, and happy people work better.',
  barracks: 'A squad with its own bunks is ready sooner.',
  foundry: 'It makes alloy, which deep levels, plate and shoring all need.',
  munitions: 'A squad fires more than the Armory can load by hand.',
};

/** The same, when the room is behind the next seal. The end of "…has an Armory". */
const BELOW_WHY = {
  recycling: 'which pays for everything else',
  workshop: 'which makes the parts every room takes',
  laboratory: 'and every deeper level needs research',
  armory: 'which makes guns for whoever holds the door',
  airlock: 'the way out to salvage and people',
  suit_bay: 'which makes the suits nobody lives outside without',
  radio_room: 'and nineteen other silos to talk to',
  clinic: 'where people who are hurt get better',
  training_yard: 'where a squad learns to hold the door',
  maintenance_bay: 'whose crew mends worn rooms for you',
  sheriffs_office: 'and deputies stop thefts',
  schoolhouse: 'so children start work already skilled',
  chem_lab: 'which makes medicine and air filters',
  cafeteria: 'and people who eat together are happier',
  barracks: 'so a squad is ready sooner',
  foundry: 'which makes the alloy deep levels need',
  munitions: 'which makes ammo faster than the Armory',
};

/** Of those, the ones that do nothing until somebody is posted to them. */
const NEEDS_HANDS = new Set(['laboratory', 'clinic', 'maintenance_bay', 'sheriffs_office', 'chem_lab', 'cafeteria', 'foundry', 'munitions']);

const DAY = BAL.time.CYCLES_PER_DAY;
const flow = (state, key) => (state.flows?.[key]?.in ?? 0) - (state.flows?.[key]?.out ?? 0);
const nameOf = (type) => getRoom(type)?.name || type;
/** "an Armory", "a Workshop", and plain "Residences". */
const one = (name) => (/s$/.test(name) ? name : `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`);
/** "making water", or just "working" for a room that makes nothing. */
const busyWith = (def) => {
  const made = Object.keys(def?.produces || {})[0];
  return made ? `making ${made}` : 'working';
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The longest of these that fits on the card. */
function fit(...lines) {
  return lines.find((l) => l && l.length <= 90) ?? lines[lines.length - 1].slice(0, 90);
}

/** "23 scrap and 4 parts", or null when the stores cover it. */
function shortOf(state, cost) {
  const missing = Object.entries(cost || {})
    .filter(([k, v]) => k !== 'labor' && (state.resources[k] ?? 0) < v)
    .map(([k, v]) => `${Math.ceil(v - (state.resources[k] ?? 0))} ${k}`);
  return missing.length ? missing.join(' and ') : null;
}

/** Days until the stores cover it at today's income, or Infinity. */
function daysToAfford(state, cost) {
  let days = 0;
  for (const [k, v] of Object.entries(cost || {})) {
    const need = v - (state.resources[k] ?? 0);
    if (k === 'labor' || need <= 0) continue;
    const income = flow(state, k);
    days = Math.max(days, income > 0 ? need / (income * DAY) : Infinity);
  }
  return days;
}

function runway(state, key) {
  const net = flow(state, key);
  return net >= 0 ? Infinity : (state.resources[key] ?? 0) / (-net * DAY);
}

/**
 * Generated and wanted. The live picture knows about a hall that lost its crew
 * a second ago; the stored one is what the lights actually did last shift.
 */
function powerNow(state) {
  const live = powerPicture(state);
  const was = state.power || {};
  const made = [live.capacity, was.generation].filter((n) => n > 0);
  return {
    made: made.length ? Math.min(...made) : 0,
    wanted: Math.max(live.demand || 0, was.demand || 0),
  };
}

// ------------------------------------------------------------- the survey ---

/** Everything the orders below ask about, worked out once. */
function survey(state) {
  const rooms = Object.values(state.silo.rooms);
  const cycle = state.clock.cycle;
  const heldFloor = (n) => !!state.silo.floors[n - 1]?.occupied;
  const busy = (r) => r.buildingUntilCycle > 0 || (r.upgradingUntilCycle || 0) > cycle;
  const crewOf = (r) => (r.staff || []).filter((id) => id != null && state.citizens[id]?.status !== 'dead').length;
  const live = rooms.filter((r) => inService(r) && !busy(r));
  const dark = rooms.filter((r) => r.found && r.buildingUntilCycle === 0 && !heldFloor(r.floor));
  const spare = employableCitizens(state).filter((c) => !c.job).length;
  const power = powerNow(state);
  const k = {
    state, rooms, live, dark, spare, power, busy, crewOf, heldFloor,
    env: readEnvironment(state),
    open: openSlots(state).filter((s) => !busy(s.room)),
    caps: computeCaps(state),
    next: nextFloorToExcavate(state),
    has: (type) => rooms.some((r) => r.type === type && inService(r)),
    works: (type) => live.some((r) => r.type === type),
  };
  k.squadsHome = (state.military.squadIds || []).map((id) => state.military.squads[id]).filter((q) => q && !q.deployed);
  k.recruits = employableCitizens(state).filter((c) => c.squadId == null && c.health >= D.healthyEnough).length;
  k.empty = live.filter((r) => getRoom(r.type)?.staff && crewOf(r) === 0);
  // Where auto-assign would send the next person, if it would move anybody.
  k.move = autoAssign(state)[0] ?? null;
  let pool = null;
  k.lending = () => (pool ??= lendingPool(state));
  k.carries = (r) => {
    const def = getRoom(r.type);
    if (def?.produces?.power) return true;
    return (def?.consumes?.power || 0) * r.width <= power.made - power.wanted;
  };
  const keep = k.works('workshop') ? D.partsKept.with : D.partsKept.without;
  k.partsAllow = (cost) => !cost?.parts || (state.resources.parts || 0) - cost.parts >= keep;
  k.levelsBelow = [];
  if (k.next != null) {
    const last = Math.min(BAL.silo.reachableFloors, k.next + D.lookahead - 1);
    for (let n = k.next; n <= last; n++) k.levelsBelow.push({ n, types: manifestFor(n).map((r) => r.type) });
  }
  return k;
}

/** How much more a room makes one rank up, with the crew it has today. */
function rankLift(k, room) {
  const def = getRoom(room.type);
  const now = roomCapability(k.state, room);
  if (now <= 0) return 0;
  // A rank opens posts as well. Count only the people there are to stand in them.
  const next = { ...room, level: room.level + 1 };
  if (!def.staff) return roomCapability(k.state, next) / now - 1;
  const slots = staffSlots(def, room);
  const crew = k.crewOf(room);
  const more = Math.min(k.spare, staffSlots(def, next) - crew);
  const perHead = now / crew;
  const level = (n) => 1 + (n - 1) * BAL.silo.upgrade.outputPerLevel;
  const gain = level(next.level) / level(room.level);
  return ((crew + Math.max(0, more)) * perHead * gain * slots) / staffSlots(def, next) / now - 1;
}

// ---------------------------------------------------------- the remedies ---

const restoreOrder = (k, room, cost) => ({
  verb: 'restore', text: `Restore the ${nameOf(room.type)}`, roomId: room.id, panel: 'build', cost,
});

function digOrder(k) {
  const check = canExcavate(k.state);
  if (k.next == null || k.state.silo.excavating || check.needsResearch || check.needsPeople) return null;
  const cost = excavationCost(k.state);
  return {
    verb: 'excavate', text: 'Open the next level', floor: k.next, panel: 'build', cost,
    blocked: check.ok ? null : shortOf(k.state, cost),
  };
}

/** The first bare bay a room of this kind could be built in: {floor, slot}. */
function bareBay(k, type) {
  if (!k.partsAllow(getRoom(type).buildCost)) return null;
  for (const floor of k.state.silo.floors) {
    if (!floor.excavated || k.heldFloor(floor.n)) continue;
    for (let slot = 0; slot < BAL.silo.slotsPerFloor; slot++) {
      if (floor.slots?.[slot] == null && canBuild(k.state, floor.n, slot, type).ok) return { floor: floor.n, slot };
    }
  }
  return null;
}

/**
 * A room the silo would not miss, that could become one of these instead. Dark
 * ones first: nothing is lost by ripping those out.
 */
function spareRoom(k, type, spare = (r) => !missed(k, r)) {
  return k.rooms
    .filter((r) => r.type !== type && !k.busy(r) && !k.heldFloor(r.floor) && !k.crewOf(r) && spare(r))
    .sort((a, b) => Number(!!b.found) - Number(!!a.found) || a.floor - b.floor)
    .find((r) => {
      const plan = refitPlan(k.state, { roomId: r.id }, type, { width: 1, crew: [] });
      return plan.ok && k.partsAllow(plan.net);
    });
}

const KIND_WHY = {
  residences: 'spare beds are what bring people in',
  storage_depot: 'the stores are too small for what comes next',
};

/** What a spare bay should become: beds or shelves if short, or work for idle hands. */
function nextKind(k) {
  if (k.env.housingFree < D.bedsPlenty) return 'residences';
  if (shelvesShort(k)) return 'storage_depot';
  if (k.spare < 2 || k.open.length) return null;
  return BAL.jobs.staffingPriority.find((type) => {
    const def = getRoom(type);
    return def?.staff && (!def.unlock || isComplete(k.state, def.unlock)) && worthCrewing(k, type)
      && k.live.filter((r) => r.type === type).length < D.most && k.carries({ type, width: 1 });
  }) || null;
}

/** Would the silo be worse off without this room? */
function missed(k, room) {
  const def = getRoom(room.type);
  if (D.first[room.type] != null && !k.live.some((r) => r.id !== room.id && r.type === room.type)) return true;
  if (def.provides?.housing) return k.env.housingFree < D.bedsPlenty + def.provides.housing * room.width || room.type === 'barracks';
  if (def.provides?.depot) {
    const others = k.live.filter((r) => r.id !== room.id && r.type === room.type).length;
    return !room.found && (!others || worthHaving(k, def));
  }
  return !room.found || !waste(k, def);
}

/**
 * How to get more of what `type` does, cheapest first: put people in one that
 * is short of them, patch a worn one, light a dark one, dig to one, build one.
 * A blocked answer is still an answer: it says what the silo is short of.
 */
function remedy(k, type) {
  const { state } = k;
  const name = nameOf(type);
  const mine = k.live.filter((r) => r.type === type);
  const passive = !getRoom(type)?.staff;

  const short = k.open.find((s) => s.room.type === type && (k.spare > 0 || k.move?.roomId === s.roomId));
  if (short) {
    return { verb: 'assign', text: `Crew the ${name}`, roomId: short.roomId, panel: 'population', tail: 'and there are empty posts' };
  }

  const worn = mine.filter((r) => r.condition < D.wornBelow).sort((a, b) => a.condition - b.condition)[0];
  if (worn) {
    const check = canRepair(state, worn.id);
    if (check.ok) {
      return {
        verb: 'repair', text: `Repair the ${name}`, roomId: worn.id, panel: 'build', cost: check.cost,
        tail: `and this one is worn to ${Math.round(worn.condition)}%`,
      };
    }
  }

  // With empty posts in one already and nobody to fill them, another is no help.
  const thin = !passive && !k.spare && k.open.some((s) => s.room.type === type);
  const dark = !thin && k.dark.filter((r) => r.type === type)
    .map((r) => ({ room: r, check: canRepair(state, r.id) }))
    .sort((a, b) => (a.check.cost?.scrap || 0) - (b.check.cost?.scrap || 0))[0];
  if (dark && !k.carries(dark.room) && type !== 'generator_hall') {
    const lights = remedy(k, 'generator_hall');
    if (lights) return { ...lights, about: 'generator_hall', tail: `and lighting ${one(name)} takes more power than that` };
  }
  const ready = dark && dark.check.ok && !dark.check.partial;
  if (ready) return { ...restoreOrder(k, dark.room, dark.check.cost), tail: 'and this one is standing dark' };

  const better = mine
    .filter((r) => canUpgrade(state, r.id).ok && k.partsAllow(upgradeCost(r)) && rankLift(k, r) > 0.05)
    .sort((a, b) => a.level - b.level || b.width - a.width)[0];
  if (better && (!dark || !k.spare)) {
    return {
      verb: 'upgrade', text: `Upgrade the ${name}`, roomId: better.id, panel: 'build', cost: upgradeCost(better),
      tail: `and a better one makes ${Math.round(rankLift(k, better) * 100)}% more`,
    };
  }

  if (dark) {
    const cost = dark.check.fullCost || dark.check.cost;
    return { ...restoreOrder(k, dark.room, cost), blocked: shortOf(state, cost), tail: 'and this one is standing dark' };
  }

  const coming = state.silo.excavating?.floor;
  if (thin || (coming && manifestFor(coming).some((r) => r.type === type))) return null;
  const below = k.levelsBelow.find((l) => l.types.includes(type) && (l.n === k.next || !mine.length));
  const dig = digOrder(k);
  if (below && dig) {
    const where = below.n === k.next ? 'the next level has' : `${plural(below.n - k.next + 1, 'level')} down there is`;
    return { ...dig, tail: `and ${where} ${one(name)}` };
  }

  const bay = bareBay(k, type);
  if (bay != null) {
    return { verb: 'refit', text: `Build ${one(name)}`, ...bay, panel: 'build', room: type, tail: 'and there is a bare bay to build in' };
  }
  const swap = spareRoom(k, type);
  if (swap) {
    return {
      verb: 'refit', text: `Fit out ${one(name)}`, roomId: swap.id, panel: 'build', room: type,
      tail: `and the ${nameOf(swap.type)} here is not needed`,
    };
  }
  return dig && !mine.length ? { ...dig, tail: 'and it has to come from below' } : null;
}

/** `room` on an order is the kind it is about, for the tutorial and the tests. */
function asOrder(k, id, weight, type, cause, fallback) {
  const r = remedy(k, type);
  if (!r) {
    return fallback ? { id, weight, wait: true, verb: 'open', text: fallback, why: `${cause}.`, panel: 'resources' } : null;
  }
  const { tail, about, ...order } = r;
  return {
    id: order.verb === 'excavate' ? `${id}_open` : id,
    weight, kind: type, ...order,
    // The remedy for a room the lights cannot carry is another Generator Hall.
    why: fit(tail && `${cause}, ${tail}.`, about && `Lighting ${one(nameOf(type))} takes more power than there is to spare.`, `${cause}.`),
  };
}

// ------------------------------------------------------------- the orders ---

function lifeSupport(k, add) {
  const { state } = k;
  for (const { key, room, noun, atMost } of LIFELINES) {
    const days = runway(state, key);
    if (days <= D.horizonDays[key]) {
      const whole = Math.floor(days);
      const when = whole < 1 ? 'today' : `in ${plural(whole, 'day')}`;
      add(asOrder(k, `runway_${key}`, atMost ?? Math.max(D.runwayFloor, D.lifeSupportTop - days), room,
        `${noun} runs out ${when}`.replace('Filters runs', 'Filters run'), `Find more ${key}`));
    } else if (key === 'water' || key === 'food') {
      const used = state.flows?.[key]?.out ?? 0;
      const over = used > 0 ? flow(state, key) / used : 1;
      if (over < D.thinMargin) {
        add(asOrder(k, `margin_${key}`, W.margin, room, `More people will need more ${key} than this`));
      }
    }
  }

  // The figures are only real once a shift has run.
  const measured = state.air.capacity > 0;
  if (measured) {
    const room = state.air.capacity - state.air.load;
    if (room < 0) {
      add(asOrder(k, 'air', W.air, 'air_filtration', 'More people are breathing than the filters can clean', 'Clean more air'));
    } else if (room < state.air.capacity * D.airMargin) {
      add(asOrder(k, 'air_soon', W.margin, 'air_filtration', 'The air is close to all it can carry'));
    }
    const beds = Math.round(k.env.housingFree);
    if (beds < 0) {
      add(asOrder(k, 'housing', W.housing, 'residences', `${plural(-beds, 'person has', 'people have')} nowhere to sleep`, 'Find more beds'));
    } else if (beds < D.bedsSpare) {
      add(asOrder(k, 'housing_soon', W.margin, 'residences', 'The next people through the door have no beds'));
    }
  }
}

function power(k, add) {
  const { made, wanted } = k.power;
  // A hall being fitted out is power already paid for.
  const coming = k.rooms.some((r) => r.buildingUntilCycle > 0 && getRoom(r.type)?.produces?.power);
  if (made > 0 && wanted > made && !coming) {
    const o = asOrder(k, 'power', wanted > made * D.brownoutBad ? W.power : W.power_soon, 'generator_hall',
      'Rooms are losing power', 'Turn something off');
    if (o?.verb === 'upgrade') o.id = 'power_rank';
    add(o);
  } else if (!made) {
    add(asOrder(k, 'power', W.power, 'generator_hall', 'Nothing in the silo is making power'));
  }
  if (k.works('reactor') && !k.has('heat_exchange')) {
    add(asOrder(k, 'coolant_plant', W.power - 1, 'heat_exchange', 'The Reactor burns coolant and nothing makes any'));
  }
}

function raidOrder(k, raid) {
  const { state } = k;
  const from = state.world.silos[raid.siloId]?.name || 'Somebody';
  const left = Math.max(0, raid.day + BAL.raid.graceDays - state.clock.day);
  const when = left <= 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`;
  if (raidDefenders(state).length) {
    const odds = raidForecast(state, raid);
    const held = odds.ratio >= 1.2;
    const odd = held ? 'your squad should hold the door' : odds.ratio >= 0.9 ? 'it could go either way' : 'your squad will probably lose';
    // Losing with nobody left to add and nothing left to hand out is news, not
    // an order: say so, and let something that can be pressed go first.
    const more = !held && k.recruits > 0 && k.squadsHome.some((q) => squadMembers(state, q.id).length < BAL.military.squadMax);
    return {
      id: 'raid', weight: more ? W.raid : W.raid_held, wait: !more, verb: 'open', panel: 'military',
      text: more ? 'Put more people on the door' : 'Get ready for the raid', label: more ? 'Choose' : null,
      why: fit(`${from} raids ${when}, and ${odd}.`, `A raid comes ${when}, and ${odd}.`),
    };
  }
  if (!unlocked(state, 'military')) {
    return asOrder(k, 'raid', W.raid, 'armory', `A raid comes ${when} and nobody here has a gun`, 'Find some guns');
  }
  return {
    id: 'raid', weight: W.raid, verb: 'open', panel: 'military', label: 'Form a squad', text: 'Put a squad on the door',
    why: fit(`${from} raids ${when} and nobody is standing guard.`, `A raid comes ${when} and nobody is standing guard.`),
  };
}

function threats(k, add) {
  const { state } = k;
  // Once the door is braced and somebody is standing at it, the countdown over
  // the silo says the rest.
  const raid = state.world.pendingRaid;
  if (raid && !(state.rivals?.attack?.ready && raidDefenders(state).length)) add(raidOrder(k, raid));

  const Q = BAL.conquest;
  const failing = (state.world.satellites || [])
    .map((sat) => ({
      silo: state.world.silos[sat.siloId], order: sat.order,
      days: Math.max(1, Math.ceil((sat.order - Q.revoltOrderThreshold) / Math.abs(Q.satelliteDecayPerDay))),
    }))
    .filter((x) => x.silo && x.order < D.satelliteWarnOrder)
    .sort((a, b) => a.days - b.days)[0];
  if (failing) {
    add({
      id: 'satellite_order', weight: W.satellite_order, verb: 'open', panel: 'military',
      text: fit(`Garrison ${failing.silo.name}`).slice(0, 39),
      why: fit(`${failing.silo.name} throws your people out in ${plural(failing.days, 'day')} without a squad there.`),
    });
  }

  if (state.pendingDecon) {
    add({
      id: 'decon', weight: W.decon, verb: 'open', panel: 'airlock', text: 'Wash the squad down',
      why: 'They are back and still carrying dust that makes people sick.',
    });
  }

  // Somebody else living on a level. Named only when there is a party that wins.
  const taken = state.silo.floors.filter((f) => f.excavated && f.occupied && !f.occupied.sent)
    .map((f) => ({ n: f.n, party: occupied.parties?.(state, f.n)?.[0] }))
    .find((h) => h.party?.ratio >= (BAL.occupied?.orderAtRatio ?? 1.2));
  if (taken) {
    add({
      id: 'clear_level', weight: BAL.occupied?.orderWeight ?? W.squad, verb: 'clear', panel: 'build',
      text: 'Clear the level', floor: taken.n,
      why: 'Somebody else is living there, and you have a party that should win.',
    });
  }
}

function upkeep(k, add) {
  const { state } = k;
  // A dark room is not in trouble, it is waiting: that is `restore`.
  const worst = k.live.slice().sort((a, b) => a.condition - b.condition)[0];
  if (worst && worst.condition <= BAL.alerts.conditionWarnAt) {
    const def = getRoom(worst.type);
    const check = canRepair(state, worst.id);
    const at = Math.round(worst.condition);
    add({
      id: 'repair', weight: W.repair - worst.condition, verb: 'repair', panel: 'build',
      text: `Repair the ${nameOf(worst.type)}`, roomId: worst.id, cost: check.cost,
      blocked: check.ok ? null : shortOf(state, check.cost),
      why: def?.staff && !k.crewOf(worst) ? `Nobody is posted there, so it is costing nothing yet at ${at}%.`
        : def?.produces?.power ? `It is making power at ${at}%, and at zero the lights go with it.`
          : `It is ${busyWith(def)} at ${at}%, and at zero it stops.`,
    });
  }

  const strained = strainedFloors(state)[0];
  k.alloyStarved = false;
  if (strained) {
    const check = canShore(state, strained.n);
    k.alloyStarved = !check.ok && /alloy/i.test(check.reason || '') && flow(state, 'alloy') <= 0 && !k.has('foundry');
    const gate = getResearch(getRoom('foundry')?.unlock)?.name;
    add({
      id: 'shore', weight: W.shore - strained.integrity, verb: 'shore', panel: 'build',
      text: 'Shore up the floor', floor: strained.n, cost: check.cost,
      blocked: check.ok ? null : shortOf(state, check.cost),
      why: k.alloyStarved
        ? fit(`Shoring takes alloy, only a Foundry makes that, and ${gate} opens the Foundry.`)
        : `The supports are at ${Math.round(strained.integrity)}%, and at zero it falls in and people die.`,
    });
  }

  if (k.spare ? k.open.length : k.move) {
    const free = k.open.reduce((n, s) => n + s.free, 0);
    const pressing = !k.spare || k.empty.length > 0 || k.open.some((s) => LIFELINES.some((l) => l.room === s.room.type && runway(state, l.key) < Infinity));
    const first = !k.spare ? state.silo.rooms[k.move.roomId] : k.empty[0] || k.open[0].room;
    const one = !k.spare || k.empty.length === 1 || (!k.empty.length && k.open.length === 1);
    add({
      id: 'staff', weight: pressing ? W.staff : W.staff_more, verb: 'assign', panel: 'population', roomId: one ? first.id : null,
      text: one ? `Crew the ${nameOf(first.type)}` : k.empty.length ? `Crew ${k.empty.length} empty rooms` : 'Fill the empty posts',
      why: !k.spare ? 'It needs somebody more than the room they are in now, so move people across.'
        : `${plural(Math.min(k.spare, free), 'person has', 'people have')} nothing to do and there are posts open.`,
    });
  }
}

/** The first of each kind, then ordinary restoring, ranking and digging. */
function growth(k, add) {
  const { state } = k;
  const deepest = state.silo.floors.filter((f) => f.excavated).length;

  const wanted = Object.entries(D.first)
    .filter(([type]) => !k.has(type) && (type !== 'schoolhouse' || childrenOf(state) > 0));
  for (const [type, weight] of wanted) {
    const dark = k.dark.some((r) => r.type === type);
    const next = k.levelsBelow.find((l) => l.types.includes(type));
    // A first lamp nobody can sit under is not progress.
    if (dark && !k.spare && NEEDS_HANDS.has(type) && !lender(state, type, { pool: k.lending() })) continue;
    if (!dark && (next?.n !== k.next || k.dark.length >= D.darkEnough)) continue;
    const o = asOrder(k, type, weight, type, FIRST_WHY[type].replace(/\.$/, ''));
    if (!o) continue;
    if (o.verb === 'restore' && state.silo.rooms[o.roomId].type === type) o.why = FIRST_WHY[type];
    if (o.verb === 'excavate') o.why = fit(`The next level has ${one(nameOf(type))}, ${BELOW_WHY[type]}.`, FIRST_WHY[type]);
    // One seal is one order, however many good things are behind it.
    if (o.verb === 'excavate') o.weight = Math.min(o.weight, 50);
    if (type === 'schoolhouse') o.room = 'schoolhouse';
    add(o);
  }

  const pop = state.citizenIds.length;
  const scrap = flow(state, 'scrap');
  if (k.has('recycling') && scrap < D.scrapWanted.base + D.scrapWanted.perHead * pop && scrapRoom(k)) {
    add(asOrder(k, 'scrap_income', W.scrap_income, 'recycling', `Salvage brings in only ${Math.max(0, scrap).toFixed(0)} a shift`));
  }
  if (k.has('workshop') && (state.resources.parts || 0) < D.partsWanted.stock
    && flow(state, 'parts') < D.partsWanted.base + D.partsWanted.perHead * pop) {
    add(asOrder(k, 'parts_income', W.parts_income, 'workshop', 'Parts are coming in slowly'));
  }

  if (k.has('foundry') && !state.silo.excavating && (state.resources.alloy || 0) < (excavationCost(state).alloy || 0)) {
    add(asOrder(k, 'alloy_income', W.alloy_income, 'foundry', 'The next level takes more alloy than there is'));
  }

  let unlit = false;
  const good = k.dark
    .map((r) => ({ room: r, def: getRoom(r.type), check: canRepair(state, r.id) }))
    .filter((c) => c.def && c.check.ok && !c.check.partial)
    .filter((c) => {
      const useful = c.def.staff ? k.spare > 0 && worthCrewing(k, c.room.type) : worthHaving(k, c.def);
      if (!k.carries(c.room)) {
        unlit = unlit || useful;
        return false;
      }
      return useful;
    })
    .sort((a, b) => staffingRank(a.room.type) - staffingRank(b.room.type) || a.check.cost.scrap - b.check.cost.scrap)[0];
  if (good) {
    add({
      id: 'restore', weight: W.restore, ...restoreOrder(k, good.room, good.check.cost),
      why: good.def.staff ? `You have ${plural(k.spare, 'person', 'people')} free, enough to run it.` : 'It needs no crew, and you are short of what it gives.',
    });
  }

  if (unlit && !good) {
    add(asOrder(k, 'power_next', W.restore, 'generator_hall', 'The next room needs more power than there is'));
  }

  const ranked = k.live
    .filter((r) => {
      const def = getRoom(r.type);
      return def && (def.staff ? k.crewOf(r) > 0 && worthCrewing(k, r.type) : worthHaving(k, def))
        && canUpgrade(state, r.id).ok && k.partsAllow(upgradeCost(r)) && rankLift(k, r) > 0.05;
    })
    .sort((a, b) => a.level - b.level || staffingRank(a.type) - staffingRank(b.type) || b.width - a.width)[0];
  if (ranked && affordable(state, twice(upgradeCost(ranked)))) {
    add({
      id: 'upgrade', weight: W.upgrade, verb: 'upgrade', panel: 'build', text: `Upgrade the ${nameOf(ranked.type)}`,
      roomId: ranked.id, cost: upgradeCost(ranked),
      why: `Rank ${ranked.level + 1} gets ${Math.round(rankLift(k, ranked) * 100)}% more out of it.`,
    });
  }

  // Another level is more posts. With this many standing empty and nobody to
  // fill them, what the silo is short of is people.
  const posts = k.open.reduce((n, s) => n + s.free, 0);
  const shortHanded = !k.spare && posts > Math.max(D.postsOpen.least, state.citizenIds.length * D.postsOpen.share);
  const crowd = !state.silo.excavating && canExcavate(state).needsPeople;
  if (shortHanded || crowd) {
    add({
      id: 'hands', wait: true, weight: W.restore, verb: 'open', panel: 'population',
      text: crowd ? `Reach ${crowd} people` : 'More people are needed',
      why: crowd ? `Level ${k.next} opens at ${crowd} and you have ${pop}, and spare beds bring people in.`
        : `${plural(posts, 'post is', 'posts are')} empty, nobody is free, and spare beds bring people in.`,
    });
  }

  // Stores into people: the one thing to do about it today.
  if (shortHanded || crowd) {
    const ask = canCall(state);
    const fed = (state.resources.food || 0) - ask.cost.food > (state.flows?.food?.out ?? 0) * DAY * BAL.arrivals.call.foodDaysKept;
    if (ask.ok && fed && k.env.housingFree >= BAL.arrivals.bedsWanted) {
      add({
        id: 'call', weight: W.call, verb: 'call', panel: 'population', text: 'Call for settlers', cost: ask.cost,
        why: crowd ? `Level ${k.next} opens at ${crowd} people, you have ${pop}, and the radio reaches a long way.`
          : `${plural(posts, 'post is', 'posts are')} standing empty and the radio reaches a long way.`,
      });
    }
  }

  const dig = !shortHanded && digOrder(k);
  if (dig) {
    const names = [...new Set(k.levelsBelow[0]?.types || [])].map(nameOf);
    const crowded = k.dark.length >= D.darkEnough;
    add({
      id: 'excavate', weight: crowded ? W.excavate_later : W.excavate, ...dig,
      why: fit(`Behind it: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}.`,
        `Behind it: ${names.slice(0, 2).join(', ')} and more.`),
    });
  } else if (!shortHanded) {
    const gate = canExcavate(state).needsResearch;
    if (gate && !state.research.active && canStart(state, gate).ok) {
      add({
        id: 'dig_research', weight: W.restore - 1, verb: 'research', panel: 'research', research: gate,
        text: `Research ${getResearch(gate).name}`, why: 'The next level stays shut until you know how to open it.',
      });
    }
  }

  const use = nextKind(k);
  const bay = use && bareBay(k, use);
  if (bay) {
    add({
      id: 'refit', weight: W.refit, verb: 'refit', panel: 'build', ...bay, room: use, text: `Build ${one(nameOf(use))}`,
      why: `There is a bare bay, and ${KIND_WHY[use] || 'you have the people to run it'}.`,
    });
  }

  // A goal can ask for a refit before the silo needs one. A dark room it already
  // has a working copy of is the one to learn on, once one of each kind is lit.
  const firsts = k.rooms.some((r) => r.found && D.first[r.type] != null && !k.has(r.type));
  if (!bay && !firsts && openGoals(state).includes('refits')) {
    const into = use || 'residences';
    const old = spareRoom(k, into) || spareRoom(k, into, (r) => r.found && k.live.some((o) => o.type === r.type));
    if (old) {
      add({
        id: 'refit', weight: W.refit, verb: 'refit', panel: 'build', roomId: old.id, room: into, text: `Refit the ${nameOf(old.type)}`,
        why: `It is standing dark, and ${KIND_WHY[into] || 'you have the people to run something better'}.`,
      });
    }
  }

  // Not advice for a young silo: every dark room there is still worth lighting.
  const dens = deepest >= D.hideoutFromFloor ? hideouts(state) : [];
  if (!good && dens.length >= D.hideoutWarnAt) {
    const strip = dens.find((r) => r.buildingUntilCycle === 0 && !k.heldFloor(r.floor)
      && !(getRoom(r.type)?.staff ? worthCrewing(k, r.type) : worthHaving(k, getRoom(r.type))) && canDemolish(state, r.id).ok);
    if (strip) {
      // Something the silo is short of in its place, if there is anything. If
      // not, the salvage, and one hiding place fewer.
      const plan = use && refitPlan(state, { roomId: strip.id }, use, { width: 1, crew: [] });
      const refit = plan?.ok && k.partsAllow(plan.net) && use;
      add({
        id: 'hideouts', weight: W.hideouts, verb: refit ? 'refit' : 'demolish', panel: 'build',
        text: `${refit ? 'Refit' : 'Strip out'} the ${nameOf(strip.type)}`, roomId: strip.id, room: refit || null,
        why: `${dens.length} dark rooms have nobody in them, and thieves live in the ones you do not need.`,
      });
    }
  }
}

function science(k, add) {
  const { state } = k;
  const active = state.research.active;
  const node = active ? getResearch(active.id) : null;
  if (node && active.progress < node.cost) {
    const labs = k.live.filter((r) => getRoom(r.type)?.provides?.research);
    const crewed = labs.filter((r) => k.crewOf(r) > 0);
    if (labs.length && !crewed.some((r) => r.powered)) {
      const dark = crewed.length > 0;
      add({
        id: 'research_stalled', wait: true, weight: W.research, verb: 'open', panel: dark ? 'resources' : 'research',
        text: dark ? 'The labs have no power' : 'The labs have no crew',
        why: dark ? fit(`${node.name} has stopped: the labs lost power and need to be higher on the power list.`, `${node.name} has stopped because the labs lost power.`)
          : fit(`${node.name} has stopped: nobody is at the bench to crew it.`),
      });
    }
  }
  if (!active && k.works('laboratory')) {
    const ready = availableResearch(state).filter((n) => canStart(state, n.id).ok);
    const tier = tierAhead(k);
    const wants = tier && firstStep(state, tier.gate);
    const relic = wants && !ready.includes(wants) && missingArtifacts(state, wants.id)[0];
    if (relic) {
      add({
        id: 'relic', weight: W.launch + 1, verb: 'open', panel: 'airlock', text: 'Search the ruins for a lost part',
        why: fit(`${wants.name} needs ${relic.need} ${relic.artifact.replace(/_/g, ' ')}, and they are only outside.`),
      });
    }
    if (!ready.length) return;
    const alloy = k.alloyStarved && ready.find((n) => n.id === getRoom('foundry')?.unlock);
    const gate = !alloy && ready.includes(wants) && wants;
    const pick = alloy || gate || ready.slice().sort((a, b) => a.cost - b.cost)[0];
    add({
      id: 'research', weight: W.research, verb: 'research', panel: 'research', research: pick.id,
      text: `Research ${pick.name}`,
      why: alloy ? 'Weak floors need alloy to hold up, and this opens the Foundry that makes it.'
        : gate ? `Levels from ${tier.from} down stay shut until you know how to open them.`
          : `The lab has ${plural(Math.floor(state.research.points), 'point')} saved and nothing to work on.`,
    });
  }
}

/** The next tier still shut, once the stair is getting close to it. */
function tierAhead(k) {
  const tier = BAL.silo.tiers.find((t) => k.next != null && t.gate && !isComplete(k.state, t.gate));
  return tier && tier.from - k.next <= D.gateAhead ? tier : null;
}

/** What to research first on the way to `id`: itself, or whatever it waits on. */
function firstStep(state, id) {
  const missing = missingRequirements(state, id)[0];
  return missing ? firstStep(state, missing) : getResearch(id);
}

function outside(k, add) {
  const { state } = k;
  const M = BAL.military;
  const guns = k.works('armory');
  const squads = k.squadsHome;
  const open = (id, text, why, label, panel = 'military', more = {}) =>
    add({ id, weight: W[id], verb: 'open', panel, text, why, label, ...more });
  const adults = k.recruits;

  if (!state.military.squadIds.length) {
    const raided = (state.rivals?.count || 0) > 0;
    if ((raided || guns || k.works('barracks') || k.works('training_yard')) && canFormSquad(state).ok && adults >= M.squadMin) {
      open('squad', 'Form a squad', 'Four people who can hold the door, and go outside once they have suits.', 'Form');
    }
  } else {
    const thin = squads.find((q) => squadMembers(state, q.id).length < 4);
    if (thin && adults > 0) {
      open('squad_fill', 'Fill the squad', `${thin.name} has ${plural(squadMembers(state, thin.id).length, 'person', 'people')}, and it takes four to go outside.`, 'Choose');
    }
  }

  const members = squads.flatMap((q) => squadMembers(state, q.id));
  const canMake = (id) => canCraft(state, id).ok && k.partsAllow(getItem(id).craft);
  const lacks = (kind) => members.filter((c) => !c.gear?.[kind]).length;
  if (members.length) {
    const loose = unassignedGear(state);
    const unarmed = lacks('weapon');
    if (unarmed && (loose.some((g) => getItem(g.item)?.kind === 'weapon') || canMake('pipe_gun'))) {
      open('arm', 'Arm the squad', `${plural(unarmed, 'member has', 'members have')} nothing to fight with.`, 'Arm');
    } else if (loose.some((g) => g.loot && upgradeFor(state, members, g))) {
      open('issue_loot', 'Hand out what you found', 'There is better kit on the rack than what they have on them.', 'Hand out');
    }
    const unsuited = lacks('suit');
    if (unsuited && k.works('airlock') && (loose.some((g) => getItem(g.item)?.kind === 'suit') || canMake('suit_1'))) {
      open('suits', 'Make suits for the squad', `${plural(unsuited, 'member', 'members')} cannot go outside without one.`, 'Make');
    }
  }

  // The next rung of kit, for the squad that is home, once the first is on.
  if (members.length && !lacks('weapon')) {
    const best = ['suit', 'weapon', 'armor'].map((kind) => itemsOfKind(kind).reverse().find((i) => canMake(i.id) && !SPECIAL.has(i.id)
      && (kind !== 'suit' || !lacks('suit')))).filter(Boolean);
    const next = best.find((item) => members.some((c) => (getItem(state.military.gear[c.gear?.[item.kind]]?.item)?.tier ?? 0) < item.tier));
    if (next) {
      open('kit', fit(`Make ${/s$/.test(next.name) ? next.name : `${next.name}s`}`).slice(0, 39),
        next.kind === 'suit' ? 'Better suits go further out, and stay out longer.' : 'What comes to the door is better armed every time.', 'Make', 'military', { item: next.id });
    }
  }

  const ready = readySquads(state).find((id) => {
    const party = squadMembers(state, id);
    return canLaunch(state, id, 'near').ok
      && party.every((c) => c.health >= D.healthyEnough && (c.radiation || 0) < D.doseLimit);
  });
  const wash = BAL.expedition.decon.filtersPerMember * 4 + D.filtersKept;
  const last = state.expeditions.history[0]?.returnDay ?? -Infinity;
  if (ready != null && state.clock.day - last >= D.launchEveryDays && !state.world.pendingRaid && !state.pendingDecon && (state.resources.filters || 0) >= wash) {
    // As far out as they can go and be expected back.
    const band = BANDS.filter((b) => b.key !== BAL.conquest.band && canLaunch(state, ready, b.key).ok)
      .reverse().find((b) => riskPreview(state, ready, b.key).ratioRange[0] >= D.launchOdds)?.key || 'near';
    if (band === 'near') {
      open('launch', 'Send a squad outside', 'The near ruins have scrap, parts and people, and the squad is ready.', 'Send', 'airlock', { band });
    } else {
      open('launch', `Send a squad to the ${BANDS.find((b) => b.key === band).name}`, 'They have the suits for it, and what the labs are missing is out there.', 'Send', 'airlock', { band });
    }
  }

  const S = D.sortie;
  const trip = !state.world.pendingRaid && !state.pendingDecon && !((state.rivals?.attack?.day ?? Infinity) <= state.clock.day + 1) && canSend(state);
  if (trip?.ok && unlocked(state, 'airlock') && state.clock.day - (state.sorties?.sent?.[trip.squadId] ?? -Infinity) >= S.everyDays
    && squadMembers(state, trip.squadId).every((c) => c.health >= S.health && (c.radiation || 0) < D.doseLimit)) {
    const prey = targets(state).filter((t) => (chances(state, t, trip.squadId)?.ratio ?? 0) >= S.odds).pop();
    if (prey) {
      const who = state.world.silos[prey.siloId].name;
      open('sortie', { convoy: 'Rob a supply convoy', outpost: 'Raid an outpost', ambush: 'Ambush a raiding party', aid: 'Help an ally' }[prey.kind],
        `${plural(prey.count, 'person', 'people')} from ${who}, and your squad should win.`, 'Go', 'airlock', { target: prey.id });
    }
  }

  const home = members.filter((c) => c.status !== 'expedition');
  if (home.length && ready == null && k.works('training_yard') && !squads.some((q) => q.assignment === 'training')) {
    const mean = home.reduce((n, c) => n + (c.skills?.combat || 0), 0) / home.length;
    if (mean < M.trainedEnough) {
      open('train', 'Put the squad on training', `They average ${Math.round(mean)} combat, and the Training Yard is standing empty.`, 'Train');
    }
  }

  const door = state.research.completed.includes('breaching_charges')
    && Object.values(state.world.silos || {}).find((s) => s.conquest?.stage === 'breach');
  if (door) {
    const kit = breachPierce(state);
    if (kit.heads && kit.mean < BAL.conquest.breachPierce) {
      open('breach_kit', 'Arm the squad to break a door', fit(`${door.name}'s door needs Breaching Carbines, and the squad has too few.`), 'Arm');
    }
  }

  if (state.doctrine?.points > 0) {
    const node = DOCTRINE_NODES.filter((n) => canTakeDoctrine(state, n.id)).sort((a, b) => a.cost - b.cost)[0];
    if (node) {
      open('doctrine', fit(`Adopt ${node.name}`).slice(0, 39), `You have ${plural(state.doctrine.points, 'commendation')} to spend, and doctrine is permanent.`, 'Choose');
    }
  }

  if ((state.world.radioTier || 0) > 0) {
    const silos = Object.values(state.world.silos || {}).filter((s) => s.status !== 'collapsed');
    const last = Math.max(...silos.map((s) => s.lastOffer?.day ?? -Infinity));
    const near = silos.filter((s) => s.known !== false).sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))[0];
    if (near && state.clock.day - last >= D.talkEveryDays) {
      open('talk', 'Talk to another silo', 'Nobody has called them in days, and they trade with whoever stays in touch.', 'Call', 'radio');
    }
    // Trades and pacts are asked for by the goals, and only when they would say yes.
    const goal = new Set(openGoals(state));
    const willing = (action, offer) => silos.filter((s) => s.contact !== 'none' && s.contact !== 'satellite' && !hasTreaty(s, 'war', PLAYER)
      && !refusal(state, s, action, offer) && evaluate(state, s, { action, ...offer }).accepted)
      .sort((a, b) => b.reputation - a.reputation)[0];
    const deal = goal.has('trades') && willing('trade', TRADE);
    if (deal) open('trade', fit(`Trade with ${deal.name}`).slice(0, 39), 'They are listening, and they need what you have.', 'Open', 'radio', { siloId: deal.id });
    const friend = goal.has('bonds') && willing('nap', {});
    if (friend) open('pact', fit(`Sign a pact with ${friend.name}`).slice(0, 39), 'They trust you enough to promise not to raid you.', 'Open', 'radio', { siloId: friend.id });

    const started = (state.world.satellites || []).length
      || silos.some((s) => (s.conquest?.scoutRuns || 0) > 0 || s.conquest?.stage);
    const squad = !started && readySquads(state).find((id) => canLaunch(state, id, BAL.conquest.band).ok);
    const target = squad != null && !started && silos.filter((s) => canLaunchRun(state, s.id).ok)
      .sort((a, b) => (a.power?.military ?? 40) - (b.power?.military ?? 40))[0];
    if (target) {
      open('conquest', fit(`Scout ${target.name}`).slice(0, 39), 'A silo can be taken, and it pays you every day you hold it.', 'Open', 'radio');
    }
  }

  if (!state.order.policies.length && state.clock.day > 3) {
    const any = Object.keys(POLICIES).some((id) => canTogglePolicy(state, id).ok);
    if (any) open('policy', 'Set a policy', 'You run none, and each one gives you something at a price.', 'Choose', 'policy');
  }
}

// --------------------------------------------------------------- judgement ---

/** What the reference player offers when a goal asks for a trade. */
export const TRADE = { give: { food: 60, water: 60 }, want: { chits: 10 } };
/** Made for one job, by the order that asks for it. */
const SPECIAL = new Set(['breaching_carbine']);

const twice = (cost) => Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, v * 2]));

function staffingRank(type) {
  const i = BAL.jobs.staffingPriority.indexOf(type);
  return i < 0 ? BAL.jobs.staffingPriority.length : i;
}

function childrenOf(state) {
  const C = BAL.citizens;
  return state.citizenIds.filter((id) => {
    const c = state.citizens[id];
    return c && c.status !== 'dead' && c.age >= C.schoolMinAge && c.age < C.schoolMaxAge;
  }).length;
}

/** Would anybody in the squad rather carry this? */
function upgradeFor(state, members, gear) {
  const item = getItem(gear.item);
  return members.some((c) => {
    const worn = state.military.gear[c.gear?.[item.kind]];
    return !worn || (getItem(worn.item)?.tier ?? 0) < item.tier;
  });
}

/** A room that makes more of what the silo already throws away is not growth. */
function worthCrewing(k, type) {
  const makes = Object.keys(getRoom(type)?.produces || {}).filter((r) => r !== 'power');
  if (type === 'water_reclaimer' || type === 'hydroponics' || type === 'protein_vats') {
    const key = makes[0];
    return flow(k.state, key) < (k.state.flows?.[key]?.out ?? 0) * D.enoughMargin;
  }
  if (type === 'generator_hall') return k.power.wanted > k.power.made * 0.75;
  if (!makes.length) return !k.has(type) || ['laboratory', 'clinic', 'air_filtration'].includes(type);
  return makes.some((r) => (k.state.resources[r] ?? 0) < (k.caps[r] ?? Infinity) * D.capPressure);
}

/** Lighting one of these would only add to a store that is already filling. */
const waste = (k, def) => !!(def.produces?.water || def.produces?.food || def.produces?.power) && !worthCrewing(k, def.id);

/** Is there anywhere to put more scrap? */
const scrapRoom = (k) => (k.state.resources.scrap || 0) < (k.caps.scrap ?? Infinity) * D.capPressure;

/**
 * Would more shelves do any good? A full store of something nobody is waiting
 * for is not a reason. The next level costing most of what fits is, and so is
 * not being able to put by a week of food or water.
 */
function shelvesShort(k) {
  const S = D.shelves;
  const next = k.next == null ? 0 : excavationCost(k.state).scrap;
  if ((k.caps.scrap ?? Infinity) < next * S.digs) return true;
  return ['food', 'water'].some((r) => {
    const days = k.caps[r] / Math.max(1, (k.state.flows?.[r]?.out ?? 0) * DAY);
    return days < S.days && (k.state.resources[r] ?? 0) >= k.caps[r] * D.capPressure;
  });
}

function worthHaving(k, def) {
  const gives = def.provides || {};
  if (gives.housing) return k.env.housingFree < D.bedsPlenty;
  if (gives.depot) return shelvesShort(k);
  return true;
}

// ---------------------------------------------------------------- the list ---

/** Every order that applies, best first. */
export function directives(state) {
  const k = survey(state);
  const out = [];
  const add = (d) => {
    // Never send anybody to a panel that is not on the bar yet.
    if (!d || (d.verb === 'open' && !unlocked(state, d.panel))) return;
    const room = d.roomId != null ? state.silo.rooms[d.roomId] : null;
    if (room) d.floor = room.floor;
    d.baseWeight = d.weight;
    out.push(d);
  };

  lifeSupport(k, add);
  power(k, add);
  threats(k, add);
  upkeep(k, add);
  science(k, add);
  outside(k, add);
  growth(k, add);

  settle(state, out);
  if (!out.some((d) => !d.blocked && !d.wait)) {
    out.push({
      id: 'steady', wait: true, weight: 1, baseWeight: 1, verb: 'open', panel: 'log',
      text: 'The silo is steady', why: 'Nothing is running out, and salvage is coming in for the next job.',
    });
  }
  return out.sort((a, b) => b.weight - a.weight);
}

/**
 * What to do about an order the stores cannot cover. If it is close, whatever
 * would spend the same stores goes behind it and anything free goes in front,
 * so a player who is saving up still has something to press. If it is a long
 * way off it drops down the list.
 */
function settle(state, out) {
  const goal = out.filter((d) => d.blocked).sort((a, b) => b.weight - a.weight)[0];
  for (const d of out) {
    if (d.blocked) d.weight -= D.unaffordablePenalty;
    else if (d.wait) d.weight -= D.waitPenalty;
  }
  if (!goal || goal.baseWeight < D.holdAbove || daysToAfford(state, goal.cost) > D.holdDays) return;

  const lacking = Object.keys(goal.cost || {}).filter((r) => (state.resources[r] ?? 0) < goal.cost[r]);
  const spends = (d) => d.cost && lacking.some((r) => (d.cost[r] || 0) > 0);
  goal.weight = Math.max(goal.weight, 3);
  for (const d of out) {
    if (d === goal || d.blocked || !spends(d) || d.baseWeight >= goal.baseWeight) continue;
    d.weight = Math.min(d.weight, goal.weight - 1);
  }
}

/** The order on the card, or null once the game is over. */
export function topDirective(state) {
  if (state.meta.gameOver) return null;
  return directives(state)[0] || null;
}

const LABELS = {
  excavate: 'Open level',
  restore: 'Restore',
  repair: 'Repair',
  upgrade: 'Upgrade',
  refit: 'Choose',
  demolish: 'Strip out',
  call: 'Call',
  clear: 'Send',
  shore: 'Shore up',
  assign: 'Assign',
  research: 'Start',
  open: 'Show me',
};

/**
 * What the button on an order does: `{verb, label, roomId?, floor?, slot?,
 * room?, panel?, research?}`. `refit` opens the sheet for that room or bay, with
 * `room` picked out if the order is about one kind. Null only for no order at all. An order the stores cannot cover,
 * or that asks for nothing, opens the panel that explains it.
 */
export function directiveVerb(state, d) {
  if (!d) return null;
  const verb = d.blocked || d.wait || !LABELS[d.verb] ? 'open' : d.verb;
  const out = { verb, label: (verb === 'open' && !d.blocked && d.label) || LABELS[verb], panel: d.panel || 'build' };
  if (d.roomId != null) out.roomId = d.roomId;
  if (d.floor != null) out.floor = d.floor;
  if (d.slot != null) out.slot = d.slot;
  if (d.room && d.verb === 'refit') out.room = d.room;
  if (d.research) out.research = d.research;
  return out;
}

export default { directives, topDirective, directiveVerb };
