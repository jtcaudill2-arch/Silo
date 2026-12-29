/**
 * works.js: the crew at work, and the moment something is done.
 *
 *   a level being built on    scaffolding, and what is coming drawn on it like a plan
 *   levels being cut open     the doors draw apart, and the bare level shows between them
 *   done                      the lamps catch, the dust goes out in a ring, the name comes up
 *
 * What is finished off the glass waits for the player to look (`cam.due`), and
 * is shown once (`cam.done`). Nothing here is saved.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { reckon, roomOn } from '../sim/reckon.js';
import { wouldReach } from '../sim/build.js';
import { FLOOR_H, WORLD_W } from './canvas.js';
import { lampsOn, roomProgress, digProgress } from './lit.js';
import { drawLife, shine } from './life.js';
import { blueprint } from './blueprint.js';
import { emit, burst, float, rnd } from './fx.js';
import { lay, isFar, drawFrame } from './floors.js';
import * as scene from './scene.js';
import * as art from './art.js';

const W = BAL.render.works, TOP = BAL.render.roomTop, ROOM_H = BAL.render.roomHeight, MID = BAL.render.floorWidth / 2;
const topOf = (n) => (n - 1) * FLOOR_H + TOP;
const ease = (k) => 1 - (1 - k) ** 3;

// -------------------------------------------------------------- the crew ---

/** How high block i of level n has got, 0 to 1: each is begun at its own time, and they go up a row of bricks at a time. */
const blockAt = (i, n, k) => { const late = ((i * 7 + n * 3) % W.blocks) / W.blocks; return Math.round(Math.max(0, Math.min(1, k * 1.7 - late * 0.7)) * 11) / 11; };

/** The level as the crew has it: bare, scaffolded, and what is coming traced over it. `k` is how far along they are. */
function site(ctx, state, cam, n, type, rank, k) {
  const y = topOf(n), p = art.roomPic('empty', 2, false, isFar(cam)) || art.standIn('empty', 2, false, isFar(cam)), still = state.settings.reducedMotion;
  if (p) lay(ctx, cam, p.bg, y);
  else { ctx.fillStyle = '#6d6058'; ctx.fillRect(0, y, WORLD_W, ROOM_H); }
  if (type) {
    // Drawn on the walls in chalk to begin with, and then really there, block by block from the floor up.
    const lines = blueprint(type, rank, true), real = art.roomPic(type, rank, false, isFar(cam)) || art.standIn(type, rank, false, isFar(cam));
    if (lines) { ctx.globalAlpha = still ? 0.8 : 0.74 + 0.12 * Math.sin(cam.time / 640); lay(ctx, cam, lines, y); ctx.globalAlpha = 1; }
    if (real && k > 0) {
      ctx.save(); ctx.beginPath();
      for (let i = 0; i < W.blocks; i++) { const up = blockAt(i, n, k) * ROOM_H; ctx.rect((i * WORLD_W) / W.blocks, y + ROOM_H - up, WORLD_W / W.blocks + 0.1, up); }
      ctx.clip(); lay(ctx, cam, real.bg, y); ctx.restore();
      ctx.fillStyle = 'rgba(255,226,160,.85)';
      for (let i = 0; i < W.blocks; i++) { const up = blockAt(i, n, k); if (up > 0 && up < 1) ctx.fillRect((i * WORLD_W) / W.blocks, y + ROOM_H * (1 - up) - 0.5, WORLD_W / W.blocks, 0.8); }
    }
  }
  if (p) drawLife(ctx, p.marks, 0, y, still ? 0 : cam.time * 0.001, 1, n * 3, isFar(cam));
}

/** A level that is being turned into something. */
export function drawSite(ctx, room, state, cam) {
  site(ctx, state, cam, room.floor, room.type, room.rank, roomProgress(state, room) || 0);
}

