/**
 * signs.js: the few things written over the cross-section.
 *
 * Drawn after the world, in screen pixels: a price has to be the same size
 * whether the player is standing close or looking at forty levels. The list is
 * also the hit test. Every sign that can be tapped is returned with the box it
 * takes, and the pointer asks that list first, so what looks tappable and what
 * is tappable cannot come apart.
 *
 *   door    the next sealed level      open it, or how far along the crew is
 *   clear   a level with lodgers       who and how many
 *   wake    people asleep on a level   how many
 *   light   a dark room                its name and a lamp, dim if there is no power for it or nobody to go in
 *   mend    a wrecked room             the price of mending it
 *
 * Names, badges and empty places are only there to be read: a tap on one is a
 * tap on the room. No room ever has more than one thing said about it.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { getEnemy } from '../data/enemies.js';
import { light, mend, mendCost, open, nextLevel, levelCost } from '../sim/build.js';
import { shareOf, placesIn, inUse, isBusy } from '../sim/reckon.js';
import { canWork, freePeople, nameOf } from '../sim/people.js';
import { FONTS, SLOT_W, FLOOR_H, WORLD_W } from './canvas.js';
import { stairLeft, labelEnd, berths } from './floors.js';
import { withAlpha } from './colour.js';
import { drawIcon } from '../ui/icons.js';
import { does } from '../ui/words.js';
import { drawFigure } from './person.js';
import { lookOf } from './look.js';
import { citizenRole, condition } from './roles.js';
import { placesIn as spotsIn } from './spots.js';
import { lampsOn, isLit, digProgress, kept } from './lit.js';
import { campOf } from './scene.js';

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

/** What can be done, asked once for each change to the silo and not once a frame. */
const asked = kept((state) => ({ door: open(state), next: nextLevel(state), free: freePeople(state).length, rooms: new Map() }));
function canDo(state, room, ask) {
  const { rooms } = asked(state);
  if (!rooms.has(room.id)) rooms.set(room.id, ask(state, room.id).ok);
  return rooms.get(room.id);
}

/** Every sign on the glass. State and a camera in, a list out. */
export function signsInView(state, cam) {
  const out = [];
  if (cam.blackout) return out;
  const { from, to } = cam.visibleFloorRange(), { next, door } = asked(state);
  for (let n = from; n <= to; n++) {
    const floor = state.silo.floors[n - 1];
    if (!floor) continue;
    const top = (n - 1) * FLOOR_H, middle = cam.screenY(top + FLOOR_H / 2 - 1);
    if (!floor.open) {
      const digging = digProgress(state);
      if (n !== next || (digging == null && !state.lessons.done.spots)) continue; // not before the lesson about it
      out.push({ kind: 'door', floor: n, x: over(cam, { x0: 0, x1: WORLD_W }, 92), y: middle, ok: door.ok, label: digging == null ? `Open level ${n}` : `Opening level ${n}`, price: digging == null ? levelCost(n, state) : 0, done: digging });
      continue;
    }
    if (floor.lodgers) {
      const { count, id } = floor.lodgers, who = getEnemy(id);
      out.push({ kind: 'clear', floor: n, x: over(cam, campOf(floor.lodgers)), y: isClose(cam) ? cam.screenY(top + 9) : middle, label: `${count} ${count === 1 ? who.one : who.name}` });
      continue;
    }
    let end = cam.w - 4;
    if (floor.asleep) { // over the berths, or beside them from further back. That end of the level is theirs
      const close = isClose(cam), b = berths(floor), x = close ? over(cam, b) : Math.max(WAKE_HALF + 34, cam.screenX(b.x0) - WAKE_HALF - 4);
      out.push({ kind: 'wake', floor: n, x, y: close ? cam.screenY(top + 9) : middle, label: `${floor.asleep} asleep` });
      end = Math.min(end, x - WAKE_HALF - 4, cam.screenX(b.x0) - 4);
    }
    for (const id of new Set(floor.slots)) { const room = state.silo.rooms[id]; if (room) roomSign(state, cam, room, end, out); }
  }
  return out;
}

