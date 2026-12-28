/**
 * scene.js: everything that is not a room: the sky and the ruined city, the
 * ground and the bunker over the stair, the rock, the seal on the next level,
 * and the levels nobody has opened yet.
 *
 * The pictures come from tools/art3d/scenes. They are lit like noon and left
 * plain; the hour is washed over them here, on a page kept for each, and only
 * when the hour has moved on enough to see. y = 0 is the ceiling of level 1.
 */
import { BAL, TIME } from '../config/balance.js';
import { levelPlan } from '../data/levels.js';
import { SLOT_W, FLOOR_H, WORLD_W } from './canvas.js';
import { lastOpenFloor } from './floors.js';
import { digProgress, shiftFraction } from './lit.js';
import { threatKind, GARRISON } from './battleScene.js';
import { drawFigure, drawHead, OUTFITS } from './person.js';
import { drawCreature, CREATURES } from './creatures.js';
import { lookOf, mixHex } from './look.js';
import * as art from './art.js';

export const SKY_H = 150;           // world units of open air above level 1
const GROUND_H = 24;                // of which this much is soil and the silo's lid
const PITCH = 0.978, BACK = 2.08;   // the camera of the outdoor pictures: up, and away, to a unit of ten
const TAU = Math.PI * 2;
const { sin, cos, max, min, floor, abs, PI } = Math;

const headless = typeof document === 'undefined';
const surf = (w, h) => { const c = document.createElement('canvas'); c.width = max(1, Math.round(w)); c.height = max(1, Math.round(h)); return c; };
const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
const ease = (k) => k * k * (3 - 2 * k);
const mod = (a, n) => ((a % n) + n) % n;
/** A number in 0..1 that is always the same for the same n. */
const roll = (n) => { const x = sin(n * 127.1 + 11.7) * 43758.5453; return x - floor(x); };
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
const still = (state) => !!state.settings?.reducedMotion;

// ---------------------------------------------------------------- the hour ---
/**
 * The light through one day. `at` is when, in parts of the day: 0 is the start
 * of the morning, 1 the afternoon, 2 the evening, 3 the night, and 4 is morning
 * again. In between, one runs smoothly into the next.
 * sky: top to horizon. on: the light falling on things. haze: the air between
 * here and the city. cloud: lit side, shaded side. lamps, stars: 0..1.
 */
const HOURS = [
  { at: 0, sky: ['#3d5596', '#92749f', '#ef9a72', '#ffd58c'], on: '#f0b59c', haze: '#f0ab84', cloud: ['#ffd3a0', '#a5688c'], lamps: 0.55, stars: 0.08 },
  { at: 0.45, sky: ['#4f97bd', '#8fc6cd', '#dfe2bd', '#ffeab4'], on: '#fff1da', haze: '#e2d8b6', cloud: ['#fff8e6', '#b7bfc0'], lamps: 0, stars: 0 },
  { at: 1.2, sky: ['#4a9dbf', '#8ccbcb', '#d6e3c0', '#f6e6b6'], on: '#ffffff', haze: '#d5d8bd', cloud: ['#ffffff', '#b4c4c8'], lamps: 0, stars: 0 },
  { at: 1.95, sky: ['#5b97b4', '#a9bfa6', '#efcf88', '#ffd98a'], on: '#ffe9c2', haze: '#ecca92', cloud: ['#fff0c8', '#c0a890'], lamps: 0, stars: 0 },
  { at: 2.55, sky: ['#343672', '#8a4c80', '#ea6f4e', '#ffc063'], on: '#ee9f7e', haze: '#dc7a5c', cloud: ['#ffb06a', '#7d4478'], lamps: 0.8, stars: 0.1 },
  { at: 3, sky: ['#121640', '#2b2c64', '#5c4478', '#a0637c'], on: '#6d68a4', haze: '#504576', cloud: ['#7a5a88', '#302f60'], lamps: 1, stars: 0.75 },
  { at: 3.45, sky: ['#0b1030', '#19214f', '#343a72', '#5a5488'], on: '#5f6cab', haze: '#2f3568', cloud: ['#4a5288', '#232a58'], lamps: 1, stars: 1 },
  { at: 3.8, sky: ['#161c4c', '#383a78', '#7f5a8c', '#d98a84'], on: '#7a74ac', haze: '#74608f', cloud: ['#a8789a', '#474678'], lamps: 1, stars: 0.55 },
];
/** What a day of ash or a storm does to all of it. */
const MURK = { ash: { tone: '#c0a27c', by: 0.24 }, storm: { tone: '#574a4c', by: 0.55 } };

const DAY = TIME.cyclesPerDay;
function dayPhase(state) {
  return (state.clock.shift + shiftFraction(state)) % DAY;
}

let hour = null, hourKey = '';
function hourAt(phase, kind) {
  const key = `${phase.toFixed(3)}${kind}`;
  if (key === hourKey) return hour;
  const i = HOURS.findLastIndex((h) => h.at <= phase), a = HOURS[i], b = HOURS[(i + 1) % HOURS.length], t = ease((phase - a.at) / ((b.at || DAY) - a.at)), m = MURK[kind];
  const dark = 1 - 0.75 * (a.stars + (b.stars - a.stars) * t); // a storm by night is not a brown one
  const tone = m && mixHex('#1c1d38', m.tone, dark);
  const col = (p, q, k = 1) => { const c = mixHex(p, q, t); return m ? mixHex(c, tone, m.by * k) : c; };
  hourKey = key;
  return (hour = {
    sky: a.sky.map((c, i) => col(c, b.sky[i])), on: col(a.on, b.on, 0.6), haze: col(a.haze, b.haze), cloud: a.cloud.map((c, i) => col(c, b.cloud[i], 1.2)),
    dark: a.stars + (b.stars - a.stars) * t, lamps: max(a.lamps + (b.lamps - a.lamps) * t, kind === 'storm' ? 0.6 : 0), stars: (a.stars + (b.stars - a.stars) * t) * (m ? 1 - m.by * 1.5 : 1),
  });
}
const hourNow = (state) => hourAt(dayPhase(state), weatherOn(state.clock.day).kind);
/** How much of the night has fallen, 0 to 1, for the lamps indoors. */
export const nightNow = (state) => hourNow(state).dark;

/** Weather is cosmetic and a pure function of the day, so it needs no save. */
function weatherOn(day) {
  let h = Math.imul(day + 11, 2654435761) >>> 0; h ^= h >>> 13;
  const r = day < 3 ? 0 : (h % 1000) / 1000; // a new silo opens on a fine day
  return r < 0.55 ? { kind: 'clear', ash: 14 } : r < 0.85 ? { kind: 'ash', ash: 44 } : { kind: 'storm', ash: 70 };
}

