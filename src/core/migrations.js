/**
 * migrations.js: how an old save becomes one this version can open.
 *
 * Each step is keyed by the version it starts from and gives back the state at
 * the next one. A save can be very old, so a step never assumes that a field is
 * there, and running one twice does no harm.
 *
 * Steps 10 to 22 are history. They speak the old rules, so the few numbers
 * those rules had are written down here and nothing is imported from the game.
 * Step 23 is the big one: the rules were cut down, and old25/core/convert.js
 * builds a new silo out of the old one. It and step 24 speak the rules of schema
 * 25, which are kept in src/old25 for them alone. Step 25 is core/to26.js.
 */
import { SCHEMA_VERSION } from './schema.js';
import { convert } from '../old25/core/convert.js';
import { to25 } from '../old25/core/to25.js';
import { to26 } from './to26.js';
import { to27 } from './to27.js';

/** The old rules, as they were when the last of these steps was written. */
const WAS = {
  ticksPerCycle: 30,
  floors: 144,
  slots: 6,
  shoringBelow: 35,
  sound: 100, // a floor, a gun or a suit with nothing wrong with it
  sentenceDays: 20,
  bandTier: { near: 1, mid: 2, deep: 3, approach: 3, scar: 4 },
  // People to a bay. A room that is not here had no posts.
  posts: {
    generator_hall: 2, reactor: 2, water_reclaimer: 2, hydroponics: 2, protein_vats: 2, air_filtration: 2, cafeteria: 2, clinic: 2,
    chem_lab: 2, workshop: 2, recycling: 2, foundry: 2, munitions: 2, armory: 2, training_yard: 1, sheriffs_office: 2,
    holding_cells: 1, laboratory: 2, archive: 1, radio_room: 1, deep_mine: 2, heat_exchange: 2, maintenance_bay: 2,
  },
  crisisDays: {
    first_blight: 6, raider_probe: 12, refugee_wave: 18, anvil_ultimatum: 30, uprising_window: 42, bearing_failure: 56, sealed_stair: 84,
    hollowing: 112, aquifer_drop: 150, tithe_due: 220, deep_contamination: 310, the_question: 420, floor_ninety_one: 520,
  },
};

/**
 * Undo what the bugs of schema 21 wrote into saves: people posted to dark
 * rooms, rooms stuck at 99 and never in service, kit and squad seats held by
 * people who are gone, prisoners with no release day, and a pile of murder
 * cases nobody could close.
 */
function mendPeople(state) {
  const day = state.clock?.day || 0;
  const people = state.citizens || {};
  const gone = (id) => !people[id] || people[id].status === 'dead';

  for (const room of Object.values(state.silo?.rooms || {})) {
    if (!room?.found) continue;
    if (room.condition > 99) {
      room.condition = 100;
      room.found = false;
      continue;
    }
    for (const id of room.staff || []) {
      const c = people[id];
      if (!c || c.status === 'dead') continue;
      c.job = null;
      if (c.status === 'working') c.status = c.squadId != null ? 'training' : 'idle';
    }
    room.staff = [];
  }

  for (const g of Object.values(state.military?.gear || {})) {
    if (g?.assignedTo != null && gone(g.assignedTo)) g.assignedTo = null;
  }
  for (const c of Object.values(people)) {
    if (c?.status === 'dead') {
      if (c.gear) c.gear = { weapon: null, armor: null, suit: null };
      c.squadId = null;
    } else if (c?.status === 'imprisoned') {
      c.releaseDay ??= day + WAS.sentenceDays;
    }
  }
  for (const sq of Object.values(state.military?.squads || {})) {
    if (!sq?.members) continue;
    sq.members = sq.members.filter((id) => !gone(id));
    if (sq.leaderId != null && !sq.members.includes(sq.leaderId)) sq.leaderId = sq.members[0] ?? null;
  }

  let open = 0;
  for (const inv of state.order?.investigations || []) {
    if (!inv || inv.verdict) continue;
    if (++open > 2) inv.verdict = { accusedId: null, sentence: 'unsolved', right: false };
  }

  if (state.stats && state.stats.logSeq == null) {
    state.stats.logSeq = 0;
    for (const e of state.log || []) e.seq = ++state.stats.logSeq;
  }
}