/** A sealed level the crew is cutting open: two doors drawing apart, and what they have uncovered. */
export function drawDig(ctx, n, state, cam) {
  const k = digProgress(state) || 0, y = (n - 1) * FLOOR_H, plan = state.silo.digging.plans[n], gap = W.gapFrom + (MID + scene.LEAF_W - W.gapFrom) * k;
  ctx.save(); ctx.beginPath(); ctx.rect(MID - gap, y, gap * 2, FLOOR_H); ctx.clip();
  site(ctx, state, cam, n, plan?.to, 1, 0);
  drawFrame(ctx, y + TOP);
  ctx.restore();
  scene.drawDoors(ctx, y, gap, state.settings.reducedMotion ? 0 : cam.time * 0.001);
}

/** Dust, and now and then a shower of sparks, wherever the crew is. `ms` since the last frame. */
export function stepCrew(state, cam, range, ms) {
  if (state.settings.reducedMotion || cam.blackout) return;
  const dig = state.silo.digging, often = Math.min(ms, 50) / 1000, some = (rate) => rnd() < rate * often;
  for (let n = range.from; n <= range.to; n++) {
    const digging = dig && n >= dig.floor && n <= dig.to, room = roomOn(state, n);
    if (!digging && !(room && roomProgress(state, room) != null)) continue;
    const foot = n * FLOOR_H - 5;
    if (digging) {
      const gap = W.gapFrom + (MID + scene.LEAF_W - W.gapFrom) * (digProgress(state) || 0), x = MID + (rnd() < 0.5 ? -1 : 1) * Math.min(MID - 4, gap);
      if (some(W.dust)) emit(x, foot, (rnd() - 0.5) * 8, -3 - rnd() * 5, 1500, '#cdb491', 3.4, 0, 'puff');
      if (some(W.sparks)) emit(x, foot - 8 - rnd() * 26, (rnd() - 0.5) * 50, -20 * rnd(), 420, '#ffd070', 0.8, 130, 'spark');
      continue;
    }
    if (some(W.dust)) emit(12 + rnd() * (WORLD_W - 24), foot, (rnd() - 0.5) * 7, -4 - rnd() * 5, 1700, '#d8c6a4', 3, 0, 'puff');
    if (some(W.sparks)) { const x = 20 + (Math.floor(cam.time / 1400 + n) * 97) % (WORLD_W - 40); emit(x, foot - 22, (rnd() - 0.5) * 46, -16 * rnd(), 420, '#ffd070', 0.7, 130, 'spark'); }
  }
}

// ------------------------------------------------------------------ done ---

/** The silo has changed: is it something to be proud of? */
export function finished(cam, a) {
  const add = (n, kind, more) => cam.due.set(Number(n), { kind, asked: cam.time, ...more });
  if (a.type === 'BUILT') add(a.id, 'built');
  else if (a.type === 'LEVEL') add(a.floor, 'opened');
  else if (a.type === 'SWAP') for (const n of [a.a, a.b]) add(n, 'moved');
  else if (a.patch.rank > 1) add(a.id, 'raised', { from: a.patch.rank - 1 });
  else if (a.patch.grand) add(a.id, 'grand');
  else if (a.patch.wrecked === false) add(a.id, 'mended');
}

/** Whatever is due and on the glass, clear of any sheet, has its moment now. */
export function startDue(state, cam, range) {
  for (const [n, d] of cam.due) {
    if (cam.time - d.asked > W.waitMs) { cam.due.delete(n); continue; }
    if (cam.blackout || n < range.from || n > range.to) continue;
    const y = (n - 0.5) * FLOOR_H - cam.camY;
    if (y < 0 || y > cam.viewWorldH() * (cam.under ? BAL.feel.levelAt : 1)) continue;
    cam.due.delete(n);
    cam.done.set(n, { ...d, at: cam.time });
    const room = roomOn(state, n), lamps = room && lampsOn(state, room);
    if (lamps && (d.kind === 'built' || d.kind === 'mended' || d.kind === 'moved')) cam.litAt.set(room.id, { at: cam.time, big: d.kind !== 'moved' });
    if (d.kind === 'built' || d.kind === 'mended') cam.onRestored?.(room, getRoom(room?.type));
    if (room && d.kind !== 'moved' && lamps) thanks(state, room);
    if (state.settings.reducedMotion || d.kind === 'moved') continue;
    if (d.kind !== 'raised') ringOfDust(n);
    if (lamps && d.kind !== 'raised') burst(0, (n - 1) * FLOOR_H, WORLD_W, '#ffc766');
  }
}

