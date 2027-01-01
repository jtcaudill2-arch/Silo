/**
 * floors.js: the cutaway: slabs, places and the stair.
 *
 * A place is a picture (tools/art3d) with a front layer for people to stand
 * behind. This lays it down lit or dark, on both storeys of its floor or only on
 * the lower one (decks.js), adds the light and the moving parts, and draws a
 * plain painted wall if the picture has not arrived. Nothing here is ever a
 * reason for a place not to be there. What holds a floor together is in
 * frames.js, a storey that is not finished in halls.js, what the crew is working
 * on in works.js, and what is broken in wrecks.js.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { reckon, roomOn, isBusy } from '../sim/reckon.js';
import { FLOOR_H, WORLD_W } from './canvas.js';
import { storeysOf, mainOf, floorOf, storeyAt, isUp, isReady, topOf, turnOf, yOf, endOf, upstairs } from './decks.js';
import { isLit, lampsOn, isWrecked } from './lit.js';
import { withAlpha, mix } from './colour.js';
import { drawLife, shine } from './life.js';
import * as pets from './pets.js';
import { drawSite, drawDig, rising, isGrowing, drawScaffolds } from './works.js';
import { within, dipAt, drawCatching, frontUp } from './moment.js';
import { wreckLamp, drawWreck } from './wrecks.js';
import { drawHall } from './halls.js';
import { drawSlab, drawDeck, drawBeams, drawFrame, drawBrass, drawHoney } from './frames.js';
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

/** Whole floors on the glass, or not much nearer: the small pictures will do. */
export const isFar = (cam) => !!cam.grid?.whole || cam.scale * (cam.dpr || 1) < 3.1;
const box = (ctx, fill, x, y, w, h, r = 0) => { ctx.fillStyle = fill; if (r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); } else ctx.fillRect(x, y, w, h); };

/**
 * Lay a picture on the storey whose ceiling is at y. `at` is the part of the
 * storey it covers, and `over`: with its two halves changed over, as upstairs. A
 * small picture is made to fit the glass, so with whole floors on it every dot
 * goes where a dot is, and nothing has to be worked out.
 */
export function lay(ctx, cam, img, y, at = WHOLE, over = false) {
  const g = cam.grid, [dx, dy, w, h] = at, sharp = !!g?.whole && Math.abs(img.width - w * g.k) <= 1.5, k = sharp ? g.k : 1;
  const left = sharp ? Math.round(dx * k) : dx, top = sharp ? g.y + Math.round(y * k) + Math.round(dy * k) : y + dy, wide = sharp ? img.width : w, high = sharp ? img.height : h;
  if (sharp) ctx.setTransform(1, 0, 0, 1, 0, 0);
  const x0 = sharp ? g.x : 0;
  if (!over) ctx.drawImage(img, x0 + left, top, wide, high);
  else {
    const all = sharp ? Math.round(WHOLE[2] * k) : WHOLE[2], half = sharp ? Math.round(all / 2) : all / 2, q = img.width / wide, cut = Math.max(0, Math.min(wide, half - left));
    if (cut > 0) ctx.drawImage(img, 0, 0, cut * q, img.height, x0 + left + all - half, top, cut, high);
    if (cut < wide) ctx.drawImage(img, cut * q, 0, (wide - cut) * q, img.height, x0 + left + cut - half, top, wide - cut, high);
  }
  if (sharp) ctx.setTransform(k, 0, 0, k, g.x, g.y);
}

// ------------------------------------------------------------- the shaft ---

/** The dug column: its ring wall either side, and the dark behind everything. */
function drawShaft(ctx, state, range) {
  const top = turnOf(range.first), bottom = Math.min(endOf(lastOpenFloor(state)), turnOf(range.last + 1));
  if (bottom <= top) return;
  box(ctx, '#1a1218', -1, top, WORLD_W + 2, bottom - top);
  // Concrete lining, lit from the left, with a joint at every floor.
  for (const [x, a, b] of [[-9, '#8a7a6c', '#4d413d'], [WORLD_W, '#6d5f56', '#372d2e']]) {
    const g = ctx.createLinearGradient(x, 0, x + 9, 0);
    g.addColorStop(0, a); g.addColorStop(0.35, mix(a, b, 0.35)); g.addColorStop(1, b);
    box(ctx, g, x, top, 9, bottom - top);
    for (let n = range.from; n <= Math.min(lastOpenFloor(state), range.to); n++) {
      const y = yOf(n);
      box(ctx, 'rgba(23,15,28,.45)', x, y - 0.5, 9, 1);
      box(ctx, 'rgba(255,232,196,.16)', x, y + 0.5, 9, 0.7);
    }
  }
}

