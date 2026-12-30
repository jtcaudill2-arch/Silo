/**
 * gateHall.js: what stands in the hall behind the big door on level 1.
 *
 * On the three rings: a Turret whose head looks about, a Trap, Sandbags, a Watch
 * post with its lamp, whole or broken, or being put up, or whole with a tape
 * across while something else is made for its place; and on an empty ring that
 * could be used a little light, so that the eye finds it. The big door, while it
 * stands open for somebody. On the wall: a banner of every silo that was beaten.
 * tools/art3d/defences.py made the pictures, all of them facing left, twelve dots
 * to a world unit.
 *
 * All of it is a picture of sim/gate.js and decides nothing. `y` is always the
 * top of the picture of the level.
 */
import { BAL } from '../config/balance.js';
import { spotsOf, spotPrice } from '../sim/gate.js';
import { raidToday } from '../sim/raids.js';
import { SILOS } from '../data/silos.js';
import { shiftFraction } from './lit.js';
import { atHatch } from './citizens.js';
import { walkNow } from './walk.js';
import { hourNow } from './scene.js';
import { shine, puff } from './life.js';
import { isFar } from './floors.js';
import { drawBanner } from './banners.js';
import { stamp } from './stamps.js';
import { RINGS } from './spots.js';
import * as art from './art.js';

const FOOT = 43.4, FLOOR = 41.7; // where the bottom of a picture goes, and the ring itself, down from the top of the level's picture
const SIZE = { turret: [30, 26], trap: [40, 10], bags: [40, 16], watch: [24, 34] };
/** What people walk past the front of. The other two lie nearer the glass than the wall, and are drawn over whoever is behind them. */
const TALL = new Set(['turret', 'watch']);
const HEAD = [15, 11.2]; // what a Turret's head turns about, from the top left of its picture
const LAMP = [9.2, 8.4], LENS = [13.3, 8.6]; // the lamp of the Watch post, and the eye of the Turret
const DARK = 'rgba(13,18,42,.68)', BURNT = 'rgba(30,16,22,.52)';

/** Has anybody heard why something should stand here? They have been told, there is something here already, or raiders have been. Until then a ring is only paint. */
const wished = (state) => !!state.guide?.done && !!(state.raids.coming || state.raids.count || state.met.spots || state.met.spot);
/** The empty rings something could go on now, for signs.js. */
export const wishes = (state) => (wished(state) && spotPrice(state) <= state.stores.scrap ? spotsOf(state).filter((x) => x.open && !x.what).map((x) => x.n) : []);

/** `part`: 'back' before the people, 'front' after them. `dark`: the lamps are out. */
export function drawStands(ctx, state, cam, y, part, dark) {
  const t = state.settings.reducedMotion ? 0 : cam.time * 0.001, all = spotsOf(state), back = part === 'back', alarm = !!raidToday(state);
  if (back) swing(ctx, state, cam, y, dark);
  if (back) hangBanners(ctx, state, cam, y, dark ? 0 : t, dark);
  for (const x of all) {
    if (!x.open) continue;
    if (!x.what) { if (back && !dark && wished(state)) ring(ctx, RINGS[x.n], y, t); continue; }
    if (TALL.has(x.what) !== back) continue;
    ctx.save(); ctx.translate(RINGS[x.n], y + FOOT);
    if (x.n === 0) ctx.scale(-1, 1); // the first one stands on the other side of the door, and turns to face it
    if (x.building) site(ctx, state, cam, x.what, t, dark);
    else if (x.broken) broken(ctx, cam, x.what, t, dark);
    else whole(ctx, cam, x.what, t + x.n * 2.3, dark, alarm);
    if (x.next) tape(ctx, SIZE[x.what][0] / 2 + 1.5); // it stays, and does its work, until what is to take its place is ready
    ctx.restore();
  }
}

