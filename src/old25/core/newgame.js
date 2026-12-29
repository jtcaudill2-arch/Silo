/** newgame.js: everything a silo of schema 25 is, with nothing in it yet. */
import { BAL } from '../config/balance.js';

export function blankState({ seed, now = Date.now(), slot = 0, difficulty = 'standard' }) {
  return {
    rev: 1,
    meta: {
      schemaVersion: 25, seed, createdAt: now, lastSaveTs: now, playedMs: 0, slot,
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