/** Where the stair starts, in world units: over the wall between bays 3 and 4. */
export function stairLeft() {
  return Math.round(WORLD_W / 2 - BAL.render.stairWidth / 2);
}
/** The pole people walk round. */
export const stairX = () => stairLeft() + BAL.render.stairWidth / 2;

/** Are any lamps on along this floor? The stair is lit where the floor is, and the crew brings its own. */
function floorLit(state, storey, cam) {
  const n = floorOf(storey);
  if (cam?.blackout && !cam.blackout.has(n)) return false;
  const room = roomOn(state, n);
  return room ? lampsOn(state, room) || isBusy(state, room) : !!state.silo.floors[n - 1]?.open;
}

/**
 * The spiral stair, over the rooms: a stairwell in a cutaway is a shaft the
 * floors open onto. One turn to a storey, so one picture repeats all the way
 * down. Only as far as the silo has been dug.
 */
function drawStair(ctx, state, range, cam) {
  const left = stairLeft(), w = BAL.render.stairWidth, to = Math.min(mainOf(lastOpenFloor(state)), range.last);
  for (let q = range.first; q <= to; q++) {
    const y = turnOf(q), lit = floorLit(state, q, cam), p = art.pic(lit ? 'stair' : 'stair_dark');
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
    const n = storeyAt(y), end = Math.min(feetY, turnOf(n + 1)), at = y - turnOf(n);
    const q = floorLit(state, n) ? p : art.pic('stair_dark') || p;
    ctx.drawImage(q, (BAL.render.stairWidth / 2 - half) * kx, at * ky, half * 2 * kx, (end - y) * ky, stairX() - half, y, half * 2, end - y);
    y = end;
  }
}

// ---------------------------------------------------------------- places ---

/** Its picture, or the nearest thing to it that has arrived. */
const pictureOf = (type, rank, dark, small) => (dark && type === 'airlock' && darkHall(rank, small)) || art.roomPic(type, rank, dark, small) || art.standIn(type, rank, dark, small);

/** A lit place at `night` of the way from day to night: one picture, or two while the one turns into the other. `part`: 'bg' or 'fg'. */
function layPlace(ctx, cam, type, rank, y, night, part, over) {
  const small = isFar(cam), day = pictureOf(type, rank, false, small), late = night > 0 ? art.nightPic(type, rank, small) : null;
  if (day?.[part] && !(late && night >= 1)) lay(ctx, cam, day[part], y, part === 'fg' ? day.at : WHOLE, over);
  if (!late?.[part]) return day;
  ctx.globalAlpha = night; lay(ctx, cam, late[part], y, part === 'fg' ? late.at : WHOLE, over); ctx.globalAlpha = 1;
  return day;
}
/** Only a Park and an Orchard have a sky. */
const SKIES = new Set(['park', 'orchard']);
const nightIn = (state, cam, room) => (SKIES.has(room.type) && !cam.blackout ? Math.round(scene.skyNight(state) * 50) / 50 : 0);

/** How bright the lamps of a lit place are on a storey: full, low with nobody in, low upstairs while it works like a lower level, lower in Homes at night, or just catching. */
function lampOf(state, cam, room, storey) {
  const F = BAL.render.fx, on = cam.litAt?.get(room.id), less = isUp(storey) && reckon(state).as.get(room.id) < room.rank, lamp = (isLit(state, room) && !less ? 1 : F.standbyLamp) * (room.type === 'residences' ? 1 - F.homesAtNight * scene.nightNow(state) : 1);
  if (on == null) return lamp;
  if (cam.time - on.at >= (on.big ? F.restoredMs : F.lightUpMs)) { cam.litAt.delete(room.id); return lamp; }
  return state.settings.reducedMotion ? lamp : lamp * LAMP_ON[Math.min(LAMP_ON.length - 1, Math.floor((cam.time - on.at) / F.lampStepMs))];
}
/** What a storey looks like with its lamps down to `lamp`. Returns how dim that is, 0 to 1. */
function shade(ctx, y, lamp) {
  const dim = Math.max(0, 1 - lamp);
  if (dim > 0) box(ctx, withAlpha(SHADE, dim * WASH), 0, y, WORLD_W, ROOM_H);
  return dim;
}

