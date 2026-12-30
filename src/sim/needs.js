/**
 * needs.js: the bars at the top. Is there enough for the people who live here?
 *
 * Each need is {id, name, have, want, share, level, line, more, build}:
 *   share   how full the bar is, from 0 to 1
 *   level   'good', 'tight' or 'short'
 *   line    what it means today, in one or two short sentences
 *   more    what will happen, when it is not good
 *   build   the kinds of place that would help, the best first
 *   hands   there are places enough, and too few people to work in them
 *   coming  the levels being built that will help, and `then`, how full the bar is once they are ready
 *   soon    it is not good now, and will be as soon as those are ready
 *   hold    for Safety: what hold() in gate.js says, which is all there is to say about it
 *   help    for Safety: what whatHelps() in gate.js says, the best first
 *
 *   underWay(state, type)  what is being built, or will be as soon as its level is open: [{floor, type, rank, in: parts of a day until it is ready, or null}]
 *   readyWhen(state, x)    and when that is: "this evening", "tomorrow", "soon"
 */
import { BAL, TIME } from '../config/balance.js';
import { getRoom, aRoom } from '../data/rooms.js';
import { reckon, isBusy, bedsAt, jobsAt, powerFor, fullMakes } from './reckon.js';
import { canDo, canFeed } from './hands.js';
import { squads, squadsHome } from './fights.js';
import { hold, whatHelps } from './gate.js';
import { isOpenTo, nextOpening, nextGrand } from './build.js';

const N = BAL.needs, P = BAL.people;
const memo = new WeakMap();
const s = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const PEOPLE = (n) => s(n, 'person', 'people');

export function needs(state) {
  const had = memo.get(state);
  if (had && state.rev != null && had.rev === state.rev) return had.list;
  const r = reckon(state), can = canDo(state), list = [];
  const add = (id, name, have, want, level, line, more, build, hands = false) => list.push({ id, name, have: Math.floor(have), want: Math.ceil(want), share: Math.max(0, Math.min(1, want ? have / want / N.full : 1)), level, line, more: level === 'good' ? '' : more, build, hands: level !== 'good' && hands });

  add('homes', 'Homes', r.beds, r.people, r.freeBeds <= 0 ? 'short' : r.freeBeds < Math.max(N.bedsLow, r.people * N.bedsShare) ? 'tight' : 'good',
    `${s(r.beds, 'bed')} for ${PEOPLE(r.people)}.${r.wasted ? ` ${r.wasted} more are in Rough homes, and nobody wants them.` : ''}`,
    r.freeBeds < 0 ? `${PEOPLE(-r.freeBeds)} ${r.freeBeds === -1 ? 'has' : 'have'} nowhere to sleep.` : r.freeBeds ? 'Nearly full. New people and babies need beds.' : 'Full. Nobody new can come, and no babies.', ['residences']);
  for (const [id, name, feeds, type] of [['food', 'Food', 'Food', 'hydroponics'], ['water', 'Water', 'Water', 'water_reclaimer']]) {
    const { made, used } = r[id], short = made < used, have = short ? made : can[id], dark = short && [...r.dark].some((n) => state.silo.rooms[n].type === type), hands = r[id].could >= (short ? used : used * N.spare);
    add(id, name, have, used, short ? 'short' : have < used * N.spare ? 'tight' : 'good', `${feeds} for ${Math.floor(have)}. You have ${PEOPLE(used)}.`,
      !short ? hands ? `Just enough. ${NOBODY}` : 'Not much to spare while people keep coming.' : dark ? `There is no power for the ${getRoom(type).name}. ${whatNext(state, id)}` : hands ? 'There are not enough people to work there.' : whatNext(state, id), [dark ? 'generator_hall' : type], hands);
  }
  const dark = r.power.made < r.power.used, power = dark ? r.power.made : can.power, hands = r.power.could >= r.power.used + (dark ? 0 : N.powerLow);
  add('power', 'Power', power, r.power.used, dark ? 'short' : power < r.power.used + N.powerLow ? 'tight' : 'good',
    `Power for ${s(Math.floor(power), 'level')}. ${r.power.used} use it.`, r.dark.size ? `${s(r.dark.size, 'level')} ${r.dark.size === 1 ? 'is' : 'are'} dark.` : hands ? `Just enough. ${NOBODY}` : 'The next levels you build may stay dark.', ['generator_hall'], hands);
  // In the first minutes the card says what is wanted, and nobody has had a chance to give them work.
  add('work', 'Work', r.jobs, r.workers, !state.guide.done ? 'good' : r.idle > Math.max(3, r.workers * N.idle[1]) ? 'short' : r.idle > Math.max(1, r.workers * N.idle[0]) ? 'tight' : 'good',
    `${s(r.jobs, 'job')} for ${s(r.workers, 'worker')}.${r.openJobs && !r.idle ? ` ${r.openJobs} with nobody to do them.` : ''}`, `${PEOPLE(r.idle)} ${r.idle === 1 ? 'has' : 'have'} nothing to do. Any place with jobs will do.`, wantedWork(state));
  if (Object.values(state.silo.rooms).some((x) => x.type === 'barracks') || state.raids.coming || state.raids.count) {
    const h = hold(state), seen = state.raids.coming || state.raids.count, home = squadsHome(state).length, help = whatHelps(state);
    // Until the first raiders have been seen it is no alarm: a new Barracks takes a part of the day to fill. Nor is it on the evening they were beaten: more will come next time, and that is for tomorrow.
    const beaten = state.raids.row > 0 && state.raids.next === state.clock.day + BAL.raids.every, level = h.tone === 'good' ? 'good' : h.tone === 'close' || !seen || beaten ? 'tight' : 'short';
    list.push({ id: 'safety', name: 'Safety', have: Math.round(h.share * 100), want: 100, share: h.share, level, line: h.words, more: level === 'good' ? '' : safer(state, home, help), build: ['barracks'], hands: squads(state).length > 0 && !help.some((x) => x.act.kind === 'barracks' && !x.act.floor), hold: h, help }); // when one more Barracks is not among what helps, there are enough of them
  }
  const under = underWay(state);
  for (const n of list) {
    const help = under.map((x) => ({ floor: x.floor, adds: ADDS[n.id]?.(state, x) || 0 })).filter((x) => x.adds > 0), have = help.reduce((k, x) => k + x.adds, n.have);
    const want = n.want + (n.id === 'power' ? under.filter(powerFor).length : 0);
    const byThemselves = n.level === 'short' && r[n.id]?.made < can[n.id] && can[n.id] >= n.want; // they change jobs before this part of the day is over
    Object.assign(n, { coming: help.map((x) => x.floor), then: help.length ? Math.min(1, have / want / N.full) : n.share, soon: n.level !== 'good' && (byThemselves || (help.length > 0 && have >= want)) });
  }
  if (state.rev != null) memo.set(state, { rev: state.rev, list });
  return list;
}

