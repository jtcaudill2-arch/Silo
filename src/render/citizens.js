/**
 * citizens.js: who is where in the cross-section, and what they are doing.
 *
 * Positions are worked out, never stored: where somebody is follows from who
 * they are and the clock, so it costs nothing to save and a paused silo draws
 * the same picture as a resumed one. The rooms say where there is to stand (see
 * spots.js); this says who gets which place.
 */

import { BAL } from '../config/balance.js';
import { canWork, isChild, everybody } from '../sim/people.js';
import { squads, guns } from '../sim/fights.js';
import { atDoor } from '../sim/lives.js';
import { isLit, lampsOn } from './lit.js';
import { isLoaded } from './art.js';
import { SLOT_W, FLOOR_H, WORLD_W } from './canvas.js';
import { drawPole } from './floors.js';
import { stepsAt, withComings, walkIn, stepMoments } from './comings.js';
import { OUR_GUNS } from './battleScene.js';
import { lookOf } from './look.js';
import { paintPerson } from './people.js';
import { citizenRole, condition } from './roles.js';
import { placesIn, clearOfStair, FEET } from './spots.js';
import * as creatures from './creatures.js';
import { drawIcon } from '../ui/icons.js';
import { puff, shine } from './life.js';

const R = BAL.render;
const NIGHT = 3; // the part of the day people sleep through
const G = R.growing;
/** Where somebody with no work to do spends the day. Children keep to the first two. */
const LIVING = ['cafeteria', 'residences', 'storage_depot'], CHILDREN = ['cafeteria', 'residences'];

/** 0..1 from an id and a salt, so everything about somebody is their own and none of it is stored. */
const hash01 = (id, salt) => (((id * 2654435761) ^ salt) >>> 0) % 1000 / 1000;
const lerp = (a, b, k) => a + (b - a) * k;

/** The `cap` of them there is room to show: anybody everybody has heard of, then whoever has the most stars, with children after the best of them. In the order they came in, so nobody shuffles. */
const rate = (p) => (p.legend ? 100 : isChild(p) ? 2.5 : p.stars || 0);
function best(people, cap) {
  if (people.length <= cap) return people;
  const kept = new Set([...people].sort((a, b) => rate(b) - rate(a) || a.id - b.id).slice(0, cap));
  return people.filter((p) => kept.has(p));
}

/**
 * Which room everybody is in, once for each change to the silo:
 *   {room, kind, people}: kind is 'post', 'squad', 'ward' (hurt), 'family' (two
 *   at home for the day), 'cot' (a baby) or 'idle'
 * and where each of them might be going on the stair. Somebody outside is
 * nowhere, and so is somebody free when there is not one lamp on to stand under.
 */
