/**
 * pictures.js - the silo's own pictures, for the menus.
 *
 * Each returns a canvas sized for the screen it is on. A picture that has not
 * arrived yet draws itself in when it does. All are decorative: whatever they
 * show is also said in words beside them.
 */
import { BAL } from '../config/balance.js';
import * as art from '../render/art.js';
import { drawFigure, INK } from '../render/person.js';
import { drawCreature, drawAnimal, CREATURES } from '../render/creatures.js';
import { foeLook, drawFoe } from '../render/foes.js';
import { DOGS } from '../render/pets.js';
import { lookOf } from '../render/look.js';
import { drawBanner } from '../render/banners.js';
import { getTreasure, gunOf, GEAR } from '../data/treasures.js';
import { ENEMIES, kindOf } from '../data/enemies.js';

const dpr = () => Math.min(3, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);

/**
 * A canvas `w` x `h` CSS pixels. `draw(ctx, w, h)` says false until it has the
 * pictures it wants, and is called again as they arrive. Until then the canvas
 * is marked `data-part`, and once it has left the page it stops asking.
 */
export function canvas(w, h, cls, draw) {
  const c = document.createElement('canvas'), k = dpr();
  c.width = Math.round(w * k); c.height = Math.round(h * k); c.style.width = `${w}px`; c.style.height = `${h}px`;
  c.className = cls || ''; c.setAttribute('aria-hidden', 'true');
  const ctx = c.getContext('2d');
  const go = () => {
    if (!ctx) return true; // no page to draw on
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, w, h); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    return draw(ctx, w, h) !== false;
  };
  if (!go()) {
    let hung = false;
    c.dataset.part = '1';
    const off = art.onArt(() => {
      hung ||= c.isConnected;
      if (hung && !c.isConnected) { off(); return; }
      if (go()) { off(); delete c.dataset.part; }
    });
  }
  return c;
}

/** What says best which place it is: how far across the floor that is, for a picture too narrow to show all of it. */
const FACE = {
  airlock: 97, residences: 48, hydroponics: 68, water_reclaimer: 61, generator_hall: 66, recycling: 64, barracks: 92,
  cafeteria: 72, clinic: 114, schoolhouse: 88, park: 86, market: 106, music_hall: 98, radio_room: 97, empty: 70,
  armory: 98, sheriff: 146, pool: 304, orchard: 146, laboratory: 285, station: 126,
};

/** A place: all of it if the box is as long and thin as a storey is, and otherwise its best part, from the floor up. */
export function roomPicture(type, { w = 160, h = 110, level = 1, dark = false, cls = '' } = {}) {
  return canvas(w, h, cls, (ctx) => {
    const whole = art.roomPic(type, level, dark), p = whole || art.standIn(type, level, dark, false), { floorWidth: WIDE, roomHeight: HIGH } = BAL.render;
    if (!p) { ctx.fillStyle = '#2c2429'; ctx.fillRect(0, 0, w, h); return false; }
    const k = Math.max(w / WIDE, h / HIGH); // css pixels to a world unit
    ctx.save(); ctx.translate(Math.min(0, Math.max(w - WIDE * k, w / 2 - (FACE[type] ?? WIDE / 2) * k)), h - HIGH * k); ctx.scale(k, k);
    ctx.drawImage(p.bg, 0, 0, WIDE, HIGH);
    if (p.fg) ctx.drawImage(p.fg, ...p.at);
    ctx.restore();
    return !!whole;
  });
}

// ------------------------------------------------------------- who comes ---
/** One of them: `kind` is an enemy of data/enemies.js, a creature, or a role somebody is dressed as. With `silo` they wear its colour. */
export function threatPicture(kind, { size = 64, seed = 1, flip = false, silo = null, cls = '' } = {}) {
  return canvas(size, size, cls, (ctx) => {
    const foe = kind === 'broodmother' ? { beast: kind } : ENEMIES[kind] ? foeLook(kind, seed, { silo }) : CREATURES[kind] ? { beast: kind } : { look: lookOf({ portraitSeed: seed * 7919, age: 32, gender: seed % 2 ? 'f' : 'm' }), role: kind, big: 1 };
    ctx.translate(size / 2, size * 0.94);
    if (foe.beast) { const { w, h } = CREATURES[foe.beast]; drawCreature(ctx, foe.beast, { size: (size * 0.86) / Math.max(w, h, 1), seed, t: seed, flip }); } else drawFigure(ctx, { ...foe, action: 'idle', t: seed, seed, size: size * (0.74 + (foe.big - 1) * 0.1), flip });
  });
}

