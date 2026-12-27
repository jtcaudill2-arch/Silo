/**
 * autopilot.mjs — a competent-but-not-clever player, for regression testing.
 *
 * This is not an AI opponent and it is not shipped in the game. It exists so
 * the harness can drive the *real* five-room opening the way a player would —
 * building, excavating, researching, re-staffing — and assert that the silo
 * survives. A pure passive run can only ever prove the opening is lethal; it
 * can't prove it's solvable, which is the more important claim.
 *
 * It plays by simple priority rules and never looks more than one build
 * ahead, so if the autopilot survives, a thinking player comfortably will.
 */

import { BAL } from '../src/config/balance.js';
import { getRoom } from '../src/data/rooms.js';
import { autoAssign } from '../src/sim/jobs.js';
import {
  canExcavate, startExcavation, canUpgrade, upgrade, canRepair, repair,
  canShore, shoreFloor, strainedFloors, demolish, restore, refit, siteAt,
} from '../src/sim/build.js';
import { fittingWidth, refitOptions } from '../src/sim/forecast.js';
import { canStart, isComplete } from '../src/sim/research.js';
import { RESEARCH_LIST } from '../src/data/research.js';
import { readEnvironment } from '../src/sim/population.js';
import { computeCaps, staffSlots, inService } from '../src/sim/economy.js';
import { employableCitizens } from '../src/sim/jobs.js';
import {
  formSquad, squadMembers, equipBest, equipGroup, craft, canCraft, craftableItems, unassignedGear,
  getItem, readySquads,
} from '../src/sim/military.js';
import { canLaunch, launch, launchConquest, airlockCapacity } from '../src/sim/expedition.js';
import { canLaunchRun } from '../src/sim/conquest.js';
import { occupiedFloors, parties, sendParty } from '../src/sim/occupied.js';
import { PLAYER_SILO_ID } from '../src/data/silos.js';
import { directiveVerb, TRADE } from '../src/sim/directives.js';
import { call } from '../src/sim/arrivals.js';
import { send as sendSortie, targets } from '../src/sim/sorties.js';
import * as decisions from '../src/sim/decisions.js';
import { perform } from '../src/sim/diplomacy.js';
import { canTake, has as doctrineHas } from '../src/sim/doctrine.js';
import { NODE_LIST as DOCTRINE_NODES } from '../src/data/doctrine.js';

/**
 * Research order: unblock the economy, then climb the suit line, then finish.
 *
 * The suit line is load-bearing and it is easy to under-rate. The near ruins
 * drop no artifacts at all, so a silo that never fields tier-2 suits never
 * recovers a single artifact, and every artifact-gated node — eleven of the
 * forty-eight, including all three endings — sits permanently out of reach while
 * the lab keeps busy on yield upgrades. This list used to stop at the
 * economy nodes and reached env_suit_2 only by accident, four hundred days
 * late, which is exactly what that failure looks like from the inside: no
 * error, no warning, just a tree that quietly stops having anything in it.
 */
const RESEARCH_ORDER = [
  // Keep the lights on and the people fed.
  'antibiotics',
  'hydroponic_yield_1',
  'deep_excavation_1',
  'radio_range_1',
  'env_suit_1',
  'power_efficiency',
  'alloy_refining',
  // Get to the mid waste. Nothing is recoverable below tier 2.
  'decon_protocols',
  // With the suits, not two dozen nodes after them. Firearms I is 190 points
  // and it is the only thing standing between the silo and a Munitions line;
  // at twenty-first in this list it landed past day 300, so the silo built the
  // whole surface chain — suits, door, armoury, squad — and then could not
  // supply an expedition with the two rounds a person a day one costs.
  // Measured: munitions was unbuildable on 298 of the first 300 days, and on
  // 298 of those the reason was this node.
  'firearms_1',
  'env_suit_2',
  'atmospheric_analysis',
  // Consolidate while the squad starts bringing things home.
  'food_preservation',
  'blight_resistance',
  'shoring',
  'deep_excavation_2',
  'battery_banks',
  'shift_scheduling',
  // Deeper, on both axes.
  'terrain_mapping',
  'env_suit_3',
  'deep_excavation_3',
  'ballistic_armor_1',
  'rad_treatment_1',
  'surgery',
  'firearms_2',
  'treaty_law',
  'hydroponic_yield_2',
  'protein_vats',
  // The endgame chain. Every ending needs the Origin Record, and the Record
  // needs both of the long branches finished.
  'firearms_3',
  'env_suit_4',
  'propaganda',
  'radio_range_2',
  'encryption',
  'radio_range_3',
  'pre_collapse_archives',
  'origin_record',
  // And, last, the door into somebody else's silo.
  //
  // Last on purpose. A competent player does not beeline this: it is 1,580
  // points that buy no food, no power and no depth, and the endgame chain
  // above it is what every ending needs. Putting it here means the autopilot
  // reaches it only on a campaign that has already done everything else —
  // which is the honest reading of when conquest is worth the squads.
  'explosives',
  'breaching_charges',
];

/**
 * One decision pass. Returns actions; issues at most one construction order
 * per call so costs are re-checked against real stock each time.
 */
