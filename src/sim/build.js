/**
 * build.js — excavation, refits, joining, upgrades, repair, demolition.
 *
 * Every operation is split into a `canX()` that returns a reason string when
 * it can't, and a `doX()` that returns actions. The UI shows the reason
 * verbatim, which is why the reasons are written as sentences a person would
 * say rather than error codes (spec §15: failure states explain and offer the
 * fix).
 *
 * Layout is the interesting part. Two rooms of the same kind and rank, side by
 * side, join into a wider one that makes more per bay and draws less, and some
 * different kinds help each other (sim/layout.js).
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { getResearch } from '../data/research.js';
import { maxWidthOn } from '../data/sections.js';
import { roomUnlocked, tierUnlocked, tierForFloor, effects } from './research.js';
import { fullName, workFactor } from './population.js';
import { inService, reaches, staffSlots, underWork } from './economy.js';
import { employableCitizens } from './jobs.js';
import { besides, counts, pairRule } from './layout.js';
import { occupantsOf } from './occupied.js';

// ------------------------------------------------------------ excavation ---

/** Cost of digging the next floor. Scales with how much you've already dug. */
export function excavationCost(state) {
  const next = nextFloorToExcavate(state);
  if (next == null) return { scrap: 0, labor: 0 };
  const tier = tierForFloor(next);
  const tierIdx = BAL.silo.tiers.findIndex((t) => t.key === tier.key);
  // Depth from the top, not depth into the current tier.
  //
  // It used to compound within a tier and reset at every boundary, with a
  // multiplier per tier meant to make up the difference. It did not: floor 14
  // cost 123 scrap and floor 15 cost 88, floor 58 cost 1405 and floor 59 cost
  // 426. Digging got *cheaper* four times on the way down, each time the silo
  // reached somewhere it had needed a research node to reach — so the deeper
  // the silo went the less each floor was worth thinking about, which is the
  // opposite of a decision.
  //
  // Compounding on absolute depth cannot do that: every floor costs more than
  // the one above it, and a tier boundary is a step on top rather than a
  // reset. The growth rate is correspondingly gentler, because it now applies
  // over a hundred and forty-four floors instead of restarting five times.
  const X = BAL.silo.excavation;
  const growth =
    Math.pow(BAL.silo.excavation.growth, next - 1) *
    Math.pow(BAL.silo.excavation.tierMultiplier, tierIdx);
  const cost = {
    scrap: Math.round((X.baseScrap + X.scrapByDepth * Math.pow(next - 1, X.scrapDepthPower)) * Math.pow(X.scrapTierStep, tierIdx)),
    labor: Math.round(BAL.silo.excavation.baseLabor * growth),
  };
  if (next >= X.partsFromFloor) cost.parts = Math.round(cost.scrap * X.partsShare);
  if (next && next >= BAL.silo.excavation.shoringRequiredBelowFloor) {
    const e = effects(state);
    const discount = 1 + (e.shoringCost || 0);
    // Shoring scales with the tier, not flat. A fixed six alloy a floor is a
    // rounding error by the time a silo is deep enough to be charged it, which
    // left nothing but scrap gating the descent — and scrap cannot gate it
    // without the store becoming the late game. This is what makes the bottom
    // of the silo compete with the surface for the same alloy.
    const step = Math.pow(BAL.silo.excavation.tierMultiplier, tierIdx);
    cost.alloy = Math.max(1, Math.round(BAL.silo.excavation.shoringAlloyPerFloor * step * discount));
  }
  return cost;
}

export function nextFloorToExcavate(state) {
  const limit = Math.min(state.silo.floors.length, BAL.silo.reachableFloors);
  for (let i = 0; i < limit; i++) {
    if (!state.silo.floors[i].excavated) return i + 1;
  }
  return null;
}

/** How many people have to live here before level `n` opens. */
export function peopleNeeded(n) {
  const C = BAL.silo.crowd;
  const need = C.base + C.each * Math.min(n, C.deepFrom) + C.deepEach * Math.max(0, n - C.deepFrom);
  return Math.max(0, Math.round(need / C.roundTo) * C.roundTo);
}

export function canExcavate(state) {
  if (state.silo.excavating) return { ok: false, reason: 'A dig is already under way.' };
  const n = nextFloorToExcavate(state);
  if (n == null) {
    // Two different silences. One is a silo that has opened everything it can
    // reach; the other is one that has run out of stair, with levels still
    // drawn underneath it. Saying "every floor is already open" while a
    // hundred and thirty dark doors are on screen is the game lying.
    const opened = state.silo.floors.filter((f) => f.excavated).length;
    if (opened >= BAL.silo.reachableFloors && BAL.silo.reachableFloors < BAL.silo.totalFloors) {
      return {
        ok: false,
        reason:
          `The stair ends at level ${BAL.silo.reachableFloors}. Whatever is below it was ` +
          'sealed from the other side, and nothing the silo currently has will open it.',
      };
    }
    return { ok: false, reason: 'Every level is already open.' };
  }

  const tier = tierForFloor(n);
  if (!tierUnlocked(state, tier.key)) {
    const gate = BAL.silo.tiers.find((t) => t.key === tier.key)?.gate;
    return {
      ok: false,
      // Named, not just described: callers that want to *act* on this — the
      // standing order, for one — need the node id, not prose about it.
      needsResearch: gate || null,
      reason: `Level ${n} is in the ${tier.name}. Research ${gate ? gate.replace(/_/g, ' ') : 'the next excavation tier'} first.`,
    };
  }

  const need = peopleNeeded(n);
  const here = state.citizenIds.length;
  if (here < need) {
    return { ok: false, needsPeople: need, reason: `Level ${n} opens once ${need} people live here. You have ${here}.` };
  }

  const cost = excavationCost(state);
  const short = shortfall(state, cost);
  if (short) return { ok: false, reason: `Not enough ${short}. Digging level ${n} needs ${describeCost(cost)}.` };

  return { ok: true, floor: n, cost };
}

