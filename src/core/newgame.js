/**
 * newgame.js: the silo on the morning you take it over. Twenty people, a
 * few floors in use, three between them open and empty, and all the rest sealed.
 * The clock starts when there will be something to eat and drink.
 */
import { BAL } from '../config/balance.js';
import { CHOICES } from '../data/rooms.js';
import { SILOS } from '../data/silos.js';
import { Rng, freshSeed } from './rng.js';
import { SCHEMA_VERSION } from './schema.js';
import { addRoom, apply } from './reducers.js';
import { makePerson } from '../sim/people.js';
import { isOpenTo } from '../sim/build.js';
import { findHomes } from '../sim/homes.js';
import { settle } from '../sim/spots.js';

const P = BAL.people;

/** Everything a silo is, with nothing in it yet. */
export function blankState({ seed, now = Date.now(), slot = 0, difficulty = 'standard' }) {
  return {
    rev: 1,
    meta: {
      schemaVersion: SCHEMA_VERSION, seed, createdAt: now, lastSaveTs: now, playedMs: 0, slot,
      siloName: 'Silo 12', difficulty, gameOver: null, ending: null, endings: [],
    },
    clock: { tick: 0, cycle: 0, day: 1, shift: 0, tickOfCycle: 0 }, // the first day is day 1
    wait: null, // what the clock is stopped for: 'start' until there is a Farm and a Water Plant, or 'fight'
    stores: { scrap: 0, coils: 0 },
    short: { food: 0, water: 0 }, // the day there began to be too little of each, or 0
    silo: {
      floors: Array.from({ length: BAL.silo.totalFloors }, (_, i) => ({ n: i + 1, open: false, thief: null, thiefSince: 0 })),
      rooms: {}, // what stands on each floor, by the number of the floor: addRoom() in reducers.js
      digging: null, // the floor being opened, and what will stand there: {floor, to, paid, since, until}
    },
    met: {}, // kinds of place that have been announced: the day
    people: {}, nextPerson: 1, graves: [], moods: [],
    hopes: [], // one for each who died of old age, until a couple has had a baby after them: {after: a name}
    gate: { spots: [null, null, null] }, // what stands beside the door: {what: 'turret' | 'trap' | 'bags' | 'watch', ready: the day it counts from, broken, was: what stands there until then, or null, worn: and that is broken, paid: scrap}. The door itself is the rank of floor 1, 1 to 4
    won: {}, // what has come home from other silos, once and for good (data/treasures.js): the day
    sets: { rifles: 0, magnetic: 0, autoguns: 0, armor: 0, bag: 0 }, // each for a whole squad. The free ones are those nobody carries: free() in sim/gear.js
    squads: {}, // Barracks -> {name, wins, gun: null | 'rifles' | 'magnetic' | 'autoguns', wear: null | 'armor' | 'bag'}
    making: null, // what the Armory is at: {set, ready: day, for: the squad it is for, or null, paid: scrap}
    study: null, // and the Laboratory: {silo, ready: day}
    line: null, // where the train goes: {silo, next: day}
    guests: [], // people of other silos on their way to the Gate, one group after another: {id, from: 'raid' | 'radio' | 'train', silo, count, at: day}
    pages: 0, // of the Origin Record. Three win it
    raids: { coming: null, next: null, count: 0, won: 0, row: 0 }, // coming: {from: a silo or null, day, enemy, count, strength}; row: beaten one after another
    trips: [], nextTrip: 1, // {id, squads, who, silo, take, push, left, fightDay, back, fought, won, strength, enemy, treasure, guests, scrap}
    group: null, // people waiting at the Gate: {id, from: 'outside' | 'raid' | 'radio' | 'train', silo, since, until, people}
    door: null, // one of the twelve, waiting to be let in: {id, since}
    silos: {}, // the others
    fight: null, nextFight: 1,
    questions: { open: null, asked: {}, last: 0, later: [] },
    guide: { done: false }, // the cards of the first minutes
    diary: [], // {day, news}, the newest last
    stats: { families: 0, raised: 0, healed: 0, happyDays: 0, joined: 0, most: 0, won: 0, trips: 0, aged: 0, died: 0 }, // aged: how many of those who died did of old age
    flags: {},
    settings: { reducedMotion: false, muted: false, volume: 0.6, largeText: false },
  };
}

/**
 * What another silo starts as. `met`: the way there is known. Days, or 0:
 * `gifted` the last present, `robbed` the last raid of ours, `raided` the last
 * time they were at our Gate, `beaten` the last time they lost there, `asked` the last call by radio. `wins`: times we
 * beat them at home; `gone`: people who left them for us; `holds`: scrap of ours they have.
 */
export function freshSilo(def) {
  return { id: def.id, stance: def.stance || 'wary', liking: def.liking ?? 0, met: false, taken: false, gifted: 0, robbed: 0, raided: 0, beaten: 0, asked: 0, wins: 0, gone: 0, holds: 0 };
}

export function createNewGame(opts = {}) {
  const seed = opts.seed ?? freshSeed();
  const state = blankState({ seed, now: opts.now, slot: opts.slot, difficulty: opts.difficulty });
  state.wait = 'start';
  const rng = new Rng(seed);
  const dial = BAL.difficulty[state.meta.difficulty] || BAL.difficulty.standard;

  state.stores.scrap = Math.round(BAL.stores.start * dial.stores);
  const { start, startOpen } = BAL.silo;
  for (const [n, type] of Object.entries(start)) addRoom(state, Number(n), type);
  for (let n = 1; n <= startOpen; n++) state.silo.floors[n - 1].open = true;
  for (const def of SILOS) state.silos[def.id] = freshSilo(def);

  for (const p of firstPeople(rng)) {
    p.history.push({ day: 1, text: 'Already here when the lights came back on.' });
    state.people[p.id] = p;
    state.nextPerson = p.id + 1;
  }
  state.stats.most = P.start;
  for (const r of CHOICES) if (isOpenTo(state, r)) state.met[r] = 1;
  apply(state, findHomes(state)?.actions);
  apply(state, settle(state));
  return state;
}

/** Twenty people who know each other: couples, their children, and friends. */
function firstPeople(rng) {
  const out = [], adults = P.start - P.startChildren, taken = new Set();
  const add = (id, more) => { const p = makePerson(rng, id, { ...more, taken }); taken.add(p.firstName); return p; };
  // Every trade is there from the start, so the first choices are real ones. The third to the tenth are the couples, and old enough for their children.
  const talents = rng.shuffle(['growing', 'growing', 'growing', 'growing', 'machines', 'machines', 'machines', 'machines', 'machines', 'machines', 'machines', 'medicine', 'science', 'science', 'fighting', 'fighting']);
  for (let i = 0; i < adults; i++) out.push(add(i + 1, { age: i < P.startOld.length ? rng.float(...P.startOld) : i < 10 ? rng.float(34, 50) : rng.float(18, 52), talent: talents[i % talents.length] }));
  // The two oldest know what they are doing, four more are getting there, and nobody is quite where they were yesterday.
  out.forEach((p, i) => { p.educated = i >= P.startOld.length && i < P.startOld.length + P.startEducated; p.stars = i < 2 ? 3 : i < 6 ? 2 : 1; p.learned = Math.floor(rng.float(0, BAL.work.starDays[p.stars - 1]) * 4) / 4; });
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
