/**
 * banners.js: a banner for each other silo, and `ours`, one colour and one sign, the same
 * wherever it is seen: in World, in the Gate hall once they have been beaten,
 * and over people who came from there. Whoever they send wears the colour.
 *
 *   drawBanner(ctx, silo, x, y, w, h, t = 0)   hangs from (x, y), its top left corner. `t` in seconds moves the cloth; 0 hangs still
 *   bannerColour(silo)                         '#rrggbb', or null for a silo there is none of
 *
 * A sign says who they are and is told at the size of a fingernail: one flat
 * shape sewn on, in a square from -1 to 1. The colours are as far apart as
 * fifteen can be, and the two that come first, Hollis and Verrick, the furthest.
 */
import { INK } from './person.js';
import { darker, lighter } from './look.js';

const { PI, sin, cos } = Math, CREAM = '#f8eed6', NIGHT = '#33283a';
const oval = (c, x, y, r, q = r, a = 0) => { c.moveTo(x + r * cos(a), y + r * sin(a)); c.ellipse(x, y, r, q, a, 0, PI * 2); };
const fill = (c, make) => { c.beginPath(); make(c); c.fill(); };
const line = (c, wide, make) => { c.lineWidth = wide; c.beginPath(); make(c); c.stroke(); };
const poly = (c, ...p) => { for (let i = 0; i < p.length; i += 2) (i ? c.lineTo : c.moveTo).call(c, p[i], p[i + 1]); c.closePath(); };

