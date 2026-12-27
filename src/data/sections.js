/**
 * sections.js — what each of the hundred and forty-four levels was built for,
 * and what is standing on it when the seal comes off.
 *
 * Silo 12 is inherited: every level was fitted out and lived in, and behind
 * each seal the rooms are still there, dark. Everything here is a pure function
 * of the floor number. Nothing is stored, so a save carries no copy of the plan
 * and two players who reach floor 96 find the same foundry.
 *
 * Floors 1 to 10 are written down by hand because they are the first hour of
 * the game. Below that a level is drawn from its section's fittings.
 */

import { BAL } from '../config/balance.js';
import { CATEGORIES, getRoom } from './rooms.js';
import { namedLevel } from './levels.js';

/** Signage on a bulkhead, not the build menu's category names. */
export const SECTION_NAMES = {
  life: 'Support Level',
  civic: 'Residential Level',
  production: 'Machine Level',
  security: 'Guard Level',
  science: 'Technical Level',
  surface: 'Gate Level',
  storage: 'Store Level',
};

/** One line on what the builders put in the walls, shown when a level opens. */
export const SECTION_BLURBS = {
  life: 'Trunk ducting, a water riser and drains on every bay.',
  civic: 'Warm walls, lighting circuits and a landing wide enough to queue on.',
  production: 'Deep footings, a crane rail across the ceiling and a heavy feed.',
  security: 'Blast frames on the bays and a gate at the stair head.',
  science: 'Clean floors, shielded conduit and a bench run down one wall.',
  surface: 'A ramp to the outer door, and drains to wash down whoever comes back.',
  storage: 'Bare span, a hoist point, and nothing that needs power.',
};

/**
 * The plan, tier by tier: the cycle of sections each tier repeats from its
 * first floor. The Uppers' first ten have to match OPENING and NEAR below, or
 * a level is signed as something it is not.
 */
const TIER_CYCLES = {
  upper: ['civic', 'life', 'life', 'life', 'science', 'surface', 'production', 'security', 'civic', 'life'],
  mids: ['life', 'life', 'production', 'civic', 'life', 'science', 'storage', 'security'],
  lowers: ['production', 'production', 'life', 'storage', 'security', 'production', 'science', 'civic'],
  deeps: ['production', 'production', 'security', 'production', 'storage', 'science', 'life', 'production'],
  foundations: ['production', 'science', 'production', 'security', 'storage', 'production'],
  shaft: ['production', 'production', 'storage', 'security', 'production', 'science'],
};

const tierIndexOf = (n) => BAL.silo.tiers.findIndex((t) => n >= t.from && n <= t.to);

/** What floor `n` was built for, or null for a floor outside the silo. */
export function sectionFor(n) {
  const tier = BAL.silo.tiers[tierIndexOf(n)];
  const cycle = tier && TIER_CYCLES[tier.key];
  if (!cycle || !cycle.length) return null;
  const key = cycle[(n - tier.from) % cycle.length];
  return {
    key,
    name: SECTION_NAMES[key] || CATEGORIES[key] || key,
    blurb: SECTION_BLURBS[key] || '',
    tier: tier.name,
  };
}

/** Is this the kind of room floor `n` was fitted for? */
export function suitsSection(n, def) {
  if (!def?.category) return false;
  return sectionFor(n)?.key === def.category;
}

/** How wide a room may be on this floor: one bay more where the level suits it. */
export function maxWidthOn(n, def) {
  return BAL.silo.merge.maxWidth + (suitsSection(n, def) ? BAL.silo.section.extraWidth : 0);
}

// ------------------------------------------------------- what is standing ---

/**
 * The rooms a level of each kind was fitted with. Rooms with a `tierGate` are
 * listed too: `allowed` keeps them off levels above their tier, which is what
 * makes a Reactor something you only find by going down.
 */
