/**
 * spots.js: where people stand, sit and lie on a level.
 *
 * The pictures were built with places in them: a bench with somebody at it, two
 * chairs across a table, a bunk. This turns the marks a picture came with into
 * those places, in world units. Places near enough to talk across are a group,
 * and the open floor between them is filled with more, so a busy level has
 * somewhere for everybody and nobody is ever put on top of anybody.
 *
 * A place: {x, y, s, a, flip, group}. The feet, the size, what is done there,
 * which way they face, and the places it goes with (itself among them). And
 * `bedside`, the beds it is in front of, for when somebody is in one, and
 * `all`, everything placesIn gave back with it.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { jobsAt } from '../sim/reckon.js';
import { roomMarks } from './art.js';

const { floorHeight: FLOOR_H, roomTop: TOP, stairWidth, floorWidth: WORLD_W, crowd: C } = BAL.render;
const MID = WORLD_W / 2;
/** Where feet go, down from the top of a floor, at the front of a room. */
export const FEET = FLOOR_H - 3.5;

/** Keep out from behind the stair, which stands in front of the middle of every floor. */
export function clearOfStair(x) {
  const half = stairWidth / 2 + 5;
  return Math.abs(x - MID) >= half ? x : x < MID ? MID - half : MID + half;
}

/** Where people wait their turn: the front of the line, which way it faces, and how many. */
const LINES = { cafeteria: { x: 70, flip: true, long: 3 }, market: { x: 62, flip: true, long: 3 } };
/** Whoever is waiting to be let in has a place of their own at the Gate. */
const KEEP_CLEAR = { airlock: [BAL.render.door.at] };
/** What two people do together, and so what makes a group of two places that face each other. */
const TOGETHER = new Set(['sit', 'talk', 'dance']);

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

/** Put neighbours who face each other together. */
function pairs(list) {
  const row = [...list].sort((a, b) => a.x - b.x);
  for (let i = 0; i < row.length; i++) {
    const a = row[i], b = row[i + 1];
    const two = b && a.a === b.a && TOGETHER.has(a.a) && !a.flip && b.flip && b.x - a.x < C.earshot && Math.abs(a.y - b.y) < 3 && (a.x < MID) === (b.x < MID);
    a.group = two ? [a, b] : [a];
    if (two) { b.group = a.group; i++; }
  }
}

/** The open floor in front of everything: twos and threes and ones, wherever there is elbow room. */
function openFloor(taken, y0, most) {
  const out = [], [front, back] = C.rows.map((y) => y0 + y);
  const free = (x, near) => x > 10 && x < WORLD_W - 10 && Math.abs(x - MID) >= stairWidth / 2 + 8 && taken.every((q) => Math.abs(q - x) >= near);
  const put = (list) => { const group = list; for (const p of list) { p.group = group; p.s = 1; p.extra = true; taken.push(p.x); out.push(p); } };
  // Going round the floor from the outside in, a pair here and three there, and then ones where only one fits.
  for (const near of [C.elbow, C.squeeze]) {
    for (let i = 0; i < 48 && out.length < most; i++) {
      const x = 12 + ((i * 97) % 360), three = i % 3 === 1, d = C.chat / 2;
      if (three && free(x - C.chat, near) && free(x, near) && free(x + C.chat, near)) put([{ x: x - C.chat, y: front, a: 'talk', flip: false }, { x, y: back, a: 'talk', flip: i % 2 === 0 }, { x: x + C.chat, y: front, a: 'talk', flip: true }]);
      else if (free(x - d, near) && free(x + d, near)) put([{ x: x - d, y: front, a: 'talk', flip: false }, { x: x + d, y: front, a: 'talk', flip: true }]);
    }
  }
  for (let i = 0; i < 96 && out.length < most; i++) { const x = 11 + ((i * 53) % 362); if (free(x, C.squeeze)) put([{ x, y: i % 2 ? front : back, a: 'idle', flip: x > MID }]); }
  return out;
}

const cache = new Map();
/**
 * @returns {{work: object[], visit: object[], beds: object[], line: object[]}}
 * work: for the crew, best spread first. visit: for everybody else. beds: two to
 * a bed, the pair of them together. line: where people wait their turn, first in line first.
 */
export function placesIn({ type, rank, floor }) {
  const marks = roomMarks(type, rank), key = `${type}:${rank}:${floor}:${marks.length}`, hit = cache.get(key);
  if (hit) return hit;
  const y0 = (floor - 1) * FLOOR_H, homes = type === 'residences';
  // A chair behind the stair is nobody's: moved clear of it, they would be sitting on nothing.
  const inSight = (m) => Math.abs(m.x - MID) >= stairWidth / 2 + (m.a === 'sit' || m.a === 'type' ? 2 : -99);
  const place = (m) => ({ x: clearOfStair(m.x), y: y0 + TOP + m.y, s: m.s || 1, a: m.a || 'idle', flip: !!m.f });
  const of = (kind) => marks.filter((m) => m.k === kind && inSight(m)).map(place);
  const posts = of('post'), spots = of('spot');

  const line = [], at = LINES[type];
  if (at && marks.length) {
    for (let i = 0; i < at.long; i++) line.push({ x: at.x + (at.flip ? 1 : -1) * i * C.lineGap, y: y0 + C.rows[0], s: 1, a: 'queue', flip: at.flip, turn: i });
    for (const p of line) p.group = [p];
  }
  const inLine = (p) => line.some((q) => Math.abs(q.x - p.x) < C.squeeze);
  let visit = spots.filter((p) => !inLine(p));
  const apart = (p, list) => list.every((q) => Math.abs(q.x - p.x) >= C.apart || Math.abs(q.y - p.y) >= C.steps);
  if (homes) for (const p of posts) { if (apart(p, visit)) visit.push({ ...p, chore: true }); } // at home there is always something to do
  else visit = visit.filter((p) => apart(p, posts));
  pairs(visit);
  // Whoever gets there first has the pick of what the picture was made with.
  const taken = [...visit, ...(homes ? [] : posts), ...line].map((p) => p.x).concat(KEEP_CLEAR[type] || []);
  visit = visit.concat(openFloor(taken, y0, Math.max(6, C.visitors - visit.length)));

  // Two to a bed: one on the inside, a little further back and higher.
  const beds = marks.filter((m) => m.k === 'bed').flatMap((m) => {
    const near = { ...place(m), a: 'sleep', x: m.x }, far = { ...near, x: near.x + (near.flip ? -1 : 1) * C.bed.x, y: near.y - C.bed.y, inside: true };
    near.group = far.group = [near, far];
    return type === 'clinic' ? [near] : [near, far];
  });
  for (const p of visit) { const by = beds.filter((b) => Math.abs(b.x - p.x) < C.bedside.x && Math.abs(b.y - p.y) < C.bedside.y); if (by.length) p.bedside = by; }
  const work = spread(homes ? [] : posts), jobs = getRoom(type) ? jobsAt(type, rank) : 0;
  while (work.length < jobs) { // no picture yet: along the front
    const open = visit.filter((p) => p.extra), p = open[(work.length * 7) % open.length];
    visit = visit.filter((q) => q !== p);
    for (const q of p.group) if (q !== p) q.group = p.group.filter((r) => r !== p);
    work.push({ ...p, a: 'read' });
  }
  for (const p of work) p.group = [p];
  const out = { work, visit, beds, line };
  for (const list of [work, visit, beds, line]) for (const p of list) p.all = out;
  if (cache.size > 600) cache.clear();
  cache.set(key, out);
  return out;
}
