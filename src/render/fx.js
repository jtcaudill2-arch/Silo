/** fx.js: sparks, steam and dust, and the numbers that rise off a room. Drawn only, never saved. */
import { BAL } from '../config/balance.js';
import { getRoom, STORED } from '../data/rooms.js';
import { drawIcon } from '../ui/icons.js';
import { FONTS, SLOT_W, FLOOR_H } from './canvas.js';
import { puff, shine, PARTICLE_MARKS } from './life.js';
import { isLit } from './lit.js';
import * as art from './art.js';

let seed = 1234567;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

// ---- particles -------------------------------------------------------------
const MAX = BAL.render.fx.maxParticles;
const P = Array.from({ length: MAX }, () => ({ life: 0 }));
let head = 0;
/** `kind`: 'dot' (a speck), 'spark' (a bright streak), 'puff' (soft, and it spreads). */
export function emit(x, y, vx, vy, life, colour, size = 1, grav = 0, kind = 'dot') {
  const p = P[head]; head = (head + 1) % MAX;
  p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.c = colour; p.s = size; p.g = grav; p.k = kind;
}
/** What a marked place in a running room lets go of: how many a second, and one of them. */
const GIVES = {
  steam: [2.2, (x, y, m) => emit(x + rnd() * 2 - 1, y, rnd() * 5 - 2.5, -8 - rnd() * 4, 1700, m.c || '#f2ece0', 2.6, -1, 'puff')],
  bubble: [2.4, (x, y, m) => { const r = m.r || 4; emit(x + (rnd() - 0.5) * r, y + r * 0.6, 0, -9 - rnd() * 6, 900, m.c || '#e8fff4', 0.6 + rnd() * 0.5, 0, 'bubble'); }],
  drip: [0.5, (x, y, m) => emit(x, y, 0, 2, 900, m.c || '#a8d8e0', 0.7, 90)],
  spark: [16, (x, y, m) => emit(x, y, rnd() * 60 - 30, -14 - rnd() * 34, 300 + rnd() * 260, m.c || '#ffd070', 0.7, 150, 'spark')],
};
export function stepAmbient(state, rooms, dt, cam) {
  if (state.settings.reducedMotion) return;
  const k = Math.min(dt, 50) / 1000;
  for (const r of rooms) {
    if (cam.blackout && !cam.blackout.has(r.floor)) continue; // nothing runs in the dark
    const x = r.slot * SLOT_W, y = (r.floor - 1) * FLOOR_H + BAL.render.roomTop, lit = isLit(state, r);
    if (!lit) { if (rnd() < 0.04 * r.width * k) emit(x + rnd() * r.width * SLOT_W, y + 2, 0, 4, 1000, '#7f9dc4', 0.6, 60); continue; } // a drip in the dark
    const marks = art.roomMarks(r.type, r.width, r.rank);
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      if (!PARTICLE_MARKS.has(m.k)) continue;
      // Sparks come in bursts, a second on and a few off.
      if (m.k === 'spark' && (cam.time * 0.001 + i * 1.3 + r.floor) % 4 > 1.1) continue;
      const [rate, give] = GIVES[m.k];
      if (rnd() < rate * k) give(x + m.x, y + m.y, m);
    }
  }
}
export function drawParticles(ctx, dt) {
  const k = Math.min(dt, 50) / 1000;
  for (const p of P) {
    if (p.life <= 0) continue;
    p.life -= dt; p.vy += p.g * k; p.x += p.vx * k; p.y += p.vy * k;
    const left = Math.max(0, p.life / p.max);
    if (p.k === 'puff') { puff(ctx, p.x, p.y, p.s * (1.3 + (1 - left) * 2.4), p.c, 0.34 * Math.sin(left * Math.PI)); continue; }
    if (p.k === 'spark') {
      ctx.globalAlpha = Math.min(1, left * 1.6); ctx.strokeStyle = p.c; ctx.lineWidth = p.s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); ctx.stroke();
      ctx.globalAlpha = 1; shine(ctx, p.x, p.y, 2.6, p.c, left * 0.5); continue;
    }
    ctx.globalAlpha = Math.min(1, left * 1.4);
    if (p.k === 'bubble') { ctx.strokeStyle = p.c; ctx.lineWidth = 0.35; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 7); ctx.stroke(); } else { ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.s * 0.62, 0, 7); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
}

