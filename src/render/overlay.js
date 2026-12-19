/**
 * overlay.js — the things on the cross-section that ask for a finger.
 *
 * Drawn after the world and in screen pixels rather than world units, because
 * these are signs and not scenery: a price has to be the same size whether the
 * player is standing close or has pulled back to look at forty floors. And the
 * list is the hit test. Every tag drawn here is returned with the box it
 * occupies, and the pointer asks that list first, so what looks tappable and
 * what is tappable cannot come apart.
 *
 * Four kinds, and each is one verb:
 *
 *   open      the next sealed door        cut through it
 *   restore   a dead room                 light it
 *   wake      people asleep on a level    wake them
 *   haul      a crate by a working room   take it
 *
 * Everything else a room has to say (no crew, no power, worn) is a plate, not
 * a button, and tapping it opens the room like tapping the room does.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { sectionFor } from '../data/sections.js';
import { canExcavate, excavationCost, nextFloorToExcavate, canRepair, describeCost } from '../sim/build.js';
import { inService, staffSlots } from '../sim/economy.js';
import { haulFor } from '../sim/haul.js';
import { canWake } from '../sim/sleepers.js';
import { workFactor } from '../sim/population.js';
import { PALETTE, SLOT_W, FLOOR_H, WORLD_W, getPlacement } from './canvas.js';
import { withAlpha } from './floors.js';
import * as sprites from './sprites.js';

const F = BAL.feel;
const DISPLAY = "'Silkscreen', 'Saira Condensed', sans-serif";
const MONO = "'VT323', 'IBM Plex Mono', monospace";

const ICON = {
  scrap: 'ui_res_scrap0', parts: 'ui_res_parts0', food: 'ui_res_food0', water: 'ui_res_water0',
  fuel: 'ui_res_fuel0', alloy: 'ui_res_alloy0', meds: 'ui_res_meds0', ammo: 'ui_res_ammo0',
  filters: 'ui_res_filters0', coolant: 'ui_res_coolant0', ore: 'ui_res_ore0', power: 'ui_res_power0',
  chits: 'ui_res_chits0', research: 'ui_nav_research0', people: 'ui_nav_population0',
};

/** The main price in a cost, which is all a tag has room for. */
const scrapOf = (cost) => cost?.scrap || 0;

/**
 * Work out every tag on screen. Pure: state and a camera in, boxes out.
 * Cached on the cycle and the treasury by the caller, not here.
 */
export function tagsInView(state, cam) {
  const out = [];
  if (getPlacement()) return out;
  const close = cam.scale >= F.tagScale;
  const { from, to } = cam.visibleFloorRange();
  const sx = (x) => cam.toScreenX(x);
  const sy = (y) => cam.toScreenY(y);
  const busy = state.silo.excavating;

  for (let n = from; n <= to; n++) {
    const floor = state.silo.floors[n - 1];
    if (!floor) continue;
    const y = (n - 1) * FLOOR_H;

    if (!floor.excavated) {
      if (busy?.floor === n) {
        out.push({ kind: 'cutting', floor: n, x: cam.w / 2, y: sy(y + FLOOR_H / 2 - 1), until: busy.untilCycle });
      } else if (n === nextFloorToExcavate(state) && !busy) {
        const check = canExcavate(state);
        const cost = check.cost || excavationCost(state);
        out.push({
          kind: 'open', floor: n, x: cam.w / 2, y: sy(y + FLOOR_H / 2 - 1),
          label: check.needsResearch ? 'LOCKED' : 'OPEN', price: scrapOf(cost), ok: check.ok, why: check.reason,
          name: sectionFor(n)?.name || '',
        });
      }
      continue;
    }
    if (!close || cam.fx.doorway(n) != null) continue;
    // The sleepers' sign keeps the right-hand end of its level to itself.
    const edge = floor.sleepers > 0 ? cam.w - 108 : cam.w;

    const seen = new Set();
    for (const id of floor.slots) {
      if (id == null || seen.has(id)) continue;
      seen.add(id);
      const room = state.silo.rooms[id];
      const def = getRoom(room?.type);
      if (!def) continue;
      const cx = sx((room.slot + room.width / 2) * SLOT_W);
      const left = sx(room.slot * SLOT_W + 2);
      const right = sx((room.slot + room.width) * SLOT_W - 2);
      const a = Math.max(left, 0);
      const b = Math.min(right, edge);
      const seenW = b - a;
      if (seenW < 34) continue;

      if (room.found) {
        const check = canRepair(state, id);
        const full = check.fullCost || check.cost || {};
        const ok = check.ok && !check.partial;
        out.push({
          kind: 'restore', roomId: id, floor: n, x: clampTo(cx, a, b), y: sy(y + FLOOR_H / 2 + 1),
          lo: a === 0 ? 3 : a, hi: b === cam.w ? cam.w - 3 : b, tight: seenW < 112,
          label: def.name, price: scrapOf(full), ok, why: ok ? '' : `Needs ${describeCost(full)}.`,
          max: seenW,
        });
        continue;
      }
      const haul = haulFor(state, room);
      if (haul) {
        out.push({
          kind: 'haul', roomId: id, floor: n, x: Math.max(20, Math.min(cam.w - 20, clampTo(cx, a, b))), y: sy(y + 12),
          key: haul.key, amount: haul.amount, seed: Number(id) || 0,
        });
      }
      // The stair comes down through the left edge of slot 3, so a name there
      // starts on the far side of it.
      const clear = room.slot === BAL.silo.slotsPerFloor / 2 ? sx(WORLD_W / 2 + BAL.render.stairWidth / 2 + 1) : left;
      if (haul && seenW < 150) continue; // the crate is hanging where the name would be
      const name = { kind: 'name', roomId: id, x: Math.max(clear, 4), y: sy(y + 2) + 2, right, label: def.name };
      if (room.buildingUntilCycle > state.clock.cycle) name.warn = 'BUILDING';
      else if (room.upgradingUntilCycle > state.clock.cycle) name.warn = 'UPGRADING';
      else if (!room.powered) name.warn = 'NO POWER';
      else if (def.staff && !room.staff.length) name.warn = 'NO CREW';
      else if (room.condition < BAL.silo.condition.penaltyBelow) name.warn = 'WORN OUT';
      out.push(name);
    }

    if (floor.sleepers > 0) {
      const check = canWake(state, n);
      out.push({
        kind: 'wake', floor: n, x: cam.w - 8, y: sy(y + FLOOR_H - 9), count: floor.sleepers, ok: check.ok, why: check.reason,
      });
    }
  }
  return out;
}