let settled = { state: null, rev: null, art: false, value: null };
function placement(state) {
  const art = isLoaded(); // the pictures say where the beds are
  if (settled.state !== state || settled.rev !== state.rev || settled.art !== art) settled = { state, rev: state.rev, art, value: settle(state) };
  return settled.value;
}
function settle(state) {
  const night = state.clock.shift === NIGHT;
  const on = Object.values(state.silo.rooms).filter((r) => lampsOn(state, r)), ofKind = (kinds) => on.filter((r) => kinds.includes(r.type));
  const homes = ofKind(['residences']), beds = [...ofKind(['clinic']), ...homes].flatMap((r) => placesIn(r).beds.map(() => r));
  // A room twice as wide gets twice the people.
  const byBay = (rooms) => rooms.flatMap((r) => Array(r.width).fill(r));
  const some = (...lists) => byBay(lists.find((l) => l.length) || []);
  const forAdults = some(night ? homes : ofKind(LIVING), ofKind(LIVING), on), forChildren = some(night ? homes : ofKind(CHILDREN), ofKind(CHILDREN), on);
  const groups = new Map(), trips = new Map(), where = new Map();
  const put = (p, room, kind, own = '') => {
    const key = `${kind}:${room.id}:${own}`;
    where.set(p.id, room);
    if (!groups.has(key)) groups.set(key, { room, kind, own, people: [] });
    groups.get(key).people.push(p);
  };
  // To eat by day and to bed at night: the nearest few floors, and the same one every time.
  const floorsOf = (rooms) => [...new Set(rooms.map((r) => r.floor))], meal = floorsOf(ofKind(['cafeteria'])), home = floorsOf(homes), about = floorsOf(ofKind(LIVING));
  const errand = (p, from, posted) => {
    const near = (night ? home : posted ? meal : about).filter((f) => f !== from).sort((a, b) => Math.abs(a - from) - Math.abs(b - from) || a - b).slice(0, 3);
    if (near.length) trips.set(p.id, { from, to: near[hash01(p.id, 433494437) * near.length | 0], share: posted ? R.postedTravellerFraction : R.stairTravellerFraction });
  };
  // Two people starting a family have a day at home, in the same one.
  const together = new Map(), full = new Map(); // room -> couples in it so far
  if (homes.length) for (const f of state.families || []) {
    const room = homes[f.a % homes.length], nth = full.get(room) || 0; full.set(room, nth + 1);
    for (const id of [f.a, f.b]) together.set(id, { room, own: nth });
  }
  for (const p of everybody(state)) {
    if (p.out) continue;
    const at = together.get(p.id);
    if (at && !p.hurt) { put(p, at.room, 'family', at.own); continue; }
    if (p.age < G.crawls) { const list = homes.length ? homes : forChildren; if (list.length) put(p, list[p.id % list.length], 'cot'); continue; }
    if (p.hurt) { const room = beds.shift() || homes[p.id % homes.length] || forAdults[p.id % forAdults.length]; if (room) put(p, room, 'ward'); continue; }
    const post = canWork(p) && p.room != null ? state.silo.rooms[p.room] : null;
    if (post && isLit(state, post)) {
      put(p, post, post.type === 'barracks' ? 'squad' : 'post');
      if (post.type !== 'barracks') errand(p, post.floor, true);
      continue;
    }
    const list = isChild(p) ? forChildren : forAdults, room = list[p.id % list.length];
    if (!room) continue;
    put(p, room, 'idle');
    if (p.age >= G.stands) errand(p, room.floor, false);
  }
  for (const g of groups.values()) {
    const { beds, posts } = placesIn(g.room), lying = g.kind === 'ward' || (night && g.kind === 'idle' && beds.length > 0);
    g.shown = g.kind === 'squad' || g.kind === 'family' ? g.people : best(g.people, g.kind === 'post' ? R.maxCitizensPerRoom : g.kind === 'cot' ? g.room.width * R.cotsPerBay
      : Math.min(R.maxIdleCitizensPerRoom, Math.max(posts, g.room.width * R.idlePerBay, lying ? beds.length : 0)));
    if (lying && g.kind === 'idle') g.shown = [...g.shown.filter(isChild), ...g.shown.filter((p) => !isChild(p))]; // if there are not beds for everybody, for them first
  }
  const armed = new Map(squads(state).map((q) => [q.id, OUR_GUNS[guns(state, q.armed).level]]));
  return { groups: [...groups.values()], trips, night, armed, where };
}

/**
 * Whoever is waiting to be let in, at this end of the Airlock, where they are
 * seen from the stair. They are not one of ours yet: `door` says so, and it is
 * on what a tap gets back.
 */
let caller = { key: '', who: null };
function atTheDoor(state) {
  if (!state.door) return null;
  const key = `${state.meta.seed}:${state.door.id}:${state.nextPerson}`;
  if (caller.key !== key) caller = { key, who: { ...atDoor(state).person, door: true } };
  return caller.who;
}

/**
 * Everybody the cross-section would draw, and what each of them is doing.
 *
 * Kept apart from the drawing so the answer can be looked at without a canvas.
 * Each is {c, x, y, s, pose, role, flip, phase, stair}: `c` is the person.
 */