/** The hole behind the big door, in the picture of the level, and the seconds it takes to swing. */
export const HOLE = { x: 96.2, y: 22.3, r: 16.9 };
const SWINGS = 0.4;
/** The big door opens for whoever goes out or comes home, and for raiders, and shuts behind the last of them. How far it is lives on the camera. */
function swing(ctx, state, cam, y, dark) {
  if (!cam.crowd) return;
  const door = (cam.hall ||= { k: 0, at: cam.time }), by = state.settings.reducedMotion ? 1 : Math.min(1, Math.max(0, cam.time - door.at) / 1000 / SWINGS);
  door.k = atHatch(cam) || walkNow() ? Math.min(1, door.k + by) : Math.max(0, door.k - by); door.at = cam.time;
  if (door.k > 0) openHall(ctx, state, cam, y, door.k * door.k * (3 - 2 * door.k), dark);
}
/** The big door pushed back on its hinge, `k` from 0, shut, to 1, and the ground and the sky outside where it was. */
export function openHall(ctx, state, cam, y, k = 1, dark = false) {
  const { x, r } = HOLE, cy = y + HOLE.y, p = art.roomPic('airlock', Math.min(4, state.silo.rooms[1]?.rank || 1), dark, !!cam.grid?.whole);
  ctx.save(); ctx.beginPath(); ctx.arc(x, cy, r, 0, 7); ctx.clip();
  const h = hourNow(state), g = ctx.createLinearGradient(0, cy - r, 0, cy + r);
  h.sky.forEach((c, i) => g.addColorStop((i / (h.sky.length - 1)) * 0.6, c)); g.addColorStop(0.61, '#a5754f'); g.addColorStop(1, '#6b4838');
  ctx.fillStyle = g; ctx.fillRect(x - r, cy - r, r * 2, r * 2);
  ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = h.on; ctx.fillRect(x - r, cy + r * 0.22, r * 2, r); ctx.globalCompositeOperation = 'source-over'; // the ground out there is lit as the ground above is
  const deep = ctx.createRadialGradient(x + 2, cy, r * 0.7, x, cy, r); deep.addColorStop(0, 'rgba(26,16,22,0)'); deep.addColorStop(1, 'rgba(26,16,22,.75)'); ctx.fillStyle = deep; ctx.fillRect(x - r, cy - r, r * 2, r * 2); // how thick the wall is
  ctx.restore();
  if (p?.bg) { // the leaf itself, at the end seen nearly from its edge
    const s = p.bg.width / BAL.render.floorWidth, w = r * 2 * (1 - 0.78 * k);
    ctx.save(); ctx.beginPath(); ctx.ellipse(x - r + w / 2, cy, w / 2, r, 0, 0, 7); ctx.clip();
    ctx.drawImage(p.bg, (x - r) * s, 0, r * 2 * s, p.bg.height, x - r, y, w, BAL.render.roomHeight);
    ctx.fillStyle = `rgba(20,10,20,${0.4 * k})`; ctx.fillRect(x - r, y, w, BAL.render.roomHeight); ctx.restore();
    ctx.strokeStyle = '#2b1a24'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.ellipse(x - r + w / 2, cy, w / 2, r, 0, 0, 7); ctx.stroke();
  }
  shine(ctx, x + 10, y + FLOOR, 30 * k, h.sky.at(-1), 0.35 * k, 6);
}

/** A picture that fits the glass, and its size. */
function lay(ctx, cam, name, what, wash = '') {
  const [w, h] = SIZE[what], p = art.fitted(name, w, h, isFar(cam) ? cam.scale * (cam.dpr || 1) : 12, wash);
  if (p) ctx.drawImage(p, -w / 2, -h, w, h);
  return !!p;
}

function whole(ctx, cam, what, t, dark, alarm) {
  const [w, h] = SIZE[what], wash = dark ? DARK : '', at = ([x, y]) => [x - w / 2, y - h];
  if (what !== 'turret') {
    lay(ctx, cam, what, what, wash);
    if (dark) return;
    if (what === 'watch') { const [x, y] = at(LAMP), k = 0.85 + 0.15 * Math.sin(t * 1.9); shine(ctx, x, y, 13, alarm ? '#ff8a4a' : '#ffd890', 0.62 * k); shine(ctx, x, y + 9, 15, '#ffd890', 0.26 * k, 12); }
    if (what === 'trap') for (const x of [2.4, 37.6]) { const on = !t || Math.sin(t * 2.4 + x) > (alarm ? -0.2 : 0.5); if (on) shine(ctx, x - w / 2, 3 - h, 4.4, '#ff5a44', 0.7); }
    return;
  }
  // The head looks from one side of the door to the other, and rests at each. With somebody outside it does not rest.
  const q = t * (alarm ? 1.5 : 0.62), swing = Math.max(-1, Math.min(1, Math.sin(q) * 1.7)), turn = t ? swing * 0.13 - 0.02 : 0;
  if (!lay(ctx, cam, 'turret_base', 'turret', wash)) return;
  const [hx, hy] = at(HEAD);
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(turn); ctx.translate(-hx, -hy);
  if (!dark) beam(ctx, at(LENS), alarm);
  lay(ctx, cam, 'turret_head', 'turret', wash);
  if (!dark) { const [x, y] = at(LENS); shine(ctx, x, y, 5.6, alarm ? '#ffb060' : '#ffe08a', 0.55); }
  ctx.restore();
}
/** What it is looking at. Only a breath of light: one inside the other, so that it is brightest in the middle and has no hard edge. */
function beam(ctx, [x, y], alarm) {
  const g = ctx.createLinearGradient(x, 0, x - 44, 0); g.addColorStop(0, alarm ? 'rgba(255,190,110,.12)' : 'rgba(255,232,160,.075)'); g.addColorStop(1, 'rgba(255,232,160,0)');
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g;
  for (const q of [1.15, 0.9, 0.65, 0.4]) { ctx.beginPath(); ctx.moveTo(x, y - q); ctx.lineTo(x - 44, y - 10 * q); ctx.lineTo(x - 44, y + 12 * q); ctx.lineTo(x, y + q); ctx.fill(); }
  ctx.globalCompositeOperation = 'source-over';
}

