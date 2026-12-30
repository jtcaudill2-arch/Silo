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
import { reckon, isFull, inUse, isBusy, isEmpty, isNear, niceOf, reachOf, fullMakes, emptyLevels, anyRunning } from './reckon.js';
import { needs, mostWanted } from './needs.js';
import { canDo, findsHands } from './hands.js';
import { NEEDED } from './spots.js';
import { wants, comforts, comfortAt, moodOf } from './comfort.js';
import { upper, low, doorStrength, squads, squadsHome, squadName, gunFor } from './fights.js';
import * as gate from './gate.js';
import { warning } from './raids.js';
import { free, gearOf } from './gear.js';
import { known, hear } from './rivals.js';
import { takes, watching, send, odds } from './outside.js';
import { waiting } from './groups.js';
import { placing } from './placing.js';
import { grandCost, isOpenTo, priceOf, bestLevels, spareLevel, forNothing, nextLevels, levelCost, raise, raiseCost, mendCost, rankFrom, most, wouldReach, grandsLeft, has, firstLeft, swap, build } from './build.js';

// -------------------------------------------------------- the first minutes ---

/** The card of the first minutes, or null: {id, title, line, build: [types], ok}. `ok`: a button that only says it has been read. */
export function firstCard(state) {
  if (state.guide.done) return null;
  const left = firstLeft(state);
  if (left.length === 2) return { id: 'both', build: left, title: 'People need food and water.', line: 'Put a Farm and a Water Plant on any two of the empty levels.' };
  if (left.length) return { id: left[0], build: left, title: left[0] === 'hydroponics' ? 'Now a Farm.' : 'Now a Water Plant.', line: 'Any empty level will do.' };
  return { id: 'yours', ok: true, title: 'Both are on their way.', line: 'The bars at the top show what people need. What you build next, and where, is up to you.' };
}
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
  const n = most(state), morning = state.clock.shift === 0, d = gate.door(state), out = [], add = (key, now, text, more = {}) => { if (now && !state.met[key]) out.push({ key, text, ...more }); };
  const met = known(state), came = met.filter((s) => s.raided).sort((a, b) => b.raided - a.raided)[0];
  // What the Gate and the world have to offer is said on the morning after whatever led to it.
  add('spots', !state.met.spot && morning && Object.values(state.silo.rooms).some((r) => r.type === 'barracks' && inUse(state, r)), 'There is a spot beside the door for something to help hold it. The first one is free.', { to: 'gate' });
  add('world', morning && met.length > 0 && !beenOut(state), came ? `Now you know where ${theSilo(came.id)} is. A squad could go there.` : 'You know the way to another silo now. A squad could go there.', { to: 'world' });
  add('door_2', morning && state.raids.count > 1 && d.step === 1 && !!d.next, `The Gate could have a ${d.next?.name}, with room for a second thing beside it.`, { to: 'gate' });
  add('radio', morning && anyRunning(state, 'radio_room'), 'The Radio Room can talk to other silos now. Send one a gift, or ask who would like to live here.', { to: 'world' });
  for (const type of CHOICES) add(type, !getRoom(type).opens && isOpenTo(state, type), `There are enough of you for ${aRoom(type)} now.`, { build: type });
  for (const rank of [2, 3]) add(`rank_${rank}`, n >= rankFrom(rank), `There are enough of you now to make a level ${rank === 2 ? 'better' : 'the best of its kind'}. Tap one.`);
  for (const at of BAL.grand.at) add(`grand_${at}`, n >= at && grandsLeft(state) > 0, `There are enough of you now to make one ${at === BAL.grand.at[0] ? '' : 'more '}place Grand, once it is the best of its kind.`);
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
  // The first who live behind a door are new enough for one day.
  if (!state.met.lodgers && state.silo.floors.some((f) => f.lodgers)) return { actions: [...actions, { type: 'MET', key: 'lodgers' }, { type: 'FLAG', flags: { newAt: day } }] };
  const x = state.flags.newAt === day ? null : fresh(state)[0];
  if (x) {
    actions.push({ type: 'MET', key: x.key }, { type: 'FLAG', flags: { newAt: day } }, ...(x.also || []));
    news.push({ kind: 'opens', tone: 'good', who: [], ...(x.build ? { build: x.build } : {}), ...(x.to ? { to: x.to } : {}), text: x.text });
  }
  return actions.length ? { actions, news } : null;
}