const WAKE_HALF = 56; // half the width of "12 asleep", css pixels
/** The middle of something on a level, kept far enough on the glass for a sign over it. */
const over = (cam, { x0, x1 }, half = WAKE_HALF) => Math.max(half + 34, Math.min(cam.w - half - 8, cam.screenX((x0 + x1) / 2)));

/** Where on a level the people asleep, or living there, are: {x0, x1}. Null if there are none. */
export const crowdOn = (floor) => (!floor?.open ? null : floor.lodgers ? campOf(floor.lodgers) : floor.asleep ? berths(floor) : null);

/** Is this point, in world units, on somebody asleep? */
export function podsAt(state, worldX, worldY) {
  const floor = state.silo.floors[Math.floor(worldY / FLOOR_H)];
  if (!floor?.open || floor.lodgers || !floor.asleep) return false;
  const { x0, x1 } = berths(floor);
  return worldX >= x0 - 3 && worldX <= x1 + 6;
}

/** The one thing to say about a room, if there is anything and there is space to say it. */
function roomSign(state, cam, room, end, out) {
  const y = (room.floor - 1) * FLOOR_H, close = isClose(cam), { name } = getRoom(room.type);
  // The part of the room that is on the glass, up to `end`.
  const a = Math.max(cam.screenX(room.slot * SLOT_W) + 3, 4), b = Math.min(cam.screenX((room.slot + room.width) * SLOT_W) - 3, end);
  if (b - a < (close ? 40 : 28)) return;
  const at = { roomId: room.id, floor: room.floor }, middle = cam.screenY(y + FLOOR_H / 2 + 2);
  // Beside the level number if there is room there, or else over the room.
  const past = afterNumber(cam, room.floor), lo = past > a && b - past >= 60 ? past : a;
  const s0 = cam.screenX(stairLeft()), s1 = cam.screenX(stairLeft() + BAL.render.stairWidth); // the stair stands in front
  if (room.wrecked) {
    out.push({ kind: 'mend', ...at, x: (lo + b) / 2, y: close ? middle : cam.screenY(y + FLOOR_H / 2), lo, hi: b, ok: canDo(state, room, mend), label: 'Mend', price: mendCost(room), over: name });
    return;
  }
  if (!room.lit) {
    if (!close || b - a < 60) return;
    // Not over the stair, if there is space on one side of it.
    let from = lo, to = b;
    if ((lo + b) / 2 + 45 > s0 && (lo + b) / 2 - 45 < s1) { if (s0 - lo >= 86 && s0 - lo >= b - s1) to = s0; else if (b - s1 >= 86) from = s1; }
    out.push({ kind: 'light', ...at, x: (from + to) / 2, y: middle, lo: from, hi: to, ok: canDo(state, room, light), over: lo < past ? '' : name }); // no name where it would run into the level number
    return;
  }
  const empty = placesIn(room) - room.staff.length, places = empty > 0 && asked(state).free > 0 && lampsOn(state, room);
  const away = room.staff.some((id) => state.people[id]?.out);
  const wrong = isBusy(state, room) ? '' : !lampsOn(state, room) ? 'no_power' : !isLit(state, room) && !places && !away ? 'no_crew' : '';
  if (places) out.push({ kind: 'places', at: spotsIn(room).work.slice(room.staff.length, room.staff.length + empty).map((p) => [cam.screenX(p.x), cam.screenY(p.y - 16.5 * p.s), nobodyNear(cam, p)]) });
  if (!close) { // stood well back there is no space for words
    if (wrong) out.push({ kind: 'badge', mark: wrong, x: (b > s0 && b <= s1 + 4 ? s0 - 2 : b) - 18, y: cam.screenY(y + 4) });
    return;
  }
  // Names start clear of the level number, and of the stair.
  let left = Math.max(a, past);
  if (left > s0 - 30 && left < s1) left = s1 + 3;
  // A room that runs off the glass takes its name with it, rather than having it cut short.
  const right = b >= cam.w - 4 ? cam.screenX((room.slot + room.width) * SLOT_W) - 3 : b;
  if (b - left >= 40) out.push({ kind: 'name', x: left, y: cam.screenY(y + 3.5), right, label: name, warn: { no_power: 'No power', no_crew: 'Nobody working' }[wrong], note: away && !isLit(state, room) ? 'Out' : '' });
}

