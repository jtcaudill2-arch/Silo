/**
 * floors.js - the cutaway: slabs, rooms, the stair, and what is written on them.
 *
 * A room is a picture (tools/art3d) with a front layer for people to stand
 * behind. This lays it down lit or dark, adds the light and the moving parts,
 * and draws a plain painted wall if the picture has not arrived. Nothing here
 * is ever a reason for a room not to be there.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { links } from '../sim/layout.js';
import { FONTS, SLOT_W, FLOOR_H, SLOTS, WORLD_W } from './canvas.js';
import { isLit, roomProgress, shiftFraction } from './lit.js';
import { withAlpha, mix } from './colour.js';
import { drawLife, shine } from './life.js';
import { drawPets } from './pets.js';
import * as art from './art.js';
import * as scene from './scene.js';

export { withAlpha, mix } from './colour.js';

const TOP = BAL.render.roomTop, ROOM_H = BAL.render.roomHeight, HALF_STAIR = BAL.render.stairWidth / 2;
const INK = '#1d1218', SHADE = art.SHADE;
const WASH = 0.78; // how much of SHADE goes over a room with its lamps right down
const LINK_GOOD = '#8fd6a4', LINK_BAD = '#ef7a55';
/** What colour a room is painted while its picture loads. */
const WALL = { life: '#7fa394', production: '#a4825f', civic: '#c79c6c', security: '#76839a', science: '#b9cbc9', surface: '#8f9184', storage: '#a08a6a' };

/** Detail drawn when a bay is big enough to see it. */
const near = (cam) => cam.scale * (cam.dpr || 1) > 3.2;
const box = (ctx, fill, x, y, w, h, r = 0) => { ctx.fillStyle = fill; if (r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); } else ctx.fillRect(x, y, w, h); };

// ------------------------------------------------------------- the shaft ---

/** The dug column: its ring wall either side, and the dark behind everything. */
export function drawShaft(ctx, state, range, cam) {
  const lastDug = lastExcavatedFloor(state);
  const top = Math.max(0, (range.from - 1) * FLOOR_H), bottom = Math.min(lastDug, range.to) * FLOOR_H;
  if (bottom <= top) return;
  box(ctx, '#1a1218', -1, top, WORLD_W + 2, bottom - top);
  // Concrete lining, lit from the left, with a joint at every floor.
  for (const [x, a, b] of [[-9, '#8a7a6c', '#4d413d'], [WORLD_W, '#6d5f56', '#372d2e']]) {
    const g = ctx.createLinearGradient(x, 0, x + 9, 0);
    g.addColorStop(0, a); g.addColorStop(0.35, mix(a, b, 0.35)); g.addColorStop(1, b);
    box(ctx, g, x, top, 9, bottom - top);
    for (let n = range.from; n <= Math.min(lastDug, range.to); n++) {
      const y = (n - 1) * FLOOR_H;
      box(ctx, 'rgba(23,15,28,.45)', x, y - 0.5, 9, 1);
      box(ctx, 'rgba(255,232,196,.16)', x, y + 0.5, 9, 0.7);
    }
  }
}

/** Where the stair starts, in world units: over the wall between slots 2 and 3. */
export function stairLeft() {
  return Math.round(WORLD_W / 2 - BAL.render.stairWidth / 2);
}
/** The pole people walk round. */
export const stairX = () => stairLeft() + BAL.render.stairWidth / 2;

/** Is anything on this floor lit? The stair is lit where the floor is. */
function floorLit(state, n, cam) {
  if (cam?.blackout && !cam.blackout.has(n)) return false;
  for (const id of state.silo.floors[n - 1]?.slots || []) if (id != null && isLit(state, state.silo.rooms[id])) return true;
  return false;
}

/**
 * The spiral stair, over the rooms: a stairwell in a cutaway is a shaft the
 * floors open onto. One turn to a floor, so one picture repeats all the way
 * down. Only as far as the silo has been dug.
 */
