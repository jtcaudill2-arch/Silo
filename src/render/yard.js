/**
 * yard.js: whoever waits outside, on the ground before the big door.
 *
 * They come walking up with their bags and stand there, families close together,
 * for as long as they wait. When the doors open they go in one after another and
 * down to their beds, and the glass goes with the first of them. If they are not
 * let in they walk on.
 *
 * Like crowd.js this is a memory of the picture: it lives on the camera and is
 * never saved. In the silo itself crowd.js has them, from the moment they are
 * through the door.
 *
 *   waitsOutside(state)    the group that stands there, or null
 *   stepYard(state, cam)   once a frame: who has come, who has gone
 *   drawYard(...)          all of them
 *   goIn(cam, people)      the doors are open: person id -> seconds until they are through
 *   doorHeld(cam)          is it open for them?
 *   rideIn, stepRide       the glass goes with one of them to their new home
 */
import { BAL } from '../config/balance.js';
import { families } from '../sim/groups.js';
import { isChild } from '../sim/people.js';
import { raidToday } from '../sim/raids.js';
import { floorOf } from './decks.js';
import { lookOf } from './look.js';
import { drawBag } from './person.js';
import { paintPerson } from './people.js';

const R = BAL.render, G = R.growing, MID = R.floorWidth / 2;
/** World units: how far from the door the first of them stands, from one to the next, a child, between families, and how far behind the front row the other one is. */
const LINE = { from: 36, next: 10.5, child: 8.5, family: 7, back: 4.5 };
/** World units a second, and how far off they are first and last seen; seconds from one to the next through the door, and between families; and how long the door takes. */
const WALK = { speed: 34, far: 175, apart: 0.42, family: 0.8, opens: 0.45 };
/** How near the glass is, how far across: between the two doors, and how far down it the ground comes; how long it stays once they are home, and when it gives up, in ms. */
const RIDE = { zoom: 1.6, x: 158, at: 0.44, stays: 2400, most: 32000 };

/** Whoever came by train is in the hall, up from the platform. And nobody is left standing outside with raiders on the way. */
export const waitsOutside = (state) => (state.group && state.group.from !== 'train' && !raidToday(state) ? state.group : null);

/** Everybody's place: families side by side, in two rows once there are more than a few. A baby is in somebody's arms. */
function placesOf(people) {
  const rows = people.length > 6 ? [LINE.from, LINE.from + 5] : [LINE.from], out = [];
  families(people).forEach((who, f) => {
    const row = rows.indexOf(Math.min(...rows)), small = who.filter((p) => p.age < G.stands);
    who.filter((p) => !small.includes(p)).forEach((p, i) => {
      const wide = isChild(p) ? LINE.child : LINE.next;
      out.push({ p, x: MID + rows[row] + wide / 2, y: -row * LINE.back, lead: !i, carries: i ? [] : small, flip: i % 2 === 0, f });
      rows[row] += wide;
    });
    rows[row] += LINE.family;
  });
  return out;
}

/** Where somebody has got to: {x, there}. */
function whereIs(e, now) {
  const far = Math.max(0, now - e.at) * WALK.speed, left = Math.abs(e.to - e.from);
  return far >= left ? { x: e.to, there: true } : { x: e.from + Math.sign(e.to - e.from) * far, there: false };
}
const goes = (e, now, to, end, at = now) => { e.from = whereIs(e, now).x; e.at = at; e.to = to; e.end = end; };

export function stepYard(state, cam) {
  const crowd = cam.crowd, now = crowd?.now;
  if (!crowd) return;
  const fresh = !cam.yard || cam.yard.state !== state || now < cam.yard.now, yard = fresh ? (cam.yard = { state, rev: null, all: [], open: 0 }) : cam.yard;
  yard.now = now;
  if (yard.rev === state.rev) return;
  yard.rev = state.rev;
  const group = waitsOutside(state), here = new Set((group?.people || []).map((p) => p.id)), still = state.settings.reducedMotion;
  yard.all = yard.all.filter((e) => e.end === 'stands' || !(still || whereIs(e, now).there));
  const away = yard.all.filter((e) => e.end === 'stands' && !here.has(e.p.id));
  if (away.some((e) => state.people[e.p.id] || state.group?.people.some((p) => p.id === e.p.id))) goIn(cam, away.map((e) => e.p));
  else for (const e of away) goes(e, now, MID + WALK.far, 'off', now + e.f * 0.3);
  if (!group || yard.all.some((e) => here.has(e.p.id))) return;
  // Behind a squad that is on its way home, if they came with one.
  const behind = crowd.outside.filter((p) => !p.out).length, side = crowd.outside.at(-1)?.side ?? 1;
  for (const e of placesOf(group.people)) yard.all.push({ ...e, from: fresh || still ? e.x : MID + side * WALK.far, to: e.x, at: now + (behind + e.f) * 0.5, end: 'stands' });
}

