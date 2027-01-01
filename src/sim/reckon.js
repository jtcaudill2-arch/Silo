/**
 * reckon.js: the only place that does the arithmetic.
 *
 * What every floor makes in a day, what everybody uses, and whether there is
 * enough for the people who live here. Nothing but scrap is ever stored. The
 * screen, the clock and the tests all read the same numbers from here, so they
 * cannot disagree.
 */
import { BAL } from '../config/balance.js';
import { getRoom, titleOf, theRoom } from '../data/rooms.js';
import { everybody, canWork, isChild, isOld, legendHere } from './people.js';

const W = BAL.work;
const memo = new WeakMap();

// ------------------------------------------------------------- one floor ---

/** What stands on floor `n`, or null. A room has the number of its floor for a name. */
export const roomOn = (state, n) => state.silo.rooms[n] || null;
export const isBusy = (state, room) => room.busyUntil > state.clock.cycle;
/** Finished, and not wrecked. */
export const inUse = (state, room) => !!room && !room.wrecked && !isBusy(state, room);
/** Open, with nothing on it. */
export const isEmpty = (state, n) => !!state.silo.floors[n - 1]?.open && !roomOn(state, n);
export const emptyFloors = (state) => state.silo.floors.filter((f) => isEmpty(state, f.n)).map((f) => f.n);

export const jobsAt = (type, rank = 1) => { const { jobs } = getRoom(type); return jobs ? W[jobs][rank - 1] : 0; };
export const placesIn = (room) => jobsAt(room.type, room.rank);
export const bedsAt = (type, rank = 1) => (type === 'residences' ? BAL.beds[rank - 1] : 0);
export const bedsIn = (room) => bedsAt(room.type, room.rank);
/** Every place uses as much as its level, and Homes never more than one. The Gate, a Generator and a Park need none. */
const powerAt = (type, rank) => (['airlock', 'generator_hall', 'park'].includes(type) ? 0 : type === 'residences' ? 1 : rank);
export const powerFor = (room) => powerAt(room.type, room.rank);
/** The coils that are in it: what its levels have cost. Homes grow for nothing, and the Gate takes scrap. */
export const coilsIn = (room) => (room.type === 'residences' || getRoom(room.type).fixed ? 0 : BAL.cost.coils.slice(0, room.rank).reduce((n, k) => n + k, 0));
/** The upper half of it is a dark hall that nobody has finished. The Gate has none, and Homes are finished like everything else. */
export const isUnfinished = (room) => !getRoom(room.type).fixed && room.rank <= BAL.silo.unfinished;

// -------------------------------------------------- who went to School ---

/** How many educated people a place asks for at its level. */
export const educatedFor = (type, rank) => (jobsAt(type) ? W.educated[rank - 1] : 0);
/** And how many more it needs than are at work in it now. */
export const lacksEducated = (state, room) => Math.max(0, educatedFor(room.type, room.rank) - crewOf(state, room).filter((p) => p.educated).length);
/** "The Farm on floor 6 needs 2 more educated people." Or nothing. */
export const educatedLine = (state, room) => { const n = lacksEducated(state, room); return n ? `${theRoom(room).replace(/^./, (c) => c.toUpperCase())} on floor ${room.floor} needs ${n} more educated ${n === 1 ? 'person' : 'people'}.` : ''; };
/** The level it works at: its own, or a lower one while too few of those at work in it went to School. `crew`: with these at work in it. */
export function worksAs(state, room, rank = room.rank, crew = null) {
  if (getRoom(room.type).fixed || !educatedFor(room.type, rank)) return rank;
  const n = (crew || crewOf(state, room)).filter((p) => p.educated).length;
  while (educatedFor(room.type, rank) > n) rank--;
  return rank;
}

