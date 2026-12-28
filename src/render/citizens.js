/**
 * citizens.js: who is where in the cross-section, and what they are doing.
 *
 * Positions are worked out, never stored: where somebody is follows from who
 * they are and the clock, so it costs nothing to save and a paused silo draws
 * the same picture as a resumed one. The rooms say where there is to stand (see
 * spots.js); this says who gets which place.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { canWork, isChild, everybody } from '../sim/people.js';
import { squads, guns } from '../sim/fights.js';
import { isLit, lampsOn } from './lit.js';
import { isLoaded } from './art.js';
import { SLOT_W, FLOOR_H } from './canvas.js';
import { stairX, drawPole } from './floors.js';
import { OUR_GUNS } from './battleScene.js';
import { lookOf } from './look.js';
import { paintPerson } from './people.js';
import { citizenRole, condition } from './roles.js';
import { placesIn, clearOfStair, FEET } from './spots.js';
import * as creatures from './creatures.js';

const R = BAL.render;
const NIGHT = 3; // the part of the day people sleep through
/** Where somebody with no work to do spends the day. Children keep to the first two. */
const LIVING = ['cafeteria', 'residences', 'storage_depot'], CHILDREN = ['cafeteria', 'residences'];

/** 0..1 from an id and a salt, so everything about somebody is their own and none of it is stored. */
const hash01 = (id, salt) => (((id * 2654435761) ^ salt) >>> 0) % 1000 / 1000;
const lerp = (a, b, k) => a + (b - a) * k;

/**
 * Which room everybody is in, once for each change to the silo:
 *   {room, kind, people}: kind is 'post', 'squad', 'ward' (hurt) or 'idle'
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
  const groups = new Map(), trips = new Map();
  const put = (p, room, kind) => {
    const key = `${kind}:${room.id}`;
    if (!groups.has(key)) groups.set(key, { room, kind, people: [] });
    groups.get(key).people.push(p);
  };
  // To eat by day and to bed at night: the nearest few floors, and the same one every time.
  const floorsOf = (rooms) => [...new Set(rooms.map((r) => r.floor))], meal = floorsOf(ofKind(['cafeteria'])), home = floorsOf(homes), about = floorsOf(ofKind(LIVING));
  const errand = (p, from, posted) => {
    const near = (night ? home : posted ? meal : about).filter((f) => f !== from).sort((a, b) => Math.abs(a - from) - Math.abs(b - from) || a - b).slice(0, 3);
    if (near.length) trips.set(p.id, { from, to: near[hash01(p.id, 433494437) * near.length | 0], share: posted ? R.postedTravellerFraction : R.stairTravellerFraction });
  };
  for (const p of everybody(state)) {
    if (p.out) continue;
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
    errand(p, room.floor, false);
  }
  const armed = new Map(squads(state).map((q) => [q.id, OUR_GUNS[guns(state, q.armed).level]]));
  return { groups: [...groups.values()], trips, night, armed };
}

/**
 * Everybody the cross-section would draw, and what each of them is doing.
 *
 * Kept apart from the drawing so the answer can be looked at without a canvas.
 * Each is {c, x, y, s, pose, role, flip, phase, stair}: `c` is the person.
 */