export function citizensInView(state, cam) {
  const out = inTheirPlaces(state, cam), who = cam.visibleFloorRange().from <= 1 && !cam.blackout ? atTheDoor(state) : null;
  if (who) out.push({ c: who, x: R.door.at, y: FEET, s: 1, pose: !state.settings.reducedMotion && ((cam.worldTime ?? cam.time) * 0.001) % R.door.waveEvery < R.door.waveFor ? 'wave' : 'idle', flip: true, role: 'resident' });
  return cam.walks?.size || cam.moments?.length ? withComings(out, state, cam) : out;
}

/** Once a frame, after everybody has been placed: people coming in get a little further, and what is over a head has its turn. */
export function stepComings(state, cam, ms) {
  if (!cam.walks.size && !cam.moments.length) return;
  const { where } = placement(state);
  if (cam.walks.size) walkIn(state, cam, ms, where, inTheirPlaces(state, cam));
  if (cam.moments.length) stepMoments(state, cam, where);
}

function inTheirPlaces(state, cam) {
  const out = [], range = cam.visibleFloorRange();
  if (range.to < range.from) return out;
  // The silo's clock, not the wall clock, so people hurry when time does.
  const t = (cam.worldTime ?? cam.time) * 0.001, reduced = state.settings.reducedMotion;
  const { groups, trips, night, armed } = placement(state);

  const order = [], travellers = [], used = new Map(); // room -> places a cot or a couple has, that nobody else is given
  for (const g of groups) {
    const inView = g.room.floor >= range.from && g.room.floor <= range.to, here = [];
    for (const p of g.people) {
      const trip = reduced ? null : journey(p, trips.get(p.id), t);
      if (!trip) { if (inView) here.push(p); } else if (trip.floor >= range.from - 1 && trip.floor <= range.to + 1) travellers.push({ c: p, trip, type: g.kind === 'post' ? g.room.type : null });
    }
    if (!here.length) continue;
    order.push({ ...g, here });
    const theirs = { cot: cots, family: couple, ward: sickbeds }[g.kind]?.(g, night);
    if (theirs) used.set(g.room.id, [...(used.get(g.room.id) || []), ...theirs]);
  }
  // Nearest the middle of the glass first: if there are too many people to
  // draw, it should cost the floors the player is least looking at.
  const centre = Math.floor((cam.camY + cam.viewWorldH() / 2) / FLOOR_H) + 1;
  order.sort((a, b) => Math.abs(a.room.floor - centre) - Math.abs(b.room.floor - centre));
  const most = R.maxSpritesPerFrame - cam.drawn;

  for (const g of order) {
    if (out.length >= most) return out;
    if (g.kind === 'squad') { drill(out, g, night, t, reduced, armed.get(g.room.id)); continue; }
    if (g.kind === 'cot') { const spots = cots(g); g.shown.forEach((c, i) => out.push({ c, ...spots[i], pose: 'idle', role: 'child' })); continue; }
    if (g.kind === 'family') { atHome(out, g, night, t, reduced); continue; }
    const { room, kind, here, shown: people } = g, all = placesIn(room), post = kind === 'post', taken = kind === 'idle' && used.get(room.id);
    const free = (list) => (taken ? list.filter((p) => taken.every((q) => p !== q && (q.a === 'sleep' || Math.abs(q.x - p.x) > 11))) : list);
    const places = taken ? { ...all, rest: free(all.rest), beds: free(all.beds), posts: free(all.rest.slice(0, all.posts)).length } : all;
    const lying = kind === 'ward' || (night && kind === 'idle' && places.beds.length > 0);
    // In a crush the places close beside a cot or a couple are better than two people on one spot.
    const close = taken ? all.rest.filter((p) => !places.rest.includes(p) && !taken.includes(p) && taken.every((q) => q.a === 'sleep' || Math.abs(q.x - p.x) > 5)) : [];
    const list = post ? places.work : kind === 'ward' ? [...sickbeds(g), ...places.rest] : lying ? [...places.beds, ...places.rest] : places.rest;
    // Places are dealt from everybody who belongs here, so when somebody goes
    // to eat nobody else shuffles up.
    const lanes = people.length, shown = [];
    people.forEach((p, lane) => {
      if (!here.includes(p)) return;
      const spot = list[lane] || (post ? list[list.length - 1] : close[lane - list.length]);
      if (!spot) return;
      shown.push({ c: p, lane, home: spot, lying: lying && spot.a === 'sleep' });
    });
    const first = lying ? places.beds.length : 0, away = elsewhere(list, lanes, first, first + places.posts), chatting = post ? new Map() : talkers(shown);
    for (const { c, lane, home, lying: asleep } of shown) {
      if (out.length >= most) return out;
      const hurt = c.hurt > 0, child = !post && !night && c.age < G.teen, crawls = c.age < G.stands, partner = !hurt && chatting.get(c.id);
      const still = reduced || partner || asleep || hurt || !away[lane];
      const now = still ? { ...home, spot: home } : stroll(c, home, away[lane], t, child ? R.childDwellSeconds : post ? R.postDwellSeconds : R.idleDwellSeconds, crawls ? G.crawlSpeed : child ? R.childSpeed : R.walkSpeed, post);
      const at = now.spot?.a;
      out.push({
        c, x: now.x, y: now.y, s: now.s, phase: now.phase, flip: partner ? partner.x < now.x : now.flip,
        pose: asleep ? 'sleep' : hurt ? 'injured' : now.moving ? (now.laden ? 'carry' : 'walk') : partner ? 'talk' : crawls ? 'idle' : child && at !== 'sit' ? (hash01(c.id, 6151) < 0.6 ? 'play' : Math.floor(t / 4 + hash01(c.id, 50021) * 9) % 3 ? 'idle' : 'cheer') : !post && at === 'talk' ? 'idle' : at,
        role: citizenRole(c, post ? room.type : null),
      });
    }
  }

  // Last, so the stair keeps its traffic when the floors have used up most of
  // what can be drawn. `stair` is on the record because x cannot say it: a bay
  // in the middle of a floor is in the same column.
  for (const { c, trip, type } of travellers) {
    if (out.length >= most) break;
    out.push({ c, x: trip.x, y: trip.y, s: 0.92, pose: 'walk', phase: trip.phase, flip: trip.flip, behind: trip.behind, alpha: trip.alpha, role: citizenRole(c, type), stair: true });
  }
  return out;
}