/** 1 with nobody standing in a place, down to 0 as somebody walks through it. */
function nobodyNear(cam, { x, y }) {
  let k = 1;
  for (const p of cam.people || []) if (!p.stair && Math.abs(p.y - y) < 14) k = Math.min(k, (Math.abs(p.x - x) - 9) / 4);
  return Math.max(0, k);
}

/** Where a level's number ends, on the glass. See drawFloorLabel. */
const afterNumber = (cam, n) => cam.screenX(labelEnd(n, cam)) + 5;

// ---------------------------------------------------------------- drawing ---

export function drawSigns(ctx, state, cam, signs) {
  const size = state.settings.largeText ? 1.2 : 1;
  const beat = state.settings.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(cam.time / 420);
  // What is only to be read first, so a button is never underneath it.
  for (const s of signs) { if (s.kind === 'name') drawName(ctx, s, size); else if (s.kind === 'badge') drawBadge(ctx, s); else if (s.kind === 'places') drawPlaces(ctx, s, cam); }
  for (const s of signs) { if (s.kind === 'light') drawRound(ctx, s, size, 'idea', true); else if (BUTTONS[s.kind]) drawButton(ctx, s, size, beat, isClose(cam)); }
}

const BUTTONS = { door: { colour: AMBER }, clear: { colour: BAD }, wake: { colour: COLD, icon: 'people' }, mend: { colour: AMBER, icon: 'wrench' } };

const box = (ctx, fill, x, y, w, h, r = 0) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); ctx.fill(); };
const disc = (ctx, fill, x, y, r) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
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
/** Kept between two edges of the glass. */
const between = (x, w, lo, hi) => Math.max(lo, Math.min(hi - w, x));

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

/** A name on a dark plate, cut short if it has to be. (x, y) is its top left, or its top middle. */
function plate(ctx, text, x, y, size, { lo = 0, hi = Infinity, middle = false, alpha = 1 } = {}) {
  const px = Math.round(12.5 * size), font = display(px), h = Math.round(19 * size);
  while (text.length > 4 && widthOf(ctx, text, font) > hi - lo - 12) text = `${text.slice(0, -2).trimEnd()}…`;
  const w = widthOf(ctx, text, font) + 12, left = middle ? between(x - w / 2, w, lo, hi) : x;
  box(ctx, 'rgba(29,18,24,.72)', left, y, w, h, 6);
  write(ctx, text, left + 6, y + h / 2, font, withAlpha(CREAM, alpha));
  return { w, h };
}

function drawName(ctx, s, size) {
  const { w, h } = plate(ctx, s.label, s.x, s.y, size, { lo: s.x, hi: s.right });
  const text = s.warn || s.note;
  if (!text) return;
  const font = display(Math.round(11.5 * size)), ww = widthOf(ctx, text, font) + 14;
  if (ww > s.right - s.x) return;
  const below = s.x + w + 4 + ww > s.right, x = below ? s.x : s.x + w + 4, y = below ? s.y + h + 3 : s.y;
  box(ctx, INK, x - 1, y - 1, ww + 2, h + 2, 7); box(ctx, s.warn ? '#c8402f' : '#5d4a52', x, y, ww, h, 6); sheen(ctx, x, y, ww, h, 6, 0.14);
  write(ctx, text, x + 7, y + h / 2, font, '#fff1dc');
}

