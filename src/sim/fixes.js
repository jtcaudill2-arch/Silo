/**
 * fixes.js: which rooms could answer a need. The orange card points at these
 * and says why; it never does anything itself.
 */
import { BAL, TIME } from '../config/balance.js';
import { getRoom, SUPPLIES } from '../data/rooms.js';
import { levelPlan } from '../data/levels.js';
import { RESEARCH } from '../data/research.js';
import { reckon, inUse, placesIn, isBusy, shareOf } from './reckon.js';
import { nextLevel, levelCost, lightCost, mendCost, depthAllowed, digNeeds, light } from './build.js';
import { everybody, canWork, freePeople, hurtPeople } from './people.js';

const rooms = (state) => Object.values(state.silo.rooms).sort((a, b) => a.floor - b.floor || a.slot - b.slot);
export const roomsOf = (state, type) => rooms(state).filter((r) => r.type === type);
export const darkRooms = (state, type = null) => rooms(state).filter((r) => !r.lit && !r.wrecked && (!type || r.type === type) && !state.silo.floors[r.floor - 1].lodgers);
export const emptyPlaces = (state, type) => roomsOf(state, type).filter((r) => inUse(state, r) && r.staff.length < placesIn(r));
const on = (r) => `on level ${r.floor}`;

/** Is there one of these behind the next door? */
export function behindNext(state, type) {
  const n = nextLevel(state);
  if (n == null || n > depthAllowed(state) || state.silo.digging || levelCost(n) > reckon(state).cap) return null;
  return levelPlan(n, state.meta.seed).some((r) => r.type === type) ? n : null;
}

/**
 * Up to three places that would help, best first: {why, targets}.
 * One that raiders wrecked, then an empty place in a lit room, then one the crew is making, then a dark room, then a door, then a room to turn into one.
 * `another`: one more of them is wanted, so an empty place in one that has people does not count.
 * `need`: how much it matters, from RANK. Nobody is asked to leave a job that matters as much.
 */
export function fixesFor(state, type, { another = false, need = RANK.scrap } = {}) {
  const def = getRoom(type), name = def.name, a = def.many ? name : `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`, is = def.many ? 'There are' : 'There is';
  const targets = [], says = [];
  const broken = roomsOf(state, type).find((r) => r.wrecked);
  if (broken) { targets.push({ room: broken.id }); says.push(`Raiders wrecked the ${name} ${on(broken)}. It costs ${mendCost(broken)} scrap to mend.`); }
  const free = freePeople(state).length, gaps = emptyPlaces(state, type).filter((r) => !another || !r.staff.length).sort((a, b) => a.staff.length / placesIn(a) - b.staff.length / placesIn(b));
  // No use in an empty place, or in lighting another room, with nobody to put in it.
  const idle = gaps[0] || (!broken && !roomsOf(state, type).some((r) => isBusy(state, r)) && darkRooms(state, type)[0]);
  if (idle && def.crew && !anybodyFor(state, type, need)) return nobodyFor(state, { room: idle.id });
  // With nobody free, somebody has to leave another job. That still beats lighting one with nobody to put in it.
  if (gaps.length) {
    const r = gaps[0], n = placesIn(r) - r.staff.length;
    targets.push({ room: r.id });
    says.push(`The ${name} ${on(r)} ${!r.staff.length ? 'is empty' : n === 1 ? 'has an empty place' : `has ${n} empty places`}.${free ? '' : ' Somebody could leave another job for it.'}`);
  }
  const soon = roomsOf(state, type).find((r) => isBusy(state, r));
  if (soon) { targets.push({ room: soon.id }); says.push(`The crew is making ${a} ${on(soon)}. ${def.many ? 'They are' : 'It is'} ready ${soonText(state, soon.busyUntil)}.`); }
  for (const r of darkRooms(state, type).filter((x) => light(state, x.id).ok || state.stores.scrap < 1e9).slice(0, 2)) { targets.push({ room: r.id }); says.push(`${is} ${def.many ? '' : 'a '}dark ${name} ${on(r)}.`); }
  const door = behindNext(state, type);
  if (targets.length < 2 && door) { targets.push({ door }); says.push(`${is} ${a} behind the door of level ${door}. It costs ${levelCost(door)} scrap.`); }
  // Already on its way: the crew is at the door it is behind.
  const dig = state.silo.digging?.floor;
  if (!targets.length && dig && levelPlan(dig, state.meta.seed).some((r) => r.type === type)) { targets.push({ door: dig }); says.push(`${is} ${a} on level ${dig}. The crew is cutting the door open.`); }
  // Not before the player has been told that a room can change, nor into a kind they have never seen: there is no button for it.
  if (!targets.length && state.met[type] && (state.lessons.done.refit || state.lessons.now === 'refit' || state.stats.refits)) {
    const spare = spareRoom(state, type);
    if (spare) { targets.push({ room: spare.id }); says.push(`The ${getRoom(spare.type).name} ${on(spare)} could be turned into ${a}.`); }
  }
  if (!targets.length && nextLevel(state)) {
    const shut = shutDoor(state);
    if (shut) { targets.push(...shut.targets); says.push(shut.why); }
    else if (type !== 'storage_depot' && levelCost(nextLevel(state)) > reckon(state).cap) { const f = fixesFor(state, 'storage_depot'); targets.push(...f.targets); says.push(`Level ${nextLevel(state)} costs more than your stores can hold. ${f.why}`); }
    else { targets.push({ door: nextLevel(state) }); says.push('You could look on the next level down.'); }
  }
  return { why: says[0] || '', targets: targets.slice(0, 3) };
}

