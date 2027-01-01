/**
 * groups.js: who comes to live here from outside. Every few days a group stands
 * at the Gate, with their children and their bags. Nobody comes in without a yes:
 * the player opens the doors to all of them, or to as many as there are beds
 * for, whole families, or lets them go on. Nobody minds a no. Without an answer
 * they go on by themselves.
 *
 * People of another silo (sim/guests.js) stand there in the same way, and wait
 * longer. The days until the next ordinary group are counted from whoever came
 * last, but for those who came home with a squad.
 *
 * Now and then one of those from another silo is somebody: `group.somebody` is
 * {id, text}, and the news says it.
 */
import { BAL, TIME } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getRoom, TALENTS } from '../data/rooms.js';
import { reckon, canCome, roomLeft, isFull, bedsComing, placesIn, inUse, isShort } from './reckon.js';
import { theSilo } from '../data/silos.js';
import { theFamily } from '../data/names.js';
import { canDo } from './hands.js';
import { moodOf } from './comfort.js';
import { raidToday } from './raids.js';
import { due, stayHome } from './guests.js';
import { low } from './fights.js';
import { makeGroup, isChild, isOld, nameOf, legendHere, firstNames, call, makePerson } from './people.js';

const P = BAL.people, G = P.group;

/** Why nobody even comes to the Gate, or ''. */
export function nobodyComes(state) {
  if (isFull(state)) return `${P.full} people are as many as one silo can look after, and the last ${P.keep} places are for children.`;
  if (isShort(state, 'food')) return 'Nobody new comes while food is short.';
  if (isShort(state, 'water')) return 'Nobody new comes while water is short.';
  return '';
}
/** Parts of a day they wait at the Gate. */
export const staysFor = (from) => (from === 'outside' ? G.waits : G.guestsWait);

/** Jobs that nobody of that trade has yet: {open: {trade: how many}, sum}. */
function openTo(state) {
  const open = {}, all = Object.values(state.silo.rooms).filter((r) => inUse(state, r) && placesIn(r));
  let sum = 0;
  for (const r of all) { const t = getRoom(r.type).talent, n = placesIn(r) - r.staff.filter((id) => state.people[id]?.talent === t).length; open[t] = (open[t] || 0) + n; sum += n; }
  return { open, sum };
}
/** What somebody new is likely to be good at: each trade as often as people are, and more where jobs are open. */
function trades(state) {
  const { open, sum } = openTo(state), total = Object.values(P.trades).reduce((a, b) => a + b, 0);
  return (rng) => rng.weighted(Object.keys(TALENTS), (t) => P.trades[t] / total + (sum ? P.wanted * (open[t] || 0) / sum : 0));
}
const starsOf = (state) => (rng) => Math.min(5, rng.weighted(P.visitorStars, (x) => x[1])[0] + (legendHere(state, 'voice') ? 1 : 0));

/** Who belongs together, in the order they stand there. */
export function families(people) {
  const out = [];
  for (const p of people) {
    const last = out.at(-1);
    if (last && (isChild(p) || last.some((q) => q.bonds[p.id] === 'partner'))) last.push(p); else out.push([p]);
  }
  return out;
}
/** Who of them could go into `n` beds: whole families, in the order they stand there, and whoever still fits. */
const asMany = (people, n) => families(people).filter((f) => f.length <= n && ((n -= f.length), true)).flat();

/** Somebody worth a name among people from another silo: a big family, or a good one at whatever the silo is shortest of. {id, text} */
function somebody(state, rng, people) {
  const big = families(people).filter((f) => f.length > 3 && f.every((p) => p.lastName === f[0].lastName)).sort((a, b) => b.length - a.length)[0];
  if (big && rng.chance(G.family)) return { id: big[0].id, text: `${theFamily(big[0].lastName)} are among them, all ${big.length} of them.` };
  const p = rng.pick(people.filter((x) => !isChild(x))), { open } = openTo(state), talent = Object.keys(TALENTS).sort((a, b) => (open[b] || 0) - (open[a] || 0))[0];
  if (!p) return null;
  Object.assign(p, { talent: open[talent] > 0 ? talent : p.talent, stars: Math.max(p.stars, G.somebodyStars) });
  return { id: p.id, text: `One of them is ${nameOf(p)}: ${low(TALENTS[p.talent].good)}, ${p.stars} stars.` };
}

/**
 * Whoever is waiting: {…group, adults, children, old, families: how many come with children, educated, good: [[trade, how many]],
 *  beds: how many more could sleep here, now: how many of them could come in, whole families, left: parts of a day until they go on,
 *  coming: beds that are on their way} or null.
 */