function drawBadge(ctx, s) {
  box(ctx, 'rgba(29,18,24,.82)', s.x, s.y, 18, 18, 6);
  drawIcon(ctx, s.mark, s.x + 1.5, s.y + 1.5, 15);
}

/** Where somebody could be working: the outline of a head and shoulders, and nobody in it. */
function drawPlaces(ctx, s, cam) {
  const r = Math.max(3.6, Math.min(8.5, 3.5 * cam.scale));
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [x, y, k] of s.at) {
    if (x < -r || x > cam.w + r || k <= 0) continue;
    ctx.globalAlpha = k;
    const path = () => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.moveTo(x - r * 1.5, y + r * 2.9); ctx.quadraticCurveTo(x - r * 1.5, y + r * 1.5, x, y + r * 1.5); ctx.quadraticCurveTo(x + r * 1.5, y + r * 1.5, x + r * 1.5, y + r * 2.9); };
    ctx.strokeStyle = 'rgba(29,18,24,.45)'; ctx.lineWidth = r * 0.42 + 2; path(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,212,.62)'; ctx.lineWidth = Math.max(1.2, r * 0.28); path(); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** A round button: the lamp of a dark room, which is free, or the wrench of a small wrecked one, with what that costs beside it if there is space. */
function drawRound(ctx, s, size, icon, close) {
  const figure = figures(Math.round(15 * size)), pw = s.price ? widthOf(ctx, String(s.price), figure) + 27 : 0, priced = pw > 0 && 32 * size + pw <= s.hi - s.lo + 4;
  const r = (close ? 16 : 13) * size, w = r * 2 + (priced ? pw : 0), x = between(s.x - w / 2, w, s.lo, s.hi), y = s.y + (close ? 1 : 0), cx = x + r;
  // The name as well, unless too little of the room is on the glass to hold it.
  if (close && s.over && widthOf(ctx, s.over, display(Math.round(12.5 * size))) + 12 <= s.hi - s.lo) plate(ctx, s.over, x + w / 2, y - r - 21 * size, size, { lo: s.lo, hi: s.hi, middle: true, alpha: s.ok ? 1 : 0.7 });
  if (priced) box(ctx, 'rgba(29,18,24,.82)', cx, y - 12 * size, w - r, 24 * size, 12 * size);
  disc(ctx, INK, cx, y + 1, r + 2);
  disc(ctx, s.ok ? AMBER : '#54464a', cx, y, r);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, y, r, 0, 7); ctx.clip(); ctx.fillStyle = `rgba(255,248,226,${s.ok ? 0.24 : 0.08})`; ctx.fillRect(x, y - r, r * 2, r * 0.92); ctx.restore();
  ctx.globalAlpha = s.ok ? 1 : 0.45; drawIcon(ctx, icon, cx - r * 0.69, y - r * 0.69, r * 1.38);
  if (priced) drawIcon(ctx, 'scrap', cx + r + 3, y - 8 * size, 16 * size);
  ctx.globalAlpha = 1;
  if (priced) write(ctx, String(s.price), x + w - 6, y, figure, s.ok ? '#ffcf7e' : withAlpha(CREAM, 0.55), 'right');
  touchable(s, x, y - r, w, r * 2);
}

