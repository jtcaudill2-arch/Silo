/** fx.js — light, particles and floating numbers. Render-only. */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { roomCapability } from '../sim/economy.js';
import { PALETTE, SLOT_W, FLOOR_H } from './canvas.js';
import { withAlpha } from './floors.js';
import { isLit, roomProgress } from './lit.js';
import * as sprites from './sprites.js';

let seed = 1234567;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

// ---- light ----------------------------------------------------------------
const glows = new Map();
/** One lamp's pool of light, 64x40, additive. Baked once per colour. */
export function glow(colour) {
  if (typeof document === 'undefined') return null; // headless tests
  if (glows.has(colour)) return glows.get(colour);
  const c = document.createElement('canvas'); c.width = 64; c.height = 40;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 4, 2, 32, 8, 38);
  gr.addColorStop(0, withAlpha(colour, 0.55)); gr.addColorStop(0.35, withAlpha(colour, 0.22)); gr.addColorStop(1, withAlpha(colour, 0));
  g.fillStyle = gr; g.fillRect(0, 0, 64, 40);
  glows.set(colour, c); return c;
}

// ---- particles -------------------------------------------------------------
const MAX = BAL.render.fx.maxParticles;
const P = Array.from({ length: MAX }, () => ({ life: 0 }));
let head = 0;
export function emit(x, y, vx, vy, life, colour, size = 1, grav = 0) {
  const p = P[head]; head = (head + 1) % MAX;
  p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.c = colour; p.s = size; p.g = grav;
}
/** What a running room gives off. rate = particles per second per bay. */
const EMIT = {
  water_reclaimer: [1.2, (x, y) => emit(x + 40, y + 8, rnd() * 4 - 2, -7, 1400, PALETTE.bone, 2, -2)],
  cafeteria: [1.0, (x, y) => emit(x + 14 + rnd() * 30, y + 14, 0, -6, 1200, PALETTE.bone, 2, -2)],
  hydroponics: [1.2, (x, y) => emit(x + rnd() * 64, y + 8 + rnd() * 20, rnd() * 3 - 1.5, 2, 2600, PALETTE.verdigris, 1, 0)],
  generator_hall: [1.6, (x, y) => emit(x + 20 + rnd() * 6, y + 6, rnd() * 6 - 3, -5, 900, PALETTE.concreteLit, 2, -3)],
  workshop: [3.0, (x, y) => emit(x + 26, y + 24, rnd() * 40 - 20, -20 - rnd() * 20, 420, PALETTE.sodium, 1, 110)],
  foundry: [4.0, (x, y) => emit(x + 44, y + 22, rnd() * 34 - 17, -22 - rnd() * 14, 500, PALETTE.sodium, 1, 110)],
  reactor: [1.0, (x, y) => emit(x + 32, y + 6, rnd() * 4 - 2, -4, 1500, PALETTE.bone, 2, -2)],
};
export function stepAmbient(state, rooms, dt, cam) {
  if (state.settings.reducedMotion) return;
  const k = Math.min(dt, 50) / 1000;
  for (const r of rooms) {
    const x = r.slot * SLOT_W, y = (r.floor - 1) * FLOOR_H + 1;
    if (isLit(state, r)) {
      const e = EMIT[r.type];
      if (e && rnd() < e[0] * r.width * k) e[1](x + Math.floor(rnd() * r.width) * SLOT_W, y);
    } else if (rnd() < 0.05 * r.width * k) {
      emit(x + rnd() * r.width * SLOT_W, y + 4, 0, 6, 900, '#5a7095', 1, 60); // a drip in the dark
    }
  }
}
export function drawParticles(ctx, dt) {
  const k = Math.min(dt, 50) / 1000;
  for (const p of P) {
    if (p.life <= 0) continue;
    p.life -= dt; p.vy += p.g * k; p.x += p.vx * k; p.y += p.vy * k;
    ctx.globalAlpha = Math.max(0, Math.min(1, (p.life / p.max) * 0.9));
    ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s);
  }
  ctx.globalAlpha = 1;
}

/** The mark for a store, or for people and study, which are not stores. */
export const resIcon = (key) => (key === 'people' ? 'ui_nav_population0' : key === 'research' ? 'ui_nav_research0' : `ui_res_${key}0`);

// ---- floating numbers -------------------------------------------------------
const F = [];
/** `wait` ms before it shows, so a floor of rooms counts off one by one. */
export function float(x, y, n, res, good = true, wait = 0) {
  if (F.length < BAL.render.fx.maxFloats) F.push({ x, y, n, res, good, t: -wait });
}
export function clearFloats() { F.length = 0; }
export function floatCount() { return F.length; }
export function drawFloats(ctx, dt, still = false) {
  const { floatMs, floatRise } = BAL.render.fx;
  for (let i = F.length - 1; i >= 0; i--) {
    const f = F[i]; f.t += dt;
    if (f.t < 0) continue;
    if (f.t > floatMs) { F.splice(i, 1); continue; }
    const k = f.t / floatMs, y = Math.round(f.y - (still ? floatRise : floatRise * (1 - (1 - k) ** 3)));
    ctx.globalAlpha = k < 0.75 ? 1 : (1 - k) / 0.25;
    const w = 20 + String(f.n).length * 8, left = Math.round(f.x - w / 2);
    ctx.fillStyle = 'rgba(18,20,22,0.92)'; ctx.fillRect(left - 2, y - 1, w + 4, 14);
    sprites.draw(ctx, resIcon(f.res), left, y, 12, 12);
    ctx.fillStyle = f.good ? PALETTE.sodium : PALETTE.rust;
    ctx.fillRect(left + 13, y + 5, 6, 2); if (f.good) ctx.fillRect(left + 15, y + 3, 2, 6);
    sprites.drawNumber(ctx, f.n, left + 21, y + 1, 2);
  }
  ctx.globalAlpha = 1;
}
/** Once a shift: what each room on screen just made. Returns how many made anything. Power is not a store, so it never floats. */
export function floatHarvest(state, rooms) {
  let i = 0;
  for (const r of rooms) {
    if (!isLit(state, r) || roomProgress(state, r)) continue; // its bar is already there
    const cap = roomCapability(state, r);
    const top = Object.entries(getRoom(r.type)?.produces || {}).find(([k]) => k !== 'power');
    if (!top || top[1] * cap < 0.5) continue;
    // Starts at head height and stops against the ceiling, clear of the faces.
    float((r.slot + r.width / 2) * SLOT_W, (r.floor - 1) * FLOOR_H + 4 + BAL.render.fx.floatRise,
      Math.round(top[1] * cap), top[0], true, 110 * i++);
  }
  return i;
}
/** Dust and sparks when a room comes back. */
export function burst(x, y, w, colour) {
  for (let i = 0; i < BAL.render.fx.burst; i++) {
    emit(x + rnd() * w, y + 30 - rnd() * 8, rnd() * 16 - 8, -10 - rnd() * 22, 900 + rnd() * 900,
      i % 3 ? colour : PALETTE.bone, i % 3 ? 1 : 2, 12);
  }
}
