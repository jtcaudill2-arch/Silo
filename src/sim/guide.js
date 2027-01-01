/**
 * guide.js: the few words of help there are.
 *
 * The first minutes: a card or two, and then never again. Whatever is new is
 * announced once, one thing a day (`flags.newAt`): a second one waits for the
 * next morning, and so does everything on a day when a squad brings something
 * home. And `suggest` is what the help button says: one thing worth doing now,
 * and only when it is asked.
 */
import { BAL } from '../config/balance.js';
import { getRoom, betterTo, aRoom, theRoom, isOrAre, CHOICES } from '../data/rooms.js';
import { SILOS, theSilo } from '../data/silos.js';
import { getTreasure, GEAR, SETS } from '../data/treasures.js';
import { has as treasureAt } from './treasure.js';
import { reckon, inUse, isBusy, isNear, fullMakes, emptyFloors, anyRunning, jobsAt, bedsAt, bedsIn, roomLeft, hasPlenty, lacksEducated, educatedLine, worksAs } from './reckon.js';
import { needs, mostWanted, bedsLeft } from './needs.js';
import { findsHands } from './hands.js';
import { NEEDED, toSpare, staffed } from './spots.js';
import { wants, moodOf } from './comfort.js';
import { upper, low, doorStrength, squads, squadsHome, squadName, gunFor } from './fights.js';
import * as gate from './gate.js';
import { warning } from './raids.js';
import { free, gearOf } from './gear.js';
import { known, hear } from './rivals.js';
import { takes, watching, send, odds } from './outside.js';
import { peopleBy } from './guests.js';
import { waiting, withMore } from './groups.js';
import { night } from './workshop.js';
import { placing } from './placing.js';
import { isOpenTo, most, floorFor, spareFloor, nextFloor, raise, mendCost, wouldReach, has, firstLeft, build, bestSwap } from './build.js';
import { wouldMake, wouldGrow, COIL } from './places.js';
import { willGrow } from './homes.js';
import { named } from './people.js';

// -------------------------------------------------------- the first minutes ---

/** The card of the first minutes, or null: {id, title, line, build: [types], ok, next: [types]}. `ok`: pressing it is the end of the cards. `next`: what it opens the list of places with then, if anything. */
export function firstCard(state) {
  if (state.guide.done) return null;
  const left = firstLeft(state);
  if (left.length === 2) return { id: 'both', build: left, title: 'People need food and water.', line: 'Put a Farm and a Water Plant on any two of the empty floors.' };
  if (left.length) return { id: left[0], build: left, title: left[0] === 'hydroponics' ? 'Now a Farm.' : 'Now a Water Plant.', line: 'Any empty floor will do.' };
  const title = 'Both are on their way.', floor = floorFor(state, FIRST);
  if (floor && wouldGrow(state, floor, FIRST).length) return { id: 'yours', ok: true, next: [FIRST], title, line: `What comes next is up to you. ${upper(aRoom(FIRST))} near the Homes would make them grow, with more beds.` };
  return { id: 'yours', ok: true, title, line: 'The bars at the top show what people need. What you build next, and where, is up to you.' };
}
const FIRST = 'park'; // it costs no work, and there is an empty floor beside the Homes for it
/** The clock starts once there will be something to eat and drink. */
export const started = (state) => !firstLeft(state).length;
/** Both are standing: the last card goes by itself, for whoever has not pressed it. */
const read = (state) => !state.guide.done && started(state) && !Object.values(state.silo.rooms).some((r) => isBusy(state, r));

// ----------------------------------------------------- what has just opened ---

/**
 * Everything that is announced one day, in the order it is met: {key, now, text, build, to}.
 * `key`: state.met has the day. `to`: where a tap on the line leads, 'gate' or 'world'.
 */