export function waiting(state) {
  const g = state.group;
  if (!g) return null;
  const good = new Map(), beds = canCome(state), grown = g.people.filter((p) => !isChild(p));
  for (const p of grown) if (!isOld(p)) good.set(p.talent, (good.get(p.talent) || 0) + 1);
  return {
    ...g, adults: grown.length, children: g.people.length - grown.length, old: grown.filter(isOld).length, families: families(g.people).filter((f) => f.some(isChild)).length, educated: grown.filter((p) => p.educated).length,
    good: [...good].sort((a, b) => b[1] - a[1]), beds, now: asMany(g.people, beds).length, left: Math.max(0, g.until - state.clock.cycle), coming: bedsComing(state),
  };
}
/**
 * With `n` more people: {people, beds, food, water}: how many there would be, and for how many there is enough of each
 * once those of them who can have gone to work. It is never a no: too little food is said, and is the player's to decide.
 */
export function withMore(state, n) {
  const r = reckon(state), can = canDo(state, n);
  return { people: r.people + n, beds: r.beds, food: Math.floor(can.food), water: Math.floor(can.water) };
}

/** Open the doors: to all of them, or to as many as there are beds for, whole families. The others go on waiting. */
export function welcome(state) {
  const g = state.group, no = (why) => ({ ok: false, cost: 0, why, actions: [], who: [] });
  if (!g) return no('Nobody is there.');
  const beds = canCome(state), who = asMany(g.people, beds);
  if (!who.length) return no(isFull(state) ? 'The silo is full.' : beds ? 'There are not enough beds for a whole family yet.' : 'There are no beds for them yet.');
  const rest = g.people.filter((p) => !who.includes(p)), { somebody: one, kin, ...others } = g, still = (x) => x && rest.some((p) => p.id === x.id); // whoever was worth a name may be in by now
  const how = g.silo ? `Came from ${theSilo(g.silo)}${g.from === 'train' ? ' on the train' : ''}.` : 'Came to the Gate with the others.';
  // Somebody's cousin finds them.
  const cousin = g.kin && who.find((p) => p.id === g.kin.id), of = cousin && state.people[g.kin.of];
  const found = of ? [{ type: 'BOND', a: of.id, b: cousin.id, kind: 'friend' }, { type: 'NOTE', who: of.id, text: `${cousin.firstName}, a cousin, came from ${theSilo(g.silo)} to live here.` }] : [];
  return { ok: true, cost: 0, why: '', who, rest: rest.length, actions: [{ type: 'JOIN', people: who, how }, ...found, { type: 'GROUP', group: rest.length ? { ...others, people: rest, ...(still(one) ? { somebody: one } : {}), ...(still(kin) ? { kin } : {}) } : null }] };
}
/** Not this time. People of another silo go home again: `home`. */
export const turnAway = (state) => ({ ok: !!state.group, cost: 0, why: state.group ? '' : 'Nobody is there.', home: !!state.group?.silo, actions: [stayHome(state, state.group?.silo, state.group?.people.length), { type: 'GROUP', group: null }].filter(Boolean) });

/**
 * The same people again, as they stood there: for the player who did not mean
 * to send them away. Only for as long as they would have waited, and while
 * nobody else has come. `g` is state.group as it was.
 */
export function callBack(state, g) {
  const no = (why) => ({ ok: false, cost: 0, why, actions: [] });
  if (state.group) return no('Somebody else is at the Gate.');
  if (!g || state.clock.cycle >= g.until) return no('They are too far away.');
  // And whoever of them has a friend in here already, from those who came in first.
  const friends = Object.values(state.people).map((p) => [p, g.people.filter((q) => q.bonds[p.id])]).filter(([, of]) => of.length).map(([p, of]) => ({ type: 'PERSON', id: p.id, patch: { bonds: { ...p.bonds, ...Object.fromEntries(of.map((q) => [q.id, q.bonds[p.id]])) } } }));
  return { ok: true, cost: 0, why: '', actions: [g.silo ? { type: 'SILO', id: g.silo, patch: { gone: state.silos[g.silo].gone + g.people.length } } : null, { type: 'GROUP', group: g }, ...friends].filter(Boolean) };
}

const every = (state) => G.every[state.clock.day < G.early ? 0 : 1];
/** How many an ordinary group is, more or less: word gets round whether people are happy here. */
export function usualGroup(state) {
  const { value, word } = moodOf(state), k = word === 'Happy' ? (value >= BAL.comfort.lovely ? 3 : 2) : word === 'Fine' ? 1 : 0;
  return Math.max(G.least, Math.min(G.most, (G.base + reckon(state).people * G.share) * G.word[k]));
}
/** The morning on which the next ordinary group may come. */
function turn(state) { const at = state.flags.groupAt, [first, second] = G.first; return !at ? first : at < second ? Math.max(at + 1, second) : at + every(state); }
/** Parts of a day until the next group, or null: they come in the morning, and not while raiders are on their way. */
export const groupNext = (state) => (state.group || raidToday(state) || nobodyComes(state) ? null : (Math.max(state.clock.day + 1, turn(state)) - state.clock.day) * TIME.cyclesPerDay - state.clock.shift);