/** Stars that count in this kind of room: none for somebody out of their trade. */
export const starsAt = (p, type) => (getRoom(type)?.talent && p.talent === getRoom(type).talent ? p.stars : 0);
/** What one person adds in a day in a place that makes something. `more`: from the Reader, for everybody. */
const share = (type, rank, stars, more, educated = false) => { const d = getRoom(type); return d.each ? (d.each + d.star * stars + (d.makes === 'power' ? 0 : more)) * W.better[rank - 1] * (educated ? W.taught : 1) * (d.share || 1) : 0; };
/** Without the dust of adding fractions: 90.99999999999999 is 91, and is shown as that. */
const tidy = (n) => Math.round(n * 1e6) / 1e6;
const reader = (state) => (legendHere(state, 'reader') ? BAL.legends.study : 0);
export const shareOf = (state, room, p, rank = worksAs(state, room)) => share(room.type, rank, starsAt(p, room.type), reader(state), p.educated);
/** What somebody famous brings to every place of a kind with anybody at work in it, whatever its level. */
export const fame = (state, type) => (type === 'recycling' && legendHere(state, 'tinker') ? BAL.legends.yard : type === 'generator_hall' && legendHere(state, 'stoker') ? BAL.legends.stoke : 0);
/** What a place makes in a day once every job in it is taken by somebody with one star, and as many of them went to School as it asks for. */
export const fullMakes = (state, type, rank = 1) => { const n = educatedFor(type, rank), one = (educated) => share(type, rank, 1, reader(state), educated); return (jobsAt(type, rank) - n) * one(false) + n * one(true) + fame(state, type); };
/** Everybody at work in it now. */
export const crewOf = (state, room) => room.staff.map((id) => state.people[id]).filter((p) => p && canWork(p));
/** How many of them it takes for the doors to be open, where people come to it: as many in a better one, so that making it better never shuts it. */
export const toOpen = (type) => Math.max(1, Math.ceil(jobsAt(type) * W.openWith));
export const enough = (room, n) => n >= toOpen(room.type);

// ------------------------------------------------------- what is near what ---

export const isNear = (type) => !!getRoom(type).nice;
/** How many floors up and down it reaches: as many as its level, and a few kinds of place go further. */
export const reachOf = (type, rank = 1) => rank + (getRoom(type).far || 0);
const between = (least, n, most) => Math.max(least, Math.min(most, n));
/** The level of Homes: 1, and 1 more for each different nice place that reaches them, and 1 less for a noisy neighbor. Nothing else counts. */
const levelFor = (lamps, noise) => between(1, 1 + lamps - (noise ? 1 : 0), BAL.silo.ranks);
const loud = (r, n) => getRoom(r.type).noisy && r.floor !== n && Math.abs(r.floor - n) <= BAL.reach.noise;
/**
 * The level Homes on floor `n` keep with these places in the silo, whatever is
 * wrong with them today: raiders, the dark and empty jobs take nothing away.
 * One that is still being built counts as well, unless it will be noisy.
 */
export function staysAt(rooms, n, cycle) {
  const kinds = new Set(rooms.filter((r) => isNear(r.type) && r.floor !== n && Math.abs(r.floor - n) <= reachOf(r.type, r.rank)).map((r) => r.type));
  return levelFor(kinds.size, rooms.some((r) => loud(r, n) && !(r.busyUntil > cycle)));
}

// -------------------------------------------------------------- the silo ---

/** Which floors go without first, when there is not enough power: whatever people can do without. */
const LAST = { hydroponics: 3, orchard: 3, water_reclaimer: 3, residences: 2, recycling: 1 };

