/**
 * haul.js — what a room hands you when you turn up.
 *
 * The silo runs itself: production is continuous, and a player who never
 * touches a room loses nothing. But a screen full of working rooms that never
 * asks for a finger on it is a screensaver, so every producing room also sets
 * something aside — a crate by the door, roughly a shift's worth — and it
 * waits there until the mayor comes past and takes it.
 *
 * Three rules keep it honest:
 *
 *   it waits       a ready haul never expires, so nobody is punished for
 *                  putting the phone down.
 *   it does not    one haul stands per room, so nobody is rewarded for leaving
 *     stack        it overnight either. Offline catch-up never collects.
 *   it is earned   the size is read off what the room actually makes with the
 *                  crew that is in it. A dark or empty room sets nothing aside.
 *
 * The people on the shift get a little better at the job each time, which is
 * the only thing here that outlasts the crate.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { roomCapability, inService } from './economy.js';

const H = BAL.haul;

/** A stable 0..1 off a room id, so a floor of rooms does not ripen together. */
function spread(id) {
  let h = 2166136261;
  for (const ch of String(id)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/** The one thing this room hauls: its biggest stockable output. */
export function haulKey(def) {
  if (!def) return null;
  if (def.provides?.research) return 'research';
  if (H.till[def.id]) return 'chits';
  let best = null;
  for (const [k, v] of Object.entries(def.produces || {})) {
    if (k === 'power') continue;
    if (!best || v > best.v) best = { k, v };
  }
  return best?.k || null;
}

/** Is there a crate by the door? Returns null, or {key, amount}. */
export function haulFor(state, room) {
  if (!room || !inService(room) || !room.powered) return null;
  if (!room.staff?.length) return null;
  if (room.buildingUntilCycle > state.clock.cycle || room.upgradingUntilCycle > state.clock.cycle) return null;
  const def = getRoom(room.type);
  const key = haulKey(def);
  if (!key) return null;
  const readyAt = room.haulAt ?? Math.round(H.everyTicks * (0.15 + spread(room.id) * 0.5));
  if (state.clock.tick < readyAt) return null;
  const cap = roomCapability(state, room);
  if (cap <= 0) return null;
  const base = key === 'research' ? BAL.research.pointsPerLabPerCycleBase
    : key === 'chits' ? H.till[def.id] : def.produces[key];
  const amount = Math.max(H.min[key] ?? H.min.other, Math.round(base * cap * H.shifts * (H.weight[key] ?? 1)));
  return { key, amount };
}

/** Take it. */
export function collectHaul(state, roomId) {
  const room = state.silo.rooms[roomId];
  const haul = haulFor(state, room);
  if (!haul) return [];
  const skill = getRoom(room.type)?.staff?.skill;
  const patches = [];
  if (skill) {
    for (const id of room.staff) {
      const c = state.citizens[id];
      if (!c || c.status === 'dead') continue;
      const cur = c.skills[skill] || 0;
      if (cur >= BAL.citizens.skillMax) continue;
      patches.push({ id, skills: { ...c.skills, [skill]: Math.min(BAL.citizens.skillMax, cur + H.skill) } });
    }
  }
  const next = state.clock.tick + Math.round(H.everyTicks * (0.8 + spread(room.id + ':' + state.clock.tick) * 0.4));
  return [
    haul.key === 'research'
      ? { type: 'RESEARCH_POINTS', amount: haul.amount }
      : { type: 'RESOURCE_DELTA', deltas: { [haul.key]: haul.amount } },
    { type: 'ROOM_PATCH', id: roomId, patch: { haulAt: next } },
    ...(patches.length ? [{ type: 'CITIZENS_PATCH', patches }] : []),
    { type: 'STAT_BUMP', stats: { hauls: 1 } },
  ];
}

export default { haulFor, collectHaul, haulKey };
