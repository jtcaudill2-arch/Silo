/**
 * layout.js — what a room gains from the rooms beside it.
 *
 * Only the two bays touching a room count, and only if the room in them is
 * restored, finished and not wrecked. It does not have to be crewed or lit.
 */

import { BAL } from '../config/balance.js';
import { NEIGHBOURS } from '../data/neighbours.js';

// type -> beside type -> { amount, why, bad }
const RULES = new Map();
for (const n of NEIGHBOURS) {
  const amount = n.bad ? BAL.city.badNeighbour : BAL.city.goodNeighbour;
  const put = (of, from) => {
    if (!RULES.has(of)) RULES.set(of, new Map());
    RULES.get(of).set(from, { amount, why: n.why, bad: !!n.bad });
  };
  put(n.b, n.a);
  if (n.both) put(n.a, n.b);
}

/** What a room of `type` gets from standing beside `other`, or null. */
export function pairRule(type, other) {
  return RULES.get(type)?.get(other) || null;
}

/** Room types that help `type`, best known first. */
export function goodPartners(type) {
  return [...(RULES.get(type) || [])].filter(([, r]) => !r.bad).map(([t]) => t);
}

/** Is this room far enough along to help, or bother, the one beside it? */
export function counts(state, room) {
  return !!room && !room.found && !room.breached && room.condition > 0 &&
    !((room.buildingUntilCycle || 0) > state.clock.cycle);
}

/** The room standing against each side of a run of bays. */
export function besides(state, floorN, slot, width) {
  const slots = state.silo.floors[floorN - 1]?.slots || [];
  const at = (i) => (slots[i] == null ? null : state.silo.rooms[slots[i]] || null);
  return { left: at(slot - 1), right: at(slot + width) };
}

/** Every neighbour that changes this room: [{ side, room, amount, why, bad }]. */
export function boosts(state, room) {
  const { left, right } = besides(state, room.floor, room.slot, room.width);
  const out = [];
  for (const [side, other] of [['left', left], ['right', right]]) {
    if (!other) continue;
    const rule = pairRule(room.type, other.type);
    if (rule && counts(state, other)) out.push({ side, room: other, ...rule });
  }
  return out;
}

/** Multiplier on what `room` makes, 1 when nothing beside it helps. */
export function layoutFactor(state, room) {
  let f = 1;
  for (const b of boosts(state, room)) f += b.amount;
  return Math.max(0, f);
}

/**
 * The walls worth marking on one floor: [{ slot, good }], where `slot` is the
 * bay to the right of the wall.
 */
export function links(state, floorN) {
  const slots = state.silo.floors[floorN - 1]?.slots || [];
  const out = [];
  for (let i = 1; i < slots.length; i++) {
    if (slots[i] == null || slots[i - 1] == null || slots[i] === slots[i - 1]) continue;
    const l = state.silo.rooms[slots[i - 1]];
    const r = state.silo.rooms[slots[i]];
    if (!counts(state, l) || !counts(state, r)) continue;
    const rules = [pairRule(l.type, r.type), pairRule(r.type, l.type)].filter(Boolean);
    if (rules.length) out.push({ slot: i, good: !rules.some((x) => x.bad) });
  }
  return out;
}

export default { layoutFactor, boosts, links, pairRule, goodPartners, besides, counts };