export function autopilot(state) {
  const actions = [];
  const env = readEnvironment(state);
  const caps = computeCaps(state);
  const flow = (k) => {
    const f = state.flows?.[k];
    return f ? f.in - f.out : 0;
  };

  // ---- 0. doctrine: spend commendations as soon as they will buy anything
  //
  // Without this the reference player earns the whole currency and never
  // spends a point of it, so every campaign measurement runs with the talent
  // tree switched off — which is how a feature ends up shipping unexercised.
  // The rule is deliberately dumb: cheapest affordable node, ties broken by
  // table order. A thinking player picks a doctrine and commits to it; this
  // one just refuses to leave the tree unopened, which is the weaker claim
  // and therefore the safer thing to assert a campaign against.
  if (state.doctrine) {
    const buyable = DOCTRINE_NODES
      .filter((n) => canTake(state, n.id))
      .sort((a, b) => a.cost - b.cost)[0];
    if (buyable) {
      actions.push({ type: 'DOCTRINE_TAKE', id: buyable.id });
    } else if (
      state.doctrine.points >= BAL.combat.commendCost &&
      // Only once the tree is genuinely exhausted — no node left that is
      // neither taken nor closed by its pair. Spending on the first thing
      // affordable starved it: at 8 a commendation against a 12-point node,
      // the reference player never accumulated enough for a second rank and
      // finished campaigns with one node adopted instead of six.
      !DOCTRINE_NODES.some((n) => !doctrineHas(state, n.id) && !(n.excludes && doctrineHas(state, n.excludes)))
    ) {
      // Nothing left in the tree: commend the weakest soldier who can still
      // learn. Without this the reference player hoards its surplus and the
      // sink goes untested in every campaign, which is the same mistake as
      // never spending on the tree at all.
      const worst = state.citizenIds
        .map((id) => state.citizens[id])
        .filter((x) => x && x.squadId != null && x.status !== 'dead' &&
          (x.skills.combat || 0) < BAL.citizens.skillMax)
        .sort((a, b) => (a.skills.combat || 0) - (b.skills.combat || 0))[0];
      if (worst) actions.push({ type: 'DOCTRINE_COMMEND', id: worst.id });
    }
  }

  // ---- 0a. a level somebody else is living on: take it when we should win
  for (const n of occupiedFloors(state)) {
    if ((parties(state, n)[0]?.ratio || 0) >= 2.5) actions.push(...sendParty(state, n));
  }

  // ---- 1. research: always be researching something -------------------
  if (!state.research.active) {
    for (const id of RESEARCH_ORDER) {
      if (isComplete(state, id)) continue;
      if (canStart(state, id).ok) {
        actions.push({ type: 'RESEARCH_SET_ACTIVE', active: { id, progress: 0, cycles: 0 } });
        break;
      }
    }
    // Fall back to anything at all, so the labs are never idle.
    if (!actions.length) {
      const any = RESEARCH_LIST.find((n) => canStart(state, n.id).ok);
      if (any) actions.push({ type: 'RESEARCH_SET_ACTIVE', active: { id: any.id, progress: 0, cycles: 0 } });
    }
  }

  // ---- 2. repair first. A sabotaged generator will kill the silo long
  //         before the Maintenance Bay catches up with it, and a damaged
  //         life-support room beats any new construction. -----------------
  //
  //         A ROOM IN SERVICE, and that qualifier is the whole of this pass
  //         now. Since Silo 12 became inherited rather than built, a level
  //         opens with five furnished rooms on it at ten to thirty condition —
  //         and to a rule that sorts by condition alone every one of them is a
  //         generator hall about to die. `repair` on a seized room is not a
  //         repair, it is a COMMISSIONING: it puts the room into service and
  //         its draw onto the plant.
  //
  //         Measured, without this: the reference player opened four levels in
  //         its first three weeks and switched on everything it found. Demand
  //         went from 34 against 30 generated on day 1 to 91 against 30 by day
  //         21, the silo browned out with no scrap left to repair its way out,
  //         and everybody was dead on day 47. That is why this file's campaigns
  //         were ending on day 44 and 60 while an obedient player reached 200 —
  //         and why `pacing`, `campaign` and `harness`, which all measure
  //         through this function, were measuring the instrument.
  const CRITICAL = new Set(['generator_hall', 'reactor', 'water_reclaimer', 'air_filtration', 'hydroponics']);
  const damaged = Object.values(state.silo.rooms)
    .filter((r) => inService(r))
    .filter((r) => r.condition < (CRITICAL.has(r.type) ? 58 : 42))
    .sort((a, b) => {
      const critA = CRITICAL.has(a.type) ? 0 : 1;
      const critB = CRITICAL.has(b.type) ? 0 : 1;
      return critA - critB || a.condition - b.condition;
    })[0];
  if (damaged) {
    const fix = canRepair(state, damaged.id);
    if (fix.ok) actions.push(...repair(state, damaged.id));
  }

  // ---- 2b. hold the deep. A floor that runs out of shoring breaches every
  //          room on it and kills part of the shift, which is a worse morning
  //          than any single repair — but it announces itself fifty days out,
  //          so a competent player deals with it well before it is urgent and
  //          never at the expense of something that is. ---------------------
  const failing = strainedFloors(state)[0];
  if (failing) {
    const prop = canShore(state, failing.n);
    if (prop.ok) actions.push(...shoreFloor(state, failing.n));
  }

  // ---- 3. the build queue, in the order a player would panic ----------
  // A room the silo can actually use. A dark Workshop on floor 31 answers
  // "does the silo have one" with yes and the bootstrap rule then never fires
  // again — the same fault `has`/`count` in sim/directives.js carries a comment
  // about, and for the same reason.
  const count = (type) => Object.values(state.silo.rooms)
    .filter((r) => r.type === type && inService(r)).length;

  const runway = (key) => {
    const net = flow(key);
    if (net >= 0) return Infinity;
    return state.resources[key] / (-net * BAL.time.CYCLES_PER_DAY);
  };

  const foodDays = runway('food');
  const waterDays = runway('water');
  const fuelDays = runway('fuel');
  const gen = state.power?.generation || 0;
  const demand = state.power?.demand || 0;
  const airHeadroom = state.air.capacity - state.air.load;

  const scrapIncome = flow('scrap');
  const partsIncome = flow('parts');
  const powerHeadroom = gen > 0 ? (gen - demand) / gen : 1;

  // The bootstrap. The opening silo has no scrap income and no parts income,
  // and every single building costs both. Recycling and the Workshop are
  // therefore not optional and not a matter of taste — without them the
  // starting stock buys four or five rooms and the silo is then permanently
  // unable to build anything ever again.
  const wants = [];
  if (scrapIncome <= 0 && count('recycling') === 0) wants.push('recycling');
  if (partsIncome <= 0 && count('workshop') === 0) wants.push('workshop');
  // A Reactor with no coolant is a dark room the silo paid 1,500 research
  // points for: its output is scaled by its worst-supplied input, and nothing
  // else in the game makes coolant. A competent player who has just built one
  // notices this in a day; this is that day.
  if (count('reactor') > 0 && (count('heat_exchange') === 0 || flow('coolant') < 0)) {
    wants.push('heat_exchange');
  }
  if (count('heat_exchange') > 0 && count('deep_mine') === 0) wants.push('deep_mine');
  // The Laboratory is the third mandatory building and for the same kind of
  // reason: nothing else in the silo produces research points, and every
  // tier, every suit, every treaty and the chem lab that keeps the clinic
  // stocked all sit behind one. Deferring it until the silo feels
  // comfortable defers the entire game — measured at a hundred days, which
  // is most of the way to the §16 mid-game before the first node lands.
  if (count('laboratory') === 0) wants.push('laboratory');

  // Anything on this list is about to kill somebody. Sorted by how soon.
  const urgent = [];
  if (waterDays < 8) urgent.push({ type: 'water_reclaimer', when: waterDays });
  if (foodDays < 14) urgent.push({ type: 'hydroponics', when: foodDays });
  if (fuelDays < 12) urgent.push({ type: 'recycling', when: fuelDays });
  if (gen > 0 && demand > gen * 0.85) urgent.push({ type: 'generator_hall', when: 4 });
  if (airHeadroom < 0) urgent.push({ type: 'air_filtration', when: 5 });
  if (env.housingFree < 0) urgent.push({ type: 'residences', when: 9 });
  urgent.sort((a, b) => a.when - b.when);
  wants.push(...urgent.map((u) => u.type));

  // Then the trend fixes: act on a margin that is *shrinking*, not on one
  // that has already run out. A reclaimer ordered when the tank hits zero
  // arrives four shifts after the first person dies of thirst.
  // Salvage throughput has to grow with the silo. Scrap is the universal
  // currency — every room, every repair and every floor of excavation is
  // priced in it — so a silo that keeps its recycling at the level that was
  // adequate for a hundred and eighty people simply stops being able to
  // afford anything once it doubles.
  // A store sitting at its cap throws away everything produced into it, so
  // its measured net flow reads flat however many producers are running.
  // Building against that reading is a treadmill with the same shape as the
  // generator one: the parts store pinned at 700 read as "no parts income"
  // for two hundred days and bought fourteen Workshops, which between them
  // took every engineer in the silo and left the Foundry — the only source
  // of alloy, and so of every suit above tier one — standing empty. A full
  // tank is not a shortage; it is a depot problem.
  const full = (k) => Number.isFinite(caps[k]) && state.resources[k] >= caps[k] * 0.95;
  const pop = state.citizenIds.length;
  if (flow('water') < 4 && !full('water')) wants.push('water_reclaimer');
  if (flow('food') < 4 && !full('food')) wants.push('hydroponics');
  if (scrapIncome < 5 + pop / 30 && !full('scrap')) wants.push('recycling');
  if (partsIncome < 1.5 + pop / 160 && !full('parts')) wants.push('workshop');
  // Alloy belongs with the other income rules, not thirty entries down a list
  // the silo never reaches. A Foundry turns three scrap into one alloy, and
  // alloy is what buys env-suits, shoring for every floor below 35, and the
  // Munitions line. Measured over 300 days the silo held 4,699 scrap and five
  // alloy: not short of the material, short of furnaces.
  // Judged on the stock, not the flow. Alloy is spent in lumps the flow figure
  // never sees — shoring a floor, crafting a suit, putting up a Munitions line
  // — so income can read healthy while the store sits at nothing, which is
  // exactly what it did: the first version of this rule never fired once.
  if (count('foundry') > 0 && state.resources.alloy < 40 && state.resources.scrap > 400) {
    wants.push('foundry');
  }
  if (powerHeadroom < 0.25) wants.push('generator_hall');
  if (count('laboratory') === 0 && scrapIncome > 3) wants.push('laboratory');
  // A squad and nowhere to train it. The standing order asks for this at 47
  // whenever a garrison is green and there is no yard, and until it existed
  // nothing in the game had ever caused one to be built — measured, zero
  // Training Yards across every campaign this file has ever run.
  if (state.military.squadIds.length && count('training_yard') === 0) {
    wants.push('training_yard');
  }

  // Everything else waits until nothing is on fire and there's a reserve
  // left over. Spending the last of the scrap on an Archive while the water
  // runs out is exactly the mistake this ordering exists to prevent.
  const RESERVE = 170;
  if (!urgent.length && state.resources.scrap > RESERVE) {
    // Reaching outward is the growth lever (§6), and the chain only pays
    // once every link exists — an airlock without an armoury sends nobody
    // anywhere. It goes first because a growing silo wants another dormitory
    // and another filtration bay every single day, and a build queue that
    // services those first never reaches the end of the chain at all: the
    // door stayed shut for a hundred days that way. Anything genuinely about
    // to kill somebody is on the urgent list above, which outranks all of
    // this. These are research-gated; canBuild refuses until the node lands
    // and the loop moves on.
    if (count('radio_room') < 1) wants.push('radio_room');
    if (count('airlock') < 1) wants.push('airlock');
    if (count('suit_bay') < 1) wants.push('suit_bay');
    // The armoury is the bench. There is no other room that can make a
    // weapon or a vest, so without one a squad can be formed, housed and
    // fed, and never sent anywhere.
    if (count('armory') < 1) wants.push('armory');
    // Straight after the armoury, not thirty entries later. A squad draws two
    // rounds a person a day and only gets back what it did not fire — a trip
    // that fights every day comes home with nothing; the armoury hand-loads
    // 0.35 a shift from a bench that is usually dark. Sitting near the end of
    // this list it never once got built in 300 days, because a growing silo
    // always has another dormitory or filtration bay wanting the money first —
    // so the silo equipped expeditions it could not supply, and 211 of the
    // first 300 days had a squad ready and no rounds to send it out with.
    if (count('armory') > 0 && count('munitions') < 1) wants.push('munitions');
    // Suits, weapons and armour above tier one are all made of alloy, and
    // the foundry is the only thing that makes any.
    if (count('foundry') < 1) wants.push('foundry');
    if (airHeadroom < 30) wants.push('air_filtration');
    if (env.housingFree < 12) wants.push('residences');
    // Meds and filters both come out of the chem lab, and nothing else in the
    // silo makes either — the surface does, but only from the mid band up for
    // meds, and the near band's filters are a trickle. Without a chem lab the
    // clinic runs dry, no expedition can be supplied, and no squad that comes
    // home can be decontaminated.
    //
    // Size it against the thing that actually eats filters, which is the air
    // plant, not the headcount: a filtration bay draws media every shift
    // whether anyone is breathing hard or not. A bench makes 0.6 a shift at
    // full crew and a bay burns about 0.05, and neither runs at full crew, so
    // the honest ratio is nearer one bench per three bays than the one-per-
    // two-hundred-people this used to ask for. Under that rule the silo held
    // exactly one chem lab against six bays, ran a filter balance of zero,
    // and kept a fully equipped squad indoors for a hundred and twelve days
    // because it could never bank the eight filters a decon costs.
    if (count('chem_lab') < Math.max(1, Math.ceil(count('air_filtration') / 3))) {
      wants.push('chem_lab');
    }
    if (count('clinic') < 1) wants.push('clinic');
    if (count('maintenance_bay') < 1) wants.push('maintenance_bay');
    if (count('laboratory') < 2) wants.push('laboratory');
    if (count('cafeteria') < 2) wants.push('cafeteria');
    if (count('schoolhouse') < 1) wants.push('schoolhouse');
    if (foodDays > 25 && waterDays > 25 && count('storage_depot') < 2) wants.push('storage_depot');
    if (count('sheriffs_office') < 1) wants.push('sheriffs_office');
    if (count('foundry') < 2) wants.push('foundry');
    // Research is the long pole all game; keep adding benches to it.
    if (count('laboratory') < 4 && state.resources.scrap > RESERVE * 3) wants.push('laboratory');
  }

  // A room produces the fraction of its posts that are *crewed*, and
  // auto-assign only ever posts people who have no job — so a *second*
  // Generator Hall ordered by a silo with nobody spare opens empty, produces
  // nothing, and still draws its idle power. Worse, if the halls it already
  // has are standing part-empty, the new one cannot add output even in
  // principle: it shares the same crew, so it moves people sideways and
  // bills the silo for the privilege.
  //
  // The rule is about *more of the same*, not about new capability. The first
  // Chem Lab, the first Suit Bay, the first Laboratory are worth ordering
  // into a fully-employed silo, because they do something nothing else in the
  // silo does and a player would move somebody into them. Gating those on
  // spare labour was tested and is its own deadlock: this silo runs at zero
  // idle from about day 30 forever, so "wait for a spare pair of hands"
  // means the Suit Bay is never built and the surface never opens.
  //
  // Left ungated this is a treadmill with no exit. Generation runs level with
  // demand, the answer on the readout looks like another Generator Hall, the
  // new hall is uncrewed and adds no power, and the reading that ordered it
  // is still true the next morning. Measured at twenty-seven halls by day 260
  // sharing twenty-three mechanics — about four halls' worth of output
  // between them, every scrap of income spent on them, and one laboratory
  // built in three hundred days. It kills the silo twice over: auto-assign
  // crews rooms in power-priority order, so seventy generator posts are
  // filled before the first laboratory bench and research stops dead at
  // eight nodes; and on day 553 the plant's fuel draw finally outran the
  // recycling, the lights went out and everyone died of thirst.
  //
  // The rule a player learns from the first empty room: post somebody, or
  // don't build it.
  const spareCrew = employableCitizens(state).filter((c) => !c.job).length;
  const emptyPosts = (type) => {
    let gap = 0;
    for (const r of Object.values(state.silo.rooms)) {
      if (r.type !== type || !inService(r)) continue;
      const def = getRoom(type);
      const live = r.staff.filter((id) => id != null && state.citizens[id]?.status !== 'dead');
      gap += staffSlots(def, r) - live.length;
    }
    return gap;
  };
  // RESTORE IT, DO NOT BUILD IT. Everything above this line is a priority
  // queue and all of it still holds; only the verb changed. There is no
  // construction any more — every bay in the silo arrives furnished, so
  // `findSpot` returned nothing on any floor and this loop had been quietly
  // issuing zero orders per campaign. The answer to "the silo wants a
  // Recycling Plant" is the nearest dead one on a level that is already open,
  // cheapest first, and if there is none the answer is depth.
  //
  // Guarded on the plant, which building never had to be: a restoration puts
  // a permanent draw on a generator that is already running, and if the plant
  // cannot take it the silo does not get the room, it gets a brownout.
  // Generation is exempt — a hall is how the headroom gets bigger.
  const plantCanCarry = (room) => {
    const def = getRoom(room.type);
    if ((def?.produces?.power || 0) > 0) return true;
    return (def?.consumes?.power || 0) * room.width <= gen - demand;
  };
  // Whether the silo is reaching for a room no open level has. That is the one
  // thing that justifies digging past the dark-room gate below: a Laboratory
  // it has never owned is worth another seal in a way a fourth Storage Depot
  // is not.
  let reachingFor = null;
  let restored = false;
  for (const type of wants) {
    if (getRoom(type)?.staff && count(type) > 0 && (spareCrew <= 0 || emptyPosts(type) > 0)) continue;
    const dead = Object.values(state.silo.rooms)
      .filter((r) => r.type === type && r.found && r.buildingUntilCycle === 0 && plantCanCarry(r))
      .map((r) => ({ room: r, check: canRepair(state, r.id) }))
      // Outright, not in instalments: a silo drip-feeding scrap into a found
      // room holds its whole budget hostage to it for days.
      .filter((c) => c.check.ok && !c.check.partial)
      .sort((a, b) => (a.check.cost.scrap || 0) - (b.check.cost.scrap || 0))[0];
    if (!dead) {
      // Nothing standing on an open level is one of these, and the silo has
      // never had one. Remember the first such want; the dig rule reads it.
      if (!reachingFor && count(type) === 0) reachingFor = type;
      continue;
    }
    actions.push(...repair(state, dead.room.id));
    restored = true;
    break; // one order per pass
  }

  // Nothing on the list, but people standing about, salvage in the bank and
  // dark rooms on the level: light whichever is cheapest. Without this the
  // silo stopped at level 17 with seventy people idle.
  const flush = !urgent.length && state.resources.scrap > RESERVE * 3;
  if (!restored && flush) {
    const any = Object.values(state.silo.rooms)
      .filter((r) => r.found && r.buildingUntilCycle === 0 && plantCanCarry(r) && (spareCrew > 0 || !getRoom(r.type)?.staff))
      .map((room) => ({ room, check: canRepair(state, room.id) }))
      .filter((c) => c.check.ok && !c.check.partial)
      .sort((a, b) => (a.check.cost.scrap || 0) - (b.check.cost.scrap || 0))[0];
    if (any) actions.push(...repair(state, any.room.id));
  }

  // ---- 3. excavate when bays are running out --------------------------
  // Not on free bays. There are none: since the silo became inherited every
  // level opens with all six of its bays furnished, so `freeBays` is zero from
  // the first morning and the old rule — dig when bays are getting tight —
  // fired unconditionally, every pass, for ever. Measured: 45 excavations to
  // floor 48 inside a hundred days, on a silo of thirty people that had
  // restored eleven rooms.
  //
  // The real question is whether the silo has used what it has already opened,
  // which is the same question `hideoutWarnAt` answers for the standing order:
  // past about two levels' worth of rooms standing dark, opening a third is
  // not the move. Scrap spare on top of that, because a dig it cannot pay for
  // is not a plan.
  const seized = Object.values(state.silo.rooms).filter((r) => !inService(r)).length;
  if (!state.silo.excavating && state.resources.scrap > 400 &&
      (seized < BAL.directives.hideoutWarnAt || reachingFor || state.resources.scrap > RESERVE * 15)) {
    const dig = canExcavate(state);
    if (dig.ok) actions.push(...startExcavation(state));
  }

  // ---- 4. spend a surplus on upgrades ---------------------------------
  //
  //         A RANK IS THE MOVE WHEN THERE IS NOBODY TO POST, which is the
  //         deadlock this file walked into the moment construction went away.
  //         Every rule above wants another room; `plantCanCarry` refuses to
  //         switch one on without headroom; and the one thing that would make
  //         headroom — a second hall — is skipped by the crew guard because
  //         there is nobody spare to stand in it. Measured: the silo dug to
  //         floor 20 in three weeks, then sat at 30 generated against 34 drawn
  //         for a hundred and forty days, banking 3,059 scrap it had no way to
  //         spend, and completed no research at all because the Laboratory it
  //         had found needed twelve power that never came free.
  //
  //         A rank opens no posts at all: it makes the crew already standing
  //         there produce more, which is the move a short-handed silo has.
  //
  //         The old gate was `scrap > 80% of cap && chits > 200`. Chits are
  //         trade currency and have nothing to do with whether a rank is worth
  //         buying; the silo above never once satisfied it.
  const rankable = (r) => {
    const def = getRoom(r.type);
    if (!inService(r) || r.level >= BAL.silo.upgrade.maxLevel || r.upgradingUntilCycle !== 0) return false;
    // A rank on an empty bay buys nothing: output scales with the crew in it.
    if (def?.staff && !(r.staff?.length > 0)) return false;
    return canUpgrade(state, r.id).ok;
  };
  const shortOfPower = gen > 0 && demand > gen * 0.9;
  const hall = shortOfPower
    ? Object.values(state.silo.rooms)
      .filter((r) => (getRoom(r.type)?.produces?.power || 0) > 0 && rankable(r))
      .sort((a, b) => a.level - b.level || b.width - a.width)[0]
    : null;
  if (hall) {
    actions.push(...upgrade(state, hall.id));
  } else if (state.resources.scrap > RESERVE * 2) {
    const target = Object.values(state.silo.rooms)
      .filter(rankable)
      .sort((a, b) => a.level - b.level || b.width - a.width)[0];
    if (target) actions.push(...upgrade(state, target.id));
  }

  // ---- 5. the surface -------------------------------------------------
  // Recruitment is the main growth lever (spec §6), so a player who never
  // opens the airlock never reaches the pacing targets. The autopilot runs
  // expeditions once it can, which is also the only way the harness covers
  // the military and expedition paths at all.
  actions.push(...runSurface(state));
  // Whoever is at the door, and whatever else is waiting for an answer.
  actions.push(...answerAll(state));

  // ---- 6. keep everyone posted ----------------------------------------
  // Normally that means filling open posts from whoever is idle. But a silo
  // with nobody idle and an empty post in the water plant is not fully
  // staffed, it is *mis*-staffed, and plain auto-assign cannot see the
  // difference: it only ever moves people who have no job, so the empty post
  // stays empty for as long as the roster is full. The reclaimers then run at
  // the fraction they are crewed for while somebody stands in a training
  // yard, and the build queue cannot fix it either — another reclaimer built
  // into a silo with no spare hands opens just as empty as the last one.
  //
  // Measured on seed 84934674: a squad on continuous expeditions holds four
  // to eight of a forty-five-person workforce off the roster permanently, the
  // water plant ran a post short from day 60, the tanks fell 800 → 0 over
  // fifty days and the silo died of thirst on day 128 with the answer being
  // "move one person". So move one person — which is what a player does when
  // the water goes red.
  //
  // Two things had to be narrowed to make that safe, and both were measured
  // the hard way:
  //
  //  - One move a pass, not a wholesale re-shuffle. Re-running the full
  //    assignment over every open post pulls the best hand out of one
  //    reclaimer to fill the next one, leaves a hole behind it, and does it
  //    again three times a day. Tried: it killed four silos out of five,
  //    which is worse than the problem.
  //  - Only when a tank is actually falling. An empty post is not by itself
  //    an emergency — this silo runs two or three posts short of a full
  //    roster permanently — and a rule that fires on that alone bleeds the
  //    benches one person at a time for ever. Tried: it saved every silo and
  //    cut research from fourteen nodes to five, which is trading the game
  //    for the silo.
  const CRITICAL_POSTS = ['water_reclaimer', 'air_filtration', 'hydroponics', 'generator_hall', 'recycling'];
  const emergency =
    waterDays < 12 || foodDays < 12 || fuelDays < 12 || (gen > 0 && demand > gen * 0.95);
  actions.push(...autoAssign(state));
  if (spareCrew <= 0 && emergency) {
    const short = CRITICAL_POSTS.filter((t) => emptyPosts(t) > 0)[0];
    if (short) {
      const rank = (r) => {
        const i = state.silo.powerPriority.indexOf(r.id);
        return i < 0 ? 999 : i;
      };
      const shortRoom = Object.values(state.silo.rooms)
        .filter((r) => r.type === short)
        .sort((a, b) => rank(a) - rank(b))[0];
      // Anything but the benches. The Laboratory and the Chem Lab are two
      // posts each and they are the only source of, respectively, every
      // research point and every filter and dose of medicine in the silo —
      // rob them to patch a water leak and the silo never reaches the node
      // that stops the leaks. There is always something further down the
      // list to take the shift from: an armoury, a training yard, a radio
      // room, a maintenance bay.
      const SPARE_LAST = new Set(['laboratory', 'chem_lab']);
      const donor = Object.values(state.silo.rooms)
        .filter((r) => rank(r) > rank(shortRoom) && !SPARE_LAST.has(r.type) && r.staff.some((id) => id != null))
        .sort((a, b) => rank(b) - rank(a))[0];
      // Only into a post that exists, and only into one `autoAssign` has not
      // already spoken for.
      //
      // The UI will not offer the assign button for a full room
      // (`r.staff.length < slots` in ui/roomView.js) and this did not check at
      // all — but the capacity check alone is not enough, because both halves
      // of this batch are built against the same pre-dispatch state.
      // `autoAssign` above fills the water plant's last post and this fills it
      // again, so a four-post plant ended up holding five mechanics from day
      // 26 on. Nothing a player can do reaches that state, so every
      // measurement taken through it was of a silo nobody can build.
      const shortDef = shortRoom ? getRoom(shortRoom.type) : null;
      const claimed = actions.filter(
        (a) => a.type === 'CITIZEN_ASSIGN' && a.roomId === shortRoom?.id
      ).length;
      const room = shortRoom && shortDef
        ? staffSlots(shortDef, shortRoom) - shortRoom.staff.filter((id) => id != null).length - claimed
        : 0;
      if (donor && shortRoom && room > 0) {
        // And not somebody `autoAssign` is already moving. Two assigns for one
        // person in one batch is not two transfers: the second overwrites the
        // first, so the dark room the transfer was for is still dark and the
        // silo has spent its one move a pass on nothing.
        const spokenFor = new Set(actions.map((a) => a.citizenId));
        const who = donor.staff.filter(
          (id) => id != null && !spokenFor.has(id) && state.citizens[id]?.status === 'working'
        )[0];
        if (who) actions.push({ type: 'CITIZEN_ASSIGN', citizenId: who, roomId: shortRoom.id });
      }
    }
  }

  return actions;
}