function drawButton(ctx, s, size, beat, close) {
  const { colour, icon } = BUTTONS[s.kind], font = display(Math.round(13.5 * size)), figure = figures(Math.round(16 * size));
  const lw = widthOf(ctx, s.label, font), pw = s.price ? widthOf(ctx, String(s.price), figure) + 23 : 0, lead = icon ? 24 : 0;
  const w = lead + lw + 22 + (pw ? pw + 9 : 0), h = Math.round(31 * size), r = 10, ok = s.ok !== false || s.done != null;
  if (s.lo != null && w > s.hi - s.lo) { drawRound(ctx, s, size, icon, close); return; }
  const x = s.lo != null ? between(s.x - w / 2, w, s.lo, s.hi) : s.x - w / 2, y = s.y - h / 2;
  if (s.over && close) plate(ctx, s.over, x + w / 2, y - 22 * size, size, { lo: s.lo, hi: s.hi, middle: true });
  if (s.kind === 'door' && s.ok) { ctx.globalAlpha = 0.14 + 0.26 * beat; box(ctx, colour, x - 6, y - 6, w + 12, h + 12, r + 6); ctx.globalAlpha = 1; }
  box(ctx, INK, x - 2, y - 2, w + 4, h + 6, r + 2);
  let ink = '#2c1a18';
  if (s.done != null) { // the plate fills up as the crew gets through
    box(ctx, PLUM, x, y, w, h, r);
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.clip(); ctx.fillStyle = '#a8662a'; ctx.fillRect(x, y, w * s.done, h); ctx.restore();
    sheen(ctx, x, y, w, h, r, 0.12); ink = '#ffe4b0';
  } else {
    box(ctx, withAlpha(INK, 0.25), x, y, w, h + 2, r);
    box(ctx, ok ? colour : GREY, x, y, w, h, r); sheen(ctx, x, y, w, h, r);
    if (!ok) ink = withAlpha(CREAM, 0.8);
  }
  if (icon) drawIcon(ctx, icon, x + 6, y + h / 2 - 9.5, 19);
  write(ctx, s.label, x + lead + 11, s.y, font, ink);
  if (pw) {
    const px = x + w - pw - 9;
    drawIcon(ctx, 'scrap', px, s.y - 10, 20);
    write(ctx, String(s.price), px + pw, s.y, figure, ink, 'right');
  }
  touchable(s, x, y, w, h);
}

// ------------------------------------------------- what the card points at ---

/** What a target covers on the glass: a room, whoever is asleep or living on a level, or a whole level. Null if it is not in this silo. */
function targetBox(state, cam, target) {
  const room = target.room != null ? state.silo.rooms[target.room] : null, n = room?.floor ?? target.door ?? target.floor;
  if (!n) return null;
  const at = room ? { x0: room.slot * SLOT_W, x1: (room.slot + room.width) * SLOT_W } : crowdOn(state.silo.floors[n - 1]) || { x0: 0, x1: WORLD_W };
  const x0 = cam.screenX(Math.max(0, at.x0)), x1 = cam.screenX(Math.min(WORLD_W, at.x1));
  const x = Math.max(3, x0), y = cam.screenY((n - 1) * FLOOR_H), h = FLOOR_H * cam.scale;
  return { x, y, w: Math.min(cam.w - 3, x1) - x, h };
}

/** Everything else goes a little dark, and an arrow bounces over it. `k` is how far that has come on. */
export function drawPoint(ctx, state, cam, target, k) {
  const b = targetBox(state, cam, target);
  if (!b || b.w < 12) return;
  k *= Math.max(0, Math.min(1, (Math.min(cam.h, b.y + b.h) - Math.max(0, b.y)) / (b.h * 0.6))); // scrolled off, it stops
  if (k <= 0.01) return;
  ctx.fillStyle = `rgba(14,8,16,${F.pointDim * k})`;
  ctx.beginPath(); ctx.rect(0, 0, cam.w, cam.h); ctx.roundRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2, 7); ctx.fill('evenodd');
  ctx.globalAlpha = k;
  ctx.strokeStyle = 'rgba(240,165,58,.3)'; ctx.lineWidth = 9; ctx.beginPath(); ctx.roundRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2, 7); ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = '#ffbf4d'; ctx.lineWidth = 3; ctx.stroke();
  // Over the room, or under it when the room is against the top of the glass.
  const hop = state.settings.reducedMotion ? 0 : Math.abs(Math.sin(cam.time / 330)) * F.pointBounce, under = b.y < 34, d = under ? 1 : -1;
  const x = b.x + b.w / 2, tip = (under ? b.y + b.h + 5 : b.y - 5) + d * hop;
  ctx.beginPath(); ctx.moveTo(x, tip); ctx.lineTo(x - 12, tip + d * 13); ctx.lineTo(x - 4.5, tip + d * 13); ctx.lineTo(x - 4.5, tip + d * 23); ctx.lineTo(x + 4.5, tip + d * 23); ctx.lineTo(x + 4.5, tip + d * 13); ctx.lineTo(x + 12, tip + d * 13); ctx.closePath();
  ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke(); ctx.fillStyle = '#ffbf4d'; ctx.fill();
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------ somebody picked up ---