/** Where the cots in a room stand: along the front, in the places that are filled last. */
const cots = ({ room, shown }) => { const { rest } = placesIn(room); return shown.map((_, i) => ({ ...rest[rest.length - 1 - i], s: 1, a: 'cot' })); };

/** Beds for whoever is hurt: in Homes, from the far end, so the others keep theirs. */
const sickbeds = ({ room, shown }) => { const { beds } = placesIn(room); return (room.type === 'clinic' ? beds : [...beds].reverse()).slice(0, shown.length); };

/** Two places for a couple: a table for two if this Homes has one, or side by side. In bed at night. */
function couple({ room, own: nth }, night) {
  const { rest, beds } = placesIn(room);
  if (night && beds.length > 1) { const i = 2 * (nth % (beds.length >> 1)); return [beds[i], beds[i + 1]]; }
  const seats = nth ? [] : rest.filter((p) => p.a === 'sit');
  for (const a of seats) { const b = seats.find((q) => !a.flip && q.flip && q.x > a.x && q.x - a.x < 22); if (b) return [a, b]; }
  const by = rest[1 + nth * 2], left = room.slot * SLOT_W + 14, x = Math.max(left, Math.min(left + room.width * SLOT_W - 28, by.x)), d = 6;
  // side by side on one side of the stair
  const a = clearOfStair(x - d) === x - d && clearOfStair(x + d) === x + d ? x - d : x < WORLD_W / 2 ? clearOfStair(x + d) - d * 2 : clearOfStair(x - d);
  return [a, a + d * 2].map((at, i) => ({ x: at, y: by.y, s: 1, a: 'talk', flip: i > 0 }));
}
/** The two of them, in their own home for the day. */
function atHome(out, g, night, t, reduced) {
  const spots = couple(g, night), turn = !reduced && Math.floor(t / 5 + g.people[0].id) % 2;
  g.here.forEach((c) => {
    const i = g.people.indexOf(c), p = spots[i] || spots[0];
    out.push({ c, ...p, spot: p, pose: p.a === 'talk' && (reduced || turn !== i) ? 'idle' : p.a, role: 'resident', fond: !night && i === 0 && g.people.length > 1 ? (spots[1].x - p.x) / 2 : 0 });
  });
}