/** Kit out a squad and keep it working the near and mid bands. */
function runSurface(state) {
  const actions = [];
  // Restored, not merely found: a dark Airlock on an open level opens nothing.
  const has = (type) => Object.values(state.silo.rooms).some((r) => r.type === type && inService(r));
  if (!has('suit_bay') || !has('airlock')) return actions; // the build queue handles these
  const hasChemLab = has('chem_lab');

  // Decontaminate anyone waiting. Skipping is only ever right when no filter
  // is coming — with a chem lab running it is worth waiting a few shifts,
  // because the dose from a skip does not land on the squad, it lands thinly
  // on all four hundred people, and it never leaves. Skipping habitually is
  // fatal on a horizon of about two hundred days: silo-wide radiation climbs
  // past fifty, health follows it down, the work factor goes with health,
  // and the generator hall quietly stops making enough power to run the
  // water reclaimers.
  if (state.pendingDecon) {
    const cost = BAL.expedition.decon.filtersPerMember * state.pendingDecon.members.length;
    if (state.resources.filters >= cost) {
      actions.push({ type: 'DECON', members: state.pendingDecon.members });
    } else if (!hasChemLab) {
      actions.push({
        type: 'DECON',
        skip: true,
        radiation: state.pendingDecon.radiation,
        members: state.pendingDecon.members,
      });
    }
    return actions;
  }

  // ---- taking a silo, once the door is researched ------------------------
  //
  // Deliberately behind `breaching_charges`, which sits last in
  // RESEARCH_ORDER — so this engages only on a campaign that has already
  // finished the economy, the suit line and the ending chain. Every suite
  // that drives this file for two hundred days or fewer never reaches it, and
  // their numbers are unchanged.
  //
  // It uses a *second* squad. The first one keeps walking to the surface: an
  // autopilot that stopped salvaging to go conquering would be trading a
  // known return for a speculative one, which is not what "competent but not
  // clever" does.
  if (isComplete(state, 'breaching_charges')) {
    const acts = conquer(state);
    if (acts.length) return acts;
  }

  // One squad, kept at strength.
  if (!state.military.squadIds.length) {
    actions.push(...formSquad(state));
    return actions;
  }
  const squadId = state.military.squadIds[0];
  const squad = state.military.squads[squadId];
  if (squad.deployed) return actions;

  const cap = airlockCapacity(state);
  const target = Math.min(BAL.military.squadMax, Math.max(BAL.military.squadMin, cap));
  const members = squadMembers(state, squadId);

  // Green squads train before they do anything else.
  //
  // This file is meant to be a competent player, and a competent player now
  // has a standing order telling them to — `directives.js` raises `train` at
  // 54 whenever a garrison is below `trainedEnough` and a Training Yard is
  // standing empty. Without this the autopilot never pressed the assignment
  // button, which is exactly how the game came to have one soldier in a silo
  // of 223, and how twenty-one measured raids produced no defensible fight.
  //
  // It switches back to garrison the moment the squad is trained, so training
  // is a phase rather than a state: four people on the range are four people
  // not earning, and a bot that stayed there for ever would be measuring a
  // different game from the one a player plays.
  if (members.length >= BAL.military.squadMin) {
    const mean = members.reduce((a, c) => a + (c.skills?.combat || 0), 0) / members.length;
    const yard = Object.values(state.silo.rooms).some(
      (r) => getRoom(r.type)?.provides?.training && r.powered && r.buildingUntilCycle === 0
    );
    const green = mean < BAL.military.trainedEnough;
    if (yard && green && squad.assignment !== 'training') {
      return [{ type: 'SQUAD_PATCH', id: squadId, patch: { assignment: 'training' } }];
    }
    if (!green && squad.assignment === 'training') {
      actions.push({ type: 'SQUAD_PATCH', id: squadId, patch: { assignment: 'garrison' } });
    }
    // Still on the range: nothing goes outside until it is finished.
    if (yard && green) return actions;
  }

  const suitWaiting = unassignedGear(state, 'suit').length > 0 ||
    craftableItems(state).some((i) => i.kind === 'suit' && canCraft(state, i.id).ok);
  // A squad with enough suits to go does not wait for one that is not coming.
  const bare = members.filter((c) => !c.gear?.suit);
  if (bare.length && !suitWaiting && members.length - bare.length >= BAL.military.squadMin) {
    return [...actions, ...bare.map((c) => ({ type: 'SQUAD_MEMBER', squadId, citizenId: c.id, remove: true }))];
  }
  // Past the smallest squad that can go out, nobody joins until there is a suit
  // for them: one person without one keeps everybody else indoors.
  if (members.length < target && (members.length < BAL.military.squadMin || suitWaiting)) {
    const candidate = employableCitizens(state)
      .filter((c) => c.squadId == null && c.age >= 18 && c.age < 50 && c.health > 60)
      .sort((a, b) => (b.skills.combat || 0) - (a.skills.combat || 0))[0];
    if (candidate) {
      actions.push({ type: 'SQUAD_MEMBER', squadId, citizenId: candidate.id });
      actions.push(...equipBest(state, candidate.id));
    }
    return actions;
  }

  // Kit: craft whatever the squad is short of *or out of date on*, best tier
  // available. Upgrading matters as much as filling an empty slot — band
  // access is decided by the worst suit going out, so one member still in a
  // tier-1 suit keeps the whole squad in the near ruins, where nothing worth
  // researching is ever found.
  for (const kind of ['suit', 'weapon', 'armor']) {
    const buildable = craftableItems(state)
      .filter((i) => i.kind === kind)
      .sort((a, b) => b.tier - a.tier)[0];
    const bestTier = buildable?.tier ?? 0;
    const behind = members.filter((c) => {
      const worn = c.gear?.[kind] ? state.military.gear[c.gear[kind]] : null;
      return !worn || (getItem(worn.item)?.tier ?? 0) < bestTier;
    }).length;
    if (!behind) continue;

    // Something better already on the rack? Issue it before making more.
    const spare = unassignedGear(state, kind).filter(
      (g) => (getItem(g.item)?.tier ?? 0) >= bestTier
    ).length;
    if (spare > 0) {
      actions.push(...equipGroup(state, members.map((c) => c.id)));
      return actions;
    }
    if (buildable && canCraft(state, buildable.id).ok) {
      actions.push(...craft(state, buildable.id));
      return actions;
    }
    // Can't improve this slot right now. If everyone at least has something,
    // that's no reason to keep them indoors — fall through and launch.
    if (members.some((c) => !c.gear?.[kind])) return actions;
  }

  // Don't send a squad you cannot clean when it gets back — *if* cleaning
  // them is on the table at all. The Chem Lab is the only room that makes
  // filters — the near band loots a few, which is not something to plan
  // around — and the
  // documented order of the chain (Env-Suit I, Airlock, Suit Bay, Armory,
  // Foundry, Chem Lab) puts it last on purpose, so the first runs out of
  // the door are meant to be made on the starting stock and, once that is
  // gone, on a skipped decon. Requiring filters unconditionally inverted
  // that: the silo starts with a hundred days of filter for its air plant
  // and no way to make more, so from about day 100 the door was shut by a
  // rule the game itself does not have — `canLaunch` never asks for filters
  // — and no expedition left in seven hundred days. With a Chem Lab running
  // the wait is right and the check stands; without one, skipping is the
  // intended cost and the decon handler above already pays it.
  const deconCost = BAL.expedition.decon.filtersPerMember * members.length;
  if (hasChemLab && state.resources.filters < deconCost) return actions;

  // Stand by while a door is open.
  //
  // A breach needs `conquest.breachSquadsRequired` squads at home, and this
  // squad walks to the Scar for ten days at a time. Nothing here knew that, so
  // the two halves of the surface programme worked against each other: the
  // conquest party would map a silo, undermine it, come home to force the door
  // and find itself the only squad in the building — then leave again, and be
  // out when this one got back. Measured on seed 0xbeef, two squads perfectly
  // out of phase is the single largest blocker in the whole ladder: 320 days
  // refused with "Needs 2 squads standing by; 1 are", against 90 refused for
  // want of pierce and 7 ladders abandoned at the third rung.
  //
  // Deliberately judged on `pierceWhenHome` rather than on `breachPierce`,
  // which is the same mistake in miniature: `breachPierce` averages the squads
  // that are *ready*, so with the conquest party outside it reads this squad
  // alone, scores it short, and sends the last squad in the silo out of the
  // door. The question is whether the force clears the gate once everybody is
  // back, and that is a question about all of them.
  //
  // And only while the wait can end: either the party already carries enough,
  // or something that would fix it is on the rack or on the bench. A squad kept
  // indoors for a breach that cannot happen is a squad that has stopped
  // salvaging for nothing.
  {
    const doorOpen = doorStandsOpen(state);
    const gate = BAL.conquest.breachPierce;
    const fixable =
      craftableItems(state).some((i) => i.kind === 'weapon' && (i.stats?.pierce || 0) >= gate) ||
      unassignedGear(state, 'weapon').some((g) => pierceOfGear(g) >= gate);
    if (
      doorOpen &&
      readySquads(state).length <= BAL.conquest.breachSquadsRequired &&
      (pierceWhenHome(state) >= gate || fixable)
    ) {
      return actions;
    }
  }

  // Send them out — the furthest band the suits allow. Reward tier rises
  // with distance and the near ruins yield no artifacts at all, so a squad
  // that keeps walking to the same safe rubble is a squad the research tree
  // never hears from.
  for (const band of ['scar', 'approach', 'deep', 'mid', 'near']) {
    const check = canLaunch(state, squadId, band);
    if (check.ok) {
      actions.push(...launch(state, squadId, band));
      break;
    }
  }
  return actions;
}