/** Keep a centred tag on the part of its room that is on the screen. */
function clampTo(cx, a, b) {
  return b > a ? (a + b) / 2 : cx;
}

export function drawTags(ctx, state, cam, tags) {
  // Names first, so a button is never underneath one.
  for (const t of tags) if (t.kind === 'name') drawName(ctx, t);
  for (const t of tags) {
    if (t.kind === 'open') drawDoor(ctx, t, cam);
    else if (t.kind === 'cutting') drawCutting(ctx, t, state);
    else if (t.kind === 'restore') drawRestore(ctx, t, cam);
    else if (t.kind === 'wake') drawWake(ctx, t, cam);
    else if (t.kind === 'haul') drawHaul(ctx, t, cam);
  }
}

// ---------------------------------------------------------------- drawing ---

function plate(ctx, x, y, w, h, fill, edge) {
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, Math.round(h) - 1);
  }
}

function text(ctx, s, x, y, font, colour, align = 'left') {
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(s, Math.round(x), Math.round(y));
  ctx.textAlign = 'left';
}

function icon(ctx, key, x, y, size) {
  const name = ICON[key];
  if (name && sprites.frame(name)) sprites.draw(ctx, name, Math.round(x), Math.round(y), size, size);
}

/** The box a thumb gets, never smaller than the 44px the whole game is held to. */
function hit(t, x, y, w, h) {
  const gx = Math.max(0, (BAL.feel.tapBox - w) / 2);
  const gy = Math.max(0, (BAL.feel.tapBox - h) / 2);
  t.box = { x: x - gx, y: y - gy, w: w + gx * 2, h: h + gy * 2 };
}

function drawName(ctx, t) {
  const avail = t.right - t.x - 4;
  ctx.font = `12px ${MONO}`;
  const w = ctx.measureText(t.label.toUpperCase()).width;
  let x = t.x;
  if (w + 8 <= avail) {
    plate(ctx, x, t.y, w + 8, 13, withAlpha('#121416', 0.62));
    text(ctx, t.label.toUpperCase(), x + 4, t.y + 7, `12px ${MONO}`, withAlpha(PALETTE.bone, 0.78));
    x += w + 10;
  }
  if (t.warn) {
    ctx.font = `12px ${MONO}`;
    const ww = ctx.measureText(t.warn).width + 8;
    if (x + ww > t.right) x = t.x;
    const yy = x === t.x && w + 8 <= avail ? t.y + 14 : t.y;
    plate(ctx, x, yy, ww, 13, PALETTE.rust);
    text(ctx, t.warn, x + 4, yy + 7, `12px ${MONO}`, PALETTE.bone);
  }
}

