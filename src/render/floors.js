/**
 * floors.js: the cutaway: slabs, places and the stair.
 *
 * A place is a picture (tools/art3d) with a front layer for people to stand
 * behind. This lays it down lit or dark, adds the light and the moving parts,
 * and draws a plain painted wall if the picture has not arrived. Nothing here
 * is ever a reason for a place not to be there. What the crew is working on is
 * in works.js, and what is broken in wrecks.js.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { roomOn, isBusy } from '../sim/reckon.js';
import { FLOOR_H, WORLD_W } from './canvas.js';
import { isLit, lampsOn, isWrecked } from './lit.js';
import { withAlpha, mix } from './colour.js';
import { drawLife, shine } from './life.js';
import * as pets from './pets.js';
import { drawSite, drawDig, showing, sweptTo } from './works.js';
import { drawEyes, wreckLamp, drawWreck } from './wrecks.js';
import { drawStands, darkHall } from './gateHall.js';
import { drawInUse } from './places.js';
import * as art from './art.js';
import * as scene from './scene.js';

const TOP = BAL.render.roomTop, ROOM_H = BAL.render.roomHeight;
const WHOLE = [0, 0, BAL.render.floorWidth, ROOM_H]; // not from canvas.js, which is still loading when this is read
const INK = '#1d1218', SHADE = art.SHADE;
const WASH = 0.78; // how much of SHADE goes over a room with its lamps right down
/** What colour a room is painted while its picture loads. */
const WALL = { life: '#7fa394', production: '#a4825f', civic: '#c79c6c', security: '#76839a', science: '#b9cbc9', surface: '#8f9184', storage: '#a08a6a' };

/** Whole levels on the glass, or not much nearer: the small pictures will do. */
export const isFar = (cam) => !!cam.grid?.whole || cam.scale * (cam.dpr || 1) < 3.1;
const box = (ctx, fill, x, y, w, h, r = 0) => { ctx.fillStyle = fill; if (r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); } else ctx.fillRect(x, y, w, h); };

/**
 * Lay a picture on the level whose ceiling is at y. `at` is the part of the
 * level it covers. A small picture is made to fit the glass, so with whole
 * levels on it every dot goes where a dot is, and nothing has to be worked out.
 */