/** Knocked over, burnt, and still smoking. */
function broken(ctx, cam, what, t, dark) {
  const wash = dark ? DARK : BURNT, [w, h] = SIZE[what];
  ctx.save();
  if (what === 'turret') {
    ctx.save(); ctx.translate(8, 0); ctx.rotate(0.14); ctx.translate(-8, 0); lay(ctx, cam, 'turret_base', what, wash); ctx.restore();
    const hx = HEAD[0] - w / 2, hy = HEAD[1] - h; ctx.translate(hx + 2.4, hy + 3); ctx.rotate(-0.62); ctx.translate(-hx, -hy); lay(ctx, cam, 'turret_head', what, wash); // its head hangs
  } else {
    if (what === 'bags') { ctx.scale(1.06, 0.62); ctx.rotate(0.05); } else { const foot = what === 'watch' ? 9 : -17; ctx.translate(foot, 0); ctx.rotate(what === 'watch' ? 0.2 : -0.15); ctx.translate(-foot, 0); }
    lay(ctx, cam, what, what, wash);
  }
  ctx.restore();
  if (what === 'bags') return; // sand does not burn
  const from = what === 'trap' ? -6 : -h * 0.62;
  for (let i = 0; i < 4; i++) { const k = t ? (t * 0.22 + i / 4) % 1 : (i + 0.5) / 4; puff(ctx, Math.sin(i * 2.1 + k * 3) * 2.4 + k * 4, from - k * 15, 2.4 + k * 5.6, '#40353f', 0.5 * Math.sin(k * Math.PI)); }
  if (t && !dark && (t * 0.7) % 1 < 0.07) shine(ctx, w * 0.12, from + 2, 5, '#ffdf9a', 0.9);
}

/** Not there until the morning: as much of it as they have got to, the rest of it faintly, and a tape across. */
function site(ctx, state, cam, what, t, dark) {
  const [w, h] = SIZE[what], k = Math.max(0.2, 0.15 + 0.8 * ((state.clock.shift + shiftFraction(state)) / 4)), wash = dark ? DARK : '';
  ctx.globalAlpha = 0.36; lay(ctx, cam, what, what, wash); ctx.globalAlpha = 1;
  ctx.save(); ctx.beginPath(); ctx.rect(-w, -h * k, w * 2, h * k + 2); ctx.clip(); lay(ctx, cam, what, what, wash); ctx.restore();
  if (t && !dark) { const n = Math.floor(t * 1.1), a = (t * 1.1) % 1; if (n % 3 && a < 0.5) shine(ctx, (((n * 37) % 100) / 100 - 0.5) * w * 0.7, -h * k, 5 + 4 * Math.sin(a * 40), '#bfe4ff', 0.8 * (1 - a * 2)); } // somebody is at it with a torch
  tape(ctx, w / 2 + 1.5);
}
function tape(ctx, half) {
  for (const x of [-half, half]) { ctx.fillStyle = '#2b1a24'; ctx.fillRect(x - 1.1, -9.4, 2.2, 10); ctx.fillStyle = '#e2742f'; ctx.fillRect(x - 0.6, -9, 1.2, 9); }
  ctx.fillStyle = '#2b1a24'; ctx.fillRect(-half, -7.6, half * 2, 2.8); ctx.fillStyle = '#f0b53c'; ctx.fillRect(-half, -7.1, half * 2, 1.8);
  ctx.save(); ctx.beginPath(); ctx.rect(-half, -7.1, half * 2, 1.8); ctx.clip(); ctx.strokeStyle = '#2b1a24'; ctx.lineWidth = 1.3; ctx.beginPath();
  for (let x = -half; x < half + 3; x += 3.4) { ctx.moveTo(x, -5); ctx.lineTo(x + 2.2, -7.4); }
  ctx.stroke(); ctx.restore();
}

