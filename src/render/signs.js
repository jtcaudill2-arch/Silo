/**
 * signs.js — the things on the cross-section that ask for a finger.
 *
 * Drawn after the world, in screen pixels: a price has to be the same size
 * whether the player is standing close or looking at forty floors. The list is
 * also the hit test. Every sign drawn is returned with the box it takes, and
 * the pointer asks that list first, so what looks tappable and what is
 * tappable cannot come apart.
 *
 *   door     the next sealed level      what is behind it, and the price
 *   clear    a level somebody else has  who they are
 *   light    a dark room                switch it on
 *   wake     people asleep on a level   wake them
 *   crate    a crate by a room          take it
 *   jump     a crate out of sight       go to it
 *
 * Names and warnings are plates, not buttons: a tap on one is a tap on the room.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { canExcavate, excavationCost, nextFloorToExcavate, repairCost, shortfall } from '../sim/build.js';
import { inService, staffSlots } from '../sim/economy.js';
import { employableCitizens } from '../sim/jobs.js';
import { fullName, workFactor } from '../sim/population.js';
import { getEnemy } from '../data/encounters.js';
import { PALETTE, SLOT_W, FLOOR_H } from './canvas.js';
import { withAlpha, stairLeft } from './floors.js';
import { resIcon } from './fx.js';
import * as sprites from './sprites.js';

const F = BAL.feel;
const LABEL = "'Silkscreen', 'Saira Condensed', sans-serif";
const FIGURE = "'VT323', 'IBM Plex Mono', monospace";
const INK = '#121416';
const COLD = '#7fb7d6'; // whoever is asleep
const GOOD = '#63b59e';
const BAD = '#d0694a';

/** Standing close enough for words. */
export const isClose = (cam) => cam.scale >= F.signScale;

/** Every sign on the glass. State and a camera in, a list out. */
export function signsInView(state, cam) {
  const out = [];
  if (cam.blackout) return out;
  const close = isClose(cam);
  const { from, to } = cam.visibleFloorRange();
  const next = nextFloorToExcavate(state);
  const sy = (y) => cam.screenY(y);

  for (let n = from; n <= to; n++) {
    const floor = state.silo.floors[n - 1];
    if (!floor) continue;
    const top = (n - 1) * FLOOR_H;
    const middle = sy(top + FLOOR_H / 2 - 1);
    if (!floor.excavated) {
      if (n === next && !state.silo.excavating) out.push(doorSign(state, cam, n, middle));
      continue;
    }
    if (floor.occupied) {
      const who = getEnemy(floor.occupied.enemy);
      out.push({ kind: 'clear', floor: n, x: cam.w / 2, y: middle, ok: true, label: `CLEAR ${floor.occupied.count}`, over: who?.name || '' });
      continue;
    }
    if (floor.sleepers > 0) {
      out.push({ kind: 'wake', floor: n, x: cam.w - 6, y: sy(top + FLOOR_H - 9), label: `WAKE ${floor.sleepers}` });
    }
    const seen = new Set();
    for (const id of floor.slots) {
      if (id == null || seen.has(id)) continue;
      seen.add(id);
      const room = state.silo.rooms[id];
      const def = getRoom(room?.type);
      if (def) roomSigns(state, cam, room, def, close, floor.sleepers > 0, out);
    }
  }
  jumps(state, cam, out);
  return out;
}

function doorSign(state, cam, n, y) {
  const check = canExcavate(state);
  return {
    kind: 'door', floor: n, x: cam.w / 2, y, ok: check.ok, over: `LEVEL ${n}`,
    label: check.needsResearch ? 'LOCKED' : check.needsPeople ? `NEEDS ${check.needsPeople} PEOPLE` : 'OPEN',
    price: check.needsResearch || check.needsPeople ? 0 : (check.cost || excavationCost(state)).scrap,
  };
}