export function startExcavation(state) {
  const check = canExcavate(state);
  if (!check.ok) return [];
  const cycles = Math.max(
    2,
    Math.min(
      BAL.silo.excavation.maxDigCycles,
      Math.round(check.cost.labor / BAL.silo.excavation.ticksPerLaborHour / 10)
    )
  );
  const deltas = {};
  for (const [k, v] of Object.entries(check.cost)) {
    if (k === 'labor') continue;
    deltas[k] = -v;
  }
  return [
    { type: 'RESOURCE_DELTA', deltas },
    {
      type: 'EXCAVATION_START',
      floor: check.floor,
      untilCycle: state.clock.cycle + cycles,
    },
    {
      type: 'LOG',
      entry: { kind: 'alert', text: `Excavation of level ${check.floor} has begun. Expected: ${cycles} shifts.` },
    },
  ];
}

// ----------------------------------------------------------------- refit ---
//
// The silo is inherited, so city building is ripping rooms out and choosing
// what goes there instead. A site is one room, or a run of empty bays. The new
// room can take fewer bays than the old one had, and the rest stay as they
// were. Every question about a site is answered by `refitPlan`, and `refit`
// does exactly what that plan says, so the sheet promises what is delivered.

/** Rooms a silo cannot be left without, and what it loses. */
const LIFE_SUPPORT = {
  water_reclaimer: { of: ['water_reclaimer'], what: 'water' },
  air_filtration: { of: ['air_filtration'], what: 'air' },
  generator_hall: { of: ['generator_hall', 'reactor'], what: 'power' },
  reactor: { of: ['generator_hall', 'reactor'], what: 'power' },
  hydroponics: { of: ['hydroponics', 'protein_vats'], what: 'food' },
  protein_vats: { of: ['hydroponics', 'protein_vats'], what: 'food' },
};

/** Why this room cannot go, or null. A dark or half-built room is not a spare. */
function lastOfItsKind(state, room) {
  const life = LIFE_SUPPORT[room.type];
  if (!life || !inService(room)) return null;
  const spare = Object.values(state.silo.rooms).some(
    (r) => r.id !== room.id && life.of.includes(r.type) && inService(r) && !underWork(state, r)
  );
  if (spare) return null;
  return `This is the only ${getRoom(room.type).name}. Without it the silo has no ${life.what}.`;
}

/** The bays a refit would work on: a room, or the empty run around a slot. */
export function siteAt(state, target) {
  if (target?.roomId != null) {
    const room = state.silo.rooms[target.roomId];
    return room ? { room, floor: room.floor, slot: room.slot, width: room.width, tapped: null } : null;
  }
  const floor = state.silo.floors[(target?.floor || 0) - 1];
  if (!floor?.excavated || target.slot == null) return null;
  const id = floor.slots[target.slot];
  if (id != null) return siteAt(state, { roomId: id });
  let from = target.slot;
  let to = target.slot;
  while (from > 0 && floor.slots[from - 1] == null) from--;
  while (to < BAL.silo.slotsPerFloor - 1 && floor.slots[to + 1] == null) to++;
  return { room: null, floor: floor.n, slot: from, width: to - from + 1, tapped: target.slot };
}

/** Why nothing can be done with this site right now, or null. */
export function siteBlocked(state, site) {
  if (!site) return 'There is nothing here to work on.';
  if (occupantsOf(state, site.floor)) return `Level ${site.floor} is not ours yet. Clear it first.`;
  const room = site.room;
  if (!room) return null;
  if (underWork(state, room)) return 'It is still being fitted out.';
  if (room.upgradingUntilCycle > state.clock.cycle) return 'Wait for the upgrade to finish.';
  return lastOfItsKind(state, room);
}

/** Can the silo fit one of these out at all? Finding a working one teaches it. */
export function roomKnown(state, def) {
  return roomUnlocked(state, def) ||
    Object.values(state.silo.rooms).some((r) => r.type === def.id && inService(r));
}

/** Does a second bay of this room do anything? */
export function wideHelps(def) {
  const p = def.provides || {};
  return Object.keys(def.produces || {}).length > 0 ||
    !!(p.airCapacity || p.housing || p.depot || p.maintenance || p.research || p.training ||
      p.healing || p.moraleBonusPerCycle || p.militaryHousing);
}

/** Does a higher rank do anything? A school, a suit bench and a radio only have to be there. */
export function rankHelps(def) {
  const p = def.provides || {};
  return !(p.school || p.suitCraft || p.radio);
}

/** Widest this room could be on this site. */
export function widestOn(site, def) {
  if (!def.canMerge) return 1;
  return Math.min(site.width, maxWidthOn(site.floor, def));
}