/**
 * Is there a silo standing at the breach stage that anybody could still force?
 *
 * Filtered the same way the target list is, and that matters: `collapseSilo` in
 * sim/world.js sets `status: 'collapsed'` and `contact: 'none'` and never
 * touches `conquest.stage`, so a silo that falls over on its own while it was
 * being undermined leaves the marker set for the rest of the campaign. Read
 * unfiltered, that is a door that is open for ever — the stand-by rule below
 * would hold the salvage squad indoors permanently and the surface programme
 * would simply stop.
 */
function doorStandsOpen(state) {
  return Object.values(state.world?.silos || {}).some(
    (x) => x.conquest?.stage === 'breach' && x.status !== 'collapsed' && x.contact !== 'satellite'
  );
}

/** Pierce of a rack entry, 0 for nothing and for anything that is not a weapon. */
function pierceOfGear(g) {
  return getItem(g?.item)?.stats?.pierce || 0;
}

/** What one soldier's weapon would bring to the door. */
function pierceCarried(state, c) {
  return pierceOfGear(state.military.gear[c.gear?.weapon]);
}

/**
 * Mean pierce over every soldier in every squad, deployed or not.
 *
 * `breachPierce` in sim/conquest.js is the gate itself and averages the squads
 * standing by, which is right for deciding a launch and wrong for deciding
 * whether to wait: a squad outside is a squad coming back. This is the number
 * the gate will read once it does.
 */
