/**
 * reducers.js: the only code that changes the silo.
 *
 * Sim modules answer questions and hand back lists of these actions; the screen
 * dispatches what the player chose. `apply` runs a list on any copy of the
 * state, which is how a button can show what it would do before it does it.
 */
import { BAL } from '../config/balance.js';
import { STORED, getRoom } from '../data/rooms.js';
import { SQUAD_NAMES } from '../data/names.js';
import { registerReducers } from './store.js';
import { reckon, placesIn, starsAt } from '../sim/reckon.js';
import { goIn } from '../sim/build.js';
import { nameOf, legendHere } from '../sim/people.js';

const note = (state, id, text) => {
  const p = state.people[id];
  if (!p) return;
  p.history.push({ day: state.clock.day, text });
  if (p.history.length > BAL.meta.historyLines) p.history.splice(0, p.history.length - BAL.meta.historyLines);
};

/** Take somebody out of wherever they work. */
function release(state, id) {
  const p = state.people[id], room = p && state.silo.rooms[p.room];
  if (room) room.staff = room.staff.filter((x) => x !== id);
  if (p) p.room = null;
}
/** Everybody out, for good: the room is not what it was, so nobody is kept to it. */
function empty(state, room) {
  for (const id of [...room.staff]) { release(state, id); if (state.people[id]) state.people[id].pin = false; }
}
/** Back to where they were, if there is still a place for them. Whoever is still hurt or at home goes later. */
function back(state, p) {
  if (p.hurt || p.home || p.out) return;
  const room = state.silo.rooms[p.last];
  if (room?.lit && room.staff.length >= placesIn(room)) { // whoever took the place makes way for somebody better at it, or put there by the player
    const other = room.staff.map((id) => state.people[id]).filter((q) => !q.pin && !q.out && (p.pin || starsAt(q, room.type) < starsAt(p, room.type))).sort((a, b) => starsAt(a, room.type) - starsAt(b, room.type))[0];
    if (other) release(state, other.id);
  }
  if (room?.lit && !room.wrecked && room.staff.length < placesIn(room)) REDUCERS.PLACE(state, { who: p.id, room: room.id, pin: p.pin });
  else p.pin = false;
  p.last = null;
}

/** A lit Barracks has a squad, and a squad has a name. */
function muster(state) {
  for (const room of Object.values(state.silo.rooms)) {
    const on = room.type === 'barracks' && room.lit;
    if (on && !state.squads[room.id]) {
      const taken = new Set(Object.values(state.squads).map((s) => s.name));
      state.squads[room.id] = { name: SQUAD_NAMES.find((n) => !taken.has(n)) || `Squad ${room.id}`, wins: 0 };
    } else if (!on && state.squads[room.id]) delete state.squads[room.id];
  }
}

function gone(state, id) {
  release(state, id);
  for (const other of Object.keys(state.people[id].bonds)) if (state.people[other]) delete state.people[other].bonds[id];
  for (const trip of state.trips) trip.who = trip.who.filter((x) => x !== id);
  delete state.people[id];
}

