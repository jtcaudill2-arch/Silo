/**
 * pets.js - a cat in the canteen, hens among the crops, and four dogs that go
 * wherever they like.
 *
 * Company, and nothing else: they are drawn from the clock, are never saved,
 * and change nothing. The cat and the hens keep to their own room. The dogs are
 * brought home from another silo (`state.won.dogs`), and have the run of the
 * place: most of the day each goes after a child of its choice, up and down the
 * stair, then lies down in somebody's Homes or hopes for something under a
 * table in the Canteen. At night they sleep. Where each has got to is
 * remembered with the camera, as with the people (crowd.js).
 *
 *   drawPets(ctx, room, t)            whoever has made a home of this room
 *   drawDogs(ctx, state, cam, only)   the four: 'rooms' or 'stair', like drawCitizens
 *   dogAt(state, x, y, cam)           {name, line} for the dog there, or null
 *   DOGS                              {name, size, does}, in the order of their coats in creatures.js
 */
import { BAL } from '../config/balance.js';
import { isChild } from '../sim/people.js';
import { drawAnimal } from './creatures.js';
import { FEET, clearOfStair } from './spots.js';
import { isLit } from './lit.js';
import { drawPole } from './floors.js';

const { floorHeight: FLOOR_H, floorWidth: WORLD_W, stairWidth, crowd: C, door: DOOR } = BAL.render, MID = WORLD_W / 2, NIGHT = 3;
const LIVES = { cafeteria: { kind: 'cat', size: 8.6, each: 9, pace: 5 }, hydroponics: { kind: 'hen', size: 7.6, each: 2, pace: 3.4 } };
const roll = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

/** Whoever has made a home of this room. `t` in seconds; 0 holds still. */
export function drawPets(ctx, room, t) {
  const pet = LIVES[room.type];
  if (!pet) return;
  const x0 = 0, w = BAL.render.floorWidth, y = (room.floor - 1) * FLOOR_H + FEET;
  const count = Math.max(1, Math.floor(6 / pet.each));
  for (let i = 0; i < count; i++) {
    const seed = room.id * 7 + i * 31, long = 17 + roll(seed) * 9; // a walk to somewhere new, then a good long stay
    const n = Math.floor(t / long), at = (k) => clearOfStair(x0 + 9 + roll(seed + k * 3.7) * (w - 18));
    const from = at(n - 1), to = at(n), took = Math.abs(to - from) / pet.pace, gone = t - n * long, k = t && took ? Math.min(1, gone / took) : 1;
    const act = k < 1 ? 'walk' : pet.kind === 'cat' && roll(seed + n * 5.3) < 0.45 && gone > took + 2 ? 'sleep' : 'idle';
    const x = from + (to - from) * k;
    ctx.save(); ctx.translate(x, y - (i % 2) * 1.2);
    drawAnimal(ctx, pet.kind, { size: pet.size, t: t + seed, seed, flip: to < from, action: act });
    ctx.restore();
  }
}

// -------------------------------------------------------------- the dogs ---
/** Their size is how high they come, sitting: somebody grown is 24. */
export const DOGS = [
  { name: 'Biscuit', size: 10.4, does: 'Wants everybody to sit down in one place.' },
  { name: 'Domino', size: 11.6, does: 'Goes round all the doors before bed.' },
  { name: 'Crumb', size: 8, does: 'Small, and does not know it.' },
  { name: 'Bramble', size: 12.6, does: 'Likes to be leaned on.' },
];
// a second, along a floor; levels a second on the stair; how far behind a friend; how long at one thing; further than this and out of sight, they are simply there
const PACE = 25, CLIMB = 0.85, HEEL = 9, LONG = 46, FAR = 3;
const feetOn = (n) => (n - 1) * FLOOR_H + FEET, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const packs = new WeakMap(); // camera -> where the four are

