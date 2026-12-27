/**
 * floors.js — the cutaway itself.
 *
 * Rooms are lit interiors in a dark shaft, and the unexcavated rock below the
 * last dug floor is drawn as solid darkness. That boundary is the visible
 * frontier of the game — it should always be obvious where the silo stops.
 *
 * Room interiors come out of the atlas, one fixture per bay, so a three-wide
 * room reads as three machines rather than one stretched one. The shapes,
 * lighting and category colouring underneath are what a room falls back to
 * when the atlas has not loaded or has no frame for that type — see
 * `missingRoomArt()` for which types those are.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { links } from '../sim/layout.js';
import { PALETTE, SLOT_W, FLOOR_H, SLOTS, WORLD_W } from './canvas.js';
import { isLit, roomProgress, shiftFraction } from './lit.js';
import * as sprites from './sprites.js';
import * as scene from './scene.js';
import * as fx from './fx.js';

// Verdigris and rust, lifted until six pixels of them read against a lit room.
const LINK_GOOD = '#7fc2ab';
const LINK_BAD = '#e08a63';

const GAP = 2; // gutter between a room and the floor shell

/** Category → interior tint. Sodium does the ordinary work; toxin is reserved. */
const CATEGORY_TINT = {
  life: 'verdigris',
  production: 'sodium',
  civic: 'sodium',
  security: 'rust',
  science: 'verdigris',
  surface: 'sodium',
  storage: 'concreteLit',
};

export function drawShaft(ctx, state, range, cam) {
  // The dug column: slightly lighter than the void so the silo reads as a
  // shape even where no rooms are built.
  const lastDug = lastExcavatedFloor(state);
  const top = (range.from - 1) * FLOOR_H, bottom = (range.to + 1) * FLOOR_H;
  ctx.fillStyle = PALETTE.concreteDeeper;
  ctx.fillRect(-8, top, 2, bottom - top);
  ctx.fillRect(WORLD_W + 6, top, 2, bottom - top);
  const rockTop = Math.max(top, lastDug * FLOOR_H);
  if (bottom > rockTop) ctx.fillRect(-8, rockTop, WORLD_W + 16, bottom - rockTop);

  ctx.fillStyle = PALETTE.concreteDeep;
  const dugTop = 0;
  const dugBottom = lastDug * FLOOR_H;
  const visTop = Math.max(dugTop, (range.from - 1) * FLOOR_H);
  const visBottom = Math.min(dugBottom, range.to * FLOOR_H);
  if (visBottom > visTop) ctx.fillRect(-6, visTop, WORLD_W + 12, visBottom - visTop);

  // The void behind the stair, so the shaft has a back wall to be cut into
  // rather than floating over whatever room is behind it. The stair itself is
  // drawn after the rooms — see `drawStair`.
  if (visBottom > visTop) {
    ctx.fillStyle = PALETTE.concreteDeeper;
    ctx.fillRect(stairLeft(), visTop, BAL.render.stairWidth, visBottom - visTop);
  }
}

/** Where the shaft starts, in world units. Between slot 2 and slot 3. */
export function stairLeft() {
  return Math.round(WORLD_W / 2 - BAL.render.stairWidth / 2);
}

/** The centre line people walk down. */
export function stairX() {
  return stairLeft() + BAL.render.stairWidth / 2;
}

/**
 * The great stair.
 *
 * Drawn *over* the rooms, and that is the whole of what makes it read as
 * architecture. It used to be six translucent pixels behind them, which meant
 * that on any floor with a room across the middle — most floors — it was not
 * there at all, and where it was visible it read as a scratch on the glass.
 * A stairwell in a cutaway is a shaft the floors open onto; it occludes what
 * it passes, the way the real thing would.
 *
 * Switchbacks rather than a spiral. A spiral seen side-on needs more pixels
 * across than a 22-unit shaft has, and what it degrades into at this size is
 * noise; alternating flights read as stairs immediately. Which way a flight
 * leans is decided by the floor number, so the zigzag is continuous down the
 * whole silo rather than random per floor.
 *
 * Only across dug floors: the stair does not exist in rock nobody has cut yet,
 * and drawing it there would say the silo is deeper than it is.
 */
