/**
 * spots.js - where people stand, sit and lie in a room.
 *
 * The rooms were built with places in them: a bench with somebody at it, a
 * chair, a bunk. This turns the marks a picture came with into those places, in
 * world units, and makes up plain ones for a room whose picture has none.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { roomMarks } from './art.js';

const { slotWidth: SLOT_W, floorHeight: FLOOR_H, roomTop: TOP, stairWidth, floorWidth: WORLD_W } = BAL.render;
/** Where feet go, down from the top of a floor, at the front of a room. */
export const FEET = FLOOR_H - 3.5;
/** Rooms whose seats are for whoever is off shift, not for the crew. */
const SEATS_ARE_FREE = new Set(['cafeteria', 'holding_cells', 'schoolhouse']);
const LEAST = 16; // everybody a room might have to hold gets a place of their own, and somewhere to walk to

const cache = new Map();

/** Keep out from behind the stair, which stands in front of the middle of every floor. */
export function clearOfStair(x) {
  const mid = WORLD_W / 2, half = stairWidth / 2 + 5;
  return Math.abs(x - mid) >= half ? x : x < mid ? mid - half : mid + half;
}

/** An order that spreads people out: the middle one first, then always the furthest from the rest. */
function spread(list) {
  const left = [...list], out = left.splice(Math.floor((left.length - 1) / 2), 1);
  while (left.length) {
    let best = 0, bestD = -1;
    left.forEach((p, i) => { const d = Math.min(...out.map((q) => Math.abs(q.x - p.x))); if (d > bestD) { bestD = d; best = i; } });
    out.push(...left.splice(best, 1));
  }
  return out;
}

/**
 * @returns {{work: object[], rest: object[], beds: object[], posts: number}}
 * each place {x, y, s, a, flip}: world position of the feet, size, what is done there
 */
export function placesIn(room) {
  const level = room.level || 1;
  const key = `${room.type}:${room.width}:${level}:${room.slot}:${room.floor}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const marks = roomMarks(room.type, room.width, level);
  const x0 = room.slot * SLOT_W, y0 = (room.floor - 1) * FLOOR_H, w = room.width * SLOT_W;
  const place = (m) => ({ x: clearOfStair(x0 + m.x), y: y0 + TOP + m.y, s: m.s, a: m.a || 'idle', flip: !!m.f });
  // A chair behind the stair is nobody's: moved clear of it, they would be sitting on nothing.
  const hidden = (m) => (m.a === 'sit' || m.a === 'type') && Math.abs(clearOfStair(x0 + m.x) - (x0 + m.x)) > 3;
  const posts = marks.filter((m) => m.k === 'post' && !hidden(m)).map(place);
  const beds = marks.filter((m) => m.k === 'bed').map((m) => ({ ...place(m), a: 'sleep', x: x0 + m.x }));
  if (!marks.length && room.type === 'residences') for (let i = 0; i < room.width * 4; i++) beds.push({ x: x0 + 14 + (i % 2) * 34 + Math.floor(i / 4) * SLOT_W, y: y0 + (i % 4 < 2 ? 22 : 40), s: 0.8, a: 'sleep', flip: false });
  const crewed = !!getRoom(room.type)?.staff;
  const seated = (p) => p.a === 'sit' && SEATS_ARE_FREE.has(room.type);
  const work = spread(posts.filter((p) => !seated(p)));
  const rest = spread(posts.filter((p) => (crewed || SEATS_ARE_FREE.has(room.type) ? seated(p) : true)));
  // Standing room along the front, in the widest gaps first.
  const aisle = (list, a) => {
    const lane = [];
    const n = Math.max(LEAST, room.width * 6);
    for (let i = 0; i < n; i++) lane.push({ x: clearOfStair(x0 + 7 + ((w - 14) * (i + 0.5)) / n), y: y0 + FEET - (i % 3) * 0.7, s: 1, a, flip: i % 2 === 1 });
    while (list.length < LEAST && lane.length) {
      let best = 0, bestD = -1;
      lane.forEach((p, i) => { const d = Math.min(99, ...list.map((q) => Math.abs(q.x - p.x))); if (d > bestD) { bestD = d; best = i; } });
      list.push(...lane.splice(best, 1));
    }
    return list;
  };
  const out = { work: aisle(work, 'read'), rest: aisle(rest, 'idle'), beds, posts: posts.length };
  // Only worth keeping once there are marks to have read.
  if (marks.length || typeof document === 'undefined') cache.set(key, out);
  if (cache.size > 600) cache.clear();
  return out;
}
