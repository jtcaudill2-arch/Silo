/**
 * build.js: what the player can do to the silo, and what it costs.
 *
 * Each of these answers {ok, cost, why, actions}. Nothing happens until the
 * actions are dispatched, so the screen can show what they would change first
 * (core/preview.js) and the player can say no.
 */
import { BAL, TIME } from '../config/balance.js';
import { getRoom, aRoom, CHOICES } from '../data/rooms.js';
import { getTreasure } from '../data/treasures.js';
import { theSilo } from '../data/silos.js';
import { reckon, roomOn, isBusy, isEmpty, bedsIn, bedsAt, jobsAt, crewOf, reachOf, isNear, niceOf } from './reckon.js';
import { legendHere } from './people.js';
import { better } from './gate.js';
import { guards } from './placing.js';

const C = BAL.cost, S = BAL.silo;
const round = (n) => Math.round(n / C.round) * C.round;

// ---------------------------------------------------------------- prices ---

/** What stands here, or is on its way: how many of a kind. */
const howMany = (state, type) => Object.values(state.silo.rooms).filter((r) => r.type === type).length + Object.values(state.silo.digging?.plans || {}).filter((p) => p.to === type).length;
/** To build one more of a kind. The first is the cheapest. */
export const priceOf = (state, type) => (forNothing(state, type) ? 0 : round(getRoom(type).price * (1 + C.more * howMany(state, type))));
/** Nobody can live without Homes, a Farm, a Water Plant, a Generator and a Scrapyard: with none, and no scrap for one, everybody helps and it costs nothing. One that is being changed counts until that is done: it may yet be put back. */
export const forNothing = (state, type) => (!!getRoom(type).each || type === 'residences') && !getRoom(type).opens && getRoom(type).price > state.stores.scrap && !howMany(state, type) && !Object.values(state.silo.rooms).some((r) => r.was?.type === type);
/** To make it Better, or Best. */
export const raiseCost = (room) => round(getRoom(room.type).price * C.rank[room.rank]);
export const mendCost = (room) => round(getRoom(room.type).price * C.mend * C.rank[room.rank - 1]);
/** What it costs to open the next levels, from `n` down; less with the Locksmith here. */
export const levelCost = (n, state = null) => Math.max(0, round(n < C.level.till ? n * C.level.each : C.level.till * C.level.each + (n - C.level.till) * C.level.after) - (state && legendHere(state, 'locksmith') ? BAL.legends.lock : 0));

/** "You have 210. Enough within a day." */
function shortBy(state, cost) {
  const have = Math.floor(state.stores.scrap), n = Math.ceil(cost - state.stores.scrap);
  if (n <= 0) return '';
  const a = reckon(state).scrap;
  if (a <= 0) return `You have ${have} scrap, and nobody is making any.`;
  const parts = Math.ceil((n / a) * TIME.cyclesPerDay), days = Math.round(parts / TIME.cyclesPerDay);
  return `You have ${have}. ${parts <= 1 ? 'Enough very soon.' : parts < TIME.cyclesPerDay ? 'Enough within a day.' : `Enough in about ${days === 1 ? 'a day' : `${days} days`}.`}`;
}

/** {ok, cost, why, short, actions}: what every choice comes back as. `short`: there is only not enough scrap yet. */
export const answer = (state, cost, why, actions, more = {}) => {
  const short = why ? '' : shortBy(state, cost);
  return { ok: !why && !short, cost, why: why || short, short: !!short, actions: why ? [] : [...(cost ? [{ type: 'STORES', add: { scrap: -cost } }] : []), ...actions], ...more };
};

// --------------------------------------------------------------- choices ---