const FITTINGS = {
  life: ['generator_hall', 'hydroponics', 'water_reclaimer', 'air_filtration', 'generator_hall',
    'protein_vats', 'hydroponics', 'reactor'],
  civic: ['residences', 'cafeteria', 'residences', 'schoolhouse', 'radio_room'],
  production: ['workshop', 'recycling', 'foundry', 'maintenance_bay', 'munitions',
    'heat_exchange', 'deep_mine'],
  security: ['armory', 'barracks', 'training_yard', 'sheriffs_office', 'holding_cells'],
  science: ['laboratory', 'chem_lab', 'archive'],
  surface: ['airlock', 'suit_bay', 'armory'],
  storage: ['storage_depot', 'recycling', 'maintenance_bay'],
};

/**
 * The small rooms a level had beside its real work. Every one is one bay wide,
 * and only two of the ten are bunks or cupboards.
 */
const SIDE_ROOMS = ['residences', 'maintenance_bay', 'air_filtration', 'storage_depot', 'clinic',
  'water_reclaimer', 'generator_hall', 'chem_lab', 'recycling', 'sheriffs_office'];

/** How a level's own four bays divide. The last bays are side rooms or bare. */
const SPLITS = [[2, 2], [3, 1], [2, 1, 1], [4]];

/**
 * The three levels the silo is living on when you take the desk. Twelve posts
 * for about sixteen adults: the slack is what lets the player do anything on
 * the first morning. The press on floor 3 is the opening's only income.
 */
const OPENING = {
  1: [
    { type: 'residences', slot: 0, width: 3 },
    { type: 'storage_depot', slot: 3, width: 3 },
  ],
  2: [
    { type: 'hydroponics', slot: 0, width: 2 },
    { type: 'water_reclaimer', slot: 2, width: 1 },
    { type: 'storage_depot', slot: 3, width: 2 },
    { type: 'residences', slot: 5, width: 1 },
  ],
  3: [
    { type: 'generator_hall', slot: 0, width: 2 },
    { type: 'air_filtration', slot: 2, width: 1 },
    { type: 'recycling', slot: 3, width: 1, improvised: true },
    { type: 'storage_depot', slot: 4, width: 1 },
    { type: 'residences', slot: 5, width: 1 },
  ],
};

/**
 * The first seven seals, in the order a silo needs what is behind them: power,
 * water and air to grow on; a bench and a gun rack; the way out; parts and
 * salvage; the law; the radio; more of everything. Bays not listed are bare
 * rock, so there is somewhere to build. Rank 1 unless it says otherwise, so an
 * early room never wants more crew than a small silo has.
 */
const NEAR = {
  4: [{ type: 'generator_hall', width: 2 }, { type: 'water_reclaimer', width: 2 }, { type: 'air_filtration', width: 1 }],
  5: [{ type: 'laboratory', width: 2 }, { type: 'armory', width: 2 }, { type: 'chem_lab', width: 1 }, { type: 'storage_depot', width: 1 }],
  6: [{ type: 'airlock', width: 2 }, { type: 'suit_bay', width: 2 }, { type: 'training_yard', width: 1 }],
  7: [{ type: 'workshop', width: 2 }, { type: 'recycling', width: 2 }, { type: 'maintenance_bay', width: 1 }, { type: 'residences', width: 1 }],
  8: [{ type: 'sheriffs_office', width: 1 }, { type: 'barracks', width: 2 }, { type: 'clinic', width: 2 }],
  9: [{ type: 'radio_room', width: 1 }, { type: 'cafeteria', width: 2 }, { type: 'schoolhouse', width: 2 }, { type: 'residences', width: 1 }],
  10: [{ type: 'hydroponics', width: 3 }, { type: 'generator_hall', width: 2 }],
};

/**
 * Who is asleep behind the first seals. The three on floor 4 are the crew for
 * its hall, and further down there is somebody every two or three levels: the
 * silo runs out of hands before it runs out of rooms, and they are the way on.
 */
const NEAR_SLEEPERS = { 4: 3, 6: 2, 8: 4, 10: 3, 12: 4, 14: 3, 17: 4 };

