/**
 * levels.js: what is behind each door. A level is open and empty when it is
 * first cut, and the player says what goes there. Now and then there is
 * something in it that is yours at once: people asleep, or scrap.
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';

const L = BAL.silo;

/** People asleep behind the door of level `n`: more of them in a bigger silo. */
export function asleepOn(n, seed, people) {
  if (n < L.asleep.from || people >= BAL.people.full - BAL.people.young) return 0;
  const rng = streamFor(seed, 'asleep', n), [least, share, most] = L.asleep.count;
  return rng.chance(L.asleep.chance) ? Math.min(most, least + Math.round(people * share * rng.float(0.6, 1.4))) : 0;
}

/** Scrap behind it, out of what the door cost. Nobody is asleep where there is scrap. */
export function findOn(n, seed, cost) {
  const rng = streamFor(seed, 'find', n);
  return rng.chance(L.finds.chance) || L.finds.sure.includes(n) ? Math.round((cost * L.finds.share * rng.float(0.6, 1.4)) / 5) * 5 : 0;
}