// ------------------------------------------------------- where it would reach ---

/** Once all that come with people are standing there is one more to be had, for so much scrap. 0: none, or it costs nothing yet. */
export const oneMore = (state) => (grandsLeft(state) > 0 ? 0 : grandCost(state));

/** What could be made Grand next: the place the most people would live near, and first of all one that is the best of its kind already. Null when there is none, or none to be had. `paid`: one that costs scrap will do, too. */
export function grandSpot(state, paid = false) {
  if (grandsLeft(state) <= 0 && !(paid && oneMore(state))) return null;
  const near = (x) => wouldReach(state, x.floor, x.type, { rank: 3, grand: true }).near;
  return Object.values(state.silo.rooms).filter((x) => !x.grand && isNear(x.type) && inUse(state, x)).map((x) => ({ x, n: near(x) })).map((a, _, all) => ({ ...a, now: a.x.rank > 2 && a.n * 2 >= Math.max(...all.map((b) => b.n)) })).sort((a, b) => b.now - a.now || b.n - a.n)[0]?.x || null; // the best of its kind first, but never one that hardly anybody lives near
}

/** Could the silo do without it? Only a plain one, of a kind there is another of, and nobody would go short or lose it near home. */
function spared(state, x) {
  const r = reckon(state), def = getRoom(x.type), all = Object.values(state.silo.rooms).filter((y) => y.type === x.type && inUse(state, y));
  if (x.rank > 1 || ['residences', 'barracks', 'recycling'].includes(x.type) || all.length < 2) return false; // a Scrapyard pays for all the rest
  if (NEEDED[x.type]) return canDo(state)[def.makes] - fullMakes(state, x.type) >= r[def.makes].used * BAL.needs.spare;
  return !isNear(x.type) || r.homes.every((h) => r.reaching(h.floor)[x.type] !== x || !r.living.get(h.id).length || all.some((y) => y !== x && Math.abs(y.floor - h.floor) <= reachOf(y)));
}

/** Would as many people be happy as now with `x` on level `to`? Some may be happy only because it is near. */
function asHappy(state, x, to) {
  const r = reckon(state), { homes, all } = comforts(state), same = Object.values(state.silo.rooms).filter((y) => y.type === x.type && r.open.has(y.id)), happy = (n) => n >= BAL.comfort.happy;
  /** How much nicer the best of its kind makes level `n`, with each of them on the level `on` says. */
  const best = (n, on) => Math.max(0, ...same.filter((y) => Math.abs(on(y) - n) <= reachOf(y)).map((y) => niceOf(y.type, y.rank, y.grand)));
  let more = 0, nicer = 0;
  for (const h of r.homes) {
    const now = homes.get(h.id).value, by = best(h.floor, (y) => (y === x ? to : y.floor)) - best(h.floor, (y) => y.floor), then = by ? comfortAt(state, h.floor, h.rank, [...all, { type: x.type, n: by }]).value : now; // where it is as nice as can be already, one more thing near it does nothing
    more += r.living.get(h.id).length * (happy(then) - happy(now)); nicer += r.living.get(h.id).length * (then - now);
  }
  return more >= 0 && (nicer > 0 || (!r.open.has(x.id) && !isFull(state)));
}

/**
 * Where a place could go that people want near home, when it would be near twice
 * as many as on `floor`, the best of the empty levels, or on the next to be
 * opened. {floor, with}: what stands there would change places with level
 * `with`, which is empty, or has one of them that hardly anybody lives near.
 * {floor}: what stands there could be this instead. Null when there is nothing
 * better, and `far` when the empty levels are no good to anybody.
 */
