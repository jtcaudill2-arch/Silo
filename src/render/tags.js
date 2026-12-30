/**
 * tags.js: what is written on the levels, to be read and not pressed.
 *
 *   on the left    the number of the level, on the colour of the place, and its name,
 *                  with a gold chevron if it has been made better and two if it is the best
 *   on the right   the one thing worth saying about it: said.js decides
 *   in the middle  for a moment, the name of something just finished
 *
 * One size on the glass however far back the player stands, and a size up close by.
 * They keep out from under whatever the page lays over the silo (`cam.over`).
 */
import { BAL } from '../config/balance.js';
import { FONTS, FLOOR_H, WORLD_W } from './canvas.js';
import { roomProgress, digProgress } from './lit.js';
import { stamp, put, wordsWide } from './stamps.js';
import { showing } from './works.js';
import { said } from './said.js';
import { mix, withAlpha } from './colour.js';
import { titleOf } from '../data/rooms.js';
import { berths } from './floors.js';

const INK = '#1d1218', CREAM = '#fbeed2', EDGE = 4;
const PLATE = 'rgba(26,16,22,.8)';
const TONES = { dark: '#8f2f28', thief: '#8f2f28', beds: '#8f2f28', asleep: '#2f6c86' }; // the rest are on the plain plate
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

