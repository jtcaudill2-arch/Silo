/**
 * build.js: what the player can do to the silo, and what it costs.
 *
 * Each of these answers {ok, cost, coils, why, short, actions}. Nothing happens
 * until the actions are dispatched, so the screen can show what they would change
 * first (core/preview.js) and the player can say no. An answer that takes away
 * what people cannot do without, or a nice place from Homes, or brings noise to them, has `warn` as well.
 */
import { BAL, TIME } from '../config/balance.js';
import { getRoom, aRoom, atLevel, CHOICES } from '../data/rooms.js';
import { getTreasure } from '../data/treasures.js';
import { theSilo } from '../data/silos.js';
import { reckon, roomOn, isBusy, isEmpty, bedsIn, bedsAt, jobsAt, reachOf, isNear, staysAt, educatedFor, fullMakes } from './reckon.js';
import { legendHere, named } from './people.js';
import { better } from './gate.js';
import { guards } from './placing.js';
import { staffed } from './spots.js';

const C = BAL.cost, S = BAL.silo;
const standing = (state) => Object.values(state.silo.rooms);

// ---------------------------------------------------------------- prices ---

/** How many of a kind stand here, or are on their way. */
const howMany = (state, type) => standing(state).filter((r) => r.type === type).length + (state.silo.digging?.to === type ? 1 : 0);
/** To build one of a kind: the same for each of them. */
export const priceOf = (state, type) => (forNothing(state, type) ? 0 : getRoom(type).price);
/** Nobody can live without Homes, a Farm, a Water Plant, a Generator and a Scrapyard: is there none of this one, or only a wrecked one? One that is being changed counts until that is done: it may yet be put back. */
const isGone = (state, type) => (!!getRoom(type).each || type === 'residences') && !getRoom(type).opens && state.silo.digging?.to !== type && !standing(state).some((r) => (r.type === type && !r.wrecked) || r.was?.type === type);
/** With none, and no scrap for one, everybody helps and it costs nothing. */
export const forNothing = (state, type) => getRoom(type).price > state.stores.scrap && isGone(state, type);
/** What its next level costs, or null at the last one: {scrap, coils, educated: people it will need at work}. */
export const raiseCost = (room) => (room.rank < S.ranks ? { scrap: C.level[room.rank], coils: C.coils[room.rank], educated: educatedFor(room.type, room.rank + 1) } : null);
/** To mend it: a part of what its last level cost, and never any coils. */
export const mendCost = (room) => Math.max(C.mend.least, Math.round(C.mend.share * (room.rank > 1 ? C.level[room.rank - 1] : getRoom(room.type).price)));
/** What it costs to open floor `n`: dearer the deeper, and less with the Locksmith here. */
export const floorCost = (n, state = null) => Math.max(0, Math.max(C.floor.least, Math.round((C.floor.times * Math.max(0, n - C.floor.over) ** 2) / C.floor.round) * C.floor.round) - (state && legendHere(state, 'locksmith') ? BAL.legends.lock : 0));

/** "400 scrap, 1 coil": what is on the button. */
export const inWords = ({ cost = 0, coils = 0 }) => [cost || !coils ? `${Math.round(cost).toLocaleString('en-US')} scrap` : '', coils ? `${coils} ${coils === 1 ? 'coil' : 'coils'}` : ''].filter(Boolean).join(', ');

/** "You have 210. Enough within a day." And, of coils: "You need 2 more coils." */
function shortBy(state, cost, coils) {
  const have = Math.floor(state.stores.scrap), n = Math.ceil(cost - state.stores.scrap), few = coils - state.stores.coils, out = few > 0 ? [`You need ${few} more ${few === 1 ? 'coil' : 'coils'}.`] : [];
  if (n > 0) {
    const a = reckon(state).scrap, parts = Math.ceil((n / a) * TIME.cyclesPerDay), days = Math.round(parts / TIME.cyclesPerDay);
    out.push(a <= 0 ? `You have ${have} scrap, and nobody is making any.` : `You have ${have}${out.length ? ' scrap' : ''}. ${parts <= 1 ? 'Enough very soon.' : parts < TIME.cyclesPerDay ? 'Enough within a day.' : `Enough in about ${days === 1 ? 'a day' : `${days} days`}.`}`);
  }
  return out.join(' ');
}

