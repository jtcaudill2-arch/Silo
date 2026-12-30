/**
 * crowd.js: a group of people, all of them, standing outside the Gate in the
 * evening light with what they own at their feet. Families stand close
 * together. They shift about and talk for as long as the picture is on the
 * page, and a tap on one of them says who they are. People from another silo
 * brought its banner, and whoever came by train has just got off it.
 *
 *   crowd(id, groups, {h, from, silo, picked, onPick})
 *   whoWaits(group, n)   "14 people from Hollis"
 *   fromLine(group)      how they came, and what they left behind; '' for people from nowhere in particular
 */
import { theSilo } from '../data/silos.js';
import * as art from '../render/art.js';
import { drawBanner, bannerColour } from '../render/banners.js';
import { drawFigure } from '../render/person.js';
import { lookOf, lookKey, darker, lighter } from '../render/look.js';
import { isChild } from '../sim/people.js';
import { framed } from './kit.js';
import { ui } from './ctx.js';
import { inOrder } from './families.js';
import { people } from './words.js';

const W = 390, WALK = 1.7; // seconds it takes them to come up to the door, the first time they are seen
const BAGS = ['#8a5a3c', '#4f7f94', '#a8534a', '#6f7a45', '#7a4a5c'];
const seen = new Set(); // groups that have walked up already

/** Which part of which painting they stand in: outside, in the hall for those who were asleep below, or on the platform for those off the train. */
const PLACE = { outside: { img: 'battle_approach', x: 0.02, y: 0.1, w: 0.7, ground: [0.735, 0.955] }, asleep: { img: 'battle_airlock', x: 0, y: 0.03, w: 0.75, ground: [0.76, 0.96] }, train: { station: true, ground: [0.83, 0.965] } };

/** What people of each silo left behind them. */
const LEFT = {
  6: 'They left the best food anybody ever ate.', 17: 'They left two mayors who would not speak to each other.', 4: 'They left because of the water. It was up to their knees.',
  18: 'They left a wall of questions nobody had answered.', 19: 'They left the forges, and still talk a little too loudly.', 8: 'They left without telling anybody, and then told everybody.',
  2: 'They left a promise for every day of the year.', 11: 'They left while the vote on it was still going on.', 10: 'They left so that nobody could send them up to the surface again.',
  3: 'They left, and nobody there had noticed by evening.', 14: 'They left a house without a roof, and do not miss it.', 15: 'They left in step, and stopped in step.',
  16: 'They left a place where nobody asked them to stay.', 9: 'They left a form behind, filled in three times.', 5: 'They left a list with their own names on it.',
};
const CAME = { raid: 'They walked here behind your squads.', radio: 'You asked them, and they came.', train: 'They got off the train, and it went on without them.' };
/** Who is waiting, in a few words. */
export const whoWaits = (g, n) => (g.silo ? `${people(n)} from ${theSilo(g.silo)}` : g.from === 'asleep' ? `${people(n)} from level ${g.floor}` : `${people(n)} at the Gate`);
export const fromLine = (g) => (g.silo ? [CAME[g.from], LEFT[g.silo]].filter(Boolean).join(' ') : '');

/** How tall somebody is in the front row, by how many there are, and how many rows. */
const plan = (n) => (n <= 3 ? [126, 1] : n <= 6 ? [112, 1] : n <= 12 ? [98, 2] : n <= 20 ? [86, 3] : [78, 3]);

/** Everybody's place: families side by side with a little air between them, the back row first. [{p, x, y, size, flip, i}] */
function places(groups, h, ground) {
  const n = groups.reduce((k, g) => k + g.length, 0), [tall, rows] = plan(n), list = inOrder(groups), lines = Array.from({ length: rows }, () => []), wide = (p) => (isChild(p) ? 0.3 : 0.4);
  const long = (line) => line.reduce((k, g) => k + g.reduce((a, p) => a + wide(p), 0) + 0.24, 0);
  for (const g of list) lines.sort((a, b) => long(a) - long(b))[0].push(g);
  lines.sort((a, b) => long(b) - long(a)); // the longest at the back, where people are smaller
  const out = [];
  lines.forEach((line, row) => {
    const near = rows === 1 ? 1 : row / (rows - 1), size = tall * (0.8 + 0.2 * near), room = W - 34, k = Math.min(size, room / Math.max(0.1, long(line))), y = h * (ground[0] + (ground[1] - ground[0]) * near);
    let x = W / 2 - (long(line) * k) / 2 + 0.12 * k + (row % 2 ? 7 : -7);
    line.forEach((g, gi) => {
      const mid = g.length / 2;
      g.forEach((p, i) => { x += (wide(p) * k) / 2; out.push({ p, x, y: y + ((i + gi) % 2 ? 2 : -2), size, flip: i >= mid, i: out.length, lead: i === 0 }); x += (wide(p) * k) / 2; });
      x += 0.24 * k;
    });
  });
  return out;
}