function roomSigns(state, cam, room, def, close, asleep, out) {
  const y = (room.floor - 1) * FLOOR_H;
  // The part of the room that is on the glass and clear of the floor number.
  const a = Math.max(cam.screenX(room.slot * SLOT_W) + 3, 4);
  const b = Math.min(cam.screenX((room.slot + room.width) * SLOT_W) - 3, cam.w - 4);
  const seen = b - a;
  const x = (a + b) / 2;
  if (room.crate && seen > 12 && !cam.restored?.has(room.id)) { // not before its lights
    // Clear of the floor number, whichever end of the glass it is pinned to.
    const clear = afterNumber(cam, room.floor) + 20;
    out.push({ kind: 'crate', roomId: room.id, floor: room.floor, x: Math.max(clear, Math.min(cam.w - 24, x)), y: cam.screenY(y + 15), key: room.crate.key, seed: Number(room.id) });
  }
  if (!close || seen < 40) return;
  if (room.found && !room.locked) { // a locked one has a name and no price: tap it to open it up
    const cost = repairCost(room, BAL.silo.condition.start - room.condition);
    const short = shortfall(state, cost);
    // The berths and their sign have the right-hand end of the floor.
    const end = asleep ? Math.min(b, cam.w - 104) : b;
    if (end - a < 52) return;
    // Beside the level number if there is room there, or else over the room.
    const past = afterNumber(cam, room.floor);
    const lo = past > a && end - past >= 52 ? past : a;
    out.push({
      kind: 'light', roomId: room.id, floor: room.floor, x: (lo + end) / 2, y: cam.screenY(y + FLOOR_H / 2 + 2),
      lo, hi: end, ok: !short, quiet: cam.advised !== room.id, label: end - lo > 118 ? 'LIGHT' : '', price: cost.scrap || 0, over: def.name,
    });
    return;
  }
  // Names start clear of the floor number, and of the stair when it is in front.
  const plate = afterNumber(cam, room.floor);
  const stair = cam.screenX(stairLeft());
  const stairEnd = cam.screenX(stairLeft() + BAL.render.stairWidth);
  let left = Math.max(a, plate);
  if (left > stair - 30 && left < stairEnd) left = stairEnd + 3;
  if (b - left < 40) return;
  out.push({ kind: 'name', roomId: room.id, x: left, y: cam.screenY(y + 3), right: b, label: def.name, warn: warning(state, cam, room, def) });
}

/** Where a floor's number ends, on the glass. See drawFloorLabel. */
const afterNumber = (cam, n) => cam.screenX(Math.max(0, cam.xL) + 2 + sprites.numberWidth(n, 2) + 6);

/** The one thing most wrong with a room, in two words. */
function warning(state, cam, room, def) {
  if ((room.buildingUntilCycle || 0) > state.clock.cycle || (room.upgradingUntilCycle || 0) > state.clock.cycle) return '';
  if (room.found) return ''; // locked, and meant to be dark
  if (!room.powered) return cam.restored?.has(room.id) ? '' : 'NO POWER';
  if (def.staff && !room.staff.length) return 'NO CREW';
  if (room.contaminated) return 'RADIATION';
  if (room.condition < BAL.silo.condition.penaltyBelow) return 'WORN OUT';
  return '';
}

/** Crates off the top or the bottom of the glass: which way, and how many. */
function jumps(state, cam, out) {
  const { from, to } = cam.visibleFloorRange();
  const away = { up: [], down: [] };
  for (const room of Object.values(state.silo.rooms)) {
    if (!room.crate || out.some((s) => s.kind === 'crate' && s.roomId === room.id)) continue;
    if (room.floor < (from + to) / 2) away.up.push(room);
    else away.down.push(room);
  }
  for (const [way, rooms] of Object.entries(away)) {
    if (!rooms.length) continue;
    rooms.sort((a, b) => (way === 'up' ? b.floor - a.floor : a.floor - b.floor));
    out.push({ kind: 'jump', way, roomId: rooms[0].id, key: rooms[0].crate.key, count: rooms.length, x: cam.w - 26, y: way === 'up' ? 84 : cam.h - 30 });
  }
}

// ---------------------------------------------------------------- drawing ---

export function drawSigns(ctx, state, cam, signs) {
  const size = state.settings.largeText ? 1.2 : 1;
  const beat = state.settings.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(cam.time / 420);
  // Names first, so a button is never underneath one.
  for (const s of signs) if (s.kind === 'name') drawName(ctx, s, size);
  for (const s of signs) {
    if (s.kind === 'crate') drawCrate(ctx, s, state.settings.reducedMotion ? 0 : cam.time);
    else if (s.kind === 'jump') drawJump(ctx, s);
    else if (s.kind !== 'name') drawButton(ctx, s, size, beat, isClose(cam));
  }
}

const box = (ctx, fill, x, y, w, h) => { ctx.fillStyle = fill; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };

function write(ctx, s, x, y, font, colour, align = 'left') {
  ctx.font = font; ctx.textBaseline = 'middle'; ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(s, Math.round(x), Math.round(y));
  ctx.textAlign = 'left';
}
const widthOf = (ctx, s, font) => { ctx.font = font; return ctx.measureText(s).width; };

function icon(ctx, key, x, y, size) {
  const name = resIcon(key);
  if (sprites.frame(name)) sprites.draw(ctx, name, Math.round(x), Math.round(y), size, size);
}

/** What a thumb gets: never smaller than the rest of the game is held to. */
function touchable(s, x, y, w, h) {
  const gx = Math.max(0, (F.tapBox - w) / 2), gy = Math.max(0, (F.tapBox - h) / 2);
  s.box = { x: x - gx, y: y - gy, w: w + gx * 2, h: h + gy * 2 };
}

