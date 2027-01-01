/**
 * tags.js: what is written on the floors, to be read and not pressed. Each has
 * one sign, at the top of it, for both its storeys.
 *
 *   on the left    the number of the floor, on the colour of the place, and its name
 *                  with how good it is; on a plaque of brass if that is as good as it gets
 *   on the right   the one thing worth saying about it: said.js decides
 *   in the middle  for a moment, the name of something just finished
 *
 * And the one thing on a floor to be pressed without opening its page: an arrow
 * with a price, where it could be a level better now (sim/guide.js says where).
 *
 * One size on the glass however far back the player stands, and a size up close by.
 * They keep out from under whatever the page lays over the silo (`cam.over`).
 */
import { BAL } from '../config/balance.js';
import { FONTS, WORLD_W } from './canvas.js';
import { isUp, floorOf, floorAt, yOf, middleOf } from './decks.js';
import { roomProgress, digProgress } from './lit.js';
import { stamp, put, wordsWide } from './stamps.js';
import { showing, rising } from './works.js';
import { signAt } from './moment.js';
import { shine } from './life.js';
import { said } from './said.js';
import { mix, withAlpha } from './colour.js';
import { titleOf } from '../data/rooms.js';
import { bedsAt } from '../sim/reckon.js';
import { arrows } from '../sim/guide.js';

const INK = '#1d1218', CREAM = '#fbeed2', EDGE = 4;
const PLATE = 'rgba(26,16,22,.8)';
const TONES = { dark: '#8f2f28', thief: '#8f2f28', beds: '#8f2f28' }; // the rest are on the plain plate
const display = (px) => `700 ${px}px ${FONTS.display}`, figures = (px) => `700 ${px}px ${FONTS.num}`;
const slab = (g, fill, x, y, w, h, r) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };

/** How big the lettering is: a step up when standing close, and again for large text. */
export const lettering = (state, cam) => Math.round((cam.isClose ? 13 : 11) * (state.settings.largeText ? 1.18 : 1));
const tagHigh = (px) => px + 6;

function cut(text, font, most) {
  if (wordsWide(font, text) <= most) return text;
  while (text.length > 3 && wordsWide(font, `${text}…`) > most) text = text.slice(0, -1).trimEnd();
  return `${text}…`;
}

/** The number of a floor, and its name. */
function tagStamp(cam, one, px) {
  return stamp(`tag ${one.n} ${one.name} ${one.colour} ${one.best} ${one.unlit} ${px}`, cam.dpr, () => {
    const h = tagHigh(px), font = display(px), num = figures(px), text = one.name ? cut(one.name, font, cam.w * 0.44) : '';
    const nw = Math.max(h, Math.ceil(wordsWide(num, String(one.n)) + 9)), long = Math.ceil(wordsWide(font, text)), w = nw + (text ? long + 12 : 0);
    return [w, h, (g) => {
      if (one.best) { // a plaque
        const gold = g.createLinearGradient(0, 0, 0, h); gold.addColorStop(0, '#ffeaa0'); gold.addColorStop(0.5, '#efbd45'); gold.addColorStop(1, '#b97a22');
        slab(g, '#4a2a10', 0, 0, w, h, 6); slab(g, gold, 1, 1, w - 2, h - 2, 5);
        g.strokeStyle = 'rgba(92,52,14,.55)'; g.lineWidth = 0.8; g.beginPath(); g.roundRect(2.6, 2.6, w - 5.2, h - 5.2, 3.6); g.stroke();
        g.fillStyle = 'rgba(92,52,14,.5)'; g.fillRect(nw, 4, 0.8, h - 8);
      } else {
        slab(g, PLATE, 0, 0, w, h, 6);
        const face = g.createLinearGradient(0, 0, 0, h); face.addColorStop(0, mix(one.colour, '#fff4dc', one.unlit ? 0 : 0.3)); face.addColorStop(1, one.unlit ? mix(one.colour, INK, 0.45) : one.colour);
        slab(g, face, 1, 1, nw - 2, h - 2, 5);
      }
      g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = num;
      g.fillStyle = one.best ? '#4a2a10' : one.shut && !text ? '#cbb9a8' : '#24151a'; g.fillText(String(one.n), nw / 2, h / 2 + 0.7);
      if (!text) return;
      g.textAlign = 'left'; g.font = font; g.fillStyle = one.best ? '#4a2a10' : one.unlit || one.shut ? '#cdbfb0' : CREAM;
      g.fillText(text, nw + 5, h / 2 + 0.6);
    }];
  });
}

