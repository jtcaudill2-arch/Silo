/**
 * decks.js: from the floor a place is on to the storeys it is drawn on, and back.
 *
 * The rules know floors, 1 to 40, and nothing else. On the glass a floor is two
 * storeys high, and only the Gate is one. Storeys are counted from the top too,
 * and all of them are the same height, so whatever is about feet, stairs and
 * ceilings is reckoned in storeys, and whatever is about places in floors.
 *
 * Upstairs is the picture of downstairs with its two halves changed over, so
 * that one wall runs through both and nothing stands over its own twin.
 */
import { BAL } from '../config/balance.js';

const H = BAL.render.floorHeight, WIDE = BAL.render.floorWidth, HALF = WIDE / 2;
/** Up to this level the upper storey is a hall that nobody has finished. */
const BARE = BAL.silo.unfinished;

export const STOREYS = BAL.silo.totalFloors * 2 - 1;
/** The storeys of a floor, from the top. */
export const storeysOf = (floor) => (floor > 1 ? [floor * 2 - 2, floor * 2 - 1] : [1]);
/** The floor a storey belongs to. Somebody on the stair may be between two. */
export const floorOf = (storey) => Math.floor(storey / 2) + 1;
export const isUp = (storey) => storey % 2 === 0;
/** The lower one: where the door of the stair is, and the sign, and everybody while the upper one is not finished. */
export const mainOf = (floor) => floor * 2 - 1;
/** Is there anything for anybody to do on this storey of a place? */
export const isReady = (room, storey) => !isUp(storey) || room.rank > BARE;
/** The storeys of a place that people use, the lower one first. */
export const inUseOf = (room) => (room.floor > 1 && room.rank > BARE ? [room.floor * 2 - 1, room.floor * 2 - 2] : [mainOf(room.floor)]);

/** The two storeys of a floor are this much nearer to each other than they would be, in world units, and so further from the next floor. */
const NEARER = 1;
/** Where the turn of the stair begins that goes with a storey, in world units down from the top of the silo. */
export const turnOf = (storey) => (storey - 1) * H;
/** Where a storey itself begins. Its picture, and feet on it, are reckoned from here. */
export const topOf = (storey) => turnOf(storey) + (storey === 1 ? 0 : isUp(storey) ? NEARER : -NEARER);
/** Where a floor begins, the whole of it, with half of the slab it hangs from; and how high it is. */
export const yOf = (floor) => turnOf(storeysOf(floor)[0]);
export const heightOf = (floor) => (floor > 1 ? H * 2 : H);
/** And where the last of `floor` ends. */
export const endOf = (floor) => turnOf(mainOf(floor) + 1);
/** The middle of a floor. `n` can be a fraction, for what glides from one to the next. */
export const middleOf = (n) => (n < 2 ? H / 2 + (n - 1) * H * 1.5 : (n - 1) * H * 2);
export const storeyAt = (y) => Math.floor(y / H) + 1;
export const floorAt = (y) => floorOf(storeyAt(y));

/** What can be seen from `top` to `bottom`, and one storey more either way for whatever sticks out: floors `from` and `to`, storeys `first` and `last`. */
export function inSight(top, bottom) {
  const first = Math.max(1, storeyAt(top) - 1), last = Math.min(STOREYS, Math.ceil(bottom / H) + 1);
  return { from: floorOf(first), to: floorOf(last), first, last };
}

/** Where something is upstairs that is at `x` downstairs, and the other way round. */
export const across = (x) => (x < HALF ? x + HALF : x - HALF);
const turned = new WeakMap();
/** The marks of a picture as they are upstairs. */
export function upstairs(marks) {
  let out = turned.get(marks);
  if (!out) turned.set(marks, (out = marks.map((m) => ({ ...m, x: across(m.x) }))));
  return out;
}