function fresh(state) {
  const morning = state.clock.shift === 0, d = gate.door(state), out = [], add = (key, now, text, more = {}) => { if (now && !state.met[key]) out.push({ key, text, ...more }); };
  const met = known(state), came = met.filter((s) => s.raided).sort((a, b) => b.raided - a.raided)[0];
  // What the Gate and the world have to offer is said on the morning after whatever led to it.
  add('spots', !state.met.spot && morning && Object.values(state.silo.rooms).some((r) => r.type === 'barracks' && inUse(state, r)), 'There is a spot beside the door for something to help hold it. The first one is free.', { to: 'gate' });
  add('world', morning && met.length > 0 && squads(state).length > 0 && !beenOut(state), came ? `Now you know where ${theSilo(came.id)} is. A squad could go there.` : 'You know the way to another silo now. A squad could go there.', { to: 'world' });
  add('door_2', morning && state.raids.count > 1 && d.step === 1 && !!d.next, `The Gate could have a ${d.next?.name}, with room for a second thing beside it.`, { to: 'gate' });
  add('radio', morning && anyRunning(state, 'radio_room'), 'The Radio Room can talk to other silos now. Send one a gift, or ask who would like to live here.', { to: 'world' });
  add('coil', state.stores.coils > 0, 'You have a coil. Old machines ran on them, and nothing big runs without one.');
  for (const type of CHOICES) add(type, !getRoom(type).opens && isOpenTo(state, type), most(state) < getRoom(type).at ? getRoom(type).sooner : `There are enough of you for ${aRoom(type)} now.`, { build: type });
  // Only one they could win against, no friend, and never the one they have just come home from: that door is watched for days.
  const all = morning && !state.met.take ? squads(state).map((q) => q.id) : [], one = all.length > 0 && met.filter((s) => !s.taken && s.stance !== 'friend' && !takes(state, s.id) && !watching(state, s.id) && odds(state, all, s.id, true).tone !== 'bad').sort((a, b) => a.liking - b.liking || a.guard - b.guard)[0];
  add('take', !!one, `There are enough of you now to take a whole silo. ${one && upper(theSilo(one.id))} has nothing else you would want.`, { to: 'world' });
  // Nothing new for days: somebody who came by has heard of something worth having. One silo at a time, the nearest first.
  if (!out.length && morning && state.clock.day - (state.flags.newAt || 0) > QUIET) {
    const s = SILOS.find((x) => !state.met[`told_${x.id}`] && !state.silos[x.id].taken && !met.some((y) => y.id === x.id) && treasureAt(state, x.id)) || met.find((x) => !state.met[`told_${x.id}`] && !x.taken && x.stance !== 'friend' && treasureAt(state, x.id));
    const t = s && getTreasure(treasureAt(state, s.id)), there = s && met.some((y) => y.id === s.id);
    if (t) add(`told_${s.id}`, true, `${there ? 'Somebody at the Gate says that' : `Somebody at the Gate knew the way to ${theSilo(s.id)}. They say that`} ${there ? theSilo(s.id) : 'it'} has ${low(t.name)}. ${t.line}`, { to: 'world', also: there ? [] : [{ type: 'SILO', id: s.id, patch: { met: true } }] });
  }
  return out;
}
const QUIET = 4; // days
/** Is a squad on its way to another silo, or has one been to any? Then nobody has to be told that they could. */
const beenOut = (state) => Object.values(state.silos).some((x) => x.robbed || x.taken);

/** What the silo has grown big enough for, or has found out: one thing a day. */
export function opened(state) {
  const { day } = state.clock, actions = hear(state)?.actions || [], news = [];
  if (read(state)) actions.push({ type: 'GUIDE_DONE' });
  // What a squad brought home, or the Laboratory worked out, has been said by whoever brought it.
  for (const type of CHOICES) if (getRoom(type).opens && !state.met[type] && isOpenTo(state, type)) actions.push({ type: 'MET', key: type });
  if (!state.met.world && beenOut(state)) actions.push({ type: 'MET', key: 'world' });
  const x = state.flags.newAt === day ? null : fresh(state)[0];
  if (x) {
    actions.push({ type: 'MET', key: x.key }, { type: 'FLAG', flags: { newAt: day } }, ...(x.also || []));
    news.push({ kind: 'opens', tone: 'good', who: [], ...(x.build ? { build: x.build } : {}), ...(x.to ? { to: x.to } : {}), text: x.text });
  }
  return actions.length ? { actions, news } : null;
}

// --------------------------------------------------------------- the arrows ---

