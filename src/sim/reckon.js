/**
 * reckon.js: the only place that does the arithmetic.
 *
 * What every level makes in a day, what everybody uses, and whether there is
 * enough for the people who live here. Nothing but scrap is ever stored. The
 * screen, the clock and the tests all read the same numbers from here, so they
 * cannot disagree.
 */
import { BAL } from '../config/balance.js';
import { getRoom, titleOf, theRoom } from '../data/rooms.js';
import { everybody, canWork, isChild, legendHere } from './people.js';

const W = BAL.work;
const memo = new WeakMap();

// ------------------------------------------------------------- one level ---

/** What stands on level `n`, or null. A room has the number of its level for a name. */
export const roomOn = (state, n) => state.silo.rooms[n] || null;
export const isBusy = (state, room) => room.busyUntil > state.clock.cycle;
/** Finished, and not wrecked. */
export const inUse = (state, room) => !!room && !room.wrecked && !isBusy(state, room);
/** Open, with nothing on it and nobody in it. */
export const isEmpty = (state, n) => { const f = state.silo.floors[n - 1]; return !!f?.open && !f.lodgers && !roomOn(state, n); };
export const emptyLevels = (state) => state.silo.floors.filter((f) => isEmpty(state, f.n)).map((f) => f.n);

export const jobsAt = (type, rank = 1) => { const { jobs } = getRoom(type); return jobs ? W[jobs][rank - 1] : 0; };
export const placesIn = (room) => jobsAt(room.type, room.rank);
export const bedsAt = (type, rank = 1) => (type === 'residences' ? BAL.beds[rank - 1] : 0);
export const bedsIn = (room) => bedsAt(room.type, room.rank);
/** Every level needs the same to run, and the Gate, a Generator and a Park need none. */
const powerAt = (type) => (['airlock', 'generator_hall', 'park'].includes(type) ? 0 : 1);
export const powerFor = (room) => powerAt(room.type);

/** Stars that count in this kind of room: none for somebody out of their trade. */
export const starsAt = (p, type) => (getRoom(type)?.talent && p.talent === getRoom(type).talent ? p.stars : 0);
/** What one person adds in a day on a level that makes something. `more`: from the Reader, for everybody. */
const share = (type, rank, stars, more) => { const d = getRoom(type); return d.each ? (d.each + d.star * stars + d.rank * (rank - 1) + (d.makes === 'power' ? 0 : more)) * (d.share || 1) : 0; };
const reader = (state) => (legendHere(state, 'reader') ? BAL.legends.study : 0);
export const shareOf = (state, room, p) => share(room.type, room.rank, starsAt(p, room.type), reader(state));
/** What a level makes in a day once every job on it is taken by somebody with one star. */
export const fullMakes = (state, type, rank = 1) => jobsAt(type, rank) * shareOf(state, { type, rank }, { talent: getRoom(type).talent, stars: 1 });
/** Everybody at work in it now. */
export const crewOf = (state, room) => room.staff.map((id) => state.people[id]).filter((p) => p && canWork(p));
/** How many of them it takes for the doors to be open, where people come to it: as many in a better one, so that making it better never shuts it. */
export const toOpen = (type) => Math.max(1, Math.ceil(jobsAt(type) * W.openWith));
export const enough = (room, n) => n >= toOpen(room.type);

// ------------------------------------------------------- what is near what ---

/** Levels up and down. A Grand one reaches twice as far as a plain one of its kind. */
export const reachOf = (room) => (getRoom(room?.type)?.far || BAL.reach.near) * (room?.grand ? BAL.grand.reach / BAL.reach.near : 1);
export const isNear = (type) => !!getRoom(type).nice;
/** How much nicer it makes the Homes it reaches. */
export const niceOf = (type, rank = 1, grand = false) => (getRoom(type).nice?.[rank - 1] || 0) + (grand ? BAL.grand.nice : 0);

// -------------------------------------------------------------- the silo ---

/** Which levels go without first, when there is not enough power: whatever people can do without. */
const LAST = { hydroponics: 3, orchard: 3, water_reclaimer: 3, residences: 2, recycling: 1 };

