/**
 * groups.js: who comes to live here from outside. Now and then somebody walks in
 * by themselves, more often into a happy silo. And every few days a whole group stands at the Gate, with
 * their children and their bags. People of another silo (sim/guests.js) come
 * as well, and not in place of those: whoever is asked, or walks home with a
 * squad, would else bring nobody. With a bed for each of them they walk in by
 * themselves in the next part of the day. Else they wait two days for beds, and
 * up to two more while Homes are being built: the player may let as many in as
 * there are beds for.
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
import { canFeed } from './hands.js';
import { moodOf } from './comfort.js';
import { raidToday } from './raids.js';
import { due, stayHome } from './guests.js';
import { low } from './fights.js';
import { makeGroup, isChild, nameOf, legendHere, firstNames, call, makePerson } from './people.js';

const P = BAL.people, G = P.group;

/** Why nobody even comes to the Gate, or ''. */
export function nobodyComes(state) {
  if (isFull(state)) return `${P.full} people are as many as one silo can look after. ${P.young} of the places are for children.`;
  if (isShort(state, 'food')) return 'Nobody new comes while food is short.';
  if (isShort(state, 'water')) return 'Nobody new comes while water is short.';
  if (moodOf(state).word === 'Unhappy') return 'Nobody new comes. They have heard that people are not happy here.';
  return '';
}
const noBeds = (state) => reckon(state).freeBeds <= 0;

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
function families(people) {
  const families = [];
  for (const p of people) {
    const last = families.at(-1);
    if (last && (isChild(p) || last.some((q) => q.bonds[p.id] === 'partner'))) last.push(p); else families.push([p]);
  }
  return families;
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

/** There would be enough to eat and drink with all of them here. */
const feeds = (state, g) => canFeed(state) >= Math.min(P.full, reckon(state).people + g.people.length);
/** Whoever is waiting: {…group, children, adults, good: [[trade, how many]], beds, now: how many could come in, left: parts of a day, coming: beds that are being built, feeds} or null. */
export function waiting(state) {
  const g = state.group;
  if (!g) return null;
  const good = new Map(), beds = canCome(state);
  for (const p of g.people) if (!isChild(p)) good.set(p.talent, (good.get(p.talent) || 0) + 1);
  return { ...g, children: g.people.filter(isChild).length, adults: g.people.filter((p) => !isChild(p)).length, good: [...good].sort((a, b) => b[1] - a[1]), beds, now: asMany(g.people, beds).length, left: Math.max(0, g.until - state.clock.cycle), coming: bedsComing(state), feeds: feeds(state, g) };
}

/** Let them in: all of them, or as many as there are beds for. The others go on waiting. */
export function welcome(state) {
  const g = state.group, no = (why) => ({ ok: false, cost: 0, why, actions: [], who: [] });
  if (!g) return no('Nobody is there.');
  const beds = canCome(state), who = asMany(g.people, beds);
  if (!who.length) return no(isFull(state) ? 'The silo is full.' : beds ? 'There are not enough beds for a whole family yet.' : 'There are no beds for them yet.');
  const rest = g.people.filter((p) => !who.includes(p)), { somebody: one, kin, ...others } = g, still = (x) => x && rest.some((p) => p.id === x.id); // whoever was worth a name may be in by now
  const how = g.from === 'asleep' ? `Was asleep on level ${g.floor}.` : g.silo ? `Came from ${theSilo(g.silo)}${g.from === 'train' ? ' on the train' : ''}.` : 'Came to the Gate with the others.';
  // Somebody's cousin finds them.
  const cousin = g.kin && who.find((p) => p.id === g.kin.id), of = cousin && state.people[g.kin.of];
  const found = of ? [{ type: 'BOND', a: of.id, b: cousin.id, kind: 'friend' }, { type: 'NOTE', who: of.id, text: `${cousin.firstName}, a cousin, came from ${theSilo(g.silo)} to live here.` }] : [];
  return { ok: true, cost: 0, why: '', who, rest: rest.length, actions: [{ type: 'JOIN', people: who, how }, ...found, { type: 'GROUP', group: rest.length ? { ...others, people: rest, ...(still(one) ? { somebody: one } : {}), ...(still(kin) ? { kin } : {}) } : null }] };
}
/** People of another silo go home again: `home`. */
export const turnAway = (state) => ({ ok: !!state.group, cost: 0, why: state.group ? '' : 'Nobody is there.', home: !!state.group?.silo, actions: [stayHome(state, state.group?.silo, state.group?.people.length), { type: 'GROUP', group: null }].filter(Boolean) });

const every = (state) => G.every[state.clock.day < G.early ? 0 : 1];
/** Parts of a day until the next group, or null: they come in the morning, and not while raiders are on their way. */
export const groupNext = (state) => (state.group || raidToday(state) || nobodyComes(state) || state.flags.groupAt == null ? null : (Math.max(state.clock.day + 1, state.flags.groupAt + every(state)) - state.clock.day) * TIME.cyclesPerDay - state.clock.shift);

/** Why they went on, in two or three words that are true: there may be beds that nobody new wants. */
const noBedFor = (state) => (roomLeft(state) < Math.min(state.group.people.length, reckon(state).freeBeds) ? 'The silo is full.' : reckon(state).wasted ? 'No quiet bed was free.' : 'There were no beds for them.');
/** A group comes; or there are beds for all of it by now; or it has waited long enough: then whoever there is a bed for comes in, and the rest go on. */
export function groups(state) {
  const { cycle, day, shift } = state.clock, g = state.group;
  if (g) {
    const w = welcome(state), left = g.people.length - (w.ok ? w.who.length : 0), n = g.people.length;
    if (!left && cycle > g.since && feeds(state, g)) return { actions: w.actions, news: [{ kind: 'group', tone: 'good', who: w.who.slice(0, 3).map((p) => p.id), text: n === 1 ? `${nameOf(g.people[0])} has moved in.` : `The ${n} people ${g.silo ? `from ${theSilo(g.silo)}` : g.from === 'asleep' ? `from level ${g.floor}` : 'at the Gate'} have moved in.` }] };
    if (cycle < g.until) return null;
    // Homes are being built for them. They wait for those, but not for ever.
    const { beds, parts } = bedsComing(state), last = g.since + G.waits + G.longer;
    if (left && beds && cycle < last && !isFull(state)) return { actions: [{ type: 'GROUP', group: { ...g, until: Math.min(last, cycle + parts) } }] };
    return { actions: [...w.actions, stayHome(state, g.silo, left), { type: 'GROUP', group: null }].filter(Boolean), news: [{ kind: 'group', tone: left ? 'close' : 'good', who: (w.who || []).slice(0, 3).map((p) => p.id), text: `${w.ok ? `${w.who.length} of them came in. ` : ''}${left ? `${left} went ${g.silo ? 'home again' : 'on'}. ${noBedFor(state)}` : ''}`.trim() }] };
  }
  const come = (count, from, { floor = 0, silo = null, kin = null } = {}) => {
    const rng = streamFor(state.meta.seed, 'group', cycle), of = kin && state.people[kin], people = makeGroup(state, rng, of ? count - 1 : count, { talentOf: trades(state), starsOf: starsOf(state), came: silo }), more = {};
    if (of) {
      const taken = firstNames(state); for (const p of people) call(taken, p);
      const one = makePerson(rng, state.nextPerson + people.length, { age: Math.max(18, Math.min(60, of.age + rng.float(-9, 9))), lastName: of.lastName, day, taken, came: silo, talent: trades(state)(rng), stars: starsOf(state)(rng) });
      people.unshift(one); // the first bed is theirs
      Object.assign(more, { kin: { id: one.id, of: of.id }, somebody: { id: one.id, text: count > 1 ? `One of them is ${nameOf(one)}, a cousin of ${of.firstName}.` : `${nameOf(one)} is at the Gate, a cousin of ${of.firstName} from ${theSilo(silo)}.` } });
    } else if (silo && count > 1 && (!state.flags.somebody || rng.chance(G.somebody))) more.somebody = somebody(state, rng, people);
    return { type: 'GROUP', group: { id: cycle, from, floor, silo, since: cycle, until: cycle + G.waits, people, ...more } };
  };
  const n = reckon(state).people, down = !isFull(state) && state.silo.floors.find((f) => f.asleep > 0 && f.open && !f.lodgers);
  if (down) return { actions: [come(down.asleep, 'asleep', { floor: down.n })], news: [{ kind: 'group', tone: 'good', who: [], text: `${down.asleep} people were asleep on level ${down.n}. They need beds.` }] };
  // Whoever comes from another silo. The days until the next ordinary ones are counted on as if nobody had.
  const guests = !raidToday(state) && due(state), some = guests && Math.min(guests.count, roomLeft(state)), from = guests && theSilo(guests.silo);
  if (guests && some <= 0) return { actions: [{ type: 'GUESTS', drop: guests.id }, stayHome(state, guests.silo, guests.count)].filter(Boolean), news: [{ kind: 'group', tone: 'close', who: [], silo: guests.silo, text: `${guests.count === 1 ? 'One person' : `${guests.count} people`} went home to ${from}. ${P.full} is as many as one silo can look after.` }] };
  if (guests) {
    const it = come(some, guests.from, { silo: guests.silo, kin: guests.kin }), late = guests.count - some, train = guests.from === 'train', are = some === 1 ? 'One person' : `${some} people`, who = it.group.somebody?.text || '';
    const said = it.group.kin && some === 1 ? '' : train ? (guests.at === day ? '' : `${are} from the train ${some === 1 ? 'is' : 'are'} at the Gate.`) : guests.from === 'raid' ? `${are} from ${from} walked home with your ${guests.many ? 'squads' : 'squad'}.` : `${are} from ${from} ${some === 1 ? 'is' : 'are'} at the Gate. They heard you on the radio.`;
    const text = [said, who].filter(Boolean).join(' '); // what the news of the train has just said is not said again
    return {
      actions: [it, { type: 'GUESTS', drop: guests.id }, stayHome(state, guests.silo, late), who && { type: 'FLAG', flags: { somebody: day } }].filter(Boolean),
      news: text ? [{ kind: 'group', tone: 'good', who: [], silo: guests.silo, text }] : [],
    };
  }
  const first = state.flags.groupAt == null, turn = first ? day : state.flags.groupAt + every(state); // the day it is theirs
  if (nobodyComes(state) || raidToday(state) || (first ? cycle < TIME.cyclesPerDay - 1 : shift !== 0 || day < turn)) return null;
  const rng = streamFor(state.meta.seed, 'group size', cycle), many = (G.base + n * G.share) * (moodOf(state).word === 'Happy' ? G.happy : 1);
  const count = Math.min(roomLeft(state), Math.max(G.least, Math.min(G.most, Math.round(many * rng.float(...G.spread)))));
  return { actions: [come(count, 'outside'), { type: 'FLAG', flags: { groupAt: Math.max(turn, day - BAL.silos.guests.held) } }], news: [{ kind: 'group', tone: 'good', who: [], text: count === 1 ? 'Somebody is at the Gate, with a bag.' : `${count} people are at the Gate, with their bags.` }] };
}

/** Who walks in by themselves, now and then, at any hour. */
export function walkIns(state) {
  if (!state.guide.done || state.group || nobodyComes(state) || noBeds(state)) return null; // whoever is waiting at the Gate has the first bed
  const { cycle } = state.clock, rng = streamFor(state.meta.seed, 'walk', cycle);
  const a = P.walkIn.base * (moodOf(state).word === 'Happy' ? P.walkIn.happy : 1) / TIME.cyclesPerDay;
  const n = Math.min(canCome(state), Math.floor(a) + (rng.chance(a % 1) ? 1 : 0));
  if (n <= 0) return null;
  const talent = trades(state), stars = starsOf(state), taken = firstNames(state), out = [];
  for (let i = 0; i < n; i++) { const p = makePerson(rng, state.nextPerson + i, { age: rng.float(...P.visitorAge), day: state.clock.day, taken, talent: talent(rng), stars: stars(rng) }); call(taken, p); out.push(p); }
  return { actions: [{ type: 'JOIN', people: out, how: 'Came to the Gate and asked if there was a bed.' }], news: [{ kind: 'visitor', tone: 'good', who: out.map((p) => p.id), text: n === 1 ? `${nameOf(out[0])} has moved in.` : `${n} more people have moved in.` }] };
}