/** Places that could be a level better now, with what there is in the stores: never more arrows than this. */
const ARROWS = 3;
/** What it costs, all in scrap. */
const inScrap = (a) => a.cost + (a.coils || 0) * COIL;
/** The bar a better one would do something for, while that is not green and nothing that is on its way will see to it, or null. */
function bar(state, x) {
  const id = NEEDED[x.type] || (x.type === 'barracks' || x.type === 'airlock' ? 'safety' : null), n = id && needs(state).find((y) => y.id === id && y.level !== 'good' && !y.soon && !(id === 'power' && y.level === 'tight' && y.hands)); // power that is only tight for want of hands needs no better Generator
  return n && (id !== 'safety' || n.help.some(({ act }) => (x.type === 'airlock' ? act.kind === 'door' : act.kind === 'barracks' && act.floor === x.floor))) ? id : null;
}
/**
 * For how many people the next level of a place would do something now, by the
 * hands that are here, and 0 for nobody: for everybody where it fills a bar that
 * is not green, and else for those who would eat or drink, have work, or live near
 * one more nice place; and where it is scrap, for as many as would bring so much of it to a Market.
 */
export function helps(state, x) {
  const { makes, each, fixed } = getRoom(x.type), r = reckon(state), places = jobsAt(x.type, x.rank);
  if (x.type === 'residences' || !inUse(state, x) || r.dark.has(x.id) || (!fixed && x.rank >= BAL.silo.ranks)) return 0;
  const more = each ? wouldMake(state, x, x.rank + 1) - Math.floor(r.makes.get(x.id) || 0) : 0;
  if (bar(state, x)) return each && more < 1 ? 0 : r.people;
  if (fixed || (places && !r.crews.get(x.id).length)) return 0; // who would it be better for, with nobody in it
  const as = (rank) => worksAs(state, x, rank, rank > x.rank ? staffed(state, x, rank).crew : null), better = () => !places || as(x.rank + 1) > as(x.rank); // not while those it takes for that are in bed or away: the new half would stay dark
  if (isNear(x.type)) { // whom it reaches already it does nothing more for, and out of everybody's way it does nothing at all
    const lives = (rank) => wouldReach(state, x.floor, x.type, { rank }).near, then = lives(x.rank + 1);
    if (!then || (then > lives(x.rank) && better())) return then && then - lives(x.rank);
  }
  if (x.type === 'recycling') return hasPlenty(state) || !better() ? 0 : Math.min(r.people, Math.round(more / BAL.work.market));
  if (each) return more > 0 && better() && r.crews.get(x.id).length >= places && r[makes].made < r[makes].used * BAL.needs.full ? Math.min(r.people, Math.round((more * r.people) / r[makes].used)) : 0; // not while there are jobs in it, nor for more than fills the bar
  if (makes || (x.type === 'laboratory' && !known(state).some((s) => treasureAt(state, s.id))) || (x.type === 'station' && !peopleBy(state))) return 0;
  if (x.type === 'barracks' && squads(state).reduce((n, q) => n + q.who.length, 0) >= BAL.fight.most) return 0; // no more than so many can stand at the door
  return x.type === 'workshop' ? (better() ? Math.round(r.people / 4) : 0) : Math.min(toSpare(state), jobsAt(x.type, x.rank + 1) - places);
}
/**
 * The little arrows on the silo: [{floor, type, to, cost, coils, need}], three at
 * the most, and only what can be paid now. First whatever would help a bar that
 * is not green, `need`, and then what does something for the most people. Where there
 * is none of those, one that would only make more: the one that gives the most for
 * its price, and leaves a little of the day's scrap. `had`: the floors that have one on the glass
 * keep it for as long as it is worth having, so that none goes from under a thumb
 * because another is a little better.
 */
export function arrows(state, had = []) {
  const all = Object.values(state.silo.rooms).map((x) => ({ x, a: raise(state, x.floor) })).filter(({ a }) => a.ok).map((y) => ({ ...y, n: helps(state, y.x), need: bar(state, y.x), kept: had.includes(y.x.floor) })).filter((y) => y.n > 0);
  const makes = (y) => !y.need && !!getRoom(y.x.type).each && !isNear(y.x.type), due = all.filter((y) => !makes(y)), left = state.stores.scrap - reckon(state).scrap * BAL.needs.leave;
  const list = due.length ? due.sort((p, q) => !!q.need - !!p.need || (p.need ? p.a.cost - q.a.cost : q.kept - p.kept || q.n - p.n) || p.a.cost - q.a.cost || p.x.floor - q.x.floor).slice(0, ARROWS)
    : all.filter((y) => y.kept || y.a.cost <= left).sort((p, q) => q.kept - p.kept || q.n / inScrap(q.a) - p.n / inScrap(p.a) || p.x.floor - q.x.floor).slice(0, 1);
  return list.map(({ x, a, need }) => ({ floor: x.floor, type: x.type, to: x.rank + 1, cost: a.cost, coils: a.coils, need }));
}

