/**
 * reducers.js: the only code that changes the silo.
 *
 * Sim modules answer questions and hand back lists of these actions; the screen
 * dispatches what the player chose. `apply` runs a list on any copy of the
 * state, which is how a button can show what it would do before it does it.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { getTreasure } from '../data/treasures.js';
import { SQUAD_NAMES } from '../data/names.js';
import { registerReducers } from './store.js';
import { placesIn, starsAt, inUse, coilsIn } from '../sim/reckon.js';
import { nameOf } from '../sim/people.js';

const note = (state, id, text) => {
  const p = state.people[id];
  if (!p) return;
  p.history.push({ day: state.clock.day, text });
  if (p.history.length > BAL.meta.historyLines) p.history.splice(1, p.history.length - BAL.meta.historyLines); // how they came stays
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
/** A floor nobody can work on until it is mended. Its people keep it as `last`, whatever they do in the meantime, and go back to it. */
const wreckedAt = (state, id) => !!state.silo.rooms[id]?.wrecked;
/** Back to the work they had, if there is still a place for them. */
function back(state, p) {
  if (p.hurt || p.out || wreckedAt(state, p.last)) return;
  const room = state.silo.rooms[p.last], ready = room && inUse(state, room) && placesIn(room);
  if (ready && room.staff.length >= placesIn(room)) { // whoever took the place makes way for somebody better at it, or put there by the player
    const other = room.staff.map((id) => state.people[id]).filter((q) => !q.pin && !q.out && (p.pin || starsAt(q, room.type) < starsAt(p, room.type))).sort((a, b) => starsAt(a, room.type) - starsAt(b, room.type))[0];
    if (other) release(state, other.id);
  }
  if (ready && room.staff.length < placesIn(room)) REDUCERS.PLACE(state, { who: p.id, room: room.id, pin: p.pin });
  else p.pin = false;
  p.last = null;
}

/** A Barracks has a squad, and a squad has a name. */
function muster(state) {
  const { rooms } = state.silo;
  for (const id of Object.keys(state.squads)) if (rooms[id]?.type !== 'barracks') delete state.squads[id];
  for (const room of Object.values(rooms)) if (room.type === 'barracks' && !state.squads[room.id]) {
    const taken = new Set([...Object.values(state.squads), ...Object.values(rooms).map((r) => r.was?.squad)].map((s) => s?.name));
    state.squads[room.id] = { name: SQUAD_NAMES.find((n) => !taken.has(n)) || `Squad ${room.id}`, wins: 0, gun: null, wear: null };
  }
}

/** One set of it, if there is one nobody carries. Whatever a squad had may have been given to another since. */
const left = (state, set) => (set && Object.values(state.squads).filter((q) => q.gun === set || q.wear === set).length < state.sets[set] ? set : null);

function gone(state, id) {
  release(state, id);
  for (const other of Object.keys(state.people[id].bonds)) if (state.people[other]) delete state.people[other].bonds[id];
  for (const p of state.group?.people || []) delete p.bonds[id]; // a friend who is still at the Gate
  for (const trip of state.trips) trip.who = trip.who.filter((x) => x !== id);
  const q = state.questions.open;
  if (q && (q.a === id || q.b === id)) state.questions.open = null; // nobody marries a couple with one of them gone
  delete state.people[id];
}

