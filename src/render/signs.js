/**
 * signs.js: what can be pressed on the silo itself, and the list a finger asks.
 *
 * Drawn after the world, in screen pixels: a button is one size whether the
 * player stands close or looks at whole floors. Every button is returned with
 * the box it takes, and the pointer asks that list first, so what looks
 * tappable and what is tappable cannot come apart.
 *
 *   plus    an empty floor             put something here
 *   door    the next sealed floor      for how much. Grey when it cannot be paid for
 *   mend    a wrecked place            the price of mending it
 *   spot    an empty ring at the Gate  `spot`: which. Something could stand there, and it can be paid for
 *   raise   a place to make better     an arrow and its price, in tags.js: one tap does it
 *
 * What is only there to be read is in tags.js. Also here: somebody held under a
 * finger.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { mend, nextFloor, floorCost } from '../sim/build.js';
import { shareOf, placesIn, inUse, roomOn } from '../sim/reckon.js';
import { canWork, freePeople, nameOf } from '../sim/people.js';
import { FONTS, WORLD_W } from './canvas.js';
import { yOf, heightOf, middleOf, inUseOf } from './decks.js';
import { withAlpha } from './colour.js';
import { wouldDo } from '../ui/words.js';
import { drawFigure } from './person.js';
import { lookOf } from './look.js';
import { citizenRole, condition } from './roles.js';
import { lampsOn, kept } from './lit.js';
import { drawTags, drawName, drawBanners, arrowSigns, drawArrow, rightEdge, PLUS } from './tags.js';
import { stamp, put, wordsWide } from './stamps.js';
import { said } from './said.js';
import { wishes } from './gateHall.js';
import { RINGS } from './spots.js';

const F = BAL.feel;
const INK = '#1d1218';
const CREAM = '#f6e8c8';
const AMBER = '#f0a53a';
const GOOD = '#8fd6a4';
const GREY = '#7a6a68';

/** Standing close enough to see one person, and tap them. */
export const isClose = (cam) => cam.scale >= F.signScale;

/** What can be done, asked once for each change to the silo and not once a frame. */
const asked = kept((state) => ({ next: nextFloor(state), door: nextFloor(state) && state.stores.scrap >= floorCost(nextFloor(state), state), free: freePeople(state).length, mend: new Map(), rings: wishes(state) }));
const canMend = (state, n) => { const { mend: had } = asked(state); if (!had.has(n)) had.set(n, mend(state, n).ok); return had.get(n); };

/** Every button on the glass. State and a camera in, a list out. */
export function signsInView(state, cam) {
  const out = [];
  if (cam.blackout) return out;
  const { from, to } = cam.visibleFloorRange(), { next, door, rings } = asked(state), all = said(state), dig = state.silo.digging;
  if (from <= 1) for (const n of rings) out.push({ kind: 'spot', floor: 1, spot: n, x: cam.screenX(RINGS[n]), y: cam.screenY(33) });
  for (let n = from; n <= to; n++) {
    const one = all[n - 1];
    if (!one) continue;
    const middle = cam.screenY(middleOf(n)), right = rightEdge(cam, n, true);
    if (one.empty) out.push({ kind: 'plus', floor: n, x: right - PLUS, y: middle });
    else if (one.note?.kind === 'mend') out.push({ kind: 'mend', floor: n, roomId: String(n), right, y: middle, label: 'Mend', icon: 'wrench', price: one.note.price, ok: canMend(state, n) });
    else if (n === next && !dig && state.guide.done) { // not before the opening is over
      out.push({ kind: 'door', floor: n, right, y: middle, ok: door, label: 'Open', price: floorCost(n, state) });
    }
  }
  return [...out, ...arrowSigns(state, cam, from, to)];
}

// ---------------------------------------------------------------- drawing ---