export function drawStair(ctx, state, range, cam) {
  const left = stairLeft(), w = BAL.render.stairWidth, to = Math.min(lastExcavatedFloor(state), range.to);
  for (let n = Math.max(1, range.from); n <= to; n++) {
    const y = (n - 1) * FLOOR_H, lit = floorLit(state, n, cam), p = art.pic(lit ? 'stair' : 'stair_dark');
    if (p) ctx.drawImage(p, left, y, w, FLOOR_H + 0.25);
    else {
      box(ctx, lit ? '#4b403c' : '#1e1922', left, y, w, FLOOR_H + 0.25);
      ctx.strokeStyle = lit ? '#c98a3a' : '#3a3542'; ctx.lineWidth = 1.6; ctx.beginPath();
      for (let i = 0; i <= 24; i++) ctx.lineTo(stairX() + Math.sin((i / 24) * Math.PI * 2) * 10, y + FLOOR_H - (i / 24) * FLOOR_H);
      ctx.stroke();
    }
  }
}

/** The pole again, in front of somebody going round the back of it. */
export function drawPole(ctx, state, feetY) {
  const p = art.pic('stair');
  if (!p) return;
  const half = 1.7, kx = p.width / BAL.render.stairWidth, ky = p.height / FLOOR_H;
  for (let y = feetY - 27; y < feetY;) {
    const n = Math.floor(y / FLOOR_H), end = Math.min(feetY, (n + 1) * FLOOR_H), at = y - n * FLOOR_H;
    const q = floorLit(state, n + 1) ? p : art.pic('stair_dark') || p;
    ctx.drawImage(q, (BAL.render.stairWidth / 2 - half) * kx, at * ky, half * 2 * kx, (end - y) * ky, stairX() - half, y, half * 2, end - y);
    y = end;
  }
}

/**
 * A coupling across the wall between two rooms that change each other: joined
 * and green where they help, apart and red where one gets in the other's way.
 * And a plus in every bare bay, because a bare bay can be tapped and built in.
 */
export function drawLinks(ctx, state, range) {
  for (let n = range.from; n <= range.to; n++) {
    const floor = state.silo.floors[n - 1];
    if (!floor?.excavated) continue;
    floor.slots.forEach((id, slot) => {
      if (id != null) return;
      const x = (slot + 0.5) * SLOT_W, y = (n - 0.5) * FLOOR_H;
      ctx.strokeStyle = 'rgba(240,226,196,.5)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); ctx.stroke();
    });
    for (const { slot, good } of links(state, n)) {
      const x = slot * SLOT_W, y = (n - 1) * FLOOR_H + FLOOR_H * 0.4, gap = good ? 1.9 : 3.4;
      box(ctx, INK, x - 8, y - 4.6, 16, 9.2, 4.6); box(ctx, '#3a2c33', x - 7.2, y - 3.8, 14.4, 7.6, 3.8);
      ctx.strokeStyle = good ? LINK_GOOD : LINK_BAD; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.roundRect(x + s * gap - 2.7, y - 1.7, 5.4, 3.4, 1.7); ctx.stroke(); }
      if (!good) { ctx.beginPath(); ctx.moveTo(x - 0.9, y + 2.6); ctx.lineTo(x + 0.9, y - 2.6); ctx.stroke(); }
    }
  }
}

export function drawFloor(ctx, floor, n, cam) {
  const y = (n - 1) * FLOOR_H;
  if (!floor.excavated) { scene.drawSealed(ctx, cam.state, n, cam); return; }

  // A bare bay: rough rock with a dashed edge, so open space reads as somewhere to build.
  for (let s = 0; s < SLOTS; s++) {
    if (floor.slots[s] != null) continue;
    box(ctx, '#241a20', s * SLOT_W, y + TOP, SLOT_W, ROOM_H);
    ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(240,226,196,.22)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(s * SLOT_W + 5, y + TOP + 4, SLOT_W - 10, ROOM_H - 8, 5); ctx.stroke(); ctx.setLineDash([]);
  }
  slab(ctx, y, n, floor);
}

/** The concrete between this floor and the one above, and how it is bearing up. */
function slab(ctx, y, n, floor) {
  box(ctx, '#6a5a4f', 0, y - TOP, WORLD_W, TOP * 2);
  box(ctx, '#92806d', 0, y - TOP, WORLD_W, 0.9);
  box(ctx, '#3b2f30', 0, y + TOP - 1, WORLD_W, 1);
  if (n < BAL.silo.excavation.shoringRequiredBelowFloor) return;
  // Hazard paint along the beam, thicker as the shoring runs down and solid once it has gone.
  const S = BAL.silo.strain, integrity = Number.isFinite(floor.integrity) ? floor.integrity : 100, gone = !floor.shored;
  if (!gone && integrity >= S.warnBelow) return;
  const t = gone ? 1 : Math.min(1, (S.warnBelow - integrity) / S.warnBelow), step = gone ? 12 : 24;
  ctx.fillStyle = withAlpha(gone ? '#e2542f' : '#f0a53a', 0.45 + 0.55 * t);
  for (let x = 4; x < WORLD_W; x += step) { ctx.beginPath(); ctx.moveTo(x + 2.4, y - 1.4); ctx.lineTo(x + 9, y - 1.4); ctx.lineTo(x + 6.6, y + 1.4); ctx.lineTo(x, y + 1.4); ctx.fill(); }
}

