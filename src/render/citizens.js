/**
 * citizens.js: everybody on the glass, drawn, and found again under a finger.
 *
 * dayplan.js says where people want to be, crowd.js walks them there, acts.js
 * says what they are doing. This turns whoever is on the glass into a list, and
 * draws the list.
 */
import { BAL } from '../config/balance.js';
import { squads } from '../sim/fights.js';
import { gearOf } from '../sim/gear.js';
import { gunOf } from '../data/treasures.js';
import { atDoor, lamps } from '../sim/lives.js';
import { drawPole } from './floors.js';
import { walkNow } from './walk.js';
import { stepMoments, jumping } from './comings.js';
import { stepYard, drawYard, doorHeld } from './yard.js';
import { lookOf } from './look.js';
import { paintPerson, newFrame } from './people.js';
import { drawBag } from './person.js';
import { condition } from './roles.js';
import { floorOf, mainOf, yOf, topOf } from './decks.js';
import { clearOfStair, FEET, waterOn } from './spots.js';
import { follow, OUTSIDE } from './crowd.js';
import { poseOf, clothesOf, doingNow, BY_HAND } from './acts.js';
import * as creatures from './creatures.js';
import { drawIcon } from '../ui/icons.js';
import { puff, shine } from './life.js';
import { kept } from './lit.js';
import { cutting } from './dayplan.js';

export { doingNow };

const R = BAL.render, { floorWidth: WORLD_W } = R, MID = WORLD_W / 2;
/** On the landing, somebody is in front of the stair, not behind it. */
const LANDING = R.stairWidth / 2 + 6;

/** What each squad carries: barracks id -> {gun, wear}. */
const armed = kept((state) => new Map(squads(state).map((q) => [q.id, { gun: gunOf(q.gun), wear: gearOf(state, q.id).shown }])));

/**
 * Whoever is waiting to be let in, one of the few. They are not one of ours
 * yet: `door` says so, and it is on what a tap gets back.
 */
let caller = { key: '', who: null };
function atTheDoor(state) {
  if (!state.door) return null;
  const key = `${state.meta.seed}:${state.door.id}:${state.nextPerson}`;
  if (caller.key !== key) caller = { key, who: { ...atDoor(state).person, door: true } };
  return caller.who;
}

/** Up at a top bunk there is no room to stand: whoever climbs in or out is only seen from where their head is under the ceiling. */
const headroom = (w) => (!w.still && w.steps == null ? Math.max(w.y, topOf(w.n) + R.roomTop + R.personHeight * 1.12) : w.y);

/** Raiders inside: these go on as they are. */
const HELD = new Set(['sleep', 'injured', 'cradle', 'sit', 'dine', 'chat', 'swim', 'splash', 'climb', 'haul', 'ask', 'guard']);

/** How far down somebody in the Pool goes, so that their head and shoulders are out of it, whatever size they are. */
const sunk = (w) => w.dip * Math.max(-4, topOf(w.n) + R.roomTop + waterOn(w.n).top + R.personHeight * w.s * (lookOf(w.c).high || 1) * 0.64 - w.y);

/**
 * Everybody on the glass, and what each of them is doing. Kept apart from the
 * drawing so the answer can be looked at without a canvas. Each is {c, x, y, s,
 * pose, role, flip, phase, stair, behind, alpha, gun, wear, ball, bag, holds, w}: `c` is the
 * person, and `w` what crowd.js remembers of them.
 */
