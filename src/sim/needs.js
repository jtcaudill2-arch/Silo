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
 *   coming  the floors being built that will help, and `then`, how full the bar is once they are ready
 *   soon    it is not good now, and will be as soon as those are ready
 *   hold    for Safety: what hold() in gate.js says, which is all there is to say about it
 *   help    for Safety: what whatHelps() in gate.js says, the best first
 *
 * There are three, and Safety with a Barracks. Beds and work are no bars: the silo
 * grows when the player opens the doors, and not before.
 *
 *   bedsLeft(state)        {beds, free, line}: what the page of the people says
 *   underWay(state, type)  what is being built: [{floor, type, rank, in: parts of a day until it is ready}]
 *   readyWhen(state, x)    and when that is: "this evening", "tomorrow", "soon"
 */
import { BAL, TIME } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { reckon, isBusy, powerFor, fullMakes } from './reckon.js';
import { canDo, canFeed } from './hands.js';
import { squads, squadsHome } from './fights.js';
import { hold, whatHelps } from './gate.js';

const N = BAL.needs, P = BAL.people;
const memo = new WeakMap();
const s = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const PEOPLE = (n) => s(n, 'person', 'people');

export function needs(state) {
  const had = memo.get(state);
  if (had && state.rev != null && had.rev === state.rev) return had.list;
  const r = reckon(state), can = canDo(state), list = [];
  const add = (id, name, have, want, level, line, more, build, hands = false) => list.push({ id, name, have: Math.floor(have), want: Math.ceil(want), share: Math.max(0, Math.min(1, want ? have / want / N.full : 1)), level, line, more: level === 'good' ? '' : more, build, hands: level !== 'good' && hands });

  for (const [id, name, feeds, type] of [['food', 'Food', 'Food', 'hydroponics'], ['water', 'Water', 'Water', 'water_reclaimer']]) {
    const { made, used } = r[id], short = made < used, have = short ? made : can[id], dark = short && [...r.dark].some((n) => state.silo.rooms[n].type === type), hands = r[id].could >= (short ? used : used * N.spare);
    add(id, name, have, used, short ? 'short' : have < used * N.spare ? 'tight' : 'good', `${feeds} for ${Math.floor(have)}. You have ${PEOPLE(used)}.`,
      !short ? hands ? `Just enough. ${NOBODY}` : 'Not much to spare for anybody new.' : dark ? `There is no power for the ${getRoom(type).name}. ${whatNext(state, id)}` : hands ? 'There are not enough people to work there.' : whatNext(state, id), [dark ? 'generator_hall' : type], hands);
  }
  const dark = r.power.made < r.power.used, power = dark ? r.power.made : can.power, hands = r.power.could >= r.power.used + (dark ? 0 : N.powerLow);
  add('power', 'Power', power, r.power.used, dark ? 'short' : power < r.power.used + N.powerLow ? 'tight' : 'good',
    `Power for ${Math.floor(power)}. ${r.power.used} of it is used.`, r.dark.size ? `${s(r.dark.size, 'floor')} ${r.dark.size === 1 ? 'is' : 'are'} dark.` : hands ? `Just enough. ${NOBODY}` : 'The next places you build may stay dark.', ['generator_hall'], hands);
  if (Object.values(state.silo.rooms).some((x) => x.type === 'barracks') || state.raids.coming || state.raids.count) {
    const h = hold(state), seen = state.raids.coming || state.raids.count, home = squadsHome(state).length, help = whatHelps(state);
    // Until the first raiders have been seen it is no alarm: a new Barracks takes a part of the day to fill. Nor is it on the evening they were beaten: more will come next time, and that is for tomorrow.
    const beaten = state.raids.row > 0 && state.raids.next === state.clock.day + BAL.raids.every, level = h.tone === 'good' ? 'good' : h.tone === 'close' || !seen || beaten ? 'tight' : 'short';
    list.push({ id: 'safety', name: 'Safety', have: Math.round(h.share * 100), want: 100, share: h.share, level, line: h.words, more: level === 'good' ? '' : safer(state, home, help), build: ['barracks'], hands: squads(state).length > 0 && !help.some((x) => x.act.kind === 'barracks' && !x.act.floor), hold: h, help }); // when one more Barracks is not among what helps, there are enough of them
  }
  const under = underWay(state);
  for (const n of list) {
    const help = under.map((x) => ({ floor: x.floor, adds: ADDS[n.id]?.(state, x) || 0 })).filter((x) => x.adds > 0), have = help.reduce((k, x) => k + x.adds, n.have);
    const want = n.want + (n.id === 'power' ? under.reduce((k, x) => k + powerFor(x), 0) : 0);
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

/** Homes, as a sentence: nobody new can come without a bed, and no baby is born. */
export function bedsLeft(state) {
  const r = reckon(state), free = Math.max(0, r.freeBeds);
  return { beds: r.beds, free, line: r.freeBeds < 0 ? `${PEOPLE(-r.freeBeds)} ${r.freeBeds === -1 ? 'has' : 'have'} nowhere to sleep.` : free ? `${s(r.beds, 'bed')}, and ${free} of them free.` : `${s(r.beds, 'bed')}, and none of them free.` };
}

export const underWay = (state, type = null) => [...Object.values(state.silo.rooms).filter((x) => isBusy(state, x)).map((x) => ({ ...x, in: x.busyUntil - state.clock.cycle })), ...[state.silo.digging].filter(Boolean).map((d) => ({ floor: d.floor, type: d.to, rank: 1, in: d.until - state.clock.cycle }))]
  .filter((x) => !type || x.type === type).sort((a, b) => a.in - b.in);
export function readyWhen(state, x) {
  const at = state.clock.shift + (x.in ?? Infinity), parts = TIME.cyclesPerDay;
  return at < parts ? (at >= 2 ? 'this evening' : 'this afternoon') : at < 2 * parts ? 'tomorrow' : 'soon';
}
/** What one of them will add to a bar. */
const makes = (what) => (state, x) => (getRoom(x.type).makes === what ? fullMakes(state, x.type, x.rank) : 0);
const ADDS = { food: makes('food'), water: makes('water'), power: makes('power') };

/** What comes of going without, and how soon: "In 2 days some will leave." */
function whatNext(state, key) {
  const patience = (BAL.difficulty[state.meta.difficulty] || BAL.difficulty.standard).short;
  const d = state.short[key] ? state.clock.day - state.short[key] : 0, left = (n) => Math.ceil(n * patience) - d, inDays = (n) => (n <= 1 ? 'Tomorrow' : `In ${n} days`);
  if (left(P.leaveFrom) > 0) return `${inDays(left(P.leaveFrom))} some will leave.`;
  if (left(P.dieFrom) > 0) return `People are leaving. ${inDays(left(P.dieFrom))} somebody will die.`;
  return 'People are leaving, and dying of it.';
}

/** The one people want most, of `list`: {…need} or null when nothing is short or tight. */
export function mostWanted(state, list = needs(state)) {
  const rank = { food: 0, water: 0, power: 1, safety: 2 };
  const pick = (level) => list.filter((n) => n.level === level).sort((a, b) => rank[a.id] - rank[b.id] || a.share - b.share)[0];
  return pick('short') || pick('tight') || null;
}

/** The two numbers that answer "will we make it": {people, room, by}. `by` is the need that sets the second one. */
export function roomFor(state) {
  const r = reckon(state), can = canDo(state), feeds = canFeed(state);
  return { people: r.people, room: Math.min(r.beds, feeds), by: r.beds <= feeds ? 'homes' : can.food <= can.water ? 'food' : 'water' };
}
