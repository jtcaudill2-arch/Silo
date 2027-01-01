/**
 * dayplan.js: where somebody would like to be just now, and why.
 *
 * Worked out from who they are, who they love, where they live and work, and
 * the clock. Nothing here remembers anything: crowd.js knows where everybody
 * has got to, and asks this where they are going.
 *
 * A plan is {n, why, who}: a floor, a reason, and sometimes the person it is for.
 * Which of its two storeys they go to, crowd.js settles.
 *   bed home cot       in their own Homes: asleep, up and about, too small to walk
 *   work crew tend     at a job, building, or looking after the Park
 *   errand patrol      out of the room they work in for a while, on business
 *   guard              from the Barracks, on watch at the Gate. `i`: the how manieth of them
 *   bench              an old one in the Park, for most of the day
 *   visit friend       out for the pleasure of it, or at somebody else's home
 *   school clinic      learning, or getting better
 *   gate out           waiting at the Gate, or going through it
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { everybody, canWork, isChild, isOld, partnerOf, parentsOf } from '../sim/people.js';
import { reckon, roomOn, isBusy, bedsIn } from '../sim/reckon.js';
import { households } from '../sim/homes.js';
import { goesOut, MEET } from '../sim/lives.js';
import { squadsHome } from '../sim/fights.js';
import { raidToday } from '../sim/raids.js';
import { inUseOf } from './decks.js';
import { isLit, lampsOn, kept, shiftFraction, digProgress } from './lit.js';

const { growing: G, crowd: C } = BAL.render, { day: D, crew: CREW } = C;
export const [MORNING, MIDDAY, EVENING, NIGHT] = [0, 1, 2, 3];
const GATE = 1;
/** On watch at the Gate: how many of each squad, and in all, on most days and on one when raiders come; and how many of them stay all night. */
const WATCH = { each: [2, 5], most: [6, 10], night: 2 };
/** What a Sheriff's people do all day: so many rounds of the stair in a part of it, that share of them walked, and no further than this many floors from their own. */
const ROUNDS = { a: 3, share: 0.75, floors: 4 };

