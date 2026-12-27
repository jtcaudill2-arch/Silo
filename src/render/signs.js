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
 * Names, warnings and marks are plates, not buttons: a tap on one is a tap on the room.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { canExcavate, excavationCost, nextFloorToExcavate, repairCost, shortfall } from '../sim/build.js';
import { inService, staffSlots } from '../sim/economy.js';
import { employableCitizens } from '../sim/jobs.js';
import { fullName, workFactor } from '../sim/population.js';
import { getEnemy } from '../data/encounters.js';
import { FONTS, SLOT_W, FLOOR_H } from './canvas.js';
import { stairLeft, labelEnd } from './floors.js';
import { withAlpha } from './colour.js';
import { drawIcon } from '../ui/icons.js';
import { drawFigure } from './person.js';
import { lookOf } from './look.js';
import { citizenRole, condition } from './roles.js';
import { isLit } from './lit.js';

const F = BAL.feel;
const INK = '#1d1218';
const PLUM = '#3a2c33';
const CREAM = '#f6e8c8';
const AMBER = '#f0a53a';
const COLD = '#8cc6e6'; // whoever is asleep
const GOOD = '#8fd6a4';
const BAD = '#e8694a';
const GREY = '#7a6a68';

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
      out.push({ kind: 'clear', floor: n, x: cam.w / 2, y: middle, ok: true, label: `Clear ${floor.occupied.count}`, over: who?.name || '' });
      continue;
    }
    if (floor.sleepers > 0) {
      out.push({ kind: 'wake', floor: n, x: cam.w - 6, y: sy(top + FLOOR_H - 11), label: `Wake ${floor.sleepers}` });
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
    kind: 'door', floor: n, x: cam.w / 2, y, ok: check.ok, over: `Level ${n}`,
    label: check.needsResearch ? 'Locked' : check.needsPeople ? `Needs ${check.needsPeople} people` : 'Open',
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
    out.push({ kind: 'crate', roomId: room.id, floor: room.floor, x: Math.max(clear, Math.min(cam.w - 24, x)), y: cam.screenY(y + FLOOR_H - 15), key: room.crate.key, seed: Number(room.id) });
  }
  if (!close) { marks(state, cam, room, a, b, y, out); return; }
  if (seen < 40) return;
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
      lo, hi: end, ok: !short, quiet: cam.advised !== room.id, label: end - lo > 118 ? 'Light' : '', price: cost.scrap || 0, over: def.name,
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
  out.push({ kind: 'name', roomId: room.id, x: left, y: cam.screenY(y + 3.5), right: b, label: def.name, warn: warning(state, cam, room, def) });
}

/** Where a floor's number ends, on the glass. See drawFloorLabel. */
const afterNumber = (cam, n) => cam.screenX(labelEnd(n, cam)) + 5;

/** Stood well back there is no room for words, so a badge says what is wrong. */
function marks(state, cam, room, a, b, y, out) {
  if (b - a < 30 || (room.buildingUntilCycle || 0) > state.clock.cycle || (room.upgradingUntilCycle || 0) > state.clock.cycle) return;
  if (room.found) return;
  const list = [];
  if (!room.powered) { if (!cam.restored?.has(room.id)) list.push('no_power'); } else if (!isLit(state, room)) list.push('no_crew');
  if (room.condition < BAL.silo.condition.penaltyBelow) list.push('worn');
  if (room.contaminated) list.push('contaminated');
  // From the right-hand end, clear of the stair when it stands in front.
  const s0 = cam.screenX(stairLeft()), s1 = cam.screenX(stairLeft() + BAL.render.stairWidth);
  let x = b > s0 && b <= s1 + 4 ? s0 - 2 : b;
  for (const mark of list) { out.push({ kind: 'mark', roomId: room.id, mark, x: x - 18, y: cam.screenY(y + 4) }); x -= 20; }
}

