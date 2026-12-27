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
 *   wait      true when there is nothing to press. With `look` as well, the
 *             button goes to the screen that explains it
 *   said      what to say once a `do` order is done
 *   weight    rank; the shared numbers are in BAL.directives
 *
 * The button on the card and the simulated player in test/obedient.mjs both go
 * through `directiveVerb` and `carryOut`, so what is measured is what is played.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { getItem, itemsOfKind, LOOT } from '../data/items.js';
import { getResearch, ARTIFACTS } from '../data/research.js';
import { PLAYER_SILO_ID as PLAYER } from '../data/silos.js';
import { POLICIES } from '../data/policies.js';
import { NODE_LIST as DOCTRINE_NODES } from '../data/doctrine.js';
import { manifestFor, sleepersOn } from '../data/sections.js';
import { canWake, levelsAsleep } from './sleepers.js';
import { canTake as canTakeDoctrine } from './doctrine.js';
import { readEnvironment } from './population.js';
import {
  canBuild, canExcavate, excavationCost, nextFloorToExcavate, canRepair, canShore, canUpgrade,
  upgradeCost, strainedFloors, affordable, canDemolish, canLock, lock, refitPlan, siteAt,
} from './build.js';
import { fittingWidth } from './forecast.js';
import { hideouts, canTogglePolicy, canFeast, feast, unrestCause } from './order.js';
import { staffSlots, inService, roomCapability, roomDraw, computeCaps, powerPicture, wearAndMend } from './economy.js';
import {
  readySquads, squadMembers, canCraft, craft, canFormSquad, squadCap, unassignedGear, equipGroup, handOut, volunteers, enlist,
} from './military.js';
import { BANDS, canLaunch, riskPreview, suitBand } from './expedition.js';
import { evaluate, hasTreaty, perform, refusal } from './diplomacy.js';
import { openGoals } from './goals.js';
import { canLaunchRun, breachPierce } from './conquest.js';
import { defenders as raidDefenders, forecast as raidForecast } from './raid.js';
import { employableCitizens, openSlots, autoAssign, lender, lendingPool, lightsSpare, mustRun, relief } from './jobs.js';
import {
  available as availableResearch, canStart, canTrace, ground, groundFor, isComplete, missingArtifacts, missingRequirements, partsWanted, trace,
} from './research.js';
import { unlocked } from './unlocks.js';
import { canCall } from './arrivals.js';
import { canSend, chances, targets } from './sorties.js';
import { attackOn, raiseWatch } from './rivals.js';
import { inRange, sweepBand } from './world.js';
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
  workshop: 'Most rooms and every upgrade take parts, and nothing here makes them.',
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
  const plant = powerPicture(state);
  const power = { made: plant.capacity || 0, wanted: plant.demand || 0 };
  /** What this room draws lit, crewed and finished. */
  const draw = (r, level = r.level || 1) => roomDraw(state, { ...r, level, found: false, buildingUntilCycle: 0 }, 1);
  // Work already paid for draws nothing until it is done, and then it does.
  const owed = rooms.reduce((n, r) => n + (r.buildingUntilCycle > cycle ? draw(r)
    : (r.upgradingUntilCycle || 0) > cycle ? draw(r, r.level + 1) - draw(r) : 0), 0);
  const left = power.made - power.wanted - owed;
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
  // Where auto-assign would send people, if it would move anybody.
  k.moves = autoAssign(state);
  let pool = null;
  k.lending = () => (pool ??= lendingPool(state));
  const powers = (r) => !!getRoom(r.type)?.produces?.power;
  /** Is there power to spare for this room, or for a rank on it? */
  k.carries = (r) => powers(r) || draw(r) <= left;
  k.raises = (r) => powers(r) || draw(r, r.level + 1) - draw(r) <= left;
  k.partsKept = k.works('workshop') ? D.partsKept.with : D.partsKept.without;
  // Another hall is what those parts are being kept for, once the lights are short.
  k.partsAllow = (cost, type) => !cost?.parts || powers({ type }) || (state.resources.parts || 0) - cost.parts >= k.partsKept;
  k.levelsBelow = [];
  if (k.next != null) {
    const last = Math.min(BAL.silo.reachableFloors, k.next + D.lookahead - 1);
    for (let n = k.next; n <= last; n++) k.levelsBelow.push({ n, types: manifestFor(n).map((r) => r.type), asleep: sleepersOn(n) });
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

/** Fitting `type` out here at the width the sheet opens on, or null if the silo could not run it. */
function fitting(k, target, type) {
  const plan = refitPlan(k.state, target, type, { width: fittingWidth(k.state, siteAt(k.state, target)) });
  const able = plan.ok && k.partsAllow(plan.net, type) && k.carries({ type, width: plan.width })
    && (k.spare > 0 || !getRoom(type).staff);
  if (!able) return null;
  return { verb: 'refit', panel: 'build', room: type, ...target, cost: Object.fromEntries(Object.entries(plan.net).filter(([, v]) => v > 0)) };
}

/** The first bare bay a room of this kind could be built in, as an order. */
function bareBay(k, type) {
  for (const floor of k.state.silo.floors) {
    if (!floor.excavated || k.heldFloor(floor.n)) continue;
    for (let slot = 0; slot < BAL.silo.slotsPerFloor; slot++) {
      if (floor.slots?.[slot] != null || !canBuild(k.state, floor.n, slot, type).ok) continue;
      const fits = fitting(k, { floor: floor.n, slot }, type);
      if (fits) return fits;
    }
  }
  return null;
}

/**
 * A room the silo would not miss, that could become one of these instead. Dark
 * ones first: nothing is lost by ripping those out.
 */
function spareRoom(k, type, spare = (r) => !missed(k, r)) {
  for (const old of k.rooms
    .filter((r) => r.type !== type && !k.busy(r) && !k.heldFloor(r.floor) && !k.crewOf(r) && spare(r))
    .sort((a, b) => Number(!!b.found) - Number(!!a.found) || a.floor - b.floor)) {
    const fits = fitting(k, { roomId: old.id }, type);
    if (fits) return { old, fits };
  }
  return null;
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
      && k.live.filter((r) => r.type === type).length < D.most;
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

  const short = k.open.find((s) => s.room.type === type && k.moves.some((m) => m.roomId === s.roomId));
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
  if (dark && !k.carries(dark.room)) {
    const must = mustRun(state, type, k.lending().urgent);
    const lights = remedy(k, 'generator_hall');
    if (lights && !(lights.blocked && must)) {
      return { ...lights, about: 'generator_hall', tail: `and lighting ${one(name)} takes more power than that` };
    }
    if (!must) return null;
  }
  const ready = dark && dark.check.ok && !dark.check.partial;
  if (ready) return { ...restoreOrder(k, dark.room, dark.check.cost), tail: 'and this one is standing dark' };

  const better = mine
    .filter((r) => r.level < BAL.silo.upgrade.maxLevel && k.raises(r) && rankLift(k, r) > 0.05)
    .sort((a, b) => a.level - b.level || b.width - a.width)[0];
  const rank = better && {
    verb: 'upgrade', text: `Upgrade the ${name}`, roomId: better.id, panel: 'build', cost: upgradeCost(better),
    blocked: shortOf(state, upgradeCost(better)), tail: `and a better one makes ${Math.round(rankLift(k, better) * 100)}% more`,
  };
  if (rank && !rank.blocked && k.partsAllow(rank.cost, type) && (!dark || !k.spare)) return rank;

  if (dark) {
    const cost = dark.check.fullCost || dark.check.cost;
    return { ...restoreOrder(k, dark.room, cost), blocked: shortOf(state, cost), tail: 'and this one is standing dark' };
  }

  const coming = state.silo.excavating?.floor;
  if (coming && manifestFor(coming).some((r) => r.type === type)) return null;
  // More posts are no use to a silo with nobody to stand in them. A rank is.
  if (thin) return rank?.blocked ? rank : null;
  const below = k.levelsBelow.find((l) => l.types.includes(type) && (l.n === k.next || !mine.length));
  const dig = digOrder(k);
  if (below && dig) {
    const where = below.n === k.next ? 'the next level has' : `${plural(below.n - k.next + 1, 'level')} down there is`;
    return { ...dig, tail: `and ${where} ${one(name)}` };
  }

  const bay = bareBay(k, type);
  if (bay) return { ...bay, text: `Build ${one(name)}`, tail: 'and there is a bare bay to build in' };
  // A young silo has a use for every dark room it finds, once it has the people.
  const swap = k.dark.length >= D.darkEnough && spareRoom(k, type);
  if (swap) return { ...swap.fits, text: `Fit out ${one(name)}`, tail: `and the ${nameOf(swap.old.type)} here is not needed` };
  if (dig && !mine.length) return { ...dig, tail: 'and it has to come from below' };
  return rank?.blocked ? rank : null;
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
    why: fit(tail && `${cause}, ${tail}.`, about && (order.verb === 'excavate' ? `Lighting ${one(nameOf(type))} takes more power, and the next level has some.`
      : `Lighting ${one(nameOf(type))} takes more power than there is to spare.`), `${cause}.`),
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
        `${noun} runs out ${when}`.replace('Filters runs', 'Filters run'), days <= D.alarmDays && `Find more ${key}`));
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

