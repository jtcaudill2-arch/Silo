/**
 * citizens.js - who is where in the cross-section, and what they are doing.
 *
 * Positions are worked out, never stored: where somebody is follows from who
 * they are and the clock, so it costs nothing to save and a paused silo draws
 * the same picture as a resumed one. The rooms say where there is to stand (see
 * spots.js); this says who gets which place.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { inService } from '../sim/economy.js';
import { defenders as raidDefenders } from '../sim/raid.js';
import { isLit } from './lit.js';
import { SLOT_W, FLOOR_H } from './canvas.js';
import { stairX, drawPole } from './floors.js';
import { lookOf } from './look.js';
import { paintPerson } from './people.js';
import { onDuty, citizenAction, citizenRole, condition } from './roles.js';
import { placesIn, clearOfStair, FEET } from './spots.js';
import * as creatures from './creatures.js';

/** Hurt or sick enough to be lying down in a clinic, if there is one. */
const unwell = (c) => c.health < BAL.render.injuredBelowHealth || c.radiation >= BAL.citizens.radiation.sicknessThreshold;

/**
 * Everybody the cross-section would draw, and what each of them is doing.
 *
 * Kept apart from the drawing so the answer can be looked at without a canvas.
 * Each is {c, x, y, s, action, pose, role, flip, phase, stair}: `action` is what
 * they are doing, `pose` is how it looks at that particular bench.
 */