/** 0..1 from an id and a salt, so everybody's day is their own and none of it is stored. */
export function own(id, salt) {
  let h = Math.imul((id + 1) ^ Math.imul(salt + 1, 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const between = ([a, b], k) => a + (b - a) * k;

/** Is there any light on this floor to stand in? An empty one has work lamps, and so has one being built on. */
export function litFloor(state, n) {
  const floor = state.silo.floors[n - 1], room = roomOn(state, n), dig = state.silo.digging;
  if (dig?.floor === n) return true; // the crew brings its own
  return !!floor?.open && (!room || lampsOn(state, room) || (!room.wrecked && isBusy(state, room)));
}
/** The floor being cut open, and how far from the stair there is room to stand between its doors. Null if nobody is digging. */
export function cutting(state) {
  const dig = state.silo.digging;
  return dig && { floor: dig.floor, wide: digProgress(state) * BAL.render.floorWidth / 2 };
}

/** Their home, if it is standing and has its lamps on. */
const homeOf = (state, p) => { const h = state.silo.rooms[p.home]; return h?.type === 'residences' && lampsOn(state, h) ? h : null; };
/** Their work, if there is any doing there. */
const workOf = (state, p) => { const r = canWork(p) && p.room != null ? state.silo.rooms[p.room] : null; return r && isLit(state, r) ? r : null; };
/** Whoever decides where the two of them, or the family, spend the evening. */
function leaderOf(state, p) {
  if (isChild(p)) { const old = parentsOf(state, p).filter((q) => q.home === p.home && !q.out).sort((a, b) => a.id - b.id)[0]; return old ? leaderOf(state, old) : p; }
  const love = partnerOf(state, p);
  return love && love.id < p.id && love.home === p.home && !love.out && !love.hurt ? love : p;
}

/** Nowhere of their own to be: under the lamps at the Gate, or on the nearest floor with any. */
function shelter(state) {
  if (litFloor(state, GATE)) return { n: GATE, why: 'gate' };
  const open = state.silo.floors.find((f) => f.open && litFloor(state, f.n));
  return open ? { n: open.n, why: 'gate' } : null;
}

/** Somewhere pleasant near home for an hour, a different one tomorrow. With nothing near, some will go a longer way for it. */
function niceFor(state, p, home, salt) {
  const near = reckon(state).reaching(home.floor), k = own(p.id + state.clock.day * 131, salt);
  let open = MEET.map((t) => near[t]).filter(Boolean);
  if (!open.length && own(p.id + state.clock.day * 131, salt + 100) < D.farther.share) open = niceOnes(state).filter((r) => Math.abs(r.floor - home.floor) <= D.farther.floors);
  return open.length ? open[Math.floor(k * open.length)] : null;
}
const niceOnes = kept((state) => Object.values(state.silo.rooms).filter((r) => MEET.includes(r.type) && isLit(state, r)));

/** The Park the old go to from here, when the work is done for good: the nearest, if it is not too many stairs. */
export const benchFor = (state, home) => niceOnes(state).filter((r) => r.type === 'park' && Math.abs(r.floor - home.floor) <= D.benchNear).sort((a, b) => Math.abs(a.floor - home.floor) - Math.abs(b.floor - home.floor) || a.floor - b.floor)[0];

/** The evening: with whoever they have met, out with their partner or family, at a friend's, or at home. */
function eveningOf(state, p, home) {
  const met = p.date, evening = state.clock.cycle - state.clock.shift + EVENING;
  if (met && met.cycle === evening && state.people[met.who] && litFloor(state, met.floor)) return { n: met.floor, why: met.floor === home.floor ? 'home' : 'visit', who: met.who };
  const lead = leaderOf(state, p), to = goesOut(state, lead);
  if (to && to.floor !== home.floor && lampsOn(state, to)) return { n: to.floor, why: 'visit', who: lead.id };
  if (!isChild(p)) for (const [id, kind] of Object.entries(p.bonds)) {
    const q = kind === 'friend' && state.people[id], theirs = q && homeOf(state, q), ours = Math.min(p.id, q?.id) * 997 + Math.max(p.id, q?.id) + state.clock.day * 131;
    // One of the two goes to the other's, and next time perhaps the other way about.
    if (theirs && theirs !== home && Math.abs(theirs.floor - home.floor) <= D.friendsNear && !q.out && !q.hurt && own(ours, 11) < D.friends && (own(ours, 14) < 0.5) === (p.id < q.id)) return { n: theirs.floor, why: 'friend', who: q.id };
  }
  const near = reckon(state).reaching(home.floor), far = !MEET.some((t) => near[t]) && niceFor(state, lead, home, 15);
  if (far) return { n: far.floor, why: 'visit', who: lead.id };
  return { n: home.floor, why: 'home' };
}

/** Where other people spend their evening, somebody is working. */
const forTheEvening = (work) => MEET.includes(work.type);
/** One of them stays at the machines all evening and all night, a different one each time. */
const onWatch = (state, p, work) => D.watch.includes(work.type) && work.staff[(state.clock.day + work.floor) % work.staff.length] === p.id;

/** Whoever has no choice about it: away, hurt, too small, building, or with nowhere to live. Null for everybody else. */
function bound(state, p) {
  if (p.out) return { n: GATE, why: 'out' };
  const job = crewFor(state).get(p.id);
  if (job?.at === 'stair') { // round the top of it until the doors have drawn apart, and then down into it
    const { floor, wide } = cutting(state);
    return wide < CREW.room ? job : { ...job, n: floor, at: 'cut' };
  }
  if (job) return job;
  const home = homeOf(state, p);
  if (p.hurt) {
    const ward = Object.values(state.silo.rooms).filter((r) => r.type === 'clinic' && isLit(state, r)).sort((a, b) => Math.abs(a.floor - (home?.floor || 1)) - Math.abs(b.floor - (home?.floor || 1)))[0];
    return ward ? { n: ward.floor, why: 'clinic' } : home ? { n: home.floor, why: 'bed' } : shelter(state);
  }
  if (home && p.age < G.stands) return { n: home.floor, why: p.age < G.crawls ? 'cot' : state.clock.shift === NIGHT ? 'bed' : 'home' };
  return null;
}

/**
 * By the clock. Everybody gets up, sets off and comes home in their own time,
 * and couples and families in one time between them.
 */
export function planNow(state, p, { shift, k } = { shift: state.clock.shift, k: shiftFraction(state) }) {
  const must = bound(state, p);
  if (must) return must;
  const watch = guards(state).get(p.id);
  if (watch && (watch.i < WATCH.night || shift === MIDDAY || (shift === MORNING ? k > between(D.wake, own(p.id, 1)) * 2 : shift === EVENING && (raidToday(state) || k < between(D.offWork, own(p.id, 1)))))) return watch;
  const plot = shift < EVENING && gardeners(state).get(p.id);
  if (plot && (shift || k > D.breakfast * 2)) return plot;
  const { day } = state.clock, home = homeOf(state, p), work = workOf(state, p), at = (r, why, who) => ({ n: r.floor, why, who });
  const mine = own(p.id, 1), lead = leaderOf(state, p).id, ours = own(lead, 2);
  if (!home) return work && shift < EVENING ? at(work, 'work') : shelter(state);
  if (shift < EVENING && isOld(p) && (shift ? k < between(D.benchTo, mine) : k > between(D.atWork, mine))) { const park = benchFor(state, home); if (park) return at(park, 'bench'); }
  if (shift === MORNING) {
    if (k < between(D.wake, mine)) return at(home, 'bed');
    // Whoever lives far from their work is the first to leave for it.
    if (work) return k < Math.max(D.breakfast, between(D.atWork, own(p.id, 3)) - Math.abs(home.floor - work.floor) * D.aFloor) + (forTheEvening(work) ? D.openLate : 0) ? at(home, 'home') : at(work, 'work');
    if (isChild(p)) return k < between(D.toSchool, ours) ? at(home, 'home') : childsDay(state, p, home);
    const out = k > between(D.atWork, mine) && own(p.id + day, 4) < D.outByDay && niceFor(state, p, home, 5);
    return out ? at(out, 'visit') : at(home, 'home');
  }
  if (work?.type === 'sheriff' && shift < NIGHT && !(shift === MORNING && k < between(D.atWork, own(p.id, 3)))) { const round = roundOf(state, p, work, shift, k); if (round) return round; }
  if (shift === MIDDAY) {
    if (work) {
      const near = own(p.id + day, 6) < D.lunchers && reckon(state).reaching(work.floor), to = near && (near.cafeteria || near.market), from = between(D.lunch, own(p.id, 7));
      if (to && k > from && k < from + D.lunchFor) return at(to, 'visit');
      return (!to && errandOf(state, p, work, k)) || at(work, 'work');
    }
    if (isChild(p)) return k < between(D.schoolOut, ours) ? childsDay(state, p, home) : at(home, 'home');
    const out = own(p.id + day, 8) < D.outByDay && k < 0.6 + 0.4 * mine && niceFor(state, p, home, 9);
    return out ? at(out, 'visit') : at(home, 'home');
  }
  if (shift === EVENING) return work && (k < between(forTheEvening(work) ? D.shutAt : D.offWork, mine) || onWatch(state, p, work)) ? at(work, 'work') : eveningOf(state, p, home);
  // Night. Most go to bed early on, a few are out late, and somebody watches the machines.
  if (work && onWatch(state, p, work)) return at(work, 'work');
  const late = own(lead + day * 7, 10) < D.late;
  return k < (late ? between(D.lateTo, ours) : between(D.toBed, ours)) ? eveningOf(state, p, home) : at(home, 'bed');
}

/** Some have business on another floor: a crate for somebody, or, from the Barracks, a look round. */
function errandOf(state, p, work, k) {
  const { day } = state.clock, from = between(D.errands.from, own(p.id + day, 71)), guard = work.type === 'barracks';
  if (own(p.id + day, 72) > D.errands[guard ? 'patrols' : 'share'] || k < from || k > from + D.errands.lasts || !(guard || C.crates.includes(work.type) || work.type === 'orchard' || work.type === 'armory')) return null;
  const to = runningPlaces(state).filter((r) => r !== work && (guard || r.type !== work.type) && Math.abs(r.floor - work.floor) <= D.errands.floors);
  return to.length ? { n: to[Math.floor(own(p.id + day, 73) * to.length)].floor, why: guard ? 'patrol' : 'errand' } : null;
}
/** A deputy is out on the stair more than in the office: to a floor nearby, a look round, and on to another. */
function roundOf(state, p, work, shift, k) {
  const n = state.clock.day * 97 + shift * 13 + Math.floor(k * ROUNDS.a);
  if (own(p.id + n, 81) > ROUNDS.share) return null;
  const near = state.silo.floors.filter((f) => f.open && f.n !== work.floor && Math.abs(f.n - work.floor) <= ROUNDS.floors && litFloor(state, f.n));
  return near.length ? { n: near[Math.floor(own(p.id + n, 82) * near.length)].n, why: 'patrol' } : null;
}
/** Who has the watch at the Gate today: person id -> their plan. Somebody else tomorrow. */
const guards = kept((state) => {
  const out = new Map(), all = squadsHome(state), today = raidToday(state) ? 1 : 0;
  if (!litFloor(state, GATE)) return out;
  for (let j = 0; j < WATCH.each[today]; j++) for (const s of all) {
    const fit = s.who.filter((id) => { const p = state.people[id]; return p && !p.hurt && !p.out && canWork(p); }), id = fit[(state.clock.day * WATCH.each[0] + j) % fit.length];
    if (id != null && !out.has(id) && out.size < WATCH.most[today]) out.set(id, { n: GATE, why: 'guard', i: out.size });
  }
  return out;
});
const runningPlaces = kept((state) => Object.values(state.silo.rooms).filter((r) => isLit(state, r) && r.type !== 'airlock' && r.type !== 'residences'));

function childsDay(state, p, home) {
  const near = reckon(state).reaching(home.floor);
  if (near.schoolhouse && p.age >= D.schoolAge) return { n: near.schoolhouse.floor, why: 'school' };
  return near.park && p.age >= D.schoolAge ? { n: near.park.floor, why: 'visit' } : { n: home.floor, why: 'home' };
}

/**
 * When the clock runs too fast to walk by, everybody goes round their own day
 * instead: home, work, somewhere nice, home. `leg` 0, 1 or 2 of it.
 */
export function planLeg(state, p, leg) {
  const must = bound(state, p);
  if (must) return must;
  const home = homeOf(state, p), work = workOf(state, p), plot = leg === 1 && gardeners(state).get(p.id), watch = guards(state).get(p.id);
  if (watch && (leg === 1 || watch.i < WATCH.night)) return watch;
  if (plot) return plot;
  if (leg === 1 && work?.type === 'sheriff') { const round = roundOf(state, p, work, state.clock.shift, shiftFraction(state)); if (round) return round; }
  if (!home) return work && leg === 1 ? { n: work.floor, why: 'work' } : shelter(state);
  if (leg === 1 && work) return { n: work.floor, why: 'work' };
  if (leg === 1 && isChild(p)) return childsDay(state, p, home);
  if (leg === 1 && isOld(p)) { const park = benchFor(state, home); if (park) return { n: park.floor, why: 'bench' }; }
  if (leg && !isChild(p)) { const to = own(p.id + state.clock.day * 17, 12) < D.outByRound && niceFor(state, p, home, 13); if (to) return { n: to.floor, why: 'visit' }; }
  if (leg === 2 && isChild(p)) { const lead = leaderOf(state, p); if (lead !== p) return planLeg(state, lead, 2).why === 'visit' ? planLeg(state, lead, 2) : { n: home.floor, why: 'home' }; }
  return { n: home.floor, why: state.clock.shift === NIGHT ? 'bed' : 'home' };
}

// ------------------------------------------------------------- the builders ---

/** Whoever is building: person id -> {n, why: 'crew', at, i}. `at` is 'site' on a bare floor, 'room' on one being made better, 'stair' above the one being cut. */
const crewFor = kept((state) => {
  const jobs = Object.values(state.silo.rooms).filter((r) => isBusy(state, r)).map((r) => ({ n: r.floor, at: r.fresh ? 'site' : 'room' })), dig = state.silo.digging, out = new Map();
  if (dig && state.silo.floors[dig.floor - 2]?.open) jobs.push({ n: dig.floor - 1, at: 'stair' });
  if (!jobs.length) return out;
  const free = [], spare = [], lent = new Map(); // whoever has no work of their own, and one or two from each big crew
  for (const p of everybody(state)) {
    if (!canWork(p) || p.legend) continue;
    const room = p.room != null && state.silo.rooms[p.room], home = state.silo.rooms[p.home], gone = lent.get(room.id) || 0;
    if (!room) free.push({ p, n: home?.floor || GATE });
    else if (getRoom(room.type).jobs === 'many' && room.type !== 'barracks' && gone < CREW.lent && room.staff.length - gone > CREW.keeps) { spare.push({ p, n: room.floor }); lent.set(room.id, gone + 1); }
  }
  // Enough for every job first, and then as many as there are.
  const crews = jobs.map(() => 0), hire = (list, j, most) => {
    const { n } = jobs[j], near = list.filter((c) => !out.has(c.p.id)).sort((a, b) => Math.abs(a.n - n) - Math.abs(b.n - n) || a.p.id - b.p.id);
    for (const { p } of near.slice(0, most - crews[j])) out.set(p.id, { ...jobs[j], why: 'crew', i: crews[j]++ });
  };
  for (const [list, most] of [[free, CREW.least], [spare, CREW.least], [free, CREW.most]]) for (let j = 0; j < jobs.length; j++) if (crews[j] < most) hire(list, j, most);
  return out;
});

/** A Park has no jobs, and still somebody waters it: people with nothing else to do who live near. */
const gardeners = kept((state) => {
  const out = new Map(), parks = Object.values(state.silo.rooms).filter((r) => r.type === 'park' && isLit(state, r));
  if (!parks.length) return out;
  const crew = crewFor(state), idle = everybody(state).filter((p) => canWork(p) && p.room == null && !p.legend && !crew.has(p.id) && homeOf(state, p));
  for (const park of parks) idle.filter((p) => !out.has(p.id) && Math.abs(homeOf(state, p).floor - park.floor) <= D.gardenFrom).sort((a, b) => own(a.id, 61) - own(b.id, 61)).slice(0, D.gardeners).forEach((p) => out.set(p.id, { n: park.floor, why: 'tend' }));
  return out;
});

/**
 * Who sleeps where: person id -> {up, i}, the storey of their home and the
 * number of their bed on it. A household is on one storey, the same one for as
 * long as there is room, and couples have a bed between them.
 */
export const bedsOf = kept((state) => {
  const by = new Map(), out = new Map();
  for (const who of households(state)) for (const home of new Set(who.map((p) => p.home))) {
    const room = state.silo.rooms[home], ours = who.filter((p) => p.home === home), couple = ours.length > 1 && !isChild(ours[1]) ? ours.slice(0, 2) : [];
    if (!room) continue;
    const decks = by.get(home) || by.set(home, [0, 1].map(() => ({ two: [], one: [] }))).get(home), many = (d) => d.two.length + d.one.length, half = bedsIn(room) / 2;
    let up = inUseOf(room).length > 1 ? ours[0].id % 2 : 0;
    if (inUseOf(room).length > 1 && many(decks[up]) + ours.length > half && many(decks[1 - up]) < many(decks[up])) up = 1 - up;
    for (const p of ours) { out.set(p.id, { up: !!up, i: -1 }); if (p.age >= G.crawls) decks[up][couple.includes(p) ? 'two' : 'one'].push(p); }
  }
  for (const decks of by.values()) for (const { two, one } of decks) [...two, ...one].forEach((p, i) => { out.get(p.id).i = i; });
  return out;
});
