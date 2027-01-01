/**
 * walk.js: raiders who got in, seen running down the stair of our own silo.
 *
 * What they did is in the state already, all at once, before this begins. This
 * is only a picture of it, for about nine seconds, and it can be ended at any
 * moment. It writes nothing and decides nothing.
 *
 * The big door stands open. They come through it one after another and down the
 * stair, and our people run ahead of them. One or two turn off at each floor
 * they wrecked, and it is whole and lit until they get there: then it goes dark
 * with a crash. A moment later all of them are on their way up again with sacks
 * on their backs. The glass goes with them, and ends at the first broken floor.
 * With less motion it is three still pictures.
 *
 *   startWalk(plan, done)   plan: { who: enemy id, count, floors: [floors in the order they get to them], stop: the floor of a Sheriff who held them up, or null, silo: who sent them, or null }
 *                           `done` is called once, when it is over or was ended
 *   stopWalk()              a tap: end it now
 *   walkNow()               the plan while it runs, or null: canvas.js, floors.js and crowd.js ask this
 *   stepWalk(state, cam)    canvas.js, before a frame: how far it is, and where the glass goes
 *   drawWalk, drawWalkOver  canvas.js: them, with the people and in front of everything
 */
import { BAL } from '../config/balance.js';
import { drawFoe, foeLook } from './foes.js';
import { drawPole } from './floors.js';
import { spare } from './lit.js';
import { shine, puff } from './life.js';
import { emit, rnd } from './fx.js';
import { stepsAt } from './crowd.js';
import { roomOn } from '../sim/reckon.js';
import { floorOf, mainOf, inUseOf, yOf, heightOf, topOf } from './decks.js';
import { FEET } from './spots.js';
import { HOLE } from './gateHall.js';

const { floorHeight: FLOOR_H, floorWidth: WIDE, personHeight, roomTop: TOP } = BAL.render, MID = WIDE / 2;
const MOST = 9; // so many of them are drawn, however many there were
const T = { opens: 0.35, apart: 0.17, run: 122, down: 2.2, least: 3, most: 30, stays: 0.9, up: 1.75, leaves: 0.3, still: 2000, waits: 4000 }; // seconds, world units a second and storeys a second; and in ms how long a still picture stays, and how long it may stand still before it is given up
const POSTS = [72, 310, 128, 256, 40, 344, 100, 284, 226];

let now = null;

export const walkNow = () => now?.plan || null;
export function startWalk(plan, done) {
  stopWalk();
  const mine = (now = { plan: { floors: [], count: 3, stop: null, silo: null, ...plan }, done, at: null, t: 0, hit: new Set() });
  spare(plan.floors || []); // whole until they get there
  // The game was put away, or nothing is drawn: whoever waits for the end does not wait for ever.
  let seen = null;
  mine.late = setInterval(() => { if (mine.frames === seen) stopWalk(); seen = mine.frames; }, T.waits);
  mine.late.unref?.();
}
export function stopWalk() {
  const was = now;
  if (!was) return;
  now = null;
  clearInterval(was.late);
  spare([]);
  was.home?.(); // the glass goes to what they broke
  was.done?.();
}

/**
 * Who goes where and when, worked out once. Seconds from the beginning; `end` is
 * when the last of them is out. How deep anybody is, and `stop`, are in storeys,
 * as for everybody on the stair; `hits` is by floor. Where there are people on
 * both storeys of a place they turn off on both, one after another.
 */
