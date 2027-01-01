/**
 * preview.js: what a choice would change, worked out by trying it on a copy.
 * No forecast can be wrong this way, because it is the same code.
 */
import { apply } from './reducers.js';
import { reckon, isBusy } from '../sim/reckon.js';
import { canDo } from '../sim/hands.js';
import { roomFor } from '../sim/needs.js';
import { moodOf } from '../sim/comfort.js';
import { hold } from '../sim/gate.js';
import { findHomes } from '../sim/homes.js';
import { settle } from '../sim/spots.js';

/** Everything a person might look at to see whether something helped. */
export function glance(state) {
  const r = reckon(state), can = canDo(state);
  return {
    beds: r.beds, food: Math.floor(can.food), water: Math.floor(can.water), power: Math.floor(can.power), scrap: r.scrap, jobs: r.jobs,
    dark: r.dark.size, mood: moodOf(state).value, safety: Math.round(hold(state).share * 100), room: roomFor(state).room,
  };
}

function copyOf(state) {
  const { rev, diary, graves, ...rest } = state;
  return { ...structuredClone(rest), rev: 0, diary: [], graves: [] };
}

/** The silo as it would be after these, as they stand: nobody has moved or changed jobs yet. */
export function tried(state, actions) { const copy = copyOf(state); apply(copy, structuredClone(actions)); return copy; }

/** {before, after}, with the actions run on a copy. `finish` counts what they began as done. */
export function preview(state, actions, { finish = true } = {}) {
  const copy = copyOf(state), find = () => { apply(copy, findHomes(copy, { only: true })?.actions || []); apply(copy, settle(copy)); };
  apply(copy, structuredClone(actions)); // somebody who joins is in the action itself, and must not go to work before they are here
  find();
  if (finish) {
    if (copy.silo.digging && !state.silo.digging) apply(copy, [{ type: 'DUG' }]);
    for (const r of Object.values(copy.silo.rooms)) if (isBusy(copy, r) && !(state.silo.rooms[r.id]?.busyUntil === r.busyUntil)) apply(copy, [{ type: 'BUILT', id: r.id }]);
    find();
  }
  return { before: glance(state), after: glance(copy) };
}

/** Only the numbers that move: [{key, from, to}]. */
export function changes(p) {
  return Object.keys(p.before).filter((k) => k !== 'dark' && k !== 'room' && Math.abs(p.before[k] - p.after[k]) > 0.01).map((key) => ({ key, from: p.before[key], to: p.after[key] }));
}
