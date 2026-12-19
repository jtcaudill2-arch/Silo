#!/usr/bin/env node
/**
 * wiring.mjs — is the feature actually plugged into the game?
 *
 * Every other suite here tests a module by calling it. That catches wrong
 * arithmetic and misses the more embarrassing failure: a system that is correct
 * in isolation and never runs. A reviewer proved the point by mutation —
 * deleting `build.simulateDay` from the day loop in core/game.js, so no floor
 * anywhere ever strains, warns or collapses, and the whole suite stayed green,
 * with test/deep.mjs still printing "PASS — the deep is somewhere you hold".
 * It passes because it calls `simulateDay` itself.
 *
 * So this file is deliberately written the other way round: it asserts on
 * outcomes a player would see rather than on a function's return value, and
 * where a system is reachable from the day loop it goes through `Game` (§1).
 * The rest drive the real entry points — the excavation reducer, a resolved
 * expedition, `autoAssign`, the migration chain — because that is where those
 * features are invoked from. Every section here is one that a reviewer's
 * mutation walked through untouched:
 *
 *   - strain reaches the player through the day loop      (game.js wiring)
 *   - a found room is dark, restorable, and then ordinary (the Phase C loop)
 *   - unfired ammunition comes back, and only if anyone does
 *   - the crewing transfer lights a dark room, and obeys its two safety rules
 *   - the origin route down is a route and not a formality
 *   - a seized room provides nothing, anywhere
 *   - salvage, which nothing in this project had ever executed
 *   - a pending raid resolves, and cannot outlive its own resolution
 *   - a conquest advances all four stages through the player's own path
 *   - migrations actually write the fields they promise
 *
 * Run: node test/wiring.mjs
 */

import { readFileSync, readdirSync } from 'node:fs';
import { Store } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { autoAssign, manageSchool, reassignmentAvailable, labourForecast, employmentSummary } from '../src/sim/jobs.js';
import autopilot from './autopilot.mjs';
import { directives, topDirective } from '../src/sim/directives.js';
import { readEnvironment, simulateDay as populationDay } from '../src/sim/population.js';
import { gearStorageCap, craftableItems } from '../src/sim/military.js';
import { computeCaps, staffSlots, roomCapability, roomDraw } from '../src/sim/economy.js';
import { hideouts, crimeOdds, simulateDay as orderDay } from '../src/sim/order.js';
import { getRoom, ROOM_LIST } from '../src/data/rooms.js';
import { RESEARCH, RESEARCH_LIST } from '../src/data/research.js';
import { ITEM_LIST, getItem, itemsOfKind, bestCraftable, LOOT } from '../src/data/items.js';
import { build as buildRoom } from '../src/sim/build.js';
import { digOutcome } from '../src/sim/dig.js';
import { sectionFor, suitsSection, manifestFor } from '../src/data/sections.js';
// The floors sections.js authors by hand; the generated pick is tested on the rest.
const NEAR_FLOORS = new Set([4, 5, 6, 7, 8, 9, 10]);
import { streamFor } from '../src/core/rng.js';
import { canRepair, repair, strainedFloors, canDemolish, demolish, canUpgrade, canShore, canExcavate } from '../src/sim/build.js';
import { resolveExpedition, supplyCost, BANDS, homeCost } from '../src/sim/expedition.js';
import { inService } from '../src/sim/economy.js';
import { tierUnlocked, available as availableResearch } from '../src/sim/research.js';
import { MIGRATIONS, SCHEMA_VERSION } from '../src/core/migrations.js';
import { NAMED_LEVELS } from '../src/data/levels.js';
import { launchConquest, canLaunch, airlockCapacity } from '../src/sim/expedition.js';
import { getEnemy, ENEMIES } from '../src/data/encounters.js';
import { UNLOCKS, announce } from '../src/sim/unlocks.js';
import { TUTORIAL, ALERT_COACH, REPORT_COACH } from '../src/data/tutorial.js';
import { canLaunchRun, nextStage, garrisonForce, accumulate, resolveRun as resolveConquestRun, sack as sackSilo } from '../src/sim/conquest.js';
import { resolve as resolveCombat, unitPower, rollEnemyForce, applyResolution } from '../src/sim/combat.js';
import { conquestState, simulateTick as diploTick, availableActions } from '../src/sim/diplomacy.js';
import { playerPower, simulateDay as worldDay } from '../src/sim/world.js';
import { formSquad, unassignedGear, equipBest, canCraft, readiness, simulateCycle as militaryCycle } from '../src/sim/military.js';
import { placeRoom } from '../src/core/newgame.js';
import * as raid from '../src/sim/raid.js';
import { NODES as DOCTRINE_NODES, NODE_LIST as DOCTRINE_LIST } from '../src/data/doctrine.js';
import { commendationsFor, doctrineMod, whyNot, spent as doctrineSpent } from '../src/sim/doctrine.js';
import { ammoFactor } from '../src/sim/combat.js';
import { squadCap } from '../src/sim/military.js';
import { caretakerDay } from '../src/sim/caretaker.js';
import { runCatchup } from '../src/core/catchup.js';
import { CRISIS_LIST, CRISES } from '../src/data/events.js';
import { drawCitizens, citizensInView, deathMarks, deathMarkAt } from '../src/render/citizens.js';
import { stairLeft } from '../src/render/floors.js';
import { drawCitizen as drawCitizenArt, W as CW, H as CH } from '../tools/art/citizens.mjs';
import { PAL } from '../tools/art/lib.mjs';
import { citizenRole } from '../src/render/sprites.js';
import { FLOOR_H, SLOT_W } from '../src/render/canvas.js';
import { BAL, TIME } from '../src/config/balance.js';

const failures = [];
const fail = (m) => failures.push(m);
const ok = (m) => console.log(`  ✓ ${m}`);

registerCoreReducers();

/** What the game really charges for `type` at `width` slots, by doing it. */
function measuredBuild(type, width) {
  const store = newStore(5150);
  const s = store.state;
  s.research.completed = RESEARCH_LIST.map((n) => n.id);
  for (const f of s.silo.floors) f.excavated = true;
  for (const k of Object.keys(s.resources)) s.resources[k] = 1e6;
  for (const k of Object.keys(s.caps || {})) s.caps[k] = 1e6;
  const spent = {};
  for (let slot = 0; slot < width; slot++) {
    for (const a of buildRoom(s, BAL.silo.totalFloors, slot, type)) {
      if (a.type === 'RESOURCE_DELTA') {
        for (const [k, v] of Object.entries(a.deltas || {})) if (v < 0) spent[k] = (spent[k] || 0) - v;
      }
      store.dispatch(a);
    }
  }
  return spent;
}

const newStore = (seed = 11) => {
  const store = new Store(createNewGame({ seed, now: 1_700_000_000_000 }));
  store.silent = true;
  return store;
};

console.log('');
console.log('  DEEPWATER — the wiring, not the arithmetic');
console.log('  ' + '─'.repeat(58));
console.log('');

// ---- 1. the deep strains because the game runs, not because a test ran it ---
{
  const store = newStore();
  const game = new Game(store);
  const s = store.state;
  // A loaded floor deep enough to strain, opened and built on.
  for (const f of s.silo.floors) { f.excavated = true; f.shored = true; f.integrity = 100; }
  const floorN = 136;
  const id = String(s.silo.nextRoomId++);
  s.silo.rooms[id] = {
    id, type: 'storage_depot', floor: floorN, slot: 0, width: 3, level: 1,
    condition: 100, staff: [], powered: true, found: false,
    buildingUntilCycle: 0, upgradingUntilCycle: 0,
  };
  for (let i = 0; i < 3; i++) s.silo.floors[floorN - 1].slots[i] = id;

  const before = s.silo.floors[floorN - 1].integrity;
  game.runDays(60);
  const after = s.silo.floors[floorN - 1].integrity;

  if (!(after < before)) {
    fail(
      `60 days of actual play left floor ${floorN} at ${after} — the strain system is not reachable ` +
        'from the day loop, whatever build.js does when called directly'
    );
  } else {
    ok(`playing 60 days wears floor ${floorN} from ${before} to ${after.toFixed(1)} — the loop runs it`);
  }

  // And it reaches the player: keep going until it is worth saying out loud.
  game.runDays(120);
  const named = strainedFloors(store.state).some((f) => f.n === floorN);
  // The strain sentence specifically. Matching /floor 136/ matched an ordinary
  // room-condition alert from a different system, so deleting the warning
  // entirely left this green.
  const said = (store.state.log || []).some(
    (e) => new RegExp(`shoring on floor ${floorN} is working|floor ${floorN} is coming apart`).test(e.text || '')
  );
  if (!named) fail(`floor ${floorN} wore down but never appeared in strainedFloors()`);
  else if (!said) fail(`floor ${floorN} passed the warning line and the log never mentioned it`);
  else ok('it crosses the warning line in play and the silo says so');
}

// ---- 2. a found room: dark, restorable, then ordinary -----------------------
{
  const store = newStore(4242);
  const s = store.state;
  const floorN = 45; // The Bench — a workshop
  const spec = NAMED_LEVELS[floorN];
  const outcome = digOutcome(s, floorN, streamFor(1, 'dig', floorN));
  store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: floorN, outcome });
  const room = s.silo.rooms[s.silo.floors[floorN - 1].slots[0]];

  if (!room) {
    fail('opening a named level produced no room at all');
  } else {
    if (!room.found) fail('a found room did not arrive marked `found`');
    if (room.powered) fail('a found room arrived powered — it is meant to be seized and dark');
    if (inService(room)) fail('a found room counts as in service before it is restored');
    if (!s.silo.powerPriority.includes(room.id)) {
      fail('a found room was never inserted into the power priority list, so it sheds first once restored');
    }

    // Restoring has to actually move it. A `repair()` that silently does
    // nothing for found rooms passed every other suite in the project.
    for (const k of Object.keys(s.resources)) s.resources[k] = 99999;
    let guard = 0;
    while (room.condition < BAL.silo.condition.start && guard++ < 40) {
      const check = canRepair(s, room.id);
      if (!check.ok) break;
      store.dispatchAll(repair(s, room.id));
    }
    if (room.condition < BAL.silo.condition.start) {
      fail(`restoring the ${spec.name} stalled at ${room.condition} condition after ${guard} attempts`);
    } else if (room.found) {
      fail('a fully restored room is still flagged `found`, so it never becomes an ordinary room');
    } else if (!inService(room)) {
      fail('a fully restored room still does not count as in service');
    } else {
      ok(`the ${spec.name} opens seized and dark, restores in ${guard} payments, and becomes ordinary`);
    }
  }
}

// ---- 3. unfired ammunition, and only for people who came home ---------------
//
// This section used to assert against a lambda defined four lines above it and
// then regex the source of expedition.js. A reviewer put the refund back the
// way it was, left the sentence the regex wanted as a *comment*, and the check
// stayed green; deleting the payout entirely (`if (false && unfired > 0)`) also
// stayed green. So it resolves real expeditions now and reads the ammunition
// out of the actions, which is the only thing that cannot be faked.
{
  const band = BANDS[1];
  const days = band.travelDays;

  // Find one expedition that comes home and one where nobody does, by asking.
  const run = (seed, size, weak) => {
    const store = newStore(seed);
    const s = store.state;
    const roster = s.citizenIds.slice(0, size);
    if (weak) {
      for (const id of roster) {
        s.citizens[id].health = 12;
        s.citizens[id].skills.combat = 0;
        s.citizens[id].gear = { weapon: null, armor: null, suit: null };
      }
    }
    const exp = {
      id: 1, squadId: 0, band: band.key, target: null, purpose: 'salvage',
      launchDay: 1, returnDay: 1 + days, roster, leaderId: roster[0], resolved: false,
    };
    const res = resolveExpedition(s, exp);
    const ammo = res.actions
      .filter((a) => a.type === 'RESOURCE_DELTA' && a.deltas?.ammo > 0)
      .reduce((n, a) => n + a.deltas.ammo, 0);
    return { ammo, survivors: res.survivors.length, size, carried: supplyCost(band, size).ammo };
  };

  let lived = null;
  let wiped = null;
  for (let seed = 1; seed <= 400 && (!lived || !wiped); seed++) {
    const r = run(seed, 4, true);
    if (!wiped && r.survivors === 0) wiped = { ...r, seed };
    if (!lived && r.survivors > 0 && r.ammo > 0) lived = { ...r, seed };
  }

  if (!wiped) {
    fail('could not produce a wiped-out expedition in 400 seeds — this section is not testing anything');
  } else if (wiped.ammo !== 0) {
    fail(
      `a squad annihilated on the way out still posted ${wiped.ammo} of ${wiped.carried} rounds home ` +
        `(seed ${wiped.seed})`
    );
  } else if (!lived) {
    fail('no surviving expedition ever refunded a round — the payout is not reaching the silo');
  } else if (lived.ammo > lived.carried) {
    fail(`a returning squad refunded ${lived.ammo} rounds of the ${lived.carried} it carried`);
  } else {
    ok(
      `resolved live expeditions: a wipe returns 0 of ${wiped.carried} rounds, a survivor returns ` +
        `${lived.ammo} of ${lived.carried}`
    );
  }
}

// ---- 4. the crewing transfer lights a dark room -----------------------------
{
  const store = newStore(77);
  const s = store.state;
  // Two rooms: one the silo ranks higher, standing dark, and one it ranks lower
  // with people to spare. Nobody unassigned anywhere.
  //
  // Two rooms *only*. `createNewGame` does not crew the silo — main.js calls
  // `autoAssign` right after it — so the opening's own five rooms sit in this
  // fixture with empty rosters, and four of them (the water plant at rank 0,
  // the bays, the generator hall) outrank the Foundry. This section read as a
  // test of the transfer and was really a test of the transfer's *skill*
  // restriction: the only reason the Foundry won the one move on offer was
  // that the donor held engineers and nothing else in the silo did. Relax that
  // restriction — which is what a drifted silo needs, see the note in jobs.js
  // — and a dark water plant correctly takes the move instead, and this failed.
  s.silo.rooms = {};
  const mk = (type, floor, staff) => {
    const id = String(s.silo.nextRoomId++);
    s.silo.rooms[id] = {
      id, type, floor, slot: 0, width: 2, level: 1, condition: 100,
      staff, powered: true, found: false, buildingUntilCycle: 0, upgradingUntilCycle: 0,
    };
    for (const cid of staff) s.citizens[cid].job = { roomId: id };
    return id;
  };
  const workers = s.citizenIds.filter((id) => (s.citizens[id].skills.engineering || 0) > 0).slice(0, 2);
  if (workers.length < 2) {
    fail('fixture problem: not enough engineers in the opening silo to test the transfer');
  } else {
    for (const id of s.citizenIds) if (!workers.includes(id)) s.citizens[id].job = { roomId: 'parked' };
    const dark = mk('foundry', 3, []);          // rank 8
    mk('deep_mine', 4, workers);                 // rank 21, holding both engineers

    const actions = autoAssign(s);
    const moved = actions.some((a) => a.type === 'CITIZEN_ASSIGN' && a.roomId === dark);
    if (!moved) {
      fail('a dark Foundry with nobody spare drew nobody from the lower-ranked Deep Mine');
    } else {
      store.dispatchAll(actions);
      const foundry = s.silo.rooms[dark];
      const mine = Object.values(s.silo.rooms).find((r) => r.type === 'deep_mine');
      if (!foundry.staff.length) fail('the transfer was proposed and the Foundry is still empty');
      else if (!mine.staff.length) fail('the transfer emptied the room it took from');
      else ok(`a dark Foundry takes one of the Deep Mine's two engineers, and the mine keeps one`);
    }
  }
}

// ---- 4b. the transfer's two safety rules ------------------------------------
//
// Both were measured into existence and neither was asserted: a reviewer
// removed the dark-room-only rule and the never-strip-the-source rule and the
// whole suite stayed green. The first is what stops crews churning every call
// (it moved the Surface panel from day 50 to 67); the second is what stops a
// transfer creating the dark room it is trying to fill.
{
  const mk = (seed) => {
    const store = newStore(seed);
    const s = store.state;
    // The opening's own rooms are uncrewed at this point and several of them
    // outrank a Foundry — see the note in section 4. Both cases below are about
    // what the transfer refuses to do, so the silo has to hold only the rooms
    // they name, or a dark water plant answers the question instead.
    s.silo.rooms = {};
    const place = (type, floor, staff) => {
      const id = String(s.silo.nextRoomId++);
      s.silo.rooms[id] = {
        id, type, floor, slot: 0, width: 2, level: 1, condition: 100,
        staff, powered: true, found: false, buildingUntilCycle: 0, upgradingUntilCycle: 0,
      };
      for (const cid of staff) s.citizens[cid].job = { roomId: id };
      return id;
    };
    return { store, s, place };
  };

  // (a) never move into a room that already has somebody.
  {
    const { s, place } = mk(77);
    const eng = s.citizenIds.filter((id) => (s.citizens[id].skills.engineering || 0) > 0).slice(0, 3);
    for (const id of s.citizenIds) if (!eng.includes(id)) s.citizens[id].job = { roomId: 'parked' };
    const partly = place('foundry', 3, [eng[0]]);       // rank 8, one of its posts filled
    place('deep_mine', 4, [eng[1], eng[2]]);            // rank 21, two to spare
    const moved = autoAssign(s).some((a) => a.type === 'CITIZEN_ASSIGN' && a.roomId === partly);
    if (moved) fail('a transfer fired into a room that was already running — that is the churn rule gone');
    else ok('no transfer into a room that already has crew');
  }

  // (b) never take the last person out of the source.
  {
    const { s, place } = mk(77);
    const eng = s.citizenIds.filter((id) => (s.citizens[id].skills.engineering || 0) > 0).slice(0, 1);
    for (const id of s.citizenIds) if (!eng.includes(id)) s.citizens[id].job = { roomId: 'parked' };
    place('foundry', 3, []);                            // dark, ranks higher
    const mine = place('deep_mine', 4, [eng[0]]);       // exactly one engineer
    const acts = autoAssign(s);
    if (acts.some((a) => a.type === 'CITIZEN_ASSIGN' && a.citizenId === eng[0])) {
      fail('the transfer stripped a room down to nobody to fill another — it just moved the dark room');
    } else if (s.silo.rooms[mine].staff.length !== 1) {
      fail('the source room lost its last worker');
    } else ok('a source room with one worker is left alone');
  }
}

// ---- 4c. the origin route is a route, not a formality -----------------------
{
  const withNodes = (...ids) => ({ research: { completed: ids }, silo: {} });
  const recordOnly = tierUnlocked(withNodes('origin_record'), 'foundations');
  const both = tierUnlocked(withNodes('origin_record', 'origin_systems'), 'foundations');
  const ladder = tierUnlocked(withNodes('deep_excavation_4'), 'foundations');
  if (recordOnly) {
    fail('The Origin Record alone opens the Foundations, which makes Origin Systems — 2,600 points behind it — a no-op');
  } else if (!both || !ladder) {
    fail(`the Foundations are unreachable: origin route ${both}, excavation route ${ladder}`);
  } else ok('two roads to the Foundations, and neither one is redundant');
}

// ---- 5. a seized room provides nothing, anywhere --------------------------
//
// This is the bug class that kept coming back. Every system that sums what the
// silo has was written before found rooms existed, and each one had to be
// taught separately: `has`, `count`, `running`, `openSlots`, the caps, the
// housing, the gear store, the demolish guard, the upgrade button. Patching
// them one at a time is how the headline defect survived its own fix — the
// power order was gated by a *second* census a hundred lines below the one that
// got the filter. So this sweeps the lot in one place, and any new consumer
// that forgets will fail here rather than in a campaign.
{
  const openFloor = (store, n) => {
    const s = store.state;
    for (const f of s.silo.floors) f.excavated = true;
    store.dispatch({
      type: 'EXCAVATION_COMPLETE', floor: n,
      outcome: digOutcome(s, n, streamFor(1, 'dig', n)),
    });
    return Object.values(s.silo.rooms).find((r) => r.found);
  };

  // (a) the power order: a seized Generator Hall must not silence it.
  {
    const store = newStore(31);
    const s = store.state;
    for (const f of s.silo.floors) f.excavated = true;
    let pool = s.citizenIds.slice();
    for (const r of Object.values(s.silo.rooms)) {
      const def = getRoom(r.type);
      if (def?.produces?.power && def.staff) {
        const n = staffSlots(def, r);
        r.staff = pool.splice(0, n);
        for (const c of r.staff) s.citizens[c].job = { roomId: r.id };
      }
    }
    const tight = () => { s.power = { generation: 60, demand: 59 }; };
    tight();
    const before = directives(s).some((d) => d.id === 'power');
    openFloor(store, 103); // Second Plant — a seized generator_hall
    tight();
    const after = directives(s).some((d) => d.id === 'power');
    if (!before) fail('fixture problem: the power order was not offered even before the seized hall');
    else if (!after) {
      fail('opening floor 103 silenced "Build a Generator Hall" — a seized hall is being counted as plant');
    } else ok('a seized Generator Hall does not silence the power order');
  }

  // (b) housing, gear storage and the caps.
  {
    const store = newStore(31);
    const s = store.state;
    const housed = () => readEnvironment(s).housingFree;
    const before = { housing: housed(), gear: gearStorageCap(s), caps: computeCaps(s).scrap };
    openFloor(store, 68); // The Long Gallery — a 3-wide level-2 Residences
    if (housed() !== before.housing) {
      fail(`opening floor 68 changed housing by ${housed() - before.housing} bunks for no scrap`);
    } else {
      const s2 = newStore(31);
      openFloor(s2, 96); // The Armoury
      if (gearStorageCap(s2.state) !== before.gear) fail('a seized Armoury raised gear storage');
      else ok('a seized Residences houses nobody and a seized Armoury stores nothing');
    }
  }

  // (c) it cannot stand in for a working room, and cannot be upgraded.
  {
    const store = newStore(31);
    const seized = openFloor(store, 103);
    const s = store.state;
    const working = Object.values(s.silo.rooms).find((r) => r.type === 'generator_hall' && !r.found);
    const dem = canDemolish(s, working.id);
    const up = canUpgrade(s, seized.id);
    if (dem.ok) fail('a seized Generator Hall let the silo strip out its only working one');
    else if (up.ok) fail('a seized room can be upgraded before it has ever been commissioned');
    else ok('a seized room is not a spare, and cannot be upgraded before it is restored');
  }
}

// ---- 6. salvage, which nothing in this project had ever executed ------------
{
  const store = newStore(31);
  const s = store.state;
  for (const f of s.silo.floors) f.excavated = true;
  store.dispatch({
    type: 'EXCAVATION_COMPLETE', floor: 74,
    outcome: digOutcome(s, 74, streamFor(1, 'dig', 74)),
  });
  const seized = Object.values(s.silo.rooms).find((r) => r.found);
  const free = canDemolish(s, seized.id).refund || {};

  const built = Object.values(s.silo.rooms).find((r) => r.type === 'workshop' && !r.found);
  const healthy = built ? canDemolish(s, built.id).refund || {} : null;

  if (!Object.keys(free).length && !healthy) {
    fail('could not measure a refund at all — this section proves nothing');
  } else {
    // A room nobody paid for, at 17 condition, must not pay like a new one.
    const paidFor = measuredBuild('recycling', seized.width).scrap || 1;
    const ratio = (free.scrap || 0) / paidFor;
    if (ratio > 0.15) {
      fail(`stripping a seized Recycling Plant returns ${Math.round(ratio * 100)}% of its build cost, unpaid`);
    } else if (healthy && !(healthy.scrap > 0)) {
      fail('demolishing a healthy room refunds nothing — salvage has been nerfed into uselessness');
    } else {
      ok(`salvage tracks condition: a seized plant returns ${Math.round(ratio * 100)}% of build, a healthy one pays out`);
    }
  }
}

// ---- 8. a raid resolves, and cannot outlive its own resolution --------------
//
// The defect this replaces: `PENDING_RAID` wrote `world.pendingRaid`, nothing
// read it, `RAID_RESOLVED` was dispatched from nowhere, and shell.js told the
// player "Squads defend the silo; without one, the raid takes what it wants"
// about a mechanic that did not exist. So the assertions here are about the
// *pending raid going away* and about the two branches differing — a test
// that only checked `raid.simulateDay` returns actions would have passed
// against the broken build, because the broken build's problem was that
// nothing called it.
{
  // Undefended: no squad at all.
  const store = newStore(4242);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  game.runDays(2);
  const before = { scrap: s.resources.scrap, pop: s.citizenIds.length };
  store.dispatch({ type: 'PENDING_RAID', siloId: 5, strength: 0.9 });
  if (!s.world.pendingRaid) fail('PENDING_RAID did not record a pending raid');

  game.runDays(1 + BAL.raid.graceDays);
  if (s.world.pendingRaid) {
    fail('a raid was still pending after its grace day — nothing is reading world.pendingRaid');
  } else {
    ok('a pending raid is resolved by the day loop, not left standing for ever');
  }
  // A floor, not just a direction.
  //
  // `scrap < before.scrap` passed against `theft(state, 0)` — a raid that
  // carried off literally nothing — because two units of ordinary production
  // drift over the grace day satisfy it. And the floor is deliberately a hard
  // fraction rather than `BAL.raid.undefendedTheft`: a bar derived from the
  // constant collapses to zero when the constant does, which is how zeroing
  // the theft passed too. A raid that walks off with under a tenth of the
  // scrap is not the thing shell.js warns the player about.
  const RAID_TAKES_AT_LEAST = 0.1;
  const took = before.scrap - s.resources.scrap;
  if (!(took >= before.scrap * RAID_TAKES_AT_LEAST)) {
    fail(
      `an undefended raid took ${Math.round(took)} of ${Math.round(before.scrap)} scrap — under a tenth, so ` +
      'the airlock stood open and nothing meaningful left with them'
    );
  } else {
    ok(`an undefended raid costs real stores: scrap ${Math.round(before.scrap)} -> ${Math.round(s.resources.scrap)}`);
  }
  if (!s.stats.raidsLost) fail('an undefended raid was not counted as lost');

  // Every death the raid caused has to name somebody and say why. That is the
  // project's rule for every death, and a new death path is exactly where it
  // gets forgotten.
  const dead = before.pop - s.citizenIds.length;
  if (dead > 0) {
    const named = s.log.filter((e) => /came through the airlock/.test(e.text || '')).length;
    if (named < dead) fail(`${dead} died in the raid but only ${named} were named in the log`);
    else ok(`${dead} civilian deaths, each named in the log with its cause`);
    if (!s.stats.causes || !s.stats.causes['a raid']) {
      fail('raid deaths did not reach stats.causes');
    }
  }
}
{
  // Defended: the same raid, met by a squad, must come out differently.
  const store = newStore(4242);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  game.runDays(2);
  store.dispatchAll(formSquad(s, 'Watch'));
  const sqId = s.military.squadIds[0];
  const adults = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
  for (let i = 0; i < BAL.military.squadMin + 2; i++) {
    if (adults[i]) store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: adults[i].id });
  }
  if (raid.defenders(s).length < BAL.military.squadMin) fail('a garrisoned squad did not count as defenders');

  const before = s.resources.scrap;
  store.dispatch({ type: 'PENDING_RAID', siloId: 6, strength: 0.2 });
  game.runDays(1 + BAL.raid.graceDays);
  if (s.world.pendingRaid) fail('a defended raid was never resolved');
  else if (!s.stats.raidsRepelled) fail('a squad met the weakest raiders and did not turn them back');
  else ok('a squad standing by turns back the weakest raiders, and it is recorded');

  const lost = before - s.resources.scrap;
  if (!(lost < before * BAL.raid.undefendedTheft)) {
    fail(`meeting the raid cost as much as ignoring it (${Math.round(lost)} of ${Math.round(before)})`);
  } else {
    ok(`meeting it costs less than ignoring it: ${Math.round(lost)} scrap against ${Math.round(before * BAL.raid.undefendedTheft)}`);
  }

  // A squad that is outside is outside. This is the cost the whole feature
  // exists to price, so it is asserted rather than assumed.
  for (const cid of s.military.squads[sqId].members) s.citizens[cid].status = 'expedition';
  if (raid.defenders(s).length !== 0) {
    fail('a squad on an expedition still counted as defending the silo');
  } else {
    ok('a squad that is outside does not defend the airlock');
  }
}

// ---- 9. a conquest advances through the player's own path -------------------
//
// `CONQUEST_PATCH` used to be dispatched from nowhere in src/ — the only
// thing that ever moved a conquest was test/conquest.mjs dispatching the
// reducer by hand, which is why the ladder could be green and impassable at
// the same time. So this drives it the way the radio panel does: gate, launch
// an expedition, run the clock, read the stage back. Nothing here dispatches
// CONQUEST_PATCH itself; if the wiring breaks, the stage stops moving.
{
  const store = newStore(0x1234);
  const s = store.state;
  const game = new Game(store);
  const TARGET = 6;
  const band = BAL.conquest.band;
  const days = BANDS.find((b) => b.key === band).travelDays;

  for (const f of s.silo.floors) f.excavated = true;
  placeRoom(s, { type: 'generator_hall', floor: 7, slot: 0, width: 3, level: 3 });
  placeRoom(s, { type: 'generator_hall', floor: 7, slot: 3, width: 3, level: 3 });
  placeRoom(s, { type: 'airlock', floor: 8, slot: 0, width: 3, level: 3 });
  store.dispatch({ type: 'RESEARCH_COMPLETE', id: 'breaching_charges' });
  store.dispatchAll(autoAssign(s));
  game.runDays(3);
  if (airlockCapacity(s) <= 0) fail('the conquest fixture never got a working airlock');
  for (const k of ['food', 'water', 'ammo', 'meds']) s.resources[k] = 9000;

  for (let n = 0; n < BAL.conquest.breachSquadsRequired; n++) store.dispatchAll(formSquad(s, `Column ${n + 1}`));
  const adults = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
  let k = 0;
  for (const sqId of s.military.squadIds) {
    for (let i = 0; i < BAL.military.squadMax; i++) {
      if (adults[k]) store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: adults[k++].id });
    }
  }
  let gid = 0;
  for (const sqId of s.military.squadIds) {
    for (const cid of s.military.squads[sqId].members) {
      for (const [kind, item] of [['suit', 'suit_4'], ['weapon', 'mag_rifle'], ['armor', 'composite_rig']]) {
        const id = 'g' + ++gid;
        s.military.gear[id] = { id, item, kind, durability: BAL.gear.durabilityMax, assignedTo: cid };
        s.citizens[cid].gear = { ...(s.citizens[cid].gear || {}), [kind]: id };
      }
    }
  }

  // Put the silo back together after enlisting. `SQUAD_MEMBER` strips a
  // soldier's job, and three columns is up to twenty-four people off their
  // posts at once — which on this fixture is the whole generating plant. The
  // airlock sits low on the shed order, so it was the first thing to go dark,
  // and every round after the first reported "No working Airlock" for the rest
  // of the run: seven of this suite's failures, all of them the fixture
  // knocking its own lights out. A player forming a garrison re-crews behind
  // it; so does this.
  store.dispatchAll(autoAssign(s));
  game.runDays(2);
  if (airlockCapacity(s) <= 0) fail('the conquest fixture lost its airlock to the muster');

  const seen = [];
  for (let round = 0; round < 20; round++) {
    if (s.world.silos[TARGET].contact === 'satellite') break;
    // And again between stages: a returning column goes back on the roster,
    // and the next one takes its own people off it.
    store.dispatchAll(autoAssign(s));
    const gate = canLaunchRun(s, TARGET);
    if (!gate.ok) { fail(`conquest stalled at ${nextStage(s, TARGET)}: ${gate.reason}`); break; }
    const free = s.military.squadIds.find(
      (id) => !s.military.squads[id].deployed &&
        s.military.squads[id].members.filter((c) => s.citizens[c]?.status !== 'dead').length >= BAL.military.squadMin
    );
    if (!free) { fail('no squad was ever available for the next conquest stage'); break; }
    if (!canLaunch(s, free, band).ok) { fail(`could not launch: ${canLaunch(s, free, band).reason}`); break; }
    const acts = launchConquest(s, free, TARGET);
    if (!acts.length) { fail(`launchConquest produced nothing at stage ${gate.stage}`); break; }
    seen.push(gate.stage);
    store.dispatchAll(acts);
    game.runDays(days + 1);
  }

  for (const stage of ['scout', 'undermine', 'breach', 'hold']) {
    if (!seen.includes(stage)) fail(`the ${stage} stage was never reached by playing`);
  }
  if (seen.includes('hold')) ok(`all four stages ran from the player's own path (${seen.join(' → ')})`);

  if (s.world.silos[TARGET].contact !== 'satellite') {
    fail('a fully-prepared assault on the weakest silo never took it');
  } else {
    ok(`${s.world.silos[TARGET].name} was taken, and is a satellite`);
  }
  if (!s.world.satellites.some((x) => x.siloId === TARGET)) fail('a conquered silo was not added to the satellite list');
  if (!s.stats.silosTaken) fail('taking a silo was not recorded in stats');

  // The whole point of the garrison scaling: the target has to matter.
  //
  // Asserting `strong > weak * 3` on the two power figures would be a
  // tautology — both scale linearly off the same constant, so that ratio is
  // 95/20 whatever the constant is, and it stayed green against the original
  // 1.15 that made every silo in the game fall to four people with no
  // casualties. What broke was the *outcome*, so that is what is measured:
  // the same squad, the same seeds, against the softest and the hardest
  // garrison in the world table.
  const outcomes = (military) => {
    let wins = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const f = newStore(seed).state;
      f.clock.day = 200;
      f.resources.ammo = 9000;
      const ids = f.citizenIds.filter((i) => f.citizens[i].age >= 20).slice(0, BAL.military.squadMax);
      let g = 0;
      for (const cid of ids) {
        for (const [kind, item] of [['suit', 'suit_4'], ['weapon', 'mag_rifle'], ['armor', 'composite_rig']]) {
          const id = 'g' + ++g;
          f.military.gear[id] = { id, item, kind, durability: BAL.gear.durabilityMax, assignedTo: cid };
          f.citizens[cid].gear = { ...(f.citizens[cid].gear || {}), [kind]: id };
        }
      }
      // The party's force is passed, because that is what the game passes —
      // a garrison answers what is at its door. Omitting it would measure a
      // code path no player ever meets.
      const force = ids.reduce((a, id) => a + unitPower(f, f.citizens[id]), 0);
      const enemy = garrisonForce({ id: 9, name: 'T', power: { military } }, BAL.conquest.breachGarrisonScale, 0.75, force);
      if (resolveCombat(f, ids, enemy, { battleId: 'wiring-cal:' + seed }).outcome.win) wins++;
    }
    return wins;
  };
  const softWins = outcomes(20);
  const hardWins = outcomes(95);
  if (!(softWins - hardWins >= 10)) {
    fail(
      `the target's military rating barely changes the breach: ${softWins}/30 wins against a rating of 20, ` +
      `${hardWins}/30 against 95. A conquest that plays the same against every silo makes the world table decoration.`
    );
  } else {
    ok(`the world table's military column decides the fight: ${softWins}/30 breaches won against 20, ${hardWins}/30 against 95`);
  }
}

// ---- 9b. the hard targets are hard, not shut ---------------------------------
//
// A mutation exposed this gap: reverting the approach check from the party's
// *average* quality back to its summed force left §9 green, because §9 takes
// Selby (military 20) and the summed version only closes the top of the
// table. That is the worse failure of the two — a stage that is impossible
// looks exactly like a stage that is merely difficult, and the player cannot
// tell which they are looking at. So the hardest silo in the world table is
// asserted to be *reachable*: not likely, not cheap, but not zero.
{
  const store = newStore(77);
  const s = store.state;
  s.clock.day = 200;
  const hardest = Object.values(s.world.silos)
    .filter((x) => x.id !== 12)
    .sort((a, b) => (b.power?.military ?? 0) - (a.power?.military ?? 0))[0];

  const ids = s.citizenIds.filter((i) => s.citizens[i].age >= 20).slice(0, BAL.military.squadMin);
  let g = 0;
  for (const cid of ids) {
    for (const [kind, item] of [['suit', 'suit_4'], ['weapon', 'mag_rifle'], ['armor', 'composite_rig']]) {
      const id = 'g' + ++g;
      s.military.gear[id] = { id, item, kind, durability: BAL.gear.durabilityMax, assignedTo: cid };
      s.citizens[cid].gear = { ...(s.citizens[cid].gear || {}), [kind]: id };
    }
  }

  let scouted = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const exp = { id: 9000 + seed, target: hardest.id, purpose: 'scout', roster: ids, leaderId: ids[0] };
    const out = resolveConquestRun(s, exp);
    if (out.actions.some((a) => a.type === 'CONQUEST_PATCH')) scouted++;
  }
  if (scouted === 0) {
    fail(
      `a best-equipped party could not scout ${hardest.name} (military ${hardest.power.military}) on any of 40 seeds — ` +
      'the stage is closed, not hard'
    );
  } else if (scouted === 40) {
    fail(`scouting ${hardest.name} (military ${hardest.power.military}) never failed in 40 seeds — the check does nothing`);
  } else {
    ok(`the hardest silo is hard, not shut: ${scouted}/40 approach runs on ${hardest.name} got in unseen`);
  }
}

// ---- 10. a raid can actually be triggered by the world ----------------------
//
// The resolver is only half the feature. For the whole of this project's
// history the dynamic trigger required `reputation < -40`, and measured, no
// playstyle reached it: a 400-day campaign left the worst reputation in the
// world at -15, and 300 days of deliberately antagonising The Anvil reached
// -23. So a raid could resolve and still never happen — the only one a player
// ever saw was a scripted event on day 26.
//
// Counting raids in a campaign cannot assert this: the rate is deliberately
// low enough to leave the descent affordable, so a short window is luck. So
// the conditions are built here and the tick is run directly.
{
  const store = newStore(31337);
  const s = store.state;
  s.clock.day = 200;
  s.world.lastDiploDay = 0;

  // An aggressive silo, in contact, with no pact.
  const attacker = Object.values(s.world.silos).find((x) => x.disposition?.aggression > BAL.diplomacy.raidAggression);
  if (!attacker) fail('no silo in the world table is aggressive enough to ever raid');
  else {
    attacker.contact = 'radio';
    attacker.status = 'stable';
    attacker.treaties = [];
    attacker.reputation = 0;

    // A fat, softly-held silo: the opportunity path, which is the only one a
    // peaceful player will ever meet.
    //
    // With one squad, deliberately. A silo with *no* soldiers reads
    // `playerPower.military` 0 and passes any threshold, so a fixture without
    // one cannot tell 20 from 40 — and 20 was the value that made this whole
    // path dead, because a single squad of four with pipe guns scores 24 and
    // every real campaign has one by the time it is worth robbing. A fixture
    // that is softer than any silo a player will ever run proves nothing
    // about the thresholds it is meant to be pinning.
    store.dispatchAll(formSquad(s, 'Watch'));
    const sqId = s.military.squadIds[0];
    for (const c of s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20).slice(0, BAL.military.squadMin)) {
      store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: c.id });
    }
    // And the weapons node. `playerPower.military` is soldiers x 4 plus
    // weaponTier x 8, so a squad alone reads 16 and a squad plus Firearms I
    // reads 24 — and 24 is the number that mattered: it is what every
    // autopilot campaign sits at, and it is what a threshold of 20 was
    // silently excluding. Without this line the fixture reads 16, passes
    // either threshold, and cannot tell the broken value from the fixed one.
    store.dispatch({ type: 'RESEARCH_COMPLETE', id: 'firearms_1' });

    const rich = () => {
      const p = playerPower(s);
      return p.economy >= BAL.diplomacy.raidTemptEconomy && p.military <= BAL.diplomacy.raidTemptMilitary;
    };
    for (const f of s.silo.floors) f.excavated = true;
    let slot = 0, floor = 20;
    while (!rich() && floor < 60) {
      placeRoom(s, { type: 'storage_depot', floor, slot, width: 1, level: 1 });
      if (++slot >= BAL.silo.slotsPerFloor) { slot = 0; floor++; }
    }
    if (!rich()) {
      fail('could not build a silo that reads as worth raiding — check playerPower against raidTempt*');
    } else {
      let queued = 0;
      for (let day = 200; day < 900; day++) {
        s.clock.day = day;
        for (const a of diploTick(s)) {
          if (a.type === 'WORLD_EVENT_QUEUE' && a.event?.kind === 'raid') queued++;
          if (a.type === 'DIPLO_TICK') s.world.lastDiploDay = a.day;
        }
      }
      if (!queued) {
        fail(
          `a wealthy, undefended silo next to ${attacker.name} was never raided in 700 days — ` +
          'the dynamic raid trigger is unreachable, which is the state this feature shipped in'
        );
      } else {
        ok(`the world raids a rich, lightly-held silo: ${queued} raids queued over 700 days next to ${attacker.name}`);
      }

      // The other path, pinned separately. A well-defended silo is not an
      // opportunity, so this is the clause that has to carry an aggressive
      // player who has made an enemy — and it is the clause whose threshold
      // measured unreachable at -40.
      //
      // What this pins is the mechanism, not the number: the fixture sets
      // reputation relative to `raidGrudgeReputation`, so it follows the
      // constant wherever it goes. Pinning the *value* would mean asserting
      // that ordinary play reaches it, which needs a campaign, and a
      // stochastic assertion on a rate this deliberately low is either flaky
      // or pins the balance to whatever made the test pass — see the note in
      // test/campaign.mjs where exactly that assertion was removed. The
      // evidence for -20 is the measurement recorded on the constant itself.
      s.research.completed = [...s.research.completed, 'firearms_3'];
      for (const c of s.citizenIds.map((i) => s.citizens[i])
        .filter((c) => c.age >= 20 && c.squadId == null).slice(0, BAL.military.squadMax - BAL.military.squadMin)) {
        store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: c.id });
      }
      if (playerPower(s).military <= BAL.diplomacy.raidTemptMilitary) {
        fail('the grudge fixture is still soft enough to be an opportunity — it cannot isolate the grudge path');
      } else {
        attacker.reputation = BAL.diplomacy.raidGrudgeReputation - 1;
        s.world.lastDiploDay = 0;
        let grudged = 0;
        for (let day = 200; day < 900; day++) {
          s.clock.day = day;
          for (const a of diploTick(s)) {
            if (a.type === 'WORLD_EVENT_QUEUE' && a.event?.kind === 'raid') grudged++;
            if (a.type === 'DIPLO_TICK') s.world.lastDiploDay = a.day;
          }
        }
        if (!grudged) {
          fail(`a defended silo that ${attacker.name} hates was never raided in 700 days — the grudge path is dead`);
        } else {
          ok(`and comes for a defended silo it has a grudge against: ${grudged} over 700 days`);
        }
      }
    }
  }
}

// ---- 11. the hold's five fights actually accumulate -------------------------
//
// An audit found the stage discarding about 85% of the damage it inflicts.
// `applyResolution` builds an *absolute* health from the citizen it can see,
// nothing dispatches between the five fights, and the reducer assigns — so
// five patches each read the same pre-assault health and only the last
// survived. Wounds of 22, 8, 22, 17 and 13 landed as a single write of 87
// against a start of 100. The stage whose whole premise is "five fights on
// one load-out" was being fought by people who healed between floors.
{
  const store = newStore(909);
  const s = store.state;
  s.clock.day = 300;
  s.resources.ammo = 9000;
  const ids = s.citizenIds.filter((i) => s.citizens[i].age >= 20).slice(0, BAL.military.squadMax);
  let g = 0;
  for (const cid of ids) {
    for (const [kind, item] of [['suit', 'suit_3'], ['weapon', 'service_rifle'], ['armor', 'padded_vest']]) {
      const id = 'g' + ++g;
      s.military.gear[id] = { id, item, kind, durability: BAL.gear.durabilityMax, integrity: 60, assignedTo: cid };
      s.citizens[cid].gear = { ...(s.citizens[cid].gear || {}), [kind]: id };
    }
  }
  // A target the squad can actually beat several floors of. Against the
  // hardest silo it loses on floor one, emits a single patch, and the test
  // cannot tell the fixed code from the broken code — which is exactly what
  // it did on the first attempt, staying green under mutation.
  const TARGET = 6;
  s.world.silos[TARGET].conquest = { stage: 'hold', scoutRuns: 2, undermined: true, defenseMult: 0.75 };
  const preHealth = Object.fromEntries(ids.map((i) => [i, s.citizens[i].health]));
  const out = resolveConquestRun(s, { id: 77, band: 'approach', target: TARGET, purpose: 'hold', roster: ids, leaderId: ids[0] });

  const floorsFought = out.journal.filter((l) => /^— Floor /.test(l)).length;
  if (floorsFought < 2) {
    fail(`the hold fixture only fought ${floorsFought} floor(s) — it cannot test whether wounds accumulate across them`);
  }
  const patches = out.actions.filter((a) => a.type === 'CITIZENS_PATCH');
  if (patches.length !== 1) {
    fail(`the hold emitted ${patches.length} health patches, not 1; each reads pre-assault state, so all but the last are discarded`);
  } else {
    ok('the hold emits one cumulative wound patch, not one per floor that overwrites the last');
  }

  // The patch has to be a real wound, end to end.
  const drops = patches.flatMap((p) => p.patches).map((q) => preHealth[q.id] - q.health);
  const worst = drops.length ? Math.round(Math.max(...drops)) : 0;
  if (!(worst > 0)) {
    fail(`${floorsFought} floors of fighting left the squad at full health — no wound reached the patch`);
  } else {
    ok(`and it is a real wound: worst ${worst} health over ${floorsFought} floors`);
  }

  // Now the arithmetic, exactly, because the total above cannot prove it.
  //
  // This is the correction to a first attempt at this assertion. It bounded
  // the accumulated drop by `survivorHealthLoss[1]` (34) on the reasoning
  // that no single floor could exceed it — but combat.js:217 computes
  // `rng.int(8,34) * (win ? 0.7 : 1.2) * traitMod(injuryTaken)`, so one bad
  // floor against a frail soldier reaches 61. Measured: the last-floor-wins
  // mutation produced a drop of 45 and sailed past a ceiling of 34. A bound
  // of 61 against a clean reading of 66 is four points of margin, which is
  // not a test either.
  //
  // So the accumulation is pinned directly, on wounds we choose. Three floors
  // read the same pre-assault health of 100 — which is precisely the
  // situation `accumulate` exists for, since nothing dispatches between the
  // fights — and report 80, 85 and 90. That is 20 + 15 + 10 of damage, and
  // the citizen must finish on 55. Last-floor-wins finishes on 90.
  {
    const fake = { citizens: { z: { id: 'z', health: 100, radiation: 0 } } };
    const hurt = new Map();
    for (const h of [80, 85, 90]) accumulate(hurt, [{ id: 'z', health: h }], fake);
    const got = hurt.get('z')?.health;
    if (got !== 55) {
      fail(
        `three floors wounding 20, 15 and 10 off the same pre-assault reading of 100 left the citizen on ` +
        `${got}, not 55 — the floors overwrite instead of accumulating`
      );
    } else {
      ok('and the floors accumulate exactly: 20 + 15 + 10 off 100 leaves 55, not 90');
    }
  }

  // One victory bonus for the assault, not one per floor. Five floors used to
  // pay `order.victoryBonus` five times — +20 Order in a single action stream.
  const vic = out.actions.filter((a) => a.type === 'ORDER_DELTA' && a.amount === BAL.order.victoryBonus);
  if (vic.length > 1) fail(`one assault paid ${vic.length} victory bonuses (${vic.length * BAL.order.victoryBonus} Order)`);
  else ok(`an assault pays at most one victory bonus (${vic.length})`);
}

// ---- 12. a conquest run costs what going outside costs -----------------------
//
// `EXPEDITION_RESOLVE` reads `a.suitIntegrity ?? 100` and `a.radiation || 0`.
// An action that omits them does not leave suits and doses alone — it writes
// every suit back to full and everybody's dose to nothing. Measured before
// the fix, on the same band and the same days: a salvage run came home with
// suits at 1.9 and 202 rad to decontaminate; a conquest run came home with
// suits at 100 and no dose. That made a conquest sortie a free suit
// refurbisher that strictly dominated the salvage run it borrows its band
// from, and the stages stay put on failure, so it could be cycled for ever.
{
  const store = newStore(515);
  const s = store.state;
  s.clock.day = 200;
  const ids = s.citizenIds.filter((i) => s.citizens[i].age >= 20).slice(0, BAL.military.squadMin);
  let g = 0;
  for (const cid of ids) {
    const id = 'g' + ++g;
    s.military.gear[id] = { id, item: 'suit_2', kind: 'suit', durability: BAL.gear.durabilityMax, integrity: 40, assignedTo: cid };
    s.citizens[cid].gear = { suit: id };
  }
  const out = resolveConquestRun(s, { id: 91, band: 'approach', target: 6, purpose: 'scout', roster: ids, leaderId: ids[0] });
  const res = out.actions.find((a) => a.type === 'EXPEDITION_RESOLVE');
  if (!(res.suitIntegrity < 40)) {
    fail(`a conquest run returned suits at ${res.suitIntegrity} from a start of 40 — twelve days outside cost them nothing`);
  } else if (!(res.radiation > 0)) {
    fail('a conquest run returned a dose of zero after twelve days on the surface');
  } else {
    ok(`a conquest run wears suits and carries a dose home: 40 → ${res.suitIntegrity.toFixed(1)}, ${res.radiation} rad`);
  }
}

// ---- 13. one run at a time, and a silo is taken once -------------------------
//
// Two squads sent at the same silo both froze the same `purpose` and both read
// the same pre-dispatch state. Two clean scouts both wrote `scoutRuns: 1` and
// the ladder could not be finished; two won holds both dispatched
// `SATELLITE_ADD`, and because the Dominion ending counts
// `world.satellites.length`, three silos taken twice read as six and fired an
// ending nobody had earned. Reachable by ordinary clicking.
{
  const store = newStore(0x1234);
  const s = store.state;
  const TARGET = 6;
  for (const f of s.silo.floors) f.excavated = true;
  placeRoom(s, { type: 'generator_hall', floor: 7, slot: 0, width: 3, level: 3 });
  placeRoom(s, { type: 'airlock', floor: 8, slot: 0, width: 3, level: 3 });
  store.dispatch({ type: 'RESEARCH_COMPLETE', id: 'breaching_charges' });
  store.dispatchAll(autoAssign(s));
  new Game(store).runDays(3);
  for (const k of ['food', 'water', 'ammo', 'meds']) s.resources[k] = 9000;
  for (let n = 0; n < 2; n++) store.dispatchAll(formSquad(s, `Column ${n + 1}`));
  const adults = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
  let k = 0;
  for (const sqId of s.military.squadIds) {
    for (let i = 0; i < BAL.military.squadMin; i++) if (adults[k]) store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: adults[k++].id });
  }
  let g = 0;
  for (const sqId of s.military.squadIds) {
    for (const cid of s.military.squads[sqId].members) {
      for (const [kind, item] of [['suit', 'suit_4'], ['weapon', 'mag_rifle'], ['armor', 'composite_rig']]) {
        const id = 'g' + ++g;
        s.military.gear[id] = { id, item, kind, durability: BAL.gear.durabilityMax, assignedTo: cid };
        s.citizens[cid].gear = { ...(s.citizens[cid].gear || {}), [kind]: id };
      }
    }
  }
  const [a, b] = s.military.squadIds;
  store.dispatchAll(launchConquest(s, a, TARGET));
  const second = launchConquest(s, b, TARGET);
  const inFlight = s.expeditions.active.filter((e) => e.target === TARGET && e.purpose !== 'salvage').length;
  if (second.length || inFlight > 1) {
    fail(`two squads are in flight against the same silo (${inFlight}) — their results overwrite each other`);
  } else {
    ok('a second squad cannot be sent at a silo that already has a run in flight');
  }

  // And the reducer refuses a duplicate even if something else finds a way.
  store.dispatch({ type: 'SATELLITE_ADD', siloId: TARGET });
  store.dispatch({ type: 'SATELLITE_ADD', siloId: TARGET });
  const dupes = s.world.satellites.filter((x) => x.siloId === TARGET).length;
  if (dupes !== 1) fail(`world.satellites carries ${dupes} entries for silo ${TARGET}`);
  else ok('a silo can only be added to the satellite list once, however it gets there');

  // A revolt puts the ladder back to the bottom, so it can be retaken. Left
  // on 'held' the panel read "Already taken." while the button still sent
  // squads on a stage with no branch — twelve days and a supply load, for ever.
  // Put the silo in the state a won hold leaves it in — that is the state the
  // bug needs. Dispatching SATELLITE_ADD alone leaves `conquest.stage` on
  // 'scout', so the revolt has nothing to reset and the test passes whether
  // or not the reset exists.
  store.dispatch({ type: 'CONQUEST_PATCH', siloId: TARGET, patch: { stage: 'held' } });
  store.dispatch({ type: 'SATELLITE_REVOLT', siloId: TARGET });
  const after = conquestState(s, TARGET);
  const gate = canLaunchRun(s, TARGET);
  if (after.stage === 'held' || (!gate.ok && /already/i.test(gate.reason || ''))) {
    fail(`a revolted silo cannot be retaken (stage=${after.stage}, gate="${gate.reason}")`);
  } else {
    ok(`a silo that throws you out can be taken again (stage back to ${after.stage ?? 'scout'})`);
  }
}

// ---- 14. taking a silo is worth something --------------------------------
//
// `resolveRun` shipped with no loot pipeline at all: five sorties and a month
// of fighting returned the satellite stream and nothing else. A design review
// measured it against salvage on the same band with the same squad over 330
// days — +950 stores and *zero* artifacts, against +4,257 and 25 — and since
// eleven of the forty-eight research nodes and all three endings are
// artifact-gated, that is not a weaker option but a strictly dominated one.
//
// Conquest is not meant to out-earn salvage. It is meant to pay for different
// things: one large sack off the target's own `power.economy`, a shot at what
// its `power.science` says is in the archive, and then a permanent share. So
// what is asserted is that it pays *at all*, and that the world table's
// columns are what decide how much.
{
  const rich = { id: 91, name: 'Rich', power: { military: 20, economy: 95, science: 20 } };
  const poor = { id: 92, name: 'Poor', power: { military: 20, economy: 20, science: 20 } };
  const clever = { id: 93, name: 'Clever', power: { military: 20, economy: 50, science: 98 } };
  const dull = { id: 94, name: 'Dull', power: { military: 20, economy: 50, science: 5 } };

  const run = (target, seed) => {
    const store = newStore(seed);
    const s = store.state;
    s.clock.day = 300;
    s.resources.ammo = 9000;
    s.world.silos[target.id] = { ...target, contact: 'radio', status: 'stable', treaties: [], reputation: 0 };
    s.world.silos[target.id].conquest = { stage: 'hold', scoutRuns: 2, undermined: true, defenseMult: 0.75 };
    const ids = s.citizenIds.filter((i) => s.citizens[i].age >= 20).slice(0, BAL.military.squadMax);
    let g = 0;
    for (const cid of ids) {
      for (const [kind, item] of [['suit', 'suit_4'], ['weapon', 'mag_rifle'], ['armor', 'composite_rig']]) {
        const id = 'g' + ++g;
        s.military.gear[id] = { id, item, kind, durability: BAL.gear.durabilityMax, assignedTo: cid };
        s.citizens[cid].gear = { ...(s.citizens[cid].gear || {}), [kind]: id };
      }
    }
    return resolveConquestRun(s, { id: 5, band: 'approach', target: target.id, purpose: 'hold', roster: ids, leaderId: ids[0] });
  };
  const stores = (o) => Object.values(o.loot || {}).reduce((a, b) => a + b, 0);
  const arts = (seedRange, target) => {
    let n = 0;
    for (let seed = 1; seed <= seedRange; seed++) n += Object.keys(run(target, seed).artifacts || {}).length;
    return n;
  };

  // Ratios alone are tautologies here, and this section learned that the hard
  // way twice. `gotRich > gotPoor * 2` compares two numbers that both scale
  // off `sack.perEconomy`, so rich/poor is 95/20 for *every* value of it: with
  // `perEconomy` cut from 11 to 0.2 the whole sack fell to 12 stores across
  // seven resources and the ratio test still printed a tick. Same for the
  // artifact margin under `artifactChancePerScience` at 0.0002.
  //
  // So each ratio now sits behind an absolute floor that is not derived from
  // the constant it is meant to police. The magnitudes come from the design
  // review that measured a mature silo producing 242-293 stores a day: a sack
  // worth less than a single day of what the silo makes anyway is not the
  // "one large sack" this feature is sold on, whatever it is worth relative
  // to a poorer target. Measured today: 679 rich, 143 poor, 20 artifacts
  // against 0 over 12 seeds.
  const SACK_WORTH_THE_ASSAULT = 300;
  const ARCHIVE_WORTH_THE_TRIP = 6;

  const gotRich = stores(run(rich, 7));
  const gotPoor = stores(run(poor, 7));
  if (!gotRich) fail('taking a silo returned no stores at all — conquest still pays nothing');
  else if (!(gotRich >= SACK_WORTH_THE_ASSAULT)) {
    fail(
      `sacking the richest silo in the table returned ${gotRich} stores — under a day of the silo's own ` +
      `production, so five sorties and a month of walking bought nothing`
    );
  } else if (!(gotRich > gotPoor * 2)) fail(`a rich silo paid ${gotRich} and a poor one ${gotPoor} — economy decides nothing`);
  else ok(`sacking a silo pays off its economy: ${gotRich} stores from a rich one, ${gotPoor} from a poor one`);

  const cleverArts = arts(12, clever);
  const dullArts = arts(12, dull);
  // A margin, not `>`. With science neutered to a constant the two targets
  // still differ by a coin flip — the streams are keyed on the silo id — so a
  // bare `>` passed under mutation. Measured, 98 against 5 is 25 to 1.
  if (!cleverArts) fail('a high-science silo yielded no artifacts over 12 seeds — the archive is empty');
  else if (!(cleverArts >= ARCHIVE_WORTH_THE_TRIP)) {
    fail(
      `the best archive in the table yielded ${cleverArts} artifacts over 12 seeds — a rounding error against ` +
      'the 25 salvage returns in the same span, so the archive is not a reason to take a silo'
    );
  } else if (!(cleverArts >= dullArts * 3)) fail(`science barely decides anything: ${cleverArts} artifacts vs ${dullArts}`);
  else ok(`and its archive off its science: ${cleverArts} artifacts against ${dullArts} over 12 seeds`);
}

// ---- 15. preparation decides, and so does the target ------------------------
//
// `garrisonForce` scaled with the target and nothing else, so the hardest
// silo in the game was a fixed ceiling — 95 x 6 x 0.75 = 428 — while a
// party's force has no ceiling at all. Measured breach wins out of 25 against
// military 95: four green troopers 0, eight green 8, four veterans 17, eight
// veterans 25. Past about 430 of force the world table's military column
// decided nothing, and it is the column the whole diplomacy screen is built
// on. What flattened it was training, not headcount — four veterans out-fight
// eight recruits, which is right, and then out-fought the game.
//
// A garrison now answers the force at its door, sub-linearly, so bringing
// more is still worth doing. What is asserted is that *both* dimensions
// still decide something: the hardest silo must not fall to a maximum party
// every time, and it must not be immune to one either.
{
  const attempt = (n, trained, military, seed) => {
    const store = newStore(seed);
    const s = store.state;
    s.clock.day = 300;
    s.resources.ammo = 9000;
    const ids = s.citizenIds.filter((i) => s.citizens[i].age >= 20).slice(0, n);
    let g = 0;
    for (const cid of ids) {
      const c = s.citizens[cid];
      if (trained) c.skills.combat = 45;
      for (const [kind, item] of [['suit', 'suit_4'], ['weapon', 'mag_rifle'], ['armor', 'composite_rig']]) {
        const id = 'g' + ++g;
        s.military.gear[id] = { id, item, kind, durability: BAL.gear.durabilityMax, assignedTo: cid };
        c.gear = { ...(c.gear || {}), [kind]: id };
      }
    }
    s.world.silos[6] = {
      ...s.world.silos[6],
      power: { military, economy: 60, science: 40 },
      contact: 'radio', status: 'stable',
      conquest: { stage: 'breach', scoutRuns: 2, undermined: true, defenseMult: 0.75 },
    };
    const out = resolveConquestRun(s, { id: 1, band: 'approach', target: 6, purpose: 'breach', roster: ids, leaderId: ids[0] });
    return out.actions.some((a) => a.type === 'CONQUEST_PATCH' && a.patch?.stage === 'hold');
  };
  const rate = (n, trained, military) => {
    let w = 0;
    for (let seed = 1; seed <= 25; seed++) if (attempt(n, trained, military, seed)) w++;
    return w;
  };

  const best = rate(BAL.military.squadMax, true, 95);
  const green = rate(BAL.military.squadMax, false, 95);
  const bestSoft = rate(BAL.military.squadMax, true, 20);

  if (best >= 25) {
    fail(`a maximum party breached the hardest silo ${best}/25 times — preparation has erased the target's military rating`);
  } else if (best < 8) {
    fail(`a maximum party breached the hardest silo only ${best}/25 times — it is shut, not hard`);
  } else if (!(bestSoft > best)) {
    fail(`the softest and hardest silos play the same to a maximum party (${bestSoft} vs ${best})`);
  } else if (!(best > green + 5)) {
    fail(`training the same party changes little against the hardest silo (${green} green, ${best} trained)`);
  } else {
    ok(`the hardest silo answers preparation without being erased by it: ${green}/25 green, ${best}/25 veteran, ${bestSoft}/25 against the softest`);
  }
}

// ---- 16. holding silos costs something ---------------------------------------
//
// The radio panel has always said "Two is comfortable. Five will break you."
// It was the opposite: each garrisoned satellite was +2.5 Order for the squad
// and -1 for the occupation, a net +1.5 a day, and a design review measured
// six satellites running at Order 77 where none at all ran at 45. Dominion
// made a silo *more* stable.
//
// The cause was one squad counted twice. `world.tickSatellites` counts idle
// garrison squads as holding satellites; `military.simulateDay` paid every
// garrison squad the home-presence bonus regardless. A squad cannot both
// reassure people in the corridors and occupy somebody else's silo.
{
  const orderAfter = (satellites) => {
    const store = newStore(0x1234);
    const s = store.state;
    const game = new Game(store);
    store.dispatchAll(autoAssign(s));
    game.runDays(20);
    const adults = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
    let k = 0;
    for (let i = 0; i < satellites; i++) {
      store.dispatchAll(formSquad(s, `Column ${i + 1}`));
      const id = s.military.squadIds[i];
      for (let m = 0; m < BAL.military.squadMin; m++) {
        if (adults[k]) store.dispatch({ type: 'SQUAD_MEMBER', squadId: id, citizenId: adults[k++].id });
      }
    }
    for (const x of Object.values(s.world.silos).filter((x) => x.id !== 12).slice(0, satellites)) {
      store.dispatch({ type: 'SATELLITE_ADD', siloId: x.id });
    }
    const before = s.order.value;
    game.runDays(60);
    return { drift: s.order.value - before, end: s.order.value };
  };

  const none = orderAfter(0);
  const few = orderAfter(2);
  const many = orderAfter(6);

  if (few.drift >= none.drift) {
    fail(`holding two silos left Order better off than holding none (${few.drift.toFixed(1)} vs ${none.drift.toFixed(1)}) — occupation is free`);
  } else if (many.drift >= few.drift) {
    fail(`holding six silos cost no more Order than holding two (${many.drift.toFixed(1)} vs ${few.drift.toFixed(1)})`);
  } else if (!(many.end < BAL.order.uprisingThreshold)) {
    fail(`six occupations left Order at ${many.end.toFixed(1)}, above the uprising line — "five will break you" is still not true`);
  } else {
    ok(
      `occupation costs Order and scales: none ${none.drift.toFixed(1)}, two ${few.drift.toFixed(1)}, ` +
      `six ${many.drift.toFixed(1)} over 60 days, ending at ${many.end.toFixed(1)} against an uprising line of ${BAL.order.uprisingThreshold}`
    );
  }
}

// ---- 17. every room the game has, the art tool knows about ------------------
//
// `heat_exchange` was added to the game and never to `tools/art/rooms.mjs`,
// so the atlas carried 28 frames for 29 room types and the Heat Exchange fell
// through to the procedural tile everywhere it appeared. Nothing failed —
// that fallback is deliberate and works — which is exactly why it went
// unnoticed for as long as it did.
//
// Checked against the source rather than against a copy of the list, so
// adding a room to data/rooms.js and forgetting the art is a red suite rather
// than a quiet downgrade.
{
  const art = readSource('../tools/art/rooms.mjs');
  const ids = art.match(/export const ROOM_IDS = \[([\s\S]*?)\];/);
  if (!ids) {
    fail('could not find ROOM_IDS in tools/art/rooms.mjs — this check has gone stale');
  } else {
    const drawn = new Set([...ids[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]));
    const missing = ROOM_LIST.map((r) => r.id).filter((id) => !drawn.has(id));
    const extra = [...drawn].filter((id) => !ROOM_LIST.some((r) => r.id === id));
    if (missing.length) {
      fail(`the art tool has no drawing for ${missing.join(', ')} — those rooms fall back to the procedural tile`);
    } else if (extra.length) {
      fail(`the art tool draws ${extra.join(', ')}, which are not room types any more`);
    } else {
      ok(`all ${ROOM_LIST.length} room types have art in the atlas`);
    }
  }
}

// ---- 7. migrations write what they promise ----------------------------------
{
  const s = createNewGame({ seed: 9, now: 1 });
  // Look like an old save: no `found`, damaged deep floors, short floor array.
  for (const r of Object.values(s.silo.rooms)) delete r.found;
  s.silo.floors.length = 92;
  for (const f of s.silo.floors) { if (f.n <= 60) { f.excavated = true; f.shored = false; } }
  s.silo.floors[59].integrity = 30; // two of the old partial collapses
  // And a rack of gear from before per-item stats, loot, or durability that
  // moved: three records in the shapes a save can really be carrying.
  s.military.gear.old1 = { id: 'old1', item: 'service_rifle', assignedTo: null };
  s.military.gear.old2 = { id: 'old2', item: 'suit_2', durability: 100, assignedTo: null };
  s.military.gear.old3 = { id: 'old3', item: 'mag_rifle', durability: 71, integrity: 100, assignedTo: null };
  // And no doctrine block at all, on a silo that has plainly been to the deep.
  delete s.doctrine;
  s.expeditions.history = [{ id: 1, band: 'near' }, { id: 2, band: 'deep' }, { id: 3, band: 'mid' }];

  let state = s;
  for (let v = 10; v < SCHEMA_VERSION; v++) if (MIGRATIONS[v]) state = MIGRATIONS[v](state) || state;

  const problems = [];
  {
    // The gear step. `loot` is new and every existing piece was made at a
    // bench; `durability` and `integrity` are backfilled because the code that
    // now reads them does arithmetic with them — an undefined durability makes
    // `unitPower`'s wear term NaN, which propagates into the combat ratio and
    // out into an outcome lookup that finds nothing, and an undefined
    // integrity is silently excluded from the Armory's repair queue for ever
    // (`undefined < 100` is false).
    const g = state.military.gear;
    if (g.old1.loot !== false || g.old2.loot !== false) problems.push('gear missing `loot: false`');
    if (g.old1.durability !== BAL.gear.durabilityMax) problems.push(`old1 durability ${g.old1.durability}`);
    if (g.old1.integrity !== BAL.gear.suit.integrityMax) problems.push(`old1 integrity ${g.old1.integrity}`);
    if (g.old2.integrity !== BAL.gear.suit.integrityMax) problems.push(`old2 integrity ${g.old2.integrity}`);
    // And it must not overwrite a value the save already had.
    if (g.old3.durability !== 71) problems.push(`a rifle at 71 durability was reset to ${g.old3.durability}`);
    // The stats themselves are code, not save data, so a migrated piece must
    // arrive carrying them without the save having said anything. What the
    // *value* should be is §40's question, not this one.
    if (!Number.isFinite(getItem(g.old3.item)?.stats?.power)) {
      problems.push('a migrated Mag Rifle came back with no power stat at all');
    }
  }
  {
    // The doctrine step, and specifically the frontier.
    //
    // Commendations only pay for a run at or beyond the deepest tier the silo
    // has come back from, and a save from before this feature says nothing
    // about that. Defaulting it to 0 would hand a day-600 veteran silo full
    // doctrine for pottering around the near ruins — exactly the farm the rule
    // exists to close. It is recovered from expedition history instead, which
    // is capped at 30 entries and so is only a lower bound: being wrong low
    // costs one band the silo had already outgrown and self-corrects on the
    // next real run, where being wrong at 0 has no such ceiling.
    const d = state.doctrine;
    if (!d) problems.push('no doctrine block after migrating');
    else {
      if (d.points !== 0 || d.earned !== 0 || d.taken.length) problems.push('migrated silo did not start the tree empty');
      if (d.frontier !== 3) {
        problems.push(`a silo with a deep run in its history migrated to frontier ${d.frontier}, not 3`);
      }
    }
  }
  if (state.silo.floors.length !== BAL.silo.totalFloors) problems.push(`floors ${state.silo.floors.length}`);
  if (!Object.values(state.silo.rooms).every((r) => r.found === false)) problems.push('rooms missing `found: false`');
  if (!state.silo.floors.every((f) => f.integrity === BAL.silo.condition.start)) {
    const bad = state.silo.floors.filter((f) => f.integrity !== BAL.silo.condition.start);
    problems.push(`${bad.length} floors not restored to sound (worst ${Math.min(...bad.map((f) => f.integrity))})`);
  }
  if (!state.silo.floors.filter((f) => f.excavated).every((f) => f.shored === true)) {
    problems.push('an excavated floor came back unshored — the player paid for that shoring');
  }
  if (problems.length) fail(`migrating a v10 save left: ${problems.join('; ')}`);
  else ok(`a v10 save migrates to v${SCHEMA_VERSION}: 144 floors, all sound, all shored, every room ` +
    'commissioned, every piece of gear stamped built-not-found and given a condition it can be worn down from');

  // Re-running must not corrupt: a save can be migrated more than once.
  const before = JSON.stringify(state);
  for (let v = 10; v < SCHEMA_VERSION; v++) if (MIGRATIONS[v]) state = MIGRATIONS[v](state) || state;
  if (JSON.stringify(state) !== before) fail('re-running the migration chain changed the state');
  else ok('running the whole chain a second time is a no-op');
}

// ---- 18. a silo you have taken is not a silo that raids you -----------------
//
// The raid pass skipped collapsed silos and treaty partners and nothing else,
// so a conquered silo kept its aggression and its grudge and went on putting
// parties on your airlock. Measured before the fix: The Anvil, garrisoned and
// contented at satellite order 92.6, robbed its owner on day 51.
//
// It looked covered. `SATELLITE_ADD` writes `status: 'satellite'` — but
// `world.js` recomputes `status` from stability for every silo that is not
// collapsed and overwrites it on the next world day, so that write is dead.
// `contact` is the field that survives. Both halves are asserted here,
// because a test that only checked the skip would stay green if the skip
// moved back onto the field that gets overwritten.
{
  const raidsAgainst = (mutate) => {
    const store = newStore(31337);
    const s = store.state;
    const silo = s.world.silos[5];
    silo.contact = 'radio';
    silo.reputation = BAL.diplomacy.raidGrudgeReputation - 50;
    // A crewed squad, because nobody raids a silo that cannot answer the door
    // — see the gate in sim/diplomacy.js. This fixture is about the conquest
    // clause, not about that gate, so it gives the silo a garrison and holds
    // the rest of the question still.
    s.military.squads[1] = { id: 1, name: 'A', members: s.citizenIds.slice(0, 4), leaderId: s.citizenIds[0], deployed: false, assignment: 'garrison' };
    s.military.squadIds = [1];
    silo.treaties = [];
    mutate(s, silo);
    let queued = 0;
    for (let d = 0; d < 400; d++) {
      s.clock.day = d;
      for (const a of diploTick(s)) {
        if (a.type === 'WORLD_EVENT_QUEUE' && a.event?.kind === 'raid' && a.event.siloId === 5) queued++;
      }
    }
    return queued;
  };

  const hostile = raidsAgainst(() => {});
  const taken = raidsAgainst((s, silo) => {
    silo.contact = 'satellite';
    s.world.satellites = [{ siloId: 5, order: 90 }];
  });

  if (!hostile) {
    fail('the fixture never produced a raid at all, so it cannot show that conquest stops one');
  } else if (taken) {
    fail(`a silo you have conquered sent ${taken} raiding parties at you over 400 days`);
  } else {
    ok(`a conquered silo stops raiding you: ${hostile} raids over 400 days as a neighbour, 0 as a holding`);
  }

  // And the dead write is still dead, which is why the skip must not use it.
  {
    const store = newStore(31337);
    const s = store.state;
    store.dispatch({ type: 'SATELLITE_ADD', siloId: 5, order: BAL.conquest.conqueredStartOrder });
    const afterAdd = s.world.silos[5].status;
    store.dispatchAll(worldDay(s));
    if (afterAdd === 'satellite' && s.world.silos[5].status === 'satellite') {
      ok('silo.status survives a world day as "satellite" — the raid skip could safely read it');
    } else {
      ok(`silo.status is overwritten by the world tick ("${afterAdd}" -> "${s.world.silos[5].status}"), so contact is the field to read`);
    }
  }
}

// ---- 19. a holding that collapses stops being a holding ---------------------
//
// Nothing removed a satellite from `world.satellites` when its silo collapsed,
// so `tickSatellites` went on paying yield off a dead silo's economy, went on
// ticking its order, and it went on counting toward `dominionSilosRequired` —
// the ending could be held open by silos that had stopped transmitting.
{
  const store = newStore(4711);
  const s = store.state;
  store.dispatch({ type: 'SATELLITE_ADD', siloId: 16, order: BAL.conquest.conqueredStartOrder });
  if (s.world.satellites.length !== 1) fail('SATELLITE_ADD did not record a holding');

  // Drive it under the collapse line. Stability chases a target rather than
  // holding whatever it is set to, so zeroing it alone just lets it drift
  // back up — the target has to be zero as well, which is a silo with no
  // economy, no people and nothing but soldiers.
  Object.assign(s.world.silos[16].power, { stability: 0, economy: 0, population: 0, military: 100 });
  store.dispatchAll(worldDay(s));

  if (s.world.satellites.some((x) => x.siloId === 16)) {
    fail('a satellite whose silo collapsed is still in world.satellites, still paying yield and still counting toward Dominion');
  } else if (s.world.silos[16].status !== 'collapsed') {
    fail(`the fixture did not actually collapse the silo (status "${s.world.silos[16].status}")`);
  } else {
    ok('a satellite whose silo collapses is dropped from the holdings, and says so in the log');
  }

  const said = s.log.some((e) => /gone quiet with your garrison/.test(e.text || ''));
  if (!said) fail('losing a holding to a collapse was not reported to the player');

  // A collapse is not a revolt: the silo is not left "hostile and struggling",
  // because the collapse patch already said what it is.
  if (s.world.silos[16].contact === 'hostile') {
    fail('a collapsed silo was left marked hostile — SATELLITE_REVOLT overwrote the collapse');
  }
}

// ---- 20. the launch gate counts people, not squad records -------------------
//
// `canLaunchRun` is what actually stops a squad going out — `canAdvance` only
// answers whether a stage is finished — and it counted
// `squadIds.filter(id => !deployed)`. `SQUAD_CREATE` makes a squad with
// `members: []`, so the hardest requirement in the game was cleared by
// pressing New Squad twice and crewing neither.
//
// test/conquest.mjs covers the `canAdvance` half of this. This is the other
// half, and it is asserted separately because the two functions had already
// drifted apart once.
{
  const store = newStore(0x1234);
  const s = store.state;
  const TARGET = 6;
  store.dispatch({ type: 'RESEARCH_COMPLETE', id: 'breaching_charges' });
  store.dispatch({ type: 'CONQUEST_PATCH', siloId: TARGET, patch: { stage: 'breach', scoutRuns: 2, undermined: true } });

  for (let i = 0; i < BAL.conquest.breachSquadsRequired; i++) {
    store.dispatch({ type: 'SQUAD_CREATE', name: `Paper ${i + 1}` });
  }
  const paper = canLaunchRun(s, TARGET);
  if (paper.ok) {
    fail(`canLaunchRun let a squad set out on the breach with ${BAL.conquest.breachSquadsRequired} empty squads`);
  } else {
    ok(`the launch gate counts people: "${paper.reason}"`);
  }

  const crew = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
  let next = 0;
  for (const sqId of s.military.squadIds) {
    for (let i = 0; i < BAL.military.squadMin; i++) {
      const c = crew[next++];
      if (c) store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: c.id });
    }
  }
  // And armed. The breach also asks what the party is carrying now — see
  // `breachPierce` — and this fixture is about the headcount clause, so it
  // hands out carbines and holds the rest of the question still.
  for (const sqId of s.military.squadIds) {
    for (const cid of s.military.squads[sqId].members) {
      const gid = `carbine_${cid}`;
      s.military.gear[gid] = {
        id: gid, item: 'breaching_carbine', kind: 'weapon',
        durability: 100, integrity: 100, assignedTo: cid,
      };
      s.citizens[cid].gear = { ...(s.citizens[cid].gear || {}), weapon: gid };
    }
  }
  const crewed = canLaunchRun(s, TARGET);
  if (!crewed.ok) fail(`crewing and arming the squads did not open the breach (${crewed.reason})`);
  else ok('and opens once they are crewed');
}

// ---- 21. the salvage path accumulates its wounds too ------------------------
//
// The hold stage was fixed for this and the path that runs a hundred times as
// often was not. `applyResolution` builds an absolute health from the citizen
// it can see, nothing dispatches between a run's encounters, and the reducer
// assigns — so two fights in one expedition both read the same pre-run health
// and the later patch overwrote the earlier. Measured on the deep band: 48
// points of wounds landing as 35, and 47 as 24. Radiation was worse, because
// the second patch's dose is computed off the original reading, so the first
// fight's dose was dropped rather than reduced.
//
// One patch per run is the shape that proves it; §11 pins the arithmetic.
{
  let checked = 0;
  let worst = null;
  for (let seed = 1; seed <= 40 && !worst; seed++) {
    const store = newStore(seed);
    const s = store.state;
    s.clock.day = 300;
    const ids = s.citizenIds.filter((i) => s.citizens[i].age >= 20).slice(0, BAL.military.squadMax);
    let g = 0;
    for (const cid of ids) {
      for (const [kind, item] of [['suit', 'suit_4'], ['weapon', 'mag_rifle'], ['armor', 'composite_rig']]) {
        const id = 'g' + ++g;
        s.military.gear[id] = { id, item, kind, durability: BAL.gear.durabilityMax, assignedTo: cid };
        s.citizens[cid].gear = { ...(s.citizens[cid].gear || {}), [kind]: id };
      }
    }
    const out = resolveExpedition(s, {
      id: 900 + seed, squadId: 1, band: 'deep', purpose: 'salvage', target: null,
      launchDay: 300, returnDay: 300, roster: ids, leaderId: ids[0], resolved: false,
    });
    const fights = out.journal.filter((l) => /Contact|ambush|attack/i.test(l)).length;
    const patches = out.actions.filter((a) => a.type === 'CITIZENS_PATCH');
    if (patches.length > 1) worst = { seed, n: patches.length, fights };
    if (patches.length) checked++;
  }
  if (worst) {
    fail(
      `expedition on seed ${worst.seed} emitted ${worst.n} health patches; each reads pre-run state, so all but ` +
      'the last are discarded and most of the run\'s damage never lands'
    );
  } else if (!checked) {
    fail('no expedition over 40 seeds wounded anybody, so this check proved nothing');
  } else {
    ok(`a salvage run emits one cumulative wound patch, never one per fight (${checked} of 40 seeds wounded somebody)`);
  }
}

// ---- 22. the raid tells the player the odds, and they are the real odds -----
//
// The directive counted heads — "4 people are standing to meet them" — which
// reads as sufficiency, and against a Warband four defenders win 3 of 40. A
// forecast that did not track the resolver would be worse than none, so the
// two ends of the measured table are pinned here.
{
  const manned = (seed, n, weapon) => {
    const store = newStore(seed);
    const s = store.state;
    s.clock.day = 200;
    s.resources.ammo = 5000;
    store.dispatchAll(formSquad(s, 'Watch'));
    const sqId = s.military.squadIds[0];
    const adults = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
    let g = 0;
    for (let i = 0; i < n; i++) {
      const c = adults[i];
      if (!c) continue;
      store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: c.id });
      if (weapon) {
        const id = 'g' + ++g;
        s.military.gear[id] = { id, item: weapon, kind: 'weapon', durability: BAL.gear.durabilityMax, assignedTo: c.id };
        s.citizens[c.id].gear = { ...(s.citizens[c.id].gear || {}), weapon: id };
      }
    }
    return s;
  };

  // Each factor on its own, because varying both at once proves neither.
  //
  // The first version of this compared four unarmed against a Warband with
  // eight armed against Scrappers and asserted the ratios were far apart.
  // They were — under every mutation too. Replacing the enemy with a constant
  // 50 still passed, because the kit differed; replacing `unitPower` with a
  // flat 5 a head also passed, because the band differed. Two variables, one
  // comparison, nothing pinned. This is the same confound §14 was rebuilt for.

  // Band decides, with the defenders held fixed.
  const vsScrappers = raid.forecast(manned(5, 4, 'service_rifle'), 0.2);
  const vsWarband = raid.forecast(manned(5, 4, 'service_rifle'), 0.95);
  if (!(vsScrappers.ratio > vsWarband.ratio * 3)) {
    fail(
      `the same four defenders rate ${vsScrappers.ratio.toFixed(2)} against Scrappers and ` +
      `${vsWarband.ratio.toFixed(2)} against a Warband — who is at the door decides nothing`
    );
  } else {
    ok(`the forecast reads the band: ${vsScrappers.ratio.toFixed(2)} against Scrappers, ${vsWarband.ratio.toFixed(2)} against a Warband`);
  }

  // Kit decides, with the band held fixed.
  const bare = raid.forecast(manned(5, 4, null), 0.4);
  const armed = raid.forecast(manned(5, 4, 'service_rifle'), 0.4);
  if (!(armed.ratio > bare.ratio * 1.5)) {
    fail(
      `four people rate ${bare.ratio.toFixed(2)} unarmed and ${armed.ratio.toFixed(2)} with rifles ` +
      'against the same band — what they are carrying decides nothing'
    );
  } else {
    ok(`and reads the kit: ${bare.ratio.toFixed(2)} unarmed against ${armed.ratio.toFixed(2)} with rifles`);
  }

  // And the verdicts must actually differ across that range.
  if (vsWarband.verdict === vsScrappers.verdict) {
    fail(`a rout and a formality get the same verdict: "${vsWarband.verdict}"`);
  } else {
    ok('and puts them in different words');
  }

  // And it must not touch the state it is reading.
  //
  // Two earlier versions of this assertion were untestable. The first fired
  // the forecast at a bare silo, where `defenders` returns nothing and the
  // function exits before it touches a citizen. The second crewed the silo
  // but compared *raid outcomes* — a lossy channel, since combat buckets its
  // result and a two-point morale drop across six people does not flip a
  // band. So a mutation that had the forecast decrement everyone's morale
  // survived both.
  //
  // The property worth pinning is simply that it writes nothing, and that is
  // exact: snapshot, forecast, compare.
  {
    const s2 = manned(909, 6, 'service_rifle');
    s2.world.pendingRaid = { siloId: 5, strength: 0.6, day: s2.clock.day - BAL.raid.graceDays };
    const before = JSON.stringify(s2);
    for (const strength of [0.2, 0.6, 0.95]) raid.forecast(s2, strength);
    if (JSON.stringify(s2) !== before) {
      fail('the raid forecast wrote to the state it was reading — a preview must not change what it previews');
    } else {
      ok('the forecast is read-only: three previews leave the silo byte-identical');
    }
  }
}

// ---- 23. a holding pays for the garrison standing on it ---------------------
//
// It did not. The yield was two literals in sim/world.js — 18 and 10 — scaled
// three times over, so Selby at economy 97 sent home 6.7 a day at its starting
// order and 4.05 averaged across every satellite-day of two campaigns. Its
// garrison is six soldiers at 0.4 food and 0.5 chits each: 5.4 a day, before
// the six foregone jobs and the Order. The "permanent share of everything they
// make" that conquest is sold on was a tax on winning.
//
// Measured through the real world tick rather than by re-deriving the formula,
// because re-deriving it here would pass against a world.js that had stopped
// using it.
{
  const store = newStore(2024);
  const s = store.state;
  const TARGET = 6;
  store.dispatch({ type: 'SATELLITE_ADD', siloId: TARGET, order: BAL.conquest.conqueredStartOrder });
  // A garrison squad standing on it, which is what the yield has to beat.
  // Six, which is what the campaign measurement used and what a player
  // actually stations on a holding — not `squadMin`. Sizing this at the
  // minimum was how the first version of this check passed against the old
  // 18/10 literals: 4.6 a day beats a four-soldier upkeep of 3.6 and loses to
  // a six-soldier one of 5.4, so the bar has to be the garrison people really
  // leave there.
  const GARRISON = 6;
  store.dispatchAll(formSquad(s, 'Occupation'));
  const sqId = s.military.squadIds[0];
  const adults = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
  for (let i = 0; i < GARRISON; i++) {
    if (adults[i]) store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: adults[i].id });
  }

  const yielded = {};
  for (const a of worldDay(s)) {
    if (a.type === 'RESOURCE_DELTA') for (const [k, v] of Object.entries(a.deltas || {})) {
      yielded[k] = (yielded[k] || 0) + v;
    }
  }
  const total = Object.values(yielded).reduce((a, b) => a + b, 0);
  const crewed = s.military.squads[sqId].members.length;
  const upkeep = crewed *
    (BAL.military.barracksFoodPerSoldierPerDay + BAL.military.stipendChitsPerSoldierPerDay);

  // A margin, not a hair. "Barely positive" is not "a permanent share of
  // everything they make", and it is not worth six people standing still,
  // six jobs left empty and a point of Order a day.
  if (!(total > upkeep * 2)) {
    fail(
      `a holding sent home ${total.toFixed(1)} a day against a garrison of ${crewed} that eats ` +
      `${upkeep.toFixed(1)} — that does not pay for the people standing on it, let alone the jobs they left`
    );
  } else {
    ok(`a holding pays for its garrison: ${total.toFixed(1)} a day home against ${upkeep.toFixed(1)} for ${crewed} soldiers`);
  }

  // Dominion has to be reachable by a player who pursues it. The reference
  // player peaks at 2 concurrent holdings, so the bar must be near that
  // rather than at a number the world has collapsed past by the time the
  // research lands.
  if (BAL.endings.dominionSilosRequired > 4) {
    fail(
      `Dominion needs ${BAL.endings.dominionSilosRequired} holdings at once, each pinning a garrison squad — ` +
      'measured, takeable silos fall to 2-5 by day 700 and the reference player peaks at 2'
    );
  } else {
    ok(`Dominion asks for ${BAL.endings.dominionSilosRequired} holdings at once, against a reference peak of 2`);
  }
}

// ---- 24. the grudge has an exit, and a neighbour's war is not yours ---------
//
// Every escalation in the raid loop was world-driven and every de-escalation
// needed a panel the world had closed. A *repelled* raid still cost 8
// reputation, and nothing but player diplomacy ever raises it — so four clean
// repulses walked The Anvil from -15 to -47, each one making the next raid
// likelier via the grudge path, which bypasses the opportunity conjunction so
// arming up stops helping. There was no play, not even a perfect one, that
// walked a grudge back.
{
  const store = newStore(606);
  const s = store.state;
  const before = s.world.silos[5].reputation;
  s.world.pendingRaid = { siloId: 5, strength: 0.2, day: s.clock.day - BAL.raid.graceDays };
  store.dispatchAll(formSquad(s, 'Watch'));
  const sqId = s.military.squadIds[0];
  const adults = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
  let g = 0;
  for (let i = 0; i < 8; i++) {
    const c = adults[i];
    if (!c) continue;
    store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: c.id });
    const id = 'g' + ++g;
    s.military.gear[id] = { id, item: 'mag_rifle', kind: 'weapon', durability: BAL.gear.durabilityMax, assignedTo: c.id };
    s.citizens[c.id].gear = { ...(s.citizens[c.id].gear || {}), weapon: id };
  }
  s.resources.ammo = 5000;
  store.dispatchAll(raid.simulateDay(s));

  if (!s.stats.raidsRepelled) {
    fail('the fixture did not repel the raid, so it cannot show what repelling one is worth');
  } else if (!(s.world.silos[5].reputation > before)) {
    fail(
      `turning a raid back moved reputation from ${before} to ${Math.round(s.world.silos[5].reputation)} — ` +
      'winning still makes the next raid likelier, so there is no way out of a grudge'
    );
  } else {
    ok(`beating a raid at the door is the way out of a grudge: ${before} -> ${Math.round(s.world.silos[5].reputation)}`);
  }
}
{
  // A war between two *other* silos used to collapse your options for them to
  // "Sue for peace" alone — refused, because you are not at war.
  const store = newStore(707);
  const s = store.state;
  const silo = s.world.silos[16];
  silo.contact = 'radio';
  const peaceful = availableActions(s, silo).length;
  store.dispatch({ type: 'WORLD_WAR', a: 16, b: 5, at: s.clock.day });
  const duringOthersWar = availableActions(s, silo).length;

  if (!(duringOthersWar === peaceful)) {
    fail(
      `a war between two other silos cut your options for one of them from ${peaceful} to ${duringOthersWar} — ` +
      'their private war closed your radio'
    );
  } else {
    ok(`a neighbour's war with somebody else leaves your options alone (${peaceful} either way)`);
  }
}

// ---- 25. a holding sliding toward revolt says so before it goes ------------
//
// `conqueredStartOrder` is derived so the slide takes `holdGarrisonDays`
// rather than being a cliff — and nothing in src/ui or src/render drew a
// satellite's order, so the player's first word was the revolt itself.
{
  const store = newStore(808);
  const s = store.state;
  store.dispatch({ type: 'SATELLITE_ADD', siloId: 16, order: BAL.conquest.conqueredStartOrder });

  const quiet = directives(s).find((d) => d.id === 'satellite_order');
  if (quiet) fail('a freshly-taken holding at full starting order already nagged about revolting');

  s.world.satellites[0].order = BAL.directives.satelliteWarnOrder - 5;
  const warned = directives(s).find((d) => d.id === 'satellite_order');
  if (!warned) {
    fail('a holding sliding toward revolt produced no standing order — the countdown is still invisible');
  } else if (!/\d/.test(warned.why)) {
    fail(`the satellite warning does not say how long is left: "${warned.why}"`);
  } else {
    ok(`a sliding holding raises an order before it revolts: "${warned.text}"`);
  }
}

// ---- 26. two squads home on one day both get decontaminated ----------------
//
// `pendingDecon` is a single slot and `EXPEDITION_RESOLVE` assigned to it, so
// the second squad home overwrote the first — and `DECON` is the only thing
// besides a crewed Clinic that removes a dose, so those people carried their
// radiation for the rest of the campaign with no prompt. Always possible;
// conquest made it ordinary, because the breach needs two crewed squads and
// every conquest run is the same six-day band.
{
  const store = newStore(1212);
  const s = store.state;
  const ids = s.citizenIds.slice(0, 8);
  const first = ids.slice(0, 4);
  const second = ids.slice(4, 8);

  s.expeditions.active = [
    { id: 1, squadId: 1, band: 'approach', roster: first, purpose: 'salvage', returnDay: 0, resolved: false },
    { id: 2, squadId: 2, band: 'approach', roster: second, purpose: 'salvage', returnDay: 0, resolved: false },
  ];
  store.dispatch({ type: 'EXPEDITION_RESOLVE', id: 1, survivors: first, casualties: [], radiation: 40, journal: [] });
  store.dispatch({ type: 'EXPEDITION_RESOLVE', id: 2, survivors: second, casualties: [], radiation: 90, journal: [] });

  const waiting = s.pendingDecon?.members || [];
  const missing = first.filter((id) => !waiting.includes(id));
  if (missing.length) {
    fail(
      `${missing.length} of the first squad home are not queued for decon — the second squad's return ` +
      'overwrote them, and nothing else will ever offer them a wash'
    );
  } else if (waiting.length !== 8) {
    fail(`decon is waiting on ${waiting.length} people, not the 8 who came back`);
  } else {
    ok(`two squads home on one day both queue for decon: ${waiting.length} waiting, worst dose ${Math.round(s.pendingDecon.radiation)}`);
  }
}

// ---- 27. the things that could be deleted without a suite noticing ---------
//
// A mutation sweep over this branch found twelve changes that reverted in
// silence. The four with real consequences are pinned here. The rest are
// covered by the sections above, or were judged not worth a fixture that
// could only pass — see the note in military.js about one budget and one
// predicate.
{
  // A non-aggression pact stops a raid. §10 sets `treaties = []`, so its
  // fixture could never see this guard at all: deleting it left the suite
  // green while every pact in the game stopped meaning anything.
  const raidsWith = (treaties) => {
    const store = newStore(9001);
    const s = store.state;
    const silo = s.world.silos[5];
    silo.contact = 'radio';
    silo.reputation = BAL.diplomacy.raidGrudgeReputation - 50;
    // A crewed squad, because nobody raids a silo that cannot answer the door
    // — see the gate in sim/diplomacy.js. This fixture is about the treaty
    // clause, not about that gate, so it gives the silo a garrison and holds
    // the rest of the question still.
    s.military.squads[1] = { id: 1, name: 'A', members: s.citizenIds.slice(0, 4), leaderId: s.citizenIds[0], deployed: false, assignment: 'garrison' };
    s.military.squadIds = [1];
    silo.treaties = treaties;
    let n = 0;
    for (let d = 0; d < 400; d++) {
      s.clock.day = d;
      for (const a of diploTick(s)) {
        if (a.type === 'WORLD_EVENT_QUEUE' && a.event?.kind === 'raid' && a.event.siloId === 5) n++;
      }
    }
    return n;
  };
  const without = raidsWith([]);
  const withNap = raidsWith([{ kind: 'nap', with: 12, since: 0 }]);
  if (!without) fail('the pact fixture never produced a raid, so it cannot show a pact stopping one');
  else if (withNap) fail(`a non-aggression pact did not stop the raids: ${withNap} over 400 days`);
  else ok(`a non-aggression pact stops the raids it promises to: ${without} without one, 0 with`);
}
{
  // The hold's ammunition runs out. `holdAmmoDecayPerFight` and the
  // `ammoFactorOverride` that carries it were untested anywhere, §11
  // included — "no resupply inside somebody else's silo" is the stage's
  // stated difficulty and nothing checked it happened.
  const run = () => {
    const store = newStore(4242);
    const s = store.state;
    s.clock.day = 300;
    s.resources.ammo = 9000;
    const ids = s.citizenIds.filter((i) => s.citizens[i].age >= 20).slice(0, BAL.military.squadMax);
    let g = 0;
    for (const cid of ids) {
      for (const [kind, item] of [['suit', 'suit_4'], ['weapon', 'mag_rifle'], ['armor', 'composite_rig']]) {
        const id = 'g' + ++g;
        s.military.gear[id] = { id, item, kind, durability: BAL.gear.durabilityMax, assignedTo: cid };
        s.citizens[cid].gear = { ...(s.citizens[cid].gear || {}), [kind]: id };
      }
    }
    s.world.silos[6].conquest = { stage: 'hold', scoutRuns: 2, undermined: true, defenseMult: 0.75 };
    return resolveConquestRun(s, { id: 61, band: 'approach', target: 6, purpose: 'hold', roster: ids, leaderId: ids[0] });
  };
  // The override has to actually reach the fight, which asserting the
  // constant does not show: reading `BAL.conquest.holdAmmoDecayPerFight` here
  // passes just as well against a combat.js that has stopped consulting
  // `ammoFactorOverride` at all. So the same squad fights the same garrison
  // on the same seed at full pouches and at a fifth of them, and the two must
  // not come out the same.
  const out = run();
  const floors = (out.journal.join('\n').match(/^— Floor /gm) || []).length;
  if (floors < 3) {
    fail(`the hold fixture only reached ${floors} floors — too few to show the ammunition running down`);
  }

  const store = newStore(4242);
  const s = store.state;
  s.clock.day = 300;
  s.resources.ammo = 9000;
  const squad = s.citizenIds.filter((i) => s.citizens[i].age >= 20).slice(0, BAL.military.squadMax);
  const enemy = garrisonForce(s.world.silos[6], BAL.conquest.holdGarrisonScale, 0.75, 0);
  const at = (ammo) => resolveCombat(s, squad, enemy, { battleId: 'ammo-probe', ammoFactorOverride: ammo }).ratio;
  const full = at(1);
  const dry = at(0.2);

  if (!(full > dry * 1.5)) {
    fail(
      `the same squad fights the same garrison at ${full.toFixed(2)} on full pouches and ${dry.toFixed(2)} ` +
      'on a fifth of them — ammoFactorOverride is not reaching the fight, so the hold resupplies itself'
    );
  } else if (!(BAL.conquest.holdAmmoDecayPerFight > 0)) {
    fail('holdAmmoDecayPerFight is zero — the pouches never run down however well the override works');
  } else {
    ok(
      `the hold runs out of ammunition: ${floors} floors on one load-out, and the override bites ` +
      `(${full.toFixed(2)} full against ${dry.toFixed(2)} dry)`
    );
  }
}
{
  // The v16 backfill. wiring §7 walks the chain but asserts only floors,
  // found rooms and shoring; catchup §5 checks crises, ending and floors. So
  // making the whole of migration 16 a no-op — dropping `world.pendingRaid`,
  // every silo's `conquest` block and the three raid stats — was invisible,
  // and a v15 save would load into a build whose raid and conquest code reads
  // all three.
  let state = { v: 15, world: { silos: { 5: { id: 5 } }, satellites: [] }, stats: {} };
  for (let v = 15; v < SCHEMA_VERSION; v++) if (MIGRATIONS[v]) state = MIGRATIONS[v](state) || state;
  const missing = [];
  if (!('pendingRaid' in state.world)) missing.push('world.pendingRaid');
  if (!state.world.silos[5].conquest) missing.push('silo.conquest');
  for (const k of ['raidsRepelled', 'raidsLost', 'silosTaken']) {
    if (!(k in state.stats)) missing.push(`stats.${k}`);
  }
  if (missing.length) {
    fail(`migrating a v15 save left ${missing.join(', ')} undefined — the raid and conquest code reads all of them`);
  } else {
    ok('a v15 save is backfilled with everything the raid and conquest code reads');
  }
}
{
  // Two raids maturing on the same day take the stronger, not the later.
  const store = newStore(77);
  const s = store.state;
  store.dispatch({ type: 'PENDING_RAID', siloId: 5, strength: 0.9 });
  store.dispatch({ type: 'PENDING_RAID', siloId: 16, strength: 0.2 });
  if (s.world.pendingRaid?.strength !== 0.9) {
    fail(`a weaker second raid replaced a stronger pending one (strength ${s.world.pendingRaid?.strength})`);
  } else {
    ok('two raids on one day merge to the stronger, rather than the later overwriting it');
  }
}

// ---- 28. the silo has people in it, and you can see who is working --------
//
// The cross-section drew `citizenFloorsRendered` (3) floors of people centred
// on the geometric middle of the viewport, while the viewport shows twenty-one
// floors. Measured on a day-220 save: focusing floor 2 clamps `camY` to -20,
// which puts the centre at world y 399 — floor 10 — so the game drew people on
// floors 9-11 while every staffed room was on floors 1-7. The silo rendered
// empty, and not because the sprites were faint.
//
// The camera is faked rather than constructed, because `canvas.js` owns a real
// one and this is a check about which floors get drawn, not about the DOM.
{
  const store = newStore(0x1234);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  // Short, like the rest of this file. A hundred and twenty unmanaged days
  // starves the silo to nobody, and an empty roster proves nothing about where
  // people are drawn — the first attempt at this fixture ran 120 and reported
  // "no staffed rooms" because everyone was dead.
  game.runDays(5);
  // Crew whatever was built during those days, or the rooms stand empty and
  // this section proves nothing about where people are drawn.
  store.dispatchAll(autoAssign(s));

  // The floors people are actually on, derived the way drawCitizens derives
  // them, so the expectation cannot drift from the thing under test.
  const staffed = new Set();
  for (const id of s.citizenIds) {
    const c = s.citizens[id];
    if (!c || c.status === 'dead' || c.status === 'expedition' || !c.job) continue;
    const room = s.silo.rooms[c.job.roomId];
    if (room) staffed.add(room.floor);
  }

  // A viewport the shape of a phone: 21 floors tall, parked at the top.
  const drawnAt = new Set();
  const ctx = {
    set fillStyle(_v) {}, get fillStyle() { return ''; },
    fillRect(x, y) { drawnAt.add(Math.floor(y / FLOOR_H) + 1); },
  };
  const cam = {
    camY: -20, time: 1000, drawn: 0, spriteBudget: 400,
    viewWorldH: () => 838,
    visibleFloorRange: () => ({ from: 1, to: 22 }),
  };
  drawCitizens(ctx, s, cam);

  const missed = [...staffed].filter((f) => f <= 22 && !drawnAt.has(f));
  if (!staffed.size) {
    fail('the fixture had no staffed rooms, so it cannot show whether their floors are drawn');
  } else if (missed.length) {
    fail(
      `floors ${missed.join(', ')} have staff and no people were drawn on them — ` +
      `the cross-section is only drawing floors ${[...drawnAt].sort((a, b) => a - b).join(', ')}`
    );
  } else {
    ok(`every staffed floor on screen has people on it (${[...staffed].sort((a, b) => a - b).join(', ')})`);
  }

  // And nobody stands in the dark. Idle citizens used to drift across the full
  // `slotsPerFloor` width whether or not anything was built there, so a
  // half-built floor put people outside its last room with no floor under them.
  const builtSpan = (floorN) => {
    let lo = Infinity, hi = -Infinity;
    for (const room of Object.values(s.silo.rooms)) {
      if (room.floor !== floorN) continue;
      lo = Math.min(lo, room.slot * SLOT_W);
      hi = Math.max(hi, (room.slot + room.width) * SLOT_W);
    }
    return hi > lo ? { lo, hi } : null;
  };
  // Off `citizensInView` rather than off `fillRect`, for two reasons that the
  // first version got wrong in both directions.
  //
  // It counted rectangles and reported them as people: `drawOne` draws a body
  // and a head at the same x, so one citizen in the rock read as two, and a
  // skull marker would have read as three. And excluding somebody on the stair
  // — which it has to, since the shaft is not rock and a floor whose rooms all
  // sit to one side has a built span that does not contain it — meant guessing
  // from geometry, which citizens.js documents as unreliable in as many words:
  // "a test that guessed from geometry read one room citizen a frame as being
  // on the steps". The sprite carries `stair` for exactly this.
  //
  // Positions come from the same call `drawCitizens` draws from, and it draws a
  // body at `Math.round(x)` — the six-pixel offset is in the atlas path, which
  // never runs here because wiring.mjs loads no atlas — so the x is the same
  // number either way, and the drawing step is checked separately below.
  const strays = new Map();
  cam.drawn = 0;
  for (const p of citizensInView(s, cam)) {
    if (p.stair) continue;
    const floorN = Math.floor(p.y / FLOOR_H) + 1;
    const span = builtSpan(floorN);
    if (span && (p.x < span.lo - SLOT_W || p.x > span.hi + SLOT_W)) {
      strays.set(p.c.id, { floorN, x: p.x });
    }
  }
  // And that the drawing step puts each person where the list says *they* are.
  //
  // Reading `citizensInView` is what lets the check above tell a traveller from
  // somebody in the rock, and on its own it stops covering the step that
  // actually paints: moving `drawOne`'s rectangles 200px sideways passed the
  // entire suite. So both — the list decides who is where, and this decides
  // that what was painted matches it.
  //
  // Paired by index rather than by nearness, because "near *somebody*" is not
  // the claim: rotating every sprite onto a neighbour's mark on the same floor
  // satisfies it and is exactly as broken. `drawCitizens` walks the same list
  // in order, two rectangles a person from `drawOne` and three a skull from
  // `drawSkullFallback`, so the pairing is exact and the count is an assertion
  // in its own right.
  const range = cam.visibleFloorRange();

  // A death on a floor in view, so the skull half of the pairing is live.
  // Without one this fixture has no marks at all and the three rectangles
  // `drawSkullFallback` paints are asserted about nothing — the count reads
  // "0 marks" and every claim about them is vacuously true. Against the
  // camera's own range rather than a literal, or a narrower viewport buries the
  // victim off screen and puts the vacuity straight back.
  let noVictim = false;
  {
    const onScreen = s.citizenIds
      .map((id) => s.citizens[id])
      .find((c) => {
        const f = c && c.status !== 'dead' && c.job ? s.silo.rooms[c.job.roomId]?.floor : null;
        return f != null && f >= range.from && f <= range.to;
      });
    if (!onScreen) noVictim = true;
    else store.dispatch({ type: 'CITIZEN_DIE', id: onScreen.id, cause: 'a test', text: 'a test death' });
  }

  cam.drawn = 0;
  const people = citizensInView(s, cam);
  const marks = deathMarks(s, range.from, range.to);
  const painted = [];
  const ctx2 = {
    set fillStyle(_v) {}, get fillStyle() { return ''; },
    fillRect(x, y) { painted.push({ x, y }); },
  };
  cam.drawn = 0;
  drawCitizens(ctx2, s, cam);

  // x *and* y. Pinning only x let every rectangle slide fifteen pixels up the
  // screen with the suite still green, which is a silo of people standing in
  // the ceiling.
  //
  // `drawOne` paints a body three to five tall from a rounded x, and the head
  // exactly two above it; `drawSkullFallback` paints three rectangles at fixed
  // offsets. Checking one of the skull's three was enough to let the two eyes
  // be painted two hundred pixels away.
  const misplaced = [];
  const wanted = people.length * 2 + marks.length * 3;
  const miscounted = painted.length !== wanted
    ? `${painted.length} rectangles for ${people.length} people and ${marks.length} marks, ` +
      `which should be ${wanted}`
    : null;
  if (!miscounted) {
    people.forEach((p, i) => {
      const body = painted[2 * i];
      const head = painted[2 * i + 1];
      const wx = Math.round(p.x);
      if (body.x !== wx || head.x !== wx) {
        const wrong = body.x !== wx ? `body at x${body.x}` : `head at x${head.x}`;
        misplaced.push(`${p.c.id} has its ${wrong}, listed at x${wx}`);
      } else if (body.y < p.y - 5 || body.y > p.y - 3 || head.y !== body.y - 2) {
        misplaced.push(`${p.c.id} painted at y${body.y} with a head at ${head.y}, standing at ${p.y}`);
      }
    });
    marks.forEach((m, i) => {
      const mx = Math.round(m.x);
      const want = [{ x: mx - 3, y: m.y - 12 }, { x: mx - 2, y: m.y - 11 }, { x: mx, y: m.y - 11 }];
      want.forEach((w, k) => {
        const r = painted[people.length * 2 + i * 3 + k];
        if (r.x !== w.x || r.y !== w.y) {
          misplaced.push(`a death mark rectangle at ${r.x},${r.y} where ${w.x},${w.y} belongs`);
        }
      });
    });
  }

  if (strays.size) {
    const first = [...strays.values()][0];
    fail(
      `${strays.size} people were drawn outside the built part of their floor ` +
      `(e.g. floor ${first.floorN} at x ${Math.round(first.x)}) — standing in unexcavated rock`
    );
  }
  if (miscounted) {
    fail(`${miscounted} — the draw step and the list it draws from disagree about who is on screen`);
  } else if (misplaced.length) {
    fail(`${misplaced.length} of ${painted.length} rectangles were painted somewhere other than ` +
      `where the list puts that person (${misplaced.slice(0, 2).join('; ')}) — the draw step and ` +
      'the list it draws from disagree');
  }
  // The outcome, not the candidate. Finding somebody to bury is not the same as
  // a mark being drawn, and neither is the silo having people in it: without
  // this the section can print "all 0 rectangles land on the 0 people and 0
  // marks they belong to" and call it a pass.
  //
  // Worded as what is missing rather than as "fixture problem", because these
  // are the section's own subject and not its scaffolding: an empty
  // `citizensInView` is the silo-drawn-empty bug this section's header is
  // about, and calling that a fixture fault points the next reader at the wrong
  // file. Only the burial is scaffolding, and it is consulted last — a mark
  // from an earlier death can be in range with no living jobbed citizen left on
  // screen, and that is a paired, asserted skull rather than a broken fixture.
  const vacuous = !people.length
    ? 'no people were drawn at all, so nothing about where they are drawn means anything'
    : !marks.length
      ? (noVictim
        ? 'the fixture found nobody on a visible floor to bury, so the skull is unchecked'
        : 'somebody died on a visible floor and no death mark was drawn')
      : null;
  if (vacuous) fail(vacuous);
  if (!strays.size && !misplaced.length && !miscounted && !vacuous) {
    ok(`nobody is drawn outside the built part of their floor, and all ${painted.length} ` +
      `rectangles land on the ${people.length} people and ${marks.length} marks they belong to`);
  }
}

// ---- 29. the shirt says whether somebody is working -------------------------
//
// The whole point of the colour: a glance across a floor separates the crew
// from everyone else. `citizenRole` keyed off the job somebody *held* rather
// than whether they were standing in it, so a farmer looked identical asleep
// and at the bench, and the biggest group of non-workers in the game — 53 of
// the 93 people inside a day-220 silo were children — wore the working blue.
{
  const store = newStore(4242);
  const s = store.state;
  const adult = s.citizenIds.map((i) => s.citizens[i]).find((c) => c.age >= 25 && c.age < 60);
  if (!adult) fail('no working-age adult in the fixture');
  else {
    adult._jobSkill = 'farming';

    adult.status = 'working';
    const onShift = citizenRole(adult);
    adult.status = 'idle';
    const offShift = citizenRole(adult);

    if (onShift === offShift) {
      fail(`the same person reads as "${onShift}" both at a post and off shift — the shirt says nothing`);
    } else if (onShift !== 'farmer') {
      fail(`somebody working a farming post drew as "${onShift}", not their unit`);
    } else if (offShift !== 'resident') {
      fail(`somebody off shift drew as "${offShift}", not the off-shift coveralls`);
    } else {
      ok(`the shirt follows the shift: "${onShift}" at a post, "${offShift}" off it`);
    }

    // Off shift is one colour for everybody, whatever job they hold — that is
    // what makes "coloured means working" a rule rather than a tendency.
    adult._jobSkill = 'mechanics';
    if (citizenRole(adult) !== 'resident') {
      fail('a mechanic off shift drew as something other than the shared off-shift role');
    }

    // Condition still outranks the shift: somebody sick enough to be a warning
    // must not be hidden by a job, and somebody outside is outside.
    adult.status = 'working';
    adult.radiation = BAL.citizens.radiation.sicknessThreshold + 1;
    if (citizenRole(adult) !== 'irradiated') fail('a working citizen hid their radiation sickness');
    adult.radiation = 0;
    adult.status = 'expedition';
    if (citizenRole(adult) !== 'hazmat') fail('a citizen on an expedition did not draw in a suit');
    else ok('and condition still outranks it: sickness and the surface both win');
  }
}

// ---- 30. every figure the renderer asks for exists in the atlas -------------
//
// `citizenRole` returning a name the art does not bake is a 404 and a citizen
// who renders as nothing. This is the same guard §17 gives rooms, for people —
// and it is checked against the art source rather than a copy of the list, so
// adding a role to one side and not the other is a red suite.
{
  const src = readSource('../tools/art/citizens.mjs');
  const m = src.match(/export const ROLES = \[([\s\S]*?)\];/);
  if (!m) {
    fail('could not find ROLES in tools/art/citizens.mjs — this check has gone stale');
  } else {
    const drawn = new Set([...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]));
    // Every branch citizenRole can take, driven through it rather than copied.
    const asked = new Set();
    const probe = (patch) => {
      const c = {
        id: 1, age: 30, status: 'idle', radiation: 0, squadId: null,
        skills: {}, traits: [], ...patch,
      };
      asked.add(citizenRole(c));
    };
    probe({ radiation: BAL.citizens.radiation.sicknessThreshold + 1 });
    probe({ status: 'expedition' });
    probe({ age: 5 });
    probe({ age: 90 });
    probe({ status: 'working', squadId: 3 });
    for (const skill of ['farming', 'mechanics', 'engineering', 'medicine', 'admin', 'combat']) {
      probe({ status: 'working', _jobSkill: skill });
    }
    probe({ status: 'working' });
    probe({});

    const missing = [...asked].filter((r) => !drawn.has(r));
    if (missing.length) {
      fail(`citizenRole() can return ${missing.join(', ')}, which the art tool does not draw — those citizens render as nothing`);
    } else {
      ok(`every one of the ${asked.size} figures the renderer asks for is drawn by the art tool`);
    }
  }
}

// ---- 31. everyone off shift wears the same colour --------------------------
//
// The rule the cross-section is read by: coloured means at a post, grey means
// not. `citizenRole` only reaches 'child' and 'elder' after the shift check,
// so they are off-shift roles by construction — and they were painted in the
// working denim. That was the largest share of the error, not a corner of it:
// measured on a day-220 silo, 53 of the 93 people inside were children, so
// most of the "not working" population wore the colour that means working.
//
// Checked against the pixels the art tool actually bakes, because this is a
// claim about colour and nothing else can confirm it.
{
  const px = (role) => {
    const cap = { w: CW, h: CH, px: new Array(CW * CH).fill(null),
      set(x, y, c) { if (c && x >= 0 && y >= 0 && x < CW && y < CH) this.px[y * CW + x] = c; } };
    drawCitizenArt(cap, { action: 'idle', frame: 0, role, seed: 'same' });
    const seen = new Map();
    for (const c of cap.px) if (c) { const k = c.join(','); seen.set(k, (seen.get(k) || 0) + 1); }
    return seen;
  };
  // Every coloured pixel on the figure, not just the commonest one.
  //
  // The first version of this took the single most-common non-ink colour as
  // "the suit". That reads the *lit* tone, and a suit is three tones — so a
  // mutation that put `c.suit` back to denim and left `suitLit`/`suitDark`
  // alone changed nothing it looked at and passed. A partial revert is
  // exactly the shape this is meant to catch.
  //
  // Dark pixels are skipped because boots and the keyline are near-black and
  // slightly blue whatever the coveralls are. Skin cannot be filtered by hue:
  // `skinShade` is (196,161,129) and the mechanic's coverall is (160,112,42),
  // which are the same warm family, so a filter wide enough to drop the face
  // drops the one working colour closest to it. The face contributes one or
  // two pixels at this size, so the comparison below is a ratio rather than a
  // threshold of zero — a suit is three tones over about thirty pixels, and
  // reverting even one of them clears it by a wide margin.
  const saturatedPixels = (role) => {
    let n = 0;
    for (const [k, count] of px(role)) {
      const [r, g, b] = k.split(',').map(Number);
      if (r > 200) continue;                       // skin
      if (Math.max(r, g, b) < 60) continue;        // boots, hair, keyline
      if (Math.max(r, g, b) - Math.min(r, g, b) >= 18) n += count;
    }
    return n;
  };

  const offShift = ['resident', 'child', 'elder'];
  const FACE = 3; // what a head contributes, and the most cloth may not exceed
  const worst = Math.max(...offShift.map(saturatedPixels));
  const wrong = offShift.filter((r) => saturatedPixels(r) > FACE);
  const crew = saturatedPixels('base');

  if (wrong.length) {
    fail(
      `${wrong.map((r) => `${r} (${saturatedPixels(r)}px)`).join(', ')} carry coloured cloth — ` +
      'they can only be reached off shift, so they read as crew when they are not'
    );
  } else if (!(crew >= worst * 4)) {
    fail(
      `a working figure carries ${crew} coloured pixels against ${worst} on an off-shift one — ` +
      'that is not a difference anybody can see across a floor'
    );
  } else {
    ok(`the crew wear colour and nobody else does: ${crew} coloured pixels working against ${worst} off shift`);
  }
}

// ---- 32. the guards are on duty, and they look like it ---------------------
//
// Two failures, and the first was mine from the commit before this one.
//
// Making the shift check `status === 'working'` dropped every soldier through
// to the off-shift grey, because a garrison squad's members carry
// `status: 'training'` — they are standing watch and drilling, which *is*
// their post. The silo's guards were drawn as civilians who had knocked off.
// `economy.js` already counts both statuses as being at work; the renderer
// now draws the same line.
{
  const store = newStore(4242);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  game.runDays(3);
  store.dispatchAll(formSquad(s, 'Watch'));
  const sqId = s.military.squadIds[0];
  const adults = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
  for (let i = 0; i < BAL.military.squadMin; i++) {
    if (adults[i]) store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: adults[i].id });
  }
  game.runDays(2);

  const squad = s.military.squads[sqId];
  const roles = squad.members.map((cid) => citizenRole(s.citizens[cid]));
  const civilian = roles.filter((r) => r !== 'militia');

  if (!squad.members.length) {
    fail('the fixture crewed no squad, so it cannot show how a guard is drawn');
  } else if (squad.deployed) {
    fail('the fixture squad went outside — this section is about the ones standing watch');
  } else if (civilian.length) {
    fail(
      `${civilian.length} of ${roles.length} in a garrison squad drew as ${[...new Set(civilian)].join('/')} ` +
      'rather than militia — the silo\'s guards are being drawn as off-duty civilians'
    );
  } else {
    ok(`a garrison squad is drawn as soldiers, standing watch counting as duty (${roles.length} of ${roles.length})`);
  }

  // Off duty is still off duty, soldier or not: somebody asleep in the dorm is
  // not standing anywhere, and the rule the cross-section is read by does not
  // get an exception for rank.
  const resting = s.citizens[squad.members[0]];
  const wasStatus = resting.status;
  resting.status = 'idle';
  if (citizenRole(resting) === 'militia') {
    fail('a soldier off duty still wore the militia colour, so "coloured means working" is not a rule');
  } else {
    ok('and a soldier off duty is grey like everybody else');
  }
  resting.status = wasStatus;
}

// ---- 33. no two jobs on screen are the same colour --------------------------
//
// The point of colouring the crew is telling them apart, and militia failed
// it: as dark denim a soldier sat 23 from `base` and 18 from `resident` on the
// mean of their torso, which is to say a fighter was harder to distinguish
// from somebody off shift than an ordinary worker was.
//
// Measured on the cloth rather than the whole figure. Sampling the torso block
// alone is not enough either — the militia's plates and the mechanic's belt
// cover most of it, so a mean over that region compares *cues* and reported
// those two as 22 apart while the eye reads maroon against gold. The suit
// tones are read from the source instead, which is the thing being chosen.
{
  const src = readSource('../tools/art/citizens.mjs');
  // `case 'role':` ... `c.suit = tone('name', ...)` — the family each role
  // dresses in, which is the decision this section is about.
  const family = {};
  for (const m of src.matchAll(/case '(\w+)':[\s\S]{0,900}?c\.suit = tone\('(\w+)'/g)) {
    family[m[1]] = m[2];
  }
  family.base = (src.match(/\n    suit: tone\('(\w+)'/) || [])[1];

  const crew = ['base', 'farmer', 'mechanic', 'medic', 'deputy', 'militia'];
  const known = crew.filter((r) => family[r]);
  if (known.length < 4) {
    fail(`could not read the suit family for ${crew.filter((r) => !family[r]).join(', ')} — this check has gone stale`);
  } else {
    // medic is the exception and says so in its own comment: the coat is bone
    // and the jumpsuit under it stays denim, because the coat is what is seen.
    const wearing = known.filter((r) => r !== 'medic').map((r) => `${r}:${family[r]}`);
    const families = wearing.map((w) => w.split(':')[1]);
    const dupes = families.filter((f, i) => families.indexOf(f) !== i);
    if (dupes.length) {
      fail(`${wearing.join(', ')} — ${[...new Set(dupes)].join(', ')} is worn by more than one job on screen`);
    } else {
      ok(`every job on screen wears its own colour: ${wearing.join(', ')}`);
    }
    // And none of them wears the off-shift grey, which would make that job
    // invisible against the population it is supposed to stand out from.
    const greyed = known.filter((r) => family[r] === 'steel');
    if (greyed.length) fail(`${greyed.join(', ')} wear the off-shift grey, so they read as nobody working`);
  }
}

// ---- 34. every animation the atlas bakes is one the game can reach ---------
//
// Before this section, three of five were not. Measured over a 200-day
// campaign the renderer only ever asked for `work` and `walk`: `idle` was
// unreachable because anybody without a post counted as "moving", and `sleep`
// was gated on a status nothing in src/ ever wrote. That is 110 frames of
// baked art the game could not display, and nothing failed — which is exactly
// the shape of every other bug on this branch.
{
  const store = newStore(0x1234);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  game.runDays(5);
  store.dispatchAll(autoAssign(s));
  store.dispatchAll(formSquad(s, 'Watch'));
  {
    const sqId = s.military.squadIds[0];
    const adults = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
    for (let i = 0; i < BAL.military.squadMin; i++) {
      if (adults[i]) store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: adults[i].id });
    }
  }

  const cam = {
    camY: -20, time: 0, drawn: 0, spriteBudget: 400,
    viewWorldH: () => 838, visibleFloorRange: () => ({ from: 1, to: 22 }),
  };
  const seen = new Set();
  const sweep = () => {
    for (let k = 0; k < 30; k++) {
      cam.time = k * 700;
      for (const p of citizensInView(s, cam)) seen.add(p.action);
    }
  };

  // And a few people with the afternoon off. The silo opens with twenty-two and
  // posts for fourteen of them, and eight loose people spread over three levels
  // are rarely stood next to each other; a level or two on, they are.
  for (const id of s.citizenIds.slice(0, 14)) {
    if (s.citizens[id]?.job) store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: id, roomId: null });
  }
  s.clock.shift = 4; sweep();                       // a day shift
  s.clock.shift = BAL.render.nightShifts[0]; sweep(); // and the small hours
  s.clock.shift = 4;
  s.world.pendingRaid = { siloId: 5, strength: 0.6, day: s.clock.day };
  sweep();                                          // with raiders at the door
  s.world.pendingRaid = null;
  // Somebody badly hurt, and somebody freshly dead.
  const hurt = s.citizens[s.citizenIds[1]];
  hurt.health = Math.max(1, BAL.render.injuredBelowHealth - 10);
  store.dispatch({ type: 'CITIZEN_DIE', id: s.citizenIds[3], cause: 'a raid', text: 'a test death' });
  sweep();

  const baked = ['walk', 'idle', 'work', 'sleep', 'injured', 'talk', 'fight'];
  const unreachable = baked.filter((a) => !seen.has(a));
  if (unreachable.length) {
    fail(
      `the atlas bakes ${unreachable.join(', ')} and no state of the game asks for ${unreachable.length === 1 ? 'it' : 'them'} — ` +
      `${unreachable.length * 11 * 4} frames of art nobody can see`
    );
  } else {
    ok(`all ${baked.length} animations are reachable in play: ${[...seen].sort().join(', ')}`);
  }
}

// ---- 35. a death leaves a mark, and the mark waits to be acknowledged ------
//
// Deaths were a log line. By the time anything could draw the person they were
// off `citizenIds` and their job — the only record of where they had been —
// had been nulled by the same reducer, four lines down. CITIZEN_DIE now
// records the tick and the floor before it clears the post.
//
// A collapse animation was built first and taken out again: it played for a
// few seconds and then the moment was gone whether or not anybody was looking
// at that floor. A skull waits. It is the only thing in the game that asks the
// player to acknowledge it, and until they do it stays where it happened.
{
  const store = newStore(909);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  game.runDays(3);

  if (deathMarks(s).length) fail('a silo where nobody has died was already marked');

  const victim = s.citizens[s.citizenIds.find((i) => s.citizens[i].job)];
  const wasFloor = s.silo.rooms[victim.job.roomId].floor;
  store.dispatch({ type: 'CITIZEN_DIE', id: victim.id, cause: 'a test', text: 'a test death' });

  const marks = deathMarks(s);
  if (!marks.length) {
    fail('somebody died and the cross-section showed nothing — a death is still only a log line');
  } else if (marks[0].c.id !== victim.id) {
    fail('the mark drawn was not the person who died');
  } else if (marks[0].floor !== wasFloor) {
    fail(`the mark is on floor ${marks[0].floor}; they died on ${wasFloor}`);
  } else {
    ok(`a death leaves a mark where it happened (floor ${wasFloor})`);
  }

  // It does not time out. This is the whole difference from the animation it
  // replaced: a player who was looking at another floor still sees it.
  s.clock.tick += 10000;
  if (!deathMarks(s).length) fail('the mark expired on its own — a death the player never saw went unmarked');
  else ok('and it does not expire while the player has not seen it');

  // A tap clears it, and clears the right one.
  const other = s.citizens[s.citizenIds.find((i) => s.citizens[i].job)];
  store.dispatch({ type: 'CITIZEN_DIE', id: other.id, cause: 'a second test', text: 'another' });
  if (deathMarks(s).length !== 2) fail(`two deaths left ${deathMarks(s).length} marks`);

  // Guarded, because `fail` records and carries on. Every check from here reads
  // a mark by index, so a build that draws none does not fail this section — it
  // throws `Cannot read properties of undefined` out of the middle of it, which
  // aborts the run before any failure summary prints and leaves the reader a
  // stack trace instead of a sentence.
  const target = deathMarks(s)[0];
  if (!target) {
    fail('two deaths left no marks at all, so nothing below this can be checked');
  } else {
  const hit = deathMarkAt(s, target.x, target.y - 8);
  if (!hit) {
    fail('tapping a mark dead centre found nothing — it cannot be dismissed');
  } else {
    store.dispatch({ type: 'DEATH_ACKNOWLEDGE', id: hit.c.id });
    const left = deathMarks(s);
    if (left.some((m) => m.c.id === hit.c.id)) fail('the acknowledged mark is still on the cross-section');
    else if (left.length !== 1) fail(`acknowledging one mark left ${left.length}, not 1 — it cleared the wrong ones`);
    else ok('a tap clears the mark it landed on, and only that one');
  }
  }

  // A campaign kills steadily, so the marks are capped — newest first, older
  // ones hidden rather than dismissed. Without this a day-220 silo stood with
  // fifteen skulls in it and the living were unreadable behind them.
  {
    const many = newStore(1234);
    const m = many.state;
    new Game(many).runDays(3);
    many.dispatchAll(autoAssign(m));
    const victims = m.citizenIds.slice(0, BAL.render.maxDeathMarks + 4);
    for (const id of victims) {
      m.clock.tick++;
      many.dispatch({ type: 'CITIZEN_DIE', id, cause: 'a test', text: 'x' });
    }
    const shown = deathMarks(m);
    if (shown.length !== BAL.render.maxDeathMarks) {
      fail(`${victims.length} deaths put ${shown.length} marks on screen, not ${BAL.render.maxDeathMarks}`);
    } else if (!shown.every((x) => victims.slice(-BAL.render.maxDeathMarks).includes(x.c.id))) {
      fail('the marks shown are not the most recent deaths');
    } else {
      ok(`${victims.length} deaths show ${shown.length} marks, newest first`);
    }
    // Hidden, not forgotten: clearing one brings the next up.
    if (!shown.length) {
      fail(`${victims.length} deaths put no marks on screen at all`);
    } else {
    many.dispatch({ type: 'DEATH_ACKNOWLEDGE', id: shown[0].c.id });
    if (deathMarks(m).length !== BAL.render.maxDeathMarks) {
      fail('clearing a mark did not bring an older one up — the hidden deaths were lost');
    } else {
      ok('and clearing one brings an older one up, so none are lost');
    }
    }
  }

  // And a tap nowhere near one does nothing, or every tap on the silo would
  // silently dismiss a death somewhere off screen. Guarded like the reads
  // above: `target` is undefined when nothing was marked, and this was the last
  // line still turning that into a stack trace.
  if (target) {
    const far = deathMarkAt(s, target.x + 400, target.y + 400);
    if (far) fail('a tap 400 units away still hit a death mark');
    else ok('and a tap away from a mark leaves it alone');
  }
}

// ---- 36. children are drawn as children ------------------------------------
//
// The threshold is the sim's own working age rather than a number picked for
// the renderer, so the figure and the job market cannot disagree about who is
// a child.
{
  const store = newStore(31);
  const s = store.state;
  const c = s.citizens[s.citizenIds[0]];
  c.status = 'idle';
  c.radiation = 0;
  c.squadId = null;

  c.age = BAL.citizens.workingAgeMin - 1;
  const young = citizenRole(c);
  c.age = BAL.citizens.workingAgeMin + 1;
  const grown = citizenRole(c);

  if (young !== 'child') fail(`somebody a year under working age drew as "${young}"`);
  else if (grown === 'child') fail('somebody over working age still drew as a child');
  else ok(`children are drawn as children below the sim's own working age of ${BAL.citizens.workingAgeMin}`);

  // And a real campaign has them: this is the largest group in the silo, and
  // if the threshold or the status ordering broke, it would be silent.
  const store2 = newStore(0x1234);
  const s2 = store2.state;
  new Game(store2).runDays(5);
  store2.dispatchAll(autoAssign(s2));
  const kids = s2.citizenIds.filter((i) => citizenRole(s2.citizens[i]) === 'child').length;
  if (!kids) fail('no citizen in a real silo was drawn as a child');
  else ok(`and a real silo is full of them: ${kids} of ${s2.citizenIds.length}`);
}

// ---- 37. equipment outlives its owner --------------------------------------
//
// CITIZEN_DIE never touched `c.gear`, so every piece a dead citizen held kept
// `assignedTo` pointing at a corpse. `unassignedGear` — which is what
// `equipBest` and the armoury draw from — filters on exactly that field, so
// the kit was not destroyed, it was stranded: still in `state.military.gear`,
// still counted against storage, issuable to nobody, for ever. A silo that
// lost four soldiers lost four rifles it could still see in its inventory.
{
  const store = newStore(77);
  const s = store.state;
  new Game(store).runDays(3);
  store.dispatchAll(autoAssign(s));

  const victim = s.citizens[s.citizenIds[0]];
  s.military.gear.g1 = { id: 'g1', item: 'service_rifle', kind: 'weapon', durability: 100, assignedTo: victim.id };
  victim.gear = { weapon: 'g1', armor: null, suit: null };

  if (unassignedGear(s, 'weapon').length) fail('the fixture started with a free rifle, so it proves nothing');
  store.dispatch({ type: 'CITIZEN_DIE', id: victim.id, cause: 'a test', text: 'a test death' });

  const free = unassignedGear(s, 'weapon');
  if (!free.some((g) => g.id === 'g1')) {
    fail("a dead citizen's rifle did not come back to the rack — it is still assigned to a corpse and issuable to nobody");
  } else if (s.military.gear.g1.assignedTo !== null) {
    fail(`the rifle is on the rack but still assigned to ${s.military.gear.g1.assignedTo}`);
  } else {
    ok('a dead citizen\'s kit goes back on the rack, where somebody alive can draw it');
  }

  // And somebody alive actually draws it, which is the point rather than a
  // bookkeeping detail.
  const heir = s.citizens[s.citizenIds.find((i) => !s.citizens[i].gear?.weapon)];
  const acts = equipBest(s, heir.id);
  if (!acts.some((a) => a.type === 'GEAR_ASSIGN' && a.gearId === 'g1')) {
    fail('the rifle was free and equipBest did not offer it to anybody');
  } else {
    ok('and the next person to be equipped is offered it');
  }
}
{
  // Nobody alive, nobody to pick it up. The rule the player is given is that
  // gear survives a death; the corollary that makes it a decision rather than
  // a freebie is that a party wiped out four days into the waste does not post
  // its suits home.
  //
  // Driven through the real resolver on a real wipe. What guarantees it is
  // `outcome.gearLost` on the defeat and rout bands, not anything written for
  // the purpose: a winning outcome caps casualties at 0.35 of the party and
  // `round(1 * 0.35)` is zero, so a win cannot kill the last person standing
  // and a total wipe therefore always ends on an outcome that destroys kit.
  // A helper to strand it separately was written, measured as unreachable
  // across 400 seeds, and removed.
  let checked = 0;
  let leaked = null;
  for (let seed = 1; seed <= 6 && !leaked; seed++) {
    const store = newStore(seed);
    const s = store.state;
    s.clock.day = 200;
    s.resources.ammo = 0;
    const roster = s.citizenIds.slice(0, BAL.military.squadMin);
    const suits = [];
    let g = 0;
    for (const cid of roster) {
      const id = 's' + ++g;
      suits.push(id);
      s.military.gear[id] = { id, item: 'suit_1', kind: 'suit', durability: 100, assignedTo: cid };
      s.citizens[cid].gear = { weapon: null, armor: null, suit: id };
      s.citizens[cid].health = 12;
    }
    const out = resolveExpedition(s, {
      id: 900 + seed, squadId: 1, band: 'scar', purpose: 'salvage', target: null,
      launchDay: 200, returnDay: 200, roster, leaderId: roster[0], resolved: false,
    });
    const died = out.actions.filter((a) => a.type === 'CITIZEN_DIE').length;
    if (died < roster.length) continue;   // not a wipe; try another seed
    checked++;
    const destroyed = new Set(out.actions.filter((a) => a.type === 'GEAR_DESTROY').map((a) => a.id));
    const survivedTheWipe = suits.filter((id) => !destroyed.has(id));
    if (survivedTheWipe.length) leaked = { seed, n: survivedTheWipe.length };
    // And it says it once.
    const all = out.actions.filter((a) => a.type === 'GEAR_DESTROY').map((a) => a.id);
    if (all.length !== new Set(all).size) leaked = { seed, dupes: all.length - new Set(all).size };
  }
  if (!checked) {
    fail('no seed produced a total wipe, so this section proved nothing');
  } else if (leaked?.n) {
    fail(`${leaked.n} suits came home from a party that did not — a squad annihilated in the Scar posted its kit back by telegram`);
  } else if (leaked?.dupes) {
    fail(`the wipe scheduled ${leaked.dupes} duplicate GEAR_DESTROY actions`);
  } else {
    ok(`a party that never came home leaves its kit out there (${checked} real wipes, no duplicates)`);
  }
}

// ---- 38. grief passes ------------------------------------------------------
//
// `bereaved` is declared `temporary: true` in data/traits.js, its description
// ends "It will pass, or it will not", and until now it never passed: nothing
// in the codebase read that field and nothing ever dispatched the removal the
// CITIZEN_TRAIT reducer had supported all along. Measured over two 900-day
// campaigns before the fix, the standing bereaved fraction sat at 24-30% from
// day 300 onward — a quarter of the silo permanently at 0.85 work output and
// 1.4 morale swing, from losses taken hundreds of days earlier.
//
// Two questions, kept apart on purpose.
{
  // (a) The rate, measured where it is rolled.
  //
  // Sampling the same citizens for many days without ever applying the
  // removals turns this into one clean binomial: nobody sheds the trait, so
  // every day is another independent draw at the configured chance. A
  // campaign cannot answer this — `bereaved` is re-granted whenever another
  // partner dies, so what a campaign shows is an equilibrium between grief
  // arriving and grief lifting, and that moves with the death rate.
  const store = newStore(4242);
  const s = store.state;
  store.dispatchAll(autoAssign(s));
  new Game(store).runDays(3);

  const marked = s.citizenIds.slice();
  for (const id of marked) {
    const c = s.citizens[id];
    if (!c.traits.includes('bereaved')) c.traits.push('bereaved');
  }

  const DAYS = 200;
  const startDay = s.clock.day;
  let removals = 0;
  for (let d = 0; d < DAYS; d++) {
    s.clock.day = startDay + d;
    for (const a of populationDay(s, {})) {
      if (a.type !== 'CITIZEN_TRAIT' || a.trait !== 'bereaved') continue;
      if (a.remove) removals++;
    }
  }
  const draws = marked.length * DAYS;
  const rate = removals / draws;
  const want = BAL.citizens.griefPassChance;
  // ±3.5 sd on `draws` samples.
  //
  // Both sides read `griefPassChance`, so retuning it in balance.js moves the
  // band with it and this stays green — which is the point: it is a tunable,
  // and every tunable in this game lives there so it can be tuned. What the
  // band catches is the plumbing coming adrift from the number. Hardcoding the
  // roll to half the configured chance lands 15 sd out and fails; deleting the
  // roll fails at zero.
  const sd = Math.sqrt(want * (1 - want) / draws);
  if (!removals) {
    fail(`${draws} citizen-days of grief and it never once lifted — the roll is not in the daily loop`);
  } else if (Math.abs(rate - want) > 3.5 * sd) {
    fail(`grief lifts at ${(100 * rate).toFixed(3)}%/day, not the configured ` +
      `${(100 * want).toFixed(3)}% (${removals} of ${draws}, ±${(350 * sd).toFixed(3)}pp allowed)`);
  } else {
    ok(`grief lifts at the rate it is configured to (${removals} of ${draws} citizen-days, ` +
      `${(100 * rate).toFixed(3)}% vs ${(100 * want).toFixed(3)}%)`);
  }

  // And it is slow — read off the removals just counted, not off the config.
  //
  // This was `log(0.5) / log(1 - griefPassChance)` bounded to [20, 200] days,
  // which executes no product code whatsoever: it is arithmetic on a config
  // value asserting that the config value is in a range. It stayed green with
  // the chance retuned to two and a half times shipped. Using the observed
  // rate makes it a second reading of the measurement above rather than a
  // fact about balance.js, so it moves when the plumbing moves.
  const observedHalfLife = Math.log(0.5) / Math.log(1 - rate);
  if (observedHalfLife < 20 || observedHalfLife > 200) {
    fail(`at the rate this loop actually removes it, half the mourners are over it in ` +
      `${observedHalfLife.toFixed(0)} days, which is not a bereavement`);
  } else {
    ok(`and slowly: at the observed rate, half of them still carry it after ${observedHalfLife.toFixed(0)} days`);
  }
}
{
  // (b) The wiring, measured where the player would see it.
  //
  // (a) proves the roll happens and never applies a single one of its own
  // actions, so it would survive a store that dropped CITIZEN_TRAIT removals
  // on the floor. This drives the real day loop and looks at the citizens.
  const store = newStore(0x1234);
  const s = store.state;
  store.dispatchAll(autoAssign(s));
  const game = new Game(store);
  // The autopilot is the reference player, and without one the silo starves
  // long before grief has had time to lift: a bare `runDays(150)` kills every
  // citizen in the fixture and the section then proves nothing, loudly.
  const play = (n) => {
    for (let d = 0; d < n; d++) {
      game.runDays(1);
      s.meta.playedMs = s.clock.cycle * BAL.time.TICK_MS * TIME.ticksPerCycle;
      for (let i = 0; i < 3; i++) store.dispatchAll(autopilot(s));
    }
  };
  play(30);

  const marked = new Set();
  for (const id of s.citizenIds) {
    const c = s.citizens[id];
    if (!c.traits.includes('bereaved')) c.traits.push('bereaved');
    marked.add(id);
  }
  play(120);

  const alive = [...marked].filter((id) => s.citizens[id]?.status !== 'dead');
  const shed = alive.filter((id) => !s.citizens[id].traits.includes('bereaved')).length;
  if (!alive.length) {
    fail('the fixture silo died, so this section proved nothing');
  } else if (!shed) {
    fail(`${alive.length} mourners went through 120 days of the real day loop and every one ` +
      'of them is still bereaved — the action is raised and never applied');
  } else {
    ok(`and it reaches the citizen: ${shed} of ${alive.length} shed it over 120 days of real play`);
  }
}

// ---- 39. everything with a price can be built ------------------------------
//
// The Breacher Plate had a name, a description, a cost of 52 alloy and 30
// parts, and an `unlock` of `firearms_4` — and completing all 48 research
// nodes did not make it craftable. `craftableItems` gates on two things, the
// item's own `unlock` id and the tier its branch grants, and the two had come
// apart: the node called "Plate Armour", whose description is word for word
// the Plate Harness's, granted `armorTier: 1`, which is the Padded Vest, which
// needs no research at all. So researching Plate Armour gave the player
// nothing, and every armour above it arrived one node late until the top of
// the ladder fell off the end entirely.
//
// This asserts the general property rather than the three numbers: an item
// that names an unlock must be buildable once that unlock and everything it
// requires are done. Nothing in the game may cost resources it can never be
// bought with.
{
  const store = newStore(9);
  const s = store.state;

  const closure = (id, seen = new Set()) => {
    if (!id || seen.has(id)) return seen;
    seen.add(id);
    for (const req of RESEARCH[id]?.requires || []) closure(req, seen);
    return seen;
  };

  const unreachable = [];
  const late = [];
  for (const item of ITEM_LIST) {
    if (!item.craft) continue;              // loot-only kit is not built
    s.research.completed = [...closure(item.unlock)];
    if (!craftableItems(s).some((i) => i.id === item.id)) {
      (item.unlock ? late : unreachable).push(`${item.id} (T${item.tier}, ${item.unlock || 'no unlock'})`);
    }
  }
  s.research.completed = RESEARCH_LIST.map((n) => n.id);
  const withWholeTree = craftableItems(s);
  const dead = ITEM_LIST.filter((i) => i.craft && !withWholeTree.some((c) => c.id === i.id));

  // The other direction, which this section was missing entirely.
  //
  // Deleting the unlock check in `craftableItems`, or replacing its tier gate
  // with `return true`, or deleting `canCraft`'s unlock gate, each left the
  // whole suite green: a build in which every item is craftable on day one
  // passed. "Buildable once the unlock is done" is only half a gate, and the
  // half that was missing is the one a player would notice on their first day.
  s.research.completed = [];
  const tooEarly = craftableItems(s).filter((i) => i.craft && i.unlock);

  // `canCraft` needs a fixture where research is the ONLY thing that can
  // refuse. Without one, deleting its unlock gate is invisible: the next gate
  // down answers "Needs an Armory" and the item still is not craftable, so a
  // test that only checks `ok` passes against a build with no tech gate at
  // all. That mutation survived the first version of this section.
  const bench = newStore(90);
  const bs = bench.state;
  let bid = 0;
  for (const type of ['armory', 'suit_bay']) {
    const id = `bench${++bid}`;
    bs.silo.rooms[id] = {
      id, type, floor: 1, slot: bid, width: 1, level: 1,
      powered: true, buildingUntilCycle: 0, condition: 100, staff: [], found: true,
    };
  }
  for (const k of Object.keys(bs.resources)) bs.resources[k] = 1e6;
  bs.research.completed = [];
  const slipped = ITEM_LIST.filter((i) => i.craft && i.unlock)
    .filter((i) => !/Needs research/.test(canCraft(bs, i.id).reason || ''));

  // One mutation is deliberately not covered, and it is worth naming rather
  // than leaving as a silent hole: replacing `craftableItems`' tier gate with
  // `return true` survives this suite. It survives because it is genuinely
  // redundant against the shipped data — since the armour grants were
  // corrected, every gated item's `unlock` node grants exactly its tier, so
  // the unlock check alone already refuses everything the tier check would.
  // There is no reachable state where one passes and the other fails. The
  // first half of this section asserts that alignment directly, so if an item
  // is ever added whose unlock does not grant its tier, that assertion fails
  // and this note stops being true at the same moment.

  if (tooEarly.length) {
    fail(`${tooEarly.map((i) => `${i.id} (needs ${i.unlock})`).join(', ')} is craftable with no research ` +
      'completed at all — the tech gate is not gating anything');
  } else if (slipped.length) {
    fail(`${slipped.map((i) => `${i.id} (${canCraft(bs, i.id).reason || 'allowed'})`).join(', ')} — ` +
      'canCraft did not refuse these on research grounds at a fully equipped bench with unlimited stores');
  } else if (dead.length) {
    fail(`${dead.map((i) => i.id).join(', ')} cannot be built with every research node in the game ` +
      'completed — it is priced content no player can reach');
  } else if (late.length) {
    fail(`${late.join(', ')} names an unlock that does not actually unlock it`);
  } else if (unreachable.length) {
    fail(`${unreachable.join(', ')} has no unlock and still cannot be built`);
  } else {
    ok(`all ${ITEM_LIST.filter((i) => i.craft).length} priced items are buildable, each by the node it ` +
      `names — and none of the ${ITEM_LIST.filter((i) => i.craft && i.unlock).length} gated ones before it`);
  }
}

// ---- 40. the crafted ladder did not move ------------------------------------
//
// Weapon power and armour DR moved off `BAL.combat.gearTierMult` and
// `BAL.combat.armorPerTier` onto the items. Every other tuned number in this
// game — `garrisonPowerPerMilitary`, `raid.sizeScale`, `holdGarrisonScale`,
// `garrisonResponse`, and the win-rate tables in balance.js's own comments —
// was measured against those two constants. If the crafted four came out of
// the refactor even slightly different, all of that silently stops describing
// the game.
//
// So this pins the arithmetic rather than the plumbing: the four weapons must
// carry exactly [1.0, 1.4, 1.9, 2.5] and the four armours exactly tier x 0.12,
// and `unitPower` must produce the number those imply, to the bit.
//
// Measured against a pristine HEAD snapshot before this landed: 42 fight cells
// x 600 trials a side, identical win counts and identical mean ratios in all
// 42; and `unitPower` identical across all 25 crafted weapon x armour
// combinations at three durabilities.
{
  const WANT_POWER = { pipe_gun: 1.0, service_rifle: 1.4, breaching_carbine: 1.9, mag_rifle: 2.5 };
  const drift = [];
  for (const [id, want] of Object.entries(WANT_POWER)) {
    const got = getItem(id).stats.power;
    if (got !== want) drift.push(`${id} power ${got}, was ${want}`);
  }
  for (const item of ITEM_LIST) {
    if (item.kind !== 'armor' || !item.craft) continue;
    const want = item.tier * 0.12;
    if (item.stats.dr !== want) drift.push(`${item.id} dr ${item.stats.dr}, was ${want}`);
  }
  if (drift.length) {
    fail(`the crafted ladder moved in the refactor: ${drift.join('; ')} — every balance number ` +
      'in this game was tuned against the old values and none of them describe it any more');
  } else {
    ok('the crafted ladder is bit-identical to the constants it replaced (4 weapons, 4 armours)');
  }

  // And the arithmetic actually reaches `unitPower`, which is the half a table
  // of literals cannot show. Two citizens identical but for the rifle: the
  // ratio of their power must be the ratio of the two `power` stats exactly.
  // This is *not* a test that reads its own constant — the expected ratio comes
  // from the item table and the measured one from the resolver, so a resolver
  // that ignored `stats.power` and kept a tier lookup would fail here.
  const store = newStore(31);
  const s = store.state;
  const [a, b] = s.citizenIds.slice(0, 2);
  for (const id of [a, b]) {
    const c = s.citizens[id];
    c.health = 100; c.vitality = 100; c.traits = [];
    c.stats = { ...c.stats, str: 6, agi: 6 };
    c.skills = { ...c.skills, combat: 20 };
    c.gear = { weapon: null, armor: null, suit: null };
  }
  s.military.gear.p1 = { id: 'p1', item: 'pipe_gun', durability: 100, integrity: 100, assignedTo: a, loot: false };
  s.military.gear.p2 = { id: 'p2', item: 'mag_rifle', durability: 100, integrity: 100, assignedTo: b, loot: false };
  s.citizens[a].gear.weapon = 'p1';
  s.citizens[b].gear.weapon = 'p2';
  const ratio = unitPower(s, s.citizens[b]) / unitPower(s, s.citizens[a]);
  const want = getItem('mag_rifle').stats.power / getItem('pipe_gun').stats.power;
  if (Math.abs(ratio - want) > 1e-12) {
    fail(`a Mag Rifle is worth ${ratio.toFixed(4)}x a Pipe Gun in the resolver and ${want.toFixed(4)}x ` +
      'on the item — `unitPower` is not reading `stats.power`');
  } else {
    ok(`\`unitPower\` reads the item's own power (Mag Rifle is ${ratio.toFixed(2)}x a Pipe Gun, exactly as tabled)`);
  }

  // The tier-5 cliff this refactor exists to remove. `gearTierMult` was a
  // four-entry array read by `tier - 1` with a `?? 0.8` fallback, so a tier-5
  // weapon indexed off the end and came back at 0.8 — weaker than a Pipe Gun,
  // and the best weapon in the game reading as the worst.
  s.military.gear.p2.item = 'rail_carbine';
  const five = unitPower(s, s.citizens[b]) / unitPower(s, s.citizens[a]);
  if (!(five > ratio)) {
    fail(`a tier-5 Rail-Carbine is worth ${five.toFixed(2)}x a Pipe Gun and a tier-4 Mag Rifle ` +
      `${ratio.toFixed(2)}x — the top of the ladder falls off the end of it`);
  } else {
    ok(`and a tier-5 weapon is stronger than a tier-4 one (${five.toFixed(2)}x vs ${ratio.toFixed(2)}x), not weaker`);
  }
}

// ---- 41. found kit cannot be built, and does not break the bench ------------
//
// A loot item has no `craft` block, and three call sites iterated it
// unconditionally. Measured with one loot item injected and no guards:
// `craftableItems` returned `slag_autogun`, and both `canCraft` and the
// Armory's own row builder — `Object.entries(item.craft)` at
// ui/panels/military.js:279 — threw `TypeError: Cannot convert undefined or
// null to object`. That is the whole Military tab failing to render, for a
// player whose only crime was winning a fight.
{
  const store = newStore(52);
  const s = store.state;
  s.research.completed = RESEARCH_LIST.map((n) => n.id);
  // An Armory, so `canCraft` gets past its room gate to the resource loop —
  // which is the line that actually throws.
  s.silo.rooms.wtest_armory = {
    id: 'wtest_armory', type: 'armory', floor: 3, slot: 0, width: 2, level: 1,
    condition: 100, powered: true, buildingUntilCycle: 0, staff: [], found: false,
  };

  const loot = ITEM_LIST.filter((i) => i.loot);
  if (loot.length < 6) fail(`only ${loot.length} loot items exist; the ladder needs 6`);

  const offered = craftableItems(s).filter((i) => i.loot).map((i) => i.id);
  if (offered.length) {
    fail(`the benches offered to build ${offered.join(', ')} with the whole tree finished — ` +
      'they have no recipe, so this is a crash waiting on a click');
  } else {
    ok(`no looted kit is offered at the benches, with all ${RESEARCH_LIST.length} research nodes done`);
  }

  // Every loot item, through the two functions and the panel's own expression.
  const threw = [];
  const built = [];
  for (const item of loot) {
    let check;
    try {
      check = canCraft(s, item.id);
    } catch (e) {
      threw.push(`canCraft(${item.id}) ${e.constructor.name}`);
      continue;
    }
    if (check.ok) built.push(item.id);
    try {
      // Verbatim the panel's row: `itemsOfKind(kind)` -> `Object.entries(item.craft)`.
      for (const row of itemsOfKind(item.kind)) Object.entries(row.craft).map(([k, v]) => `${v} ${k}`);
    } catch (e) {
      threw.push(`the Armory row for a ${item.kind} ${e.constructor.name}: ${e.message}`);
    }
    if (bestCraftable(item.kind, item.tier)?.loot) {
      threw.push(`bestCraftable('${item.kind}', ${item.tier}) picked a looted piece`);
    }
  }
  if (threw.length) {
    fail(`opening the Armory with looted kit in the game: ${[...new Set(threw)].join('; ')}`);
  } else if (built.length) {
    fail(`${built.join(', ')} reported itself buildable — nothing found can also be made`);
  } else {
    ok(`all ${loot.length} looted pieces refuse politely and the Armory renders (canCraft, itemsOfKind, bestCraftable)`);
  }

  // And it says why, in words, rather than falling through to "No such item."
  // Guarded, because without the guard this call is the throw itself, and a
  // section that dies here reports nothing about the sections after it.
  let reason = '';
  try {
    reason = canCraft(s, 'rail_carbine').reason;
  } catch (e) {
    reason = `${e.constructor.name}: ${e.message}`;
  }
  if (!/found/i.test(reason)) {
    fail(`the Armory's reason for a Rail-Carbine is "${reason}", which does not tell the player it is loot`);
  } else {
    ok(`and it says so: "${reason}"`);
  }
}

// ---- 42. the wasteland pays in kit, and the game can tell it apart ----------
//
// Three channels, none of which existed: a `gear` block on LOOT 3 and 4, a
// `drops` block on the two organised raider bands, and `gearChancePerMilitary`
// on the conquest sack. All three mint through the existing `GEAR_CRAFT`
// rather than a new action type, so test/harness.mjs's "no action without a
// reducer" assertion still covers them.
//
// Measured over eight 900-day campaigns after wiring: the channels fire, and
// the piece that comes back is a piece the silo could not have built.
{
  // (a) The LOOT tables, through the real `resolveExpedition`.
  //
  // Driven on the Scar with a squad that wins, over enough seeds that the
  // 0.04-0.07 chances land. The assertion is on the *piece in the rack*, not
  // on a chance in a table: a `gear` key that nothing reads would leave this
  // at zero, which is exactly how `durabilityLossPerCombat` stayed dead for
  // the project's whole history.
  const got = new Map();
  let draws = 0;
  let journalled = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const store = newStore(seed);
    const s = store.state;
    s.clock.day = 500;
    s.resources.ammo = 100000;
    const roster = s.citizenIds.slice(0, 6);
    let g = 0;
    for (const id of roster) {
      const c = s.citizens[id];
      c.health = 100; c.vitality = 100; c.morale = 80; c.traits = [];
      c.stats = { ...c.stats, str: 9, agi: 9 };
      c.skills = { ...c.skills, combat: 90 };
      c.gear = { weapon: null, armor: null, suit: null };
      for (const [slot, item] of [['weapon', 'mag_rifle'], ['armor', 'breacher_plate'], ['suit', 'suit_4']]) {
        const gid = 'wt' + ++g;
        s.military.gear[gid] = { id: gid, item, durability: 100, integrity: 100, assignedTo: id, loot: false };
        c.gear[slot] = gid;
      }
    }
    const out = resolveExpedition(s, {
      id: 7000 + seed, squadId: 1, band: 'scar', purpose: 'salvage', target: null,
      launchDay: 500, returnDay: 500, roster, leaderId: roster[0], resolved: false,
    });
    for (const line of out.journal) if (/^Recovered: /.test(line)) draws++;
    for (const a of out.actions) {
      if (a.type !== 'GEAR_CRAFT') continue;
      if (!a.loot) { fail(`the wasteland minted a ${a.item} without marking it loot`); continue; }
      got.set(a.item, (got.get(a.item) || 0) + 1);
      if (out.journal.some((l) => l.includes(getItem(a.item).name))) journalled++;
    }
  }
  const table = Object.keys(LOOT[4].gear);
  const missing = table.filter((id) => !got.has(id));
  const total = [...got.values()].reduce((a, b) => a + b, 0);
  if (!total) {
    fail(`60 Scar runs and ${draws} loot draws produced no gear at all — LOOT[4].gear is read by nothing`);
  } else if (missing.length) {
    fail(`${missing.join(', ')} never dropped in 60 Scar runs (${draws} draws) — it is in the table and unreachable`);
  } else if (journalled !== total) {
    fail(`${total - journalled} of ${total} drops were never named in the journal — the player is handed ` +
      'kit they are not told about');
  } else {
    ok(`the Scar pays in kit: ${total} pieces over 60 runs (${draws} draws), all ${table.length} items reachable, ` +
      'every one of them named in the journal');
  }
  // Nothing craftable may come down this channel. The whole point of the tier
  // is that it cannot be built, and a table typo naming `mag_rifle` would be
  // a free bench.
  const buildable = [...got.keys()].filter((id) => !getItem(id).loot);
  if (buildable.length) fail(`${buildable.join(', ')} dropped as loot and is also craftable`);
}
{
  // (b) The enemy channel at the airlock — which is where it is actually paid.
  //
  // A Warband met in the open is a funeral at every tier in the game; met at
  // your own door on home terrain it is a real fight you can win. So this is
  // the channel that pays a player for keeping a squad home, which the game
  // previously priced only in losses that did not happen. Driven through
  // `raid.simulateDay`, the real entry point, on the real day loop's data.
  let wins = 0;
  let drops = 0;
  let named = 0;
  for (let day = 1; day <= 120; day++) {
    const store = newStore(0x7000 + day);
    const s = store.state;
    s.clock.day = 400;
    s.resources.ammo = 100000;
    const ids = s.citizenIds.slice(0, 10);
    let g = 0;
    for (const id of ids) {
      const c = s.citizens[id];
      c.health = 100; c.vitality = 100; c.morale = 90; c.traits = [];
      c.stats = { ...c.stats, str: 9, agi: 9 };
      c.skills = { ...c.skills, combat: 95 };
      c.gear = { weapon: null, armor: null, suit: null };
      for (const [slot, item] of [['weapon', 'mag_rifle'], ['armor', 'breacher_plate']]) {
        const gid = 'rt' + ++g;
        s.military.gear[gid] = { id: gid, item, durability: 100, integrity: 100, assignedTo: id, loot: false };
        c.gear[slot] = gid;
      }
    }
    s.military.squads['1'] = {
      id: '1', name: 'Probe', members: ids, leaderId: ids[0], assignment: 'garrison', deployed: false,
    };
    s.military.squadIds = ['1'];
    s.world.pendingRaid = {
      siloId: Object.keys(s.world.silos)[0],
      day: 400 - BAL.raid.graceDays,
      strength: 1, // hardest band
    };
    const acts = raid.simulateDay(s);
    if (!acts.some((a) => a.type === 'STAT_BUMP' && a.stats?.raidsRepelled)) continue;
    wins++;
    const minted = acts.filter((a) => a.type === 'GEAR_CRAFT');
    drops += minted.length;
    const lines = acts.filter((a) => a.type === 'LOG_MANY').flatMap((a) => a.entries).map((e) => e.text).join(' ');
    for (const m of minted) {
      if (!m.loot) fail(`a raid minted a ${m.item} without marking it loot`);
      if (lines.includes(getItem(m.item).name)) named++;
    }
  }
  if (!wins) {
    fail('no raid was repelled in 120 attempts, so the drop channel proved nothing');
  } else if (!drops) {
    fail(`${wins} raids repelled at the airlock and not one piece of gear came off them — ` +
      'the `drops` block on the raider bands is read by nothing in raid.js');
  } else if (named !== drops) {
    fail(`${drops - named} of ${drops} pieces taken at the airlock were never written to the log`);
  } else {
    ok(`standing at the door pays: ${drops} pieces off ${wins} repelled raids, every one named in the log`);
  }
}
{
  // (c) The conquest channel, through the real `resolveRun` breach stage.
  //
  // `power.military` has decided only how hard the fight is since the world
  // table existed, and paid nothing for having been hard. This is the first
  // thing that reads it as a reward. The assertion is comparative — a hard
  // silo must pay more than a soft one — because an absolute count is a
  // restatement of the constant it is drawn from and could not detect a wrong
  // one.
  const runSack = (military, seedBase) => {
    let pieces = 0;
    let sacked = 0;
    for (let seed = 0; seed < 90; seed++) {
      const store = newStore(seedBase + seed);
      const s = store.state;
      s.clock.day = 600;
      s.resources.ammo = 100000;
      // Not the first row in the table — it is collapsed in some worlds, and
      // `resolveRun` correctly refuses to breach a hole in the ground.
      const silo = Object.values(s.world.silos).find((x) => x.status !== 'collapsed' && x.contact !== 'satellite');
      if (!silo) continue;
      silo.power = { ...silo.power, military, economy: 50, science: 30 };
      silo.conquest = { stage: 'breach', scoutRuns: 9, undermined: true, defenseMult: 0.5 };
      const roster = s.citizenIds.slice(0, 8);
      let g = 0;
      for (const id of roster) {
        const c = s.citizens[id];
        c.health = 100; c.vitality = 100; c.morale = 90; c.traits = [];
        c.stats = { ...c.stats, str: 9, agi: 9 };
        c.skills = { ...c.skills, combat: 95 };
        c.gear = { weapon: null, armor: null, suit: null };
        for (const [slot, item] of [['weapon', 'mag_rifle'], ['armor', 'breacher_plate'], ['suit', 'suit_4']]) {
          const gid = 'ct' + ++g;
          s.military.gear[gid] = { id: gid, item, durability: 100, integrity: 100, assignedTo: id, loot: false };
          c.gear[slot] = gid;
        }
      }
      const out = resolveConquestRun(s, {
        id: 8000 + seed, squadId: 1, band: BAL.conquest.band, purpose: 'breach', target: silo.id,
        launchDay: 600, returnDay: 600, roster, leaderId: roster[0], resolved: false,
      });
      if (!out.actions.some((a) => a.type === 'CONQUEST_PATCH')) continue; // breach failed
      sacked++;
      for (const a of out.actions) {
        if (a.type !== 'GEAR_CRAFT') continue;
        pieces++;
        if (!a.loot) fail(`a sack minted a ${a.item} without marking it loot`);
        // Two tables now: what any garrison keeps, and what only a hard one
        // does. Both are legitimate output of a sack; anything else is not.
        const sackTables = [...BAL.conquest.sack.gearTable, ...BAL.conquest.sack.sackEliteTable];
        if (!sackTables.includes(a.item)) fail(`a sack produced ${a.item}, which is on neither of its tables`);
        if (!out.journal.some((l) => l.includes(getItem(a.item).name))) {
          fail(`a ${a.item} came out of a silo and the report never mentioned it`);
        }
      }
    }
    return { pieces, sacked };
  };
  const soft = runSack(20, 0x2200);
  const hard = runSack(95, 0x2200);
  if (!soft.sacked || !hard.sacked) {
    fail('no breach succeeded, so the conquest drop channel proved nothing');
  } else if (!hard.pieces) {
    fail(`${hard.sacked} silos at military 95 were sacked and produced no gear — ` +
      '`gearChancePerMilitary` is read by nothing in `sack()`');
  } else if (!(hard.pieces / hard.sacked > soft.pieces / soft.sacked * 2)) {
    fail(`sacking a military-95 silo yields ${(hard.pieces / hard.sacked).toFixed(2)} pieces and a ` +
      `military-20 one ${(soft.pieces / soft.sacked).toFixed(2)} — taking a hard silo is not worth ` +
      'more than taking a soft one, so the rating still decides nothing but the difficulty');
  } else {
    ok(`a hard silo is worth taking: ${(hard.pieces / hard.sacked).toFixed(2)} pieces a sack at military 95 ` +
      `vs ${(soft.pieces / soft.sacked).toFixed(2)} at military 20`);
  }
}

// ---- 43. gear wears out, and the Armory finally has something to do ---------
//
// `BAL.gear.durabilityLossPerCombat` has existed since gear did and was read
// by nothing. `GEAR_WEAR` had a reducer and was dispatched from nowhere in
// src/. So `unitPower`'s wear term — `0.6 + 0.4 * (durability / max)` — was
// pinned at exactly 1.0 for the project's whole history, and the Armory's
// repair loop, which filters `durability < durabilityMax`, had never repaired
// a single item in any campaign anybody has ever played.
//
// The suit half is worse and separate: a suit's condition is `integrity`, its
// durability sits at 100 for ever, and the repair filter never looked at
// integrity — so suits fell to 0 (measured: campaign-end averages of 25-37,
// some at 0) and stayed there, and a suit at 0 is a breach, which is the full
// unshielded dose on everyone in the party.
{
  const store = newStore(606);
  const s = store.state;
  s.clock.day = 300;
  s.resources.ammo = 100000;
  const roster = s.citizenIds.slice(0, 8);
  let g = 0;
  const ids = [];
  for (const id of roster) {
    const c = s.citizens[id];
    c.health = 100; c.vitality = 100; c.morale = 90; c.traits = [];
    c.stats = { ...c.stats, str: 9, agi: 9 };
    c.skills = { ...c.skills, combat: 95 };
    c.gear = { weapon: null, armor: null, suit: null };
    for (const [slot, item] of [['weapon', 'mag_rifle'], ['armor', 'breacher_plate']]) {
      const gid = 'wr' + ++g;
      ids.push(gid);
      s.military.gear[gid] = { id: gid, item, durability: 100, integrity: 100, assignedTo: id, loot: false };
      c.gear[slot] = gid;
    }
  }
  const enemy = rollEnemyForce(streamFor(1, 'wear', 'e'), getEnemy('scrappers'), { sizeScale: 0.2 });
  const res = resolveCombat(s, roster, enemy, { battleId: 'wear-probe' });
  store.dispatchAll(applyResolution(s, res, { context: 'raid' }));

  const worn = ids.filter((id) => s.military.gear[id] && s.military.gear[id].durability < 100);
  const survivors = res.injuries.length;
  if (!survivors) {
    fail('nobody survived the probe fight, so this section proved nothing');
  } else if (!worn.length) {
    fail(`${survivors} people came through a fight and not one weapon or plate lost a point of ` +
      'durability — GEAR_WEAR is dispatched from nowhere and the Armory has nothing to repair');
  } else if (worn.length !== survivors * 2) {
    fail(`${survivors} survivors carried ${survivors * 2} pieces through a fight and only ${worn.length} wore`);
  } else {
    ok(`a fight wears out what was carried through it (${worn.length} pieces off ${survivors} survivors)`);
  }

  // And a worn weapon is worth less, which is what the term was for. The
  // expected figure comes from the resolver's own formula rather than from a
  // constant this file also reads, so a mutation to the wear curve fails here.
  const c0 = s.citizens[roster[0]];
  if (c0 && s.military.gear[c0.gear.weapon]) {
    const gear = s.military.gear[c0.gear.weapon];
    const after = unitPower(s, c0);
    gear.durability = BAL.gear.durabilityMax;
    const fresh = unitPower(s, c0);
    if (!(after < fresh)) {
      fail(`a weapon at ${gear.durability} durability fights exactly as well as one at full — ` +
        'the wear term is not reading durability');
    } else {
      ok(`and worn kit fights worse: ${(100 * (1 - after / fresh)).toFixed(1)}% off unit power`);
    }
  }
}
{
  // The Armory, which had never repaired anything, and specifically the suit.
  const store = newStore(607);
  const s = store.state;
  // A staffed, powered Armory.
  const room = Object.values(s.silo.rooms).find((r) => r.type === 'armory') || (() => {
    s.silo.rooms.arm = {
      id: 'arm', type: 'armory', floor: 3, slot: 0, width: 2, level: 1,
      condition: 100, powered: true, buildingUntilCycle: 0, staff: [], found: false,
    };
    return s.silo.rooms.arm;
  })();
  room.powered = true;
  room.buildingUntilCycle = 0;
  room.staff = [s.citizenIds[0]];
  s.resources.scrap = 100000;

  s.military.gear.suit9 = { id: 'suit9', item: 'suit_4', durability: 100, integrity: 4, assignedTo: null, loot: false };
  s.military.gear.gun9 = { id: 'gun9', item: 'mag_rifle', durability: 88, integrity: 100, assignedTo: null, loot: false };

  const acts = militaryCycle(s);
  const repair = acts.find((a) => a.type === 'GEAR_REPAIR');
  if (!repair) {
    fail('a staffed Armory with a rifle at 88 and a suit at 4 scheduled no repairs at all');
  } else {
    store.dispatchAll(acts);
    const suit = s.military.gear.suit9;
    const gun = s.military.gear.gun9;
    if (!(suit.integrity > 4)) {
      fail(`a suit at integrity 4 sat in a staffed Armory and came out at ${suit.integrity} — the repair ` +
        'queue reads durability only, and a suit\'s durability never moves, so suits rot to 0 and stay there');
    } else if (!(gun.durability > 88)) {
      fail(`a rifle at durability 88 came out of the Armory at ${gun.durability}`);
    } else if (!repair.repairs.some((r) => r.id === 'suit9')) {
      fail('the suit was repaired but is not in the repair list, which means something else wrote it');
    } else {
      ok(`the Armory repairs both axes: suit integrity 4 -> ${suit.integrity.toFixed(1)}, ` +
        `rifle durability 88 -> ${gun.durability.toFixed(1)}`);
    }
  }
}

// ---- 44. readiness is a fraction, and stays one ----------------------------
//
// `readiness` is documented "0-1", drawn as a meter, and printed as a
// percentage by test/expedition.mjs. Its equipment term was `tier / 4`, which
// was correct while 4 was the top of the ladder. A tier-5 looted piece scores
// 1.25, the weighted sum runs to 1.125, and the meter overflows its own track.
{
  const store = newStore(808);
  const s = store.state;
  s.resources.ammo = 100000;
  const ids = s.citizenIds.slice(0, 4);
  let g = 0;
  for (const id of ids) {
    const c = s.citizens[id];
    c.health = 100; c.morale = 100; c.traits = [];
    c.skills = { ...c.skills, combat: 100 };
    c.gear = { weapon: null, armor: null, suit: null };
    for (const [slot, item] of [['weapon', 'rail_carbine'], ['armor', 'compact_cuirass']]) {
      const gid = 'rd' + ++g;
      s.military.gear[gid] = { id: gid, item, durability: 100, integrity: 100, assignedTo: id, loot: false };
      c.gear[slot] = gid;
    }
  }
  s.military.squads['1'] = {
    id: '1', name: 'Best', members: ids, leaderId: ids[0], assignment: 'garrison', deployed: false,
  };
  s.military.squadIds = ['1'];

  const best = readiness(s, '1');
  if (!(best <= 1)) {
    fail(`a squad in the best kit in the game reads readiness ${best.toFixed(3)} — the equipment term ` +
      'divides tier by 4 and a tier-5 item is worth 1.25 of a full slot');
  } else if (!(best > 0.9)) {
    fail(`a squad at combat 100, morale 100, health 100 and full stores in tier-5 kit reads only ` +
      `${best.toFixed(3)} — the clamp is eating the top of the scale`);
  } else {
    ok(`the best-equipped squad in the game reads readiness ${best.toFixed(3)}, which is still a fraction`);
  }
}

// ---- 45. every stat on an item decides something ---------------------------
//
// Eight stats, each with exactly one read site. A stat that nothing reads is
// how `durabilityLossPerCombat` spent this project's entire history declared,
// documented and dead, so each one here is driven to an outcome a player would
// see rather than checked for existence.
//
// `power` is §40's. These are the other seven.
{
  // --- dr, through the resolver ------------------------------------------
  // Two citizens identical but for the plate. The expected ratio comes from
  // the item table and the measured one from `unitPower`, so a resolver that
  // kept `1 + tier * armorPerTier` would land wrong: the Slag Plate and the
  // Breacher Plate are both tier 4 and would come out identical.
  const store = newStore(41);
  const s = store.state;
  const [a, b] = s.citizenIds.slice(0, 2);
  for (const id of [a, b]) {
    const c = s.citizens[id];
    c.health = 100; c.vitality = 100; c.traits = [];
    c.stats = { ...c.stats, str: 6, agi: 6 };
    c.skills = { ...c.skills, combat: 20 };
    c.gear = { weapon: null, armor: null, suit: null };
  }
  s.military.gear.a1 = { id: 'a1', item: 'slag_plate', durability: 100, integrity: 100, assignedTo: a, loot: true };
  s.military.gear.a2 = { id: 'a2', item: 'breacher_plate', durability: 100, integrity: 100, assignedTo: b, loot: false };
  s.citizens[a].gear.armor = 'a1';
  s.citizens[b].gear.armor = 'a2';
  const measured = unitPower(s, s.citizens[b]) / unitPower(s, s.citizens[a]);
  const wanted = (1 + getItem('breacher_plate').stats.dr) / (1 + getItem('slag_plate').stats.dr);
  if (Math.abs(measured - wanted) > 1e-12) {
    fail(`a Breacher Plate is worth ${measured.toFixed(5)}x a Slag Plate in the resolver and ` +
      `${wanted.toFixed(5)}x on the items — \`unitPower\` is not reading \`stats.dr\`, and those two ` +
      'are the same tier, so a tier lookup cannot tell them apart at all');
  } else {
    ok(`\`unitPower\` reads the item's own dr (two tier-4 plates differ by ${((measured - 1) * 100).toFixed(1)}%)`);
  }

  // The check above derives what it wants from the same item table it is
  // testing, so it proves the resolver reads the field and CANNOT detect a
  // wrong value in it — set both plates to the same `dr` and it passes at a
  // ratio of 1.0. Mutation-tested; that is exactly what happened.
  //
  // So the values get their own assertion, and it is the design claim rather
  // than a copy of the numbers: within the crafted ladder a higher tier
  // dominates a lower one, but the *looted* pieces must each be beaten by
  // something else on at least one axis, or there is no decision in them and
  // the whole loot tier is a straight upgrade with extra words.
  const dom = [];
  const plate = getItem('slag_plate').stats;
  const breacher = getItem('breacher_plate').stats;
  const cuirass = getItem('compact_cuirass').stats;
  if (!(plate.dr < breacher.dr)) dom.push('the Slag Plate turns as many rounds as a Breacher Plate');
  if (!(plate.soak > breacher.soak)) dom.push('and spreads no more of the ones it does not');
  if (!(cuirass.dr > breacher.dr)) dom.push('the Compact Cuirass is not the best plate in the game');
  if (!(cuirass.soak < plate.soak)) dom.push('and it is not beaten by the Slag Plate on wounds either');
  const gun = getItem('slag_autogun').stats;
  const mag = getItem('mag_rifle').stats;
  if (!(gun.power > mag.power)) dom.push('the Slag Autogun does not out-hit the Mag Rifle');
  if (!(gun.ammo > mag.ammo)) dom.push('and does not pay for it in ammunition');
  if (!(gun.pierce < mag.pierce)) dom.push('and does not pay for it in pierce either');
  if (!(getItem('garrison_rifle').stats.ammo < mag.ammo)) dom.push('the Garrison Rifle is not the cheapest tier-4 to feed');
  if (!(getItem('garrison_rifle').stats.power < mag.power)) dom.push('and is not the weakest');
  if (dom.length) {
    fail(`the looted kit is dominated rather than a choice: ${dom.join('; ')} — a loot tier that is ` +
      'strictly better than the crafted one is not a decision, it is a reward for waiting');
  } else {
    ok('every looted piece is beaten by something else on at least one axis (dr/soak, power/ammo/pierce)');
  }
}
{
  // --- soak, where the player sees it: how hurt people come home ---------
  //
  // Pinned on a fight nobody can lose, so the outcome band, the casualty draw
  // and every rng draw are identical between the two runs and the only thing
  // left is the plate. The Padded Vest soaks nothing and the Slag Plate soaks
  // 0.45, so the wounds must come back in that ratio.
  const wounds = (armour) => {
    const store = newStore(43);
    const s = store.state;
    s.clock.day = 200;
    s.resources.ammo = 100000;
    const roster = s.citizenIds.slice(0, 6);
    let g = 0;
    for (const id of roster) {
      const c = s.citizens[id];
      c.health = 100; c.vitality = 100; c.morale = 90; c.traits = [];
      c.stats = { ...c.stats, str: 9, agi: 9 };
      c.skills = { ...c.skills, combat: 95 };
      c.gear = { weapon: null, armor: null, suit: null };
      for (const [slot, item] of [['weapon', 'mag_rifle'], ['armor', armour]]) {
        const gid = 'sk' + ++g;
        s.military.gear[gid] = { id: gid, item, durability: 100, integrity: 100, assignedTo: id, loot: false };
        c.gear[slot] = gid;
      }
    }
    const enemy = rollEnemyForce(streamFor(1, 'soak', 'e'), getEnemy('scrappers'), { sizeScale: 0.2 });
    const res = resolveCombat(s, roster, enemy, { battleId: 'soak-probe' });
    return {
      total: res.injuries.reduce((x, i) => x - i.health, 0),
      cas: res.casualties.length,
      win: res.outcome.key,
    };
  };
  const bare = wounds('padded_vest');
  const plated = wounds('slag_plate');
  const ratio = 1 - getItem('slag_plate').stats.soak;
  // Both sides of the comparison below read `slag_plate.stats.soak`, so a soak
  // of 0 would satisfy it trivially at a ratio of 1.0 — mutation-tested, and
  // it did. The probe therefore refuses to run on a plate that soaks nothing.
  // What the value *should* be is the non-domination assertion's question.
  if (!(getItem('slag_plate').stats.soak > 0.2)) {
    fail(`the Slag Plate soaks ${getItem('slag_plate').stats.soak}, so this probe cannot see anything — ` +
      'the piece whose whole identity is bringing people home in one piece absorbs nothing');
  } else if (bare.win !== plated.win || bare.cas !== plated.cas) {
    fail(`the soak probe did not hold the fight still (${bare.win}/${plated.win}) — it proves nothing`);
  } else if (!bare.total) {
    fail('nobody was hurt in the soak probe, so it proves nothing');
  } else if (Math.abs(plated.total / bare.total - ratio) > 0.03) {
    fail(`the same fight cost ${bare.total} health in Padded Vests and ${plated.total} in Slag Plates — ` +
      `a ratio of ${(plated.total / bare.total).toFixed(3)} against the ${ratio.toFixed(2)} the plate's ` +
      '`soak` promises. Armour is not deciding how hurt people come home');
  } else {
    ok(`\`soak\` decides what a fight costs: ${bare.total} health in Padded Vests, ${plated.total} in ` +
      `Slag Plates, same fight, same outcome (${(plated.total / bare.total).toFixed(2)}x)`);
  }
}
{
  // --- pierce, which is not the tier ------------------------------------
  //
  // The whole reason `pierce` is a stat rather than a rank: the Slag Autogun
  // is a tier-4 weapon that punches like a tier-3 one, so it out-hits a Mag
  // Rifle everywhere except in front of the one thing that has to be punched
  // through. Both weapons are tier 4, so a resolver reading `item.tier` cannot
  // separate them and this section fails.
  const blocked = (weapon, minWeaponTier) => {
    const store = newStore(45);
    const s = store.state;
    s.clock.day = 300;
    s.resources.ammo = 100000;
    const roster = s.citizenIds.slice(0, 6);
    let g = 0;
    for (const id of roster) {
      const c = s.citizens[id];
      c.health = 100; c.vitality = 100; c.morale = 80; c.traits = [];
      c.gear = { weapon: null, armor: null, suit: null };
      const gid = 'pc' + ++g;
      s.military.gear[gid] = { id: gid, item: weapon, durability: 100, integrity: 100, assignedTo: id, loot: false };
      c.gear.weapon = gid;
    }
    const enemy = {
      id: 'wall', name: 'Something Armoured', count: 1, level: 1, modifier: null,
      power: 40, human: false, displayName: 'Something Armoured',
      def: { id: 'wall', name: 'Something Armoured', human: false, minWeaponTier },
    };
    const res = resolveCombat(s, roster, enemy, { battleId: 'pierce-probe' });
    return res.log.some((l) => /will go through it/.test(l));
  };
  const problems = [];
  if (blocked('mag_rifle', 4)) problems.push('a Mag Rifle (pierce 4) was stopped by a tier-4 gate');
  if (!blocked('slag_autogun', 4)) problems.push('a Slag Autogun (pierce 3) went through a tier-4 gate');
  if (blocked('slag_autogun', 3)) problems.push('a Slag Autogun (pierce 3) was stopped by a tier-3 gate');
  if (!blocked('service_rifle', 3)) problems.push('a Service Rifle (pierce 2) went through a tier-3 gate');
  // And the gate has to exist in the game, not just in this fixture.
  //
  // The probe above builds its own enemy, which is fine for isolating the
  // resolver and useless as evidence that the stat matters: with the Hulk's 3
  // as the only gate in any table, `pierce` and `tier` admitted an identical
  // set of weapons, so a stat with its own read site decided nothing a tier
  // index would not have. The Broodmother carries the tier-4 gate now, which
  // is what the Slag Autogun's whole trade is against.
  const gates = [...new Set(Object.values(ENEMIES).map((e) => e.minWeaponTier).filter(Boolean))];
  const weapons = ITEM_LIST.filter((i) => i.kind === 'weapon');
  const discriminating = gates.filter((g) => {
    const p = weapons.filter((i) => i.stats.pierce >= g).map((i) => i.id).sort().join();
    const t = weapons.filter((i) => i.tier >= g).map((i) => i.id).sort().join();
    return p !== t;
  });
  if (!discriminating.length) {
    problems.push(`no enemy in the game has a gate that pierce and tier answer differently ` +
      `(gates present: ${gates.join(', ') || 'none'}) — the stat is decoration`);
  }

  if (problems.length) {
    fail(`the armour gate is reading weapon tier, not \`pierce\`: ${problems.join('; ')} — the Mag ` +
      'Rifle and the Slag Autogun are both tier 4 and must not be interchangeable in front of a Hulk');
  } else {
    ok(`\`pierce\` and not tier decides what gets through, and a real enemy asks: ` +
      `gate ${discriminating.join(', ')} admits a Mag Rifle and refuses a Slag Autogun, both tier 4`);
  }
}
{
  // --- ammo appetite, at the airlock ------------------------------------
  //
  // Charged per weapon rather than per head, which is the cost side of the
  // stat: the hardest-hitting weapon in the game is also the one that can
  // leave a squad standing at the door. Measured through `canLaunch`, which is
  // the gate that actually opens.
  const cost = (weapon) => {
    const store = newStore(47);
    const s = store.state;
    for (const r of Object.values(s.silo.rooms)) { r.powered = true; r.buildingUntilCycle = 0; }
    s.silo.rooms.al = {
      id: 'al', type: 'airlock', floor: 1, slot: 0, width: 2, level: 3,
      condition: 100, powered: true, buildingUntilCycle: 0, staff: [], found: false,
    };
    for (const k of Object.keys(s.resources)) s.resources[k] = 100000;
    const ids = s.citizenIds.slice(0, 6);
    let g = 0;
    for (const id of ids) {
      const c = s.citizens[id];
      c.health = 100; c.status = 'idle';
      c.gear = { weapon: null, armor: null, suit: null };
      for (const [slot, item] of [['weapon', weapon], ['suit', 'suit_4']]) {
        const gid = 'am' + ++g;
        s.military.gear[gid] = { id: gid, item, durability: 100, integrity: 100, assignedTo: id, loot: false };
        c.gear[slot] = gid;
      }
    }
    s.military.squads['1'] = {
      id: '1', name: 'Probe', members: ids, leaderId: ids[0], assignment: 'garrison', deployed: false,
    };
    s.military.squadIds = ['1'];
    const check = canLaunch(s, '1', 'deep');
    return check.ok ? check.cost : null;
  };
  const lean = cost('pipe_gun');
  const hungry = cost('slag_autogun');
  const base = cost('service_rifle');
  if (!lean || !hungry || !base) {
    fail('the appetite probe could not launch, so it proves nothing');
  } else if (lean.food !== hungry.food || lean.water !== hungry.water) {
    fail('the appetite stat moved food and water, which are charged per body and must not move');
  } else if (!(hungry.ammo > base.ammo && base.ammo > lean.ammo)) {
    fail(`the airlock asks for ${lean.ammo} rounds for Pipe Guns, ${base.ammo} for Service Rifles and ` +
      `${hungry.ammo} for Slag Autoguns — the supply bill is not reading \`stats.ammo\``);
  } else {
    const want = getItem('slag_autogun').stats.ammo / getItem('pipe_gun').stats.ammo;
    const got = hungry.ammo / lean.ammo;
    if (Math.abs(got - want) > 0.05) {
      fail(`autoguns cost ${got.toFixed(2)}x pipe guns to supply and the items say ${want.toFixed(2)}x`);
    } else {
      ok(`\`ammo\` is charged per weapon: a deep run wants ${lean.ammo} rounds on Pipe Guns and ` +
        `${hungry.ammo} on Slag Autoguns (${got.toFixed(2)}x, same six people)`);
    }
  }
}
{
  // --- band, shielding and wear, on the suits ---------------------------
  //
  // `band` is the launch gate. It is a separate number from the tier because
  // the Registry Skin is a tier-5 suit and there is no band 5 — under the old
  // `degradePerHourOutside[tier - 1]` it also indexed off the end of a
  // four-entry array and fell back to 0.55, the worst value in it, so the best
  // suit in the game read as the worst.
  const run = (suit, band, seed) => {
    const store = newStore(seed);
    const s = store.state;
    s.clock.day = 600;
    for (const k of Object.keys(s.resources)) s.resources[k] = 100000;
    s.silo.rooms.al2 = {
      id: 'al2', type: 'airlock', floor: 1, slot: 0, width: 2, level: 3,
      condition: 100, powered: true, buildingUntilCycle: 0, staff: [], found: false,
    };
    const ids = s.citizenIds.slice(0, 6);
    let g = 0;
    for (const id of ids) {
      const c = s.citizens[id];
      c.health = 100; c.vitality = 100; c.morale = 80; c.status = 'idle'; c.traits = [];
      c.stats = { ...c.stats, str: 9, agi: 9 };
      c.skills = { ...c.skills, combat: 95 };
      c.gear = { weapon: null, armor: null, suit: null };
      for (const [slot, item] of [['weapon', 'mag_rifle'], ['armor', 'breacher_plate'], ['suit', suit]]) {
        const gid = 'su' + ++g;
        s.military.gear[gid] = { id: gid, item, durability: 100, integrity: 100, assignedTo: id, loot: false };
        c.gear[slot] = gid;
      }
    }
    s.military.squads['1'] = {
      id: '1', name: 'Probe', members: ids, leaderId: ids[0], assignment: 'garrison', deployed: false,
    };
    s.military.squadIds = ['1'];
    const gate = canLaunch(s, '1', band);
    const out = resolveExpedition(s, {
      id: 9100 + seed, squadId: '1', band, purpose: 'salvage', target: null,
      launchDay: 600, returnDay: 600, roster: ids, leaderId: ids[0], resolved: false,
    });
    const resolve = out.actions.find((x) => x.type === 'EXPEDITION_RESOLVE');
    return { gate, integrity: resolve.suitIntegrity, dose: resolve.radiation };
  };

  // (a) the launch gate.
  //
  // Stated plainly because it matters to anyone reading this later: on the
  // shipped band table these three assertions CANNOT tell `stats.band` from
  // `item.tier`. Every suit's band equals its tier except the Registry Skin's,
  // which is tier 5 and band 4 — and since the highest band in the game asks
  // for suitTier 4, `5 >= 4` and `4 >= 4` both admit it. Mutation-tested:
  // swapping the gate back to `item.tier` leaves all three green.
  //
  // What they do pin is the gate's behaviour, which is worth pinning on its
  // own. The two assertions below them are the ones that are about the field.
  const gates = {
    t3: run('suit_3', 'scar', 49).gate,
    t4: run('suit_4', 'scar', 49).gate,
    skin: run('registry_skin', 'scar', 49).gate,
  };
  if (gates.t3.ok) {
    fail('a squad in tier-3 suits was allowed onto the Scar — the launch gate is not reading `stats.band`');
  } else if (!gates.t4.ok || !gates.skin.ok) {
    fail(`the Scar refused ${!gates.t4.ok ? 'a tier-4 suit' : 'a Registry Skin'}: ` +
      `"${(gates.t4.ok ? gates.skin : gates.t4).reason}" — a tier-5 suit must open the band it is built for`);
  } else {
    ok('`band` gates the airlock: tier-3 suits are refused the Scar, tier-4 and the tier-5 Skin are not');
  }

  // Why the field exists at all, which is the part a tier can never say.
  //
  // A suit's rank and the ground it is rated for are different questions, and
  // the Registry Skin is the proof: it is the best suit in the game and there
  // is no band above the Scar for it to open. Under `item.tier` it claims
  // band 5, which does not exist — the same class of mistake as
  // `gearTierMult[4]`, an index off the end of a table that happens not to
  // crash. If somebody ever makes every suit's band equal its tier, the field
  // is pure duplication and should be deleted rather than left to rot.
  const topBand = Math.max(...BANDS.map((x) => x.suitTier));
  const overclaimed = ITEM_LIST.filter((i) => i.kind === 'suit' && i.stats.band > topBand);
  const differs = ITEM_LIST.filter((i) => i.kind === 'suit' && i.stats.band !== i.tier);
  if (overclaimed.length) {
    fail(`${overclaimed.map((i) => `${i.id} (band ${i.stats.band})`).join(', ')} is rated for ground ` +
      `that does not exist — the deepest band in the game asks for suit tier ${topBand}`);
  } else if (!differs.length) {
    fail('every suit\'s `band` is just its `tier`, so the field decides nothing and is duplication');
  } else {
    ok(`and \`band\` is not \`tier\`: ${differs.map((i) => `${i.id} is tier ${i.tier}, band ${i.stats.band}`).join('; ')}`);
  }

  // (b) `wear` and `shielding`, measured on the approach band.
  //
  // NOT on the Scar, and the reason is a finding rather than a convenience.
  // Ten days out floors integrity at 0 for almost everything — measured over
  // 12 seeds a side, tier-1 suits came home at 0 in 11 runs, tier-2 in 10,
  // tier-3 in 7, and even tier-4 in 3. That is the exact mirror of the
  // radiation defect this design already routes around: dose saturates at the
  // 100 ceiling and integrity saturates at the 0 floor, and a stat cannot
  // decide anything in a range where every value gives the same answer. The
  // approach band is six days and nothing floors there, so it is where the
  // stat is actually legible.
  const mean = (suit) => {
    const runs = [];
    for (let seed = 60; seed < 70; seed++) runs.push(run(suit, 'approach', seed));
    return {
      integrity: runs.reduce((a, r) => a + r.integrity, 0) / runs.length,
      dose: runs.reduce((a, r) => a + r.dose, 0) / runs.length,
      floored: runs.filter((r) => r.integrity <= 0).length,
    };
  };
  const t3 = mean('suit_3');
  const t4 = mean('suit_4');
  const skin = mean('registry_skin');

  if (t3.floored || t4.floored || skin.floored) {
    fail('the wear probe floored at 0, so it cannot separate the suits and proves nothing');
  } else if (!(skin.integrity > t4.integrity && t4.integrity > t3.integrity)) {
    fail(`six days out ends with suits at ${t3.integrity.toFixed(1)} (T3), ${t4.integrity.toFixed(1)} (T4) ` +
      `and ${skin.integrity.toFixed(1)} (Skin) — a better suit is not surviving the walk any better, ` +
      'so `stats.wear` is not being read');
  } else if (Math.abs(skin.dose - t4.dose) > 0.5) {
    fail(`the Registry Skin came home with ${skin.dose.toFixed(0)} rad against a tier-4 suit's ` +
      `${t4.dose.toFixed(0)}. Its advantage is meant to be \`wear\`, not \`shielding\` — dose clamps at ` +
      '100 on every band a tier-4 suit can reach, so a shielding advantage there is a stat nobody can see');
  } else if (!(t3.dose > t4.dose)) {
    fail(`a tier-3 suit takes ${t3.dose.toFixed(0)} rad and a tier-4 one ${t4.dose.toFixed(0)} — ` +
      '`stats.shielding` is not reaching the dose');
  } else {
    ok(`\`wear\` is where the tier-5 suit earns its place: six days out ends at ${t3.integrity.toFixed(0)}` +
      ` / ${t4.integrity.toFixed(0)} / ${skin.integrity.toFixed(0)} integrity, the Skin and the tier-4 ` +
      `suit at the same ${skin.dose.toFixed(0)} rad (mean of 10 runs each)`);
  }
}

// ---- 46. every doctrine node does something ---------------------------------
//
// This is the section the whole feature rests on.
//
// The characteristic bug in this codebase is a declared effect that nothing
// reads. `durabilityLossPerCombat` and `GEAR_WEAR` were dead for the entire
// project. `traits.temporary` was read nowhere, so grief never lifted and a
// quarter of the silo carried it permanently. `armorTier` was off by one, so a
// priced tier-4 plate could not be built with all 48 research nodes complete.
// Every one of those shipped green, because nothing asked whether the number
// was connected to anything.
//
// A talent tree is the worst place in the game to do that again: the player
// spends a scarce currency, permanently, on a node whose only evidence is its
// own description. So this does not test thirteen hand-picked behaviours — it
// **iterates the node table** and demands a probe for every entry. Add a
// fourteenth node and this section fails until somebody proves it works.
//
// Each probe returns a number, measured with the node off and then on. The
// direction is asserted too, because "it changed" is satisfied by a sign error.
{
  const withNodes = (store, ids) => {
    store.state.doctrine = { points: 0, earned: 0, taken: ids, frontier: 0 };
    return store.state;
  };

  /** A silo with one crewed squad, kitted, for the probes that need a fight. */
  const squadFixture = (seed, ids) => {
    const store = newStore(seed);
    const s = withNodes(store, ids);
    new Game(store).runDays(2);
    store.dispatchAll(autoAssign(s));
    const roster = s.citizenIds.slice(0, 6);
    s.military.squads[1] = { id: 1, name: 'Probe', members: roster, leaderId: roster[0], deployed: false, assignment: 'garrison' };
    s.military.squadIds = [1];
    for (const id of roster) {
      const c = s.citizens[id];
      c.squadId = 1;
      c.status = 'training';
      c.skills.combat = 20;
      c.health = 100;
    }
    return { store, s, roster };
  };

  // Probe per node id. Each returns a number that the node claims to move.
  const PROBES = {
    debrief: (ids) => {
      const s = withNodes(newStore(3), ids);
      return commendationsFor(s, { band: 'near', casualties: [] });
    },
    cadre: (ids) => {
      const { store, s } = squadFixture(51, ids);
      // Feed it people until the reducer refuses.
      for (const id of s.citizenIds) {
        store.dispatch({ type: 'SQUAD_MEMBER', squadId: 1, citizenId: id });
      }
      return s.military.squads[1].members.length;
    },
    spearhead: (ids) => {
      const { s, roster } = squadFixture(52, ids);
      return unitPower(s, s.citizens[roster[0]], { partySize: 4 });
    },
    succession: (ids) => {
      const { store, s, roster } = squadFixture(53, ids);
      s.citizens[roster[0]].skills.combat = 60;
      s.citizens[roster[1]].skills.combat = 20;
      store.dispatch({ type: 'CITIZEN_DIE', id: roster[0], cause: 'a probe', text: 'a probe' });
      return s.citizens[roster[1]].skills.combat;
    },
    hard_school: (ids) => {
      const { s, roster } = squadFixture(54, ids);
      const c = s.citizens[roster[0]];
      const before = c.skills.combat;
      for (let d = 0; d < 30; d++) {
        s.clock.day += 1;
        for (const a of populationDay(s, {})) {
          if (a.type !== 'CITIZENS_PATCH') continue;
          for (const p of a.patches) {
            if (p.id === c.id && p.skills) c.skills = p.skills;
          }
        }
      }
      return c.skills.combat - before;
    },
    discipline: (ids) => {
      // Wounds are rolled, so this is a sum over fixed seeds rather than one
      // fight: a single roll can land the same either way.
      let total = 0;
      for (let seed = 0; seed < 8; seed++) {
        const { s, roster } = squadFixture(200 + seed, ids);
        const before = roster.reduce((a, id) => a + s.citizens[id].health, 0);
        const out = resolveExpedition(s, {
          id: 1, squadId: 1, band: 'deep', purpose: 'salvage', target: null,
          launchDay: 10, returnDay: 10, roster, leaderId: roster[0], resolved: false,
        });
        for (const a of out.actions) {
          if (a.type === 'CITIZENS_PATCH') {
            for (const p of a.patches || []) {
              if (p.health != null && s.citizens[p.id]) s.citizens[p.id].health = p.health;
            }
          } else if (a.type === 'CITIZEN_INJURE' && s.citizens[a.id]) {
            s.citizens[a.id].health += a.health || 0;
          }
        }
        total += before - roster.reduce((a, id) => a + s.citizens[id].health, 0);
      }
      return total;
    },
    pockets: (ids) => sumFromRuns(ids, 'loot'),
    prospectors: (ids) => sumFromRuns(ids, 'artifacts'),
    wardens: (ids) => {
      const { s, roster } = squadFixture(55, ids);
      return unitPower(s, s.citizens[roster[0]], { mutant: true });
    },
    muster: (ids) => {
      const { s, roster } = squadFixture(56, ids);
      // Somebody who has been outside and is not in a squad.
      const outsider = s.citizens[s.citizenIds.find((id) => !roster.includes(id))];
      outsider.traits = [...outsider.traits, 'veteran'];
      outsider.status = 'idle';
      outsider.age = 30;
      return raid.defenders(s).length;
    },
    cache: (ids) => {
      const s = withNodes(newStore(57), ids);
      s.resources.ammo = 0;
      return ammoFactor(s, 6);
    },
    clean_room: (ids) => {
      const { store, s, roster } = squadFixture(58, ids);
      for (const id of roster) s.citizens[id].radiation = 40;
      s.resources.filters = 100;
      store.dispatch({ type: 'DECON', members: roster, radiation: 40 });
      // Lower is better here, so return what is left removed-side-up.
      return 40 - s.citizens[roster[0]].radiation;
    },
    sealed: (ids) => {
      const { store, s } = squadFixture(59, ids);
      s.world.pendingRaid = { siloId: Object.keys(s.world.silos)[0], day: 1, strength: 30 };
      s.clock.day = 1 + BAL.raid.graceDays;
      for (const k of BAL.raid.theftKeys) s.resources[k] = 1000;
      let stolen = 0;
      for (const a of raid.simulateDay(s)) {
        if (a.type !== 'RESOURCE_DELTA') continue;
        for (const v of Object.values(a.deltas || {})) if (v < 0) stolen -= v;
      }
      return stolen;
    },
  };

  /** Total loot tonnage or artifact count over fixed seeds. */
  function sumFromRuns(ids, which) {
    let total = 0;
    for (let seed = 0; seed < 8; seed++) {
      const { s, roster } = squadFixture(300 + seed, ids);
      const out = resolveExpedition(s, {
        id: 1, squadId: 1, band: 'deep', purpose: 'salvage', target: null,
        launchDay: 10, returnDay: 10, roster, leaderId: roster[0], resolved: false,
      });
      const res = out.actions.find((a) => a.type === 'EXPEDITION_RESOLVE');
      const bag = (which === 'loot' ? res?.loot : res?.artifacts) || {};
      for (const v of Object.values(bag)) total += v;
    }
    return total;
  }

  // Which way each node should move its probe.
  const UP = new Set(['debrief', 'cadre', 'spearhead', 'succession', 'hard_school',
    'pockets', 'prospectors', 'wardens', 'muster', 'cache', 'clean_room']);

  const missing = DOCTRINE_LIST.filter((n) => !PROBES[n.id]).map((n) => n.id);
  if (missing.length) {
    fail(`${missing.join(', ')} has no probe here, so nothing proves the node does anything — ` +
      'add one before shipping a talent the player pays for');
  }

  const dead = [];
  const backwards = [];
  const lines = [];
  for (const node of DOCTRINE_LIST) {
    const probe = PROBES[node.id];
    if (!probe) continue;
    // The node under test plus whatever it needs to be legal. The ledger is
    // set directly rather than bought, because this section is about the
    // effect, not the shop — §49 covers the buying.
    const off = probe([]);
    const on = probe([node.id]);
    lines.push(`${node.id} ${Number(off).toFixed(2)}→${Number(on).toFixed(2)}`);
    if (on === off) { dead.push(`${node.id} (${node.proves} stayed at ${off})`); continue; }
    const wentUp = on > off;
    if (wentUp !== UP.has(node.id)) {
      backwards.push(`${node.id} (${off} → ${on}, expected to go ${UP.has(node.id) ? 'up' : 'down'})`);
    }
  }

  if (dead.length) {
    fail(`${dead.join('; ')} — the player buys this and nothing happens`);
  } else if (backwards.length) {
    fail(`${backwards.join('; ')} — the effect is wired backwards`);
  } else {
    ok(`all ${DOCTRINE_LIST.length} doctrine nodes move the number they claim to`);
    ok(`  ${lines.join('  ')}`);
  }
}

// ---- 47. the player can actually reach what they paid for ------------------
//
// §46 proves every doctrine node moves a number. It proved that for Cadre by
// dispatching `SQUAD_MEMBER` directly — and `SQUAD_MEMBER` is dispatched from
// exactly one place in the whole game, the `+` button on a squad card, which
// was gated on the bare `BAL.military.squadMax`. So the reducer honoured Cadre
// and the only path a player has did not. Twelve commendations, spent
// permanently, closing the other half of a pair, for nothing — and if a squad
// somehow reached ten the card printed "10/8".
//
// Testing the reducer is not testing the game. This section covers the two
// halves of that lesson: the cap has one definition, and the UI uses it.
{
  // One definition. A second copy of a rule is how the first one goes stale,
  // and this is a source check because that is the level the bug lived at:
  // both expressions were individually correct and they disagreed.
  const sim = readSource('../src/sim/military.js');
  const offenders = [];
  for (const rel of ['../src/ui/panels/military.js', '../src/core/reducers.js']) {
    if (readSource(rel).includes('BAL.military.squadMax')) offenders.push(rel.replace('../', ''));
  }
  if (!sim.includes('export function squadCap')) {
    fail('sim/military.js no longer exports squadCap, so there is no single definition of the cap');
  } else if (offenders.length) {
    fail(`${offenders.join(', ')} reads BAL.military.squadMax directly instead of squadCap(state) — ` +
      'that is exactly how Cadre came to be unreachable');
  } else {
    ok('the squad cap has one definition, and the reducer and the panel both use it');
  }

  // And behaviourally: the gate the `+` button consults must move with the
  // node, not just the gate inside the reducer.
  const store = newStore(71);
  const s = store.state;
  new Game(store).runDays(2);
  store.dispatchAll(autoAssign(s));
  const bare = squadCap(s);
  s.doctrine = { points: 0, earned: 0, taken: ['debrief', 'cadre'], frontier: 0 };
  const withCadre = squadCap(s);

  if (withCadre !== bare + DOCTRINE_NODES.cadre.effect.squadMaxBonus) {
    fail(`the cap the panel reads went ${bare} -> ${withCadre}, which is not what Cadre grants`);
  } else {
    // Fill a squad through the reducer and check the panel's own gate agrees
    // that it is full at the new number rather than the old one.
    s.military.squads[1] = { id: 1, name: 'Probe', members: [], leaderId: null, deployed: false, assignment: 'garrison' };
    s.military.squadIds = [1];
    for (const id of s.citizenIds) store.dispatch({ type: 'SQUAD_MEMBER', squadId: 1, citizenId: id });
    const filled = s.military.squads[1].members.length;
    if (filled !== withCadre) {
      fail(`a squad filled to ${filled} against a displayed cap of ${withCadre} — the card would print ${filled}/${withCadre}`);
    } else {
      ok(`and Cadre reaches the player: the card's own gate goes ${bare} to ${withCadre}, and a squad fills to ${filled}`);
    }
  }
}

// ---- 48. the auto-equipper issues the better weapon ------------------------
//
// `equipBest` is the ONLY thing in the whole game that dispatches
// `GEAR_ASSIGN` — there is no manual loadout screen — so whatever it prefers
// is what every soldier carries, permanently and without appeal. It ranked on
// `tier` and broke ties on `durability`, which was correct while a tier *was*
// its stats. The loot items ended that: two pieces now share a tier and
// differ, and the ranking could not see the difference.
//
// Measured before the fix: a freshly looted Slag Autogun outranked a lightly
// worn Magnetic Rifle, so the best soldier in the silo was handed the weapon
// that costs 82% more ammunition for 4% more power and a lost pierce tier.
{
  const store = newStore(83);
  const s = store.state;
  new Game(store).runDays(2);
  store.dispatchAll(autoAssign(s));
  const c = s.citizens[s.citizenIds[0]];
  c.gear = { weapon: null, armor: null, suit: null };

  // The exact trap: the worse weapon in perfect condition against the better
  // one that has seen a couple of fights.
  // Two tier-4 weapons where the tier ranking and the power ranking disagree:
  // the Garrison Rifle is pristine and weaker, the Magnetic Rifle is slightly
  // worn and stronger. On tier they tie, so durability decides and the worse
  // gun wins; on effective power the better gun wins by 0.05. Any fixture
  // where the two rankings agree proves nothing about which one is in use.
  s.military.gear.trap = { id: 'trap', item: 'garrison_rifle', kind: 'weapon', durability: 100, integrity: 100, assignedTo: null, loot: true };
  s.military.gear.good = { id: 'good', item: 'mag_rifle', kind: 'weapon', durability: 95, integrity: 100, assignedTo: null, loot: false };

  store.dispatchAll(equipBest(s, c.id));
  const got = s.military.gear[c.gear.weapon];
  const gotPower = getItem(got.item).stats.power * (0.6 + 0.4 * got.durability / BAL.gear.durabilityMax);
  const otherId = got.id === 'trap' ? 'good' : 'trap';
  const other = s.military.gear[otherId];
  const otherPower = getItem(other.item).stats.power * (0.6 + 0.4 * other.durability / BAL.gear.durabilityMax);

  if (gotPower < otherPower) {
    fail(`the armoury issued a ${getItem(got.item).name} at ${gotPower.toFixed(2)} effective power over a ` +
      `${getItem(other.item).name} at ${otherPower.toFixed(2)} — it is still ranking on the tier chip`);
  } else {
    ok(`the armoury issues on power, not the tier chip (${getItem(got.item).name} ${gotPower.toFixed(2)} over ` +
      `${getItem(other.item).name} ${otherPower.toFixed(2)})`);
  }

  // And nothing in the game may be strictly worse than something else on every
  // axis at once. A dominated item is a row the player can only ever be wrong
  // to pick, which is not a choice — it is a mistake with a description.
  const dominated = [];
  const weapons = ITEM_LIST.filter((i) => i.kind === 'weapon');
  for (const a of weapons) {
    const by = weapons.filter((b) => b.id !== a.id &&
      b.stats.power >= a.stats.power && b.stats.ammo <= a.stats.ammo && b.stats.pierce >= a.stats.pierce &&
      (b.stats.power > a.stats.power || b.stats.ammo < a.stats.ammo || b.stats.pierce > a.stats.pierce));
    // The crafted ladder is a ladder on purpose: a later rung should beat an
    // earlier one outright. Only the looted kit has to earn its place, because
    // that is the kit the player chooses between rather than climbs.
    if (a.loot && by.length) dominated.push(`${a.id} (by ${by.map((b) => b.id).join(', ')})`);
  }
  if (dominated.length) {
    fail(`${dominated.join('; ')} is beaten on every axis at once — a looted piece nobody should ever carry`);
  } else {
    ok('and no looted weapon is beaten on power, ammunition and pierce all at once');
  }
}

// ---- 49. the shop refuses what it says it refuses ---------------------------
//
// Every one of `DOCTRINE_TAKE`'s guards could be deleted with the whole suite
// still green. The reducer's own docstring justifies re-checking `canTake` as
// what stands between the player and "a silo with negative Commendations and
// both halves of a pair that is supposed to be a choice" — and nothing
// anywhere asserted that. §46 even pointed at another section for this
// coverage, which did not exist.
//
// The guards were correct. That is not the same as being covered: a rule
// nothing tests is a rule that survives exactly as long as nobody edits it.
{
  const fresh = (points, taken = []) => {
    const store = newStore(97);
    store.state.doctrine = { points, earned: points, taken: [...taken], frontier: 0 };
    return store;
  };
  const problems = [];

  // Same node twice — the double-tap the docstring names.
  {
    const store = fresh(100);
    store.dispatch({ type: 'DOCTRINE_TAKE', id: 'debrief' });
    const after1 = store.state.doctrine.points;
    store.dispatch({ type: 'DOCTRINE_TAKE', id: 'debrief' });
    if (store.state.doctrine.taken.filter((x) => x === 'debrief').length !== 1) {
      problems.push('a node was adopted twice');
    }
    if (store.state.doctrine.points !== after1) problems.push('the second tap charged for it again');
  }

  // Both halves of a pair.
  {
    const store = fresh(100, ['debrief']);
    store.dispatch({ type: 'DOCTRINE_TAKE', id: 'cadre' });
    store.dispatch({ type: 'DOCTRINE_TAKE', id: 'spearhead' });
    const t = store.state.doctrine.taken;
    if (t.includes('cadre') && t.includes('spearhead')) {
      problems.push('both halves of a mutually exclusive pair were adopted');
    }
  }

  // A capstone with nothing under it.
  {
    const store = fresh(100, ['debrief']);
    store.dispatch({ type: 'DOCTRINE_TAKE', id: 'succession' });
    if (store.state.doctrine.taken.includes('succession')) {
      problems.push('a rank-2 node was adopted with no rank-1 node beneath it');
    }
  }

  // More than you have.
  {
    const store = fresh(3);
    store.dispatch({ type: 'DOCTRINE_TAKE', id: 'debrief' });   // costs 4
    if (store.state.doctrine.taken.length) problems.push('a node was adopted without the points for it');
    if (store.state.doctrine.points < 0) problems.push('commendations went negative');
  }

  // And nothing the panel can send is fatal.
  {
    const store = fresh(100);
    for (const id of [null, undefined, 42, 'not_a_node', '']) {
      store.dispatch({ type: 'DOCTRINE_TAKE', id });
    }
    if (store.state.doctrine.taken.length) problems.push('a junk id bought something');
  }

  if (problems.length) fail(problems.join('; '));
  else ok('the doctrine shop refuses a repeat, both halves of a pair, an ungrounded capstone, an overspend and a junk id');
}

// ---- 50. the frontier is somewhere you came back from -----------------------
//
// `frontierAfter` ran unconditionally on every resolved expedition, including
// one where the whole party died. So a squad annihilated on the Scar set the
// frontier to 4, and since commendations only pay at or beyond it, every band
// below the Scar stopped paying for the rest of the campaign — measured: a
// later clean run to the deep, the mid waste or the near ruins was worth 0.
// One over-reach that killed a squad quietly switched off the talent tree,
// with nothing in the panel saying so.
{
  const mk = (survivors, casualties) => {
    const store = newStore(98);
    const s = store.state;
    const roster = s.citizenIds.slice(0, 4);
    s.military.squads[1] = { id: 1, name: 'A', members: roster, leaderId: roster[0], deployed: true, assignment: 'expedition' };
    s.military.squadIds = [1];
    s.expeditions.active = [{
      id: 1, squadId: 1, band: 'scar', purpose: 'salvage', launchDay: 1, returnDay: 2,
      roster, leaderId: roster[0], resolved: false,
    }];
    store.dispatch({
      type: 'EXPEDITION_RESOLVE', id: 1, journal: [], loot: {}, artifacts: {},
      survivors: survivors ? roster.slice(0, 2) : [],
      casualties: casualties ? roster.slice(casualties === 'all' ? 0 : 2) : [],
    });
    return s;
  };

  const wiped = mk(false, 'all');
  const bloodied = mk(true, 'some');

  if (wiped.doctrine.frontier !== 0) {
    fail(`a party that never came home moved the frontier to ${wiped.doctrine.frontier} — ` +
      'every band below the Scar now pays nothing, for ever');
  } else if (commendationsFor(wiped, { band: 'near', casualties: [] }) <= 0) {
    fail('after a total wipe the near ruins stopped paying, so the tree is closed');
  } else if (bloodied.doctrine.frontier !== 4) {
    fail(`a party that came home from the Scar having buried two people left the frontier at ` +
      `${bloodied.doctrine.frontier} — having been somewhere is not the same as having gone well`);
  } else {
    ok('the frontier moves when somebody comes back, and not when nobody does');
  }
}

// ---- 51. the player can issue gear ------------------------------------------
//
// `equipBest` was the only thing in the entire game that dispatched
// `GEAR_ASSIGN`. Every loadout in every campaign was therefore decided by one
// sort order, with no way to override it, and the only trace of the result
// anywhere on screen was three tier digits on a squad card — "343". Eighteen
// items, eight designed stats, six of them looted off ground the player had to
// fight across, and the answer to "who is carrying the Rail-Carbine" was
// nobody knows and you may not choose.
//
// A source check, because the failure was structural rather than arithmetic:
// nothing about the reducer was wrong, there was simply no second caller.
{
  const panel = readSource('../src/ui/panels/military.js');
  const sim = readSource('../src/sim/military.js');
  const problems = [];
  if (!panel.includes('GEAR_ASSIGN')) {
    problems.push('no UI dispatches GEAR_ASSIGN, so the only loadout in the game is the one equipBest picked');
  }
  if (!panel.includes('openLoadout')) problems.push('there is no loadout screen');
  // And the rack list must show the numbers, or it is the Armory problem again
  // one screen along: a list of names with no way to tell them apart.
  if (!panel.includes('statChips')) problems.push('the picker does not show the stats it is choosing between');
  if (!/equipBest/.test(sim)) problems.push('equipBest went away entirely');

  if (problems.length) {
    fail(problems.join('; '));
  } else {
    ok('the player can open a soldier, see every piece in the rack with its numbers, and issue one');
  }

  // Behaviourally: issuing a specific piece takes it off whoever had it and
  // sticks, rather than being undone by the next auto-equip pass.
  const store = newStore(64);
  const s = store.state;
  new Game(store).runDays(2);
  store.dispatchAll(autoAssign(s));
  const [a, b] = s.citizenIds.slice(0, 2).map((id) => s.citizens[id]);
  for (const c of [a, b]) c.gear = { weapon: null, armor: null, suit: null };
  s.military.gear.rare = { id: 'rare', item: 'rail_carbine', kind: 'weapon', durability: 100, integrity: 100, assignedTo: null, loot: true };

  store.dispatch({ type: 'GEAR_ASSIGN', gearId: 'rare', citizenId: a.id, slot: 'weapon' });
  if (a.gear.weapon !== 'rare') {
    fail('issuing a weapon to a soldier did not give it to them');
  } else {
    // Now hand the same piece to somebody else, which is the whole point of a
    // rack: one Rail-Carbine, eight soldiers, and the player decides.
    store.dispatch({ type: 'GEAR_ASSIGN', gearId: 'rare', citizenId: b.id, slot: 'weapon' });
    if (b.gear.weapon !== 'rare') fail('re-issuing a weapon did not move it');
    else if (a.gear.weapon === 'rare') fail('the same Rail-Carbine is now carried by two people');
    else ok('and re-issuing a piece moves it, rather than cloning it');
  }
}

// ---- 52. the currency never stops meaning something -------------------------
//
// The tree has seven slots at a fixed total of 142, so a silo that plays well
// runs out of anything to buy with a third of the campaign left — measured,
// the best seeds earn 285 and can spend 142, and the Scar, which pays four a
// run, opens *after* most seeds have already filled the tree. The game's
// richest ground was paying in a currency that had stopped meaning anything,
// for exactly the behaviour the system exists to teach.
//
// Commending is the sink, and it answers a second thing: nothing else in the
// game makes anyone better at fighting, so a militia's mean combat skill falls
// across a campaign as recruits replace veterans.
{
  const store = newStore(88);
  const s = store.state;
  new Game(store).runDays(2);
  store.dispatchAll(autoAssign(s));
  const roster = s.citizenIds.slice(0, 4);
  s.military.squads[1] = { id: 1, name: 'A', members: roster, leaderId: roster[0], deployed: false, assignment: 'garrison' };
  s.military.squadIds = [1];
  for (const id of roster) { s.citizens[id].squadId = 1; s.citizens[id].status = 'training'; }
  const soldier = s.citizens[roster[0]];
  soldier.skills.combat = 20;
  const civilian = s.citizens[s.citizenIds.find((id) => !roster.includes(id))];
  civilian.skills.combat = 20;

  s.doctrine = { points: 100, earned: 100, taken: [], frontier: 0 };
  const cost = BAL.combat.commendCost;

  store.dispatch({ type: 'DOCTRINE_COMMEND', id: soldier.id });
  const gained = soldier.skills.combat - 20;
  const paid = 100 - s.doctrine.points;

  const problems = [];
  if (gained !== BAL.combat.commendSkill) problems.push(`commending gave ${gained} combat, not ${BAL.combat.commendSkill}`);
  if (paid !== cost) problems.push(`commending charged ${paid}, not ${cost}`);

  // Only soldiers. Commending is for the runs somebody came back from.
  store.dispatch({ type: 'DOCTRINE_COMMEND', id: civilian.id });
  if (civilian.skills.combat !== 20) problems.push('a citizen who is not in a squad was commended');

  // It cannot be bought without the points, and cannot run the ledger negative.
  s.doctrine.points = cost - 1;
  const before = soldier.skills.combat;
  store.dispatch({ type: 'DOCTRINE_COMMEND', id: soldier.id });
  if (soldier.skills.combat !== before) problems.push('a soldier was commended without the points for it');
  if (s.doctrine.points < 0) problems.push('commendations went negative');

  // And it stops at the skill ceiling rather than running past it.
  s.doctrine.points = 1000;
  for (let i = 0; i < 200; i++) store.dispatch({ type: 'DOCTRINE_COMMEND', id: soldier.id });
  if (soldier.skills.combat > BAL.citizens.skillMax) {
    problems.push(`commending ran a soldier to ${soldier.skills.combat}, past the ${BAL.citizens.skillMax} ceiling`);
  }
  if (s.doctrine.points <= 0) problems.push('commending kept charging after the ceiling');

  if (problems.length) fail(problems.join('; '));
  else {
    ok(`commendations always have somewhere to go: ${cost} buys +${BAL.combat.commendSkill} combat on a ` +
      `soldier, stops at ${BAL.citizens.skillMax}, and refuses a civilian or an empty ledger`);
  }
}

// ---- 53. the hardest silos keep the best kit --------------------------------
//
// Tier-5 existed behind exactly one door: `env_suit_4`, which opens on day
// 572-684 of a campaign that ends around 719. A hundred and twenty days, one
// route, and a Compact Cuirass landing on day 721 of a 725-day run. This is
// the second route, and it is the literal reading of "the harder the
// challenge, the better the gear" — what a silo has on its racks scales with
// the garrison that was defending them.
//
// It is also the branch most at risk of being unreachable: the first version
// set the floor at military 60, and across six campaigns the reference player
// takes nineteen silos of which the hardest is rated 58, so it never executed
// once. This section asserts the gradient rather than the constant, so a floor
// raised out of reach fails here rather than passing silently.
{
  const S = BAL.conquest.sack;
  const elite = new Set(S.sackEliteTable);
  const problems = [];

  // Every id in the table has to be a real item, and a tier-5 one — the whole
  // point is that it sits above anything the benches can make.
  for (const gid of S.sackEliteTable) {
    const item = getItem(gid);
    if (!item) problems.push(`${gid} is not an item`);
    else if (item.craft) problems.push(`${gid} can be built at a bench, so taking a silo for it is pointless`);
    else if (item.tier < 5) problems.push(`${gid} is tier ${item.tier}, not above the crafted ladder`);
  }

  // The floor has to be somewhere a player actually goes. The world's own
  // silo table is the evidence: if nothing in it is at or above the floor,
  // this branch is unreachable by construction.
  const store = newStore(76);
  const ratings = Object.values(store.state.world.silos)
    .map((x) => Math.round(x.power?.military ?? 0))
    .sort((a, b) => b - a);
  const reachable = ratings.filter((m) => m >= S.sackEliteMinimum).length;
  if (!reachable) {
    problems.push(`no silo in the world is rated ${S.sackEliteMinimum} or above (hardest is ${ratings[0]}), ` +
      'so the elite sack never fires');
  }

  // And it has to pay more for a harder target than an easier one. Measured
  // by sacking the same silo at two ratings across many seeds rather than
  // reading the formula, so a branch that ignores `military` fails.
  const yieldAt = (military) => {
    let n = 0;
    for (let seed = 0; seed < 300; seed++) {
      const st = newStore(1000 + seed).state;
      const target = Object.values(st.world.silos)[0];
      target.power = { ...(target.power || {}), military };
      const out = sackSilo(target, streamFor(seed, 'sack-probe', military), 1);
      for (const a of out.gear || []) {
        const item = getItem(a.item);
        if (item && elite.has(item.id)) n++;
      }
    }
    return n;
  };
  const soft = yieldAt(S.sackEliteMinimum - 20);
  const hard = yieldAt(95);

  if (soft !== 0) {
    problems.push(`a silo rated ${S.sackEliteMinimum - 20}, below the floor, still paid ${soft} tier-5 pieces`);
  } else if (hard === 0) {
    problems.push('a silo rated 95 paid no tier-5 kit at all across 300 sacks');
  }

  if (problems.length) fail(problems.join('; '));
  else {
    ok(`the hardest silos keep what nobody here can build: ${hard} tier-5 pieces over 300 sacks at ` +
      `military 95, none at ${S.sackEliteMinimum - 20}, and ${reachable} silos in the world are worth taking for it`);
  }
}

// ---- 54. the Armory is load-bearing ----------------------------------------
//
// A judge reported gear wear as inert — "a system that neither shows nor does
// anything" — on the evidence that mean durability never falls below 92 across
// a campaign. Both halves of that turned out to be wrong, and the measurement
// is worth keeping because the second half is counter-intuitive.
//
// It is not that nothing wears. Counted over three 700-day campaigns, wear
// dispatches 94-127 times for 3,780-5,190 durability points, and the repair
// loop returns 5,240-8,615 — a ratio of 1.4 to 1.7. Durability sits near 100
// *because a room is absorbing five thousand points of damage a campaign*,
// which is the Armory doing exactly the job it exists for. (The other half:
// wear charges every survivor, not only the wounded — measured at 100% of
// survivor-slots across 60 fights.)
//
// So the thing worth asserting is not a number that stays high. It is that
// taking the room away stops the recovery.
{
  const mk = (withArmory) => {
    const store = newStore(101);
    const s = store.state;
    new Game(store).runDays(2);
    store.dispatchAll(autoAssign(s));
    if (withArmory) {
      s.silo.rooms.arm1 = {
        id: 'arm1', type: 'armory', floor: 1, slot: 4, width: 1, level: 1,
        powered: true, buildingUntilCycle: 0, condition: 100,
        staff: s.citizenIds.slice(0, 2), found: true,
      };
    }
    for (const r of Object.values(s.silo.rooms)) {
      if (r.type === 'armory' && !withArmory) delete s.silo.rooms[r.id];
    }
    s.resources.scrap = 100000;
    s.military.gear.worn = {
      id: 'worn', item: 'mag_rifle', kind: 'weapon', durability: 40, integrity: 100,
      assignedTo: null, loot: false,
    };
    for (let cycle = 0; cycle < 24; cycle++) store.dispatchAll(militaryCycle(s));
    return s.military.gear.worn.durability;
  };

  const repaired = mk(true);
  const neglected = mk(false);

  if (repaired <= 40) {
    fail(`a rifle at 40 durability sat through 24 cycles in a staffed Armory and came out at ${repaired} — ` +
      'the repair loop is not running');
  } else if (neglected > 40) {
    fail(`a rifle at 40 durability repaired itself to ${neglected} with no Armory in the silo at all`);
  } else {
    ok(`the Armory is load-bearing: a worn rifle goes 40 → ${repaired.toFixed(0)} with one, and stays at ` +
      `${neglected.toFixed(0)} without`);
  }
}

// ---- 55. a weekend away does not kill the silo ------------------------------
//
// A game day is twelve real minutes, so closing the app on a Friday and
// opening it on a Sunday is sixty game days of simulation with nobody in them.
// The catch-up cap is doing its job — it clamps any absence to twelve real
// hours — but sixty unattended days was still lethal in one specific and
// deeply unfair way.
//
// Measured before the fix, on a silo whose life-support rooms were standing
// uncrewed when the player closed the app: extinct on all three seeds, first
// loss on day eighteen of the absence, cause of death "dehydration" fifty
// times over. A silo of forty-eight people does not stand around dying of
// thirst next to a working pump because the mayor is asleep — somebody
// notices and goes and turns it on.
//
// A settled silo already survived this, which is why it went unnoticed: it is
// specifically the *new* player, who has built rooms and not yet crewed them,
// who loses everything.
{
  const away = (crewed) => {
    const store = newStore(303);
    const s = store.state;
    const game = new Game(store);
    store.dispatchAll(autoAssign(s));
    for (let d = 0; d < 20; d++) {
      game.runDays(1);
      s.meta.playedMs = s.clock.cycle * BAL.time.TICK_MS * TIME.ticksPerCycle;
      for (let i = 0; i < 3; i++) store.dispatchAll(autopilot(s));
    }
    if (!crewed) {
      // The state a distracted new player leaves behind.
      for (const r of Object.values(s.silo.rooms)) r.staff = [];
      for (const id of s.citizenIds) {
        const c = s.citizens[id];
        if (c.job) { c.job = null; c.status = 'idle'; }
      }
    }
    const before = s.citizenIds.length;
    // Exactly what `runCatchup` runs for an absence past the cap.
    const days = Math.floor(BAL.catchup.capMs / (BAL.time.TICK_MS * TIME.ticksPerDay));
    for (let d = 0; d < days; d++) {
      if (s.meta.gameOver) break;
      game.coarseDay();
    }
    return { before, after: s.citizenIds.length, over: s.meta.gameOver, days };
  };

  const neglected = away(false);
  const tended = away(true);
  const lost = (r) => (r.before - r.after) / Math.max(1, r.before);

  if (neglected.days < 40) {
    fail(`the catch-up cap simulates only ${neglected.days} days, so this section is not testing an absence`);
  } else if (neglected.over) {
    fail(`${neglected.days} days away ended the run outright (${neglected.over}) — a player who closed the ` +
      'app on a silo they had not finished crewing lost everything');
  } else if (lost(neglected) > 0.25) {
    fail(`${neglected.days} days away cost ${Math.round(100 * lost(neglected))}% of an uncrewed silo ` +
      `(${neglected.before} → ${neglected.after})`);
  } else if (lost(tended) > 0.25) {
    fail(`${neglected.days} days away cost ${Math.round(100 * lost(tended))}% of a properly crewed silo`);
  } else {
    ok(`${neglected.days} days away is survivable: an uncrewed silo goes ${neglected.before} → ` +
      `${neglected.after}, a crewed one ${tended.before} → ${tended.after}`);
  }
}

// And the caretaker keeps its hands off everything else.
//
// It exists to stop people dying of thirst, not to play the game. A player who
// comes back to a living silo must not also come back to one that has been
// re-planned: nothing built, nothing researched, nothing crafted, no squad
// formed, no expedition launched, nobody moved out of a post they were already
// standing in.
{
  // A silo far enough along to have workshops, a clinic and an armoury as well
  // as pumps, and enough people already at posts that moving them would show.
  // A three-day fixture has neither, so both halves of this passed against a
  // caretaker that crewed everything and reshuffled the whole roster.
  const store = newStore(304);
  const s = store.state;
  const g = new Game(store);
  store.dispatchAll(autoAssign(s));
  for (let d = 0; d < 40; d++) {
    g.runDays(1);
    s.meta.playedMs = s.clock.cycle * BAL.time.TICK_MS * TIME.ticksPerCycle;
    for (let i = 0; i < 3; i++) store.dispatchAll(autopilot(s));
  }
  // Empty one room that is NOT life support, so there is an open post the
  // caretaker has to refuse. Without this the check is unfalsifiable: after
  // forty days every other room is already fully crewed, so a caretaker that
  // crewed anything at all had nothing spare to crew it with.
  const LIFE = new Set(['water_reclaimer', 'hydroponics', 'generator_hall', 'reactor', 'air_filtration',
    'protein_vats', 'deep_well']);
  const stray = Object.values(s.silo.rooms).find((r) => !LIFE.has(r.type) && (r.staff?.length || 0) > 0);
  if (!stray) fail('the fixture has no crewed room outside life support, so restraint cannot be tested');
  for (const cid of stray?.staff || []) {
    const c = s.citizens[cid];
    if (c) { c.job = null; c.status = 'idle'; }
  }
  if (stray) stray.staff = [];

  const posted = s.citizenIds.filter((id) => s.citizens[id].job).map((id) => [id, s.citizens[id].job.roomId]);
  const actions = caretakerDay(s);
  const kinds = [...new Set(actions.map((a) => a.type))];

  if (kinds.some((k) => k !== 'CITIZEN_ASSIGN')) {
    fail(`the caretaker did more than crew: ${kinds.filter((k) => k !== 'CITIZEN_ASSIGN').join(', ')}`);
  } else {
    // Nobody already at a post may be moved by it.
    const moved = actions.filter((a) => posted.some(([id]) => id === a.citizenId));
    if (moved.length) {
      fail(`the caretaker moved ${moved.length} people who were already posted — it is re-planning the silo`);
    } else {
      // And it only crews things that keep people alive.
      const types = [...new Set(actions.map((a) => s.silo.rooms[a.roomId].type))];
      const strayed = types.filter((t) => !LIFE.has(t));
      if (strayed.length) fail(`the caretaker crewed ${strayed.join(', ')}, which is not life support`);
      else ok(`and the caretaker only crews life support, and only with people who were idle`);
    }
  }
}

// ---- 56. coming back is not a funeral notice --------------------------------
//
// The return report bucketed the log into deaths, births, expeditions, radio
// and alerts. `unlock` and `good` matched none of those, so a research node
// finishing, a floor opening or a system arriving while you were away was
// dropped on the floor and never shown — and the report opened on the
// casualty list and scrolled itself to the bottom on arrival. Two days away
// read as a funeral notice even in a week where the silo did well.
//
// It also only ever recorded what happened. Nothing told a returning player
// what was *waiting*, which is the half that gives the first thirty seconds
// back somewhere to go.
{
  const store = newStore(310);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  for (let d = 0; d < 10; d++) {
    game.runDays(1);
    s.meta.playedMs = s.clock.cycle * BAL.time.TICK_MS * TIME.ticksPerCycle;
    for (let i = 0; i < 3; i++) store.dispatchAll(autopilot(s));
  }
  // An absence long enough to be reported, and a silo with things pending.
  //
  // Ten days in is deliberate: it is early enough that panels are still
  // opening, so the absence itself unlocks something and `finished` has to be
  // non-empty. A late fixture cannot tell "the diff works" from "nothing
  // happened to diff".
  s.research.active = null;
  s.doctrine = { points: 40, earned: 40, taken: [], frontier: 0 };
  s.meta.lastSaveTs = 1;
  const report = runCatchup(store, game, { now: 1 + BAL.catchup.capMs * 2 });

  const problems = [];
  if (!report) {
    problems.push('a two-day absence produced no report at all');
  } else {
    if (!Array.isArray(report.finished)) problems.push('the report has no `finished` list');
    else if (!report.finished.length) {
      problems.push('sixty days passed and nothing at all was reported as finished — a panel opening ' +
        'during an absence is the single most "come and look" thing in the game, and it was arriving ' +
        'as a toast on top of the report instead of in it');
    }
    if (!Array.isArray(report.waiting)) problems.push('the report has no `waiting` list');
    // The two pending things planted above must both be named.
    const where = (report.waiting || []).map((w) => w.where);
    if (!where.includes('Labs')) problems.push('idle labs were not reported as waiting');
    if (!where.includes('Doctrine')) problems.push('40 unspent commendations were not reported as waiting');
    // Every entry says where to go and what about.
    for (const w of report.waiting || []) {
      if (!w.where || !w.text) problems.push(`a waiting entry is missing where/text: ${JSON.stringify(w)}`);
    }
  }

  // Every log kind the game emits has to land in some bucket.
  //
  // The bug was not a wrong number, it was a kind that matched no branch — so
  // this asserts the property that was violated, rather than relying on the
  // fixture happening to produce an unlock in its sixty days. It did not, and
  // an empty `finished` array passed the checks above quite happily.
  const cat = readSource('../src/core/catchup.js');
  // The BUCKET table, read as data. Keys are bare identifiers there, which is
  // the point — a table can be checked for completeness where a chain of
  // `else if`s could only be read.
  const table = cat.slice(cat.indexOf('const BUCKET = {'), cat.indexOf('const bins ='));
  const routed = new Set([...table.matchAll(/(\w+):\s*'(?:deaths|births|expeditions|radio|alerts|finished)'/g)]
    .map((m) => m[1]));
  // Every module the day loop can log from, not a hand-picked three — the
  // first version of this scanned build/research/unlocks, none of which emit
  // `unlock` or `good`, so deleting the bucket that was the whole point of
  // this section passed it.
  const SOURCES = ['build', 'research', 'unlocks', 'dig', 'economy', 'population',
    'military', 'expedition', 'raid', 'conquest', 'world', 'order', 'diplomacy', 'events'];
  const emitted = new Set(
    SOURCES.flatMap((m) => [...readSource(`../src/sim/${m}.js`).matchAll(/kind: '([a-z_]+)'/g)].map((x) => x[1]))
      .concat([...readSource('../src/core/reducers.js').matchAll(/kind: '([a-z_]+)'/g)].map((x) => x[1]))
  );
  // `plain` is the catch-all the log itself uses for ordinary chatter and is
  // deliberately not surfaced in the report; everything else must land.
  const dropped = [...emitted].filter((k) => !routed.has(k) && k !== 'plain');
  if (dropped.length) {
    problems.push(`the report routes no bucket for log kind${dropped.length > 1 ? 's' : ''} ` +
      `${dropped.join(', ')} — anything logged that way while the player is away is never shown`);
  }

  // And the renderer leads with them rather than with the dead.
  const ui = readSource('../src/ui/returnReport.js');
  const iFinished = ui.indexOf('Finished while you were out');
  const iWaiting = ui.indexOf('Waiting on you');
  const iDeaths = ui.indexOf("r.deaths.length === 1 ? 'One death'");
  if (iFinished < 0 || iWaiting < 0) problems.push('the report does not render finished/waiting at all');
  else if (iDeaths >= 0 && (iFinished > iDeaths || iWaiting > iDeaths)) {
    problems.push('the report still renders the casualty list above what finished and what is waiting');
  }
  if (/body\.scrollTop = body\.scrollHeight/.test(ui)) {
    problems.push('the report still opens scrolled to the bottom, past both new sections');
  }

  if (problems.length) fail(problems.join('; '));
  else {
    ok(`coming back leads with what finished and what is waiting (${report.waiting.length} decisions ` +
      `pending, ${report.finished.length} things done)`);
  }
}

// ---- 57. the game keeps happening ------------------------------------------
//
// Every scripted crisis in the game fired inside the first hundred game days
// and then nothing happened for the remaining six hundred. Measured over six
// campaigns before this: four crises per hundred days from day 0 to 100, one
// from 100 to 200, and zero thereafter — while expeditions over the same
// stretch collapsed from 16.8 a hundred days to 2.5. Days 200 to 300 were the
// emptiest part of a game that runs to day 700, which is exactly the stretch
// where somebody puts it down.
//
// This asserts the shape rather than the eight new entries, so filling the
// hole and then quietly re-opening it fails here.
{
  const perDay = (c) => c.atMinutes / (BAL.time.TICK_MS * TIME.ticksPerDay / 60000);
  const days = CRISIS_LIST.map(perDay).sort((a, b) => a - b);
  const last = days[days.length - 1];

  // No hundred-day window from the start to the last crisis may be empty.
  const gaps = [];
  for (let from = 0; from + 100 <= last; from += 100) {
    const n = days.filter((d) => d >= from && d < from + 100).length;
    if (!n) gaps.push(`d${from}-${from + 99}`);
  }

  // And they have to reach the part of the game people actually play to. The
  // measured campaign length is 630-850 days.
  const problems = [];
  if (gaps.length) {
    problems.push(`no scripted crisis fires in ${gaps.join(', ')} — that is the stretch a player puts it down`);
  }
  if (last < 500) {
    problems.push(`the last scripted crisis is on day ${Math.round(last)}, and campaigns run past 700`);
  }

  // Every one has to be reachable: a crisis whose `requires` never holds is a
  // hole that measures as content.
  const store = newStore(311);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  const seen = new Set();
  for (let d = 0; d < 700; d++) {
    if (s.meta.gameOver) break;
    game.runDays(1);
    s.meta.playedMs = s.clock.cycle * BAL.time.TICK_MS * TIME.ticksPerCycle;
    for (let i = 0; i < 3; i++) store.dispatchAll(autopilot(s));
    for (const id of Object.keys(s.flags.crises || {})) seen.add(id);
  }
  const dark = CRISIS_LIST.filter((c) => perDay(c) < 650 && !seen.has(c.id)).map((c) => c.id);
  if (dark.length) {
    problems.push(`${dark.join(', ')} never fired in a 700-day campaign — scheduled content nothing reaches`);
  }

  if (problems.length) fail(problems.join('; '));
  else {
    ok(`the crises keep coming: ${CRISIS_LIST.length} of them from day ${Math.round(days[0])} to ` +
      `${Math.round(last)}, no empty hundred-day window, ${seen.size} fired in one campaign`);
  }
}

// ---- 58. the interface and the world use one palette ------------------------
//
// The sprites are generated against a strict palette in `tools/art/lib.mjs`
// and every art self-test checks each pixel against it. The stylesheet had its
// own copy of the same colours, hand-maintained, with nothing anywhere
// checking that the two still agreed — so a sodium button being the same amber
// as a lit window in the silo was true by care rather than by construction,
// and would have stopped being true the first time either side was edited.
//
// Two claims: every colour in *every* stylesheet is a palette colour, and the
// tokens that name palette entries carry that entry's exact value.
//
// (a) runs over each stylesheet the page loads, not just the big one. A second
// stylesheet is exactly where an off-palette colour gets in: it is written in
// one sitting, by somebody looking at a screen rather than at the palette, and
// nothing about it is obviously covered by a check named after styles.css.
{
  const SHEETS = ['../src/ui/styles.css', '../src/ui/title.css', '../src/ui/tutorial.css'];
  const hexOf = (c) => '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('');
  const allowed = new Set(Object.values(PAL).map(hexOf));
  const problems = [];

  // (a) No off-palette colour literals anywhere in any of them.
  for (const sheet of SHEETS) {
    let css;
    try {
      css = readSource(sheet);
    } catch {
      problems.push(`${sheet.replace('../', '')} is missing`);
      continue;
    }
    const where = sheet.split('/').pop();
    for (const m of css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
      const h = m[0].toLowerCase();
      const full = h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h.slice(0, 7);
      if (!allowed.has(full)) problems.push(`${where}: ${m[0]} is not in the art palette`);
    }
    // rgb()/rgba() triples too, except pure black — scrims, drop shadows and
    // the stencils behind `mask-image` are an absence of light rather than a
    // colour, and the art has no entry for "transparent dark". The mask case
    // is the clearest of the three: nothing there is ever painted, the black
    // IS the alpha channel, and a palette entry in its place would mean the
    // same thing while looking like a decision.
    for (const m of css.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
      const rgb = [+m[1], +m[2], +m[3]];
      if (rgb[0] === 0 && rgb[1] === 0 && rgb[2] === 0) continue;
      if (!allowed.has(hexOf(rgb))) problems.push(`${where}: ${m[0]}) is not in the art palette`);
    }
  }

  const css = readSource('../src/ui/styles.css');

  // (b) The named tokens still carry the palette's own values.
  const TOKENS = {
    '--concrete-deeper': 'deeper', '--concrete-deep': 'deep', '--concrete': 'concrete',
    '--concrete-lit': 'lit', '--sodium': 'sodium', '--verdigris': 'verdigris',
    '--rust': 'rust', '--toxin': 'toxin', '--bone': 'bone',
    '--ink': 'ink', '--steel-dark': 'steelDark', '--steel': 'steel', '--steel-lit': 'steelLit',
  };
  for (const [token, key] of Object.entries(TOKENS)) {
    const m = css.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`));
    if (!m) { problems.push(`${token} is not defined in the stylesheet`); continue; }
    const want = hexOf(PAL[key]);
    if (m[1].toLowerCase() !== want) {
      problems.push(`${token} is ${m[1]} but PAL.${key} is ${want} — the UI and the art have drifted`);
    }
  }

  if (problems.length) fail(problems.slice(0, 6).join('; ') + (problems.length > 6 ? ` (+${problems.length - 6} more)` : ''));
  else ok(`the interface draws from the art's own palette: ${Object.keys(TOKENS).length} tokens matched to PAL, no off-palette colour in any of the ${SHEETS.length} stylesheets`);
}

// ---- 59. the game says how big it is, correctly -----------------------------
//
// The silo became 144 floors and six user-facing strings went on saying
// ninety-two — including the PWA manifest, which is the text on the icon a
// player installs to their phone home screen, and the meta description, which
// is what a link preview shows.
//
// This had already been caught once. `newgame.js` reads the opening log's
// floor count off `BAL.silo.totalFloors` and carries a comment saying the
// sentence "has been wrong twice", and five other copies of the same number
// survived that fix untouched. A number written out by hand in six places is
// a number that will be wrong in five of them.
{
  const problems = [];
  const n = BAL.silo.totalFloors;

  // Nowhere may still carry the old figure, in digits or in words.
  const FILES = ['../src/ui/settings.js', '../src/ui/panels/build.js', '../src/render/depthgauge.js',
    '../src/core/newgame.js', '../src/ui/briefing.js'];
  for (const rel of FILES) {
    let src;
    try { src = readSource(rel); } catch { continue; }
    // The one legitimate mention is newgame.js's comment explaining the bug.
    const hits = [...src.matchAll(/[Nn]inety-two/g)].length;
    const excused = /has been wrong twice/.test(src) ? 1 : 0;
    if (hits > excused) problems.push(`${rel.replace('../', '')} still says ninety-two floors`);
  }

  // The two static files cannot read a constant, so they are checked against
  // it instead — these are the strings that end up on a home screen and in a
  // link preview, which is the worst possible place for a stale number.
  const WORDS = { 92: 'ninety-two', 144: 'a hundred and forty-four' };
  const want = WORDS[n];
  for (const rel of ['../manifest.webmanifest', '../index.html']) {
    const src = readSource(rel).toLowerCase();
    if (!want) continue;
    if (!src.includes(want)) {
      problems.push(`${rel.replace('../', '')} does not state the silo's ${n} floors`);
    }
  }

  // And the sentence every new player reads first must come off the constants.
  const ng = readSource('../src/core/newgame.js');
  if (!/\$\{BAL\.silo\.totalFloors\} floors/.test(ng)) {
    problems.push('the opening log no longer reads its floor count off BAL.silo.totalFloors');
  }

  if (problems.length) fail(problems.join('; '));
  else ok(`the silo says it is ${n} floors deep everywhere it says anything, including the install card`);
}

// ---- 60. the interface moves like a machine --------------------------------
//
// Three things move now: the nav and resource glyphs idle, panels slide in,
// and a counter rolls to its new value rather than cutting to it. The first
// is covered by `tools/art/ui.mjs`'s own loop-distinctness gate. These are the
// other two, and the counter is the one worth testing because it is the only
// one with arithmetic in it — a roll that does not converge is a number that
// never tells the truth, which is worse than one that snaps.
{
  const problems = [];
  const M = BAL.legibility;

  // A pure ease converges only if the step is a real fraction of the gap.
  if (!(M.counterEase > 0 && M.counterEase < 1)) {
    problems.push(`counterEase is ${M.counterEase}, which does not converge`);
  }

  // Simulate the roll against a fixed target and require it to arrive, and to
  // arrive quickly enough that the number is not lying for long. The strip
  // paints at 2Hz, so ~20 steps is ten seconds and far too slow.
  let shown = 0;
  const target = 100;
  let steps = 0;
  while (Math.abs(target - shown) >= M.counterSnapAt && steps < 500) {
    shown += (target - shown) * M.counterEase;
    steps++;
  }
  // In real time, not in paints. A roll advances once per animation frame —
  // the shell keeps its own rAF alive while anything is still moving, because
  // `renderChrome` is otherwise driven by state changes at about 1Hz and a
  // roll on that cadence would take twenty seconds to arrive.
  const ms = steps * (1000 / 60);
  if (steps >= 500) problems.push('a counter roll never reached its target');
  else if (ms > 600) problems.push(`a counter takes ${Math.round(ms)}ms to arrive, which is a number that lies`);
  const shellSrc = readSource('../src/ui/shell.js');
  if (!/_rolling/.test(shellSrc) || !/if \(this\._rolling\) this\.markDirty\(\)/.test(shellSrc)) {
    problems.push('a rolling counter does not drive its own frames, so it advances at the state-change rate');
  }

  // And a big jump must not roll at all.
  if (!(M.counterSnapAbove > 0)) {
    problems.push('counterSnapAbove is not set, so loading a save rolls every counter like a slot machine');
  }

  // The panel animation exists, is short, and is not a fade.
  const css = readSource('../src/ui/styles.css');
  const anim = css.match(/\.panel-host\s*\{[^}]*animation:\s*panel-in\s+(\d+)ms/);
  if (!anim) problems.push('panels no longer animate in');
  else if (+anim[1] > 250) problems.push(`the panel animation is ${anim[1]}ms — long enough to be the thing you notice`);
  // The `from` frame specifically, not just any translateY in the block — the
  // `to` frame is `translateY(0)`, so a looser match calls a pure fade a slide.
  const kfAt = css.indexOf('@keyframes panel-in');
  const fromFrame = kfAt < 0 ? null : css.slice(kfAt, kfAt + 240).match(/from\s*\{([^}]*)\}/);
  const travel = fromFrame && fromFrame[1].match(/translateY\(\s*(-?[\d.]+)px/);
  if (!travel || Math.abs(+travel[1]) < 4) {
    problems.push('the panel animation does not move the panel, it only fades it');
  }

  // Reduced motion has to reach all of it, and there must not be a second
  // switch to keep in sync with the first.
  if (!/body\.reduced-motion \*/.test(css)) {
    problems.push('the explicit reduced-motion toggle no longer covers everything');
  }
  const shell = readSource('../src/ui/shell.js');
  if (!/reduced-motion/.test(shell)) {
    problems.push('the counter roll ignores reduced motion');
  }

  if (problems.length) fail(problems.join('; '));
  else {
    ok(`the interface moves and stops moving on request: a counter arrives in ${Math.round(ms)}ms, ` +
      `panels slide in ${anim[1]}ms, and reduced motion reaches both`);
  }
}

// ---- 61. nothing ships unannounced -----------------------------------------
//
// The game's answer to "what do I do next" is the standing order, and it is a
// good one — measured over two 400-day campaigns there is not a single day
// without one. But a system can be finished, reachable and completely unheard
// of, and two were: the talent tree lives as a third tab inside Military with
// commendations arriving in a log line, and the loadout screen is reached by
// tapping a squad member, which is a gesture nothing else in the game asks
// for. Neither was mentioned by the tutorial, the standing orders, or the
// unlock announcements. The most valuable decision in the late game was one
// you found by tapping a tab you had no reason to tap.
//
// So this asserts the property rather than those two: every system a player
// has to go and find must be named by something that finds them first.
{
  // Only the copy counts. Searching the raw files passes on an import line or
  // a comment — `import { canTake } from './doctrine.js'` would satisfy "the
  // talent tree is named" while the player is told nothing — so this strips
  // both and keeps the string literals, which is where every word a player
  // reads actually lives in these three files.
  const taught = [
    '../src/sim/directives.js', '../src/data/tutorial.js', '../src/sim/unlocks.js',
  ].map((p) => copyIn(readSource(p))).join(' ');

  // Each system, and a phrase that must appear in something that teaches.
  //
  // These are deliberately narrower than a keyword. Every loose one here was
  // matching something else: "carrying" found a floor's load, "order" found a
  // satellite's morale, and "conquest" found `BAL.conquest.satelliteYieldPerDay`
  // inside a sentence about something else entirely. If a copy edit breaks one
  // of these, the question it is asking is a fair one — does the new sentence
  // still introduce the system? — and the answer is a word, not a deletion.
  const SYSTEMS = [
    ['the talent tree', /doctrine|commendation/i],
    ['the loadout screen', /loadout|tap a squad member|what they have/i],
    ['expeditions', /expedition|airlock|surface/i],
    ['squads', /squad/i],
    ['research', /research|labs/i],
    ['conquest', /conquer|silo can be taken|or take one/i],
    ['policies', /polic|verdict|sheriff/i],
    ['excavation', /excavat|dig/i],
    ['the schoolhouse', /schoolhouse|school/i],
  ];
  const silent = SYSTEMS.filter(([, re]) => !re.test(taught)).map(([name]) => name);
  if (silent.length) {
    fail(`${silent.join(', ')} is never named by the tutorial, a standing order or an unlock — ` +
      'a player can only find it by accident');
  } else {
    ok(`all ${SYSTEMS.length} systems are named by something that reaches the player first`);
  }

  // And the two orders that carry the newest systems must actually fire.
  const store = newStore(313);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  for (let d = 0; d < 40; d++) {
    game.runDays(1);
    s.meta.playedMs = s.clock.cycle * BAL.time.TICK_MS * TIME.ticksPerCycle;
    for (let i = 0; i < 3; i++) store.dispatchAll(autopilot(s));
  }
  // Plant exactly the conditions each one is for.
  s.doctrine = { points: 40, earned: 40, taken: [], frontier: 0 };
  s.military.squads[1] = { id: 1, name: 'A', members: s.citizenIds.slice(0, 4), leaderId: s.citizenIds[0], deployed: false, assignment: 'garrison' };
  s.military.squadIds = [1];
  s.military.gear.loot1 = { id: 'loot1', item: 'rail_carbine', kind: 'weapon', durability: 100, integrity: 100, assignedTo: null, loot: true };

  const ids = (directives(s) || []).map((d) => d.id);
  const missing = ['doctrine', 'issue_loot'].filter((id) => !ids.includes(id));
  if (missing.length) {
    fail(`${missing.join(', ')} did not fire with its exact conditions present — the order exists and ` +
      'never reaches anybody');
  } else {
    ok('and unspent commendations and unissued loot each raise a standing order of their own');
  }

  // Conquest is the third, and it is the one that has to be kitted out rather
  // than switched on: it waits for a squad that can walk out on the approach
  // band, which is a working airlock, tier-3 suits on every member and the
  // supplies for the trip. Planting all of it is the point — the order was
  // written against `readySquads`, which returns ids and not squads, and with
  // that one confusion in place it never fired on any of 500 measured days
  // while every gate above it read as open.
  s.world.radioTier = Math.max(1, s.world.radioTier || 0);
  let air = Object.values(s.silo.rooms).find((r) => getRoom(r.type)?.provides?.airlock);
  if (!air) {
    // Forty days is not long enough to have dug one, so borrow an existing
    // room's record and re-type it. Cloning rather than hand-writing the
    // fields means this fixture cannot drift out of shape when a room grows
    // a new one.
    const donor = Object.values(s.silo.rooms)[0];
    air = { ...donor, id: 'test_airlock', type: 'airlock', staff: [] };
    s.silo.rooms[air.id] = air;
  }
  {
    air.powered = true;
    air.buildingUntilCycle = 0;
    air.level = Math.max(air.level, 4);
    for (const id of s.military.squads[1].members) {
      const g = `suit_for_${id}`;
      s.military.gear[g] = { id: g, item: 'suit_3', kind: 'suit', durability: 100, integrity: 100, assignedTo: id };
      s.citizens[id].gear = { ...(s.citizens[id].gear || {}), suit: g };
    }
    for (const k of ['ammo', 'food', 'water', 'meds', 'filters', 'parts']) s.resources[k] = 5000;

    const gate = canLaunch(s, 1, BAL.conquest.band);
    if (!gate.ok) {
      fail(`the conquest fixture cannot launch, so the order below proves nothing: ${gate.reason}`);
    } else if (!(directives(s) || []).some((d) => d.id === 'conquest')) {
      fail('a squad can walk out on the approach band against an untouched silo and nothing tells ' +
        'the player conquest exists');
    } else {
      // And it retires: one scout run is the whole of "I have met this system".
      const first = Object.values(s.world.silos).find((x) => canLaunchRun(s, x.id).ok);
      first.conquest = { stage: 'scout', scoutRuns: 1, undermined: false, defenseMult: 1 };
      if ((directives(s) || []).some((d) => d.id === 'conquest')) {
        fail('the conquest order keeps firing after the player has already scouted somebody');
      } else {
        ok('and a silo that can reach the approach band is told conquest exists, once, then left alone');
      }
    }
  }

  // The early half of the same story: an unlock that carries an `opened`
  // sentence has to actually say it. A data field nothing reads is the exact
  // shape of bug this whole section exists to catch, and this one is load
  // bearing — it is the only thing that names conquest before day 273.
  {
    const carriers = UNLOCKS.filter((u) => u.opened);
    const dropped = carriers.filter((u) => !announce(u).includes(u.opened));
    const shell = readSource('../src/ui/shell.js');
    if (!carriers.length) {
      fail('no unlock says what is inside its panel, so the World panel introduces nothing');
    } else if (dropped.length) {
      fail(`${dropped.map((u) => u.id).join(', ')} carries an 'opened' line that the announcement drops`);
    } else if (!/announce\(u/.test(shell)) {
      fail('the shell writes its own unlock announcement instead of calling announce(), so the ' +
        "'opened' lines never reach a player");
    } else {
      ok(`and ${carriers.length === 1 ? 'the one panel' : `each of the ${carriers.length} panels`} ` +
        `that hides a system (${carriers.map((u) => u.label).join(', ')}) says so on the day it opens`);
    }
  }
}

// ---- 62. every card the guide has is a card the guide gives -----------------
//
// The guided session is ten steps of the game's best explanation of itself and
// it has no coverage at all, which is how its last step stayed broken: the
// shift report only exists once a shift has ended with something in it, and
// the room the guide has just had the player order does not report until it
// comes online — measured, cycle 3, four and a half minutes at 1×. The step
// waited twelve seconds and then stood aside, so on a brisk first session the
// guide ended on a card saying "the silo files one line here… Tap it" over an
// empty strip of screen with no ring under it.
//
// The fix moves it to a one-card coach fired when the line actually lands,
// which introduces the failure this asserts against: a set of steps that
// exists, reads well, and is never armed by anybody. Same shape as §61 — a
// thing that is finished and unreachable — one layer down.
{
  const tutSrc = readSource('../src/data/tutorial.js');
  // Both call sites: `main.js` arms the coaches by name, and the engine takes
  // the guide itself as its default `steps`, so neither file alone is the
  // whole answer to "who shows this".
  //
  // Comments stripped, and that is not fussiness. The first version of this
  // read the files whole and passed with the report coach fully disarmed,
  // because the comment in `ui/tutorial.js` explaining the coach mentions it
  // by name. A test satisfied by prose about the code is a test of the prose.
  const shows = codeIn(readSource('../src/main.js')) + codeIn(readSource('../src/ui/tutorial.js'));
  const decks = [...tutSrc.matchAll(/export const ([A-Z][A-Z0-9_]*)\s*=\s*\[/g)].map((m) => m[1]);
  const orphans = decks.filter((name) => !new RegExp(`\\b${name}\\b`).test(shows));
  if (!decks.length) {
    fail('no step decks found in data/tutorial.js — this check is looking in the wrong place');
  } else if (orphans.length) {
    fail(`${orphans.join(', ')} is written and never shown: nothing in main.js starts it`);
  } else {
    ok(`all ${decks.length} decks of guidance (${decks.join(', ')}) are started by the game`);
  }

  // And every step of every deck has both halves of a step: something to point
  // at, and something to say about it.
  const bad = [];
  for (const deck of [TUTORIAL, ALERT_COACH, REPORT_COACH]) {
    for (const step of deck) {
      if (!step.target) bad.push(`${step.id} points at nothing`);
      if (!step.copy) bad.push(`${step.id} says nothing`);
      // A step completes on a tap, on a predicate, or on the target going away.
      // One with none of those can only be got past by the Done button, which
      // makes it a slide rather than a step.
      if (!step.tap && !step.done) bad.push(`${step.id} cannot be completed by doing anything`);
    }
  }
  if (bad.length) fail(bad.join('; '));
  else ok(`and each of the ${TUTORIAL.length + ALERT_COACH.length + REPORT_COACH.length} cards ` +
    'points at a real control and can be finished by using it');
}

// ---- 63. the door is worth standing at --------------------------------------
//
// Measured over three full campaigns before this: twenty-one raids, and the
// best forecast the player was ever offered was 0.9 — "too close". Not one was
// winnable, so three of the forecast's five verdicts ("they will not get
// through this", "the door should hold", "it should hold and it will cost
// people") had never been shown to anybody.
//
// The cause was not raid strength. balance.js's own table says four defenders
// with tier-1 kit turn back Scrappers forty times out of forty. What actually
// met every raid was four *untrained* people, because the Training Yard and
// the training assignment were named by nothing in the game — a silo of 223
// with fifty expeditions behind it had one person above combat 40.
{
  // (a) Nobody raids a silo that cannot answer the door.
  {
    const s = newStore(4242).state;
    const silo = s.world.silos[5];
    silo.contact = 'radio';
    silo.reputation = BAL.diplomacy.raidGrudgeReputation - 50;
    silo.treaties = [];
    const queued = () => {
      let n = 0;
      for (let d = 0; d < 300; d++) {
        s.clock.day = d;
        for (const a of diploTick(s)) {
          if (a.type === 'WORLD_EVENT_QUEUE' && a.event?.kind === 'raid') n++;
        }
      }
      return n;
    };
    const defenceless = queued();
    s.military.squads[1] = { id: 1, name: 'A', members: s.citizenIds.slice(0, 4), leaderId: s.citizenIds[0], deployed: false, assignment: 'garrison' };
    s.military.squadIds = [1];
    const armed = queued();
    if (defenceless > 0) {
      fail(`${defenceless} raids queued against a silo with no squad and no armoury — the first ` +
        'raid of every measured campaign landed on day 26 with nothing to meet it');
    } else if (armed === 0) {
      fail('gating raids on the military unlock turned raids off entirely');
    } else {
      ok(`raids wait for a silo that can answer: 0 against a defenceless one, ${armed} once it can`);
    }
  }

  // (b) The teaching raid waits for the thing it is teaching about.
  {
    const probe = CRISES.raider_probe;
    const s = newStore(4243).state;
    if (!probe?.requires) {
      fail('the raider probe has no `requires`, so it fires on the clock alone — measured, that ' +
        'is day 25, before any campaign has a squad');
    } else if (probe.requires(s)) {
      fail('the raider probe would fire at a silo with no squad, and its own advice line says ' +
        '"put somebody on the airlock"');
    } else {
      s.military.squads[1] = { id: 1, name: 'A', members: s.citizenIds.slice(0, 4), leaderId: s.citizenIds[0], deployed: false, assignment: 'garrison' };
      s.military.squadIds = [1];
      if (!probe.requires(s)) fail('the raider probe never fires even once there is a squad');
      else ok('and the scripted probe waits for a crewed squad, so its own advice can be followed');
    }
  }

  // (c) A green garrison is told to train, and a trained one wins the fight
  //     the green one lost. Same silo, same raid, one difference.
  {
    const s = newStore(4244).state;
    s.military.squads[1] = { id: 1, name: 'A', members: s.citizenIds.slice(0, 6), leaderId: s.citizenIds[0], deployed: false, assignment: 'garrison' };
    s.military.squadIds = [1];
    for (const id of s.military.squads[1].members) s.citizens[id].skills.combat = 5;
    // A yard, so the order is "train" rather than "build one".
    const donor = Object.values(s.silo.rooms)[0];
    s.silo.rooms.test_yard = { ...donor, id: 'test_yard', type: 'training_yard', powered: true, buildingUntilCycle: 0, staff: [] };

    const green = (directives(s) || []).map((d) => d.id);
    const forecastGreen = raid.forecast(s, 0.25).ratio;
    for (const id of s.military.squads[1].members) {
      s.citizens[id].skills.combat = BAL.military.trainedEnough + 5;
    }
    const trained = (directives(s) || []).map((d) => d.id);
    const forecastTrained = raid.forecast(s, 0.25).ratio;

    if (!green.includes('train')) {
      fail('a garrison averaging 5 combat next to an empty Training Yard raises no order — the ' +
        'one thing in the game that makes soldiers is still named by nothing');
    } else if (trained.includes('train')) {
      fail('the training order keeps firing at a squad that is already trained');
    } else if (!(forecastTrained > forecastGreen * 1.5)) {
      fail(`training a garrison barely moves the odds (${forecastGreen.toFixed(2)} → ` +
        `${forecastTrained.toFixed(2)}), so the order it raises is not worth following`);
    } else {
      ok(`a green garrison is told to train, and training it takes a scrapper raid from ` +
        `${forecastGreen.toFixed(2)} to ${forecastTrained.toFixed(2)} — the top of the forecast is ` +
        'reachable at last');
    }
  }

  // (d) Muster changes the defender pool. It counted the `veteran` trait
  //     alone, and forcing it on across twenty-one measured raids changed the
  //     odds on exactly none of them.
  {
    const s = newStore(4245).state;
    s.military.squads[1] = { id: 1, name: 'A', members: s.citizenIds.slice(0, 4), leaderId: s.citizenIds[0], deployed: false, assignment: 'garrison' };
    s.military.squadIds = [1];
    // Six trained people who are not in the squad — exactly what a silo that
    // has rotated people through a Training Yard looks like.
    for (const id of s.citizenIds.slice(6, 12)) {
      s.citizens[id].skills.combat = BAL.military.trainedEnough + 10;
      s.citizens[id].age = Math.max(s.citizens[id].age, BAL.citizens.workingAgeMin + 1);
      s.citizens[id].status = 'idle';
    }
    s.doctrine = { points: 0, earned: 0, taken: [], frontier: 0 };
    const without = raid.defenders(s).length;
    s.doctrine.taken = ['muster'];
    const withMuster = raid.defenders(s).length;
    if (withMuster <= without) {
      fail(`Muster turns out ${withMuster} against ${without} without it — the node costs 12 ` +
        'commendations and changes nothing');
    } else {
      ok(`and Muster is worth its 12 commendations: ${without} at the door becomes ${withMuster}`);
    }
  }
}

// ---- 64. you cannot open a door with a pipe gun -----------------------------
//
// The breach was gated on the ladder (scouted, undermined), on research
// (charges), and on the roster (two crewed squads) — and on nothing the party
// was holding. A squad carrying pipe guns, twenty-two scrap and four parts
// apiece, could be sent at a sealed silo and the game would let them.
//
// Meanwhile the item table has a Breaching Carbine — tier 3, pierce 3, "short,
// heavy, and unpleasant to be in front of at any range" — and a Breacher Plate
// "built for standing in a doorway somebody else is shooting at". Both
// craftable, both named for this exact job, both required by nothing.
{
  const store = newStore(0x51E6);
  const s = store.state;
  const TARGET = 6;
  store.dispatch({ type: 'RESEARCH_COMPLETE', id: 'breaching_charges' });
  store.dispatch({ type: 'CONQUEST_PATCH', siloId: TARGET, patch: { stage: 'breach', scoutRuns: 2, undermined: true } });
  for (let i = 0; i < BAL.conquest.breachSquadsRequired; i++) {
    store.dispatch({ type: 'SQUAD_CREATE', name: `S${i + 1}` });
  }
  const crew = s.citizenIds.map((i) => s.citizens[i]).filter((c) => c.age >= 20 && c.status !== 'dead');
  let next = 0;
  for (const sqId of s.military.squadIds) {
    for (let i = 0; i < BAL.military.squadMin; i++) {
      const c = crew[next++];
      if (c) store.dispatch({ type: 'SQUAD_MEMBER', squadId: sqId, citizenId: c.id });
    }
  }
  const armAll = (item) => {
    for (const sqId of s.military.squadIds) {
      for (const cid of s.military.squads[sqId].members) {
        const gid = `w_${cid}`;
        s.military.gear[gid] = { id: gid, item, kind: 'weapon', durability: 100, integrity: 100, assignedTo: cid };
        s.citizens[cid].gear = { ...(s.citizens[cid].gear || {}), weapon: gid };
      }
    }
  };

  armAll('pipe_gun');
  const withPipes = canLaunchRun(s, TARGET);
  const pipeOrder = (directives(s) || []).find((d) => d.id === 'breach_kit');
  armAll('breaching_carbine');
  const withCarbines = canLaunchRun(s, TARGET);
  const carbineOrder = (directives(s) || []).find((d) => d.id === 'breach_kit');

  if (withPipes.ok) {
    fail('a squad of pipe guns can force a sealed silo — the Breaching Carbine exists, is ' +
      'crafted, is described as the tool for this, and is required by nothing');
  } else if (!withCarbines.ok) {
    fail(`Breaching Carbines still do not open the door: ${withCarbines.reason}`);
  } else if (!pipeOrder) {
    fail('the silo is at the door with the wrong kit and raises no order about it — the player ' +
      'meets the gate as a refusal, which reads as a bug rather than a requirement');
  } else if (carbineOrder) {
    fail('the breaching-kit order keeps firing at a party that is already carrying it');
  } else {
    ok('a door takes more than a pipe gun: refused at pierce 1, opened at 3, and the silo says ' +
      'so before the run rather than after it');
  }

  // And the loot route is real: a rifle off the surface has to work too, or
  // the gate is a research gate wearing a gear gate's clothes.
  armAll('rail_carbine');
  if (!canLaunchRun(s, TARGET).ok) {
    fail('a looted Rail-Carbine does not open a door that a crafted carbine does — then the ' +
      'only way through is the research tree, and salvage buys nothing');
  } else {
    ok('and salvage is a route to it: a looted Rail-Carbine opens the same door');
  }

  // The gate has to be answerable by the benches on the day the ladder opens.
  //
  // This is the check the pierce requirement shipped without, and it is the one
  // that matters: a gear gate is only a decision if the silo can decide to meet
  // it. The Breaching Carbine was the only craftable weapon that clears 2.5
  // pierce and it sat behind Firearms III — 900 points, Ballistic Armour and
  // **two alloy ingots off the wasteland** — while the charges that put a squad
  // at the door need none of those. So a player reached the door on schedule
  // and then waited on a die roll, in exactly the place `breaching_charges` was
  // re-parented off `firearms_3` to stop that happening.
  //
  // Measured on seed 0xbeef before the carbine moved: every time both squads
  // were home with a door open the party averaged 2.0 to 2.3 pierce and nothing
  // on the bench or the rack could do better; seven ladders reached the
  // undermine stage and were abandoned, and the campaign took no silo in 689
  // days with 45 of 48 research nodes finished.
  //
  // Research closure, not the whole tree: the question is what a silo that has
  // just earned the charges can make, not what one that has finished everything
  // can.
  {
    const bench = newStore(0x51E7);
    const bs = bench.state;
    const closure = (id, seen = new Set()) => {
      if (!id || seen.has(id)) return seen;
      seen.add(id);
      for (const req of RESEARCH[id]?.requires || []) closure(req, seen);
      return seen;
    };
    bs.research.completed = [...closure('breaching_charges')];
    const opens = craftableItems(bs)
      .filter((i) => i.kind === 'weapon' && (i.stats?.pierce || 0) >= BAL.conquest.breachPierce)
      .sort((a, b) => (b.stats.pierce || 0) - (a.stats.pierce || 0));
    const best = craftableItems(bs)
      .filter((i) => i.kind === 'weapon')
      .sort((a, b) => (b.stats?.pierce || 0) - (a.stats?.pierce || 0))[0];

    if (!opens.length) {
      fail(
        `a silo that has just researched Breaching Charges cannot build anything that opens a ` +
        `door: the best weapon on its benches is ${best?.name || 'nothing'} at ` +
        `${best?.stats?.pierce ?? 0} pierce against a gate of ${BAL.conquest.breachPierce}. ` +
        'The ladder opens onto a wall only salvage or an artifact can get through.'
      );
    } else {
      ok(`and the benches can answer it the day the charges land: ${opens[0].name} at ` +
        `${opens[0].stats.pierce} pierce, off ${opens[0].unlock}, no artifacts on the way`);
    }
  }
}

// ---- 65. the silo is a place where people work, not stand -------------------
//
// `citizens.js` read `still = onDuty(c) ? !!room : …`, so anybody with a post
// was pinned to a mark and never moved a pixel. Six frames of walk cycle sit in
// the atlas and they were drawn for off-duty people and for nobody else — a
// silo at full employment rendered as rows of figures standing to attention,
// which is the one thing a working silo is not.
//
// Measured before: of 37 working citizens sampled over a simulated minute, 37
// never moved at all and 0 ever played the walk animation.
{
  const store = newStore(0x11FE);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  for (let d = 0; d < 30; d++) {
    game.runDays(1);
    s.meta.playedMs = s.clock.cycle * BAL.time.TICK_MS * TIME.ticksPerCycle;
    for (let i = 0; i < 3; i++) store.dispatchAll(autopilot(s));
  }
  // A bay with a bigger roster than the silo will draw at once, and one of its
  // crew away on the surface.
  //
  // `maxCitizensPerRoom` is five and a merged, upgraded room holds up to
  // eleven, so the drawn group and the roster are routinely different sets of
  // people — and that difference is the only thing the lane arithmetic can get
  // wrong. Without it this section runs on a thirty-day silo whose rooms are
  // all under the cap, where every lane scheme agrees and the check below
  // cannot fail however the code is broken. Somebody on an expedition still
  // holds their post and is not drawn, which reproduces it without waiting on a
  // journey to line up with the sweep.
  let bay = null;
  {
    const big = Object.values(s.silo.rooms).find((r) => getRoom(r.type)?.staff && r.floor <= 22);
    const spare = s.citizenIds
      .map((id) => s.citizens[id])
      // Not the deployed: this fixture puts one of them on an expedition
      // deliberately, and starting from somebody already out there makes that
      // a no-op and the case a no-op with it.
      .filter((c) => c && c.status !== 'dead' && c.status !== 'expedition' &&
        c.age >= BAL.citizens.workingAgeMin)
      .slice(0, BAL.render.maxCitizensPerRoom + 3);
    // The roster has to end up *past* the draw cap, or `lanes` is just the
    // roster length, every lane index is inside it by construction, and the
    // wall check below cannot fail however the code is broken — while still
    // printing a tick. A short pool is a fixture problem and has to be reported
    // as one rather than quietly making the section decorative.
    if (!big) {
      fail('fixture problem: no crewed room in view to widen');
    } else if (spare.length <= BAL.render.maxCitizensPerRoom) {
      fail(`fixture problem: only ${spare.length} citizens free to crew a bay, which is not past ` +
        `the ${BAL.render.maxCitizensPerRoom} the silo draws — the lane check cannot fail`);
    } else {
      big.width = Math.max(big.width, 3);
      big.level = 5;
      big.staff = spare.map((c) => c.id).sort((a, b) => a - b);
      for (const c of spare) c.job = { roomId: big.id };
      // The lowest-numbered of them is outside, so the roster and the drawn
      // group differ by exactly one at the front.
      const away = s.citizens[big.staff[0]];
      away.status = 'expedition';
      bay = big;
    }
  }

  const cam = {
    camY: -20, time: 0, drawn: 0, spriteBudget: 400,
    viewWorldH: () => 838, visibleFloorRange: () => ({ from: 1, to: 22 }),
  };
  // `cam.time` is milliseconds; sampling it in seconds looks like a frozen
  // silo and is how the first run of this measurement fooled its author.
  const outside = [];
  const backfilled = new Set();
  const track = (reduced) => {
    s.settings.reducedMotion = reduced;
    const xs = new Map();
    const acts = new Map();
    for (let k = 0; k <= 240; k++) {
      cam.time = k * 250;
      for (const p of citizensInView(s, cam)) {
        // Inside the room they are posted to, always.
        //
        // `citizenX` deals a lane out of the room's own width, so a lane index
        // past the number of lanes puts somebody through the wall — which is
        // what happened when the drawn group and the roster were capped
        // independently: `maxCitizensPerRoom` is five, a merged and upgraded
        // bay holds eleven, and the sixth-lowest-numbered worker stepping in
        // for a colleague on the stair matched nothing and was posted a lane
        // past the last. Measured at 568 sprites outside their own walls over
        // two thousand frames, and invisible to every other check here because
        // they were still moving, still animating, and still on the right floor.
        if (!p.stair && p.c.job) {
          const room = s.silo.rooms[p.c.job.roomId];
          if (room && (p.x < room.slot * SLOT_W || p.x > (room.slot + room.width) * SLOT_W)) {
            outside.push(`${p.c.id} at x${Math.round(p.x)}, room ${room.type} slots ` +
              `${room.slot}-${room.slot + room.width}`);
          }
        }
        // Nobody beyond the room's drawn lanes may be backfilled into an
        // absent colleague's place.
        //
        // This is the property that tells roster-capping from
        // drawn-group-capping apart, and the wall check above cannot see it: the
        // lane clamp keeps a backfilled worker inside the room, so the bug the
        // whole scheme exists to prevent looks perfectly fine in x. With the
        // roster capped, the away crew member's lane simply stands empty and
        // the sixth-lowest-numbered worker is not drawn at all.
        // Somebody on the steps is not in a lane at all: travellers come from
        // a separate list that never goes through `laneUp`, and a bay staffer
        // past the drawn lanes is perfectly entitled to be out on an errand.
        // Without this the check reports a backfill that never happened —
        // demonstrated against an unmodified renderer by raising
        // `postedTravellerFraction` to 0.30, where roster indices 5, 6 and 7
        // appear only ever on the stair and never in a room.
        if (!p.stair && bay && p.c.job?.roomId === bay.id &&
            bay.staff.indexOf(p.c.id) >= BAL.render.maxCitizensPerRoom) {
          backfilled.add(p.c.id);
        }
        // A shift is worked in a room, so the stair does not count towards it.
        // A traveller's x is the shaft column, a hundred and sixty pixels from
        // most posts, so one errand during the sweep hands a completely frozen
        // worker an enormous "shift": measured with `postRound` pinned to its
        // mark, three of twenty-seven were rescued from the stuck list by stair
        // samples alone, and the section only still failed because the
        // threshold is a fifth.
        if (p.stair) continue;
        if (!onDutyStatus(p.c)) continue;
        if (!xs.has(p.c.id)) { xs.set(p.c.id, []); acts.set(p.c.id, new Set()); }
        xs.get(p.c.id).push(p.x);
        acts.get(p.c.id).add(p.action);
      }
    }
    const ranges = [...xs.values()].map((v) => Math.max(...v) - Math.min(...v));
    const walkers = [...acts.values()].filter((a) => a.has('walk')).length;
    return { n: ranges.length, ranges, walkers };
  };

  const live = track(false);
  const calm = track(true);
  s.settings.reducedMotion = false;

  const stuck = live.ranges.filter((r) => r < 2).length;
  const median = [...live.ranges].sort((a, b) => a - b)[Math.floor(live.ranges.length / 2)] || 0;
  if (backfilled.size) {
    fail(`${backfilled.size} of the bay's crew are drawn from past the ` +
      `${BAL.render.maxCitizensPerRoom} lanes it has (${[...backfilled].slice(0, 3).join(', ')}) — ` +
      'somebody stepped into the place of a colleague who is away, which means lanes are being ' +
      'dealt from who is present rather than from the roster');
  } else if (outside.length) {
    fail(`${outside.length} sprites are drawn outside the room they are posted to ` +
      `(${[...new Set(outside)].slice(0, 3).join('; ')}) — a lane index past the room's lane ` +
      'count puts a worker through the wall');
  } else if (!live.n) {
    fail('no working citizens were drawn at all, so this measures nothing');
  } else if (stuck > live.n * 0.2) {
    fail(`${stuck} of ${live.n} people at posts never moved over a simulated minute — the walk ` +
      'cycle in the atlas is drawn for off-duty people and nobody else');
  } else if (median < 10) {
    fail(`people at posts shift a median of ${median.toFixed(1)}px, which is a twitch rather ` +
      'than a shift being worked');
  } else if (live.walkers < live.n * 0.5) {
    fail(`only ${live.walkers} of ${live.n} ever played the walk animation`);
  } else {
    ok(`the silo works rather than stands: ${live.n - stuck} of ${live.n} people at posts cross ` +
      `their room, a median of ${median.toFixed(0)}px, and ${live.walkers} play the walk cycle`);
  }

  // And reduced motion still means reduced motion. This is the setting's whole
  // job and it would be easy to animate straight through it.
  const calmStuck = calm.ranges.filter((r) => r < 2).length;
  if (calm.n && calmStuck < calm.n) {
    fail(`${calm.n - calmStuck} people still walk their post with reduced motion on`);
  } else {
    ok('and reduced motion puts every one of them back on their mark');
  }
}

/**
 * The room that has to be on a floor for an errand to make sense there.
 *
 * `visiting` and `off shift` are deliberately absent: the first is aimed at a
 * person rather than a room, and the second is the fallback for somebody with
 * nowhere particular to be.
 */
const ERRAND_ROOM = {
  clinic: ['clinic'],
  school: ['schoolhouse'],
  bunk: ['residences'],
  mess: ['cafeteria'],
  // Coming back. `idleFloor` only ever puts somebody on a floor with a mess or
  // a bunk on it, so a return leg is checked too rather than waved through —
  // which keeps half the journeys in the game inside this assertion.
  home: ['residences', 'cafeteria'],
  // `post` is deliberately absent: a worker walking back to their post is
  // checked against *their own room* below rather than against a list of room
  // types, which is the stronger claim and the only one that means anything —
  // "arrives at a floor with some generator hall on it" would pass for a
  // mechanic heading to the wrong generator hall.
};

// ---- 65b. a colleague going for their dinner does not move anybody else -----
//
// Lanes were the index within the group *currently drawn*, so the moment one
// worker stepped onto the stair every colleague behind them slid a lane across
// — a whole bay twitching sideways because somebody went to eat. It was rare
// while only the jobless travelled and it is every fifty seconds in a busy room
// now that the posted do.
//
// Reduced motion is the instrument: it returns the lane's home position with no
// drift and no walk, so any difference between the two frames below is the lane
// scheme moving somebody and nothing else. Somebody on an expedition stands in
// for the traveller — they hold their post and are not drawn, which is the same
// shape without waiting for a journey to line up.
{
  const store = newStore(0x11FE);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  for (let d = 0; d < 30; d++) {
    game.runDays(1);
    s.meta.playedMs = s.clock.cycle * BAL.time.TICK_MS * TIME.ticksPerCycle;
    for (let i = 0; i < 3; i++) store.dispatchAll(autopilot(s));
  }
  const big = Object.values(s.silo.rooms).find((r) => getRoom(r.type)?.staff && r.floor <= 22);
  const spare = s.citizenIds
    .map((id) => s.citizens[id])
    // Not the deployed, either. `citizensInView` skips an expeditioner, and
    // the bay case removes `big.staff[0]` and expects the frames to differ —
    // if that citizen is already out on the surface, removing them is a no-op,
    // the two frames are identical, and a correct renderer is reported as
    // never drawing them. It passes on this seed by luck.
    .filter((c) => c && c.status !== 'dead' && c.status !== 'expedition' &&
      c.age >= BAL.citizens.workingAgeMin)
    .slice(0, BAL.render.maxCitizensPerRoom + 3);
  if (!big || spare.length < BAL.render.maxCitizensPerRoom + 3) {
    fail('fixture problem: not enough crew to over-fill a room');
  } else {
    big.width = Math.max(big.width, 3);
    big.level = 5;
    big.staff = spare.map((c) => c.id).sort((a, b) => a - b);
    for (const c of spare) c.job = { roomId: big.id };

    // A corridor as well as a bay. The jobless have no roster to be dealt from
    // and were laned by their index among whoever was present — the same scheme
    // the rooms were moved off, failing the same way, and half the population
    // is jobless in a young silo. The first version of this section filtered on
    // `p.c.job` and so tested only the half that had already been fixed.
    const idlers = s.citizenIds
      .map((id) => s.citizens[id])
      .filter((c) => c && !c.job && c.status !== 'dead' && c.status !== 'expedition');

    const cam = {
      camY: -20, time: 0, drawn: 0, spriteBudget: 400,
      viewWorldH: () => 838, visibleFloorRange: () => ({ from: 1, to: 22 }),
    };
    // Reduced motion returns the lane's home position with no drift and no
    // walk, so any difference between the two frames is the lane scheme moving
    // somebody and nothing else. It also switches journeys off, which is why
    // the person who leaves does so by going on an expedition instead: the
    // bucketing loop drops them either way, and this needs it to be
    // deterministic rather than waiting for a journey to line up with a sample.
    s.settings.reducedMotion = true;
    // x and y both: y is what says two people share a level, and the corridor
    // case needs that. Asking the citizen record instead gives nothing for two
    // jobless people — neither has a room to compare — so the guard that was
    // meant to make this per-case answered "true" for the whole silo.
    const marks = () => {
      const m = new Map();
      cam.time = 0;
      cam.drawn = 0;
      for (const p of citizensInView(s, cam)) if (!p.stair) m.set(p.c.id, { x: p.x, y: p.y });
      return m;
    };

    const cases = [
      { what: 'a bay', who: s.citizens[big.staff[0]], peers: big.staff.length },
      { what: 'a corridor', who: idlers[0], peers: idlers.length },
    ];
    const broken = [];
    for (const { what, who, peers } of cases) {
      if (!who || peers < 2) { broken.push(`${what}: fixture has nobody to remove`); continue; }
      const was = who.status;
      who.status = 'expedition';
      const whileOut = marks();
      who.status = was;
      const whileIn = marks();
      const moved = [...whileOut]
        .filter(([id, p]) => whileIn.has(id) && Math.abs(whileIn.get(id).x - p.x) > 0.5)
        .map(([id, p]) => `${id}: ${Math.round(p.x)} -> ${Math.round(whileIn.get(id).x)}`);
      // Per case, not silo-wide. `marks()` returns every sprite in the silo, so
      // the bay's crew keep both maps non-empty and a corridor case whose
      // subject was never drawn would sail through having asserted nothing.
      // The person being removed has to be drawn when they are present, and
      // somebody else has to share the floor with them.
      const y = whileIn.get(who.id)?.y;
      const near = [...whileIn].filter(
        ([id, p]) => id !== who.id && whileOut.has(id) && p.y === y
      );
      if (!whileIn.has(who.id)) broken.push(`${what}: ${who.id} is never drawn even when present`);
      else if (!near.length) broken.push(`${what}: ${who.id} has no neighbour to be moved`);
      else if (moved.length) {
        broken.push(`${what}: ${moved.length} move when one of ${peers} leaves ` +
          `(${moved.slice(0, 2).join('; ')})`);
      }
    }
    s.settings.reducedMotion = false;

    // And a stray — somebody whose job points at this room while the room's own
    // roster has never heard of them — is laned *behind* the roster rather than
    // sorted into it by id. Merged in, a low-numbered stray pushes every real
    // crew member after them across, which is the whole-bay slide this is all
    // for. The state is a bug somewhere else; it must not become a bug here.
    // Both sides of the cap, and the small room is the one that matters.
    //
    // A stray changes two things — where the lanes are dealt from, and how many
    // there are — and a bay whose roster is already past `maxCitizensPerRoom`
    // pins the count at the cap and hides the second entirely. The first
    // version of this ran only on the eight-person bay and could not see a
    // stray widening a three-person room from three lanes to four, which slid
    // its whole crew 37px.
    const strayMoved = [];
    const strayDrawn = [];
    {
      s.settings.reducedMotion = true;
      const small = Object.values(s.silo.rooms)
        .find((r) => r.id !== big.id && getRoom(r.type)?.staff && r.floor <= 22);
      const crew = idlers.slice(1, 4).map((c) => c.id).sort((a, b) => a - b);
      if (!small || crew.length < 3) broken.push('fixture problem: no second room to under-fill');
      else {
        // Whoever was posted here has to let go of the room as well as be taken
        // off its roster: a citizen still naming it is a stray, and enough of
        // them push the lane count back up to the cap, which is exactly the
        // thing this case exists to keep below it.
        for (const c of Object.values(s.citizens)) {
          if (c?.job?.roomId === small.id) c.job = null;
        }
        small.staff = crew;
        for (const id of crew) s.citizens[id].job = { roomId: small.id };
      }

      for (const room of [big, small]) {
        if (!room || !room.staff?.length) continue;
        const drawn = Math.min(BAL.render.maxCitizensPerRoom, room.staff.length);
        const outsider = s.citizenIds
          .map((id) => s.citizens[id])
          // Ahead of the last *drawn* lane, not the last roster entry: only the
          // first `maxCitizensPerRoom` are drawn, so an outsider sorting past
          // them would move nobody even under the merged scheme and the check
          // would quietly stop testing anything.
          // Not somebody who is out on the surface. `citizensInView` skips an
          // expeditioner entirely, so picking one as the stray would trip the
          // "a stray the cap reaches is not drawn" branch below against a
          // renderer that is behaving perfectly — a fixture accident reported
          // as a bug. Same filter as `idlers` above.
          .find((c) => c && !c.job && c.status !== 'dead' && c.status !== 'expedition' &&
            c.id < room.staff[drawn - 1]);
        if (!outsider) { broken.push(`fixture problem: no stray for ${room.type}`); continue; }
        const before = marks();
        outsider.job = { roomId: room.id };          // claims the room; not on its roster
        const after = marks();
        // Where the stray itself ends up, not only what they did to everybody
        // else. Their lane is clamped into the last one the room has, and
        // without that they are drawn through the wall — measured at x140 in a
        // room whose walls are 0 to 128, with the rest of this section green.
        //
        // And whether they are drawn at all, which has to be asserted rather
        // than assumed: a stray behind an over-full roster is correctly left
        // out, but one the cap does reach must appear, or the clamp above is
        // never exercised and can be deleted with the suite still green.
        const at = after.get(outsider.id);
        const reached = room.staff.length < BAL.render.maxCitizensPerRoom;
        if (reached && !at) {
          strayDrawn.push(`${room.type}: a stray the cap reaches is not drawn at all`);
        } else if (at && (at.x < room.slot * SLOT_W || at.x > (room.slot + room.width) * SLOT_W)) {
          strayDrawn.push(`${room.type}: the stray is drawn at x${Math.round(at.x)}, outside ` +
            `slots ${room.slot}-${room.slot + room.width}`);
        }
        outsider.job = null;
        // And a record that this room contributed a comparison at all. Skipping
        // silently when nobody is in both frames is how a case reports success
        // having asserted nothing.
        let compared = 0;
        for (const id of room.staff) {
          if (!before.has(id) || !after.has(id)) continue;
          compared++;
          if (Math.abs(after.get(id).x - before.get(id).x) > 0.5) {
            strayMoved.push(`${room.type} ${id}: ${Math.round(before.get(id).x)} -> ` +
              `${Math.round(after.get(id).x)}`);
          }
        }
        if (!compared) broken.push(`fixture problem: no ${room.type} crew drawn either side`);
      }
      s.settings.reducedMotion = false;
    }

    if (broken.length) {
      fail(`${broken.join(' | ')} — lanes are being dealt from who is present rather than from ` +
        'the roster, so the line re-shuffles every time somebody goes for their dinner');
    } else if (strayMoved.length) {
      fail(`a citizen whose job names the bay but who is not on its roster moved ` +
        `${strayMoved.length} of its crew (${strayMoved.slice(0, 2).join('; ')}) — a stray belongs ` +
        'behind the roster, not sorted into the middle of it, and must not widen the lane count');
    } else if (strayDrawn.length) {
      fail(`${strayDrawn.join('; ')} — a stray gets the lane behind the roster, clamped into the ` +
        'last one the room has');
    } else {
      ok(`one of ${big.staff.length} leaves a bay and one of ${idlers.length} leaves a corridor, ` +
        'and nobody else moves a pixel');
    }
  }
}

// ---- 66. a hundred and forty-four floors with traffic between them ----------
//
// The cutaway has had a "central stairwell" since the first frame it ever drew
// and it was six translucent pixels behind the rooms — invisible on any floor
// with a bay across the middle, which is most of them. Nobody had ever been
// drawn anywhere but *on a floor*, so a building of a hundred and forty-four
// levels had no movement between them at all.
{
  const store = newStore(0x57A1);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  for (let d = 0; d < 60; d++) {
    game.runDays(1);
    s.meta.playedMs = s.clock.cycle * BAL.time.TICK_MS * TIME.ticksPerCycle;
    for (let i = 0; i < 3; i++) store.dispatchAll(autopilot(s));
  }
  const cam = {
    camY: -20, time: 0, drawn: 0, spriteBudget: 400,
    viewWorldH: () => 838, visibleFloorRange: () => ({ from: 1, to: 22 }),
  };
  const L = stairLeft();
  const Rt = L + BAL.render.stairWidth;
  const sweep = () => {
    const ys = new Map();
    const purposes = new Map();
    const wrongRoom = [];
    const posted = new Set();
    const postedPurpose = new Set();
    let seen = 0;
    let drawn = 0;
    let outside = 0;
    for (let k = 0; k <= 200; k++) {
      cam.time = k * 300;
      for (const p of citizensInView(s, cam)) {
        drawn++;
        if (!p.stair) continue;
        seen++;
        // `drawCitizens` draws from `x - 6` and a body is about 12 across, so
        // a traveller whose sprite would cross a shaft wall is a bug even
        // though their centre is inside it.
        if (p.x - 6 < L || p.x + 6 > Rt) outside++;
        if (!ys.has(p.c.id)) ys.set(p.c.id, []);
        ys.get(p.c.id).push(p.y);
        purposes.set(p.purpose, (purposes.get(p.purpose) || 0) + 1);
        if (p.c.job) { posted.add(p.c.id); postedPurpose.add(p.purpose); }
        // The journey has to arrive somewhere that justifies it. This is the
        // whole difference between traffic and a screensaver: a destination
        // picked at random looks identical in a screenshot and means nothing.
        if (p.purpose === 'post') {
          const own = p.c.job ? s.silo.rooms[p.c.job.roomId] : null;
          if (!own || own.floor !== p.to) {
            wrongRoom.push(`post → floor ${p.to}, but their post is on ${own ? own.floor : 'nowhere'}`);
          }
        } else {
          const want = ERRAND_ROOM[p.purpose];
          if (want && !want.some((type) => Object.values(s.silo.rooms)
            .some((r) => r.type === type && r.floor === p.to))) {
            wrongRoom.push(`${p.purpose} → floor ${p.to}`);
          }
        }
      }
    }
    const climbs = [...ys.values()].map((v) => Math.max(...v) - Math.min(...v));
    return { seen, drawn, people: ys.size, climbs, outside, frames: 201, purposes, wrongRoom, posted, postedPurpose };
  };

  // Across the day, not at one shift. Night sends everybody to a bunk and a
  // day shift does not, so a sweep at a single `clock.shift` sees one kind of
  // errand and calls it the whole picture — which is exactly what the first
  // run of this did.
  const shifts = [2, 4, 6, BAL.render.nightShifts[0]];
  const live = { seen: 0, frames: 0, people: 0, climbs: [], outside: 0 };
  const purposes = new Map();
  const wrongRoom = [];
  const posted = new Set();
  const postedPurpose = new Set();
  for (const shift of shifts) {
    s.clock.shift = shift;
    const r = sweep();
    live.seen += r.seen; live.frames += r.frames; live.people += r.people;
    live.climbs.push(...r.climbs); live.outside += r.outside;
    for (const [k, v] of r.purposes) purposes.set(k, (purposes.get(k) || 0) + v);
    for (const w of r.wrongRoom) wrongRoom.push(w);
    for (const id of r.posted) posted.add(id);
    for (const w of r.postedPurpose) postedPurpose.add(w);
  }
  // And the same question again with the canteen taken away.
  //
  // A posted worker's errands are the clinic, a bunk at night, and the mess.
  // The mess rung covers every ordinary case, so the clause that stops them
  // falling through to the off-shift wander only bites in a silo that has no
  // cafeteria at all — which is a real silo, and the one where the wander would
  // send mechanics to the residences. Without this the clause can be deleted
  // and nothing notices.
  const messless = new Set();
  {
    const saved = {};
    for (const [id, r] of Object.entries(s.silo.rooms)) {
      if (r.type === 'cafeteria') { saved[id] = r; delete s.silo.rooms[id]; }
    }
    // `floorsWith` caches per cycle, so the cache has to be stepped past.
    s.clock.cycle += 1;
    for (const shift of shifts) {
      s.clock.shift = shift;
      for (const w of sweep().postedPurpose) messless.add(w);
    }
    Object.assign(s.silo.rooms, saved);
    s.clock.cycle += 1;
  }

  const perFrame = live.seen / live.frames;
  const moved = live.climbs.filter((r) => r >= FLOOR_H).length;
  if (!live.people) {
    fail('nobody is ever on the stair — a hundred and forty-four floors and no traffic between ' +
      'them, which is what this section exists to stop coming back');
  } else if (wrongRoom.length) {
    fail(`${wrongRoom.length} journeys arrive somewhere that does not have the room they are ` +
      `named for (${[...new Set(wrongRoom)].slice(0, 3).join(', ')}) — a destination picked at ` +
      'random looks the same in a screenshot and means nothing');
  } else if (perFrame < 1) {
    fail(`the stair carries ${perFrame.toFixed(1)} people in an average frame, which is an empty ` +
      'shaft with the occasional ghost in it');
  } else if (!moved) {
    fail('people appear on the stair and never change floor, so it is a waiting room');
  } else if (live.outside) {
    fail(`${live.outside} sprites are drawn through a shaft wall — the lane spread has to leave ` +
      'half a body either side');
  } else if (!posted.size) {
    // The stair used to be a school run and nothing else.
    //
    // `citizensInView` bucketed by floor and only offered a journey to somebody
    // with no post, which in a silo at full employment means children.
    // Measured over sixteen hundred frames of a day-150 silo: thirty-two people
    // used the stair, one of them was an adult, none of them held a post, and
    // the only two errands the whole silo ever ran were `school` and the walk
    // home from it. A hundred and forty-four floors of building, and the only
    // traffic between them was somebody else's kids.
    fail('nobody who holds a post ever uses the stair — the shaft carries the school run and ' +
      'nothing else, which is what a silo at full employment looks like from the outside');
  } else if (messless.has('off shift')) {
    fail('with no cafeteria in the silo, somebody at a post walks to the residences instead — a ' +
      'worker with nowhere to go on a break stays in their bay');
  } else if (postedPurpose.has('off shift')) {
    // Every worker on the steps has to be going somewhere nameable. `off shift`
    // is the fallback errand — by far the most common branch — and admitting
    // the posted to it does two bad things at once: it reads as a mechanic
    // walking out of a running generator hall to loiter in the residences, and
    // because it is the common branch it would take a large slice of the
    // workforce off its posts to do it.
    fail('somebody at a post is on the stair with nowhere in particular to be — a worker leaves ' +
      'their bay because they are hurt, hungry or off for the night, and otherwise stays in it');
  } else {
    const med = live.climbs.sort((a, b) => a - b)[Math.floor(live.climbs.length / 2)];
    ok(`the stair carries people: ${perFrame.toFixed(1)} on it in an average frame, ` +
      `${live.people} different people, a median of ${Math.round(med / FLOOR_H)} floors each`);
  }

  // And an errand answers the citizen rather than the clock. Somebody hurt
  // heads for the clinic — planted, because a healthy fixture cannot show it,
  // and deleting the clinic clause survived a mutation run that relied on the
  // roster happening to contain a casualty.
  {
    // The clinic is planted too, on a level with no beds on it.
    //
    // It used to read whichever clinic the autopilot happened to build, and
    // that made this assertion a hostage to sixty days of economy: change any
    // price in the game and the autopilot lays the silo out differently. It
    // did — a build discount moved the clinic onto floor 4, which in that run
    // also carried a Residences, and `errandFor`'s "a journey to where you
    // are is a person twitching in a doorway" filter correctly dropped every
    // one of the twelve. Correct behaviour, invisible test. So the fixture
    // states what it needs instead of hoping for it: a clinic on an open floor
    // that has room and no bunks, which is the arrangement the errand is
    // actually about.
    const bunkFloors = new Set(
      Object.values(s.silo.rooms).filter((r) => r.type === 'residences').map((r) => r.floor)
    );
    // Lit, and on a floor this camera can see.
    let clinicFloors = Object.values(s.silo.rooms)
      .filter((r) => r.type === 'clinic' && inService(r) && r.floor <= 22 && !bunkFloors.has(r.floor)).map((r) => r.floor);
    if (!clinicFloors.length) {
      const spot = s.silo.floors.find(
        (f) => f.excavated && f.n <= 22 && !bunkFloors.has(f.n) && f.slots.some((x) => x == null)
      );
      if (spot) {
        placeRoom(s, { type: 'clinic', floor: spot.n, slot: spot.slots.indexOf(null), width: 1, level: 1 });
        // `floorsWith` caches per cycle, so a room added mid-fixture is
        // invisible until the cache is stepped past.
        s.clock.cycle += 1;
        clinicFloors = [spot.n];
      }
    }
    if (!clinicFloors.length) {
      fail('the fixture has no clinic on a floor without bunks, so nobody can be shown walking to one');
    } else {
      // A ward's worth rather than one person: which floor any individual
      // idles on is decided inside the renderer, and somebody who already
      // stands on the clinic floor has nowhere to walk to.
      //
      // Given the morning off if the silo has nobody idle to spare. By day
      // sixty this one has woken everybody it found and posted all of them.
      const off = s.citizenIds.filter((i) => !s.citizens[i].job && s.citizens[i].status !== 'dead');
      for (const i of s.citizenIds) {
        if (off.length >= 30) break;
        if (!s.citizens[i].job || s.citizens[i].squadId != null) continue;
        store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: i, roomId: null });
        off.push(i);
      }
      const patients = s.citizenIds
        .map((i) => s.citizens[i])
        .filter((c) => c && !c.job && c.status !== 'dead')
        .slice(0, 30);
      if (!patients.length) {
        fail('nobody in the fixture is off duty, so no errand can be shown at all');
      } else {
        const was = patients.map((c) => c.health);
        for (const c of patients) c.health = BAL.render.injuredBelowHealth - 10;
        const before = new Set();
        for (const shift of shifts) {
          s.clock.shift = shift;
          for (const [k] of sweep().purposes) before.add(k);
        }
        patients.forEach((c, i) => { c.health = was[i]; });
        if (!before.has('clinic')) {
          fail('somebody at half health never walks to the clinic — the errand table reads the ' +
            'clock and not the person, which is a screensaver with extra steps');
        } else {
          ok(`and an errand answers the person: ${[...before].sort().join(', ')} seen across a day, ` +
            'with a casualty on their way to the clinic');
        }
      }
    }
  }

  // Reduced motion empties it, like every other moving thing in the renderer.
  s.settings.reducedMotion = true;
  const calm = sweep();
  s.settings.reducedMotion = false;
  if (calm.seen) fail(`${calm.seen} people are still on the stair with reduced motion on`);
  else ok('and reduced motion clears it, the way it stops everything else that moves');
}

// ---- 67. the best return in the game, said out loud -------------------------
//
// A schooled child gains 1.19 skill points a day and an adult at a post gains
// 0.11 — measured over sixty days of a day-150 silo. School is eleven times
// on-the-job learning, because it carries a 2.2x multiplier and a worker only
// ever grows the one skill their post uses, halved once it passes 70.
//
// A silo with no Schoolhouse has children who learn nothing at all for eleven
// years, and the only place that appeared was the catalogue line — which you
// read after you have already decided to look. Nothing in the standing orders,
// the tutorial or the unlocks had ever named it.
{
  const store = newStore(0x5C40);
  const s = store.state;
  const C = BAL.citizens;

  // A child, and no school.
  const kid = s.citizens[s.citizenIds[0]];
  kid.age = C.schoolMinAge + 2;
  kid.status = 'idle';

  // Nowhere to put one yet: a fresh silo has six floors and a Schoolhouse is
  // `tierGate: 'mids'`. An order the bay refuses is the thing directives.js
  // exists to avoid, and without this half of the check the guard can be
  // deleted and nothing notices — measured before it went in, an obedient silo
  // was told to build a Schoolhouse on 21 consecutive days and answered every
  // time with "Schoolhouse needs the mids opened first".
  const tooEarly = (directives(s) || []).some((d) => d.id === 'schoolhouse');

  // Now open the Mids, which is the whole of what it was waiting for.
  s.research.completed.push('deep_excavation_1');
  s.silo.floors[20].excavated = true;
  // With the price of one in the store and the plant to carry it: a bare bay is
  // only ever the answer for a silo that can fill it today.
  s.resources.scrap = 900;
  s.resources.parts = 90;
  s.power = { ...s.power, generation: 120, demand: 20 };
  const asked = (directives(s) || []).find((d) => d.id === 'schoolhouse');

  // The fixture school goes in unconditionally, before anything is asserted.
  // It used to be built inside the `else` of the check above, which meant a
  // mutation that deleted the order left `test_school` undefined and the
  // graduation block below threw — a crash rather than a failure, with no
  // message, and it read as a surviving mutation when it was nothing of the
  // kind.
  const donor = Object.values(s.silo.rooms)[0];
  s.silo.rooms.test_school = {
    ...donor, id: 'test_school', type: 'schoolhouse',
    powered: true, buildingUntilCycle: 0, staff: [],
  };
  const stillAsked = (directives(s) || []).some((d) => d.id === 'schoolhouse');

  if (!asked) {
    fail('a silo with children and no Schoolhouse raises no order about it — eleven years of ' +
      'the best return in the game, mentioned nowhere');
  } else if (asked.room !== 'schoolhouse') {
    fail('the school order does not name the room it wants, so tapping it builds nothing');
  } else if (stillAsked) {
    fail('the school order keeps firing at a silo that already has one');
  } else if (tooEarly) {
    fail('the school order fires at a silo with nowhere to put one — the Mids are not open, so ' +
      'every bay in the game refuses it and the order cannot be carried out');
  } else if (getRoom('schoolhouse').staff) {
    fail('the Schoolhouse asks for a crew nothing reads: manageSchool and population.js both go ' +
      'by whether it is powered, so every post on it is somebody producing nothing');
  } else {
    ok(`children with nowhere to learn raise an order once there is somewhere: "${asked.text}"`);
  }

  // Graduating says so, and a power cut does not.
  {
    const grad = s.citizens[s.citizenIds[1]];
    grad.age = C.schoolMaxAge + 1;
    grad.status = 'school';
    const out = manageSchool(s);
    const said = out.filter((a) => a.type === 'LOG').map((a) => a.entry);
    const moved = out.some((a) => a.type === 'CITIZEN_STATUS' && a.id === grad.id);

    // Now the same citizen, still a child, with the school unpowered.
    grad.age = C.schoolMinAge + 1;
    s.silo.rooms.test_school.powered = false;
    const dark = manageSchool(s).filter((a) => a.type === 'LOG');
    s.silo.rooms.test_school.powered = true;

    if (!moved) {
      fail('a citizen past the school-leaving age is never graduated');
    } else if (!said.length) {
      fail('finishing school is not written down anywhere — twelve years of the best multiplier ' +
        'in the game and the log says nothing');
    } else if (!/finished school/i.test(said[0].text)) {
      fail(`the graduation line does not say what happened: "${said[0].text}"`);
    } else if (said[0].kind !== 'good') {
      fail(`a graduation is logged as "${said[0].kind}", which catchup.js does not bucket under ` +
        '"Finished while you were out" — so a player who was away never sees it');
    } else if (dark.length) {
      fail('a child pulled out of class by a power cut is logged as having graduated');
    } else {
      ok(`and finishing it is written down: "${said[0].text}" — filed where the return report ` +
        'reads it, and a brownout is not a graduation');
    }
  }

  // And a save that already has a staffed one gives those people back.
  //
  // Dropping the roster from the definition is only half of it. A save carries
  // the assignment on both sides — the room's roster and the citizen's `job` —
  // and with no slots on the definition `openSlots` stops seeing the room, so
  // `autoAssign` never touches anyone standing in it. Without step 19 an old
  // teacher keeps a job in a room with no posts for the rest of the campaign:
  // off the labour market, doing nothing, and invisible to the one routine
  // that would have moved them.
  {
    const old = newStore(0x5C41).state;
    const donor2 = Object.values(old.silo.rooms)[0];
    const teacher = old.citizens[old.citizenIds[2]];
    old.silo.rooms.old_school = {
      ...donor2, id: 'old_school', type: 'schoolhouse',
      powered: true, buildingUntilCycle: 0, staff: [teacher.id],
    };
    teacher.job = { roomId: 'old_school' };
    teacher.status = 'working';

    const migrated = MIGRATIONS[19](old) || old;
    const stranded = migrated.citizens[teacher.id].job?.roomId === 'old_school';
    const roster = migrated.silo.rooms.old_school.staff.length;

    // Twice, because a migration has to be safe to re-run.
    MIGRATIONS[19](migrated);

    if (stranded) {
      fail('a teacher from an older save keeps a job in a Schoolhouse that has no posts — ' +
        'auto-assign cannot see them, so they never work again');
    } else if (roster) {
      fail(`the migrated Schoolhouse still lists ${roster} on its roster, so the room and the ` +
        'citizen disagree about who works there');
    } else if (migrated.citizens[teacher.id].status !== 'idle') {
      fail(`a freed teacher is left at "${migrated.citizens[teacher.id].status}", which is not a ` +
        'state auto-assign picks people up from');
    } else {
      ok('and a save with a staffed Schoolhouse hands its teachers back to the silo, twice over');
    }
  }
}

// ---- 68. a silo whose crew has drifted is told, and can act on it -----------
//
// The failure this closes kills silos and reads as a food problem. `autoAssign`
// only ever hires the unassigned, so the priority list governs who is taken on
// and never who is already posted; sixty years of deaths and building leave a
// crew distributed by historical accident. Measured on seed 0xfeed: by day 200
// the top four ranks held all 25 working adults between them and all three
// Recycling Plants stood at 0 of 8. Recycling is the only source of fuel above
// the Deeps, so four generator halls at 9 of 14 crew made 27 power against 79
// of demand, the silo shed rooms from the bottom of the power list, the
// hydroponics went dark, and seventy-seven people starved on day 274 with three
// thousand food in the tanks the day the lights went out.
//
// Two things had to be true to make that unreachable, and neither was: the
// transfer has to be *allowed* to move somebody, and the silo has to *say* so.
{
  const store = newStore(0xD41F);
  const s = store.state;
  s.silo.rooms = {};
  const place = (type, floor, staff) => {
    const id = String(s.silo.nextRoomId++);
    s.silo.rooms[id] = {
      id, type, floor, slot: 0, width: 2, level: 1, condition: 100,
      staff, powered: true, found: false, buildingUntilCycle: 0, upgradingUntilCycle: 0,
    };
    for (const cid of staff) s.citizens[cid].job = { roomId: id };
    return id;
  };

  // Everybody posted — that is the whole point, a drifted silo has nobody
  // spare — and the only crewed room is one the silo ranks well below the dark
  // one, wanting a different skill.
  const medics = s.citizenIds
    .filter((id) => s.citizens[id].age >= BAL.citizens.workingAgeMin && s.citizens[id].status !== 'dead')
    .slice(0, 2);
  for (const id of s.citizenIds) if (!medics.includes(id)) s.citizens[id].job = { roomId: 'parked' };
  const dark = place('recycling', 3, []);
  const lab = place('chem_lab', 4, medics);

  const acts = autoAssign(s);
  const relit = acts.some((a) => a.type === 'CITIZEN_ASSIGN' && a.roomId === dark);
  const offered = reassignmentAvailable(s);

  // And the order that names the button. It used to be gated on somebody being
  // unassigned, which is exactly backwards: a silo dying of a bad distribution
  // has nobody spare by definition, so the one order naming the one control
  // that fixes it went quiet at the moment it decided the campaign.
  const order = (directives(s) || []).find((d) => d.id === 'staff');

  if (!relit) {
    fail('a dark Recycling Plant drew nobody, because the only room ranked below it wanted a ' +
      'different skill — this is the state seed 0xfeed starved in, and nothing can reach it');
  } else if (!offered) {
    fail('autoAssign would move somebody and `reassignmentAvailable` says it would not — the ' +
      'standing order and the button it names disagree');
  } else if (!order) {
    fail('a silo with a dark room and nobody spare raises no order at all, so the player is never ' +
      'told the one control that would fix it');
  } else if (!/somewhere else|move people across/i.test(order.why)) {
    fail(`the order does not say the crew has to come out of another room: "${order.why}"`);
  } else {
    store.dispatchAll(acts);
    if (!s.silo.rooms[dark].staff.length) {
      fail('the transfer was proposed and the Recycling Plant is still dark');
    } else if (!s.silo.rooms[lab].staff.length) {
      fail('the transfer emptied the Chem Lab to fill the Recycling Plant — it just moved the ' +
        'dark room');
    } else {
      ok('a drifted silo relights its fuel supply out of a lower-ranked room of a different ' +
        `trade, and says so: "${order.text}"`);
    }
  }
}

// ---- 69. the bill a silo cannot stop paying, and cannot read ---------------
//
// Shoring is the one cost that never goes away: every floor below
// `shoringRequiredBelowFloor` decays whether or not anybody is standing on it,
// and the fix is priced in alloy. Alloy has exactly one tap — the Foundry,
// behind Alloy Refining — so a silo that dug past the line without either is on
// a clock, and "Shore floor N" is the only thing it ever hears about it.
//
// Measured across twelve 600-day runs of a player doing exactly what the silo
// says: five of them spent between 19 and 200 days being told to shore a floor
// they could not afford, and on not one of those days did anything name alloy,
// the Foundry, or the node it is behind. Seed 51966 was told to shore on 89
// days and to repair on 50 more, could do none of them, and 126 people starved
// by day 688 with five research nodes finished.
{
  const store = newStore(0xA110);
  const s = store.state;
  const deep = BAL.silo.excavation.shoringRequiredBelowFloor + 3;

  // A deep floor with something on it, worn down to where the silo starts
  // worrying, and no alloy anywhere.
  const floor = s.silo.floors[deep - 1];
  floor.excavated = true;
  floor.shored = false;
  floor.integrity = BAL.silo.strain.warnBelow - 20;
  const donor = Object.values(s.silo.rooms)[0];
  s.silo.rooms.deep_room = {
    ...donor, id: 'deep_room', floor: deep, slot: 0,
    powered: true, buildingUntilCycle: 0, staff: [],
  };
  floor.slots[0] = 'deep_room';
  s.resources.alloy = 0;
  s.resources.scrap = 5000;

  const order = (directives(s) || []).find((d) => d.id === 'shore');
  const check = canShore(s, deep);
  const foundries = Object.values(s.silo.rooms).filter((r) => r.type === 'foundry').length;

  if (foundries) {
    fail('fixture problem: the opening silo already has a Foundry, so this measures nothing');
  } else if (check.ok) {
    fail(`fixture problem: shoring floor ${deep} is affordable at 0 alloy, so nothing is blocked`);
  } else if (!/alloy/i.test(check.reason || '')) {
    fail(`fixture problem: shoring is refused for "${check.reason}" rather than for alloy`);
  } else if (!order) {
    fail(`floor ${deep} is down to ${Math.round(floor.integrity)} and carrying a room, and the ` +
      'silo raises no order about it at all');
  } else if (!/Foundry/.test(order.why)) {
    fail('the silo tells the player to shore a floor it cannot afford to shore and never says ' +
      `why: "${order.why}" — alloy has one source and nothing names it`);
  } else if (!/Alloy Refining/.test(order.why)) {
    fail(`the order names the Foundry without naming the node it is behind: "${order.why}"`);
  } else {
    ok('a silo that cannot afford its own shoring is told what alloy comes from: ' +
      `"…${order.why.slice(order.why.indexOf('Shoring it takes'))}"`);
  }

  // And the labs are pointed at the node, not at whatever is first in the tree.
  //
  // This is the only place the silo ever chooses a project for itself, and the
  // choice matters more than it looks: the tier gate it already prefers is
  // about *growing*, and alloy is about *keeping* — a silo whose floors are
  // coming apart has to fix that before it digs another one. Measured, the
  // preference fires once on each seed where the benches are free, and once is
  // all it needs: the player starts the node and it is done.
  {
    const lab = Object.values(s.silo.rooms).find((r) => r.type === 'laboratory');
    if (!lab) {
      s.silo.rooms.a_lab = {
        ...donor, id: 'a_lab', type: 'laboratory', floor: 3, slot: 3,
        powered: true, buildingUntilCycle: 0, staff: [],
      };
    }
    s.research.active = null;
    const pick = (directives(s) || []).find((d) => d.id === 'research');
    const open = availableResearch(s).map((n) => n.id);
    if (!open.includes('alloy_refining')) {
      fail('fixture problem: Alloy Refining is not available, so the choice cannot be made');
    } else if (!pick) {
      fail('idle labs in a silo whose floors are failing raise no research order at all');
    } else if (pick.research !== 'alloy_refining') {
      fail(`the labs are idle in a silo that cannot shore its floors and the order says to ` +
        `research ${pick.research} — alloy is what it is short of, and this is the only place ` +
        'the silo ever picks a node for itself');
    } else {
      ok(`and its idle labs are pointed at the node that fixes it: "${pick.text}"`);
    }

    // And it beats the tier gate, which is the choice that actually had to be
    // made. Both are "the node the silo is blocked on"; the difference is that
    // one is about digging the next floor and the other is about keeping the
    // ones already dug. A silo whose floors are coming apart has no business
    // opening another.
    for (let n = BAL.silo.startExcavatedFloors + 1; n <= 20; n++) s.silo.floors[n - 1].excavated = true;
    const dug = canExcavate(s);
    const both = (directives(s) || []).find((d) => d.id === 'research');
    if (!dug.needsResearch) {
      fail(`fixture problem: the silo can still dig (${dug.reason || 'no gate'}), so the two ` +
        'gates never compete and the precedence is untested');
    } else if (!both) {
      fail('idle labs raise no research order with both gates open');
    } else if (both.research !== 'alloy_refining') {
      fail(`with the floors failing and the next tier locked, the labs are sent at ` +
        `${both.research} — digging deeper is not the answer to a floor coming down`);
    } else {
      ok(`and keeping beats digging: ${dug.needsResearch} is waiting too, and the order still ` +
        'says Alloy Refining');
    }
  }

  // And once it can make alloy, the sentence goes away rather than nagging.
  s.silo.rooms.a_foundry = {
    ...donor, id: 'a_foundry', type: 'foundry', floor: 4, slot: 4,
    powered: true, buildingUntilCycle: 0, staff: [],
  };
  const after = (directives(s) || []).find((d) => d.id === 'shore');
  if (after && /Foundry/.test(after.why)) {
    fail('a silo with a Foundry is still being told where alloy comes from');
  } else {
    ok('and a silo that has one is not told about it again');
  }
}

// ---- 70. coming home is going back to work ---------------------------------
//
// A post is not vacated by walking away from it. `job` and the room's `staff`
// roster both survive an expedition, and `EXPEDITION_RESOLVE` sent every
// survivor to `idle` — so a technician who went outside came home still
// holding the bench and never worked at it again. `roomCapability` counts only
// `working` and `training`, so the room produced nothing, and `autoAssign`'s
// pool is people with no job, so nothing could relieve them either. There is
// no path in the game that recovers from it.
//
// Measured over ten 400-day campaigns before the fix: research stood still on
// 619 days of 4000, worst run 139 unbroken days. Seed 4660 spent 95 days with
// Decontamination Protocols three points from finished, in a laboratory whose
// one technician was a soldier who had been standing idle in it since his last
// run — and had a Generator Hall held the same way, which is where its
// brownouts were coming from.
//
// Through the real reducer, because that is where the bug was: the sim
// functions were all correct and the state transition was not.
{
  const store = newStore(9001);
  const s = store.state;
  store.dispatchAll(autoAssign(s));

  const room = Object.values(s.silo.rooms).find((r) => getRoom(r.type)?.staff && r.staff.length);
  const worker = room ? s.citizens[room.staff[0]] : null;
  if (!worker) {
    fail('fixture problem: nobody in the opening silo holds a post, so there is none to come back to');
  } else {
    const squadId = 'sq_home';
    s.military.squads[squadId] = {
      id: squadId, name: 'Test squad', members: [worker.id], leaderId: worker.id,
      assignment: 'expedition', deployed: true,
    };
    s.military.squadIds.push(squadId);

    // Out, through the same two actions `expedition.js:launch` dispatches. The
    // post is held for the trip, which is the game's existing rule and not what
    // this section is arguing with.
    const outing = (id, roster) => ({
      id, squadId, band: 'near', purpose: 'salvage', target: null,
      launchDay: s.clock.day, returnDay: s.clock.day + 3, roster,
      leaderId: roster[0], resolved: false,
    });
    store.dispatch({ type: 'EXPEDITION_LAUNCH', expedition: outing('x1', [worker.id]) });
    store.dispatch({ type: 'CITIZEN_STATUS', id: worker.id, status: 'expedition' });
    const heldWhileOut = room.staff.includes(worker.id) && worker.job?.roomId === room.id;

    // And home.
    store.dispatch({
      type: 'EXPEDITION_RESOLVE',
      id: 'x1',
      survivors: [worker.id],
      casualties: [],
      journal: [],
      radiation: 5,
    });

    // The outcome the player sees is the room, not the status field: a bench
    // with somebody sitting at it who contributes nothing is the whole bug,
    // and a check on `status` alone would pass on a citizen whose job had been
    // quietly dropped instead.
    const cap = roomCapability(s, room);
    if (!heldWhileOut) {
      fail('fixture problem: the post was released when they went out, so there is nothing to ' +
        'come back to and this section proves nothing');
    } else if (!onDutyStatus(worker)) {
      fail(`somebody came home from a run to a post they still hold and is "${worker.status}" — ` +
        `${room.type} counts ${cap.toFixed(2)} of a crew and produces nothing, and no path in the ` +
        'game puts them back to work');
    } else if (cap <= 0) {
      fail(`somebody came home to their post reading "${worker.status}" and their ${room.type} ` +
        'still has no working crew');
    } else {
      ok(`somebody who comes home from a run goes back to the post they never gave up ` +
        `(${room.type} at ${cap.toFixed(2)} of a crew)`);
    }

    // A survivor with no post is back on watch, not standing about. The squad
    // is set back to 'garrison' four lines above this in the same reducer, and
    // watch is `training` — the status enlisting gives them and the one
    // `sprites.js:onDuty` reads to draw the silo's guard as guards.
    const spare = s.citizenIds
      .map((id) => s.citizens[id])
      .find((c) => c && !c.job && c.status !== 'dead' && c.id !== worker.id);
    if (!spare) {
      fail('fixture problem: nobody in the silo is without a post, so the garrison half is unchecked');
    } else {
      s.military.squads[squadId].members.push(spare.id);
      spare.squadId = squadId;
      store.dispatch({ type: 'EXPEDITION_LAUNCH', expedition: outing('x2', [spare.id]) });
      store.dispatch({ type: 'CITIZEN_STATUS', id: spare.id, status: 'expedition' });
      store.dispatch({
        type: 'EXPEDITION_RESOLVE',
        id: 'x2',
        survivors: [spare.id],
        casualties: [],
        journal: [],
        radiation: 5,
      });
      if (spare.status !== 'training') {
        fail(`a soldier with no post came home to "${spare.status}" while their squad went back on ` +
          'garrison — the whole guard reads as off duty the moment it returns');
      } else {
        ok('and a soldier with no post comes home onto the watch their squad went back to');
      }
    }
  }

  // And a save that already has one of them gives that post back.
  //
  // Fixing the reducer does nothing for a campaign that has been running for
  // four hundred days: those citizens are already idle on a roster, and there
  // is still no path that recovers them. Step 20 writes the state the reducer
  // now writes, to what is already there.
  //
  // Both sides, because `job` and the roster are two records of one fact and
  // only the pair agreeing means the post is really theirs. A job pointing at
  // a room that does not list them is the stale half, and putting *that*
  // person to work would post somebody to a room with no seat for them.
  {
    const old = newStore(0x5710).state;
    const donor3 = Object.values(old.silo.rooms).find((r) => getRoom(r.type)?.staff);
    const back = old.citizens[old.citizenIds[3]];
    const ghost = old.citizens[old.citizenIds[4]];
    old.silo.rooms.old_lab = {
      ...donor3, id: 'old_lab', type: 'laboratory', floor: 4, slot: 4, width: 1, level: 1,
      powered: true, buildingUntilCycle: 0, staff: [back.id],
    };
    back.job = { roomId: 'old_lab' };
    back.status = 'idle';
    ghost.job = { roomId: 'old_lab' };   // holds a job the room never gave out
    ghost.status = 'idle';

    const fixed = MIGRATIONS[20](old) || old;
    // Twice, because a migration has to be safe to re-run.
    MIGRATIONS[20](fixed);

    if (fixed.citizens[back.id].status !== 'working') {
      fail(`a save's stranded technician is still "${fixed.citizens[back.id].status}" on the ` +
        'roster of a lab that counts no crew — the fix does nothing for a campaign already ' +
        'in progress');
    } else if (fixed.citizens[ghost.id].job) {
      fail('a citizen whose job points at a room that never listed them is left holding it, so ' +
        'auto-assign still cannot pick them up');
    } else if (roomCapability(fixed, fixed.silo.rooms.old_lab) <= 0) {
      fail('the migrated laboratory still counts no working crew');
    } else {
      ok('and a save with somebody stranded on a post puts them back to work, twice over');
    }
  }
}

// ---- 71. research that has stopped says so ---------------------------------
//
// `research.simulateCycle` spends banked points on the active node and returns
// nothing at all when there are none to spend, so a frozen project looks
// exactly like a slow one: the same bar in the same place and no line anywhere
// saying why. Measured over the same ten campaigns, with the post bug fixed:
// research still stood still on 619 days of 4000, and on 342 of them the whole
// directive list held one order or none. The silo was not saying the wrong
// thing about it — it was saying nothing at all.
//
// Both halves are checked. An order that fires whenever there is a project is
// noise, and would pass a test that only ever looked at the stalled case.
{
  const store = newStore(4242);
  const s = store.state;
  store.dispatchAll(autoAssign(s));

  const donor = Object.values(s.silo.rooms)[0];
  s.silo.rooms.lab_71 = {
    ...donor, id: 'lab_71', type: 'laboratory', floor: 3, slot: 3, level: 1, width: 1,
    powered: true, buildingUntilCycle: 0, staff: [], integrity: 100,
  };
  const lab = s.silo.rooms.lab_71;
  const labDef = getRoom('laboratory');
  const tech = s.citizenIds
    .map((id) => s.citizens[id])
    .find((c) => c && c.age >= 20 && c.age < 60 && c.status !== 'dead');
  const project = availableResearch(s)[0];

  if (!tech || !project) {
    fail('fixture problem: the silo has nobody to staff a lab or nothing to research');
  } else {
    store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: tech.id, roomId: 'lab_71' });
    s.research.active = { id: project.id, progress: 12, cycles: 40 };

    const orderIn = (state) => (directives(state) || []).find((d) => d.id === 'research_stalled');

    // Lit and crewed: nothing to say.
    const quiet = orderIn(s);
    const litCap = roomCapability(s, lab);

    // Dark: the one thing that stops without a sound.
    lab.powered = false;
    const dark = orderIn(s);

    // Empty: the other way it stops.
    lab.powered = true;
    store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: tech.id, roomId: null });
    const empty = orderIn(s);

    if (litCap <= 0) {
      fail(`fixture problem: the lab reads ${litCap.toFixed(2)} of a crew while lit and staffed, ` +
        'so every case below is the stalled one');
    } else if (quiet) {
      fail(`a working lab with a project on the bench raises "${quiet.text}" — an order that ` +
        'fires whenever there is any research at all is noise, not news');
    } else if (!dark) {
      fail(`a crewed laboratory with no power holds ${project.name} at 12 points for ever and the ` +
        'silo raises no order about it');
    } else if (!dark.why.includes(project.name)) {
      fail(`the silo says research has stopped without saying which project: "${dark.why}"`);
    } else if (!/power/i.test(dark.why)) {
      fail(`the labs are dark for want of power and the order never says so: "${dark.why}"`);
    } else if (dark.panel !== 'resources') {
      // The panel that names the problem is not the panel that solves it. The
      // research panel shows the frozen bar and offers no way to unfreeze it;
      // the power priority list in `ui/panels/resources.js` shows the lab
      // sitting below the line generation runs out at, and lets it be moved.
      // `shell.js:125` opens `panel` on a tap whether or not the order is a
      // hold, so this field is the whole route to it.
      fail(`a lab shed by a brownout sends the player to the "${dark.panel}" panel — the one that ` +
        'names the problem, not the priority list that can do something about it');
    } else if (!dark.wait) {
      // And no button. Every room moved up that list pushes another down, and
      // the panel's own note is that moving the water reclaimer down is how
      // silos die — an action here would be the game reshuffling the shed
      // order for research and handing back a dark hydroponics.
      fail('the silo offers a one-tap action for a dark lab, which can only mean moving something ' +
        'else below the cutline on the player\'s behalf');
    } else if (!empty) {
      fail('a laboratory with nobody at a bench holds the project just as still, and raises nothing');
    } else if (!/crew|nobody/i.test(empty.why)) {
      fail(`the benches are empty and the order blames something else: "${empty.why}"`);
    } else {
      ok(`a project nothing is working on is named, with the reason: "${dark.text}" — ` +
        `"${dark.why.slice(0, 72)}…"`);
    }
  }
}

// ---- 75. a repair order says what the wear actually costs -----------------
//
// It ranked every room by condition alone and said one sentence about all of
// them: "a room that reaches zero stops, and if it is making power the rest of
// the silo stops with it". Measured over ten 400-day campaigns, the room it
// named was unstaffed on 75 of the 76 days it fired, and 54 of those were the
// Airlock — a room with no crew, making nothing, described as though the lights
// depended on it, named again the next day and for as long as fourteen days
// running.
//
// Not a weight problem, which is worth writing down because it was the obvious
// next move. Scaling an idle room's urgency down was tried and measured and
// changed nothing at all: on the days this order is top the directive list is
// nearly empty, so there is nothing for a lower weight to lose to. What was
// wrong was the sentence.
{
  const store = newStore(0xfeed1);
  const s = store.state;
  store.dispatchAll(autoAssign(s));

  const donor5 = Object.values(s.silo.rooms).find((r) => getRoom(r.type)?.staff);
  if (!donor5) {
    fail('fixture problem: no staffed room type in the opening silo');
  } else {
    // Two rooms of the same type at the same condition: one crewed, one not.
    // The only difference is whether anybody is standing in it, so the only
    // difference in what the silo says has to come from that.
    const wornOf = (crewed) => {
      for (const r of Object.values(s.silo.rooms)) r.condition = 100;
      const room = s.silo.rooms.worn_75 = {
        ...donor5, id: 'worn_75', type: donor5.type, floor: 5, slot: 5, width: 1, level: 1,
        powered: true, buildingUntilCycle: 0, found: false, condition: 20,
        staff: crewed ? [...donor5.staff] : [],
      };
      void room;
      return (directives(s) || []).find((d) => d.id === 'repair');
    };

    const empty = wornOf(false);
    const manned = wornOf(true);

    if (!empty || !manned) {
      fail('a room at 20 condition raises no repair order at all');
    } else if (empty.why === manned.why) {
      fail(`the silo says the same thing about a worn room whether or not anybody is in it: ` +
        `"${empty.why}"`);
    } else if (/making power/.test(empty.why)) {
      fail(`an empty room's wear is explained as though the lights depended on it: "${empty.why}"`);
    } else if (!/nobody is posted|costing nothing/i.test(empty.why)) {
      fail(`an empty room's repair order does not say the wear is costing nothing today: "${empty.why}"`);
    } else if (!/making power/.test(manned.why)) {
      fail(`a crewed room's repair order lost the reason it matters: "${manned.why}"`);
    } else {
      ok('a repair order tells an empty room from a working one: ' +
        `"${empty.why.slice(0, 70)}…"`);
    }
    delete s.silo.rooms.worn_75;
  }
}

// ---- 74. the order that names a node explains the right one, and starts it -
//
// Both halves came out of playing a session on a phone and doing exactly what
// the standing order said, every time. 120 days, 78 people, and no research at
// all: the order came back seven times and was never once carried out.
//
// Why it was never carried out: it named a node and its button read "Open",
// because nothing in `directiveAction` matched it and it fell through to the
// generic panel case. One tap put the player in front of forty-eight nodes
// holding the name of one of them. test/obedient.mjs had been obeying it by
// starting the named node for as long as the order existed, so the suite
// proved the advice followable in a way the game did not offer — which is the
// gap this file exists to close.
//
// And what it said while doing it: `gate === alloyGate` with both null, so a
// silo with no alloy problem and no dig gate — the ordinary case — was told
// "the floors below the shoring line are coming apart and shoring them takes
// alloy" about whatever node came first in the tree. The banked-points
// sentence underneath it had never been shown to anybody.
{
  const store = newStore(0x0dd5);
  const s = store.state;
  store.dispatchAll(autoAssign(s));
  const donor4 = Object.values(s.silo.rooms)[0];
  s.silo.rooms.lab_74 = {
    ...donor4, id: 'lab_74', type: 'laboratory', floor: 3, slot: 3, width: 1, level: 1,
    powered: true, buildingUntilCycle: 0, staff: [], integrity: 100,
  };
  s.research.active = null;

  const order = (directives(s) || []).find((d) => d.id === 'research');
  const shoring = strainedFloors(s).length;

  if (!order) {
    fail('a silo with idle labs and nodes available raises no research order at all');
  } else if (shoring) {
    fail(`fixture problem: ${shoring} floors are already strained, so this cannot tell the ` +
      'ordinary case from the alloy one');
  } else if (/alloy/i.test(order.why)) {
    fail(`a silo whose floors are sound is told to research ${order.research} because "the floors ` +
      `below the shoring line are coming apart": "${order.why}"`);
  } else if (!/points/i.test(order.why)) {
    fail(`the ordinary case explains itself with "${order.why}", which is neither the banked-points ` +
      'sentence nor a gate');
  } else {
    ok(`a silo with nothing blocking it is told why in its own words: "${order.why}"`);
  }

  // And the tap starts it. Read off `shell.js` rather than by driving the DOM,
  // the way §73's second half reads the airlock panel: the claim is that the
  // order's own `research` field reaches an action, and a button labelled
  // "Open" is the failure.
  const shell = codeIn(readSource('../src/ui/shell.js'));
  const hasStart = /d\.research\)?\s*return\s*\{\s*label:\s*'Start'/.test(shell) ||
    /if\s*\(d\.research\)[\s\S]{0,120}doResearch/.test(shell);
  if (!hasStart) {
    fail('the standing order names a research node and the shell has no action for it, so the ' +
      'button falls through to "Open" and one tap lands the player in front of the whole tree');
  } else if (!/doResearch\s*\([\s\S]{0,400}RESEARCH_SET_ACTIVE/.test(shell)) {
    fail('the shell offers a button for a research order that never puts the node on the bench');
  } else {
    ok('and its button puts that node on the bench rather than opening the tree');
  }
}

// ---- 73. the launch screen says what the silo gives up ---------------------
//
// The forecast was entirely about the ground: strength against the enemy,
// expected encounters, the dose on return, the supplies. Nothing about home —
// and the people walking out of the airlock are the people running the rooms.
//
// They are almost always. `SQUAD_MEMBER` strips a soldier's job when they
// enlist, which puts them back in `autoAssign`'s pool with no job, and this
// silo runs at zero spare labour from about day 30, so they get posted like
// anybody else. Measured across ten 400-day campaigns: every one of 198
// launches took somebody off a post, and 100 left a room with nobody working
// — 34 laboratories, 28 chem labs, 17 generator halls, and seven between the
// water reclaimer and hydroponics. The seats are held for the whole trip, so
// nothing can relieve them. A player authorising a run was committing to a
// dark generator hall and was not told.
{
  const store = newStore(0xa17c);
  const s = store.state;
  store.dispatchAll(autoAssign(s));

  const room = Object.values(s.silo.rooms).find((r) => getRoom(r.type)?.staff && r.staff.length);
  const crew = room ? room.staff.map((id) => s.citizens[id]) : [];
  const spare = s.citizenIds
    .map((id) => s.citizens[id])
    .filter((c) => c && !c.job && c.status !== 'dead' && c.age >= BAL.citizens.workingAgeMin)
    .slice(0, 2);

  if (!room || !crew.length || spare.length < 2) {
    fail('fixture problem: the opening silo has no crewed room or nobody spare to send');
  } else {
    const squadId = 'sq_cost';
    s.military.squads[squadId] = {
      id: squadId, name: 'Test squad', members: [], leaderId: null,
      assignment: 'garrison', deployed: false,
    };
    s.military.squadIds.push(squadId);
    const enlist = (c) => { s.military.squads[squadId].members.push(c.id); c.squadId = squadId; };

    // A squad of people who hold nothing: the silo gives up posts, and no room
    // stops. Both halves matter — a screen that always warns is not a warning.
    spare.forEach(enlist);
    const quiet = homeCost(s, squadId);

    // Now take the room's whole crew with them.
    crew.forEach(enlist);
    const costly = homeCost(s, squadId);

    if (quiet.posts !== 0 || quiet.stopping.length) {
      fail(`a squad of people who hold no post is reported as costing ${quiet.posts} posts and ` +
        `stopping ${quiet.stopping.length} rooms — a screen that always warns is not a warning`);
    } else if (costly.posts !== crew.length) {
      fail(`${crew.length} of the ${room.type}'s crew are in the squad and the launch screen counts ` +
        `${costly.posts} posts going with them`);
    } else if (!costly.stopping.some((r) => r.id === room.id)) {
      fail(`the whole crew of the ${room.type} is walking out of the airlock and the launch screen ` +
        'does not say the room stops — the seats are held for the trip, so nothing can relieve it');
    } else {
      const named = costly.stopping.find((r) => r.id === room.id);
      ok(`the launch screen names what stops while they are out: ${costly.posts} posts, ` +
        `"${named.name}" on floor ${named.floor}`);
    }

    // And "somebody is left" has to mean somebody who will be working, not
    // somebody still on the roster. Two squads is the case that separates
    // them, and it is an ordinary one: the first is already outside, so its
    // members hold their seats and do no work. A check that only asked whether
    // the remaining names were in *this* squad would count a room as staffed
    // by a person standing in the wasteland — and the room the player is being
    // warned about is exactly the one that already lost half its crew.
    {
      const twoUp = crew.length >= 2;
      if (!twoUp) {
        fail(`fixture problem: the ${room.type} has one on its roster, so a squad cannot leave ` +
          'behind somebody who is already out');
      } else {
        const away = 'sq_away';
        s.military.squads[away] = {
          id: away, name: 'The other squad', members: [crew[0].id], leaderId: crew[0].id,
          assignment: 'expedition', deployed: true,
        };
        s.military.squadIds.push(away);
        crew[0].squadId = away;
        crew[0].status = 'expedition';

        // A second squad of everyone else in that room.
        const second = 'sq_second';
        s.military.squads[second] = {
          id: second, name: 'Second squad', members: crew.slice(1).map((c) => c.id),
          leaderId: crew[1].id, assignment: 'garrison', deployed: false,
        };
        s.military.squadIds.push(second);
        for (const c of crew.slice(1)) c.squadId = second;

        const both = homeCost(s, second);
        if (!both.stopping.some((r) => r.id === room.id)) {
          fail(`the ${room.type}'s only crew not in the launching squad is already outside with ` +
            'another one, and the screen counts the room as still working — a roster is not a shift');
        } else {
          ok('and somebody already outside with another squad does not count as holding the room open');
        }
      }
    }

    // And the panel actually says it, rather than the sim merely knowing.
    // Reading the source, the way §28's siblings check copy: a preview nothing
    // renders is the same as no preview.
    const panel = codeIn(readSource('../src/ui/panels/airlock.js'));
    if (!/homeCost\s*\(/.test(panel)) {
      fail('sim/expedition.js computes what a launch costs at home and the launch screen never ' +
        'calls it, so the player is still only shown the ground');
    } else {
      ok('and the launch screen is what calls it');
    }
  }
}

// ---- 72. every suite runs where it is supposed to run ----------------------
//
// The suite list now exists twice: once in `npm test`, and once in
// `.github/workflows/test.yml`, split across a job with no browser and a job
// with one. Two copies of a list is how a suite quietly stops being run —
// somebody adds a file, wires it into `npm test`, and CI never learns about
// it. That is exactly the failure this whole file exists for, and it would be
// invisible: the workflow stays green because everything it knows about
// passes.
//
// This checks the pair against each other and against the directory, so a new
// suite has to be added to both or wiring.mjs goes red on the machine of
// whoever wrote it.
{
  const script = JSON.parse(readSource('../package.json')).scripts?.test || '';
  const suitesIn = (text) => new Set((text.match(/node\s+test\/([\w.-]+)\.mjs/g) || [])
    .map((m) => m.replace(/.*test\//, '').replace(/\.mjs$/, '')));

  const inNpm = suitesIn(script);
  const inCI = suitesIn(readSource('../.github/workflows/test.yml'));

  // Files that are suites, as opposed to the helpers they import. A suite is
  // run; a helper is imported by one. `autopilot.mjs` and `chromium.mjs` are
  // the second kind, and the test for it is the file's own shebang — every
  // suite here starts with one and neither helper does.
  const onDisk = new Set(
    readdirSync(new URL('.', import.meta.url))
      .filter((f) => f.endsWith('.mjs'))
      .filter((f) => readSource('./' + f).startsWith('#!'))
      .map((f) => f.replace(/\.mjs$/, ''))
  );

  const ciMissing = [...inNpm].filter((s) => !inCI.has(s));
  const npmMissing = [...inCI].filter((s) => !inNpm.has(s));
  const unrun = [...onDisk].filter((s) => !inNpm.has(s));

  if (!inNpm.size || !inCI.size) {
    fail(`fixture problem: read ${inNpm.size} suites from npm test and ${inCI.size} from the ` +
      'workflow, so this section is comparing nothing');
  } else if (ciMissing.length) {
    fail(`${ciMissing.join(', ')} run under \`npm test\` and nowhere in CI — the workflow is ` +
      'green on a subset and nobody is told which');
  } else if (npmMissing.length) {
    fail(`${npmMissing.join(', ')} run in CI and not under \`npm test\`, so a developer's green ` +
      'run means less than the workflow\'s');
  } else if (unrun.length) {
    fail(`test/${unrun.join('.mjs, test/')}.mjs ${unrun.length === 1 ? 'is a suite that is' : 'are suites that are'} ` +
      'never run by anything');
  } else {
    ok(`all ${inNpm.size} suites run both under \`npm test\` and in CI, and every suite on disk ` +
      'is one of them');
  }
}

// ---- 76. the silo was built, and every level is on the plan ----------------
//
// A sealed level used to be an unknown behind a door and six interchangeable
// bays behind that, which is why a silo whose own fiction says it was built
// read as one being dug out. Every floor now carries a designation off the
// builders' plan, and it buys one thing: a room of that kind can be extended a
// bay wider than the silo's ordinary limit.
//
// Four claims, and the first two are what the rest stand on: the opening silo
// has to sit on a plan that matches it, or the first thing the game teaches is
// that placement does not matter.
{
  const store = newStore(0x5EC7);
  const s = store.state;

  // 1. Every floor in the silo has a designation, and it is stable.
  const missing = [];
  for (let n = 1; n <= BAL.silo.totalFloors; n++) {
    const sec = sectionFor(n);
    if (!sec || !sec.key || !sec.name || !sec.blurb) missing.push(n);
    else if (sectionFor(n).key !== sec.key) missing.push(n);
  }
  if (missing.length) {
    fail(`${missing.length} of ${BAL.silo.totalFloors} levels have no designation (first: floor ` +
      `${missing[0]}) — a player opening one is told nothing about what is behind the seal`);
  } else {
    const spread = new Set();
    for (let n = 1; n <= BAL.silo.totalFloors; n++) spread.add(sectionFor(n).key);
    if (spread.size < 5) {
      fail(`the whole silo is ${spread.size} kind${spread.size === 1 ? '' : 's'} of level ` +
        `(${[...spread].join(', ')}) — a plan that says the same thing 144 times is not a plan`);
    } else {
      ok(`all ${BAL.silo.totalFloors} levels carry a designation, across ${spread.size} kinds`);
    }
  }

  // 2. The silo it ships with stands on levels that were built for it. This is
  //    the one place the cycles in sections.js are pinned to something real —
  //    move a starting room and this goes red rather than the player quietly
  //    learning on their first morning that the plan means nothing.
  //    Two exemptions, and both are the design rather than a let-off.
  //
  //    Lodgers first. `manifestFor` puts a Storage Depot and a Residences on
  //    the last bays of EVERY level in the silo on purpose — "a silo is a
  //    place people lived, so there are beds and cupboards on the machine
  //    floors too". So a rule that every room suits its level is a rule the
  //    generator breaks 144 times over, and this section was reading the
  //    opening's own bunks and shelves back as five layout errors. It is the
  //    FITTED rooms — the level's own kind of work — that the plan governs.
  //
  //    And the salvage press on floor 3, which is flagged `improvised` in
  //    sections.js because the survivors dragged it in and the builders did
  //    not fit it. That is a claim about the fiction, so it is checked as one:
  //    the flag has to be there, and it only excuses a room that is genuinely
  //    off-plan.
  const LODGER_TYPES = new Set(['storage_depot', 'residences']);
  const improvised = new Set();
  for (let n = 1; n <= BAL.silo.startExcavatedFloors; n++) {
    for (const r of manifestFor(n)) if (r.improvised) improvised.add(`${n}:${r.type}`);
  }
  const wrong = Object.values(s.silo.rooms)
    .filter((r) => !suitsSection(r.floor, getRoom(r.type)))
    .filter((r) => !LODGER_TYPES.has(r.type) && !improvised.has(`${r.floor}:${r.type}`))
    .map((r) => `${getRoom(r.type)?.name} on floor ${r.floor} (a ${sectionFor(r.floor)?.name})`);
  if (wrong.length) {
    fail(`the silo opens with ${wrong.length} of ${Object.keys(s.silo.rooms).length} rooms off ` +
      `their own kind of level: ${wrong.join(', ')} — the opening has to read as a silo that was ` +
      'built correctly');
  } else {
    ok(`all ${Object.keys(s.silo.rooms).length} rooms the silo opens with stand on the kind of ` +
      'level they were built for');
  }

  // 3. The fourth bay exists, and only there. Checked through `placements`,
  //    which is what the placement screen actually asks — a ceiling that is
  //    right in `maxWidthOn` and not read by the merge rule is no ceiling.
  const hydro = getRoom('hydroponics');
  const fitted = [];
  const plain = [];
  for (let n = 1; n <= 40; n++) (suitsSection(n, hydro) ? fitted : plain).push(n);
  const widthReached = (n) => {
    const probe = newStore(0x5EC7);
    const p = probe.state;
    for (const k of Object.keys(p.resources)) p.resources[k] = 1e6;
    for (const f of p.silo.floors) { f.excavated = true; f.slots.fill(null); }
    for (const id of Object.keys(p.silo.rooms)) delete p.silo.rooms[id];
    // Bay by bay, the way a player widens a room: build the same type next
    // door and it merges, until the floor's ceiling refuses the next one.
    for (let slot = 0; slot < BAL.silo.slotsPerFloor; slot++) {
      probe.dispatchAll(buildRoom(p, n, slot, 'hydroponics'));
    }
    return Math.max(0, ...Object.values(p.silo.rooms).map((r) => r.width));
  };
  if (!fitted.length || !plain.length) {
    fail('fixture problem: the first forty levels are all one kind, so this compares nothing');
  } else {
    const on = widthReached(fitted[0]);
    const off = widthReached(plain[0]);
    const want = BAL.silo.merge.maxWidth + BAL.silo.section.extraWidth;
    if (on !== want || off !== BAL.silo.merge.maxWidth) {
      fail(`a Hydroponics reaches ${on} bays on floor ${fitted[0]}, which was built for it, and ` +
        `${off} on floor ${plain[0]}, which was not — expected ${want} and ` +
        `${BAL.silo.merge.maxWidth}. The extra span is the only thing a designation buys`);
    } else {
      ok(`a room grows to ${on} bays on the kind of level it was built for and ${off} anywhere ` +
        'else');
    }
  }

  // 4. And opening a level says which kind it is, in the line the player reads.
  const said = digOutcome(s, 41, streamFor(s.meta.seed, 'dig', 41));
  const name41 = sectionFor(41)?.name;
  if (!said.text.includes(name41)) {
    fail(`opening floor 41 says "${said.text.slice(0, 90)}…" and never names it a ${name41} — ` +
      'the designation is the only news on most levels');
  } else {
    ok(`opening a level leads with what it was built for: "${said.text.slice(0, 72)}…"`);
  }
}

// ---- 77. the order that makes the silo better, not just bigger ------------
//
// Every room has five ranks and nothing ever asked for one — measured, three
// 300-day campaigns finished at a mean rank of 1.1 and the standing-order tally
// over nine hundred order-days had no upgrade in it at all. test/obedient.mjs
// covers whether obeying buys ranks; this covers WHICH room it names, because
// a rank on a room nobody is standing in buys exactly nothing: output scales
// with the crew in it, so an upgrade there is scrap spent on a number that does
// not move.
{
  const store = newStore(0x11A9);
  const s = store.state;
  for (const k of Object.keys(s.resources)) s.resources[k] = 1e6;
  // Two identical rooms at the same rank, one crewed and one not. Everything
  // else that could break the tie — rank, width — is held equal, so the only
  // thing left for the order to sort on is the one being tested.
  const pair = Object.values(s.silo.rooms).filter((r) => getRoom(r.type)?.staff);
  const width = pair.length ? pair[0].width : 0;
  const same = pair.filter((r) => r.width === width);
  const [crewed, empty] = same;
  const hands = s.citizenIds.slice(0, 4);
  if (!crewed || !empty || hands.length < 2) {
    fail('fixture problem: the opening silo has no two staffed rooms of the same width, so ' +
      'nothing here compares anything');
  } else {
    // Nobody anywhere except the one room, and every other room already at the
    // top of the ladder so it cannot be the answer. Without that last part the
    // order picked the Residences — which has no posts at all, so the crewed
    // test never applied to it and the guard could be deleted with this green.
    for (const r of Object.values(s.silo.rooms)) {
      r.staff = [];
      if (r !== crewed && r !== empty) r.level = BAL.silo.upgrade.maxLevel;
    }
    crewed.staff = hands.slice();
    for (const id of hands) s.citizens[id].job = { roomId: crewed.id };
    crewed.level = 2;
    empty.level = 1; // the cheaper step, so rank order alone would pick the empty one
    const order = directives(s).find((d) => d.id === 'upgrade');
    if (!order) {
      fail('a silo with a million of everything and a crewed room at rank 2 is never told to ' +
        'upgrade anything');
    } else if (order.roomId === empty.id) {
      fail(`the upgrade order names the ${getRoom(empty.type)?.name} on floor ${empty.floor}, ` +
        'which has nobody in it — output scales with the crew, so that rank buys nothing at all');
    } else {
      ok(`the upgrade order names a room somebody is standing in: "${order.text}"`);
    }
  }
}

// ---- 78. a silo short of power AND of people still has a move -------------
//
// The one state the standing order had nothing for. `power` at 92 — the
// highest build order in the game — is gated on the plant being fully crewed,
// because another hall does nothing for a plant short of people; `crewed()`
// drops any build order the silo has not got hands for; `staff` at 72 has
// nobody to post. So a silo that is short of generation AND out of spare
// people falls all the way through to `research_stalled` at 62, which is a
// hold. Measured on the 200-day obedient run: 69 to 88 generated against 98 to
// 105 wanted, thirteen posts and ten people across three halls, zero idle
// adults — and that hold on the bar for 109 of the 200 days.
//
// A rank on a hall is the move, because `staffSlotsPerLevel` is [1,1,2,2,3]:
// rank 1 to 2 opens no new posts and makes 35% more power out of the same
// crew. This checks that the state produces an order somebody can act on.
{
  const store = newStore(0x9017);
  const s = store.state;
  for (const k of Object.keys(s.resources)) s.resources[k] = 1e6;
  // Everybody posted, so there is nobody to crew anything new.
  for (const id of s.citizenIds) {
    const c = s.citizens[id];
    if (c && c.age >= BAL.citizens.workingAgeMin) c.job = c.job || { roomId: Object.keys(s.silo.rooms)[0] };
  }
  // Short of power, and the plant short of the people to fill it — which is
  // what gates `power` out. Set after the roster so the census reads it.
  const halls = Object.values(s.silo.rooms).filter((r) => getRoom(r.type)?.produces?.power);
  for (const h of halls) h.staff = [];
  s.power = { generation: 60, demand: 90, brownout: true, powered: {} };

  const all = directives(s);
  const top = topDirective(s);
  const rank = all.find((d) => d.id === 'power_rank');
  const actionable = all.filter((d) => !d.wait && !d.blocked);
  if (!halls.length) {
    fail('fixture problem: the opening silo has no generator hall, so this measures nothing');
  } else if (!rank) {
    fail(`a silo generating 60 against a demand of 90, with nobody spare to crew another hall, ` +
      `is offered [${all.map((d) => d.id).join(', ')}] and not one of them is a rank on the plant ` +
      'it already has — which is the only move that makes the crew standing there produce more');
  } else if (top?.wait) {
    fail(`the top order for a silo short of power and short of people is "${top.text}", a hold ` +
      `— it can see ${actionable.length} thing(s) it could do and is telling the player to wait`);
  } else {
    ok(`a silo short of power with nobody spare is told to rank up the plant it has: "${rank.text}"`);
  }

  // And it does not offer the step that wants more bodies. `staffSlotsPerLevel`
  // is [1,1,2,2,3], so rank 2 to 3 opens a post per bay — on a silo with nobody
  // spare that is the same order it already cannot follow, dressed as a new
  // one. Checked separately because the case above cannot see it: every hall
  // there is at rank 1, where the guard is a no-op and deleting it changes
  // nothing. It escaped a mutation for exactly that reason.
  for (const h of halls) h.level = 2;
  const stepUp = directives(s).find((d) => d.id === 'power_rank');
  if (stepUp) {
    const room = s.silo.rooms[stepUp.roomId];
    fail(`with every hall at rank ${room?.level} — where the next rank opens a post per bay — the ` +
      `silo is still told "${stepUp.text}". It has nobody to put in the posts it already has`);
  } else {
    ok('and not the rank that would open posts it has nobody to fill');
  }
}

// ---- 79. two of the four ranks make a room worse --------------------------
//
// `roomCapability` is ceiling × (crew / slots) and `staffSlotsPerLevel` is
// [1, 1, 2, 2, 3], so at unchanged crew the four rungs multiply a room's
// output by 1.35, 0.63, 1.21 and 0.78. Two of them are cuts — a 37% one and a
// 22% one — and they are not a corner case: measured on the 200-day obedient
// run the silo carries 39 workers against 65 posts with zero idle adults from
// about day 50, so a rank that opens posts is always a cut on the silo this
// order actually meets.
//
// The arithmetic is checked here rather than taken from the constants, because
// the constants are exactly what a change would move: if `outputPerLevel` or
// `staffSlotsPerLevel` is retuned so that every rung is a gain, this section
// should go quiet on its own and not have to be remembered.
{
  const per = BAL.silo.upgrade.outputPerLevel;
  const slots = BAL.silo.upgrade.staffSlotsPerLevel;
  const cuts = [];
  for (let lvl = 1; lvl < BAL.silo.upgrade.maxLevel; lvl++) {
    const now = (1 + per * (lvl - 1)) / (slots[lvl - 1] || 1);
    const next = (1 + per * lvl) / (slots[lvl] || 1);
    if (next < now) cuts.push(lvl);
  }

  const store = newStore(0x4B17);
  const s = store.state;
  for (const k of Object.keys(s.resources)) s.resources[k] = 1e6;
  // A one-bay staffed room, so the smallest possible opening — a single post —
  // is in the fixture. Without one every room here is two or three bays wide
  // and every cutting rung opens at least two posts, which is enough slack for
  // an off-by-one in the guard to pass: `spare < opens - 1` walked through
  // green until this room existed.
  s.silo.floors[5].excavated = true;
  placeRoom(s, { type: 'maintenance_bay', floor: 6, slot: 0, width: 1, level: 1 });
  // Everybody posted, so there is nobody for a new post — which is the silo
  // the order meets, per the measurement above.
  const first = Object.keys(s.silo.rooms)[0];
  for (const id of s.citizenIds) {
    const c = s.citizens[id];
    if (c && c.age >= BAL.citizens.workingAgeMin) c.job = c.job || { roomId: first };
  }
  const staffed = Object.values(s.silo.rooms).filter((r) => getRoom(r.type)?.staff);
  for (const r of staffed) r.staff = [s.citizenIds[0]];

  const offered = [];
  for (const lvl of cuts) {
    // Only the staffed rooms are candidates. A room with no posts — beds,
    // stores — is a perfectly good answer to "what should I upgrade" whatever
    // the roster is doing, so leaving the Residences upgradable let the order
    // duck the question entirely and an off-by-one in the guard passed.
    for (const r of Object.values(s.silo.rooms)) {
      r.level = getRoom(r.type)?.staff ? lvl : BAL.silo.upgrade.maxLevel;
    }
    const d = directives(s).find((o) => o.id === 'upgrade' || o.id === 'power_rank');
    if (!d) continue;
    const room = s.silo.rooms[d.roomId];
    if (room && getRoom(room.type)?.staff && room.level === lvl) offered.push({ lvl, text: d.text });
  }

  if (!cuts.length) {
    ok(`every rank is a gain at unchanged crew (${slots.join('/')} posts per rank), so there is ` +
      'nothing here for the order to get wrong');
  } else if (offered.length) {
    fail(`with every room at rank ${offered[0].lvl} and nobody spare, the silo is told ` +
      `"${offered[0].text}" — that rank opens posts it cannot fill, and a room runs at the ` +
      'fraction of its posts that are crewed, so it is a cut sold as an upgrade');
  } else {
    ok(`the ${cuts.length} rank${cuts.length === 1 ? '' : 's'} that cut a short-handed room's ` +
      `output (${cuts.map((l) => `${l}→${l + 1}`).join(', ')}) are never recommended`);
  }
}

// ---- 80. the wall the silo cannot see -------------------------------------
//
// The hardest constraint in the game, and until this it was invisible.
// Measured over 500 days on the project's own autopilot, the adult count goes
// 42 at day 50, 40 at 150, 38 at 250 — FALLING — while staffed posts go 45 to
// 81, and it only turns around near day 300 when the first children born in
// play come of age. A birth is not a worker for `workingAgeMin` years and a
// year is `daysPerYear` days, so the wall is 192 days long. It is the root of
// the half-crewed rooms, the dark labs and the crew holds that sections 77-79
// exist for.
//
// The four counters on the People panel are all current state — residents,
// posted, idle, open posts — and none of them can answer "will waiting fix
// this". `labourForecast` is the number that can.
{
  const store = newStore(0x10B0);
  const s = store.state;
  const f = labourForecast(s);

  const adults = s.citizenIds
    .map((id) => s.citizens[id])
    .filter((c) => c && c.status !== 'dead' && c.age >= BAL.citizens.workingAgeMin).length;
  const kids = s.citizenIds
    .map((id) => s.citizens[id])
    .filter((c) => c && c.status !== 'dead' && c.age < BAL.citizens.workingAgeMin);

  if (f.adults !== adults || f.children !== kids.length) {
    fail(`the forecast counts ${f.adults} adults and ${f.children} children where the roster has ` +
      `${adults} and ${kids.length}`);
  } else if (f.nextInDays == null) {
    fail(`the opening silo has ${kids.length} children and the forecast says nobody ever comes ` +
      'of age');
  } else {
    // The day it names has to be the day somebody actually crosses the line —
    // checked by running the silo to it and counting, not by re-deriving the
    // arithmetic the forecast used, which would only prove it agrees with
    // itself. This is the whole claim: a player told "next of age in 12 days"
    // has to have a worker on day 12.
    // Crewed first, or the fixture is not testing the forecast — an opening
    // silo with nobody posted has no food, water or power and is dead inside a
    // month, which is what the first version of this measured.
    store.dispatchAll(autoAssign(s));
    const game = new Game(store);
    const before = adults;
    const target = f.nextInDays;
    game.runDays(target);
    const after = s.citizenIds
      .map((id) => s.citizens[id])
      .filter((c) => c && c.status !== 'dead' && c.age >= BAL.citizens.workingAgeMin).length;
    if (after <= before) {
      fail(`the forecast promised somebody of working age within ${target} day(s); the silo had ` +
        `${before} and after ${target} days it has ${after} — the countdown does not count down ` +
        'to anything');
    } else {
      // And the posts half of the line, by a different route: every post is
      // either filled or open, so the roster's own summary has to agree with
      // it. Without this the number could be anything — a mutation that
      // counted one post per room instead of one per slot walked through the
      // day-counting check above without a mark on it.
      const emp = employmentSummary(s);
      const after2 = labourForecast(s);
      if (after2.posts !== emp.working + emp.open) {
        fail(`the forecast says ${after2.posts} posts and the roster says ${emp.working} filled ` +
          `plus ${emp.open} open — every post is one or the other, so one of them is wrong`);
      } else {
        ok(`the labour forecast is honest: ${before} of working age for ${f.posts} posts, next ` +
          `of age in ${target} day${target === 1 ? '' : 's'}, ${after} adults on that day, and ` +
          `${after2.posts} posts against ${emp.working} filled + ${emp.open} open`);
      }
    }
  }
}

// And it says the thing the counters cannot: a silo whose children are all far
// off is told so, rather than being left to infer it from an "open posts"
// number that will not move for months.
{
  const store = newStore(0x10B1);
  const s = store.state;
  // Push every child back to the bottom of the ladder, which is the state a
  // silo two hundred days into a growth phase is actually in.
  for (const id of s.citizenIds) {
    const c = s.citizens[id];
    if (c && c.age < BAL.citizens.workingAgeMin) c.age = 1;
  }
  const f = labourForecast(s);
  const expected = Math.ceil((BAL.citizens.workingAgeMin - 1) * TIME.daysPerYear);
  if (f.comingWithinYear !== 0) {
    fail(`every child in the silo is one year old and the forecast still counts ` +
      `${f.comingWithinYear} coming of age within the year`);
  } else if (Math.abs(f.nextInDays - expected) > 1) {
    fail(`a one-year-old is ${f.nextInDays} days from working age; ` +
      `${BAL.citizens.workingAgeMin} minus 1 years at ${TIME.daysPerYear} days each is ${expected}`);
  } else {
    ok(`and a silo whose youngest hope is ${f.nextInDays} days off is told that, not left to ` +
      'infer it from a number that will not move');
  }
}

// ---- 81. nobody stands in a room that has no lights on --------------------
//
// Reported from play: "the idle characters or the children just sit around in
// between areas", and "the non occupied rooms just need to look like dark
// rooms — right now it looks weird when someone is in there or not".
//
// Two causes, both of them the same change catching up with the renderer. Silo
// 12 is inherited rather than built, so a level opens with its bays already
// furnished and one lodger bay on nearly every one is a Residences — seized,
// dark, never commissioned. `idleFloor` picked its floors by looking for a
// cafeteria or a residence and did not ask whether either was running, so the
// off-shift population was spread across every level the player had opened.
// And once there, an idle citizen's position came from `builtExtent` — the
// span from the leftmost room on the floor to the rightmost — which was a
// corridor back when floors had gaps in them and is the ENTIRE floor now that
// every bay arrives furnished.
//
// Measured before the fix: 360 of 2400 sampled sprite positions, fifteen per
// cent of everybody the player could see, standing inside a room with no
// lights on.
{
  const store = newStore(0x1D1E);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  // Levels opened, which is what puts dark rooms in the silo at all.
  for (let n = BAL.silo.startExcavatedFloors + 1; n <= BAL.silo.startExcavatedFloors + 3; n++) {
    store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: n, outcome: {}, manifest: manifestFor(n) });
  }
  game.runDays(3);

  const cam = {
    camY: -20, time: 0, drawn: 0, spriteBudget: 600,
    viewWorldH: () => 900, visibleFloorRange: () => ({ from: 1, to: BAL.silo.startExcavatedFloors + 4 }),
  };
  let dark = 0;
  let lit = 0;
  let void_ = 0;
  for (let k = 0; k < 120; k++) {
    cam.time = k * 250;
    for (const p of citizensInView(s, cam)) {
      if (p.onStair) continue;
      const floorN = Math.round(p.y / FLOOR_H + 0.5);
      const slot = Math.floor(p.x / SLOT_W);
      const room = Object.values(s.silo.rooms).find(
        (r) => r.floor === floorN && slot >= r.slot && slot < r.slot + r.width
      );
      if (!room) void_++;
      else if (!inService(room)) dark++;
      else lit++;
    }
  }

  const total = dark + lit + void_;
  if (total < 500) {
    fail(`only ${total} sprite positions sampled, which is too few to say anything`);
  } else if (dark > 0) {
    fail(`${dark} of ${total} sampled positions put somebody inside a seized room — a level that ` +
      'has never been commissioned is four dark walls, not somewhere anybody is standing');
  } else if (void_ > 0) {
    fail(`${void_} of ${total} sampled positions are on a floor but inside no room at all — ` +
      'people are drifting through the gaps between bays');
  } else {
    ok(`all ${total} sampled sprite positions are inside a room that is actually running`);
  }
}

// ---- 82. the rooms you never switched on are where somebody hides ---------
//
// Asked for from play: "let's add a mechanic where criminals hide in non used
// rooms to hide out — as there's more unused rooms it increases criminal
// activity, so you don't just keep digging without using the rooms."
//
// The measurement has to isolate the term, because everything else about a
// silo four levels down also differs from one that stayed put. So: one silo,
// two copies, the seized rooms deleted out of the second, and the SAME four
// hundred days of the same seeded stream rolled against both. `simulateDay`
// returns actions rather than applying them and reads the day off the clock,
// so four hundred independent rolls of the real function can be taken against
// a state that never moves.
{
  const store = newStore(0x0DAC);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  // Down to where the silo starts objecting to dark rooms. It keeps quiet until
  // then on purpose: a mayor four levels in should be lighting things, not
  // being told to pull them out.
  for (let n = BAL.silo.startExcavatedFloors + 1; n <= BAL.directives.hideoutFromLevel; n++) {
    store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: n, outcome: {}, manifest: manifestFor(n) });
  }
  lightThePlant(store);
  game.runDays(2);

  const dens = hideouts(s);
  const lit = JSON.parse(JSON.stringify(s));
  for (const id of Object.keys(lit.silo.rooms)) {
    if (!inService(lit.silo.rooms[id])) delete lit.silo.rooms[id];
  }

  const DAYS = 400;
  const rollFor = (state) => {
    let crimes = 0;
    const said = [];
    for (let d = 1; d <= DAYS; d++) {
      state.clock.day = d;
      for (const a of orderDay(state)) {
        if (a.type === 'CRIME_ADD') { crimes++; said.push(a.crime.text); }
        else if (a.type === 'INVESTIGATION_OPEN') crimes++;
      }
    }
    return { crimes, said };
  };
  const dark = rollFor(s);
  const clean = rollFor(lit);

  if (dens.length < 8) {
    fail(`that many levels opened left only ${dens.length} seized rooms, which is too few to measure against`);
  } else if (dark.crimes <= clean.crimes) {
    fail(`${dens.length} rooms standing dark produced ${dark.crimes} crimes in ${DAYS} days against ` +
      `${clean.crimes} with none of them — opening levels you never crew costs the silo nothing, so ` +
      'there is no reason not to keep digging');
  } else {
    ok(`${dens.length} dark rooms take crime from ${clean.crimes} to ${dark.crimes} over ${DAYS} days ` +
      `(${Math.round((crimeOdds(s).fromDark / crimeOdds(s).base) * 100)}% on top of the base rate)`);
  }

  // And it has to be legible, or it is a difficulty setting rather than a
  // mechanic. A theft report that does not say where the thief lives cannot be
  // acted on, and the whole point is that the player can tell an unwatched
  // building apart from a badly run one.
  const named = dark.said.filter((t) => /never been switched on/.test(t));
  const floors = new Set(dens.map((r) => r.floor));
  const wrong = named.filter((t) => {
    const m = /on floor (\d+)\. It has never been switched on/.exec(t);
    return !m || !floors.has(Number(m[1]));
  });
  if (!named.length) {
    fail(`none of ${dark.said.length} crime reports named the unlit room it came out of`);
  } else if (wrong.length) {
    fail(`${wrong.length} crime reports named a floor with no seized room on it: ${wrong[0]}`);
  } else {
    ok(`${named.length} of ${dark.said.length} reports name the unlit room, and every one of them ` +
      'is a room that is really standing there');
  }

  // The order that answers it, and the ranking that is the whole design of it:
  // above digging, so the silo stops being told to open another level while the
  // last four stand dark.
  // The two orders that answer it, and they are a ladder rather than a choice:
  // put a room back into service if the silo can pay for it, close it up if it
  // cannot. Both outrank digging, which is the point — the silo stops being
  // told to open another level while the last four stand dark.
  //
  // Against `excavate`, not against every order that ends up digging. `add()`
  // turns any order for a room the silo cannot reach into "Open floor N", so a
  // silo with no working Generator Hall gets one at 92 — and that one SHOULD
  // win, because it is life support rather than growth. The order this has to
  // beat is the one that says to dig because there is scrap spare.
  const rank = (state, id) => directives(state).find((d) => d.id === id);
  const dig = rank(s, 'excavate');
  const put = rank(s, 'restore');
  if (!dig) {
    fail('fixture problem: the silo cannot dig, so there is no growth order to outrank');
  } else if (!put) {
    fail(`${dens.length} rooms stand dark, the silo can afford to restore one, and it is not told to`);
  } else if (put.weight <= dig.weight) {
    fail(`"${dig.text}" at ${dig.weight} outranks "${put.text}" at ${put.weight}`);
  } else if (rank(s, 'hideouts')) {
    // The panel lists every order, not only the top one, so both being offered
    // is the game contradicting itself in two consecutive lines.
    fail(`the silo says "${put.text}" and "${rank(s, 'hideouts').text}" at the same time`);
  } else {
    ok(`with money in the bank the silo says "${put.text}" rather than to dig again, and does not ` +
      'offer to demolish anything in the same breath');
  }

  // Then the silo this order is really for: one that has restored everything it
  // can pay for and is still carrying most of a building it never switched on.
  // Reached by playing it out rather than by contriving it — take the parts
  // away, which every repair wants and a dig does not, and then restore whatever
  // is still affordable until nothing is.
  const broke = store.state;
  broke.resources.parts = 0;
  for (let guard = 0; guard < 40; guard++) {
    const next = rank(broke, 'restore');
    if (!next) break;
    store.dispatchAll(repair(broke, next.roomId));
  }
  const den = rank(broke, 'hideouts');
  const stillDigs = rank(broke, 'excavate');
  if (rank(broke, 'restore')) {
    fail('fixture problem: the silo can still afford to restore something, so stripping is not yet the answer');
  } else if (hideouts(broke).length < 10) {
    // Ten written out rather than read from `BAL.directives.hideoutWarnAt`,
    // which is the difference between a test and a tautology: a fixture guard
    // that moves with the constant it is guarding cannot notice the constant
    // being wrong. The design claim being pinned is that about two levels'
    // worth of unlit rooms is where the silo starts objecting — so raising the
    // balance value past this is a design change, and it is supposed to have to
    // come back through here.
    fail(`restoring what it could afford left only ${hideouts(broke).length} dark rooms, which is ` +
      'too few to say whether the order fires');
  } else if (!den) {
    fail(`${dens.length} rooms stand dark, nothing can be restored, and the standing orders never ` +
      `mention it: ${directives(broke).map((d) => d.id).join(', ')}`);
  } else if (!den.roomId || !broke.silo.rooms[den.roomId]) {
    fail('the dark-rooms order names no room the player can act on');
  } else if (stillDigs && stillDigs.weight >= den.weight) {
    fail(`"${stillDigs.text}" at ${stillDigs.weight} still outranks "${den.text}" at ${den.weight}`);
  } else {
    ok(`and when it cannot pay to switch one on: "${den.text}", ranked above digging again`);
  }
}

// ---- 83. the panel charged for rooms the silo never switched on -----------
//
// `explainResource` in ui/panels/resources.js walks `state.silo.rooms` entire
// and pushes anything with a draw into the power spend list. Its own doc
// comment says the rooms sum to the header by construction — and they did,
// until a level started arriving with five furnished rooms on it that the
// cycle does not walk and the panel does. Measured before the fix: 69.16 of
// listed spend against 30.36 actually spent, 38.80 of it charged to sixteen
// rooms that have never been switched on.
//
// The walk is duplicated here rather than imported because `explainResource`
// is module-private and builds DOM. What is being asserted is the arithmetic
// it does, which is `roomDraw` over every room in the silo.
{
  const store = newStore(0x9E11);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  // Six seals, not four: the Generator Hall the opening needs to light before
  // it can switch anything else on stands on floor 9.
  for (let n = BAL.silo.startExcavatedFloors + 1; n <= BAL.silo.startExcavatedFloors + 6; n++) {
    store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: n, outcome: {}, manifest: manifestFor(n) });
  }
  lightThePlant(store);
  game.runDays(3);

  let listed = 0;
  for (const room of Object.values(s.silo.rooms)) {
    const def = getRoom(room.type);
    if (!def || def.produces?.power) continue;
    listed += roomDraw(s, room, roomCapability(s, room));
  }
  const spent = s.flows.power.out;
  const seized = Object.values(s.silo.rooms).filter((r) => !inService(r)).length;

  if (s.power.generation < s.power.demand) {
    fail('the silo is browning out, so the cycle sheds rooms and the sum cannot be compared');
  } else if (seized < 8) {
    fail(`only ${seized} seized rooms, which is too few for the panel to be wrong by much`);
  } else if (Math.abs(listed - spent) > 0.01) {
    fail(`the resources panel lists ${listed.toFixed(2)} power of spend against ${spent.toFixed(2)} ` +
      `the cycle actually spent — ${seized} rooms the silo has never switched on are on the bill`);
  } else {
    ok(`with ${seized} rooms standing dark the power spend list still sums to the ${spent.toFixed(2)} ` +
      'the cycle spent');
  }
}

// ---- 84. the silo is never told to demolish something it cannot replace ---
//
// There is no construction. A room that is stripped out is gone, and the only
// other one of its kind is behind a seal an unknown number of levels down.
// `canDemolish` guards the three whose loss is immediately fatal — water, air,
// power — and the strip order needs a far wider rule than that.
//
// It did not have one. Naming the room lowest in `staffingPriority` sounds like
// the silo's own judgement and is the opposite of it: `staffingRank` puts every
// type absent from that list at the bottom, and the types absent from it are
// the ones nothing is ever posted to — the Airlock, the Suit Bay. Measured on
// the opening, the obedient player took this order on day 6 and demolished the
// Airlock and the Suit Bay on floor 6, which is the entire surface half of the
// game, and a later run ate two Air Filtration bays, a Radio Room and a Clinic.
{
  const store = newStore(0xA1A1);
  const s = store.state;
  const game = new Game(store);
  store.dispatchAll(autoAssign(s));
  for (let n = BAL.silo.startExcavatedFloors + 1; n <= BAL.directives.hideoutFromLevel; n++) {
    store.dispatch({ type: 'EXCAVATION_COMPLETE', floor: n, outcome: {}, manifest: manifestFor(n) });
  }
  game.runDays(2);
  // The silo this order is for: it has restored what it can pay for and is
  // still carrying most of a building it never switched on. Same shape as §82.
  s.resources.parts = 0;
  for (let guard = 0; guard < 40; guard++) {
    const next = directives(s).find((x) => x.id === 'restore');
    if (!next) break;
    store.dispatchAll(repair(s, next.roomId));
  }

  // Every room the order would ever name, across the whole state space it can
  // reach: walk it, strip what it names, ask again. Checking the one room it
  // names today would have passed on day 5 of the run that ate the Airlock.
  const named = [];
  for (let guard = 0; guard < 60; guard++) {
    const d = directives(s).find((x) => x.id === 'hideouts');
    if (!d) break;
    const room = s.silo.rooms[d.roomId];
    if (!room) { fail('the strip order named a room that does not exist'); break; }
    named.push(room.type);
    store.dispatchAll(demolish(s, d.roomId));
  }

  // Bunks and shelves, and nothing else. Written as the design claim rather
  // than as "nothing with a post in it", which was the first attempt and was
  // worthless: an Airlock has no staff and produces nothing — what it gives the
  // silo is a *provision* — so the assertion sailed through a run that named
  // `airlock` and `suit_bay` among the four rooms it offered up.
  const FILLER = new Set(['storage_depot', 'residences']);
  const wrong = [...new Set(named)].filter((t) => !FILLER.has(t));
  // And the invariant underneath it, which holds whatever the filler list says:
  // whatever was stripped, the silo still has one of its kind somewhere.
  const lost = [...new Set(named)].filter(
    (t) => !Object.values(s.silo.rooms).some((r) => r.type === t)
  );
  if (!named.length) {
    fail('fifteen levels opened and the strip order never fired, so nothing was tested');
  } else if (wrong.length) {
    fail(`the silo was told to strip out ${wrong.join(', ')} — there is no construction, so that ` +
      'capability is gone until another one is found behind a seal');
  } else if (lost.length) {
    fail(`stripping left the silo with no ${lost.join(' and no ')} anywhere in the building`);
  } else {
    ok(`across ${named.length} strip orders the silo only ever offered up ` +
      `${[...new Set(named)].join(' and ')}, and still has one of each`);
  }
}

// ---- 85. the plan puts an income within reach of the opening --------------
//
// Scrap and parts are what every dig, every repair and every restoration is
// priced in, and the silo opens with 298 scrap and 60 parts and no way to make
// either. `pick` chose the fittings with `(n * 7 + salt * 13) % list.length`
// and the production list has exactly seven entries, so `n * 7 % 7` was zero on
// every floor in the silo and the pick did not depend on the floor at all —
// the same modulus collapse `splitFor` was already fixed for. Worse, the
// Uppers' cycle carried no Machine Level whatever.
//
// Measured before both fixes: the first Recycling Plant on the whole plan stood
// on floor 23 and the first Workshop on floor 31, and an obedient silo spent
// its opening treasury digging toward an income it never reached and suffocated
// on day 78 with 4,285 water in tanks it could not pump.
{
  const first = {};
  for (let n = BAL.silo.startExcavatedFloors + 1; n <= 40; n++) {
    for (const r of manifestFor(n)) if (first[r.type] == null) first[r.type] = n;
  }
  const reach = BAL.silo.startExcavatedFloors + 8;
  const late = ['recycling', 'workshop'].filter((t) => !(first[t] <= reach));
  if (late.length) {
    fail(`${late.map((t) => `${getRoom(t)?.name || t} at floor ${first[t] ?? 'nowhere above 40'}`).join(' and ')} ` +
      `— a twenty-person silo cannot dig that far on 298 scrap, and scrap is what digging costs`);
  } else {
    ok(`salvage is on floor ${first.recycling} and parts on floor ${first.workshop}, both inside ` +
      `${reach - BAL.silo.startExcavatedFloors} seals of the opening`);
  }

  // And the level they are on has to be signed as what it is. `NEAR` writes
  // floor 7's contents down, so the designation is the half that can silently
  // disagree with them — and a Machine Level is also the only place a machine
  // gets the section's extra bay.
  const seven = sectionFor(first.recycling);
  const off = manifestFor(first.recycling)
    .filter((r) => !['storage_depot', 'residences'].includes(r.type))
    .filter((r) => !suitsSection(first.recycling, getRoom(r.type)));
  if (off.length) {
    fail(`floor ${first.recycling} carries ${off.map((r) => r.type).join(', ')} and is signed a ` +
      `${seven?.name} — the level the whole economy is on does not match what the builders put in it`);
  } else {
    ok(`and floor ${first.recycling} is signed a ${seven?.name}, which is what is standing on it`);
  }

  // And the pick has to actually depend on the floor. `(n * 7) % 7` is zero for
  // every floor in the silo, so wherever the fitted list is exactly seven long
  // the first room on the level was a constant.
  //
  // PER TIER, and that is the whole assertion. `allowed` filters the list by
  // tier gate, so it is only seven long once every gate is open — in the Mids
  // it is four or five and `% 4` does vary with n. Aggregated over the silo the
  // bug is invisible: the old modulus still produced five distinct lead rooms
  // and twelve distinct whole-level arrangements, and the first two versions of
  // this check sailed through it. Split by tier it is unmissable — the Deeps,
  // the Foundations and the Shaft, thirty-six Machine Levels between them, all
  // led with a Workshop and nothing else.
  const perTier = [];
  for (const tier of BAL.silo.tiers) {
    const leads = new Set();
    let count = 0;
    for (let n = Math.max(tier.from, BAL.silo.startExcavatedFloors + 1); n <= tier.to; n++) {
      if (sectionFor(n)?.key !== 'production' || NEAR_FLOORS.has(n)) continue;
      const fitted = manifestFor(n).find((r) => getRoom(r.type)?.category === 'production');
      if (fitted) { count++; leads.add(fitted.type); }
    }
    if (count >= 5) perTier.push({ tier: tier.key, count, leads });
  }
  const flat = perTier.filter((t) => t.leads.size < 2);
  if (perTier.length < 3) {
    fail(`only ${perTier.length} tiers carry enough Machine Levels to say anything`);
  } else if (flat.length) {
    fail(`${flat.map((t) => `${t.count} Machine Levels in the ${t.tier} all lead with ` +
      `${[...t.leads][0]}`).join('; ')} — the fitting pick does not depend on the floor number`);
  } else {
    ok(`Machine Levels vary within every tier: ${perTier.map((t) => `${t.tier} ${t.leads.size} of ${t.count}`).join(', ')}`);
  }
}

/**
 * Switch on the generation a newly-opened level came with.
 *
 * Since the opening carries a salvage press it also carries the press's draw,
 * so a silo that has just broken four seals is at its plant's limit and every
 * order about restoring anything is correctly filtered out. A player's first
 * move on a level with a Generator Hall on it is to light the hall; these
 * fixtures have to do the same or they measure a brownout instead of the thing
 * they were written for.
 */
function lightThePlant(store) {
  const s = store.state;
  for (const room of Object.values(s.silo.rooms)) {
    if (room.type !== 'generator_hall' || !room.found) continue;
    if (!canRepair(s, room.id).ok) continue;
    store.dispatchAll(repair(s, room.id));
    store.dispatchAll(autoAssign(s));
    return true;
  }
  return false;
}

/** Working or standing watch — the same line economy.js and sprites.js draw. */
function onDutyStatus(c) {
  return c.status === 'working' || c.status === 'training';
}

function readSource(rel) {
  return readFileSync(new URL(rel, import.meta.url), 'utf8');
}

/** A module with its comments taken out, so only what runs is searchable. */
function codeIn(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^[ \t]*\/\/.*$/gm, ' ');
}

/**
 * The prose of a module: string literals, minus comments, imports and the
 * single-token strings that are machinery rather than copy.
 *
 * The whitespace rule is the important one. Without it `id: 'conquest'`
 * satisfies "conquest is named to the player" — which it did, and the order
 * carrying that id does not appear until day 273, so the first two hundred
 * days of every campaign passed a test asserting they were told. Ids, panel
 * keys and room types are one token; a sentence a player reads is not.
 */
function copyIn(src) {
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^[ \t]*\/\/.*$/gm, ' ')
    .replace(/^[ \t]*import[\s\S]*?from[ \t]*['"][^'"]*['"];?[ \t]*$/gm, ' ');
  const lits = code.match(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) || [];
  return lits
    // `${...}` is code wearing a string's clothes. `BAL.conquest.satelliteYieldPerDay`
    // sits inside a sentence and answered for the word "conquest" all by itself.
    .map((s) => s.slice(1, -1).replace(/\$\{[^}]*\}/g, ' '))
    .filter((s) => /\s/.test(s.trim()))
    .join(' ');
}

console.log('');
if (failures.length) {
  console.error(`✗ wiring: ${failures.length} failure(s)`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('  PASS — the features are connected to the game');