export function timetable(plan, state) {
  const { count, floors } = plan, decks = (n) => { const r = roomOn(state, n); return r ? inUseOf(r) : [mainOf(n)]; }, stop = plan.stop ? decks(plan.stop).at(-1) : null;
  const aims = floors.length ? floors.map((n, i) => decks(n)[i % decks(n).length]) : [stop ? stop - 0.45 : 1], deepest = Math.max(...aims, stop ? stop - 0.45 : 0), n = Math.max(Math.min(count, MOST), Math.min(aims.length + (stop ? 1 : 0), MOST));
  const down = Math.max(T.least, Math.min(T.most, (deepest - 1) / T.down)), foes = [], hits = new Map(), toStair = (MID - HOLE.x) / T.run;
  let waits = 0; // one above the other on the stair, in front of the Sheriff
  for (let i = 0; i < n; i++) {
    const held = !!stop && (!floors.length || (i >= aims.length && (i - aims.length) % 2 === 0)), aim = held ? Math.max(1, stop - 0.45 - 0.28 * waits++) : aims[i % aims.length], comes = T.opens + i * T.apart, stair = comes + toStair, there = stair + (aim - 1) / down;
    const x = held ? MID : POSTS[(i * 2 + (aim | 0)) % POSTS.length], ready = there + Math.abs(x - MID) / T.run;
    foes.push({ i, aim, held, comes, stair, there, x, ready });
    const floor = floorOf(aim); if (!held && floors.length && !(hits.get(floor) <= there + 0.3)) hits.set(floor, there + 0.3);
  }
  // More floors than there are of them: the others break as somebody runs past.
  floors.slice(n).forEach((floor, k) => hits.set(floor, foes[k % n].stair + (mainOf(floor) - 1) / down + 0.3));
  // They leave together, when the last floor is down, and whoever is furthest from the door last.
  const turn = Math.max(...foes.map((f) => f.ready), ...hits.values(), 0) + T.stays, up = Math.max(T.least * 1.3, Math.min(T.most * 1.2, (deepest - 1) / T.up));
  for (const f of foes) { f.turns = turn - 0.5 * Math.min(1, (deepest - f.aim) / 6) + (f.i % 3) * 0.13; f.back = f.turns + Math.abs(f.x - MID) / T.run; f.top = f.back + (f.aim - 1) / up; f.out = f.top + toStair; }
  return { foes, hits, turn, down, up, deepest, stop, end: Math.max(...foes.map((f) => f.out)) + T.leaves };
}

/** One of them at `t`: {x, y, flip, action, phase, stair, behind, alpha} or null before and after. */
export function foeAt(f, t, table) {
  if (t < f.comes || t > f.out) return null;
  const run = (from, to, k, y, action) => ({ x: from + (to - from) * k, y, flip: to < from, action, along: Math.abs(to - from) * k, alpha: 1 }), lane = FEET - (f.i % 3) * 0.9, floor = topOf(f.aim) + lane;
  const share = (a, b) => Math.max(0, Math.min(1, (t - a) / Math.max(0.001, b - a)));
  if (t < f.stair) return { ...run(HOLE.x, MID, share(f.comes, f.stair), lane, 'rush'), alpha: Math.min(1, (t - f.comes) / 0.12) };
  if (t < f.there || (t >= f.back && t < f.top)) {
    const up = t >= f.back, k = up ? share(f.back, f.top) : share(f.stair, f.there), at = up ? f.aim + (1 - f.aim) * k : 1 + (f.aim - 1) * k, s = stepsAt(at, up);
    return { x: s.x, y: s.y, flip: s.flip, behind: s.behind, stair: true, action: up ? 'loot' : 'rush', along: Math.abs(at) * 62, alpha: 1 };
  }
  if (f.held && t < f.turns) { const s = stepsAt(f.aim, false); return { ...s, stair: true, action: 'fight', along: 0, alpha: 1 }; } // face to face with the Sheriff's people
  if (t < f.ready) return run(MID, f.x, share(f.there, f.ready), floor, 'rush');
  if (t < f.turns) return { x: f.x, y: floor, flip: f.x < MID, action: 'smash', along: 0, alpha: 1 };
  if (t < f.back) return run(f.x, MID, share(f.turns, f.back), floor, 'loot');
  return { ...run(MID, HOLE.x, share(f.top, f.out), lane, 'loot'), alpha: Math.min(1, (f.out - t) / 0.12) };
}

/** How far down the first of them is, in storeys: what the glass follows. */
function depthAt({ foes, turn, deepest, up }, t) {
  const downs = foes.map((f) => (t < f.stair ? 1 : t < f.there ? 1 + (f.aim - 1) * ((t - f.stair) / Math.max(0.001, f.there - f.stair)) : f.aim));
  if (t < turn) return Math.max(...downs);
  const last = Math.max(...foes.map((f) => f.back));
  return t < last ? deepest : Math.max(1, deepest - (t - last) * up);
}

