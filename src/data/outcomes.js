/**
 * outcomes.js — the small actions crises and incidents are written out of.
 *
 * Every builder returns one action, or null when there is nothing to do;
 * `all()` drops the nulls. Whoever answers a question logs what came of it.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { inService } from '../sim/economy.js';
import { fullName } from '../sim/population.js';

export const all = (...xs) => xs.flat(Infinity).filter(Boolean);

/** An amount written for the opening twenty, grown with the silo that has to pay it. */
export function sized(s, n) {
  const I = BAL.incidents;
  const k = Math.max(1, Math.min(I.sizeMax, s.citizenIds.length / I.sizePer));
  const v = n * k;
  return v < 20 ? Math.round(v) : Math.round(v / 5) * 5;
}

/** The dice for one answer to one question: the same answer always lands the same way. */
export const dice = (s, what, id, decision) =>
  streamFor(s.meta.seed, 'outcome', what, id, decision?.day ?? s.clock.day);

export const log = (kind, text, floor) => ({ type: 'LOG', entry: { kind, text, ...(floor ? { data: { floor } } : {}) } });
export const res = (deltas) => ({ type: 'RESOURCE_DELTA', deltas });
export const order = (amount, reason) => ({ type: 'ORDER_DELTA', amount, reason });
export const morale = (amount) => ({ type: 'MORALE_ALL', amount });
export const dissent = (s, by) => ({ type: 'DISSENT_SET', value: Math.max(0, (s.order.dissentPressure || 0) + by) });
export const research = (amount) => ({ type: 'RESEARCH_POINTS', amount });
export const rep = (s, siloId, amount) => (s.world.silos[siloId] ? { type: 'SILO_REPUTATION', siloId, amount } : null);
export const air = (s, delta) => ({ type: 'AIR_DELTA', delta, capacity: s.air.capacity, load: s.air.load });
export const crime = (text) => ({ type: 'CRIME_ADD', crime: { id: 'theft', text } });

/** Something that comes back in `days`. See LATER in data/events.js. */
export const later = (s, days, what, data = {}) => ({ type: 'LATER_ADD', item: { day: s.clock.day + days, what, data } });

/** Knock a room's condition about. Never below `floor`: an incident breaks nothing for good. */
export function wear(s, roomId, by) {
  const r = s.silo.rooms[roomId];
  if (!r) return null;
  const condition = by < 0 ? Math.min(r.condition, Math.max(BAL.incidents.roomFloor, r.condition + by)) : Math.min(100, r.condition + by);
  return { type: 'ROOM_PATCH', id: roomId, patch: { condition } };
}

/** Change people's health, morale or dose. Nobody dies of an incident: health stops at a floor. */
export function touch(s, ids, { health = 0, radiation = 0, morale: mood = 0 }) {
  const patches = [ids].flat().map((id) => s.citizens[id]).filter((c) => c && c.status !== 'dead').map((c) => ({
    id: c.id,
    ...(health ? { health: health < 0 ? Math.min(c.health, Math.max(BAL.incidents.healthFloor, c.health + health)) : Math.min(100, c.health + health) } : {}),
    ...(radiation ? { radiation: Math.max(0, Math.min(100, c.radiation + radiation)) } : {}),
    ...(mood ? { morale: Math.max(0, Math.min(100, c.morale + mood)) } : {}),
  }));
  return patches.length ? { type: 'CITIZENS_PATCH', patches } : null;
}

// ---------------------------------------------------------------- who, where ---

/** People who are in the silo, of these ages. */
export const present = (s, from = 16, to = 200) =>
  s.citizenIds.map((id) => s.citizens[id])
    .filter((c) => c && c.status !== 'dead' && c.status !== 'expedition' && c.status !== 'imprisoned' && c.age >= from && c.age < to);

/** A room that is running, of one of these types (or any), or null. */
export function working(s, types = null, crewed = false) {
  return Object.values(s.silo.rooms).filter((r) =>
    inService(r) && !r.buildingUntilCycle && (!types || types.includes(r.type)) && (!crewed || r.staff.length > 0));
}
export const pickRoom = (s, rng, types, crewed) => rng.pick(working(s, types, crewed)) || null;

export const who = (s, id) => (s.citizens[id] ? fullName(s.citizens[id]) : 'Somebody');
export const first = (s, id) => s.citizens[id]?.firstName || 'Somebody';
