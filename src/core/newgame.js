/**
 * newgame.js: the silo on the morning you take it over. Twenty people, three
 * levels lit, and 141 dark ones underneath. The clock starts when the first two
 * jobs are done.
 */
import { BAL } from '../config/balance.js';
import { STORED, getRoom } from '../data/rooms.js';
import { levelPlan } from '../data/levels.js';
import { SILOS } from '../data/silos.js';
import { Rng, freshSeed } from './rng.js';
import { SCHEMA_VERSION } from './schema.js';
import { addRoom, apply } from './reducers.js';
import { makePerson, freePeople } from '../sim/people.js';

const P = BAL.people;
const START_CREW = { recycling: 2 }; // half full: four people are free on the first morning

/** Everything a silo is, with nothing in it yet. */
export function blankState({ seed, now = Date.now(), slot = 0, difficulty = 'standard' }) {
  return {
    rev: 1,
    meta: {
      schemaVersion: SCHEMA_VERSION, seed, createdAt: now, lastSaveTs: now, playedMs: 0, slot,
      siloName: 'Silo 12', difficulty, gameOver: null, ending: null, endings: [],
    },
    clock: { tick: 0, cycle: 0, day: 1, shift: 0, tickOfCycle: 0 }, // the first day is day 1
    wait: null, // what the clock is stopped for: 'start' until the first two jobs are done, or 'fight'
    stores: { food: 0, water: 0, scrap: 0, medicine: 0 },
    short: { food: 0, water: 0 }, // the day each ran out, or 0
    silo: {
      floors: Array.from({ length: BAL.silo.totalFloors }, (_, i) => ({ n: i + 1, open: false, slots: new Array(BAL.silo.slotsPerFloor).fill(null), asleep: 0, lodgers: null, opened: 0 })),
      rooms: {}, nextRoom: 1, digging: null,
    },
    met: {}, // kinds of room seen so far: the ones a room can be turned into
    people: {}, nextPerson: 1, graves: [], moods: [],
    research: { done: [], now: null, pages: 0 },
    squads: {}, // Barracks id -> {name, wins}
    raids: { coming: null, next: null, count: 0, won: 0, lost: 0, before: 0 }, // before: how many were won by older rules, against weaker raiders
    trips: [], nextTrip: 1,
    families: [], // couples at home: {a, b, until}
    door: null, // one of the twelve, waiting to be met: {id, since, until}
    silos: {}, // the others
    fight: null, nextFight: 1,
    questions: { open: null, asked: {}, last: 0, later: [] },
    lessons: { now: null, since: 0, last: 0, done: {} },
    shown: {}, // supplies and buttons the player has met
    goal: { now: 'tinker' }, // whose coming the card counts towards: data/legends.js
    diary: [], // {day, news}, the newest last
    stats: { spots: 0, families: 0, grown: 0, raised: 0, healed: 0, happyDays: 0, joined: 0, left: 0, deaths: 0, hurt: 0, refits: 0, most: 0, won: 0, lost: 0, trips: 0, trades: 0, thieves: 0, taken: 0 },
    flags: {},
    settings: { reducedMotion: false, muted: false, volume: 0.6, largeText: false },
    ui: { selectedRoom: null },
  };
}

/** What another silo starts as. */
export function freshSilo(def) {
  return { id: def.id, stance: def.stance || 'wary', liking: def.liking ?? 0, strength: def.strength, met: false, taken: false, robbed: 0, last: 0 };
}

export function createNewGame(opts = {}) {
  const seed = opts.seed ?? freshSeed();
  const state = blankState({ seed, now: opts.now, slot: opts.slot, difficulty: opts.difficulty });
  state.wait = 'start';
  const rng = new Rng(seed);
  const dial = BAL.difficulty[state.meta.difficulty] || BAL.difficulty.standard;

  for (const k of STORED) state.stores[k] = Math.round(BAL.stores.start[k] * dial.stores);
  for (let n = 1; n <= BAL.silo.startFloors; n++) {
    state.silo.floors[n - 1].open = true;
    for (const r of levelPlan(n, seed)) addRoom(state, n, r);
  }
  for (const def of SILOS) state.silos[def.id] = freshSilo(def);

  for (const p of firstPeople(rng)) {
    p.history.push({ day: 1, text: 'Already here when you took the office.' });
    state.people[p.id] = p;
    state.nextPerson = p.id + 1;
  }
  state.stats.most = P.start;
  // Somebody is in every place in the lit rooms, and none of them is the right
  // person for it: putting that right is the first thing there is to find out.
  for (const room of Object.values(state.silo.rooms)) {
    const def = getRoom(room.type);
    if (!room.lit || !def.crew) continue;
    const free = freePeople(state), wrong = free.filter((p) => p.talent !== def.talent);
    const crew = [...wrong, ...free.filter((p) => !wrong.includes(p))].slice(0, START_CREW[room.type] ?? def.crew * room.width); // now and then there are not enough of them, and a Generator that is short cannot light the Farm
    apply(state, crew.map((p) => ({ type: 'PLACE', who: p.id, room: room.id })));
  }
  return state;
}

/** Twenty people who know each other: couples, their children, and friends. */
function firstPeople(rng) {
  const out = [], adults = P.start - P.startChildren, taken = new Set();
  const add = (id, more) => { const p = makePerson(rng, id, { ...more, taken }); taken.add(p.firstName); return p; };
  // Every trade is there from the start, so the first choices are real ones.
  const talents = rng.shuffle(['growing', 'growing', 'growing', 'growing', 'machines', 'machines', 'machines', 'machines', 'machines', 'machines', 'machines', 'medicine', 'science', 'science', 'fighting', 'fighting']);
  for (let i = 0; i < adults; i++) out.push(add(i + 1, { age: i < 2 ? rng.float(58, 70) : rng.float(18, 52), talent: talents[i % talents.length] }));
  // The two oldest know what they are doing, four more are getting there, and nobody is quite where they were yesterday.
  out.forEach((p, i) => { p.stars = i < 2 ? 3 : i < 6 ? 2 : 1; p.learned = Math.floor(rng.float(0, BAL.work.starDays[p.stars - 1]) * 4) / 4; });
  const link = (a, b, kind, back = kind) => { a.bonds[b.id] = kind; b.bonds[a.id] = back; };
  for (let i = 2; i + 1 < 10; i += 2) { link(out[i], out[i + 1], 'partner'); if (rng.chance(0.6)) out[i + 1].lastName = out[i].lastName; }
  for (let i = 0; i < P.startChildren; i++) {
    const mum = out[2 + i * 2 % 8], dad = out[3 + i * 2 % 8];
    const child = add(adults + i + 1, { age: [14, 11, 8, 5][i], lastName: mum.lastName, kin: [mum.id, dad.id] });
    link(mum, child, 'child', 'parent'); link(dad, child, 'child', 'parent');
    out.push(child);
  }
  for (let i = 0; i < adults; i++) {
    const a = out[i], b = rng.pick(out.slice(0, adults));
    if (a !== b && !a.bonds[b.id]) link(a, b, 'friend');
  }
  return out;
}

export default createNewGame;