/** One storey of a place, behind whoever is in it. drawRoomFront goes over them. Returns how dim it is, 0 to 1. */
function drawRoom(ctx, room, storey, state, cam, flicker) {
  const def = getRoom(room.type), y = topOf(storey) + TOP, over = isUp(storey);
  if (!def) return 0;
  if (isBusy(state, room) && !cam.blackout) { drawSite(ctx, room, storey, state, cam); return 0; }
  const still = !!state.settings.reducedMotion, dark = !lampsOn(state, room), lit = isLit(state, room), small = isFar(cam);
  const night = dark ? 0 : nightIn(state, cam, room), p = dark ? pictureOf(room.type, room.rank, true, small) : layPlace(ctx, cam, room.type, room.rank, y, night, 'bg', over);
  if (!p) plainRoom(ctx, def, y, dark);
  else if (dark) lay(ctx, cam, p.bg, y, WHOLE, over);

  if (dark) {
    if (room.type === 'airlock' && !cam.blackout) drawStands(ctx, state, cam, y, 'back', true);
    // The lit picture is sent for before the lamps are on, so they do not come on over the dark one.
    if (cam.due?.has(room.floor)) art.roomPic(room.type, room.rank, false, small);
    asItWas(ctx, room, storey, state, cam, (rank) => { const was = pictureOf(room.type, rank, true, small); if (was) lay(ctx, cam, was.bg, y, WHOLE, over); });
    return 0;
  }
  if (room.type === 'airlock' && !cam.blackout) drawStands(ctx, state, cam, y, 'back', false);
  if (lit) drawInUse(ctx, state, cam, room, storey, 'back', small ? cam.scale * (cam.dpr || 1) : 0);

  const lamp = lampOf(state, cam, room, storey), dim = shade(ctx, y, lamp);
  if (lit && lamp > 0) {
    const t = still ? 0 : cam.time * 0.001, baked = small && p?.wide > 0, marks = (pic) => (over ? upstairs(pic?.marks || []) : pic?.marks || []);
    drawLife(ctx, marks(p), 0, y, t, lamp * flicker * (1 - night), storey * 3, baked);
    if (night > 0) drawLife(ctx, marks(art.nightPic(room.type, room.rank, small)), 0, y, t, lamp * flicker * night, storey * 3, baked);
  }
  asItWas(ctx, room, storey, state, cam, (rank) => { layPlace(ctx, cam, room.type, rank, y, night, 'bg', over); shade(ctx, y, lamp); });
  return dim;
}

/** While a place is being made better it is as it was, with its lamps low, wherever the light has not got to. `draw` lays its picture at the level it had, if there was one on this storey. */
function asItWas(ctx, room, storey, state, cam, draw = null) {
  const up = rising(state, cam, room.floor), y = topOf(storey);
  if (!up) return;
  const was = isReady({ rank: up.from }, storey), dark = !lampsOn(state, room);
  if (!was && !dark && isReady(room, storey)) drawCatching(ctx, y + TOP, up.ms, SHADE);
  within(ctx, y, FLOOR_H, up.ms, false, () => {
    if (was) draw(up.from); else drawHall(ctx, state, cam, storey, { type: room.type, rank: up.from, dark });
    if (!dark) box(ctx, withAlpha(SHADE, dipAt(up.ms)), 0, y + TOP, WORLD_W, ROOM_H);
  });
}

/** The storeys somebody is on, or is passing on the stair. */
function peopled(cam) {
  const on = new Set();
  for (const p of cam.people || []) for (const y of [p.y, p.y - BAL.render.personHeight * p.s]) on.add(storeyAt(y));
  return on;
}
/**
 * Whoever is on a storey with its lamps out is in the dark too. Its picture goes
 * down once more, thinly, over them: on the room itself that changes nothing.
 * `part`: 'rooms', or 'stair' for the stair and the landing either side of it.
 */