/** {ok, cost, coils, why, short, actions}: what every choice comes back as. `short`: there is only not enough scrap yet, or too few coils. */
export const answer = (state, cost, why, actions, { coils = 0, ...more } = {}) => {
  const short = why ? '' : shortBy(state, cost, coils);
  return { ok: !why && !short, cost, coils, why: why || short, short: !!short, actions: why ? [] : [...(cost || coils ? [{ type: 'STORES', add: { scrap: -cost, coils: -coils } }] : []), ...actions], ...more };
};

// --------------------------------------------------------------- choices ---

/** The most people who have ever lived here: what has opened once never closes. */
export const most = (state) => state.stats.most;
/** Two kinds do not wait for enough people: a Barracks once raiders have been heard of, and a Workshop once some were beaten, for the coil they left. */
const SOONER = { barracks: (state) => !!state.raids.coming || state.raids.count > 0, workshop: (state) => state.raids.won > 0 };
/** The only one who knows how a kind of place opens: with enough people, or with what a squad brought home. */
export const isOpenTo = (state, type) => { const { at, opens } = getRoom(type); return opens ? !!state.won[opens] : most(state) >= at || !!SOONER[type]?.(state); };
/** Kinds of place anybody may know of: those that open by themselves, and those that were won. What has to be won is not spoken of before. */
export const heardOf = (state) => CHOICES.filter((type) => !getRoom(type).opens || isOpenTo(state, type));
/** Every kind of place, in the order they open: [{type, open, at, price, have, from}]. `from`: where one that was won came from, or ''. */
export const catalogue = (state) => heardOf(state).map((type) => ({ type, open: isOpenTo(state, type), at: getRoom(type).at, price: priceOf(state, type), have: standing(state).filter((r) => r.type === type).length, from: cameFrom(type) }));
const THINGS = { pool: 'The drawings', orchard: 'The young trees', laboratory: 'The microscope', station: 'The map' };
const cameFrom = (type) => { const t = getTreasure(getRoom(type).opens); return t ? `${THINGS[t.id] || t.name} came from ${theSilo(t.silo)}.` : ''; };
/** The next kind of place to open: {type, at} or null. */
export const nextOpening = (state) => { const type = CHOICES.find((t) => !getRoom(t).opens && !isOpenTo(state, t)); return type ? { type, at: getRoom(type).at } : null; };

// ----------------------------------------------------- the first minutes ---

/** One of these stands here, or is being built. */
export const has = (state, type) => howMany(state, type) > 0;

/** What the clock of a new silo waits for: a Farm, a Water Plant, both, or nothing any more. */
export const firstLeft = (state) => (state.guide.done ? [] : ['hydroponics', 'water_reclaimer'].filter((t) => !has(state, t)));

/** Two floors are kept for those, or the clock would never start. Why another kind of place cannot go on floor `n` yet, or ''. */
function keep(state, n, type) {
  const left = firstLeft(state).filter((t) => t !== type);
  if (!left.length || state.silo.floors.filter((f) => f.n !== n && isEmpty(state, f.n)).length >= left.length) return '';
  return `Keep ${left.length > 1 ? 'two floors' : 'a floor'} for ${left.map(aRoom).join(' and ')}.`;
}

// --------------------------------------------------------------- building ---

/** The next floor that is still sealed, or null at the bottom. While it is being opened it is that one. */
export const nextFloor = (state) => state.silo.floors.find((f) => !f.open)?.n ?? null;

