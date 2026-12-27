/**
 * scene.js — everything that is not a room: sky, ruins, ground,
 * rock, the shaft's walls, and the sealed levels below the frontier.
 */
import { BAL, TIME } from '../config/balance.js';
import { manifestFor } from '../data/sections.js';
import { PALETTE, SLOT_W, FLOOR_H, WORLD_W } from './canvas.js';
import { withAlpha, lastExcavatedFloor, drawProgress } from './floors.js';
import { digProgress } from './lit.js';
import * as fx from './fx.js';
import * as sprites from './sprites.js';
import { threatFrame } from './battleScene.js';

export const SKY_H = 104;           // world px of open air above floor 1
const GROUND_H = 12;

// ---- small offscreen helpers ---------------------------------------------
const headless = typeof document === 'undefined';
const surf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** Night / dawn / day / dusk as [r,g,b,alpha] multiplied over the baked sky. */
const GRADE = [
  [0x16, 0x1a, 0x26, 0.66], [0x2a, 0x34, 0x46, 0.60], [0xa3, 0x4b, 0x2a, 0.40], [0xe8, 0xa3, 0x3d, 0.14],
  [0xd9, 0xd2, 0xc4, 0.00], [0xe8, 0xa3, 0x3d, 0.22], [0xa3, 0x4b, 0x2a, 0.46], [0x1c, 0x20, 0x2e, 0.72],
];
export function dayPhase(state) {
  const c = state.clock;
  return (c.shift + ((c.tick ?? 0) % TIME.ticksPerCycle) / TIME.ticksPerCycle) % 8;
}
export function gradeAt(phase) {
  const i = Math.floor(phase) % 8, j = (i + 1) % 8, t = phase - Math.floor(phase);
  return GRADE[i].map((v, k) => v + (GRADE[j][k] - v) * t);
}

/** Weather is cosmetic and a pure function of the day, so it needs no save. */
export function weatherOn(day) {
  let h = Math.imul(day + 11, 2654435761) >>> 0; h ^= h >>> 13;
  const r = (h % 1000) / 1000;
  return r < 0.55 ? { kind: 'clear', ash: 10 } : r < 0.85 ? { kind: 'ash', ash: 34 } : { kind: 'storm', ash: 80 };
}

const flakes = Array.from({ length: 80 }, (_, i) => ({
  x: (i * 97.3) % 1, sx: (i * 0.6180339) % 1, y: (i * 0.7548776) % 1, v: 0.5 + ((i * 37) % 50) / 50,
}));