/** What this one is after: a friend, or a place to lie down. */
function wish(state, crowd, i, slot, friends, places) {
  const night = state.clock.shift === NIGHT, k = roll(i * 13.7 + slot * 5.1 + 2);
  if ((!night && k < 0.62 && friends.length) || !places.length) return friends.length ? { friend: friends[(Math.floor(roll(slot * 3.3 + 1) * friends.length) + i * 7) % friends.length].id } : null;
  const list = places.filter((r) => (r.type === 'cafeteria') === (!night && k > 0.8)), room = (list.length ? list : places)[Math.floor(roll(i * 5.9 + slot * 2.3) * (list.length || places.length))];
  return { n: room.floor, type: room.type, x: clearOfStair(26 + roll(i * 3.1 + slot * 7.7) * (WORLD_W - 52)), nap: night || room.type !== 'cafeteria' };
}

function follow(state, cam) {
  const t = (cam.worldTime ?? cam.time) * 0.001, still = state.settings.reducedMotion;
  let pack = packs.get(cam);
  const went = pack ? t - pack.t : 0;
  if (pack && pack.state !== state) { if (went < 0 || went > 60 || state.clock.day < pack.day) pack = null; else pack.state = state; }
  if (!pack) packs.set(cam, (pack = { t, state, dogs: DOGS.map((d, i) => ({ i, n: 1, x: DOOR.at - 14 - i * 9, steps: null, up: false, act: 'idle', flip: false, slot: null, since: t, offX: 0, offY: 0, fresh: state.won.dogs !== state.clock.day })) })); // on the day they come they start at the Gate
  if (pack.t === t && pack.seen) return pack;
  pack.t = t; pack.day = state.clock.day; pack.seen = true;
  const crowd = cam.crowd, who = crowd ? [...crowd.who.values()].filter((w) => !w.away && !w.waits && w.alpha > 0.5 && w.goal) : [], kids = who.filter((w) => isChild(w.c) && w.c.age >= 3), friends = (kids.length ? kids : who).sort((a, b) => a.id - b.id);
  const places = Object.values(state.silo.rooms).filter((r) => (r.type === 'residences' || r.type === 'cafeteria') && isLit(state, r));
  const range = cam.visibleFloorRange(), seen = (n) => n >= range.from - 1 && n <= range.to + 1, dt = clamp(went, 0, 0.5);
  for (const d of pack.dogs) {
    const slot = Math.floor((t + d.i * 11) / LONG) * 4 + (state.clock.shift === NIGHT ? 1 : 0), gone = d.goal?.friend != null && !crowd?.who.has(d.goal.friend);
    if (d.slot !== slot || gone || (d.goal?.n && !places.some((r) => r.floor === d.goal.n))) { d.slot = slot; d.goal = wish(state, crowd, d.i, slot, friends, places); }
    const on = d.steps != null, up = d.up, was = placeOf(d), now = still || d.fresh, k = Math.exp(-dt * 7);
    d.offX *= k; d.offY *= k; d.fresh = false;
    if (move(d, crowd, dt, seen, now, t)) d.offX = d.offY = 0;
    else if (on !== (d.steps != null) || up !== d.up) { const is = placeOf(d); d.offX += was.x - is.x; d.offY += was.y - is.y; } // on to the first step, or round: a little at a time
  }
  return pack;
}