export function drawStair(ctx, state, range) {
  const R = BAL.render;
  const left = stairLeft();
  const w = R.stairWidth;
  const lastDug = lastExcavatedFloor(state);
  const from = Math.max(1, range.from);
  const to = Math.min(lastDug, range.to);
  if (to < from) return;

  const top = (from - 1) * FLOOR_H;
  const height = (to - from + 1) * FLOOR_H;

  // Opaque, and that is the point. The first version of this drew two
  // translucent walls over the rooms and the room art carried on between them,
  // so the whole thing read as a pair of scratches on the glass — which is
  // exactly what the six-pixel bar it replaced looked like. A shaft is a hole
  // through the building. It has to be dark inside and it has to cover what it
  // passes in front of.
  ctx.fillStyle = PALETTE.concreteDeeper;
  ctx.fillRect(left, top, w, height);
  ctx.fillStyle = PALETTE.concrete;
  ctx.fillRect(left, top, 1, height);
  ctx.fillRect(left + w - 1, top, 1, height);

  const steps = R.stairStepsPerFlight;
  const rise = FLOOR_H / steps;
  const run = (w - 6) / steps;
  for (let n = from; n <= to; n++) {
    const fTop = (n - 1) * FLOOR_H;
    // The flight: `stairStepsPerFlight` treads crossing the shaft. Even floors
    // lean one way and odd floors the other, so it switches back at every
    // landing the way a real stairwell does, and the zigzag is continuous down
    // the whole silo rather than random per floor.
    const leftward = n % 2 === 0;
    for (let i = 0; i < steps; i++) {
      const y = Math.round(fTop + i * rise);
      const x = leftward
        ? Math.round(left + 3 + (steps - 1 - i) * run)
        : Math.round(left + 3 + i * run);
      const tread = Math.max(3, Math.round(run) + 1);
      // The tread, then the riser under its leading edge — two tones, because
      // a single line of one colour at this size reads as a dash rather than
      // as a step.
      ctx.fillStyle = PALETTE.concreteLit;
      ctx.fillRect(x, y, tread, 1);
      ctx.fillStyle = withAlpha(PALETTE.concrete, 0.9);
      ctx.fillRect(leftward ? x : x + tread - 1, y, 1, Math.round(rise));
    }
    // The landing, which is what the floor's corridor actually opens onto.
    ctx.fillStyle = PALETTE.bone;
    ctx.fillRect(left + 1, Math.round(fTop + FLOOR_H) - 2, w - 2, 1);
  }
}

/**
 * A coupling across the wall between two rooms that change each other: green
 * where they help, rust where one gets in the other's way. And a plus in every
 * bare bay of an open floor, because a bare bay can be tapped and built in.
 */
export function drawLinks(ctx, state, range) {
  for (let n = range.from; n <= range.to; n++) {
    const floor = state.silo.floors[n - 1];
    if (!floor?.excavated) continue;
    floor.slots.forEach((id, slot) => {
      if (id != null) return;
      const x = (slot + 0.5) * SLOT_W;
      const y = (n - 0.5) * FLOOR_H;
      ctx.fillStyle = PALETTE.concreteLit;
      ctx.fillRect(x - 5, y - 1, 10, 2);
      ctx.fillRect(x - 1, y - 5, 2, 10);
    });
    for (const { slot, good } of links(state, n)) {
      const x = slot * SLOT_W;
      const y = (n - 1) * FLOOR_H + Math.round(FLOOR_H * 0.42);
      ctx.fillStyle = PALETTE.concreteDeeper;
      ctx.fillRect(x - 8, y - 5, 16, 10);
      ctx.fillStyle = good ? LINK_GOOD : LINK_BAD;
      ctx.fillRect(x - 6, y - 3, 4, 6);
      ctx.fillRect(x + 2, y - 3, 4, 6);
      if (good) ctx.fillRect(x - 2, y - 1, 4, 2);
    }
  }
}