export const REDUCERS = {
  // ------------------------------------------------------------- the clock ---
  CLOCK: (s, a) => { Object.assign(s.clock, a.clock); },
  PLAYED_MS: (s, a) => { s.meta.playedMs = (s.meta.playedMs || 0) + a.ms; },
  WAIT: (s, a) => { s.wait = a.for || null; },
  /** A line for today, to look back on: {kind, tone, text, who}. */
  JOT: (s, a) => {
    if (!s.diary) return; // a copy, made to see what would happen
    if (s.diary.at(-1)?.day !== s.clock.day) s.diary.push({ day: s.clock.day, news: [] });
    if (s.diary.length > BAL.meta.diaryDays) s.diary.splice(0, s.diary.length - BAL.meta.diaryDays);
    const { news } = s.diary.at(-1);
    news.push({ kind: a.kind || '', tone: a.tone || '', text: a.text, who: a.who || [] });
    if (news.length > BAL.meta.newsADay) news.shift();
  },

  // ------------------------------------------------------------ the stores ---
  STORES: (s, a) => {
    const cap = reckon(s).cap;
    for (const [k, n] of Object.entries(a.add)) {
      if (!STORED.includes(k) || !Number.isFinite(n)) continue;
      const had = s.stores[k];
      s.stores[k] = Math.max(0, n > 0 && !a.over ? Math.max(had, Math.min(cap, had + n)) : had + n); // `over`: a reward is never lost to full stores
    }
  },
  SHORT: (s, a) => { s.short[a.key] = a.since; },

  // ------------------------------------------------------------- the rooms ---
  ROOM: (s, a) => {
    const room = s.silo.rooms[a.id];
    if (!room) return;
    Object.assign(room, a.patch);
    if (a.patch.wrecked) empty(s, room);
    muster(s);
  },
  REFIT: (s, a) => {
    const room = s.silo.rooms[a.id];
    if (!room) return;
    const was = { type: room.type, rank: room.rank, lit: room.lit, wrecked: room.wrecked, staff: [...room.staff], pinned: room.staff.filter((id) => s.people[id]?.pin), paid: a.paid || 0, held: s.stores.scrap + (a.paid || 0), squad: s.squads[a.id] || null };
    empty(s, room);
    for (const p of Object.values(s.people)) if (p.last === room.id) { p.last = null; p.pin = false; } // in bed or at home: it is another room now
    s.stats.refits++;
    Object.assign(room, { was, type: a.to, rank: 1, lit: true, wrecked: false, thief: null, busyUntil: a.until, busySince: s.clock.cycle, fresh: true });
    s.met[a.to] = true;
    muster(s);
  },
  /** The player thought better of it: as it was, and the scrap back. */
  REFIT_UNDO: (s, a) => {
    const room = s.silo.rooms[a.id];
    if (!room?.was) return;
    const { staff, pinned, paid, held, squad, ...was } = room.was;
    empty(s, room); // whoever was sent in while they worked
    Object.assign(room, was, { busyUntil: 0, busySince: 0, fresh: false });
    delete room.was;
    s.stats.refits--;
    if (squad) s.squads[room.id] = squad;
    if (room.lit) for (const id of staff) if (s.people[id] && !s.people[id].pin) REDUCERS.PLACE(s, { who: id, room: room.id, pin: pinned.includes(id) }); // from wherever they have gone since
    // All of it back, up to what the stores hold or what was in them then.
    s.stores.scrap = Math.max(s.stores.scrap, Math.min(Math.max(reckon(s).cap, held ?? 0), s.stores.scrap + paid));
    muster(s);
  },
  WORK_DONE: (s, a) => {
    const room = s.silo.rooms[a.id];
    if (!room) return;
    delete room.was;
    room.busyUntil = 0; room.busySince = 0; room.fresh = false;
    apply(s, goIn(s, room));
  },
  /** Whoever is free goes in, or else whoever can be spared. */
  FILL: (s, a) => { const room = s.silo.rooms[a.id]; if (room) apply(s, goIn(s, room)); },
  DIG: (s, a) => { s.silo.digging = { floor: a.floor, since: a.since, until: a.until }; },
  LEVEL: (s, a) => {
    const floor = s.silo.floors[a.floor - 1];
    floor.open = true; floor.asleep = a.asleep || 0; floor.lodgers = a.lodgers || null; floor.opened = s.clock.day;
    if (s.silo.digging?.floor === a.floor) s.silo.digging = null;
    for (const r of a.plan) addRoom(s, a.floor, { ...r, lit: r.lit && !a.lodgers });
    muster(s);
  },
  FLOOR: (s, a) => {
    const floor = s.silo.floors[a.floor - 1], lodged = !!floor.lodgers;
    Object.assign(floor, a.patch);
    if (lodged && !floor.lodgers) for (const id of new Set(floor.slots)) { const r = s.silo.rooms[id]; if (r && !getRoom(r.type).crew && !r.wrecked) r.lit = true; } // its beds and stores are yours
  },
  WAKE: (s, a) => {
    const floor = s.silo.floors[a.floor - 1];
    floor.asleep = Math.max(0, floor.asleep - a.count);
    s.wakeUp = { floor: a.floor, count: a.count }; // core/game.js knows how to make people
  },

  // ------------------------------------------------------------ the people ---
  JOIN: (s, a) => {
    for (const p of a.people) {
      s.people[p.id] = p;
      s.nextPerson = Math.max(s.nextPerson, p.id + 1);
      if (a.how) note(s, p.id, a.how);
      s.stats.joined++;
    }
    s.stats.most = Math.max(s.stats.most, Object.keys(s.people).length);
  },
  PERSON: (s, a) => { if (s.people[a.id]) Object.assign(s.people[a.id], a.patch); },
  BOND: (s, a) => { const [x, y] = [s.people[a.a], s.people[a.b]]; if (x && y) { x.bonds[y.id] = a.kind; y.bonds[x.id] = a.back || a.kind; } },
  NOTE: (s, a) => note(s, a.who, a.text),
  PLACE: (s, a) => {
    const p = s.people[a.who], room = s.silo.rooms[a.room];
    if (!p || !room || p.hurt || p.out || p.home) return;
    if (!room.staff.includes(p.id) && room.staff.length >= placesIn(room)) return;
    release(s, p.id);
    p.room = room.id; p.last = null; p.pin = !!a.pin; // `pin`: the player put them there
    room.staff.push(p.id);
  },
  UNPLACE: (s, a) => { release(s, a.who); if (s.people[a.who]) s.people[a.who].pin = false; },
  HURT: (s, a) => {
    const p = s.people[a.who];
    if (!p) return;
    const trip = p.out && s.trips.find((t) => t.id === p.out);
    if (trip && !trip.fought && s.fight?.trip !== trip.id) trip.who = trip.who.filter((id) => id !== p.id); // hurt before they got there, so they go no further
    p.last = p.room ?? p.last;
    release(s, p.id);
    p.hurt = legendHere(s, 'surgeon') ? 1 : a.days ?? BAL.people.hurtDays; p.out = null;
    if (a.how) note(s, p.id, a.how);
    s.stats.hurt++;
  },
  HEAL: (s, a) => {
    const p = s.people[a.who];
    if (!p) return;
    p.hurt = legendHere(s, 'surgeon') ? 0 : Math.max(0, p.hurt - 1);
    if (p.hurt) return;
    s.stats.healed = (s.stats.healed || 0) + 1;
    back(s, p);
    note(s, p.id, 'Up and about again.');
  },
  DIE: (s, a) => {
    const p = s.people[a.who];
    if (!p) return;
    const floor = s.silo.rooms[p.room]?.floor ?? s.silo.rooms[p.last]?.floor ?? 1;
    for (const id of Object.keys(p.bonds)) note(s, id, `Lost ${nameOf(p)}. ${a.cause}.`);
    s.graves.push({ id: p.id, name: nameOf(p), firstName: p.firstName, age: Math.floor(p.age), gender: p.gender, portraitSeed: p.portraitSeed, day: s.clock.day, cause: a.cause, floor, seen: false });
    s.stats.deaths++;
    s.moods.push({ n: BAL.mood.death, text: `${p.firstName} died`, until: s.clock.day + BAL.mood.deathDays });
    gone(s, p.id);
  },
  /** A couple stays home for a day. A baby comes of it. */
  FAMILY: (s, a) => {
    for (const id of [a.a, a.b]) { const p = s.people[id]; p.last = p.room; release(s, id); p.home = a.until; }
    s.families.push({ a: a.a, b: a.b, until: a.until });
  },
  FAMILY_DONE: (s, a) => {
    s.families = s.families.filter((f) => f.a !== a.family.a || f.b !== a.family.b);
    for (const id of [a.family.a, a.family.b]) { const p = s.people[id]; if (p) { p.home = 0; back(s, p); } }
  },
  /** One of the few is at the door: {id, since, until}, or nobody is. */
  DOOR: (s, a) => { s.door = a.door; },
  LEAVE: (s, a) => { if (s.people[a.who]) { s.stats.left++; gone(s, a.who); } },
  GRAVE_SEEN: (s, a) => { const g = s.graves.find((x) => x.id === a.id); if (g) g.seen = true; },
  MOOD: (s, a) => { s.moods.push({ n: a.n, text: a.text, until: s.clock.day + a.days }); },
  MOODS_FADE: (s) => { s.moods = s.moods.filter((m) => m.until > s.clock.day); },

  // ---------------------------------------------------------- the research ---
  STUDY: (s, a) => { s.research.now = a.id ? { id: a.id, left: a.points } : null; },
  STUDIED: (s, a) => { if (s.research.now) s.research.now.left = Math.max(0, s.research.now.left - a.points); },
  FOUND_OUT: (s, a) => { if (!s.research.done.includes(a.id)) s.research.done.push(a.id); if (s.research.now?.id === a.id) s.research.now = null; },
  PAGES: (s, a) => { s.research.pages += a.n; },

  // ------------------------------------------ squads, raids, trips, silos ---
  SQUAD: (s, a) => { if (s.squads[a.id]) Object.assign(s.squads[a.id], a.patch); },
  RAIDS: (s, a) => { Object.assign(s.raids, a.patch); },
  TRIP: (s, a) => { s.trips.push(a.trip); s.nextTrip = a.trip.id + 1; for (const id of a.trip.who) if (s.people[id]) s.people[id].out = a.trip.id; },
  TRIP_SET: (s, a) => { const t = s.trips.find((x) => x.id === a.id); if (t) Object.assign(t, a.patch); },
  TRIP_HOME: (s, a) => {
    const t = s.trips.find((x) => x.id === a.id);
    if (!t) return;
    for (const id of t.who) if (s.people[id]?.out === t.id) s.people[id].out = null; // somebody hurt on it may be out again by now
    s.trips = s.trips.filter((x) => x !== t);
  },
  SILO: (s, a) => { if (s.silos[a.id]) Object.assign(s.silos[a.id], a.patch); },
  FIGHT: (s, a) => {
    if (!a.fight) s.fight = null;
    else if (a.merge) Object.assign(s.fight, a.fight);
    else s.fight = { id: s.nextFight++, tactic: null, ...a.fight };
  },

  // ------------------------------------- questions, lessons and who to aim for ---
  ASK: (s, a) => { s.questions.open = a.question; if (a.question) { s.questions.asked[a.question.id] = s.clock.day; s.questions.last = s.clock.day; } },
  ASK_LATER: (s, a) => { s.questions.later.push(a.item); },
  LATER_DONE: (s, a) => { s.questions.later = s.questions.later.filter((x) => x !== a.item && !(x.id === a.item.id && x.day === a.item.day)); },
  LESSON: (s, a) => { s.lessons.now = a.id; s.lessons.since = s.clock.day; s.lessons.last = s.clock.day; for (const k of a.shows || []) s.shown[k] = true; },
  LESSON_DONE: (s, a) => { s.lessons.done[a.id] = s.clock.day; if (a.told) s.lessons.last = s.clock.day; if (s.lessons.now === a.id) s.lessons.now = null; for (const k of a.shows || []) s.shown[k] = true; },
  SHOW: (s, a) => { for (const k of a.keys) s.shown[k] = true; },
  GOAL: (s, a) => { s.goal = { now: a.now }; },

  // ------------------------------------------------------- everything else ---
  STAT: (s, a) => { s.stats[a.key] = (s.stats[a.key] || 0) + (a.add ?? 1); },
  FLAG: (s, a) => { Object.assign(s.flags, a.flags); },
  SETTING_SET: (s, a) => { Object.assign(s.settings, a.settings); },
  UI: (s, a) => { Object.assign(s.ui, a.patch); },
  GAME_OVER: (s, a) => { s.meta.gameOver = { day: s.clock.day, reason: a.reason, text: a.text || '' }; if (a.ending) { s.meta.ending = a.ending; } },
  KEEP_PLAYING: (s) => { if (s.meta.ending) s.meta.endings.push(s.meta.ending); s.meta.gameOver = null; s.meta.ending = null; },
};

/** Put a room on an open level. */
export function addRoom(state, floor, spec) {
  const id = String(state.silo.nextRoom++);
  const room = {
    id, type: spec.type, floor, slot: spec.slot, width: spec.width, rank: spec.rank || 1,
    lit: !!spec.lit, staff: [], busyUntil: 0, busySince: 0, wrecked: false, thief: null,
  };
  if (!getRoom(room.type)) throw new Error(`No such room: ${room.type}`);
  state.silo.rooms[id] = room;
  for (let i = 0; i < room.width; i++) state.silo.floors[floor - 1].slots[room.slot + i] = id;
  state.met[room.type] = true;
  return room;
}

/** Run actions on a state that is not in a store: a copy, or one being made. */
export function apply(state, actions) {
  for (const a of actions || []) {
    if (!a) continue;
    if (Array.isArray(a)) { apply(state, a); continue; }
    const fn = REDUCERS[a.type];
    if (!fn) throw new Error(`No reducer for ${a.type}`);
    fn(state, a);
    state.rev = (state.rev || 0) + 1;
  }
  return state;
}

export const registerCoreReducers = () => registerReducers(REDUCERS);
