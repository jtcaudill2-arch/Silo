/**
 * jobs.js — assignment, shift accounting, skill matching.
 *
 * The auto-assign here optimises purely by skill, on purpose. It ignores
 * morale, relationships and who hates whom, so a player who hand-tunes always
 * beats it by a few percent (spec §7). That gap is the reward for caring.
 */

import { BAL, TIME } from '../config/balance.js';
import { getRoom, SKILLS } from '../data/rooms.js';
import { staffSlots, inService, powerPicture } from './economy.js';
import { workFactor, topSkill } from './population.js';

/** The skill a citizen's current post trains. */
export function jobSkillFor(state, citizen) {
  if (!citizen.job) return null;
  const room = state.silo.rooms[citizen.job.roomId];
  if (!room) return null;
  const def = getRoom(room.type);
  return def?.staff?.skill || null;
}

/** Every open staff slot in the silo, worst-crewed first. */
export function openSlots(state) {
  const out = [];
  for (const id of Object.keys(state.silo.rooms)) {
    const room = state.silo.rooms[id];
    const def = getRoom(room.type);
    if (!def?.staff || !inService(room)) continue;
    const slots = staffSlots(def, room);
    const live = room.staff.filter((cid) => state.citizens[cid]?.status !== 'dead');
    const free = slots - live.length;
    if (free > 0) out.push({ roomId: id, room, def, free, skill: def.staff.skill });
  }
  return out;
}

export function employableCitizens(state) {
  return state.citizenIds
    .map((id) => state.citizens[id])
    .filter(
      (c) =>
        c &&
        c.status !== 'dead' &&
        c.status !== 'expedition' &&
        c.status !== 'imprisoned' &&
        c.status !== 'school' &&
        c.age >= BAL.citizens.workingAgeMin
    );
}

/**
 * Where a room type sits in the crewing order. Types nobody thought to list
 * fall in behind the ones that were, rather than at some invented number.
 */
function staffingRank(type) {
  const i = BAL.jobs.staffingPriority.indexOf(type);
  return i < 0 ? BAL.jobs.staffingPriority.length : i;
}

/**
 * The crewing order, corrected for what the silo actually needs this morning.
 *
 * `staffingPriority` is a fixed list and it has to be — it is the silo's
 * standing policy about what matters. But one entry on it stops being true the
 * moment it is satisfied, and it is the entry that sits third.
 *
 * A generator hall does not run flat out. `powerPicture` lights halls only far
 * enough to cover the draw plus what the battery will take, so once generation
 * is comfortably past demand the next mechanic posted to a hall produces
 * *nothing at all* — the hall he is standing in is throttled. Meanwhile the
 * Recycling Plant two ranks below him is the silo's only source of scrap, and
 * scrap is what every dig, every repair and every restoration is priced in.
 *
 * Measured on the opening at three actions a day. The silo restored a
 * three-bay Generator Hall on day 10 while it still had hands free, crewed it
 * five deep, and by day 60 held fourteen working adults as seven in generation,
 * three in water, three in crop and one in air — with 54 power generated
 * against 49 drawn, the Recycling Plant on floor 7 standing at 0 of 6, and
 * scrap income of exactly zero. From day 21 the standing order was a repair it
 * could not pay for, and it read the same line for 97 of the next 129 days.
 *
 * Nothing could break it. `autoAssign` only places people who have no job, so
 * a bad early assignment is permanent, and `promoteOne` — the one transfer that
 * can move somebody already posted — is a promotion: it walks the crew of
 * lower-ranked rooms looking for somebody to move UP. Generation outranks
 * salvage on the fixed list, so the seven people keeping a throttled plant
 * warm were, by the silo's own policy, exactly where they belonged.
 *
 * Correcting the rank rather than the list fixes both halves at once: the
 * posts sort correctly for new hires, and the transfer becomes legal, because
 * a hall with surplus really is ranked below the plant that has none.
 */
