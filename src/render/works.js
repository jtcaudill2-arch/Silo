/**
 * works.js: the crew at work, and the moment something is done.
 *
 *   a floor being built on    scaffolding, and what is coming drawn on it like a plan
 *   a floor being cut open    the doors draw apart, and the place goes up behind them
 *   Homes that are growing    scaffolds along the walls, and everybody lives on behind them
 *   done                      the lamps catch, the dust goes out in a ring, the name comes up
 *   a level better            moment.js, and hearts to or from whoever it is for
 *
 * What is finished off the glass waits for the player to look (`cam.due`), and
 * is shown once (`cam.done`). Nothing here is saved.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { reckon, roomOn, bedsAt } from '../sim/reckon.js';
import { wouldReach } from '../sim/build.js';
import { FLOOR_H, WORLD_W } from './canvas.js';
import { storeysOf, mainOf, isUp, isReady, topOf, yOf, middleOf, endOf, heightOf, upstairs } from './decks.js';
import { lampsOn, roomProgress, digProgress } from './lit.js';
import { drawLife, shine } from './life.js';
import { blueprint } from './blueprint.js';
import { emit, burst, float, unsay, rnd } from './fx.js';
import { drawMoment, stepMoment } from './moment.js';
import { lay, isFar } from './floors.js';
import { drawHall } from './halls.js';
import { drawDeck, drawFrame } from './frames.js';
import * as scene from './scene.js';
import * as art from './art.js';

const W = BAL.render.works, TOP = BAL.render.roomTop, ROOM_H = BAL.render.roomHeight, MID = BAL.render.floorWidth / 2;
const box = (ctx, fill, x, y, w, h) => { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); };
const ease = (k) => 1 - (1 - k) ** 3;

// -------------------------------------------------------------- the crew ---

/** How high block i of a storey has got, 0 to 1: each is begun at its own time, and they go up a row of bricks at a time. */
const blockAt = (i, q, k) => { const late = ((i * 7 + q * 3) % W.blocks) / W.blocks; return Math.round(Math.max(0, Math.min(1, k * 1.7 - late * 0.7)) * 11) / 11; };

/** A storey as the crew has it: bare, scaffolded, and what is coming traced over it. `k` is how far along they are. */
function site(ctx, state, cam, q, type, rank, k) {
  const y = topOf(q) + TOP, over = isUp(q), small = isFar(cam), bare = art.hallOn(q), p = art.roomPic(bare, 2, false, small) || art.standIn(bare, 2, false, small), still = state.settings.reducedMotion;
  if (p) lay(ctx, cam, p.bg, y, undefined, over);
  else { ctx.fillStyle = '#6d6058'; ctx.fillRect(0, y, WORLD_W, ROOM_H); }
  if (type) {
    // Drawn on the walls in chalk to begin with, and then really there, block by block from the floor up.
    const lines = blueprint(type, rank, true), real = art.roomPic(type, rank, false, small) || art.standIn(type, rank, false, small);
    if (lines) { ctx.globalAlpha = still ? 0.8 : 0.74 + 0.12 * Math.sin(cam.time / 640); lay(ctx, cam, lines, y, undefined, over); ctx.globalAlpha = 1; }
    if (real && k > 0) {
      ctx.save(); ctx.beginPath();
      for (let i = 0; i < W.blocks; i++) { const up = blockAt(i, q, k) * ROOM_H; ctx.rect((i * WORLD_W) / W.blocks, y + ROOM_H - up, WORLD_W / W.blocks + 0.1, up); }
      ctx.clip(); lay(ctx, cam, real.bg, y, undefined, over); ctx.restore();
      ctx.fillStyle = 'rgba(255,226,160,.85)';
      for (let i = 0; i < W.blocks; i++) { const up = blockAt(i, q, k); if (up > 0 && up < 1) ctx.fillRect((i * WORLD_W) / W.blocks, y + ROOM_H * (1 - up) - 0.5, WORLD_W / W.blocks, 0.8); }
    }
  }
  if (p) drawLife(ctx, over ? upstairs(p.marks) : p.marks, 0, y, still ? 0 : cam.time * 0.001, 1, q * 3, small);
}

