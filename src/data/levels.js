/**
 * levels.js: what stands behind each door.
 *
 * Levels 1 to 10 are written by hand, so that each door brings one new idea.
 * No two rooms on them help each other: that is for the player to arrange.
 * Below that they are drawn from the same fourteen rooms, differently in every
 * silo, and every tenth level has one room four bays wide.
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';

/** [room, bays, lit from the start] */
const BY_HAND = {
  1: [['residences', 4, 1], ['airlock', 2, 1]],
  2: [['water_reclaimer', 2, 1], ['storage_depot', 1, 1], ['hydroponics', 1, 1], ['hydroponics', 2, 0]],
  3: [['generator_hall', 2, 1], ['storage_depot', 2, 1], ['recycling', 2, 1]],
  4: [['generator_hall', 2], ['residences', 2], ['recycling', 2]],
  5: [['water_reclaimer', 2], ['barracks', 2], ['residences', 2]],
  6: [['clinic', 2], ['recycling', 2], ['hydroponics', 2]],
  7: [['laboratory', 2], ['residences', 3], ['storage_depot', 1]],
  8: [['armory', 2], ['generator_hall', 2], ['hydroponics', 2]],
  9: [['cafeteria', 2], ['radio_room', 1], ['residences', 3]],
  10: [['hydroponics', 3], ['sheriffs_office', 1], ['water_reclaimer', 2]],
};
const ASLEEP = { 4: 4, 7: 3, 10: 4 };

/** How common each room is below level 10, by the bay. */
const SHARE = {
  residences: 24, recycling: 15, generator_hall: 13, hydroponics: 11, water_reclaimer: 11, storage_depot: 8,
  barracks: 6, laboratory: 4, clinic: 3, cafeteria: 3, armory: 1, sheriffs_office: 1, radio_room: 1,
};
const SMALL = new Set(['armory', 'sheriffs_office', 'radio_room', 'laboratory', 'clinic']); // never more than two bays
const SHAPES = [[2, 2, 2], [2, 3, 1], [3, 1, 2], [1, 2, 3], [3, 2, 1], [2, 1, 3], [3, 3]];
const TENTH = [[4, 2], [2, 4]];
const BIG = ['residences', 'recycling', 'generator_hall', 'hydroponics', 'water_reclaimer', 'storage_depot'];

/** The rooms on level `n`: [{type, slot, width, lit}] from left to right. */
export function levelPlan(n, seed = 0) {
  const out = [];
  let slot = 0;
  const put = (type, width, lit) => { out.push({ type, slot, width, lit: !!lit }); slot += width; };
  if (BY_HAND[n]) { for (const [type, width, lit] of BY_HAND[n]) put(type, width, lit); return out; }
  const rng = streamFor(seed, 'level', n);
  const shape = rng.pick(n % 10 === 0 ? TENTH : SHAPES);
  const kinds = Object.keys(SHARE);
  for (const width of shape) {
    const open = kinds.filter((k) => !out.some((r) => r.type === k) && (width < 3 || !SMALL.has(k)) && (width < 4 || BIG.includes(k)));
    put(rng.weighted(open, (k) => SHARE[k]), width, false);
  }
  return out;
}

/** People asleep behind the door of level `n`, waiting for somebody to wake them. */
export function asleepOn(n, seed = 0) {
  if (n <= 10) return ASLEEP[n] || 0;
  const rng = streamFor(seed, 'asleep', n);
  return rng.chance(0.22) ? rng.int(2, 5) : 0;
}

export const tierOf = (n) => BAL.silo.tiers.find((t) => n >= t.from && n <= t.to) || null;
