/**
 * sleepers.js — the people behind the seals.
 *
 * Silo 12 did not empty when it went dark. Some of it lay down. Behind some of
 * the seals there are berths still drawing a trickle of power, and the people
 * in them are the only way this silo grows faster than a birth a year.
 *
 * Waking them is the mayor's decision and not the dig crew's, which is the
 * whole design: a sleeper eats nothing, breathes nothing and works nothing.
 * Wake them the day the level opens and the air may not carry them; leave them
 * and the generator you just lit stands uncrewed. How many are on a level is a
 * fact about the building (data/sections.js); who they are is a fact about the
 * seed, rolled when they wake.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { makeCitizen, fullName } from './population.js';

const S = BAL.sleepers;

/** How many are still under on this level. */
export function sleeping(state, floorN) {
  return state.silo.floors[floorN - 1]?.sleepers || 0;
}

/** Everybody still under on a level that is open. */
export function totalSleeping(state) {
  return state.silo.floors.reduce((n, f) => n + (f.excavated ? f.sleepers || 0 : 0), 0);
}

/** What it costs to bring `n` people round. */
export function wakeCost(n) {
  return { food: S.foodEach * n, water: S.waterEach * n };
}

/** Whether the silo can wake everybody on this level, and why not. */
export function canWake(state, floorN) {
  const floor = state.silo.floors[floorN - 1];
  const n = floor?.sleepers || 0;
  if (!floor?.excavated || n < 1) return { ok: false, reason: 'Nobody is asleep on that level.' };
  const cost = wakeCost(n);
  for (const [k, v] of Object.entries(cost)) {
    if ((state.resources[k] || 0) < v) {
      return { ok: false, n, cost, reason: `Waking ${n} takes ${v} ${k}. There is not enough.` };
    }
  }
  // Air is the hard one, because it is the only shortage that kills everybody
  // else as well. `capacity` is zero until the first shift has run.
  const cap = state.air.capacity || 0;
  const spare = cap > 0 ? Math.floor(cap - state.citizenIds.length) : n;
  if (spare < n) {
    return {
      ok: false, n, cost, blockedBy: 'air',
      reason: `The air carries ${Math.max(0, spare)} more and there are ${n} of them. Filtration first.`,
    };
  }
  return { ok: true, n, cost, spare };
}

/**
 * Wake the level.
 *
 * Working adults, every one: nobody put a child in a berth they were not sure
 * of. They come round weak, which is what the health and morale are.
 */
export function wake(state, floorN) {
  const check = canWake(state, floorN);
  if (!check.ok) return [];
  const rng = streamFor(state.meta.seed, 'sleepers', floorN);
  const people = [];
  for (let i = 0; i < check.n; i++) {
    const c = makeCitizen(rng, {
      age: rng.float(S.ageMin, S.ageMax),
      health: Math.round(rng.float(S.healthMin, S.healthMax)),
      morale: S.morale,
      origin: 'sleeper',
    });
    c.history.push({ day: state.clock.day, text: `Woken on level ${floorN}. Asked what year it was.` });
    people.push(c);
  }
  const names = people.slice(0, 2).map(fullName).join(' and ');
  const rest = people.length - 2;
  return [
    { type: 'RESOURCE_DELTA', deltas: { food: -check.cost.food, water: -check.cost.water } },
    { type: 'SLEEPERS_WAKE', floor: floorN, citizens: people },
    { type: 'ORDER_DELTA', amount: S.orderBonus, reason: 'people coming back' },
    {
      type: 'LOG',
      entry: {
        kind: 'birth',
        text: `${names}${rest > 0 ? ` and ${rest} more` : ''} walked out of level ${floorN} on their own feet.`,
        data: { floor: floorN },
      },
    },
  ];
}

export default { sleeping, totalSleeping, canWake, wake, wakeCost };