function crewingRank(state, type) {
  const base = staffingRank(type);
  const def = getRoom(type);
  const store = def?.produces?.water ? 'water' : def?.produces?.food ? 'food' : null;
  if (store) {
    const f = state.flows?.[store];
    const plenty = f && f.in > f.out
      && (state.resources[store] || 0) >= f.out * BAL.time.CYCLES_PER_DAY * BAL.jobs.surplusDays;
    return plenty ? base + BAL.jobs.surplusRankPenalty : base;
  }
  if (def?.produces?.scrap) {
    return (state.resources.scrap || 0) >= (state.caps?.scrap ?? Infinity) * BAL.jobs.surplusScrap
      ? base + BAL.jobs.surplusRankPenalty : base;
  }
  if (!def?.produces?.power) return base;
  const gen = state.power?.generation || 0;
  const demand = state.power?.demand || 0;
  if (gen <= 0 || gen < demand * (1 + BAL.jobs.powerSlack)) return base;
  return base + BAL.jobs.surplusRankPenalty;
}

/**
 * Greedy skill-first assignment. Fills the most important *empty* posts with
 * the best-matched idle citizens. Returns actions; assigns nobody who is
 * already better placed than the candidate we'd move them for.
 *
 * Two things decide the order, and for a long time neither of them was right.
 *
 * The list was `state.silo.powerPriority` — the order rooms shut off in during
 * a brownout. Shed-order and crew-order are not the same question and the
 * conflation had a cost every time either list was touched: the Laboratory's
 * place in the power list had to be argued as a staffing decision, and the
 * answer that suited crewing was a bad answer for shedding. It reads
 * `jobs.staffingPriority` now, which answers only the second question.
 *
 * And the fill was depth-first: every post of a room before the first post of
 * the next one. A room produces the fraction of its posts that are crewed and
 * a room at zero crew produces *nothing*, so the fourth mechanic in the water
 * plant is worth a quarter of a plant and the first scientist in the
 * Laboratory is worth the entire research output of the silo. This silo runs
 * at zero spare labour from about day 30 onward, so depth-first never reached
 * the second half of the list at all. `staffingDepthPenalty` slides a room
 * down the order for each post it has already filled, so the fill spreads.
 *
 * An empty room the lights cannot carry is left empty: crewed, it draws four
 * times as much, and something else goes dark for it. The ones that `mustRun`
 * are crewed all the same. `opts.leave` holds the ones already ruled out.
 */
export function autoAssign(state, opts = {}) {
  const actions = [];
  const leave = opts.leave || new Set();
  const slots = openSlots(state).filter((s) => !leave.has(s.roomId));
  if (!slots.length) return actions;

  const pool = employableCitizens(state).filter((c) => (opts.reassignAll ? true : !c.job));

  // One entry per empty post, scored by where its room sits in the crewing
  // order plus how deep into that room the post is.
  const posts = [];
  for (const slot of slots) {
    const rank = crewingRank(state, slot.room.type);
    const crewed = staffSlots(slot.def, slot.room) - slot.free;
    for (let i = 0; i < slot.free; i++) {
      posts.push({ slot, score: rank + (crewed + i) * BAL.jobs.staffingDepthPenalty });
    }
  }
  // Ties break on the room id — two identical rooms crew oldest-first — so
  // the order never depends on how the rooms happen to be keyed.
  posts.sort((a, b) => a.score - b.score || compareRoomIds(a.slot.roomId, b.slot.roomId));

  const taken = new Set();
  const suits = (c, slot) => workFactor(c, slot.skill) * (c.skills[slot.skill] || 0) * (calledOut(c, slot.room.type) ? BAL.jobs.calledOut : 1);
  const put = [];
  for (const post of posts) {
    let best = null;
    let bestScore = -1;
    for (const c of pool) {
      if (taken.has(c.id)) continue;
      const score = suits(c, post.slot);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best) break;
    taken.add(best.id);
    put.push({ who: best, slot: post.slot });
    post.filled = true;
  }
  // Post by post, the best mechanic goes to the farm if the farm is asked
  // first. Where two of them do more the other way round, they change places.
  for (let again = put.length > 1, n = 0; again && n < 6; n++) {
    again = false;
    for (let i = 0; i < put.length; i++) {
      for (let j = i + 1; j < put.length; j++) {
        const [a, b] = [put[i], put[j]];
        if (a.slot.skill === b.slot.skill) continue;
        if (suits(a.who, b.slot) + suits(b.who, a.slot) <= suits(a.who, a.slot) + suits(b.who, b.slot) + 1) continue;
        [a.who, b.who] = [b.who, a.who];
        again = true;
      }
    }
  }
  for (const { who, slot } of put) actions.push({ type: 'CITIZEN_ASSIGN', citizenId: who.id, roomId: slot.roomId });

  // Nobody spare, and a room the silo ranks higher is still standing short.
  //
  // Until this existed the priority list only ever governed *new* hires: the
  // pool is people with no job, so once somebody is posted they stay posted
  // whatever the silo later builds. That makes build order, not priority, the
  // thing that decides crewing for ever — and it is not a corner case.
  // Measured over 300 days: the Clinic goes up on day 36 and takes the
  // medics; the Chem Lab goes up on day 54 and needs the same skill; and the
  // Chem Lab — the only room in the silo that makes meds, including the meds
  // the Clinic itself burns and the ones an expedition has to carry — ran on 24
  // of the 247 days it existed. Reordering the list did nothing, because the
  // list was never the thing that was wrong.
  // Walk every post that went unfilled, not just the first one.
  //
  // Taking only `posts.find(...)` looked equivalent and was not: the top of
  // that list is always life support, and a Water Reclaimer short of mechanics
  // can rarely be relieved by anything ranked below it. So the search gave up
  // on the highest post every time and the transfer never reached the rooms it
  // was written for — a dark Foundry with two spare engineers standing in a
  // Deep Mine two ranks down was left dark. Still one move per call; this only
  // changes which post gets it.
  const lending = lendingPool(state);
  for (const post of posts) {
    if (post.filled) continue;
    const move = promoteOne(state, post, actions, lending);
    if (move.length) { actions.push(...move); break; }
  }

  const lit = actions.map((a) => state.silo.rooms[a.roomId])
    .filter((r) => !liveCrew(state, r).length && !mustRun(state, r.type, lending.urgent));
  if (lit.length) {
    const plant = powerPicture(withMoves(state, actions));
    if (plant.capacity > 0 && plant.capacity < plant.demand) {
      return autoAssign(state, { ...opts, leave: new Set([...leave, lit[lit.length - 1].id]) });
    }
  }
  return actions;
}