// ----------------------------------------------------------------- rooms ---

/** Which way a room is drawn: 'dark' is somebody's to restore, or without power. */
const isDark = (state, room, lit) => room.found || (!lit && !room.powered);

/** Its picture, or the nearest thing to it that has arrived. */
const pictureOf = (room, dark, small) => art.roomPic(room.type, room.width, room.level, dark, small) || art.standIn(room.type, room.width, room.level, dark, small);

/** The room itself, behind whoever is in it. drawRoomFront goes over them. Returns how dim it is, 0 to 1. */
export function drawRoom(ctx, room, state, cam, flicker) {
  const def = getRoom(room.type);
  if (!def) return 0;
  const x = room.slot * SLOT_W, y = (room.floor - 1) * FLOOR_H + TOP, w = room.width * SLOT_W, h = ROOM_H;
  const F = BAL.render.fx, still = !!state.settings.reducedMotion;
  const lit = isLit(state, room), dark = isDark(state, room, lit);
  const small = cam.scale * (cam.dpr || 1) < 3.1; // half-size pictures when stood well back
  const p = pictureOf(room, dark, small);
  if (p) ctx.drawImage(p.bg, x, y, w, h);
  else plainRoom(ctx, def, x, y, w, h, dark);

  if (dark) {
    // The lit picture is on its way before the lamps are.
    if (cam.restored?.has(room.id) || room.buildingUntilCycle) art.roomPic(room.type, room.width, room.level, false, small);
    if (room.found && !room.locked && !cam.blackout) emergencyLamp(ctx, room, x, y, w, still ? 0 : cam.time);
    return 0;
  }
  if ((room.upgradingUntilCycle || 0) > state.clock.cycle) art.roomPic(room.type, room.width, room.level + 1, false, small); // so it is here when the work is done

  // How bright the lamps are: steady, dipping, or just catching.
  let lamp = lit ? 1 : 0, dim = lit ? 0 : 1 - F.standbyLamp;
  const on = cam.litAt?.get(room.id);
  if (on != null) {
    const k = (cam.time - on.at) / (on.big ? F.restoredMs : F.lightUpMs);
    if (k >= 1) cam.litAt.delete(room.id);
    else if (!still) { lamp = LAMP_ON[Math.min(LAMP_ON.length - 1, Math.floor((cam.time - on.at) / F.lampStepMs))]; dim = Math.max(0, 1 - lamp) * 0.86; }
  }
  if (state.flags?.brownout) {
    // Two dips a second at most: a strobe is not safe to look at.
    const dip = still ? 0 : Math.max(0, Math.sin(cam.time * 0.001 * F.brownoutDipSpeed + room.slot * 1.7 + room.floor * 0.9) - 0.5) * 0.6;
    lamp *= F.brownoutLamp - dip; dim = Math.max(dim, 0.42 + dip * 0.6);
  }
  if (dim > 0) box(ctx, withAlpha(SHADE, dim * WASH), x, y, w, h);
  if (lamp > 0 && (p || !near(cam))) drawLife(ctx, p?.marks || [], x, y, still ? 0 : cam.time * 0.001, lamp * flicker, room.floor * 3 + room.slot);
  return dim;
}