function priceTag(ctx, t, x, y, label, colour) {
  const font = `10px ${DISPLAY}`;
  const num = `18px ${MONO}`;
  ctx.font = font;
  const lw = ctx.measureText(label).width;
  ctx.font = num;
  const pw = t.price ? ctx.measureText(String(t.price)).width + 22 : 0;
  const w = (label ? lw + 20 : 12) + pw;
  const h = 28;
  let px = x - w / 2;
  if (t.lo != null) px = Math.max(t.lo, Math.min(t.hi - w, px));
  const py = y - h / 2;
  if (t.ok) plate(ctx, px - 2, py - 2, w + 4, h + 4, withAlpha(colour, 0.28));
  plate(ctx, px, py, w, h, t.ok ? colour : '#2a2f31', t.ok ? null : withAlpha(PALETTE.bone, 0.2));
  const ink = t.ok ? '#141618' : withAlpha(PALETTE.bone, 0.55);
  if (label) text(ctx, label, px + 10, y + 1, font, ink);
  if (t.price) {
    icon(ctx, 'scrap', px + (label ? lw + 14 : 6), y - 8, 16);
    text(ctx, String(t.price), px + w - 8, y + 1, num, ink, 'right');
  }
  hit(t, px, py, w, h);
}

function drawDoor(ctx, t, cam) {
  const pulse = cam.state.settings.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(cam.time / 420);
  if (cam.scale >= BAL.feel.tagScale) {
    text(ctx, `LEVEL ${t.floor}`, t.x, t.y - 27, `16px ${DISPLAY}`, PALETTE.bone, 'center');
    text(ctx, t.name.toUpperCase(), t.x, t.y + 29, `14px ${MONO}`, withAlpha(PALETTE.bone, 0.6), 'center');
  }
  if (t.ok) {
    ctx.globalAlpha = 0.35 * pulse;
    plate(ctx, t.x - 62, t.y - 20, 124, 40, PALETTE.sodium);
    ctx.globalAlpha = 1;
  }
  priceTag(ctx, t, t.x, t.y, t.label, PALETTE.sodium);
}

function drawCutting(ctx, t, state) {
  const per = BAL.time.TICKS_PER_CYCLE;
  const left = Math.max(0, t.until * per - state.clock.tick);
  const total = Math.max(per, (t.until - state.clock.cycle) * per);
  const k = 1 - Math.min(1, left / total);
  const w = 132;
  text(ctx, `CUTTING · LEVEL ${t.floor}`, t.x, t.y - 15, `10px ${DISPLAY}`, PALETTE.sodium, 'center');
  plate(ctx, t.x - w / 2, t.y - 4, w, 8, '#121416', withAlpha(PALETTE.bone, 0.3));
  plate(ctx, t.x - w / 2 + 1, t.y - 3, (w - 2) * k, 6, PALETTE.sodium);
  const s = Math.ceil((left * BAL.time.TICK_MS) / 1000 / Math.max(1, state.settings.speed || 1));
  text(ctx, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, t.x, t.y + 15, `16px ${MONO}`, PALETTE.bone, 'center');
}

function drawRestore(ctx, t) {
  ctx.font = `13px ${MONO}`;
  let label = t.label.toUpperCase();
  while (label.length > 4 && ctx.measureText(label).width > t.max - 8) label = `${label.slice(0, -2)}.`;
  text(ctx, label, t.x, t.y - 23, `13px ${MONO}`, withAlpha(PALETTE.bone, t.ok ? 0.95 : 0.55), 'center');
  // Half a room on the screen gets the price without the word.
  priceTag(ctx, t, t.x, t.y, t.tight ? '' : 'LIGHT', PALETTE.sodium);
}

function drawWake(ctx, t, cam) {
  const label = `WAKE ${t.count}`;
  ctx.font = `10px ${DISPLAY}`;
  const w = ctx.measureText(label).width + 34;
  const h = 26;
  const x = t.x - w;
  const y = t.y - h / 2;
  const blue = '#7fb7d6';
  const pulse = cam.state.settings.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(cam.time / 700);
  if (t.ok) { ctx.globalAlpha = 0.35 * pulse; plate(ctx, x - 3, y - 3, w + 6, h + 6, blue); ctx.globalAlpha = 1; }
  plate(ctx, x, y, w, h, t.ok ? blue : '#27323a', t.ok ? null : withAlpha(blue, 0.5));
  icon(ctx, 'people', x + 4, y + 3, 20);
  text(ctx, label, x + 27, t.y + 1, `10px ${DISPLAY}`, t.ok ? '#10181d' : blue);
  hit(t, x, y, w, h);
}