/** One storey of a floor that is being turned into something. */
export function drawSite(ctx, room, q, state, cam) {
  site(ctx, state, cam, q, room.type, room.rank, roomProgress(state, room) || 0);
}

/** How far the doors of the floor being cut open are from the stair. They are apart long before the place behind them is done. */
const gapOf = (state) => W.gapFrom + (MID + scene.LEAF_W - W.gapFrom) * Math.min(1, (digProgress(state) || 0) * 1.6);
/** A sealed floor the crew is cutting open: two doors drawing apart, and the place going up behind them. */
export function drawDig(ctx, state, cam) {
  const { floor: n, to } = state.silo.digging, k = digProgress(state) || 0, y = yOf(n), gap = gapOf(state), [up, down] = storeysOf(n), tone = getRoom(to)?.color || '#9a8b7c';
  ctx.save(); ctx.beginPath(); ctx.rect(MID - gap, y, gap * 2, heightOf(n)); ctx.clip();
  drawHall(ctx, state, cam, up, { type: to });
  site(ctx, state, cam, down, to, 1, Math.max(0, k * 1.5 - 0.5));
  drawDeck(ctx, n, tone); drawFrame(ctx, n, tone);
  ctx.restore();
  scene.drawDoors(ctx, y, gap, state.settings.reducedMotion ? 0 : cam.time * 0.001);
}

/** Dust, and now and then a shower of sparks, wherever the crew is. `ms` since the last frame. */
export function stepCrew(state, cam, range, ms) {
  if (state.settings.reducedMotion || cam.blackout) return;
  const dig = state.silo.digging, often = Math.min(ms, 50) / 1000, some = (rate) => rnd() < rate * often;
  for (let n = range.from; n <= range.to; n++) {
    const digging = dig?.floor === n, room = roomOn(state, n);
    if (!digging && !(room && (roomProgress(state, room) != null || isGrowing(state, room)))) continue;
    for (const q of digging ? [mainOf(n)] : storeysOf(n).filter((q) => isReady(room, q))) {
      const foot = topOf(q + 1) - 5;
      if (digging) {
        const x = MID + (rnd() < 0.5 ? -1 : 1) * Math.min(MID - 4, gapOf(state));
        if (some(W.dust * 1.5)) emit(x, foot, (rnd() - 0.5) * 8, -3 - rnd() * 5, 1500, '#cdb491', 3.4, 0, 'puff');
        if (some(W.sparks)) emit(x, foot - 8 - rnd() * 70, (rnd() - 0.5) * 50, -20 * rnd(), 420, '#ffd070', 0.8, 130, 'spark');
        continue;
      }
      if (some(W.dust)) emit(12 + rnd() * (WORLD_W - 24), foot, (rnd() - 0.5) * 7, -4 - rnd() * 5, 1700, '#d8c6a4', 3, 0, 'puff');
      if (some(W.sparks)) { const x = 20 + (Math.floor(cam.time / 1400 + q) * 97) % (WORLD_W - 40); emit(x, foot - 22, (rnd() - 0.5) * 46, -16 * rnd(), 420, '#ffd070', 0.7, 130, 'spark'); }
    }
  }
}

/** Homes get better by themselves, and for a part of the day there are scaffolds in them. */
export const isGrowing = (state, room) => room.growing > state.clock.cycle;
/** Poles with planks across them, in front of whoever lives there: where each begins, and how wide and how high it is. */
const SCAFFOLDS = [[22, 46, 31], [104, 54, 22], [226, 50, 31], [318, 44, 22]];
export function drawScaffolds(ctx, y, over) {
  const foot = y + ROOM_H - 1.5;
  for (const [at, wide, high] of SCAFFOLDS) {
    const x = over ? WORLD_W - at - wide : at, top = foot - high;
    for (const [w, tone] of [[2.6, '#22120f'], [1.3, '#c98d4e']]) {
      ctx.strokeStyle = tone; ctx.lineWidth = w; ctx.beginPath();
      for (const p of [x, x + wide]) { ctx.moveTo(p, foot); ctx.lineTo(p, top - 6); }
      ctx.moveTo(x, foot - 2); ctx.lineTo(x + wide, top + 3); ctx.stroke();
    }
    box(ctx, '#22120f', x - 3.6, top - 0.7, wide + 7.2, 4.2); box(ctx, '#e0a862', x - 2.9, top, wide + 5.8, 1.5); box(ctx, '#a86f38', x - 2.9, top + 1.5, wide + 5.8, 1.3);
    box(ctx, '#22120f', x + wide * 0.62 - 0.6, top - 5.2, 6.2, 4.6); box(ctx, '#e9e2cf', x + wide * 0.62, top - 4.6, 5, 3.9); // a pot of paint
  }
}