/** The number of a level, and its name. */
function tagStamp(cam, one, px) {
  return stamp(`tag ${one.n} ${one.short} ${one.rank} ${one.colour} ${one.grand} ${one.unlit} ${px}`, cam.dpr, () => {
    const h = tagHigh(px), font = display(px), num = figures(px), text = one.short ? cut(one.short, font, cam.w * 0.44) : '';
    const nw = Math.max(h, Math.ceil(wordsWide(num, String(one.n)) + 9)), long = Math.ceil(wordsWide(font, text)), w = nw + (text ? long + 12 + (one.rank > 1 ? px * 0.64 + 6 : 0) : 0);
    return [w, h, (g) => {
      if (one.grand) { // a plaque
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
      g.fillStyle = one.grand ? '#4a2a10' : one.shut && !text ? '#cbb9a8' : '#24151a'; g.fillText(String(one.n), nw / 2, h / 2 + 0.7);
      if (!text) return;
      g.textAlign = 'left'; g.font = font; g.fillStyle = one.grand ? '#4a2a10' : one.unlit || one.shut ? '#cdbfb0' : CREAM;
      g.fillText(text, nw + 5, h / 2 + 0.6);
      const r = px * 0.32, x = nw + 11 + long, gap = one.rank > 3 ? 3.7 : 4.4, top = h / 2 - 1.4 - ((one.rank - 2) * gap) / 2;
      g.strokeStyle = one.unlit ? '#a98a4c' : '#ffc64f'; g.lineWidth = 2.1; g.lineCap = g.lineJoin = 'round';
      for (let i = 0; i < one.rank - 1; i++) { g.beginPath(); g.moveTo(x, top + i * gap + r); g.lineTo(x + r, top + i * gap); g.lineTo(x + r * 2, top + i * gap + r); g.stroke(); }
    }];
  });
}

/**
 * Where the name of a level goes, down the glass: its upper left corner. That of
 * the Gate is over it, on the concrete the silo is shut with, so that it is not
 * in front of the big door; and comes down with the top of the glass when that is lower.
 */
function nameAt(cam, n, h) {
  const y = cam.screenY((n - 1) * FLOOR_H);
  return n > 1 ? y + EDGE + 1 : Math.max(y - h + 1, Math.min(y + EDGE + 1, 2));
}
/** Only the name of level n, for when something else is going on. */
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

/** What of the glass, from the left, is under the names of levels between these two heights. */
export function nameEdge(state, cam, y0, y1) {
  const px = lettering(state, cam), h = tagHigh(px), left = Math.max(0, cam.screenX(0)) + EDGE, first = Math.max(1, Math.floor((cam.camY + y0 / cam.scale) / FLOOR_H)), all = said(state);
  let edge = 0;
  for (let n = first; n <= first + 3 && all[n - 1]; n++) { const y = nameAt(cam, n, h); if (y < y1 && y + h > y0) edge = Math.max(edge, left + tagStamp(cam, all[n - 1], px).w + 3); }
  return edge;
}

/** Is there nothing written on level n above this x on the glass? Something `half` as wide would go there. */
export function clearOfSigns(state, cam, n, x, half) {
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

/** Where the right-hand signs of a level end. They slide in from under a face at the edge. `button`: there is one to press, half way down it. */
export function rightEdge(cam, n, button = false) {
  const y0 = cam.screenY((n - 1) * FLOOR_H) + EDGE, y1 = button ? cam.screenY((n - 0.5) * FLOOR_H) + PLUS : y0 + 18;
  let right = Math.min(cam.w, cam.screenX(WORLD_W)) - EDGE - BAL.render.plan.sidePx * (cam._plan?.side || 0) * (cam._plan?.k || 0);
  for (const b of overAt(cam, 'right')) right -= Math.max(0, right - b.x + EDGE) * under(b, y0, y1);
  return right;
}
export const PLUS = 14; // half of it, css pixels, from far off

const faces = new WeakMap(); // camera -> level -> {face, at}: how its Homes looked last, and since when
/** The sign gives a small jump when it has become another place to live. */
function turned(state, cam, n, face) {
  if (!faces.has(cam)) faces.set(cam, new Map());
  const seen = faces.get(cam), had = seen.get(n);
  if (had?.face !== face) seen.set(n, { face, at: had ? cam.time : -1e9 });
  const k = (cam.time - seen.get(n).at) / 700;
  return k >= 1 || state.settings.reducedMotion ? 1 : 1 + 0.35 * Math.sin(Math.PI * k);
}

/** Every level on the glass. `quiet`: how far the notes have stepped back for a plan, 0 to 1. */
export function drawTags(ctx, state, cam, quiet = 0) {
  const px = lettering(state, cam), h = tagHigh(px), all = said(state), { from, to } = cam.visibleFloorRange(), left = Math.max(0, cam.screenX(0)) + EDGE, dig = state.silo.digging;
  for (let n = from; n <= to; n++) {
    const one = all[n - 1], y = cam.screenY((n - 1) * FLOOR_H) + EDGE + 1;
    if (!one || y > cam.h + h || y < -h - 40) continue;
    const top = nameAt(cam, n, h), seen = overAt(cam, 'left').reduce((k, b) => k * (1 - under(b, top, top + h)), 1);
    const digging = dig && n >= dig.floor && n <= dig.to, fresh = showing(cam, n), named = SAID.has(fresh?.kind) ? Math.max(0, Math.min(1, fresh.k * 6 - 4.6)) : 1; // it is up in large letters first
    const hop = fresh?.kind === 'raised' && !state.settings.reducedMotion ? 1 + 0.22 * Math.sin(Math.PI * Math.min(1, fresh.k * 3)) : 1, tag = tagStamp(cam, one, px);
    put(ctx, tag, left - (tag.w * (1 - hop)) / 2, top, (one.shut && !digging ? 0.55 : 1) * named * seen, hop);
    const { note } = one, fade = note?.kind === 'homes' ? 1 : 1 - 0.75 * quiet;
    const plus = one.empty || (digging && !one.name);
    let right = rightEdge(cam, n, plus) - (plus ? PLUS * 2 + 8 : 0);
    if (digging) { if (n === dig.floor) drawBar(ctx, cam, right, y, px, digProgress(state)); continue; } // they all open at once
    if (one.asleep) {
      // Over their berths, when those are on the glass.
      const s = noteStamp(cam, { kind: 'asleep', text: `${one.asleep} asleep`, icon: 'sleep' }, px), b = berths(state.silo.floors[n - 1]);
      put(ctx, s, Math.max(left, Math.min(right - s.w, cam.screenX((b.x0 + b.x1) / 2) - s.w / 2)), y, 1 - 0.75 * quiet);
      right = Math.min(right, cam.screenX((b.x0 + b.x1) / 2) - s.w / 2) - 4;
    }
    if (!note || note.kind === 'mend' || note.kind === 'clear') continue; // those are to be pressed: signs.js
    if (cam._plan?.marks.has(n)) continue; // it has more to say just now: plan.js
    if (note.kind === 'work') { drawBar(ctx, cam, right, y, px, roomProgress(state, state.silo.rooms[n])); continue; }
    const s = noteStamp(cam, note, px);
    if (s) put(ctx, s, right - s.w, y, fade, note.face ? turned(state, cam, n, note.face) : 1);
  }
}

const SAID = new Set(['built', 'mended', 'grand']);
/** The name of what is just done, big, over the middle of the level. */
export function drawBanners(ctx, state, cam) {
  for (const n of cam.done.keys()) {
    const room = state.silo.rooms[n], d = showing(cam, n);
    if (!room || d.k >= 1 || !SAID.has(d.kind)) continue;
    const text = d.kind === 'mended' ? 'Good as new' : titleOf(room), px = Math.round(17 * (state.settings.largeText ? 1.12 : 1)), gold = d.kind === 'grand' || room.grand;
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
    put(ctx, s, cam.w / 2 - s.w / 2, cam.screenY((n - 0.5) * FLOOR_H) - s.h / 2, fade, Math.max(0.05, size));
  }
}