/** The still pictures of somebody who wants less motion: coming in, at work, and gone with it. */
const stills = (w) => [T.opens + 1.05, Math.max(...w.foes.map((f) => f.ready)) + 0.3, Math.max(...w.foes.map((f) => f.top)) + 0.35];

export function stepWalk(state, cam) {
  if (!now) return false;
  const w = now, still = !!state.settings.reducedMotion;
  if (w.at == null) {
    w.at = w.was = cam.time; w.table = timetable(w.plan, state);
    w.home = () => { cam.focusFloor(w.plan.floors[0] || 1, still, BAL.feel.focusAt); };
    cam.endGlide(); cam.zoom = 1; cam.applyZoom(); cam.fling = cam.flingX = 0; cam.targetX = null; cam.pressed = null; cam.moments = [];
    w.y = cam.camY;
  }
  const gone = cam.time - w.at, shots = still && stills(w.table), n = Math.floor(gone / T.still);
  w.frames = (w.frames || 0) + 1;
  w.t = still ? shots[Math.min(n, shots.length - 1)] : gone / 1000;
  if (still ? n >= shots.length : w.t >= w.table.end) { stopWalk(); return false; }
  for (const [floor, at] of w.table.hits) if (w.t >= at && !w.hit.has(floor)) { w.hit.add(floor); w.last = at; spare(w.plan.floors.filter((q) => !w.hit.has(q))); if (!still) crash(floor, cam); }
  // The glass: the sky and the door first, then the first of them a third of the way down it.
  const view = cam.viewWorldH(), top = cam.clampCamera(-FLOOR_H * 2.6), aim = cam.clampCamera(Math.max(top, topOf(depthAt(w.table, w.t) + 0.5) - view * 0.42));
  const near = Math.min(0.9, 0.12 + Math.max(0, w.t - 1) * 0.05); // so much of the way in a sixtieth of a second
  w.y = still ? aim : w.y + (aim - w.y) * (1 - (1 - near) ** ((cam.time - w.was) / 16.7));
  w.was = cam.time;
  const shake = still || w.last == null ? 0 : Math.max(0, 1 - (w.t - w.last) / 0.45);
  cam.camY = cam.targetY = w.y + (shake ? Math.sin(w.t * 71) * 2.6 * shake * shake : 0);
  return true;
}

/** Bits of it, and sparks from the lamps. The dust is in drawWalkOver. */
function crash(floor, cam) {
  const y0 = yOf(floor) + TOP, high = heightOf(floor);
  if (y0 > cam.camY + cam.viewWorldH() + FLOOR_H || y0 < cam.camY - high) return;
  for (let y = y0; y < y0 + high - TOP; y += FLOOR_H) for (let i = 0; i < 30; i++) emit(34 + 58 * Math.floor(rnd() * 6), y + 6, rnd() * 110 - 55, -18 + rnd() * 46, 380 + rnd() * 480, i % 2 ? '#ffd070' : '#ff9a4a', 0.8, 150, 'spark');
  for (let i = 0; i < 18; i++) emit(20 + rnd() * (WIDE - 40), y0 + high - FLOOR_H + 12 + rnd() * 16, rnd() * 60 - 30, -30 - rnd() * 24, 700 + rnd() * 400, i % 2 ? '#74513a' : '#57484a', 1.4, 160);
}

/** Beside drawCitizens, and with the same `only`. */
export function drawWalk(ctx, state, cam, only) {
  if (!now?.table) return;
  const { plan, table, t } = now, dots = cam.scale * (cam.dpr || 1), still = !!state.settings.reducedMotion;
  if (only === 'rooms' && !still) comeIn(ctx, t, table);
  for (const f of table.foes) {
    const at = foeAt(f, t, table);
    if (!at || !!at.stair !== (only === 'stair')) continue;
    const smash = at.action === 'smash', beat = still ? 0 : t;
    ctx.save(); ctx.translate(at.x, at.y); ctx.globalAlpha = at.alpha;
    drawFoe(ctx, plan.who, f.i, { silo: plan.silo, size: personHeight, t: beat + f.i, action: smash ? (f.i % 2 ? 'fight' : 'hammer') : at.action, phase: smash || at.action === 'fight' ? undefined : (at.along / 27 + f.i * 0.31) % 1, flip: at.flip, dots, shadow: !at.behind });
    ctx.restore();
    if (at.behind) drawPole(ctx, state, at.y);
    if (smash && !still && rnd() < 0.05) emit(at.x + (at.flip ? -9 : 9), at.y - 12, (rnd() - 0.5) * 60, -10 - rnd() * 20, 420, '#ffd070', 0.7, 140, 'spark');
  }
}