const until = (state) => state.clock.cycle + S.buildParts;

/**
 * Put a kind of place on floor `n`: an empty one, in place of what is there, or
 * the next sealed one, which is opened and built on in one press and for one
 * price. `opens` in the answer is what the opening costs, and 0 where it is open.
 */
export function build(state, n, type) {
  const def = getRoom(type), floor = state.silo.floors[n - 1], room = roomOn(state, n), opens = floor && !floor.open ? floorCost(n, state) : 0, cost = def ? priceOf(state, type) + opens : 0;
  const no = (why) => answer(state, cost, why, [], { opens });
  if (!def || def.fixed || !floor) return no('Not here.');
  if (!isOpenTo(state, type)) return no(def.opens ? 'Nobody here knows how.' : `At ${def.at} people.`);
  if (def.one && (howMany(state, type) || standing(state).some((r) => r.was?.type === type))) return no('One is enough.'); // one that is being turned into something else may still come back
  const wait = keep(state, n, type), dig = state.silo.digging;
  if (wait) return no(wait);
  if (!floor.open) {
    if (dig) return no(dig.floor === n ? `The crew is building ${aRoom(dig.to)} here.` : `The crew is still at work on floor ${dig.floor}.`);
    if (n !== nextFloor(state)) return no(`Floor ${nextFloor(state)} comes first.`);
    return answer(state, cost, '', [{ type: 'DIG', floor: n, to: type, paid: cost, until: until(state) }], { opens, ...warning(state, [...standing(state), { type, floor: n, rank: 1 }]) });
  }
  const make = { type: 'BUILD', floor: n, to: type, paid: cost, until: until(state) }, more = () => ({ opens, ...warning(state, [...standing(state).filter((r) => r !== room), { type, floor: n, rank: 1 }], room ? without(state, room, type) : '') });
  if (!room) return answer(state, cost, '', [make], more());
  if (getRoom(room.type).fixed) return no('The Gate stays where it is.');
  if (room.type === type) return no(`It is ${aRoom(type)} already.`);
  if (isBusy(state, room) || room.growing > state.clock.cycle) return no('There is work going on here.');
  if (squadOut(state, room)) return no('Its squad is outside.');
  if (room.type === 'residences' && reckon(state).beds - bedsIn(room) < reckon(state).people) return no('The people here need somewhere else to live first.');
  return answer(state, cost, '', [make], more());
}

/** Changed your mind while they are still working on it: it is as it was, and all of the scrap comes back. */
export function undo(state, n) {
  const room = roomOn(state, n), dig = state.silo.digging;
  if (dig?.floor === n) return answer(state, 0, '', [{ type: 'DIG', to: null }, { type: 'STORES', add: { scrap: dig.paid } }], { back: dig.paid });
  if (!room?.fresh || !isBusy(state, room)) return answer(state, 0, 'It is too late for that.', []);
  return answer(state, 0, '', [{ type: 'BUILD_UNDO', floor: n }], { back: room.paid });
}

/** What people would have to do without, or with less than they need, if this place became another kind, or ''. */
function without(state, room, type) {
  const { makes, each } = getRoom(room.type), rooms = { ...state.silo.rooms };
  if (!each) return '';
  delete rooms[room.id];
  const none = isGone({ ...state, silo: { ...state.silo, rooms } }, room.type), then = reckon({ ...state, rev: null, silo: { ...state.silo, rooms } }), { used } = then[makes], new_ = getRoom(type).makes === makes && getRoom(type).each ? fullMakes(state, type) : 0, could = Math.floor(makes === 'scrap' ? then.scrap : then[makes].could + new_);
  if (makes === 'scrap') return !none || new_ ? '' : could ? `You would make only ${could} scrap a day.` : 'Nobody would make any scrap.';
  if (makes === 'power') return none ? `It is your only ${getRoom(room.type).name}. Without it every place stands still.` : could < used + 1 ? 'Some floors would be dark.' : '';
  return !could ? `There would be no ${makes}.` : could < used ? `${makes === 'food' ? 'Food' : 'Water'} for only ${could} of ${used} people.` : '';
}

