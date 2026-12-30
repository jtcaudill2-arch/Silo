/**
 * wrecks.js: what is wrong with a level, drawn on it: raiders have been
 * through, or somebody is hiding there.
 */
import { BAL } from '../config/balance.js';
import { shine } from './life.js';

const { floorWidth: WIDE, slotWidth: BAY, roomHeight: HIGH, stairWidth } = BAL.render, HALF_STAIR = stairWidth / 2, INK = '#1d1218';
const box = (ctx, fill, x, y, w, h, r = 0) => { ctx.fillStyle = fill; if (r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); } else ctx.fillRect(x, y, w, h); };
const dot = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
/** A number in 0..1 that is always the same for the same n. */
const roll = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

/** Somebody crouching in the dark, looking out. They blink, and look the other way now and then. */
export function drawEyes(ctx, thief, y, cam, still) {
  const t = still ? 0 : cam.time * 0.001, seed = thief % 997, cycle = t / 3.7 + roll(seed), beat = cycle % 1;
  const shut = !still && (beat < 0.045 || (roll(Math.floor(cycle) + seed) > 0.6 && beat > 0.09 && beat < 0.13));
  let ex = WIDE * (0.24 + 0.52 * roll(seed + 1));
  if (Math.abs(ex - WIDE / 2) < HALF_STAIR + 8) ex = WIDE / 2 + HALF_STAIR + 9;
  const ey = y + 36, s = Math.max(1, 1.5 / cam.scale), look = (roll(Math.floor(cycle * 0.6) + seed * 3) - 0.5) * 1.5;
  const head = ctx.createRadialGradient(ex, ey + 1.5 * s, 3 * s, ex, ey + 1.5 * s, 12 * s); head.addColorStop(0, 'rgba(8,5,12,.62)'); head.addColorStop(1, 'rgba(8,5,12,0)');
  ctx.fillStyle = head; ctx.fillRect(ex - 13 * s, ey - 12 * s, 26 * s, Math.min(25 * s, y + HIGH - ey + 12 * s)); // the shape of a head, only just
  for (const side of [-1, 1]) {
    const cx = ex + side * 3.4 * s;
    if (shut) { ctx.strokeStyle = 'rgba(255,214,120,.5)'; ctx.lineWidth = 0.7 * s; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - 2 * s, ey); ctx.lineTo(cx + 2 * s, ey); ctx.stroke(); continue; }
    shine(ctx, cx, ey, 6.5 * s, '#ffcf6a', 0.4);
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.ellipse(cx, ey, 2.5 * s, 1.75 * s, side * 0.22, 0, 7); ctx.fill();
    ctx.fillStyle = '#1b1016'; ctx.beginPath(); ctx.ellipse(cx + look * s, ey, 0.95 * s, 1.4 * s, 0, 0, 7); ctx.fill();
  }
}

/** The one lamp left in a room raiders have been through. It catches, fails, and catches again: twice a second at most. */
export function wreckLamp(ctx, room, y, time) {
  const seed = room.floor * 31, step = Math.floor(time / 260), beat = !time ? 0.75 : roll(step + seed) > 0.3 ? 0.65 + 0.35 * roll(step + seed + 0.5) : 0.18;
  const clear = WIDE * (seed % 2 ? 0.3 : 0.68);
  box(ctx, `rgba(170,30,18,${0.1 + 0.16 * beat})`, 0, y, WIDE, HIGH);
  shine(ctx, clear, y + 9, 40, '#ff4a2c', 0.2 + 0.55 * beat, 34);
  ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(clear, y); ctx.lineTo(clear + 1.6, y + 6); ctx.stroke(); // hanging by its wire
  ctx.save(); ctx.translate(clear + 1.8, y + 7.4); ctx.rotate(-0.42);
  box(ctx, INK, -3.8, -2.3, 7.6, 4.8, 1.8); box(ctx, beat > 0.4 ? '#ff7350' : '#7a2c22', -2.9, -1.5, 5.8, 3.2, 1.1);
  ctx.restore();
}

const pages = new Map(), PAGES = 16; // level and size -> a canvas: it never changes, and it is a lot of lines. As many as there are levels on the glass at once
/** What they did to it: cracks up the wall and across the glass, and boards knocked down across the front. `k` dots to a world unit. */
export function drawWreck(ctx, room, y, k) {
  if (typeof document === 'undefined') return;
  const key = `${room.floor} ${k}`; let page = pages.get(key);
  if (!page) {
    if (pages.size >= PAGES) { const [old, c] = pages.entries().next().value; pages.delete(old); c.width = c.height = 0; }
    page = document.createElement('canvas'); page.width = Math.round(WIDE * k); page.height = Math.round(HIGH * k);
    const q = page.getContext('2d'); q.scale(k, k); paintWreck(q, room.floor * 31);
    pages.set(key, page);
  }
  ctx.drawImage(page, 0, y, WIDE, HIGH);
}
function paintWreck(ctx, seed) {
  for (let bay = 0; bay < WIDE / BAY; bay++) {
    const s = seed + bay * 5.3, cx = (bay + 0.3 + 0.4 * roll(s)) * BAY, cy = 8 + roll(s + 1) * 10;
    // a star of cracks
    for (let arm = 0; arm < 6; arm++) {
      let a = (arm / 6) * Math.PI * 2 + roll(s + arm) * 0.8, px = cx, py = cy; const path = [[px, py]];
      for (let k = 0; k < 3; k++) { a += (roll(s + arm * 3 + k) - 0.5) * 1.1; px += Math.cos(a) * (4 + 3 * roll(s + arm + k)); py += Math.sin(a) * (4 + 3 * roll(s + arm + k)); path.push([px, py]); }
      for (const [col, wide, off] of [['rgba(214,196,184,.34)', 0.7, 0.55], ['#120a10', 1.05, 0]]) { ctx.strokeStyle = col; ctx.lineWidth = wide; ctx.lineJoin = 'round'; ctx.beginPath(); path.forEach(([qx, qy], i) => (i ? ctx.lineTo(qx + off, qy + off) : ctx.moveTo(qx + off, qy + off))); ctx.stroke(); }
    }
    // two boards, each fallen its own way
    for (const [at, turn, long] of [[0.3 + 0.12 * roll(s + 7), 0.42 + 0.2 * roll(s + 8), 46], [0.68 + 0.1 * roll(s + 9), -0.3 - 0.22 * roll(s + 10), 40]]) {
      ctx.save(); ctx.translate((bay + at) * BAY, HIGH - 11); ctx.rotate(bay % 2 ? -turn : turn);
      box(ctx, INK, -long / 2 - 0.9, -3.4, long + 1.8, 6.8, 1.4); box(ctx, '#6f4c33', -long / 2, -2.5, long, 5, 0.9); box(ctx, '#8d6546', -long / 2, -2.5, long, 1.3, 0.8);
      ctx.fillStyle = '#241519'; dot(ctx, -long / 2 + 3, 0.2, 0.7); dot(ctx, long / 2 - 3, 0.2, 0.7);
      ctx.restore();
    }
  }
  for (let i = 0; i < (WIDE / BAY) * 7; i++) { // and bits of it all over the floor
    const s = seed + i * 2.7, r = 1 + roll(s) * 2.2, rx = roll(s + 1) * WIDE, ry = HIGH - 0.6;
    ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(rx, ry, r + 0.6, r * 0.8 + 0.6, 0, 0, 7); ctx.fill(); ctx.fillStyle = i % 3 ? '#57484a' : '#74513a'; ctx.beginPath(); ctx.ellipse(rx, ry, r, r * 0.8, 0, 0, 7); ctx.fill();
  }
}