/** Which bays of the site it takes: beside its own kind first, then a good partner. */
function seatOn(state, site, def, width) {
  let best = site.slot;
  let bestScore = -Infinity;
  const last = site.slot + site.width - width;
  for (let slot = site.slot; slot <= last; slot++) {
    // Empty bays: wherever the finger was. A room: one end of it, never the middle.
    if (site.room ? slot !== site.slot && slot !== last : site.tapped < slot || site.tapped >= slot + width) continue;
    const beside = Object.values(besides(state, site.floor, slot, width));
    let score = -Math.abs(slot - (site.tapped ?? site.slot)) * 0.01;
    for (const other of beside) {
      if (!other) continue;
      if (joinable(state, { type: def.id, level: 1, width, floor: site.floor }, other)) score += 1;
      if (counts(state, other)) {
        score += pairRule(def.id, other.type)?.amount || 0;
        score += pairRule(other.type, def.id)?.amount || 0;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = slot;
    }
  }
  return best;
}

/** Shifts to fit a room out. */
export function refitShifts(def, width) {
  const C = BAL.city;
  const perBay = Object.values(def.buildCost).reduce((a, b) => a + b, 0);
  const one = Math.max(C.minShifts, Math.min(C.maxShifts, Math.round(perBay / C.pricePerShift)));
  return one + (width - 1);
}

/** Who would work it: anyone the old room lets go and anyone without a post, best first. */
function crewFor(state, def, posts, released = []) {
  if (!def.staff || posts < 1) return [];
  const skill = def.staff.skill;
  const mine = new Set(released);
  return employableCitizens(state)
    .filter((c) => !c.job || mine.has(c.id))
    .map((c) => ({ c, score: workFactor(c, skill) }))
    .sort((a, b) => b.score - a.score || a.c.id - b.c.id)
    .slice(0, posts)
    .map((x) => x.c.id);
}

/**
 * Everything about putting `typeId` on this site: { ok, reason, floor, slot,
 * width, widest, cost, salvage, net, shifts, posts, crew, keep }. `net` is the
 * bill after salvage, and a negative line is change handed back. `keep` is what
 * is left of the old room, or null.
 */
export function refitPlan(state, target, typeId, opts = {}) {
  const site = siteAt(state, target);
  const def = getRoom(typeId);
  if (!site || !def) return { ok: false, reason: 'There is nothing here to work on.' };

  const widest = widestOn(site, def);
  const width = Math.max(1, Math.min(widest, opts.width ?? (wideHelps(def) ? widest : 1)));
  const slot = seatOn(state, site, def, width);
  const cost = buildCostFor(def, width);
  const old = site.room;
  let keep = null;
  if (old && old.width > width) {
    const stay = staffSlots(getRoom(old.type), { ...old, width: old.width - width });
    keep = { slot: slot === old.slot ? slot + width : old.slot, width: old.width - width, staff: old.staff.slice(0, stay) };
  }
  const salvage = old ? refundFor(getRoom(old.type), old.width - (keep?.width || 0), old.condition) : {};
  const net = { ...cost };
  for (const [k, v] of Object.entries(salvage)) net[k] = (net[k] || 0) - v;
  for (const k of Object.keys(net)) if (!net[k]) delete net[k];
  const posts = staffSlots(def, { type: typeId, width, level: 1 });
  const plan = {
    ok: false,
    reason: null,
    room: old,
    def,
    floor: site.floor,
    slot,
    width,
    widest,
    cost,
    salvage,
    net,
    shifts: refitShifts(def, width),
    posts,
    crew: opts.crew ?? crewFor(state, def, posts, (old?.staff || []).filter((id) => !keep?.staff.includes(id))),
    keep,
  };

  const blocked = siteBlocked(state, site);
  if (blocked) plan.reason = blocked;
  else if (old?.type === typeId) plan.reason = `It is already a ${def.name}.`;
  else if (!roomKnown(state, def)) plan.reason = `Research ${nodeName(def.unlock)} first.`;
  else if (def.tierGate && !tierUnlocked(state, def.tierGate)) plan.reason = `Open the ${tierName(def.tierGate)} first.`;
  else if (!floorAcceptsRoom(state, site.floor, def)) plan.reason = `Only fits in the ${tierName(def.tierGate)} or below.`;
  else {
    const short = shortfall(state, net);
    if (short) plan.reason = `Not enough ${short}. It needs ${net[short]}.`;
    // A locked room and a dear one are different answers on the sheet.
    plan.dear = !!short;
  }
  plan.ok = !plan.reason;
  return plan;
}

/** Rip out what is there and start fitting out the new room. */
export function refit(state, target, typeId, opts = {}) {
  const plan = refitPlan(state, target, typeId, opts);
  if (!plan.ok) return [];
  const deltas = {};
  for (const [k, v] of Object.entries(plan.net)) deltas[k] = -v;
  const was = plan.room ? getRoom(plan.room.type).name : null;
  return [
    { type: 'RESOURCE_DELTA', deltas },
    {
      type: 'ROOM_REFIT',
      oldId: plan.room?.id ?? null,
      keep: plan.keep,
      crew: plan.crew,
      room: {
        type: typeId,
        floor: plan.floor,
        slot: plan.slot,
        width: plan.width,
        level: 1,
        condition: BAL.silo.condition.start,
        staff: [],
        powered: false,
        found: false,
        breached: false,
        buildingUntilCycle: state.clock.cycle + plan.shifts,
        upgradingUntilCycle: 0,
      },
    },
    {
      type: 'LOG',
      entry: {
        kind: 'alert',
        text: was
          ? `${plan.keep ? 'Part of the' : 'The'} ${was} on level ${plan.floor} is being ripped out for a ${plan.def.name}.`
          : `A ${plan.def.name} is being fitted out on level ${plan.floor}.`,
        data: { floor: plan.floor },
      },
    },
  ];
}

// --------------------------------------------------------- joining rooms ---

/** Would these two become one wider room? Same kind, same rank, both working. */
function joinable(state, a, b) {
  const def = getRoom(a.type);
  if (!def?.canMerge || !b || b.type !== a.type || b.level !== a.level) return false;
  if (!counts(state, b) || b.upgradingUntilCycle > state.clock.cycle) return false;
  return a.width + b.width <= maxWidthOn(a.floor, def);
}

/**
 * Join a room to its own kind on either side. Asked whenever a room is
 * finished, restored or ranked up, which are the only times the answer changes.
 */
export function joinNeighbours(state, roomId) {
  const room = state.silo.rooms[roomId];
  if (!room || !counts(state, room) || room.upgradingUntilCycle > state.clock.cycle) return [];
  const { left, right } = besides(state, room.floor, room.slot, room.width);
  const actions = [];
  let width = room.width;
  for (const other of [left, right]) {
    if (!joinable(state, { ...room, width }, other)) continue;
    width += other.width;
    actions.push({ type: 'ROOM_JOIN', id: room.id, other: other.id });
  }
  if (actions.length) {
    actions.push({
      type: 'LOG',
      entry: {
        kind: 'alert',
        text: `The ${getRoom(room.type).name} on level ${room.floor} is now ${width} bays wide.`,
        data: { floor: room.floor, roomId: room.id },
      },
    });
  }
  return actions;
}

// ------------------------------------------------------ one empty bay ------

/** Deep-tier rooms belong deep: a floor above their tier will not take them. */
export function floorAcceptsRoom(state, floorN, def) {
  if (!def?.tierGate) return true;
  if (!tierUnlocked(state, def.tierGate)) return false;
  return tierIndex(tierForFloor(floorN).key) >= tierIndex(def.tierGate);
}

function tierIndex(key) {
  return BAL.silo.tiers.findIndex((t) => t.key === key);
}

function tierName(key) {
  return BAL.silo.tiers.find((t) => t.key === key)?.name || key;
}

function nodeName(id) {
  return getResearch(id)?.name || String(id || 'it').replace(/_/g, ' ');
}

/** Every empty bay that would take this room. */
export function allPlacements(state, typeId) {
  const def = getRoom(typeId);
  if (!def) return [];
  const out = [];
  for (const floor of state.silo.floors) {
    if (!floor.excavated || floor.occupied || !floorAcceptsRoom(state, floor.n, def)) continue;
    floor.slots.forEach((id, slot) => { if (id == null) out.push({ floor: floor.n, slot }); });
  }
  return out;
}

/** One bay of a room in an empty bay. */
export function canBuild(state, floorN, slot, typeId) {
  const floor = state.silo.floors[floorN - 1];
  if (!floor?.excavated) return { ok: false, reason: `Level ${floorN} is not open.` };
  if (floor.slots[slot] != null) return { ok: false, reason: 'That bay is taken.' };
  return refitPlan(state, { floor: floorN, slot }, typeId, { width: 1, crew: [] });
}

export function build(state, floorN, slot, typeId) {
  if (!canBuild(state, floorN, slot, typeId).ok) return [];
  return refit(state, { floor: floorN, slot }, typeId, { width: 1, crew: [] });
}

// --------------------------------------------------------------- upgrade ---

export function upgradeCost(room) {
  const step = room.level - 1;
  return {
    scrap: Math.round(BAL.silo.upgrade.scrapBase * Math.pow(BAL.silo.upgrade.scrapGrowth, step) * room.width),
    parts: Math.round(BAL.silo.upgrade.partsBase * Math.pow(BAL.silo.upgrade.partsGrowth, step) * room.width),
  };
}

export function canUpgrade(state, roomId) {
  const room = state.silo.rooms[roomId];
  if (!room) return { ok: false, reason: 'No such room.' };
  // Restoring comes first. Upgrading a seized room sells the player a level on
  // something that has never run and cannot be crewed — the same trap as the
  // Assign button the room panel used to offer beside it.
  if (room.found) {
    return { ok: false, reason: 'It has never been commissioned. Restore it before adding to it.' };
  }
  if (room.level >= BAL.silo.upgrade.maxLevel) {
    return { ok: false, reason: 'Already at maximum level.' };
  }
  if (!rankHelps(getRoom(room.type))) return { ok: false, reason: 'A higher rank would add nothing here.' };
  if (room.upgradingUntilCycle > state.clock.cycle) {
    return { ok: false, reason: 'Already being upgraded.' };
  }
  if (underWork(state, room)) return { ok: false, reason: 'It is still being fitted out.' };
  const cost = upgradeCost(room);
  const short = shortfall(state, cost);
  if (short) return { ok: false, reason: `Not enough ${short}. This rank costs ${describeCost(cost)}.`, cost };
  return { ok: true, cost };
}

export function upgrade(state, roomId) {
  const check = canUpgrade(state, roomId);
  if (!check.ok) return [];
  const room = state.silo.rooms[roomId];
  const def = getRoom(room.type);
  const deltas = {};
  for (const [k, v] of Object.entries(check.cost)) deltas[k] = -v;
  return [
    { type: 'RESOURCE_DELTA', deltas },
    {
      type: 'ROOM_PATCH',
      id: roomId,
      patch: { upgradingUntilCycle: state.clock.cycle + BAL.silo.upgrade.downtimeCycles },
    },
    {
      type: 'LOG',
      entry: {
        kind: 'alert',
        text: `The ${def.name} on level ${room.floor} is being raised to rank ${room.level + 1}. It keeps running while they work.`,
      },
    },
  ];
}

// --------------------------------------------------------------- repair ---

/**
 * What a room of a given width actually cost to put up.
 *
 * `buildCost` per slot, because that is literally what the player paid. `build()`
 * always emits `ROOM_BUILD` with `width: 1` and charges the full `buildCost`;
 * widening happens by building the same room again next door, which charges it
 * again. Measured on a live state, a three-wide Reactor costs 2,700 scrap, 660
 * alloy and 270 parts against a `buildCost` of 900/220/90.
 *
 * This function previously returned `buildCost x (width - def.width + 1)`, on
 * the belief that a room arrives at its natural width for one payment and only
 * merges cost extra. `def.width` is never read at build time, so that was
 * wrong, and wrong in a way that mattered: it made this understate a wide
 * room's price by up to 3x, and `repairCost` below is a fraction of it.
 *
 * The bug it was introduced to fix did not exist. The old `repairCost` charged
 * `buildCost x width x share`, which against the real price of `buildCost x
 * width` is exactly `share`: a full restore costs `fractionOfBuildCost` of a
 * rebuild, which is what that constant is for. Reading the denominator as 900 instead of
 * 2,700 made that look like 149%, and the "fix" cut wide-room repairs to a
 * third of what they should be — `merge.maxWidth` is 3, so `width / steps`
 * cannot exceed 3. Caught by a reviewer mutating the helper and
 * finding that test/levels.mjs could not tell: it compared `repairCost`, which
 * is defined in terms of this function, against this function.
 */
export function buildCostFor(def, width) {
  const base = def?.buildCost || { scrap: 50 };
  const slots = Math.max(1, width || def?.width || 1);
  const out = {};
  for (const [k, v] of Object.entries(base)) out[k] = v * slots;
  return out;
}

/**
 * Restore a room's condition directly, for scrap and parts.
 *
 * The Maintenance Bay handles ordinary wear across the silo, but it cannot pull
 * a sabotaged generator back from 28 before the lights go out — and without
 * this the player would watch a critical room die with no lever to touch.
 * Repair is that lever: expensive, immediate, and always available.
 *
 * Cost of restoring `points` of condition, priced off the room's build cost.
 */
export function repairCost(room, points) {
  const def = getRoom(room.type);
  const share = (points / BAL.silo.condition.start) * BAL.silo.repair.fractionOfBuildCost;
  const out = {};
  // A share of the room's real price, which is per slot — see `buildCostFor`.
  // A full restore is `fractionOfBuildCost` of a rebuild; a partial one is that
  // scaled by the damage.
  //
  // Demolish-and-rebuild is never cheaper, at any condition: what stripping
  // gives back is a smaller share than this one (`stripShare`).
  for (const [k, v] of Object.entries(buildCostFor(def, room.width))) {
    // Patching a running room takes scrap only, and so does lighting one the
    // silo cannot live without. Parts come from a Workshop, a Workshop needs
    // power, and a silo with none of the three has to be able to start again.
    if (k !== 'scrap' && (!room.found || BAL.silo.repair.scrapOnly.includes(room.type))) continue;
    // The epsilon is not decoration: `(100/100) * fraction` lands on
    // 0.55000000000000004 for the old constant, so a full restore ceilinged one
    // unit over on every resource whose share is an exact integer.
    const amount = Math.ceil(v * share - 1e-9);
    if (amount > 0) out[k] = amount;
  }
  return out;
}

/**
 * How much of a room the silo can currently afford to fix. Partial repair
 * matters: a sabotaged generator at 28 condition has to be improvable with
 * whatever is in the store, not only with the full amount.
 */
export function affordableRepairPoints(state, room) {
  const missing = BAL.silo.condition.start - room.condition;
  if (missing <= 0) return 0;
  // Binary search would be overkill; the cost is linear in points.
  const full = repairCost(room, missing);
  let ratio = 1;
  for (const [k, v] of Object.entries(full)) {
    if (v <= 0) continue;
    // Whole units: prices are, and 9.3 scrap does not buy a patch priced at 10.
    ratio = Math.min(ratio, Math.floor(state.resources[k] || 0) / v);
  }
  // Wear is fractional. Rounding down is only for a store that cannot cover the
  // lot; rounding a full repair down stops every room at 99.
  return ratio >= 1 ? missing : Math.floor(missing * Math.max(0, ratio));
}

/** Nothing on a level can be touched while somebody else lives there. See sim/occupied.js. */
export function floorHeld(state, floorN) {
  return state.silo.floors[floorN - 1]?.occupied
    ? { ok: false, held: true, reason: `Level ${floorN} belongs to somebody else. Clear it first.` }
    : null;
}

export function canRepair(state, roomId) {
  const room = state.silo.rooms[roomId];
  if (!room) return { ok: false, reason: 'No such room.' };
  const held = floorHeld(state, room.floor);
  if (held) return held;
  const missing = BAL.silo.condition.start - room.condition;
  // A dark room is repairable down to the last fraction: that is what puts it
  // back into service.
  if (missing < 1 && !room.found) return { ok: false, reason: 'Nothing to repair.' };
  const points = affordableRepairPoints(state, room);
  const fullCost = repairCost(room, missing);
  if (points < 1 && points < missing) {
    const short = shortfall(state, fullCost);
    return {
      ok: false,
      reason: `Not enough ${short}. A full repair costs ${describeCost(fullCost)}.`,
      cost: fullCost,
      missing,
    };
  }
  return {
    ok: true,
    cost: repairCost(room, points),
    fullCost,
    points,
    missing,
    partial: points < missing,
  };
}

export function repair(state, roomId, requestedPoints) {
  const check = canRepair(state, roomId);
  if (!check.ok) return [];
  const room = state.silo.rooms[roomId];
  const def = getRoom(room.type);
  const whole = check.points >= check.missing && (requestedPoints ?? Infinity) >= check.missing;
  const points = whole ? check.missing : Math.max(1, Math.min(requestedPoints ?? check.points, check.points));
  const cost = repairCost(room, points);
  const deltas = {};
  for (const [k, v] of Object.entries(cost)) deltas[k] = -v;
  const next = whole ? BAL.silo.condition.start : Math.min(BAL.silo.condition.start, room.condition + points);
  const fixed = { condition: next, breached: false, ...(whole && room.found ? { found: false, locked: false, powered: reaches(state, room) } : {}) };
  // A dark room coming on may join its own kind next door.
  const joins = whole && room.found
    ? joinNeighbours({ ...state, silo: { ...state.silo, rooms: { ...state.silo.rooms, [roomId]: { ...room, ...fixed } } } }, roomId)
    : [];
  return [
    { type: 'RESOURCE_DELTA', deltas },
    {
      type: 'ROOM_PATCH',
      id: roomId,
      // Brought all the way back, a found room stops being a discovery and
      // becomes an ordinary room of the silo — so the next time it falls, it
      // is an emergency like any other.
      patch: fixed,
    },
    {
      type: 'LOG',
      entry: {
        kind: 'alert',
        text:
          whole
            ? room.found
              ? `The ${def?.name || room.type} on level ${room.floor} is running again.`
              : `${def?.name || room.type} on level ${room.floor} has been repaired back to full condition.`
            : `${def?.name || room.type} on level ${room.floor} patched up to ${Math.round(next)}. It needs more than you could spare.`,
      },
    },
    ...joins,
  ];
}

/**
 * Switch a dark room on: the whole bill at once, and anyone without a post
 * sent to work it. Half a restore is money spent on a room that is still dark.
 */
export function canRestore(state, roomId) {
  const room = state.silo.rooms[roomId];
  if (!room?.found) return { ok: false, reason: 'It is already running.' };
  const cost = repairCost(room, BAL.silo.condition.start - room.condition);
  const def = getRoom(room.type);
  const crew = crewFor(state, def, staffSlots(def, room));
  if (occupantsOf(state, room.floor)) {
    return { ok: false, cost, crew, reason: `Level ${room.floor} is not ours yet. Clear it first.` };
  }
  const short = shortfall(state, cost);
  if (short) return { ok: false, cost, crew, short, reason: `Not enough ${short}. It needs ${cost[short]}.` };
  return { ok: true, cost, crew };
}

export function restore(state, roomId) {
  const check = canRestore(state, roomId);
  if (!check.ok) return [];
  return [
    ...repair(state, roomId),
    ...check.crew.map((citizenId) => ({ type: 'CITIZEN_ASSIGN', citizenId, roomId })),
  ];
}

// ------------------------------------------------------------- demolish ---

export function canDemolish(state, roomId) {
  const room = state.silo.rooms[roomId];
  if (!room) return { ok: false, reason: 'No such room.' };
  const held = floorHeld(state, room.floor);
  if (held) return held;
  const last = lastOfItsKind(state, room);
  if (last) return { ok: false, reason: last };
  return { ok: true, refund: refundFor(getRoom(room.type), room.width, room.condition) };
}

/**
 * Salvage: a share of the scrap in a room, scaled by what is left standing.
 * Salvage used to ignore condition, which made demolition a way to *earn*: a
 * level the dig turned up at twelve per cent had cost the player nothing at all
 * and paid out as if it were new.
 */
function refundFor(def, width, condition) {
  const left = Math.max(0, Math.min(1, (condition ?? BAL.silo.condition.start) / BAL.silo.condition.start));
  const scrap = Math.floor(buildCostFor(def, width).scrap * BAL.silo.repair.stripShare * left);
  return scrap ? { scrap } : {};
}

export function demolish(state, roomId) {
  const check = canDemolish(state, roomId);
  if (!check.ok) return [];
  const room = state.silo.rooms[roomId];
  const def = getRoom(room.type);
  return [
    { type: 'RESOURCE_DELTA', deltas: check.refund },
    { type: 'ROOM_REMOVE', id: roomId },
    {
      type: 'LOG',
      entry: { kind: 'alert', text: `${def.name} on level ${room.floor} has been stripped out. Salvage recovered.` },
    },
  ];
}

/**
 * A dark room can be locked: nobody hides behind a barred door, and the room is
 * still there for the day it is wanted. It costs, so a silo that opens more
 * than it can use still pays for it.
 */
export function canLock(state, roomIds) {
  const rooms = roomIds.map((id) => state.silo.rooms[id]).filter((r) => r?.found && !r.locked && !floorHeld(state, r.floor));
  const cost = { scrap: rooms.reduce((n, r) => n + r.width, 0) * BAL.silo.lockPerBay };
  if (!rooms.length) return { ok: false, rooms, cost, reason: 'There is nothing to lock.' };
  const have = Math.floor(state.resources.scrap || 0);
  return have < cost.scrap ? { ok: false, rooms, cost, reason: `Needs ${cost.scrap - have} more scrap.` } : { ok: true, rooms, cost };
}

export function lock(state, roomIds) {
  const { ok, rooms, cost } = canLock(state, roomIds);
  if (!ok) return [];
  const where = rooms.length === 1 ? `The dark ${getRoom(rooms[0].type).name} on level ${rooms[0].floor} is` : `${rooms.length} dark rooms are`;
  return [
    { type: 'RESOURCE_DELTA', deltas: { scrap: -cost.scrap } },
    ...rooms.map((r) => ({ type: 'ROOM_PATCH', id: r.id, patch: { locked: true } })),
    { type: 'LOG', entry: { kind: 'plain', text: `${where} barred and padlocked. Nobody hides there now.` } },
  ];
}

// ------------------------------------------------------------ holding it ---

/** Rooms standing on a floor. */
function roomsOn(state, n) {
  return Object.values(state.silo.rooms).filter((r) => r.floor === n);
}

/** How much of a floor is carrying something. Empty floors hold themselves. */
function occupiedSlots(state, n) {
  return roomsOn(state, n).reduce((sum, r) => sum + r.width, 0);
}

/** Is this a floor the rock is still working on? */
function strains(floor) {
  return !!floor?.excavated && floor.n >= BAL.silo.excavation.shoringRequiredBelowFloor;
}

/** Integrity a floor loses in a day, before research resistance. */
function strainPerDay(state, floor, load) {
  const S = BAL.silo.strain;
  const tierIdx = BAL.silo.tiers.findIndex((t) => t.key === tierForFloor(floor.n).key);
  return (
    S.decayPerDayPerSlot *
    Math.pow(S.tierMultiplier, Math.max(0, tierIdx)) *
    (S.occupiedFloorBase + load * S.perSlot) *
    (floor.shored ? S.shoredMultiplier : 1)
  );
}

/**
 * The floor goes.
 *
 * Deliberately survivable. Everything standing on it is breached rather than
 * deleted — `breached` is a state the repair machinery already understands, so
 * a lost floor is an expensive morning and not a save the player has to walk
 * away from. What does not come back is the crew who were standing in it, and
 * the shoring, which has to be bought again before the floor is worth anything.
 */
function collapse(state, floor, rng) {
  const S = BAL.silo.strain;
  const actions = [
    { type: 'FLOOR_PATCH', n: floor.n, patch: { shored: false, integrity: 0 } },
    {
      type: 'LOG',
      entry: {
        kind: 'warn',
        text:
          `The shoring on level ${floor.n} has failed and the floor has come down on itself. ` +
          'Everything on it is wrecked, and it will hold nothing until it is shored again.',
      },
    },
  ];

  for (const room of roomsOn(state, floor.n)) {
    const def = getRoom(room.type);
    actions.push({ type: 'ROOM_PATCH', id: room.id, patch: { condition: 0, breached: true } });
    actions.push({
      type: 'LOG',
      entry: { kind: 'alert', text: `${def?.name || room.type} on level ${floor.n} was crushed. It can be rebuilt from what is left.` },
    });
    // Every death in this game is named and has a cause, so this rolls per
    // person rather than taking a shift wholesale.
    for (const cid of room.staff) {
      const c = state.citizens[cid];
      if (!c || c.status === 'dead') continue;
      if (!rng.chance(S.crewLostChance)) continue;
      // The cause is the bucket `stats.causes` counts, so it stays generic —
      // one key per floor would shatter the tally into "the collapse of floor
      // 110", "…of level 136" and so on. The floor goes in the sentence
      // instead, which is also the only place it reads properly: the reducer
      // writes "<name>, <age>, died of <cause>." and a participle there gives
      // "died of crushed in the collapse of level 110".
      actions.push({
        type: 'CITIZEN_DIE',
        id: cid,
        cause: 'a collapse',
        day: state.clock.day,
        text: `${fullName(c)}, ${Math.floor(c.age)}, was on level ${floor.n} when it came down.`,
      });
    }
  }
  return actions;
}

/** What it costs to put the shoring back on an open floor. */
export function shoreCost(state, n) {
  const S = BAL.silo.strain;
  const tierIdx = BAL.silo.tiers.findIndex((t) => t.key === tierForFloor(n).key);
  const step = Math.pow(BAL.silo.excavation.tierMultiplier, Math.max(0, tierIdx));
  const discount = 1 + (effects(state).shoringCost || 0);
  return {
    alloy: Math.max(1, Math.round(BAL.silo.excavation.shoringAlloyPerFloor * step * S.reshoreAlloyMultiplier * discount)),
    scrap: Math.round(S.reshoreScrapPerFloor * step),
  };
}

export function canShore(state, n) {
  const floor = state.silo.floors[n - 1];
  if (!floor) return { ok: false, reason: 'No such level.' };
  if (!floor.excavated) return { ok: false, reason: `Level ${n} has not been opened.` };
  if (!strains(floor)) {
    return { ok: false, reason: `Level ${n} is above the shoring line. The rock holds itself up here.` };
  }
  if (floor.shored && (floor.integrity ?? 100) >= BAL.silo.condition.start) {
    return { ok: false, reason: `The shoring on level ${n} is sound.` };
  }
  const cost = shoreCost(state, n);
  const short = shortfall(state, cost);
  if (short) return { ok: false, reason: `Not enough ${short}. Shoring level ${n} needs ${describeCost(cost)}.`, cost };
  return { ok: true, cost };
}

export function shoreFloor(state, n) {
  const check = canShore(state, n);
  if (!check.ok) return [];
  const deltas = {};
  for (const [k, v] of Object.entries(check.cost)) deltas[k] = -v;
  return [
    { type: 'RESOURCE_DELTA', deltas },
    { type: 'FLOOR_PATCH', n, patch: { shored: true, integrity: BAL.silo.condition.start } },
    {
      type: 'LOG',
      entry: { kind: 'alert', text: `Level ${n} has been shored again. The supports are new and the floor is sound.` },
    },
  ];
}

/**
 * Floors the rock is winning against, worst first. The standing orders and the
 * cross-section both read this, so "which floor" only has one answer.
 */
export function strainedFloors(state) {
  const out = [];
  for (const floor of state.silo.floors) {
    if (!strains(floor)) continue;
    const load = occupiedSlots(state, floor.n);
    if (load === 0) continue;
    const integrity = Number.isFinite(floor.integrity) ? floor.integrity : 100;
    if (integrity >= BAL.silo.strain.warnBelow) continue;
    out.push({ n: floor.n, integrity, load, shored: !!floor.shored });
  }
  return out.sort((a, b) => a.integrity - b.integrity);
}

// ---------------------------------------------------------------- daily ---

/**
 * Structural risk. Deep floors carrying rooms wear their own shoring down;
 * rooms at zero condition can breach. Both are per-day (spec §4).
 */
export function simulateDay(state, rng) {
  const actions = [];
  const e = effects(state);
  const resist = 1 - (e.collapseResist || 0);

  for (const floor of state.silo.floors) {
    const load = occupiedSlots(state, floor.n);
    if (!strains(floor) || load === 0) continue;

    const before = Number.isFinite(floor.integrity) ? floor.integrity : 100;
    const after = Math.max(0, before - strainPerDay(state, floor, load) * resist);
    actions.push({ type: 'FLOOR_PATCH', n: floor.n, patch: { integrity: after } });

    // ---- the floor gives way --------------------------------------------
    if (after <= 0 && before > 0) {
      actions.push(...collapse(state, floor, rng));
      continue;
    }

    // ---- it starts working on what is standing on it ---------------------
    const S = BAL.silo.strain;
    if (after < S.strainBelow) {
      const bite = S.roomWearPerDay * (1 - after / S.strainBelow);
      for (const room of roomsOn(state, floor.n)) {
        actions.push({
          type: 'ROOM_PATCH',
          id: room.id,
          patch: { condition: Math.max(0, room.condition - bite) },
        });
      }
    }

    // ---- and it says so, once, on the way past each line ------------------
    for (const line of [S.strainBelow, S.warnBelow]) {
      if (before >= line && after < line) {
        actions.push({
          type: 'LOG',
          entry: {
            kind: 'warn',
            text:
              line === S.warnBelow
                ? `The shoring on level ${floor.n} is working. It is carrying ${load} bays and the rock is taking them back — ` +
                  'shore it again before it starts pulling the rooms apart.'
                : `Level ${floor.n} is coming apart around its own machinery. Everything on it is taking damage every day ` +
                  'until it is shored.',
          },
        });
      }
    }
  }

  for (const room of Object.values(state.silo.rooms)) {
    // Once, for a room that was running. A dark one had already failed.
    if (room.condition > BAL.silo.condition.failAt || room.breached || !inService(room)) continue;
    if (!rng.chance(BAL.silo.condition.breachChancePerDayAtZero)) continue;
    const def = getRoom(room.type);
    actions.push({
      type: 'LOG',
      entry: {
        kind: 'alert',
        text: `${def?.name || room.type} on level ${room.floor} has failed completely. It will need rebuilding.`,
      },
    });
    actions.push({ type: 'ROOM_PATCH', id: room.id, patch: { condition: 0, breached: true } });
  }

  return actions;
}

// ---------------------------------------------------------------- helpers ---

/** Name of the first resource the player is short of, or null. */
export function shortfall(state, cost) {
  for (const [k, v] of Object.entries(cost || {})) {
    if (k === 'labor') continue;
    if ((state.resources[k] || 0) < v) return k;
  }
  return null;
}

export function describeCost(cost) {
  return Object.entries(cost || {})
    .filter(([k]) => k !== 'labor')
    .map(([k, v]) => some(v, k))
    .join(', ');
}

/** "12 parts", and "1 part". */
export const some = (n, key) => `${n} ${n === 1 && (key === 'parts' || key === 'chits') ? key.slice(0, -1) : key}`;

export function affordable(state, cost) {
  return !shortfall(state, cost);
}

export default {
  build,
  canBuild,
  upgrade,
  canUpgrade,
  demolish,
  startExcavation,
  canExcavate,
  refit,
  refitPlan,
  restore,
  joinNeighbours,
  allPlacements,
};