/**
 * Which Homes would go back, and to which level, with these places in the silo
 * and not those that are there now: {warn, falls: [{floor, to}]}, or nothing.
 * The button says so before, and only what it would change. `first`: what has to be said before that.
 */
function warning(state, rooms, first = '') {
  const { cycle } = state.clock, now = standing(state);
  const falls = rooms.filter((h) => h.type === 'residences' && h.rank > 1).map((h) => ({ floor: h.floor, rank: h.rank, to: staysAt(rooms, h.floor, cycle), had: staysAt(now, h.from ?? h.floor, cycle) })).filter((h) => h.to < h.rank && h.to < h.had);
  if (!falls.length) return first ? { warn: first } : {};
  const [{ to }] = falls, same = falls.every((h) => h.to === to), floors = falls.map((h) => h.floor).sort((a, b) => a - b);
  return { falls: falls.map(({ floor, to: level }) => ({ floor, to: level })), warn: `${first}${first && ' '}The Homes on ${floors.length > 1 ? 'floors' : 'floor'} ${named(floors, 9)} would go back to ${same ? `level ${to}` : 'a lower level'}.` };
}

// ------------------------------------------------------------ better ones ---

/**
 * The next level of the place on floor `n`, for scrap, and coils from the third
 * on. It counts at once, and so do the people who go to work in it for that. Where
 * it takes people who went to School there have to be enough of them who are not
 * needed somewhere else already. `raised` is what lower() needs to take it back. `reaches`: the floors with Homes it
 * does not reach yet; `lacks`: how many educated people are missing, when that is all
 * that is in the way but for the price.
 */
export function raise(state, n) {
  const room = roomOn(state, n);
  const back = (to, cost, coils) => ({ floor: n, type: room.type, rank: to, cost, coils, since: state.clock.cycle, raids: state.raids.count, had: [...room.staff] });
  if (room?.type === 'airlock') { const a = better(state), to = room.rank + 1; return { ...a, to, educated: 0, reaches: [], ...(a.ok ? { raised: back(to, a.cost, 0) } : {}) }; }
  if (!room) return answer(state, 0, 'There is nothing here.', []);
  if (room.type === 'residences') return answer(state, 0, 'Homes grow by themselves.', []);
  const next = raiseCost(room), to = room.rank + 1;
  if (!next) return answer(state, 0, 'It is as good as it can be.', []);
  const near = (rank) => wouldReach(state, n, room.type, { rank }).homes, had = near(room.rank);
  const more = { coils: next.coils, to, educated: next.educated, reaches: near(to).filter((f) => !had.includes(f)) }, no = (why) => answer(state, next.scrap, why, [], more);
  if (room.wrecked) return no('It has to be mended first.');
  if (isBusy(state, room)) return no('There is work going on here.');
  const { have, need } = reckon(state).educated, free = Math.max(0, have - need + educatedFor(room.type, room.rank));
  if (free < next.educated) return { ...no(`It needs ${next.educated} educated people, and you have ${free || 'none'} to spare.`), lacks: next.educated - free };
  const { moves, actions } = state.stores.scrap >= next.scrap && state.stores.coils >= next.coils ? staffed(state, room, to) : { moves: [], actions: [] }; // the screen asks for every place there is, and only what can be paid is ever done
  return answer(state, next.scrap, '', [{ type: 'ROOM', id: room.id, patch: { rank: to } }, ...actions, ...(to > S.unfinished && state.silo.floors[n - 1].thief ? [{ type: 'FLOOR', floor: n, patch: { thief: null } }] : [])], { ...more, raised: { ...back(to, next.scrap, next.coils), moves } });
}