// ------------------------------------------------------------- when asked ---

/** What the bar of the Gate says, for somebody who does not have it before their eyes: [title, first words of the line]. "Raiders come this evening." and "They would most likely get in.", or "If raiders came, it could go either way." */
function ifTheyCame(state, words) {
  if (state.raids.coming) return [`${theyCome(state)}.`, `${words} `];
  const as = gate.asks(state); // it is only true with everybody at home, and nobody in bed
  return [`If raiders came${/^With everybody/.test(as) ? ` ${low(as)}` : ''}, ${low(words)}`, ''];
}
/** "Raiders come this evening", "Rippers come tomorrow evening" */
const theyCome = (state) => { const { who, when } = warning(state); return `${state.raids.coming.from ? 'Raiders' : who} come ${when}`; };

/** A set nobody carries, and the squad at home it would do the most for: {set, squad}, or null. */
function unused(state) {
  const home = squadsHome(state);
  for (const set of SETS) {
    if (!free(state, set)) continue;
    const gains = (q) => q.who.length * (GEAR[set].slot === 'wear' ? (q.wear ? 0 : 1) : gunFor(set) - gunFor(q.gun)), squad = home.filter((q) => gains(q) > 0).sort((a, b) => gains(b) - gains(a))[0];
    if (squad) return { set, squad };
  }
  return null;
}
/** "rifles", "plate armor", "bandages": a set of them, as it is now. */
const setOf = (state, set) => { const { shown, gun } = gearOf({ ...state, squads: { x: { gun: set, wear: set } } }, 'x'); return GEAR[set].slot === 'gun' ? low(GEAR[gun].name) : { bag: 'bandages', bags: 'doctor’s bags' }[shown] || low(GEAR[shown].name); };

/** Another silo with something new here, where everybody who is at home would win: the one that likes this one least. Never while raiders are on their way or due before they are back and rested, or before anybody has been told that squads can go outside. */
function worthGoing(state) {
  const home = squadsHome(state).map((q) => q.id);
  if (!home.length || state.trips.length || state.raids.coming || (state.raids.next ?? Infinity) - state.clock.day <= BAL.outside.days || !state.met.world) return null;
  return known(state).filter((x) => !x.taken && x.stance !== 'friend' && treasureAt(state, x.id) && send(state, home, { silo: x.id }).ok).map((x) => ({ id: x.id, x, h: odds(state, home, x.id) })).filter(({ h }) => h.tone === 'good').sort((a, b) => a.x.liking - b.x.liking || b.h.share - a.h.share)[0] || null;
}

/**
 * One thing worth doing now: {id, title, line, goes, cost, coils, afford}. `about`: 'gate' when it is about raiders already.
 * `goes` is where "Show me" leads, or null: {to: 'gate' | 'build' | 'level' | 'swap' | 'world' | 'gear', type, floor, with, silo, set}. 'build' is on `floor`, which may
 * be the next sealed one: `cost` is for both then. 'level' is the page of a place. 'gear' is a set that waits for somebody to have it.
 *
 * Whoever presses "?" does not know what to do, or whether it will be all
 * right. So raiders come first as long as they might get in, then whatever
 * would hurt soon, then what costs nothing, and only then what would be nice.
 * And while they are on their way, whatever else it says ends with how that will go.
 */
export function suggest(state) {
  const a = oneThing(state), h = state.raids.coming && gate.hold(state);
  if (!h || a.about === 'gate') return a;
  return { ...a, line: `${a.line} ${theyCome(state)}, and ${h.tone === 'good' ? low(h.words) : 'what would help most is on its way.'}` };
}