/** The one thing most wrong with a room, in two words. */
function warning(state, cam, room, def) {
  if ((room.buildingUntilCycle || 0) > state.clock.cycle || (room.upgradingUntilCycle || 0) > state.clock.cycle) return '';
  if (room.found) return ''; // locked, and meant to be dark
  if (!room.powered) return cam.restored?.has(room.id) ? '' : 'No power';
  if (def.staff && !room.staff.length) return 'No crew';
  if (room.contaminated) return 'Radiation';
  if (room.condition < BAL.silo.condition.penaltyBelow) return 'Worn out';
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
    out.push({ kind: 'jump', way, roomId: rooms[0].id, key: rooms[0].crate.key, count: rooms.length, x: cam.w - 26, y: way === 'up' ? 84 : cam.h - 38 });
  }
}

// ---------------------------------------------------------------- drawing ---

export function drawSigns(ctx, state, cam, signs) {
  const size = state.settings.largeText ? 1.2 : 1;
  const beat = state.settings.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(cam.time / 420);
  // Plates first, so a button is never underneath one.
  for (const s of signs) { if (s.kind === 'name') drawName(ctx, s, size); else if (s.kind === 'mark') drawBadge(ctx, s); }
  for (const s of signs) {
    if (s.kind === 'crate') drawCrate(ctx, s, state.settings.reducedMotion ? 0 : cam.time);
    else if (s.kind === 'jump') drawJump(ctx, s);
    else if (s.kind !== 'name' && s.kind !== 'mark') drawButton(ctx, s, size, beat, isClose(cam));
  }
}

const box = (ctx, fill, x, y, w, h, r = 0) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); ctx.fill(); };
/** The top half a little lighter, as enamel is. */
const sheen = (ctx, x, y, w, h, r, a = 0.22) => { ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.clip(); ctx.fillStyle = `rgba(255,248,226,${a})`; ctx.fillRect(x, y, w, h * 0.46); ctx.restore(); };
const display = (px) => `700 ${px}px ${FONTS.display}`;
const figures = (px) => `700 ${px}px ${FONTS.num}`;

function write(ctx, s, x, y, font, colour, align = 'left') {
  ctx.font = font; ctx.textBaseline = 'middle'; ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(s, x, y + 0.5);
  ctx.textAlign = 'left';
}
const widthOf = (ctx, s, font) => { ctx.font = font; return ctx.measureText(s)?.width || s.length * 7; };
const icon = (ctx, key, x, y, size) => drawIcon(ctx, key, x, y, size);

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
  const px = Math.round(12.5 * size), font = display(px), h = Math.round(19 * size), r = 6;
  const w = widthOf(ctx, s.label, font) + 12, room = s.right - s.x;
  let x = s.x;
  const named = w <= room;
  if (named) {
    box(ctx, 'rgba(29,18,24,.72)', x, s.y, w, h, r);
    write(ctx, s.label, x + 6, s.y + h / 2, font, CREAM);
    x += w + 4;
  }
  if (!s.warn) return;
  const ww = widthOf(ctx, s.warn, display(px - 1)) + 14;
  let y = s.y;
  if (x + ww > s.right) { x = s.x; if (named) y += h + 3; }
  if (ww > room) return;
  box(ctx, INK, x - 1, y - 1, ww + 2, h + 2, r + 1); box(ctx, '#c8402f', x, y, ww, h, r); sheen(ctx, x, y, ww, h, r, 0.14);
  write(ctx, s.warn, x + 7, y + h / 2, display(px - 1), '#fff1dc');
}

function drawBadge(ctx, s) {
  box(ctx, 'rgba(29,18,24,.82)', s.x, s.y, 18, 18, 6);
  icon(ctx, s.mark, s.x + 1.5, s.y + 1.5, 15);
}

