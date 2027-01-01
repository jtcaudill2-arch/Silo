/**
 * places.js: what goes on in the places you win, beside the people in them.
 *
 * The light that comes off the water of a Pool, and the water over whoever is
 * in it. Petals in the Orchard. In the Armory what you own, on its racks. On
 * the table of the Laboratory what is being worked out. And the train.
 *
 * Drawn with the place: 'back' after its picture and before the people, 'front'
 * after whatever stands before them. The pictures are laid out in units of the
 * place's own picture, as tools/art3d/extras.py made them. Upstairs each lies on
 * the other side of the stair, as everything does there, and no train goes by.
 */
import { BAL } from '../config/balance.js';
import { SILOS } from '../data/silos.js';
import { getTreasure } from '../data/treasures.js';
import { drawIcon } from '../ui/icons.js';
import { shine } from './life.js';
import { emit, rnd } from './fx.js';
import { topOf, isUp, across } from './decks.js';
import { waterOn } from './spots.js';
import { trainAt, TUNNELS } from './train.js';
import * as art from './art.js';

const headless = typeof document === 'undefined';
const PARTS = { pool: { back: poolLight, front: poolWater }, orchard: { front: petals }, armory: { back: racks }, laboratory: { back: table }, station: { back: station } };
/** `q`: the storey. `far`: device pixels to a unit, when all of it is on the glass, or 0. */
export function drawInUse(ctx, state, cam, room, q, part, far) {
  const make = !headless && PARTS[room.type]?.[part];
  if (!make || (room.type === 'station' && isUp(q))) return;
  ctx.save(); make(ctx, state, cam, room, topOf(q) + BAL.render.roomTop, state.settings.reducedMotion ? 0 : (cam.worldTime ?? cam.time) * 0.001, far, q); ctx.restore();
}
const loose = (name, w, h, far, wash) => art.fitted(name, w, h, far || 12, wash);

// ------------------------------------------------------------------ the Pool ---

let net = null;
/** Light through moving water, as it falls on a wall: a net of bright threads. Made once. */
function threads() {
  if (net) return net;
  const w = 320, h = 96, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), all = g.createImageData(w, h), turn = (Math.PI * 2) / w;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let x = i * turn * 5, y = j * turn * 7, v = 0; // comes round again at the sides
    for (const [a, b] of [[1.1, 0.7], [0.8, 2.3], [0.6, 4.1]]) { const nx = x + a * Math.sin(y * 1.3 + b), ny = y + a * Math.sin(i * turn * 5 + nx * 0 + b * 2); v += Math.abs(Math.sin(nx) + Math.cos(ny * 1.1)); x = nx + 1.7; y = ny + 0.9; }
    const k = Math.max(0, 1 - v / 1.7), a = k * k * 255;
    all.data.set([236, 255, 250, a], (j * w + i) * 4);
  }
  g.putImageData(all, 0, 0);
  return (net = c);
}
/** Two of them over each other, going different ways, in a frame `w` by `h`. */
function dapple(ctx, x, y, w, h, t, alpha, big = 1) {
  const p = threads(), tall = 34 * big, wide = 113 * big;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha;
  for (const [vx, up, of] of [[2.6, 1.7, 0], [-1.9, 1.1, 41]]) {
    const from = ((((t * vx + of) % wide) + wide) % wide) - wide, top = y - (tall - h) / 2 - 2 + Math.sin(t * 0.5 * up + of) * 1.8;
    for (let q = from; q < w; q += wide) ctx.drawImage(p, x + q, top, wide, tall);
  }
  ctx.restore();
}
function poolLight(ctx, state, cam, room, y, t, far, q) {
  const breath = 0.8 + 0.2 * Math.sin(t * 0.7), { from, to, top } = waterOn(q);
  dapple(ctx, from - 11, y, 171, 13, t, 0.42 * breath, 1); // the ceiling and the top of the wall
  dapple(ctx, from - 11, y + 13, 171, top - 13, t + 9, 0.24 * breath, 1.2);
  shine(ctx, (from + to) / 2, y + 20, 90, '#7fe6e0', 0.1 * breath, 26);
}
/** Over whoever is in it: more of the light, a line of foam where it meets them, and what a slide throws up. */
function poolWater(ctx, state, cam, room, y, t, far, q) {
  const { from, to } = waterOn(q), top = y + waterOn(q).top;
  dapple(ctx, from, top, to - from, 11.4, t * 1.3, 0.34, 0.8);
  ctx.globalCompositeOperation = 'source-over';
  const wave = (x) => top + Math.sin(x * 0.32 + t * 2.3) * 0.34 + Math.sin(x * 0.13 - t * 1.4) * 0.34;
  ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(244,255,253,.85)'; ctx.beginPath();
  for (let x = from; x <= to; x += 2.5) ctx.lineTo(x, wave(x));
  ctx.stroke();
  for (const p of cam.people || []) {
    if (p.w?.n !== q || p.w.steps != null || p.x < from - 4 || p.x > to + 4) continue;
    if (p.w.splash) { p.w.splash = false; if (t) spray(p.x, top, 26); }
    if (p.y < y + 38 && !p.under) continue; // on the edge, the ladder or the slide
    const beat = t ? (t * 1.2 + p.c.id * 0.37) % 1 : 0.4, x = p.x;
    ctx.fillStyle = 'rgba(244,255,253,.8)'; ctx.beginPath(); ctx.ellipse(x, wave(x), 4.6, 0.75, 0, 0, 7); ctx.fill();
    ctx.lineWidth = 0.45; ctx.strokeStyle = `rgba(244,255,253,${0.7 * (1 - beat)})`; ctx.beginPath(); ctx.ellipse(x, wave(x) + 0.5, 5 + beat * 7, 0.8 + beat * 1.1, 0, 0, 7); ctx.stroke();
    if (t && p.pose === 'splash' && rnd() < 0.14) spray(x + (p.flip ? -6 : 6), top, 3, p.flip ? -1 : 1);
    if (t && p.pose === 'swim' && rnd() < 0.05) spray(x + (p.flip ? -5 : 5), top, 1);
  }
  if (t && room.rank > 1 && rnd() < 0.5) emit(isUp(q) ? across(156) : 156, y + 27.6, rnd() * 14 - 7, -15 - rnd() * 6, 620, '#d9f7ff', 0.5, 62); // the whale
}
function spray(x, y, n, way = 0) { for (let i = 0; i < n; i++) emit(x + rnd() * 6 - 3, y, (rnd() - 0.5) * 34 + way * 16, -14 - rnd() * (n > 9 ? 34 : 14), 420 + rnd() * 320, i % 3 ? '#e4fbff' : '#a9e6f2', 0.6 + rnd() * 0.5, 92); }