/** An angry silo: a feast now, or else somebody to keep the peace. */
function unrest(k, add) {
  const { state } = k;
  const O = BAL.order;
  if (state.order.value >= O.warnBelow) return;
  const bad = state.order.value < O.uprisingThreshold;
  const weight = bad ? W.unrest : W.unrest_soon;
  const at = `Order is down to ${Math.round(state.order.value)}`;
  const why = fit(`${at}. ${unrestCause(state)}`, bad ? `${at}. Three days of this and they can take the silo.` : `${at} and people are angry.`);
  const table = canFeast(state);
  if (table.ok) {
    // Never the last of the food: hungry people are angrier.
    const left = (state.resources.food || 0) - table.cost.food;
    if (left > (state.flows?.food?.out ?? 0) * DAY * D.feastKeeps) {
      add({ id: 'unrest', weight, verb: 'do', panel: 'policy', label: 'Hold it', text: 'Hold a feast', why, cost: table.cost, said: 'The canteen is open all night.' });
      return;
    }
  }
  const post = asOrder(k, 'unrest_law', weight, 'sheriffs_office', at);
  if (post && !post.blocked) add(post);
  else add({ id: 'unrest_law', weight, wait: true, look: true, verb: 'open', panel: 'policy', text: 'People are angry', why });
}

