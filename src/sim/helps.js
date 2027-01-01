/**
 * helps.js: what would help most at the Gate, and for what it costs.
 *
 *   whatHelps(state)      at most three, the best first, and none at all from "You would hold." on. Each is
 *                         {what, text, cost, coils, act, share, tone, words, short, late, line}
 *     what   the words for a button: "A Trap beside the door"
 *     text   why, in one sentence
 *     line   the same for the bar at the top: "A Trap beside the door would help most."
 *     share  how full the bar is once it is done, and `tone` and `words` as hold() in gate.js would say them
 *     cost   the scrap it takes before it is there: with opening a floor when none is empty. What one buys later in a new place is not in it
 *     coils  and the coils, for a better Barracks: there are enough of them, or it is not said
 *     short  there is not enough scrap for it yet
 *     late   raiders come this evening and it would not be ready, or not paid for. `share` is then about the ones after them
 *     act    {kind: 'spot', n, thing} | {kind: 'door'} | {kind: 'mend'} | {kind: 'gear', squad, set, make: to be made first, and theirs in the morning}
 *            | {kind: 'barracks', floor: the one to make better, or null for one more} | {kind: 'armory'}: to build one | {kind: 'people', squad} | {kind: 'home', squads: [ids]}: they are out there, and there is nothing to press
 *            `ordered` with it: a Barracks is being built already, so a page need not ask for one more
 *   carryOut(state, act)  the ordinary answer for the first four, null for the others: those have screens of their own
 *
 * Nothing is guessed. Each is tried on a silo that is the same but for that, with
 * the same sum as the bar, and what it adds is held against the days of scrap it
 * takes, and those who would stand guard against the work they leave. A better thing that costs ten times as much comes after a good one.
 */
import { BAL, TIME } from '../config/balance.js';
import { kindOf, KINDS } from '../data/enemies.js';
import { SPOTS, GEAR, SETS } from '../data/treasures.js';
import { reckon, placesIn, jobsAt, emptyFloors } from './reckon.js';
import { answer, build, priceOf, floorCost, nextFloor, spareFloor, raise, isOpenTo, has } from './build.js';
import { wouldWork } from './hands.js';
import { staffed } from './spots.js';
import { everybody, canWork, named } from './people.js';
import { squads, squadsBy, squadName, gunFor, upper } from './fights.js';
import { door, better, spotsOf, put, mendAll, hold } from './gate.js';
import { free, give, make, gearOf } from './gear.js';
import { rightFor } from './whys.js';
import { underWay } from './needs.js';

const F = BAL.fight;
export const { most: MOST, free: FREE, enough: ENOUGH } = BAL.gate.helps;
const GUARDS = BAL.needs.guards; // there is never more than one Barracks for each so many people on the list
const partsOf = (n) => n / TIME.cyclesPerDay; // so many parts of a day, in days
const memo = new WeakMap();

// ------------------------------------------- the same silo, but for one thing ---

const withSpots = (state, change) => ({ ...state, rev: null, gate: { ...state.gate, spots: state.gate.spots.map((x, n) => change(x, n)) } });
const withDoor = (state, rank) => ({ ...state, rev: null, silo: { ...state.silo, rooms: { ...state.silo.rooms, 1: { ...state.silo.rooms[1], rank } } } });
const withGear = (state, id, patch) => ({ ...state, rev: null, squads: { ...state.squads, [id]: { ...state.squads[id], ...patch } } });
/** Whoever would go to work in a Barracks: those who are good at it and are not in one, then anybody. */
function recruits(state, all) {
  const taken = new Set(all.flatMap((s) => s.who)), list = everybody(state).filter((p) => canWork(p) && !p.pin && !taken.has(p.id)), good = (p) => (p.talent === 'fighting' ? p.stars : 0);
  return [...list.filter(good).sort((a, b) => good(b) - good(a) || a.id - b.id), ...list.filter((p) => !good(p))].slice(0, F.most).map((p) => p.id);
}

/**
 * One more place of a kind: on which floor, the answer with all it costs, in how
 * many days people work in it, and what more there is to say. They start the
 * moment it stands, so what is ordered on the morning of a raid is there in the
 * evening, even when a floor has to be opened for it first.
 */