// --------------------------------------------- pictures washed by the hour ---
const washed = new Map(); // name -> {c, key}
let washesLeft = 0;       // one a frame, so a change of light never costs a stutter
/** Picture `name` in this light. `paint(q, picture, w, h)` does the washing; its shape is put back after. */
function wash(name, key, paint, src = art.pic(name)) {
  if (!src || headless) return null;
  let w = washed.get(name);
  if (!w || w.src !== src) washed.set(name, (w = { c: surf(src.width, src.height), key: null, src }));
  if (w.key === key || (w.key !== null && washesLeft <= 0)) return w.c;
  washesLeft--; w.key = key;
  const q = w.c.getContext('2d'), W = src.width, H = src.height;
  q.globalCompositeOperation = 'copy'; q.drawImage(src, 0, 0); q.globalCompositeOperation = 'source-over';
  paint(q, src, W, H);
  q.globalCompositeOperation = 'destination-in'; q.globalAlpha = 1; q.drawImage(src, 0, 0); q.globalCompositeOperation = 'source-over';
  return w.c;
}
function tint(q, how, fill, w, h) { q.globalCompositeOperation = how; q.fillStyle = fill; q.fillRect(0, 0, w, h); q.globalCompositeOperation = 'source-over'; }
function ramp(q, x0, y0, x1, y1, ...stops) { const g = q.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); return g; }

const dots = new Map();
/** A soft round spot of one colour: light, dust, smoke. */
function dot(colour) {
  if (headless) return null;
  let c = dots.get(colour);
  if (c) return c;
  if (dots.size > 40) dots.clear();
  c = surf(128, 128); const q = c.getContext('2d'), g = q.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 1], [0.18, 0.72], [0.42, 0.3], [0.7, 0.08], [1, 0]]) g.addColorStop(at, rgba(colour, a));
  q.fillStyle = g; q.fillRect(0, 0, 128, 128); dots.set(colour, c);
  return c;
}
function shine(ctx, colour, x, y, rx, ry, a) {
  const d = dot(colour); if (!d || a <= 0) return;
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = min(1, a); ctx.drawImage(d, x - rx, y - ry, rx * 2, ry * 2);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// ----------------------------------------------------------------- the sky ---
/** The strips of the city: world size, where the bottom edge sits, how much each moves with the view, how much air is in front. */
const CITY = [
  { name: 'sky_far', w: 330, h: 67, foot: -48, move: 0.18, haze: 0.62, at: 205 },
  { name: 'sky_mid', w: 384, h: 69, foot: -42, move: 0.42, haze: 0.3, at: 146 },
  { name: 'sky_near', w: 464, h: 50.8, foot: -39, move: 0.72, haze: 0.06, at: 30 },
];
/** Fires and lamps somebody else is burning out there: strip, across, up. */
const ELSEWHERE = [[0, 0.115, 0.62], [0, 0.4, 0.5], [0, 0.81, 0.36], [0, 0.66, 0.24], [1, 0.095, 0.42], [1, 0.74, 0.22]];

let clouds = null;
/** Heaped clouds: one flat-bottomed shape, then light caught on each puff of it. Grey here; the hour colours them. */
function makeClouds() {
  clouds = [[7, 1], [5, 23], [9, 9], [4, 14]].map(([n, seed]) => {
    const c = surf(320, 130), q = c.getContext('2d'), puffs = [];
    const puff = (x, y, r) => puffs.push([x, y, r]);
    for (let i = 0; i < n; i++) { const u = (i + 0.5 + (roll(seed + i) - 0.5) * 0.5) / n, hump = sin(u * PI) ** 0.8, r = 16 + 27 * hump * (0.7 + 0.5 * roll(seed * 3 + i)); puff(38 + u * 244, 96 - r * 0.8 - 20 * hump * roll(seed * 7 + i), r); }
    for (let i = 0; i < 9; i++) puff(34 + i * 31.5, 92 - 4 * roll(seed + i), 13 + 7 * sin(((i + 0.5) / 9) * PI));
    for (const [x, y, r] of puffs) { const g = q.createRadialGradient(x, y, r * 0.8, x, y, r); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = g; q.beginPath(); q.arc(x, y, r, 0, TAU); q.fill(); }
    tint(q, 'source-atop', ramp(q, 0, 18, 0, 106, '#ececec', '#cccccc', '#9c9c9c'), 320, 130);
    q.globalCompositeOperation = 'source-atop';
    for (const [x, y, r] of puffs.slice(0, n).sort((p, o) => p[1] - o[1])) {
      let g = q.createRadialGradient(x + r * 0.25, y + r * 0.45, r * 0.2, x + r * 0.1, y + r * 0.2, r * 1.15); g.addColorStop(0, 'rgba(130,130,130,.30)'); g.addColorStop(1, 'rgba(130,130,130,0)'); q.fillStyle = g; q.fillRect(0, 0, 320, 130);
      g = q.createRadialGradient(x - r * 0.3, y - r * 0.42, 0, x - r * 0.2, y - r * 0.25, r * 0.95); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.45, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = g; q.fillRect(0, 0, 320, 130);
    }
    q.globalCompositeOperation = 'destination-out'; q.fillStyle = ramp(q, 0, 92, 0, 102, 'rgba(0,0,0,0)', 'rgba(0,0,0,.6)', 'rgba(0,0,0,1)'); q.fillRect(0, 92, 320, 40);
    return c;
  });
}

let starPage = null;
function stars() {
  if (starPage || headless) return starPage;
  starPage = surf(1200, 420); const q = starPage.getContext('2d');
  for (let i = 0; i < 230; i++) {
    const x = roll(i) * 1200, y = roll(i + 400) ** 1.4 * 420, r = 0.7 + roll(i + 800) ** 4 * 2.6;
    q.fillStyle = ['#ffffff', '#ffe9c4', '#cfe0ff'][i % 3]; q.globalAlpha = (0.35 + 0.65 * roll(i + 90)) * (1 - (y / 420) ** 2);
    q.beginPath(); q.arc(x, y, r, 0, TAU); q.fill();
  }
  return starPage;
}

let shown = null, shownAt = 0;
/** The clock moves in ticks; the sun should not. */
function glide(phase, now, jump) {
  const d = shown == null ? 9 : mod(phase - shown + DAY / 2, DAY) - DAY / 2;
  shown = jump || abs(d) > 0.3 || now < shownAt ? phase : mod(shown + d * (1 - Math.exp((shownAt - now) / 700)), DAY); shownAt = now;
  return shown;
}
function drawSun(ctx, h, phase, mid) {
  // Up with the morning, down behind the city by the end of the evening; the moon has the rest.
  const day = mod(phase + 0.14, DAY) / 2.9;
  if (day > 0 && day < 1) {
    const x = mid + (day - 0.5) * 250, up = sin(day * PI), y = -58 - up * 66, low = 1 - up;
    const c = mixHex('#fffdf0', '#ffe2a0', low);
    shine(ctx, mixHex('#ffd98a', '#ff6a34', low), x, y, 92 + 50 * low, 78, 0.34 + 0.24 * low); shine(ctx, mixHex('#fff0c4', '#ffa64a', low), x, y, 30, 30, 0.6);
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, 9 + low * 4, 0, TAU); ctx.fill();
  }
  const night = mod(phase - 2.72, DAY) / 1.4;
  if (night < 1) {
    const x = mid + (night - 0.5) * 230, y = -70 - sin(night * PI) * 56, k = min(1, h.stars * 1.6), r = 9.5;
    shine(ctx, '#a9bdf5', x, y, 60, 60, 0.42 * k);
    ctx.globalAlpha = k; ctx.fillStyle = '#e9e6d6'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#c8c6c4'; for (const [a, b, q] of [[-3, -3, 2.4], [3.4, 1, 1.7], [-1, 4, 1.9], [2.5, -5, 1.1], [-6, 2, 1.2]]) { ctx.beginPath(); ctx.arc(x + a, y + b, q, 0, TAU); ctx.fill(); }
    ctx.fillStyle = 'rgba(52,54,104,.55)'; ctx.beginPath(); ctx.arc(x, y, r + 1, 0, TAU); ctx.arc(x - 5, y - 3, r + 1.5, 0, TAU, true); ctx.fill('evenodd');
    ctx.restore(); ctx.globalAlpha = 1;
  }
}