/** A squad: in a row and in step by day, guns up and guns down. In their bunks at night. */
function drill(out, { room, here }, night, t, reduced, gun) {
  const { beds } = placesIn(room), x0 = room.slot * SLOT_W, w = room.width * SLOT_W, flip = room.floor % 2 === 0;
  const up = reduced || Math.floor(t / R.drillSeconds + room.floor * 0.4) % 2 === 0;
  here.forEach((c, i) => {
    if (night && beds[i]) { out.push({ c, ...beds[i], pose: 'sleep', role: 'resident' }); return; }
    out.push({ c, x: clearOfStair(x0 + (w * (i + 0.5)) / here.length + (flip ? 3 : -3)), y: (room.floor - 1) * FLOOR_H + FEET - (i % 2) * 1.6, s: 1, pose: up ? 'fight' : 'ready', flip, role: 'militia', gun });
  });
}

/**
 * Between two places in a room: a while at one, across, a while at the other,
 * back. Everybody's round is a different length, so a room is people rather
 * than a mechanism. `phase` is how far through a stride they are, from the
 * ground covered, which is what keeps their feet from sliding.
 */
function stroll(c, a, b, t, [lo, hi], speed, carries) {
  const far = Math.hypot(b.x - a.x, b.y - a.y), walk = far / speed;
  const first = lo + hash01(c.id, 40503) * (hi - lo), second = (lo + hash01(c.id, 91711) * (hi - lo)) * 0.6;
  const at = (t + hash01(c.id, 15485863) * 997) % (first + second + walk * 2);
  if (at < first) return { ...a, spot: a };
  if (at >= first + walk && at < first + walk + second) return { ...b, spot: b };
  const out = at < first + walk, k = (out ? at - first : at - first - walk - second) / walk, [p, q] = out ? [a, b] : [b, a];
  return {
    x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), s: lerp(p.s, q.s, k), moving: true, flip: q.x < p.x,
    phase: ((k * far) / R.strideLength) % 1, laden: carries && hash01(c.id, 7331) < 0.35,
  };
}

/**
 * Somewhere else in the room for each of `lanes` people to walk to: a bench
 * nobody has, or open floor, with elbow room from everybody's own place and
 * from where everybody else is going. In a full room some stay where they are.
 */
function elsewhere(list, lanes, after, benches) {
  const taken = list.slice(after, lanes).map((p) => p.x), open = [];
  const from = Math.max(lanes, after), floor = list.slice(Math.max(from, benches)).sort((a, b) => a.x - b.x);
  // A small room with a full crew is a squeeze, and they still get up now and then.
  for (const room of [R.elbowRoom, R.elbowRoom * 0.6]) {
    for (const p of [...list.slice(from, Math.max(from, benches)), ...floor]) { // left to right packs in the most
      if (open.length < lanes - after && taken.every((x) => Math.abs(x - p.x) >= room)) { open.push(p); taken.push(p.x); }
    }
  }
  // Whoever is furthest from an opening goes to it, so it is a walk and not a shuffle.
  const out = [];
  for (const p of open) {
    let best = -1;
    for (let i = after; i < lanes; i++) if (!out[i] && list[i] && (best < 0 || Math.abs(list[i].x - p.x) > Math.abs(list[best].x - p.x))) best = i;
    if (best >= 0) out[best] = p;
  }
  return out;
}

/**
 * Who is talking to whom: neighbours on their feet, close enough to hear. Each
 * joins one conversation at most, and not every pair strikes one up.
 */