const soonText = (state, until) => (Math.floor(until / TIME.cyclesPerDay) + 1 > state.clock.day ? 'tomorrow' : 'later today');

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

/** Is there anybody for this: somebody free, or somebody whose job matters less than `need`? */
export const anybodyFor = (state, type, need = RANK.scrap) => everybody(state).some((p) => canWork(p) && (p.room == null || missed(state, p, type).n < need));

/** Everybody is doing something that matters more. What would bring more people? */
function nobodyFor(state, target) {
  const floor = state.silo.floors.find((f) => f.open && f.asleep && !f.lodgers), beds = reckon(state).freeBeds;
  if (beds > 0 && floor) return { why: `Nobody can be spared for it, but ${floor.asleep === 1 ? '1 person is' : `${floor.asleep} people are`} asleep on level ${floor.n}.`, targets: [{ floor: floor.n }] };
  if (beds <= 0) { const f = fixesFor(state, 'residences'); return { why: `Nobody can be spared for it, and the beds are full. ${f.why}`, targets: f.targets }; }
  return { why: 'Nobody can be spared for it. More people come every few days while beds are free.', targets: [state.shown.people ? { button: 'people' } : target], stuck: true };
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

/**
 * The first thing in the way of a place the card points at, when something the
 * player already has would clear it: {why, targets}, or null.
 */
export function inTheWay(state, target, { urgent = false } = {}) {
  const room = target?.room != null ? state.silo.rooms[target.room] : null, r = reckon(state);
  // No power for it.
  if (room && !room.lit && !room.wrecked && room.type !== 'generator_hall' && r.spare < room.width) {
    const def = getRoom(room.type), f = fixesFor(state, 'generator_hall', { need: urgent ? RANK.out : RANK.scrap });
    return { why: `The ${def.name} ${on(room)} ${def.many ? 'need' : 'needs'} ${room.width} power. ${f.why}`, targets: f.targets };
  }
  if (urgent) return null; // no time to go and earn it
  // Not enough scrap, with people doing nothing and a Scrapyard that has room for them.
  const cost = target?.door ? levelCost(target.door) : room?.wrecked ? mendCost(room) : room && !room.lit ? lightCost(room) : 0;
  const short = cost - Math.floor(state.stores.scrap), free = freePeople(state).length;
  const yard = short > 0 && free && !(target.door && state.silo.digging) && emptyPlaces(state, 'recycling').find((x) => !r.dark.has(x.id));
  if (!yard) return null;
  const n = placesIn(yard) - yard.staff.length;
  return { why: `${short} scrap short, and ${free === 1 ? 'somebody is' : `${free} people are`} free. The Scrapyard ${on(yard)} has ${n === 1 ? 'an empty place' : `${n} empty places`}.`, targets: [{ room: yard.id }] };
}

/** A room that would be missed least, to turn into something else. */
export function spareRoom(state, not) {
  const r = reckon(state);
  const list = rooms(state).filter((x) => x.type !== not && !getRoom(x.type).fixed && !(x.busyUntil > state.clock.cycle) && !state.silo.floors[x.floor - 1].lodgers);
  const score = (x) => (x.type === 'storage_depot' ? 0 : !x.lit ? 1 : x.type === 'recycling' && roomsOf(state, 'recycling').filter((y) => y.lit).length > 2 ? 2 : 9);
  const best = list.sort((a, b) => score(a) - score(b) || a.floor - b.floor)[0];
  return best && score(best) < 9 && r ? best : null;
}

export const supplyRoom = (key) => SUPPLIES[key].from;
