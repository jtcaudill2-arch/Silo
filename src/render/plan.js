/**
 * plan.js: a place that is not there yet, and who would like it.
 *
 * While the player is choosing, `cam.plan` is {type, floor, rank}. The
 * place is drawn on that floor as a ghost, half picture and half blueprint. The
 * rest of the silo steps back, but for the Homes it would change: a heart on
 * each it would please, with how many live there, a mark on each it would keep
 * awake, and the new face of the floor if it would have another one. A bracket down the side shows
 * how far it reaches. All of it glides when the plan does.
 *
 * What it would do is sim/build.js wouldReach. Nothing here decides anything.
 */
import { BAL } from '../config/balance.js';
import { getRoom, titleOf } from '../data/rooms.js';
import { wouldReach } from '../sim/build.js';
import { reckon, roomOn, isNear } from '../sim/reckon.js';
import { comforts, comfortAt, wordFor } from '../sim/comfort.js';
import { FONTS, WORLD_W } from './canvas.js';
import { yOf, heightOf, middleOf } from './decks.js';
import { lay, isFar } from './floors.js';
import { shine } from './life.js';
import { blueprint } from './blueprint.js';
import { stamp, put, wordsWide } from './stamps.js';
import { FACES } from './said.js';
import * as art from './art.js';

const P = BAL.render.plan, TOP = BAL.render.roomTop, ROOM_H = BAL.render.roomHeight;
const INK = '#1d1218', PAPER = '#fff0d2', PLEASED = '#ff8f7a';
const clamp = (v) => Math.max(0, Math.min(1, v));
const nearer = (from, to, dt, ms) => (Math.abs(to - from) < 0.002 ? to : from + (to - from) * (1 - Math.exp(-dt / ms)));

/** What it would do, floor by floor: {from, to, marks: [{n, kind, count, face}], total, hear}. */
function effect(state, { type, floor, rank = 1 }) {
  const w = wouldReach(state, floor, type, { rank }), r = reckon(state), now = comforts(state).homes, marks = [];
  const lives = (n) => r.living.get(String(n))?.length || 0, value = (n) => now.get(String(n))?.value ?? 0;
  for (const n of new Set([...w.homes, ...w.noisy])) {
    const pleased = w.homes.includes(n), kept = w.noisy.includes(n);
    const then = value(n) + (pleased ? BAL.comfort.lamp : 0) + (kept ? BAL.comfort.noise : 0);
    const word = wordFor(then);
    marks.push({ n, kind: kept && !pleased ? 'noise' : 'heart', count: lives(n), face: word === wordFor(value(n)) ? '' : FACES[word] }); // the face only if it would be another one
  }
  return { from: w.from, to: w.to, near: isNear(type), marks, total: w.near, hear: w.hear, home: type === 'residences' ? FACES[comfortAt(state, floor).word] : null };
}

/** Follow the plan: what is wanted is worked out when it changes, and everything on the glass goes there over a moment. */
export function stepPlan(state, cam, dt) {
  const want = cam.plan, now = state.settings.reducedMotion;
  if (!want && !cam._plan) return;
  const p = (cam._plan ??= { k: 0, y: want.floor, marks: new Map(), side: 0 });
  if (want) {
    const key = `${want.type} ${want.floor} ${want.rank} ${state.rev}`;
    if (p.key !== key) {
      const moved = p.want?.floor !== want.floor, off = middleOf(want.floor) - (cam.glide ? cam.glide.world.y - cam.viewWorldH() / 2 : cam.targetY), other = moved || p.want?.type !== want.type;
      p.key = key; p.want = { rank: 1, ...want }; p.does = effect(state, want);
      for (const m of p.marks.values()) m.to = 0;
      for (const m of p.does.marks) p.marks.set(m.n, { v: p.marks.get(m.n)?.v || 0, wait: other ? Math.abs(m.n - want.floor) * P.stepMs : 0, ...m, to: 1 });
      if (p.k === 0) { p.y = want.floor; p.from = p.to = want.floor; }
      if (moved && (off < 0 || off > cam.viewWorldH() * 0.6)) cam.focusFloor(want.floor, now, BAL.feel.focusAt); // out of sight, or behind the sheet
    }
  }
  p.k = now ? (want ? 1 : 0) : clamp(p.k + (want ? dt : -dt) / P.fadeMs);
  if (!want && p.k === 0) { cam._plan = null; return; }
  const ms = now ? 0.001 : P.glideMs;
  p.y = nearer(p.y, p.want.floor, dt, ms); p.from = nearer(p.from, p.does.from, dt, ms); p.to = nearer(p.to, p.does.to, dt, ms);
  p.side = nearer(p.side, p.does.near && want ? 1 : 0, dt, ms);
  for (const [n, m] of p.marks) {
    if (m.wait > 0) { m.wait -= dt; continue; }
    m.v = nearer(m.v, want ? m.to : 0, dt, now ? 0.001 : P.markMs);
    if (m.v === 0 && !m.to) p.marks.delete(n);
  }
}