export const MIGRATIONS = {
  // 10 -> 11: when it was last saved, sound settings, and the stores' books.
  10: (state) => {
    state.meta.lastSaveTs ??= state.meta.createdAt ?? Date.now();
    state.meta.playedMs ??= 0;
    state.settings ??= {};
    state.settings.muted ??= true;
    state.settings.volume ??= 0.6;
    state.settings.reducedMotion ??= false;
    state.settings.speed ??= 1;
    state.flows ??= {};
    state.caps ??= {};
    return state;
  },

  // 11 -> 12: which scripted days have been, and which ending was reached.
  11: (state) => {
    state.flags ??= {};
    state.flags.crises ??= {};
    state.flags.firstContact ??= false;
    state.flags.tutorialSeen ??= false;
    state.meta ??= {};
    state.meta.ending ??= null;
    return state;
  },

  // 12 -> 13: where the guided first session had got to (-1: over). A shift
  // changed length, so the tick is worked out again from the shift.
  12: (state) => {
    state.flags ??= {};
    if (state.flags.tutorialStep === undefined) {
      state.flags.tutorialStep = state.flags.tutorialSeen ? -1 : null;
    }
    if (state.clock && Number.isFinite(state.clock.cycle)) {
      state.clock.tick = state.clock.cycle * WAS.ticksPerCycle;
    }
    return state;
  },

  // 13 -> 14: the silo grew from 92 levels to 144. The new ones are sealed.
  13: (state) => {
    const floors = state.silo?.floors;
    if (!Array.isArray(floors)) return state;
    for (let n = floors.length + 1; n <= WAS.floors; n++) {
      floors.push({
        n,
        excavated: false,
        shored: n < WAS.shoringBelow,
        slots: new Array(WAS.slots).fill(null),
        integrity: 100,
      });
    }
    return state;
  },

  // 14 -> 15: `found` marks a room nobody has switched on. Everything standing
  // before this was built by the player.
  14: (state) => {
    const rooms = state.silo?.rooms;
    if (!rooms) return state;
    for (const room of Object.values(rooms)) {
      if (room && typeof room === 'object') room.found ??= false;
    }
    return state;
  },

  // 15 -> 16: floors started to wear, so every one of them starts sound, and
  // the open ones have the supports that were paid for.
  15: (state) => {
    const floors = state.silo?.floors;
    if (!Array.isArray(floors)) return state;
    for (const floor of floors) {
      if (!floor || typeof floor !== 'object') continue;
      floor.integrity = WAS.sound;
      if (floor.excavated) floor.shored = true;
    }
    return state;
  },

  // 16 -> 17: raids are fought. One left waiting from before is long stale.
  16: (state) => {
    if (state.world) state.world.pendingRaid = null;
    for (const silo of Object.values(state.world?.silos || {})) {
      if (!silo || typeof silo !== 'object') continue;
      silo.conquest = {
        stage: null,
        scoutRuns: 0,
        undermined: false,
        defenseMult: 1,
        ...(silo.conquest || {}),
      };
    }
    if (state.stats) {
      state.stats.raidsRepelled ??= 0;
      state.stats.raidsLost ??= 0;
      state.stats.silosTaken ??= 0;
    }
    return state;
  },

  // 17 -> 18: guns and suits wear out, and some were found, not made.
  17: (state) => {
    for (const g of Object.values(state.military?.gear || {})) {
      if (!g || typeof g !== 'object') continue;
      g.loot ??= false;
      if (!Number.isFinite(g.durability)) g.durability = WAS.sound;
      if (!Number.isFinite(g.integrity)) g.integrity = WAS.sound;
    }
    return state;
  },

  // 18 -> 19: doctrine, and the furthest a squad has ever come back from.
  18: (state) => {
    if (!state.doctrine) {
      let frontier = 0;
      for (const exp of state.expeditions?.history || []) {
        const tier = WAS.bandTier[exp?.band] || 0;
        if (tier > frontier) frontier = tier;
      }
      state.doctrine = { points: 0, earned: 0, taken: [], frontier };
    }
    state.doctrine.points ??= 0;
    state.doctrine.earned ??= 0;
    state.doctrine.taken ??= [];
    state.doctrine.frontier ??= 0;
    return state;
  },

  // 19 -> 20: nobody teaches at the Schoolhouse any more.
  19: (state) => {
    const schools = new Set();
    for (const [key, room] of Object.entries(state.silo?.rooms || {})) {
      if (room?.type !== 'schoolhouse') continue;
      schools.add(key);
      room.staff = [];
    }
    if (schools.size) {
      for (const c of Object.values(state.citizens || {})) {
        if (!c || c.job?.roomId == null || !schools.has(c.job.roomId)) continue;
        c.job = null;
        if (c.status === 'working' || c.status === 'training') c.status = 'idle';
      }
    }
    return state;
  },

  // 20 -> 21: people who came home still holding a post go back to it.
  20: (state) => {
    for (const [key, room] of Object.entries(state.silo?.rooms || {})) {
      for (const cid of room?.staff || []) {
        const c = state.citizens?.[cid];
        if (!c || c.status !== 'idle' || c.job?.roomId !== key) continue;
        c.status = 'working';
      }
    }
    for (const c of Object.values(state.citizens || {})) {
      if (!c || c.status !== 'idle' || c.job?.roomId == null) continue;
      const room = state.silo?.rooms?.[c.job.roomId];
      if (!room || !(room.staff || []).includes(c.id)) c.job = null;
    }
    return state;
  },

  // 21 -> 22: the silo stops while the app is closed; fights, questions, rivals
  // and goals. Scripted days already gone by count as had.
  21: (state) => {
    delete state.lastReport;
    state.battle ??= null;
    state.decisions ??= { open: [], nextId: 1 };
    state.incidents ??= { last: {}, later: [] };
    state.rivals ??= { attack: null, count: 1, nextRaidDay: null, paid: 0, nerve: 1, ahead: null, news: {}, titheDay: null };
    state.rivals.quietUntil ??= null;
    state.rivals.waiting ??= null;
    state.sorties ??= { targets: [], order: null, nextId: 1, refreshDay: 0, sent: {} };
    for (const silo of Object.values(state.world?.silos || {})) silo.holdings ??= 2;
    state.goals = { done: {}, claimed: {}, jobs: [], nextJob: 1, nextJobDay: 0, jobsDone: 0, guests: [], lastFight: null, ...state.goals };
    if (state.expeditions) state.expeditions.dry ??= {};
    if (state.expeditions) state.expeditions.lead ??= null;
    if (state.stats) state.stats.fightsWon ??= state.stats.raidsRepelled || 0;
    if (state.meta) state.meta.difficulty ??= 'standard';
    if (state.meta) state.meta.endings ??= [];
    // Posts come from bays now, not ranks, so a ranked-up room can be holding
    // more people than it has posts. The extra ones go back in the pool.
    for (const room of Object.values(state.silo?.rooms || {})) {
      const per = WAS.posts[room?.type];
      if (!per || !Array.isArray(room.staff)) continue;
      for (const cid of room.staff.splice(per * (room.width || 1))) {
        const c = state.citizens?.[cid];
        if (!c) continue;
        c.job = null;
        if (c.status === 'working' || c.status === 'training') c.status = 'idle';
      }
    }
    const clock = state.clock || {};
    clock.tick = (clock.cycle || 0) * WAS.ticksPerCycle;
    clock.tickOfCycle = 0;
    state.flags = state.flags || {};
    state.flags.crises = { ...(state.flags.crises || {}) };
    for (const [id, at] of Object.entries(WAS.crisisDays)) {
      if (at <= (clock.day || 0) && !state.flags.crises[id]) state.flags.crises[id] = true;
    }
    mendPeople(state);
    return state;
  },

  // 22 -> 23: people asleep behind the seals. Two builds called themselves 22,
  // and one of them never had the step above: a save without goals gets it now.
  22: (state) => {
    if (!state.goals) state = MIGRATIONS[21](state);
    delete state.calls;
    if (state.rivals) {
      state.rivals.quietUntil ??= null;
      state.rivals.waiting ??= null;
    }
    for (const f of state.silo?.floors || []) f.sleepers ??= 0;
    for (const room of Object.values(state.silo?.rooms || {})) {
      if (!room) continue;
      delete room.haulAt;
      delete room.pushHeat;
      delete room.pushedCycle;
    }
    return state;
  },

  // 23 -> 25: a new silo by the rules of 25, with everybody and everything that
  // carries over.
  23: convert,

  // 24 -> 25: stars, families and days that run on. Everybody stays where and who they are.
  24: to25,

  // 25 -> 26: every level is one place, and nothing is stored but scrap.
  25: to26,

  // 26 -> 27: raids. A door with things beside it, what squads carry, and what other silos have.
  26: to27,
};

/** Every step goes to the next version, but this one: it builds the whole silo again, by the rules of 25. */
export const REBUILT_FROM = 23;
const REBUILT_AS = 25;
/** The version a step gives back. */
export const after = (v) => (v === REBUILT_FROM ? REBUILT_AS : v + 1);

export const latestVersion = () => SCHEMA_VERSION;
