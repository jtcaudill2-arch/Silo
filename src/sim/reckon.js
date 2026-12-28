/**
 * reckon.js: the arithmetic of the silo, all of it in one place.
 *
 * Every number is for one day. Everything the screen shows and everything the
 * clock pays out comes from `reckon`, so they can never disagree.
 */
import { BAL } from '../config/balance.js';
import { getRoom, STORED } from '../data/rooms.js';
import { RESEARCH } from '../data/research.js';
import { canWork, everybody } from './people.js';

const W = BAL.work;
const memo = new WeakMap();

export const has = (state, project) => state.research.done.includes(project);
/** People who can work in a room, or beds for a squad. */
export const placesIn = (room) => getRoom(room.type).crew * room.width;
export const isBusy = (state, room) => (room.busyUntil || 0) > state.clock.cycle;
/** Lit, whole, and not being worked on. It may still have no power or nobody in it. */
export const inUse = (state, room) => !!room.lit && !room.wrecked && !isBusy(state, room);
export const crewOf = (state, room) => room.staff.map((id) => state.people[id]).filter((p) => p && canWork(p));

/** The rooms on either side. */
export function beside(state, room) {
  const slots = state.silo.floors[room.floor - 1]?.slots || [];
  return [slots[room.slot - 1], slots[room.slot + room.width]]
    .filter((id) => id != null).map((id) => state.silo.rooms[id]).filter(Boolean);
}
/** The room next door that is helping this one, or null. One friend is enough. */
export function helper(state, room) {
  const friend = getRoom(room.type).friend;
  if (!friend) return null;
  return beside(state, room).find((r) => r.type === friend && inUse(state, r) && (!getRoom(friend).crew || crewOf(state, r).length)) || null;
}

/** What research has added to each person's day in rooms of this kind. */
export function extraFrom(state, type) {
  let n = 0;
  for (const id of state.research.done) n += RESEARCH[id]?.more?.[type] || 0;
  return n;
}

/** What one person does in a day in this room. */
export function shareOf(state, room, person) {
  const def = getRoom(room.type), each = def.rate + extraFrom(state, room.type);
  return each + (person && person.talent === def.talent ? def.rate * W.talent : 0);
}

/** What the room does in a day with the people in it, before any shortage of power, and why. */
export function working(state, room, crew = crewOf(state, room)) {
  const def = getRoom(room.type), each = def.rate + extraFrom(state, room.type);
  if (def.flat) { const more = def.rate * room.width * W.flatRank[room.rank || 1]; return { people: def.rate * room.width, friend: 0, rank: more, all: def.rate * room.width + more }; }
  const people = crew.slice(0, placesIn(room)).reduce((sum, p) => sum + shareOf(state, room, p), 0);
  const friend = people && helper(state, room) ? each : 0;
  const rank = people ? each * room.width * ((room.rank || 1) - 1) : 0;
  return { people, friend, rank, all: people + friend + rank };
}
export const output = (state, room, crew) => working(state, room, crew).all;

/** Every number in the silo. Worked out once for each change. */
export function reckon(state) {
  const had = memo.get(state);
  if (had && state.rev != null && had.rev === state.rev) return had;

  const rooms = Object.values(state.silo.rooms).filter((r) => inUse(state, r));
  const plants = rooms.filter((r) => r.type === 'generator_hall');
  // A room the crew is still working on will want its power when it is ready, so it is not lent out.
  const users = Object.values(state.silo.rooms).filter((r) => r.lit && !r.wrecked && r.type !== 'generator_hall');
  const made = plants.reduce((n, r) => n + output(state, r), 0);
  const wanted = users.reduce((n, r) => n + r.width, 0);

  // Not enough to go round: the deepest rooms go dark first, the door last.
  const dark = new Set();
  let used = wanted;
  if (made < wanted) {
    const order = [...users].sort((a, b) => inUse(state, a) - inUse(state, b) || (a.type === 'airlock') - (b.type === 'airlock') || b.floor - a.floor || b.slot - a.slot);
    for (const r of order) {
      if (used <= made) break;
      dark.add(r.id);
      used -= r.width;
    }
  }
  const people = everybody(state);
  const hungry = state.short.food > 0 || state.short.water > 0;
  const day = {};
  for (const key of [...STORED, 'power']) day[key] = { made: 0, used: 0, net: 0, from: [] };
  const sum = { beds: 0, room: BAL.stores.base, meals: 0, arms: 0, study: 0, silos: 0, search: 0, door: 0 };
  const makes = new Map(); // room id -> what it is doing today
  for (const r of rooms) {
    const def = getRoom(r.type);
    let n = dark.has(r.id) ? 0 : output(state, r);
    if (hungry && def.makes && def.makes !== 'power') n *= W.hungry;
    makes.set(r.id, n);
    if (def.makes) {
      day[def.makes].made += n;
      if (n) day[def.makes].from.push({ room: r.id, n });
    } else if (def.does in sum) sum[def.does] += n;
  }
  day.food.used = day.water.used = people.length;
  day.medicine.used = people.filter((p) => p.hurt > 0).length;
  day.power.used = wanted;
  for (const d of Object.values(day)) d.net = d.made - d.used;

  const out = {
    rev: state.rev,
    ...day,
    spare: made - wanted,
    dark, // lit rooms with no power today
    makes,
    people: people.length,
    beds: sum.beds,
    freeBeds: sum.beds - people.length,
    cap: sum.room,
    meals: sum.meals,
    arms: Math.floor(sum.arms),
    study: sum.study,
    silos: Math.floor(sum.silos),
    search: sum.search,
    hungry,
  };
  if (state.rev != null) memo.set(state, out);
  return out;
}

/** Is this room working right now: lit, powered, and with somebody in it if it needs anybody. */
export function isRunning(state, room) {
  if (!room || !inUse(state, room) || reckon(state).dark.has(room.id)) return false;
  return !getRoom(room.type).crew || crewOf(state, room).length > 0;
}

/** Days until a store is empty at today's rate, or Infinity. */
export function daysLeft(state, key) {
  const net = reckon(state)[key].net;
  return net >= 0 ? Infinity : state.stores[key] / -net;
}

/** The mood, as the few things pushing it. */
export function moodOf(state) {
  const M = BAL.mood, r = reckon(state), why = [];
  const add = (n, text) => { n = Math.round(n); if (n) why.push({ n, text }); };
  if (state.short.food) add(M.hungry, 'Nothing to eat');
  if (state.short.water) add(M.thirsty, 'Nothing to drink');
  if (r.people && r.meals) add(M.canteen * Math.min(1, r.meals / r.people), r.meals >= r.people ? 'Hot meals for everybody' : `Hot meals for ${Math.floor(r.meals)} of ${r.people}`);
  if (r.freeBeds < 0) add(Math.max(M.noBedMost, r.freeBeds * -M.noBed), `${-r.freeBeds} without a bed`);
  const thieves = Object.values(state.silo.rooms).filter((x) => x.thief).length;
  if (thieves) add(M.thief * thieves, thieves > 1 ? `${thieves} thieves about` : 'A thief about');
  for (const m of state.moods) add(m.n, m.text);
  const value = Math.max(0, Math.min(100, M.start + why.reduce((n, w) => n + w.n, 0)));
  return { value, word: value >= M.happy ? 'Happy' : value < M.unhappy ? 'Unhappy' : 'Fine', why };
}