/** Anybody who can work can be picked up. */
export const canCarry = canWork;

/** Every room that could use them says what they would do there in a day, and they hang off the finger. */
export function drawCarry(ctx, state, cam) {
  const who = state.people[cam.carry?.id];
  if (!who) return;
  ctx.fillStyle = 'rgba(20,10,22,.5)'; ctx.fillRect(0, 0, cam.w, cam.h);
  const over = cam.hitTest(cam.carry.clientX, cam.carry.clientY)?.roomId;
  const { from, to } = cam.visibleFloorRange();
  for (let n = from; n <= to; n++) for (const id of new Set(state.silo.floors[n - 1]?.slots || [])) {
    const room = state.silo.rooms[id], def = getRoom(room?.type);
    if (!def?.crew || !inUse(state, room)) continue;
    const x = cam.screenX(room.slot * SLOT_W) + 2, w = room.width * SLOT_W * cam.scale - 4;
    const y = cam.screenY((n - 1) * FLOOR_H + BAL.render.roomTop), h = BAL.render.roomHeight * cam.scale;
    const here = who.room === id, full = !here && room.staff.length >= placesIn(room);
    const tone = here || full ? GREY : def.talent === who.talent ? GOOD : AMBER;
    box(ctx, withAlpha(tone, over === id ? 0.34 : 0.1), x, y, w, h, 8);
    ctx.strokeStyle = tone; ctx.lineWidth = over === id ? 4 : 2;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.stroke();
    const a = Math.max(x, 2), b = Math.min(x + w, cam.w - 2), label = here ? 'Here now' : full ? 'Full' : does(room.type, shareOf(state, room, who), { short: true });
    let px = 16;
    while (px > 11 && widthOf(ctx, label, figures(px)) + 16 > b - a) px--;
    const lw = widthOf(ctx, label, figures(px)) + 16;
    if (lw > b - a + 4) continue;
    box(ctx, INK, (a + b) / 2 - lw / 2 - 2, y + h / 2 - 14, lw + 4, 28, 12); box(ctx, tone, (a + b) / 2 - lw / 2, y + h / 2 - 12, lw, 24, 10);
    write(ctx, label, (a + b) / 2, y + h / 2, figures(px), here || full ? CREAM : INK, 'center');
  }
  const rect = cam.canvas.getBoundingClientRect();
  const fx = cam.carry.clientX - rect.left, fy = cam.carry.clientY - rect.top - 34;
  ctx.save(); ctx.translate(fx, fy + 30);
  drawFigure(ctx, { look: lookOf(who), role: citizenRole(who, state.silo.rooms[who.room]?.type), action: 'held', t: state.settings.reducedMotion ? 0 : cam.time * 0.001, seed: who.id, size: 74, extra: condition(who), shadow: false });
  ctx.restore();
  const name = nameOf(who), font = display(14);
  const nw = widthOf(ctx, name, font) + 18, nx = between(fx - nw / 2, nw, 2, cam.w - 2);
  box(ctx, INK, nx - 2, fy - 74, nw + 4, 26, 11); box(ctx, CREAM, nx, fy - 72, nw, 22, 9);
  write(ctx, name, nx + 9, fy - 61, font, '#3a2420');
}