/** Over the silo, in world units: the rest of it stepping back, and the ghost. */
export function drawPlan(ctx, state, cam, range) {
  const p = cam._plan;
  if (!p) return;
  const still = state.settings.reducedMotion, t = cam.time * 0.001, wave = still ? -9 : ((t / P.waveSeconds) % 1) * (p.to - p.from + 3) * 0.75;
  const L = cam.xL, wide = cam.w / cam.scale + 1;
  if (range.from === 1 && cam.camY < 0) veil(ctx, L, cam.camY - 1, wide, 1 - cam.camY, p.k);
  for (let n = range.from; n <= range.to; n++) {
    const y = yOf(n), high = heightOf(n), m = p.marks.get(n), own = clamp(1 - Math.abs(n - p.y)), shows = Math.max(own, (m?.v || 0) * 0.92);
    veil(ctx, L, y, wide, high + 0.2, p.k * (1 - shows));
    if (!m || m.v < 0.02) continue;
    // Warm where it would please, with the light of it going by from floor to floor; red where it would keep them awake.
    const by = Math.exp(-((Math.abs(n - p.y) - wave) ** 2) * 2.2);
    if (m.kind === 'heart') for (const x of [70, 192, 314]) shine(ctx, x, y + high * 0.54, 120, '#ffb060', (0.1 + 0.2 * by) * m.v * p.k, high * 0.84);
    else { ctx.fillStyle = `rgba(196,52,38,${(0.2 + 0.12 * by) * m.v * p.k})`; ctx.fillRect(0, y + TOP, WORLD_W, high - TOP * 2); }
  }
  ghost(ctx, state, cam, p, still ? 0 : t);
}
const veil = (ctx, x, y, w, h, a) => { if (a > 0.01) { ctx.fillStyle = `rgba(16,10,24,${P.veil * a})`; ctx.fillRect(x, y, w, h); } };

function ghost(ctx, state, cam, p, t) {
  const { type, rank, floor } = p.want, one = floor === 1, high = heightOf(floor), y0 = middleOf(p.y) - high / 2, there = roomOn(state, floor), far = isFar(cam);
  if (there?.type !== type || there.rank !== rank) {
    // Upstairs only on paper, until there would be somebody there.
    for (const up of one ? [false] : [true, false]) {
      const paper = up && rank <= BAL.silo.unfinished, y = y0 + (one ? TOP : up ? TOP + 1 : high - ROOM_H - TOP - 1), pic = paper ? 3 : rank;
      const real = art.roomPic(type, pic, false, far) || art.standIn(type, pic, false, far), lines = blueprint(type, pic);
      ctx.globalAlpha = p.k;
      if (real && !paper) { lay(ctx, cam, real.bg, y, undefined, up); if (real.fg) lay(ctx, cam, real.fg, y, real.at, up); } else { ctx.fillStyle = '#24588f'; ctx.fillRect(0, y, WORLD_W, ROOM_H); }
      if (lines) { ctx.globalAlpha = p.k * ((paper ? 0.8 : 0.42) + 0.14 * Math.sin(t * 2.1)); lay(ctx, cam, lines, y, undefined, up); }
    }
    ctx.globalAlpha = 1;
  }
  // Its edge, drawn in chalk and never quite still.
  const edge = (style, wide) => { ctx.strokeStyle = style; ctx.lineWidth = wide; ctx.beginPath(); ctx.roundRect(1.8, y0 + 2.6, WORLD_W - 3.6, high - 5.2, 3); ctx.stroke(); };
  edge(`rgba(96,170,240,${0.3 * p.k})`, 7); edge(`rgba(22,44,80,${0.8 * p.k})`, 3);
  ctx.setLineDash([9, 5]); ctx.lineDashOffset = -t * 7;
  edge(`rgba(226,243,255,${p.k})`, 1.7);
  ctx.setLineDash([]);
}

