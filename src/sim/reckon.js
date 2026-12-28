/**
 * reckon.js: the arithmetic of the silo, all of it in one place.
 *
 * Every number is for one day. Everything the screen shows and everything the
 * clock pays out comes from `reckon`, so they can never disagree.
 */
import { BAL } from '../config/balance.js';
import { getRoom, STORED } from '../data/rooms.js';
import { RESEARCH } from '../data/research.js';
import { canWork, everybody, legendHere } from './people.js';

const W = BAL.work;
const memo = new WeakMap();

export const has = (state, project) => state.research.done.includes(project);
/** People who can work in a room, or beds for a squad. */
export const placesIn = (room) => getRoom(room.type).crew * room.width;
export const isBusy = (state, room) => (room.busyUntil || 0) > state.clock.cycle;
/** Lit, whole, and not being worked on. It may still have no power or nobody in it. */
export const inUse = (state, room) => !!room.lit && !room.wrecked && !isBusy(state, room);
export const crewOf = (state, room) => room.staff.map((id) => state.people[id]).filter((p) => p && canWork(p));

/** What research has added to each person's day in rooms of this kind. */
export function extraFrom(state, type) {
  let n = 0;
  for (const id of state.research.done) n += RESEARCH[id]?.more?.[type] || 0;
  return n;
}

/** Their stars in the trade of this kind of room, or 0 if it is not what they are good at. */
export const starsAt = (person, type) => (person && person.talent === getRoom(type).talent ? person.stars : 0);
/** What one person does in a day in this room. */
export const shareOf = (state, room, person) => getRoom(room.type).rate * (1 + starsAt(person, room.type)) + extraFrom(state, room.type);

/** What one of the few adds to every room of a kind that has people in it: the Tinker and the Stoker. */
const LEGEND_ROOMS = { recycling: ['tinker', BAL.legends.yard], generator_hall: ['stoker', BAL.legends.stoke] };
const legendAdds = (state, type) => { const l = LEGEND_ROOMS[type]; return l && legendHere(state, l[0]) ? l[1] : 0; };

/** What the room does in a day with the people in it, before any shortage of power, and why. */
export function working(state, room, crew = crewOf(state, room)) {
  const def = getRoom(room.type), rank = room.rank || 1;
  if (def.flat) {
    const plain = (def.rate + extraFrom(state, room.type)) * room.width, better = def.rate * room.width * W.flatRank[rank];
    return { people: plain, legend: 0, rank: better, all: plain + better };
  }
  const here = crew.slice(0, placesIn(room)), people = here.reduce((sum, p) => sum + shareOf(state, room, p), 0);
  const legend = here.length ? legendAdds(state, room.type) : 0;
  const better = def.rate * here.length * (rank - 1); // one share more for everybody in it
  return { people, legend, rank: better, all: people + legend + better };
}
export const output = (state, room, crew) => working(state, room, crew).all;
/** Beds, stores and the door need no power. */
export const powerFor = (room) => (getRoom(room.type).crew && room.type !== 'generator_hall' ? room.width : 0);

/** Every number in the silo. Worked out once for each change. */
export function reckon(state) {
  const had = memo.get(state);
  if (had && state.rev != null && had.rev === state.rev) return had;

  const rooms = Object.values(state.silo.rooms).filter((r) => inUse(state, r));
  const plants = rooms.filter((r) => r.type === 'generator_hall');
  // A room the crew is still working on will want its power when it is ready, so it is not lent out.
  const users = Object.values(state.silo.rooms).filter((r) => r.lit && !r.wrecked && powerFor(r));
  const made = plants.reduce((n, r) => n + output(state, r), 0);
  const wanted = users.reduce((n, r) => n + powerFor(r), 0);

  // Not enough to go round: the deepest rooms go dark first.
  const dark = new Set();
  let used = wanted;
  if (made < wanted) {
    const order = [...users].sort((a, b) => inUse(state, a) - inUse(state, b) || b.floor - a.floor || b.slot - a.slot);
    for (const r of order) {
      if (used <= made) break;
      dark.add(r.id);
      used -= powerFor(r);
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
    freeBeds: sum.beds - people.length - state.families.length - (state.door ? 1 : 0), // one is kept for a baby on the way, and for whoever is at the door
    cap: sum.room,
    meals: sum.meals + (legendHere(state, 'cook') ? BAL.legends.meals : 0),
    arms: Math.floor(sum.arms),
    study: sum.study + (legendHere(state, 'reader') ? BAL.legends.study : 0),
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
