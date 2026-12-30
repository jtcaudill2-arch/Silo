/**
 * lit.js: the one answer to "is this room lit", and how far along a job is.
 *
 * The room drawing, the people standing about and the depth gauge all ask the
 * same question. When each had its own answer, people sat in dark rooms.
 */
import { TIME } from '../config/balance.js';
import { reckon, inUse, isBusy, isRunning } from '../sim/reckon.js';

/**
 * Work something out once for each change to the silo, however many frames ask.
 * `state.rev` goes up with every change the reducers make, and `seen` with every
 * broken level that is shown to be broken only now: see `spare`.
 */
let seen = 0;
export function kept(work) {
  const last = new WeakMap();
  return (state) => {
    const had = last.get(state);
    if (had && had.rev === state.rev && had.seen === seen) return had.value;
    const value = work(state);
    last.set(state, { rev: state.rev, seen, value });
    return value;
  };
}

/** `on`: rooms whose lamps are on. `running`: those with enough people in them too, if they need anybody. */
const lamps = kept((state) => {
  const { dark } = reckon(state), on = new Set(), running = new Set();
  for (const r of Object.values(state.silo.rooms)) {
    if (!inUse(state, r) || dark.has(r.id)) continue;
    on.add(r.id);
    if (isRunning(state, r)) running.add(r.id);
  }
  return { on, running };
});

/** Levels raiders have wrecked and have not been seen to get to yet: until then they are drawn as they were. See walk.js. */
let spared = new Set();
export const spare = (floors) => { spared = new Set(floors); seen++; };
export const isWrecked = (room) => !!room?.wrecked && !spared.has(room.floor);
const yet = (room) => room.wrecked && spared.has(room.floor);

/** Lit, whole, finished and with power. There may still be nobody in it. */
export const lampsOn = (state, room) => !!room && (yet(room) || lamps(state).on.has(room.id));
/** The same, and doing something. */
export const isLit = (state, room) => !!room && (yet(room) || lamps(state).running.has(room.id));

/** How far through the current part of the day the clock is. */
export const shiftFraction = (state) => ((state.clock.tick ?? 0) % TIME.ticksPerCycle) / TIME.ticksPerCycle;

const along = (state, since, until) =>
  Math.max(0, Math.min(1, (state.clock.cycle + shiftFraction(state) - since) / Math.max(1, until - since)));

/** How far through its work a room is, 0 to 1, or null when there is none. */
export const roomProgress = (state, room) => (isBusy(state, room) ? along(state, room.busySince, room.busyUntil) : null);

/** How far through the next door the crew is, 0 to 1, or null. */
export const digProgress = (state) => {
  const dig = state.silo.digging;
  return dig ? along(state, dig.since, dig.until) : null;
};