/** The most people who have ever lived here: what has opened once never closes. */
export const most = (state) => state.stats.most;
/** The only one who knows how a kind of place opens: with enough people, or with what a squad brought home. */
export const isOpenTo = (state, type) => { const { at, opens } = getRoom(type); return opens ? !!state.won[opens] : most(state) >= at; };
/** Kinds of place anybody may know of: those that open by themselves, and those that were won. What has to be won is not spoken of before. */
export const heardOf = (state) => CHOICES.filter((type) => !getRoom(type).opens || isOpenTo(state, type));
/** Every kind of place, in the order they open: [{type, open, at, price, have, from}]. `from`: where one that was won came from, or ''. */
export const catalogue = (state) => heardOf(state).map((type) => ({ type, open: isOpenTo(state, type), at: getRoom(type).at, price: priceOf(state, type), have: Object.values(state.silo.rooms).filter((r) => r.type === type).length, from: cameFrom(type) }));
const THINGS = { pool: 'The drawings', orchard: 'The young trees', laboratory: 'The microscope', station: 'The map' };
const cameFrom = (type) => { const t = getTreasure(getRoom(type).opens); return t ? `${THINGS[t.id] || t.name} came from ${theSilo(t.silo)}.` : ''; };
/** The next kind of place to open that there is none of yet: {type, at} or null. An old silo may have had one long before. */
export const nextOpening = (state) => { const type = CHOICES.find((t) => !getRoom(t).opens && !isOpenTo(state, t) && !has(state, t)); return type ? { type, at: getRoom(type).at } : null; };
export const rankFrom = (rank) => BAL.ranksFrom[rank - 1];
/** How many places may still be made Grand. One that is being changed counts until that is done: it may yet be put back. */
export const grandsLeft = (state) => BAL.grand.at.filter((n) => most(state) >= n).length - Object.values(state.silo.rooms).filter((r) => r.grand || r.was?.grand).length;
/** What one more costs once every one of those is standing, or 0 while there is one to come for nothing: a full silo has something to save up for. */
export const grandCost = (state) => { const [first, each] = BAL.grand.more, left = grandsLeft(state); return left > 0 || nextGrand(state) ? 0 : first - each * left; };
/** The number of people at which there is one more, or null. */
export const nextGrand = (state) => BAL.grand.at.find((n) => most(state) < n) ?? null;

// ----------------------------------------------------- the first minutes ---

/** One of these stands here, or is planned. */
export const has = (state, type) => Object.values(state.silo.rooms).some((r) => r.type === type) || Object.values(state.silo.digging?.plans || {}).some((p) => p.to === type);

/** What the clock of a new silo waits for: a Farm, a Water Plant, both, or nothing any more. */
export const firstLeft = (state) => (state.guide.done ? [] : ['hydroponics', 'water_reclaimer'].filter((t) => !has(state, t)));

/** Two levels are kept for those, or the clock would never start. Why another kind of place cannot go on level `n` yet, or ''. */
function keep(state, n, type) {
  const left = firstLeft(state).filter((t) => t !== type);
  if (!left.length || bestLevels(state, type).filter((k) => k !== n).length >= left.length) return '';
  return `Keep ${left.length > 1 ? 'two levels' : 'a level'} for ${left.map(aRoom).join(' and ')}.`;
}

// --------------------------------------------------------------- levels ---

/** The next sealed level, or null at the bottom. */
export const nextLevel = (state) => state.silo.floors.find((f) => !f.open)?.n ?? null;

/** The levels that open together next: [8, 9, 10]. */
export const nextLevels = (state) => { const n = nextLevel(state); return n == null ? [] : Array.from({ length: Math.min(S.atOnce, S.totalFloors - n + 1) }, (_, i) => n + i); };

export function open(state) {
  const list = nextLevels(state), n = list[0], dig = state.silo.digging;
  if (!list.length) return answer(state, 0, 'There is nothing below this.', []);
  if (dig) return answer(state, levelCost(dig.to + 1, state), `The crew is still opening levels ${dig.floor} to ${dig.to}.`, []);
  return answer(state, levelCost(n, state), '', [{ type: 'DIG', floor: n, to: list.at(-1), since: state.clock.cycle, until: state.clock.cycle + S.digParts }], { floors: list });
}

const until = (state) => state.clock.cycle + S.buildParts;
const cap = (t) => t[0].toUpperCase() + t.slice(1);