function talkers(shown) {
  const out = new Map();
  const loose = shown.filter((it) => !it.lying && it.home.a !== 'sit' && it.home.a !== 'read').sort((a, b) => a.home.x - b.home.x);
  for (let i = 0; i + 1 < loose.length; i++) {
    const a = loose[i], b = loose[i + 1];
    if (out.has(a.c.id) || b.home.x - a.home.x > R.talkWithinPx || b.home.x - a.home.x < 5) continue;
    if (((a.c.id * 40503 + b.c.id * 12289) % 1000) / 1000 > R.talkPairFraction) continue;
    out.set(a.c.id, b.home); out.set(b.c.id, a.home);
  }
  return out;
}

/**
 * Where somebody is on the stair, or null if they are not on it.
 *
 * Everybody makes a slow round of trips worked out from their id and the time,
 * and is on the steps for a small share of it: to eat, or to bed, and back.
 */
function journey(c, trip, t) {
  if (!trip) return null;
  const { share } = trip, takes = Math.min(R.stairJourneySeconds, Math.abs(trip.to - trip.from) * R.stairSecondsPerFloor);
  const turn = (t * share) / takes + hash01(c.id, 2971215073), at = turn % 1;
  if (at >= share) return null;
  const spent = (at / share) * takes, [from, to] = Math.floor(turn) % 2 === 0 ? [trip.from, trip.to] : [trip.to, trip.from];
  const floor = from + (to - from) * (spent / takes);
  return {
    floor, ...stepsAt(floor, to < from), phase: (Math.abs(floor - from) * R.stairStridesPerFloor) % 1,
    alpha: Math.min(1, spent / 0.5, (takes - spent) / 0.5),
  };
}

/**
 * A marker where each death nobody has seen yet happened. It waits: a death here
 * is a named person with a cause, and tapping it is how the player says they
 * have seen it. `c` is their line in state.graves.
 */
export function deathMarks(state, from = 1, to = BAL.silo.totalFloors) {
  // Newest first, capped. Clearing one brings the next up.
  return state.graves.filter((g) => !g.seen).slice(-R.maxDeathMarks).reverse()
    .map((c) => ({ c, floor: c.floor || 1 })).filter((m) => m.floor >= from && m.floor <= to)
    .map((m) => ({ ...m, x: clearOfStair(BAL.silo.slotsPerFloor * (((m.c.id % 4) + 0.5) / 4) * SLOT_W), y: (m.floor - 1) * FLOOR_H + FEET }));
}

/** The line in state.graves whose marker is under a tap, or null. Wider than it looks, for a thumb. */
export function graveAt(state, worldX, worldY) {
  const near = R.deathMarkTapRadius;
  let best = null, bestD = Infinity;
  for (const m of deathMarks(state)) {
    const dx = Math.abs(worldX - m.x), dy = Math.abs(worldY - (m.y - 7));
    if (dx > near || dy > near) continue;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = m.c; }
  }
  return best;
}

/** The person under a tap, or null. The nearest wins, in a box a little bigger than they are. */
export function personAt(state, worldX, worldY, cam) {
  const M = R.citizenTapMargin;
  let best = null, bestD = Infinity;
  for (const p of citizensInView(state, cam)) {
    const lying = p.pose === 'sleep', dx = worldX - p.x, dy = worldY - (p.y - (lying ? 4 : 11) * p.s);
    if (Math.abs(dx) > (lying ? 11 : 6) + M || Math.abs(dy) > (lying ? 5 : 12) + M) continue;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = p; }
  }
  return best ? best.c : null;
}

/** A warm light round somebody everybody has heard of, and a pool of it at their feet, so the eye finds them. Softer while they sleep. */
function glow(ctx, t, size, k, lying) {
  const beat = 1 + Math.sin(t * 1.6) * 0.1, y = -size * (lying ? 0.16 : 0.5);
  puff(ctx, 0, y, size * 0.86, '#ffcf66', 0.6 * k * beat);
  shine(ctx, 0, y, size * 0.95, '#ffb640', 0.42 * k * beat);
  if (!lying) shine(ctx, 0, 0, size * 0.72, '#ffc24a', 0.7 * k * beat, size * 0.15);
}

