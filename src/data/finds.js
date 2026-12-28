/**
 * finds.js: what is behind each door that is yours as soon as it opens. Where
 * there are people asleep (levels.js), they are the find.
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { asleepOn } from './levels.js';
import { levelCost } from '../sim/build.js';

const BY_HAND = { 5: { food: 40, water: 40 }, 6: { scrap: 60 }, 8: { scrap: 80 }, 9: { medicine: 20 } };

/** {scrap: 60}, {food: 60, water: 60}, or null. */
export function findOn(n, seed = 0) {
  if (asleepOn(n, seed)) return null;
  if (n <= 10) return BY_HAND[n] || null;
  const kind = streamFor(seed, 'find', n).weighted(Object.keys(BAL.silo.finds), (k) => BAL.silo.finds[k]);
  return kind === 'scrap' ? { scrap: Math.round(levelCost(n) / 20) * 10 } // half of what the door cost
    : kind === 'stores' ? { food: 60, water: 60 } : { medicine: 30 };
}