export function drawFloor(ctx, floor, n, cam) {
  const y = (n - 1) * FLOOR_H;

  if (!floor.excavated) { scene.drawSealed(ctx, cam.state, n, cam); return; }

  // Floor plate.
  ctx.fillStyle = PALETTE.concrete;
  ctx.fillRect(0, y + FLOOR_H - 3, WORLD_W, 3);

  // Empty slots read as dark bays, so open space is legible as buildable.
  for (let s = 0; s < SLOTS; s++) {
    if (floor.slots[s] != null) continue;
    ctx.fillStyle = withAlpha(PALETTE.concreteDeeper, 0.85);
    ctx.fillRect(s * SLOT_W + GAP, y + GAP, SLOT_W - GAP * 2, FLOOR_H - 3 - GAP * 2);
  }

  // What the rock is doing to this floor, read straight off its integrity.
  //
  // It used to be one bit — shored or not — which drew the same mark on a
  // floor with two hundred days in it as on one about to come down. The
  // standing order names a floor number; this is what makes that number
  // findable by scrolling, so the hatching thickens as the floor runs down and
  // goes solid once the shoring has actually failed.
  if (n >= BAL.silo.excavation.shoringRequiredBelowFloor) {
    const S = BAL.silo.strain;
    const integrity = Number.isFinite(floor.integrity) ? floor.integrity : 100;
    const gone = !floor.shored;
    if (gone || integrity < S.warnBelow) {
      const t = gone ? 1 : Math.min(1, (S.warnBelow - integrity) / S.warnBelow);
      ctx.fillStyle = withAlpha(PALETTE.rust, 0.4 + 0.6 * t);
      const step = gone ? 12 : 24;
      const dash = gone ? 10 : 8;
      for (let x = 4; x < WORLD_W; x += step) ctx.fillRect(x, y + 1, dash, gone ? 2 : 1);
    }
  }
}