/** A step towards it: across the floor to the stair, along the stair, across the floor again. True if they were put there, unseen. */
function move(d, crowd, dt, seen, now, t) {
  const pal = d.goal?.friend != null ? crowd?.who.get(d.goal.friend) : null; d.pal = pal || null;
  if (!d.goal || (!pal && !d.goal.n)) { d.act = 'idle'; return; }
  const side = d.i % 2 ? 1 : -1, there = pal ? { n: pal.n, steps: pal.steps, x: clamp(pal.x + side * (HEEL + (d.i >> 1) * 5), 12, WORLD_W - 12) } : { n: d.goal.n, steps: null, x: d.goal.x };
  const at = d.steps ?? d.n, to = there.steps != null ? there.steps + (pal.up ? 0.16 : -0.16) : there.n, x = there.steps == null ? clearOfStair(there.x) : MID;
  if (now || (Math.abs(to - at) > FAR && !seen(Math.round(at)) && !seen(Math.round(to)))) { d.n = there.n; d.steps = null; d.x = there.steps == null ? x : clearOfStair(MID + side * 20); rest(d, t, now); return true; }
  if (d.steps != null || (Math.abs(to - at) > 0.3 && Math.abs(d.x - MID) < 1)) { // on the stair, or stepping on to it
    const far = to - at, go = Math.sign(far) * Math.min(Math.abs(far), CLIMB * dt * (Math.abs(far) > 1.5 ? 1.25 : 1));
    if (Math.abs(far) > 0.02) d.up = far < 0;
    d.steps = at + go; d.act = Math.abs(far) > 0.03 ? 'walk' : 'stand'; d.since = t;
    if (there.steps == null && Math.abs(to - d.steps) < 0.01) { d.n = there.n; d.steps = null; d.x = MID; }
    return;
  }
  const goal = Math.abs(to - at) > 0.3 ? MID : x, far = goal - d.x;
  if (Math.abs(far) < (goal === MID ? 0.6 : d.act === 'walk' ? 0.8 : 7)) { if (goal === MID) d.x = MID; else rest(d, t); return; } // a friend may move a little before it gets up
  d.x += Math.sign(far) * Math.min(Math.abs(far), PACE * dt * (Math.abs(far) > 40 ? 1.3 : 1)); d.act = 'walk'; d.flip = far < 0; d.since = t;
}
/** Where it wanted to be: up on its feet for a moment, then it sits, and lies down where it means to stay. */
function rest(d, t, now = false) {
  const long = now ? 99 : t - d.since, tired = d.goal?.nap || d.pal?.goal?.why === 'bed';
  if (d.pal && long > 0.4) d.flip = d.pal.x < d.x;
  d.act = tired && long > 5 ? 'sleep' : long < 1.2 ? 'stand' : 'idle';
}
/** Where one is on the glass: on the steps they go round the pole, as everybody does. */
function placeOf(d) {
  if (d.steps == null) return { x: d.x + d.offX, y: feetOn(d.n) - 0.4 - (d.i % 2) * 1.6 + d.offY, flip: d.flip, stair: Math.abs(d.x - MID) < stairWidth / 2 + 6 && d.act === 'walk', behind: false };
  const drop = d.steps * FLOOR_H - (FLOOR_H - FEET), a = -(drop / FLOOR_H) * Math.PI * 2 - Math.PI / 2, r = C.radius[d.up ? 0 : 1];
  return { x: MID + Math.cos(a) * r + d.offX, y: drop - Math.sin(a) * 1.5 + d.offY, flip: (Math.sin(a) > 0) === d.up, stair: true, behind: Math.sin(a) > 0.1 };
}

export function drawDogs(ctx, state, cam, only = null) {
  if (!state?.won?.dogs) return;
  const { dogs } = follow(state, cam), range = cam.visibleFloorRange(), t = state.settings.reducedMotion ? 0 : (cam.worldTime ?? cam.time) * 0.001;
  if (cam.scale * (cam.dpr || 1) < 0.9) return; // they would be a dot
  for (const d of dogs) {
    const p = placeOf(d), n = Math.round(d.steps ?? d.n);
    if (n < range.from - 1 || n > range.to + 1 || (only && p.stair !== (only === 'stair'))) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    drawAnimal(ctx, 'dog', { size: DOGS[d.i].size * (p.stair && d.steps != null ? C.stairSize : 1), t: t + d.i * 2.3, seed: d.i, flip: p.flip, action: d.act, shadow: d.steps == null });
    ctx.restore();
    if (p.behind) drawPole(ctx, state, p.y); // round the back of it
  }
}

/** The dog under a finger. */
export function dogAt(state, x, y, cam) {
  if (!state?.won?.dogs) return null;
  let best = null, near = 11;
  for (const d of follow(state, cam).dogs) { const p = placeOf(d), far = Math.hypot(p.x - x, p.y - DOGS[d.i].size * 0.45 - y); if (far < near) { near = far; best = d; } }
  if (!best) return null;
  const { name, does } = DOGS[best.i], pal = best.pal?.c.firstName;
  return { name, line: best.act === 'sleep' ? 'Asleep. Best left alone.' : pal ? `Goes wherever ${pal} goes today.` : best.goal?.type === 'cafeteria' ? 'Waiting for somebody to drop something.' : does };
}