/** Every number in the silo. Worked out once for each change. */
export function reckon(state) {
  const had = memo.get(state);
  if (had && state.rev != null && had.rev === state.rev) return had;

  const people = everybody(state), rooms = Object.values(state.silo.rooms), up = rooms.filter((r) => inUse(state, r));
  const more = reader(state), as = new Map(up.map((r) => [r.id, worksAs(state, r)])), of = (r, p) => share(r.type, as.get(r.id), starsAt(p, r.type), more, p.educated);
  const crews = new Map(up.filter((r) => placesIn(r)).map((r) => [r.id, crewOf(state, r).slice(0, placesIn(r))]));

  const makes = new Map(); // room id -> what it makes in a day
  let power = 0, used = 0;
  for (const r of up) {
    if (r.type !== 'generator_hall') continue;
    const n = crews.get(r.id).reduce((sum, p) => sum + of(r, p), 0) + (crews.get(r.id).length ? fame(state, r.type) : 0);
    makes.set(r.id, tidy(n)); power += tidy(n);
  }
  const users = up.filter((r) => powerFor(r));
  for (const r of users) used += powerFor(r);
  const dark = new Set(); // floors with no power today
  if (power < used) {
    let left = used;
    for (const r of [...users].sort((a, b) => (LAST[a.type] || 0) - (LAST[b.type] || 0) || b.floor - a.floor)) { if (left <= power) break; dark.add(r.id); left -= powerFor(r); }
  }

  /** Places people can go to, or that do something for the floors near them: finished, lit, and with enough people at work. */
  const open = new Set(up.filter((r) => !dark.has(r.id) && (!placesIn(r) || enough(r, crews.get(r.id).length))).map((r) => r.id));
  const near = up.filter((r) => open.has(r.id) && isNear(r.type));
  /** What reaches floor `n` today: {type: room}, the best of each kind, and then the nearest. */
  const known = new Map();
  const reaching = (n) => {
    let out = known.get(n);
    if (out) return out;
    known.set(n, out = {});
    for (const r of near) {
      const off = Math.abs(r.floor - n), had = out[r.type];
      if (r.floor === n || off > reachOf(r.type, as.get(r.id))) continue;
      if (!had || as.get(r.id) > as.get(had.id) || (as.get(r.id) === as.get(had.id) && off < Math.abs(had.floor - n))) out[r.type] = r;
    }
    return out;
  };
  const noiseAt = (n) => up.find((r) => loud(r, n)) || null;

  /** What makes floor `n` a nice place to live or not, whatever else is going on: [{n, text, room}]. */
  const around = (n) => {
    const out = Object.values(reaching(n)).map((r) => ({ n: BAL.comfort.lamp, text: `${titleOf(r)} on floor ${r.floor}`, room: r.id })), noise = noiseAt(n);
    if (noise) out.push({ n: BAL.comfort.noise, text: `Noise from ${theRoom(noise)}`, room: noise.id });
    return out;
  };
  /** The level Homes there would grow to, as it is today. */
  const levelAt = (n) => levelFor(Object.keys(reaching(n)).length, noiseAt(n));

  const homes = up.filter((r) => r.type === 'residences'), living = new Map(homes.map((r) => [r.id, []]));
  const homeless = [];
  for (const p of people) (living.get(p.home) || homeless).push(p);
  const beds = homes.reduce((n, r) => n + bedsIn(r), 0);

  // Whoever lives where a Market reaches shops at the best one.
  const shoppers = new Map();
  for (const h of homes) { const m = reaching(h.floor).market; if (m) shoppers.set(m.id, (shoppers.get(m.id) || 0) + living.get(h.id).length); }
  const day = { food: 0, water: 0, scrap: 0 }, could = { food: 0, water: 0, scrap: 0, power }; // today, and with every job taken
  for (const r of up) {
    const def = getRoom(r.type);
    if (!def.makes || def.makes === 'power') continue;
    let n = 0;
    if (dark.has(r.id)) n = 0;
    else if (r.type === 'market') n = (shoppers.get(r.id) || 0) * W.market;
    else { const c = crews.get(r.id); n = c.reduce((sum, p) => sum + of(r, p), 0) + (c.length ? fame(state, r.type) : 0); }
    n = tidy(n); makes.set(r.id, n); day[def.makes] += n;
    could[def.makes] += n + (dark.has(r.id) || !def.each ? 0 : (placesIn(r) - crews.get(r.id).length) * share(r.type, as.get(r.id), 1, more));
  }
  for (const r of up) if (r.type === 'generator_hall') could.power += (placesIn(r) - crews.get(r.id).length) * share(r.type, as.get(r.id), 1, more);

  // The seats of whoever is outside are kept for them, and are nobody else's job.
  const workers = people.filter(canWork), jobs = up.reduce((n, r) => n + placesIn(r), 0) - people.filter((p) => p.out != null && p.room != null).length, busy = workers.filter((p) => p.room != null).length;
  const out = {
    rev: state.rev,
    people: people.length, children: people.filter(isChild).length, old: people.filter(isOld).length, workers: workers.length,
    educated: { have: people.filter((p) => p.educated && !isChild(p) && !isOld(p)).length, need: rooms.reduce((n, r) => n + educatedFor(r.type, r.rank), 0) },
    food: { made: day.food, could: could.food, used: people.length }, water: { made: day.water, could: could.water, used: people.length }, power: { made: power, could: could.power, used },
    scrap: day.scrap, // a day
    makes, as, dark, open, crews, reaching, around, levelAt, living, shoppers,
    beds, homeless, freeBeds: beds - people.length,
    jobs, openJobs: Math.max(0, jobs - busy), idle: workers.length - busy,
    homes,
  };
  if (state.rev != null) memo.set(state, out);
  return out;
}