/** A suitcase, or a bundle tied up in a cloth. */
function bag(ctx, x, y, size, i) {
  const c = BAGS[i % BAGS.length], k = size / 100;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.lineWidth = 2.2; ctx.strokeStyle = '#2b1a24'; ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(24, 8, 26, .3)'; ctx.beginPath(); ctx.ellipse(0, 0, 15, 3.4, 0, 0, 7); ctx.fill();
  const g = ctx.createLinearGradient(-12, -20, 12, 0); g.addColorStop(0, lighter(c, 0.25)); g.addColorStop(1, darker(c, 0.25)); ctx.fillStyle = g;
  if (i % 3 === 2) { ctx.beginPath(); ctx.moveTo(-13, -5); ctx.bezierCurveTo(-13, -18, 13, -18, 13, -5); ctx.quadraticCurveTo(13, 0, 0, 0); ctx.quadraticCurveTo(-13, 0, -13, -5); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-6, -20); ctx.quadraticCurveTo(0, -11, 6, -20); ctx.quadraticCurveTo(0, -15, -6, -20); ctx.fill(); ctx.stroke(); } else {
    ctx.beginPath(); ctx.moveTo(-4.5, -17); ctx.quadraticCurveTo(0, -24, 4.5, -17); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(-13, -17, 26, 17, 2.6); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(-7, -17); ctx.lineTo(-7, 0); ctx.moveTo(7, -17); ctx.lineTo(7, 0); ctx.stroke();
  }
  ctx.restore();
}

/** The painting behind them, and the last of the sun on their backs. */
function behind(ctx, h, place) {
  if (place.station) return platform(ctx, h);
  const { img: name, x, y, w } = place, img = art.pic(name);
  ctx.fillStyle = '#7a4a44'; ctx.fillRect(0, 0, W, h);
  if (!img) return false;
  const cut = img.width * w; ctx.drawImage(img, img.width * x, img.height * y, cut, cut * (h / W), 0, 0, W, h);
  return true;
}
/** The platform with the train in, and more floor in front of it than a level has. The numbers are world units, as in render/. */
function platform(ctx, h) {
  const rank = Math.max(1, ...Object.values(ui.state.silo.rooms).filter((r) => r.type === 'station').map((r) => r.rank)), room = art.roomPic('station', rank), train = art.pic('train'), front = art.pic(`station_front_${Math.min(3, rank)}`);
  ctx.fillStyle = '#26305e'; ctx.fillRect(0, 0, W, h);
  if (!room) return false;
  const HIGH = 44, FLOOR = 41.4, x = 203, tall = h * 0.8, k = tall / FLOOR, wide = W / k, dots = room.bg.width / 384;
  ctx.drawImage(room.bg, x * dots, 0, wide * dots, FLOOR * dots, 0, 0, W, tall);
  ctx.drawImage(room.bg, x * dots, FLOOR * dots, wide * dots, (HIGH - FLOOR) * dots, 0, tall - 0.5, W, h - tall + 0.5);
  if (train) ctx.drawImage(train, (209 - x) * k, 10.3 * k, 150 * k, 30 * k);
  if (front) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, tall); ctx.clip(); ctx.drawImage(front, (14 - x) * k, 0, 356 * k, 43 * k); ctx.restore(); }
  const g = ctx.createLinearGradient(0, tall, 0, h); g.addColorStop(0, 'rgba(24, 12, 30, .1)'); g.addColorStop(1, 'rgba(24, 12, 30, .5)'); ctx.fillStyle = g; ctx.fillRect(0, tall, W, h - tall);
  return !!train;
}

