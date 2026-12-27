/**
 * arrivals.js — when somebody comes to the door. Who they are, and what
 * happens when the player answers, is in data/arrivals.js.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { PARTIES } from '../data/arrivals.js';
import { raise } from './decisions.js';
import { dial } from './difficulty.js';
import { readEnvironment } from './population.js';
import { runningRooms } from './economy.js';

export function simulateDay(state) {
  const A = BAL.arrivals;
  const day = state.clock.day;
  if (state.flags.settlersCalled) {
    const party = streamFor(state.meta.seed, 'called', state.flags.lastCallDay ?? day).pick(A.call.parties);
    const came = raise(state, 'arrivals', { party, n: `call${state.flags.lastCallDay}`, dirty: false });
    // If somebody is already waiting at the door, these wait behind them.
    if (came.length) return [...came, { type: 'FLAG_SET', flags: { settlersCalled: false } }];
  }
  const last = state.flags.lastArrivalDay ?? 0;
  const n = state.flags.arrivals ?? 0;
  if (day < A.firstDay) return [];

  // Word gets round. A silo that is doing well is worth walking to; one that is
  // full or falling apart is not.
  const order = state.order.value;
  const beds = readEnvironment(state).housingFree;
  const gap = A.everyDays * dial(state, 'arrivals') * (order < A.lowOrder ? A.lowOrderSlower : 1) *
    (beds >= A.bedsWanted ? A.bedsFaster : beds <= 0 ? A.noBedsSlower : 1) *
    (1 + Math.max(0, state.citizenIds.length - A.crowdAt) / A.crowdSlowsEvery);
  if (n > 0 && day - last < gap) return [];

  const rng = streamFor(state.meta.seed, 'arrival-day', n);
  const party = rng.weighted(PARTIES, (p) => p.weight);
  const asked = raise(state, 'arrivals', { party: party.id, n, dirty: rng.chance(A.dirtyChance) });
  if (!asked.length) return [];
  return [...asked, { type: 'FLAG_SET', flags: { lastArrivalDay: day, arrivals: n + 1 } }];
}

/**
 * Asking for settlers over the radio: `{ok, cost, reason}`. It is how a silo
 * with full stores and empty posts turns one into the other.
 */
export function canCall(state) {
  const C = BAL.arrivals.call;
  const n = state.citizenIds.length;
  const size = (n / 100) ** C.grows;
  const cost = { scrap: Math.round((C.scrap * size) / 10) * 10, food: Math.round((C.food * size) / 10) * 10 };
  const no = (reason) => ({ ok: false, cost, reason });
  const radio = runningRooms(state).filter((r) => r.type === 'radio_room' && r.powered && r.staff.length);
  if (!radio.length) return no('Nobody is on the radio. Crew a Radio Room first.');
  const wait = (state.flags.lastCallDay ?? -Infinity) + C.everyDays - state.clock.day;
  if (wait > 0) return no(`You called ${C.everyDays - wait === 0 ? 'today' : 'lately'}. Try again in ${wait} day${wait === 1 ? '' : 's'}.`);
  const short = Object.entries(cost).filter(([k, v]) => (state.resources[k] || 0) < v).map(([k, v]) => `${Math.ceil(v - state.resources[k])} ${k}`);
  if (short.length) return no(`You are ${short.join(' and ')} short.`);
  return { ok: true, cost };
}

export function call(state) {
  const check = canCall(state);
  if (!check.ok) return [];
  return [
    { type: 'RESOURCE_DELTA', deltas: Object.fromEntries(Object.entries(check.cost).map(([k, v]) => [k, -v])) },
    { type: 'FLAG_SET', flags: { settlersCalled: true, lastCallDay: state.clock.day } },
    { type: 'LOG', entry: { kind: 'plain', text: 'The radio has told anybody listening that there is room here.' } },
  ];
}

export default { simulateDay, canCall, call };