function drawHaul(ctx, t, cam) {
  const bob = cam.state.settings.reducedMotion ? 0 : Math.sin(cam.time / 260 + t.seed) * 2.5;
  const r = 16;
  const x = t.x;
  const y = t.y + bob;
  ctx.fillStyle = withAlpha('#121416', 0.35);
  ctx.beginPath(); ctx.arc(x, y + 2, r + 1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.bone;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b3134';
  ctx.beginPath(); ctx.arc(x, y, r - 2, 0, Math.PI * 2); ctx.fill();
  icon(ctx, t.key, x - 11, y - 11, 22);
  hit(t, x - r, t.y - r, r * 2, r * 2);
}

export function drawFloats(ctx, cam) {
  for (const f of cam.fx.floats) {
    const k = f.t / f.life;
    const x = cam.toScreenX(f.x);
    const y = cam.toScreenY(f.y) - (cam.fx.reduced ? 12 : 40 * (1 - Math.pow(1 - k, 2)));
    ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    ctx.font = `22px ${MONO}`;
    const w = ctx.measureText(f.text).width + (f.icon ? 24 : 0);
    const left = x - w / 2;
    if (f.icon) icon(ctx, f.icon, left, y - 11, 22);
    const tx = left + (f.icon ? 24 : 0);
    text(ctx, f.text, tx + 1, y + 2, `22px ${MONO}`, '#121416');
    text(ctx, f.text, tx, y + 1, `22px ${MONO}`, f.tone === 'bad' ? '#e0744a' : f.tone === 'cold' ? '#9fd0ea' : '#f4c063');
    ctx.globalAlpha = 1;
  }
}

/**
 * Somebody picked up. Every room that could use them says how well, and the
 * person hangs off the finger with their name on.
 */
export function drawCarry(ctx, state, cam) {
  const carry = cam.carry;
  const who = state.citizens[carry?.id];
  if (!who) return;
  ctx.fillStyle = withAlpha('#121416', 0.45);
  ctx.fillRect(0, 0, cam.w, cam.h);
  const over = cam.hitTest(carry.clientX, carry.clientY)?.roomId;
  const { from, to } = cam.visibleFloorRange();
  const seen = new Set();
  for (let n = from; n <= to; n++) {
    for (const id of state.silo.floors[n - 1]?.slots || []) {
      if (id == null || seen.has(id)) continue;
      seen.add(id);
      const room = state.silo.rooms[id];
      const def = getRoom(room?.type);
      if (!def?.staff || !inService(room)) continue;
      const x = cam.toScreenX(room.slot * SLOT_W + 2);
      const w = (room.width * SLOT_W - 4) * cam.scale;
      const y = cam.toScreenY((n - 1) * FLOOR_H + 2);
      const h = (FLOOR_H - 7) * cam.scale;
      const here = who.job?.roomId === id;
      const fit = Math.round(workFactor(who, def.staff.skill) * 100);
      const free = staffSlots(def, room) - room.staff.length;
      const hot = over === id;
      const tone = here ? PALETTE.concreteLit : fit >= 70 ? '#63b59e' : fit >= 50 ? PALETTE.sodium : '#c0694a';
      ctx.strokeStyle = tone;
      ctx.lineWidth = hot ? 4 : 2;
      ctx.strokeRect(x, y, w, h);
      if (hot) { ctx.fillStyle = withAlpha(tone, 0.25); ctx.fillRect(x, y, w, h); }
      const a = Math.max(x, 2);
      const b = Math.min(x + w, cam.w - 2);
      ctx.font = `20px ${MONO}`;
      // A room half off the screen says its number and nothing else, so two of
      // them never write over each other.
      let label = here ? 'HERE NOW' : `${fit}%${free > 0 ? '' : ' SWAP'}`;
      if (ctx.measureText(label).width + 12 > b - a) label = here ? 'HERE' : `${fit}%`;
      const lw = ctx.measureText(label).width + 12;
      if (lw > b - a) continue;
      const lx = (a + b) / 2 - lw / 2;
      plate(ctx, lx, y + h / 2 - 11, lw, 22, tone);
      text(ctx, label, lx + 6, y + h / 2 + 1, `20px ${MONO}`, '#121416');
    }
  }
  const rect = cam.canvas.getBoundingClientRect();
  const fx = carry.clientX - rect.left;
  const fy = carry.clientY - rect.top - 34;
  const frame = sprites.citizenFrame(who, cam.time, 'idle');
  if (sprites.frame(frame)) sprites.drawAt(ctx, frame, Math.round(fx - 24), Math.round(fy - 40), 4);
  ctx.font = `10px ${DISPLAY}`;
  const name = `${who.firstName} ${who.lastName}`.toUpperCase();
  const nw = ctx.measureText(name).width + 14;
  const nx = Math.max(2, Math.min(cam.w - nw - 2, fx - nw / 2));
  plate(ctx, nx, fy - 62, nw, 18, PALETTE.bone);
  text(ctx, name, nx + 7, fy - 52, `10px ${DISPLAY}`, '#121416');
}

export { WORLD_W };