export function lay(ctx, cam, img, y, at = WHOLE) {
  const g = cam.grid, [dx, dy, w, h] = at;
  if (!g?.whole || Math.abs(img.width - w * g.k) > 1.5) { ctx.drawImage(img, dx, y + dy, w, h); return; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(img, g.x + Math.round(dx * g.k), g.y + Math.round(y * g.k) + Math.round(dy * g.k));
  ctx.setTransform(g.k, 0, 0, g.k, g.x, g.y);
}

// ------------------------------------------------------------- the shaft ---

/** The dug column: its ring wall either side, and the dark behind everything. */
function drawShaft(ctx, state, range, cam) {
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

/** Are any lamps on along this floor? The stair is lit where the floor is, and the crew brings its own. */
function floorLit(state, n, cam) {
  if (cam?.blackout && !cam.blackout.has(n)) return false;
  const room = roomOn(state, n);
  return room ? lampsOn(state, room) || isBusy(state, room) : !!state.silo.floors[n - 1]?.open;
}

/**
 * The spiral stair, over the rooms: a stairwell in a cutaway is a shaft the
 * floors open onto. One turn to a floor, so one picture repeats all the way
 * down. Only as far as the silo has been dug.
 */
function drawStair(ctx, state, range, cam) {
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

function drawFloor(ctx, floor, n, cam) {
  if (!floor.open) {
    const dig = cam.state.silo.digging;
    scene.drawSealed(ctx, cam.state, n, cam);
    if (dig && n >= dig.floor && n <= dig.to) drawDig(ctx, n, cam.state, cam);
    return;
  }
  // The concrete between this floor and the one above.
  const y = (n - 1) * FLOOR_H;
  box(ctx, '#6a5a4f', 0, y - TOP, WORLD_W, TOP * 2);
  box(ctx, '#92806d', 0, y - TOP, WORLD_W, 0.9);
  box(ctx, '#3b2f30', 0, y + TOP - 1, WORLD_W, 1);
}

// ---------------------------------------------------------------- places ---

/** Its picture, or the nearest thing to it that has arrived. */
const pictureOf = (type, rank, dark, small) => (dark && type === 'airlock' && darkHall(rank, small)) || art.roomPic(type, rank, dark, small) || art.standIn(type, rank, dark, small);

/** A lit place at `night` of the way from day to night: one picture, or two while the one turns into the other. `part`: 'bg' or 'fg'. */
function layPlace(ctx, cam, type, rank, y, night, part) {
  const small = isFar(cam), day = pictureOf(type, rank, false, small), late = night > 0 ? art.nightPic(type, rank, small) : null;
  if (day?.[part] && !(late && night >= 1)) lay(ctx, cam, day[part], y, part === 'fg' ? day.at : WHOLE);
  if (!late?.[part]) return day;
  ctx.globalAlpha = night; lay(ctx, cam, late[part], y, part === 'fg' ? late.at : WHOLE); ctx.globalAlpha = 1;
  return day;
}
/** Only a Park and an Orchard have a sky. */
const SKIES = new Set(['park', 'orchard']);
const nightIn = (state, cam, room) => (SKIES.has(room.type) && !cam.blackout ? Math.round(scene.skyNight(state) * 50) / 50 : 0);

/** The place itself, behind whoever is in it. drawRoomFront goes over them. Returns how dim it is, 0 to 1. */
function drawRoom(ctx, room, state, cam, flicker) {
  const def = getRoom(room.type);
  if (!def) return 0;
  if (isBusy(state, room) && !cam.blackout) { drawSite(ctx, room, state, cam); return 0; }
  const y = (room.floor - 1) * FLOOR_H + TOP, F = BAL.render.fx, still = !!state.settings.reducedMotion;
  const dark = !lampsOn(state, room), lit = isLit(state, room), small = isFar(cam);
  const night = dark ? 0 : nightIn(state, cam, room), p = dark ? pictureOf(room.type, room.rank, true, small) : layPlace(ctx, cam, room.type, room.rank, y, night, 'bg');
  if (!p) plainRoom(ctx, def, y, dark);
  else if (dark) lay(ctx, cam, p.bg, y);

  if (dark) {
    if (room.type === 'airlock' && !cam.blackout) drawStands(ctx, state, cam, y, 'back', true);
    // The lit picture is sent for before the lamps are on, so they do not come on over the dark one.
    if (cam.due?.has(room.floor)) art.roomPic(room.type, room.rank, false, small);
    return 0;
  }
  // Just made better: as it was, until the light has passed over it.
  behindSweep(ctx, room, state, cam, (rank) => layPlace(ctx, cam, room.type, rank, y, night, 'bg'));
  if (room.type === 'airlock' && !cam.blackout) drawStands(ctx, state, cam, y, 'back', false);
  if (lit) drawInUse(ctx, state, cam, room, y, 'back', small ? cam.scale * (cam.dpr || 1) : 0);

  // How bright the lamps are: full, low with nobody in, lower in Homes at night, or just catching.
  let lamp = lit ? 1 : F.standbyLamp;
  if (room.type === 'residences') lamp *= 1 - F.homesAtNight * scene.nightNow(state);
  const on = cam.litAt?.get(room.id);
  if (on != null) {
    if (cam.time - on.at >= (on.big ? F.restoredMs : F.lightUpMs)) cam.litAt.delete(room.id);
    else if (!still) lamp *= LAMP_ON[Math.min(LAMP_ON.length - 1, Math.floor((cam.time - on.at) / F.lampStepMs))];
  }
  const dim = Math.max(0, 1 - lamp);
  if (dim > 0) box(ctx, withAlpha(SHADE, dim * WASH), 0, y, WORLD_W, ROOM_H);
  if (lit && lamp > 0) {
    const t = still ? 0 : cam.time * 0.001, baked = small && p?.wide > 0;
    drawLife(ctx, p?.marks || [], 0, y, t, lamp * flicker * (1 - night), room.floor * 3, baked);
    if (night > 0) drawLife(ctx, art.nightPic(room.type, room.rank, small)?.marks || [], 0, y, t, lamp * flicker * night, room.floor * 3, baked);
  }
  return dim;
}

/** While a place is being made better, draw the old rank of it wherever the light has not got to. */
function behindSweep(ctx, room, state, cam, draw) {
  const done = state.settings.reducedMotion ? null : showing(cam, room.floor);
  if (done?.kind !== 'raised') return;
  const x = sweptTo(done.k);
  ctx.save(); ctx.beginPath(); ctx.rect(x, (room.floor - 1) * FLOOR_H, WORLD_W - x, FLOOR_H); ctx.clip();
  draw(done.from);
  ctx.restore();
}

/** A level with nothing on it yet: bare concrete and work lamps. Or strangers have made a home of it, or somebody hides there. */
function drawEmpty(ctx, state, floor, cam) {
  const y = (floor.n - 1) * FLOOR_H + TOP, still = !!state.settings.reducedMotion, small = isFar(cam);
  const camp = floor.lodgers && scene.isCamp(floor.lodgers), dark = (floor.lodgers && !camp) || (cam.blackout && !cam.blackout.has(floor.n));
  const p = pictureOf('empty', camp ? 3 : 1, dark, small);
  if (p) lay(ctx, cam, p.bg, y); else plainRoom(ctx, { wall: 'storage' }, y, true);
  if (p?.fg) lay(ctx, cam, p.fg, y, p.at);
  if (floor.thief) { box(ctx, withAlpha(SHADE, 0.5), 0, y, WORLD_W, ROOM_H); drawEyes(ctx, floor.thief, y, cam, still); } // they have taken out most of the lamps
  else if (!dark && p) drawLife(ctx, p.marks, 0, y, still ? 0 : cam.time * 0.001, 1, floor.n * 3, small && p.wide > 0);
  drawFrame(ctx, y);
}

/** The levels somebody is on, or is passing on the stair. */
function peopled(cam) {
  const on = new Set();
  for (const p of cam.people || []) for (const y of [p.y, p.y - BAL.render.personHeight * p.s]) on.add(Math.floor(y / FLOOR_H) + 1);
  return on;
}
/**
 * Whoever is on a level with its lamps out is in the dark too. Its picture goes
 * down once more, thinly, over them: on the room itself that changes nothing.
 * `part`: 'rooms', or 'stair' for the stair and the landing either side of it.
 */
function dimPeople(ctx, room, cam, part) {
  const p = pictureOf(room.type, room.rank, true, isFar(cam)), y = (room.floor - 1) * FLOOR_H + TOP, stair = art.pic('stair_dark');
  ctx.globalAlpha = BAL.render.fx.gloom;
  if (part === 'rooms') { if (p) lay(ctx, cam, p.bg, y); }
  else if (stair) {
    const left = stairLeft(), w = BAL.render.stairWidth, side = BAL.render.personHeight / 2;
    ctx.drawImage(stair, left, y - TOP, w, FLOOR_H + 0.25);
    if (p && !isWrecked(room)) { // that has more drawn over it than its picture
      ctx.save(); ctx.beginPath(); for (const x of [left - side, left + w]) ctx.rect(x, y + 3, side, ROOM_H - 6); ctx.clip(); // inside a golden frame
      lay(ctx, cam, p.bg, y); ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}

/** What stands between the place and the glass. */
function drawRoomFront(ctx, room, state, cam, dim = 0) {
  if (!getRoom(room.type)) return;
  const y = (room.floor - 1) * FLOOR_H + TOP;
  if (isBusy(state, room) && !cam.blackout) { drawFrame(ctx, y); return; }
  const dark = !lampsOn(state, room), small = isFar(cam), p = pictureOf(room.type, room.rank, dark, small);
  if (room.type === 'airlock' && !cam.blackout) drawStands(ctx, state, cam, y, 'front', dark);
  if (p?.fg) {
    if (dark) lay(ctx, cam, p.fg, y, p.at); else layPlace(ctx, cam, room.type, room.rank, y, nightIn(state, cam, room), 'fg');
    if (dim > 0) { ctx.globalAlpha = dim * WASH; lay(ctx, cam, p.shade, y, p.at); ctx.globalAlpha = 1; }
  }
  if (!dark && isLit(state, room)) drawInUse(ctx, state, cam, room, y, 'front', small ? cam.scale * (cam.dpr || 1) : 0);
  if (isWrecked(room) && !cam.blackout) drawWreck(ctx, room, y, small ? 3 : 5);
  drawFrame(ctx, y);
  if (room.grand) goldFrame(ctx, y, state.settings.reducedMotion ? null : showing(cam, room.floor), dark);

  const on = cam.litAt?.get(room.id), k = on?.big ? (cam.time - on.at) / BAL.render.fx.restoredMs : 1;
  if (k < 1) { // a place coming on is worth a moment
    ctx.strokeStyle = withAlpha('#ffd27a', 1 - k); ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.roundRect(1.2, y + 1, WORLD_W - 2.4, ROOM_H - 2, 4); ctx.stroke();
  }
}

/** The cut edge of the walls. */
export function drawFrame(ctx, y) {
  for (const x of [-1, WORLD_W - 1]) { box(ctx, '#4a3b38', x, y, 2, ROOM_H); box(ctx, '#7d6a5b', x, y, 0.7, ROOM_H); }
}

/** Round a Grand place. It draws itself, from the middle of the ceiling both ways, the first time. */
function goldFrame(ctx, y, done, dark) {
  const k = done?.kind === 'grand' ? Math.min(1, done.k * 2.4) : 1, all = WORLD_W + ROOM_H, half = WORLD_W / 2;
  const path = () => {
    let left = k * all;
    const run = Math.min(half - 2, left); left -= run;
    const down = Math.min(ROOM_H - 2.6, left); left -= down;
    const back = Math.min(half - 2, Math.max(0, left));
    ctx.beginPath();
    for (const s of [-1, 1]) { ctx.moveTo(half, y + 1.3); ctx.lineTo(half + s * run, y + 1.3); if (down > 0) ctx.lineTo(half + s * run, y + 1.3 + down); if (back > 0) ctx.lineTo(half + s * (run - back), y + 1.3 + down); }
    ctx.stroke();
  };
  ctx.lineJoin = 'round'; ctx.globalAlpha = dark ? 0.5 : 1;
  ctx.strokeStyle = '#6b3f14'; ctx.lineWidth = 3.2; path();
  ctx.strokeStyle = '#e8b43c'; ctx.lineWidth = 2.1; path();
  ctx.strokeStyle = '#fff0b8'; ctx.lineWidth = 0.7; path();
  if (k === 1) for (const x of [3.4, WORLD_W - 3.4]) for (const dy of [3.2, ROOM_H - 3.2]) { ctx.fillStyle = '#6b3f14'; rhomb(ctx, x, y + dy, 5); ctx.fillStyle = '#ffd76a'; rhomb(ctx, x, y + dy, 3.7); ctx.fillStyle = '#fff6d0'; rhomb(ctx, x - 0.5, y + dy - 0.6, 1.5); }
  ctx.globalAlpha = 1;
}
const rhomb = (ctx, x, y, r) => { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill(); };

/** A place with no picture yet: wall, floor, a pool of light. */
function plainRoom(ctx, def, y, dark) {
  const wall = dark ? '#1b2029' : WALL[def.wall] || WALL.civic, g = ctx.createLinearGradient(0, y, 0, y + ROOM_H);
  g.addColorStop(0, mix(wall, SHADE, 0.45)); g.addColorStop(0.5, wall); g.addColorStop(0.78, mix(wall, SHADE, 0.2)); g.addColorStop(0.8, mix(wall, SHADE, 0.55)); g.addColorStop(1, mix(wall, SHADE, 0.35));
  box(ctx, g, 0, y, WORLD_W, ROOM_H);
}

/** The one small red lamp that still has something to run on when the power is out. */
function emergencyLamp(ctx, room, y, time) {
  const seed = room.floor * 7, beat = time ? Math.max(0, Math.sin(time * 0.002 + (seed % 7))) : 0.6, x = seed % 2 ? 112 : WORLD_W - 112;
  shine(ctx, x, y + 5, 30, '#e0402a', 0.10 + 0.26 * beat);
  ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(x - 2.6, y + 1.2, 5.2, 3.6, 1.4); ctx.fill();
  ctx.fillStyle = beat > 0.3 ? '#ff6a48' : '#7a2c22'; ctx.beginPath(); ctx.roundRect(x - 1.8, y + 1.9, 3.6, 2.3, 1); ctx.fill();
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
  for (let n = range.from; n <= range.to; n++) { const floor = state.silo.floors[n - 1]; if (floor) drawFloor(ctx, floor, n, cam); }
  const rooms = [], dims = [];
  for (let n = range.from; n <= range.to; n++) {
    const room = roomOn(state, n), floor = state.silo.floors[n - 1];
    if (!room) { if (floor?.open) drawEmpty(ctx, state, floor, cam); continue; }
    rooms.push(room); onRoom?.(room);
    dims.push(drawRoom(ctx, room, state, cam, flicker));
  }
  if (cam.scale * (cam.dpr || 1) > 1.8) for (const room of rooms) if (isLit(state, room) && !cam.blackout) pets.drawPets(ctx, room, state.settings.reducedMotion ? 0 : (cam.worldTime ?? cam.time) * 0.001);
  people?.(ctx, state, cam, 'rooms');
  if (!cam.blackout) pets.drawDogs(ctx, state, cam, 'rooms');
  const dark = cam.blackout ? [] : rooms.filter((r) => !lampsOn(state, r) && !isBusy(state, r)), on = dark.length ? peopled(cam) : null;
  for (const room of dark) {
    if (on.has(room.floor)) dimPeople(ctx, room, cam, 'rooms');
    (isWrecked(room) ? wreckLamp : emergencyLamp)(ctx, room, (room.floor - 1) * FLOOR_H + TOP, state.settings.reducedMotion ? 0 : cam.time);
  }
  rooms.forEach((room, i) => drawRoomFront(ctx, room, state, cam, dims[i]));
  drawStair(ctx, state, range, cam);
  people?.(ctx, state, cam, 'stair');
  if (!cam.blackout) pets.drawDogs(ctx, state, cam, 'stair');
  for (const room of dark) if (on.has(room.floor)) dimPeople(ctx, room, cam, 'stair');
  return rooms;
}
