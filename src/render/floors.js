/**
 * floors.js: the cutaway: slabs, rooms, the stair, and what is written on them.
 *
 * A room is a picture (tools/art3d) with a front layer for people to stand
 * behind. This lays it down lit or dark, adds the light and the moving parts,
 * and draws a plain painted wall if the picture has not arrived. Nothing here
 * is ever a reason for a room not to be there.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { helper } from '../sim/reckon.js';
import { FONTS, SLOT_W, FLOOR_H, WORLD_W } from './canvas.js';
import { isLit, lampsOn, roomProgress, kept } from './lit.js';
import { withAlpha, mix } from './colour.js';
import { drawLife, shine } from './life.js';
import { drawPets } from './pets.js';
import * as art from './art.js';
import * as scene from './scene.js';


const TOP = BAL.render.roomTop, ROOM_H = BAL.render.roomHeight, HALF_STAIR = BAL.render.stairWidth / 2;
const INK = '#1d1218', SHADE = art.SHADE;
const WASH = 0.78; // how much of SHADE goes over a room with its lamps right down
const LINK = '#8fd6a4';
/** What colour a room is painted while its picture loads. */
const WALL = { life: '#7fa394', production: '#a4825f', civic: '#c79c6c', security: '#76839a', science: '#b9cbc9', surface: '#8f9184', storage: '#a08a6a' };

/** Detail drawn when a bay is big enough to see it. */
const near = (cam) => cam.scale * (cam.dpr || 1) > 3.2;
const box = (ctx, fill, x, y, w, h, r = 0) => { ctx.fillStyle = fill; if (r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); } else ctx.fillRect(x, y, w, h); };

// ------------------------------------------------------------- the shaft ---