function nearer(state, type, floor) {
  const r = reckon(state), near = (n) => wouldReach(state, n, type).near, here = Math.max(0, ...(floor ? [floor] : nextLevels(state)).map(near)), least = Math.max(2 * here, r.people * 0.1);
  // One that nobody works in yet reaches nobody: it counts by where it stands, or it would be sent back the moment after it was moved.
  const uses = (y) => (r.open.has(y.id) ? r.homes.reduce((n, h) => n + (r.reaching(h.floor)[type] === y ? r.living.get(h.id).length : 0), 0) : wouldReach(state, y.floor, type, y).near);
  const lost = Object.values(state.silo.rooms).filter((y) => y.type === type && !y.grand && inUse(state, y)).map((y) => ({ y, n: uses(y) })).sort((a, b) => a.n - b.n)[0];
  const homesBy = (n) => Object.values(state.silo.rooms).some((h) => h.type === 'residences' && Math.abs(h.floor - n) <= BAL.reach.noise);
  const fits = (a) => a.ok || a.short, anywhere = (x, to) => !isNear(x.type) && x.type !== 'residences' && !(getRoom(x.type).noisy && homesBy(to)) && fits(swap(state, x.floor, to));
  const list = Object.values(state.silo.rooms).filter((x) => x.type !== type && inUse(state, x)).map((x) => ({ x, n: near(x.floor) })).filter((a) => a.n > least).sort((a, b) => b.n - a.n || a.x.floor - b.x.floor).map((a) => a.x);
  for (const to of [lost && near(list[0]?.floor || 1) > 2 * lost.n && lost.y.floor, floor && isEmpty(state, floor) && floor]) {
    const x = to && list.find((y) => anywhere(y, to) && (to !== lost?.y.floor || (near(y.floor) > 2 * lost.n && asHappy(state, lost.y, y.floor))));
    if (x) return { floor: x.floor, with: to };
  }
  const old = list.find((x) => spared(state, x) && fits(build(state, x.floor, type)));
  return old ? { floor: old.floor } : here ? null : { far: true };
}

// ------------------------------------------------------------- when asked ---

/** Nobody new comes to a full silo, so with many jobs open already one more level would only stay dark. */
export const enoughLevels = (state) => isFull(state) && reckon(state).openJobs > reckon(state).jobs * 0.15;