/** What a silo dies without, and the salvage that pays for all of it. */
export const LIFE = new Set(['water_reclaimer', 'hydroponics', 'generator_hall', 'recycling', 'air_filtration']);

/** Never emptied to fill another: the last person stays. */
const VITAL = new Set([...LIFE, 'laboratory']);

/** Whoever is in a squad goes outside with it, so the rooms in LIFE ask others first. */
const calledOut = (c, type) => c.squadId != null && LIFE.has(type);

/** Worth something else going dark: the silo is running short of it, or has no other at work. */
export function mustRun(state, type, urgent) {
  return LIFE.has(type) && (type === 'generator_hall' || urgent.has(type)
    || !Object.values(state.silo.rooms).some((r) => r.type === type && liveCrew(state, r).length));
}

/** The silo with these CITIZEN_ASSIGN moves made. The rest of it is shared, not copied. */
export function withMoves(state, moves) {
  const rooms = { ...state.silo.rooms };
  const citizens = { ...state.citizens };
  const staff = (id, change) => { if (rooms[id]) rooms[id] = { ...rooms[id], staff: change(rooms[id].staff) }; };
  for (const { citizenId, roomId } of moves) {
    const c = citizens[citizenId];
    if (c.job) staff(c.job.roomId, (crew) => crew.filter((id) => id !== citizenId));
    if (roomId != null) staff(roomId, (crew) => [...crew, citizenId]);
    citizens[citizenId] = { ...c, job: roomId == null ? null : { roomId }, status: roomId == null ? 'idle' : 'working' };
  }
  return { ...state, citizens, silo: { ...state.silo, rooms } };
}

/** Everything auto-assign would do if it were pressed until it had nothing left. */
export function assignAll(state) {
  const moves = [];
  for (let round = 0; round < BAL.jobs.assignRounds; round++) {
    const next = autoAssign(moves.length ? withMoves(state, moves) : state);
    if (!next.length) break;
    moves.push(...next);
  }
  return moves;
}

/** Can the lights spare these people from their posts? */
export function lightsSpare(state, people) {
  const leaving = people.filter((c) => c.job).map((c) => ({ citizenId: c.id, roomId: null }));
  if (!leaving.length) return true;
  const now = powerPicture(state);
  const then = powerPicture(withMoves(state, leaving));
  return then.capacity - then.demand >= Math.min(0, now.capacity - now.demand);
}

/**
 * The moves that keep the lights on while these people are outside: whoever is
 * on the power crew changes places with somebody from a room that matters less.
 * None when even that would not do it.
 */
