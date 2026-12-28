/**
 * build.js: what the player can do to the silo, and what it costs.
 *
 * Each of these answers {ok, cost, why, actions}. Nothing happens until the
 * actions are dispatched, so the screen can show what they would change first
 * (core/preview.js) and the player can say no.
 */
import { BAL, TIME } from '../config/balance.js';
import { getRoom, CHOICES } from '../data/rooms.js';
import { RESEARCH } from '../data/research.js';
import { reckon, has, placesIn, isBusy, starsAt, powerFor } from './reckon.js';
import { bestFor, freePeople, canWork, legendHere } from './people.js';
import { comeOver } from './spots.js';

const C = BAL.cost, S = BAL.silo;

export const refitCost = (room) => C.refitPerBay * room.width;
export const rankCost = (room) => (C.rankPerBay[room.rank + 1] || 0) * room.width;
export const mendCost = (room) => C.mendPerBay * room.width;
/** What the door of level `n` costs; less with the Locksmith here. */
export function levelCost(n, state = null) {
  const plain = Math.round((Math.min(n, C.levelTo) ** 2 * C.levelSquare) / 10) * 10 + Math.max(0, n - C.levelTo) * C.levelThen;
  return Math.max(0, plain - (state && legendHere(state, 'locksmith') ? BAL.legends.lock : 0));
}

/** "You have 210. About 2 minutes more." */
export function shortBy(state, cost) {
  const have = Math.floor(state.stores.scrap), n = Math.ceil(cost - state.stores.scrap);
  if (n <= 0) return '';
  if (cost > reckon(state).cap) return `Your stores hold ${reckon(state).cap}. This needs ${cost}.`;
  const a = reckon(state).scrap.net;
  if (a <= 0) return `You have ${have} scrap, and nobody is making any.`;
  const minutes = Math.ceil((n / a) * TIME.cyclesPerDay); // a part of a day is a minute
  return `You have ${have} scrap. ${minutes === 1 ? 'Enough in a minute.' : minutes < 60 ? `Enough in about ${minutes} minutes.` : 'That is a long way off.'}`;
}

const pay = (cost) => (cost ? [{ type: 'STORES', add: { scrap: -cost } }] : []);
const answer = (state, cost, why, actions) => {
  const short = why ? '' : shortBy(state, cost);
  return { ok: !why && !short, cost, why: why || short, actions: why ? [] : [...pay(cost), ...actions] };
};

/** Who goes in when a room comes on: the best of those who are free, or else whoever can be spared from another job. */
export function goIn(state, room) {
  const def = getRoom(room.type), places = placesIn(room) - room.staff.length;
  if (places <= 0) return [];
  const free = bestFor(state, def.talent, places);
  return (free.length ? free : comeOver(state, room).slice(0, places)).map((p) => ({ type: 'PLACE', who: p.id, room: room.id }));
}

const lodged = (state, floor) => !!state.silo.floors[floor - 1].lodgers;
/** Whoever was hiding in there runs when the lights come on. */
const caught = (room) => (room.thief ? [{ type: 'STAT', key: 'thieves' }] : []);

const noPower = (state, need, spare = reckon(state).spare) => (need && spare < need ? `Needs ${need} power. You have ${Math.max(0, Math.floor(spare))}.` : '');

/** Light a dark room. It is free, it happens at once, and people walk in. */
export function light(state, id) {
  const room = state.silo.rooms[id];
  if (!room || room.lit) return answer(state, 0, 'It is already lit.', []);
  if (room.wrecked) return answer(state, 0, 'It has to be put right first.', []);
  if (lodged(state, room.floor)) return answer(state, 0, 'Somebody is living on this level.', []);
  const why = noPower(state, powerFor(room));
  if (why) return { ...answer(state, 0, why, []), needs: 'power' };
  const who = getRoom(room.type).crew ? goIn(state, { ...room, lit: true }) : [];
  if (getRoom(room.type).crew && !who.length) return { ...answer(state, 0, 'Nobody can be spared to go in.', []), needs: 'people' };
  return { ...answer(state, 0, '', [{ type: 'ROOM', id, patch: { lit: true, thief: null } }, ...caught(room), ...who]), who: who.map((a) => a.who) };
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
  const cost = refitCost(room), why = noPower(state, powerFor({ ...room, type }), reckon(state).spare + (room.lit && !room.wrecked ? powerFor(room) : 0));
  if (why) return answer(state, cost, why, []);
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
  if (!room?.lit || next > 3 || getRoom(room.type).fixed || room.type === 'airlock') return answer(state, 0, 'It cannot be made any better.', []);
  if (next > 2 && !has(state, 'home_2')) return answer(state, rankCost(room), `Needs research: ${RESEARCH.home_2.name}.`, []);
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
  if (state.silo.digging) return answer(state, levelCost(n, state), `The crew is still cutting level ${state.silo.digging.floor} open.`, []);
  const needs = digNeeds(state);
  if (needs) return answer(state, levelCost(n, state), `Needs research: ${RESEARCH[needs].name}.`, []);
  const shifts = S.digShifts.find(([to]) => n <= to)[1];
  return answer(state, levelCost(n, state), '', [{ type: 'DIG', floor: n, since: state.clock.cycle, until: state.clock.cycle + shifts }]);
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

/** Send somebody to a room, in place of `instead` if it is full. They stay there until the player says otherwise. */
export function place(state, who, id, instead = null) {
  const p = state.people[who], room = state.silo.rooms[id];
  if (!p || !room) return answer(state, 0, 'Not here.', []);
  if (!canWork(p)) return answer(state, 0, p.hurt ? `${p.firstName} is hurt.` : p.out ? `${p.firstName} is outside.` : `${p.firstName} is too young to work.`, []);
  if (!getRoom(room.type).crew) return answer(state, 0, 'Nobody works in here.', []);
  if (!room.lit || room.wrecked || isBusy(state, room)) return answer(state, 0, 'It has to be lit first.', []);
  const full = room.staff.filter((x) => x !== who).length >= placesIn(room);
  const out = full ? instead ?? weakest(state, room) : null;
  if (full && (out == null || state.people[out]?.out)) return answer(state, 0, 'Everybody in it is outside.', []);
  return answer(state, 0, '', [...(out != null ? [{ type: 'UNPLACE', who: out }] : []), { type: 'PLACE', who, room: id, pin: true }]);
}
/** Whoever the player has put somewhere may be moved again. */
export const pinned = (state) => Object.values(state.people).filter((p) => p.pin);
export const unpin = (state, who = pinned(state).map((p) => p.id)) => answer(state, 0, who.some((id) => state.people[id]?.pin) ? '' : 'Nobody has been put anywhere.', who.map((id) => ({ type: 'PERSON', id, patch: { pin: false } })));

/** Whoever does least in a full room makes way. */
function weakest(state, room) {
  return room.staff.map((id) => state.people[id]).filter((p) => p && !p.out)
    .sort((a, b) => !!a.pin - !!b.pin || starsAt(a, room.type) - starsAt(b, room.type) || b.id - a.id)[0]?.id ?? null;
}