/** What stands between the room and the glass, then everything that is said about it. */
export function drawRoomFront(ctx, room, state, cam, dim = 0) {
  if (!getRoom(room.type)) return;
  const x = room.slot * SLOT_W, y = (room.floor - 1) * FLOOR_H + TOP, w = room.width * SLOT_W, h = ROOM_H;
  const lit = isLit(state, room), dark = isDark(state, room, lit), small = cam.scale * (cam.dpr || 1) < 3.1;
  const p = pictureOf(room, dark, small);
  if (p?.fg) {
    const [fx, fy, fw, fh] = p.at;
    ctx.drawImage(p.fg, x + fx, y + fy, fw, fh);
    if (dim > 0) { ctx.globalAlpha = dim * WASH; ctx.drawImage(p.shade, x + fx, y + fy, fw, fh); ctx.globalAlpha = 1; }
  }

  // The cut edge of the walls, and a soft shadow round the inside of the frame.
  frame(ctx, x, y, w, h);
  if (room.locked) drawBars(ctx, x, y, w, h);

  const on = cam.litAt?.get(room.id), k = on?.big ? (cam.time - on.at) / BAL.render.fx.restoredMs : 1;
  if (k < 1) { // a room coming back is worth a moment
    const grow = state.settings.reducedMotion ? 0 : 3 * k;
    ctx.strokeStyle = withAlpha('#ffd27a', 1 - k); ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, 4); ctx.stroke();
  }

  const job = roomProgress(state, room, cam.jobSince?.(room));
  // Close up the name is along the top, so the bar goes along the bottom, below the faces.
  if (job) drawProgress(ctx, x, y, w, job, cam.isClose ? h - 13 : undefined);
  else if (room.found && cam.restored?.has(room.id) || !room.found && dark && cam.restored?.has(room.id)) drawWarmUp(ctx, x, y, w, h, state, cam);
  if (dark) { if (state.ui.selectedRoom === room.id) selection(ctx, x, y, w, h); return; }

  // Its level, as studs on the skirting; its condition, once it is worth a repair.
  const studs = x >= WORLD_W / 2 - HALF_STAIR && x < WORLD_W / 2 + HALF_STAIR ? WORLD_W / 2 + HALF_STAIR + 3 : x + 4.6; // clear of the stair
  if (near(cam)) for (let i = 0; i < room.level; i++) { ctx.fillStyle = INK; dot(ctx, studs + i * 3.4, y + h - 2.6, 1.35); ctx.fillStyle = '#f3c45c'; dot(ctx, studs + i * 3.4, y + h - 2.7, 0.95); }
  const pct = room.condition / BAL.silo.condition.start;
  if (room.condition < BAL.silo.condition.penaltyBelow) {
    box(ctx, 'rgba(29,18,24,.7)', x + 2, y + h - 0.9, w - 4, 1.5, 0.7);
    box(ctx, pct < 0.4 ? '#e2542f' : '#f0a53a', x + 2, y + h - 0.9, Math.max(1.5, (w - 4) * pct), 1.5, 0.7);
  }
  if (state.ui.selectedRoom === room.id) selection(ctx, x, y, w, h);
}
const dot = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };

function frame(ctx, x, y, w, h) {
  box(ctx, '#4a3b38', x - 1, y, 2, h); box(ctx, '#7d6a5b', x - 1, y, 0.7, h);
  box(ctx, '#4a3b38', x + w - 1, y, 2, h); box(ctx, '#7d6a5b', x + w - 1, y, 0.7, h);
}

/** A room with no picture yet: wall, floor, a pool of light. */
function plainRoom(ctx, def, x, y, w, h, dark) {
  const wall = dark ? '#1b2029' : WALL[def.category] || WALL.civic;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, mix(wall, SHADE, 0.45)); g.addColorStop(0.5, wall); g.addColorStop(0.78, mix(wall, SHADE, 0.2)); g.addColorStop(0.8, mix(wall, SHADE, 0.55)); g.addColorStop(1, mix(wall, SHADE, 0.35));
  box(ctx, g, x, y, w, h);
}

/** One small red lamp still turning over in a room nobody has been in for forty years. */
function emergencyLamp(ctx, room, x, y, w, time) {
  const seed = room.floor * 7 + room.slot * 3, beat = time ? Math.max(0, Math.sin(time * 0.002 + (seed % 7))) : 0.6;
  let lx = x + (seed % 2 ? 8 : w - 8);
  if (Math.abs(lx - WORLD_W / 2) < HALF_STAIR + 3) lx = lx < x + w / 2 ? x + w - 8 : x + 8; // not behind the stair
  shine(ctx, lx, y + 5, 26, '#e0402a', 0.10 + 0.26 * beat);
  ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(lx - 2.6, y + 1.2, 5.2, 3.6, 1.4); ctx.fill();
  ctx.fillStyle = beat > 0.3 ? '#ff6a48' : '#7a2c22'; ctx.beginPath(); ctx.roundRect(lx - 1.8, y + 1.9, 3.6, 2.3, 1); ctx.fill();
}