function dimPeople(ctx, room, storey, cam, part) {
  const p = pictureOf(room.type, room.rank, true, isFar(cam)), y = topOf(storey) + TOP, over = isUp(storey), stair = art.pic('stair_dark');
  ctx.globalAlpha = BAL.render.fx.gloom;
  if (part === 'rooms') { if (p) lay(ctx, cam, p.bg, y, WHOLE, over); }
  else if (stair) {
    const left = stairLeft(), w = BAL.render.stairWidth, side = BAL.render.personHeight / 2;
    ctx.drawImage(stair, left, turnOf(storey), w, FLOOR_H + 0.25);
    if (p && !isWrecked(room)) { // that has more drawn over it than its picture
      ctx.save(); ctx.beginPath(); for (const x of [left - side, left + w]) ctx.rect(x, y + 3, side, ROOM_H - 6); ctx.clip(); // inside the frame
      lay(ctx, cam, p.bg, y, WHOLE, over); ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}

/** What stands between one storey of a place and the glass. */
function drawRoomFront(ctx, room, storey, state, cam, dim = 0) {
  if (!getRoom(room.type) || (isBusy(state, room) && !cam.blackout)) return;
  const y = topOf(storey) + TOP, over = isUp(storey), dark = !lampsOn(state, room), small = isFar(cam), up = rising(state, cam, room.floor);
  if (room.type === 'airlock' && !cam.blackout) drawStands(ctx, state, cam, y, 'front', dark);
  const front = (rank, dim) => {
    const p = pictureOf(room.type, rank, dark, small);
    if (!p?.fg) return;
    if (dark) lay(ctx, cam, p.fg, y, p.at, over); else layPlace(ctx, cam, room.type, rank, y, nightIn(state, cam, room), 'fg', over);
    if (dim > 0) { ctx.globalAlpha = dim * WASH; lay(ctx, cam, p.shade, y, p.at, over); ctx.globalAlpha = 1; }
  };
  if (!up) front(room.rank, dim);
  else {
    within(ctx, y - TOP, FLOOR_H, up.ms, true, () => front(room.rank, dim));
    if (isReady({ rank: up.from }, storey)) within(ctx, y - TOP, FLOOR_H, up.ms, false, () => { front(up.from, Math.min(1, dim + dipAt(up.ms))); if (up.grows) drawScaffolds(ctx, y, over); });
  }
  if (!dark && isLit(state, room)) drawInUse(ctx, state, cam, room, storey, 'front', small ? cam.scale * (cam.dpr || 1) : 0);
  if (isWrecked(room) && !cam.blackout) drawWreck(ctx, storey, y, small ? 3 : 5);
  else if (isGrowing(state, room)) drawScaffolds(ctx, y, over);

  const on = cam.litAt?.get(room.id), k = on?.big ? (cam.time - on.at) / BAL.render.fx.restoredMs : 1;
  if (k < 1) { // a place coming on is worth a moment
    ctx.strokeStyle = withAlpha('#ffd27a', 1 - k); ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.roundRect(1.2, y + 1, WORLD_W - 2.4, ROOM_H - 2, 4); ctx.stroke();
  }
}

/** What an open floor with nothing on it is framed in. */
const BARE = '#9a8b7c';
/** What holds the floor together, in front of whoever is on it. */
function drawHold(ctx, state, cam, n, room) {
  const tone = getRoom(room?.type)?.color || BARE, dark = room ? !lampsOn(state, room) && !isBusy(state, room) : !!cam.blackout && !cam.blackout.has(n);
  if (n > 1) { if (room) drawDeck(ctx, n, tone, dark); else drawBeams(ctx, n, dark); }
  const up = rising(state, cam, n), k = room?.rank < BAL.silo.ranks || !room || n === 1 ? 0 : up ? frontUp(up.ms) : 1; // how much of the brass is up
  if (k < 1) drawFrame(ctx, n, tone, dark);
  if (k > 0 && !drawBrass(ctx, cam, n, dark, k)) drawFrame(ctx, n, tone, dark);
}

/** The honey lamps: one for each different nice place that reaches a floor. Beside Homes always, and beside everything else while a floor is being chosen for something. */
export function drawHoneys(ctx, state, cam, range) {
  for (let n = Math.max(2, range.from); n <= Math.min(range.to, lastOpenFloor(state)); n++) {
    const room = roomOn(state, n), k = room?.type === 'residences' && lampsOn(state, room) ? 1 : cam.choosing ? 1 : cam._plan?.k || 0;
    if (k) drawHoney(ctx, n, Object.keys(reckon(state).reaching(n)).length, k, state.settings.reducedMotion ? 0 : cam.time * 0.001);
  }
}

/** A place with no picture yet: wall, floor, a pool of light. */
export function plainRoom(ctx, def, y, dark) {
  const wall = dark ? '#1b2029' : WALL[def.wall] || WALL.civic, g = ctx.createLinearGradient(0, y, 0, y + ROOM_H);
  g.addColorStop(0, mix(wall, SHADE, 0.45)); g.addColorStop(0.5, wall); g.addColorStop(0.78, mix(wall, SHADE, 0.2)); g.addColorStop(0.8, mix(wall, SHADE, 0.55)); g.addColorStop(1, mix(wall, SHADE, 0.35));
  box(ctx, g, 0, y, WORLD_W, ROOM_H);
}

/** The one small red lamp that still has something to run on when the power is out. */
function emergencyLamp(ctx, storey, y, time) {
  const seed = storey * 7, beat = time ? Math.max(0, Math.sin(time * 0.002 + (seed % 7))) : 0.6, x = seed % 2 ? 112 : WORLD_W - 112;
  shine(ctx, x, y + 5, 30, '#e0402a', 0.10 + 0.26 * beat);
  ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(x - 2.6, y + 1.2, 5.2, 3.6, 1.4); ctx.fill();
  ctx.fillStyle = beat > 0.3 ? '#ff6a48' : '#7a2c22'; ctx.beginPath(); ctx.roundRect(x - 1.8, y + 1.9, 3.6, 2.3, 1); ctx.fill();
}

/** The opening, before the breaker: every floor that has no light yet. */
export function drawBlackout(ctx, state, range, cam) {
  const beat = state.settings.reducedMotion ? 0.6 : 0.5 + 0.5 * Math.sin(cam.time / 700);
  for (let n = range.from; n <= range.to; n++) {
    if (cam.blackout.has(n)) continue;
    box(ctx, 'rgba(12,7,16,.88)', -WORLD_W, yOf(n), WORLD_W * 3, endOf(n) - yOf(n) + 0.3);
    if (state.silo.floors[n - 1]?.open) for (const q of storeysOf(n)) for (const x of [40, 150, 234, 344]) shine(ctx, x, topOf(q) + 6, 32, '#e0402a', 0.12 + 0.34 * beat);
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
  drawShaft(ctx, state, range);
  const rooms = [], open = [], decks = []; // the places on the glass; the floors; and each storey in use: {room, q, dim}
  const inView = (n) => storeysOf(n).filter((q) => q >= range.first && q <= range.last);
  for (let n = range.from; n <= range.to; n++) {
    const floor = state.silo.floors[n - 1], room = roomOn(state, n);
    if (!floor) continue;
    if (!floor.open) { if (state.silo.digging?.floor === n) drawDig(ctx, state, cam); else scene.drawSealed(ctx, state, n, cam); continue; }
    open.push(n); drawSlab(ctx, n);
    if (!room) { for (const q of inView(n)) drawHall(ctx, state, cam, q, { dark: !!cam.blackout && !cam.blackout.has(n), thief: isUp(q) && floor.thief }); continue; }
    rooms.push(room); onRoom?.(room);
    for (const q of inView(n)) {
      if (isReady(room, q)) decks.push({ room, q, dim: drawRoom(ctx, room, q, state, cam, flicker) });
      else {
        const works = isBusy(state, room), dark = (!lampsOn(state, room) && !works) || (cam.blackout && !cam.blackout.has(n));
        drawHall(ctx, state, cam, q, { type: room.type, rank: room.rank, dark, thief: floor.thief });
        if (!dark && !works) shade(ctx, topOf(q) + TOP, lampOf(state, cam, room, q)); // it is one place: they go down and up together
        asItWas(ctx, room, q, state, cam);
      }
    }
  }
  if (cam.scale * (cam.dpr || 1) > 1.8) for (const room of rooms) if (isLit(state, room) && !cam.blackout) pets.drawPets(ctx, room, state.settings.reducedMotion ? 0 : (cam.worldTime ?? cam.time) * 0.001);
  people?.(ctx, state, cam, 'rooms');
  if (!cam.blackout) pets.drawDogs(ctx, state, cam, 'rooms');
  const dark = cam.blackout ? [] : decks.filter(({ room }) => !lampsOn(state, room) && !isBusy(state, room)), on = dark.length ? peopled(cam) : null;
  for (const { room, q } of dark) {
    if (on.has(q)) dimPeople(ctx, room, q, cam, 'rooms');
    (isWrecked(room) ? wreckLamp : emergencyLamp)(ctx, q, topOf(q) + TOP, state.settings.reducedMotion ? 0 : cam.time);
  }
  for (const { room, q, dim } of decks) drawRoomFront(ctx, room, q, state, cam, dim);
  for (const n of open) drawHold(ctx, state, cam, n, roomOn(state, n));
  drawStair(ctx, state, range, cam);
  people?.(ctx, state, cam, 'stair');
  if (!cam.blackout) pets.drawDogs(ctx, state, cam, 'stair');
  for (const { room, q } of dark) if (on.has(q)) dimPeople(ctx, room, q, cam, 'stair');
  return rooms;
}