/** How many people are asleep on floor `n` when its seal is cut. */
export function sleepersOn(n) {
  if (OPENING[n] || n > BAL.silo.totalFloors) return 0;
  if (NEAR[n] || NEAR_SLEEPERS[n]) return NEAR_SLEEPERS[n] || 0;
  const S = BAL.sleepers;
  if (hash(n, 97) % 100 >= S.percent) return 0;
  return S.count[0] + (hash(n, 98) % (S.count[1] - S.count[0] + 1));
}

/** Is this one of the levels the silo starts alive on? */
export function isOpeningLevel(n) {
  return Object.prototype.hasOwnProperty.call(OPENING, n);
}

/** Hashed, not multiplied: `n * 7 % 7` once gave every Machine Level the same room. */
function hash(n, salt) {
  let h = 2166136261;
  h ^= n;
  h = Math.imul(h, 16777619);
  h ^= salt + 0x9e37;
  h = Math.imul(h, 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}

/** One entry of `list` the level does not have yet, or null when it has them all. */
function pick(list, n, salt, used) {
  const left = list.filter((id) => !used.has(id));
  return left.length ? left[hash(n, salt) % left.length] : null;
}

/** Worse with depth, always under `repair.commissionBelow`. */
function conditionAt(n, salt) {
  const D = BAL.silo.derelict;
  const depth = Math.min(1, (n - 1) / Math.max(1, BAL.silo.totalFloors - 1));
  const band = D.conditionTop - (D.conditionTop - D.conditionDeep) * depth;
  return Math.max(D.conditionFloor, Math.round(band - ((n * 5 + salt * 11) % D.conditionSpread)));
}

/** Every room standing on floor `n`, left to right. Gaps are bare bays. */
export function manifestFor(n) {
  if (OPENING[n]) {
    return OPENING[n].map((r) => ({
      ...r,
      level: 1,
      condition: BAL.silo.derelict.openingCondition,
      working: true,
    }));
  }

  const section = sectionFor(n);
  if (!section) return [];

  const W = BAL.silo.slotsPerFloor;
  const out = [];
  const used = new Set();
  let slot = 0;
  let salt = 0;
  const place = (type, want, level, condition) => {
    const def = getRoom(type);
    if (!def) return false;
    // A one-bay office does not become a hall; a machine takes the level's full span.
    const most = condition != null ? W : def.canMerge ? Math.min(maxWidthOn(n, def), def.width * 2) : def.width;
    const width = Math.max(1, Math.min(want, W - slot, most));
    out.push({ type, slot, width, level, condition: condition ?? conditionAt(n, salt) });
    used.add(type);
    slot += width;
    salt++;
    return true;
  };

  if (NEAR[n]) {
    for (const r of NEAR[n]) place(r.type, r.width, r.level ?? 1);
    return out;
  }

  const D = BAL.silo.derelict;
  const allowed = (id) => {
    const gate = getRoom(id)?.tierGate;
    return !gate || BAL.silo.tiers.findIndex((t) => t.key === gate) <= tierIndexOf(n);
  };
  const rank = () => 1 + ((n + salt) % D.maxFoundLevel);

  // A level somebody named has the room it is named for, at the stair head.
  const named = namedLevel(n);
  if (named) place(named.room, named.width, named.level, named.condition);

  const fitted = (FITTINGS[section.key] || []).filter(allowed);
  const own = W - D.sideBays;
  for (const want of SPLITS[hash(n, 71) % SPLITS.length]) {
    if (slot >= own || !place(pick(fitted, n, salt, used), Math.min(want, own - slot), rank())) break;
  }

  const bare = hash(n, 53) % 100 < D.bareBayPercent ? 1 : 0;
  const side = SIDE_ROOMS.filter(allowed);
  while (slot < W - bare && place(pick(side, n, salt, used), 1, 1));
  return out;
}

export default { sectionFor, suitsSection, maxWidthOn, manifestFor, sleepersOn, isOpeningLevel, SECTION_NAMES };