/** A locked room: a grille across it and a padlock. */
function drawBars(ctx, x, y, w, h) {
  box(ctx, 'rgba(18,11,22,.4)', x, y, w, h);
  ctx.lineCap = 'butt';
  for (let bx = x + 6; bx < x + w - 2; bx += 8) {
    box(ctx, INK, bx - 1.3, y, 2.6, h); box(ctx, '#6d6670', bx - 0.8, y, 1.6, h); box(ctx, '#a79fa4', bx - 0.7, y, 0.5, h);
  }
  for (const by of [y + 7, y + h - 9]) { box(ctx, INK, x, by - 0.5, w, 3); box(ctx, '#7b737b', x, by, w, 2); }
  const px = x + w / 2, py = y + h / 2;
  const lx = Math.abs(px - WORLD_W / 2) < 20 ? x + w * 0.25 : px;
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(lx, py - 3, 4, Math.PI, 0); ctx.stroke(); ctx.strokeStyle = '#c4bfc0'; ctx.lineWidth = 2; ctx.stroke();
  box(ctx, INK, lx - 7, py - 3.6, 14, 11.6, 2.6); box(ctx, '#e0a030', lx - 6, py - 2.6, 12, 9.6, 1.8); box(ctx, '#f6cf76', lx - 6, py - 2.6, 12, 2, 1.2);
  ctx.fillStyle = INK; dot(ctx, lx, py + 1.6, 1.4); ctx.fillRect(lx - 0.6, py + 1.6, 1.2, 3);
}

/** Whoever is still asleep on a level, in berths along its right-hand wall. */
export function drawBerths(ctx, state, range, cam) {
  const t = state.settings.reducedMotion ? 0 : cam.time * 0.001;
  for (let n = range.from; n <= range.to; n++) {
    const floor = state.silo.floors[n - 1], count = floor?.excavated ? floor.sleepers || 0 : 0;
    for (let i = 0; i < count; i++) scene.drawSleeperPod?.(ctx, { x: WORLD_W - 13 - (count - 1 - i) * 13, foot: n * FLOOR_H - TOP, t, i });
  }
}

/** The opening, before the breaker: every floor that has no light yet. */
export function drawBlackout(ctx, state, range, cam) {
  const beat = state.settings.reducedMotion ? 0.6 : 0.5 + 0.5 * Math.sin(cam.time / 700);
  for (let n = range.from; n <= range.to; n++) {
    if (cam.blackout.has(n)) continue;
    const y = (n - 1) * FLOOR_H;
    box(ctx, 'rgba(12,7,16,.88)', -WORLD_W, y, WORLD_W * 3, FLOOR_H + 0.3);
    if (state.silo.floors[n - 1]?.excavated) for (const x of [40, 150, 234, 344]) shine(ctx, x, y + 6, 32, '#e0402a', 0.12 + 0.34 * beat);
  }
}

/** How a lamp catches: off, on, off, on, steady. */
const LAMP_ON = [0, 1.3, 0.1, 0.4, 0.1, 1.35, 0.3, 1.2, 1.1, 1];

function selection(ctx, x, y, w, h) {
  ctx.strokeStyle = 'rgba(255,190,84,.35)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 3); ctx.stroke();
  ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1.6; ctx.stroke();
}