/** Room for something: the painted ring catches the light. */
function ring(ctx, x, y, t) {
  const k = t ? 0.5 + 0.5 * Math.sin(t * 2.1 + x) : 0.7;
  shine(ctx, x, y + FLOOR, 19, '#ffc85a', 0.3 + 0.3 * k, 6);
  ctx.strokeStyle = `rgba(255,214,120,${0.45 + 0.45 * k})`; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.ellipse(x, y + FLOOR, 12.4, 1.5, 0, 0, 7); ctx.stroke();
}

// ------------------------------------------------------------- the banners ---

/** Where they hang, [x, down from the ceiling]: first beside the door, then the other half. All of them clear of the lamps, the round window, the word WELCOME and the guard's sign, so the last three hang lower. */
export const HOOKS = [134, 151, 273, 282.5, 292, 362, 373, 254, 331.5, 26, 344.5, 49, [361, 16], [255, 16], [26, 16]].map((h) => (Array.isArray(h) ? h : [h, 1.2]));
export const CLOTH = [9.4, 13.6];
/** On the page of the Gate its name lies over the wall to the left of this, and the button that shuts it to the right. */
const BARE = [100, 140];
/** Silos who have lost to us: at our Gate, or at their own door. In the order the Radio Room knows them, so that each keeps its hook. */
const beaten = (state) => SILOS.filter(({ id }) => { const m = state.silos[id]; return m && (m.beaten || m.wins || m.taken); });
/** From far off each is one picture that swings on its hook: painting fifteen of them line by line was a tenth of a frame. Close by it is cloth. */
function hangBanners(ctx, state, cam, y, t, dark) {
  const [w, h] = CLOTH, page = cam.camX == null, half = cam.w / cam.scale / 2 + w;
  beaten(state).slice(0, HOOKS.length).forEach(({ id }, i) => {
    const [x, down] = HOOKS[i], top = y + down;
    if (page ? x < BARE[0] || x > BARE[1] : Math.abs(x - cam.camX) > half) return;
    ctx.fillStyle = '#2b1a24'; ctx.fillRect(x - w / 2 - 0.8, top - 0.8, w + 1.6, 1.2);
    if (dark) ctx.globalAlpha = 0.34;
    const flag = cam.isClose ? null : stamp(`banner ${id}`, Math.ceil(cam.scale * (cam.dpr || 1)), () => [w + 2, h + 1, (g) => drawBanner(g, id, 1, 0, w, h)]);
    if (flag) { ctx.save(); ctx.transform(1, 0, t ? 0.05 * Math.sin(t * 1.5 + i * 1.7) + 0.02 * Math.sin(t * 2.6 + i) : 0, 1, x - w / 2 - 1, top); ctx.drawImage(flag.c, -1 / flag.dpr, -1 / flag.dpr, flag.c.width / flag.dpr, flag.c.height / flag.dpr); ctx.restore(); }
    else drawBanner(ctx, id, x - w / 2, top, w, h, t && t + i * 1.7);
    ctx.globalAlpha = 1;
  });
}

// --------------------------------------------------------- with no power ---

let night = null;
/**
 * There is one dark picture of the hall, and the door in it is the first one. So
 * a better door makes its own: the picture of its rank with nothing but the blue
 * of the emergency lamps on it. In the shape art.js gives.
 */
export function darkHall(rank, small) {
  const p = rank > 1 && typeof document !== 'undefined' ? art.roomPic('airlock', rank, false, small) : null;
  if (!p) return null;
  if (night?.from === p) return night.made;
  const wash = (img) => {
    if (!img) return null;
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = '#26395e'; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(8,10,26,.34)'; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(img, 0, 0); // back to its own outline
    return c;
  };
  if (night) for (const c of [night.made.bg, night.made.fg]) if (c) c.width = c.height = 0;
  night = { from: p, made: { ...p, bg: wash(p.bg), fg: wash(p.fg), marks: [] } };
  return night.made;
}