/** What the bar of the Gate says, for somebody who does not have it before their eyes: [title, first words of the line]. "Raiders come this evening." and "They would most likely get in.", or "If raiders came, it could go either way." */
function ifTheyCame(state, words) {
  if (state.raids.coming) return [`${theyCome(state)}.`, `${words} `];
  const as = gate.asks(state); // it is only true with everybody at home, and nobody in bed
  return [`${/^With everybody/.test(as) ? as : 'If raiders came'}, ${low(words)}`, ''];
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

/** Another silo with something new here, where everybody who is at home would win: the one that likes this one least. Never while raiders are on their way, or before anybody has been told that squads can go outside. */
function worthGoing(state) {
  const home = squadsHome(state).map((q) => q.id);
  if (!home.length || state.trips.length || state.raids.coming || !state.met.world) return null;
  return known(state).filter((x) => !x.taken && x.stance !== 'friend' && treasureAt(state, x.id) && send(state, home, { silo: x.id }).ok).map((x) => ({ id: x.id, x, h: odds(state, home, x.id) })).filter(({ h }) => h.tone === 'good').sort((a, b) => a.x.liking - b.x.liking || b.h.share - a.h.share)[0] || null;
}

/**
 * One thing worth doing now: {id, title, line, goes, cost, afford}. `about`: 'gate' when it is about raiders already.
 * `goes` is where "Show me" leads, or null: {to: 'gate' | 'build' | 'level' | 'open' | 'swap' | 'world' | 'gear', type, floor, with, silo, set}. 'gear' is a set that waits for somebody to have it. 'open' with a type is for that, and `cost` is for both.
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
  const r = reckon(state), scrap = state.stores.scrap, empty = emptyLevels(state), next = nextLevels(state), dig = state.silo.digging, all = Object.values(state.silo.rooms);
  const say = (id, title, line, goes = null, cost = 0) => ({ id, title, line, goes, cost, afford: scrap >= cost });
  const better = (list) => list.map((x) => ({ x, a: raise(state, x.floor) })).filter(({ a }) => a.ok || a.short).sort((p, q) => p.a.cost - q.a.cost)[0]?.x;
  /** Somewhere to put one: an empty level, or better ones of the same, or more levels, whichever is cheapest. */
  const put = (id, type, title, line, keep = `${line} `) => { // `keep`: what of the line is still worth saying when there is more to say
    const floor = bestLevels(state, type)[0], price = priceOf(state, type), same = !isNear(type) && better(all.filter((x) => x.type === type)); // a better Park is no nearer to anybody
    const other = isNear(type) && nearer(state, type, floor), shut = isNear(type) && !findsHands(state, type, floor ?? 0); // one more that nobody would work in is of no use to anybody near it
    if (other?.far) return null;
    if (other) {
      const { name } = getRoom(state.silo.rooms[other.floor].type), one = getRoom(type).name;
      if (state.silo.rooms[other.with]) return say(id, title, `${keep}Few people live near the ${one} on level ${other.with}. Swap it with the ${name} on level ${other.floor}.`, { to: 'swap', floor: other.with, with: other.floor }, BAL.cost.swap);
      if (shut) return null;
      const why = `${keep}${floor ? 'Few people live near the empty levels.' : 'No level is empty.'}`;
      return other.with ? say(id, title, `${why} Swap the ${name} on level ${other.floor} with empty level ${other.with}, and ${aRoom(type)} can go on level ${other.floor}.`, { to: 'swap', floor: other.floor, with: other.with }, BAL.cost.swap)
        : say(id, title, `${why} The ${name} on level ${other.floor} could be ${aRoom(type)} instead. You have another ${name}.`, { to: 'build', type, floor: other.floor }, price);
    }
    if (shut) return null;
    if (floor) return say(id, title, line, { to: 'build', type, floor }, price);
    const old = forNothing(state, type) && spareLevel(state, type);
    if (old) return say(id, title, `${line} No level is empty, so it has to go in place of something else.`, { to: 'build', type, floor: old });
    if (same && (!next.length || raiseCost(same) < levelCost(next[0], state) + price)) return say(id, title, `${line} No level is empty, but one you have can be made better.`, { to: 'level', floor: same.floor }, raiseCost(same));
    const first = 'No level is empty, so some must be opened first.'; // what helps at the Gate may have said so already
    return next.length && !dig ? say(id, title, line.includes(first) ? line : `${line} ${first}`, { to: 'open', type, floor: next[0] }, levelCost(next[0], state) + price) : null;
  };
  const soon = (type) => all.some((x) => x.type === type && isBusy(state, x)) || Object.values(dig?.plans || {}).some((p) => p.to === type);

  const list = needs(state), safety = list.find((x) => x.id === 'safety'), raid = state.raids.coming, lost = state.raids.count > state.raids.won && !state.raids.row; // the last ones got in
  /** What another silo has, and they would win. */
  const toFetch = () => { const out = worthGoing(state), t = out && getTreasure(treasureAt(state, out.id)); return out && say('world', `${upper(theSilo(out.id))} has ${low(t.name)}.`, `${t.line} Your squads could go there. ${out.h.words}`, { to: 'world', silo: out.id }); };
  /** What would help most at the Gate, which knows that best: sim/helps.js. What is on its way already need not be asked for again. */
  const atTheGate = () => {
    const [title, lead] = ifTheyCame(state, safety.line), here = doorStrength(state).who.length, next = gate.better(state), missing = ({ kind, floor }) => (kind === 'armory' || (kind === 'barracks' && floor == null) ? kind : null);
    const helps = gate.whatHelps(state).filter((x) => x.act.kind !== 'home' && !(missing(x.act) === 'barracks' && has(state, 'barracks') && !soon('barracks') && r.openJobs > 6)); // a second squad only when there are hands for it
    const best = helps.find((x) => !missing(x.act) || !soon(missing(x.act)));
    if (best) {
      const { kind, floor, squad, make } = best.act, what = missing(best.act), late = 'Nothing you do now would be ready in time.';
      const free = kind === 'spot' && !best.cost && 'The first one is free.';
      const line = lead + (best.late ? [late, `Against the next ones ${low(best.line)}`, free].filter(Boolean).join(' ')
        : raid?.day === state.clock.day && best.tone === 'bad' ? `${best.line.slice(0, -1)}, and even then ${low(best.words)} ${gate.atWorst(state)}` : [best.line, best.text, free].filter(Boolean).join(' '));
      if (kind === 'gear' && !make) return say('gear', title, line, { to: 'gear', set: best.act.set });
      if (!what) return say('door', title, line, { to: 'level', floor: kind === 'gear' ? all.find((x) => x.type === 'armory').floor : floor ?? Number(squad ?? 1) }, best.cost);
      const later = dig && Array.from({ length: dig.to - dig.floor + 1 }, (_, i) => dig.floor + i).find((k) => !dig.plans[k]); // no level is empty, but some soon are
      return put('safety', what, title, line) || (later ? say('safety', title, line, { to: 'build', type: what, floor: later }, priceOf(state, what)) : say('safety', title, line));
    }
    if (helps.length) return raid || lost ? null : say('wait', `${upper(aRoom(missing(helps[0].act)))} will be ready soon.`, missing(helps[0].act) === 'barracks' ? 'Whoever works in it guards the Gate.' : getRoom('armory').line);
    if (!squads(state).length && isOpenTo(state, 'barracks') && !soon('barracks')) { const out = put('safety', 'barracks', title, `${lead}There is no squad to guard the Gate. A Barracks is where one starts.`); if (out) return out; } // against so many six people make no difference yet
    if (raid) return say('safety', title, `${lead}${gate.nothing(state)}`);
    // More people do not help once as many are there as can fight, and a door helps whoever is.
    if (here && (here >= BAL.fight.most || (next.ok && here >= BAL.work.many[1]))) return next.next ? say('door', title, `${lead}A ${next.next.name} would help most.`, { to: 'level', floor: 1 }, next.cost) : toFetch();
    return null; // nothing that can be had would help: then it says what else is worth doing
  };
  if (safety && safety.level !== 'good' && (raid || lost)) { const out = atTheGate(); if (out) return { ...out, about: 'gate' }; }
  if (state.door) return say('gate', 'Somebody is at the Gate.', 'Everybody has heard of them.', { to: 'gate' });
  const n = mostWanted(state, list.filter((x) => !x.soon)), seenTo = list.find((x) => x.soon); // what is on its way need not be asked for again
  /** For the bar that is the worst off. */
  const needed = () => {
    if (n?.id === 'safety') { const out = atTheGate(); if (out) return out; }
    const type = n?.build[0];
    if (!type || !isOpenTo(state, type)) return null;
    const { name, many } = getRoom(type), [title, lead] = n.id === 'safety' ? ifTheyCame(state, n.line) : [n.line, ''];
    if (soon(type)) return say('wait', `${many ? `More ${name}` : upper(aRoom(type))} will be ready soon.`, title + (lead && ` ${lead.trim()}`));
    if (n.hands) { // one more would stand empty too
      const x = better(all.filter((y) => y.type === type));
      return x ? say(n.id, title, `${lead}${n.more} In a better one everybody makes more.`, { to: 'level', floor: x.floor }, raiseCost(x)) : null;
    }
    return put(n.id, type, title, lead + n.more);
  };
  const w = waiting(state), many = w?.people.length, who = many === 1 ? 'Somebody is at the Gate.' : `${many} people are at the Gate.`;
  if (w && w.now >= many) return say('gate', who, `You have ${many === 1 ? 'a bed for them' : 'beds for all of them'}, and they come in by themselves. Go and see who they are.`, { to: 'gate' });
  const first = (!has(state, 'recycling') && put('scrap', 'recycling', 'Nobody is making any scrap.', 'You need it for everything you build.')) || (n?.level === 'short' && ['food', 'water', 'power'].includes(n.id) && needed());
  if (first) return first;
  // What costs nothing comes before anything that does.
  const spot = squads(state).some((q) => q.who.length) && !gate.spotPrice(state) && gate.spotsOf(state).find((x) => x.open && !x.what), spare = unused(state);
  if (spot) return say('door', 'The first thing beside the door is free.', 'It helps your squad hold the Gate. You choose what stands there.', { to: 'level', floor: 1 });
  if (spare) return say('gear', `One set of ${setOf(state, spare.set)} is waiting.`, `Nobody carries it. ${upper(squadName(spare.squad.name))} would be stronger with it.`, { to: 'gear', set: spare.set });
  if (w && !soon('residences')) { const beds = w.beds ? `You have ${w.beds} free ${w.beds === 1 ? 'bed' : 'beds'}.` : 'You have no free beds.'; return put('beds', 'residences', who, `${beds} More Homes would take in ${w.beds ? 'the rest' : 'all of them'}.`) || say('gate', who, beds, { to: 'gate' }); }
  const broken = all.find((x) => x.wrecked), hurt = all.filter((x) => x.wrecked).length + gate.spotsOf(state).filter((x) => x.broken).length, mended = gate.mendAll(state);
  if (hurt > 1 && mended.ok) return say('mend', `${hurt} places are broken.`, 'You can mend everything at once.', { to: 'level', floor: 1 }, mended.cost);
  if (broken) return say('mend', `${upper(theRoom(broken))} on level ${broken.floor} ${isOrAre(broken)} wrecked.`, 'Mend it and people can use it again.', { to: 'level', floor: broken.floor }, mendCost(broken));
  if (n?.id === 'safety' && n.level === 'short') { const out = atTheGate(); if (out) return out; }
  // More beds only bring more people with nothing to do.
  if (r.idle > Math.max(BAL.work.many[0], r.workers * 0.1) && !soon('recycling')) { const out = put('work', 'recycling', `${r.idle} people have nothing to do.`, 'In a Scrapyard they would make scrap.'); if (out) return out; }
  const now = needed();
  if (now) return now;
  const want = wants(state).find((x) => x.kind === 'near' && !soon(x.type));
  if (want && want.n > r.people * 0.4) { const out = put(`near-${want.type}`, want.type, want.text, getRoom(want.type).line, ''); if (out) return out; }
  const none = CHOICES.find((t) => isOpenTo(state, t) && !has(state, t) && !(t === 'laboratory' && placing(state, 0, t)?.tone === 'close')); // with no friend to learn from it can wait
  if (none) { const out = put(`new-${none}`, none, `You have no ${getRoom(none).name} yet.`, getRoom(none).line); if (out) return out; }
  const grand = grandSpot(state, true), extra = oneMore(state);
  const makeOne = () => (grand.rank > 2 ? say('grand', extra ? 'One more place can be Grand.' : 'You may make a place Grand.', 'It reaches twice as far. Choose well.', { to: 'level', floor: grand.floor }, extra)
    : say('best', extra ? 'One more place can be Grand.' : 'You may make a place Grand.', `It has to be the best of its kind first. The most people would live near ${theRoom(grand)} on level ${grand.floor}.`, { to: 'level', floor: grand.floor }, raiseCost(grand)));
  if (grand && scrap >= extra) return makeOne();
  const out = toFetch();
  if (out) return out;
  const full = isFull(state); // from here on nobody new comes, but for children
  // With beds enough, only a happier silo brings more hands.
  if (want && !full && r.openJobs > r.workers * 0.15 && moodOf(state).word !== 'Happy') { const out = put(`near-${want.type}`, want.type, r.openJobs === 1 ? 'One job has nobody to do it.' : `${r.openJobs} jobs have nobody to do them.`, `More people come to a happy silo, and ${want.text}`); if (out) return out; }
  if (empty.length) return say('empty', `Level ${empty[0]} is empty.`, 'Put something on it. Thieves like levels that stay empty.', { to: 'build', type: null, floor: empty[0] });
  // Not a place that stands dark, nor one that nobody lives near. And the Gate can wait until somebody has been at it.
  const used = (x) => (x.floor === 1 ? state.raids.count > 0 : r.open.has(x.id) && (!isNear(x.type) || r.homes.some((h) => r.living.get(h.id).length && Math.abs(h.floor - x.floor) <= reachOf(x))));
  const up = better(all.filter((x) => inUse(state, x) && x.rank < 3 && used(x)));
  if (up) return say('better', `${upper(theRoom(up))} on level ${up.floor} could be better.`, betterTo(up.type, up.rank + 1), { to: 'level', floor: up.floor }, raiseCost(up));
  if (grand) return makeOne(); // something to save up for
  if (enoughLevels(state)) return say('fine', 'Everybody has what they need.', 'The silo is as full as it can be, and nobody is waiting for anything. Let it run for a while.');
  if (next.length && !dig) return say('open', 'Open some more levels.', 'There is always room for one more place.', { to: 'open', floor: next[0] }, levelCost(next[0], state));
  if (seenTo) return say('wait', 'What people need is on its way.', seenTo.line);
  return say('fine', 'Everybody has what they need.', 'Let it run for a while.');
}
