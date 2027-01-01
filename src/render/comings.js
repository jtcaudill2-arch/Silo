/**
 * comings.js: what has just happened to somebody, shown for a moment.
 *
 * Somebody new comes in through the big door with their name over them, and a
 * star, a heart or a sparkle goes up over a head. This is kept on the renderer, never saved, and
 * all of it has an end.
 */
import { BAL } from '../config/balance.js';
import { drawIcon } from '../ui/icons.js';
import { FONTS } from './canvas.js';
import { emit } from './fx.js';
import { shine } from './life.js';
import { lookOf } from './look.js';
import { nameEdge } from './tags.js';
import { drawThoughts } from './thoughts.js';
import { goIn, stepRide } from './yard.js';
import { families } from '../sim/groups.js';
import { theFamily } from '../data/names.js';

const R = BAL.render, C = R.crowd, M = R.moments;

/** Somebody has joined. Whoever waited outside comes in through the big door when they get to it, and the name of each family goes up over them. */
export function joined(cam, { people, how = '' }) {
  if (how.startsWith('Born') || !cam.crowd) return;
  const through = goIn(cam, people);
  people.forEach((p, i) => cam.crowd.starts.set(p.id, { n: 1, x: p.legend ? R.door.at : C.gate.door, wait: through.get(p.id) ?? i * C.gate.apart, fade: true, load: 'bag' }));
  for (const who of families(people)) cam.moments.push({ kind: 'came', ids: [who[0].id], name: who.length > 2 ? theFamily(who[0].lastName) : who.map((p) => p.firstName).join(' and '), asked: cam.time, at: null, spots: new Map() });
}

// ---------------------------------------------------------- over their heads ---

const KINDS = { came: M.nameMs, star: M.starMs, pair: M.heartMs, born: M.heartMs, grown: M.heartMs };

/** Something in the news that is worth showing over a head. It waits a while for them to be on the glass. */
export function happened(cam, item) {
  if (!KINDS[item.kind] || !item.who?.length) return;
  cam.moments.push({ kind: item.kind, ids: [...item.who], stars: item.stars || 0, asked: cam.time, at: null, spots: new Map() });
  if (cam.moments.length > M.waiting) cam.moments.splice(cam.moments.findIndex((m) => m.at == null), 1);
}

/** Over somebody's head, or the head of whoever is carrying them. Null if they are not on the glass. */
function headOf(id, cam) {
  const p = cam.people.find((q) => (q.c.id === id || q.w?.baby === id) && !q.c.door);
  if (!p) return null;
  const tall = p.pose === 'sleep' ? 11 : R.personHeight * p.s * (lookOf(p.c).high || 1), sx = cam.screenX(p.x), sy = cam.screenY(p.y - tall);
  return sx < 22 || sx > cam.w - 22 || sy < 6 || sy > cam.h - 20 ? null : { x: p.x, y: p.y - tall, tall };
}
/** Whoever is jumping for it. */
export const jumping = (state, cam) => new Set(state.settings.reducedMotion ? [] : (cam.moments || []).filter((m) => m.at != null && cam.time - m.at < M.jumpMs && m.kind !== 'born').flatMap((m) => m.ids));

/** Start whatever has its turn, and forget what is over. A few at a time: they are for noticing one by one. */
export function stepMoments(state, cam) {
  const now = cam.time, home = stepRide(cam);
  if (home) cam.moments.push({ kind: 'pair', ids: home, asked: now, at: null, spots: new Map() });
  cam.moments = cam.moments.filter((m) => (m.at == null ? now - m.asked < M.waitMs : now - m.at < KINDS[m.kind]));
  let up = 0, last = -Infinity;
  // Two over the same spot would be neither.
  const busy = (a) => cam.moments.some((m) => m.at != null && [...m.spots.values()].some((b) => Math.abs(a.y - b.y) < 14 && Math.abs(a.x - b.x) * cam.scale < 90));
  for (const m of cam.moments) if (m.at != null) { up++; last = Math.max(last, m.at); }
  for (const m of cam.moments) {
    if (m.at == null) {
      if (up >= M.atOnce || (now - last < M.gapMs && m.kind !== 'came') || cam.carry) continue;
      if (m.kind === 'born' && m.ids.length === 1) m.ids.push(...Object.entries(state.people[m.ids[0]]?.bonds || {}).filter(([, tie]) => tie === 'parent').map(([id]) => Number(id)));
      const at = m.ids.map((id) => headOf(id, cam)).filter(Boolean);
      if (!at.length || at.some((a) => busy(a))) continue;
      m.at = now; up++; last = now;
    }
    if (m.at != null) for (const id of m.ids) { const at = headOf(id, cam); if (at) m.spots.set(id, at); else if (state.people[id]) m.spots.delete(id); }
  }
}

const twinkle = (ctx, x, y, r, turn = 0) => { // four points of light
  ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = turn + (i * Math.PI) / 4, q = i % 2 ? r * 0.26 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.closePath(); ctx.fill();
};