/**
 * Where the name of a floor goes, down the glass: its upper left corner. That of
 * the Gate is over it, on the concrete the silo is shut with, so that it is not
 * in front of the big door; and comes down with the top of the glass when that is lower.
 */
function nameAt(cam, n, h) {
  const y = cam.screenY(yOf(n));
  return n > 1 ? y + EDGE + 1 : Math.max(y - h + 1, Math.min(y + EDGE + 1, 2));
}
/** Only the name of floor n, for when something else is going on. */
export function drawName(ctx, state, cam, n) {
  const px = lettering(state, cam);
  put(ctx, tagStamp(cam, said(state)[n - 1], px), Math.max(0, cam.screenX(0)) + EDGE + (n > 1 ? 4 : 0), nameAt(cam, n, tagHigh(px)) + (n > 1 ? 2 : 0));
}

/** A few words and a small picture on a plate. */
function noteStamp(cam, note, px) {
  return stamp(`note ${note.kind} ${note.text || ''} ${note.icon} ${note.face} ${px}`, cam.dpr, () => {
    const h = tagHigh(px), font = note.face ? figures(px) : display(px), text = note.kind === 'crew' && !cam.isClose ? '' : note.text, size = h - 3, pic = note.icon || note.face;
    const words = text ? Math.ceil(wordsWide(font, text)) : 0, w = words + (pic ? size + 4 : 7) + (words ? 7 : 0);
    return [w, h, (g, icon) => {
      slab(g, INK, 0, 0, w, h, 6); slab(g, TONES[note.kind] || '#3a2a33', 1, 1, w - 2, h - 2, 5);
      g.fillStyle = 'rgba(255,244,220,.12)'; g.beginPath(); g.roundRect(1, 1, w - 2, (h - 2) * 0.46, [5, 5, 0, 0]); g.fill();
      if (note.icon) icon(note.icon, 2, 1.5, size);
      if (note.face) icon(note.face, w - size - 1.5, 1.5, size);
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = font; g.fillStyle = CREAM;
      if (text) g.fillText(text, note.icon ? size + 5 : 6, h / 2 + 0.6);
    }];
  });
}

/** What of the glass, from the left, is under the names of floors between these two heights. */
export function nameEdge(state, cam, y0, y1) {
  const px = lettering(state, cam), h = tagHigh(px), left = Math.max(0, cam.screenX(0)) + EDGE, first = Math.max(1, floorAt(Math.max(0, cam.camY + y0 / cam.scale)) - 1), all = said(state);
  let edge = 0;
  for (let n = first; n <= first + 2 && all[n - 1]; n++) { const y = nameAt(cam, n, h); if (y < y1 && y + h > y0) edge = Math.max(edge, left + tagStamp(cam, all[n - 1], px).w + 3); }
  return edge;
}

/** Is there nothing written on this storey above this x on the glass? Something `half` as wide would go there. All of it is at the top of a floor. */
export function clearOfSigns(state, cam, storey, x, half) {
  const n = floorOf(storey);
  if (n > 1 && !isUp(Math.floor(storey))) return true;
  const one = said(state)[n - 1], px = lettering(state, cam), left = Math.max(0, cam.screenX(0)) + EDGE;
  if (!one) return true;
  const note = one.note && noteStamp(cam, one.note, px);
  return x - half > left + (n > 1 ? tagStamp(cam, one, px).w : 0) && (!note || x + half < rightEdge(cam, n) - note.w);
}

/** How far along the crew is: a bar that fills up. */
function drawBar(ctx, cam, right, y, px, k) {
  const h = tagHigh(px), long = px * 4.6, w = long + h + 6, x = right - w;
  put(ctx, stamp(`bar ${px}`, cam.dpr, () => [w, h, (g, icon) => { slab(g, INK, 0, 0, w, h, 6); slab(g, '#3a2a33', 1, 1, w - 2, h - 2, 5); icon('build', 2, 1.5, h - 3); slab(g, '#160d13', h + 1, h / 2 - 3.5, long, 7, 3.5); }]), x, y);
  const fill = Math.max(5, (long - 2) * k);
  ctx.fillStyle = '#f0a53a'; ctx.beginPath(); ctx.roundRect(x + h + 2, y + h / 2 - 2.5, fill, 5, 2.5); ctx.fill();
  ctx.fillStyle = '#ffd88a'; ctx.beginPath(); ctx.roundRect(x + h + 3, y + h / 2 - 2, fill - 2, 1.6, 0.8); ctx.fill();
  return w;
}