function newPlace(state, type) {
  const dig = state.silo.digging, [empty] = emptyFloors(state), next = dig ? (dig.floor < BAL.silo.totalFloors ? dig.floor + 1 : null) : nextFloor(state), ready = partsOf(BAL.silo.buildParts);
  if (empty) return { n: empty, more: '', a: build(state, empty, type), days: ready };
  if (next && dig) return { n: next, more: ` Floor ${next} is opened for it, as soon as the crew is free.`, a: answer(state, priceOf(state, type) + floorCost(next, state), '', []), days: partsOf(Math.max(1, dig.until - state.clock.cycle)) + ready };
  if (next) return { n: next, more: ` Floor ${next} is opened for it.`, a: build(state, next, type), days: ready };
  const old = spareFloor(state, type);
  return { n: old, more: ' There is no more room, so it has to go in place of something else.', a: old ? build(state, old, type) : answer(state, 0, 'No room.', []), days: ready };
}

/** Every step there is to take now: {act, cost, coils, all: what it takes until it helps, then: the silo with it, from: the squads who would be there, days until it is so, what, text, line} */
export function steps(state, raid, list) {
  const out = [], kind = raid && kindOf(raid.enemy), against = kind && KINDS[kind].name, now = door(state), spots = spotsOf(state).filter((x) => x.open), all = squads(state);
  const add = (act, a, days, what, text, line, { then = state, from = list, extra = 0 } = {}) => { const coils = a.coils || 0; if (a.ok || (a.short && coils <= state.stores.coils)) out.push({ act, cost: a.cost, coils, all: a.cost + extra, days, what, text, line: `${line} would help most.`, then, from }); };

  // ---- beside the door
  const right = kind && rightFor(kind), things = kind ? [right, 'bags'] : ['turret', 'trap', 'bags'], stands = (what) => spots.some((x) => x.what === what && !x.broken);
  for (const x of spots) for (const thing of things) {
    if (x.building || x.next || (x.what && !x.broken && (!kind || thing !== right || x.what === right)) || (x.broken && x.what === thing)) continue;
    const old = x.what && SPOTS[x.what].name, name = `${SPOTS[thing].many ? '' : 'A '}${SPOTS[thing].name}`, for_ = thing === 'turret' ? KINDS.many.name : KINDS.tough.name;
    add({ kind: 'spot', n: x.n, thing }, put(state, x.n, thing), BAL.gate.ready, old ? `${name} instead of the ${old}` : `${name} beside the door`,
      thing === 'bags' ? 'Good against anybody, and fewer of you are hurt.' : kind ? `They are ${against}, and ${name.replace(/^A/, 'a')} is best against ${against}.` : stands(thing) ? `One more against ${for_}.` : `Best against ${for_}, and you have none.`,
      old ? `${name} instead of the ${old}` : `${name} beside the door`, { then: withSpots(state, (y, n) => (n === x.n ? { what: thing, ready: 0, broken: false } : y)) });
  }
  const broken = spots.filter((x) => x.broken).map((x) => SPOTS[x.what]);
  if (broken.length) add({ kind: 'mend' }, mendAll(state), 0, broken.length === 1 ? `Mend the ${broken[0].name}` : 'Mend everything', `The ${named(broken.map((x) => x.name), 3)} ${broken.length > 1 || broken[0].many ? 'do' : 'does'} nothing while ${broken.length > 1 || broken[0].many ? 'they are' : 'it is'} broken.`, `Mending the ${named(broken.map((x) => x.name), 3)}`, { then: withSpots(state, (y) => y && { ...y, broken: false }) });
  if (now.next) add({ kind: 'door' }, better(state), 0, `A ${now.next.name}`, `Harder to break${BAL.gate.spots[now.next.step - 1] > BAL.gate.spots[now.step - 1] ? ', and room for one more thing beside it' : ''}.`, `A ${now.next.name}`, { then: withDoor(state, now.next.step) });

  // ---- what they carry
  for (const set of SETS.filter((id) => id !== 'bag')) {
    const slot = GEAR[set].slot, own = free(state, set) > 0, gains = (s) => s.who.length * (slot === 'gun' ? gunFor(set, kind) - gunFor(s.gun, kind) : s.wear ? 0 : 1);
    const s = all.filter((q) => (!own || !q.away) && gains(q) > 0).sort((a, b) => gains(b) - gains(a))[0];
    if (!s) continue;
    const a = own ? give(state, s.id, set) : make(state, set, s.id), the = squadName(s.name), name = GEAR[gearOf({ ...state, squads: { ...state.squads, [s.id]: { ...state.squads[s.id], [slot]: set } } }, s.id)[slot === 'gun' ? 'gun' : 'shown']].name;
    add({ kind: 'gear', squad: s.id, set, make: !own }, a, own ? 0 : BAL.gear.days, `${name} for ${the}`, own ? `There is a set nobody carries, and ${the} have ${slot === 'gun' ? GEAR[s.gun || 'pipe'].name.toLowerCase() : 'no armor'}.` : `${upper(the)} have ${slot === 'gun' ? GEAR[s.gun || 'pipe'].name.toLowerCase() : 'no armor'}. The Armory can make a set for them.`, `${name} for ${the}`, { then: withGear(state, s.id, { [slot]: set }) });
  }

  if (all.length && isOpenTo(state, 'armory') && !has(state, 'armory')) {
    const at = newPlace(state, 'armory'), s = all.filter((q) => !q.wear).sort((a, b) => b.who.length - a.who.length)[0];
    if (s) add({ kind: 'armory' }, at.a, at.days + BAL.gear.days, 'An Armory', `It makes armor for your squads, and more of any weapon you have won. The first armor costs extra.${at.more}`, 'An Armory', { then: withGear(state, s.id, { wear: 'armor' }), extra: BAL.gear.armor.price });
  }

  // ---- and who is there. No more than so many can fight, so with that many one more would do nothing
  const room = F.most - heads(list);
  if (room > 0) {
    // For raiders who come this evening only those count who will be there by themselves.
    const today = raid?.day === state.clock.day;
    // Whoever goes to a new Barracks by themselves before raiders come is not chosen by anybody: it is reckoned with those who are worst at it, so that the bar never says more than it gets.
    const could = recruits(state, all), come = raid?.day ? [...could].reverse() : could, bring = (s, n, from = could) => { const who = from.slice(0, Math.min(room, n)); return who.length ? { from: s ? [...list.filter((q) => q.id !== s.id), { ...s, who: [...(list.find((q) => q.id === s.id)?.who || []), ...who] }] : [...list, { id: 'new', name: '', who }] } : null; };
    const gap = (s) => placesIn(s.room) - s.who.length, open = all.filter((s) => !s.away && gap(s) > 0).sort((a, b) => gap(b) - gap(a))[0], more = open && bring(open, gap(open));
    if (more) add({ kind: 'people', squad: open.id }, answer(state, 0, '', []), 0, `More people in ${squadName(open.name)}`, `There ${gap(open) === 1 ? 'is a place' : `are ${gap(open)} places`} free in it.`, `More people in ${squadName(open.name)}`, more);
    const up = all.filter((s) => !s.away).map((s) => ({ s, a: raise(state, s.room.floor), n: jobsAt('barracks', s.room.rank + 1) - placesIn(s.room) })).filter((x) => x.n > 0 && (x.a.ok || (x.a.short && x.a.coils <= state.stores.coils))).sort((a, b) => a.a.cost - b.a.cost)[0], there = up && today && staffed(state, up.s.room, up.s.room.rank + 1).crew;
    const fuller = up && (!today ? bring(up.s, up.n, come) : there.length > up.s.who.length && { from: [...list.filter((q) => q.id !== up.s.id), { ...up.s, who: there }] });
    if (fuller) add({ kind: 'barracks', floor: up.s.room.floor }, up.a, 0, `A better Barracks on floor ${up.s.room.floor}`, `Room for ${up.n} more in ${squadName(up.s.name)}.`, `A better Barracks on floor ${up.s.room.floor}`, fuller);
    if (isOpenTo(state, 'barracks') && (!all.length || all.length * GUARDS < everybody(state).length)) {
      // By tomorrow it fills up, or somebody is sent.
      const ordered = !!underWay(state, 'barracks').length, at = newPlace(state, 'barracks'), jobs = jobsAt('barracks'), crew = bring(null, today && at.n ? Math.min(jobs, wouldWork(state, 'barracks', at.n, true)) : jobs, come), name = all.length ? 'One more Barracks' : 'A Barracks';
      if (crew) add({ kind: 'barracks', floor: null, ...(ordered ? { ordered } : {}) }, at.a, at.days, name, `${all.length ? 'One more squad at the Gate.' : 'There is no squad to guard the Gate.'}${at.more}`, name, crew);
    }
  }
  return out;
}

