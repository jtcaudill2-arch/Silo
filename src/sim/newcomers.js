/**
 * newcomers.js — people who join from anywhere but the airlock queue.
 *
 * Asked twice with the same key it gives the same people, so the faces on a
 * card are the faces that come in. Only `real` ones use up a citizen id.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { makeCitizen, fullName } from './population.js';

/** `ages` is a list of [from, to]. `opts` go to makeCitizen, plus {real, skill, history}. */
export function newcomers(state, key, ages, { real = false, skill = null, history = null, ...opts } = {}) {
  return ages.map((range, i) => {
    const rng = streamFor(state.meta.seed, 'newcomer', key, i);
    const c = makeCitizen(rng, {
      ...(real ? {} : { id: 0 }),
      age: rng.float(range[0], range[1]),
      origin: 'arrival',
      health: rng.int(50, 85),
      radiation: rng.int(0, 14),
      morale: rng.int(45, 65),
      ...opts,
    });
    if (skill && c.age >= BAL.citizens.workingAgeMin) {
      c.skills[skill] = Math.min(100, (c.skills[skill] || 0) + rng.int(15, 30));
    }
    if (real && history) c.history.push({ day: state.clock.day, text: history });
    return c;
  });
}

/** The actions that bring them in. */
export function takeIn(people) {
  return people.map((citizen) => ({ type: 'CITIZEN_ADD', citizen, arrived: true }));
}

export function names(people) {
  const all = people.map(fullName);
  return all.length < 2 ? all[0] || '' : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
}