/** How far what is between two heights on the glass has got under a box there: 1 as soon as they touch, and it begins a little before. */
function under(box, y0, y1) {
  const k = Math.max(0, 1 - Math.max(0, box.y - y1, y0 - box.y - box.h) / NEAR);
  return k * k * (3 - 2 * k);
}
const NEAR = 16;
const overAt = (cam, side) => (cam.over || []).filter((b) => (b.x > cam.w / 2) === (side === 'right'));

/** Where the right-hand signs of a floor end. They slide in from under a face at the edge. `button`: there is one to press, half way down it. */
export function rightEdge(cam, n, button = false) {
  const y0 = cam.screenY(yOf(n)) + EDGE, y1 = button ? cam.screenY(middleOf(n)) + PLUS : y0 + 18;
  let right = Math.min(cam.w, cam.screenX(WORLD_W)) - EDGE - BAL.render.plan.sidePx * (cam._plan?.side || 0) * (cam._plan?.k || 0);
  for (const b of overAt(cam, 'right')) right -= Math.max(0, right - b.x + EDGE) * under(b, y0, y1);
  return right;
}
export const PLUS = 14; // half of it, css pixels, from far off

const faces = new WeakMap(); // camera -> floor -> {face, at}: how its Homes looked last, and since when
/** The sign gives a small jump when it has become another place to live. */
function turned(state, cam, n, face) {
  if (!faces.has(cam)) faces.set(cam, new Map());
  const seen = faces.get(cam), had = seen.get(n);
  if (had?.face !== face) seen.set(n, { face, at: had ? cam.time : -1e9 });
  const k = (cam.time - seen.get(n).at) / 700;
  return k >= 1 || state.settings.reducedMotion ? 1 : 1 + 0.35 * Math.sin(Math.PI * k);
}

/** The number on a sign has just changed: a flash, and a bright ring that goes out from it. */
function drawRing(ctx, x, y, w, h, k) {
  const out = 1 - (1 - k) ** 3, far = 4 + 20 * out, left = 1 - k;
  shine(ctx, x + w / 2, y + h / 2, w * 0.9, '#ffe3a0', left * left, h * 2);
  for (const [grow, wide, tone] of [[far, 3.5, '#fff6d8'], [far * 0.5, 2, '#ffc95a']]) { ctx.globalAlpha = left; ctx.strokeStyle = tone; ctx.lineWidth = wide * left + 0.6; ctx.beginPath(); ctx.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, 7 + grow); ctx.stroke(); }
  ctx.globalAlpha = 1;
}