/** Each: the cloth, the sign's own colour, and the sign. `cloth` is there for what is cut out of a sign. */
const FLAGS = {
  // our own: the stair, seen from the top, going round and down into the ground
  ours: ['#f2a62c', NIGHT, (c, cloth) => { fill(c, (q) => { oval(q, 0, 0, 1); }); c.fillStyle = CREAM; for (let i = 0; i < 9; i++) { const a = -PI / 2 + i * 0.6, r = 0.84 - i * 0.045; fill(c, (q) => { q.moveTo(cos(a) * 0.24, sin(a) * 0.24); q.arc(0, 0, r, a, a + 0.42); q.closePath(); }); } c.fillStyle = cloth; fill(c, (q) => oval(q, 0, 0, 0.2)); }],
  // more food than they can eat: a tree with fruit on it
  6: ['#7fb043', CREAM, (c, cloth) => { fill(c, (q) => { oval(q, -0.42, -0.2, 0.46); oval(q, 0.42, -0.2, 0.46); oval(q, 0, -0.5, 0.52); oval(q, 0, -0.06, 0.42); poly(q, -0.13, 0.1, 0.13, 0.1, 0.18, 0.86, -0.18, 0.86); q.roundRect(-0.6, 0.76, 1.2, 0.2, 0.1); }); c.fillStyle = cloth; fill(c, (q) => { oval(q, -0.44, -0.16, 0.15); oval(q, 0.06, -0.56, 0.15); oval(q, 0.42, -0.1, 0.15); }); }],
  // two mayors: one silo, broken down the middle
  17: ['#e98a2c', NIGHT, (c) => { fill(c, (q) => { const d = 0.16; q.moveTo(-d, -0.98); q.arc(-d, -0.1, 0.88, -PI / 2, PI / 2, true); poly(q, -d, 0.78, -d - 0.24, 0.36, -d + 0.14, -0.02, -d - 0.22, -0.48, -d, -0.98); q.moveTo(d, -0.78); q.arc(d, 0.1, 0.88, -PI / 2, PI / 2); poly(q, d, 0.98, d - 0.24, 0.5, d + 0.14, 0.12, d - 0.22, -0.34, d, -0.78); }); }],
  // it is up to their knees: water
  4: ['#2b9498', CREAM, (c) => { for (const y of [-0.62, 0, 0.62]) line(c, 0.3, (q) => { q.moveTo(-0.86, y + 0.1); q.bezierCurveTo(-0.6, y - 0.36, -0.28, y - 0.36, 0, y + 0.04); q.bezierCurveTo(0.28, y + 0.4, 0.6, y + 0.4, 0.86, y - 0.06); }); }],
  // they write everything down: a feather
  18: ['#5b93cf', CREAM, (c, cloth) => { fill(c, (q) => { q.moveTo(0.82, -0.98); q.bezierCurveTo(0.9, -0.1, 0.4, 0.44, -0.44, 0.5); q.bezierCurveTo(-0.56, -0.24, -0.08, -0.82, 0.82, -0.98); }); line(c, 0.18, (q) => { q.moveTo(-0.3, 0.32); q.lineTo(-0.8, 0.96); }); c.strokeStyle = cloth; line(c, 0.11, (q) => { q.moveTo(-0.36, 0.42); q.quadraticCurveTo(0.2, -0.1, 0.56, -0.66); }); }],
  // metal, and people who know it: a cog
  19: ['#8f9ca7', NIGHT, (c) => { c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * PI) / 4; for (const [d, r] of [[-0.24, 0.66], [-0.17, 0.96], [0.17, 0.96], [0.24, 0.66]]) c.lineTo(cos(a + d) * r, sin(a + d) * r); } c.closePath(); oval(c, 0, 0, 0.32); c.fill('evenodd'); }],
  // they see it, and somebody buys it: an eye
  8: ['#7f509f', CREAM, (c, cloth) => { fill(c, (q) => { q.moveTo(-1, 0); q.quadraticCurveTo(0, -1.18, 1, 0); q.quadraticCurveTo(0, 1.18, -1, 0); }); c.fillStyle = cloth; fill(c, (q) => oval(q, 0, 0, 0.42)); c.fillStyle = CREAM; fill(c, (q) => oval(q, 0.13, -0.14, 0.15)); }],
  // a promise for every point of the compass
  2: ['#efbf3f', NIGHT, (c, cloth) => { fill(c, (q) => { for (const [n, r] of [[0, 0.62], [1, 1]]) for (let i = 0; i < 4; i++) { const a = (i * PI) / 2 + (n ? 0 : PI / 4); poly(q, cos(a) * r, sin(a) * r, cos(a + 0.8) * 0.26, sin(a + 0.8) * 0.26, cos(a - 0.8) * 0.26, sin(a - 0.8) * 0.26); } oval(q, 0, 0, 0.3); }); c.fillStyle = cloth; fill(c, (q) => oval(q, 0, 0, 0.14)); }],
  // nine of them, round one table
  11: ['#b74a7d', CREAM, (c) => { fill(c, (q) => { for (const x of [-0.66, 0, 0.66]) for (const y of [-0.66, 0, 0.66]) oval(q, x, y, 0.23); }); }],
  // a light, for whoever is sent up: a candle
  10: ['#f3e2b2', '#7a4a34', (c) => { fill(c, (q) => { q.roundRect(-0.3, -0.12, 0.6, 1.02, 0.1); q.roundRect(-0.74, 0.7, 1.48, 0.26, 0.1); }); c.fillStyle = '#e2662a'; fill(c, (q) => { q.moveTo(0.02, -1.04); q.bezierCurveTo(0.5, -0.6, 0.3, -0.22, 0, -0.22); q.bezierCurveTo(-0.34, -0.22, -0.42, -0.56, 0.02, -1.04); }); }],
  // cold, and a little too relaxed about it: a snowflake
  3: ['#a6dcea', '#2f5f96', (c) => { line(c, 0.17, (q) => { for (let i = 0; i < 6; i++) { const a = (i * PI) / 3 - PI / 2, x = cos(a), y = sin(a); q.moveTo(0, 0); q.lineTo(x * 0.92, y * 0.92); for (const d of [-1, 1]) { q.moveTo(x * 0.5, y * 0.5); q.lineTo(x * 0.5 + cos(a + d * 0.85) * 0.34, y * 0.5 + sin(a + d * 0.85) * 0.34); } } }); }],
  // they sleep where they stop: a tent
  14: ['#bd8f5c', CREAM, (c, cloth) => { fill(c, (q) => poly(q, 0, -0.82, 0.98, 0.78, -0.98, 0.78)); line(c, 0.14, (q) => { q.moveTo(-0.16, -0.98); q.lineTo(0.06, -0.62); q.moveTo(0.16, -0.98); q.lineTo(-0.06, -0.62); }); c.fillStyle = cloth; fill(c, (q) => poly(q, 0, -0.2, 0.36, 0.8, -0.36, 0.8)); }],
  // soldiers: two stripes
  15: ['#33497f', '#f3c552', (c) => { line(c, 0.33, (q) => { for (const y of [-0.62, 0.1]) { q.moveTo(-0.76, y + 0.62); q.lineTo(0, y); q.lineTo(0.76, y + 0.62); } }); }],
  // the bottom of everything: an anchor
  16: ['#2f7355', CREAM, (c) => { line(c, 0.2, (q) => { oval(q, 0, -0.72, 0.2); q.moveTo(0, -0.5); q.lineTo(0, 0.84); q.moveTo(-0.44, -0.24); q.lineTo(0.44, -0.24); q.moveTo(-0.84, 0.2); q.quadraticCurveTo(-0.7, 0.86, 0, 0.88); q.quadraticCurveTo(0.7, 0.86, 0.84, 0.2); }); fill(c, (q) => { poly(q, -1.02, 0.42, -0.86, -0.04, -0.52, 0.3); poly(q, 1.02, 0.42, 0.86, -0.04, 0.52, 0.3); }); }],
  // it is written down: an open book
  9: ['#e39a9c', '#6d3340', (c, cloth) => { fill(c, (q) => { q.moveTo(0, -0.46); q.bezierCurveTo(-0.3, -0.76, -0.7, -0.76, -1, -0.62); q.lineTo(-1, 0.6); q.bezierCurveTo(-0.7, 0.46, -0.3, 0.5, 0, 0.8); q.bezierCurveTo(0.3, 0.5, 0.7, 0.46, 1, 0.6); q.lineTo(1, -0.62); q.bezierCurveTo(0.7, -0.76, 0.3, -0.76, 0, -0.46); }); c.strokeStyle = cloth; line(c, 0.13, (q) => { q.moveTo(0, -0.4); q.lineTo(0, 0.74); for (const s of [-1, 1]) for (const y of [-0.3, 0.04]) { q.moveTo(s * 0.32, y - 0.04); q.lineTo(s * 0.74, y - 0.1); } }); }],
  // the one they are called after
  5: ['#c63d33', NIGHT, (c) => { fill(c, (q) => { q.moveTo(-1, -0.56); q.lineTo(0.78, -0.56); q.quadraticCurveTo(0.98, -0.56, 1, -0.3); q.quadraticCurveTo(0.6, -0.16, 0.34, 0.12); q.quadraticCurveTo(0.24, 0.32, 0.42, 0.44); q.lineTo(0.66, 0.5); q.lineTo(0.66, 0.82); q.lineTo(-0.66, 0.82); q.lineTo(-0.66, 0.5); q.lineTo(-0.42, 0.44); q.quadraticCurveTo(-0.24, 0.3, -0.36, 0.08); q.quadraticCurveTo(-0.92, 0.06, -1, -0.56); }); }],
};