/** Work under way: a bar and the shifts left. */
export function drawProgress(ctx, x, y, w, job, down = BAL.render.fx.barTop) {
  const P = BAL.render.fx;
  // The stair stands in front of the middle of the floor: keep out from behind it.
  const half = BAL.render.stairWidth / 2, mid = WORLD_W / 2;
  if (x >= mid - half && x < mid + half) { w -= mid + half - x; x = mid + half; }
  else if (x < mid && x + w > mid - half && x + w <= mid + half) w = mid - half - x;
  else if (x < mid && x + w > mid) w = mid - half - x;
  const text = String(job.shifts);
  ctx.font = `700 8px ${FONTS.num}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const digits = ctx.measureText(text)?.width || text.length * 5;
  const bw = Math.min(P.barWidth, w - digits - 16), left = x + (w - bw - digits - 4) / 2, top = y + down;
  box(ctx, INK, left - 4, top - 2.4, bw + digits + 11, 11.8, 5.9); box(ctx, '#3a2c33', left - 3.2, top - 1.6, bw + digits + 9.4, 10.2, 5.1);
  box(ctx, INK, left, top + 1, bw, 5, 2.5);
  const g = ctx.createLinearGradient(0, top + 1, 0, top + 6); g.addColorStop(0, '#ffd27a'); g.addColorStop(1, '#e58a2a');
  box(ctx, g, left + 0.6, top + 1.6, Math.max(3.8, (bw - 1.2) * job.k), 3.8, 1.9);
  ctx.fillStyle = '#fbeccb'; ctx.fillText(text, left + bw + 3.4, top + 3.9);
}

/** Paid for, waiting for the breaker: a work lamp until the shift turns. */
function drawWarmUp(ctx, x, y, w, h, state, cam) {
  const pulse = state.settings.reducedMotion ? 0.6 : 0.5 + 0.3 * Math.sin(cam.time * 0.005);
  for (let i = 0; i < w / SLOT_W; i++) shine(ctx, x + (i + 0.5) * SLOT_W, y + 10, 34, '#ffb455', pulse * 0.5);
  box(ctx, 'rgba(29,18,24,.7)', x + 2, y + h - 2.6, w - 4, 2, 1);
  box(ctx, '#f0a53a', x + 2, y + h - 2.6, Math.max(2, (w - 4) * shiftFraction(state)), 2, 1);
}

// -------------------------------------------------------- floor numbers ---

/** The number plate's size in world units: the same size on the glass however far back you stand. */
const plate = (n, cam) => { const px = cam.scale >= BAL.feel.signScale ? 13 : 11, s = 1 / cam.scale; return { px, s, w: (String(n).length * px * 0.62 + 9) * s, h: (px + 5) * s }; };
/** Where a floor's number ends, in world units. */
export const labelEnd = (n, cam) => Math.max(0, cam.xL ?? 0) + 2 + plate(n, cam).w;

export function drawFloorLabel(ctx, n, state, cam) {
  const floor = state.silo.floors[n - 1];
  if (!floor) return;
  const { px, s, w, h } = plate(n, cam), x = Math.max(0, cam.xL ?? 0) + 2, y = (n - 1) * FLOOR_H + TOP + 1.5;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha = floor.excavated ? 1 : 0.5;
  box(ctx, 'rgba(29,18,24,.85)', 0, 0, w / s, h / s, 6); box(ctx, '#f3e4c2', 1.5, 1.5, w / s - 3, h / s - 3, 4.5);
  ctx.fillStyle = '#4a2f2a'; ctx.font = `700 ${px}px ${FONTS.num}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(n), w / s / 2, h / s / 2 + 0.8);
  ctx.restore(); ctx.textAlign = 'left';
}

export function lastExcavatedFloor(state) {
  for (let i = state.silo.floors.length - 1; i >= 0; i--) if (state.silo.floors[i].excavated) return i + 1;
  return 0;
}

/**
 * The whole building, back to front, for anything with a camera: the game and
 * the title. `people` draws whoever is on a floor or on the stair.
 */
export function drawSilo(ctx, state, cam, range, { flicker = 1, people, onRoom } = {}) {
  drawShaft(ctx, state, range, cam);
  for (let n = range.from; n <= range.to; n++) { const floor = state.silo.floors[n - 1]; if (floor) { drawFloor(ctx, floor, n, cam); cam.drawn++; } }
  const rooms = [], dims = [], seen = new Set();
  for (let n = range.from; n <= range.to; n++) for (const id of state.silo.floors[n - 1]?.slots || []) {
    if (id == null || seen.has(id)) continue;
    seen.add(id);
    const room = state.silo.rooms[id];
    if (!room) continue;
    rooms.push(room); onRoom?.(room);
    dims.push(drawRoom(ctx, room, state, cam, flicker)); cam.drawn++;
  }
  if (cam.scale * (cam.dpr || 1) > 2) for (const room of rooms) if (isLit(state, room) && !cam.blackout) drawPets(ctx, room, state.settings.reducedMotion ? 0 : (cam.worldTime ?? cam.time) * 0.001);
  people?.(ctx, state, cam, 'rooms');
  rooms.forEach((room, i) => drawRoomFront(ctx, room, state, cam, dims[i]));
  drawStair(ctx, state, range, cam);
  people?.(ctx, state, cam, 'stair');
  return rooms;
}