function oneThing(state) {
  const r = reckon(state), { scrap, coils: have } = state.stores, dig = state.silo.digging, all = Object.values(state.silo.rooms);
  const say = (id, title, line, goes = null, cost = 0, coils = 0) => ({ id, title, line, goes, cost, coils, afford: scrap >= cost && have >= coils });
  /** It can be had, or only some scrap is missing: coils come when they come, and nobody is told to wait for them. */
  const soonish = (a) => a.ok || (a.short && (a.coils || 0) <= have);
  /** Of these the one that is the cheapest to make better, or that gives the most for its price by what `n` says it does: {x, a} or nothing. */
  const better = (list, n = () => 1) => list.map((x) => ({ x, n: n(x), a: raise(state, x.floor) })).filter((y) => y.n > 0 && soonish(y.a)).sort((p, q) => inScrap(p.a) / p.n - inScrap(q.a) / q.n)[0];
  /** One more of a kind, or a better one of those there are, whichever does more for what it costs: a nice place for those who would live near it, and any other for what it makes, or the jobs in it. */
  const put = (id, type, title, line) => {
    const floor = floorFor(state, type), a = floor && build(state, floor, type), can = a && (a.ok || a.short) && findsHands(state, type, a.opens ? 0 : floor), near = isNear(type), gives = (rank) => fullMakes(state, type, rank) || jobsAt(type, rank);
    const does = (x, rank) => (near ? wouldReach(state, x.floor, type, { rank }).near : gives(rank) - (rank > 1 ? gives(rank - 1) : 0)), each = (a, n) => inScrap(a) / n;
    const up = all.filter((x) => x.type === type).map((x) => ({ x, a: raise(state, x.floor), n: does(x, x.rank + 1) })).filter((y) => soonish(y.a) && y.n > 0).sort((p, q) => each(p.a, p.n) - each(q.a, q.n))[0];
    if (up && (!can || each(up.a, up.n) < each(a, does({ floor }, 1)))) return say(id, title, `${line} A better ${getRoom(type).name} ${near ? 'reaches further' : 'would do'}.`, { to: 'level', floor: up.x.floor }, up.a.cost, up.a.coils);
    if (can) return say(id, title, line, { to: 'build', type, floor }, a.cost);
    const old = id !== 'work' && !dig && !nextFloor(state) && spareFloor(state, type); // whatever it took the place of had work for people too
    return old ? say(id, title, `${line} There is no more room, so it has to go in place of something else.`, { to: 'build', type, floor: old }, build(state, old, type).cost) : null;
  };
  const soon = (type) => all.some((x) => x.type === type && isBusy(state, x)) || dig?.to === type;

  const list = needs(state), safety = list.find((x) => x.id === 'safety'), raid = state.raids.coming, lost = state.raids.count > state.raids.won && !state.raids.row; // the last ones got in
  /** What another silo has, and they would win. */
  const toFetch = () => { const out = worthGoing(state), t = out && getTreasure(treasureAt(state, out.id)); return out && say('world', `${upper(theSilo(out.id))} has ${low(t.name)}.`, `${t.line} Your squads could go there. ${out.h.words}`, { to: 'world', silo: out.id }); };
  /** What would help most at the Gate, which knows that best: sim/helps.js. What is on its way already need not be asked for again. */
  const atTheGate = () => {
    const [title, lead] = ifTheyCame(state, safety.line), here = doorStrength(state).who.length, next = gate.better(state), missing = ({ kind, floor }) => (kind === 'armory' || (kind === 'barracks' && floor == null) ? kind : null);
    const can = gate.whatHelps(state).filter((x) => x.act.kind !== 'home'), wise = can.filter((x) => !(missing(x.act) === 'barracks' && has(state, 'barracks') && !soon('barracks') && r.openJobs > BAL.needs.jobs)); // a second squad only when there are hands for it
    const helps = wise.length || !raid ? wise : can.filter((x) => !x.late); // but with raiders on their way rather that than nothing
    const best = helps.find((x) => !missing(x.act) || !soon(missing(x.act)));
    if (best) {
      const { kind, floor, squad, make } = best.act, what = missing(best.act), late = 'Nothing you do now would be ready in time.';
      const free = kind === 'spot' && !best.cost && 'The first one is free.';
      const line = lead + (best.late ? [late, `Against the next ones ${low(best.line)}`, free].filter(Boolean).join(' ')
        : raid?.day === state.clock.day && best.tone === 'bad' ? `${best.line.slice(0, -1)}, and even then ${low(best.words)} ${gate.atWorst(state)}` : [best.line, best.text, free].filter(Boolean).join(' '));
      if (kind === 'gear' && !make) return say('gear', title, line, { to: 'gear', set: best.act.set });
      if (!what) return say('door', title, line, { to: 'level', floor: kind === 'gear' ? all.find((x) => x.type === 'armory').floor : floor ?? Number(squad ?? 1) }, best.cost, best.coils);
      return put('safety', what, title, line) || say('safety', title, line);
    }
    if (helps.length) return raid || lost ? null : say('wait', `${upper(aRoom(missing(helps[0].act)))} will be ready soon.`, missing(helps[0].act) === 'barracks' ? 'Whoever works in it guards the Gate.' : getRoom('armory').line);
    if (!squads(state).length && isOpenTo(state, 'barracks') && !soon('barracks')) { const out = put('safety', 'barracks', title, `${lead}There is no squad to guard the Gate. A Barracks is where one starts.`); if (out) return out; } // against so many six people make no difference yet
    if (raid) return say('safety', title, `${lead}${gate.nothing(state)}`);
    // More people do not help once as many are there as can fight, and a door helps whoever is.
    if (here && (here >= BAL.fight.most || (next.ok && here >= BAL.work.many[1]))) return next.next ? say('door', title, `${lead}A ${next.next.name} would help most.`, { to: 'level', floor: 1 }, next.cost) : toFetch();
    return null; // nothing that can be had would help: then it says what else is worth doing
  };
  const yards = all.filter((x) => x.type === 'recycling'), nothing = dig?.to !== 'recycling' && yards.every((x) => x.wrecked && mendCost(x) > scrap) && put('scrap', 'recycling', 'Nobody is making any scrap.', 'You need it for everything you build.'); // not even a door can be had without
  if (nothing) return nothing;
  if (safety && safety.level !== 'good' && (raid || lost)) { const out = atTheGate(); if (out) return { ...out, about: 'gate' }; }
  const n = mostWanted(state, list.filter((x) => !x.soon)), seenTo = list.find((x) => x.soon); // what is on its way need not be asked for again
  /** For the bar that is the worst off. */
  const needed = () => {
    if (n?.id === 'safety') { const out = atTheGate(); if (out) return out; }
    const type = n?.build[0];
    if (!type || !isOpenTo(state, type)) return null;
    const { name, many } = getRoom(type), [title, lead] = n.id === 'safety' ? ifTheyCame(state, n.line) : [n.line, ''];
    if (soon(type)) return say('wait', `${many ? `More ${name}` : upper(aRoom(type))} will be ready soon.`, title + (lead && ` ${lead.trim()}`));
    if (n.hands) { // one more would stand empty too
      const y = better(all.filter((x) => x.type === type));
      return y ? say(n.id, title, `${lead}${n.more} In a better one everybody makes more.`, { to: 'level', floor: y.x.floor }, y.a.cost, y.a.coils) : null;
    }
    return put(n.id, type, title, lead + n.more);
  };
  const first = n?.level === 'short' && n.id !== 'safety' && needed();
  if (first) return first;
  // What costs nothing comes before anything that does.
  const w = waiting(state), many = w?.people.length, who = many === 1 ? 'Somebody is at the Gate.' : `${many} people are at the Gate.`;
  if (w?.now) {
    const would = withMore(state, w.now), little = ['food', 'water'].filter((key) => would[key] < would.people);
    const fed = little.length && ['food', 'water'].includes(n?.id) && needed(); // with little to spare for those who are here, more of that first
    if (fed) return fed;
    return say('gate', who, `${w.now >= many ? `You have ${many === 1 ? 'a bed for them' : 'beds for all of them'}` : `You have beds for ${w.now} of them`}${little.length ? `, but not enough ${little.join(' and ')}` : ''}. They come in when you open the doors.`, { to: 'gate' });
  }
  if (state.door) return say('gate', 'Somebody is at the Gate.', 'Everybody has heard of them. They wait until you let them in.', { to: 'gate' }); // they wait, and a group does not
  const spot = squads(state).some((q) => q.who.length) && !gate.spotPrice(state) && gate.spotsOf(state).find((x) => x.open && !x.what), spare = unused(state);
  if (spot) return say('door', 'The first thing beside the door is free.', 'It helps your squad hold the Gate. You choose what stands there.', { to: 'level', floor: 1 });
  if (spare) return say('gear', `One set of ${setOf(state, spare.set)} is waiting.`, `Nobody carries it. ${upper(squadName(spare.squad.name))} would be stronger with it.`, { to: 'gear', set: spare.set });
  const broken = all.find((x) => x.wrecked), hurt = all.filter((x) => x.wrecked).length + gate.spotsOf(state).filter((x) => x.broken).length, mended = gate.mendAll(state);
  if (hurt > 1 && mended.ok) return say('mend', `${hurt} places are broken.`, 'You can mend everything at once.', { to: 'level', floor: 1 }, mended.cost);
  if (broken) return say('mend', `${upper(theRoom(broken))} on floor ${broken.floor} ${isOrAre(broken)} wrecked.`, 'Mend it and people can use it again.', { to: 'level', floor: broken.floor }, mendCost(broken));
  if (n?.id === 'safety' && n.level === 'short') { const out = atTheGate(); if (out) return out; }
  /** Nice places that would light one more lamp for many, the one most of them miss first. */
  const nice = () => wants(state).filter((x) => x.kind === 'near' && x.n > r.people * BAL.needs.near && !soon(x.type)).map(({ type, text }) => ({ type, out: put(`near-${type}`, type, text, moodOf(state).word === 'Happy' ? 'The Homes it reaches grow by themselves, and have more beds then.' : 'The Homes it reaches grow by themselves. And word gets round: more people come to a happy silo.') }))
    .filter(({ type, out }) => out?.goes.floor && (out.goes.to === 'level' || wouldReach(state, out.goes.floor, type).near));
  const moreYards = scrap < BAL.needs.lean * r.scrap || yards.length < BAL.needs.yards; // scrap is short, or there are few of them
  if (r.idle > Math.max(BAL.work.many[0], r.workers * BAL.needs.idle) && !list.some((x) => x.id === 'power' && x.level !== 'good' && !x.soon)) { // and nothing that would stay dark
    const title = `${r.idle} people have nothing to do.`, place = (type, line) => isOpenTo(state, type) && !soon(type) && put('work', type, title, line);
    if (n?.id === 'safety') { const out = place('barracks', 'A Barracks would have work for them, and the Gate would be safer.'); if (out) return out; }
    const more = (x) => jobsAt(x.type, x.rank + 1) - jobsAt(x.type, x.rank), up = better(all, (x) => (more(x) >= r.idle * BAL.needs.worth && helps(state, x) > 0 ? more(x) : 0)), near = nice().find(({ type }) => jobsAt(type));
    const ways = [up && say('work', title, `A better ${getRoom(up.x.type).name} has work for ${more(up.x)} more.`, { to: 'level', floor: up.x.floor }, up.a.cost, up.a.coils), near?.out, moreYards && place('recycling', 'In a Scrapyard they would make scrap.')].filter(Boolean);
    const out = ways.find((x) => x.afford) || ways[0];
    if (out) return out;
  }
  const now = needed();
  if (now) return now;
  // For a few scrap some Homes could grow: two floors only have to change places.
  const two = scrap >= BAL.cost.swap && bestSwap(state), at = two && { a: state.silo.rooms[two.floor], b: state.silo.rooms[two.with] };
  if (two) return say('swap', `The Homes on ${two.homes.length > 1 ? 'floors' : 'floor'} ${named(two.homes, 3)} could grow.`, `Swap ${theRoom(at.a)} on floor ${two.floor} with ${at.b ? `${theRoom(at.b)} on floor ${two.with}` : `floor ${two.with}, which is empty`}.`, { to: 'swap', floor: two.floor, with: two.with }, BAL.cost.swap);
  // A place has too few people who went to School, or scrap and coils are there for a better one and they are not. The children who will have are more than whoever is asked for a School is thinking of.
  const less = r.educated.have < r.educated.need && all.find((x) => inUse(state, x) && x.type !== 'barracks' && lacksEducated(state, x)), waits = !less && all.map((x) => ({ x, a: raise(state, x.floor) })).filter(({ a }) => a.lacks && a.cost <= scrap && a.coils <= have).sort((p, q) => p.a.lacks - q.a.lacks)[0];
  if ((less || waits) && !soon('schoolhouse') && isOpenTo(state, 'schoolhouse')) {
    const title = less ? educatedLine(state, less) : `${upper(theRoom(waits.x))} on floor ${waits.x.floor} needs ${waits.a.lacks} more educated ${waits.a.lacks === 1 ? 'person' : 'people'} for level ${waits.a.to}.`, out = put('school', 'schoolhouse', title, `${less ? `Until then it is only as good as level ${r.as.get(less.id)}. ` : ''}Children who live near a School grow up educated.`);
    if (out?.goes.floor && wouldReach(state, out.goes.floor, 'schoolhouse', { rank: out.goes.to === 'level' ? state.silo.rooms[out.goes.floor].rank + 1 : 1 }).near) return out;
  }
  // Beds: without one nobody new can come. Homes that one more nice place would make bigger are better than more Homes.
  const few = Math.min(Math.max(BAL.needs.bedsLow, r.people * BAL.needs.bedsShare), roomLeft(state)), nicer = () => nice()[0]?.out;
  if (r.freeBeds < few && !all.some((x) => x.growing || willGrow(state, x)) && !soon('residences')) {
    const [title, line] = r.freeBeds < 0 ? [bedsLeft(state).line, 'More Homes would have beds for them.'] : w ? [who, 'More Homes would take them in.'] : r.freeBeds ? [`Only ${r.freeBeds === 1 ? 'one bed is' : `${r.freeBeds} beds are`} free.`, 'Once they are taken nobody new can come, and no baby is born.'] : ['You have no free beds.', 'Nobody new can come without one, and no baby is born.'];
    const homes = put('beds', 'residences', title, line), near = nicer(), more = (x) => bedsAt(x.type, Math.min(BAL.silo.ranks, x.rank + 1)) - bedsIn(x);
    const beds = near ? wouldReach(state, near.goes.floor, near.id.slice(5), { rank: near.goes.to === 'level' ? state.silo.rooms[near.goes.floor].rank + 1 : 1 }).homes.reduce((k, f) => k + more(state.silo.rooms[f]), 0) : 0;
    const out = near && (!homes || (near.cost + near.coils * COIL) / beds <= homes.cost / bedsAt('residences')) ? near : homes; // whichever gives more beds for the scrap
    if (out) return out;
  }
  { const out = nicer(); if (out) return out; }
  // First one that would do something where it goes. A nice place too far from every home is moved nearer afterwards: two floors only change places.
  const far = (out, type) => isNear(type) && out.goes.to === 'build' && !wouldReach(state, out.goes.floor, type).near;
  const none = CHOICES.filter((t) => isOpenTo(state, t) && !has(state, t) && !(t === 'laboratory' && placing(state, 0, t)?.tone === 'close')) // with no friend to learn from it can wait
    .map((type) => ({ type, out: put(`new-${type}`, type, `You have no ${getRoom(type).name} yet.`, getRoom(type).line) })).filter((x) => x.out).sort((a, b) => far(a.out, a.type) - far(b.out, b.type))[0];
  if (none) return far(none.out, none.type) ? { ...none.out, line: `${none.out.line} Build it, then swap it with a floor beside the Homes.` } : none.out;
  const out = toFetch();
  if (out) return out;
  const [empty] = emptyFloors(state);
  if (empty) return say('empty', `Floor ${empty} is empty.`, 'Put something on it.', { to: 'build', type: null, floor: empty });
  // Only one that would do something for somebody, as with the arrows. And the Gate can wait until somebody has been at it.
  const up = better(all.filter((x) => x.floor !== 1), (x) => helps(state, x)) || (state.raids.count > 0 && better(all.filter((x) => x.floor === 1)));
  if (up) return say('better', `${upper(theRoom(up.x))} on floor ${up.x.floor} could be better.`, betterTo(up.x.type, up.x.rank + 1), { to: 'level', floor: up.x.floor }, up.a.cost, up.a.coils);
  const room = roomLeft(state) > r.freeBeds;
  if (nextFloor(state) && !dig && (r.idle || (room && r.freeBeds < BAL.needs.bedsLow))) { const more = (room || moreYards) && put('open', room && r.homes.length * 4 < all.length ? 'residences' : 'recycling', `Floor ${nextFloor(state)} is next.`, 'There is always room for one more place.'); if (more) return more; }
  // Only coils are missing, and there is scrap for more than one night lying about.
  const tonight = night(state);
  if (tonight.ok && scrap > 2 * tonight.cost && all.some((x) => { const a = raise(state, x.floor); return a.short && a.coils > have && a.cost <= scrap; })) return say('night', 'Better places need coils.', 'The Workshop can work through the night and make one, for scrap.', { to: 'level', floor: all.find((x) => x.type === 'workshop').floor }, tonight.cost);
  if (seenTo) return say('wait', 'What people need is on its way.', seenTo.line);
  return say('fine', 'Everybody has what they need.', less || waits ? 'Better places need more people who went to School, and children are growing up near one.' : r.freeBeds > 0 && roomLeft(state) ? 'Let it run for a while. There are beds for more people, and they come to the Gate by themselves.' : 'Let it run for a while.');
}