/** Over that, in css pixels: the bracket, the hearts and the name. */
export function drawPlanMarks(ctx, state, cam) {
  const p = cam._plan;
  if (!p) return;
  const beat = state.settings.reducedMotion ? 0 : Math.sin(cam.time / 260), big = state.settings.largeText ? 1.15 : 1;
  if (p.side > 0.02) bracket(ctx, cam, p, p.k * p.side);
  const right = cam.w - 8 - P.sidePx * p.side, end = clearOf(cam, p), off = { up: null, down: null };
  for (const [n, m] of p.marks) {
    const y = cam.screenY(middleOf(n)), way = y < 0 ? 'up' : y > end ? 'down' : '';
    if (m.v < 0.05) continue;
    if (way) { const o = (off[way] ??= { kind: m.kind, count: 0, face: '', way, v: 0 }); if (m.kind === o.kind) o.count += m.count; o.v = Math.max(o.v, m.v); continue; }
    const s = markStamp(cam, m, 13 * big), size = Math.min(1.12, 0.4 + 0.72 * m.v) * (m.kind === 'heart' ? 1 + 0.025 * beat : 1);
    put(ctx, s, right - s.w, y - s.h / 2, p.k * m.v, Math.abs(size - 1) < 0.015 ? 1 : size);
  }
  // Some of them are above the glass, or behind the sheet: how many, and which way.
  for (const o of [off.up, off.down]) if (o) { const s = markStamp(cam, o, 10 * big); put(ctx, s, right - s.w, o.way === 'up' ? 4 : end - s.h - 5, p.k * o.v); }
  nameOf(ctx, cam, p, big);
}

/** How much of the glass is clear of the sheet, in css pixels from the top. Looked up now and then: it asks the page. */
function clearOf(cam, p) {
  if (!(cam.time - p.looked < 200)) {
    p.looked = cam.time;
    const sheet = cam.under && document.querySelector('#sheet-root .sheet:last-of-type');
    p.clear = sheet ? Math.min(cam.h, sheet.getBoundingClientRect().top - cam.canvas.getBoundingClientRect().top) : cam.h;
  }
  return p.clear;
}

/** "Heart 18", and how it would be to live there then. `way`: up or down, for those that are not on the glass. */
function markStamp(cam, { kind, count, face, way = '' }, px) {
  const bad = kind === 'noise';
  return stamp(`mark ${kind} ${count} ${face} ${way} ${px}`, cam.dpr, () => {
    const font = `700 ${px + 2}px ${FONTS.num}`, h = px + 14, pic = px + 7, w = Math.ceil(wordsWide(font, String(count))) + pic + 20 + (face || way ? pic + 4 : 0);
    return [w, h, (g, icon) => {
      g.fillStyle = INK; g.beginPath(); g.roundRect(0, 0, w, h, h / 2); g.fill();
      g.fillStyle = bad ? '#ffd9cc' : PAPER; g.beginPath(); g.roundRect(1.6, 1.6, w - 3.2, h - 3.2, h / 2); g.fill();
      icon(bad ? 'sound' : 'heart', 5, (h - pic) / 2, pic);
      g.font = font; g.textBaseline = 'middle'; g.fillStyle = bad ? '#7c1f14' : '#5a2420'; g.fillText(String(count), pic + 9, h / 2 + 0.8);
      if (face) icon(face, w - pic - 5, (h - pic) / 2, pic);
      if (!way) return;
      const x = w - pic / 2 - 6, r = pic * 0.3, d = way === 'up' ? -1 : 1;
      g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = bad ? '#7c1f14' : '#5a2420';
      g.beginPath(); g.moveTo(x - r, h / 2 - d * r * 0.5); g.lineTo(x, h / 2 + d * r * 0.5); g.lineTo(x + r, h / 2 - d * r * 0.5); g.stroke();
    }];
  });
}

