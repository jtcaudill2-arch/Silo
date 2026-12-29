/**
 * groups.js: who comes to live here from outside. One or two walk in every day
 * by themselves. And every few days a whole group stands at the Gate, with
 * their children and their bags. They wait two days for beds: the player lets
 * them in, as far as there are any, and has until then to build more.
 */
import { BAL, TIME } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getRoom, TALENTS } from '../data/rooms.js';
import { reckon, canCome, placesIn, inUse, anyRunning, isShort } from './reckon.js';
import { canFeed } from './hands.js';
import { moodOf } from './comfort.js';
import { makeGroup, isChild, nameOf, legendHere, firstNames, makePerson } from './people.js';

const P = BAL.people, G = P.group;

/** Why nobody even comes to the Gate, or ''. */
export function nobodyComes(state) {
  if (reckon(state).people >= P.full) return `${P.full} people are as many as one silo can look after.`;
  if (isShort(state, 'food')) return 'Nobody new comes while food is short.';
  if (isShort(state, 'water')) return 'Nobody new comes while water is short.';
  if (moodOf(state).word === 'Unhappy') return 'Nobody new comes. They have heard that people are not happy here.';
  return '';
}
const noBeds = (state) => reckon(state).freeBeds <= 0;

/** What somebody new is likely to be good at: each trade as often as people are, and more where jobs are open. */
function trades(state) {
  const open = {}, all = Object.values(state.silo.rooms).filter((r) => inUse(state, r) && placesIn(r));
  let sum = 0;
  for (const r of all) { const t = getRoom(r.type).talent, n = placesIn(r) - r.staff.filter((id) => state.people[id]?.talent === t).length; open[t] = (open[t] || 0) + n; sum += n; }
  const total = Object.values(P.trades).reduce((a, b) => a + b, 0);
  return (rng) => rng.weighted(Object.keys(TALENTS), (t) => P.trades[t] / total + (sum ? P.wanted * (open[t] || 0) / sum : 0));
}
const starsOf = (state) => (rng) => Math.min(5, rng.weighted(P.visitorStars, (x) => x[1])[0] + (legendHere(state, 'voice') ? 1 : 0));

/** Who of them could go into `n` beds: whole families, in the order they stand there, and whoever still fits. */
function asMany(people, n) {
  const families = [];
  for (const p of people) {
    const last = families.at(-1);
    if (last && (isChild(p) || last.some((q) => q.bonds[p.id] === 'partner'))) last.push(p); else families.push([p]);
  }
  return families.filter((f) => f.length <= n && ((n -= f.length), true)).flat();
}

/** Whoever is waiting: {…group, children, adults, good: [[trade, how many]], beds, now: how many could come in, left: parts of a day} or null. */
export function waiting(state) {
  const g = state.group;
  if (!g) return null;
  const good = new Map(), r = reckon(state), beds = canCome(state);
  for (const p of g.people) if (!isChild(p)) good.set(p.talent, (good.get(p.talent) || 0) + 1);
  return { ...g, children: g.people.filter(isChild).length, adults: g.people.filter((p) => !isChild(p)).length, good: [...good].sort((a, b) => b[1] - a[1]), beds, now: asMany(g.people, beds).length, left: Math.max(0, g.until - state.clock.cycle), feeds: canFeed(state) >= Math.min(P.full, r.people + g.people.length) };
}

/** Let them in: all of them, or as many as there are beds for. The others go on waiting. */
export function welcome(state) {
  const g = state.group, no = (why) => ({ ok: false, cost: 0, why, actions: [], who: [] });
  if (!g) return no('Nobody is there.');
  const beds = canCome(state), who = asMany(g.people, beds);
  if (!who.length) return no(reckon(state).people >= P.full ? 'The silo is full.' : beds ? 'There are not enough beds for a whole family yet.' : 'There are no beds for them yet.');
  const rest = g.people.filter((p) => !who.includes(p));
  const how = g.from === 'asleep' ? `Was asleep on level ${g.floor}.` : 'Came to the Gate with the others.';
  return { ok: true, cost: 0, why: '', who, rest: rest.length, actions: [{ type: 'JOIN', people: who, how }, { type: 'GROUP', group: rest.length ? { ...g, people: rest } : null }] };
}
export const turnAway = (state) => ({ ok: !!state.group, cost: 0, why: '', actions: [{ type: 'GROUP', group: null }] });