/** The sign under a point on the glass, the last drawn first. */
export function signAt(signs, x, y) {
  for (let i = signs.length - 1; i >= 0; i--) {
    const b = signs[i].box;
    if (b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return signs[i];
  }
  return null;
}

function drawName(ctx, s, size) {
  const font = `${Math.round(16 * size)}px ${FIGURE}`, h = Math.round(16 * size);
  const label = s.label.toUpperCase();
  const w = widthOf(ctx, label, font) + 8;
  const room = s.right - s.x;
  let x = s.x;
  const named = w <= room;
  if (named) {
    box(ctx, withAlpha(INK, 0.66), x, s.y, w, h);
    write(ctx, label, x + 4, s.y + h / 2 + 1, font, withAlpha(PALETTE.bone, 0.88));
    x += w + 3;
  }
  if (!s.warn) return;
  const ww = widthOf(ctx, s.warn, font) + 8;
  let y = s.y;
  if (x + ww > s.right) { x = s.x; if (named) y += h + 1; }
  if (ww > room) return;
  box(ctx, PALETTE.rust, x, y, ww, h);
  write(ctx, s.warn, x + 4, y + h / 2 + 1, font, PALETTE.bone);
}

function drawButton(ctx, s, size, beat, close) {
  const font = `${Math.round(11 * size)}px ${LABEL}`, figure = `${Math.round(20 * size)}px ${FIGURE}`;
  const wake = s.kind === 'wake', clear = s.kind === 'clear';
  const colour = wake ? COLD : clear ? BAD : PALETTE.sodium;
  const lw = s.label ? widthOf(ctx, s.label, font) : 0;
  const pw = s.price ? widthOf(ctx, String(s.price), figure) + 21 : 0;
  const lead = wake ? 24 : 0;
  const w = lead + (lw ? lw + 9 : 0) + (pw ? pw + 7 : 0) + (lw ? 9 : 7);
  const h = Math.round(30 * size);
  let x = wake ? s.x - w : s.x - w / 2;
  if (s.lo != null) x = Math.max(s.lo, Math.min(s.hi - w, x));
  const y = s.y - h / 2;
  const ok = s.ok !== false;
  if (s.over && (close || s.kind === 'door')) {
    const over = `${Math.round((s.kind === 'light' ? 16 : 18) * size)}px ${FIGURE}`;
    let name = s.over.toUpperCase();
    const max = s.lo != null ? s.hi - s.lo : 260;
    while (name.length > 4 && widthOf(ctx, name, over) > max - 8) name = `${name.slice(0, -2).trimEnd()}.`;
    const nw = widthOf(ctx, name, over) + 8, nx = x + w / 2 - nw / 2, left = s.lo != null ? Math.max(s.lo, Math.min(s.hi - nw, nx)) : nx;
    box(ctx, withAlpha(INK, 0.7), left, y - 19 * size, nw, 16 * size);
    write(ctx, name, left + 4, y - 11 * size + 1, over, withAlpha(PALETTE.bone, ok ? 0.95 : 0.7));
  }
  // Solid is what the order bar advises, a door, or people. The rest are offers.
  if (s.quiet) {
    box(ctx, ok ? withAlpha(colour, 0.75) : PALETTE.concrete, x - 1, y - 1, w + 2, h + 2);
    box(ctx, '#1b1e20', x, y, w, h);
  } else {
    if (ok) { ctx.globalAlpha = 0.16 + 0.26 * beat; box(ctx, colour, x - 3, y - 3, w + 6, h + 6); ctx.globalAlpha = 1; }
    box(ctx, INK, x - 1, y - 1, w + 2, h + 2);
    box(ctx, ok ? colour : PALETTE.concrete, x, y, w, h);
  }
  const ink = !ok ? withAlpha(PALETTE.bone, 0.6) : s.quiet ? colour : INK;
  if (wake) icon(ctx, 'people', x + 5, y + h / 2 - 9, 18);
  if (lw) write(ctx, s.label, x + lead + 9, s.y + 1, font, ink);
  if (pw) {
    const px = x + w - pw - 7;
    icon(ctx, 'scrap', px, s.y - 9, 18);
    write(ctx, String(s.price), px + pw, s.y + 1, figure, ink, 'right');
  }
  touchable(s, x, y, w, h);
}

/** A crate, bobbing on its strap. The mark on the lid is what is in it. */
function drawCrate(ctx, s, time) {
  const y = Math.round(s.y + Math.sin(time / 260 + s.seed) * 2.5), x = Math.round(s.x), r = 17;
  box(ctx, withAlpha(INK, 0.45), x - r + 2, s.y + r - 1, r * 2 - 4, 4);
  box(ctx, INK, x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2);
  box(ctx, '#8a6431', x - r, y - r, r * 2, r * 2);
  box(ctx, '#b98a45', x - r, y - r, r * 2, 3); box(ctx, '#5f4420', x - r, y + r - 3, r * 2, 3);
  for (const k of [-1, 1]) box(ctx, '#6f5027', x + k * (r - 3) - 1, y - r + 3, 2, r * 2 - 6);
  box(ctx, '#2b2417', x - 12, y - 11, 24, 23);
  icon(ctx, s.key, x - 11, y - 11, 22);
  touchable(s, x - r, s.y - r, r * 2, r * 2);
}

function drawJump(ctx, s) {
  const { x, y } = s, up = s.way === 'up';
  box(ctx, INK, x - 21, y - 21, 42, 42);
  box(ctx, '#8a6431', x - 20, y - 20, 40, 40);
  box(ctx, '#2b2417', x - 17, y - 17, 34, 34);
  icon(ctx, s.key, x - 11, up ? y - 6 : y - 15, 22);
  ctx.fillStyle = PALETTE.sodium;
  ctx.beginPath();
  const tip = up ? y - 15 : y + 15, foot = up ? y - 8 : y + 8;
  ctx.moveTo(x, tip); ctx.lineTo(x - 7, foot); ctx.lineTo(x + 7, foot); ctx.fill();
  if (s.count > 1) write(ctx, String(s.count), x + 16, up ? y + 12 : y - 12, `16px ${FIGURE}`, PALETTE.bone, 'right');
  touchable(s, x - 21, y - 21, 42, 42);
}

// ------------------------------------------------------ somebody picked up ---

/** Anybody who can be given a post can be picked up. */
export const canCarry = (state, c) => employableCitizens(state).includes(c);

/** Every room that could use them says how good they would be, and they hang off the finger. */
export function drawCarry(ctx, state, cam) {
  const who = state.citizens[cam.carry?.id];
  if (!who) return;
  box(ctx, withAlpha(INK, 0.45), 0, 0, cam.w, cam.h);
  const over = cam.hitTest(cam.carry.clientX, cam.carry.clientY)?.roomId;
  const { from, to } = cam.visibleFloorRange();
  const seen = new Set();
  for (let n = from; n <= to; n++) for (const id of state.silo.floors[n - 1]?.slots || []) {
    if (id == null || seen.has(id)) continue;
    seen.add(id);
    const room = state.silo.rooms[id];
    const def = getRoom(room?.type);
    if (!def?.staff || !inService(room)) continue;
    const x = cam.screenX(room.slot * SLOT_W) + 2, w = room.width * SLOT_W * cam.scale - 4;
    const y = cam.screenY((n - 1) * FLOOR_H + 1), h = 36 * cam.scale;
    const here = who.job?.roomId === id;
    const fit = Math.round(workFactor(who, def.staff.skill) * 100);
    const tone = here ? PALETTE.concreteLit : fit >= F.goodFit ? GOOD : fit >= F.okFit ? PALETTE.sodium : BAD;
    if (over === id) box(ctx, withAlpha(tone, 0.28), x, y, w, h);
    ctx.strokeStyle = tone; ctx.lineWidth = over === id ? 4 : 2;
    ctx.strokeRect(x, y, w, h);
    const a = Math.max(x, 2), b = Math.min(x + w, cam.w - 2);
    const free = staffSlots(def, room) - room.staff.length;
    const font = `20px ${FIGURE}`;
    let label = here ? 'HERE NOW' : `${fit}%${free > 0 ? '' : ' SWAP'}`;
    if (widthOf(ctx, label, font) + 12 > b - a) label = here ? 'HERE' : `${fit}%`;
    const lw = widthOf(ctx, label, font) + 12;
    if (lw > b - a) continue;
    box(ctx, tone, (a + b) / 2 - lw / 2, y + h / 2 - 11, lw, 22);
    write(ctx, label, (a + b) / 2 - lw / 2 + 6, y + h / 2 + 1, font, INK);
  }
  const rect = cam.canvas.getBoundingClientRect();
  const fx = cam.carry.clientX - rect.left, fy = cam.carry.clientY - rect.top - 34;
  sprites.drawAt(ctx, sprites.citizenFrame(who, cam.time, 'idle'), Math.round(fx - 24), Math.round(fy - 40), 4);
  const name = fullName(who).toUpperCase(), font = `11px ${LABEL}`;
  const nw = widthOf(ctx, name, font) + 14, nx = Math.max(2, Math.min(cam.w - nw - 2, fx - nw / 2));
  box(ctx, PALETTE.bone, nx, fy - 62, nw, 18);
  write(ctx, name, nx + 7, fy - 52, font, INK);
}