/** Down the right-hand side, round every floor it reaches. */
function bracket(ctx, cam, p, k) {
  const x = cam.w - 5, half = heightOf(2) / 2, y0 = cam.screenY(Math.max(0, middleOf(p.from) - half)) + 3, y1 = cam.screenY(middleOf(p.to) + half) - 3, mid = cam.screenY(middleOf(p.y)), arm = 9;
  const path = () => { ctx.beginPath(); ctx.moveTo(x - arm, y0); ctx.lineTo(x - 4, y0); ctx.quadraticCurveTo(x, y0, x, y0 + 5); ctx.lineTo(x, y1 - 5); ctx.quadraticCurveTo(x, y1, x - 4, y1); ctx.lineTo(x - arm, y1); ctx.moveTo(x, mid); ctx.lineTo(x - arm + 1, mid); ctx.stroke(); };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha = k;
  ctx.strokeStyle = INK; ctx.lineWidth = 7; path();
  ctx.strokeStyle = PLEASED; ctx.lineWidth = 3.6; path();
  ctx.globalAlpha = 1;
}

/** What it is, on the ghost itself, with how many it is for altogether. */
function nameOf(ctx, cam, p, big) {
  const { type, rank } = p.want, { total, hear, home, near } = p.does, px = 15 * big, noisy = !!getRoom(type).noisy;
  const s = stamp(`plan ${type} ${rank} ${near && total} ${noisy && hear} ${home} ${px}`, cam.dpr, () => {
    const font = `700 ${px}px ${FONTS.display}`, num = `700 ${px}px ${FONTS.num}`, name = rank > 1 ? titleOf({ type, rank }) : getRoom(type).name, pic = px + 4, bits = [];
    if (near && total) bits.push(['heart', String(total)]);
    if (noisy && hear) bits.push(['sound', String(hear)]);
    if (home) bits.push([home, '']);
    const h = px + 13, start = Math.ceil(wordsWide(font, name)) + 13, w = Math.ceil(bits.reduce((x, [, t]) => x + pic + 9 + (t ? wordsWide(num, t) + 3 : 0), start)) + 10;
    return [w, h, (g, icon) => {
      g.fillStyle = 'rgba(14,30,56,.92)'; g.beginPath(); g.roundRect(0, 0, w, h, 9); g.fill();
      g.strokeStyle = 'rgba(200,230,255,.8)'; g.lineWidth = 1.4; g.beginPath(); g.roundRect(1.6, 1.6, w - 3.2, h - 3.2, 7.6); g.stroke();
      g.textBaseline = 'middle'; g.fillStyle = '#eaf6ff'; g.font = font; g.fillText(name, 11, h / 2 + 0.8);
      let x = start + 6;
      for (const [pic1, t] of bits) { icon(pic1, x, (h - pic) / 2, pic); x += pic + 3; if (t) { g.font = num; g.fillText(t, x, h / 2 + 0.8); x += wordsWide(num, t) + 9; } }
    }];
  });
  if (s) put(ctx, s, cam.w / 2 - s.w / 2, cam.screenY(middleOf(p.y)) - s.h / 2, p.k);
}