export function drawRoom(ctx, room, state, cam, flicker) {
  const def = getRoom(room.type);
  if (!def) return;
  // Native size: 64x36 art in a 64x37 bay.
  const x = room.slot * SLOT_W;
  const y = (room.floor - 1) * FLOOR_H + 1;
  const w = room.width * SLOT_W;
  const h = 36;

  const lit = isLit(state, room);
  const job = roomProgress(state, room, cam.jobSince?.(room));
  const tint = PALETTE[CATEGORY_TINT[def.category]] || PALETTE.sodium;
  const F = BAL.render.fx;

  // Dark: no power, or never switched on. A silhouette in cold light.
  if (room.found || (!lit && !room.powered)) {
    const name = fixtureAtLevel(def.id, room.level);
    const s = sprites.isLoaded() ? scene.silhouette(name, COLD, room.found ? F.darkFound : F.darkOff, INK) : null;
    if (!s) { ctx.fillStyle = INK; ctx.fillRect(x, y, w, h); }
    else for (let i = 0; i < room.width; i++) ctx.drawImage(s, x + i * SLOT_W, y);
    ctx.fillStyle = PALETTE.concrete;
    ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
    if (job) drawProgress(ctx, x, y, w, job);
    else if (room.found) drawLeft(ctx, room, x, y, w, h, state, cam);
    else if (cam.restored?.has(room.id)) drawWarmUp(ctx, x, y, w, h, state, cam);
    else if (!cam.isClose) drawMark(ctx, 'power', x + w - 13, y + 2);
    if (state.ui.selectedRoom === room.id) selection(ctx, x, y, w, h);
    return;
  }

  // Atlas fixture if we have one, procedural blocks if we don't. The game
  // must never fail to draw a room because an image didn't load.
  const wall = mix(PALETTE.concreteDeeper, tint, 0.1);
  if (!drawFixture(ctx, room, def, x, y, w, h, lit, wall)) {
    ctx.fillStyle = wall;
    ctx.fillRect(x, y, w, h);
    drawPlaceholderContents(ctx, room, def, x, y, w, h, lit ? tint : PALETTE.concrete);
  }

  // Light, additive, one pool per lamp. Powered with nobody there is a dim room.
  const still = !!state.settings.reducedMotion;
  let lamp = lit ? flicker : F.standbyLamp;
  const on = cam.litAt?.get(room.id);
  let k = 1;
  if (on != null) {
    k = (cam.time - on.at) / (on.big ? F.restoredMs : F.lightUpMs);
    if (k >= 1) cam.litAt.delete(room.id);
    else if (!still) {
      const step = LAMP_ON[Math.min(LAMP_ON.length - 1, Math.floor((cam.time - on.at) / F.lampStepMs))];
      lamp = step * flicker;
      if (step < 0.4) { ctx.fillStyle = withAlpha(INK, 0.7 - step); ctx.fillRect(x, y, w, h); }
    }
  }
  if (state.flags?.brownout) {
    const t = cam.time * 0.001 + room.slot * 1.7 + room.floor * 0.9;
    // Two dips a second at most: a strobe is not safe to look at.
    const dip = !still && Math.sin(t * F.brownoutDipSpeed) > 0.6;
    lamp *= dip ? F.brownoutLamp / 2 : F.brownoutLamp;
    ctx.fillStyle = withAlpha(INK, 0.62 - lamp * 0.45); ctx.fillRect(x, y, w, h);
  }
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, 0.75 * lamp);
  const pool = fx.glow(tint);
  if (pool) for (let i = 0; i < room.width; i++) ctx.drawImage(pool, x + i * SLOT_W, y);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = PALETTE.concrete; ctx.fillRect(x, y, 2, h); ctx.fillRect(x + w - 2, y, 2, h);
  ctx.fillStyle = PALETTE.concreteLit; ctx.fillRect(x + 1, y, 1, h);

  // A room coming back is worth a moment: a frame of light that settles.
  if (k < 1 && on.big) {
    ctx.strokeStyle = withAlpha(PALETTE.sodium, 1 - k);
    ctx.lineWidth = 2;
    const grow = still ? 0 : Math.round(3 * k);
    ctx.strokeRect(x - grow, y - grow, w + grow * 2, h + grow * 2);
  }

  // ---- status marks: one shape each, never colour alone. ----------------
  if (job) drawProgress(ctx, x, y, w, job);
  else if (!cam.isClose) { // close up, signs.js says the same in words
    let mx = x + w - 13;
    const mark = (kind) => { drawMark(ctx, kind, mx, y + 2); mx -= 12; };
    if (!lit) mark('crew');
    if (room.condition < BAL.silo.condition.penaltyBelow) mark('worn');
    if (room.contaminated) mark('rad');
  }

  // Condition bar along the bottom edge, once there is something to say.
  if (room.condition < BAL.silo.condition.start - 1) {
    const pct = room.condition / BAL.silo.condition.start;
    ctx.fillStyle = withAlpha(PALETTE.concrete, 0.8);
    ctx.fillRect(x + 1, y + h - 2, w - 2, 1);
    ctx.fillStyle = pct < 0.4 ? PALETTE.rust : withAlpha(PALETTE.bone, 0.45);
    ctx.fillRect(x + 1, y + h - 2, (w - 2) * pct, 1);
  }

  if (state.ui.selectedRoom === room.id) selection(ctx, x, y, w, h);
}

/**
 * A room nobody has been in for forty years: what has come off the ceiling
 * since, and one red lamp in the corner still turning over.
 */
