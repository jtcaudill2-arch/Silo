/** fx.js: sparks, steam and dust, and the numbers that rise off a room. Drawn only, never saved. */
import { BAL } from '../config/balance.js';
import { FONTS, WORLD_W, FLOOR_H } from './canvas.js';
import { storeysOf, isUp, isReady, topOf, mainOf, floorAt, middleOf as centreOf } from './decks.js';
import { puff, shine, PARTICLE_MARKS } from './life.js';
import { isLit } from './lit.js';
import { stamp, put, wordsWide } from './stamps.js';
import * as art from './art.js';

let seed = 1234567;
export const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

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
  for (const r of rooms) for (const q of storeysOf(r.floor)) {
    if (cam.blackout && !cam.blackout.has(r.floor)) continue; // nothing runs in the dark
    const x = 0, y = topOf(q) + BAL.render.roomTop, lit = isLit(state, r), up = isUp(q);
    if (!isReady(r, q)) continue;
    if (!lit) { if (rnd() < 0.2 * k) emit(rnd() * WORLD_W, y + 2, 0, 4, 1000, '#7f9dc4', 0.6, 60); continue; } // a drip in the dark
    const marks = art.roomMarks(r.type, r.rank, up);
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      if (!PARTICLE_MARKS.has(m.k)) continue;
      // Sparks come in bursts, a second on and a few off.
      if (m.k === 'spark' && (cam.time * 0.001 + i * 1.3 + q) % 4 > 1.1) continue;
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
/**
 * Words that rise off a place and go. `picture` is an icon to stand in front of
 * them, or null. `wait` ms before they show, so a floor of rooms counts off one by
 * one. With `from` the picture flies there from somewhere else first; then there
 * may be no words. What something has become, "63 → 96", is the news of a whole
 * floor: it is large, it comes up in the middle of that floor wherever on it `y`
 * is, and it stays longer. A second line of it is small.
 */
export function float(x, y, text, picture = null, tone = 'good', wait = 0, from = null) {
  const news = text.includes('→'), at = news ? centreOf(floorAt(y)) + 6 : y, old = news ? F.findIndex((f) => f.news && f.y === at) : -1;
  if (old >= 0) F.splice(old, 1); // a floor has one piece of news at a time
  if (F.length < BAL.render.fx.maxFloats) F.push({ x, y: at, text, picture, tone, t: -wait, from, news });
}
/** Whatever was to be said between these two heights is not true any more. */
export function unsay(y0, y1) { for (let i = F.length - 1; i >= 0; i--) { const { y, from } = F[i]; if ([y, from?.y].some((v) => v > y0 && v < y1)) F.splice(i, 1); } }
/** The middle of the part of a room that is on the glass, or null if hardly any of it is. */
function middleOf(room, cam) {
  const half = cam.w / cam.scale / 2, y = topOf(mainOf(room.floor));
  const lo = Math.max(0, cam.camX - half), hi = Math.min(WORLD_W, cam.camX + half);
  if (hi - lo < 20 || y + FLOOR_H / 2 < cam.camY || y + FLOOR_H / 2 > cam.camY + cam.viewWorldH()) return null;
  // Starts at head height and stops against the ceiling; with the whole floor on the glass, to the right of the stair.
  return { x: (lo + hi) / 2 + (cam.isClose ? 0 : 62), y: y + 9 + BAL.render.fx.floatRise };
}
export function clearFloats() { F.length = 0; }
/** Drawn at one size on the glass, however close the camera is, and a size smaller from far off. */
export function drawFloats(ctx, dt, still, cam) {
  const { floatMs, floatRise, newsMs, newsRise, newsPx, flyMs } = BAL.render.fx;
  for (let i = F.length - 1; i >= 0; i--) {
    const f = F[i];
    if (f.news && cam.due.has(floorAt(f.y))) continue; // nobody has looked yet
    f.t += dt;
    if (f.t < 0) { if (f.from && !still && f.t > -flyMs) drawFlying(ctx, cam, f, 1 + f.t / flyMs); continue; }
    const last = f.news ? newsMs : f.text ? floatMs : floatMs * 0.3, up = f.news ? newsRise : floatRise;
    if (f.t > last) { F.splice(i, 1); continue; }
    const size = (f.news ? newsPx : f.picture === 'scrap' ? 13 : f.text ? 16 : 22) + (cam.isClose ? 2 : 0); // scrap comes every part of the day, and is not to be in the way
    const k = f.t / last, rise = still ? 1 : 1 - (1 - k) ** 3, pop = still ? 1 : Math.min(1, 0.6 + k * 6) * (1 + 0.12 * Math.max(0, 1 - Math.abs(k * 9 - 1)));
    const s = stamp(`float ${f.text} ${f.picture} ${f.tone} ${size}`, cam.dpr, () => {
      const [text, more] = f.text.split('\n'), font = `700 ${size}px ${FONTS.num}`, under = `700 15px ${FONTS.num}`, pic = f.picture ? size + (f.news ? 8 : 3) : 0, h = size + (f.news ? 12 : 7), edge = f.news ? 6.5 : 4, wide = Math.ceil(wordsWide(font, text)) + pic + 7, w = more ? Math.max(wide, Math.ceil(wordsWide(under, more)) + 7) : wide;
      return [w, more ? h + 16 : h, (g, icon) => { // outlined, with nothing behind it: it is only passing
        const at = (w - wide) / 2, say = (t, as, x, y) => { g.font = as; g.strokeText(t, x, y); g.fillText(t, x, y); };
        if (pic) icon(f.picture, at + 1, (h - pic) / 2, pic);
        g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(29,18,24,.92)'; g.fillStyle = TONES[f.tone] || TONES.good; g.lineWidth = edge;
        say(text, font, at + pic + 3.5, h / 2 + 0.5);
        if (more) { g.lineWidth = 4.5; say(more, under, (w - wordsWide(under, more)) / 2, h + 5); }
      }];
    });
    if (!s) continue;
    const x = cam.screenX(f.x) - s.w / 2; // the news is on the glass even if the middle of the floor is not
    put(ctx, s, f.news ? Math.max(6, Math.min(cam.w - s.w - 6, x)) : x, cam.screenY(f.y + (f.news ? newsRise : 0) - up * rise) - s.h / 2, k < 0.75 ? 1 : (1 - k) / 0.25, pop);
  }
}
/** On its way from one floor to another, in a bow over whatever is between them, with a few smaller ones after it. */
function drawFlying(ctx, cam, { x, y, from, picture }, k) {
  const s = stamp(`flying ${picture}`, cam.dpr, () => [31, 31, (g, icon) => icon(picture, 1, 1, 29)]), bow = Math.min(64, 26 + Math.abs(y - from.y) * 0.16);
  for (let i = 3; i >= 0; i--) {
    const u = k - i * 0.055, q = 1 - u;
    if (u <= 0) continue;
    const e = u * u * (3 - 2 * u), wx = from.x + (x - from.x) * e + bow * Math.sin(Math.PI * e), wy = from.y + (y - from.y) * e, sx = cam.screenX(wx), sy = cam.screenY(wy);
    if (!i) shine(ctx, sx, sy, 30, picture === 'heart' ? '#ff8f8a' : '#ffb27a', 0.55);
    if (s) put(ctx, s, sx - s.w / 2, sy - s.h / 2, (i ? 0.5 - i * 0.12 : 1) * Math.min(1, u * 8), (i ? 0.8 - i * 0.14 : 1) * (0.75 + 0.35 * Math.sin(Math.PI * Math.min(1, Math.max(0, 1 - q)))));
  }
}
/**
 * Once a part of the day: the scrap the floors on the glass just made. `paid` is room
 * id -> amount.
 */
export function floatPaid(paid, rooms, cam) {
  const made = rooms.filter((r) => Math.round(paid[r.id] || 0) >= 1 && middleOf(r, cam));
  // Too many for the eye: the ones nearest the middle of the glass, still counted off from the top.
  const mid = cam.camY + cam.viewWorldH() / 2, far = (r) => Math.abs(topOf(mainOf(r.floor)) + FLOOR_H / 2 - mid);
  const shown = new Set([...made].sort((a, b) => far(a) - far(b)).slice(0, BAL.render.fx.paidAtOnce));
  const list = made.filter((r) => shown.has(r));
  list.forEach((r, i) => { const at = middleOf(r, cam); float(at.x, at.y, `+${Math.round(paid[r.id])}`, 'scrap', 'good', 110 * i); });
}
/** Dust and sparks when a room comes back. */
export function burst(x, y, w, colour) {
  for (let i = 0; i < BAL.render.fx.burst; i++) {
    if (i % 3) emit(x + rnd() * w, y + 34 - rnd() * 8, rnd() * 24 - 12, -14 - rnd() * 26, 700 + rnd() * 700, colour, 0.8, 26, 'spark');
    else emit(x + rnd() * w, y + 42, rnd() * 10 - 5, -4 - rnd() * 6, 1300 + rnd() * 700, '#e8d9bd', 4, 0, 'puff');
  }
}