export function citizensInView(state, cam) {
  const crowd = follow(state, cam), { first: from, last: to } = cam.visibleFloorRange();
  if (crowd.list && crowd.list.from === from && crowd.list.to === to && crowd.list.at === cam.time) return crowd.list;
  const gone = state.settings.reducedMotion && walkNow(); // with less motion nobody is seen running: they have got away already
  const out = [], up = jumping(state, cam), t = (cam.worldTime ?? cam.time) * 0.001;
  for (const w of crowd.who.values()) {
    const n = w.steps ?? w.n;
    if (n < from - 1 || n > to + 1 || w.alpha <= 0.01 || w.away || w.wait > 0 && w.alpha < 1) continue;
    if (gone && (w.n === 1 || gone.floors.includes(floorOf(w.n)))) continue;
    if (crowd.inside && w.n === 1 && w.still && w.goal?.why === 'guard') continue; // whoever kept watch is hurt, or has got away: nobody runs past a guard
    const act = poseOf(state, crowd, w), it = { c: w.c, w, x: w.x, y: headroom(w) + (w.dip > 0 ? sunk(w) : 0), s: w.s, pose: act.pose, phase: act.phase, flip: w.flip, alpha: w.alpha, role: clothesOf(state, w), stair: w.steps != null || (Math.abs(w.x - MID) < LANDING && !w.still), behind: w.steps != null && w.behind, ball: act.ball, bag: w.still && w.load === 'bag' && act.pose !== 'lug', holds: w.load === 'goods' ? w.holds : null };
    if (it.role === 'militia') Object.assign(it, armed(state).get(w.c.room));
    if (up.has(w.c.id) && w.still && !['sleep', 'injured'].includes(it.pose)) it.pose = 'cheer';
    if (w.dip > 0) it.under = true;
    if (crowd.inside && w.still && w.n <= crowd.deep && !HELD.has(it.pose)) { it.pose = 'listen'; it.ball = false; it.flip = w.x > MID; } // whoever they pass stops what they were doing and looks at the stair
    out.push(it);
  }
  const who = from <= 1 && !cam.blackout ? atTheDoor(state) : null;
  if (who) out.push({ c: who, x: R.door.at, y: FEET, s: 1, pose: !state.settings.reducedMotion && t % R.door.waveEvery < R.door.waveFor ? 'wave' : 'idle', flip: true, role: 'resident' });
  if (out.length > R.maxSpritesPerFrame) { // if it has to cost somebody, whoever the player is least looking at
    const middle = (cam.camY + cam.viewWorldH() / 2);
    out.sort((a, b) => Math.abs(a.y - middle) - Math.abs(b.y - middle)).length = R.maxSpritesPerFrame;
  }
  out.from = from; out.to = to; out.at = cam.time;
  return (crowd.list = out);
}

/** Once a frame, after everybody has been placed: what is over a head has its turn. */
export function stepComings(state, cam) {
  stepYard(state, cam);
  if (cam.moments.length || cam.ride) stepMoments(state, cam);
}

/**
 * A marker where each death nobody has seen yet happened. It waits: a death here
 * is a named person with a cause, and tapping it is how the player says they
 * have seen it. `c` is their line in state.graves.
 */
function deathMarks(state, from = 1, to = BAL.silo.totalFloors) {
  // Newest first, capped. Clearing one brings the next up.
  return state.graves.filter((g) => !g.seen).slice(-R.maxDeathMarks).reverse()
    .map((c) => ({ c, floor: c.floor || 1 })).filter((m) => m.floor >= from && m.floor <= to)
    .map((m) => ({ ...m, x: clearOfStair(WORLD_W * (((m.c.id % 4) + 0.5) / 4)), y: topOf(mainOf(m.floor)) + FEET }));
}

/** Whoever died of old age in the night: a lamp burns at their door for the day. In the same form. */
function doorLamps(state, from = 1, to = BAL.silo.totalFloors) {
  return lamps(state).filter((g) => g.floor >= from && g.floor <= to)
    .map((c) => ({ c, floor: c.floor, x: WORLD_W - R.doorLamp.end - (c.id % 3) * R.doorLamp.apart, y: topOf(mainOf(c.floor)) + FEET }));
}

/** The line in state.graves whose marker or lamp is under a tap, or null. Wider than it looks, for a thumb. */
export function graveAt(state, worldX, worldY) {
  const near = R.deathMarkTapRadius;
  let best = null, bestD = Infinity;
  for (const m of [...deathMarks(state), ...doorLamps(state)]) {
    const dx = Math.abs(worldX - m.x), dy = Math.abs(worldY - (m.y - 7));
    if (dx > near || dy > near) continue;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = m.c; }
  }
  return best;
}

/** Whoever is out on the open ground, on the way to the big door or from it, one after another. `y` is where their feet are. */
export function drawOutside(ctx, state, cam, y) {
  const crowd = cam.crowd;
  drawYard(ctx, state, cam, y);
  if (!crowd?.outside.length || cam.camY > 0) return;
  const k = cam.scale * (cam.dpr || 1), { far, speed } = OUTSIDE;
  for (const p of crowd.outside) {
    const off = Math.abs(crowd.now - p.at) * speed, militia = clothesOf(state, { c: p.c, back: true, goal: null }), it = militia === 'militia' ? armed(state).get(p.c.room) : null;
    if (off > far) continue; // not in sight yet
    ctx.save(); ctx.translate(MID + p.side * off, y - (p.c.id % 3)); ctx.globalAlpha = Math.max(0, Math.min(1, off / 9, (far - off) / 30));
    paintPerson(ctx, { look: lookOf(p.c), role: p.c.door ? 'resident' : militia, action: p.c.hurt ? 'injured' : BY_HAND[p.load] || 'walk', holds: p.holds, seed: p.c.id, size: R.personHeight, flip: p.out ? p.side < 0 : p.side > 0, phase: (off / R.crowd.stride + (p.c.id % 7) / 7) % 1, gun: it?.gun, wear: it?.wear, t: crowd.now }, k);
    ctx.restore();
  }
}
/** Is somebody on the doorstep, or are squads on their way through it, so that the big door is open for them? */
export const atHatch = (cam) => doorHeld(cam) || !!cam.crowd && (cam.crowd.leaves || cam.crowd.outside.some((p) => Math.abs(cam.crowd.now - p.at) * OUTSIDE.speed < 30));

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