function power(k, add) {
  const { made, wanted } = k.power;
  // A hall being fitted out or raised is power already paid for.
  const coming = k.rooms.some((r) => k.busy(r) && getRoom(r.type)?.produces?.power);
  if (made > 0 && wanted > made && !coming) {
    const o = asOrder(k, 'power', wanted > made * D.brownoutBad ? W.power : W.power_soon, 'generator_hall',
      'Rooms are losing power', 'Choose what goes dark');
    if (o?.verb === 'upgrade') o.id = 'power_rank';
    if (o?.wait) Object.assign(o, { look: true, tab: 'power', why: 'There is not enough power for every room, and the ones at the bottom of the list go dark.' });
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
    const thin = !held && k.squadsHome.find((q) => squadMembers(state, q.id).length < squadCap(state));
    const more = thin ? volunteers(state, squadCap(state) - squadMembers(state, thin.id).length).length : 0;
    return {
      id: 'raid', weight: more ? W.raid : W.raid_held, wait: !more, look: !more, panel: 'military', squadId: thin?.id,
      verb: more ? 'do' : 'open', label: more ? `Add ${more}` : null, said: `${plural(more, 'person has', 'people have')} joined ${thin?.name}.`,
      text: more ? 'Put more people on the door' : 'Get ready for the raid',
      why: fit(`${from} raids ${when}, and ${odd}.`, `A raid comes ${when}, and ${odd}.`),
    };
  }
  if (!unlocked(state, 'military')) {
    return asOrder(k, 'raid', W.raid, 'armory', `A raid comes ${when} and nobody here has a gun`, 'Find some guns');
  }
  return {
    id: 'raid', weight: W.raid, verb: 'do', panel: 'military', label: 'Form a squad', text: 'Put a squad on the door', said: 'A squad is standing at the door.',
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
  // Squads on garrison duty hold the first silos on the list, one each.
  const guards = state.military.squadIds.filter((id) => !state.military.squads[id].deployed && state.military.squads[id].assignment === 'garrison').length;
  const failing = (state.world.satellites || []).slice(guards)
    .map((sat) => ({
      silo: state.world.silos[sat.siloId], order: sat.order,
      days: Math.max(1, Math.ceil((sat.order - Q.revoltOrderThreshold) / Math.abs(Q.satelliteDecayPerDay))),
    }))
    .filter((x) => x.silo && x.order < D.satelliteWarnOrder)
    .sort((a, b) => a.days - b.days)[0];
  if (failing) {
    const guard = k.squadsHome.find((q) => q.assignment !== 'garrison' && squadMembers(state, q.id).length >= BAL.military.squadMin);
    add({
      id: 'satellite_order', weight: W.satellite_order, verb: guard ? 'do' : 'open', panel: 'military', squadId: guard?.id,
      wait: !guard, look: !guard, label: guard ? 'Garrison' : null, said: `${guard?.name} is on its way to ${failing.silo.name}.`,
      text: fit(`Garrison ${failing.silo.name}`).slice(0, 39),
      why: fit(`${failing.silo.name} throws your people out in ${plural(failing.days, 'day')} without a squad there.`),
    });
  }

  if (state.pendingDecon) {
    const cost = { filters: state.pendingDecon.members.length * BAL.expedition.decon.filtersPerMember };
    add({
      id: 'decon', weight: W.decon, verb: 'do', panel: 'airlock', text: 'Wash the squad down', label: 'Wash', cost,
      blocked: shortOf(state, cost), said: 'The dust is off them.',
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

  // One crew mends about thirty rooms. Past that they all sink together.
  const worn = k.live.filter((r) => r.condition < D.wornBelow).length;
  if (worn >= D.wornMany && !k.rooms.some((r) => r.type === 'maintenance_bay' && k.busy(r))) {
    const { wear, mend } = wearAndMend(state);
    if (mend < wear) add(asOrder(k, 'wear', W.wear, 'maintenance_bay', `${worn} rooms are worn, faster than anybody can mend them`));
  }

  const strained = strainedFloors(state)[0];
  k.alloyStarved = false;
  if (strained) {
    const check = canShore(state, strained.n);
    k.alloyStarved = !check.ok && /alloy/i.test(check.reason || '') && flow(state, 'alloy') <= 0 && !k.has('foundry');
    const gate = getResearch(getRoom('foundry')?.unlock)?.name;
    add({
      id: 'shore', weight: W.shore - strained.integrity, verb: 'shore', panel: 'build',
      text: 'Shore up the level', floor: strained.n, cost: check.cost,
      blocked: check.ok ? null : shortOf(state, check.cost),
      why: k.alloyStarved
        ? fit(`Shoring takes alloy, only a Foundry makes that, and ${gate} opens the Foundry.`)
        : `The supports are at ${Math.round(strained.integrity)}%, and at zero it falls in and people die.`,
    });
  }

  if (k.moves.length) {
    const to = [...new Set(k.moves.map((m) => state.silo.rooms[m.roomId]))];
    const empty = to.filter((r) => !k.crewOf(r));
    const one = to.length === 1;
    const pressing = !k.spare || empty.length > 0 || to.some((r) => LIFELINES.some((l) => l.room === r.type && runway(state, l.key) < Infinity));
    add({
      id: 'staff', weight: pressing ? W.staff : W.staff_more, verb: 'assign', panel: 'population', roomId: one ? to[0].id : null,
      text: one ? `Crew the ${nameOf(to[0].type)}` : empty.length > 1 ? `Crew ${empty.length} empty rooms` : 'Fill the empty posts',
      why: !k.spare ? 'Nobody is free, so somebody has to come from somewhere else that matters less.'
        : `${plural(k.moves.length, 'person has', 'people have')} nothing to do and there are posts open.`,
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
  // Nothing has come in before the first shift is over, and a plant being
  // fitted out or raised is the answer already on its way.
  const measured = state.air.capacity > 0;
  const growing = (type) => k.rooms.some((r) => r.type === type && k.busy(r));
  if (measured && k.has('recycling') && !growing('recycling') && scrap < D.scrapWanted.base + D.scrapWanted.perHead * pop && scrapRoom(k)) {
    add(asOrder(k, 'scrap_income', W.scrap_income, 'recycling', `Salvage brings in only ${Math.max(0, scrap).toFixed(0)} a shift`));
  }
  if (measured && k.has('workshop') && !growing('workshop') && (state.resources.parts || 0) < D.partsWanted.stock
    && flow(state, 'parts') < D.partsWanted.base + D.partsWanted.perHead * pop) {
    add(asOrder(k, 'parts_income', W.parts_income, 'workshop', 'Parts are coming in slowly'));
  }

  if (k.has('foundry') && !state.silo.excavating && (state.resources.alloy || 0) < (excavationCost(state).alloy || 0)) {
    add(asOrder(k, 'alloy_income', W.alloy_income, 'foundry', 'The next level takes more alloy than there is'));
  }

  // People with nothing to do beside a room the lights cannot carry.
  let unlit = k.spare > 0 && k.empty.some((r) => !k.moves.some((m) => m.roomId === r.id));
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
        && canUpgrade(state, r.id).ok && k.partsAllow(upgradeCost(r)) && k.raises(r) && rankLift(k, r) > 0.05;
    })
    .sort((a, b) => a.level - b.level || staffingRank(a.type) - staffingRank(b.type) || b.width - a.width)[0];
  if (ranked && affordable(state, times(upgradeCost(ranked), 2))) {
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

  // Except that some of them are down there. Short of hands and not of dark
  // rooms, the way on is the next door with somebody asleep behind it.
  const bed = levelsAsleep(state)[0];
  if (bed) {
    const c = canWake(state, bed);
    if (c.ok && k.env.housingFree >= c.count) {
      add({
        id: 'wake', weight: W.wake, verb: 'wake', panel: 'build', floor: bed, cost: c.cost,
        text: `Wake ${plural(c.count, 'person', 'people')}`, why: 'They have been asleep since the doors shut, and there is air and a bed for each of them.',
      });
    }
  }
  const near = shortHanded && !bed && !crowd && k.dark.length < D.darkEnough
    ? k.levelsBelow.slice(0, D.sleepersWithin).find((l) => l.asleep) : null;
  if (near) {
    const dig = digOrder(k);
    const far = near.n - k.next;
    if (dig) {
      add({
        id: 'excavate', weight: W.excavate, ...dig,
        why: far ? `${plural(near.asleep, 'person is', 'people are')} asleep ${far === 1 ? 'one level' : `${far} levels`} further down.`
          : `${plural(near.asleep, 'person is', 'people are')} asleep behind it.`,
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
      id: 'refit', weight: W.refit, ...bay, text: `Build ${one(nameOf(use))}`,
      why: `There is a bare bay, and ${KIND_WHY[use] || 'you have the people to run it'}.`,
    });
  }

  // A goal can ask for a refit before the silo needs one. A dark room it already
  // has a working copy of is the one to learn on, once one of each kind is lit.
  const firsts = k.rooms.some((r) => r.found && D.first[r.type] != null && !k.has(r.type));
  const fittingOut = k.rooms.some((r) => r.buildingUntilCycle > 0);
  if (!bay && !firsts && !fittingOut && openGoals(state).includes('refits')) {
    const into = use || 'residences';
    const swap = spareRoom(k, into) || spareRoom(k, into, (r) => r.found && k.live.some((o) => o.type === r.type));
    if (swap) {
      add({
        id: 'refit', weight: W.refit, ...swap.fits, text: `Refit the ${nameOf(swap.old.type)}`,
        why: `It is standing dark, and ${KIND_WHY[into] || 'you have the people to run something better'}.`,
      });
    }
  }

  // Not advice for a young silo: every dark room there is still worth lighting.
  const dens = deepest >= D.hideoutFromFloor ? hideouts(state) : [];
  if (!good && !fittingOut && dens.length >= D.hideoutWarnAt) {
    const rooms = dens.filter((r) => r.found && !k.heldFloor(r.floor)
      && !(getRoom(r.type)?.staff ? worthCrewing(k, r.type) : worthHaving(k, getRoom(r.type))));
    if (rooms.length) {
      // Something the silo is short of in the first one's place, if there is
      // anything. If not, a bar across every one of these doors.
      const refit = use && canDemolish(state, rooms[0].id).ok && fitting(k, { roomId: rooms[0].id }, use);
      const ids = rooms.map((r) => r.id);
      const { cost, ok } = canLock(state, ids);
      add({
        id: 'hideouts', weight: W.hideouts, panel: 'build', roomId: rooms[0].id,
        ...(refit ? { ...refit, text: `Refit the ${nameOf(rooms[0].type)}`, why: `${dens.length} dark rooms have nobody in them, and thieves live there.` } : {
          ...DO, label: 'Lock', rooms: ids, cost, blocked: ok ? null : shortOf(state, cost), said: `${plural(ids.length, 'door is', 'doors are')} barred.`,
          text: `Lock up ${plural(ids.length, 'dark room', 'dark rooms')}`, why: `Thieves live in ${dens.length} empty rooms, and a locked one can still be restored.`,
        }),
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
    const dark = crewed.length > 0;
    // One that came on this shift is not lit yet, and will be by the next.
    if (labs.length && !crewed.some((r) => r.powered) && !(dark && k.power.made >= k.power.wanted)) {
      add({
        id: 'research_stalled', wait: true, weight: W.research, verb: 'open', panel: dark ? 'resources' : 'research', tab: dark ? 'power' : null, look: true,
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
      const what = relic.artifact.replace(/_/g, ' ');
      const band = BANDS.find((b) => LOOT[b.rewardTier]?.artifacts[relic.artifact]);
      const squadId = !state.world.pendingRaid && !state.pendingDecon && readySquads(state).find((id) => band && canLaunch(state, id, band.key).ok
        && lightsSpare(state, squadMembers(state, id)) && riskPreview(state, id, band.key).ratioRange[0] >= D.launchOdds);
      const out = squadId ? { band: band.key, squadId, cost: canLaunch(state, squadId, band.key).cost, label: 'Plan it' } : { wait: true, look: true, band: band?.key };
      add({
        id: 'relic', weight: W.launch + 1, verb: 'open', panel: 'airlock', text: 'Search the ruins for a lost part', ...out,
        why: fit(`${wants.name} needs ${relic.need} ${what}, and the ${band?.name || 'deep waste'} is where to find it.`, `${wants.name} needs ${relic.need} ${what}, and they are only outside.`),
      });
    }
    if (!ready.length) {
      // Only ground a squad has the suits for: a part nobody can fetch is no use traced.
      const suits = Math.max(0, ...state.military.squadIds.map((id) => suitBand(state, id)));
      const part = partsWanted(state).find((p) => p.band.suitTier <= suits && canTrace(state, p.artifact).ok);
      if (part) {
        const { name } = ARTIFACTS[part.artifact];
        add({
          id: 'trace', weight: W.trace, verb: 'do', panel: 'research', label: 'Trace it', artifact: part.artifact,
          text: fit(`Trace ${one(name)}`).slice(0, 39), said: `Traced. The next trip to the ${ground(part.band)} brings it back.`,
          why: `${getResearch(part.node).name} is waiting on one, and the labs can work out where one lies.`,
        });
      }
      return;
    }
    const alloy = k.alloyStarved && ready.find((n) => n.id === getRoom('foundry')?.unlock);
    const gate = !alloy && ready.includes(wants) && wants;
    const pick = alloy || gate || ready.slice().sort((a, b) => a.cost - b.cost)[0];
    add({
      id: 'research', weight: W.research, verb: 'research', panel: 'research', research: pick.id,
      text: `Research ${pick.name}`,
      why: alloy ? 'Weak floors need alloy to hold up, and this opens the Foundry that makes it.'
        : gate ? `Levels from ${tier.from} down stay shut until you know how to open them.`
          : state.research.points >= 1 ? `The lab has ${plural(Math.floor(state.research.points), 'point')} saved and nothing to work on.`
          : 'The lab has nothing to spend its points on until somebody picks a project.',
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
  if (!state.military.squadIds.length) {
    const raided = (state.rivals?.count || 0) > 0;
    if ((raided || guns || k.works('barracks') || k.works('training_yard')) && canFormSquad(state).ok) {
      if (volunteers(state, M.squadMin).length === M.squadMin) {
        open('squad', 'Form a squad', 'Four people who keep their posts and hold the door when somebody comes.', 'Form', 'military',
          { ...DO, said: 'A squad is formed.' });
      }
    }
  } else {
    const thin = squads.find((q) => squadMembers(state, q.id).length < M.squadMin);
    const has = thin && squadMembers(state, thin.id).length;
    const more = thin ? volunteers(state, M.squadMin - has).length : 0;
    if (more) {
      open('squad_fill', 'Fill the squad', `${thin.name} has ${plural(has, 'person', 'people')}, and it takes four to go outside.`, `Add ${more}`, 'military',
        { ...DO, squadId: thin.id, said: `${plural(more, 'person has', 'people have')} joined ${thin.name}.` });
    }
  }

  const members = squads.flatMap((q) => squadMembers(state, q.id));
  // What handing the rack out would change, asked of the thing that does it.
  const hand = equipGroup(state, members.map((c) => c.id)).map((a) => state.military.gear[a.gearId]);
  const lacks = (kind) => members.filter((c) => !c.gear?.[kind]).length;
  const tierOf = (g) => getItem(g?.item)?.tier ?? 0;
  const worn = (c, kind) => tierOf(state.military.gear[c.gear?.[kind]]);
  /**
   * Make what the rack is short of and hand it all out: `want` people need an
   * `item`, and anything on the rack from tier `least` up will do. False when
   * there is nothing to hand out and no way to make any.
   */
  const issue = (id, item, want, text, why, least = 0) => {
    const { kind, name, craft: price } = getItem(item);
    const rack = unassignedGear(state, kind).filter((g) => tierOf(g) >= least);
    const make = batch(k, item, want - rack.length);
    if (!want || !(make || rack.some((g) => hand.includes(g)))) return false;
    open(id, make ? text : 'Hand out what is on the rack', why, make ? `Make ${make}` : 'Hand out', 'military', {
      ...DO, item, make, cost: make ? times(price, make) : null,
      said: make ? `${make} × ${name}: made and handed out.` : 'The squad has the best of what was on the rack.',
    });
    return true;
  };
  if (members.length) {
    const unarmed = lacks('weapon');
    if (!issue('arm', 'pipe_gun', unarmed, 'Arm the squad', `${plural(unarmed, 'member has', 'members have')} nothing to fight with.`)
      && hand.some((g) => g.loot)) {
      open('issue_loot', 'Hand out what you found', 'There is better kit on the rack than what they have on them.', 'Hand out', 'military',
        { ...DO, said: 'The squad has the best of what was on the rack.' });
    }
    const unsuited = lacks('suit');
    if (k.works('airlock')) {
      issue('suits', 'suit_1', unsuited, 'Make suits for the squad', `${plural(unsuited, 'member', 'members')} cannot go outside without one.`);
    }
  }

  // The next rung of kit, for the squad that is home, once the first is on.
  if (members.length && !lacks('weapon')) {
    const below = (item) => members.filter((c) => worn(c, item.kind) < item.tier).length;
    const next = ['suit', 'weapon', 'armor'].filter((kind) => kind !== 'suit' || !lacks('suit'))
      .map((kind) => itemsOfKind(kind).reverse().find((i) => !SPECIAL.has(i.id) && batch(k, i.id, 1)))
      .find((item) => item && below(item));
    if (next) {
      issue('kit', next.id, below(next), { suit: 'Make better suits', weapon: 'Make better weapons', armor: 'Make better armour' }[next.kind],
        next.kind === 'suit' ? `The ${next.name} goes further out, and stays out longer.`
          : `What comes to the door is better armed every time, so make the ${next.name}.`, next.tier);
    }
  }

  // Armed and suited, one squad is enough for a small silo. A big one can have
  // people outside and people on the door in the same week.
  const count = state.military.squadIds.length;
  if (count && members.length && !lacks('weapon') && !lacks('suit') && state.citizenIds.length >= (D.squadsAt[count - 1] ?? Infinity)
    && squads.every((q) => squadMembers(state, q.id).length >= M.squadMin) && canFormSquad(state).ok
    && volunteers(state, M.squadMin).length === M.squadMin) {
    open('squad_more', count === 1 ? 'Form a second squad' : 'Form another squad', 'One can hold the door while the other is outside.', 'Form', 'military',
      { ...DO, said: 'A squad is formed.' });
  }

  const last = (id) => state.expeditions.history.find((e) => e.squadId === id)?.returnDay ?? -Infinity;
  const ready = readySquads(state).find((id) => {
    const party = squadMembers(state, id);
    if (state.clock.day - last(id) < D.launchEveryDays) return false;
    return canLaunch(state, id, 'near').ok
      && party.every((c) => c.health >= D.healthyEnough && (c.radiation || 0) < D.doseLimit)
      && riskPreview(state, id, 'near').ratioRange[0] >= D.launchLeast;
  });
  const wash = BAL.expedition.decon.filtersPerMember * 4 + D.filtersKept;
  // With an attack announced, a trip has to be home before it, or leave another squad at the door.
  const attack = attackOn(state);
  const guarded = squads.some((q) => q.id !== ready && !q.deployed && squadMembers(state, q.id).length >= M.squadMin);
  const homeBy = (b) => guarded || !attack || b.travelDays < attack.days;
  const due = ready != null && homeBy(BANDS[0]) && !state.world.pendingRaid && !state.pendingDecon && (state.resources.filters || 0) >= wash;
  if (due && !lightsSpare(state, squadMembers(state, ready))) {
    // Their posts are held while they are out, so somebody has to take them first.
    if (relief(state, squadMembers(state, ready)).length) {
      open('relief', 'Take the squad off the power crew', 'They can go outside once other people are looking after the Generator Hall.', 'Swap posts', 'population',
        { ...DO, squadId: ready, said: 'Other people have the Generator Hall. The squad can go.' });
    }
  } else if (due) {
    // As far out as they can go and be expected back.
    const reach = BANDS.filter((b) => b.key !== BAL.conquest.band && homeBy(b) && canLaunch(state, ready, b.key).ok
      && riskPreview(state, ready, b.key).ratioRange[0] >= D.launchOdds).reverse();
    // Where the traced part is, or else a part the labs want, or else the farthest.
    const { lead } = state.expeditions;
    const wants = new Set((lead ? [groundFor(lead)] : partsWanted(state).map((p) => p.band)).map((b) => b?.key));
    const band = (reach.find((b) => wants.has(b.key)) || reach[0])?.key || 'near';
    const trip = { band, squadId: ready, cost: canLaunch(state, ready, band).cost };
    if (band === 'near') {
      open('launch', 'Send a squad outside', 'The near ruins have scrap, parts and people, and the squad is ready.', 'Plan it', 'airlock', trip);
    } else {
      open('launch', `Send a squad to the ${BANDS.find((b) => b.key === band).name.replace(/^The /, '')}`, 'They have the suits for it, and what the labs are missing is out there.', 'Plan it', 'airlock', trip);
    }
  }

  const S = D.sortie;
  const trip = !state.world.pendingRaid && !state.pendingDecon && !((state.rivals?.attack?.day ?? Infinity) <= state.clock.day + 1) && canSend(state);
  if (trip?.ok && unlocked(state, 'airlock') && state.clock.day - (state.sorties?.sent?.[trip.squadId] ?? -Infinity) >= S.everyDays
    && squadMembers(state, trip.squadId).every((c) => c.health >= S.health && (c.radiation || 0) < D.doseLimit)) {
    // Robbing people who talk to you ends the talking, so that is never an order.
    const friend = (silo) => ['radio', 'trade', 'allied'].includes(silo.contact) && (silo.reputation || 0) >= 0;
    const prey = targets(state).filter((t) => (t.kind === 'aid' || !friend(state.world.silos[t.siloId]))
      // The Registry keeps the Record, and one of the roads out needs its trust.
      && (t.kind === 'aid' || t.siloId !== BAL.endings.registry)
      && (chances(state, t, trip.squadId)?.ratio ?? 0) >= S.odds).pop();
    if (prey) {
      const who = state.world.silos[prey.siloId].name;
      open('sortie', { convoy: 'Rob a supply convoy', outpost: 'Raid an outpost', ambush: 'Ambush a raiding party', aid: 'Help an ally' }[prey.kind],
        `${plural(prey.count, 'person', 'people')} from ${who}, and your squad should win.`, 'Plan it', 'airlock', { target: prey.id, squadId: trip.squadId });
    }
  }

  const home = members.filter((c) => c.status !== 'expedition');
  if (home.length && ready == null && k.works('training_yard') && !squads.some((q) => q.assignment === 'training')) {
    const mean = home.reduce((n, c) => n + (c.skills?.combat || 0), 0) / home.length;
    if (mean < M.trainedEnough) {
      open('train', 'Put the squad on training', `They average ${Math.round(mean)} combat, and the Training Yard is standing empty.`, 'Train', 'military',
        { ...DO, said: 'They train every day until you need them.' });
    }
  }

  const door = state.research.completed.includes('breaching_charges')
    && Object.values(state.world.silos || {}).find((s) => s.conquest?.stage === 'breach');
  if (door) {
    const kit = breachPierce(state);
    if (kit.heads && kit.mean < BAL.conquest.breachPierce) {
      const why = fit(`${door.name}'s door needs Breaching Carbines, and the squad has too few.`);
      const tool = getItem('breaching_carbine');
      const want = members.filter((c) => worn(c, 'weapon') < tool.tier).length;
      if (!issue('breach_kit', tool.id, want, 'Arm the squad to break a door', why, tool.tier)) {
        open('breach_kit', 'Arm the squad to break a door', why, null, 'military',
          { tab: 'armory', wait: true, look: true, blocked: shortOf(state, tool.craft) });
      }
    }
  }

  if (state.doctrine?.points > 0) {
    const node = DOCTRINE_NODES.filter((n) => canTakeDoctrine(state, n.id)).sort((a, b) => a.cost - b.cost)[0];
    if (node) {
      open('doctrine', fit(`Adopt ${node.name}`).slice(0, 39), `You have ${plural(state.doctrine.points, 'commendation')} to spend, and doctrine is permanent.`, 'Choose', 'military', { tab: 'doctrine', node: node.id });
    }
  }

  if ((state.world.radioTier || 0) > 0) {
    const silos = Object.values(state.world.silos || {}).filter((s) => s.status !== 'collapsed');
    const last = Math.max(...silos.map((s) => s.lastOffer?.day ?? -Infinity));
    // Somebody new: whoever is on the board, in reach and would answer, or else whoever is out there.
    const near = silos.filter((s) => s.known && s.contact === 'none' && inRange(state, s) && picksUp(state, s))
      .sort((a, b) => Math.abs(a.id - PLAYER) - Math.abs(b.id - PLAYER))[0];
    const quiet = state.clock.day - last >= D.talkEveryDays;
    const dish = quiet && !near && (state.resources.power || 0) >= BAL.diplomacy.sweepPower && sweepBand(state, (s) => picksUp(state, s));
    if (near && quiet) {
      open('talk', fit(`Call ${near.name}`).slice(0, 39), 'Nobody here has spoken to them, and they trade with whoever stays in touch.', 'Call', 'radio',
        { ...DO, siloId: near.id, said: `${near.name} has heard from you.` });
    } else if (dish?.length) {
      open('sweep', 'Look for another silo', 'There is somebody in range of the radio you have never heard from.', 'Search', 'radio',
        { ...DO, cost: { power: BAL.diplomacy.sweepPower }, said: `${state.world.silos[dish.filter((a) => a.siloId != null).pop().siloId].name} is on the board.` });
    }
    // Trades and pacts are asked for by the goals, and only when they would say yes.
    const goal = new Set(openGoals(state));
    const willing = (action, offer) => silos.filter((s) => s.contact !== 'none' && s.contact !== 'satellite' && !hasTreaty(s, 'war', PLAYER)
      && !refusal(state, s, action, offer) && evaluate(state, s, { action, ...offer }).accepted)
      .sort((a, b) => b.reputation - a.reputation)[0];
    const deal = goal.has('trades') && willing('trade', TRADE);
    if (deal) open('trade', fit(`Trade with ${deal.name}`).slice(0, 39), 'They are listening, and you have food and water to spare.', 'Open', 'radio', { siloId: deal.id, cost: TRADE.give, offer: TRADE });
    const friend = goal.has('bonds') && willing('nap', {});
    if (friend) open('pact', fit(`Sign a pact with ${friend.name}`).slice(0, 39), 'They trust you enough to promise not to raid you.', 'Sign', 'radio',
      { ...DO, siloId: friend.id, said: `${friend.name} has signed.` });

    const started = (state.world.satellites || []).length
      || silos.some((s) => (s.conquest?.scoutRuns || 0) > 0 || s.conquest?.stage);
    const squad = !started && readySquads(state).find((id) => canLaunch(state, id, BAL.conquest.band).ok);
    const target = squad != null && !started && silos.filter((s) => s.known && canLaunchRun(state, s.id).ok)
      .sort((a, b) => (a.power?.military ?? 40) - (b.power?.military ?? 40))[0];
    if (target) {
      open('conquest', fit(`Scout ${target.name}`).slice(0, 39), 'A silo can be taken, and it pays you every day you hold it.', 'Open', 'radio', { siloId: target.id, squadId: squad });
    }
  }

  if (!state.order.policies.length && state.clock.day > 3) {
    const any = Object.keys(POLICIES).some((id) => canTogglePolicy(state, id).ok);
    if (any) open('policy', 'Set a policy', 'You run none, and each one gives you something at a price.', 'Choose', 'policy');
  }
}

// --------------------------------------------------------------- judgement ---

/** What the reference player offers when a goal asks for a trade. */
export const TRADE = { give: { food: 60, water: 60 }, want: { chits: 45 } };
/** Made for one job, by the order that asks for it. */
const SPECIAL = new Set(['breaching_carbine']);

/** What an order needs to be carried out by its own button, with nothing more to choose. */
const DO = { verb: 'do' };

const times = (cost, n) => Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, v * n]));

/** Would this silo answer if somebody called it? */
const picksUp = (state, silo) => !refusal(state, silo, 'hail') && evaluate(state, silo, { action: 'hail' }).accepted;

/** How many of an item can be made now, up to `want`, with the parts set aside left alone. */
function batch(k, item, want) {
  if (want <= 0 || !canCraft(k.state, item).ok) return 0;
  return Math.max(0, Math.min(want, ...Object.entries(getItem(item).craft)
    .map(([r, n]) => Math.floor(((k.state.resources[r] || 0) - (r === 'parts' ? k.partsKept : 0)) / n))));
}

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
  unrest(k, add);
  threats(k, add);
  upkeep(k, add);
  science(k, add);
  outside(k, add);
  growth(k, add);

  settle(state, out);
  if (!out.some((d) => !d.blocked && !d.wait)) {
    out.push({ id: 'steady', wait: true, weight: 1, baseWeight: 1, verb: 'open', panel: 'log', ...(saving(state, out) || {
      text: 'The silo is steady', why: 'Nothing is running out, and salvage is coming in for the next job.',
    }) });
  }
  return out.sort((a, b) => b.weight - a.weight);
}

/** Nothing to do but wait for the stores: what they are filling for, and how full. */
function saving(state, out) {
  const goal = out.filter((d) => d.blocked && daysToAfford(state, d.cost) <= D.savingDays).sort((a, b) => b.weight - a.weight)[0];
  if (!goal) return null;
  // The one furthest off is the one being waited for.
  const [key, need] = Object.entries(goal.cost).sort((a, b) => (state.resources[a[0]] ?? 0) / a[1] - (state.resources[b[0]] ?? 0) / b[1])[0];
  const text = `Saving to ${goal.text[0].toLowerCase()}${goal.text.slice(1)}`;
  return {
    text: goal.id === 'excavate' ? 'Saving for the next level' : text.length < 40 ? text : 'Saving for the next job',
    why: goal.why, panel: goal.panel, floor: goal.floor ?? null, saving: { key: `${key[0].toUpperCase()}${key.slice(1)}`, have: Math.floor(state.resources[key] ?? 0), need },
  };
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
  // Nothing without a button sits on top of something that has one.
  const least = Math.min(...out.filter((d) => !d.wait).map((d) => d.weight));
  for (const d of out) if (d.wait && d.weight >= least) d.weight = least - 1;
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
  wake: 'Wake them',
  do: 'Do it',
  open: 'Show me',
};

/**
 * What the button on an order does: `{verb, label, roomId?, floor?, slot?,
 * room?, panel?, research?}`. `refit` opens the sheet for that room or bay, with
 * `room` picked out if the order is about one kind. `do` is carried out on the
 * spot. Null only for no order at all. An order the stores cannot cover, or that
 * asks for nothing, opens the panel that explains it.
 */
export function directiveVerb(state, d) {
  if (!d) return null;
  const verb = d.blocked || d.wait || !LABELS[d.verb] ? 'open' : d.verb;
  const out = { verb, label: (!d.blocked && !d.wait && d.label) || LABELS[verb], panel: d.panel || 'build' };
  if (d.roomId != null) out.roomId = d.roomId;
  if (d.floor != null) out.floor = d.floor;
  if (d.slot != null) out.slot = d.slot;
  if (d.room && d.verb === 'refit') out.room = d.room;
  if (d.research) out.research = d.research;
  return out;
}

/** What a `do` order does, as actions. The button and the simulated player both come here. */
export function carryOut(state, d) {
  const M = state.military;
  const squad = M.squads[d.squadId];
  const home = M.squadIds.filter((id) => !M.squads[id].deployed);
  const join = (n) => enlist(squad.id, volunteers(state, n));
  switch (d.id) {
    case 'squad': case 'squad_more': return raiseWatch(state);
    case 'raid': return squad ? join(squadCap(state) - squadMembers(state, squad.id).length) : raiseWatch(state);
    case 'squad_fill': return join(BAL.military.squadMin - squadMembers(state, squad.id).length);
    case 'arm': case 'suits': case 'kit': case 'breach_kit': case 'issue_loot': {
      const made = Array.from({ length: d.make || 0 }, () => craft(state, d.item)).flat();
      // Handed out from the rack as it will be once they are on it.
      const gear = { ...M.gear };
      for (let i = 0; i < (d.make || 0); i++) {
        const id = String(M.nextGearId + i);
        gear[id] = { id, item: d.item, durability: BAL.gear.durabilityMax, integrity: BAL.gear.suit.integrityMax, assignedTo: null };
      }
      const people = home.flatMap((id) => squadMembers(state, id)).map((c) => c.id);
      return [...made, ...handOut({ ...state, military: { ...M, gear } }, people)];
    }
    case 'relief': return relief(state, squadMembers(state, d.squadId));
    case 'train': return [{ type: 'SQUAD_PATCH', id: home[0], patch: { assignment: 'training' } }];
    case 'satellite_order': return [{ type: 'SQUAD_PATCH', id: d.squadId, patch: { assignment: 'garrison' } }];
    case 'decon': return [{ type: 'DECON', members: state.pendingDecon.members }];
    case 'trace': return trace(state, d.artifact);
    case 'unrest': return feast(state);
    case 'hideouts': return lock(state, d.rooms || []);
    case 'talk': return perform(state, d.siloId, 'hail');
    case 'pact': return perform(state, d.siloId, 'nap');
    case 'sweep': return sweepBand(state, (s) => picksUp(state, s));
    default: return [];
  }
}

export default { directives, topDirective, directiveVerb, carryOut };