export function citizensInView(state, cam) {
  const out = [], range = cam.visibleFloorRange();
  if (range.to < range.from) return out;
  // The silo's clock, not the wall clock, so people hurry when time does.
  const t = (cam.worldTime ?? cam.time) * 0.001, reduced = state.settings.reducedMotion;
  const { groups, trips, night, armed } = placement(state);

  const order = [], travellers = [];
  for (const g of groups) {
    const inView = g.room.floor >= range.from && g.room.floor <= range.to, here = [];
    for (const p of g.people) {
      const trip = reduced ? null : journey(p, trips.get(p.id), t);
      if (!trip) { if (inView) here.push(p); } else if (trip.floor >= range.from - 1 && trip.floor <= range.to + 1) travellers.push({ c: p, trip, type: g.kind === 'post' ? g.room.type : null });
    }
    if (here.length) order.push({ ...g, here });
  }
  // Nearest the middle of the glass first: if there are too many people to
  // draw, it should cost the floors the player is least looking at.
  const centre = Math.floor((cam.camY + cam.viewWorldH() / 2) / FLOOR_H) + 1;
  order.sort((a, b) => Math.abs(a.room.floor - centre) - Math.abs(b.room.floor - centre));
  const most = R.maxSpritesPerFrame - cam.drawn;

  for (const g of order) {
    if (out.length >= most) return out;
    if (g.kind === 'squad') { drill(out, g, night, t, reduced, armed.get(g.room.id)); continue; }
    const { room, kind, people, here } = g, places = placesIn(room), post = kind === 'post';
    const lying = kind === 'ward' || (night && kind === 'idle' && places.beds.length > 0);
    const list = post ? places.work : lying ? [...places.beds, ...places.rest] : places.rest;
    const cap = post ? R.maxCitizensPerRoom : Math.min(R.maxIdleCitizensPerRoom, Math.max(places.posts, room.width * R.idlePerBay, lying ? places.beds.length : 0));
    // Places are dealt from everybody who belongs here, so when somebody goes
    // to eat nobody else shuffles up.
    const lanes = Math.min(cap, people.length), shown = [];
    people.forEach((p, lane) => {
      if (lane >= cap || !here.includes(p)) return;
      const spot = list[lane] || list[list.length - 1];
      shown.push({ c: p, lane, home: spot, lying: lying && spot.a === 'sleep' });
    });
    const first = lying ? places.beds.length : 0, away = elsewhere(list, lanes, first, first + places.posts), chatting = post ? new Map() : talkers(shown);
    for (const { c, lane, home, lying: asleep } of shown) {
      if (out.length >= most) return out;
      const hurt = c.hurt > 0, child = !post && !night && isChild(c), partner = !hurt && chatting.get(c.id);
      const still = reduced || partner || asleep || hurt || !away[lane];
      const now = still ? { ...home, spot: home } : stroll(c, home, away[lane], t, child ? R.childDwellSeconds : post ? R.postDwellSeconds : R.idleDwellSeconds, child ? R.childSpeed : R.walkSpeed, post);
      const at = now.spot?.a;
      out.push({
        c, x: now.x, y: now.y, s: now.s, phase: now.phase, flip: partner ? partner.x < now.x : now.flip,
        pose: asleep ? 'sleep' : hurt ? 'injured' : now.moving ? (now.laden ? 'carry' : 'walk') : partner ? 'talk' : child && at !== 'sit' ? (hash01(c.id, 6151) < 0.6 ? 'play' : 'cheer') : !post && at === 'talk' ? 'idle' : at,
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
 * and is on the steps for a small share of it: to eat, or to bed, and back. The
 * steps wind round a pole once a floor, so where they are across the shaft
 * follows from how high they have got.
 */
function journey(c, trip, t) {
  if (!trip) return null;
  const { share } = trip, takes = Math.min(R.stairJourneySeconds, Math.abs(trip.to - trip.from) * R.stairSecondsPerFloor);
  const turn = (t * share) / takes + hash01(c.id, 2971215073), at = turn % 1;
  if (at >= share) return null;
  const spent = (at / share) * takes, [from, to] = Math.floor(turn) % 2 === 0 ? [trip.from, trip.to] : [trip.to, trip.from];
  const floor = from + (to - from) * (spent / takes);
  const drop = floor * FLOOR_H - (FLOOR_H - FEET); // how far down the shaft
  const a = -(drop / FLOOR_H) * Math.PI * 2 - Math.PI / 2, up = to < from;
  return {
    floor, x: stairX() + Math.cos(a) * R.stairRadius, y: drop - Math.sin(a) * 1.5,
    behind: Math.sin(a) > 0.1, flip: (Math.sin(a) > 0) === up, phase: (Math.abs(floor - from) * R.stairStridesPerFloor) % 1,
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

/** A child's ball, on the same beat as POSES.play. */
function drawBall(ctx, p, t) {
  const up = Math.abs(Math.sin(t * 4 + p.c.id * 1.162)), x = (p.flip ? -1 : 1) * 6.2, y = -1.5 - up * 5.4;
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
  for (const p of people) {
    if (p.x < lo || p.x > hi || p.c.id === cam.carry?.id) continue; // off the glass, or in the player's hand
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.alpha < 1) ctx.globalAlpha = Math.max(0, p.alpha);
    paintPerson(ctx, { look: lookOf(p.c), role: p.role, action: p.pose, t, seed: p.c.id, size: R.personHeight * p.s, flip: p.flip, phase: p.phase, gun: p.gun, extra: condition(p.c), shadow: !p.stair }, k);
    if (p.pose === 'play') drawBall(ctx, p, t);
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