// --------------------------------------------------------------- the Orchard ---

/** A petal lets go now and then, and takes its time. */
function petals(ctx, state, cam, room, y, t) {
  if (t && rnd() < 0.05) emit(20 + rnd() * 340, y + 8 + rnd() * 8, 3 + rnd() * 5, 5 + rnd() * 4, 4200, rnd() < 0.5 ? '#ffd9e4' : '#fff3ea', 0.75, 0);
}

// ---------------------------------------------------------------- the Armory ---

const GUN = [17, 6], RACKS = [['rifles', 12], ['magnetic', 17], ['autoguns', 23]], RACK_X = [67.2, 84, 100.8];
/** Everything you own, whoever carries it just now: a place on the rack for each set, up to three. Upstairs hang what there are more of. */
function racks(ctx, state, cam, room, y, t, far, q) {
  if (isUp(q)) ctx.translate(across(0), 0);
  const put = (name, x, top, w, h) => { const p = loose(name, w, h, far); if (p) ctx.drawImage(p, x - w / 2, y + top, w, h); }, own = (set) => Math.max(0, (state.sets[set] || 0) - (isUp(q) ? 3 : 0));
  for (const [set, top] of RACKS) RACK_X.slice(0, own(set)).forEach((x) => put(`rack_${set}`, x, top, ...GUN));
  [137, 149.2].slice(0, own('armor')).forEach((x) => put(state.won.plate ? 'rack_plate' : 'rack_armor', x, 11, 13, 15));
  [29.8, 37, 44.2].slice(0, own('bag')).forEach((x) => put(state.won.bags ? 'rack_bags' : 'rack_bag', x, 17, state.won.bags ? 10 : 9, 8));
  if (own('magnetic')) for (const x of RACK_X.slice(0, own('magnetic'))) shine(ctx, x, y + 20, 7, '#7fd0ff', 0.2 + 0.08 * Math.sin(t * 2.2 + x));
}

// ------------------------------------------------------------ the Laboratory ---

const TABLE = [95.1, 31.3];
/** What a friend has, in pieces on the table. Nearly done it is nearly whole, and lies still. */
function table(ctx, state, cam, room, y, t, far, q) {
  if (isUp(q)) return; // there is one of it
  const s = state.study, what = s && getTreasure(SILOS.find((q) => q.id === s.silo)?.treasure);
  if (!what) return;
  const [x, base] = [TABLE[0], y + TABLE[1]], beat = 0.5 + 0.5 * Math.sin(t * 1.7), up = t ? Math.sin(t * 1.3) * 0.7 : 0;
  shine(ctx, x, base - 7, 17, '#8fe0ff', 0.4 + 0.16 * beat, 13);
  ctx.fillStyle = 'rgba(120,220,255,.2)'; ctx.beginPath(); ctx.moveTo(x - 4, base); ctx.lineTo(x - 11, base - 16); ctx.lineTo(x + 11, base - 16); ctx.lineTo(x + 4, base); ctx.fill();
  const gun = { rifles: 'rack_rifles', magnetic: 'rack_magnetic', autoguns: 'rack_autoguns' }[what.id], gear = { plate: ['rack_plate', 11, 12.7], bags: ['rack_bags', 13, 10.4] }[what.id];
  const [name, w, h] = gun ? [gun, 22, 7.8] : gear || [null, 12, 12], p = name && loose(name, w, h, far);
  if (p) ctx.drawImage(p, x - w / 2, base - 8.4 - h / 2 + up, w, h); else drawIcon(ctx, what.pic, x - 6, base - 14.6 + up, 12);
  // A line of light goes over it, down and up again.
  const line = base - 15 + (t ? (1 - Math.cos(t * 1.1)) * 0.5 : 0.5) * 13;
  ctx.fillStyle = 'rgba(190,245,255,.85)'; ctx.fillRect(x - 11, line, 22, 0.5); shine(ctx, x, line, 13, '#9fe8ff', 0.4, 2.4);
}