function drawLeft(ctx, room, x, y, w, h, state, cam) {
  const seed = hash(`${room.floor}:${room.slot}`);
  for (let i = 0; i < 5 * room.width; i++) {
    const r = rand(seed + i * 977);
    ctx.fillStyle = withAlpha(PALETTE.concrete, 0.45 + r * 0.4);
    ctx.fillRect(Math.round(x + 2 + rand(seed + i * 131) * (w - 6)), y + h - (r > 0.75 ? 2 : 1), r > 0.6 ? 3 : 2, r > 0.75 ? 2 : 1);
  }
  if (room.locked) { drawBars(ctx, x, y, w, h); return; }
  const beat = state.settings.reducedMotion ? 0.6 : Math.max(0, Math.sin(cam.time * 0.002 + (seed % 7)));
  redLamp(ctx, Math.round(x + (seed % 2 ? 7 : w - 7)), y + 2, 0.12 + 0.5 * beat, 30);
}

/** A locked room: a grille across it, and a padlock where the lamp was. */
function drawBars(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8, 11, 13, 0.6)';
  for (let bx = x + 5; bx < x + w - 2; bx += 7) ctx.fillRect(Math.round(bx), y, 2, h);
  ctx.fillStyle = withAlpha(PALETTE.concrete, 0.55);
  for (let bx = x + 5; bx < x + w - 2; bx += 7) ctx.fillRect(Math.round(bx), y, 1, h);
  ctx.fillRect(x, y + 6, w, 1); ctx.fillRect(x, y + h - 6, w, 1);
  const px = Math.round(x + w - 13); const py = y + 4;
  ctx.fillStyle = INK; ctx.fillRect(px - 1, py - 1, 9, 12);
  ctx.fillStyle = '#8d989e'; ctx.fillRect(px + 1, py, 5, 1); ctx.fillRect(px + 1, py, 1, 5); ctx.fillRect(px + 5, py, 1, 5);
  ctx.fillStyle = '#c8872e'; ctx.fillRect(px, py + 4, 7, 6);
  ctx.fillStyle = INK; ctx.fillRect(px + 3, py + 6, 1, 2);
}

/** An emergency lamp and the wall it lights. */
function redLamp(ctx, x, y, strength, reach) {
  const pool = fx.glow(PALETTE.rust);
  if (pool) {
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, strength);
    ctx.drawImage(pool, x - reach, y - 2, reach * 2, FLOOR_H - 4);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = strength > 0.3 ? '#e0623a' : '#5a2818';
  ctx.fillRect(x - 2, y, 4, 2);
}

/** Whoever is still asleep on a level, in berths along its right-hand wall. */
export function drawBerths(ctx, state, range, cam) {
  const t = state.settings.reducedMotion ? 0 : cam.time * 0.001;
  for (let n = range.from; n <= range.to; n++) {
    const floor = state.silo.floors[n - 1];
    const count = floor?.excavated ? floor.sleepers || 0 : 0;
    const foot = n * FLOOR_H - 3;
    for (let i = 0; i < count; i++) {
      const x = WORLD_W - 6 - (count - i) * 12;
      ctx.fillStyle = INK; ctx.fillRect(x - 1, foot - 27, 12, 27);
      ctx.fillStyle = '#3c474d'; ctx.fillRect(x, foot - 26, 10, 26);
      ctx.fillStyle = '#566168'; ctx.fillRect(x, foot - 26, 10, 1); ctx.fillRect(x, foot - 26, 1, 26);
      ctx.fillStyle = `rgba(112, 184, 220, ${0.62 + 0.28 * Math.sin(t * 1.1 + i * 1.7)})`; ctx.fillRect(x + 2, foot - 23, 6, 13);
      ctx.fillStyle = 'rgba(34, 54, 66, 0.85)'; ctx.fillRect(x + 4, foot - 21, 3, 3); ctx.fillRect(x + 3, foot - 17, 5, 7);
      ctx.fillStyle = Math.floor(t * 2 + i) % 5 ? '#63b59e' : '#1f2b28'; ctx.fillRect(x + 4, foot - 6, 2, 2);
    }
  }
}

