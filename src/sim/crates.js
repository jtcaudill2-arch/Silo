/**
 * crates.js — what a crew puts aside for the mayor.
 *
 * Production runs by itself, and a player who never touches a crate loses
 * nothing that was theirs. But a screen of working rooms that never asks for a
 * finger is a screensaver, so every couple of shifts one working room leaves a
 * crate by its door. It waits until somebody takes it.
 *
 * The pace is the silo's, not the room's: four rooms or sixty, the crates come
 * equally often and each is worth more as the silo grows. Taken as they come
 * they add `share` to what the rooms make.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { streamFor } from '../core/rng.js';
import { inService, roomCapability } from './economy.js';

const C = BAL.crates;

/** What this room would put in a crate, and how much of it it makes a shift. */
function makes(state, room) {
  if (!inService(room) || !room.powered || !room.staff.length) return null;
  const def = getRoom(room.type);
  const cap = roomCapability(state, room);
  if (!def || cap <= 0) return null;
  if (def.provides?.research) return { room, key: 'research', perShift: BAL.research.pointsPerLabPerCycleBase * cap };
  if (C.till[def.id]) return { room, key: 'chits', perShift: C.till[def.id] * cap * room.width };
  const best = Object.entries(def.produces || {}).filter(([k]) => k !== 'power').sort((a, b) => b[1] - a[1])[0];
  if (!best) return null;
  const [key, base] = best;
  // Nobody packs a crate for a shelf that is already full.
  if ((state.resources[key] || 0) >= (state.caps?.[key] ?? Infinity) * C.fullAt) return null;
  return { room, key, perShift: base * cap };
}

/** Every room with a crate by its door. */
export function standing(state) {
  return Object.values(state.silo.rooms).filter((r) => r.crate);
}

export function simulateCycle(state) {
  const { cycle } = state.clock;
  if (cycle % C.everyShifts || standing(state).length >= C.most) return [];
  const crews = Object.values(state.silo.rooms).filter((r) => !r.crate).map((r) => makes(state, r)).filter(Boolean);
  if (!crews.length) return [];
  const { room, key, perShift } = streamFor(state.meta.seed, 'crate', cycle).pick(crews);
  const amount = Math.max(C.least[key] ?? C.least.other, Math.round(perShift * C.share * C.everyShifts * crews.length));
  return [{ type: 'ROOM_PATCH', id: room.id, patch: { crate: { key, amount } } }];
}

/** Take it. */
export function collect(state, roomId) {
  const crate = state.silo.rooms[roomId]?.crate;
  if (!crate) return [];
  return [
    crate.key === 'research'
      ? { type: 'RESEARCH_POINTS', amount: crate.amount }
      : { type: 'RESOURCE_DELTA', deltas: { [crate.key]: crate.amount } },
    { type: 'ROOM_PATCH', id: roomId, patch: { crate: null } },
    { type: 'STAT_BUMP', stats: { crates: 1 } },
  ];
}

export default { standing, simulateCycle, collect };