// --------------------------------------------------------------- the Station ---

const TRAIN = { w: 150, h: 30, y: 10.3, rail: 39.3 }, FRONT = [14, 0, 356, 43], WINDOWS = 21; // its size, how far down its top and its wheels are, what stands on the platform, and how high its windows are
/** The train behind the platform, and its lamps before it. */
function station(ctx, state, cam, room, y, t, far) {
  const crowd = cam.crowd, at = !crowd || (cam.blackout && !cam.blackout.has(room.floor)) ? null : !t ? (crowd.train && crowd.train.n === room.floor && crowd.now - crowd.train.at < 30 ? { x: 209, v: 0, stands: true } : null) : trainAt(crowd.now, crowd.train?.n === room.floor ? crowd.train : null);
  if (!at) return;
  const [from, to] = TUNNELS, eye = at.x + TRAIN.w, low = y + 31, beat = t ? 0.94 + 0.06 * Math.sin(t * 31) : 1;
  if (at.hum != null) { // first there is only a light in the tunnel, and it grows
    const k = at.hum * at.hum;
    shine(ctx, from + 2, y + 26, 10 + 34 * k, '#ffe2a0', 0.9 * k * beat); shine(ctx, from + 30, y + 39, 20 + 60 * k, '#ffd27a', 0.6 * k * beat, 6);
    return;
  }
  const p = loose('train', TRAIN.w, TRAIN.h, far), rock = at.v > 0.05 && t ? Math.sin(t * 23) * 0.16 * at.v : 0;
  ctx.save(); ctx.beginPath(); ctx.rect(from, y, to - from, 44); ctx.clip();
  if (p) ctx.drawImage(p, at.x, y + TRAIN.y + rock, TRAIN.w, TRAIN.h);
  if (at.v > 0.25) { ctx.globalAlpha = Math.min(0.5, at.v * 0.5); ctx.fillStyle = '#fff0c4'; for (let i = 0; i < 5; i++) { const x = at.x + 8 + i * 24; ctx.fillRect(x - 40 * at.v, y + WINDOWS + (i % 2), 40 * at.v, 0.5); } ctx.globalAlpha = 1; } // its windows draw a line behind them
  shine(ctx, at.x + 66, y + WINDOWS, 78, '#ffd890', 0.2, 15); // what comes out of them
  ctx.restore();
  // Its lamps: what they fall on, and themselves.
  if (eye < to + 8) {
    ctx.save(); ctx.beginPath(); ctx.rect(from, y, to - from, 44); ctx.clip();
    for (const [d, r, ry, a] of [[16, 26, 7, 0.55], [38, 40, 12, 0.4], [66, 58, 18, 0.3]]) shine(ctx, eye + d, low - d * 0.06, r, '#ffe9b0', a * beat, ry); // wider and thinner the further it goes
    ctx.restore();
    shine(ctx, Math.min(eye, to), low, 15, '#fff0c0', 0.95 * beat); shine(ctx, Math.min(eye + 16, to), y + 40, 34, '#ffd27a', 0.5 * beat, 5);
  }
  if (t) {
    if (at.brakes) for (const w of [18, 60, 102, 138]) if (rnd() < 0.4 && at.x + w > from) emit(at.x + w, y + TRAIN.rail, 20 + rnd() * 34, -4 - rnd() * 14, 260 + rnd() * 240, rnd() < 0.5 ? '#ffd070' : '#ffb04a', 0.6, 130, 'spark');
    if (at.stands && rnd() < 0.22) emit(at.x + [30, 72, 114, 144][Math.floor(rnd() * 4)], y + 38, rnd() * 12 - 6, -5 - rnd() * 4, 1300, '#f2ece0', 2.2, -1, 'puff');
    if (at.v > 0.3 && rnd() < 0.3) emit(at.x + rnd() * 60, y + 40, -10 * at.v, -4, 700, '#8c7a6c', 1.6, 0, 'puff');
  }
  const front = loose(`station_front_${art.finish(room.rank)}`, FRONT[2], FRONT[3], far);
  if (front) ctx.drawImage(front, FRONT[0], y + FRONT[1], FRONT[2], FRONT[3]);
}