/** A group comes; or it has waited long enough, and goes on. */
export function groups(state) {
  const { cycle, day, shift } = state.clock, g = state.group;
  if (g) {
    if (cycle < g.until) return null;
    const n = g.people.length, who = n === 1 ? nameOf(g.people[0]) : `The ${n} people at the Gate`, went = n === 1 ? 'has' : 'have';
    return { actions: [stayHome(state, g.silo, n), { type: 'GROUP', group: null }].filter(Boolean), news: [{ kind: 'group', tone: 'close', who: [], text: g.silo ? `${who} ${went} gone home to ${theSilo(g.silo)}.` : `${who} ${went} gone on. Others will come.` }] };
  }
  const come = (count, from, { silo = null, kin = null } = {}) => {
    const rng = streamFor(state.meta.seed, 'group', cycle), of = kin && state.people[kin], people = makeGroup(state, rng, of ? count - 1 : count, { talentOf: trades(state), starsOf: starsOf(state), came: silo }), more = {};
    if (of) {
      const taken = firstNames(state); for (const p of people) call(taken, p);
      const one = makePerson(rng, state.nextPerson + people.length, { age: Math.max(18, Math.min(60, of.age + rng.float(-9, 9))), lastName: of.lastName, day, taken, came: silo, talent: trades(state)(rng), stars: starsOf(state)(rng) });
      people.unshift(one); // the first bed is theirs
      Object.assign(more, { kin: { id: one.id, of: of.id }, somebody: { id: one.id, text: count > 1 ? `One of them is ${nameOf(one)}, a cousin of ${of.firstName}.` : `${nameOf(one)} is at the Gate, a cousin of ${of.firstName} from ${theSilo(silo)}.` } });
    } else if (silo && count > 1 && (!state.flags.somebody || rng.chance(G.somebody))) more.somebody = somebody(state, rng, people);
    return { type: 'GROUP', group: { id: cycle, from, silo, since: cycle, until: cycle + staysFor(from), people, ...more } };
  };
  // Whoever comes from another silo. The next ordinary group is counted from them, but for those who walked home with a squad: they are few, and nobody should have fewer people for winning.
  const guests = !raidToday(state) && due(state), some = guests && Math.min(guests.count, roomLeft(state)), from = guests && theSilo(guests.silo);
  if (guests && some <= 0) return { actions: [{ type: 'GUESTS', drop: guests.id }, stayHome(state, guests.silo, guests.count)].filter(Boolean), news: [{ kind: 'group', tone: 'close', who: [], silo: guests.silo, text: `${guests.count === 1 ? 'One person' : `${guests.count} people`} went home to ${from}. ${P.full} is as many as one silo can look after.` }] };
  if (guests) {
    const it = come(some, guests.from, { silo: guests.silo, kin: guests.kin }), late = guests.count - some, train = guests.from === 'train', are = some === 1 ? 'One person' : `${some} people`, who = it.group.somebody?.text || '';
    const alone = it.group.kin && some === 1, said = train ? (guests.at === day ? '' : `${are} from the train ${some === 1 ? 'is' : 'are'} at the Gate.`) : guests.from === 'raid' ? `${are} from ${from} walked home with your ${guests.many ? 'squads' : 'squad'}.` : `${are} from ${from} ${some === 1 ? 'is' : 'are'} at the Gate. They heard you on the radio.`;
    const text = alone ? who : said && [said, who].filter(Boolean).join(' '); // the train says itself that it is in, and who is on it stands at the Gate
    return {
      actions: [it, { type: 'GUESTS', drop: guests.id }, stayHome(state, guests.silo, late), { type: 'FLAG', flags: { ...(guests.from === 'raid' ? {} : { groupAt: day }), ...(who ? { somebody: day } : {}) } }].filter(Boolean),
      news: text ? [{ kind: 'group', tone: 'good', who: [], silo: guests.silo, text }] : [],
    };
  }
  if (!state.guide.done || shift !== 0 || day < turn(state) || raidToday(state) || nobodyComes(state)) return null;
  const rng = streamFor(state.meta.seed, 'group size', cycle), many = Math.round(usualGroup(state) * rng.float(...G.spread)), count = Math.min(roomLeft(state), Math.max(G.least, Math.min(G.most, many)));
  return { actions: [come(count, 'outside'), { type: 'FLAG', flags: { groupAt: day } }], news: [{ kind: 'group', tone: 'good', who: [], text: count === 1 ? 'Somebody came to the Gate, with a bag.' : `${count} people came to the Gate, with their bags.` }] };
}