export function relief(state, going) {
  const typeOf = (c) => state.silo.rooms[c.job?.roomId]?.type;
  const others = employableCitizens(state).filter((c) => c.squadId == null && !going.includes(c) && !LIFE.has(typeOf(c)));
  const moves = [];
  for (const c of going.filter((x) => typeOf(x) === 'generator_hall')) {
    const { skill } = getRoom('generator_hall').staff;
    const good = (o) => workFactor(o, skill) * (o.skills[skill] || 0);
    const best = others.sort((a, b) => good(b) - good(a) || a.id - b.id).shift();
    if (!best) break;
    moves.push({ type: 'CITIZEN_ASSIGN', citizenId: best.id, roomId: c.job.roomId });
    moves.push({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: best.job?.roomId ?? null });
  }
  const after = withMoves(state, moves);
  return moves.length && lightsSpare(after, going.map((c) => after.citizens[c.id])) ? moves : [];
}

/** The rooms the silo is short of right now: a brownout, bad air, or a store nearly gone. */
function shortTypes(state, plant) {
  const out = new Set();
  if (state.air?.capacity > 0 && state.air.load > state.air.capacity) out.add('air_filtration');
  if (plant.demand > plant.capacity) out.add('generator_hall');
  for (const [key, type] of [
    ['water', 'water_reclaimer'], ['food', 'hydroponics'], ['fuel', 'recycling'], ['filters', 'chem_lab'],
  ]) {
    const f = state.flows?.[key];
    const net = f ? f.in - f.out : 0;
    if (net < 0 && (state.resources[key] || 0) < -net * BAL.time.CYCLES_PER_DAY * BAL.jobs.shortDays) out.add(type);
  }
  return out;
}

/**
 * Move one person to a room with nobody in it, from wherever they are missed
 * least: the last pair of hands in a full greenhouse counts for less than the
 * first in a Laboratory. Always a clear step down the crewing list, so nobody is
 * shuffled back and forth. A room in `urgent` is filled up, not just lit. The
 * last person stays in a VITAL room.
 */
function promoteOne(state, post, pending, pool) {
  const moving = new Set(pending.map((a) => a.citizenId));
  const target = state.silo.rooms[post.slot.roomId];
  if (!target) return [];
  if (liveCrew(state, target, moving).length > 0 && !pool.urgent.has(target.type)) return [];
  const who = lender(state, target.type, { moving, pool, not: target.id });
  return who ? [{ type: 'CITIZEN_ASSIGN', citizenId: who.id, roomId: post.slot.roomId }] : [];
}

const liveCrew = (state, room, moving) => room.staff.filter((cid) => {
  const c = state.citizens[cid];
  return c && c.status !== 'dead' && !moving?.has(cid);
});

/**
 * Who has hands to lend, worked out once for a whole round of moves. A hall that
 * would brown the silo out one person short lends nobody: it only pulls them
 * back next shift. Water and food lend only out of a surplus.
 */
export function lendingPool(state) {
  const plant = powerPicture(state); // live: the stored figure is a shift old
  const urgent = shortTypes(state, plant);
  const rooms = Object.values(state.silo.rooms).filter((r) => getRoom(r.type)?.staff && inService(r));
  const hall = (r) => getRoom(r.type).produces?.power;
  const hands = rooms.filter(hall).reduce((n, r) => n + liveCrew(state, r).length, 0);
  const powerSpare = plant.capacity * (1 - 1 / Math.max(1, hands)) >= plant.demand * (1 + BAL.jobs.powerSlack);
  const lends = (r) => {
    if (urgent.has(r.type)) return false;
    if (hall(r)) return powerSpare;
    const makes = getRoom(r.type).produces;
    return !(makes?.water || makes?.food) || crewingRank(state, r.type) > staffingRank(r.type);
  };
  return { urgent, rooms: rooms.filter(lends) };
}