/** The dug column: its ring wall either side, and the dark behind everything. */
export function drawShaft(ctx, state, range, cam) {
  const lastDug = lastOpenFloor(state);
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

/** Are any lamps on along this floor? The stair is lit where the floor is. */
function floorLit(state, n, cam) {
  if (cam?.blackout && !cam.blackout.has(n)) return false;
  for (const id of state.silo.floors[n - 1]?.slots || []) if (id != null && lampsOn(state, state.silo.rooms[id])) return true;
  return false;
}

/**
 * The spiral stair, over the rooms: a stairwell in a cutaway is a shaft the
 * floors open onto. One turn to a floor, so one picture repeats all the way
 * down. Only as far as the silo has been dug.
 */
export function drawStair(ctx, state, range, cam) {
  const left = stairLeft(), w = BAL.render.stairWidth, to = Math.min(lastOpenFloor(state), range.to);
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

/** Walls with a lit room on one side and the friendly room that helps it on the other. */
const links = kept((state) => {
  const out = new Map(); // so two that help each other have one link and not two
  for (const room of Object.values(state.silo.rooms)) {
    if (!isLit(state, room)) continue;
    const friend = helper(state, room);
    if (friend && lampsOn(state, friend)) out.set(`${room.floor}:${Math.max(room.slot, friend.slot)}`, { floor: room.floor, slot: Math.max(room.slot, friend.slot) });
  }
  return [...out.values()];
});

/** A coupling across the wall between two rooms that help each other. */
export function drawLinks(ctx, state, range) {
  for (const { floor, slot } of links(state)) {
    if (floor < range.from || floor > range.to) continue;
    const x = slot * SLOT_W, y = (floor - 1) * FLOOR_H + FLOOR_H * 0.4;
    box(ctx, INK, x - 8, y - 4.6, 16, 9.2, 4.6); box(ctx, '#3a2c33', x - 7.2, y - 3.8, 14.4, 7.6, 3.8);
    ctx.strokeStyle = LINK; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.roundRect(x + side * 1.9 - 2.7, y - 1.7, 5.4, 3.4, 1.7); ctx.stroke(); }
  }
}

export function drawFloor(ctx, floor, n, cam) {
  if (!floor.open) { scene.drawSealed(ctx, cam.state, n, cam); return; }
  // The concrete between this floor and the one above.
  const y = (n - 1) * FLOOR_H;
  box(ctx, '#6a5a4f', 0, y - TOP, WORLD_W, TOP * 2);
  box(ctx, '#92806d', 0, y - TOP, WORLD_W, 0.9);
  box(ctx, '#3b2f30', 0, y + TOP - 1, WORLD_W, 1);
}

// ----------------------------------------------------------------- rooms ---

/** Its picture, or the nearest thing to it that has arrived. */
const pictureOf = (room, dark, small) => art.roomPic(room.type, room.width, room.rank, dark, small) || art.standIn(room.type, room.width, room.rank, dark, small);

/** The room itself, behind whoever is in it. drawRoomFront goes over them. Returns how dim it is, 0 to 1. */
export function drawRoom(ctx, room, state, cam, flicker) {
  const def = getRoom(room.type);
  if (!def) return 0;
  const x = room.slot * SLOT_W, y = (room.floor - 1) * FLOOR_H + TOP, w = room.width * SLOT_W, h = ROOM_H;
  const F = BAL.render.fx, still = !!state.settings.reducedMotion;
  const dark = !lampsOn(state, room), lit = isLit(state, room);
  const small = cam.scale * (cam.dpr || 1) < 3.1; // half-size pictures when stood well back
  const p = pictureOf(room, dark, small);
  if (p) ctx.drawImage(p.bg, x, y, w, h);
  else plainRoom(ctx, def, x, y, w, h, dark);

  if (dark) {
    // The lit picture is sent for before the lamps are on, so they do not come on over the dark one.
    if (room.busyUntil || cam.restored?.has(room.id) || state.ui.selectedRoom === room.id) art.roomPic(room.type, room.width, room.rank, false, small);
    if (cam.blackout) return 0;
    if (room.wrecked) wreckLamp(ctx, room, x, y, w, h, still ? 0 : cam.time);
    else if (!room.lit) emergencyLamp(ctx, room, x, y, w, still ? 0 : cam.time);
    if (room.thief && thiefKnown(state)) drawEyes(ctx, room, x, y, w, cam, still);
    return 0;
  }

  // How bright the lamps are: full, low with nobody in, lower in Homes at night, or just catching.
  let lamp = lit ? 1 : F.standbyLamp;
  if (room.type === 'residences') lamp *= 1 - F.homesAtNight * scene.nightNow(state);
  const on = cam.litAt?.get(room.id);
  if (on != null) {
    if (cam.time - on.at >= (on.big ? F.restoredMs : F.lightUpMs)) cam.litAt.delete(room.id);
    else if (!still) lamp *= LAMP_ON[Math.min(LAMP_ON.length - 1, Math.floor((cam.time - on.at) / F.lampStepMs))];
  }
  const dim = Math.max(0, 1 - lamp);
  if (dim > 0) box(ctx, withAlpha(SHADE, dim * WASH), x, y, w, h);
  if (lit && lamp > 0 && (p || !near(cam))) drawLife(ctx, p?.marks || [], x, y, still ? 0 : cam.time * 0.001, lamp * flicker, room.floor * 3 + room.slot);
  return dim;
}

/** What stands between the room and the glass, then everything that is said about it. */
export function drawRoomFront(ctx, room, state, cam, dim = 0) {
  if (!getRoom(room.type)) return;
  const x = room.slot * SLOT_W, y = (room.floor - 1) * FLOOR_H + TOP, w = room.width * SLOT_W, h = ROOM_H;
  const dark = !lampsOn(state, room), small = cam.scale * (cam.dpr || 1) < 3.1;
  const p = pictureOf(room, dark, small);
  if (p?.fg) {
    const [fx, fy, fw, fh] = p.at;
    ctx.drawImage(p.fg, x + fx, y + fy, fw, fh);
    if (dim > 0) { ctx.globalAlpha = dim * WASH; ctx.drawImage(p.shade, x + fx, y + fy, fw, fh); ctx.globalAlpha = 1; }
  }
  if (room.wrecked && !cam.blackout) drawWreck(ctx, room, x, y, w, h);

  // The cut edge of the walls, and a soft shadow round the inside of the frame.
  frame(ctx, x, y, w, h);

  const on = cam.litAt?.get(room.id), k = on?.big ? (cam.time - on.at) / BAL.render.fx.restoredMs : 1;
  if (k < 1) { // a room coming back is worth a moment
    const grow = state.settings.reducedMotion ? 0 : 3 * k;
    ctx.strokeStyle = withAlpha('#ffd27a', 1 - k); ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, 4); ctx.stroke();
  }

  const done = roomProgress(state, room);
  if (done != null) {
    workLamps(ctx, room, x, y, state.settings.reducedMotion ? 0 : cam.time);
    drawProgress(ctx, x, y, w, done, cam.isClose ? h - 13 : undefined); // close up the name is along the top, so along the bottom
  }
  // Its rank, as studs on the skirting.
  if (!dark && near(cam)) {
    const studs = x >= WORLD_W / 2 - HALF_STAIR && x < WORLD_W / 2 + HALF_STAIR ? WORLD_W / 2 + HALF_STAIR + 3 : x + 4.6; // clear of the stair
    for (let i = 0; i < room.rank; i++) { ctx.fillStyle = INK; dot(ctx, studs + i * 3.4, y + h - 2.6, 1.35); ctx.fillStyle = '#f3c45c'; dot(ctx, studs + i * 3.4, y + h - 2.7, 0.95); }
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
  const wall = dark ? '#1b2029' : WALL[def.wall] || WALL.civic;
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

// ------------------------------------------------------------ what is wrong ---
const roll = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
/** A number of its own for each room, the same every time. */
const seedOf = (room) => room.floor * 31 + room.slot * 7;

/** The player has been told there are such things as thieves. */
const thiefKnown = (state) => !!state.lessons?.done.thief || state.lessons?.now === 'thief';

/** Somebody crouching in the dark, looking out. They blink, and look the other way now and then. */
function drawEyes(ctx, room, x, y, w, cam, still) {
  const t = still ? 0 : cam.time * 0.001, seed = room.thief % 997, cycle = t / 3.7 + roll(seed), beat = cycle % 1;
  const shut = !still && (beat < 0.045 || (roll(Math.floor(cycle) + seed) > 0.6 && beat > 0.09 && beat < 0.13));
  let ex = x + w * (0.24 + 0.52 * roll(seed + 1));
  if (Math.abs(ex - WORLD_W / 2) < HALF_STAIR + 8) ex = WORLD_W / 2 + (x + w / 2 < WORLD_W / 2 ? -1 : 1) * (HALF_STAIR + 9);
  const ey = y + 36, s = Math.max(1, 1.5 / cam.scale), look = (roll(Math.floor(cycle * 0.6) + seed * 3) - 0.5) * 1.5;
  const head = ctx.createRadialGradient(ex, ey + 1.5 * s, 3 * s, ex, ey + 1.5 * s, 12 * s); head.addColorStop(0, 'rgba(8,5,12,.62)'); head.addColorStop(1, 'rgba(8,5,12,0)');
  ctx.fillStyle = head; ctx.fillRect(ex - 13 * s, ey - 12 * s, 26 * s, Math.min(25 * s, y + ROOM_H - ey + 12 * s)); // the shape of a head, only just
  for (const side of [-1, 1]) {
    const cx = ex + side * 3.4 * s;
    if (shut) { ctx.strokeStyle = 'rgba(255,214,120,.5)'; ctx.lineWidth = 0.7 * s; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - 2 * s, ey); ctx.lineTo(cx + 2 * s, ey); ctx.stroke(); continue; }
    shine(ctx, cx, ey, 6.5 * s, '#ffcf6a', 0.4);
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.ellipse(cx, ey, 2.5 * s, 1.75 * s, side * 0.22, 0, 7); ctx.fill();
    ctx.fillStyle = '#1b1016'; ctx.beginPath(); ctx.ellipse(cx + look * s, ey, 0.95 * s, 1.4 * s, 0, 0, 7); ctx.fill();
  }
}

/** The one lamp left in a room raiders have been through. It catches, fails, and catches again: twice a second at most. */
function wreckLamp(ctx, room, x, y, w, h, time) {
  const seed = seedOf(room), step = Math.floor(time / 260), beat = !time ? 0.75 : roll(step + seed) > 0.3 ? 0.65 + 0.35 * roll(step + seed + 0.5) : 0.18;
  const lx = x + w * (seed % 2 ? 0.3 : 0.68), clear = Math.abs(lx - WORLD_W / 2) < HALF_STAIR + 6 ? (lx < WORLD_W / 2 ? -1 : 1) * (HALF_STAIR + 8) + WORLD_W / 2 : lx;
  box(ctx, `rgba(170,30,18,${0.1 + 0.16 * beat})`, x, y, w, h);
  shine(ctx, clear, y + 9, 40, '#ff4a2c', 0.2 + 0.55 * beat, 34);
  ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(clear, y); ctx.lineTo(clear + 1.6, y + 6); ctx.stroke(); // hanging by its wire
  ctx.save(); ctx.translate(clear + 1.8, y + 7.4); ctx.rotate(-0.42);
  box(ctx, INK, -3.8, -2.3, 7.6, 4.8, 1.8); box(ctx, beat > 0.4 ? '#ff7350' : '#7a2c22', -2.9, -1.5, 5.8, 3.2, 1.1);
  ctx.restore();
}

/** What they did to it: cracks up the wall and across the glass, and boards knocked down across the front. */
function drawWreck(ctx, room, x, y, w, h) {
  const seed = seedOf(room);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  for (let bay = 0; bay < room.width; bay++) {
    const s = seed + bay * 5.3, cx = x + (bay + 0.3 + 0.4 * roll(s)) * SLOT_W, cy = y + 8 + roll(s + 1) * 10;
    // a star of cracks
    for (let arm = 0; arm < 6; arm++) {
      let a = (arm / 6) * Math.PI * 2 + roll(s + arm) * 0.8, px = cx, py = cy; const path = [[px, py]];
      for (let k = 0; k < 3; k++) { a += (roll(s + arm * 3 + k) - 0.5) * 1.1; px += Math.cos(a) * (4 + 3 * roll(s + arm + k)); py += Math.sin(a) * (4 + 3 * roll(s + arm + k)); path.push([px, py]); }
      for (const [col, wide, off] of [['rgba(214,196,184,.34)', 0.7, 0.55], ['#120a10', 1.05, 0]]) { ctx.strokeStyle = col; ctx.lineWidth = wide; ctx.lineJoin = 'round'; ctx.beginPath(); path.forEach(([qx, qy], i) => (i ? ctx.lineTo(qx + off, qy + off) : ctx.moveTo(qx + off, qy + off))); ctx.stroke(); }
    }
    // two boards, each fallen its own way
    for (const [at, turn, long] of [[0.3 + 0.12 * roll(s + 7), 0.42 + 0.2 * roll(s + 8), 46], [0.68 + 0.1 * roll(s + 9), -0.3 - 0.22 * roll(s + 10), 40]]) {
      ctx.save(); ctx.translate(x + (bay + at) * SLOT_W, y + h - 11); ctx.rotate(bay % 2 ? -turn : turn);
      box(ctx, INK, -long / 2 - 0.9, -3.4, long + 1.8, 6.8, 1.4); box(ctx, '#6f4c33', -long / 2, -2.5, long, 5, 0.9); box(ctx, '#8d6546', -long / 2, -2.5, long, 1.3, 0.8);
      ctx.fillStyle = '#241519'; dot(ctx, -long / 2 + 3, 0.2, 0.7); dot(ctx, long / 2 - 3, 0.2, 0.7);
      ctx.restore();
    }
  }
  for (let i = 0; i < room.width * 7; i++) { // and bits of it all over the floor
    const s = seed + i * 2.7, r = 1 + roll(s) * 2.2, rx = x + roll(s + 1) * w, ry = y + h - 0.6;
    ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(rx, ry, r + 0.6, r * 0.8 + 0.6, 0, 0, 7); ctx.fill(); ctx.fillStyle = i % 3 ? '#57484a' : '#74513a'; ctx.beginPath(); ctx.ellipse(rx, ry, r, r * 0.8, 0, 0, 7); ctx.fill();
  }
  ctx.restore();
}

const POD = 13; // world units from one berth to the next
/** Where the berths on a level are, as the left and right of them. */
export const berths = (floor) => ({ x0: WORLD_W - POD * floor.asleep - POD / 2, x1: WORLD_W - POD / 2 });
/** Whoever is still asleep on a level, in berths along its right-hand wall. */
export function drawBerths(ctx, state, range, cam) {
  const t = state.settings.reducedMotion ? 0 : cam.time * 0.001;
  for (let n = range.from; n <= range.to; n++) {
    const floor = state.silo.floors[n - 1], count = floor?.open ? floor.asleep || 0 : 0;
    for (let i = 0; i < count; i++) scene.drawSleeperPod?.(ctx, { x: WORLD_W - POD * (count - i), foot: n * FLOOR_H - TOP, t, i });
  }
}

/** The opening, before the breaker: every floor that has no light yet. */
export function drawBlackout(ctx, state, range, cam) {
  const beat = state.settings.reducedMotion ? 0.6 : 0.5 + 0.5 * Math.sin(cam.time / 700);
  for (let n = range.from; n <= range.to; n++) {
    if (cam.blackout.has(n)) continue;
    const y = (n - 1) * FLOOR_H;
    box(ctx, 'rgba(12,7,16,.88)', -WORLD_W, y, WORLD_W * 3, FLOOR_H + 0.3);
    if (state.silo.floors[n - 1]?.open) for (const x of [40, 150, 234, 344]) shine(ctx, x, y + 6, 32, '#e0402a', 0.12 + 0.34 * beat);
  }
}

/** How a lamp catches: off, on, off, on, steady. */
const LAMP_ON = [0, 1.3, 0.1, 0.4, 0.1, 1.35, 0.3, 1.2, 1.1, 1];

function selection(ctx, x, y, w, h) {
  ctx.strokeStyle = 'rgba(255,190,84,.35)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 3); ctx.stroke();
  ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1.6; ctx.stroke();
}

/** Work under way: how far along, as a bar. */
export function drawProgress(ctx, x, y, w, k, down = BAL.render.fx.barTop) {
  // The stair stands in front of the middle of the floor: keep out from behind it.
  const mid = WORLD_W / 2;
  if (x >= mid - HALF_STAIR && x < mid + HALF_STAIR) { w -= mid + HALF_STAIR - x; x = mid + HALF_STAIR; } else if (x < mid && x + w > mid - HALF_STAIR) w = mid - HALF_STAIR - x;
  const bw = Math.min(BAL.render.fx.barWidth, w - 12), left = x + (w - bw) / 2, top = y + down;
  box(ctx, INK, left - 3, top - 2, bw + 6, 9, 4.5); box(ctx, '#3a2c33', left - 2.2, top - 1.2, bw + 4.4, 7.4, 3.7);
  box(ctx, INK, left, top, bw, 5, 2.5);
  const g = ctx.createLinearGradient(0, top, 0, top + 5); g.addColorStop(0, '#ffd27a'); g.addColorStop(1, '#e58a2a');
  box(ctx, g, left + 0.6, top + 0.6, Math.max(3.8, (bw - 1.2) * k), 3.8, 1.9);
}

/** The lamps the crew brought with them while a room is being changed. */
function workLamps(ctx, room, x, y, time) {
  const pulse = time ? 0.5 + 0.3 * Math.sin(time * 0.005) : 0.6;
  for (let i = 0; i < room.width; i++) shine(ctx, x + (i + 0.5) * SLOT_W, y + 10, 34, '#ffb455', pulse * 0.5);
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
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha = floor.open ? 1 : 0.5;
  box(ctx, 'rgba(29,18,24,.85)', 0, 0, w / s, h / s, 6); box(ctx, '#f3e4c2', 1.5, 1.5, w / s - 3, h / s - 3, 4.5);
  ctx.fillStyle = '#4a2f2a'; ctx.font = `700 ${px}px ${FONTS.num}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(n), w / s / 2, h / s / 2 + 0.8);
  ctx.restore(); ctx.textAlign = 'left';
}

export function lastOpenFloor(state) {
  for (let i = state.silo.floors.length - 1; i >= 0; i--) if (state.silo.floors[i].open) return i + 1;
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