function pierceWhenHome(state) {
  const all = (state.military?.squadIds || []).flatMap((id) => squadMembers(state, id));
  if (!all.length) return 0;
  return all.reduce((a, c) => a + pierceCarried(state, c), 0) / all.length;
}

/**
 * Raise a second squad and send it at the softest silo it can reach.
 *
 * The softest, not the richest: this is the autopilot, and a player who has
 * just unlocked the charges takes the target they can actually hold before
 * they take the one worth holding. `canLaunchRun` decides which stage the run
 * attempts; this only decides whether to send anybody.
 *
 * Crewed from people with no job, never by stripping a post. A conquest that
 * costs the silo its water plant is not a conquest, and the whole reason this
 * file gates every room order on spare hands is that the same mistake in the
 * other direction killed campaigns.
 */
function conquer(state) {
  const actions = [];

  // ---- something to open the door with -------------------------------------
  //
  // The kitting below ranks on tier and `equipBest` ranks weapons on power,
  // and the door asks for neither: `canLaunchRun` refuses a breach unless the
  // ready squads average `conquest.breachPierce` of pierce. A Slag Autogun is
  // the hardest-hitting weapon in the game and cannot open a tier-4 gate; a
  // Breaching Carbine hits for two thirds as much and can.
  //
  // Nothing here knew that, so a silo pushed to the breach stage stopped being
  // launchable, dropped out of the target list, and this function went and
  // scouted the next-weakest silo instead — the ladder climbed to its third
  // rung over and over and never once to the top. Measured on seed 0xbeef: 63
  // days refused at the door with the party averaging 1.6 to 2.0 pierce, and
  // seven silos each mapped, undermined and abandoned.
  //
  // The player has been told this since the `breach_kit` standing order went
  // in. This is that order, in the one player that cannot read it. It runs
  // before the second-squad checks below on purpose: `breachPierce` is a mean
  // over every ready squad, so the garrison holds the door shut just as firmly
  // as the conquest party does, and it is worth arming while the party is out.
  // Only people who are here — a soldier six days out on the Scar cannot be
  // handed a rifle — but judged against `pierceWhenHome`, so arming the
  // garrison counts towards a gate the conquest party will meet later.
  //
  // And only when there is somebody to arm. With every squad deployed, or
  // before the first one exists, there is no `worst`, the issue branch cannot
  // fire, and the bench branch would compare against a held pierce of zero and
  // forge a weapon every single pass — spending the silo's alloy for ever, and
  // returning before the branches below that would have raised the squad which
  // ends the condition.
  const atHome = readySquads(state).flatMap((sid) => squadMembers(state, sid));
  if (atHome.length && doorStandsOpen(state) && pierceWhenHome(state) < BAL.conquest.breachPierce) {
    const worst = atHome.sort((a, b) => pierceCarried(state, a) - pierceCarried(state, b))[0];
    const held = pierceCarried(state, worst);
    const spare = unassignedGear(state, 'weapon').sort((a, b) => pierceOfGear(b) - pierceOfGear(a))[0];
    if (spare && pierceOfGear(spare) > held) {
      return [{ type: 'GEAR_ASSIGN', gearId: spare.id, citizenId: worst.id, slot: 'weapon' }];
    }
    const bench = craftableItems(state)
      .filter((i) => i.kind === 'weapon' && (i.stats?.pierce || 0) > held)
      .sort((a, b) => (b.stats?.pierce || 0) - (a.stats?.pierce || 0))[0];
    if (bench && canCraft(state, bench.id).ok) return craft(state, bench.id);
  }

  // A second squad, so the surface programme keeps running.
  if (state.military.squadIds.length < 2) {
    if (state.military.squadIds.length >= BAL.military.maxSquads) return actions;
    return formSquad(state);
  }
  const squadId = state.military.squadIds[1];
  const squad = state.military.squads[squadId];
  if (!squad || squad.deployed) return actions;

  const members = squadMembers(state, squadId);
  const want = Math.min(BAL.military.squadMax, Math.max(BAL.military.squadMin, airlockCapacity(state)));
  if (members.length < want) {
    // The same rule the first squad is crewed by — `SQUAD_MEMBER` takes a
    // soldier off whatever post they were on. Requiring `!c.job` instead was
    // the first attempt and it never filled a single slot: in a mature silo
    // every employable citizen has a post, so the second squad sat at 0 of 4
    // for two hundred and fifty days while the charges gathered dust.
    const candidate = employableCitizens(state)
      .filter((c) => c.squadId == null && c.age >= 18 && c.age < 50 && c.health > 60)
      .sort((a, b) => (b.skills.combat || 0) - (a.skills.combat || 0))[0];
    if (!candidate) return actions;
    actions.push({ type: 'SQUAD_MEMBER', squadId, citizenId: candidate.id });
    actions.push(...equipBest(state, candidate.id));
    return actions;
  }

  // Kit it the way the first squad is kitted: issue what is on the rack, and
  // craft what is not. The approach band needs tier-3 suits, and a second
  // squad in hand-me-downs is a squad that never leaves.
  for (const kind of ['suit', 'weapon', 'armor']) {
    const best = craftableItems(state).filter((i) => i.kind === kind).sort((a, b) => b.tier - a.tier)[0];
    const bestTier = best?.tier ?? 0;
    const behind = members.filter((c) => {
      const worn = c.gear?.[kind] ? state.military.gear[c.gear[kind]] : null;
      return !worn || (getItem(worn.item)?.tier ?? 0) < bestTier;
    }).length;
    if (!behind) continue;
    if (unassignedGear(state, kind).filter((g) => (getItem(g.item)?.tier ?? 0) >= bestTier).length) {
      actions.push(...equipGroup(state, members.map((c) => c.id)));
      return actions;
    }
    if (best && canCraft(state, best.id).ok) {
      actions.push(...craft(state, best.id));
      return actions;
    }
    if (members.some((c) => !c.gear?.[kind])) return actions;
  }

  // Finish a ladder before starting another.
  //
  // This sorted on military power alone, which reads as "pick the easiest
  // door" and behaves as "never open one". A silo pushed to the breach stage
  // stops being launchable the moment any breach clause is unmet — two squads
  // standing by, charges researched, enough pierce in the party — so it drops
  // out of this list, the next-weakest silo is still at `scout`, and the
  // autopilot cheerfully starts again from the bottom. Measured on seed
  // 0xbeef: twenty-one runs launched across seven different silos, every one
  // of them scout, undermine, abandon, and not a single silo taken.
  //
  // Depth first, then weakness. A campaign is long enough to take several
  // silos and short enough to take none, and the difference is whether the
  // runs are spent on one ladder or spread across seven.
  const STAGE_DEPTH = { scout: 1, undermine: 2, breach: 3, hold: 4 };
  const target = Object.values(state.world.silos)
    .filter((x) => x.id !== PLAYER_SILO_ID && x.status !== 'collapsed' && x.contact !== 'satellite')
    .filter((x) => canLaunchRun(state, x.id).ok)
    .sort((a, b) =>
      (STAGE_DEPTH[b.conquest?.stage] || 0) - (STAGE_DEPTH[a.conquest?.stage] || 0) ||
      (a.power?.military ?? 99) - (b.power?.military ?? 99))[0];
  if (!target) return actions;
  if (!canLaunch(state, squadId, BAL.conquest.band).ok) return actions;
  return launchConquest(state, squadId, target.id);
}