/** Who would leave their post for an empty room of this kind, or null. */
export function lender(state, type, { moving, not, pool = lendingPool(state) } = {}) {
  const skill = getRoom(type)?.staff?.skill;
  const pull = pool.urgent.has(type);
  let best = null;
  let bestScore = crewingRank(state, type) + (pull ? 0 : BAL.jobs.moveGap);
  for (const room of pool.rooms) {
    if (room.id === not) continue;
    const crew = liveCrew(state, room, moving);
    if (!crew.length || (crew.length === 1 && VITAL.has(room.type))) continue;
    const rank = crewingRank(state, room.type);
    // Filling a short room up only ever draws on work that matters less.
    const score = pull ? rank : rank + (crew.length - 1) * BAL.jobs.staffingDepthPenalty;
    if (score <= bestScore) continue;
    let worst = null;
    let worstScore = Infinity;
    for (const cid of crew) {
      const c = state.citizens[cid];
      // Their post is held for them, but nobody can call them to another one.
      if (c.status === 'expedition' || c.status === 'imprisoned') continue;
      const s = workFactor(c, skill) * (c.skills[skill] || 0) + (calledOut(c, type) ? 100 : 0);
      if (s < worstScore) { worstScore = s; worst = c; }
    }
    if (worst) { bestScore = score; best = worst; }
  }
  return best;
}

/**
 * Would pressing auto-assign change anything?
 *
 * Asked by the standing order that tells a player to press it, which used to
 * fire only when somebody was unassigned — exactly backwards for the failure
 * above, since a silo whose crew has drifted has nobody spare by definition.
 * The one order naming the one button that fixes it went quiet at the moment it
 * decided the campaign.
 *
 * It runs the real thing rather than a copy of its reasoning, so the order and
 * the button can never disagree about whether there is anything to do.
 */
export function reassignmentAvailable(state) {
  return autoAssign(state).length > 0;
}

function compareRoomIds(a, b) {
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Enrol eligible children; graduate them when they age out. */
export function manageSchool(state) {
  const actions = [];
  const C = BAL.citizens;
  const hasSchool = Object.values(state.silo.rooms).some(
    (r) => getRoom(r.type)?.provides.school && r.powered
  );
  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (!c || c.status === 'dead') continue;
    if (c.status === 'school' && (c.age >= C.schoolMaxAge || !hasSchool)) {
      actions.push({ type: 'CITIZEN_STATUS', id, status: 'idle' });
      // A graduation is worth a line, and only when it *is* one.
      //
      // This branch also fires when the Schoolhouse stops — a brownout, a
      // collapse, somebody stripping it out — and a child pulled out of class
      // by a power cut has not finished anything. Age is what tells the two
      // apart.
      //
      // `kind: 'good'` on purpose: catchup.js buckets that under "Finished
      // while you were out", so a player coming back after a weekend reads who
      // came out of school alongside the research that landed. Twelve years of
      // a 2.2x multiplier is the best return in the game and it was the one
      // thing the silo never mentioned.
      if (c.age >= C.schoolMaxAge) {
        const top = topSkill(c);
        actions.push({
          type: 'LOG',
          entry: {
            kind: 'good',
            text:
              `${c.firstName} ${c.lastName} finished school at ${Math.floor(c.age)}. ` +
              `Best subject ${top.skill} at ${Math.round(top.value)}.`,
            data: { citizenId: id, skill: top.skill, value: Math.round(top.value), graduated: true },
          },
        });
      }
    } else if (
      hasSchool &&
      c.status === 'idle' &&
      c.age >= C.schoolMinAge &&
      c.age < C.schoolMaxAge
    ) {
      actions.push({ type: 'CITIZEN_STATUS', id, status: 'school' });
    }
  }
  return actions;
}

/**
 * Per-cycle shift bookkeeping. A citizen working consecutive shifts without
 * rest racks up `shiftsWorked`; the population sim turns that into morale and
 * health damage once it passes the threshold.
 */
export function simulateCycle(state) {
  const patches = [];
  const J = BAL.jobs;
  let hands = 0;
  const rotating = state.research.completed.includes('shift_scheduling');
  const shift = state.clock.shift;

  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (!c || c.status === 'dead') continue;

    if (c.status === 'working') {
      hands++;
      // With shift scheduling researched, a third of the crew is off at any
      // time and nobody accumulates fatigue.
      const offShift = rotating && (id + shift) % 3 === 0;
      if (offShift) {
        patches.push({ id, restShifts: c.restShifts + 1, shiftsWorked: 0 });
      } else {
        patches.push({ id, shiftsWorked: c.shiftsWorked + 1, restShifts: 0 });
      }
    } else if (c.shiftsWorked > 0) {
      const rest = c.restShifts + 1;
      patches.push({
        id,
        restShifts: rest,
        shiftsWorked: rest >= BAL.jobs.restShiftsRequired ? 0 : c.shiftsWorked,
      });
    }
  }

  const actions = patches.length ? [{ type: 'CITIZENS_PATCH', patches, emit: false }] : [];
  const deltas = {};
  if (hands) deltas.chits = hands * J.chitsPerWorkerPerCycle;
  if (hands && (state.resources.scrap || 0) < J.handSalvageBelow) deltas.scrap = J.handSalvagePerCycle;
  if (hands) actions.push({ type: 'RESOURCE_DELTA', deltas, emit: false });
  return actions;
}