/**
 * Put a kind of place on level `n`: an empty one, one that is still being cut
 * open (the crew starts when they are through), or in place of what is there.
 */
export function build(state, n, type) {
  const def = getRoom(type), floor = state.silo.floors[n - 1], room = roomOn(state, n), cost = def ? priceOf(state, type) : 0;
  const no = (why) => answer(state, cost, why, []);
  if (!def || def.fixed || !floor) return no('Not here.');
  if (!isOpenTo(state, type)) return no(def.opens ? 'Nobody here knows how.' : `At ${def.at} people.`);
  if (def.one && (howMany(state, type) || Object.values(state.silo.rooms).some((r) => r.was?.type === type))) return no('One is enough.'); // one that is being turned into something else may still come back
  const wait = keep(state, n, type);
  if (wait) return no(wait);
  const dig = state.silo.digging;
  if (dig && n >= dig.floor && n <= dig.to) return dig.plans[n] ? no(`${cap(aRoom(dig.plans[n].to))} will go here.`) : answer(state, cost, '', [{ type: 'PLAN', floor: n, to: type, paid: cost }]);
  if (!floor.open) return no('It has to be opened first.');
  if (floor.lodgers) return no('Somebody is living on this level.');
  if (!room) return answer(state, cost, '', [{ type: 'BUILD', floor: n, to: type, paid: cost, until: until(state) }]);
  if (getRoom(room.type).fixed) return no('The Gate stays where it is.');
  if (room.type === type) return no(`It is ${aRoom(type)} already.`);
  if (isBusy(state, room)) return no('There is work going on here.');
  if (squadOut(state, room)) return no('Its squad is outside.');
  if (room.type === 'residences' && reckon(state).homes.reduce((k, h) => k + (h === room ? 0 : bedsIn(h)), 0) < reckon(state).people) return no('The people here need somewhere else to live first.');
  return answer(state, cost, '', [{ type: 'BUILD', floor: n, to: type, paid: cost, until: until(state) }]);
}

/** Changed your mind while they are still working on it, or before the level is even open: it is as it was, and all of the scrap comes back. */
export function undo(state, n) {
  const room = roomOn(state, n), plan = state.silo.digging?.plans[n];
  if (plan) return answer(state, 0, '', [{ type: 'PLAN', floor: n, to: null }, { type: 'STORES', add: { scrap: plan.paid } }], { back: plan.paid });
  if (!room?.fresh || !isBusy(state, room)) return answer(state, 0, 'It is too late for that.', []);
  return answer(state, 0, '', [{ type: 'BUILD_UNDO', floor: n }], { back: room.paid });
}

/** Raise a level to the next rank. It goes on working meanwhile. */
export function raise(state, n) {
  const room = roomOn(state, n), next = (room?.rank || 1) + 1;
  if (room?.type === 'airlock') return better(state);
  if (!room || next > S.ranks) return answer(state, 0, 'It is as good as it can be.', []);
  const cost = raiseCost(room);
  if (room.wrecked) return answer(state, cost, 'It has to be mended first.', []);
  if (isBusy(state, room)) return answer(state, cost, 'There is work going on here.', []);
  if (most(state) < rankFrom(next)) return answer(state, cost, `At ${rankFrom(next)} people.`, []);
  return answer(state, cost, '', [{ type: 'ROOM', id: room.id, patch: { rank: next } }]);
}

/** How many people a level would do more for if it were better: who lives on it, who lives near it, or who works there. */
const helps = (state, room) => (room.type === 'residences' ? reckon(state).living.get(room.id).length : isNear(room.type) ? wouldReach(state, room.floor, room.type, { rank: room.rank + 1, grand: room.grand }).near : crewOf(state, room).length);
/** The levels of a kind and a rank that could be made better now, the ones that help most people first. */
export function alike(state, type, rank) {
  const list = Object.values(state.silo.rooms).filter((r) => r.type === type && r.rank === rank && !r.wrecked && !isBusy(state, r)), by = new Map(list.map((r) => [r, helps(state, r)]));
  return list.sort((a, b) => by.get(b) - by.get(a) || a.floor - b.floor);
}