/** Every floor on the glass. `quiet`: how far the notes have stepped back for a plan, 0 to 1. */
export function drawTags(ctx, state, cam, quiet = 0) {
  const px = lettering(state, cam), h = tagHigh(px), all = said(state), { from, to } = cam.visibleFloorRange(), left = Math.max(0, cam.screenX(0)) + EDGE, dig = state.silo.digging;
  for (let n = from; n <= to; n++) {
    const one = all[n - 1], y = cam.screenY(yOf(n)) + EDGE + 1;
    if (!one || y > cam.h + h || y < -h - 40) continue;
    const top = nameAt(cam, n, h), seen = overAt(cam, 'left').reduce((k, b) => k * (1 - under(b, top, top + h)), 1);
    const digging = dig?.floor === n, fresh = showing(cam, n), named = SAID.has(fresh?.kind) && cam.done.has(n) ? Math.max(0, Math.min(1, fresh.k * 6 - 4.6)) : 1; // it is up in large letters first
    const up = rising(state, cam, n), turn = up && signAt(up.ms), room = state.silo.rooms[n], tag = tagStamp(cam, turn && !turn.new ? { ...one, name: titleOf({ ...room, rank: up.from }), best: false } : one, px);
    const hop = turn ? 1 + 0.3 * Math.sin(Math.PI * Math.min(1, turn.k * 1.6)) : 1;
    put(ctx, tag, left - (tag.w * (1 - hop)) / 2, top, (one.shut && !digging ? 0.55 : 1) * named * seen, hop);
    if (turn?.new && turn.k < 1) drawRing(ctx, left, top - (h * (hop - 1)) / 2, tag.w * hop, h * hop, turn.k);
    const note = turn && !turn.new && one.note?.kind === 'homes' ? { ...one.note, text: one.note.text.replace(/\d+$/, bedsAt(room.type, up.from)) } : one.note, fade = note?.kind === 'homes' ? 1 : 1 - 0.75 * quiet;
    const right = rightEdge(cam, n);
    if (digging) { drawBar(ctx, cam, right, y, px, digProgress(state)); continue; }
    if (!note || note.kind === 'mend') continue; // those are to be pressed: signs.js
    if (cam._plan?.marks.has(n)) continue; // it has more to say just now: plan.js
    if (note.kind === 'work') { drawBar(ctx, cam, right, y, px, roomProgress(state, state.silo.rooms[n])); continue; }
    const s = noteStamp(cam, note, px);
    if (s) put(ctx, s, right - s.w, y, fade, note.face ? turned(state, cam, n, note.face) : 1);
  }
}

// ------------------------------------------------ what could be a level better ---

const held = new WeakMap(); // camera -> {state, rev, list}
/** The arrows there are, for the glass and for the strip beside it. Asked once for each change to the silo, and where there is one it stays while it is worth it. */
export function arrowsNow(state, cam) {
  const had = held.get(cam);
  if (had?.state === state && had.rev === state.rev) return had.list;
  const list = state.guide.done ? arrows(state, had?.state === state ? had.list.map((x) => x.floor) : []) : [];
  held.set(cam, { state, rev: state.rev, list });
  return list;
}

const LIFT = 4; // css pixels up from the middle of the floor, clear of the heads downstairs
const stood = new WeakMap(); // camera -> {h, at: floor -> since when its arrow has been in its place}
/** Those on the glass, to be pressed: {kind: 'raise', floor, right, y, price, coils, need, since}. None while something else is going on, nor where a place has just been made better. */
export function arrowSigns(state, cam, from, to) {
  if (cam.under || cam.carry || cam._plan) return [];
  let was = stood.get(cam);
  if (was?.h !== cam.h) stood.set(cam, was = { h: cam.h, at: new Map() }); // whatever is over the glass has grown or gone, and everything on it has moved
  const yOfOne = (n) => cam.screenY(middleOf(n)) - LIFT, half = BAL.feel.tapBox / 2; // one behind the buttons at the thumb would only be half an arrow
  const right = Math.min(cam.w, cam.screenX(WORLD_W)) - EDGE; // it never slides along: it is there, or it is not
  const free = (y) => y < cam.h - half && !(cam.over || []).some((b) => y + half > b.y && y - half < b.y + b.h);
  const list = arrowsNow(state, cam).filter((x) => x.floor >= from && x.floor <= to && !cam.due.has(x.floor) && !cam.done.has(x.floor) && free(yOfOne(x.floor)));
  for (const n of was.at.keys()) if (!list.some((x) => x.floor === n)) was.at.delete(n);
  return list.map((x) => {
    if (!was.at.has(x.floor)) was.at.set(x.floor, cam.time);
    return { kind: 'raise', floor: x.floor, right, y: yOfOne(x.floor), price: x.cost, coils: x.coils, need: x.need, since: was.at.get(x.floor) };
  });
}
/** Has it been there long enough to be what the thumb was going for? */
export const isSteady = (cam, sign) => cam.time - sign.since >= BAL.feel.steadyMs;