/** Everybody it is nicer for now says so, one Homes level after another, outwards; and so does anybody it keeps awake. */
function thanks(state, { floor, type, rank, grand }) {
  const r = reckon(state), { homes, noisy } = wouldReach(state, floor, type, { rank, grand });
  const say = (n, icon, tone) => { const many = r.living.get(String(n))?.length; if (many) float(WORLD_W * 0.66, (n - 0.5) * FLOOR_H + 8, String(many), icon, tone, W.thanksAfter + W.thanksEach * Math.abs(n - floor)); };
  for (const n of homes) say(n, 'heart', 'good');
  for (const n of noisy) if (!homes.includes(n)) say(n, 'sound', 'bad');
}

/** Out along the floor from the stair, both ways. */
function ringOfDust(n) {
  for (let i = 0; i < W.ring; i++) {
    const side = i % 2 ? 1 : -1, k = i / W.ring;
    emit(MID + side * (12 + 30 * k), n * FLOOR_H - 4 - 3 * rnd(), side * (60 + 190 * k), -2 - 5 * rnd(), 900 + 700 * k, '#dcc9a6', 3.4 + 2 * rnd(), -3, 'puff');
  }
}

/** What is being shown on level n, and how far through it is, 0 to 1. Null if nothing is. */
export function showing(cam, n) {
  const d = cam.done?.get(n);
  return d ? { ...d, k: Math.min(1, (cam.time - d.at) / W.showMs[d.kind]) } : null;
}

/** The light of it, over the level and everybody on it. */
export function drawDone(ctx, state, cam) {
  for (const n of [...cam.done.keys()]) {
    const { kind, k } = showing(cam, n), y = (n - 1) * FLOOR_H;
    if (k >= 1) { cam.done.delete(n); continue; }
    if (state.settings.reducedMotion) continue;
    ctx.save(); ctx.beginPath(); ctx.rect(0, y, WORLD_W, FLOOR_H); ctx.clip();
    if (kind === 'raised') sweep(ctx, y, k);
    else if (kind !== 'moved') {
      const out = ease(Math.min(1, k * 1.6)), glow = (1 - k) ** 2;
      for (const side of [-1, 0, 1]) shine(ctx, MID + side * 150 * out, y + FLOOR_H * 0.6, 120 + 60 * out, '#ffdc9a', 0.5 * glow, 52);
      // the ring itself, wide and flat, as it is on a floor
      ctx.strokeStyle = `rgba(255,232,180,${0.7 * (1 - Math.min(1, k * 1.6))})`; ctx.lineWidth = 3.4 * (1 - k); ctx.beginPath(); ctx.ellipse(MID, y + FLOOR_H - 5, 14 + 200 * out, 2 + 15 * out, 0, 0, 7); ctx.stroke();
      if (kind === 'grand') sweep(ctx, y, Math.min(1, Math.max(0, k * 2 - 0.5)));
    }
    ctx.restore();
  }
}

/** Where the band of light has got to when a level is made better. The better picture comes in behind it. */
export const sweptTo = (k) => -W.band + (WORLD_W + W.band * 2) * (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2);
function sweep(ctx, y, k) {
  if (k <= 0 || k >= 1) return;
  const x = sweptTo(k), g = ctx.createLinearGradient(x - W.band, 0, x + W.band * 0.4, 0);
  g.addColorStop(0, 'rgba(255,226,150,0)'); g.addColorStop(0.7, 'rgba(255,240,200,.55)'); g.addColorStop(0.78, 'rgba(255,255,244,.95)'); g.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(x - W.band, y, W.band * 1.4, FLOOR_H); ctx.globalCompositeOperation = 'source-over';
  if (rnd() < 0.5) emit(x, y + 6 + rnd() * 36, -10 - 20 * rnd(), -8 * rnd(), 700, '#ffe9a8', 0.7, 14, 'spark');
}