/** The banner of the silo they come from, on a pole behind them. */
function flag(ctx, silo, h, y, off, t) {
  const x = 40 + off, top = h * 0.07, w = h * 0.2;
  ctx.fillStyle = 'rgba(24, 8, 26, .3)'; ctx.beginPath(); ctx.ellipse(x, y, 9, 2.4, 0, 0, 7); ctx.fill();
  for (const [c, wide] of [['#2b1a24', 6], ['#a96b3b', 3.4]]) { ctx.strokeStyle = c; ctx.lineWidth = wide; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, top); ctx.moveTo(x - w * 0.12, top + 5); ctx.lineTo(x + w * 1.14, top + 5); ctx.stroke(); }
  drawBanner(ctx, silo, x + w * 0.08, top + 7, w, w * 1.34, t);
}

/** What somebody does while they wait. Now and then one of them waves. */
const doing = (x, t) => (isChild(x.p) && x.p.age > 3 ? (Math.floor(t / 5 + x.i) % 4 === 1 ? 'cheer' : 'idle') : (Math.floor(t / 6) * 7 + 3) % 11 === x.i % 11 ? 'wave' : x.i % 5 === 1 ? 'talk' : 'idle');

/** `groups`: who belongs with whom (ui/families.js). `onPick(person)`: one of them has been tapped. `picked` is lifted a little out of the rest. */
export function crowd(id, groups, { h = 236, from = 'outside', silo = ui.state.group?.silo ?? null, picked = null, onPick = null } = {}) {
  const place = PLACE[from] || PLACE.outside, band = silo ? bannerColour(silo) : null, key = `crowd ${id} ${h} ${from} ${silo} ${picked ?? ''} ${groups.flat().map(lookKey).join()}`;
  const node = framed(key, 'crowd', () => {
    const c = document.createElement('canvas'), k = Math.min(3, globalThis.devicePixelRatio || 1), still = !!ui.state.settings.reducedMotion, at = places(groups, h, place.ground), looks = new Map(at.map((x) => [x, lookOf(x.p)]));
    const comes = !still && !seen.has(id), began = performance.now();
    seen.add(id);
    c.width = W * k; c.height = h * k; c.dataset.part = '1'; // one that has stopped is not hung again
    const ctx = c.getContext('2d');
    const paint = (now) => {
      const t = still ? 1 : (now - began) / 1000;
      ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingQuality = 'high';
      const whole = behind(ctx, h, place), far = comes ? 1 - Math.max(0, Math.min(1, t / WALK)) : 0;
      if (silo) flag(ctx, silo, h, h * place.ground[0] - 2, far * far * 190, t);
      for (const x of at) {
        const late = x.i * 0.04, along = comes ? Math.max(0, Math.min(1, (t - late) / WALK)) : 1, off = (1 - along) * (1 - along) * 190, walks = along < 1;
        if (x.p.id === picked) { const g = ctx.createRadialGradient(x.x, x.y - x.size * 0.4, 4, x.x, x.y - x.size * 0.4, x.size * 0.62); g.addColorStop(0, 'rgba(255, 232, 170, .85)'); g.addColorStop(1, 'rgba(255, 232, 170, 0)'); ctx.fillStyle = g; ctx.fillRect(x.x - x.size, x.y - x.size * 1.2, x.size * 2, x.size * 1.5); }
        if (x.lead && !walks) bag(ctx, x.x - x.size * 0.24, x.y + 1.5, x.size, x.i);
        ctx.save(); ctx.translate(x.x + off, x.y);
        drawFigure(ctx, { look: looks.get(x), role: null, action: walks ? 'walk' : x.p.id === picked ? 'wave' : doing(x, t), phase: walks ? off / (x.size * 0.55) : undefined, flip: walks || x.flip, t: t + x.i * 1.3, seed: x.i, size: x.size, band });
        ctx.restore();
      }
      return whole;
    };
    c.addEventListener('click', (e) => {
      if (!onPick) return;
      const box = c.getBoundingClientRect(), px = ((e.clientX - box.left) / box.width) * W, py = ((e.clientY - box.top) / box.height) * h;
      const near = at.filter((x) => Math.abs(px - x.x) < x.size * 0.26 + 6 && py < x.y + 10 && py > x.y - x.size * (isChild(x.p) ? 0.8 : 1.05)).sort((a, b) => Math.abs(px - a.x) - Math.abs(px - b.x) || b.y - a.y)[0];
      onPick(near?.p || null);
    });
    let last = -100;
    const go = (now) => {
      if (!c.isConnected) return;
      let done = false;
      if (now - last > 30) { last = now; done = paint(now); }
      if (!(still && done)) requestAnimationFrame(go);
    };
    paint(performance.now()); requestAnimationFrame(go);
    return c;
  });
  return node;
}