let sky = null, skyKey = -1;
export function drawSurface(ctx, state, cam, camX) {
  const top = -SKY_H;
  if (cam.camY > 0) return;
  const phase = dayPhase(state);
  const [r, g, b, a] = gradeAt(phase);
  // Baked skyline, graded once per eighth of a shift into a 512-wide strip, then
  // one drawImage a frame. The multiply was a third of the sky's cost.
  const key = Math.floor(phase * 8);
  if (skyKey !== key && sprites.isLoaded() && !headless) {
    sky ??= surf(512, SKY_H + 60); skyKey = key;
    const q = sky.getContext('2d');
    q.globalCompositeOperation = 'source-over'; q.fillStyle = PALETTE.bone; q.fillRect(0, 0, 512, SKY_H + 60);
    for (const x of [0, 256]) sprites.draw(q, 'skyline', x, 60 + SKY_H - GROUND_H - 96 + 10, 256, 96);
    q.globalCompositeOperation = 'multiply'; q.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${a})`; q.fillRect(0, 0, 512, SKY_H + 60);
  }
  const par = Math.round(camX * 0.4), vwAll = cam.w / cam.scale;
  if (sky) for (let x = Math.floor((camX - par) / 512) * 512 + par; x < camX + vwAll; x += 512) ctx.drawImage(sky, x, top - 60);
  // Ash.
  const wx = weatherOn(state.clock.day);
  const still = state.settings.reducedMotion;
  const t = still ? 0 : cam.time * 0.001, vw = cam.w / cam.scale;
  ctx.fillStyle = withAlpha(PALETTE.bone, wx.kind === 'storm' ? 0.55 : 0.4);
  const wind = wx.kind === 'storm' ? 60 : 9;
  for (let i = 0; i < wx.ash; i++) {
    const f = flakes[i];
    const x = camX + ((((f.sx + (t * wind * f.v) / vw) % 1) + 1) % 1) * vw;
    const y = top + ((f.y + (t * (4 + 8 * f.v)) / SKY_H) % 1) * (SKY_H - GROUND_H);
    ctx.fillRect(Math.round(x), Math.round(y), wx.kind === 'storm' ? 3 : 1, 1);
  }
}

/** Crust and the hatch. Drawn after the sky so the silo is cut into ground. */
export function drawGround(ctx, state, cam) {
  if (cam.camY > 0) return;
  const x0 = -400, w = WORLD_W + 800;
  ctx.fillStyle = PALETTE.concrete; ctx.fillRect(x0, -GROUND_H, w, 2);
  ctx.fillStyle = PALETTE.concreteDeeper; ctx.fillRect(x0, -GROUND_H + 2, w, GROUND_H - 2);
  // Silo cap: a slab, a hatch wheel house and two beacons.
  ctx.fillStyle = PALETTE.concrete; ctx.fillRect(-10, -GROUND_H - 4, WORLD_W + 20, GROUND_H + 4);
  ctx.fillStyle = PALETTE.concreteLit; ctx.fillRect(-10, -GROUND_H - 4, WORLD_W + 20, 1);
  const hx = WORLD_W / 2;
  ctx.fillStyle = '#121416'; ctx.fillRect(hx - 23, -GROUND_H - 23, 46, 24);
  ctx.fillStyle = PALETTE.concreteLit; ctx.fillRect(hx - 22, -GROUND_H - 22, 44, 23);
  ctx.fillStyle = PALETTE.concrete; ctx.fillRect(hx - 20, -GROUND_H - 20, 40, 21);
  ctx.fillStyle = PALETTE.sodium;
  for (let i = 0; i < 5; i++) ctx.fillRect(hx - 18 + i * 8, -GROUND_H - 19, 4, 2);
  ctx.fillStyle = '#121416'; ctx.fillRect(hx - 9, -GROUND_H - 14, 18, 15);
  const still = state.settings.reducedMotion;
  const raid = !!state.world?.pendingRaid;
  const on = still || Math.floor(cam.time / (raid ? 350 : 700)) % 2 === 0;
  ctx.fillStyle = raid ? (on ? PALETTE.rust : PALETTE.sodium) : on ? PALETTE.sodium : PALETTE.concrete;
  ctx.fillRect(hx - 20, -GROUND_H - 25, 3, 3); ctx.fillRect(hx + 17, -GROUND_H - 25, 3, 3);
}

/** Raiders standing on the cap, sent by state.world.pendingRaid. */
export function drawRaiders(ctx, state, cam) {
  const raid = state.world?.pendingRaid;
  if (!raid || cam.camY > 0) return;
  const names = ['threat_raider', 'threat_raider', 'threat_scrapjaw', 'threat_ash_company'];
  const n = Math.min(12, raid.count || 4 + Math.round((raid.strength || 0.3) * 8));
  const t = state.settings.reducedMotion ? 1e3 : cam.time * 0.001;
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    const far = 150 + (i >> 1) * 15;
    const march = Math.max(34 + (i >> 1) * 13, far - t * 9);
    const x = WORLD_W / 2 + side * march - 8;
    const moving = march > 34 + (i >> 1) * 13;
    const y = -GROUND_H - 4 - 15 - (moving && Math.floor(t * 5 + i) % 2 ? 1 : 0);
    ctx.save();
    if (side < 0) { ctx.translate(x + 16, y); ctx.scale(-1, 1); sprites.draw(ctx, names[i % 4], 0, 0, 16, 16); }
    else sprites.draw(ctx, names[i % 4], x, y, 16, 16);
    ctx.restore();
    if (!moving && !state.settings.reducedMotion && Math.floor(t * 7 + i * 1.7) % 9 === 0) {
      ctx.fillStyle = PALETTE.sodium; ctx.fillRect(x + (side < 0 ? 16 : -3), y + 7, 3, 2);
    }
  }
}

/** Whoever is living on a level that is not ours yet, standing about in the dark. */
export function drawOccupants(ctx, state, range, cam) {
  const t = state.settings?.reducedMotion ? 0 : cam.time * 0.001;
  for (let n = range.from; n <= range.to; n++) {
    const occ = state.silo.floors[n - 1]?.occupied;
    if (!occ) continue;
    const ground = n * FLOOR_H - 3;
    const count = Math.min(9, occ.count);
    // A fire somebody lit on the deck, or nothing at all.
    const human = !['husks', 'shamblers', 'rippers', 'bloats', 'hulks', 'broodmother'].includes(occ.enemy);
    if (human) {
      const x = WORLD_W * 0.3, flick = 0.13 + 0.05 * Math.sin(t * 7) + 0.03 * Math.sin(t * 17);
      const g = ctx.createRadialGradient(x, ground - 4, 2, x, ground - 4, 62);
      g.addColorStop(0, withAlpha(PALETTE.sodium, flick * 2.4)); g.addColorStop(1, withAlpha(PALETTE.sodium, 0));
      ctx.fillStyle = g; ctx.fillRect(x - 62, (n - 1) * FLOOR_H, 124, FLOOR_H - 3);
      ctx.fillStyle = PALETTE.rust; ctx.fillRect(x - 4, ground - 3, 8, 3);
      ctx.fillStyle = PALETTE.sodium; ctx.fillRect(x - 2, ground - 5 - (Math.floor(t * 6) % 2), 4, 4);
    }
    for (let i = 0; i < count; i++) {
      const name = threatFrame(occ.enemy, i);
      const f = sprites.frame(name);
      if (!f) continue;
      // Spread along the level, off the stair, each on their own slow beat.
      const beat = Math.sin(t * (0.23 + (i % 3) * 0.07) + i * 2.4);
      const home = human ? WORLD_W * 0.3 + (i % 2 ? 1 : -1) * (18 + (i >> 1) * 24) : WORLD_W * (0.1 + 0.8 * ((i + 0.5) / count));
      const x = Math.round(Math.max(4, Math.min(WORLD_W - f.w - 4, home - f.w / 2 + beat * (human ? 4 : 14))));
      const y = Math.round(ground - f.h);
      ctx.save();
      ctx.globalAlpha = 0.92;
      if (human ? i % 2 : beat < 0) { ctx.translate(x + f.w, y); ctx.scale(-1, 1); sprites.draw(ctx, name, 0, 0, f.w, f.h); }
      else sprites.draw(ctx, name, x, y, f.w, f.h);
      ctx.restore();
    }
  }
}

// ---- rock ----------------------------------------------------------------
const TIER_TONE = [
  ['rgba(18,20,22,0.30)'], ['rgba(78,140,122,0.10)'], ['rgba(163,75,42,0.14)'],
  ['rgba(63,81,110,0.24)'], ['rgba(63,81,110,0.34)'], ['rgba(18,20,22,0.55)'],
];
export const tierIndex = (n) => Math.max(0, BAL.silo.tiers.findIndex((t) => n >= t.from && n <= t.to));
export const tierTone = (n) => TIER_TONE[Math.min(TIER_TONE.length - 1, tierIndex(n))][0];

const rockCache = new Map();
/** One floor of rock, WORLD_W wide, darkened and tinted for its tier. */
function rockStrip(tier) {
  if (rockCache.has(tier)) return rockCache.get(tier);
  if (!sprites.isLoaded() || headless) return null;
  const c = surf(WORLD_W + 128, FLOOR_H * 4);
  const g = c.getContext('2d');
  for (let y = 0; y < c.height; y += 32) for (let x = 0; x < c.width; x += 32) sprites.draw(g, 'tile_rock', x, y, 32, 32);
  g.fillStyle = 'rgba(18,20,22,0.66)'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = TIER_TONE[Math.min(TIER_TONE.length - 1, tier)][0]; g.fillRect(0, 0, c.width, c.height);
  // Bedding planes.
  g.fillStyle = 'rgba(217,210,196,0.05)';
  for (let y = 9; y < c.height; y += 23) g.fillRect(0, y + ((y * 7) % 5), c.width, 1);
  rockCache.set(tier, c);
  return c;
}
export function drawRock(ctx, range, xL, xR) {
  for (let n = range.from; n <= range.to; n++) {
    const s = rockStrip(tierIndex(n));
    if (!s) return;
    const y = (n - 1) * FLOOR_H, sy = ((n - 1) % 4) * FLOOR_H;
    if (xL < 0) ctx.drawImage(s, 0, sy, 128, FLOOR_H, -128, y, 128, FLOOR_H);
    if (xR > WORLD_W) ctx.drawImage(s, 64, sy, 128, FLOOR_H, WORLD_W, y, 128, FLOOR_H);
  }
}

// ---- a level opening: the leaves run back into the walls over 900ms ---------
const opening = new Map();
export function startOpening(n, now) { opening.set(n, now); }
export function drawOpening(ctx, n, now) {
  const t0 = opening.get(n);
  if (t0 == null) return;
  const k = (now - t0) / 1100;
  if (k >= 1) { opening.delete(n); return; }
  const e = k * k * (3 - 2 * k), y = (n - 1) * FLOOR_H, half = WORLD_W / 2;
  const w = Math.round(half * (1 - e));
  for (const side of [-1, 1]) {
    const x = side < 0 ? 0 : WORLD_W - w;
    ctx.fillStyle = '#121416'; ctx.fillRect(x, y + 1, w, FLOOR_H - 4);
    ctx.fillStyle = PALETTE.concrete; ctx.fillRect(x + 1, y + 2, Math.max(0, w - 2), FLOOR_H - 6);
    const ex = side < 0 ? x + w - 28 : x + 2;
    for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#121416' : PALETTE.sodium; ctx.fillRect(ex + i * 6, y + FLOOR_H - 9, 5, 3); }
  }
}

// ---- sealed levels --------------------------------------------------------
const manifests = new Map();
const man = (n) => { if (!manifests.has(n)) manifests.set(n, manifestFor(n)); return manifests.get(n); };

/** A fixture as a cold silhouette: same drawing, no colour, one rim tone. */
const tinted = new Map();
export function silhouette(name, fill, alpha, back = '') {
  const key = `${name}|${fill}|${alpha}|${back}`;
  if (tinted.has(key)) return tinted.get(key);
  const f = sprites.frame(name);
  if (!f || headless) return null;
  const c = surf(f.w, f.h); const g = c.getContext('2d');
  sprites.draw(g, name, 0, 0, f.w, f.h);
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = alpha; g.fillStyle = fill; g.fillRect(0, 0, f.w, f.h);
  if (back) { g.globalCompositeOperation = 'destination-over'; g.globalAlpha = 1; g.fillStyle = back; g.fillRect(0, 0, f.w, f.h); }
  tinted.set(key, c);
  return c;
}

/**
 * One bay of a powered room, painted once: back wall, tiles, fixture. Laying the
 * three down again for every bay on every frame was most of what a frame cost.
 */
const bays = new Map();
export function bayArt(name, wall, running) {
  const key = `${name}|${wall}|${running}`;
  if (bays.has(key)) return bays.get(key);
  if (!sprites.frame(name) || headless) return null;
  const c = surf(SLOT_W, 36), g = c.getContext('2d');
  g.fillStyle = wall; g.fillRect(0, 0, SLOT_W, 36);
  g.globalAlpha = 0.34;
  for (const x of [0, 32]) sprites.draw(g, 'tile_wall', x, 0, 32, 32);
  g.globalAlpha = running ? 1 : 0.45;
  sprites.draw(g, name, 0, 0, SLOT_W, 36);
  bays.set(key, c);
  return c;
}

const sealedCache = new Map();
export function drawSealed(ctx, state, n, cam) {
  const y = (n - 1) * FLOOR_H;
  const below = n - (cam.lastDug ?? lastExcavatedFloor(state));   // 1 = the frontier
  if (sprites.isLoaded() && !headless) {
    // Everything but the door is static: bake the strip once, blit it after.
    const step = Math.min(below, 7), key = n * 8 + step;
    let c = sealedCache.get(key);
    if (!c) {
      if (sealedCache.size > 90) sealedCache.clear();
      c = surf(WORLD_W, FLOOR_H);
      const q = c.getContext('2d'); q.translate(0, -y);
      paintSealed(q, n, below); sealedCache.set(key, c);
    }
    ctx.drawImage(c, 0, y);
  } else paintSealed(ctx, n, below);
  if (below === 1) paintSeal(ctx, state, n, y, cam);
}
function paintSealed(ctx, n, below) {
  const y = (n - 1) * FLOOR_H;
  const rock = rockStrip(tierIndex(n));
  if (rock) ctx.drawImage(rock, 0, ((n - 1) % 4) * FLOOR_H, WORLD_W, FLOOR_H, 0, y, WORLD_W, FLOOR_H);
  // What is behind the seal, fading into the dark with distance.
  const see = below === 1 ? 0.95 : below === 2 ? 0.7 : below === 3 ? 0.45 : below <= 6 ? 0.22 : 0.1;
  ctx.fillStyle = 'rgba(18,20,22,0.62)';
  ctx.fillRect(2, y + 2, WORLD_W - 4, FLOOR_H - 5);
  if (sprites.isLoaded()) {
    ctx.save();
    ctx.globalAlpha = see;
    for (const r of man(n)) {
      const s = silhouette(`room_${r.type}`, '#1c222c', below === 1 ? 0.7 : 0.8);
      if (s) for (let i = 0; i < r.width; i++) ctx.drawImage(s, (r.slot + i) * SLOT_W, y + 1);
    }
    ctx.restore();
  }
  ctx.fillStyle = withAlpha(PALETTE.concrete, 0.5);
  ctx.fillRect(0, y + FLOOR_H - 3, WORLD_W, 3);

}
/** The torch, working its way down the join. */
function drawCutter(ctx, x, y, time) {
  const flame = 0.55 + 0.45 * Math.sin(time * 0.05) * Math.sin(time * 0.013);
  const pool = fx.glow(PALETTE.sodium);
  if (pool) {
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.35 + 0.4 * flame;
    ctx.drawImage(pool, x - 34, y - 26, 68, 52);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = '#fff3d6'; ctx.fillRect(x - 1, Math.round(y) - 1, 3, 3);
  if (Math.random() < 0.55) fx.emit(x, y, Math.random() * 60 - 30, -8 - Math.random() * 26, 460, Math.random() < 0.4 ? '#fff3d6' : PALETTE.sodium, 1, 130);
}
/** The seal: two blast leaves meeting in the middle, on the frontier only. */
function paintSeal(ctx, state, n, y, cam) {
  const mid = WORLD_W / 2;
  const job = state.silo.excavating ? digProgress(state) : null;
  // The leaves draw apart as the crew works, so the level is seen to open.
  const gap = job ? Math.round(job.k * 10) : 0;
  const w = 26;
  ctx.fillStyle = '#121416'; ctx.fillRect(mid - w - gap - 1, y + 1, (w + gap) * 2 + 2, FLOOR_H - 4);
  for (const s of [-1, 1]) {
    const x = s < 0 ? mid - w - gap : mid + 1 + gap;
    ctx.fillStyle = PALETTE.concrete; ctx.fillRect(x, y + 2, w - 1, FLOOR_H - 6);
    ctx.fillStyle = PALETTE.concreteLit; ctx.fillRect(x, y + 2, w - 1, 1);
    for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#121416' : PALETTE.sodium; ctx.fillRect(x + 2 + i * 6, y + FLOOR_H - 9, 5, 3); }
  }
  if (job) {
    drawProgress(ctx, 0, y + 4, WORLD_W, job);
    if (!state.settings.reducedMotion) drawCutter(ctx, mid, y + 5 + job.k * (FLOOR_H - 14), cam.time);
    return;
  }
  const pulse = state.settings.reducedMotion ? 0.8 : 0.5 + 0.5 * Math.sin(cam.time * 0.003);
  ctx.fillStyle = withAlpha(PALETTE.sodium, 0.35 + 0.5 * pulse);
  ctx.fillRect(mid - 3, y + 14, 6, 6);
}