// ------------------------------------------------------- the obedient hand ---

/**
 * What a player's thumb does with a standing order, as actions. The verb comes
 * from `directiveVerb`, the same table the button on the card uses. An order
 * that only opens a panel is followed the way that panel offers it, in the
 * order its buttons stand. Null when there was nothing to press.
 */
export function followOrder(state, d) {
  const v = directiveVerb(state, d);
  if (!v) return null;
  switch (v.verb) {
    case 'excavate': return some(startExcavation(state));
    case 'restore': return some(restore(state, v.roomId)) || some(repair(state, v.roomId));
    case 'repair': return some(repair(state, v.roomId));
    case 'upgrade': return some(upgrade(state, v.roomId));
    case 'refit': return some(refitFor(state, v));
    case 'demolish': return some(demolish(state, v.roomId));
    case 'call': return some(call(state));
    case 'clear': return some(sendParty(state, v.floor));
    case 'shore': return some(shoreFloor(state, v.floor));
    case 'assign': return some(autoAssign(state));
    case 'research': return [{ type: 'RESEARCH_SET_ACTIVE', active: { id: v.research, progress: 0, cycles: 0 } }];
    default: return d.blocked || d.wait ? null : some(inThePanel(state, d));
  }
}

/** The sheet opens on the kind the order asked for, or on the best one there is. */
function refitFor(state, v) {
  const target = v.roomId != null ? { roomId: v.roomId } : { floor: v.floor, slot: v.slot };
  const width = fittingWidth(state, siteAt(state, target));
  const pick = v.room || refitOptions(state, target, { width }).options.find((o) => o.plan.ok && o.score > 0)?.def.id;
  return pick ? refit(state, target, pick, { width }) : null;
}