export function drawSigns(ctx, state, cam, signs) {
  if (cam.blackout) return;
  const quiet = cam._plan?.k || 0, beat = state.settings.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(cam.time / 420);
  if (isClose(cam) && asked(state).free > 0) drawPlaces(ctx, state, cam);
  drawTags(ctx, state, cam, quiet);
  for (const s of signs) {
    if (s.kind === 'spot') drawPlus(ctx, s, cam, beat, 1 - quiet, 9.5);
    else if (s.kind === 'raise') drawArrow(ctx, state, cam, s, beat, 1 - quiet);
    else if (s.kind === 'plus') drawPlus(ctx, s, cam, beat, cam._plan?.want.floor === s.floor ? 1 - quiet : 1 - 0.6 * quiet);
    else if (quiet < 1) drawButton(ctx, s, state, cam, beat, 1 - quiet); // one thing at a time
  }
  drawBanners(ctx, state, cam);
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

/** Something could go here. It breathes a little, so that the eye finds it. */
function drawPlus(ctx, s, cam, beat, alpha, small = 0) {
  const r = (small || PLUS) + (isClose(cam) ? 5 : 0), side = r * 2 + 4;
  const plus = stamp(`plus ${r}`, cam.dpr, () => [side, side, (g) => {
    const c = side / 2, face = g.createLinearGradient(0, 2, 0, side - 2), bar = r * 0.56, thick = r * 0.17;
    face.addColorStop(0, '#ffd98a'); face.addColorStop(0.48, '#f7b64c'); face.addColorStop(0.52, '#ee9f34'); face.addColorStop(1, '#d9822a');
    g.fillStyle = INK; g.beginPath(); g.arc(c, c, r + 2, 0, 7); g.fill();
    g.fillStyle = face; g.beginPath(); g.arc(c, c, r, 0, 7); g.fill();
    box(g, '#3a211a', c - bar, c - thick, bar * 2, thick * 2, thick); box(g, '#3a211a', c - thick, c - bar, thick * 2, bar * 2, thick);
  }]);
  const x = small ? s.x : s.x + PLUS - r, y = s.y;
  ctx.globalAlpha = (0.16 + 0.2 * beat) * alpha; ctx.fillStyle = '#ffc45e'; ctx.beginPath(); ctx.arc(x, y, r + 4 + 2.5 * beat, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
  put(ctx, plus, x - side / 2, y - side / 2, alpha);
  touchable(s, x - r, y - r, r * 2, r * 2);
}

/** Words on a button, with a price. It ends at `right`, so the doors in the middle stay in sight. */
function drawButton(ctx, s, state, cam, beat, alpha) {
  const far = !isClose(cam), px = far ? (s.kind === 'door' ? 12.5 : 11.5) : 13.5, big = state.settings.largeText ? 1.15 : 1, ok = s.ok !== false, h = Math.round((far ? (s.kind === 'door' ? 28 : 24) : 31) * big), r = 9;
  const made = (label) => stamp(`button ${s.kind} ${label} ${s.price} ${ok} ${px * big}`, cam.dpr, () => {
    const font = display(px * big), figure = figures((px + 2) * big), pic = (px + 5) * big, lead = s.icon ? pic + 5 : 0, lw = label ? wordsWide(font, label) : -8, pw = s.price ? wordsWide(figure, String(s.price)) + pic + 9 : 0;
    const w = Math.ceil(lead + lw + 20 + pw), ink = ok ? '#2c1a18' : withAlpha(CREAM, 0.85);
    return [w + 4, h + 6, (g, icon) => {
      box(g, INK, 0, 0, w + 4, h + 6, r + 2); g.translate(2, 2);
      box(g, withAlpha(INK, 0.25), 0, 0, w, h + 2, r); box(g, ok ? AMBER : GREY, 0, 0, w, h, r); sheen(g, 0, 0, w, h, r);
      if (s.icon) icon(s.icon, 6, h / 2 - pic / 2, pic);
      if (label) write(g, label, 10 + lead, h / 2, font, ink);
      if (pw) { icon('scrap', w - pw - 3, h / 2 - pic / 2, pic); write(g, String(s.price), w - 9, h / 2, figure, ink, 'right'); }
    }];
  });
  let face = made(s.label);
  // Partly under what the page has at the bottom left: the price says enough.
  if (face && s.price && (cam.over || []).some((b) => b.x < cam.w / 2 && s.right - face.w < b.x + b.w + 4 && s.y + face.h / 2 > b.y && s.y - face.h / 2 < b.y + b.h)) face = made('');
  if (!face) return;
  const x = s.right - face.w, y = s.y - face.h / 2;
  if (s.kind === 'door' && ok) { ctx.globalAlpha = (0.14 + 0.26 * beat) * alpha; box(ctx, AMBER, x - 4, y - 4, face.w + 8, face.h + 6, r + 6); ctx.globalAlpha = 1; }
  put(ctx, face, x, y, alpha);
  touchable(s, x, y, face.w, face.h);
}

/** Where somebody could be working: the outline of a head and shoulders, and nobody in it. Only from close by. */
function drawPlaces(ctx, state, cam) {
  const r = Math.max(3.6, Math.min(8.5, 3.5 * cam.scale)), { from, to } = cam.visibleFloorRange();
  ctx.lineJoin = ctx.lineCap = 'round';
  for (let n = from; n <= to; n++) {
    const room = roomOn(state, n), left = room && lampsOn(state, room) ? placesIn(room) - room.staff.length : 0;
    if (left <= 0) continue;
    // There are more benches than jobs: only as many of them as there are jobs to be had, half of those upstairs.
    const decks = inUseOf(room), open = decks.flatMap((q, i) => (cam.crowd?.openPosts(state, room, q) || []).slice(0, Math.ceil((left - i) / decks.length)));
    for (const p of open) {
      const x = cam.screenX(p.x), y = cam.screenY(p.y - 16.5 * p.s), k = nobodyNear(cam, p);
      if (x < -r || x > cam.w + r || k <= 0) continue;
      const path = () => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.moveTo(x - r * 1.5, y + r * 2.9); ctx.quadraticCurveTo(x - r * 1.5, y + r * 1.5, x, y + r * 1.5); ctx.quadraticCurveTo(x + r * 1.5, y + r * 1.5, x + r * 1.5, y + r * 2.9); };
      ctx.globalAlpha = k;
      ctx.strokeStyle = 'rgba(29,18,24,.45)'; ctx.lineWidth = r * 0.42 + 2; path(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,212,.62)'; ctx.lineWidth = Math.max(1.2, r * 0.28); path(); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
/** 1 with nobody standing in a place, down to 0 as somebody walks through it. */
function nobodyNear(cam, { x, y }) {
  let k = 1;
  for (const p of cam.people || []) if (!p.stair && Math.abs(p.y - y) < 14) k = Math.min(k, (Math.abs(p.x - x) - 9) / 4);
  return Math.max(0, k);
}

/** The floor a finger has just touched answers at once, both storeys of it, before anything opens. */
export function drawPressed(ctx, cam) {
  const { floor, at } = cam.pressed, k = (cam.time - at) / F.pressMs, y = cam.screenY(yOf(floor)), h = heightOf(floor) * cam.scale;
  if (k >= 1) { cam.pressed = null; return; }
  ctx.fillStyle = `rgba(255,236,190,${0.24 * (1 - k)})`; ctx.fillRect(0, y + 1, cam.w, h - 2);
  ctx.strokeStyle = `rgba(255,216,138,${0.9 * (1 - k)})`; ctx.lineWidth = 2; ctx.strokeRect(1, y + 2, cam.w - 2, h - 4);
}

/** Beside a thumb on the depth strip: which floor it has got to, and what is there. */
export function drawThumb(ctx, state, cam) {
  const one = said(state)[cam.thumb.n - 1];
  if (!one) return;
  const big = state.settings.largeText ? 1.15 : 1, num = figures(20 * big), font = display(15 * big), text = one.name || (one.shut ? 'Sealed' : 'Empty'), nw = widthOf(ctx, String(one.n), num) + 20, w = nw + widthOf(ctx, text, font) + 24, h = 38 * big;
  const x = 14, y = between(cam.thumb.y - h / 2, h, 6, cam.h - 6);
  ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(x + 4, y + h / 2 - 9); ctx.lineTo(x - 8, y + h / 2); ctx.lineTo(x + 4, y + h / 2 + 9); ctx.fill();
  box(ctx, INK, x, y, w, h, 12); box(ctx, '#3a2a33', x + 2, y + 2, w - 4, h - 4, 10); box(ctx, one.colour, x + 2, y + 2, nw, h - 4, 10); sheen(ctx, x + 2, y + 2, w - 4, h - 4, 10, 0.14);
  write(ctx, String(one.n), x + 2 + nw / 2, y + h / 2 + 0.5, num, one.shut ? CREAM : '#24151a', 'center');
  write(ctx, text, x + nw + 12, y + h / 2, font, CREAM);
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
  for (let n = from; n <= to; n++) {
    const room = roomOn(state, n), id = room?.id, def = getRoom(room?.type);
    if (!def?.jobs || !inUse(state, room)) continue;
    const x = cam.screenX(0) + 2, w = WORLD_W * cam.scale - 4;
    const y = cam.screenY(yOf(n) + BAL.render.roomTop), h = (heightOf(n) - 2 * BAL.render.roomTop) * cam.scale;
    const here = who.room === id, full = !here && room.staff.length >= placesIn(room);
    const tone = here || full ? GREY : def.talent === who.talent ? GOOD : AMBER;
    box(ctx, withAlpha(tone, over === id ? 0.34 : 0.1), x, y, w, h, 8);
    ctx.strokeStyle = tone; ctx.lineWidth = over === id ? 4 : 2;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.stroke();
    drawName(ctx, state, cam, n);
    const label = here ? 'Here now' : full ? 'Full' : wouldDo(room.type, shareOf(state, room, who)) || (tone === GOOD ? 'good at it' : 'free job'), font = figures(over === id ? 17 : 14), lw = widthOf(ctx, label, font) + 16, right = Math.min(x + w, cam.w) - 8;
    box(ctx, INK, right - lw - 2, y + h / 2 - 14, lw + 4, 28, 12); box(ctx, tone, right - lw, y + h / 2 - 12, lw, 24, 10);
    write(ctx, label, right - lw / 2, y + h / 2, font, here || full ? CREAM : INK, 'center');
  }
  const rect = cam.canvas.getBoundingClientRect();
  const fx = between(cam.carry.clientX - rect.left - 24, 48, 0, cam.w) + 24, fy = Math.max(78, cam.carry.clientY - rect.top - 34); // all of them on the glass, name and all, at the edges too
  ctx.save(); ctx.translate(fx, fy + 30);
  drawFigure(ctx, { look: lookOf(who), role: citizenRole(who, state.silo.rooms[who.room]?.type), action: 'held', t: state.settings.reducedMotion ? 0 : cam.time * 0.001, seed: who.id, size: 74, extra: condition(who), shadow: false });
  ctx.restore();
  const name = nameOf(who), font = display(14);
  const nw = widthOf(ctx, name, font) + 18, nx = between(fx - nw / 2, nw, 2, cam.w - 2);
  box(ctx, INK, nx - 2, fy - 74, nw + 4, 26, 11); box(ctx, CREAM, nx, fy - 72, nw, 22, 9);
  write(ctx, name, nx + 9, fy - 61, font, '#3a2420');
}