/** Idle adults generate dissent — full employment is a real pressure. */
export function idleDissent(state) {
  let idle = 0;
  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (!c || c.status === 'dead') continue;
    if (c.status === 'idle' && c.age >= BAL.citizens.workingAgeMin) idle++;
  }
  return idle * BAL.jobs.idleDissentPerCitizenPerDay;
}

/** Employment summary for the UI. */
export function employmentSummary(state) {
  let working = 0;
  let idle = 0;
  let school = 0;
  let away = 0;
  let children = 0;
  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (!c || c.status === 'dead') continue;
    if (c.age < BAL.citizens.workingAgeMin) children++;
    if (c.status === 'working') working++;
    else if (c.status === 'school') school++;
    else if (c.status === 'expedition') away++;
    else if (c.age >= BAL.citizens.workingAgeMin) idle++;
  }
  let openCount = 0;
  for (const s of openSlots(state)) openCount += s.free;
  return { working, idle, school, away, children, open: openCount };
}

/**
 * When the silo's next pair of hands arrives, and how many follow.
 *
 * THE HARDEST CONSTRAINT IN THE GAME IS INVISIBLE. Measured over 500 days on
 * the project's own autopilot, the adult count goes 42 at day 50, 40 at 150,
 * 38 at 250 — falling — while staffed posts go 45 to 81 over the same stretch.
 * It recovers to 55 at day 300 and climbs from there, because that is when the
 * first children born in play come of age: at `daysPerYear` days to the year
 * and a working age of sixteen, a birth on day one is not a worker until day
 * 192. For the whole of a first campaign the workforce is pinned at roughly
 * what the silo started with while every build order adds posts to it.
 *
 * That is deliberate — config/balance.js argues it out under `birth` — and it
 * is the root of the half-crewed rooms, the dark labs and the crew holds. What
 * was missing is that nobody ever told the player. The People panel counted
 * residents, posted, idle and open posts, all of them the state right now, and
 * none of them said that the number that matters cannot move for months.
 *
 * So: how many adults against how many posts, and the queue of children with
 * the day each of them turns sixteen. A wall you can count down to is a
 * different thing from a stall.
 */
export function labourForecast(state) {
  const W = BAL.citizens.workingAgeMin;
  let adults = 0;
  const coming = [];
  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (!c || c.status === 'dead') continue;
    if (c.age >= W) { adults++; continue; }
    // Rounded up: a child four fifths of the way through their sixteenth year
    // is a worker next shift, not this one, and a countdown that says "0 days"
    // for most of a day is a countdown nobody trusts twice.
    coming.push({ id, day: state.clock.day + Math.max(1, Math.ceil((W - c.age) * TIME.daysPerYear)) });
  }
  coming.sort((a, b) => a.day - b.day);

  let posts = 0;
  for (const room of Object.values(state.silo.rooms)) {
    const def = getRoom(room.type);
    if (def?.staff && inService(room)) posts += staffSlots(def, room);
  }

  const next = coming[0] || null;
  // A year is the horizon a mayor can plan against, and it is also the span
  // that separates "wait" from "this is not coming".
  const within = state.clock.day + TIME.daysPerYear;
  return {
    adults,
    posts,
    children: coming.length,
    nextDay: next ? next.day : null,
    nextInDays: next ? next.day - state.clock.day : null,
    comingWithinYear: coming.filter((c) => c.day <= within).length,
  };
}

/** Best-fit suggestion shown on the room panel. */
export function bestCandidateFor(state, roomId) {
  const room = state.silo.rooms[roomId];
  const def = getRoom(room?.type);
  if (!def?.staff) return null;
  let best = null;
  let bestScore = -1;
  for (const c of employableCitizens(state)) {
    if (c.job?.roomId === roomId) continue;
    const score = workFactor(c, def.staff.skill) * (c.skills[def.staff.skill] || 0);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

export { SKILLS, topSkill };
export default { autoAssign, jobSkillFor, simulateCycle, employmentSummary, openSlots };
