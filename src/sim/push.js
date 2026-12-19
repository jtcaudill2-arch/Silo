/**
 * push.js — asking a shift for more than a shift.
 *
 * Every other lever in the silo is slow. This is the fast one: several shifts'
 * worth, now, out of the people already standing there. It is offered with its
 * odds showing, and the odds are the truth — the same number is rolled.
 *
 * The risk climbs each time the same room is pushed and cools off a shift at a
 * time, so one push in a bad moment is a decision and five in a row is a
 * mayor with a body on the stairs.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { streamFor } from '../core/rng.js';
import { roomCapability, inService } from './economy.js';
import { haulKey } from './haul.js';
import { fullName } from './population.js';

const P = BAL.push;

/** Pushes this room has not recovered from yet. */
function heat(state, room) {
  const since = state.clock.cycle - (room.pushedCycle ?? -Infinity);
  return Math.max(0, (room.pushHeat || 0) - since / P.coolShifts);
}

export function pushRisk(state, room) {
  const worn = Math.max(0, (P.soundAbove - room.condition) / 100);
  return Math.min(P.maxRisk, P.baseRisk + heat(state, room) * P.riskPerPush + worn * P.wornWeight);
}

export function canPush(state, roomId) {
  const room = state.silo.rooms[roomId];
  const def = getRoom(room?.type);
  const key = haulKey(def);
  // A canteen's till is not something a crew can be leant on for.
  if (!room || !key || key === 'chits') return { ok: false, reason: 'There is nothing here to push.' };
  if (!inService(room)) return { ok: false, reason: 'It has not been woken yet.' };
  if (!room.powered) return { ok: false, reason: 'It has no power.' };
  if (!room.staff.length) return { ok: false, reason: 'Nobody is in it.' };
  const cap = roomCapability(state, room);
  if (cap <= 0) return { ok: false, reason: 'It is making nothing.' };
  const base = key === 'research' ? BAL.research.pointsPerLabPerCycleBase : def.produces[key];
  return {
    ok: true, key, risk: pushRisk(state, room),
    amount: Math.max(1, Math.round(base * cap * P.shifts)),
  };
}

/** Roll it. Returns {actions, won, hurt} so the caller can say what happened. */
export function push(state, roomId) {
  const check = canPush(state, roomId);
  if (!check.ok) return { actions: [], won: false };
  const room = state.silo.rooms[roomId];
  const def = getRoom(room.type);
  const rng = streamFor(state.meta.seed, `push:${roomId}`, state.clock.tick);
  const after = {
    type: 'ROOM_PATCH', id: roomId,
    patch: { pushHeat: heat(state, room) + 1, pushedCycle: state.clock.cycle },
  };
  if (rng.next() >= check.risk) {
    return {
      won: true, ...check,
      actions: [
        after,
        check.key === 'research'
          ? { type: 'RESEARCH_POINTS', amount: check.amount }
          : { type: 'RESOURCE_DELTA', deltas: { [check.key]: check.amount } },
      ],
    };
  }
  const crew = room.staff.map((id) => state.citizens[id]).filter((c) => c && c.status !== 'dead');
  const who = crew[Math.floor(rng.next() * crew.length)];
  after.patch.condition = Math.max(P.conditionFloor, room.condition - P.conditionHit);
  const actions = [after];
  if (who) {
    actions.push({
      type: 'CITIZENS_PATCH',
      patches: [{
        id: who.id,
        health: Math.max(P.healthFloor, who.health - P.healthHit),
        morale: Math.max(0, who.morale - P.moraleHit),
      }],
    });
    actions.push({ type: 'CITIZEN_HISTORY', id: who.id, text: `Hurt in the ${def.name} when you asked for more.` });
  }
  actions.push({
    type: 'LOG',
    entry: {
      kind: 'alert',
      text: `The ${def.name} on floor ${room.floor} was pushed and it gave.` +
        (who ? ` ${fullName(who)} was standing next to it.` : ''),
      data: { floor: room.floor, roomId },
    },
  });
  return { won: false, hurt: who, actions, risk: check.risk };
}

export default { canPush, push, pushRisk };