/** Raise all of those at once, or the first `n` of them. The answer is what `lower` needs to take it back. */
export function raiseAll(state, type, rank, n = Infinity) {
  const next = rank + 1, list = next > S.ranks ? [] : alike(state, type, rank).slice(0, n), r = reckon(state);
  if (!list.length || getRoom(type).fixed) return answer(state, 0, 'There is nothing to make better.', []); // the Gate has doors of its own: sim/gate.js
  const cost = list.length * raiseCost({ type, rank });
  if (most(state) < rankFrom(next)) return answer(state, cost, `At ${rankFrom(next)} people.`, []);
  return answer(state, cost, '', list.map((x) => ({ type: 'ROOM', id: x.id, patch: { rank: next } })), { raised: { type, rank: next, cost, floors: list.map((x) => x.floor), since: state.clock.cycle, had: list.flatMap((x) => [...x.staff, ...(r.living.get(x.id) || []).map((p) => p.id)]), homeless: r.homeless.length } });
}

/**
 * Thinking better of that, up to the end of the next part of the day: as they
 * were, and all of the scrap back. Whoever came to live or work there because
 * of it goes again, but nobody loses a bed over it who had one.
 */
export function lower(state, { type, rank, cost, floors, since, had, homeless }) {
  const rooms = floors.map((n) => roomOn(state, n)), no = (why) => answer(state, 0, why, []), r = reckon(state), before = new Set(had);
  if (state.clock.cycle > since + 1 || rooms.some((x) => x?.type !== type || x.rank !== rank || x.grand || x.wrecked || isBusy(state, x))) return no('It is too late for that.');
  if (type === 'residences' && r.people - r.homes.reduce((n, h) => n + bedsAt(type, floors.includes(h.floor) ? rank - 1 : h.rank), 0) > homeless) return no('More people live there now.');
  const over = (ids, places) => [...ids].sort((a, b) => before.has(b) - before.has(a)).slice(places);
  const jobs = rooms.flatMap((x) => over(x.staff, jobsAt(type, rank - 1))), beds = type === 'residences' ? rooms.flatMap((x) => over(r.living.get(x.id).map((p) => p.id), bedsAt(type, rank - 1))) : [];
  if (jobs.some((id) => state.people[id].out)) return no('Its squad is outside.');
  return answer(state, 0, '', [...rooms.map((x) => ({ type: 'ROOM', id: x.id, patch: { rank: rank - 1 } })), ...jobs.map((who) => ({ type: 'UNPLACE', who })), ...beds.map((who) => ({ type: 'HOME', who, floor: null })), { type: 'STORES', add: { scrap: cost } }], { back: cost });
}

/** Mend a level that raiders wrecked. */
export function mend(state, n) {
  const room = roomOn(state, n);
  if (!room?.wrecked) return answer(state, 0, 'There is nothing broken here.', []);
  return answer(state, mendCost(room), '', [{ type: 'MENDED', floors: [n], spots: [] }]);
}

/** Two levels change places, with everybody who lives and works there. One of them may be empty. */
export function swap(state, a, b) {
  const x = roomOn(state, a), y = roomOn(state, b), no = (why) => answer(state, C.swap, why, []);
  if (a === b || (!x && !y)) return no('Pick another level.');
  for (const [n, r] of [[a, x], [b, y]]) {
    const f = state.silo.floors[n - 1];
    if (!f?.open) return no('It has to be opened first.');
    if (f.lodgers) return no('Somebody is living on this level.');
    if (r && getRoom(r.type).fixed) return no('The Gate stays where it is.');
    if (r && isBusy(state, r)) return no('There is work going on there.');
    if (r && squadOut(state, r)) return no('Its squad is outside.');
  }
  return answer(state, C.swap, '', [{ type: 'SWAP', a, b }]);
}