/** Every number in the silo. Worked out once for each change. */
export function reckon(state) {
  const had = memo.get(state);
  if (had && state.rev != null && had.rev === state.rev) return had;

  const people = everybody(state), rooms = Object.values(state.silo.rooms), up = rooms.filter((r) => inUse(state, r));
  const more = reader(state), of = (r, p) => share(r.type, r.rank, starsAt(p, r.type), more);
  const crews = new Map(up.filter((r) => placesIn(r)).map((r) => [r.id, crewOf(state, r).slice(0, placesIn(r))]));

  const makes = new Map(); // room id -> what it makes in a day
  let power = 0, used = 0;
  for (const r of up) {
    if (r.type !== 'generator_hall') continue;
    const n = crews.get(r.id).reduce((sum, p) => sum + of(r, p), 0) + (crews.get(r.id).length && legendHere(state, 'stoker') ? BAL.legends.stoke : 0);
    makes.set(r.id, n); power += n;
  }
  const users = up.filter((r) => powerFor(r));
  for (const r of users) used += powerFor(r);
  const dark = new Set(); // levels with no power today
  if (power < used) {
    let left = used;
    for (const r of [...users].sort((a, b) => (LAST[a.type] || 0) - (LAST[b.type] || 0) || b.floor - a.floor)) { if (left <= power) break; dark.add(r.id); left -= powerFor(r); }
  }

  /** Levels people can go to, or that do something for the levels near them: finished, lit, and with enough people at work. */
  const open = new Set(up.filter((r) => !dark.has(r.id) && (!placesIn(r) || enough(r, crews.get(r.id).length))).map((r) => r.id));
  const near = up.filter((r) => open.has(r.id) && isNear(r.type));
  /** What reaches level `n`: {type: room}, the best of each kind. */
  const known = new Map();
  const reaching = (n) => {
    let out = known.get(n);
    if (out) return out;
    known.set(n, out = {});
    for (const r of near) {
      if (r.floor === n || Math.abs(r.floor - n) > reachOf(r)) continue;
      const had = out[r.type];
      if (!had || niceOf(r.type, r.rank, r.grand) > niceOf(had.type, had.rank, had.grand)) out[r.type] = r;
    }
    return out;
  };

  /** What makes level `n` a nice place to live or not, whatever else is going on: [{n, text, room}]. */
  const around = (n, rank = 1) => {
    const out = [], add = (k, text, room = null) => { if (k) out.push({ n: k, text, room }); };
    add(BAL.comfort.rank[rank - 1], rank > 2 ? 'The best homes' : 'Better homes');
    for (const r of Object.values(reaching(n))) add(niceOf(r.type, r.rank, r.grand), `${titleOf(r)} on level ${r.floor}`, r.id);
    for (const r of up) if (getRoom(r.type).noisy && r.floor !== n && Math.abs(r.floor - n) <= BAL.reach.noise) add(BAL.comfort.noise, `Noise from ${theRoom(r)}`, r.id);
    return out;
  };
  const place = (n, rank) => around(n, rank).reduce((sum, x) => sum + x.n, BAL.comfort.start);

  const homes = up.filter((r) => r.type === 'residences'), living = new Map(homes.map((r) => [r.id, []]));
  const homeless = [];
  for (const p of people) (living.get(p.home) || homeless).push(p);
  // Nobody new moves into Rough homes, so the empty beds there do not count.
  const rough = new Set(homes.filter((r) => place(r.floor, r.rank) < BAL.comfort.rough).map((r) => r.id));
  let beds = 0, wasted = 0;
  for (const r of homes) { const n = bedsIn(r), who = living.get(r.id).length; if (rough.has(r.id)) { beds += who; wasted += Math.max(0, n - who); } else beds += n; }

  // Whoever lives where a Market reaches shops at the nearest one.
  const shoppers = new Map();
  for (const h of homes) { const m = reaching(h.floor).market; if (m) shoppers.set(m.id, (shoppers.get(m.id) || 0) + living.get(h.id).length); }
  const day = { food: 0, water: 0, scrap: 0 }, could = { food: 0, water: 0, scrap: 0, power }; // today, and with every job taken
  for (const r of up) {
    const def = getRoom(r.type);
    if (!def.makes || def.makes === 'power') continue;
    let n = 0;
    if (dark.has(r.id)) n = 0;
    else if (r.type === 'market') n = (shoppers.get(r.id) || 0) * W.market;
    else { const c = crews.get(r.id); n = c.reduce((sum, p) => sum + of(r, p), 0) + (r.type === 'recycling' && c.length && legendHere(state, 'tinker') ? BAL.legends.yard : 0); }
    makes.set(r.id, n); day[def.makes] += n;
    could[def.makes] += n + (dark.has(r.id) || !def.each ? 0 : (placesIn(r) - crews.get(r.id).length) * share(r.type, r.rank, 1, more));
  }
  for (const r of up) if (r.type === 'generator_hall') could.power += (placesIn(r) - crews.get(r.id).length) * share(r.type, r.rank, 1, more);

  // The seats of whoever is outside are kept for them, and are nobody else's job.
  const workers = people.filter(canWork), jobs = up.reduce((n, r) => n + placesIn(r), 0) - people.filter((p) => p.out != null && p.room != null).length, busy = workers.filter((p) => p.room != null).length;
  const out = {
    rev: state.rev,
    people: people.length, children: people.filter(isChild).length, workers: workers.length,
    food: { made: day.food, could: could.food, used: people.length }, water: { made: day.water, could: could.water, used: people.length }, power: { made: power, could: could.power, used },
    scrap: day.scrap, // a day
    makes, dark, open, crews, reaching, around, living, shoppers,
    beds, wasted, rough, homeless, freeBeds: beds - people.length,
    jobs, openJobs: Math.max(0, jobs - busy), idle: workers.length - busy,
    homes,
  };
  if (state.rev != null) memo.set(state, out);
  return out;
}