/** The dust and the light that come in with them. The door itself stands open in gateHall.js. */
function comeIn(ctx, t, { end }) {
  const k = Math.min(1, t / T.opens, Math.max(0, (end - t) / 0.3)), { x, r } = HOLE, foot = TOP + HOLE.y + r;
  if (k <= 0) return;
  for (let i = 0; i < 3; i++) puff(ctx, x + Math.sin(t * 1.7 + i * 2) * 9, foot - 3 - i * 2, 11, '#d9a878', 0.3 * k);
  shine(ctx, x + 16, TOP + 43, 44 * k, '#ff9a5a', 0.5 * k, 8);
}

/** Over the floors and whoever is on them, and under the light and dust: the flash of a crash, and the red lamps wherever they are. */
export function drawWalkOver(ctx, state, cam) {
  if (!now?.table) return;
  const { plan, table, t } = now, still = !!state.settings.reducedMotion, beat = still ? 0.6 : 0.5 + 0.5 * Math.sin(t * 7), at = depthAt(table, t);
  for (const [floor, when] of table.hits) {
    const k = still ? 1 : (t - when) / 0.42, y0 = yOf(floor) + TOP, high = heightOf(floor), dust = (t - when) / 2.1;
    if (!still && dust > 0 && dust < 1) for (let y = y0; y < y0 + high - TOP; y += FLOOR_H) for (let i = 0; i < 15; i++) { // it bursts out along the floor and hangs in the air a while
      const seed = i * 2.399, r = 9 + 17 * Math.sqrt(dust) + 4 * Math.sin(seed * 3), x = 14 + (i / 14) * (WIDE - 28) + Math.sin(seed) * 16 * dust;
      puff(ctx, x, y + 40 - (8 + 13 * (0.5 + 0.5 * Math.sin(seed * 5))) * Math.sqrt(dust), r, i % 2 ? '#b39a84' : '#86716a', 0.62 * (1 - dust) ** 1.3);
    }
    if (k < 0 || k >= 1) continue;
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,196,120,${0.85 * (1 - k) ** 2})`; ctx.fillRect(0, y0, WIDE, high - 2 * TOP); ctx.globalCompositeOperation = 'source-over';
  }
  // In the dark all there is to see of them is what their torches show, or their eyes.
  const wild = !!foeLook(plan.who).beast;
  for (const f of table.foes) {
    const p = foeAt(f, t, table), n = p && Math.max(1, Math.ceil((p.y - TOP) / FLOOR_H)), lit = p && table.hits.get(floorOf(n));
    if (lit == null || t < lit) continue;
    const way = p.flip ? -1 : 1, y = p.y - 13, sway = still ? 0 : Math.sin(t * 9 + f.i * 2) * 5, reach = p.stair ? 24 : 62;
    if (wild) { shine(ctx, p.x + way * 5, p.y - 20, 15, '#ff5a30', 0.55); shine(ctx, p.x, p.y - 12, 26, '#7a5cff', 0.35); continue; }
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(p.x, 0, p.x + way * reach, 0); g.addColorStop(0, 'rgba(255,226,160,.5)'); g.addColorStop(1, 'rgba(255,226,160,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(p.x + way * 5, y - 1); ctx.lineTo(p.x + way * reach, y - 9 + sway); ctx.lineTo(p.x + way * reach, y + 13 + sway); ctx.lineTo(p.x + way * 5, y + 1); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    shine(ctx, p.x + way * 4, y, 22, '#ffd58a', 0.62);
  }
  for (const n of new Set([1, Math.round(at)])) for (const x of [54, 150, 234, 330]) shine(ctx, x, topOf(n) + 5, 40, '#ff3b24', 0.12 + 0.34 * beat, 26);
}