// ------------------------------------------------------------------ done ---

/** The silo has changed: is it something to be proud of? */
export function finished(cam, a) {
  const was = cam.ranks.of[a.id], add = (n, kind, more) => cam.due.set(Number(n), { kind, asked: cam.time, ...more });
  if (a.type === 'BUILT') add(a.id, 'built');
  else if (a.type === 'DUG') add(cam.deepest(), 'built'); // opened and built on, all in one
  else if (a.type === 'SWAP') for (const n of [a.a, a.b]) add(n, 'moved');
  else if (a.patch.rank > was) add(a.id, 'raised', { from: cam.due.get(Number(a.id))?.from ?? was }); // twice before anybody has looked is once, and further
  else if (a.patch.rank) cam.due.delete(Number(a.id)), cam.done.delete(Number(a.id)), unsay(yOf(Number(a.id)), endOf(Number(a.id))); // the player has thought better of it
  else if (a.patch.wrecked === false) add(a.id, 'mended');
}

/** Is there a picture of how a place was and of what it becomes? They are sent for here, and a floor nobody has looked at in a while may have neither. */
const pictured = ({ type, rank }, from, dark, small) => [art.roomPic(type, from, dark, small), art.roomPic(type, rank, dark, small), rank < BAL.silo.ranks || art.pic(dark ? 'brass_dark' : 'brass')].every(Boolean);

/** Whatever is due and on the glass, clear of any sheet, has its moment now. */
export function startDue(state, cam, range) {
  if (cam.ranks.rev !== state.rev) cam.ranks = { rev: state.rev, of: Object.fromEntries(Object.values(state.silo.rooms).map((r) => [r.id, r.rank])) };
  for (const [n, d] of cam.due) {
    if (cam.time - d.asked > W.waitMs) { cam.due.delete(n); continue; }
    if (cam.blackout || n < range.from || n > range.to) continue;
    const y = middleOf(n) - cam.camY;
    if (y < 0 || y > cam.viewWorldH() * (cam.under ? BAL.feel.levelAt : 1)) continue;
    if ([...cam.done.values()].some((x) => cam.time - x.at < W.apart)) return; // one after another, or nobody could follow any of them
    const room = roomOn(state, n), lamps = room && lampsOn(state, room);
    if (d.kind === 'raised' && room && cam.time - (d.seen ??= cam.time) < W.loadMs && !pictured(room, d.from, !lamps, isFar(cam))) continue;
    cam.due.delete(n);
    cam.done.set(n, { ...d, at: cam.time, to: room?.rank, grows: room?.type === 'residences' });
    if (lamps && (d.kind === 'built' || d.kind === 'mended' || d.kind === 'moved')) cam.litAt.set(room.id, { at: cam.time, big: d.kind !== 'moved' });
    if (d.kind === 'built' || d.kind === 'mended') cam.onRestored?.(room, getRoom(room?.type));
    if (room && d.kind !== 'moved' && lamps) { if (d.kind === 'raised' && room.type === 'residences') grown(state, room, d.from); else thanks(state, room, d.from); }
    if (state.settings.reducedMotion || d.kind === 'moved') continue;
    if (d.kind !== 'raised') ringOfDust(n);
    if (lamps && d.kind !== 'raised') burst(0, topOf(mainOf(n)), WORLD_W, '#ffc766');
  }
}