/** The arrow and what it costs. Where a bar is not green it is as bright as a button gets, and breathes; anywhere else it is quiet. */
export function drawArrow(ctx, state, cam, s, beat, alpha) {
  const big = (cam.isClose ? 1.15 : 1) * (state.settings.largeText ? 1.12 : 1), px = Math.round(14 * big), h = Math.round(30 * big), loud = !!s.need;
  const face = stamp(`arrow ${s.price} ${s.coils} ${loud} ${px}`, cam.dpr, () => {
    const font = figures(px), pic = px + 5, ink = loud ? '#2c1a18' : CREAM, parts = [[String(s.price), 'scrap'], ...(s.coils ? [[String(s.coils), 'coil']] : [])].filter(([n]) => n !== '0');
    const wide = parts.map(([n]) => Math.ceil(wordsWide(font, n)) + pic + 2), lead = pic + 9, w = lead + wide.reduce((n, x) => n + x + 5, 0) + 3;
    return [w + 4, h + 6, (g, icon) => {
      slab(g, INK, 0, 0, w + 4, h + 6, 12); g.translate(2, 2);
      slab(g, loud ? '#c9822c' : '#5f4a52', 0, 0, w, h + 2, 10); slab(g, loud ? '#f0a53a' : '#43323b', 0, 0, w, h, 10);
      g.fillStyle = loud ? 'rgba(255,248,226,.26)' : 'rgba(255,244,220,.1)'; g.beginPath(); g.roundRect(0, 0, w, h * 0.46, [10, 10, 0, 0]); g.fill();
      if (!loud) { g.strokeStyle = 'rgba(247,192,74,.75)'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(0.8, 0.8, w - 1.6, h - 1.6, 9.4); g.stroke(); }
      icon('arrow', 5, h / 2 - pic / 2 - 1, pic + 2);
      g.font = font; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = ink;
      let x = lead;
      parts.forEach(([n, what], i) => { icon(what, x, h / 2 - pic / 2, pic); g.fillText(n, x + pic + 2, h / 2 + 0.7); x += wide[i] + 5; });
    }];
  });
  if (!face) return;
  const x = s.right - face.w, y = s.y - face.h / 2, k = state.settings.reducedMotion ? 1 : Math.min(1, (cam.time - s.since) / 260);
  if (loud) { ctx.globalAlpha = (0.16 + 0.28 * beat) * alpha * k; slab(ctx, '#ffc45e', x - 4, y - 4, face.w + 8, face.h + 6, 15); ctx.globalAlpha = 1; }
  put(ctx, face, x, y, alpha * k);
  const gx = Math.max(6, (BAL.feel.tapBox - face.w) / 2), gy = Math.max(0, (BAL.feel.tapBox + 4 - face.h) / 2); // a little wider to a thumb than to the eye
  s.box = { x: x - gx, y: y - gy, w: face.w + gx * 2, h: face.h + gy * 2 };
}

const SAID = new Set(['built', 'mended']); // one that is a level better says so on its sign
/** The name of what is just done, big, over the middle of the floor. */
export function drawBanners(ctx, state, cam) {
  for (const n of cam.done.keys()) {
    const room = state.silo.rooms[n], d = showing(cam, n);
    if (!room || d.k >= 1 || !SAID.has(d.kind)) continue;
    const text = d.kind === 'mended' ? 'Good as new' : titleOf(room), px = Math.round(17 * (state.settings.largeText ? 1.12 : 1)), gold = said(state)[n - 1].best;
    const s = stamp(`banner ${text} ${gold} ${px}`, cam.dpr, () => {
      const font = display(px), w = Math.ceil(wordsWide(font, text)) + 34, h = px + 15;
      return [w, h, (g) => {
        slab(g, INK, 0, 0, w, h, 11); slab(g, gold ? '#f0bf4a' : '#fff0cc', 1.6, 1.6, w - 3.2, h - 3.2, 9.6);
        g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.roundRect(3, 3, w - 6, h * 0.36, 8); g.fill();
        g.strokeStyle = withAlpha('#8a4f1c', 0.45); g.lineWidth = 1; g.beginPath(); g.roundRect(4.4, 4.4, w - 8.8, h - 8.8, 7); g.stroke();
        g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#42241c'; g.fillText(text, w / 2, h / 2 + 1);
      }];
    });
    if (!s) return;
    const calm = state.settings.reducedMotion, t = (d.k - BAL.render.works.nameAt) / 0.09, fade = d.k > 0.86 ? (1 - d.k) / 0.14 : 1;
    if (t <= 0 && !calm) continue;
    const size = calm || t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2; // up past its size and back
    put(ctx, s, cam.w / 2 - s.w / 2, cam.screenY(middleOf(n)) - s.h / 2, fade, Math.max(0.05, size));
  }
}
