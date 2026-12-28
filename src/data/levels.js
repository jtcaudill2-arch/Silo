/**
 * levels.js: what stands behind each door.
 *
 * Levels 1 to 10 are written by hand, so that each door brings one new idea.
 * Below that every ten levels are dealt the same ten main rooms, in a different
 * order in every silo, and the last of them is four bays wide. Beds and stores
 * need nobody to run them, so they are lit as soon as the door is open.
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';

/** [room, bays, lit from the start] */
const BY_HAND = {
  1: [['residences', 4, 1], ['airlock', 2, 1]],
  2: [['water_reclaimer', 2, 1], ['storage_depot', 1, 1], ['hydroponics', 1, 1], ['hydroponics', 2, 0]],
  3: [['generator_hall', 2, 1], ['storage_depot', 2, 1], ['recycling', 2, 1]],
  4: [['generator_hall', 2], ['residences', 1], ['storage_depot', 1], ['recycling', 2]],
  5: [['water_reclaimer', 2], ['residences', 1], ['storage_depot', 1], ['barracks', 2]],
  6: [['hydroponics', 2], ['residences', 1], ['storage_depot', 1], ['radio_room', 1], ['clinic', 1]],
  7: [['recycling', 2], ['residences', 1], ['storage_depot', 1], ['laboratory', 2]],
  8: [['generator_hall', 2], ['residences', 1], ['armory', 1], ['cafeteria', 2]],
  9: [['water_reclaimer', 2], ['residences', 1], ['sheriffs_office', 1], ['barracks', 2]],
  10: [['recycling', 3], ['residences', 2], ['storage_depot', 1]],
};
const ASLEEP = { 4: 4, 7: 3, 10: 2 };
/** The main rooms of every ten levels below level 10: dealt and not rolled, so nobody is unlucky. */
const TEN = ['hydroponics', 'water_reclaimer', 'generator_hall', 'recycling', 'recycling', 'barracks', 'barracks', 'cafeteria', 'cafeteria', 'laboratory'];
/** The one-bay room beside the main one on even levels, and how often it is each. */
const SMALL = { generator_hall: 13, recycling: 12, hydroponics: 11, water_reclaimer: 11, barracks: 6, laboratory: 4, clinic: 3, cafeteria: 3, armory: 1, sheriffs_office: 1, radio_room: 1 };
const BIG = new Set(['recycling', 'generator_hall', 'hydroponics', 'water_reclaimer']); // the only ones there is a picture of four bays wide
const READY = new Set(['residences', 'storage_depot']);

/** The rooms on level `n`: [{type, slot, width, lit}] from left to right. */
export function levelPlan(n, seed = 0) {
  const out = [];
  let slot = 0;
  const put = (type, width, lit) => { out.push({ type, slot, width, lit: !!lit || (n > BAL.silo.startFloors && READY.has(type)) }); slot += width; };
  if (BY_HAND[n]) { for (const [type, width, lit] of BY_HAND[n]) put(type, width, lit); return out; }
  const rng = streamFor(seed, 'level', n), main = streamFor(seed, 'ten', Math.floor((n - 1) / 10)).shuffle([...TEN])[(n - 1) % 10];
  const rooms = n % 10 === 0 ? [[BIG.has(main) ? main : 'recycling', 4], ['residences', 2]]
    : n % 2 ? [[main, 3], ['residences', 1], ['storage_depot', 2]]
      : [[main, 2], [rng.weighted(Object.keys(SMALL).filter((k) => k !== main), (k) => SMALL[k]), 1], ['residences', 1], ['storage_depot', 2]];
  for (const [type, width] of rng.shuffle(rooms)) put(type, width);
  return out;
}

/** People asleep behind the door of level `n`, waiting for somebody to wake them. */
export function asleepOn(n, seed = 0) {
  if (n <= 10) return ASLEEP[n] || 0;
  const rng = streamFor(seed, 'asleep', n);
  return rng.chance(BAL.silo.asleep.chance) ? rng.int(...BAL.silo.asleep.count) : 0;
}

export const tierOf = (n) => BAL.silo.tiers.find((t) => n >= t.from && n <= t.to) || null;