const heads = (list) => list.reduce((n, s) => n + s.who.length, 0);
/** Half way up the bar a step counts for less than near either end of it. */
export const odds = (k) => { const p = Math.max(0.002, Math.min(0.998, k)); return Math.log(p / (1 - p)); };

export function whatHelps(state) {
  const had = memo.get(state);
  if (had && state.rev != null && had.rev === state.rev) return had.list;
  const list = work(state);
  if (state.rev != null) memo.set(state, { rev: state.rev, list });
  return list;
}
function work(state) {
  const raid = state.raids.coming, { day, shift } = state.clock, scrap = Math.max(1, reckon(state).scrap), left = raid ? raid.day - day + (2 - shift) / TIME.cyclesPerDay : Infinity; // days until they are here
  const now = hold(state, raid);
  if (now.share >= 1) return [];
  const has = { now: squadsBy(state, raid ? raid.day : state.raids.next ?? Infinity), after: raid ? squadsBy(state, raid.day + BAL.raids.every) : null }, then = raid ? hold(state, null, has.after) : now;
  const rate = (raider, from, before, late) => (x) => {
    const h = hold(x.then, raider, x.from), waits = Math.max(0, x.all - state.stores.scrap) / scrap, crew = ((heads(x.from) - heads(from)) / Math.max(1, reckon(state).workers)) * BAL.raids.every; // whoever stands guard is missing somewhere else, until the next raid at least
    return { ...x, late, short: x.cost > state.stores.scrap, h, gain: h.share - before.share, value: (odds(h.share) - odds(before.share)) / (FREE + x.all / scrap + waits + crew) };
  };
  const good = (list) => { // of each kind of step the best one
    const best = new Map();
    for (const x of list.filter((y) => y.gain >= ENOUGH || (y.h.share < 0.02 && y.value > 0)).sort((a, b) => b.value - a.value)) if (!best.has(x.act.kind)) best.set(x.act.kind, x);
    return [...best.values()];
  };
  const ready = (x) => !x.days || (Number.isInteger(x.days) ? day + x.days <= raid.day : x.days <= left); // whole days end in the morning, before anybody comes, and work that is done that evening is done in time
  const inTime = (x) => !raid || (ready(x) && x.all <= state.stores.scrap + scrap * Math.max(0, Math.floor(left - (x.days || 0)))), first = steps(state, raid, has.now), can = good(first.filter(inTime).map(rate(raid, has.now, now, false)));
  // What cannot be there this evening is still worth saying, when it helps against the ones after.
  const after = raid && !can.length && then.share < 1 ? steps(state, null, has.after).filter((x) => !inTime(x)).map(rate(null, has.after, then, true)) : [];
  // But the page says what is best against those of today: while that is missing, nobody is told to buy one more of what is there.
  const right = raid && rightFor(kindOf(raid.enemy)), have = new Set(spotsOf(state).filter((x) => x.open && !x.broken).map((x) => x.next || x.what)), misses = !have.has(right) && after.some((x) => x.act.thing === right && x.gain >= ENOUGH);
  const later = good(misses ? after.filter((x) => !have.has(x.act.thing)) : after);
  const out = [...can, ...later].slice(0, MOST).map(({ act, cost, coils, what, text, line, late, short, h }) => ({ what, text, line, cost, coils, act, share: h.share, tone: h.tone, words: h.words, short, late }));

  const away = raid ? squads(state).filter((s) => s.away && !has.now.some((q) => q.id === s.id)) : [];
  if (away.length) {
    const h = hold(state, raid, [...has.now, ...away]), who = named(away.map((s) => squadName(s.name)), 2), s = away.length > 1 || /s$/.test(squadName(away[0].name));
    if (h.share - now.share >= ENOUGH) out.splice(MOST - 1, 1, { what: `${upper(who)} ${s ? 'are' : 'is'} outside`, text: `${s ? 'They' : 'It'} will not be back by then.`, line: `${upper(who)} ${s ? 'are' : 'is'} outside, and will not be back by then.`, cost: 0, coils: 0, act: { kind: 'home', squads: away.map((q) => q.id) }, share: h.share, tone: h.tone, words: h.words, short: false, late: false });
  }
  return out;
}

export function carryOut(state, act) {
  if (act.kind === 'spot') return put(state, act.n, act.thing);
  if (act.kind === 'door') return better(state);
  if (act.kind === 'mend') return mendAll(state);
  if (act.kind === 'gear') return act.make ? make(state, act.set, act.squad) : give(state, act.squad, act.set);
  return null;
}
