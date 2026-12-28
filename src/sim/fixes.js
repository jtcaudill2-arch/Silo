/**
 * fixes.js: which rooms could answer a need. The orange card points at these
 * and says why; it never does anything itself.
 */
import { BAL } from '../config/balance.js';
import { getRoom, SUPPLIES } from '../data/rooms.js';
import { levelPlan } from '../data/levels.js';
import { RESEARCH } from '../data/research.js';
import { reckon, inUse, placesIn, isBusy, shareOf, powerFor } from './reckon.js';
import { nextLevel, levelCost, mendCost, rankCost, raise, light, depthAllowed, digNeeds } from './build.js';
import { hurtPeople } from './people.js';
import { doorStrength } from './fights.js';
import { nextRaid } from './raids.js';

const rooms = (state) => Object.values(state.silo.rooms).sort((a, b) => a.floor - b.floor || a.slot - b.slot);
export const roomsOf = (state, type) => rooms(state).filter((r) => r.type === type);
export const darkRooms = (state, type = null) => rooms(state).filter((r) => !r.lit && !r.wrecked && (!type || r.type === type) && !state.silo.floors[r.floor - 1].lodgers);
export const emptyPlaces = (state, type) => roomsOf(state, type).filter((r) => inUse(state, r) && r.staff.length < placesIn(r));
/** Places to work in the rooms that are on, with nobody in them. */
export const gapsIn = (state) => rooms(state).filter((r) => inUse(state, r)).reduce((n, r) => n + placesIn(r) - r.staff.length, 0);
const on = (r) => `on level ${r.floor}`;
const aA = (def) => (def.many ? def.name : `${/^[AEIOU]/.test(def.name) ? 'an' : 'a'} ${def.name}`);

/** Is there one of these behind the next door, and could that door be opened? */
export function behindNext(state, type) {
  const n = nextLevel(state);
  if (n == null || n > depthAllowed(state) || state.silo.digging || levelCost(n, state) > reckon(state).cap) return null;
  return levelPlan(n, state.meta.seed).some((r) => r.type === type) ? n : null;
}

/** Making one of these better changes something the silo has a use for today. */
function useful(state, room) {
  const r = reckon(state), key = getRoom(room.type).makes;
  if (key === 'scrap') return true;
  if (key) return (key === 'power' ? r.spare : r[key].net) <= (key === 'medicine' ? 0 : BAL.spots.plenty);
  if (room.type === 'barracks') return doorStrength(state).strength < nextRaid(state) * BAL.spots.guards;
  return room.type === 'laboratory' ? !!state.research.now : room.type === 'cafeteria' && r.meals < r.people;
}

/** The best room of a kind to make better, if any can be: the most people in it, then the cheapest. Of any kind: only where it would be of use, and Scrapyards first. */
export function betterRoom(state, type = null) {
  const could = (r) => { const a = raise(state, r.id); return a.actions.length > 0 && a.cost <= reckon(state).cap; };
  const list = rooms(state).filter((r) => (!type || r.type === type) && inUse(state, r) && (getRoom(r.type).crew ? r.staff.length : type) && could(r) && (type || useful(state, r)));
  return list.sort((a, b) => (type ? 0 : (b.type === 'recycling') - (a.type === 'recycling')) || b.staff.length / b.width / b.rank - a.staff.length / a.width / a.rank || rankCost(a) - rankCost(b))[0] || null;
}

/**
 * Up to three places that would help, best first: {why, targets, stuck}.
 * One that raiders wrecked, one the crew is making, a dark one somebody can go
 * into, a better one, then a door, then a room to turn into one. No door while
 * the rooms that are lit have places nobody takes.
 * `another`: more of the same room is no use, so a better one does not count.
 */