const REDUCERS = {
  // ------------------------------------------------------------- the clock ---
  CLOCK: (s, a) => { Object.assign(s.clock, a.clock); },
  PLAYED_MS: (s, a) => { s.meta.playedMs = (s.meta.playedMs || 0) + a.ms; },
  WAIT: (s, a) => { s.wait = a.for || null; },
  /** A line for today, to look back on: {kind, tone, text, who}. `instead`: in place of the last one of its kind. */
  JOT: (s, a) => {
    if (!s.diary) return; // a copy, made to see what would happen
    if (s.diary.at(-1)?.day !== s.clock.day) s.diary.push({ day: s.clock.day, news: [] });
    if (s.diary.length > BAL.meta.diaryDays) s.diary.splice(0, s.diary.length - BAL.meta.diaryDays);
    const { news } = s.diary.at(-1);
    if (a.instead) news.splice(news.findLastIndex((n) => n.kind === a.kind), 1);
    news.push({ kind: a.kind || '', tone: a.tone || '', text: a.text, who: a.who || [] });
    if (news.length > BAL.meta.newsADay) news.shift();
  },

  // ------------------------------------------------------------ the stores ---
  /** Scrap or coils, more or fewer: {add: {scrap, coils}}. */
  STORES: (s, a) => { for (const [k, n] of Object.entries(a.add)) if (k in s.stores && Number.isFinite(n)) s.stores[k] = Math.max(0, s.stores[k] + n); },
  /** The day food or water began to be too little, or 0 for enough. */
  SHORT: (s, a) => { s.short[a.key] = a.since; },

  // ------------------------------------------------------------ the floors ---
  ROOM: (s, a) => {
    const room = s.silo.rooms[a.id];
    if (!room) return;
    Object.assign(room, a.patch);
    if (a.patch.wrecked) empty(s, room);
    muster(s);
  },
  /** Something new on a floor, in place of whatever was there: {floor, to, paid, until}. */
  BUILD: (s, a) => {
    const had = s.silo.rooms[a.floor], floor = s.silo.floors[a.floor - 1];
    const all = Object.values(s.people), who = (is) => all.filter(is).map((p) => p.id);
    // Who lived, worked and lay in bed here, in case the player thinks better of it.
    const was = had ? { ...had, staff: [...had.staff], pinned: who((p) => p.pin && (p.room === had.id || p.last === had.id)), living: who((p) => p.home === had.id), hurt: who((p) => p.last === had.id), squad: s.squads[had.id] || null } : null;
    if (had) {
      empty(s, had);
      for (const p of all) { if (p.home === had.id) p.home = null; if (p.last === had.id) { p.last = null; p.pin = false; } }
      delete s.silo.rooms[had.id];
    }
    floor.thief = null;
    const room = addRoom(s, a.floor, a.to);
    Object.assign(room, { was, paid: a.paid || 0, busyUntil: a.until, busySince: s.clock.cycle, fresh: true });
    s.met[a.to] ??= s.clock.day;
    muster(s);
  },
  /** The player thought better of it: as it was, and the scrap back. */
  BUILD_UNDO: (s, a) => {
    const room = s.silo.rooms[a.floor];
    if (!room?.fresh) return;
    empty(s, room);
    s.stores.scrap += room.paid || 0;
    if (!room.was) delete s.silo.rooms[a.floor];
    else {
      const { staff, pinned = [], living = [], hurt = [], squad, ...was } = room.was, here = (list) => list.map((id) => s.people[id]).filter(Boolean);
      s.silo.rooms[a.floor] = { ...was, staff: [] };
      if (squad) s.squads[was.id] = { ...squad, gun: left(s, squad.gun), wear: left(s, squad.wear) };
      // From wherever they have gone since, but for anybody the player has sent somewhere else.
      for (const p of here(staff)) if (!p.pin) REDUCERS.PLACE(s, { who: p.id, room: was.id, pin: pinned.includes(p.id) });
      for (const p of here(living)) p.home = was.id;
      for (const p of here(hurt)) if ((p.hurt || was.wrecked) && !p.last) { p.last = was.id; p.pin = pinned.includes(p.id); }
      // Somewhere else that is being changed as well, they were only until this was put back.
      const work = new Set([...staff, ...hurt]), beds = new Set(living);
      for (const { was: other } of Object.values(s.silo.rooms)) if (other) for (const k of ['staff', 'pinned', 'hurt', 'living']) other[k] = (other[k] || []).filter((id) => !(k === 'living' ? beds : work).has(id));
    }
    muster(s);
  },
  /** It is finished. Whatever coils were in the place that stood there before come back. */
  BUILT: (s, a) => { const room = s.silo.rooms[a.id]; if (room) { s.stores.coils += room.was ? coilsIn(room.was) : 0; room.was = null; room.paid = 0; room.busyUntil = 0; room.busySince = 0; room.fresh = false; } },
  /** Two floors change places, and everything that knows a floor by its number with them. */
  SWAP: (s, a) => {
    const { rooms } = s.silo, x = rooms[a.a], y = rooms[a.b], other = { [a.a]: String(a.b), [a.b]: String(a.a) };
    delete rooms[a.a]; delete rooms[a.b];
    for (const [r, n] of [[x, a.b], [y, a.a]]) if (r) rooms[n] = Object.assign(r, { id: String(n), floor: n });
    for (const p of Object.values(s.people)) for (const k of ['room', 'home', 'last']) if (p[k] != null && other[p[k]]) p[k] = other[p[k]];
    const teams = [s.squads[a.a], s.squads[a.b]];
    delete s.squads[a.a]; delete s.squads[a.b];
    if (teams[0]) s.squads[a.b] = teams[0];
    if (teams[1]) s.squads[a.a] = teams[1];
    if (s.making && other[s.making.for]) s.making.for = other[s.making.for]; // what the Armory makes for one of them
    for (const n of [a.a, a.b]) s.silo.floors[n - 1].thief = null;
  },
  /** The next floor is opened and built on at once, and paid for already: {floor, to, paid, until}. `to` null: nothing after all. */
  DIG: (s, a) => { s.silo.digging = a.to ? { floor: a.floor, to: a.to, paid: a.paid || 0, since: s.clock.cycle, until: a.until } : null; },
  /** And it is done: it stands there, ready to be used. */
  DUG: (s) => {
    const { floor, to } = s.silo.digging;
    s.silo.digging = null;
    s.silo.floors[floor - 1].open = true;
    addRoom(s, floor, to);
    s.met[to] ??= s.clock.day;
    muster(s);
  },
  FLOOR: (s, a) => { Object.assign(s.silo.floors[a.floor - 1], a.patch); },
  /** A kind of place has been announced. */
  MET: (s, a) => { s.met[a.key] = s.clock.day; },
  GUIDE_DONE: (s) => { s.guide.done = true; },
  /** A group at the Gate: {id, from, silo, since, until, people}, or nobody. Their numbers are theirs from now on. */
  GROUP: (s, a) => {
    const left = new Set((s.group?.people || []).filter((p) => !s.people[p.id] && !a.group?.people.includes(p)).map((p) => String(p.id)));
    if (left.size) for (const p of Object.values(s.people)) for (const id of Object.keys(p.bonds)) if (left.has(id)) delete p.bonds[id]; // a friend who went on
    s.group = a.group;
    for (const p of a.group?.people || []) s.nextPerson = Math.max(s.nextPerson, p.id + 1);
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
    if (!p || !room || p.hurt || p.out) return;
    if (!room.staff.includes(p.id) && room.staff.length >= placesIn(room)) return;
    release(s, p.id);
    if (a.pin || !wreckedAt(s, p.last)) p.last = null;
    p.room = room.id; p.pin = !!a.pin; // `pin`: the player put them there
    room.staff.push(p.id);
  },
  HOME: (s, a) => { const p = s.people[a.who], room = s.silo.rooms[a.floor]; if (p) p.home = room?.type === 'residences' ? room.id : null; },
  UNPLACE: (s, a) => { release(s, a.who); if (s.people[a.who]) s.people[a.who].pin = false; },
  HURT: (s, a) => {
    const p = s.people[a.who];
    if (!p) return;
    const trip = p.out && s.trips.find((t) => t.id === p.out);
    if (trip && !trip.fought && s.fight?.trip !== trip.id) trip.who = trip.who.filter((id) => id !== p.id); // hurt before they got there, so they go no further
    if (!wreckedAt(s, p.last)) p.last = p.room ?? p.last;
    release(s, p.id);
    p.hurt = a.days ?? BAL.people.hurtDays; p.out = null;
    if (a.how) note(s, p.id, a.how);
  },
  HEAL: (s, a) => {
    const p = s.people[a.who];
    if (!p) return;
    p.hurt = Math.max(0, p.hurt - (a.by || 1));
    if (p.hurt) return;
    s.stats.healed = (s.stats.healed || 0) + 1;
    back(s, p);
    note(s, p.id, 'Up and about again.');
  },
  /** Somebody died, and of what: {who, cause, old}. `old`: it was their time, at home. Nobody is unhappy about that, and a couple hopes for a child. */
  DIE: (s, a) => {
    const p = s.people[a.who];
    if (!p) return;
    const home = s.silo.rooms[p.home]?.floor, floor = (a.old ? home : s.silo.rooms[p.room]?.floor ?? s.silo.rooms[p.last]?.floor ?? home) ?? 1;
    for (const id of Object.keys(p.bonds)) note(s, id, `Lost ${nameOf(p)}. ${a.cause}.`);
    s.graves.push({ id: p.id, name: nameOf(p), firstName: p.firstName, age: Math.floor(p.age), gender: p.gender, portraitSeed: p.portraitSeed, day: s.clock.day, cause: a.cause, floor, seen: !!a.old, ...(a.old ? { old: true } : {}) });
    if (a.old) { s.hopes.push({ after: nameOf(p) }); s.stats.aged++; } else s.moods.push({ n: BAL.mood.death, death: true, text: `${p.firstName} died`, until: s.clock.day + BAL.mood.deathDays });
    s.stats.died++;
    const old = s.graves.length - BAL.meta.graves; // the last ones, those nobody has looked at, and those a child may be named after
    if (old > 0) s.graves = s.graves.filter((g, i) => i >= old || !g.seen || s.hopes.some((h) => h.after === g.name));
    gone(s, p.id);
  },
  /** That hope has come true: {after}, the first of that name. */
  HOPED: (s, a) => { const n = s.hopes.findIndex((h) => h.after === a.after); if (n >= 0) s.hopes.splice(n, 1); },
  /** One of the few is at the door: {id, since}, or nobody is. */
  DOOR: (s, a) => { s.door = a.door; },
  LEAVE: (s, a) => { if (s.people[a.who]) gone(s, a.who); },
  GRAVE_SEEN: (s, a) => { const g = s.graves.find((x) => x.id === a.id); if (g) g.seen = true; },
  MOOD: (s, a) => { s.moods.push({ n: a.n, text: a.text, until: s.clock.day + a.days }); },
  MOODS_FADE: (s) => { s.moods = s.moods.filter((m) => m.until > s.clock.day); },

  // ----------------------------------------- the Gate, and what was won ---
  /** What stands on one of the spots beside the door from the morning of `ready`: {what, ready, was: what stands there until then, worn, paid}, or null for nothing. `undone`: the free one was taken back at once, and is still to be had. */
  SPOT: (s, a) => {
    if (!(a.spot in s.gate.spots)) return;
    s.gate.spots[a.spot] = a.thing ? { broken: false, ...a.thing } : null;
    if (a.undone) delete s.met.spot; else if (a.thing) s.met.spot ??= s.clock.day; // the first thing of all is free, and this knows whether that has been
  },
  /** Sets for a whole squad, more or fewer. */
  SETS: (s, a) => { if (a.set in s.sets) s.sets[a.set] = Math.max(0, s.sets[a.set] + (a.add ?? 1)); },
  /** A treasure is home. Only the first time counts, and a page of the Record is one more of them. */
  WON: (s, a) => {
    if (s.won[a.id] || !getTreasure(a.id)) return;
    s.won[a.id] = s.clock.day;
    if (getTreasure(a.id).kind === 'page') s.pages++;
  },
  /** What the Armory is making, {set, ready, for: the squad it is for}; what the Laboratory is at, {silo, ready}; where the train goes, {silo, next}. Null for nothing. */
  MAKING: (s, a) => { s.making = a.order || null; },
  STUDY: (s, a) => { s.study = a.study || null; },
  LINE: (s, a) => { s.line = a.line || null; },
  /** People of another silo set out for the Gate: `add` {id, from, silo, count, at}. Or they are there, or went home: `drop`, by their id. */
  GUESTS: (s, a) => {
    if (a.add) { s.guests.push(a.add); if (s.silos[a.add.silo]) s.silos[a.add.silo].gone += a.add.count; }
    if (a.drop != null) s.guests = s.guests.filter((g) => g.id !== a.drop);
  },
  /**
   * Everything raiders do inside, at once: {from, enemy, count, floors: [those
   * they wreck, in the order they get there], spot: what they break at the Gate,
   * or null, scrap: what they take}. Whoever worked on those floors goes back
   * when they are mended.
   */
  RAIDED: (s, a) => {
    for (const n of a.floors) {
      const room = s.silo.rooms[n];
      if (!room) continue;
      room.wrecked = true;
      for (const id of [...room.staff]) { const p = s.people[id]; release(s, id); if (p) p.last = room.id; }
    }
    if (a.spot != null && s.gate.spots[a.spot]) s.gate.spots[a.spot].broken = true;
    s.stores.scrap = Math.max(0, s.stores.scrap - a.scrap);
    if (s.silos[a.from]) s.silos[a.from].holds += a.scrap;
  },
  /** Floors and spots mended, and everybody is back at work there. */
  MENDED: (s, a) => {
    for (const n of a.spots || []) if (s.gate.spots[n]) s.gate.spots[n].broken = false;
    const rooms = (a.floors || []).map((n) => s.silo.rooms[n]).filter((r) => r?.wrecked);
    for (const room of rooms) room.wrecked = false;
    for (const room of rooms) for (const p of Object.values(s.people)) if (p.last === room.id) back(s, p);
  },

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
    else s.fight = { id: s.nextFight++, push: null, ...a.fight }; // sim/fights.js says what is in it
  },

  // ------------------------------------- questions ---
  ASK: (s, a) => { s.questions.open = a.question; if (a.question) { s.questions.asked[a.question.id] = s.clock.day; s.questions.last = s.clock.day; } },
  ASK_LATER: (s, a) => { s.questions.later.push(a.item); },
  LATER_DONE: (s, a) => { s.questions.later = s.questions.later.filter((x) => x !== a.item && !(x.id === a.item.id && x.day === a.item.day)); },

  // ------------------------------------------------------- everything else ---
  STAT: (s, a) => { s.stats[a.key] = (s.stats[a.key] || 0) + (a.add ?? 1); },
  FLAG: (s, a) => { Object.assign(s.flags, a.flags); },
  SETTING_SET: (s, a) => { Object.assign(s.settings, a.settings); },
  /** What the player calls the silo. */
  SILO_NAME: (s, a) => { s.meta.siloName = a.name; },
  GAME_OVER: (s, a) => { s.meta.gameOver = { day: s.clock.day, reason: a.reason, text: a.text || '' }; if (a.ending) { s.meta.ending = a.ending; } },
  KEEP_PLAYING: (s) => { if (s.meta.ending) { s.meta.endings.push(s.meta.ending); s.flags[`ended_${s.meta.ending}`] = s.meta.gameOver?.day ?? s.clock.day; } s.meta.gameOver = null; s.meta.ending = null; },
};

/**
 * Put a place on an open floor. It is known by the number of its floor. Homes
 * count the mornings for which they have been good enough to grow, or not good
 * enough to stay as they are, and `growing` is the part of the day in which they
 * are done. A Workshop has so much of its next coil `wound`, from 0 to 1, and
 * knows the day of the last one it made in a `night`.
 */
export function addRoom(state, floor, type, rank = 1) {
  if (!getRoom(type)) throw new Error(`No such place: ${type}`);
  return (state.silo.rooms[floor] = newRoom(floor, type, rank));
}
export function newRoom(floor, type, rank = 1) {
  const own = type === 'residences' ? { good: 0, bad: 0, growing: 0 } : type === 'workshop' ? { wound: 0, night: 0, nights: 0 } : {};
  return { id: String(floor), type, floor, rank, staff: [], name: '', wrecked: false, busyUntil: 0, busySince: 0, fresh: false, was: null, paid: 0, ...own };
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
