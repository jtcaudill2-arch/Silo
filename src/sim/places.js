/**
 * places.js: what a place does, said in as few words as will do, for its page.
 *
 *   does(state, room)      {now, next}: "Feeds 63." and "At level 3: 96." `next` is '' at the last level
 *   steps(state, room)     {of, list}: the same number at each of its five levels, and what it counts
 *   wouldMake(state, room, rank, {all})  what it will make in a day at that level, by those who would be at work in it from that moment: staffed() in spots.js. `all`: with every job in it taken, by people with one star
 *   wouldGrow(state, n, type)     the Homes that would grow with one of these on floor `n`: [floors]
 *   nicer(state, n)        what would bring one more nice place to the Homes on floor `n`, the easiest first: [{how, type, floor, a: the answer that does it}].
 *                          how: 'open', with `why` as in homesAt() and no answer: there is one near enough, and nobody can use it;
 *                          'build'; 'raise'; 'swap': there is one too far away, and it would change places with floor `with`
 */
import { BAL, TIME } from '../config/balance.js';
import { getRoom, betterTo } from '../data/rooms.js';
import { reckon, roomOn, crewOf, emptyFloors, jobsAt, fullMakes, shareOf, fame, reachOf, isNear, worksAs } from './reckon.js';
import { build, raise, nextFloor, wouldReach, swap, swapsFor } from './build.js';
import { nextCoil } from './workshop.js';
import { homesAt } from './homes.js';
import { staffed } from './spots.js';
import { isChild, hurtPeople } from './people.js';