function drawClouds(ctx, h, key, kind, t, xL, vw) {
  if (!clouds) makeClouds();
  const storm = kind === 'storm', n = storm ? 11 : kind === 'ash' ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const k = i % clouds.length, far = i % 3, c = wash(`cloud${k}`, key, (q, _, w, H) => {
      tint(q, 'multiply', ramp(q, 0, 14, 0, H * 0.86, h.cloud[0], mixHex(h.cloud[0], h.cloud[1], 0.4), h.cloud[1]), w, H);
    }, clouds[k]);
    if (!c) continue;
    const w = (storm ? 190 : 112) * (0.7 + 0.5 * roll(i + 3)) * (1 - far * 0.24), span = vw + w * 2.2;
    const x = xL - w + mod(((i + 0.6 * roll(i + 20)) / n) * span + t * (storm ? 13 : 2.6) * (1 - far * 0.28), span), y = -SKY_H + (storm ? -16 : 6) + roll(i + 43) * (storm ? 26 : 30) + far * 13;
    ctx.globalAlpha = (storm ? 0.95 : 0.9) - far * 0.2; ctx.drawImage(c, x, y, w, w * 0.406);
  }
  ctx.globalAlpha = 1;
}

const ash = Array.from({ length: 80 }, (_, i) => ({ x: roll(i + 200), y: roll(i + 300), v: 0.5 + roll(i + 500), s: roll(i + 600) }));
/** Flakes on the wind. `near` ones come in front of the bunker. */
function drawAsh(ctx, state, cam, xL, near) {
  const wx = weatherOn(state.clock.day), storm = wx.kind === 'storm', t = still(state) ? 0 : cam.time * 0.001, vw = cam.w / cam.scale, H = SKY_H - 16, wind = storm ? 150 : 9;
  const spot = dot(mixHex(hourNow(state).haze, '#fff6e6', 0.55)); if (!spot) return;
  const from = near ? 0 : floor(wx.ash * 0.35), to = near ? floor(wx.ash * 0.35) : wx.ash;
  if (storm) { ctx.strokeStyle = rgba(mixHex(hourNow(state).haze, '#fff6e6', 0.4), near ? 0.34 : 0.2); ctx.lineWidth = near ? 0.9 : 0.6; ctx.lineCap = 'round'; ctx.beginPath(); }
  for (let i = from; i < to; i++) {
    const f = ash[i], x = xL + mod(f.x * vw + t * wind * f.v, vw + 20) - 10, y = -SKY_H + mod(f.y * H + t * (storm ? 46 : 6) * f.v, H);
    if (storm) { ctx.moveTo(x, y); ctx.lineTo(x - 9 * f.v, y - 2.8 * f.v); continue; }
    const s = (near ? 1.5 : 0.8) + f.s * 1.1; ctx.globalAlpha = (0.35 + 0.5 * f.s) * (1 - 0.6 * hourNow(state).stars);
    ctx.drawImage(spot, x + sin(t * 0.8 + i) * 3 - s, y - s, s * 2, s * 2);
  }
  if (storm) ctx.stroke();
  ctx.globalAlpha = 1;
}

/** One soft flash every so often, never a flicker. */
function drawLightning(ctx, t, xL, vw) {
  const n = floor(t / 9), at = t - n * 9 - 2 - roll(n) * 4;
  if (at < 0 || at > 0.7) return;
  const k = (1 - at / 0.7) ** 2, x = xL + vw * (0.15 + 0.7 * roll(n + 9));
  shine(ctx, '#cdd2ff', x, -SKY_H + 20, vw * 0.6, 90, 0.7 * k);
  ctx.strokeStyle = `rgba(255,250,235,${k})`; ctx.lineWidth = 1.3; ctx.lineJoin = 'round'; ctx.beginPath();
  let px = x, py = -SKY_H + 18; ctx.moveTo(px, py);
  for (let i = 0; i < 7; i++) { px += (roll(n * 7 + i) - 0.5) * 17; py += 10; ctx.lineTo(px, py); }
  ctx.stroke();
}

export function drawSurface(ctx, state, cam, camX) {
  if (cam.camY > 0) return;
  const vw = cam.w / cam.scale, mid = camX + vw / 2, phase = dayPhase(state), kind = weatherOn(state.clock.day).kind, h = hourNow(state), top = min(-SKY_H, cam.camY); // the title looks higher up than the game can
  const t = still(state) ? 0 : cam.time * 0.001, key = `${floor(phase * 24)}${kind}`;
  washesLeft = 1;
  const g = ctx.createLinearGradient(0, top, 0, -44);
  [0, 0.36, 0.74, 1].forEach((at, i) => g.addColorStop(at, h.sky[i]));
  ctx.fillStyle = g; ctx.fillRect(camX, top - 2, vw, 2 - GROUND_H - top);
  if (headless) return;
  if (h.stars > 0.04) {
    const s = stars(), tall = -10 - top, wide = tall * (400 / 140), slide = mod(mid * 0.05, wide);
    ctx.globalAlpha = h.stars; for (let x = camX - slide; x < camX + vw; x += wide) ctx.drawImage(s, x, top, wide, tall);
    for (let i = 0; i < 7; i++) shine(ctx, '#ffffff', camX + roll(i + 70) * vw, top + 6 + roll(i + 50) * 60, 2.4, 2.4, h.stars * (0.35 + 0.35 * sin(t * (1 + i * 0.23) + i * 2)));
    ctx.globalAlpha = 1;
  }
  drawSun(ctx, h, glide(phase, cam.time, still(state)), mid);
  if (kind === 'storm' && t) drawLightning(ctx, t, camX, vw);
  drawClouds(ctx, h, key, kind, t, camX, vw);

  CITY.forEach((L, i) => {
    const thick = min(0.92, L.haze + (kind === 'clear' ? 0 : kind === 'ash' ? 0.12 : 0.2));
    const c = wash(L.name, key, (q, _, w, H) => {
      tint(q, 'multiply', h.on, w, H);
      tint(q, 'source-over', ramp(q, 0, 0, 0, H, rgba(h.haze, thick * 0.8), rgba(h.haze, thick), rgba(h.haze, min(1, thick * 1.35))), w, H);
    });
    if (!c) return;
    const shift = (mid - WORLD_W / 2) * (1 - L.move), y = L.foot - L.h + max(0, cam.camY + SKY_H) * (1 - L.move) * 0.09, left = L.at + shift - L.w * Math.ceil((L.at + shift - camX) / L.w);
    for (let x = left; x < camX + vw; x += L.w) {
      ctx.drawImage(c, x, y, L.w, L.h);
      if (h.lamps > 0.5) ELSEWHERE.forEach(([s, u, v], j) => { if (s === i) shine(ctx, '#ffb45a', x + u * L.w, y + (1 - v) * L.h, 4.5, 4.5, (h.lamps - 0.5) * (1.5 + 0.35 * sin(t * (3 + j) + j * 2))); });
    }
  });
  drawAsh(ctx, state, cam, camX, false);
}