export function goIn(cam, people) {
  const yard = cam.yard, out = new Map();
  if (!yard) return out;
  const now = yard.now, ids = new Set(people.map((p) => p.id)), who = yard.all.filter((e) => e.end === 'stands' && ids.has(e.p.id)), order = [...new Set(who.sort((a, b) => a.x - b.x).map((e) => e.f))];
  let last = 0, family = null;
  for (const e of who.sort((a, b) => order.indexOf(a.f) - order.indexOf(b.f) || a.x - b.x)) {
    const takes = Math.abs(whereIs(e, now).x - MID) / WALK.speed;
    last = Math.max(last + (family == null || family === e.f ? WALK.apart : WALK.family), WALK.opens + takes); family = e.f;
    goes(e, now, MID, 'in', now + last - takes);
    for (const p of [e.p, ...e.carries]) out.set(p.id, yard.state.settings.reducedMotion ? 0 : last);
  }
  yard.open = now + last + WALK.opens; cam.crowd.greets = yard.open + 3;
  return out;
}
export const doorHeld = (cam) => !!cam.yard && !cam.yard.state.settings.reducedMotion && cam.yard.now < cam.yard.open;

/** What somebody does while they wait. Now and then one of them waves. */
const doing = (e, i, t) => (e.carries.length ? 'cradle' : isChild(e.p) ? (Math.floor(t / 5 + i) % 4 === 1 ? 'cheer' : 'idle') : (Math.floor(t / 4) * 7 + 3) % 11 === i % 11 ? 'wave' : i % 3 === 1 ? 'talk' : 'idle');

/** `y`: where the ground is. */
export function drawYard(ctx, state, cam, y) {
  const yard = cam.yard;
  if (!yard?.all.length || cam.camY > 0) return;
  const k = cam.scale * (cam.dpr || 1), { now } = yard, still = state.settings.reducedMotion, t = still ? 0 : now;
  yard.all.map((e, i) => ({ e, i, at: still ? { x: e.to, there: true } : whereIs(e, now) })).sort((a, b) => a.e.y - b.e.y).forEach(({ e, i, at }) => {
    if (e.end !== 'stands' && at.there) return;
    const off = Math.abs(at.x - MID), walks = !at.there && now >= e.at, waits = e.end === 'stands' && at.there;
    if (!waits && !walks && e.end === 'stands') return; // not in sight yet
    ctx.save(); ctx.translate(at.x, y + e.y);
    ctx.globalAlpha = Math.max(0, Math.min(1, e.end === 'in' ? off / 7 : (WALK.far - off) / 30));
    if (e.lead && !walks) { ctx.translate(-5.4, 0.4); drawBag(ctx, R.personHeight); ctx.translate(5.4, -0.4); }
    paintPerson(ctx, { look: lookOf(e.p), role: 'resident', action: walks ? (e.carries.length ? 'cradle' : isChild(e.p) ? 'walk' : 'lug') : doing(e, i, t), seed: i, size: R.personHeight, flip: walks ? e.to < e.from : e.flip, phase: walks ? (off / R.crowd.stride + (i % 7) / 7) % 1 : undefined, t }, k);
    ctx.restore();
  });
}

// ------------------------------------------------------------- the way down ---

/** Close up on the big door, and then down the stair with whoever goes first. `who`: those who have just come in. Anything a finger does ends it. */
export function rideIn(cam, state, who) {
  const first = who.filter((p) => p.age >= G.stands).sort((a, b) => (cam.crowd?.starts.get(a.id)?.wait ?? 0) - (cam.crowd?.starts.get(b.id)?.wait ?? 0))[0], home = Number(state.people[first?.id]?.home);
  if (!home || state.settings.reducedMotion) { cam.focusFloor(1, false, BAL.feel.levelAt); return; }
  const box = cam.canvas.getBoundingClientRect();
  cam.ride = { id: first.id, home, with: who.filter((p) => state.people[p.id]?.home === String(home) && (p.id === first.id || p.bonds[first.id])).map((p) => p.id), began: performance.now(), until: cam.time + RIDE.most, y: null, there: 0 };
  cam.zoomTo(RIDE.zoom, { x: RIDE.x, y: -6 }, [box.left + cam.w / 2, box.top + cam.h * RIDE.at]);
}
/** Once a frame. Returns whoever has just got home, for a heart over them. */
export function stepRide(cam) {
  const r = cam.ride;
  if (!r || cam.glide) return null;
  const w = cam.crowd?.who.get(r.id);
  if (!w || cam.upAt > r.began || cam.carry || cam.under || cam.time > r.until || (r.y != null && Math.abs(cam.targetY - r.y) > 0.01)) { cam.ride = null; return null; } // the player has gone on to something else
  if (r.there) { if (cam.time - r.there > RIDE.stays) { cam.ride = null; cam.stepBackTo(r.home, BAL.feel.levelAt); } return null; }
  if (w.n > 1 || w.steps != null) { cam.targetY = cam.clampCamera(w.y - cam.viewWorldH() * RIDE.at); cam.targetX ??= cam.camX === MID ? null : MID; }
  r.y = cam.targetY;
  if (!w.still || w.steps != null || floorOf(w.n) !== r.home) return null;
  r.there = cam.time;
  return r.with;
}