export const bannerColour = (silo) => FLAGS[silo]?.[0] || null;

export function drawBanner(ctx, silo, x, y, w, h, t = 0) {
  const flag = FLAGS[silo];
  if (!flag) return;
  const [cloth, mark, sign] = flag, ink = Math.max(0.5, Math.min(2.4, w / 16)), bar = Math.max(1.4, h * 0.075), top = y + bar * 0.55, long = h - bar * 0.55 - ink;
  const inset = Math.max(1, w * 0.07), wide = w - inset * 2, own = (Number(silo) || 0) * 1.7;
  // further down it swings further, and the ripple runs down after the wind
  const sway = (v) => (t ? (sin(t * 1.5 + own) * 0.5 + sin(t * 2.6 - v * 3.2 + own)) * v * w * 0.045 : 0), at = (u, v) => [x + inset + u * wide + sway(v), top + v * long];
  const edge = (c) => {
    const n = 4;
    c.moveTo(...at(0, 0)); c.lineTo(...at(1, 0));
    for (let i = 1; i <= n; i++) c.lineTo(...at(1, i / n));
    c.lineTo(...at(0.5, 0.84));
    for (let i = n; i > 0; i--) c.lineTo(...at(0, i / n));
    c.closePath();
  };
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = ink * 2; ctx.beginPath(); edge(ctx); ctx.stroke();
  ctx.save(); ctx.clip();
  const g = ctx.createLinearGradient(x, 0, x + w, 0), k = t ? 0.5 + 0.16 * sin(t * 1.5 + own + 0.8) : 0.5; // two soft folds
  g.addColorStop(0, lighter(cloth, 0.18)); g.addColorStop(k * 0.55, cloth); g.addColorStop(k * 0.8, darker(cloth, 0.12)); g.addColorStop(Math.min(0.92, k + 0.12), lighter(cloth, 0.08)); g.addColorStop(1, darker(cloth, 0.26));
  ctx.fillStyle = g; ctx.fillRect(x - w, y, w * 3, h * 1.1);
  ctx.fillStyle = 'rgba(42,14,48,.26)'; ctx.fillRect(x - w, top, w * 3, bar * 0.9); // under the bar
  // the sign, sewn on: once a little lower in the dark of its own edge, and once
  const r = Math.min(wide * 0.36, long * 0.29), [mx, my] = at(0.5, 0.43);
  for (const [d, dark] of [[0.1, true], [0, false]]) {
    ctx.save(); ctx.translate(mx, my + d * r); ctx.transform(1, 0, (sway(0.72) - sway(0.14)) / (long * 0.58), 1, 0, 0); ctx.scale(r, r);
    if (dark) { ctx.globalAlpha *= 0.3; ctx.fillStyle = ctx.strokeStyle = darker(cloth, 0.7); sign(ctx, 'rgba(0,0,0,0)'); } else { ctx.fillStyle = ctx.strokeStyle = mark; sign(ctx, cloth); }
    ctx.restore();
  }
  ctx.restore();
  // the bar it hangs from, with a knob at each end
  ctx.strokeStyle = INK; ctx.lineWidth = bar + ink; line(ctx, bar + ink, (c) => { c.moveTo(x + bar * 0.6, y + bar * 0.6); c.lineTo(x + w - bar * 0.6, y + bar * 0.6); });
  ctx.strokeStyle = '#c99a55'; line(ctx, Math.max(0.8, bar - ink * 0.6), (c) => { c.moveTo(x + bar * 0.6, y + bar * 0.6); c.lineTo(x + w - bar * 0.6, y + bar * 0.6); });
  ctx.restore();
}