/** A coil, in scrap: what it is worth to somebody who has to choose. */
export const COIL = BAL.workshop.night / 2;
const P = BAL.places;
const n = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`, people = (k) => n(k, 'person', 'people');
const living = (state, floors) => floors.flatMap((f) => reckon(state).living.get(roomOn(state, f)?.id) || []);
/** Everybody a nice place would be for at this level. */
const near = (state, room, rank) => living(state, wouldReach(state, room.floor, room.type, { rank }).homes);

export function wouldMake(state, room, rank = room.rank, { all = false } = {}) {
  const { type } = room, jobs = jobsAt(type, rank), own = fame(state, type), crew = rank > room.rank && !all ? staffed(state, room, rank).crew : crewOf(state, room), as = all ? rank : worksAs(state, room, rank, crew);
  const gaps = all ? (Math.max(0, jobs - crew.length) * (fullMakes(state, type, rank) - own)) / jobs : 0;
  return Math.floor((crew.length || all ? own : 0) + crew.reduce((sum, p) => sum + shareOf(state, room, p, as), 0) + gaps + 1e-6);
}
/** "96." And where too few are free for the new jobs: "53. With all 12 at work: 109." */
function makesAt(state, room, rank) {
  const now = wouldMake(state, room, rank), all = wouldMake(state, room, rank, { all: true });
  return all > now ? `${now}. With all ${jobsAt(room.type, rank)} at work: ${all}.` : `${all}.`;
}

const MADE = { food: (k) => `Feeds ${k}.`, water: (k) => `Water for ${k}.`, power: (k) => `Makes ${k} power.`, scrap: (k) => `Makes ${k} scrap a day.` };
const every = (days) => (days === 1 ? 'every day' : `every ${days} days`), train = ([from, to]) => `${from} to ${to}`;

/** What it does now, and the same thing at the level after: [now, next]. */
const SAYS = {
  schoolhouse: (s, room, to) => { const kids = (rank) => near(s, room, rank).filter(isChild).length, k = kids(worksAs(s, room)), { have, need } = reckon(s).educated; return [`${k ? `${n(k, 'child', 'children')} near it will be educated.` : 'No child lives near it yet.'} You have ${n(have, 'educated person', 'educated people')}${need ? `. ${need} are needed.` : '.'}`, to && (kids(to) > k ? `${kids(to)} children.` : `${reaches(room, to)}.`)]; },
  workshop: (s, room, to) => { const c = nextCoil(s), { days } = BAL.workshop; return [`A coil ${every(days[worksAs(s, room) - 1])}.${c && c.parts ? ` The next is ready ${inParts(s, c.parts)}.` : ''}`, to && `one ${every(days[to - 1])}.`]; },
  barracks: (s, room, to) => [`One squad, of up to ${people(jobsAt('barracks', room.rank))}.`, to && `${jobsAt('barracks', to)}.`],
  clinic: (s, room, to) => { const sooner = (rank) => n(BAL.people.clinic[rank - 1], 'day'), hurt = hurtPeople(s).length, more = to && BAL.people.clinic[to - 1] > BAL.people.clinic[room.rank - 1]; return [hurt ? `${people(hurt)} ${hurt === 1 ? 'is' : 'are'} hurt, and up ${sooner(worksAs(s, room))} sooner.` : `Hurt people are up ${sooner(worksAs(s, room))} sooner. Nobody is hurt now.`, to && (more ? `${sooner(to)} sooner.` : 'only more jobs.')]; },
  armory: (s, room, to) => ['Makes weapons and armor for your squads.', to && low(betterTo('armory', to))],
  radio_room: (s, room, to) => { const k = BAL.work.radio; return [`You can talk to ${k[worksAs(s, room) - 1]} other silos.`, to && `${k[to - 1]}.`]; },
  sheriff: (s, room, to) => { const k = P.sheriff.reach; return [`Raiders stop here. No thieves for ${n(k[worksAs(s, room) - 1], 'floor')} up and down.`, to && `${k[to - 1]} floors.`]; },
  laboratory: (s, room, to) => { const k = P.laboratory.share; return [`Works out what a friend has, in ${n(k[worksAs(s, room) - 1], 'day')}.`, to && `${n(k[to - 1], 'day')}.`]; },
  station: (s, room, to) => { const k = P.station.share; return [`${train(k[worksAs(s, room) - 1])} people come with each train.`, to && `${train(k[to - 1])}.`]; },
};
const low = (t) => t[0].toLowerCase() + t.slice(1);
const reaches = (room, rank) => `it reaches floors ${Math.max(1, room.floor - reachOf(room.type, rank))} to ${Math.min(BAL.silo.totalFloors, room.floor + reachOf(room.type, rank))}`;
/** "this evening", "tomorrow", "in 3 days" */
const inParts = (state, parts) => { const day = Math.floor((state.clock.shift + parts) / TIME.cyclesPerDay); return day < 1 ? 'today' : day === 1 ? 'tomorrow' : `in ${day} days`; };

export function does(state, room) {
  const { makes } = getRoom(room.type), to = room.rank < BAL.silo.ranks ? room.rank + 1 : 0, at = (text) => (to && text ? `At level ${to}: ${text}` : '');
  if (SAYS[room.type]) { const [now, next] = SAYS[room.type](state, room, to); return { now, next: at(next) }; }
  const made = makes ? Math.floor(reckon(state).makes.get(room.id) || 0) : 0, feeds = makes && getRoom(room.type).each;
  if (!isNear(room.type)) return { now: MADE[makes](made), next: at(makesAt(state, room, to || 1)) };
  const who = near(state, room, worksAs(state, room)).length, more = to ? near(state, room, to).length : 0, nicer = who ? `Makes home nicer for ${people(who)}.` : 'Nobody lives near it yet.', further = `${reaches(room, to || 1)}, where nobody new lives yet`;
  return {
    now: feeds ? `${MADE[makes](made)} ${nicer}` : made ? `${nicer} They bring ${made} scrap a day.` : nicer,
    next: at(feeds ? `feeds ${makesAt(state, room, to || 1)}${more > who ? ` Nicer for ${people(more)}.` : ''}` : more > who ? `for ${people(more)}.` : `${further}.`),
  };
}

const RANKS = Array.from({ length: BAL.silo.ranks }, (_, i) => i + 1);
const STEPS = {
  residences: () => ['Beds', BAL.beds], barracks: () => ['People in the squad', RANKS.map((r) => jobsAt('barracks', r))], workshop: () => ['Days for one coil', BAL.workshop.days], clinic: () => ['Hurt people are up so many days sooner', BAL.people.clinic],
  armory: () => ['What a set costs', P.armory.share.map((k) => `${Math.round(k * 100)}%`)], radio_room: () => ['Silos you can talk to', BAL.work.radio], sheriff: () => ['Floors without thieves, up and down', P.sheriff.reach],
  laboratory: () => ['Days to work something out', P.laboratory.share], station: () => ['People with each train', P.station.share.map(([a, b]) => `${a}-${b}`)],
};
const FULL = { food: 'People it can feed', water: 'People it can give water to', power: 'Power it can make', scrap: 'Scrap it can make in a day' };
export function steps(state, room) {
  const own = STEPS[room.type]?.(), { makes, each } = getRoom(room.type);
  return own ? { of: own[0], list: own[1] } : each ? { of: FULL[makes], list: RANKS.map((r) => wouldMake(state, room, r, { all: true })) } : { of: 'Floors it reaches, up and down', list: RANKS.map((r) => reachOf(room.type, r)) };
}

export function wouldGrow(state, at, type) {
  const old = roomOn(state, at); // what it goes in place of neither pleases nor bothers anybody any more
  return wouldReach(state, at, type).homes.filter((f) => { const { level, lamps, noise } = homesAt(state, f), now = lamps.filter((x) => x !== old).length - !!(noise && noise !== old); return level < BAL.silo.ranks && now + 2 > level; }).sort((a, b) => a - b);
}

export function nicer(state, at) {
  const r = reckon(state), { missing, shut, coming } = homesAt(state, at), off = (f) => Math.abs(f - at), worth = ({ a }) => (a ? a.cost + (a.coils || 0) * COIL : 0);
  const free = [...emptyFloors(state), ...(state.silo.digging ? [] : [nextFloor(state)])].filter((f) => f && f !== at), out = shut.map((x) => ({ how: 'open', ...x }));
  for (const type of missing) {
    if ([...shut, ...coming].some((x) => x.type === type)) continue; // that one first, or nothing at all
    const good = (f) => wouldReach(state, f, type).homes.length, [floor] = free.filter((f) => off(f) <= reachOf(type)).sort((a, b) => good(b) - good(a) || off(a) - off(b)), ways = [];
    if (floor) ways.push({ how: 'build', type, floor, a: build(state, floor, type) });
    for (const x of Object.values(state.silo.rooms)) {
      if (x.type !== type || !r.open.has(x.id)) continue;
      if (r.as.get(x.id) === x.rank && x.rank < BAL.silo.ranks && off(x.floor) <= reachOf(type, x.rank + 1)) ways.push({ how: 'raise', type, floor: x.floor, a: raise(state, x.floor) });
      const to = swapsFor(state, x.floor).find((y) => off(y.with) <= reachOf(type, r.as.get(x.id)) && y.beds > 0 && y.homes.includes(at) && !swap(state, x.floor, y.with).warn);
      if (to) ways.push({ how: 'swap', type, floor: x.floor, with: to.with, a: swap(state, x.floor, to.with) });
    }
    const [best] = ways.filter(({ a }) => a.ok || a.short).sort((x, y) => worth(x) - worth(y));
    if (best) out.push(best);
  }
  return out.sort((x, y) => (y.a?.ok ?? true) - (x.a?.ok ?? true) || worth(x) - worth(y));
}