const every = (state) => (anyRunning(state, 'radio_room') ? G.radio : state.clock.day < G.early ? G.every[0] : G.every[1]);
/** Parts of a day until the next group, or null: they come in the morning, and not while raiders are on their way. */
export const groupNext = (state) => (state.group || state.raids.coming || nobodyComes(state) || state.flags.groupAt == null ? null : (Math.max(state.clock.day + 1, state.flags.groupAt + every(state)) - state.clock.day) * TIME.cyclesPerDay - state.clock.shift);

/** A group comes, or has waited long enough: whoever there is a bed for comes in, and the rest go on. */
export function groups(state) {
  const { cycle, day, shift } = state.clock, g = state.group;
  if (g) {
    if (cycle < g.until) return null;
    const w = welcome(state), left = g.people.length - (w.ok ? w.who.length : 0);
    return { actions: [...w.actions, { type: 'GROUP', group: null }], news: [{ kind: 'group', tone: left ? 'close' : 'good', who: (w.who || []).slice(0, 3).map((p) => p.id), text: `${w.ok ? `${w.who.length} of them came in. ` : ''}${left ? `${left} went on. There were no beds for them.` : ''}`.trim() }] };
  }
  const come = (count, from, floor = 0) => {
    const people = makeGroup(state, streamFor(state.meta.seed, 'group', cycle), count, { talentOf: trades(state), starsOf: starsOf(state) });
    return { type: 'GROUP', group: { id: cycle, from, floor, since: cycle, until: cycle + G.waits, people } };
  };
  const n = reckon(state).people, down = n < P.full && state.silo.floors.find((f) => f.asleep > 0 && f.open && !f.lodgers);
  if (down) return { actions: [come(down.asleep, 'asleep', down.n)], news: [{ kind: 'group', tone: 'good', who: [], text: `${down.asleep} people were asleep on level ${down.n}. They need beds.` }] };
  const first = state.flags.groupAt == null;
  if (nobodyComes(state) || state.raids.coming || (first ? cycle < TIME.cyclesPerDay - 1 : shift !== 0 || day - state.flags.groupAt < every(state))) return null;
  const rng = streamFor(state.meta.seed, 'group size', cycle), many = (G.base + n * G.share) * (moodOf(state).word === 'Happy' ? G.happy : 1);
  const count = Math.min(P.full - n, Math.max(G.least, Math.min(G.most, Math.round(many * rng.float(...G.spread)))));
  return { actions: [come(count, 'outside'), { type: 'FLAG', flags: { groupAt: day } }], news: [{ kind: 'group', tone: 'good', who: [], text: count === 1 ? 'Somebody is at the Gate, with a bag.' : `${count} people are at the Gate, with their bags.` }] };
}

/** One or two who walk in by themselves, all day long. */
export function walkIns(state) {
  if (!state.guide.done || nobodyComes(state) || noBeds(state)) return null;
  const { cycle } = state.clock, rng = streamFor(state.meta.seed, 'walk', cycle);
  const a = P.walkIn.base * (moodOf(state).word === 'Happy' ? P.walkIn.happy : 1) / TIME.cyclesPerDay;
  const n = Math.min(canCome(state), Math.floor(a) + (rng.chance(a % 1) ? 1 : 0));
  if (n <= 0) return null;
  const talent = trades(state), stars = starsOf(state), taken = firstNames(state), out = [];
  for (let i = 0; i < n; i++) { const p = makePerson(rng, state.nextPerson + i, { age: rng.float(...P.visitorAge), day: state.clock.day, taken, talent: talent(rng), stars: stars(rng) }); taken.add(p.firstName); out.push(p); }
  return { actions: [{ type: 'JOIN', people: out, how: 'Came to the Gate and asked if there was a bed.' }], news: [{ kind: 'visitor', tone: 'good', who: out.map((p) => p.id), text: n === 1 ? `${nameOf(out[0])} has moved in.` : `${n} more people have moved in.` }] };
}