// ------------------------------------------------- the ground and the hatch ---
const HATCH = { x: 72, y: -GROUND_H - 99, w: 240, h: 123 };
/** Where a point of the hatch's model lands in the world. x, back and up in units of ten. */
const spot = (x, back, up) => [WORLD_W / 2 + x * 10, -GROUND_H - (up * PITCH + back * BACK / 10) * 10];

export function drawGround(ctx, state, cam) {
  if (cam.camY > 0) return;
  const vw = cam.w / cam.scale, xL = cam.camX != null ? cam.camX - vw / 2 : WORLD_W / 2 - vw / 2, xR = xL + vw + 1;
  const h = hourNow(state), key = `${floor(dayPhase(state) * 24)}${weatherOn(state.clock.day).kind}`;
  // Soil behind and below the turf, so the cut runs straight on into the rock beside the silo.
  const earth = art.pic('rock0');
  if (earth) tileRock(ctx, earth, xL, xR, -14, 14, 178);
  else { ctx.fillStyle = '#5e4232'; ctx.fillRect(xL, -GROUND_H, vw, GROUND_H); }
  const soil = wash('ground', key, (q, _, w, H) => {
    // the cut face keeps most of its own colour: it is lit for us, not by the sky
    tint(q, 'multiply', ramp(q, 0, 0, 0, H, h.on, h.on, mixHex(h.on, '#ffffff', 0.45), mixHex(h.on, '#ffffff', 0.75)), w, H);
  });
  if (soil) for (let x = floor((xL - 40) / 256) * 256 + 40; x < xR; x += 256) ctx.drawImage(soil, x, -45, 256, 45);
  const lid = art.pic('cap');
  if (lid) ctx.drawImage(lid, -12, -15.5, 408, 17.5);
  else { ctx.fillStyle = '#8b7f70'; ctx.fillRect(-10, -12, WORLD_W + 20, 12); }
  if (headless) return;

  const t = still(state) ? 0 : cam.time * 0.001, raid = raidToday(state);
  const night = art.pic('hatch_night');
  const hut = wash('hatch', key + !!night, (q, _, w, h2) => {
    tint(q, 'multiply', h.on, w, h2);
    if (!night || !h.lamps) return;
    // At dusk only what the lamps light up; by night the whole night picture.
    q.globalCompositeOperation = 'lighten'; q.globalAlpha = h.lamps; q.drawImage(night, 0, 0, w, h2);
    q.globalCompositeOperation = 'source-over'; q.globalAlpha = h.dark; q.drawImage(night, 0, 0, w, h2); q.globalAlpha = 1;
  });
  if (hut) ctx.drawImage(hut, HATCH.x, HATCH.y, HATCH.w, HATCH.h);
  const x0 = WORLD_W / 2;
  if (h.lamps > 0.02) { // the lamps' light, lying on the ground and in the dust
    const sway = 1 + 0.04 * sin(t * 2.3) + 0.03 * sin(t * 7.1);
    for (const s of [-1, 1]) { const [lx, ly] = spot(s * 2.75, 0.8, 3.0); shine(ctx, '#ffb860', lx, ly + 6, 34, 30, 0.34 * h.lamps * sway); shine(ctx, '#ffdc9c', lx, ly, 7, 7, 0.75 * h.lamps); }
    shine(ctx, '#e8943c', x0, -GROUND_H - 3, 92, 13, 0.4 * h.lamps * sway);
  }
  // Two vents, breathing.
  const smoke = dot(mixHex(h.haze, '#fff4e4', 0.5));
  if (t && smoke) for (const [vx, vy, n] of [[...spot(-5.6, 3.6, 4.5), 0], [...spot(-4.55, 3.6, 4.0), 5]]) for (let i = 0; i < 5; i++) {
    const k = mod(t * 0.16 + i / 5 + n * 0.13, 1), r = 3 + k * 11;
    ctx.globalAlpha = 0.34 * sin(k * PI) ** 0.8; ctx.drawImage(smoke, vx + k * 17 + sin(t + i * 2) * 2 - r, vy - k * 27 - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;
  // The lamp on the mast, and the two alarms on the roof.
  const [mx, my] = spot(5.5, 3.6, 9.15), wink = still(state) ? 0.7 : 0.5 + 0.5 * sin(t * 2.2);
  shine(ctx, '#ff5a3c', mx, my, 5 + wink * 3, 5 + wink * 3, 0.35 + 0.6 * wink);
  const beat = still(state) ? 1 : raid ? 0.55 + 0.45 * sin(t * 5.5) : 0.5 + 0.5 * sin(t * 1.5), colour = raid ? '#ff3a22' : '#ffb347';
  for (const s of [-1, 1]) {
    const [ax, ay] = spot(s * 3.45, 2.0, 4.86);
    if (raid && t) for (const turn of [0, PI]) { // a beam going round
      const a = t * 3.1 * s + turn, reach = 62 * cos(a), wide = 9 + 5 * abs(sin(a));
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = ramp(ctx, ax, 0, ax + reach || ax + 1, 0, 'rgba(255,70,40,.42)', 'rgba(255,70,40,0)');
      ctx.beginPath(); ctx.moveTo(ax, ay - 1.2); ctx.lineTo(ax + reach, ay - wide); ctx.lineTo(ax + reach, ay + wide); ctx.lineTo(ax, ay + 1.2); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
    }
    shine(ctx, colour, ax, ay, raid ? 26 : 13, raid ? 26 : 13, (raid ? 0.5 : 0.25) + 0.4 * beat);
    ctx.fillStyle = mixHex(raid ? '#7a1c14' : '#8a4f22', colour, 0.35 + 0.65 * beat);
    ctx.beginPath(); ctx.moveTo(ax - 1.7, ay + 2.2); ctx.lineTo(ax - 1.7, ay); ctx.arc(ax, ay, 1.7, PI, 0); ctx.lineTo(ax + 1.7, ay + 2.2); ctx.fill();
  }
  if (raid) shine(ctx, '#ff3a22', x0, -GROUND_H - 24, 110, 52, 0.12 + 0.12 * beat);
  drawAsh(ctx, state, cam, xL, true);
}

// --------------------------------------------------------- who is out there ---
/** Six tongues of flame and a few logs. (x, y) is the middle of the ashes; about 14 wide at size 1. */
function drawFire(ctx, x, y, size, t) {
  const f = 1 + 0.07 * sin(t * 9) + 0.05 * sin(t * 23);
  shine(ctx, '#ff9a3c', x, y - 6 * size, 62 * size * f, 38 * size * f, 0.5); shine(ctx, '#ffc46a', x, y - 5 * size, 20 * size, 16 * size, 0.55 * f);
  ctx.save(); ctx.translate(x, y); ctx.scale(size, size); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(30,12,18,.45)'; ctx.beginPath(); ctx.ellipse(0, 0.6, 10, 2.4, 0, 0, TAU); ctx.fill();
  for (const [sx, r] of [[-7.6, 1.5], [-4.6, 1.8], [4.8, 1.7], [7.7, 1.4]]) { ctx.fillStyle = '#2b1a24'; ctx.beginPath(); ctx.ellipse(sx, 0.1, r + 0.45, r * 0.8 + 0.45, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#8d8078'; ctx.beginPath(); ctx.ellipse(sx - 0.1, 0, r, r * 0.8, 0, 0, TAU); ctx.fill(); }
  const tongue = (dx, w, hgt, c, n) => {
    const s = sin(t * 7.3 + n) * w * 0.35 + sin(t * 3.1 + n * 2) * w * 0.25, H = hgt * (1 + 0.16 * sin(t * 10.7 + n * 3));
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(dx - w, -1); ctx.bezierCurveTo(dx - w * 1.25, -H * 0.42, dx - w * 0.1 + s * 0.4, -H * 0.5, dx + s, -H); ctx.bezierCurveTo(dx + w * 0.35 + s * 0.5, -H * 0.62, dx + w * 1.3, -H * 0.4, dx + w, -1); ctx.quadraticCurveTo(dx, 0.8, dx - w, -1); ctx.fill();
  };
  tongue(-2.6, 2.7, 9.5, '#d9481f', 1); tongue(2.7, 2.6, 8.6, '#d9481f', 4); tongue(0, 3.7, 14, '#e8652a', 2);
  tongue(-1.6, 1.9, 7, '#f7a23a', 5); tongue(1.5, 2, 7.6, '#f7a23a', 6); tongue(0, 2.4, 10, '#ffbf4d', 3); tongue(0.1, 1.4, 5.6, '#fff0b8', 7);
  for (const [a, b, c, d] of [[-6.5, 0.2, 4.6, -2.4], [6.6, 0.3, -4.4, -2.2]]) for (const [w, col] of [[2.7, '#2b1a24'], [1.8, '#7d5236'], [0.6, '#b98250']]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a, b - (w < 1 ? 0.4 : 0)); ctx.lineTo(c, d - (w < 1 ? 0.4 : 0)); ctx.stroke(); }
  ctx.restore();
  if (t) for (let i = 0; i < 6; i++) { const k = mod(t * 0.55 + i * 0.37, 1); shine(ctx, '#ffb04a', x + (sin(i * 5 + t * 1.6) * 5 + (roll(i) - 0.5) * 8) * size, y - (6 + k * 26) * size, 1.4, 1.4, (1 - k) * 1.2); }
}

function drawFoe(ctx, kind, x, y, size, t, i, action, flip) {
  ctx.save(); ctx.translate(x, y);
  if (CREATURES[kind]) drawCreature(ctx, kind, { size, t, seed: i, action, flip });
  else drawFigure(ctx, { look: lookOf({ portraitSeed: 7919 * (i + 3), age: 24 + ((i * 13) % 30), gender: i % 3 ? 'm' : 'f' }), role: kind, outfit: kind === 'militia' ? GARRISON : undefined, action, t, seed: i, size, flip });
  ctx.restore();
}

/** They are coming this evening, or they are here: the alarms are going. */
const raidToday = (state) => !!state.raids?.coming && state.clock.day >= state.raids.coming.day;

let raidSeen = null;
/** Raiders on the doorstep from the middle of the afternoon until the fight: half of them round a fire, half watching the door. */
export function drawRaiders(ctx, state, cam) {
  const raid = state.raids?.coming;
  if (!raidToday(state) || (state.clock.day === raid.day && dayPhase(state) < BAL.render.raidersAt)) { raidSeen = null; return; }
  if (cam.camY > 0 || headless) return;
  raidSeen ??= cam.time;
  const n = min(12, raid.count), t = still(state) ? 0 : cam.time * 0.001;
  const gone = still(state) ? 1e3 : (cam.time - raidSeen) * 0.001, fire = WORLD_W / 2 - 82, list = [];
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, k = i >> 1, back = k % 2;
    const home = side < 0 ? fire + (k % 2 ? 1 : -1) * (15 + (k >> 1) * 15) + (back ? 3 : 0) : WORLD_W / 2 + 48 + k * 17;
    const start = WORLD_W / 2 + side * (230 + k * 22), walked = min(abs(start - home), gone * 21), x = start - side * walked, there = walked >= abs(start - home) - 0.01;
    list.push({ i, x, y: -GROUND_H - 1 - back * 5.5, kind: threatKind(raid.enemy, i), there, side, k, home });
  }
  list.sort((a, b) => a.y - b.y);
  const lit = list.some((r) => r.side < 0 && r.there);
  let lain = false;
  for (const r of list) {
    if (lit && !lain && r.y > -GROUND_H - 4) { drawFire(ctx, fire, -GROUND_H - 3, 1, t || 1); lain = true; }
    const flip = r.there ? (r.side < 0 ? r.home > fire : true) : r.side > 0;
    drawFoe(ctx, r.kind, r.x, r.y, 24, t + r.i * 1.7, r.i, !r.there ? 'walk' : r.side < 0 ? ['idle', 'talk', 'idle'][r.k % 3] : r.k === 0 ? 'fight' : ['idle', 'talk'][r.k % 2], flip);
  }
  if (lit && !lain) drawFire(ctx, fire, -GROUND_H - 3, 1, t || 1);
}

const CAMP = 108; // world x of the fire
/** How much of the level they have taken: round a fire if they are people, all over it if they are not. */
export function campOf(them) {
  if (CREATURES[threatKind(them.id, 0)]) return { x0: 0, x1: WORLD_W };
  const far = 35 + ((min(9, them.count) - 1) >> 2) * 19;
  return { x0: CAMP - far, x1: CAMP + far };
}
/** Whoever is living on a level that is not ours yet: people round a fire, or things standing in the dark. */
export function drawLodgers(ctx, state, range, cam) {
  if (headless) return;
  const t = still(state) ? 0 : cam.time * 0.001;
  for (let n = range.from; n <= range.to; n++) {
    const them = state.silo.floors[n - 1]?.lodgers;
    if (!them) continue;
    const ground = n * FLOOR_H - 4, count = min(9, them.count), human = !CREATURES[threatKind(them.id, 0)], fire = CAMP;
    if (human) shine(ctx, '#e8843a', fire, ground - 14, 104, 34, 0.42 + 0.05 * sin(t * 7) + 0.03 * sin(t * 17));
    else { ctx.fillStyle = 'rgba(8,12,16,.34)'; ctx.fillRect(0, (n - 1) * FLOOR_H + 2, WORLD_W, FLOOR_H - 4); }
    const order = [...Array(count).keys()].sort((a, b) => (a % 2) - (b % 2) || a - b); // back row first
    order.forEach((i, q) => {
      if (human && q === Math.ceil(count / 2)) drawFire(ctx, fire, ground - 1, 0.95, t || 1);
      // Spread along the level, off the stair, each on their own slow beat.
      const beat = sin(t * (0.23 + (i % 3) * 0.07) + i * 2.4), back = i % 2 === 0 ? 3.5 : 0, side = (i >> 1) % 2 ? 1 : -1;
      let x = human ? fire + side * (17 + (i >> 2) * 19 + (i % 2) * 8) : WORLD_W * (0.07 + 0.86 * ((i + 0.5) / count)) + beat * 15;
      if (abs(x - WORLD_W / 2) < 18) x = WORLD_W / 2 + (x < WORLD_W / 2 ? -20 : 20);
      const drift = cos(t * (0.23 + (i % 3) * 0.07) + i * 2.4); // which way it is wandering
      const kind = threatKind(them.id, i), size = min(23, (FLOOR_H - 8) / (CREATURES[kind]?.h || 1)); // the big ones have to fit under the ceiling
      drawFoe(ctx, kind, x, ground - back, size, t + i * 1.3, i, human ? ['idle', 'talk', 'work', 'idle'][i % 4] : t && abs(drift) > 0.35 ? 'walk' : 'idle', human ? side > 0 : drift < 0);
    });
    if (human && count < 2) drawFire(ctx, fire, ground - 1, 0.95, t || 1);
  }
}

// -------------------------------------------------------------------- rock ---
/** The colour of the air over the rooms of each tier. Faint: it should be felt, not seen. */
const TIER_TONE = ['rgba(60,36,24,0)', 'rgba(70,84,110,0.06)', 'rgba(140,66,34,0.07)', 'rgba(44,72,120,0.09)', 'rgba(66,40,112,0.11)', 'rgba(16,12,34,0.18)'];
export const tierIndex = (n) => max(0, BAL.silo.tiers.findIndex((t) => n >= t.from && n <= t.to));
export const tierTone = (n) => TIER_TONE[min(TIER_TONE.length - 1, tierIndex(n))];
/** For the moment before the pictures arrive. */
const PLAIN_ROCK = ['#5e4232', '#4b4c54', '#5c3a32', '#364255', '#3a3249', '#22202c'];

/** Lay a rock picture from xL to xR: `h` world units of it, from `sy` units down its own height. A tile is 128 by 192. */
function tileRock(ctx, img, xL, xR, y, h, sy) {
  const k = img.width / 128;
  for (let x = floor(xL / 128) * 128; x < xR; x += 128) {
    const a = max(x, xL), b = min(x + 128, xR);
    ctx.drawImage(img, (a - x) * k, sy * k, (b - a) * k, h * k, a, y, b - a, h);
  }
}
const joins = new Map();
/** The last of one sort of rock running out into the first of the next. */
function join(tier) {
  let c = joins.get(tier);
  if (c) return c;
  const img = art.pic(`rock${tier}`); if (!img || headless) return null;
  c = surf(img.width, img.width * (FLOOR_H / 128)); const q = c.getContext('2d'), w = c.width, h = c.height;
  q.drawImage(img, 0, 0, w, h, 0, 0, w, h); // the floor under a tier always starts at the top of a tile
  q.globalCompositeOperation = 'destination-in'; q.fillStyle = ramp(q, 0, 0, 0, h, 'rgba(0,0,0,1)', 'rgba(0,0,0,.55)', 'rgba(0,0,0,0)'); q.fillRect(0, 0, w, h);
  joins.set(tier, c); return c;
}
function rockBehind(ctx, n, xL, xR) {
  const tier = tierIndex(n), img = art.pic(`rock${tier}`), y = (n - 1) * FLOOR_H;
  if (!img) { ctx.fillStyle = PLAIN_ROCK[tier]; ctx.fillRect(xL, y, xR - xL, FLOOR_H + 0.5); return; }
  tileRock(ctx, img, xL, xR, y, FLOOR_H, ((n - 1) % 4) * FLOOR_H);
  if (tier && n === BAL.silo.tiers[tier].from) { const j = join(tier - 1); if (j) tileRock(ctx, j, xL, xR, y, FLOOR_H, 0); }
}

/** Cells of assets/pics/relics.webp, and which tiers each turns up in. */
const RELICS = [[0, 0, 3], [1, 1, 3], [2, 0, 2], [3, 2, 4], [4, 3, 5], [5, 4, 5], [6, 0, 5], [7, 0, 1]];
/** What is stuck in the rock beside level n: [cell, x, y, size, turn] or null. The same every time. */
function relicAt(n, side) {
  const s = n * 2 + (side > 0 ? 1 : 0);
  if (n < 2 || roll(s + 0.3) > 0.4) return null;
  const tier = tierIndex(n), can = RELICS.filter(([, a, b]) => tier >= a && tier <= b), [cell] = can[floor(roll(s + 0.7) * can.length)];
  const crystal = cell === 4 || cell === 5, size = crystal ? 20 + roll(s + 5) * 8 : 15 + roll(s + 5) * 6;
  return [cell, 15 + roll(s + 2) ** 2 * 60, 12 + roll(s + 3) * 24, size, cell === 6 ? 0 : (roll(s + 4) - 0.5) * (crystal ? 0.5 : 1.1)];
}

export function drawRock(ctx, range, xL, xR) {
  const sheet = art.pic('relics');
  for (let n = range.from; n <= range.to; n++) {
    if (xL < 0) rockBehind(ctx, n, xL, 0);
    if (xR > WORLD_W) rockBehind(ctx, n, WORLD_W, xR);
    if (!sheet || headless) continue;
    for (const side of [-1, 1]) {
      const r = relicAt(n, side); if (!r) continue;
      const [cell, dx, dy, size, turn] = r, x = side < 0 ? -dx : WORLD_W + dx, y = (n - 1) * FLOOR_H + dy, k = sheet.height;
      if (x < xL - size || x > xR + size) continue;
      const d = dot('#120a14'); ctx.globalAlpha = 0.6; ctx.drawImage(d, x - size * 0.75, y - size * 0.62, size * 1.5, size * 1.4); ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(x, y); ctx.rotate(turn); if (side > 0) ctx.scale(-1, 1); ctx.drawImage(sheet, cell * k, 0, k, k, -size / 2, -size / 2, size, size); ctx.restore();
      if (cell === 4 || cell === 5) shine(ctx, cell === 4 ? '#46d8c0' : '#9a72ff', x, y, size * 1.1, size, 0.42);
    }
  }
  // The walls of the silo throw a little shade on the rock, and it falls away into the dark.
  const y = (range.from - 1) * FLOOR_H, h = (range.to - range.from + 1) * FLOOR_H;
  for (const side of [-1, 1]) {
    const edge = side < 0 ? 0 : WORLD_W, out = side < 0 ? xL : xR;
    if ((out - edge) * side <= 0) continue;
    ctx.fillStyle = ramp(ctx, edge, 0, edge + side * 26, 0, 'rgba(20,8,18,.62)', 'rgba(20,8,18,.18)', 'rgba(20,8,18,.06)'); ctx.fillRect(min(edge, out), y, abs(out - edge), h);
    if (abs(out - edge) > 60) { ctx.fillStyle = ramp(ctx, edge + side * 40, 0, edge + side * 420, 0, 'rgba(18,8,20,0)', 'rgba(18,8,20,.72)'); ctx.fillRect(min(edge, out), y, abs(out - edge), h); }
  }
}

// ---------------------------------------------------- the seal, and opening ---
const LEAF = { w: 34, h: 46 };
/** A blast leaf with its meeting edge at x. side -1 is the left one. */
function drawLeaf(ctx, x, y, side) {
  const img = art.pic('seal');
  if (!img) {
    ctx.fillStyle = '#55616b'; ctx.fillRect(side < 0 ? x - LEAF.w : x, y, LEAF.w, LEAF.h); ctx.fillStyle = '#e0a83a'; ctx.fillRect(side < 0 ? x - 6 : x, y, 6, LEAF.h); return;
  }
  if (side < 0) ctx.drawImage(img, x - LEAF.w, y, LEAF.w, LEAF.h);
  else { ctx.save(); ctx.translate(x + LEAF.w, y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0, LEAF.w, LEAF.h); ctx.restore(); }
}
/** Steel rails the leaves run on, the whole width of the level. */
function drawRails(ctx, y) {
  for (const ry of [y + 0.4, y + FLOOR_H - 3]) { ctx.fillStyle = ramp(ctx, 0, ry, 0, ry + 2.6, '#8b979e', '#59646d', '#2f343c'); ctx.fillRect(0, ry, WORLD_W, 2.6); }
}

// A level opening: the leaves run back into the walls, and the light comes on behind them.
const OPEN_MS = 1500;
const opening = new Map();
export function startOpening(n, now) { opening.set(n, now); }
export function drawOpening(ctx, n, now) {
  const t0 = opening.get(n);
  if (t0 == null) return;
  const k = (now - t0) / OPEN_MS;
  if (k >= 1) { opening.delete(n); return; }
  const e = ease(max(0, k - 0.08) / 0.92), y = (n - 1) * FLOOR_H, mid = WORLD_W / 2, gap = 10 + e * (mid + LEAF.w - 10), shake = k < 0.12 ? sin(k * 260) * 0.5 : 0;
  ctx.save(); ctx.beginPath(); ctx.rect(0, y, WORLD_W, FLOOR_H); ctx.clip();
  for (const s of [-1, 1]) { // still dark beyond each leaf
    const from = mid + s * (gap + LEAF.w * 0.6), to = s < 0 ? 0 : WORLD_W;
    if ((to - from) * s <= 0) continue;
    ctx.fillStyle = 'rgba(14,9,18,.93)'; ctx.fillRect(min(from, to), y + 1, abs(to - from), FLOOR_H - 2);
  }
  drawRails(ctx, y);
  for (const s of [-1, 1]) {
    const x = mid + s * gap; drawLeaf(ctx, x + shake * s, y + 1, s);
    shine(ctx, '#ffcf86', x, y + FLOOR_H / 2, 26, 40, 0.55 * (1 - e));
    const dust = dot('#cdb491'); for (let i = 0; i < 4 && dust; i++) { const p = mod(k * 2.4 + i / 4, 1), r = 3 + p * 8; ctx.globalAlpha = 0.4 * (1 - p) * (1 - e); ctx.drawImage(dust, x - s * p * 16 - r, y + FLOOR_H - 4 - p * 9 - r, r * 2, r * 2); }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** The torch, working its way down the join. */
function drawCutter(ctx, x, top, y, t) {
  const flame = 0.75 + 0.25 * sin(t * 41) * sin(t * 13);
  // the metal it has been through, cooling
  ctx.fillStyle = ramp(ctx, 0, top, 0, y, 'rgba(120,34,18,.5)', 'rgba(226,96,34,.8)', '#ffd98a'); ctx.fillRect(x - 0.7, top, 1.4, max(0, y - top));
  shine(ctx, '#ff9a34', x, y, 46, 34, 0.6 * flame); shine(ctx, '#bfe0ff', x, y, 13 * flame, 13 * flame, 0.9);
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, 1.3 + 0.4 * flame, 0, TAU); ctx.fill();
  ctx.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const p = t * (1.5 + roll(i) * 0.9) + roll(i + 30), n = floor(p), k = p - n, s = i * 17 + n * 3.7, vx = (roll(s) - 0.5) * 74, vy = -16 - roll(s + 1) * 34;
    const at = (q) => [x + vx * q * 0.6, y + (vy * q + 78 * q * q) * 0.6]; const [ax, ay] = at(max(0, k - 0.07)), [bx, by] = at(k);
    ctx.strokeStyle = k < 0.3 ? `rgba(255,246,214,${1 - k})` : `rgba(255,170,64,${1 - k})`; ctx.lineWidth = 0.95 * (1 - k * 0.6); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  }
}
/** The seal: two blast leaves meeting over the stair, on the frontier only. */
function paintSeal(ctx, state, n, y, cam) {
  const mid = WORLD_W / 2, k = state.silo.digging?.floor === n ? digProgress(state) : null;
  const gap = (k || 0) * 10, t = still(state) ? 0 : cam.time * 0.001; // they draw apart as the crew works
  drawRails(ctx, y);
  if (headless) return;
  ctx.fillStyle = ramp(ctx, mid - LEAF.w - gap - 12, 0, mid + LEAF.w + gap + 12, 0, 'rgba(10,6,14,0)', 'rgba(10,6,14,.85)', 'rgba(10,6,14,.85)', 'rgba(10,6,14,.85)', 'rgba(10,6,14,0)');
  ctx.fillRect(mid - LEAF.w - gap - 12, y + 1, (LEAF.w + gap + 12) * 2, FLOOR_H - 2);
  if (gap) { ctx.fillStyle = '#0d0912'; ctx.fillRect(mid - gap - 1, y + 1, gap * 2 + 2, FLOOR_H - 3); shine(ctx, '#ffc46a', mid, y + FLOOR_H * 0.55, gap + 8, 26, 0.3 * k); }
  const pulse = still(state) ? 0.8 : 0.5 + 0.5 * sin(t * 2.4);
  for (const s of [-1, 1]) { drawLeaf(ctx, mid + s * gap, y + 1, s); shine(ctx, '#ff9a34', mid + s * (gap + 22.5), y + 16.2, 11, 11, 0.25 + 0.6 * pulse); }
  if (k != null && t) for (const s of gap > 1 ? [-1, 1] : [0]) if (s >= 0) drawCutter(ctx, mid + s * gap, y + 4, y + 5 + k * (FLOOR_H - 12), t);
}

// ------------------------------------------------------------ sealed levels ---
const sealed = new Map(); // level*8+step -> {c, whole}
let sealedSeed = null; // every silo has different rooms down there
let paintedAt = -1, paints = 0;

/** How well you can make a level out, by how far below the last open one it is. */
const SEEN = [0, 0.96, 0.82, 0.68, 0.56, 0.46, 0.38, 0.3];
export function drawSealed(ctx, state, n, cam) {
  const y = (n - 1) * FLOOR_H, below = n - lastOpenFloor(state); // 1 = the frontier
  if (headless) { ctx.fillStyle = PLAIN_ROCK[tierIndex(n)]; ctx.fillRect(0, y, WORLD_W, FLOOR_H); if (below === 1) paintSeal(ctx, state, n, y, cam); return; }
  // Everything but the door stands still: paint the level once, and again when its pictures are in.
  const step = below < 1 ? (state.silo.floors[n - 1]?.open ? 1 : 3) : min(below, 7), key = n * 8 + step;
  if (cam.time !== paintedAt) { paintedAt = cam.time; paints = still(state) ? 99 : 2; } // a few a frame, so scrolling stays smooth
  if (sealedSeed !== state.meta.seed) { sealed.clear(); sealedSeed = state.meta.seed; }
  let s = sealed.get(key);
  if ((!s || !s.whole) && paints > 0) {
    const res = step === 1 ? 5 : step < 4 ? 3.5 : 2.5;
    if (!s) { for (const k of sealed.keys()) { if (sealed.size < 26) break; sealed.delete(k); } s = { c: surf(WORLD_W * res, FLOOR_H * res), whole: false, tried: -1e9 }; sealed.set(key, s); }
    if (cam.time - s.tried > 160 || cam.time < s.tried) { paints--; s.tried = cam.time; const q = s.c.getContext('2d'); q.setTransform(res, 0, 0, res, 0, 0); s.whole = paintSealed(q, n, step, state.meta.seed); }
  }
  if (!s) { ctx.fillStyle = '#17111c'; ctx.fillRect(0, y, WORLD_W, FLOOR_H); return; }
  ctx.drawImage(s.c, 0, y, WORLD_W, FLOOR_H);
  if (below === 1) paintSeal(ctx, state, n, y, cam);
}
/** One shut level at 0, 0. Returns whether every picture it wanted was there. */
function paintSealed(q, n, step, seed) {
  const see = SEEN[step], tier = tierIndex(n); let whole = !!art.pic('rock0');
  q.save(); q.translate(0, -(n - 1) * FLOOR_H); rockBehind(q, n, 0, WORLD_W); q.restore();
  q.fillStyle = 'rgba(12,8,16,.55)'; q.fillRect(0, 0, WORLD_W, FLOOR_H);
  for (const r of levelPlan(n, seed)) {
    const x = r.slot * SLOT_W, w = r.width * SLOT_W, p = art.roomPic(r.type, r.width, 1, true);
    q.fillStyle = '#110c17'; q.fillRect(x, 1.5, w, 45); // nothing of the rock shows through a room
    if (p) { q.globalAlpha = see; q.drawImage(p.bg, x, 2, w, 44); if (p.fg) { const [fx, fy, fw, fh] = p.at; q.drawImage(p.fg, x + fx, 2 + fy, fw, fh); } q.globalAlpha = 1; } else {
      whole = false;
      q.fillStyle = `rgba(30,34,52,${see * 0.9})`; q.fillRect(x + 1.5, 2, w - 3, 44);
    }
    // the edge of the room, just catching the light
    q.fillStyle = `rgba(150,170,210,${0.12 * see})`; q.fillRect(x, 2, 0.8, 44); q.fillRect(x + w - 0.8, 2, 0.8, 44);
  }
  // Haze: thicker lower down, and thicker the deeper you go.
  const air = ['#3a3040', '#343a48', '#46302c', '#26344a', '#302644', '#16121e'][tier], a = 0.1 + (1 - see) * 0.5;
  q.fillStyle = ramp(q, 0, 0, 0, FLOOR_H, rgba('#0a0710', 0.5 * (1 - see) + 0.1), rgba(air, a * 0.6), rgba(air, a)); q.fillRect(0, 0, WORLD_W, FLOOR_H);
  for (let i = 0; i < 7; i++) { const s = n * 9 + i, d = dot(mixHex(air, '#8a90a8', 0.25)), w = 60 + roll(s) * 90; q.globalAlpha = 0.2; q.drawImage(d, roll(s + 1) * (WORLD_W + 60) - 30 - w / 2, 22 + roll(s + 2) * 18 - 13, w, 30); }
  q.globalAlpha = 1;
  // The slabs between.
  q.fillStyle = ramp(q, 0, FLOOR_H - 2.4, 0, FLOOR_H, '#3b333a', '#241d24'); q.fillRect(0, FLOOR_H - 2, WORLD_W, 2); q.fillStyle = '#2c252c'; q.fillRect(0, 0, WORLD_W, 1.8);
  return whole;
}

// ------------------------------------------------------- people still asleep ---
const pods = new Map();
/** The berth and the face in it, painted once for each sleeper. */
function podPage(i) {
  const img = art.pic('cryo'); if (!img || headless) return null;
  let c = pods.get(i);
  if (c) return c;
  if (pods.size > 60) pods.clear();
  c = surf(img.width, img.height); const q = c.getContext('2d'), u = img.width / 14; // the picture is 14 by 28 world units
  q.scale(u, u);
  q.save(); q.beginPath(); q.ellipse(7, 10, 4.1, 7.4, 0, 0, TAU); q.rect(3, 6, 8, 9); q.clip();
  q.fillStyle = ramp(q, 0, 3, 0, 17, '#bdeef2', '#5fb4c8', '#2f6f8c'); q.fillRect(2, 2, 10, 16);
  q.fillStyle = '#5f86a0'; q.beginPath(); q.ellipse(7, 18.2, 4.6, 4.8, 0, 0, TAU); q.fill();
  const look = lookOf({ portraitSeed: 104729 * (i + 2), age: 20 + ((i * 17) % 38), gender: i % 2 ? 'm' : 'f' });
  q.save(); q.translate(7, 12.6); q.scale(0.17, 0.17); drawHead(q, look, OUTFITS.base, { look: 0.12, blink: 1 }, { bare: true, pale: true }); q.restore();
  // frost, creeping in from the edges
  q.fillStyle = 'rgba(150,216,232,.26)'; q.fillRect(2, 2, 10, 16);
  for (let k = 0; k < 26; k++) { const a = roll(k + i) * TAU, r = 0.86 + roll(k + 40) * 0.2, s = 1.3 + roll(k + 80) * 1.7; q.globalAlpha = 0.5; q.drawImage(dot('#eefcff'), 7 + cos(a) * 4 * r - s, 10 + sin(a) * 7.2 * r - s, s * 2, s * 2); }
  q.globalAlpha = 0.5; q.fillStyle = '#ffffff'; q.beginPath(); q.moveTo(4.2, 11.5); q.lineTo(8.4, 3.2); q.lineTo(9.6, 3.6); q.lineTo(4.4, 14); q.fill();
  q.restore(); q.globalAlpha = 1; q.drawImage(img, 0, 0, 14, 28);
  pods.set(i, c); return c;
}
/**
 * Somebody asleep in a standing berth, 13 wide and 26 tall. x is the middle of
 * its foot, `foot` the floor it stands on, t seconds (0 for no movement), i who.
 */
export function drawSleeperPod(ctx, { x, foot, t = 0, i = 0 }) {
  const c = podPage(i), beat = 0.5 + 0.5 * sin(t * 1.1 + i * 1.7);
  ctx.fillStyle = 'rgba(16,6,18,.4)'; ctx.beginPath(); ctx.ellipse(x, foot, 7.6, 1.6, 0, 0, TAU); ctx.fill();
  if (c) ctx.drawImage(c, x - 6.5, foot - 26, 13, 26); else { ctx.fillStyle = '#d3d7cd'; ctx.fillRect(x - 5.5, foot - 25, 11, 25); ctx.fillStyle = '#6fb8c8'; ctx.fillRect(x - 3, foot - 22, 6, 13); }
  shine(ctx, '#6fdcf0', x, foot - 16.6, 10, 13, 0.16 + 0.24 * beat); shine(ctx, '#ffb04a', x + 1.4, foot - 6.4, 2, 2, t && floor(t * 2 + i) % 5 === 0 ? 0 : 0.6);
}