/** In screen pixels, over the names of the rooms. One size, or a little bigger up close, so a star is seen from the top of the silo. */
export function drawMoments(ctx, state, cam) {
  drawThoughts(ctx, state, cam);
  const still = state.settings.reducedMotion, px = Math.max(1, Math.min(1.35, cam.scale / 1.8)) * (state.settings.largeText ? 1.15 : 1);
  for (const m of cam.moments) {
    if (m.at == null) continue;
    const ms = KINDS[m.kind], k = (cam.time - m.at) / ms, fade = k > 0.82 ? (1 - k) / 0.18 : still ? 1 : Math.min(1, k * 12);
    let i = 0;
    for (const [id, at] of m.spots) {
      ctx.save(); ctx.translate(cam.screenX(at.x), cam.screenY(at.y)); ctx.scale(px, px); ctx.globalAlpha = fade;
      if (m.kind === 'came') drawName(ctx, m.name);
      else if (m.kind === 'star') drawStars(ctx, state.people[id]?.firstName || '', m, k, still, fade, cam.screenX(at.x) / px, cam.w / px, () => sparks(at, cam), nameEdge(state, cam, cam.screenY(at.y) - 36 * px, cam.screenY(at.y) - 8 * px) / px);
      else if (m.kind === 'grown') drawSparkle(ctx, k, still, at.tall * (cam.scale / px), fade);
      else drawHeart(ctx, k, still, i, m.kind === 'born' && id === m.ids[0] ? 17 : 24);
      ctx.restore(); i++;
    }
  }
  ctx.globalAlpha = 1;
}

const pop = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2); // up past its size and back

const sparks = (at, cam) => { for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; emit(at.x, at.y - 22 / cam.scale, Math.cos(a) * (16 + (i % 3) * 8), Math.sin(a) * 18 - 10, 620 + (i % 4) * 120, '#ffd76a', 0.7, 34, 'spark'); } };

/** A plate with words on it, over somebody's head. */
function plate(ctx, left, y, w, line) {
  ctx.fillStyle = 'rgba(29,18,24,.92)'; ctx.beginPath(); ctx.roundRect(left, y - 12, w, 24, 12); ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = 1.5; ctx.stroke();
}
const lettered = (ctx, words) => { ctx.font = `700 14px ${FONTS.display}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; return ctx.measureText(words)?.width || words.length * 8; };
/** Who it is that comes in. */
function drawName(ctx, words) {
  const w = lettered(ctx, words) + 22;
  plate(ctx, -w / 2, -19, w, 'rgba(255,241,208,.35)');
  ctx.fillStyle = '#fff1d0'; ctx.fillText(words, 11 - w / 2, -18);
}

/** All the stars they have now, the new one landing last, on a plate with their name. `from` the left of the glass, which is `wide`, and nothing goes over the names of places, which end at `edge`. */
function drawStars(ctx, name, m, k, still, fade, from, wide, burst, edge) {
  const n = Math.max(1, m.stars), step = 15, big = 34, rise = still ? 1 : 1 - (1 - Math.min(1, k * 4)) ** 3, y = -10 - rise * 12;
  const words = lettered(ctx, name), w = words + 26 + (n - 1) * step + 28, left = Math.min(wide - from - w - 10, Math.max(4 - from, edge - from, -w / 2));
  plate(ctx, left, y, w, 'rgba(240,194,74,.85)');
  ctx.fillStyle = '#fff1d0'; ctx.fillText(name, left + 11, y + 1);
  const x0 = left + words + 25;
  for (let i = 0; i < n - 1; i++) drawIcon(ctx, 'star', x0 + i * step - 8, y - 8.5, 16);
  const x = x0 + (n - 1) * step + (n > 1 ? 10 : 4), land = still ? 1 : pop((k - 0.08) / 0.16);
  if (land <= 0) return;
  const beat = still ? 0.5 : 0.5 + 0.5 * Math.sin(k * 30), turn = still ? 0 : k * 3;
  shine(ctx, x, y, 34, '#ffc84a', (0.5 + 0.3 * beat) * fade);
  ctx.globalAlpha = fade;
  ctx.fillStyle = `rgba(255,224,130,${0.5 * land})`; ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = turn + (i * Math.PI) / 4; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a - 0.12) * 27 * land, y + Math.sin(a - 0.12) * 27 * land); ctx.lineTo(x + Math.cos(a + 0.12) * 27 * land, y + Math.sin(a + 0.12) * 27 * land); } ctx.fill();
  drawIcon(ctx, 'star', x - (big / 2) * land, y - (big / 2) * land, big * land);
  if (!still && !m.burst && k > 0.12) { m.burst = true; burst(); }
}

function drawHeart(ctx, k, still, i, size) {
  const late = still ? 1 : pop((k - i * 0.05) / 0.12), up = still ? 0.6 : k, x = still ? 0 : Math.sin(k * 9 + i * 2) * 4;
  if (late <= 0) return;
  drawIcon(ctx, 'heart', x - (size / 2) * late, -14 - up * 14 - (size / 2) * late, size * late);
}

/** All round them, a few at a time, from their feet to over their head. */
function drawSparkle(ctx, k, still, tall, fade) {
  shine(ctx, 0, tall * 0.5, tall * 0.7, '#ffe9a8', 0.42 * fade);
  ctx.globalAlpha = fade;
  for (let i = 0; i < 9; i++) {
    const at = still ? 0.5 : ((k * 2.4 + i * 0.37) % 1), side = (i % 2 ? 1 : -1) * (0.24 + ((i * 7) % 5) * 0.06) * tall, r = Math.sin(at * Math.PI) * (5 + (i % 3) * 2.4);
    ctx.fillStyle = i % 3 ? '#ffe28a' : '#ffffff'; twinkle(ctx, side, tall * (0.95 - (i / 9) * 1.15) - at * 7, r);
  }
}