/** A small gold star over whoever is at the door. */
function doorStar(ctx, t, tall) {
  const y = -tall - 4 - Math.sin(t * 2.2) * 0.8;
  shine(ctx, 0, y, 7.5, '#ffc84a', 0.6); drawIcon(ctx, 'star', -3.6, y - 3.6, 7.2);
}
/** Now and then, one small heart between two people at home. */
function fondness(ctx, x, t, tall) {
  const k = (t / 6) % 1; if (k > 0.45) return;
  const u = k / 0.45, r = 2.1 + u * 0.8; ctx.save(); ctx.globalAlpha = Math.sin(u * Math.PI); drawIcon(ctx, 'heart', x - r + Math.sin(u * 5), -tall * 0.86 - u * 7 - r, r * 2); ctx.restore();
}

/** A child's ball, on the same beat as POSES.play. */
function drawBall(ctx, p, t) {
  const high = lookOf(p.c).high || 1, up = Math.abs(Math.sin(t * 4 + p.c.id * 1.162)), x = (p.flip ? -1 : 1) * (2.6 + 5 * high), y = -1.5 - up * 7.4 * high;
  ctx.fillStyle = 'rgba(20,10,22,.35)'; ctx.beginPath(); ctx.ellipse(x, 0, 1.7 - up * 0.5, 0.5, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#2b1a24'; ctx.beginPath(); ctx.arc(x, y, 1.9, 0, 7); ctx.fill();
  ctx.fillStyle = ['#e2552f', '#f0b53c', '#4fa8a0'][p.c.id % 3]; ctx.beginPath(); ctx.arc(x, y, 1.5, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,248,226,.75)'; ctx.beginPath(); ctx.arc(x - 0.5, y - 0.55, 0.45, 0, 7); ctx.fill();
}

/**
 * Draw them. `only` is 'rooms' for everybody on a floor, 'stair' for everybody
 * on the steps, which are drawn between the two; leave it out for both.
 */
export function drawCitizens(ctx, state, cam, only = null) {
  const people = (cam.people || citizensInView(state, cam)).filter((p) => !only || !!p.stair === (only === 'stair'));
  const k = cam.scale * (cam.dpr || 1), t = state.settings.reducedMotion ? 0 : (cam.worldTime ?? cam.time) * 0.001;
  const lo = cam.xL == null ? -Infinity : cam.xL - 20, hi = lo + cam.w / cam.scale + 40;
  people.sort((a, b) => a.y - b.y); // whoever is nearer the glass is in front
  const seen = people.filter((p) => p.x >= lo && p.x <= hi && p.c.id !== cam.carry?.id); // on the glass, and not in the player's hand
  // The light first, so it falls behind everybody and never over a neighbour.
  for (const p of seen) if (p.c.legend) { ctx.save(); ctx.translate(p.x, p.y); glow(ctx, t, R.personHeight * p.s, (p.alpha ?? 1) * (p.c.door ? 1.3 : p.pose === 'sleep' ? 0.5 : 1), p.pose === 'sleep'); ctx.restore(); }
  for (const p of seen) {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.alpha < 1) ctx.globalAlpha = Math.max(0, p.alpha);
    paintPerson(ctx, { look: lookOf(p.c), role: p.role, action: p.pose, t, seed: p.c.id, size: R.personHeight * p.s, flip: p.flip, phase: p.phase, gun: p.gun, extra: condition(p.c), shadow: !p.stair }, k);
    if (p.pose === 'play') drawBall(ctx, p, t);
    if (p.c.door) doorStar(ctx, t, R.personHeight * lookOf(p.c).tall); else if (p.fond) fondness(ctx, p.fond, t || 1, R.personHeight);
    ctx.restore();
    if (p.behind) drawPole(ctx, state, p.y);
  }
  cam.drawn += people.length;
  if (only === 'stair') return;
  // The dead over everybody: a mark somebody can stand in front of is one that cannot be tapped.
  const range = cam.visibleFloorRange(), marks = deathMarks(state, range.from, range.to);
  for (const m of marks) { ctx.save(); ctx.translate(m.x, m.y); creatures.drawGrave(ctx, { size: R.personHeight, seed: m.c.id, t }); ctx.restore(); }
  cam.drawn += marks.length;
}
