/**
 * spots.js: where people stand, sit and lie on a storey.
 *
 * The pictures were built with places in them: a bench with somebody at it, two
 * chairs across a table, a bunk. This turns the marks a picture came with into
 * those places, in world units. Places near enough to talk across are a group,
 * and the open floor between them is filled with more, so a busy place has
 * somewhere for everybody and nobody is ever put on top of anybody.
 *
 * A place: {x, y, s, a, flip, group}. The feet, the size, what is done there,
 * which way they face, and the places it goes with (itself among them). In a
 * Pool also `wet`, for whoever is dressed for it, and `deep`, for nobody small. And
 * `bedside`, the beds it is in front of, for when somebody is in one, and
 * `all`, everything placesIn gave back with it.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { jobsAt } from '../sim/reckon.js';
import { spotsOf } from '../sim/gate.js';
import { topOf, mainOf, isUp, across } from './decks.js';
import { roomMarks, finish as getFinish } from './art.js';
import { kept } from './lit.js';

const { floorHeight: FLOOR_H, roomTop: TOP, stairWidth, floorWidth: WORLD_W, crowd: C } = BAL.render;
const MID = WORLD_W / 2;
/** Where feet go, down from the top of a storey, at the front of a room. */
export const FEET = FLOOR_H - 3.5;

/** Keep out from behind the stair, which stands in front of the middle of every storey. */
export function clearOfStair(x) {
  const half = stairWidth / 2 + 5;
  return Math.abs(x - MID) >= half ? x : x < MID ? MID - half : MID + half;
}

/** Where people wait their turn: the front of the line, which way it faces, and how many. */
const LINES = { cafeteria: { x: 70, flip: true, long: 3 }, market: { x: 62, flip: true, long: 3 } };
/** Whoever is waiting to be let in has a place of their own at the Gate. */
const KEEP_CLEAR = { airlock: [BAL.render.door.at] };

// ---- the Gate: what stands on the rings, and whoever is on guard beside it ----
/** The middles of the rings painted on the floor there, in world units from the left wall. The door is between the first and the second. */
export const RINGS = [67, 119, 145];
/** How far to either side of its ring something reaches; and how high the platform of a Watch post is. */
const REACH = { turret: 15, trap: 20, bags: 20, watch: 13 }, BARE = 9, PLATFORM = 11.2;
/** What stands there, as one word for each open ring, so that places are made again when it changes. */
const standing = kept((state) => spotsOf(state).filter((x) => x.open).map((x) => (x.what ? `${x.what}${x.building || x.broken ? '!' : ''}` : '-')).join());
/** The places on one storey of a room, the lower one if it is not said which. */
export const placesOn = (state, room, storey = mainOf(room.floor)) => placesIn({ type: room.type, rank: room.rank, storey, stands: room.type === 'airlock' ? standing(state) : '' });
/** From where to where people do not stand, at the Gate. */
const blocks = (list) => list.map((w, n) => { const half = REACH[w.replace('!', '')] || BARE; return w && [RINGS[n] - half, RINGS[n] + half]; }).filter(Boolean);
/** Up on the platform of a Watch post, behind the Sandbags, and then along the wall wherever there is room. They face the door. */
function guardPosts(stands, y0) {
  const out = [], all = stands.split(','), wall = blocks(all.map((w) => (/^(turret|watch)/.test(w) ? w : ''))), put = (x, y, s = 0.96) => out.push({ x, y, s, a: 'guard', flip: x > 84 });
  all.forEach((w, n) => { if (w === 'watch') put(RINGS[n] + (n ? 1 : -1), y0 + TOP + 43.4 - PLATFORM, 0.92); });
  all.forEach((w, n) => { if (w === 'bags') for (const d of [-9, 9]) put(RINGS[n] + d, y0 + TOP + 41.4); });
  for (const x of [40, 172, 108, 24, 158, 132, 218, 230]) if (!wall.some(([a, b]) => x > a - 5 && x < b + 5) && out.every((p) => Math.abs(p.x - x) >= C.elbow)) put(x, y0 + C.rows[1]);
  for (const p of out) p.group = [p];
  return out;
}

// ---- the Pool ----
/** Its water on one storey: from where to where, and how far down the picture the top of it is. */
const WATER = { from: 223.5, to: 363.5, top: 31 }, ABOVE = { ...WATER, from: across(WATER.from), to: across(WATER.to) };
export const waterOn = (storey) => (isUp(storey) ? ABOVE : WATER);
/** The slide: up the ladder at `foot`, along the top, and down through these points into the water. By the finish of the picture. */
const SLIDES = [null, [[353, 13.6], [346, 14.4], [331, 20], [316, 25.6], [308, 27.6]], [[352, 13.6], [343, 15], [326, 19.6], [306, 24.6], [292, 27.6], [284, 28.6]]];
const poolPlaces = (finish, y0, at) => {
  const wet = (x, dy, a, { from, to, ...more } = {}) => ({ ...(to && { from: at(from), to: at(to) }), x: at(x), y: y0 + TOP + dy, s: 1, a, flip: false, wet: true, deep: true, ...more });
  return [
    wet(262, 40.6, 'swim', { from: 230, to: 290 }), wet(324, 40.6, 'swim', { from: 298, to: 358 }), ...(finish > 1 ? [wet(270, 43.2, 'swim', { from: 230, to: 340 })] : []),
    wet(356, 42.4, 'slide', { down: SLIDES[Math.min(finish, 2)].map(([x, y]) => [at(x), y0 + TOP + y]) }),
    { ...wet(153, 41.2, 'splash'), deep: false, small: true }, { ...wet(161.5, 40.8, 'splash'), deep: false, small: true, flip: true }, // the small pool, for whoever is small
  ];
};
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
 * @returns {{work: object[], visit: object[], beds: object[], line: object[], guard: object[]}}
 * work: for the crew, best spread first. visit: for everybody else. beds: two to
 * a bed, the pair of them together. line: where people wait their turn, first in line first.
 * guard: at the Gate, for whoever has the watch there, the best place first.
 * `stands` is what is on the rings of the Gate: placesOn knows. Upstairs all of it is on the other side of the stair.
 */