/** How they come, seen at once: Many are a crowd of small ones, Tough a big pair. */
export function foesPicture(enemy, { w = 92, h = 60, silo = null, cls = '' } = {}) {
  return canvas(w, h, cls, (ctx) => {
    const tough = kindOf(enemy) === 'tough', beasts = foeLook(enemy, 0).beast, wide = beasts ? CREATURES[beasts].w : 1, size = beasts ? Math.min(h * (tough ? 0.92 : 0.8) / CREATURES[beasts].h, w * (tough ? 0.8 : 0.6) / wide) : h * (tough ? 0.67 : 0.62);
    const row = tough ? (beasts && wide > 1.4 ? [[0.5, 0]] : [[0.3, -0.03], [0.7, 0]]) : wide > 1.4 ? [[0.38, -0.4], [0.64, -0.27], [0.35, -0.14], [0.61, -0.01]] : [[0.24, -0.11], [0.5, -0.13], [0.76, -0.11], [0.36, 0], [0.64, 0]];
    for (const [i, [x, y]] of row.entries()) { ctx.save(); ctx.translate(w * x, h * (0.95 + y)); drawFoe(ctx, enemy, i, { silo, size, t: 2.2 + i * 0.7, seed: i, action: beasts ? 'idle' : i % 2 ? 'fight' : 'guard' }); ctx.restore(); }
  });
}

/** The least room between two of a squad, by how tall they are drawn: any closer, and nobody but the last has a face. */
const ELBOWS = 0.37;
/** A squad, side by side, with what they carry: as many of them as there is room for. `who`: people, or their ids. `gun`: a set, or null for pipe guns. `wear`: as gearOf's `shown`. */
export function squadPicture(state, who, { w = 300, h = 64, gun = null, wear = null, cls = '' } = {}) {
  const size = h * 0.78, all = (who || []).map((p) => (typeof p === 'object' ? p : state?.people[p])).filter(Boolean), list = all.slice(0, Math.max(1, Math.floor((w - size * 0.7) / (size * ELBOWS)) + 1));
  return canvas(w, h, cls, (ctx) => {
    if (!list.length) return;
    const gap = Math.min(size * 0.74, (w - size * 0.7) / Math.max(1, list.length - 1 || 1)), x0 = w / 2 - (gap * (list.length - 1)) / 2;
    list.forEach((p, i) => { ctx.save(); ctx.translate(x0 + i * gap - size * 0.05, h * (0.96 - (i % 2) * 0.03)); drawFigure(ctx, { look: lookOf(p), role: 'militia', action: 'guard', t: 1.1 + i * 0.83, seed: p.id ?? i, size, gun: gunOf(gun), wear }); ctx.restore(); });
  });
}

/** The banner of another silo, by its number. */
export function bannerPicture(silo, { w = 40, h = 52, cls = '' } = {}) {
  return canvas(w, h, cls, (ctx) => { drawBanner(ctx, silo, 1, 1, w - 2, h - 2); });
}

