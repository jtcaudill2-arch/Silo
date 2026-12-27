/**
 * lit.js — the one answer to "is this room lit", and how far along a job is.
 *
 * The room drawing, the people standing about and the depth gauge all ask the
 * same question. When each had its own answer, people sat in dark rooms.
 */
import { BAL, TIME } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { inService } from '../sim/economy.js';
import { refitShifts } from '../sim/build.js';

/** Shifts still to go on a build, refit or upgrade. 0 when nothing is under way. */
const pending = (room, cycle) =>
  Math.max(0, (room.buildingUntilCycle || 0) - cycle, (room.upgradingUntilCycle || 0) - cycle);

/** Is somebody actually at a post here? Cheaper than asking the economy. */
function crewed(state, room) {
  for (const id of room.staff || []) {
    const s = id != null && state.citizens[id]?.status;
    if (s === 'working' || s === 'training') return true;
  }
  return false;
}

/** Restored, finished, powered, and doing something. */
export function isLit(state, room) {
  if (!room || !inService(room) || !room.powered) return false;
  if (room.condition <= BAL.silo.condition.failAt) return false;
  if ((room.buildingUntilCycle || 0) > state.clock.cycle) return false;
  return !getRoom(room.type)?.staff || crewed(state, room);
}

/**
 * A room under way, as {k: 0..1, kind, shifts}, or null.
 * `since` is the shift the work was first seen, when the renderer knows it.
 */
export function roomProgress(state, room, since = null) {
  const cycle = state.clock.cycle;
  const left = pending(room, cycle);
  if (!left) return null;
  const upgrading = (room.upgradingUntilCycle || 0) > cycle;
  const def = getRoom(room.type);
  const usual = upgrading ? BAL.silo.upgrade.downtimeCycles : def?.buildCost ? refitShifts(def, room.width) : left;
  const total = Math.max(left, since != null ? left + (cycle - since) : usual);
  return { k: clamp01((total - left + shiftFraction(state)) / total), kind: upgrading ? 'upgrade' : 'build', shifts: left };
}

/** The level being opened, same shape. */
export function digProgress(state, since = null) {
  const dig = state.silo.excavating;
  if (!dig) return null;
  const left = Math.max(0, dig.untilCycle - state.clock.cycle);
  const start = dig.sinceCycle ?? since;
  const total = Math.max(1, left, start != null ? dig.untilCycle - start : BAL.silo.excavation.maxDigCycles);
  return { k: clamp01((total - left + shiftFraction(state)) / total), kind: 'dig', shifts: left, floor: dig.floor };
}

/** How far through the current shift the clock is. */
export const shiftFraction = (state) =>
  ((state.clock.tick ?? 0) % TIME.ticksPerCycle) / TIME.ticksPerCycle;

const clamp01 = (n) => Math.max(0, Math.min(1, n));