/** How the crew gets down into a floor the stair does not reach yet: a hole in the one above it, and a ladder through both its storeys. */
function drawLadder(ctx, { floor, wide }) {
  const { wide: half, rung } = R.crowd.ladder, mid = R.floorWidth / 2, from = yOf(floor), low = topOf(mainOf(floor)), top = from - 5, foot = low + FEET;
  if (wide < R.crowd.crew.room / 2) return;
  ctx.fillStyle = '#1d131c';
  for (const y of [from, low]) ctx.fillRect(mid - half - 3, y - 3.4, half * 2 + 6, 5.4);
  for (const [ink, line] of [['#2b1a24', 2.2], ['#e58a3c', 1.1]]) {
    ctx.strokeStyle = ink; ctx.lineWidth = line; ctx.beginPath();
    for (const x of [mid - half, mid + half]) { ctx.moveTo(x, top); ctx.lineTo(x, foot); }
    for (let y = top + 2; y < foot - 1; y += rung) { ctx.moveTo(mid - half, y); ctx.lineTo(mid + half, y); }
    ctx.stroke();
  }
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
 * on the steps and the landings, which are drawn between the two; leave it out
 * for both.
 */
export function drawCitizens(ctx, state, cam, only = null) {
  const k = cam.scale * (cam.dpr || 1), t = state.settings.reducedMotion ? 0 : (cam.worldTime ?? cam.time) * 0.001;
  const lo = cam.xL == null ? -Infinity : cam.xL - 16, hi = lo + cam.w / cam.scale + 32;
  const seen = (cam.people || citizensInView(state, cam)).filter((p) => (!only || !!p.stair === (only === 'stair')) && p.x >= lo && p.x <= hi && p.c.id !== cam.carry?.id); // on the glass, and not in the player's hand
  const cut = only === 'rooms' ? null : cutting(state);
  if (cut) drawLadder(ctx, cut);
  newFrame(cam.time);
  seen.sort((a, b) => a.y - b.y); // whoever is nearer the glass is in front
  // The light first, so it falls behind everybody and never over a neighbour.
  for (const p of seen) if (p.c.legend) { ctx.save(); ctx.translate(p.x, p.y); glow(ctx, t, R.personHeight * p.s, (p.alpha ?? 1) * (p.c.door ? 1.3 : p.pose === 'sleep' ? 0.5 : 1), p.pose === 'sleep'); ctx.restore(); }
  for (const p of seen) {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.alpha < 1) ctx.globalAlpha = Math.max(0, p.alpha);
    if (p.under) { const floor = topOf(p.w.n + 1) - R.roomTop - p.y; ctx.beginPath(); ctx.rect(-40, -60, 80, 60 + floor); ctx.clip(); } // nobody's feet go through the bottom of it
    if (p.bag) { ctx.translate(p.flip ? 6 : -6, 0); drawBag(ctx, R.personHeight); ctx.translate(p.flip ? -6 : 6, 0); }
    paintPerson(ctx, { look: lookOf(p.c), role: p.role, action: p.pose, t, seed: p.c.id, size: R.personHeight * p.s, flip: p.flip, phase: p.phase, gun: p.gun, wear: p.wear, holds: p.holds, extra: condition(p.c), shadow: !p.behind && (!p.stair || p.w?.steps == null) }, k);
    if (p.ball) drawBall(ctx, p, t);
    if (p.c.door && p.c.legend) doorStar(ctx, t, R.personHeight * lookOf(p.c).tall);
    ctx.restore();
    if (p.behind) drawPole(ctx, state, p.y);
  }
  if (only === 'stair') return;
  // The dead over everybody: a mark somebody can stand in front of is one that cannot be tapped.
  const range = cam.visibleFloorRange(), marks = deathMarks(state, range.from, range.to);
  for (const m of marks) { ctx.save(); ctx.translate(m.x, m.y); creatures.drawGrave(ctx, { size: R.personHeight, seed: m.c.id, t }); ctx.restore(); }
  for (const m of doorLamps(state, range.from, range.to)) { ctx.save(); ctx.translate(m.x, m.y); creatures.drawDoorLamp(ctx, { size: R.doorLamp.size, seed: m.c.id, t }); ctx.restore(); }
}