function drawButton(ctx, s, size, beat, close) {
  const font = display(Math.round(13.5 * size)), figure = figures(Math.round(16 * size));
  const wake = s.kind === 'wake', clear = s.kind === 'clear';
  const colour = wake ? COLD : clear ? BAD : AMBER;
  const lw = s.label ? widthOf(ctx, s.label, font) : 0;
  const pw = s.price ? widthOf(ctx, String(s.price), figure) + 23 : 0;
  const lead = wake ? 24 : 0;
  const w = lead + (lw ? lw + 11 : 0) + (pw ? pw + 9 : 0) + (lw ? 11 : 8);
  const h = Math.round(31 * size), r = 10;
  let x = wake ? s.x - w : s.x - w / 2;
  if (s.lo != null) x = Math.max(s.lo, Math.min(s.hi - w, x));
  const y = s.y - h / 2;
  const ok = s.ok !== false;
  if (s.over && close) {
    const over = display(Math.round((s.kind === 'light' ? 12.5 : 14) * size));
    let name = s.over;
    const max = s.lo != null ? s.hi - s.lo : 260;
    while (name.length > 4 && widthOf(ctx, name, over) > max - 12) name = `${name.slice(0, -2).trimEnd()}.`;
    const nw = widthOf(ctx, name, over) + 12, nx = x + w / 2 - nw / 2, left = s.lo != null ? Math.max(s.lo, Math.min(s.hi - nw, nx)) : nx;
    box(ctx, 'rgba(29,18,24,.72)', left, y - 22 * size, nw, 18 * size, 6);
    write(ctx, name, left + 6, y - 13 * size, over, withAlpha(CREAM, ok ? 1 : 0.7));
  }
  // Solid is what the order bar advises, a door, or people. The rest are offers.
  if (s.quiet) {
    box(ctx, INK, x - 2, y - 2, w + 4, h + 4, r + 2);
    box(ctx, ok ? colour : GREY, x - 0.5, y - 0.5, w + 1, h + 1, r); box(ctx, PLUM, x + 1.5, y + 1.5, w - 3, h - 3, r - 2);
  } else {
    if (ok) { ctx.globalAlpha = 0.14 + 0.26 * beat; box(ctx, colour, x - 6, y - 6, w + 12, h + 12, r + 6); ctx.globalAlpha = 1; }
    box(ctx, INK, x - 2, y - 2, w + 4, h + 6, r + 2);
    box(ctx, ok ? withAlpha(INK, 0.25) : INK, x, y, w, h + 2, r);
    box(ctx, ok ? colour : GREY, x, y, w, h, r); sheen(ctx, x, y, w, h, r);
  }
  const ink = !ok ? withAlpha(CREAM, 0.7) : s.quiet ? '#ffcf7e' : '#2c1a18';
  if (wake) icon(ctx, 'people', x + 6, y + h / 2 - 9.5, 19);
  if (lw) write(ctx, s.label, x + lead + 11, s.y, font, ink);
  if (pw) {
    const px = x + w - pw - 9;
    icon(ctx, 'scrap', px, s.y - 10, 20);
    write(ctx, String(s.price), px + pw, s.y, figure, ink, 'right');
  }
  touchable(s, x, y, w, h);
}

/** A crate, bobbing on its strap. The picture on the front is what is in it. */
function drawCrate(ctx, s, time) {
  const y = s.y + Math.sin(time / 260 + s.seed) * 2.5, x = s.x, r = 17;
  ctx.fillStyle = 'rgba(20,10,22,.45)'; ctx.beginPath(); ctx.ellipse(x, s.y + r + 3, r - 2 - (s.y - y), 4, 0, 0, 7); ctx.fill();
  if (time) { ctx.globalAlpha = 0.16 + 0.1 * Math.sin(time / 300); box(ctx, '#ffd27a', x - r - 6, y - r - 6, r * 2 + 12, r * 2 + 12, 12); ctx.globalAlpha = 1; }
  crateBox(ctx, x, y, r);
  icon(ctx, s.key, x - 11, y - 9, 22);
  touchable(s, x - r, s.y - r, r * 2, r * 2);
}
function crateBox(ctx, x, y, r) {
  box(ctx, INK, x - r - 2, y - r - 2, r * 2 + 4, r * 2 + 4, 7);
  box(ctx, '#9c6b35', x - r, y - r, r * 2, r * 2, 5);
  box(ctx, '#c08c4a', x - r, y - r, r * 2, 6, 5); box(ctx, '#74491f', x - r, y + r - 4, r * 2, 4, 3);
  for (const k of [-1, 1]) box(ctx, '#7d532a', x + k * (r - 3.5) - 1.6, y - r + 5, 3.2, r * 2 - 9, 1.4);
  box(ctx, '#3a2620', x - 12.5, y - 10.5, 25, 25, 6);
}