export function citizensInView(state, cam) {
  const out = [];
  const range = cam.visibleFloorRange();
  if (range.to < range.from) return out;
  // The silo's clock, not the wall clock, so people hurry when time does.
  const t = (cam.worldTime ?? cam.time) * 0.001;
  const reduced = state.settings.reducedMotion;
  const night = BAL.render.nightShifts.includes(state.clock.shift);
  const where = placement(state, night);

  // Who belongs in each place, whether or not they are in it this instant.
  // Places are dealt from this list, so when somebody goes to eat nobody else
  // shuffles up, and somebody out on the surface still has theirs to come back to.
  const groups = new Map(); // key -> {room, floor, kind, roster, here}
  const travellers = [];
  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (!c || c.status === 'dead') continue;
    const { room, floor, kind } = where(c);
    const key = kind === 'post' ? `post:${room.id}` : room ? `${kind}:${room.id}` : `idle:${floor}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { room, floor, kind, roster: kind === 'post' ? null : [], here: [] }));
    g.roster?.push(c.id);
    if (c.status === 'expedition') continue;
    if (!reduced && kind !== 'ward') {
      const trip = journey(state, c, t, floor, night, kind);
      if (trip) { if (trip.floor >= range.from - 1 && trip.floor <= range.to + 1) travellers.push({ c, trip }); continue; }
    }
    if (floor >= range.from && floor <= range.to) g.here.push(c);
  }

  // Nearest the middle of the glass first: if there are too many people to
  // draw, it should cost the floors the player is least looking at.
  const centre = Math.floor((cam.camY + cam.viewWorldH() / 2) / FLOOR_H) + 1;
  const order = [...groups.values()].filter((g) => g.here.length).sort((a, b) => Math.abs(a.floor - centre) - Math.abs(b.floor - centre));
  const defending = new Set(state.world?.pendingRaid ? raidDefenders(state) : []);
  const most = BAL.render.maxSpritesPerFrame - cam.drawn;

  for (const { room, floor, kind, roster, here } of order) {
    const at = room || wholeFloor(state, floor);
    const places = placesIn(at);
    const post = kind === 'post';
    const beds = kind === 'ward' || (night && kind === 'idle' && at.type === 'residences');
    const list = post ? places.work : beds ? [...places.beds, ...places.rest] : places.rest;
    const cap = post ? BAL.render.maxCitizensPerRoom : Math.min(BAL.render.maxIdleCitizensPerFloor, Math.max(places.posts, at.width * BAL.render.idlePerBay));
    const belongs = post ? (room.staff || []).filter((id) => state.citizens[id] && state.citizens[id].status !== 'dead') : roster;
    const shown = laneUp(here.map((c) => ({ c })), belongs, cap);
    const away = shown.length ? elsewhere(list, shown[0].lanes, beds ? places.beds.length : 0, (beds ? places.beds.length : 0) + places.posts) : [];
    for (const it of shown) {
      it.home = list[it.lane] || list[list.length - 1];
      it.lying = beds && it.home.a === 'sleep';
      it.away = away[it.lane];
    }
    const chatting = post || kind === 'class' ? new Map() : talkers(shown);

    for (const it of shown) {
      if (out.length >= most) return out;
      const { c, home } = it;
      const fighting = defending.has(c.id);
      const partner = chatting.get(c.id);
      const still = reduced || fighting || partner || it.lying || kind === 'ward' || kind === 'class' || !it.away;
      const now = still ? { ...home, spot: home } : stroll(c, home, it.away, t, post ? BAL.render.postDwellSeconds : BAL.render.idleDwellSeconds);
      const action = citizenAction(c, { fighting, talking: !!partner, sleeping: it.lying, offPost: !post, moving: now.moving });
      const hurt = action === 'injured', here = now.spot?.a;
      const pose = it.lying ? 'sleep' : fighting ? 'fight' : now.moving ? (hurt ? 'injured' : now.laden ? 'carry' : 'walk')
        : partner ? 'talk' : !post && here === 'talk' ? 'idle' : here;
      out.push({
        c, x: now.x, y: now.y, s: now.s, action, pose, phase: now.phase,
        flip: partner ? partner.x < now.x : fighting ? floor % 2 === 0 : now.flip,
        role: citizenRole(c, post ? skillAt(state, c) : null), gun: fighting ? gunOf(state, c) : null,
      });
    }
  }

  // Last, so the stair keeps its traffic when the floors have used up most of
  // what can be drawn. `stair` is on the record because x cannot say it: a bay
  // in the middle of a floor is in the same column.
  for (const { c, trip } of travellers) {
    if (out.length >= most) break;
    const hurt = c.health < BAL.render.injuredBelowHealth;
    out.push({ c, x: trip.x, y: trip.y, s: 0.92, action: 'walk', pose: hurt ? 'injured' : 'walk', phase: trip.phase, flip: trip.flip, behind: trip.behind, alpha: trip.alpha, role: citizenRole(c, skillAt(state, c)), stair: true, purpose: trip.purpose, to: trip.to });
  }
  return out;
}

const skillAt = (state, c) => getRoom(state.silo.rooms[c.job?.roomId]?.type)?.staff?.skill || null;
const gunOf = (state, c) => state.military?.gear?.[c.gear?.weapon]?.item || 'club';

/** A floor with nowhere on it to be, as if it were one long room. */
function wholeFloor(state, floor) {
  const e = builtExtent(state, floor) || { lo: 0, hi: BAL.silo.slotsPerFloor };
  return { type: '', slot: e.lo, width: e.hi - e.lo, floor, level: 1 };
}

/**
 * Which room everybody is in. At their post if it has light. Otherwise in a
 * clinic bed if they are badly hurt, at school if it is a school day, or with
 * everybody else where there is a lit canteen or bunks.
 */
function placement(state, night) {
  const lit = roomsByType(state);
  const free = (lit.get('clinic') || []).filter((r) => isLit(state, r)).flatMap((r) => placesIn(r).beds.map(() => r));
  const classes = night ? [] : (lit.get('schoolhouse') || []).filter((r) => isLit(state, r));
  let desk = 0;
  return (c) => {
    // A post in the dark is not somewhere to stand.
    const post = c.job ? state.silo.rooms[c.job.roomId] : null;
    if (post && isLit(state, post)) return { room: post, floor: post.floor, kind: 'post' };
    if (free.length && unwell(c) && c.status !== 'expedition') { const room = free.shift(); return { room, floor: room.floor, kind: 'ward' }; }
    if (classes.length && c.status === 'school') { const room = classes[desk++ % classes.length]; return { room, floor: room.floor, kind: 'class' }; }
    const floor = idleFloor(state, c);
    return { room: livingRoomOn(state, floor, night), floor, kind: 'idle' };
  };
}

/** 0..1 from an id and a salt, so everything about somebody is their own and none of it is stored. */
const hash01 = (id, salt) => (((id * 2654435761) ^ salt) >>> 0) % 1000 / 1000;

/**
 * Between two places in a room: a while at one, across, a while at the other,
 * back. Everybody's round is a different length, so a room is people rather
 * than a mechanism. `phase` is how far through a stride they are, from the
 * ground covered, which is what keeps their feet from sliding.
 */
function stroll(c, a, b, t, [lo, hi]) {
  const R = BAL.render;
  const far = Math.hypot(b.x - a.x, b.y - a.y), walk = far / R.walkSpeed;
  const first = lo + hash01(c.id, 40503) * (hi - lo), second = (lo + hash01(c.id, 91711) * (hi - lo)) * 0.6;
  const at = (t + hash01(c.id, 15485863) * 997) % (first + second + walk * 2);
  if (at < first) return { ...a, spot: a };
  if (at >= first + walk && at < first + walk + second) return { ...b, spot: b };
  const out = at < first + walk, k = (out ? at - first : at - first - walk - second) / walk, [p, q] = out ? [a, b] : [b, a];
  return {
    x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), s: lerp(p.s, q.s, k), moving: true, flip: q.x < p.x,
    phase: ((k * far) / R.strideLength) % 1, laden: hash01(c.id, 7331) < 0.35 && onDuty(c),
  };
}
const lerp = (a, b, k) => a + (b - a) * k;

/**
 * Somewhere else in the room for each of `lanes` people to walk to: a bench
 * nobody has, or open floor, with elbow room from everybody's own place and
 * from where everybody else is going. In a full room some stay where they are.
 */
function elsewhere(list, lanes, after, benches) {
  const taken = list.slice(after, lanes).map((p) => p.x), open = [];
  const from = Math.max(lanes, after), floor = list.slice(Math.max(from, benches)).sort((a, b) => a.x - b.x);
  // A small room with a full crew is a squeeze, and they still get up now and then.
  for (const room of [BAL.render.elbowRoom, BAL.render.elbowRoom * 0.6]) {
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
    if (out.has(a.c.id) || b.home.x - a.home.x > BAL.render.talkWithinPx || b.home.x - a.home.x < 5) continue;
    if (((a.c.id * 40503 + b.c.id * 12289) % 1000) / 1000 > BAL.render.talkPairFraction) continue;
    out.set(a.c.id, b.home); out.set(b.c.id, a.home);
  }
  return out;
}

/**
 * Where somebody is on the stair, or null if they are not on it.
 *
 * Everybody makes a slow round of trips worked out from their id and the time,
 * and is on the steps for a small share of it. A trip goes to a floor with the
 * room their errand is about, or comes back from one. The steps wind round a
 * pole once a floor, so where they are across the shaft follows from how high
 * they have got.
 */
function journey(state, c, t, homeFloor, night, kind) {
  const R = BAL.render, posted = kind === 'post';
  // Somebody at a post is away from it much less: the rooms are the point.
  const share = posted ? R.postedTravellerFraction : R.stairTravellerFraction;
  if (share <= 0) return null;
  const errand = errandFor(state, c, night, posted);
  // One of the nearest, never the floor they are already on, and the same one every time.
  const near = errand?.floors.filter((f) => f !== homeFloor).sort((a, b) => Math.abs(a - homeFloor) - Math.abs(b - homeFloor)).slice(0, 3);
  if (!near?.length) return null;
  const other = near[hash01(c.id, 433494437) * near.length | 0];
  const takes = Math.min(R.stairJourneySeconds, Math.abs(other - homeFloor) * R.stairSecondsPerFloor);
  const turn = (t * share) / takes + hash01(c.id, 2971215073), at = turn % 1;
  if (at >= share) return null;
  const out = Math.floor(turn) % 2 === 0, spent = (at / share) * takes;
  const from = out ? homeFloor : other, to = out ? other : homeFloor;
  const floor = from + (to - from) * (spent / takes);
  const drop = floor * FLOOR_H - (FLOOR_H - FEET); // how far down the shaft
  const a = -(drop / FLOOR_H) * Math.PI * 2 - Math.PI / 2, up = to < from;
  return {
    floor, x: stairX() + Math.cos(a) * R.stairRadius, y: drop - Math.sin(a) * 1.5,
    behind: Math.sin(a) > 0.1, flip: (Math.sin(a) > 0) === up, phase: (Math.abs(floor - from) * R.stairStridesPerFloor) % 1,
    alpha: Math.min(1, spent / 0.5, (takes - spent) / 0.5),
    // The errand names the way there. Coming back is to a post, a class or home.
    purpose: out ? errand.purpose : posted ? 'post' : kind === 'class' ? 'school' : 'home', to,
  };
}

/**
 * Why somebody is on the stair, and where that puts them.
 *
 * The first version of this picked a destination floor at random, which looked
 * like traffic and meant nothing: a person walked eleven floors to a level
 * they had no business on and walked back. Traffic you can read is the whole
 * difference between a busy building and a screensaver.
 *
 * So an errand comes off the citizen's own record, in the order somebody would
 * actually weigh it. Each rung falls through if the silo has nowhere to go —
 * a silo with no clinic cannot send anybody to one — so a half-built silo gets
 * fewer kinds of journey rather than people walking to rooms that do not
 * exist.
 *
 * `purpose` rides out on the sprite. Nothing draws it yet; it is what makes
 * this testable, and it is what a tapped citizen would want to say.
 *
 * There was a fifth clause here — go and see your partner — and it is gone
 * because it never once fired. Everyone with a partner in a measured silo has
 * a job, and only people without one were ever on the stair, so the clause was
 * complete, reasonable, and unreachable: the exact thing the rest of this
 * branch has spent its time deleting. Somebody at a post has a reason to leave
 * it now, which is the prerequisite that note asked for; a partner errand is
 * still not back, because it wants a rule about where the partner *is* and
 * that is a bigger thing than this.
 *
 * Somebody who is posted gets the first three rungs and not the fallback. A
 * person off shift wandering to the mess is what off shift is; a mechanic
 * leaving a running generator hall to loiter needs a better reason than
 * nothing, and "hurt, hungry, or the end of the day" is the whole list of
 * reasons a silo would accept. It also makes the traffic legible in the one
 * way that matters — every worker on the steps is going somewhere you can
 * name — and it is what keeps the rooms full: the fallback is by far the most
 * common branch, so admitting it for the posted would have emptied the bays.
 */
function errandFor(state, c, night, posted = false) {
  const R = BAL.render;
  const hurt =
    c.health < R.injuredBelowHealth ||
    c.radiation >= BAL.citizens.radiation.sicknessThreshold ||
    c.pregnantUntilDay != null;
  if (hurt) {
    const f = floorsWith(state, 'clinic');
    if (f.length) return { purpose: 'clinic', floors: f };
  }
  if (c.status === 'school' || c.age < BAL.citizens.workingAgeMin) {
    const f = floorsWith(state, 'schoolhouse');
    if (f.length && !night) return { purpose: 'school', floors: f };
  }
  if (night) {
    const f = floorsWith(state, 'residences');
    if (f.length) return { purpose: 'bunk', floors: f };
  }
  // The canteen: a grievance for somebody off shift, and simply a meal for
  // somebody who is working. The morale gate is what tells an off-shift drift
  // towards the mess apart from a drift towards the bunks, and a posted worker
  // has no such choice to make — the mess is the only place they are going.
  //
  // Written as two labels for a moment, `mess` and `a break`, and measured:
  // every posted worker in a day-150 silo sits between 49 and 54 morale, so the
  // second was unreachable, and where it *was* reachable it named the same walk
  // to the same room. One rung, one word.
  if (posted || c.morale < R.messBelowMorale) {
    const f = floorsWith(state, 'cafeteria');
    if (f.length) return { purpose: 'mess', floors: f };
  }
  // And nothing further for somebody at a post. Off shift drifting between the
  // mess and the bunks is what off shift *is*; a mechanic walking out of a
  // running generator hall to loiter in the residences is a mechanic who should
  // be sacked. It is also what keeps the bays full — this is by far the most
  // common branch, so admitting the posted to it would have emptied them.
  if (posted) return null;
  const f = floorsWith(state, 'cafeteria', 'residences');
  return f.length ? { purpose: 'off shift', floors: f } : null;
}

/**
 * Deal the drawn group into lanes, off a roster rather than off attendance.
 *
 * `roster` is everybody who belongs here, a room's staff or the people whose
 * idle floor this is, including anyone out on the stair just now. `group` is who
 * is standing here this frame. Laned by `group`, the whole line would shuffle
 * along whenever one of them went for their dinner. The cap applies to the
 * roster and not to the drawn group: capped separately, somebody standing in for
 * an absent colleague is dealt a lane past the last one.
 *
 * Anybody in `group` who is not on the roster is laned behind it, and the lane
 * count comes off the roster alone, so a stray moves nobody else. That is a
 * reachable state: CITIZEN_ASSIGN can leave a job naming a room that has never
 * heard of them. A lane is an index into the places from spots.js; a stray past
 * the last lane shares it.
 */
function laneUp(group, roster, cap) {
  const belongs = [...new Set(roster)].sort((a, b) => a - b);
  const known = new Set(belongs);
  const strays = group.map((g) => g.c.id).filter((id) => !known.has(id)).sort((a, b) => a - b);
  const laneOf = new Map([...belongs, ...strays].map((id, i) => [id, i]));
  const lanes = Math.min(cap, Math.max(1, belongs.length));
  const take = group.filter((item) => laneOf.get(item.c.id) < cap);
  for (const item of take) {
    item.lane = Math.min(laneOf.get(item.c.id), lanes - 1);
    item.lanes = lanes;
  }
  return take;
}

/**
 * Which floors carry a given kind of room, cached for the cycle.
 *
 * The cache lives in this module rather than on `state`, like every other one
 * here: render code must never write to the store, or the cache is serialised
 * into a save file.
 */
let roomFloorCache = { cycle: -1, rooms: null, byType: new Map() };

function floorsWith(state, ...types) {
  if (roomFloorCache.cycle !== state.clock.cycle || roomFloorCache.rooms !== state.silo.rooms) {
    const byType = new Map();
    for (const room of Object.values(state.silo.rooms)) {
      if (room.buildingUntilCycle !== 0 || !inService(room)) continue;
      if (!byType.has(room.type)) byType.set(room.type, []);
      const arr = byType.get(room.type);
      if (!arr.includes(room.floor)) arr.push(room.floor);
    }
    for (const arr of byType.values()) arr.sort((a, b) => a - b);
    roomFloorCache = { cycle: state.clock.cycle, rooms: state.silo.rooms, byType };
  }
  const out = [];
  for (const type of types) {
    for (const f of roomFloorCache.byType.get(type) || []) if (!out.includes(f)) out.push(f);
  }
  return out;
}

/** Every restored room of each kind, for this shift. */
let typeCache = { cycle: -1, rooms: null, byType: new Map() };
function roomsByType(state) {
  if (typeCache.cycle !== state.clock.cycle || typeCache.rooms !== state.silo.rooms) {
    const byType = new Map();
    for (const room of Object.values(state.silo.rooms)) {
      if (!inService(room) || room.buildingUntilCycle > state.clock.cycle) continue;
      if (!byType.has(room.type)) byType.set(room.type, []);
      byType.get(room.type).push(room);
    }
    typeCache = { cycle: state.clock.cycle, rooms: state.silo.rooms, byType };
  }
  return typeCache.byType;
}

/**
 * A marker where each death nobody has seen yet happened. It waits: a death here
 * is a named person with a cause in the log, and tapping it is how the player
 * says they have seen it. Read from `state.citizens`, which keeps the dead.
 */
export function deathMarks(state, from = 1, to = BAL.silo.totalFloors) {
  const out = [];
  for (const c of Object.values(state.citizens)) {
    if (c.status !== 'dead' || c.deathTick == null || c.deathSeen) continue;
    const floor = c.deathFloor ?? idleFloor(state, c);
    if (floor < from || floor > to) continue;
    const at = wholeFloor(state, floor);
    out.push({ c, x: clearOfStair((at.slot + at.width * ((c.id % 4) + 0.5) / 4) * SLOT_W), y: (floor - 1) * FLOOR_H + FEET, floor });
  }
  // Newest first, capped. Clearing one brings the next up.
  out.sort((a, b) => b.c.deathTick - a.c.deathTick);
  return out.slice(0, BAL.render.maxDeathMarks);
}

/** The marker under a tap, in world units, or null. Wider than it looks, for a thumb. */
export function deathMarkAt(state, worldX, worldY) {
  const R = BAL.render.deathMarkTapRadius;
  let best = null, bestD = Infinity;
  for (const m of deathMarks(state)) {
    const dx = Math.abs(worldX - m.x), dy = Math.abs(worldY - (m.y - 7));
    if (dx > R || dy > R) continue;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = m; }
  }
  return best;
}

/** The person under a tap, or null. The nearest wins, in a box a little bigger than they are. */
export function citizenAt(state, worldX, worldY, cam) {
  const M = BAL.render.citizenTapMargin;
  let best = null, bestD = Infinity;
  for (const p of citizensInView(state, cam)) {
    const lying = p.pose === 'sleep', dx = worldX - p.x, dy = worldY - (p.y - (lying ? 4 : 11) * p.s);
    if (Math.abs(dx) > (lying ? 11 : 6) + M || Math.abs(dy) > (lying ? 5 : 12) + M) continue;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = p; }
  }
  return best ? best.c : null;
}

/**
 * Draw them. `only` is 'rooms' for everybody on a floor, 'stair' for everybody
 * on the steps, which are drawn between the two; leave it out for both.
 */
export function drawCitizens(ctx, state, cam, only = null) {
  const people = (cam.people || citizensInView(state, cam)).filter((p) => !only || !!p.stair === (only === 'stair'));
  const k = cam.scale * (cam.dpr || 1), t = state.settings.reducedMotion ? 0 : (cam.worldTime ?? cam.time) * 0.001;
  const lo = cam.xL == null ? -Infinity : cam.xL - 20, hi = lo + cam.w / cam.scale + 40; // nobody off the side of the glass
  people.sort((a, b) => a.y - b.y); // whoever is nearer the glass is in front
  for (const p of people) {
    if (p.x < lo || p.x > hi) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.alpha < 1) ctx.globalAlpha = Math.max(0, p.alpha);
    paintPerson(ctx, { look: lookOf(p.c), role: p.role, action: p.pose, t, seed: p.c.id, size: BAL.render.personHeight * p.s, flip: p.flip, phase: p.phase, gun: p.gun, extra: condition(p.c), shadow: !p.stair }, k);
    ctx.restore();
    if (p.behind) drawPole(ctx, state, p.y);
  }
  cam.drawn += people.length;
  if (only === 'stair') return;
  // The dead over everybody: a mark somebody can stand in front of is one that cannot be tapped.
  const range = cam.visibleFloorRange(), marks = deathMarks(state, range.from, range.to);
  for (const m of marks) { ctx.save(); ctx.translate(m.x, m.y); creatures.drawGrave(ctx, { size: BAL.render.personHeight, seed: m.c.id, t }); ctx.restore(); }
  cam.drawn += marks.length;
}

/** The built part of a floor, in slots, or null if nothing stands on it. */
function builtExtent(state, floorN) {
  let lo = Infinity, hi = -Infinity;
  for (const id of new Set(state.silo.floors[floorN - 1]?.slots || [])) {
    const room = id != null && state.silo.rooms[id];
    if (!room) continue;
    lo = Math.min(lo, room.slot); hi = Math.max(hi, room.slot + room.width);
  }
  return hi > lo ? { lo, hi } : null;
}

/**
 * Where an unemployed citizen hangs around: their nearest social space.
 *
 * The cache lives in this module, not on `state` — render code must never
 * write to the store, or the cache ends up serialised into save files.
 */
let idleFloorCache = { cycle: -1, rooms: null, floors: [1] };

/** Canteen by day, bunks by night, then any room with the lights on. */
function socialRank(room, night) {
  if (room.type === 'cafeteria') return night ? 1 : 0;
  if (room.type === 'residences') return night ? 0 : 1;
  return 2;
}

/**
 * Where somebody off shift is, on a floor that has somewhere to be.
 *
 * Only rooms with the lights on. Widest first, because a wider room has more
 * lanes and a crowd reads better spread across a hall than stacked in a
 * cupboard. In a full blackout they are still drawn, in a room that is theirs.
 */
function livingRoomOn(state, floorN, night) {
  let best = null;
  for (const id of state.silo.floors[floorN - 1]?.slots || []) {
    const room = id != null && state.silo.rooms[id];
    if (!room || !inService(room)) continue;
    const rank = socialRank(room, night) + (isLit(state, room) ? 0 : 10);
    if (!best || rank < best.rank || (rank === best.rank && room.width > best.room.width)) {
      best = { room, rank };
    }
  }
  return best?.room || null;
}

function idleFloor(state, c) {
  if (idleFloorCache.cycle !== state.clock.cycle || idleFloorCache.rooms !== state.silo.rooms) {
    // Every floor with a lit canteen or bunks, not the first that matched, or
    // the whole off-shift population stands on two floors. Failing that, any
    // lit room; failing that, the ones that would be lit if there were power.
    const tiers = [new Set(), new Set(), new Set()];
    for (const room of Object.values(state.silo.rooms)) {
      if (!inService(room)) continue;
      const lit = isLit(state, room);
      tiers[lit ? (socialRank(room, false) < 2 ? 0 : 1) : 2].add(room.floor);
    }
    const floors = [...(tiers.find((t) => t.size) || [1])].sort((a, b) => a - b);
    idleFloorCache = { cycle: state.clock.cycle, rooms: state.silo.rooms, floors };
  }
  // Dealt out by id, so the same person is always in the same place and the
  // crowd does not shuffle between frames.
  const { floors } = idleFloorCache;
  return floors[c.id % floors.length];
}