/** Is this place doing what it is for right now: finished, with power, and with somebody in it if it needs anybody. */
export function isRunning(state, room) {
  if (!inUse(state, room) || reckon(state).dark.has(room.id)) return false;
  return !placesIn(room) || (getRoom(room.type).jobs === 'few' ? reckon(state).open.has(room.id) : crewOf(state, room).length > 0);
}
export const anyRunning = (state, type) => Object.values(state.silo.rooms).some((r) => r.type === type && isRunning(state, r));

/** What the one place of this kind does at its level: of the price of a set, how much the Armory asks; the days of the Laboratory; [least, most] who get off at the Station. */
export const byRank = (state, type) => { const r = Object.values(state.silo.rooms).find((x) => x.type === type); return BAL.places[type].share[(r ? worksAs(state, r) : 1) - 1]; };

/** How many it feeds, or gives water to, or how much power it has to spare: is there enough for the people here? */
export const isShort = (state, key) => { const x = reckon(state)[key]; return x.made < x.used - 1e-6; };
/** How many more the silo would take from outside, whatever beds there are: the last places are kept for children who are born here. */
export const roomLeft = (state) => Math.max(0, BAL.people.full - BAL.people.keep - reckon(state).people);
/** Nobody comes from outside any more. */
export const isFull = (state) => !roomLeft(state);
/** So much scrap lies about that more of it is no use to anybody. */
export const hasPlenty = (state) => { const { scrap } = reckon(state); return scrap > 0 && state.stores.scrap > BAL.needs.plenty * scrap; };
/** How many more could come to live here: a bed for each, and never more than one silo can look after. */
export const canCome = (state) => Math.max(0, Math.min(reckon(state).freeBeds, roomLeft(state)));
/** And how many babies there is a bed for: they may have every place there is, but not that of somebody who stands at the door already. */
export const canBeBorn = (state) => { const r = reckon(state); return Math.max(0, Math.min(r.freeBeds, BAL.people.full - r.people) - (state.door ? 1 : 0)); };
/** Beds that are on their way: Homes that are being built, and those that are growing: {beds, parts: until the last of them is ready, floors}. */
export function bedsComing(state) {
  const { cycle } = state.clock, dig = state.silo.digging, homes = Object.values(state.silo.rooms).filter((x) => x.type === 'residences');
  const all = [
    ...homes.filter((x) => isBusy(state, x)).map((x) => ({ n: x.floor, beds: bedsIn(x), at: x.busyUntil })),
    ...homes.filter((x) => x.growing > cycle).map((x) => ({ n: x.floor, beds: bedsAt(x.type, x.rank + 1) - bedsIn(x), at: x.growing })),
    ...(dig?.to === 'residences' ? [{ n: dig.floor, beds: bedsAt('residences'), at: dig.until }] : []),
  ];
  return { beds: all.reduce((k, x) => k + x.beds, 0), parts: Math.max(0, ...all.map((x) => x.at - cycle)), floors: all.map((x) => x.n) };
}
/** Days in bed for somebody hurt today: fewer with a Clinic, by the best there is, and a day less with the Surgeon. */
export function bedDays(state) {
  const best = Object.values(state.silo.rooms).reduce((n, r) => (r.type === 'clinic' && isRunning(state, r) ? Math.max(n, worksAs(state, r)) : n), 0);
  return Math.max(1, BAL.people.hurtDays - (best ? BAL.people.clinic[best - 1] : 0) - (legendHere(state, 'surgeon') ? 1 : 0));
}
/** How many of them go without. */
export const goShort = (state, key) => { const x = reckon(state)[key]; return isShort(state, key) ? Math.ceil(x.used - x.made - 1e-6) : 0; };
/** What raiders might wreck: a finished place, but never the Gate, a home, or the last there is that makes power, food, water or scrap: without scrap nothing could be mended. */
export const mendable = (state, room) => inUse(state, room) && room.type !== 'airlock' && room.type !== 'residences'
  && !(getRoom(room.type).each && Object.values(state.silo.rooms).filter((r) => getRoom(r.type).each && getRoom(r.type).makes === getRoom(room.type).makes && inUse(state, r)).length < 2);
