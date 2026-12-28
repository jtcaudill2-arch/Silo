/**
 * build.js: what the player can do to the silo, and what it costs.
 *
 * Each of these answers {ok, cost, why, actions}. Nothing happens until the
 * actions are dispatched, so the screen can show what they would change first
 * (core/preview.js) and the player can say no.
 */
import { BAL } from '../config/balance.js';
import { getRoom, CHOICES } from '../data/rooms.js';
import { RESEARCH } from '../data/research.js';
import { reckon, has, placesIn, isBusy } from './reckon.js';
import { bestFor, freePeople, canWork } from './people.js';

const C = BAL.cost, S = BAL.silo;

const deeper = (floor) => Math.floor((floor - 1) / 10) * C.lightDeeper;
export const lightCost = (room) => (C.lightPerBay + deeper(room.floor)) * room.width;
export const refitCost = (room) => (C.lightPerBay + deeper(room.floor) + C.refitExtraPerBay) * room.width;
export const rankCost = (room) => (C.rankPerBay[room.rank + 1] || 0) * room.width;
export const mendCost = (room) => C.mendPerBay * room.width;
export const levelCost = (n) => n * C.levelTimes;

/** "32 short. About half a day." */
export function shortBy(state, cost) {
  const n = Math.ceil(cost - state.stores.scrap);
  if (n <= 0) return '';
  if (cost > reckon(state).cap) return `Your stores hold ${reckon(state).cap}. This needs ${cost}.`;
  const a = reckon(state).scrap.net;
  if (a <= 0) return `${n} scrap short, and nobody is making any.`;
  const days = n / a;
  return `${n} scrap short. ${days <= 0.3 ? 'A quarter of a day.' : days <= 0.6 ? 'About half a day.' : days < 1.5 ? 'About a day.' : `About ${Math.round(days)} days.`}`;
}

const pay = (cost) => (cost ? [{ type: 'STORES', add: { scrap: -cost } }] : []);
const answer = (state, cost, why, actions) => {
  const short = why ? '' : shortBy(state, cost);
  return { ok: !why && !short, cost, why: why || short, actions: why ? [] : [...pay(cost), ...actions] };
};

const withNote = (note, a) => ({ ...a, note });

/** Put the best free people into a room that has places going. */
export function fill(state, room, type = room.type, n = null) {
  const def = getRoom(type);
  const places = def.crew * room.width - (type === room.type ? room.staff.length : 0);
  return bestFor(state, def.talent, Math.min(places, n ?? places)).map((p) => ({ type: 'PLACE', who: p.id, room: room.id }));
}

const lodged = (state, floor) => !!state.silo.floors[floor - 1].lodgers;
/** Whoever was hiding in there runs when the lights come on. */
const caught = (room) => (room.thief ? [{ type: 'STAT', key: 'thieves' }] : []);

/** Light a dark room. It happens at once, and free people walk in. */
export function light(state, id, { crew = true } = {}) {
  const room = state.silo.rooms[id];
  if (!room || room.lit) return answer(state, 0, 'It is already lit.', []);
  if (lodged(state, room.floor)) return answer(state, lightCost(room), 'Somebody is living on this level.', []);
  const def = getRoom(room.type);
  const spare = reckon(state).spare;
  if (def.makes !== 'power' && spare < room.width) return answer(state, lightCost(room), `Needs ${room.width} power. You have ${Math.max(0, Math.floor(spare))}.`, []);
  const nobody = def.crew && !freePeople(state).length;
  return withNote(nobody ? 'Nobody is free. You would have to move somebody here.' : '', answer(state, lightCost(room), '', [{ type: 'ROOM', id, patch: { lit: true, thief: null } }, ...caught(room), ...(crew ? fill(state, room) : [])]));
}

/** People who are on a trip still have their places in the Barracks, and must find them again. */
const squadOut = (state, room) => room.staff.some((id) => state.people[id]?.out);

/** What this room could be turned into, the most useful first. */
export function refitChoices(state, room) {
  const met = new Set(CHOICES.filter((t) => state.met[t]));
  return CHOICES.filter((t) => t !== room.type && met.has(t));
}

/** Turn a room into another. Ready in one part of the day, and lit. */
export function refit(state, id, type) {
  const room = state.silo.rooms[id];
  if (!room || getRoom(room.type).fixed) return answer(state, 0, 'The door stays where it is.', []);
  if (isBusy(state, room)) return answer(state, 0, 'There is work going on in here.', []);
  if (lodged(state, room.floor)) return answer(state, refitCost(room), 'Somebody is living on this level.', []);
  if (squadOut(state, room)) return answer(state, 0, 'Its squad is outside.', []);
  const cost = refitCost(room), def = getRoom(type);
  const spare = reckon(state).spare + (room.lit && room.type !== 'generator_hall' ? room.width : 0);
  if (def.makes !== 'power' && spare < room.width) return answer(state, cost, `Needs ${room.width} power. You have ${Math.max(0, Math.floor(spare))}.`, []);
  return answer(state, cost, '', [{ type: 'REFIT', id, to: type, paid: cost, until: state.clock.cycle + S.refitShifts }, ...caught(room)]);
}

