/**
 * sleepers.js — the people behind the seals.
 *
 * Silo 12 did not empty when it went dark. Some of it lay down. Behind a few of
 * the doors there are berths still drawing a trickle of power, with people in
 * them.
 *
 * Waking them is the mayor's decision and not the dig crew's. Asleep they eat
 * nothing, breathe nothing and work nothing. How many are on a level is a fact
 * about the building (data/sections.js); who they are is a fact about the seed.
 */

import { BAL } from '../config/balance.js';
import { newcomers, takeIn, names } from './newcomers.js';
import { occupantsOf } from './occupied.js';

const S = BAL.sleepers;

/** How many are still asleep on this level. */
export function sleeping(state, n) {
  const floor = state.silo.floors[n - 1];
  return floor?.excavated ? floor.sleepers || 0 : 0;
}

/** Open levels with somebody still asleep on them, nearest first. */
export function levelsAsleep(state) {
  return state.silo.floors.filter((f) => f.excavated && f.sleepers > 0).map((f) => f.n);
}

/** Can everybody on this level be woken: {ok, count, cost, reason}. */
export function canWake(state, n) {
  const count = sleeping(state, n);
  if (!count) return { ok: false, count, reason: 'Nobody is asleep on that level.' };
  const cost = { food: S.foodEach * count, water: S.waterEach * count };
  const no = (reason) => ({ ok: false, count, cost, reason });
  if (occupantsOf(state, n)) return no(`Level ${n} is not ours yet. Clear it first.`);
  for (const [k, v] of Object.entries(cost)) {
    if ((state.resources[k] || 0) < v) return no(`Waking ${count} takes ${v} ${k}. You have ${Math.floor(state.resources[k] || 0)}.`);
  }
  // Air is the one shortage that hurts everybody else as well. The capacity is
  // zero until the first shift has run.
  const spare = state.air.capacity ? Math.floor(state.air.capacity - state.citizenIds.length) : count;
  if (spare < count) return no(`There is air for ${Math.max(0, spare)} more people. Light an Air Filtration first.`);
  return { ok: true, count, cost };
}

/** Who they are. The same people every time it is asked, so the faces on the sheet are the ones who get up. */
export function peopleAsleep(state, n, real = false) {
  return newcomers(state, `sleeper:${n}`, Array.from({ length: sleeping(state, n) }, () => S.ages), {
    real, origin: 'sleeper', radiation: 0, morale: S.morale,
    history: `Woken on level ${n}. Asked what year it was.`,
  });
}

export function wake(state, n) {
  const check = canWake(state, n);
  if (!check.ok) return [];
  const people = peopleAsleep(state, n, true);
  return [
    { type: 'RESOURCE_DELTA', deltas: { food: -check.cost.food, water: -check.cost.water } },
    { type: 'FLOOR_PATCH', n, patch: { sleepers: 0 } },
    ...takeIn(people),
    { type: 'STAT_BUMP', stats: { woken: people.length } },
    { type: 'LOG', entry: { kind: 'birth', text: `${names(people)} woke up on level ${n}.`, data: { floor: n } } },
  ];
}

export default { sleeping, levelsAsleep, canWake, peopleAsleep, wake };