function drawJump(ctx, s) {
  const { x, y } = s, up = s.way === 'up';
  crateBox(ctx, x, y, 18);
  icon(ctx, s.key, x - 11, y - 9, 22);
  ctx.beginPath();
  const tip = up ? y - 31 : y + 31, foot = up ? y - 22 : y + 22;
  ctx.moveTo(x, tip); ctx.lineTo(x - 9, foot); ctx.lineTo(x + 9, foot); ctx.closePath();
  ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke(); ctx.fillStyle = AMBER; ctx.fill();
  if (s.count > 1) { box(ctx, INK, x + 9, y - 25, 19, 19, 10); box(ctx, '#c8402f', x + 10.5, y - 23.5, 16, 16, 8); write(ctx, String(s.count), x + 18.5, y - 15.5, figures(12), '#fff1dc', 'center'); }
  touchable(s, x - 21, up ? y - 34 : y - 21, 42, 55);
}

// ------------------------------------------------------ somebody picked up ---

/** Anybody who can be given a post can be picked up. */
export const canCarry = (state, c) => employableCitizens(state).includes(c);

/** Every room that could use them says how good they would be, and they hang off the finger. */
export function drawCarry(ctx, state, cam) {
  const who = state.citizens[cam.carry?.id];
  if (!who) return;
  ctx.fillStyle = 'rgba(20,10,22,.5)'; ctx.fillRect(0, 0, cam.w, cam.h);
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
    const y = cam.screenY((n - 1) * FLOOR_H + BAL.render.roomTop), h = BAL.render.roomHeight * cam.scale;
    const here = who.job?.roomId === id;
    const fit = Math.round(workFactor(who, def.staff.skill) * 100);
    const tone = here ? GREY : fit >= F.goodFit ? GOOD : fit >= F.okFit ? AMBER : BAD;
    box(ctx, withAlpha(tone, over === id ? 0.34 : 0.1), x, y, w, h, 8);
    ctx.strokeStyle = tone; ctx.lineWidth = over === id ? 4 : 2;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.stroke();
    const a = Math.max(x, 2), b = Math.min(x + w, cam.w - 2);
    const free = staffSlots(def, room) - room.staff.length;
    const font = figures(16);
    let label = here ? 'Here now' : `${fit}%${free > 0 ? '' : ' swap'}`;
    if (widthOf(ctx, label, font) + 16 > b - a) label = here ? 'Here' : `${fit}%`;
    const lw = widthOf(ctx, label, font) + 16;
    if (lw > b - a) continue;
    box(ctx, INK, (a + b) / 2 - lw / 2 - 2, y + h / 2 - 14, lw + 4, 28, 12); box(ctx, tone, (a + b) / 2 - lw / 2, y + h / 2 - 12, lw, 24, 10);
    write(ctx, label, (a + b) / 2, y + h / 2, font, INK, 'center');
  }
  const rect = cam.canvas.getBoundingClientRect();
  const fx = cam.carry.clientX - rect.left, fy = cam.carry.clientY - rect.top - 34;
  ctx.save(); ctx.translate(fx, fy + 30);
  drawFigure(ctx, { look: lookOf(who), role: citizenRole(who, getRoom(state.silo.rooms[who.job?.roomId]?.type)?.staff?.skill), action: 'held', t: state.settings.reducedMotion ? 0 : cam.time * 0.001, seed: who.id, size: 74, extra: condition(who), shadow: false });
  ctx.restore();
  const name = fullName(who), font = display(14);
  const nw = widthOf(ctx, name, font) + 18, nx = Math.max(2, Math.min(cam.w - nw - 2, fx - nw / 2));
  box(ctx, INK, nx - 2, fy - 74, nw + 4, 26, 11); box(ctx, CREAM, nx, fy - 72, nw, 22, 9);
  write(ctx, name, nx + 9, fy - 61, font, '#3a2420');
}