/** Changed your mind while they are still working on it: all of the scrap comes back. */
export function undoRefit(state, id) {
  const room = state.silo.rooms[id];
  if (!room?.was || !isBusy(state, room)) return answer(state, 0, 'It is too late for that.', []);
  return answer(state, 0, '', [{ type: 'REFIT_UNDO', id }]);
}

/** Raise a room to the next rank. */
export function raise(state, id) {
  const room = state.silo.rooms[id];
  const next = (room?.rank || 1) + 1;
  const needs = Object.values(RESEARCH).find((r) => r.rank === next);
  if (!room?.lit || !needs || getRoom(room.type).fixed) return answer(state, 0, 'It cannot be made any better.', []);
  if (!has(state, needs.id)) return answer(state, rankCost(room), `Needs research: ${needs.name}.`, []);
  if (isBusy(state, room)) return answer(state, 0, 'There is work going on in here.', []);
  return answer(state, rankCost(room), '', [{ type: 'ROOM', id, patch: { rank: next } }]);
}

/** Put right a room that raiders wrecked. */
export function mend(state, id) {
  const room = state.silo.rooms[id];
  if (!room?.wrecked) return answer(state, 0, 'There is nothing broken in here.', []);
  return answer(state, mendCost(room), '', [{ type: 'ROOM', id, patch: { wrecked: false } }, { type: 'FILL', id }]);
}

/** The next sealed level, or null at the bottom. */
export const nextLevel = (state) => state.silo.floors.find((f) => !f.open)?.n ?? null;

export function depthAllowed(state) {
  let n = S.depth.start;
  for (const id of state.research.done) n = Math.max(n, S.depth[id] || 0);
  return n;
}

/** The research the next door waits for, or null. */
export function digNeeds(state) {
  const n = nextLevel(state);
  return n != null && n > depthAllowed(state) ? Object.keys(S.depth).find((id) => S.depth[id] >= n) : null;
}

export function open(state) {
  const n = nextLevel(state);
  if (n == null) return answer(state, 0, 'There is nothing below this.', []);
  if (state.silo.digging) return answer(state, levelCost(n), `The crew is still cutting level ${state.silo.digging.floor} open.`, []);
  const needs = digNeeds(state);
  if (needs) return answer(state, levelCost(n), `Needs research: ${RESEARCH[needs].name}.`, []);
  const shifts = S.digShifts.find(([to]) => n <= to)[1];
  return answer(state, levelCost(n), '', [{ type: 'DIG', floor: n, since: state.clock.cycle, until: state.clock.cycle + shifts }]);
}

/** Wake the people asleep on a level. Each needs a bed. */
export function wake(state, n) {
  const floor = state.silo.floors[n - 1];
  const asleep = floor?.asleep || 0, beds = Math.max(0, reckon(state).freeBeds);
  if (floor?.lodgers) return answer(state, 0, 'Somebody is living on this level.', []);
  if (!asleep) return answer(state, 0, 'Nobody is asleep here.', []);
  if (!beds) return answer(state, 0, 'Every bed is taken. They need one each.', []);
  return answer(state, 0, '', [{ type: 'WAKE', floor: n, count: Math.min(asleep, beds) }]);
}

/** Send somebody to a room, in place of `instead` if it is full. */
export function place(state, who, id, instead = null) {
  const p = state.people[who], room = state.silo.rooms[id];
  if (!p || !room) return answer(state, 0, 'Not here.', []);
  if (!canWork(p)) return answer(state, 0, p.hurt ? `${p.firstName} is hurt.` : p.out ? `${p.firstName} is outside.` : `${p.firstName} is too young to work.`, []);
  if (!getRoom(room.type).crew) return answer(state, 0, 'Nobody works in here.', []);
  if (!room.lit || room.wrecked || isBusy(state, room)) return answer(state, 0, 'It has to be lit first.', []);
  const full = room.staff.filter((x) => x !== who).length >= placesIn(room);
  const out = full ? instead ?? weakest(state, room) : null;
  if (full && (out == null || state.people[out]?.out)) return answer(state, 0, 'Everybody in it is outside.', []);
  return answer(state, 0, '', [...(out != null ? [{ type: 'UNPLACE', who: out }] : []), { type: 'PLACE', who, room: id }]);
}
export function unplace(state, who) {
  const p = state.people[who];
  return answer(state, 0, p?.out ? `${p.firstName} is outside.` : p?.room == null ? 'Already free.' : '', [{ type: 'UNPLACE', who, own: true }]);
}

/** Whoever does least in a full room makes way. */
function weakest(state, room) {
  const def = getRoom(room.type);
  return room.staff.map((id) => state.people[id]).filter((p) => p && !p.out)
    .sort((a, b) => (a.talent === def.talent) - (b.talent === def.talent) || b.id - a.id)[0]?.id ?? null;
}