/** Thinking better of that, up to the end of the next part of the day, and not once raiders have been here: as it was, and everything back. Whoever came to work there because of it goes back to where they were. */
export function lower(state, { floor, type, rank, cost, coils, since, raids, had, moves = [] }) {
  const room = roomOn(state, floor), no = (why) => answer(state, 0, why, []), before = new Set(had);
  if (state.clock.cycle > since + 1 || state.raids.count !== raids || room?.type !== type || room.rank !== rank || room.wrecked || isBusy(state, room)) return no('It is too late for that.');
  if (type === 'airlock' && state.gate.spots.some((x, k) => x && k >= BAL.gate.spots[rank - 2])) return no('Something stands beside it that needs this door.');
  const back = moves.filter((m) => state.people[m.who] && (state.people[m.who].room ?? null) === m.to), stay = room.staff.filter((id) => !back.some((m) => m.who === id)); // whoever has gone somewhere else since then stays there
  const over = stay.sort((a, b) => before.has(b) - before.has(a)).slice(jobsAt(type, rank - 1) - back.filter((m) => m.from === room.id).length);
  if ([...back.map((m) => m.who), ...over].some((id) => state.people[id]?.out)) return no('Its squad is outside.');
  return answer(state, 0, '', [{ type: 'ROOM', id: room.id, patch: { rank: rank - 1 } }, ...[...back.filter((m) => m.to != null).map((m) => m.who), ...over].map((who) => ({ type: 'UNPLACE', who })), ...back.filter((m) => m.from != null).map((m) => ({ type: 'PLACE', who: m.who, room: m.from })), { type: 'STORES', add: { scrap: cost, coils } }], { back: cost });
}

/** Mend a place that raiders wrecked. */
export function mend(state, n) {
  const room = roomOn(state, n);
  if (!room?.wrecked) return answer(state, 0, 'There is nothing broken here.', []);
  return answer(state, mendCost(room), '', [{ type: 'MENDED', floors: [n], spots: [] }]);
}

/** Two floors change places, with everybody who lives and works there. One of them may be empty. */
export function swap(state, a, b) {
  const x = roomOn(state, a), y = roomOn(state, b), no = (why) => answer(state, C.swap, why, []);
  if (a === b || (!x && !y)) return no('Pick another floor.');
  for (const [n, r] of [[a, x], [b, y]]) {
    if (!state.silo.floors[n - 1]?.open) return no('It has to be opened first.');
    if (r && getRoom(r.type).fixed) return no('The Gate stays where it is.');
    if (r && (isBusy(state, r) || r.growing > state.clock.cycle)) return no('There is work going on there.');
    if (r && squadOut(state, r)) return no('Its squad is outside.');
  }
  const after = [...standing(state).filter((r) => r !== x && r !== y), ...[[x, b], [y, a]].filter(([r]) => r).map(([r, n]) => ({ ...r, floor: n, from: r.floor }))];
  return answer(state, C.swap, '', [{ type: 'SWAP', a, b }], warning(state, after));
}
/** They change places again, and the scrap comes back. */
export function swapBack(state, a, b) {
  const x = swap(state, a, b), ok = x.ok || x.short;
  return { ...x, ok, cost: 0, back: C.swap, actions: ok ? [{ type: 'SWAP', a, b }, { type: 'STORES', add: { scrap: C.swap } }] : [] };
}

/** What the player calls a floor. Nothing: what it is. */
export const rename = (state, n, text) => { const room = roomOn(state, n), name = String(text || '').replace(/\s+/g, ' ').trim().slice(0, BAL.meta.nameLength); return room ? { ok: true, cost: 0, why: '', actions: [{ type: 'ROOM', id: room.id, patch: { name } }] } : { ok: false, cost: 0, why: 'There is nothing here.', actions: [] }; };

/** People who are on a trip still have their places in the Barracks, and must find them again. */
const squadOut = (state, room) => room.staff.some((id) => state.people[id]?.out);