/** Is this level doing what it is for right now: finished, with power, and with somebody in it if it needs anybody. */
export function isRunning(state, room) {
  if (!inUse(state, room) || reckon(state).dark.has(room.id)) return false;
  return !placesIn(room) || (getRoom(room.type).jobs === 'few' ? reckon(state).open.has(room.id) : crewOf(state, room).length > 0);
}
export const anyRunning = (state, type) => Object.values(state.silo.rooms).some((r) => r.type === type && isRunning(state, r));

/** What the one place of this kind does at its rank: of the price of a set, how much the Armory asks; the days of the Laboratory; [least, most] who get off at the Station. */
export const byRank = (state, type) => BAL.places[type].share[(Object.values(state.silo.rooms).find((r) => r.type === type)?.rank || 1) - 1];

/** How many it feeds, or gives water to, or how much power it has to spare: is there enough for the people here? */
export const isShort = (state, key) => { const x = reckon(state)[key]; return x.made < x.used - 1e-6; };
/** Why nobody can come when no bed is free. There may be some in Rough homes, and nobody new wants those. */
export const noBed = (state) => (reckon(state).wasted ? 'No quiet bed is free.' : 'Every bed is taken.');
/** How many more the silo would take from outside, whatever beds there are: the last places are kept for children who are born here. */
export const roomLeft = (state) => Math.max(0, BAL.people.full - BAL.people.young - reckon(state).people);
/** Nobody comes from outside any more. */
export const isFull = (state) => !roomLeft(state);
/** How many more could come to live here: a bed for each, and never more than one silo can look after. */
export const canCome = (state) => Math.max(0, Math.min(reckon(state).freeBeds, roomLeft(state)));
/** And how many babies there is a bed for: they may have every place there is, but not that of somebody who stands at the door already. */
export const canBeBorn = (state) => { const r = reckon(state); return Math.max(0, Math.min(r.freeBeds, BAL.people.full - r.people - (state.door ? 1 : 0))); };
/**
 * Homes that are being built, or will be as soon as their level is open: {beds, parts: until the last of them is ready, floors}.
 * Those that would be too noisy for anybody to move in do not count.
 */
export function bedsComing(state) {
  const r = reckon(state), { cycle } = state.clock, dig = state.silo.digging, S = BAL.silo;
  const all = [...Object.values(state.silo.rooms).filter((x) => x.type === 'residences' && isBusy(state, x)).map((x) => ({ n: x.floor, rank: x.rank, at: x.busyUntil })), ...Object.entries(dig?.plans || {}).filter(([, p]) => p.to === 'residences').map(([n]) => ({ n: Number(n), rank: 1, at: dig.until + S.buildParts }))];
  const good = all.filter((x) => r.around(x.n, x.rank).reduce((k, y) => k + y.n, BAL.comfort.start) >= BAL.comfort.rough);
  return { beds: good.reduce((k, x) => k + bedsAt('residences', x.rank), 0), parts: Math.max(0, ...good.map((x) => x.at - cycle)), floors: good.map((x) => x.n) };
}
/** Days in bed for somebody hurt today: a day less with a Clinic, and for each rank above the first, and with the Surgeon. */
export function bedDays(state) {
  const clinic = Object.values(state.silo.rooms).reduce((n, r) => (r.type === 'clinic' && r.rank > n && isRunning(state, r) ? r.rank : n), 0);
  return Math.max(1, BAL.people.hurtDays - clinic - (legendHere(state, 'surgeon') ? 1 : 0));
}
/** How many of them go without. */
export const goShort = (state, key) => { const x = reckon(state)[key]; return isShort(state, key) ? Math.ceil(x.used - x.made - 1e-6) : 0; };
/** What raiders might wreck: a finished level, but never the Gate, a home, or the last there is that makes power, food, water or scrap: without scrap nothing could be mended. */
export const mendable = (state, room) => inUse(state, room) && room.type !== 'airlock' && room.type !== 'residences'
  && !(getRoom(room.type).each && Object.values(state.silo.rooms).filter((r) => getRoom(r.type).each && getRoom(r.type).makes === getRoom(room.type).makes && inUse(state, r)).length < 2);