// ---- floating numbers -------------------------------------------------------
const F = [];
const TONES = { good: '#ffd68a', bad: '#ff9a78', plain: '#f6e8c8' };
/** What each supply is drawn as. */
const PICTURE = { medicine: 'meds' };
export const pictureFor = (supply) => PICTURE[supply] || supply;
/**
 * Words that rise off a place and go. `picture` is an icon to stand in front of
 * them, or null. `wait` ms before they show, so a floor of rooms counts off one by one.
 */
export function float(x, y, text, picture = null, tone = 'good', wait = 0) {
  if (F.length < BAL.render.fx.maxFloats) F.push({ x, y, text, picture, tone, t: -wait });
}
/** The middle of the part of a room that is on the glass, or null if hardly any of it is. */
function middleOf(room, cam) {
  const half = cam.w / cam.scale / 2, y = (room.floor - 1) * FLOOR_H;
  const lo = Math.max(room.slot * SLOT_W, cam.camX - half), hi = Math.min((room.slot + room.width) * SLOT_W, cam.camX + half);
  if (hi - lo < 20 || y + FLOOR_H / 2 < cam.camY || y + FLOOR_H / 2 > cam.camY + cam.viewWorldH()) return null;
  return { x: (lo + hi) / 2, y: y + 9 + BAL.render.fx.floatRise }; // starts at head height, stops against the ceiling
}
/** The same, over a room. False if the room is not on the glass. */
export function floatOver(room, cam, text, picture, tone, wait) {
  const at = middleOf(room, cam);
  if (at) float(at.x, at.y, text, picture, tone, wait);
  return !!at;
}
export function clearFloats() { F.length = 0; }
/** Drawn at one size on the glass, however close the camera is. */
export function drawFloats(ctx, dt, still = false, scale = 1) {
  const { floatMs, floatRise } = BAL.render.fx;
  for (let i = F.length - 1; i >= 0; i--) {
    const f = F[i]; f.t += dt;
    if (f.t < 0) continue;
    if (f.t > floatMs) { F.splice(i, 1); continue; }
    const k = f.t / floatMs, rise = still ? 1 : 1 - (1 - k) ** 3, pop = still ? 1 : Math.min(1, 0.6 + k * 6) * (1 + 0.12 * Math.max(0, 1 - Math.abs(k * 9 - 1)));
    ctx.save(); ctx.translate(f.x, f.y - floatRise * rise); ctx.scale(pop / scale, pop / scale);
    ctx.globalAlpha = k < 0.75 ? 1 : (1 - k) / 0.25;
    ctx.font = `700 15px ${FONTS.num}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const lead = f.picture ? 21 : 4, w = lead + 6 + (ctx.measureText(f.text)?.width || f.text.length * 8);
    ctx.fillStyle = 'rgba(29,18,24,.88)'; ctx.beginPath(); ctx.roundRect(-w / 2 - 3, -11, w + 6, 22, 11); ctx.fill();
    if (f.picture) drawIcon(ctx, f.picture, -w / 2, -9, 18);
    ctx.fillStyle = TONES[f.tone] || TONES.good; ctx.fillText(f.text, -w / 2 + lead, 1);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
/**
 * Once a part of the day: what the rooms on the glass just made. `paid` is room
 * id -> amount. Power is not a store, so it never floats. Returns how many did.
 */
export function floatPaid(paid, rooms, cam) {
  const made = rooms.filter((r) => STORED.includes(getRoom(r.type).makes) && Math.round(paid[r.id] || 0) >= 1 && middleOf(r, cam));
  // Too many for the eye: the ones nearest the middle of the glass, still counted off from the top.
  const mid = cam.camY + cam.viewWorldH() / 2, far = (r) => Math.abs((r.floor - 0.5) * FLOOR_H - mid);
  const shown = new Set([...made].sort((a, b) => far(a) - far(b)).slice(0, BAL.render.fx.paidAtOnce));
  const list = made.filter((r) => shown.has(r));
  list.forEach((r, i) => floatOver(r, cam, `+${Math.round(paid[r.id])}`, pictureFor(getRoom(r.type).makes), 'good', 110 * i));
  return list.length;
}
/** Dust and sparks when a room comes back. */
export function burst(x, y, w, colour) {
  for (let i = 0; i < BAL.render.fx.burst; i++) {
    if (i % 3) emit(x + rnd() * w, y + 34 - rnd() * 8, rnd() * 24 - 12, -14 - rnd() * 26, 700 + rnd() * 700, colour, 0.8, 26, 'spark');
    else emit(x + rnd() * w, y + 42, rnd() * 10 - 5, -4 - rnd() * 6, 1300 + rnd() * 700, '#e8d9bd', 4, 0, 'puff');
  }
}