// ------------------------------------------------------ before it is built ---

/**
 * What a kind of place on floor `n` would do for the Homes around it, before it
 * is there: {from, to: the floors it reaches, homes: [floors that would have one
 * more nice place], near: how many live there, noisy: [floors it would bother],
 * hear: how many live there}. `rank`: at this level.
 */
export function wouldReach(state, n, type, { rank = 1 } = {}) {
  const r = reckon(state), homes = r.homes.filter((h) => h.floor !== n), near = isNear(type), far = reachOf(type, rank), at = roomOn(state, n), who = (list) => list.reduce((k, h) => k + r.living.get(h.id).length, 0);
  const nicer = near ? homes.filter((h) => { const had = r.reaching(h.floor)[type]; return Math.abs(h.floor - n) <= far && (!had || had === at); }) : [];
  const noisy = getRoom(type).noisy ? homes.filter((h) => Math.abs(h.floor - n) <= BAL.reach.noise) : [];
  return { from: near ? Math.max(1, n - far) : n, to: near ? Math.min(S.totalFloors, n + far) : n, homes: nicer.map((h) => h.floor), near: who(nicer), noisy: noisy.map((h) => h.floor), hear: who(noisy) };
}

/** The empty floors, the best for this kind of place first: near the Homes it is for, or else out of their way, so that the floors beside them are left for what is nice. */
export function bestFloors(state, type) {
  const r = reckon(state), away = (n) => Math.min(S.totalFloors, ...r.homes.map((h) => Math.abs(h.floor - n)));
  const points = (n) => {
    if (type === 'residences') return r.levelAt(n);
    if (type === 'sheriff') return guards(state, n); // as high up as can be
    const w = wouldReach(state, n, type);
    return isNear(type) ? w.near + w.homes.length : away(n) - w.noisy.length * 100;
  };
  const list = state.silo.floors.filter((f) => isEmpty(state, f.n)).map((f) => f.n), by = new Map(list.map((n) => [n, points(n)]));
  return list.sort((a, b) => by.get(b) - by.get(a) || a - b);
}
/**
 * Where Build offers it first: the best empty floor, or else the next one down,
 * or null while the crew is busy there. Where there is none of what nobody can
 * live without, and that floor cannot be had now, it goes in place of something else: the way back is never further than that.
 */