const some = (actions) => (actions && actions.length ? actions : null);

function inThePanel(state, d) {
  const M = state.military;
  const home = M.squadIds.filter((id) => !M.squads[id].deployed);
  const members = home.flatMap((id) => squadMembers(state, id));
  const recruit = (squadId, n) => employableCitizens(state)
    .filter((c) => c.squadId == null && c.health >= 60)
    .sort((a, b) => (b.skills.combat || 0) - (a.skills.combat || 0))
    .slice(0, n)
    .map((c) => ({ type: 'SQUAD_MEMBER', squadId, citizenId: c.id }));
  const kit = (kind, best) => {
    const lacking = members.filter((c) => !c.gear?.[kind]).length;
    if (unassignedGear(state, kind).length >= lacking || !canCraft(state, best).ok) {
      return equipGroup(state, members.map((c) => c.id));
    }
    return craft(state, best);
  };
  switch (d.id) {
    case 'raid':
      if (!home.length) return formSquad(state);
      return recruit(home.find((id) => squadMembers(state, id).length < BAL.military.squadMax), 1);
    case 'squad': return formSquad(state);
    case 'squad_fill': {
      const thin = home.find((id) => squadMembers(state, id).length < 4);
      return recruit(thin, 4 - squadMembers(state, thin).length);
    }
    case 'arm': return kit('weapon', 'pipe_gun');
    case 'suits': return kit('suit', 'suit_1');
    case 'issue_loot': return equipGroup(state, members.map((c) => c.id));
    case 'breach_kit': return kit('weapon', 'breaching_carbine');
    case 'train': return [{ type: 'SQUAD_PATCH', id: home[0], patch: { assignment: 'training' } }];
    case 'launch': {
      const band = d.band || 'near';
      const id = home.find((sq) => canLaunch(state, sq, band).ok);
      return id == null ? null : launch(state, id, band);
    }
    case 'sortie': return sendSortie(state, targets(state).find((t) => t.id === d.target));
    case 'kit': {
      const item = getItem(d.item);
      const want = members.filter((c) => (getItem(state.military.gear[c.gear?.[item.kind]]?.item)?.tier ?? 0) < item.tier).length;
      const made = unassignedGear(state, item.kind).filter((g) => getItem(g.item).tier >= item.tier).length;
      return made >= want || (made && !canCraft(state, item.id).ok) ? equipGroup(state, members.map((c) => c.id)) : craft(state, item.id);
    }
    case 'trade': return perform(state, d.siloId, 'trade', TRADE);
    case 'pact': return perform(state, d.siloId, 'nap');
    case 'decon': return [{ type: 'DECON', members: state.pendingDecon.members }];
    case 'doctrine': {
      const node = DOCTRINE_NODES.filter((n) => canTake(state, n.id)).sort((a, b) => a.cost - b.cost)[0];
      return node ? [{ type: 'DOCTRINE_TAKE', id: node.id }] : null;
    }
    case 'talk': {
      const silo = Object.values(state.world.silos).find((x) => x.known && x.status !== 'collapsed' && x.id !== PLAYER_SILO_ID);
      return silo ? perform(state, silo.id, 'hail') : null;
    }
    case 'policy': return [{ type: 'POLICY_TOGGLE', id: 'stipend' }];
    default: return null;
  }
}

/** Answer everything that is waiting. Everybody who asks is let in. */
export function answerAll(state) {
  const actions = [];
  for (const q of decisions.open(state)) {
    const view = decisions.describe(state, q);
    const open = (view?.options || []).filter((o) => !o.blocked);
    const pick = open.find((o) => o.id === 'admit') || open[0];
    if (pick) actions.push(...decisions.answer(state, q.id, pick.id));
  }
  return actions;
}

export default autopilot;