/** The opening, before the breaker: every floor that has no light yet. */
export function drawBlackout(ctx, state, range, cam) {
  const beat = state.settings.reducedMotion ? 0.6 : 0.5 + 0.5 * Math.sin(cam.time / 700);
  for (let n = range.from; n <= range.to; n++) {
    if (cam.blackout.has(n)) continue;
    const y = (n - 1) * FLOOR_H;
    ctx.fillStyle = 'rgba(6, 8, 9, 0.86)';
    ctx.fillRect(-WORLD_W, y, WORLD_W * 3, FLOOR_H);
    if (state.silo.floors[n - 1]?.excavated) for (const x of [40, 150, 234, 344]) redLamp(ctx, x, y + 2, 0.2 + 0.5 * beat, 34);
  }
}

const INK = '#121416';
const COLD = '#1c222c';
/** How a lamp catches: off, on, off, on, steady. */
const LAMP_ON = [0, 1.6, 0, 0.3, 0, 1.8, 0.2, 1.4, 1.2, 1];

function selection(ctx, x, y, w, h) {
  ctx.strokeStyle = PALETTE.sodium;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

/** Work under way: a wide bar and the shifts left, above head height. */
export function drawProgress(ctx, x, y, w, job) {
  const P = BAL.render.fx;
  // The stair is drawn over the middle of the floor: keep out from under it.
  const half = BAL.render.stairWidth / 2, mid = WORLD_W / 2;
  if (x >= mid - half && x < mid + half) { w -= mid + half - x; x = mid + half; }
  else if (x < mid && x + w > mid - half && x + w <= mid + half) w = mid - half - x;
  const digits = sprites.numberWidth(job.shifts, 2);
  const bw = Math.min(P.barWidth, w - digits - 14), left = Math.round(x + (w - bw - digits - 4) / 2), top = y + P.barTop;
  ctx.fillStyle = INK;
  ctx.fillRect(left - 3, top - 3, bw + digits + 10, 16);
  ctx.fillStyle = PALETTE.concrete; ctx.fillRect(left, top + 2, bw, 6);
  ctx.fillStyle = PALETTE.sodium; ctx.fillRect(left, top + 2, Math.max(1, Math.round(bw * job.k)), 6);
  sprites.drawNumber(ctx, job.shifts, left + bw + 4, top, 2);
}

/** Restored, waiting for the breaker: a work lamp until the shift turns. */
function drawWarmUp(ctx, x, y, w, h, state, cam) {
  const still = state.settings.reducedMotion;
  const pulse = still ? 0.6 : 0.45 + 0.25 * Math.sin(cam.time * 0.005);
  const pool = fx.glow(PALETTE.sodium);
  if (pool) {
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = pulse;
    for (let i = 0; i < w / SLOT_W; i++) ctx.drawImage(pool, x + i * SLOT_W, y);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = withAlpha(PALETTE.sodium, 0.7);
  ctx.fillRect(x + 1, y + h - 2, Math.round((w - 2) * shiftFraction(state)), 2);
}

/** 11x11 marks on an ink plate, drawn as shapes so no font is involved. */
export function drawMark(ctx, kind, x, y) {
  ctx.fillStyle = INK; ctx.fillRect(x, y, 11, 11);
  const p = (c, ...r) => { ctx.fillStyle = c; for (const [a, b, m, n] of r) ctx.fillRect(x + a, y + b, m, n); };
  if (kind === 'power') p(PALETTE.concreteLit, [6, 1, 2, 2], [5, 3, 2, 1], [3, 4, 5, 2], [5, 6, 2, 1], [4, 7, 2, 2], [3, 9, 2, 1]);
  else if (kind === 'crew') p(PALETTE.sodium, [4, 1, 3, 3], [3, 5, 5, 2], [2, 6, 1, 3], [8, 6, 1, 3], [3, 9, 5, 1]);
  else if (kind === 'worn') p(PALETTE.rust, [5, 1, 1, 2], [4, 3, 3, 2], [3, 5, 5, 2], [2, 7, 7, 3]), p(PALETTE.bone, [5, 4, 1, 3], [5, 8, 1, 1]);
  else if (kind === 'rad') p(PALETTE.toxin, [4, 4, 3, 3], [1, 2, 3, 2], [7, 2, 3, 2], [4, 8, 3, 2]);
}

/**
 * Which fixture a room of this level draws.
 *
 * Level 1 keeps the bare `room_<id>`, so every save, test and caller that
 * predates levelled art goes on working and a type with no variants baked
 * still draws. Mirrors `tools/art/rooms.mjs:fixtureName` — the renderer cannot
 * import from tools/, so the two agree by test rather than by sharing code
 * (test/atlas.mjs walks every name this can produce against the sheet).
 */
function fixtureAtLevel(id, level) {
  const n = Math.max(1, Math.min(BAL.silo.upgrade.maxLevel, Math.round(level || 1)));
  const name = n === 1 ? `room_${id}` : `room_${id}_l${n}`;
  return sprites.frame(name) ? name : `room_${id}`;
}

/**
 * One atlas fixture per bay, so a three-wide room reads as three machines
 * rather than one stretched one. Dimmed when the room isn't running.
 */
function drawFixture(ctx, room, def, x, y, w, h, running, wall) {
  if (!sprites.isLoaded()) return false;
  // The room at its level. An upgraded room used to draw the same picture as a
  // new one and the only thing that changed was the pips below — six pixels for
  // the main thing a mid-game silo does. The sheet carries five fixtures per
  // type now; `tools/art/rooms.mjs:upgradeLayer` is what the extra plant is.
  //
  // Falls back to the bare name, which is level 1's, so a room type whose
  // variants have not been baked still draws rather than vanishing.
  const name = fixtureAtLevel(def.id, room.level);
  const bay = scene.bayArt(name, wall, running);
  if (bay) for (let i = 0; i < room.width; i++) ctx.drawImage(bay, x + i * SLOT_W, y);
  else { // no page to paint one on: lay it down in the open
    ctx.fillStyle = wall; ctx.fillRect(x, y, w, h);
    ctx.save(); ctx.globalAlpha = running ? 1 : 0.45;
    for (let i = 0; i < room.width; i++) sprites.draw(ctx, name, x + i * SLOT_W, y, SLOT_W, h);
    ctx.restore();
  }
  // Upgrade pips stay: level has to be readable without opening the room.
  ctx.fillStyle = withAlpha(PALETTE.bone, 0.6);
  for (let i = 0; i < room.level; i++) ctx.fillRect(x + 3 + i * 3, y + h - 5, 2, 2);
  return true;
}

/**
 * Deterministic block shapes per room type — the same room always looks the
 * same, so the player learns to recognise floors by silhouette.
 */
function drawPlaceholderContents(ctx, room, def, x, y, w, h, tint) {
  const seed = hash(def.id);
  const baseY = y + h - 3;
  const count = Math.min(room.width * 3, 9);
  ctx.fillStyle = withAlpha(tint, 0.5);
  for (let i = 0; i < count; i++) {
    const r = rand(seed + i * 977);
    const bw = 3 + Math.floor(r * 5);
    const bh = 3 + Math.floor(rand(seed + i * 131) * (h - 8));
    const bx = x + 3 + Math.floor((i / count) * (w - 8)) + Math.floor(rand(seed + i * 31) * 3);
    ctx.fillRect(bx, baseY - bh, bw, bh);
  }
  // Upgrade pips: level shown as marks along the top-left, readable at a glance.
  ctx.fillStyle = withAlpha(PALETTE.bone, 0.55);
  for (let i = 0; i < room.level; i++) ctx.fillRect(x + 3 + i * 3, y + h - 5, 2, 2);
}

export function drawFloorLabel(ctx, n, state, cam) {
  const floor = state.silo.floors[n - 1];
  if (!floor) return;
  const y = (n - 1) * FLOOR_H;
  // On the bulkhead just inside the glass, on a plate so it reads over a lit room.
  const x = Math.max(2, Math.round(cam.xL ?? 0) + 2);
  if (!sprites.isLoaded()) return;
  ctx.fillStyle = withAlpha(INK, floor.excavated ? 0.86 : 0.5);
  ctx.fillRect(x, y + 3, sprites.numberWidth(n, 2) + 4, 14);
  ctx.globalAlpha = floor.excavated ? 1 : 0.45;
  sprites.drawNumber(ctx, n, x + 3, y + 5, 2);
  ctx.globalAlpha = 1;
}

export function lastExcavatedFloor(state) {
  for (let i = state.silo.floors.length - 1; i >= 0; i--) {
    if (state.silo.floors[i].excavated) return i + 1;
  }
  return 0;
}

// ------------------------------------------------------------- colour ----

export function withAlpha(colour, a) {
  const { r, g, b } = parseColour(colour);
  return `rgba(${r},${g},${b},${a})`;
}

/** The three channels of any colour this module can read. */
export function channels(colour) {
  const { r, g, b } = parseColour(colour);
  return [r, g, b];
}

export function mix(a, b, t) {
  const A = parseColour(a);
  const B = parseColour(b);
  const r = Math.round(A.r + (B.r - A.r) * t);
  const g = Math.round(A.g + (B.g - A.g) * t);
  const bl = Math.round(A.b + (B.b - A.b) * t);
  return `rgb(${r},${g},${bl})`;
}

const colourCache = new Map();

/**
 * Parse any colour this module can PRODUCE, not only the ones it is handed.
 *
 * It used to be called parseHex and read hex only, which was fine for the one
 * pattern anybody wrote here — mix(PALETTE.a, PALETTE.b, t) — and silently
 * wrong for the other one. `mix` returns `rgb(r,g,b)`, so the moment a mixed
 * colour was mixed again the string went through the hex branch: `#` stripped
 * from a string with no `#`, "rg" parsed as base 16 to NaN and floored to 0,
 * "b(" parsed to 11, and the third channel read off whatever digits happened
 * to sit at offset 4.
 *
 * That is not a hypothetical. Eleven colours in portraits.js are second
 * generation, and every one of them was junk: skinShade — the jaw, the nose,
 * the mouth, the ears, the age lines — resolved to rgb(8,16,~27) for every
 * citizen in the silo regardless of their skin, so all six skin tones were
 * modelled in the same near-black; the darkest tone came out rgb(8,16,116),
 * a violet shadow; and an elder's greyed hair landed on rgb(109,111,~110)
 * whichever of the five hair colours they actually had, which is why every
 * old person in the silo had identical slate hair.
 *
 * Fixing it here rather than at the eleven call sites is deliberate: the call
 * sites were all correct, and the next person to compose two mixes should not
 * have to know this happened.
 */
function parseColour(colour) {
  const key = String(colour);
  const hit = colourCache.get(key);
  if (hit) return hit;

  const s = key.trim();
  const fn = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
  let v;
  if (fn) {
    v = { r: Math.round(+fn[1]), g: Math.round(+fn[2]), b: Math.round(+fn[3]) };
  } else {
    let h = s.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    v = {
      r: parseInt(h.slice(0, 2), 16) || 0,
      g: parseInt(h.slice(2, 4), 16) || 0,
      b: parseInt(h.slice(4, 6), 16) || 0,
    };
  }
  colourCache.set(key, v);
  return v;
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rand(n) {
  const x = Math.sin(n) * 43758.5453;
  return x - Math.floor(x);
}

export default { drawFloor, drawRoom, drawShaft, drawFloorLabel };