export function fixesFor(state, type, { another = false } = {}) {
  const def = getRoom(type), { name } = def, are = def.many ? 'There are' : 'There is', a = aA(def);
  const targets = [], says = [], add = (target, text) => { targets.push(target); says.push(text); };
  const broken = roomsOf(state, type).find((r) => r.wrecked);
  if (broken) add({ room: broken.id }, `Raiders wrecked the ${name} ${on(broken)}. It costs ${mendCost(broken)} scrap to put right.`);
  const soon = roomsOf(state, type).find((r) => isBusy(state, r));
  if (soon) add({ room: soon.id }, `The crew is making ${a} ${on(soon)}. ${def.many ? 'They are' : 'It is'} ready in a minute.`);
  const dark = darkRooms(state, type).map((r) => ({ r, ...light(state, r.id) }));
  for (const { r } of dark.filter((x) => x.needs !== 'people').slice(0, 2)) add({ room: r.id }, `${are} ${def.many ? 'dark' : 'a dark'} ${name} ${on(r)}.`);
  const nobody = !targets.length && dark.length > 0;
  const better = !another && betterRoom(state, type);
  if (better) add({ room: better.id }, `The ${name} ${on(better)} could be made better for ${rankCost(better)} scrap${def.crew ? ', and nobody extra is needed' : ''}.`);
  if (nobody && !targets.length) return nobodyFor(state, { room: dark[0].r.id });
  const door = gapsIn(state) <= BAL.spots.gapsForDoor && behindNext(state, type);
  if (targets.length < 2 && door) add({ door }, `${are} ${a} behind the door of level ${door}. It costs ${levelCost(door, state)} scrap.`);
  const dig = state.silo.digging?.floor;
  if (!targets.length && dig && levelPlan(dig, state.meta.seed).some((r) => r.type === type)) add({ door: dig }, `${are} ${a} on level ${dig}. The crew is cutting the door open.`);
  // Not before the player has been told that a room can change, nor into a kind they have never seen: there is no button for it.
  if (!targets.length && state.met[type] && (state.lessons.done.refit || state.lessons.now === 'refit' || state.stats.refits)) {
    const spare = spareRoom(state, type);
    if (spare) add({ room: spare.id }, `The ${getRoom(spare.type).name} ${on(spare)} could be turned into ${a}.`);
  }
  if (!targets.length && nextLevel(state)) {
    const shut = shutDoor(state);
    if (shut) { targets.push(...shut.targets); says.push(shut.why); }
    else if (type !== 'storage_depot' && levelCost(nextLevel(state), state) > reckon(state).cap) { const f = fixesFor(state, 'storage_depot'); targets.push(...f.targets); says.push(`Level ${nextLevel(state)} costs more than your stores can hold. ${f.why}`); }
    else add({ door: nextLevel(state) }, 'You could look on the next level down.');
  }
  return { why: says[0] || '', targets: targets.slice(0, 3) };
}

/** Everybody is doing something that matters. What would bring more people? */
function nobodyFor(state, target) {
  const floor = state.silo.floors.find((f) => f.open && f.asleep && !f.lodgers), beds = reckon(state).freeBeds;
  if (beds > 0 && floor) return { why: `Nobody can be spared, but ${floor.asleep === 1 ? '1 person is' : `${floor.asleep} people are`} asleep on level ${floor.n}.`, targets: [{ floor: floor.n }] };
  if (beds <= 0) { const f = fixesFor(state, 'residences'); return { why: `Nobody can be spared, and the beds are full. ${f.why}`, targets: f.targets }; }
  return { why: 'Nobody can be spared. More people come while beds are free.', targets: [state.shown.people ? { button: 'people' } : target], stuck: true };
}

/**
 * What matters more than what. Somebody is only ever asked to leave a job for
 * one that matters more, so that putting one thing right never undoes another
 * and the card cannot send anybody round in a circle.
 */
export const RANK = { spare: 0, some: 1, scrap: 2, falling: 3, out: 4, power: 5, guards: 6 };

/**
 * What it would cost to take somebody from where they work: {n, why}, with n
 * from RANK, and `why` when it is something people need. `gone` are others who
 * would be leaving as well: one farmer may not be missed where three would be.
 */