export function floorFor(state, type) {
  const [best] = bestFloors(state, type), next = nextFloor(state);
  if (best) return best;
  if (isGone(state, type) && (!next || state.silo.digging || floorCost(next, state) + priceOf(state, type) > state.stores.scrap)) return spareFloor(state, type);
  return state.silo.digging ? null : next;
}
/** With no empty floor: the one that could be this instead and be missed the least, before any whose end has to be warned of, or null. What is for the Homes near it never goes where it would reach nobody new, nor in place of Homes or something else that is for them. And nothing goes in place of the only one of its kind, or of a Farm, a Water Plant or a Generator that is needed, unless there is none of what nobody can live without. */
export function spareFloor(state, type) {
  const near = isNear(type), gains = (r) => (near ? wouldReach(state, r.floor, type).near : 0), has = reckon(state), none = isGone(state, type);
  const needed = (r) => { const of = has[getRoom(r.type).makes]; return howMany(state, r.type) < 2 || of?.could - fullMakes(state, r.type, r.rank) < of?.used; };
  const list = standing(state).filter((r) => r.type !== type && !getRoom(r.type).fixed && !(near && (r.type === 'residences' || isNear(r.type) || !gains(r))) && (none || !needed(r))).map((r) => ({ r, a: build(state, r.floor, type) })).filter(({ a }) => !a.why), many = (t) => list.filter(({ r }) => r.type === t).length;
  return list.sort(({ r: a, a: x }, { r: b, a: y }) => (none && needed(a) - needed(b)) || gains(b) - gains(a) || !!x.warn - !!y.warn || many(b.type) - many(a.type) || a.rank - b.rank || b.floor - a.floor)[0]?.r.floor ?? null;
}
/** All the beds there will be once every one of these Homes is as big as these places let it grow. */
const bedsWith = (state, rooms) => rooms.reduce((n, h) => n + (h.type === 'residences' ? bedsAt(h.type, staysAt(rooms, h.floor, state.clock.cycle)) : 0), 0);
const swapped = (rooms, a, b) => rooms.map((r) => (r.floor === a ? { ...r, floor: b, from: a } : r.floor === b ? { ...r, floor: a, from: b } : r));
/** What it would do for the Homes if two floors changed places: {beds: how many more, once they have grown, homes: [floors of those that would grow]}. */
export function swapBrings(state, a, b) {
  const all = standing(state), then = swapped(all, a, b), { cycle } = state.clock, homes = then.filter((h) => h.type === 'residences' && staysAt(then, h.floor, cycle) > staysAt(all, h.from ?? h.floor, cycle));
  return { beds: bedsWith(state, then) - bedsWith(state, all), homes: homes.map((h) => h.from ?? h.floor) };
}
/** Every floor that floor `n` could change places with, those first that would bring the most beds, and then the nearest: [{with, beds, homes}]. Not one with the same on it, which would change nothing. */
export function swapsFor(state, n) {
  const x = roomOn(state, n), open = state.silo.floors.filter((f) => f.open && f.n !== n).map((f) => f.n), same = (y) => y?.type === x.type && (y.rank === x.rank || x.type === 'residences');
  return open.filter((k) => !same(roomOn(state, k)) && !(roomOn(state, k) && getRoom(roomOn(state, k).type).fixed) && !(roomOn(state, k) && isBusy(state, roomOn(state, k)))).map((k) => ({ with: k, ...swapBrings(state, n, k) })).sort((a, b) => b.beds - a.beds || Math.abs(a.with - n) - Math.abs(b.with - n));
}
/** All the beds near a School. */
const nearSchool = (rooms) => { const schools = rooms.filter((x) => x.type === 'schoolhouse'); return schools.length ? rooms.reduce((n, h) => n + (h.type === 'residences' && schools.some((x) => Math.abs(x.floor - h.floor) <= reachOf(x.type, x.rank)) ? bedsIn(h) : 0), 0) : 0; };
/** The two floors that would bring the most beds by changing places, Homes grown and all: {floor, with, beds: how many more, homes: [floors of those that would grow]}, or null. Never for less than one level of one of them, and never so that fewer children live near a School. */
export function bestSwap(state) {
  const all = standing(state), now = bedsWith(state, all), school = nearSchool(all), open = state.silo.floors.filter((f) => f.open && f.n > 1).map((f) => f.n), counts = (r) => !!r && (r.type === 'residences' || isNear(r.type) || getRoom(r.type).noisy);
  let best = null;
  for (const a of open) for (const b of open) {
    const x = roomOn(state, a), y = roomOn(state, b);
    if (a === b || !x || (y && b < a) || (x.type === y?.type && x.rank === y.rank) || !(counts(x) || counts(y))) continue;
    const beds = bedsWith(state, swapped(all, a, b)) - now;
    if (beds > (best?.beds ?? BAL.beds[1] - BAL.beds[0] - 1) && nearSchool(swapped(all, a, b)) >= school && !swap(state, a, b).why.replace(/^You have .*/, '')) best = { floor: a, with: b, beds };
  }
  return best && { ...best, homes: swapBrings(state, best.floor, best.with).homes };
}
/** "Make it level 3", and at the last one "Make it a Grand Farm": what is on the button. */
export const raiseWords = (room) => (room.rank + 1 < S.ranks ? `Make it level ${room.rank + 1}` : `Make it ${getRoom(room.type).many ? '' : 'a '}${atLevel(room.type, room.rank + 1)}`);