/** One of the few Grand places: it reaches twice as far, for as long as it stands. The first ones come with people, and further ones cost scrap. */
export function makeGrand(state, n) {
  const room = roomOn(state, n), no = (why) => answer(state, 0, why, []);
  if (!room || !isNear(room.type)) return no('Only a place that makes the Homes near it nicer.');
  if (room.grand) return no('It is Grand already.');
  if (room.rank < S.ranks) return no('It has to be the best of its kind first.');
  if (grandsLeft(state) <= 0 && nextGrand(state)) return no(`At ${nextGrand(state)} people.`);
  return answer(state, grandCost(state), '', [{ type: 'ROOM', id: room.id, patch: { grand: true } }]);
}

/** What the player calls a level. Nothing: what it is. */
export const rename = (state, n, text) => { const room = roomOn(state, n), name = String(text || '').replace(/\s+/g, ' ').trim().slice(0, BAL.meta.nameLength); return room ? { ok: true, cost: 0, why: '', actions: [{ type: 'ROOM', id: room.id, patch: { name } }] } : { ok: false, cost: 0, why: 'There is nothing here.', actions: [] }; };

/** People who are on a trip still have their places in the Barracks, and must find them again. */
const squadOut = (state, room) => room.staff.some((id) => state.people[id]?.out);

// ------------------------------------------------------ before it is built ---

/**
 * What a kind of place on level `n` would do for the Homes around it, before it
 * is there: {from, to, homes: [levels it would make nicer], near: how many live
 * there, by, noisy: [levels it would bother], hear: how many live there}.
 */
export function wouldReach(state, n, type, { rank = 1, grand = false } = {}) {
  const r = reckon(state), homes = r.homes.filter((h) => h.floor !== n), near = isNear(type), far = reachOf({ type, grand }), who = (list) => list.reduce((k, h) => k + r.living.get(h.id).length, 0);
  const by = niceOf(type, rank, grand), at = roomOn(state, n);
  const nicer = near ? homes.filter((h) => { const had = r.reaching(h.floor)[type]; return Math.abs(h.floor - n) <= far && (!had || had === at || niceOf(had.type, had.rank, had.grand) < by); }) : [];
  const noisy = getRoom(type).noisy ? homes.filter((h) => Math.abs(h.floor - n) <= BAL.reach.noise) : [];
  return { from: near ? Math.max(1, n - far) : n, to: near ? Math.min(S.totalFloors, n + far) : n, homes: nicer.map((h) => h.floor), near: who(nicer), by, noisy: noisy.map((h) => h.floor), hear: who(noisy) };
}

/** Empty levels and levels being cut, the best for this kind of place first: near the Homes it is for, or quiet. For the help button and for tests. */
export function bestLevels(state, type) {
  const dig = state.silo.digging, spots = state.silo.floors.filter((f) => isEmpty(state, f.n) || (dig && f.n >= dig.floor && f.n <= dig.to && !dig.plans[f.n])).map((f) => f.n);
  const next = (n) => [n - 1, n + 1].filter((k) => roomOn(state, k)?.type === 'residences').length;
  const points = (n) => {
    if (type === 'residences') return reckon(state).around(n).reduce((k, x) => k + x.n, 0);
    if (type === 'sheriff') return guards(state, n); // as high up as can be
    const w = wouldReach(state, n, type);
    return w.near * w.by + w.homes.length - w.noisy.length * 40 - (isNear(type) ? 0 : next(n) ? 1 : 0);
  };
  const by = new Map(spots.map((n) => [n, points(n)]));
  return spots.sort((a, b) => by.get(b) - by.get(a) || a - b);
}
/** With no empty level: the one that could be this instead and be missed the least, or null. */
export function spareLevel(state, type) {
  const list = Object.values(state.silo.rooms).filter((r) => r.type !== type && !getRoom(r.type).fixed && !build(state, r.floor, type).why), many = (t) => list.filter((r) => r.type === t).length;
  return list.sort((a, b) => many(b.type) - many(a.type) || b.floor - a.floor)[0]?.floor ?? null;
}