export function missed(state, p, to = null, gone = []) {
  const room = state.silo.rooms[p.room];
  if (!room || !inUse(state, room)) return { n: RANK.spare, why: '' };
  if (to && room.type === to) return { n: 9, why: '' }; // they already do the same thing
  if (room.type === 'barracks') return state.raids.coming ? { n: RANK.guards, why: 'Fewer would guard the door.' } : { n: RANK.some, why: '' };
  const key = getRoom(room.type).makes, r = reckon(state), also = [p, ...gone].filter((x) => x.room != null && getRoom(state.silo.rooms[x.room].type).makes === key);
  const left = (key === 'power' ? r.spare : r[key]?.net) - also.reduce((sum, x) => sum + shareOf(state, state.silo.rooms[x.room], x), 0);
  if (key === 'power') return left < 0 ? { n: RANK.power, why: 'The power would be short.' } : { n: left < 1 ? RANK.some : RANK.spare, why: '' };
  if (key === 'food' || key === 'water') return left >= 0 ? { n: RANK.spare, why: '' } : { n: state.stores[key] / -left <= BAL.stores.lowDays ? RANK.out : RANK.falling, why: `${SUPPLIES[key].name} would fall.` };
  if (key === 'scrap') return left >= 1 ? { n: RANK.spare, why: '' } : { n: state.stores.scrap < BAL.stores.lowScrap ? RANK.scrap : RANK.some, why: 'Nobody would be making scrap.' };
  if (key === 'medicine') return { n: hurtPeople(state).length ? RANK.some : RANK.spare, why: '' };
  return { n: RANK.some, why: '' };
}

/** Those who would be missed least first, so that however many are taken from the top, the next is the best to take as well. */
export function leastMissed(state, list, to, by) {
  const out = [], rest = [...list].sort(by), cost = (p) => missed(state, p, to, out).n;
  for (let i = 0; i < 12 && rest.length; i++) {
    let best = 0;
    for (let k = 1, n = cost(rest[0]); k < rest.length && n > 0; k++) if (cost(rest[k]) < n) { n = cost(rest[k]); best = k; }
    out.push(...rest.splice(best, 1));
  }
  const n = new Map(rest.map((p) => [p, missed(state, p, to).n]));
  return [...out, ...rest.sort((a, b) => n.get(a) - n.get(b) || by(a, b))];
}

/** The next door down waits for research: {why, targets}, or null when it does not. */
export function shutDoor(state) {
  const needs = digNeeds(state);
  if (!needs) return null;
  const why = `Level ${nextLevel(state)} needs research first: ${RESEARCH[needs].name}.`;
  if (state.shown.research) return { why, targets: [{ button: 'research' }] };
  const lab = darkRooms(state, 'laboratory')[0] || roomsOf(state, 'laboratory')[0];
  return { why, targets: lab ? [{ room: lab.id }] : [] };
}

/** A dark room the card points at has no power for it: where the power could come from instead, {why, targets}, or null. */
export function inTheWay(state, target) {
  const room = target?.room != null ? state.silo.rooms[target.room] : null;
  if (!room || room.lit || room.wrecked || !powerFor(room) || reckon(state).spare >= powerFor(room)) return null;
  const def = getRoom(room.type), f = fixesFor(state, 'generator_hall');
  return { why: `The ${def.name} ${on(room)} ${def.many ? 'need' : 'needs'} ${powerFor(room)} power. ${f.why}`, targets: f.targets };
}

/** A room that would be missed least, to turn into something else. */
export function spareRoom(state, not) {
  const r = reckon(state);
  const list = rooms(state).filter((x) => x.type !== not && !getRoom(x.type).fixed && !(x.busyUntil > state.clock.cycle) && !state.silo.floors[x.floor - 1].lodgers);
  const score = (x) => (x.type === 'storage_depot' ? 0 : !x.lit ? 1 : x.type === 'recycling' && roomsOf(state, 'recycling').filter((y) => y.lit).length > 2 ? 2 : !x.staff.length && emptyPlaces(state, x.type).length > 1 ? 3 : 9); // the last of these is lit, and nobody has gone in
  const best = list.sort((a, b) => score(a) - score(b) || a.floor - b.floor)[0];
  return best && score(best) < 9 && r ? best : null;
}

export const supplyRoom = (key) => SUPPLIES[key].from;
