/** reducers.js: the few changes the old rules still make to a silo on its way here. */
import { getRoom } from '../data/rooms.js';
import { SQUAD_NAMES } from '../../data/names.js';
import { placesIn } from '../sim/reckon.js';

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

const REDUCERS = {
  ROOM: (s, a) => {
    const room = s.silo.rooms[a.id];
    if (!room) return;
    Object.assign(room, a.patch);
    if (a.patch.wrecked) empty(s, room);
    muster(s);
  },

  PLACE: (s, a) => {
    const p = s.people[a.who], room = s.silo.rooms[a.room];
    if (!p || !room || p.hurt || p.out || p.home) return;
    if (!room.staff.includes(p.id) && room.staff.length >= placesIn(room)) return;
    release(s, p.id);
    p.room = room.id; p.last = null; p.pin = !!a.pin; // `pin`: the player put them there
    room.staff.push(p.id);
  },
  UNPLACE: (s, a) => { release(s, a.who); if (s.people[a.who]) s.people[a.who].pin = false; },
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
