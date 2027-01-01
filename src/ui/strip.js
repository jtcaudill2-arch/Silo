/**
 * strip.js: a floor as a picture, wall to wall, for the pages that are about
 * floors: the thin strip of it, a window on it with its people at work, and
 * having the silo itself stand where a sheet does not cover it.
 */
import { BAL } from '../config/balance.js';
import * as art from '../render/art.js';
import { drawFigure } from '../render/person.js';
import { lookOf, lookKey } from '../render/look.js';
import { citizenRole } from '../render/roles.js';
import { said } from '../render/said.js';
import { getRoom } from '../data/rooms.js';
import { reckon } from '../sim/reckon.js';
import { el, framed, topSheet } from './kit.js';
import { ui } from './ctx.js';
import { roomPicture } from './pictures.js';
import { drawWreck } from '../render/wrecks.js';
import { mainOf } from '../render/decks.js';

const R = BAL.render, WIDE = R.floorWidth, HIGH = R.roomHeight;

/** Paints a picture when it first comes into sight: a long list shows eight of them. */
const paints = new WeakMap();
const watch = globalThis.IntersectionObserver ? new IntersectionObserver((list) => { for (const { target, isIntersecting } of list) if (isIntersecting) { watch.unobserve(target); target.append(paints.get(target)()); } }, { rootMargin: '120px' }) : null;
function whenSeen(make) {
  if (!watch) return make();
  const at = el('i');
  paints.set(at, make); watch.observe(at);
  return at;
}

/** The whole of a place, as thin as it is in the silo. */
export const strip = (type, { rank = 1, dark = false, w = 390 } = {}) => framed(`strip ${type} ${rank} ${dark} ${w}`, 'whole', () => whenSeen(() => roomPicture(type, { w, h: Math.round((w * HIGH) / WIDE), level: rank, dark })));

/** The number of a floor, on the colour it has in the silo and on the strip beside it. */
export const plate = (n) => el('i.lvl', { style: { backgroundColor: said(ui.state)[n - 1].colour } }, String(n));

/** Everybody who would be found on a floor: who works there, who lives there, and at a place to go to, some of those who live near it. */
function peopleOn(state, room) {
  const at = room.staff.map((id) => state.people[id]).filter((p) => p && !p.out && !p.hurt), r = reckon(state);
  if (room.type === 'residences') return { posts: [], spots: r.living.get(room.id) || [] };
  const near = getRoom(room.type).meet ? r.homes.filter((h) => r.reaching(h.floor)[room.type] === room).flatMap((h) => r.living.get(h.id)) : [];
  return { posts: at, spots: near.filter((p) => !at.includes(p)) };
}

const TURN = 80, REST = 0.12; // seconds from one wall to the other and back, and the share of it spent looking at each
let seen = null; // {floor, began}: drawn again, it goes on from where it was

/** Where the window is on its way from wall to wall, from 0 to 1. */
const slide = (t) => { const k = Math.abs(((t / TURN) % 1) * 2 - 1), u = Math.max(0, Math.min(1, (1 - k - REST) / (1 - 2 * REST))); return u * u * (3 - 2 * u); };

/**
 * A window on a place, close by: it slides slowly from wall to wall, and whoever
 * is there is doing what they do. It stops when it is no longer on the page.
 */
export function windowOn(state, room, { h = 112, rank = room.rank, dark = false } = {}) {
  const { posts, spots } = dark ? { posts: [], spots: [] } : peopleOn(state, room), marks = art.roomMarks(room.type, rank);
  const stand = (list, kind) => { const at = marks.filter((m) => m.k === kind); return list.slice(0, at.length).map((p, i) => ({ look: lookOf(p), role: citizenRole(p, kind === 'post' ? room.type : null), at: at[Math.floor((i * at.length) / Math.min(list.length, at.length))] })); };
  const who = [...stand(posts, 'post'), ...stand(spots, 'spot')], key = `window ${room.floor} ${room.type} ${rank} ${dark} ${!!room.wrecked} ${h} ${marks.length} ${[...posts, ...spots.slice(0, 14)].map(lookKey).join()}`;
  return framed(key, 'window', () => {
    const w = 390, c = document.createElement('canvas'), k = Math.min(3, globalThis.devicePixelRatio || 1), s = h / HIGH, still = !!state.settings.reducedMotion;
    c.width = w * k; c.height = h * k; c.dataset.part = '1'; // one that has stopped is not hung again
    if (seen?.floor !== room.floor) seen = { floor: room.floor, began: performance.now() };
    const ctx = c.getContext('2d'), { began } = seen;
    let last = -100;
    const paint = (now) => {
      const t = still ? 0 : (now - began) / 1000, whole = art.roomPic(room.type, rank, dark), p = whole || art.standIn(room.type, rank, dark, false);
      ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#2c2429'; ctx.fillRect(0, 0, w, h);
      if (!p) return false;
      ctx.translate(-slide(t) * (WIDE * s - w), 0); ctx.scale(s, s);
      ctx.drawImage(p.bg, 0, 0, WIDE, HIGH);
      for (const [i, x] of who.entries()) { ctx.save(); ctx.translate(x.at.x, x.at.y); drawFigure(ctx, { look: x.look, role: x.role, action: x.at.a, flip: !!x.at.f, t: t + i * 1.7, seed: i, size: R.personHeight * x.at.s }); ctx.restore(); }
      if (p.fg) ctx.drawImage(p.fg, ...p.at);
      if (room.wrecked) drawWreck(ctx, mainOf(room.floor), 0, 5); // the boards and the cracks that are there in the silo
      return !!whole;
    };
    const go = (now) => {
      if (!c.isConnected) return;
      let done = false;
      if (now - last > 30) { last = now; done = paint(now); }
      if (!(still && done)) requestAnimationFrame(go);
    };
    paint(performance.now()); requestAnimationFrame(go);
    return c;
  });
}

/** Have floor `n` in the middle of whatever the sheet leaves of the silo. `whole`: from far enough back to see it from wall to wall. */
export function above(n, { whole = false } = {}) {
  const r = ui.renderer, glass = r.canvas.getBoundingClientRect(), left = globalThis.innerHeight - (topSheet()?.node.offsetHeight || 0) - glass.top;
  const at = left < 60 ? BAL.feel.focusAt : Math.min(0.5, left / 2 / Math.max(1, glass.height)); // under a sheet that hides it all it waits where it will be looked for
  if (whole) r.stepBackTo(n, at); else r.focusFloor(n, false, at);
}