/** Where hearts come from on a floor and where they go: to the right of the stair, at the height of somebody's head downstairs. */
const heartAt = (n) => ({ x: WORLD_W * 0.66, y: topOf(mainOf(n)) + FLOOR_H / 2 + 8 });
/** Everybody it is nicer for now gets a heart from it, one Homes after another, outwards; and anybody it keeps awake the noise. Of a place that was there before, `from` a lower level, only whoever it did not reach then. */
function thanks(state, { floor, type, rank }, from = 0) {
  const r = reckon(state), reach = (level) => wouldReach(state, floor, type, { rank: level }), { homes, noisy } = reach(rank), had = from ? reach(from) : { homes: [], noisy: [] }, at = heartAt(floor);
  const say = (n, icon, tone) => { const many = r.living.get(String(n))?.length, to = heartAt(n); if (many) float(to.x, to.y, String(many), icon, tone, (from ? W.better.hearts : W.thanksAfter) + W.thanksEach * Math.abs(n - floor), at); };
  for (const n of homes) if (!had.homes.includes(n)) say(n, 'heart', 'good');
  for (const n of noisy) if (!homes.includes(n) && !had.noisy.includes(n)) say(n, 'sound', 'bad');
}
/** Homes have grown, and it was the nice places round them that did it: a heart comes from each, and then it is said how many there is room for. */
function grown(state, { floor, rank }, from) {
  const to = heartAt(floor), near = Object.values(reckon(state).reaching(floor));
  for (const [i, x] of near.entries()) float(to.x - 26 * i, to.y, '', 'heart', 'good', W.better.comes + W.thanksEach * i, heartAt(x.floor));
  float(MID, middleOf(floor), `Beds ${bedsAt('residences', from)} → ${bedsAt('residences', rank)}`, 'bed', 'good', W.thanksAfter);
}

/** Out along the floor from the stair, both ways. */
function ringOfDust(n) {
  for (let i = 0; i < W.ring; i++) {
    const side = i % 2 ? 1 : -1, k = i / W.ring;
    emit(MID + side * (12 + 30 * k), endOf(n) - 4 - 3 * rnd(), side * (60 + 190 * k), -2 - 5 * rnd(), 900 + 700 * k, '#dcc9a6', 3.4 + 2 * rnd(), -3, 'puff');
  }
}

/** What is being shown on floor n, for how many ms, and how far through it is, 0 to 1. Null if nothing is. What is due is at its beginning: a place stays as it was until somebody looks. */
export function showing(cam, n) {
  const d = cam.done?.get(n) || cam.due?.get(n), ms = d?.at ? cam.time - d.at : 0;
  return d ? { ...d, ms, k: Math.min(1, ms / W.showMs[d.kind]) } : null;
}
/** For how much longer something that is done is being shown, in ms, as far as anybody sees it. */
export const showsFor = (cam, { from, to } = cam.visibleFloorRange()) => Math.max(0, ...[...cam.done.keys()].filter((n) => n >= from && n <= to).map((n) => { const d = showing(cam, n); return W.showMs[d.kind] - d.ms; }));
/** A place on its way to a better level, or null. Under reduced motion it is there at once. */
export function rising(state, cam, n) { const d = state.settings.reducedMotion ? null : showing(cam, n); return d?.kind === 'raised' ? d : null; }

/** The light of it, over the floor and everybody on it. */
export function drawDone(ctx, state, cam, dt) {
  for (const n of [...cam.done.keys()]) {
    const d = showing(cam, n), { kind, k } = d, y = yOf(n), h = heightOf(n);
    if (k >= 1) { cam.done.delete(n); continue; }
    if (state.settings.reducedMotion) continue;
    if (kind === 'raised') { stepMoment(n, d, d.ms, Math.min(dt, 50)); drawMoment(ctx, cam, n, d, d.ms); continue; }
    ctx.save(); ctx.beginPath(); ctx.rect(0, y, WORLD_W, h); ctx.clip();
    if (kind !== 'moved') {
      const out = ease(Math.min(1, k * 1.6)), glow = (1 - k) ** 2;
      for (const side of [-1, 0, 1]) shine(ctx, MID + side * 150 * out, endOf(n) - FLOOR_H * 0.4, 120 + 60 * out, '#ffdc9a', 0.5 * glow, 52);
      // the ring itself, wide and flat, as it is on a floor
      ctx.strokeStyle = `rgba(255,232,180,${0.7 * (1 - Math.min(1, k * 1.6))})`; ctx.lineWidth = 3.4 * (1 - k); ctx.beginPath(); ctx.ellipse(MID, endOf(n) - 5, 14 + 200 * out, 2 + 15 * out, 0, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }
}