/** What to do about the Gate: who is missing, or the one thing that would help most now. */
function safer(state, home, help) {
  const none = !home && !Object.values(state.silo.rooms).some((r) => r.type === 'barracks' && !isBusy(state, r)), [first] = underWay(state, 'barracks'), best = help.find((x) => !x.act.ordered); // the one that was asked for has been ordered
  return first && (none || !best) ? `A Barracks will be ready ${readyWhen(state, first)}.` : [!home && 'Nobody is guarding the Gate.', best ? best.line : home && 'There is little more to be done before they come.'].filter(Boolean).join(' ');
}

const NOBODY = 'There are open jobs, and nobody is free to take them.';

export const underWay = (state, type = null) => [...Object.values(state.silo.rooms).filter((x) => isBusy(state, x)).map((x) => ({ ...x, in: x.busyUntil - state.clock.cycle })), ...Object.entries(state.silo.digging?.plans || {}).map(([n, p]) => ({ floor: Number(n), type: p.to, rank: 1, in: null }))]
  .filter((x) => !type || x.type === type).sort((a, b) => (a.in ?? Infinity) - (b.in ?? Infinity));
export function readyWhen(state, x) {
  const at = state.clock.shift + (x.in ?? Infinity), parts = TIME.cyclesPerDay;
  return at < parts ? (at >= 2 ? 'this evening' : 'this afternoon') : at < 2 * parts ? 'tomorrow' : 'soon';
}
/** What one of them will add to a bar. Homes too noisy to move into add nothing. */
const makes = (what) => (state, x) => (getRoom(x.type).makes === what ? fullMakes(state, x.type, x.rank) : 0);
const ADDS = {
  homes: (state, x) => (reckon(state).around(x.floor, x.rank).reduce((n, y) => n + y.n, BAL.comfort.start) < BAL.comfort.rough ? 0 : bedsAt(x.type, x.rank)),
  food: makes('food'), water: makes('water'), power: makes('power'), work: (state, x) => jobsAt(x.type, x.rank),
};

/** What comes of going without, and how soon: "In 2 days some will leave." */
function whatNext(state, key) {
  const patience = (BAL.difficulty[state.meta.difficulty] || BAL.difficulty.standard).short;
  const d = state.short[key] ? state.clock.day - state.short[key] : 0, left = (n) => Math.ceil(n * patience) - d, inDays = (n) => (n <= 1 ? 'Tomorrow' : `In ${n} days`);
  if (left(P.leaveFrom) > 0) return `${inDays(left(P.leaveFrom))} some will leave.`;
  if (left(P.dieFrom) > 0) return `People are leaving. ${inDays(left(P.dieFrom))} somebody will die.`;
  return 'People are leaving, and dying of it.';
}

/** Places with jobs that would do most good now. */
function wantedWork(state) {
  const have = new Set(Object.values(state.silo.rooms).map((r) => r.type));
  const fresh = Object.keys(state.met).filter((t) => getRoom(t)?.jobs && !have.has(t) && isOpenTo(state, t));
  return [...fresh, 'recycling', 'hydroponics'].slice(0, 3);
}

/** The one people want most, of `list`: {…need} or null when nothing is short or tight. */
export function mostWanted(state, list = needs(state)) {
  const rank = { food: 0, water: 0, power: 1, homes: 2, safety: 3, work: 4 };
  const pick = (level) => list.filter((n) => n.level === level).sort((a, b) => rank[a.id] - rank[b.id] || a.share - b.share)[0];
  return pick('short') || pick('tight') || null;
}

/** The two numbers that answer "will we make it": {people, room, by}. `by` is the need that sets the second one. */
export function roomFor(state) {
  const r = reckon(state), can = canDo(state), feeds = canFeed(state);
  return { people: r.people, room: Math.min(r.beds, feeds), by: r.beds <= feeds ? 'homes' : can.food <= can.water ? 'food' : 'water' };
}

/** What growing gives next: {at, text}, or null at the end of it. */
export function comesNext(state) {
  const place = nextOpening(state), grand = nextGrand(state), rank = [2, 3].map((k) => ({ at: BAL.ranksFrom[k - 1], text: k === 2 ? 'Better levels' : 'The best levels' })).find((x) => state.stats.most < x.at);
  return [place && { at: place.at, text: aRoom(place.type).replace(/^./, (c) => c.toUpperCase()) }, rank, grand && { at: grand, text: 'A Grand place' }].filter(Boolean).sort((a, b) => a.at - b.at)[0] || null;
}