// ---------------------------------------------------- what is worth having ---
/** Dark at the edges, light in the middle: so that whatever is in front stands out. */
function light(ctx, w, h, x, y, dark = 0.5, warm = 0.4) {
  const r = Math.max(w, h) * 0.75, g = ctx.createRadialGradient(x, y, r * 0.12, x, y, r);
  g.addColorStop(0, `rgba(255,214,140,${warm})`); g.addColorStop(0.45, 'rgba(80,40,50,0)'); g.addColorStop(1, `rgba(28,12,26,${dark})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}
/** A room as somewhere to stand: `k` pixels to a unit, `x` in the middle, its floor at `y`. */
function room(ctx, w, h, type, level, x, k, y = h, clear = 0) {
  const whole = art.roomPic(type, level), p = whole || art.standIn(type, level, false, false), { floorWidth: WIDE, roomHeight: HIGH } = BAL.render;
  ctx.fillStyle = '#2c2429'; ctx.fillRect(0, 0, w, h);
  if (p) { ctx.save(); ctx.translate(Math.min(0, Math.max(w - WIDE * k, w / 2 - x * k)), y - HIGH * k); ctx.scale(k, k); ctx.drawImage(p.bg, 0, 0, WIDE, HIGH); if (p.fg && !clear) ctx.drawImage(p.fg, ...p.at); ctx.restore(); }
  return !!whole;
}
const one = (seed, over) => lookOf({ portraitSeed: seed * 7919, age: 30, gender: seed % 2 ? 'f' : 'm', ...over });
const stand = (ctx, x, y, o) => { ctx.save(); ctx.translate(x, y); drawFigure(ctx, { t: 1.3, ...o }); ctx.restore(); };
/** Who is in the pictures: always the same ones. */
const FACES = [one(3), one(20, { age: 41 }), one(9, { age: 26 }), one(12, { age: 52 }), one(26, { age: 35 })], KID = one(5, { age: 8 }), KID2 = one(16, { age: 6 });

/** New weapons, armor or bags: one of ours in front with it, the rest of the squad behind. */
function carried(ctx, w, h, { gun = null, wear = null }) {
  const small = w < 160, ok = room(ctx, w, h, 'armory', 2, 88, (h / 44) * 1.25, h * 1.1);
  const size = h * (gun ? (small ? 1.02 : 1.06) : 0.93), feet = h * (gun ? 1.18 : 1.03), hero = w * (gun ? 0.46 : 0.5), fight = (seed, x, k, dark) => { stand(ctx, x, feet - size * (1 - k) * 0.86, { look: FACES[seed], role: 'militia', action: gun ? 'fight' : 'guard', gun: gunOf(gun), wear, seed, t: seed + 0.7, size: size * k, shadow: false }); if (dark) { ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = `rgba(44,18,40,${dark})`; ctx.fillRect(0, 0, w, h); ctx.restore(); } };
  light(ctx, w, h, hero, h * 0.4, 0.62, 0.5);
  if (!small) { for (const [who, x] of gun ? [[3, -0.92], [1, 0.98]] : [[3, -1], [2, 1]]) fight(who, hero + size * x, 0.8, 0); for (const [who, x, dark] of gun ? [[2, -0.5, 0.2]] : [[1, -0.52, 0], [4, 0.52, 0.2]]) fight(who, hero + size * x, 0.9, dark); } else fight(2, hero - size * 0.42, 0.88, 0.2);
  fight(0, hero, 1, 0);
  return ok;
}

/** One of the doors of the Gate as it stands in the wall, shut, with two of ours in front of it to say how big it is. */
const HOLE = { x: 974, y: 371, r: 162, pic: 324 }; // in the painted hall, 1600 by 800
function door(ctx, w, h, step) {
  const hall = art.pic('battle_airlock'), dark = art.pic('battle_door_shade'), pic = art.pic(`battle_door_${step}`), k = h / 424, X = (x) => w / 2 + (x - HOLE.x) * k, Y = (y) => h * 0.47 + (y - HOLE.y) * k;
  ctx.fillStyle = '#2c2429'; ctx.fillRect(0, 0, w, h);
  if (hall) { ctx.drawImage(hall, X(0), Y(0), 1600 * k, 800 * k); if (dark) ctx.drawImage(dark, X(0), Y(0), 1600 * k, 800 * k); }
  if (pic) ctx.drawImage(pic, X(HOLE.x - HOLE.r), Y(HOLE.y - HOLE.r), HOLE.pic * k, HOLE.pic * k);
  light(ctx, w, h, w / 2, h * 0.42, 0.5, 0.16);
  const size = 24 * (HOLE.pic / 54) * k, y = Y(HOLE.y + HOLE.r + 26);
  if (w > 160) { stand(ctx, X(HOLE.x - 214), y, { look: FACES[1], role: 'mechanic', action: 'idle', size, seed: 1 }); stand(ctx, X(HOLE.x + 206), y, { look: FACES[2], role: 'militia', action: 'guard', gun: 'service_rifle', size, seed: 2, flip: true }); } else stand(ctx, X(HOLE.x + 186), y, { look: FACES[2], role: 'militia', action: 'idle', size, seed: 2, flip: true });
  return !!(hall && pic);
}

/** The four of them, on a seat they were told to stay off. High up, because a page lays its words over the lower third. */
function dogs(ctx, w, h) {
  const ok = room(ctx, w, h, 'residences', 2, 262, (h / 44) * 1.2, h * 1.02, 1), small = w < 160, k = small ? h * 0.044 : Math.min(h * 0.041, w * 0.0225), y = h * 0.74, m = Math.min(w, h * 2.3), X = (x) => w / 2 + (x - 0.5) * m, wide = Math.max(1.4, h * 0.013);
  light(ctx, w, h, w / 2, h * 0.45, 0.5, 0.35);
  const put = (i, x, action, flip = false, dy = 0) => { ctx.save(); ctx.translate(X(x), y + dy); drawAnimal(ctx, 'dog', { size: DOGS[i].size * k, seed: i, t: 1.9 + i * 1.3, action, flip }); ctx.restore(); };
  const soft = (x, top, W, H, r, tone) => { ctx.beginPath(); ctx.roundRect(X(x), top, W * m, H, r); ctx.fillStyle = tone; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = wide; ctx.stroke(); };
  if (!small) stand(ctx, X(0.51), h * 0.87, { look: KID, role: 'resident', action: 'cheer', seed: 1, size: h * 0.95, t: 0.5, shadow: false });
  soft(0.04, h * 0.4, 0.92, h * 0.5, h * 0.13, '#8f3f45'); // its back
  soft(0.03, y - h * 0.045, 0.94, h * 0.5, h * 0.07, '#b9584f'); // where one sits
  ctx.fillStyle = 'rgba(255,226,180,.25)'; ctx.beginPath(); ctx.roundRect(X(0.05), y - h * 0.025, 0.9 * m, h * 0.03, h * 0.015); ctx.fill();
  ctx.beginPath(); ctx.moveTo(X(0.5), y + h * 0.05); ctx.lineTo(X(0.5), y + h * 0.12); ctx.moveTo(X(0.1), y + h * 0.13); ctx.lineTo(X(0.9), y + h * 0.13); ctx.stroke(); ctx.fillStyle = 'rgba(60,16,36,.25)'; ctx.fillRect(X(0.1), y + h * 0.13, 0.8 * m, h);
  put(3, 0.2, 'idle'); put(1, 0.8, 'idle', true); put(0, 0.42, 'idle', false, h * 0.015); put(2, 0.61, 'idle', true, h * 0.015);
  for (const x of [-0.01, 0.9]) soft(x, h * 0.55, 0.11, h * 0.6, h * 0.08, '#a34a49'); // and its arms
  return ok;
}

/** A page of the Record on a table under a lamp: names, and beside each what they were good at. Which of the three it is shows in the drawings. */
function page(ctx, w, h, n) {
  const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#8a5a3a'); g.addColorStop(1, '#5c3830'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(43,26,36,.35)'; ctx.lineWidth = 1.6; for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(0, h * i * 0.21 - 6); ctx.quadraticCurveTo(w * 0.5, h * i * 0.21 + (i % 2 ? 5 : -3), w, h * i * 0.21 - 2); ctx.stroke(); }
  light(ctx, w, h, w * 0.5, h * 0.35, 0.72, 0.6);
  const k = h / 100, W = Math.min(w * 0.72, h * 1.12) / k, H = 118; // drawn 100 high, and longer than the picture is: it goes on
  const sheet = (turn, dx, tone) => { ctx.save(); ctx.translate(w / 2 + dx * k, 6 * k); ctx.rotate(turn); ctx.scale(k, k); ctx.fillStyle = 'rgba(28,10,24,.4)'; ctx.fillRect(-W / 2 + 3, 5, W, H); ctx.beginPath(); ctx.moveTo(-W / 2, 1); ctx.lineTo(W / 2 - 13, 0); ctx.lineTo(W / 2, 12); ctx.lineTo(W / 2 - 1, H); ctx.lineTo(-W / 2 + 1, H); ctx.closePath(); ctx.fillStyle = tone; ctx.fill(); ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke(); };
  sheet(0.1, 5, '#cdb489'); ctx.restore();
  sheet([-0.045, 0.03, -0.02][n - 1], 0, '#f4e5c0');
  ctx.beginPath(); ctx.moveTo(W / 2 - 13, 0); ctx.lineTo(W / 2 - 12, 12); ctx.lineTo(W / 2, 12); ctx.closePath(); ctx.fillStyle = '#d6bd8c'; ctx.fill(); ctx.stroke();
  ctx.lineCap = 'round';
  const pen = (tone, wide, make) => { ctx.strokeStyle = tone; ctx.lineWidth = wide; ctx.beginPath(); make(ctx); ctx.stroke(); }, L = -W / 2 + 11, R = W / 2 - 10;
  const hand = (x0, x1, y, s, tone = '#4a3440', wide = 1.5) => pen(tone, wide, (c) => { c.moveTo(x0, y); for (let x = x0, i = 0; x < x1; i++) { const st = 2.4 + Math.abs(Math.sin(s * 7.1 + i * 2.3)) * 2.6, up = Math.sin(s * 3.7 + i * 4.1) > 0.45 ? 5 : 2.2; if (Math.sin(s * 5 + i * 1.9) > 0.86) { x += 4; c.moveTo(x, y); continue; } c.quadraticCurveTo(x + st * 0.2, y - up, x + st * 0.6, y - 1); c.quadraticCurveTo(x + st * 0.8, y + 1.2, x + st, y); x += st; } });
  hand(L, L + W * 0.34, 15, n * 3 + 0.4, '#a8432f', 2.2); pen('#a8432f', 1.3, (c) => { c.moveTo(L, 20); c.lineTo(R - 14, 20.6); });
  // what they were good at, in the margin
  const DRAW = {
    drop: (c) => { c.moveTo(0, -5); c.bezierCurveTo(5, 1, 4, 5, 0, 5); c.bezierCurveTo(-4, 5, -5, 1, 0, -5); }, note: (c) => { c.moveTo(3, 3); c.lineTo(3, -5); c.lineTo(-3, -4); c.lineTo(-3, 4); c.moveTo(3, 3); c.arc(1.4, 3, 1.6, 0, 7); c.moveTo(-3, 4); c.arc(-4.6, 4, 1.6, 0, 7); },
    leaf: (c) => { c.moveTo(-4, 5); c.quadraticCurveTo(-5, -4, 5, -5); c.quadraticCurveTo(5, 4, -4, 5); c.lineTo(2, -2); }, kids: (c) => { c.arc(-2.4, -3, 2, 0, 7); c.moveTo(-2.4, -1); c.lineTo(-2.4, 5); c.moveTo(5, -0.4); c.arc(3.4, -0.4, 1.6, 0, 7); c.moveTo(3.4, 1.2); c.lineTo(3.4, 5); c.moveTo(-2.4, 1); c.lineTo(3.4, 2.4); },
    tool: (c) => { c.moveTo(-5, 5); c.lineTo(1, -1); c.moveTo(4.6, -1.4); c.arc(2.6, -2.8, 2.6, 0.6, 5.2); }, cross: (c) => { c.moveTo(0, -5); c.lineTo(0, 5); c.moveTo(-5, 0); c.lineTo(5, 0); }, bread: (c) => { c.moveTo(-5, 4); c.lineTo(-5, 0); c.quadraticCurveTo(-6, -4, 0, -4); c.quadraticCurveTo(6, -4, 5, 0); c.lineTo(5, 4); c.closePath(); c.moveTo(-1.6, -4); c.lineTo(-1.6, 4); }, star: (c) => { for (let i = 0; i <= 5; i++) { const a = i * 2.513 - 1.571; (i ? c.lineTo : c.moveTo).call(c, Math.cos(a) * 5, Math.sin(a) * 5); } }, sun: (c) => { c.arc(0, 0, 2.6, 0, 7); for (let i = 0; i < 8; i++) { const a = i * 0.785; c.moveTo(Math.cos(a) * 4.2, Math.sin(a) * 4.2); c.lineTo(Math.cos(a) * 6, Math.sin(a) * 6); } },
  };
  const notes = [['tool', 'kids', 'note', 'drop', 'leaf'], ['cross', 'bread', 'star', 'tool', 'kids'], ['leaf', 'note', 'kids', 'sun', 'drop']][n - 1], INKS = ['#2f7f86', '#a8432f', '#4f8a42', '#8a5a9a', '#b5772a'];
  notes.forEach((what, i) => { const y = 32 + i * 15; hand(L + 1, L + W * (0.3 + ((i * 7 + n * 3) % 5) * 0.035), y, i + n * 9, '#3f2c38', 1.7); hand(L + W * 0.47, R - 17 - ((i * 5 + n) % 4) * 3, y, i * 2 + n * 5 + 0.3, '#7a6070', 1.2); ctx.save(); ctx.translate(R - 7, y - 2); pen(INKS[(i + n) % 5], 1.5, DRAW[what]); ctx.restore(); });
  ctx.restore();
  return true;
}

/** A place with somebody in it who is glad of it. Where to look, `level` how good it is there, and who is there: [x, y on the floor, who, wearing, doing, flip, holding]. */
const SHOW = {
  pool: { at: 300, water: 30.6, who: [[268, 45, 1, 'swimmer', 'swim', false], [330, 40, 5, 'swimmer', 'splash', true], [302, 46, 0, 'swimmer', 'swim', true]] }, // in it, seen from the edge up
  orchard: { at: 95, level: 1, who: [[78, 43, 0, 'gardener', 'carry', false, 'tree'], [112, 43, 1, 'gardener', 'carry', true, 'tree']] }, // the first step, in flower: they bring young trees
  laboratory: { at: 285, who: [[262, 43, 2, 'scientist', 'tend', false], [318, 43, 3, 'scientist', 'read', true]] },
  station: { at: 191, train: 112, who: [[174, 43, 3, 'porter', 'idle', false], [208, 43, 4, 'mechanic', 'read', true, 'map']] }, // the front of the train, and the map that led to it
};
/** Half of somebody with their arms full, in world units: nobody stands nearer than this to the edge of a picture. */
const WHOLE = 9;
function place(ctx, w, h, id) {
  const { at, who, train, water, level = 3 } = SHOW[id] || { at: FACE[id], who: [] }, k = Math.max(h / 44, w / 200), ok = room(ctx, w, h, id, level, at, k, h, train ? 1 : 0), ox = Math.min(0, Math.max(w - BAL.render.floorWidth * k, w / 2 - at * k)), small = w < 160;
  let there = ok;
  if (train) { // standing at the platform, behind the benches
    const pic = art.pic('train'), front = art.pic('station_front_3');
    ctx.save(); ctx.translate(ox, h - 44 * k); ctx.scale(k, k); if (pic) ctx.drawImage(pic, train - 60, 11.4, 150, 30); if (front) ctx.drawImage(front, 14, 0.4, 356, 43); ctx.restore();
    there = !!(ok && pic && front);
  }
  const cast = [...FACES, KID, KID2];
  if (water) { ctx.beginPath(); ctx.rect(0, 0, w, h - (44 - water) * k); ctx.clip(); }
  if (!small) for (const [x, y, i, role, action, flip, holds] of who) stand(ctx, Math.max(WHOLE * k, Math.min(w - WHOLE * k, ox + x * k)), h - (44 - y) * k, { look: cast[i], role, action, size: 24 * k, seed: i, flip, holds, t: 0.9 });
  return there;
}

/** What another silo has, big: the place it opens with somebody in it, the door in its wall, or the thing itself, in somebody's hands. Good from about 90 wide to the whole screen. */
export function treasurePicture(id, { w = 358, h = 150, cls = '' } = {}) {
  const t = getTreasure(id);
  return canvas(w, h, cls, (ctx) => {
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    const ok = t?.kind === 'place' ? place(ctx, w, h, t.id) : t?.kind === 'door' ? door(ctx, w, h, Number(t.pic.slice(-1))) : t?.kind === 'dogs' ? dogs(ctx, w, h) : t?.kind === 'page' ? page(ctx, w, h, Number(id.slice(-1))) : GEAR[id] ? carried(ctx, w, h, { [GEAR[id].slot]: id }) : true;
    ctx.restore();
    return ok;
  });
}
/** The door of the Gate, by its step from 1, in the wall it stands in. */
export const doorPicture = (step, { w = 358, h = 168, cls = '' } = {}) => canvas(w, h, cls, (ctx) => { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); const ok = door(ctx, w, h, step); ctx.restore(); return ok; });