export function placesIn({ type, rank, storey, stands = '' }) {
  const up = isUp(storey), marks = roomMarks(type, rank, up), finish = getFinish(rank, type), key = `${type}:${finish}:${storey}:${marks.length}:${stands}`, hit = cache.get(key);
  if (hit) return hit;
  const y0 = topOf(storey), homes = type === 'residences', over = up ? across : (x) => x;
  // A chair behind the stair is nobody's: moved clear of it, they would be sitting on nothing.
  const inSight = (m) => Math.abs(m.x - MID) >= stairWidth / 2 + (m.a === 'sit' || m.a === 'type' ? 2 : -99);
  const place = (m) => ({ x: clearOfStair(m.x), y: y0 + TOP + m.y, s: m.s || 1, a: m.a || 'idle', flip: !!m.f });
  const of = (kind) => marks.filter((m) => m.k === kind && inSight(m)).map(place);
  const posts = of('post'), spots = of('spot');

  const line = [], at = LINES[type];
  if (at && marks.length) {
    for (let i = 0; i < at.long; i++) line.push({ x: over(at.x) + (at.flip ? 1 : -1) * i * C.lineGap, y: y0 + C.rows[0], s: 1, a: 'queue', flip: at.flip, turn: i });
    for (const p of line) p.group = [p];
  }
  const inLine = (p) => line.some((q) => Math.abs(q.x - p.x) < C.squeeze);
  let visit = spots.filter((p) => !inLine(p));
  const apart = (p, list) => list.every((q) => Math.abs(q.x - p.x) >= C.apart || Math.abs(q.y - p.y) >= C.steps);
  if (homes) for (const p of posts) { if (apart(p, visit)) visit.push({ ...p, chore: true }); } // at home there is always something to do
  else visit = visit.filter((p) => apart(p, posts));
  const shut = type === 'airlock' ? blocks(stands.split(',')) : type === 'pool' ? [[waterOn(storey).from - 5, waterOn(storey).to + 4], [over(143), over(170)]] : [], clear = (p) => !shut.some(([a, b]) => p.x > a - 4 && p.x < b + 4);
  const guard = type === 'airlock' ? guardPosts(stands, y0) : [];
  if (type === 'airlock') visit = visit.filter((p) => clear(p) && guard.every((q) => Math.abs(q.x - p.x) >= C.squeeze)); // whoever is on guard has their place to themselves
  if (type === 'pool' && marks.length) { for (const p of visit) if (!clear(p)) { p.wet = true; p.deep = p.x > waterOn(storey).from && p.x < waterOn(storey).to; } const own = poolPlaces(finish, y0, over), small = own.filter((p) => p.small); visit = [...visit.filter((p) => apart(p, small)), ...own]; } // whoever sits on the edge of the small pool leaves room for them
  // Two to a bed: one on the inside, a little further back and higher.
  const beds = marks.filter((m) => m.k === 'bed').flatMap((m) => {
    const near = { ...place(m), a: 'sleep', x: m.x }, far = { ...near, x: near.x + (near.flip ? -1 : 1) * C.bed.x, y: near.y - C.bed.y, inside: true };
    near.group = far.group = [near, far];
    return type === 'clinic' ? [near] : [near, far];
  });
  visit = visit.filter((p) => p.chore || !beds.some((b) => Math.abs(b.x - p.x) < C.apart && Math.abs(b.y - p.y) < C.apart)); // nobody stands talking in somebody’s bed
  pairs(visit);
  // Whoever gets there first has the pick of what the picture was made with.
  const taken = [...visit, ...(homes ? [] : posts), ...line, ...guard].map((p) => p.x).concat(KEEP_CLEAR[type] || [], beds.filter((b) => y0 + FEET - b.y < C.apart).map((b) => b.x));
  for (const [a, b] of shut) for (let x = a; x < b + 6; x += 6) taken.push(Math.min(x, b));
  visit = visit.concat(openFloor(taken, y0, Math.max(6, C.visitors - visit.length)));

  for (const p of visit) { const by = beds.filter((b) => Math.abs(b.x - p.x) < C.bedside.x && Math.abs(b.y - p.y) < C.bedside.y); if (by.length) p.bedside = by; }
  const work = spread(homes ? [] : posts), jobs = getRoom(type) ? Math.ceil(jobsAt(type, rank) / (storey > 1 && rank > BAL.silo.unfinished ? 2 : 1)) : 0; // half of them upstairs, once there is an upstairs
  for (let open; work.length < jobs && (open = visit.filter((p) => p.extra)).length;) { // no picture yet: along the front
    const p = open[(work.length * 7) % open.length];
    visit = visit.filter((q) => q !== p);
    for (const q of p.group) if (q !== p) q.group = p.group.filter((r) => r !== p);
    work.push({ ...p, a: 'read' });
  }
  for (const p of work) p.group = [p];
  const out = { work, visit, beds, line, guard };
  for (const list of [work, visit, beds, line, guard]) for (const p of list) p.all = out;
  if (cache.size > 600) cache.clear();
  cache.set(key, out);
  return out;
}
