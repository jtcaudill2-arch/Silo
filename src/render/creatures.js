/**
 * creatures.js - everything alive in the game that is not a person.
 *
 * Drawn the way person.js draws people: a person is 100 units tall, the origin
 * is between the feet, limbs are thick tapering lines that bend at the joints,
 * and a pose is worked out from the time. There are no frames.
 */
import { INK } from './person.js';
import { darker, lighter, mixHex } from './look.js';

const LINE = 2.1;
const TAU = Math.PI * 2;
const { sin, cos, abs, min, max, floor, atan2, hypot, PI } = Math;

/** Room each kind needs, in heights of a person: standing, with its arms in. */
export const CREATURES = {
  husk: { w: 0.6, h: 1.05 },
  shambler: { w: 0.9, h: 1.12 },
  ravager: { w: 1.6, h: 0.74 },
  bloater: { w: 1.05, h: 1.1 },
  alpha: { w: 1.5, h: 1.8 },
  broodmother: { w: 2.8, h: 2.25 },
};

// ----------------------------------------------------------------- numbers ---
const hash = (n) => { const x = sin(n * 127.1 + 11.7) * 43758.5453; return x - floor(x); };
const clamp = (x, a = 0, b = 1) => max(a, min(b, x));
const smooth = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;
const pick = (list, k) => list[floor(k * list.length) % list.length];

/** Where a walking foot is: [forward -1..1, lift 0..1]. It slides back on the floor at an even speed. */
function step(p) {
  const q = p - floor(p);
  if (q < 0.6) return [1 - q / 0.3, 0];
  const u = (q - 0.6) / 0.4;
  return [-1 + 2 * smooth(u), sin(u * PI)];
}
/** A blow, over 0..1: drawn back, let go, and gathered in again. */
function blow(k) {
  if (k < 0.5) return { back: smooth(k / 0.5), hit: 0 };
  if (k < 0.62) return { back: 1 - smooth((k - 0.5) / 0.12), hit: smooth((k - 0.5) / 0.12) };
  return { back: 0, hit: 1 - smooth((k - 0.66) / 0.34) };
}
/** The joint of two bones that reach from one point to another. `s` is which way it bends. */
function reach(x0, y0, x1, y1, l1, l2, s) {
  const d = clamp(hypot(x1 - x0, y1 - y0), abs(l1 - l2) + 0.01, l1 + l2 - 0.01), a = atan2(y1 - y0, x1 - x0);
  const b = a + s * Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [[x0, y0], [x0 + cos(b) * l1, y0 + sin(b) * l1], [x0 + cos(a) * d, y0 + sin(a) * d]];
}
/** Angles from hanging straight down, forwards positive, to the points of an arm. */
function hang(x, y, a, b, l1, l2) {
  const kx = x + sin(a) * l1, ky = y + cos(a) * l1;
  return [[x, y], [kx, ky], [kx + sin(a + b) * l2, ky + cos(a + b) * l2]];
}
/** Local to world for something turned by `a` about (x, y). */
const turned = (x, y, a) => (px, py) => [x + px * cos(a) - py * sin(a), y + px * sin(a) + py * cos(a)];
const along = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
const heading = (a, b) => atan2(b[0] - a[0], b[1] - a[1]); // the angle `hang` would call it

function blinkAt(t, s) {
  const k = (t * 0.27 + s * 0.618) % 1;
  return k > 0.96 ? sin(((k - 0.96) / 0.04) * PI) : 0;
}

// ------------------------------------------------------------------- paint ---
// Set for the length of one drawing: how pale a hit has turned it, which side the light is on.
let pale = 0;
let lit = 1;
let veil = 1; // how solid the caller wants it, for fading out
let fine = 1; // how closely to follow a curve: less when it is small on the screen
const tint = (c) => (pale ? mixHex(c, '#fff3dc', pale) : c);
const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;

const oval = (x, y, rx, ry, rot = 0) => (c) => { c.moveTo(x + rx * cos(rot), y + rx * sin(rot)); c.ellipse(x, y, rx, ry, rot, 0, TAU); };
const rrect = (x, y, w, h, r) => (c) => c.roundRect(x, y, w, h, r);
const poly = (pts) => (c) => { pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
/** A closed smooth line round some points. */
const loop = (pts) => (c) => {
  const n = pts.length, m = (i) => { const a = pts[i % n], b = pts[(i + 1) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  c.moveTo(...m(n - 1));
  for (let i = 0; i < n; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], ...m(i));
  c.closePath();
};

function inked(ctx, line = LINE) { ctx.lineJoin = ctx.lineCap = 'round'; ctx.strokeStyle = tint(INK); ctx.lineWidth = line * 2; ctx.stroke(); }
function shape(ctx, fill, draw, line = LINE) {
  ctx.beginPath(); draw(ctx);
  if (line) inked(ctx, line);
  ctx.fillStyle = typeof fill === 'string' ? tint(fill) : fill; ctx.fill();
}
/** Several shapes with one outline round the lot. */
function merge(ctx, fill, draws, line = LINE) {
  ctx.beginPath(); for (const d of draws) d(ctx);
  if (line) inked(ctx, line);
  ctx.fillStyle = tint(fill); for (const d of draws) { ctx.beginPath(); d(ctx); ctx.fill(); }
}
function spot(ctx, fill, draw, a = 1) { ctx.globalAlpha = a * veil; ctx.fillStyle = tint(fill); ctx.beginPath(); draw(ctx); ctx.fill(); ctx.globalAlpha = veil; }
function line(ctx, col, w, draw, a = 1) { ctx.globalAlpha = a * veil; ctx.strokeStyle = tint(col); ctx.lineWidth = w; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); draw(ctx); ctx.stroke(); ctx.globalAlpha = veil; }
function within(ctx, draw, paint) { ctx.save(); ctx.beginPath(); draw(ctx); ctx.clip(); paint(ctx); ctx.restore(); }

/** Light from the upper left on something round, and a warm shade on the far side of it. */
function round(ctx, draw, x, y, r, k = 1) {
  const g = ctx.createRadialGradient(x - r * 0.42 * lit, y - r * 0.5, r * 0.1, x - r * 0.1 * lit, y - r * 0.12, r * 1.18);
  g.addColorStop(0, `rgba(255,246,220,${0.4 * k})`); g.addColorStop(0.42, 'rgba(255,240,215,0)'); g.addColorStop(0.66, 'rgba(60,16,52,0)'); g.addColorStop(1, `rgba(52,14,50,${0.46 * k})`);
  ctx.beginPath(); draw(ctx); ctx.fillStyle = g; ctx.fill();
}
/** The same for cloth and flat things, left to right. */
function across(ctx, draw, x0, x1, k = 1) {
  const g = ctx.createLinearGradient(lit > 0 ? x0 : x1, 0, lit > 0 ? x1 : x0, 0);
  g.addColorStop(0, `rgba(255,240,210,${0.22 * k})`); g.addColorStop(0.42, 'rgba(255,240,210,0)'); g.addColorStop(0.6, 'rgba(42,14,48,0)'); g.addColorStop(1, `rgba(42,14,48,${0.4 * k})`);
  ctx.beginPath(); draw(ctx); ctx.fillStyle = g; ctx.fill();
}
function glow(ctx, x, y, r, col, a = 0.5) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(col, a)); g.addColorStop(0.35, rgba(col, a * 0.45)); g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}

// ------------------------------------------------------------------- limbs ---
/** Points and widths, made into a smooth line of [x, y, r, angle]. `tight` keeps the bend at the joint. */
function spine(pts, rad, tight = 0.62, n = 6) {
  const out = [], last = pts.length - 1; n = max(1, Math.ceil(n * fine));
  for (let i = 0; i < last; i++) {
    const a = pts[max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[min(last, i + 2)];
    const tx0 = (c[0] - a[0]) * 0.5 * tight, ty0 = (c[1] - a[1]) * 0.5 * tight, tx1 = (d[0] - b[0]) * 0.5 * tight, ty1 = (d[1] - b[1]) * 0.5 * tight;
    for (let j = 0; j < n; j++) {
      const u = j / n, u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = 3 * u2 - 2 * u3, h4 = u3 - u2;
      out.push([h1 * b[0] + h2 * tx0 + h3 * c[0] + h4 * tx1, h1 * b[1] + h2 * ty0 + h3 * c[1] + h4 * ty1, mix(rad[i], rad[i + 1], smooth(u))]);
    }
  }
  out.push([pts[last][0], pts[last][1], rad[last]]);
  out.forEach((p, i) => { const a = out[max(0, i - 1)], b = out[min(out.length - 1, i + 1)]; p[3] = atan2(b[1] - a[1], b[0] - a[0]); });
  return out;
}
/** The outline of such a line. `k` thins it and dx, dy move it, for the light along it. */
const hull = (sp, k = 1, dx = 0, dy = 0) => (c) => {
  const n = sp.length, at = (i, s) => { const p = sp[i], r = p[2] * k * s; return [p[0] + sin(p[3]) * r + dx * p[2], p[1] - cos(p[3]) * r + dy * p[2]]; };
  const run = (s, from, to, d) => { for (let i = from; i !== to; i += d) { const a = at(i, s), b = at(i + d, s); c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); } const e = at(to, s); c.lineTo(e[0], e[1]); };
  const e = sp[n - 1], f = sp[0];
  c.moveTo(...at(0, 1)); run(1, 0, n - 1, 1);
  c.arc(e[0] + dx * e[2], e[1] + dy * e[2], max(0.01, e[2] * k), e[3] - PI / 2, e[3] + PI / 2);
  run(-1, n - 1, 0, -1);
  c.arc(f[0] + dx * f[2], f[1] + dy * f[2], max(0.01, f[2] * k), f[3] + PI / 2, f[3] + PI * 1.5); c.closePath();
};
/** A limb: ink, shade, then the lit part of it a little up and to the left. `more` are shapes that share its outline. */
function limb(ctx, pts, rad, fill, { dark = 0.3, line: w = LINE, tight, n, more = [] } = {}) {
  const sp = spine(pts, rad, tight, n);
  merge(ctx, darker(fill, dark), [hull(sp), ...more], w);
  ctx.fillStyle = tint(fill); ctx.beginPath(); hull(sp, 0.66, -0.22 * lit, -0.1)(ctx); ctx.fill();
  return sp;
}
/** Torn cloth at the end of a sleeve or a trouser leg: points across the limb, at `p`, running along `a`. */
const tatters = (p, a, r, s = 0, len = 1) => (c) => {
  const w = turned(p[0], p[1], -a), n = 5, q = [w(-r, -3)];
  for (let i = 0; i <= n; i++) q.push(w(mix(-r * 1.08, r * 1.08, i / n), i % 2 ? 0.4 : (2.4 + hash(s + i) * 3.4) * len));
  q.push(w(r, -3)); poly(q)(c);
};
/** A hand: a palm, fingers fanned from it, claws if it has them. */
function hand(ctx, x, y, a, r, col, { n = 3, len = 1.55, fan = 0.52, claw = 0, line: w = LINE, thumb = 0, curl = 0 } = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-a);
  const parts = [], q = [];
  for (let i = 0; i < n; i++) q.push([(i - (n - 1) / 2) * fan, len]);
  if (thumb) q.push([thumb, len * 0.8]);
  for (const [g, l] of q) {
    const bx = sin(g) * r * 0.5, by = cos(g) * r * 0.5, tx = sin(g + curl) * r * l, ty = cos(g + curl) * r * l;
    if (claw) { const h = turned(tx, ty, -(g + curl * 1.6)); shape(ctx, '#f0e2bf', poly([h(-r * 0.2, -r * 0.1), h(r * 0.03, r * claw), h(r * 0.24, -r * 0.1)]), w * 0.8); }
    parts.push(hull(spine([[bx, by], [tx, ty]], [r * 0.32, r * 0.27], 0.6, 1)));
  }
  parts.push(oval(0, 0, r, r * 0.95));
  merge(ctx, darker(col, 0.12), parts, w);
  spot(ctx, col, oval(-r * 0.2 * lit, -r * 0.12, r * 0.68, r * 0.62));
  ctx.restore();
}
/** A bare foot, sole on the floor, `x` under the ankle. */
function foot(ctx, x, y, r, col, { rot = 0, toes = 3, claw = 0, line: w = LINE } = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  const parts = [(c) => { c.moveTo(-r, -r * 0.95); c.bezierCurveTo(-r * 1.35, -r * 0.2, -r * 1.2, 0, -r * 0.8, 0); c.lineTo(r * 1.1, 0); c.bezierCurveTo(r * 1.7, -r * 0.2, r * 1.2, -r * 0.9, r * 0.6, -r * 1.05); c.closePath(); }];
  for (let i = 0; i < toes; i++) {
    const tx = r * (0.55 + i * 0.5), tr = r * (0.42 - i * 0.03);
    if (claw && i) shape(ctx, '#f0e2bf', poly([[tx + tr * 0.4, -tr * 1.5], [tx + tr * (1 + claw), -0.2], [tx, -0.2]]), w * 0.8);
    parts.push(oval(tx, -tr, tr * 1.05, tr));
  }
  merge(ctx, col, parts, w);
  spot(ctx, lighter(col, 0.24), oval(r * 0.1, -r * 0.72, r * 0.6, r * 0.2, 0.25), 0.7);
  ctx.restore();
}
function boot(ctx, x, y, a, col) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  shape(ctx, col, (c) => { c.moveTo(-5, -8); c.lineTo(4.4, -8); c.bezierCurveTo(5, -5, 11, -5.4, 11, -1.4); c.quadraticCurveTo(11, 0, 9, 0); c.lineTo(-4.6, 0); c.quadraticCurveTo(-6, 0, -6, -1.6); c.closePath(); });
  spot(ctx, lighter(col, 0.25), oval(6, -3.4, 3, 1.3, 0.3)); ctx.restore();
}

// ------------------------------------------------------------------- faces ---
/**
 * An eye that gives off light. lid 0..1 closes it from above, tilt slants the
 * lid (over 0 is cross, under 0 is sad), shut draws it closed. `s` is which side of
 * the face it is on.
 */
function eye(ctx, x, y, rx, ry, { s = 1, col = '#f6ffca', halo = 0.4, look = 0, down = 0, pupil = 0.42, slit = 0, lid = 0, tilt = 0, shut = 0, skin = '#889980', socket = 1.22, ball = 1, w = 1.5 } = {}) {
  if (shut > 0.75) { line(ctx, INK, w * 1.25, (c) => { c.moveTo(x - rx * 0.78, y); c.quadraticCurveTo(x, y + ry * 0.8, x + rx * 0.78, y); }); return; }
  if (halo) glow(ctx, x, y, max(rx, ry) * 2.2, col, halo);
  spot(ctx, '#33223a', oval(x, y, rx * socket, ry * socket));
  const ox = look * rx * 0.28, oy = down * ry * 0.28;
  if (ball < 1) { spot(ctx, col, oval(x + ox, y + oy, rx * ball, ry * ball), 0.42); spot(ctx, col, oval(x + ox, y + oy, rx * ball * 0.72, ry * ball * 0.72)); spot(ctx, '#ffffff', oval(x + ox - rx * 0.12, y + oy - ry * 0.16, rx * ball * 0.3, ry * ball * 0.3)); } else {
    spot(ctx, darker(col, 0.14), oval(x, y, rx, ry)); spot(ctx, col, oval(x - rx * 0.06, y - ry * 0.08, rx * 0.86, ry * 0.84));
    if (pupil) { spot(ctx, '#2a1428', oval(x + ox, y + oy, rx * (slit || pupil), ry * (slit ? 0.8 : pupil))); spot(ctx, '#ffffff', oval(x + ox - rx * 0.24, y + oy - ry * 0.3, rx * 0.19, ry * 0.19)); }
  }
  const L = clamp(max(lid, shut));
  if (L > 0.02) {
    const f = PI / 2 - L * PI, d = -s * tilt, R = socket * 1.05;
    const cut = (c) => c.ellipse(x, y, rx * R, ry * R, 0, PI + f + d, TAU - f + d);
    spot(ctx, skin, cut);
    const a = PI + f + d, b = TAU - f + d;
    line(ctx, INK, w, (c) => { c.moveTo(x + cos(a) * rx * R, y + sin(a) * ry * R); c.lineTo(x + cos(b) * rx * R, y + sin(b) * ry * R); });
  }
}
/** An open mouth with teeth in it. h under about 1 is only a line. */
function maw(ctx, x, y, w, h, { up = [], low = [], rot = 0, line: lw = 1.4, tongue = 0, sad = 0 } = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  if (h < 1) { line(ctx, INK, lw * 1.15, (c) => { c.moveTo(-w, sad); c.quadraticCurveTo(0, -sad, w, sad); }); ctx.restore(); return; }
  const m = (c) => { c.moveTo(-w, -h * 0.22 + sad); c.bezierCurveTo(-w * 0.5, -h * 0.6 - sad, w * 0.5, -h * 0.6 - sad, w, -h * 0.22 + sad); c.bezierCurveTo(w * 1.06, h * 0.72, -w * 1.06, h * 0.72, -w, -h * 0.22 + sad); c.closePath(); };
  shape(ctx, '#4a1c30', m, lw);
  within(ctx, m, (c) => {
    if (tongue) spot(c, '#b85a66', oval(0, h * 0.62, w * 0.62, h * 0.4));
    for (const [tx, tw, th] of up) spot(c, '#f7ecd0', rrect(tx * w - tw / 2, -h, tw, h * 0.5 + th, 1));
    for (const [tx, tw, th] of low) spot(c, '#f7ecd0', rrect(tx * w - tw / 2, h * 0.5 - th, tw, h, 1));
  });
  ctx.restore();
}
/** A tusk or a horn: a curved point from (x, y), leaning by `bend` at the tip. */
const horn = (x, y, w, a, len, bend = 0) => (c) => {
  const q = turned(x, y, a);
  const p0 = q(-w, 0), p1 = q(w, 0), tip = q(bend, -len), m0 = q(-w * 0.9 + bend * 0.1, -len * 0.6), m1 = q(w * 0.7 + bend * 0.1, -len * 0.55);
  c.moveTo(...p0); c.quadraticCurveTo(...m0, ...tip); c.quadraticCurveTo(...m1, ...p1); c.closePath();
};
function zzz(ctx, x, y, t, s) {
  const z = (t * 0.42 + s * 0.37) % 1; ctx.save(); ctx.translate(x + z * 6, y - z * 13); if (lit < 0) ctx.scale(-1, 1);
  ctx.globalAlpha = sin(z * PI) * 0.85 * veil; ctx.fillStyle = '#fff4dc'; ctx.font = `700 ${8 + z * 5}px sans-serif`; ctx.fillText('z', 0, 0); ctx.restore();
}
/** Little capped mushrooms: they like the damp, and the back of anything slow. */
function toadstool(ctx, x, y, r, a, col) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  shape(ctx, '#f0e2c4', rrect(-r * 0.3, -r * 1.1, r * 0.6, r * 1.3, r * 0.2), 1.5);
  const cap = (c) => { c.moveTo(-r, -r * 0.9); c.bezierCurveTo(-r * 0.95, -r * 2.1, r * 0.95, -r * 2.1, r, -r * 0.9); c.quadraticCurveTo(0, -r * 0.6, -r, -r * 0.9); c.closePath(); };
  shape(ctx, col, cap, 1.5); spot(ctx, lighter(col, 0.55), oval(-r * 0.32, -r * 1.42, r * 0.2, r * 0.15)); spot(ctx, lighter(col, 0.55), oval(r * 0.3, -r * 1.2, r * 0.14, r * 0.11));
  ctx.restore();
}

// -------------------------------------------------------------------- husk ---
function husk(c, { t, s, r, act, k, fall }) {
  const skin = pick(['#a9b898', '#a0b3a6', '#b3b394', '#9fb08c'], r(1)), cloth = pick(['#9a5a44', '#4f7f7c', '#b08a44', '#7d5c7c', '#5d7490'], r(2)), pants = pick(['#5e5866', '#6f5b46', '#4e5f60'], r(3));
  const b = sin(t * 1.4 + s), long = r(9) < 0.5;
  let lean = 0.24, hy = -34, hx = -2, bob = b * 0.4, roll = 0.02 + sin(t * 0.7 + s * 2) * 0.1, open = 2.6 + b * 0.5, lid = 0.4, shut = blinkAt(t, s), wide = 1;
  let feet = [[-7, 0, 0], [6, 0, 0]], arms = [[0.02 + b * 0.05, 0.16], [0.26 - b * 0.05, 0.22]], look = sin(t * 0.5 + s) * 0.6 + 0.4;
  const tw = (t * 0.19 + s * 0.43) % 1; if (act === 'idle' && tw > 0.94) roll += sin((tw - 0.94) * 105) * 0.12; // a twitch
  if (act === 'walk') {
    const p = t * 0.62 + s * 0.31, n = step(p), f = step(p + 0.5), w = p * TAU;
    feet = [[n[0] * 11 - 3, -n[1] * 3.4, n[1] * 0.5], [f[0] * 9 + 3, -f[1] * 2, f[1] * 0.3]];
    hy = -33.4 + cos(w * 2) * 1.1; lean = 0.27 + sin(w) * 0.05; roll = 0.04 + sin(w + 0.7) * 0.14; look = 1;
    arms = [[0.1 + sin(w + 2.2) * 0.3, 0.14 + sin(w + 1.6) * 0.14], [0.34 + sin(w - 1) * 0.26, 0.3]]; open = 3.4;
  } else if (act === 'attack') {
    const q = blow(k); lean = 0.2 - q.back * 0.26 + q.hit * 0.3; hx = -2 - q.back * 3 + q.hit * 7; hy = -33 + q.hit * 2.6;
    feet = [[-10, 0, q.hit * 0.3], [10 + q.hit * 4, 0, 0]]; roll = -0.1 - q.back * 0.12 + q.hit * 0.05; look = 1; open = 6 + q.hit * 5; lid = 0.08; wide = 1.14; shut = 0;
    arms = [[0.95 - q.back * 1.5 + q.hit * 0.36, 0.7 + q.back * 0.5 - q.hit * 0.5], [1.12 - q.back * 1.1 + q.hit * 0.44, 0.75 + q.back * 0.5 - q.hit * 0.5]];
  } else if (act === 'sleep') {
    hy = -8; hx = -9; lean = 0.34 + b * 0.02; feet = [[16, 0, -0.5], [21, 0, -0.35]]; arms = [[0.62, 0.5], [0.86, 0.35]]; roll = 0.36 + b * 0.02; shut = 1; open = 1.8; look = 0.5;
  }
  const f = smooth(fall);
  if (f) {
    // its legs give way, it sits, and then goes over on its back
    const drop = smooth(fall * 2.1), tip = smooth((fall - 0.32) / 0.6);
    hx = mix(-2, 12, drop); hy = mix(-34, -10 - 3 * tip, drop); lean = mix(mix(0.24, 0.1, drop), -1.5, tip); roll = mix(roll, -0.2, tip) + sin(tip * PI) * 0.3; bob = 0;
    open = mix(3, 2.2, f) + sin(f * PI) * 3; lid = 0.3 + tip; shut = fall > 0.85 ? 1 : 0; look = 0.5;
    feet = [[mix(-7, 37, drop), -sin(drop * PI) * 5, -0.45 * drop], [mix(6, 41, drop), 0, -0.3 * drop]];
    arms = [[mix(0.05, 1.32, tip) - sin(drop * PI) * 0.5, 0.2 + sin(tip * PI) * 0.4], [mix(0.3, 1.9, tip), mix(0.22, -0.5, tip)]];
  }
  const at = turned(hx, hy + bob, lean), sit = act === 'sleep';
  const leg = (i) => {
    const far = i === 1, sk = far ? darker(skin, 0.2) : skin, cl = far ? darker(pants, 0.24) : pants, h = at(far ? 3.2 : -3.2, 0);
    const [ax, ay, rot] = feet[i], p = reach(h[0], h[1], ax - 1, ay - 5.4, 14.6, 15.4, -1), cut = along(p[1], p[2], far ? 0.62 : 0.4), a = heading(p[1], p[2]);
    limb(c, p, [3.6, 3.3, 2.8], sk);
    if ((r(5) < 0.5) === far) boot(c, ax, ay, rot, far ? '#4a3a34' : '#5e473a'); else foot(c, ax - 1, ay, 4.7, far ? darker(skin, 0.24) : darker(skin, 0.08), { rot, toes: 3 });
    limb(c, [p[0], p[1], cut], [5, 4.7, 5], cl, { more: [tatters(cut, a, 5, s + i, 0.9)] });
  };
  const arm = (i) => {
    const far = i === 1, sk = far ? darker(skin, 0.18) : skin, cl = far ? darker(cloth, 0.24) : cloth, h = at(far ? 6 : -7.6, -26), p = hang(h[0], h[1], arms[i][0], arms[i][1], 14.5, 15), a = heading(p[1], p[2]);
    limb(c, p, [3.5, 3.1, 2.6], sk);
    hand(c, p[2][0] + sin(a) * 2.4, p[2][1] + cos(a) * 2.4, a, 4, sk, { len: act === 'attack' ? 2 : 1.75, fan: act === 'attack' ? 0.62 : 0.42, thumb: 1.25 });
    const cut = along(p[0], p[1], far ? 0.62 : 0.78); limb(c, [p[0], cut], [4.9, 5], cl, { more: [tatters(cut, arms[i][0], 5, s * 3 + i, 0.9)] });
  };
  arm(1); leg(1); if (!sit) leg(0);
  c.save(); c.translate(hx, hy + bob); c.rotate(lean);
  // long lank hair behind, for some of them
  limb(c, [[0, -26], [7, -35]], [4, 4.2], darker(skin, 0.16));
  const trunk = (q) => { q.moveTo(-8.6, 3); q.bezierCurveTo(-10, -8, -15.4, -17, -12.6, -27); q.bezierCurveTo(-10, -33.4, 5, -34, 9, -28); q.bezierCurveTo(11, -21, 8.6, -10, 8, 3); [[6, 9], [3, 4], [0.4, 8], [-2.6, 3.6], [-5.4, 9.4]].forEach(([x, y], i) => q.lineTo(x, sit ? 5 : y + hash(s + i) * 1.6)); q.closePath(); };
  shape(c, cloth, trunk);
  within(c, trunk, (q) => {
    if (r(4) < 0.4) for (const y of [-26, -17, -8, 1]) spot(q, lighter(cloth, 0.42), rrect(-20, y, 40, 3.6, 0), 0.8);
    else if (r(4) < 0.7) { spot(q, lighter(cloth, 0.5), poly([[2, -36], [9, -36], [7.4, 12], [3.4, 12]]), 0.75); } else { spot(q, darker(pants, 0.1), poly([[-20, -4], [20, -4], [20, 20], [-20, 20]])); spot(q, darker(pants, 0.1), poly([[2, -36], [5.6, -36], [6.4, 0], [2.6, 0]])); }
    // a hole, and the ribs of it
    spot(q, darker(skin, 0.2), loop([[-7, -19], [-1, -21], [1, -15], [-3, -11.6], [-7.6, -13.4]])); line(q, darker(skin, 0.48), 1.1, (g) => { g.moveTo(-6, -17.4); g.lineTo(-1.4, -18); g.moveTo(-6, -14.6); g.lineTo(-1.6, -14.8); }, 0.8);
  });
  across(c, trunk, -14, 12);
  // head
  c.translate(9, -36); c.rotate(roll - lean * 0.55 * (1 - f)); c.scale(0.97, 0.97);
  const hair = pick(['#4a4048', '#6d5a48', '#8b8580', '#5a3f36'], r(6)), style = floor(r(7) * 5);
  if (style === 1) shape(c, darker(hair, 0.25), (q) => { q.moveTo(-14, -24); q.bezierCurveTo(-21, -8, -19, 2, -21, 7); q.lineTo(-15.6, 3); q.lineTo(-13.6, 9); q.lineTo(-10, 2); q.lineTo(-7, 5); q.lineTo(-4, -8); q.closePath(); });
  shape(c, darker(skin, 0.06), (q) => { q.moveTo(-9, -21); q.bezierCurveTo(-15, -25, -19, -20, -16.6, -14); q.lineTo(-14, -14.6); q.bezierCurveTo(-13, -10, -9, -9, -8, -12); q.closePath(); });
  const sk = (q) => { q.moveTo(-14.6, -21); q.bezierCurveTo(-15.6, -41, 17.6, -42, 17.4, -20.6); q.bezierCurveTo(17.4, -14.6, 14.4, -13, 14, -8.4); q.bezierCurveTo(14, -0.6 + open * 0.3, 8, 2.4 + open * 0.42, 2.6, 2 + open * 0.42); q.bezierCurveTo(-3.6, 1.6 + open * 0.3, -6.4, -3, -7, -7.4); q.bezierCurveTo(-8, -12.6, -14.2, -13, -14.6, -21); q.closePath(); };
  shape(c, skin, sk); round(c, sk, 1, -19, 21);
  spot(c, darker(skin, 0.3), oval(-5.6, -8.6, 1.9, 4.4, -0.45), 0.6); // a hollow cheek
  spot(c, darker(skin, 0.24), oval(-6, -30, 3, 2), 0.5); spot(c, darker(skin, 0.24), oval(-1.6, -33.4, 1.5, 1.1), 0.5);
  const e = { col: '#f8ffc4', skin: darker(skin, 0.1), lid, tilt: act === 'attack' ? 0.3 : -0.26, shut, look, down: 0.25, socket: 1, ball: 0.56, halo: f > 0.6 ? 0 : 0.5 };
  eye(c, -0.6 + look * 1.2, -18.2, 5.6 * wide, 6.2 * wide, { ...e, s: -1 }); eye(c, 11.2 + look * 0.8, -18.6, 4.8 * wide, 5.4 * wide, { ...e, s: 1 });
  spot(c, darker(skin, 0.42), oval(5.8 + look, -11.8, 1, 1.5, 0.2)); spot(c, darker(skin, 0.42), oval(8.6 + look, -11.9, 0.9, 1.4, -0.2));
  maw(c, 5.6 + look * 0.7, -5 + open * 0.16, 5.2, open + 1.4, { up: [[-0.42, 2.2, 1], [0.3, 2, 0.6]], low: [[0.05, 2, 1.4]], rot: 0.05, sad: 0.7 });
  if (style === 0) for (const [x, a, l] of [[-4, -0.5, 9], [0, -0.1, 11], [4, 0.36, 8]]) line(c, INK, 4.6, (q) => { q.moveTo(x, -35); q.quadraticCurveTo(x + sin(a) * l * 0.4, -35 - l, x + sin(a) * l * 1.6, -35 - l * 0.8 + b * 0.4); });
  if (style === 0) for (const [x, a, l] of [[-4, -0.5, 9], [0, -0.1, 11], [4, 0.36, 8]]) line(c, hair, 2, (q) => { q.moveTo(x, -34); q.quadraticCurveTo(x + sin(a) * l * 0.4, -35 - l, x + sin(a) * l * 1.6, -35 - l * 0.8 + b * 0.4); });
  if (style === 1 || style === 2) { const h = (q) => { q.moveTo(-15.4, -17); q.bezierCurveTo(-18, -40, -5, -42, 3, -40.4); q.bezierCurveTo(9, -40, 13, -36, 14.6, -31); q.lineTo(9, -34); q.lineTo(5, -29.6); q.lineTo(0, -34); q.lineTo(-5, -27); q.lineTo(-8.6, -30.6); q.lineTo(-11, -20); q.closePath(); }; shape(c, hair, h); round(c, h, 0, -30, 18, 0.8); }
  if (style === 3) { const cap = (q) => { q.moveTo(-15.6, -26); q.bezierCurveTo(-17, -44, 15, -46, 16.4, -28); q.quadraticCurveTo(0, -33, -15.6, -26); q.closePath(); }; const col = pick(['#a8483f', '#3f7f8a', '#c08a3a'], r(8)); shape(c, col, cap); round(c, cap, 0, -34, 17); merge(c, darker(col, 0.24), [(q) => { q.moveTo(-16.4, -23); q.quadraticCurveTo(0, -31, 17.4, -25.4); q.lineTo(17, -30); q.quadraticCurveTo(0, -36, -16.4, -28); q.closePath(); }], 1.5); }
  c.restore();
  if (sit) leg(0);
  arm(0);
  if (sit) zzz(c, 27, -60, t, s);
}

// ---------------------------------------------------------------- shambler ---
/** Heavier, bent over, with one arm grown long and a foot that no longer listens. */
function shambler(c, { t, s, r, act, k, fall }) {
  const skin = pick(['#a8a68c', '#a0aa90', '#b0a28e', '#a4a898'], r(1)), shirt = pick(['#cbb88e', '#b98f72', '#a9b0a0', '#c2a35e'], r(6)), cloth = pick(['#54708a', '#8a5a3e', '#6b7044', '#6d5a78'], r(2)), cap = pick(['#d9704a', '#e0a24a', '#5fa79c', '#b56a94'], r(3));
  const b = sin(t * 1.2 + s);
  let hx = -8, hy = -31, lean = 0.1 + b * 0.015, roll = sin(t * 0.6 + s) * 0.07, open = 0, shut = blinkAt(t, s), look = 0.5 + sin(t * 0.45 + s) * 0.5, lid = 0.34, sw = b * 0.03;
  let feet = [[-14, 0, 0], [8, 0, 0]], fist = [6 + b, -10], far = [0.5 + b * 0.05, 0.75], swell = b * 0.7, hold = 0, swing = null;
  if (act === 'walk') {
    const p = t * 0.5 + s * 0.31, n = step(p), w = p * TAU, d = sin(w); // the near foot steps, the far one is pulled along after it
    feet = [[n[0] * 13 - 6, -n[1] * 5, n[1] * 0.3], [4 + cos(w - 0.6) * 7, 0, 0.16]];
    hy = -31 + abs(sin(w)) * 1.6 - 1; lean = 0.12 + d * 0.06; roll = -d * 0.09; look = 1; sw = d * 0.1;
    fist = [8 - n[0] * 9, -10 - max(0, sin(w + 2)) * 3]; far = [0.5 + d * 0.16, 0.8 - d * 0.2];
  } else if (act === 'attack') {
    // the long arm goes back and over, and comes down in front
    const q = blow(k); lean = 0.08 - q.back * 0.2 + q.hit * 0.24; hx = -8 - q.back * 4 + q.hit * 8; look = 1; lid = 0.1; open = 5 + q.hit * 5; roll = -q.back * 0.1 + q.hit * 0.08; shut = 0;
    feet = [[-16, 0, q.hit * 0.25], [12, 0, 0]]; hy = -31 + q.hit * 3; hold = 1;
    // [angle, how far out] from the shoulder: back, up, right over the top and down, one turn with the elbow leading
    swing = k < 0.5 ? [mix(0.37, -2.35, q.back), mix(70, 52, q.back)] : k < 0.62 ? [mix(-2.35, 0.86 - TAU, q.hit), mix(52, 66, q.hit)] : [mix(0.37, 0.86, q.hit), mix(70, 66, q.hit)];
    far = [0.6 + q.back * 0.5, 0.9 - q.hit * 0.5];
  } else if (act === 'sleep') { hy = -15; hx = -14; feet = [[14, 0, -0.35], [24, 0, -0.3]]; lean = 0.12 + b * 0.012; roll = 0.2; shut = 1; fist = [18, -10]; swell = b * 1.2; far = [0.5, 0.8]; }
  const f = smooth(fall);
  if (f) {
    // it sits down hard, then goes over on its face like a sack
    const sit = smooth(fall * 2), over = smooth(fall * 1.7 - 0.7);
    hy = mix(-31, -14, sit); hx = mix(-8, -26, f); lean = mix(0.1, 1.02, over); roll = mix(roll, -0.16, over); lid = 0.3 + f; shut = fall > 0.85 ? 1 : 0; open = sin(f * PI) * 5;
    feet = [[mix(-14, -55, over), -4 * over, 1.1 * over], [mix(8, -49, over), -3 * over, 1.1 * over]]; fist = [mix(6, 70, over), mix(-10, -9, over)]; far = [mix(0.5, 0.35, over), mix(0.75, 0.1, over)];
  }
  const at = turned(hx, hy, lean), low = act === 'sleep' || f > 0.5;
  const leg = (i) => {
    const away = i === 1, cl = away ? darker(cloth, 0.26) : cloth, sk = away ? darker(skin, 0.2) : skin, h = at(away ? 8 : -8, -1), [ax, ay, rot] = feet[i];
    const p = reach(h[0], h[1], ax - 1, ay - 6.4, 13.5, 14, f > 0.5 ? 1 : -1), cut = along(p[1], p[2], away ? 0.72 : 0.5);
    limb(c, p, [6, 5, 4.4], sk); foot(c, ax - 1, ay, 6.2, away ? darker(skin, 0.24) : darker(skin, 0.06), { rot, toes: 3 });
    limb(c, [p[0], p[1], cut], [8.4, 7.2, 7], cl, { more: [tatters(cut, heading(p[1], p[2]), 7, s + i)] });
  };
  const o = at(12, -45), q = hang(o[0], o[1], far[0] + lean, far[1], 17, 16), oc = along(q[0], q[1], 0.8);
  limb(c, q, [6, 5, 4], darker(skin, 0.2)); hand(c, q[2][0], q[2][1], heading(q[1], q[2]), 5.6, darker(skin, 0.18), { thumb: 1.3, len: 1.6 });
  limb(c, [q[0], oc], [7, 7], darker(shirt, 0.26), { more: [tatters(oc, far[0] + lean, 7, s * 5)] });
  leg(1); if (!low) leg(0);
  c.save(); c.translate(hx, hy); c.rotate(lean);
  // toadstools stand on the far side of the hump
  toadstool(c, -19, -56 - swell, 6.4, -0.5, cap); if (r(4) < 0.6) toadstool(c, -6, -62.6 - swell, 4.6, -0.05, cap);
  const v = swell, body = (g) => { g.moveTo(-17, 5); g.bezierCurveTo(-25 - v, -8, -33 - v, -27, -28 - v, -44); g.bezierCurveTo(-23, -60 - v, -2, -66 - v, 13, -56); g.bezierCurveTo(23, -48, 24 + v, -30, 21 + v, -14); g.bezierCurveTo(20, -4, 17, 4, 13, 6); g.quadraticCurveTo(-2, 10, -17, 5); g.closePath(); };
  shape(c, shirt, body);
  within(c, body, (g) => {
    if (r(5) < 0.5) for (let i = 0; i < 6; i++) line(g, darker(shirt, 0.3), 3, (e) => { e.moveTo(-40, -52 + i * 10); e.quadraticCurveTo(-8, -46 + i * 10, 30, -56 + i * 10); }, 0.5);
    const tear = poly([[-36, -46], [-24, -42], [-26.6, -37], [-19, -33.6], [-23.4, -28.6], [-17.6, -22], [-25, -20], [-23, -14], [-36, -16]]); // torn, down the back
    line(g, darker(shirt, 0.5), 2, tear); spot(g, skin, tear);
    line(g, darker(skin, 0.36), 1.3, (e) => { for (let i = 0; i < 4; i++) { e.moveTo(-31 + i * 0.8, -39 + i * 5.4); e.quadraticCurveTo(-27 + i * 0.6, -38.6 + i * 5.4, -25.4 + i * 0.6, -35.6 + i * 5.4); } }, 0.6); // the knots of its back
    // overalls: a bib, one strap still done up, the other swinging
    spot(g, cloth, (e) => { e.moveTo(-40, -14); e.bezierCurveTo(-20, -9, -8, -10, -2, -14); e.lineTo(1, -33); e.lineTo(18, -33); e.lineTo(21, -13); e.lineTo(34, -14); e.lineTo(34, 20); e.lineTo(-40, 20); e.closePath(); });
    line(g, cloth, 5, (e) => { e.moveTo(3, -31); e.quadraticCurveTo(-4, -52, -18, -64); });
    line(g, darker(cloth, 0.42), 1.2, (e) => { e.moveTo(-40, -14); e.bezierCurveTo(-20, -9, -8, -10, -2, -14); e.lineTo(1, -33); e.lineTo(18, -33); e.lineTo(21, -13); e.moveTo(5.4, -32); e.quadraticCurveTo(-2, -52, -15, -66); e.moveTo(0.6, -31); e.quadraticCurveTo(-7, -52, -21, -62); });
    spot(g, darker(cloth, 0.2), rrect(5, -27, 10, 8, 1.6)); spot(g, lighter(cloth, 0.4), poly([[-14, -5], [-6, -6.4], [-5, 1.6], [-13, 2.4]])); line(g, INK, 0.9, (e) => { e.moveTo(-14.6, -3); e.lineTo(-12.6, -3.2); e.moveTo(-7, -4); e.lineTo(-5, -4.2); e.moveTo(-14, 0); e.lineTo(-12, -0.2); e.moveTo(-6.6, -0.6); e.lineTo(-4.6, -0.8); });
    spot(g, '#e6c15a', oval(3.6, -30, 2, 2)); spot(g, '#e6c15a', oval(15.6, -30.4, 1.8, 1.8));
  });
  round(c, body, -3, -28, 35);
  line(c, INK, 6, (g) => { g.moveTo(14, -31); g.quadraticCurveTo(20, -30, 19 + sw * 40, -20); }); line(c, cloth, 2.8, (g) => { g.moveTo(14, -31); g.quadraticCurveTo(20, -30, 19 + sw * 40, -20); }); shape(c, '#e6c15a', rrect(16.8 + sw * 40, -21, 4.4, 4, 1), 1.3); // the loose strap
  // head: low and well forward, more jaw than brow
  c.save(); c.translate(20, -49); c.rotate(roll - lean * 0.5);
  shape(c, darker(skin, 0.08), (g) => { g.moveTo(-10, -12); g.bezierCurveTo(-17, -17, -21, -11, -17, -6); g.bezierCurveTo(-15, -2, -11, -2, -9, -5); g.closePath(); });
  const j = open * 0.7, head = (g) => { g.moveTo(-14, -8); g.bezierCurveTo(-16, -28, 14, -29, 16.4, -12); g.bezierCurveTo(17.4, -7, 21.6, -4, 21, 3 + j * 0.5); g.bezierCurveTo(20, 12 + j, 8, 14 + j, 0, 12.6 + j); g.bezierCurveTo(-9, 11, -13.4, 3, -14, -8); g.closePath(); };
  shape(c, skin, head); round(c, head, 2, -6, 22);
  spot(c, darker(skin, 0.22), oval(-5, -17, 3, 2.2, -0.4), 0.5);
  const e = { col: '#fff3b0', skin: darker(skin, 0.1), tilt: act === 'attack' ? 0.4 : -0.14, shut, look, down: 0.2, socket: 1, ball: 0.58, halo: f > 0.6 ? 0 : 0.45 };
  eye(c, 1.6 + look, -7.4, 6.6, 7, { ...e, s: -1, lid }); eye(c, 13.6 + look * 0.7, -8.4, 4, 4.3, { ...e, s: 1, lid: lid + 0.05, w: 1.3 });
  line(c, darker(skin, 0.42), 1.3, (g) => { g.moveTo(-6, -15.4); g.quadraticCurveTo(0, -18, 6, -15); }, 0.7);
  spot(c, darker(skin, 0.4), oval(8.6 + look, -1.2, 1.2, 0.9)); spot(c, darker(skin, 0.4), oval(11.6 + look, -1.3, 1, 0.8));
  // underbite: the bottom teeth sit outside the top lip, those that are left
  if (open > 1) maw(c, 7.6, 5.4 + open * 0.2, 9.6, open + 2, { up: [[-0.3, 3, 1], [0.34, 2.6, 0.8]], line: 1.5, tongue: 1 }); else line(c, INK, 1.8, (g) => { g.moveTo(-3.4, 5.4); g.quadraticCurveTo(8, 2.6, 18, 4.6); });
  for (const [x, w, l] of [[0.4, 3.6, 4.4], [4.6, 3, 3], [13.4, 3.4, 4]]) shape(c, '#eee0ba', rrect(x - w / 2, 5.2 - l + open * 0.95 - abs(x - 7) * 0.05 * open, w, l + 0.6, 1.1), 1.2);
  // what is left of its hair
  const hair = pick(['#5a4a44', '#7a7470', '#8a6a48'], r(7));
  for (const [q, col] of [[4.4, INK], [1.9, hair]]) line(c, col, q, (g) => { g.moveTo(-9, -21); g.bezierCurveTo(-4, -31, 8, -31, 15, -21 + b * 0.5); g.moveTo(-11, -19); g.bezierCurveTo(-8, -29, 3, -31, 9, -25 + b * 0.5); g.moveTo(-12, -17); g.quadraticCurveTo(-17, -20, -19, -15 + b * 0.4); });
  c.restore();
  c.restore();
  if (low) leg(0);
  const h = at(-13, -45); if (swing) fist = [h[0] + sin(swing[0]) * swing[1], h[1] + cos(swing[0]) * swing[1]];
  const arm = reach(h[0], h[1], fist[0], fist[1], 34, 36, 1);
  limb(c, arm, [8, 6.6, 8], skin, { n: 8 }); const a = heading(arm[1], arm[2]);
  hand(c, arm[2][0], arm[2][1], a, 8.4, skin, { n: 3, len: hold ? 1.7 : 1.42, fan: 0.5, thumb: 1.3, curl: hold ? 0 : 0.18 });
  limb(c, [arm[0], along(arm[0], arm[1], 0.42)], [9.4, 9.4], shirt, { more: [tatters(along(arm[0], arm[1], 0.42), heading(arm[0], arm[1]), 9.4, s * 2, 1.1)] });
  if (act === 'sleep') zzz(c, 25, -84, t, s);
}

// ----------------------------------------------------------------- ravager ---
/** All shoulders and claws, close to the ground: half a hound, half a lizard, and quick. */
function ravager(c, { t, s, r, act, k, fall }) {
  const skin = pick(['#b05646', '#9a5062', '#ad7142', '#805a7c'], r(1)), belly = mixHex(skin, '#ecd2a6', 0.55), fin = mixHex(skin, '#2f1a3e', 0.6);
  const b = sin(t * 2.6 + s);
  let hx = -28, hy = -30, sx = 14, sy = -39 + b * 0.6, neck = 0.1 + sin(t * 0.8 + s) * 0.1, jaw = 0.12 + b * 0.02, shut = blinkAt(t, s), look = 0.6, crest = 0, lid = 0.36;
  // paws: near fore, far fore, near hind, far hind: [x, y, toe]
  let paw = [[22, 0, 0], [33, 0, 0], [-30, 0, 0], [-17, 0, 0]], curl = 0, wag = sin(t * 1.9 + s);
  if (act === 'idle') { const g = (t * 0.33 + s * 0.4) % 1; if (g < 0.12) { const q = sin((g / 0.12) * PI * 3); paw[0] = [24, -max(0, q) * 4, max(0, q) * -0.4]; } } // drums its claws
  if (act === 'walk') {
    // a bound: the back legs drive under it while the front ones reach
    const p = t * 1.75 + s * 0.31, w = p * TAU, a = step(p), a2 = step(p + 0.14), d = step(p + 0.5), d2 = step(p + 0.64);
    paw = [[25 + a[0] * 21, -a[1] * 11, a[1] * 0.7], [27 + a2[0] * 21, -a2[1] * 11, a2[1] * 0.7], [-24 + d[0] * 20, -d[1] * 9, d[1] * 0.8], [-22 + d2[0] * 20, -d2[1] * 9, d2[1] * 0.8]];
    sy = -39 + sin(w) * 3.6; hy = -32 + sin(w + PI) * 3.2; sx = 15 + cos(w) * 2; hx = -27 - cos(w) * 2; neck = 0.08 - sin(w) * 0.12; jaw = 0.2; wag = sin(w - 1) * 0.8; crest = 0.35; shut = 0;
  } else if (act === 'attack') {
    // down on its haunches, then all of it at once
    const q = blow(k), u = q.hit, d = q.back; sx = 15 - d * 9 + u * 17; sy = -39 + d * 9 - u * 13; hx = -28 - d * 4 + u * 8; hy = -30 + d * 3 + u * 1; neck = 0.1 - d * 0.16 - u * 0.42; jaw = 0.25 + d * 0.15 + u * 0.55; crest = 1; lid = 0.26; shut = 0; look = 1; wag = -d + u;
    paw = [[22 + d * 6 + u * 46, -u * 27, u * 0.35], [33 + d * 4 + u * 40, -u * 42, u * 0.1], [-30 + u * 2, 0, u * 0.3], [-17 + u * 2, 0, u * 0.2]];
  } else if (act === 'sleep') { hy = -15; sy = -20 + sin(t * 1.1 + s) * 0.8; sx = 6; hx = -20; neck = 0.3; jaw = 0.02; shut = 1; crest = -0.6; curl = 1; paw = [[30, 0, 0], [36, 0, 0], [-12, 0, 0], [-4, 0, 0]]; }
  const f = smooth(fall);
  if (f) {
    // the front goes first, and the rest slides up behind it
    const a = smooth(fall * 1.9), z = smooth(fall * 1.6 - 0.6); sy = mix(-39, -18, a); hy = mix(-30, -13, z); sx = mix(14, 18, a); neck = mix(0.1, 0.02, a) - sin(a * PI) * 0.4; jaw = 0.12 + sin(clamp(fall * 2) * PI) * 0.4 - f * 0.08; lid = 0.36 + f; shut = fall > 0.8 ? 1 : 0; crest = -f; wag = mix(0, -0.6, f);
    paw = [[mix(22, 58, a), 0, 0], [mix(33, 66, a), 0, 0], [mix(-30, -20, z), 0, 0], [mix(-17, -8, z), 0, 0]];
  }
  const back = atan2(sy - hy, sx - hx), flat = curl || f > 0.6;
  const fore = (i) => {
    const far = i === 1, col = far ? darker(skin, 0.24) : skin, x = sx + (far ? 7 : -1), y = sy + (far ? 1 : 3), [px, py, rot] = paw[i], p = reach(x, y, px - 3, py - 6.4, 20, 20, 1); p[1][1] = min(p[1][1], -8.6);
    limb(c, p, [13.6, 7, 6.4], col, { n: 7 }); claws(c, px, py, 7, col, rot, 1.75);
  };
  const hind = (i) => {
    const far = i === 3, col = far ? darker(skin, 0.24) : skin, x = hx + (far ? 6 : -1), y = hy + 2, [px, py, rot] = paw[i];
    // thigh forward, hock back: three bones, so it can fold up small
    const ax = px - 7 - 3 * (py < 0 ? 1 : 0), ay = py - 11, p = reach(x, y, ax, ay, 15, 15, -1); p.push([px - 1.6, py - 4.4]);
    limb(c, p, [8.8, 5.6, 3.6, 3.6], col, { n: 6, tight: 0.8 }); claws(c, px, py, 4.8, col, rot, 1.2);
  };
  const tl = curl ? [[hx - 4, hy + 2], [hx - 21, -8], [hx - 14, -4], [hx + 14, -4], [hx + 32, -4.4]] : [[hx - 2, hy], [hx - 19, hy + 1 + wag * 2 + f * 5], [hx - 36, hy - 3 - wag * 5 + f * 9], [hx - 50, hy - 14 - wag * 11 + f * 19]];
  if (!curl) limb(c, tl, [8, 5.6, 3.6, 1.4], skin, { n: 7 });
  if (!curl) line(c, fin, 2, (g) => { const m = spine(tl, [0, 0, 0, 0]); for (const u of [0.42, 0.6, 0.78]) { const q = m[floor(u * m.length)]; g.moveTo(q[0] - 1, q[1] - 3.4); g.lineTo(q[0] + 1.4, q[1] + 1.6); } }, 0.7);
  fore(1); if (!flat) hind(3);
  // body: high at the shoulder, tucked up behind the ribs
  c.save(); c.translate(sx, sy); c.rotate(back);
  const L = hypot(sx - hx, sy - hy), spikes = [];
  for (let i = 0; i < 7; i++) { const u = i / 6, x = 6 - u * (L + 4), y = -22.6 + smooth(u * 1.1) * 14, h = (11 - abs(u - 0.22) * 9.6) * (1 + crest * 0.3); spikes.push(poly([[x + 4.6, y + 4], [x - 5 - crest, y - h], [x - 5.4, y + 4.6]])); }
  merge(c, fin, spikes, 1.9);
  const body = (g) => { g.moveTo(18, -9); g.bezierCurveTo(14, -27, -6, -29, -17, -19); g.bezierCurveTo(-26, -10, -L + 6, -10, -L - 4, -8); g.bezierCurveTo(-L - 13, -5, -L - 11, 8, -L - 2, 8.6); g.bezierCurveTo(-L + 12, 8, -26, 1, -17, 9); g.bezierCurveTo(-8, 18, 13, 17, 19, 6); g.closePath(); };
  shape(c, skin, body);
  within(c, body, (g) => {
    spot(g, belly, (e) => { e.moveTo(24, 5); e.bezierCurveTo(6, 6, -12, 5, -22, 1.6); e.bezierCurveTo(-36, 1, -L, 5, -L - 14, 9); e.lineTo(-L, 26); e.lineTo(24, 26); e.closePath(); }, 0.85);
    for (let i = 0; i < 5; i++) line(g, fin, 3.4 - i * 0.2, (e) => { const x = -2 - i * 8.6; e.moveTo(x, -30); e.quadraticCurveTo(x - 3, -13, x + 1.4, -5 + (i % 2) * 2); }, 0.62);
  });
  round(c, body, -8, -3, 32); c.restore();
  if (!flat) hind(2);
  // head slung low in front of the shoulders, most of it jaw
  const hd = turned(sx + 13, sy - 4, neck)(15, 0);
  limb(c, [[sx + 5, sy - 3], [hd[0] - 1, hd[1]]], [13.4, 10.6], skin);
  c.save(); c.translate(...hd); c.rotate(neck * 0.8 + (curl ? 0.1 : 0)); c.scale(1.08, 1.08);
  const ears = mixHex(skin, '#3a1c44', 0.34), ear = (d) => (g) => { const q = turned(-4, -7.6, -1.2 + crest * 0.34 + d); g.moveTo(...q(-5, 1)); g.bezierCurveTo(...q(-8, -10), ...q(-5, -19), ...q(-1, -25)); g.bezierCurveTo(...q(3, -17), ...q(6.4, -9), ...q(5, 2)); g.closePath(); };
  shape(c, darker(ears, 0.24), ear(0.42));
  const J = jaw; c.save(); c.translate(-3, 4); c.rotate(J);
  const low = (g) => { g.moveTo(-6, -4); g.bezierCurveTo(-9, 7, 3, 11.4, 13, 10); g.bezierCurveTo(23, 9.4, 27.6, 5, 27, -0.6); g.bezierCurveTo(26, -3, 23, -2.4, 20, -1); g.lineTo(4, -2); g.closePath(); };
  if (J > 0.16) { shape(c, '#4a1c30', poly([[-4, -2], [20, 0], [24 - J * 4, -4 - J * 18], [2, -8 - J * 6]]), 1.6); spot(c, '#c26470', oval(10, -1.4 - J * 2, 9, 2.8, -J * 0.34)); }
  for (const [x, l] of [[16.4, 4.4], [10, 3.6]]) shape(c, '#f3e6c4', horn(x, 1, 1.9, 0.05, l, 0.3), 1.3);
  shape(c, mixHex(skin, belly, 0.55), low); round(c, low, 8, 2, 20, 0.9); c.restore();
  for (const [x, l] of [[19.4, 5.6], [13, 4.4], [7.4, 4]]) shape(c, '#f3e6c4', horn(x, 2.6, 1.9, PI, l, 0), 1.3);
  const top = (g) => { g.moveTo(-10, 6); g.bezierCurveTo(-15, -7, -8, -16.6, 3, -15.4); g.bezierCurveTo(9.6, -15, 12.4, -10, 17, -9.4); g.bezierCurveTo(24.6, -10.4, 28.8, -7, 28.4, -1.4); g.bezierCurveTo(28, 4, 23, 4.2, 18, 3); g.bezierCurveTo(10, 2.4, 4, 8, -3, 9); g.bezierCurveTo(-7, 9.4, -9.4, 8, -10, 6); g.closePath(); };
  shape(c, skin, top); round(c, top, 5, -4, 22);
  line(c, darker(skin, 0.42), 1.2, (g) => { g.moveTo(17.6, -6.4); g.quadraticCurveTo(15.6, -4, 16.6, -1.4); g.moveTo(14, -7.4); g.quadraticCurveTo(12, -4, 13.4, -0.6); }, 0.7); // a snarl
  for (const [x, y] of [[-5.4, -8], [-7, -3.4], [-2.6, -11.4]]) spot(c, fin, oval(x, y, 1.8, 1.4), 0.6);
  spot(c, darker(skin, 0.55), oval(25, -5.6, 2.3, 1.7, 0.3));
  eye(c, 6.2, -5.4, 5.6, 5, { s: 1, col: '#ffcf4a', slit: 0.2, look, down: 0.1, lid, tilt: -0.55, shut, skin: darker(skin, 0.2), socket: 1.22, w: 1.9, halo: f > 0.6 ? 0 : 0.42 });
  shape(c, ears, ear(0)); spot(c, mixHex(belly, ears, 0.35), (g) => { const q = turned(-4, -7.6, -1.2 + crest * 0.34); g.moveTo(...q(-1.6, -1)); g.bezierCurveTo(...q(-4.4, -9), ...q(-3, -15), ...q(-1, -20)); g.bezierCurveTo(...q(1.6, -14), ...q(3.2, -8), ...q(2.4, -1)); g.closePath(); });
  c.restore();
  if (curl) limb(c, tl, [8, 6, 5, 3.6, 1.6], skin, { n: 7 });
  if (flat) { hind(3); hind(2); }
  fore(0);
  if (curl) zzz(c, 44, -34, t, s);
}
/** A clawed paw, flat on the floor. `len` is how long the claws are. */
function claws(c, x, y, r, col, rot = 0, len = 1.3) {
  c.save(); c.translate(x, y); c.rotate(rot);
  const toes = [];
  for (let i = 0; i < 3; i++) {
    const tx = r * (-0.3 + i * 0.6), ty = -r * 0.42;
    shape(c, i === 2 ? '#f3e6c4' : '#dfcda6', (g) => { g.moveTo(tx, ty - r * 0.36); g.bezierCurveTo(tx + r * len * 0.6, ty - r * 0.8, tx + r * len, ty - r * 0.2, tx + r * len * 1.02, 0.6); g.quadraticCurveTo(tx + r * len * 0.6, -r * 0.42, tx, ty + r * 0.34); g.closePath(); }, 1.5);
    toes.push(oval(tx, ty, r * 0.44, r * 0.42));
  }
  merge(c, col, [oval(-r * 0.3, -r * 0.62, r * 0.92, r * 0.64), ...toes], 1.9);
  spot(c, lighter(col, 0.2), oval(-r * 0.5, -r * 0.86, r * 0.42, r * 0.22), 0.7); c.restore();
}

// ----------------------------------------------------------------- bloater ---
/** A great soft lantern of a thing on legs too small for it, holding its breath. */
function bloater(c, { t, s, r, act, k, fall }) {
  const skin = pick(['#a3b04c', '#b5a648', '#8fae62', '#b89a56'], r(1)), light = pick(['#ffe27a', '#ffd06a', '#f2f08a'], r(2)), pants = pick(['#6a5a78', '#7a5140', '#4f6672'], r(3));
  let puff = sin(t * 2 + s) * 0.018, sq = sin(t * 2 + s + 1) * 0.02, x = 0, y = -53, tilt = sin(t * 1.1 + s) * 0.03, hot = 0.5 + sin(t * 2 + s) * 0.12, wob = 0.7, shut = blinkAt(t, s), look = 0.5 + sin(t * 0.5 + s) * 0.4, cheek = 1, mouth = 0, scared = 0;
  let feet = [[-11, 0, 0], [13, 0, 0]], arms = [[-0.5 + sin(t * 2 + s) * 0.08, 0.3], [0.85 - sin(t * 2 + s) * 0.08, -0.3]];
  if (act === 'walk') {
    const w = (t * 0.95 + s * 0.31) * TAU, n = step(w / TAU), f = step(w / TAU + 0.5); // waddles: all of it goes over to the standing foot
    feet = [[n[0] * 9 - 4, -n[1] * 5, n[1] * 0.35], [f[0] * 9 + 6, -f[1] * 5, f[1] * 0.35]]; tilt = sin(w + 0.4) * 0.11; x = sin(w + 0.4) * 4; y = -53 - abs(cos(w)) * 2.4; sq = cos(w * 2) * 0.035; wob = 1.5; look = 0.9;
    arms = [[-0.6 + sin(w) * 0.4, 0.3], [0.9 + sin(w) * 0.4, -0.3]];
  } else if (act === 'attack') {
    const q = blow(k); puff = q.back * 0.13 - q.hit * 0.07; hot = 0.5 + q.back * 0.5; wob = 1 + q.back * 3; shut = q.back > 0.4 ? 1 : 0; mouth = q.hit; cheek = 1 + q.back * 0.7 - q.hit; tilt = -q.back * 0.1 + q.hit * 0.14; x = -q.back * 3 + q.hit * 5; look = 1;
    arms = [[-0.6 - q.back * 0.7, 0.2], [1 + q.back * 0.6, -0.2]]; if (k > 0.5 && k < 0.98) spores(c, 44 + x, y - 4, (k - 0.5) / 0.48, s, light, 1);
  } else if (act === 'sleep') { y = -41; sq = 0.1 + sin(t * 1.1 + s) * 0.02; puff = sin(t * 1.1 + s) * 0.02; shut = 1; hot = 0.3 + sin(t * 1.1 + s) * 0.1; feet = [[-9, 0, 0], [15, 0, 0]]; tilt = 0.04; arms = [[-0.2, 0.2], [0.4, 0]]; }
  // it swells, it goes off, and there is only the skin of it left
  if (fall >= 0.34) { burst(c, (fall - 0.34) / 0.66, s, skin, light, pants); return; }
  if (fall) { const u = smooth(fall / 0.34); puff = u * 0.24; hot = 0.5 + u * 0.7; scared = 1; wob = 1 + sin(u * 20) * 2; cheek = 1.8; y = -53 - u * 5; arms = [[-1.4, 0.1], [1.5, -0.1]]; shut = 0; look = 0; }
  const R = 41 * (1 + puff), rx = R * (1 + sq), ry = R * (1.0 - sq), n = 16, rim = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, q = 1 + (sin(a * 2 + t * 2.1 + s) * 0.012 + sin(a * 3 - t * 2.9) * 0.012) * wob + max(0, sin(a)) * 0.05 + sin(a * 2 + s * 1.7) * 0.022 + sin(a * 3 + s * 2.9) * 0.02; rim.push([cos(a) * rx * q * 1.03, sin(a) * ry * q * 1.03]); }
  const at = turned(x, y, tilt);
  const leg = (i) => {
    const far = i === 1, h = at(far ? 14 : -12, ry * 0.86), [ax, ay, rot] = feet[i], col = far ? darker(skin, 0.3) : darker(skin, 0.1);
    foot(c, ax, ay, 6, col, { rot, toes: 3 }); limb(c, [h, [ax - 1, ay - 7]], [8.6, 6.4], far ? darker(pants, 0.26) : pants, { more: [tatters([ax - 1, ay - 7], 0, 6.8, s + i, 0.8)] });
  };
  const arm = (i) => { const far = i === 1, h = at(far ? 27 : -30, 2), p = hang(h[0], h[1], arms[i][0] + tilt, arms[i][1], 9, 9), col = far ? darker(skin, 0.24) : skin; limb(c, p, [5.6, 4.4, 3.4], col); hand(c, p[2][0], p[2][1], heading(p[1], p[2]), 4, col, { len: 1.6, fan: 0.6 }); };
  glow(c, x, y, R * 1.75, light, 0.3 * hot);
  arm(1); leg(1); leg(0);
  c.save(); c.translate(x, y); c.rotate(tilt);
  // sacs that have pushed right out of its back
  for (const [a, q] of [[-2.5, 11.4], [-1.9, 9], [-2.95, 7.6]]) sac(c, cos(a) * rx * 0.97, sin(a) * ry * 0.97, q * (1 + puff + sin(t * 2.3 + a * 5) * 0.05), light, hot, skin);
  const body = loop(rim);
  c.beginPath(); body(c); inked(c);
  const g = c.createRadialGradient(-2, 4, R * 0.08, 0, 0, R * 1.08), core = mixHex(skin, light, 0.42 + hot * 0.5);
  g.addColorStop(0, tint(mixHex(core, '#fffbe0', 0.3 * hot))); g.addColorStop(0.45, tint(mixHex(skin, light, 0.26 + hot * 0.34))); g.addColorStop(0.8, tint(skin)); g.addColorStop(1, tint(darker(skin, 0.34)));
  c.fillStyle = g; c.fill();
  within(c, body, (q) => {
    // what floats inside it
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4 + s, d = R * (0.36 + 0.42 * hash(s + i * 3.1)), px = cos(a + sin(t * 0.5 + i) * 0.12) * d - 6, py = sin(a) * d * 0.9 + sin(t * 0.9 + i * 2) * 1.6, pr = 4 + hash(s * 2 + i) * 5.6;
      spot(q, darker(skin, 0.24), oval(px, py, pr + 1.4, pr + 1.4), 0.34); spot(q, mixHex(light, '#ff9a3a', 0.42), oval(px, py, pr, pr), 0.5 + hot * 0.4); spot(q, light, oval(px - pr * 0.16 * lit, py - pr * 0.18, pr * 0.62, pr * 0.6), 0.6 + hot * 0.4); spot(q, '#fffbe6', oval(px - pr * 0.34 * lit, py - pr * 0.38, pr * 0.22, pr * 0.18), 0.9);
    }
    // the last of its trousers, and the belt that gave up
    spot(q, pants, (e) => { e.moveTo(-60, ry * 0.62); e.quadraticCurveTo(0, ry * 0.92, 60, ry * 0.58); e.lineTo(60, 60); e.lineTo(-60, 60); e.closePath(); });
    line(q, INK, 1.5, (e) => { e.moveTo(-60, ry * 0.62); e.quadraticCurveTo(0, ry * 0.92, 60, ry * 0.58); }, 0.8);
  });
  round(c, body, 0, 0, R, 0.92);
  for (const [w, col] of [[4.4, INK], [1.9, pick(['#5a4a44', '#8a6a48', '#7a7470'], r(4))]]) line(c, col, w, (q) => { for (const [a, l, d] of [[-1.42, 9, -5], [-1.28, 11, 2], [-1.14, 8, 7]]) { const hx = cos(a) * rx * 1.02, hy = sin(a) * ry * 1.02; q.moveTo(hx, hy); q.quadraticCurveTo(hx + d * 0.2, hy - l, hx + d + sin(t * 2 + a) * 1.2, hy - l * 0.9); } });
  line(c, '#fffbe6', 4.4, (e) => e.ellipse(0, 0, rx * 0.82, ry * 0.82, 0, lit > 0 ? PI * 1.13 : PI * 1.67, lit > 0 ? PI * 1.33 : PI * 1.87), 0.72); spot(c, '#fffbe6', oval(lit > 0 ? -rx * 0.36 : rx * 0.36, -ry * 0.76, 3, 2.1, lit * -0.4), 0.72);
  // a small worried face in all that
  const fx = 14 + look * 3, fy = -9, e = { col: '#fbffd2', skin: darker(skin, 0.06), shut, look: look * 0.8, down: scared ? 0 : 0.2, socket: 1.2, pupil: scared ? 0.28 : 0.42, halo: 0.2, lid: scared ? 0 : 0.2, tilt: -0.34 };
  eye(c, fx - 9.4, fy, 5.6 + scared, 6.4 + scared, { ...e, s: -1 }); eye(c, fx + 8.4, fy - 0.6, 4.9 + scared, 5.8 + scared, { ...e, s: 1 });
  line(c, darker(skin, 0.6), 1.9, (q) => { q.moveTo(fx - 14.4, fy - 8.6 - scared * 2); q.quadraticCurveTo(fx - 9, fy - 12.6 - scared * 2, fx - 5.4, fy - 12 - scared * 2); q.moveTo(fx + 12.8, fy - 9 - scared * 2); q.quadraticCurveTo(fx + 8.8, fy - 12.4 - scared * 2, fx + 5.2, fy - 12 - scared * 2); });
  for (const [d, q] of [[-11.4, 6], [9.6, 5.2]]) { spot(c, mixHex(skin, '#f08a5a', 0.55), oval(fx + d, fy + 11, q * cheek, q * 0.86 * cheek), 0.62); line(c, darker(skin, 0.46), 1.3, (v) => v.arc(fx + d, fy + 11, q * cheek, d < 0 ? 0.2 : PI * 0.45, d < 0 ? PI * 0.62 : PI * 0.86), 0.7); }
  if (mouth > 0.1) maw(c, fx - 0.6, fy + 13, 4.4 + mouth * 3, 4 + mouth * 8, { line: 1.4 }); else if (scared) maw(c, fx - 0.6, fy + 13, 5, 6, { line: 1.4 }); else shape(c, '#4a1c30', oval(fx - 0.6, fy + 12, 2, 1.7), 1.3);
  c.restore();
  arm(0);
  if (act === 'sleep') zzz(c, 34, -74, t, s);
}
function sac(c, x, y, r, light, hot, skin) {
  shape(c, mixHex(skin, light, 0.5), oval(x, y, r, r));
  const g = c.createRadialGradient(x - r * 0.2 * lit, y - r * 0.2, 0, x, y, r); g.addColorStop(0, '#fffbe0'); g.addColorStop(0.35, tint(light)); g.addColorStop(1, rgba(mixHex(light, '#e8782e', 0.6), 0.55 + hot * 0.3));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); spot(c, '#ffffff', oval(x - r * 0.36 * lit, y - r * 0.44, r * 0.24, r * 0.16, -0.5 * lit), 0.9);
}
/** Breath with lights in it: soft puffs, going out from (x, y) as k runs 0..1. */
function spores(c, x, y, k, s, col, aim = 0) {
  const e = 1 - (1 - k) * (1 - k);
  for (let i = 0; i < 9; i++) {
    const a = aim ? (hash(s + i) - 0.5) * 0.9 : (i / 9) * TAU + hash(s + i), d = e * (aim ? 14 + hash(i * 3 + s) * 34 : 26 + hash(i * 3 + s) * 34), q = (3 + hash(i * 5 + s) * 5) * (0.6 + e), px = x + cos(a) * d, py = y + sin(a) * d - e * 6;
    c.globalAlpha = (1 - k) * 0.85 * veil; c.fillStyle = tint(mixHex(col, '#c9b45a', 0.4)); c.beginPath(); c.arc(px, py, q, 0, TAU); c.fill();
    c.fillStyle = '#fffbe0'; c.beginPath(); c.arc(px - q * 0.3 * lit, py - q * 0.3, q * 0.36, 0, TAU); c.fill();
  }
  c.globalAlpha = veil;
}
/** After: a flash, a ring, a cloud, and an empty bag settling onto its feet. */
function burst(c, k, s, skin, light, pants) {
  const u = smooth(k * 2.2), settle = smooth(k * 1.7), h = mix(46, 9, settle) + sin(k * 16) * (1 - k) * 4, w = mix(38, 40, settle);
  for (const [x, col] of [[-22, darker(skin, 0.1)], [24, darker(skin, 0.3)]]) foot(c, x + (x > 0 ? settle * 7 : -settle * 7), 0, 6, col, { rot: x > 0 ? -0.2 * settle : 0.1 });
  const bag = loop([[-w, -1], [-w * 0.98, -h * 0.5], [-w * 0.62, -h * 0.94], [-w * 0.34, -h * 0.66], [-w * 0.06, -h * 1.16], [w * 0.22, -h * 0.74], [w * 0.5, -h * 1.02], [w * 0.8, -h * 0.5], [w, -h * 0.3], [w, 0], [0, 1.6]]);
  shape(c, mixHex(skin, '#b7a77c', 0.25 * settle), bag);
  within(c, bag, (q) => { spot(q, pants, rrect(-w * 1.1, -h * 0.34, w * 2.2, h, 3)); line(q, darker(skin, 0.4), 1.6, (e) => { for (const x of [-0.52, -0.1, 0.36]) { e.moveTo(w * x, -h * 1.2); e.quadraticCurveTo(w * (x + 0.05), -h * 0.7, w * (x - 0.06), -h * 0.36); } }, 0.6); });
  round(c, bag, 0, -h * 0.5, w, 0.8);
  // its eyes, shut, in the folds
  line(c, INK, 1.9, (e) => { const y = -h * 0.62; e.moveTo(w * 0.36, y); e.quadraticCurveTo(w * 0.44, y + 3, w * 0.52, y); e.moveTo(w * 0.62, y + 1); e.quadraticCurveTo(w * 0.69, y + 3.6, w * 0.76, y + 1); });
  if (k < 1) {
    spores(c, 0, -50, clamp(k * 1.05), s, light); spores(c, -6, -44, clamp(k * 1.4), s + 7, light); if (k < 0.5) glow(c, 0, -50, 40 + u * 60, light, (1 - k * 2) * 0.9);
    if (k < 0.42) line(c, '#fff3c0', 7 * (1 - k / 0.42) + 0.5, (e) => e.arc(0, -50, 26 + u * 52, 0, TAU), 1 - k / 0.42);
  }
}

// ------------------------------------------------------------------- alpha ---
/** A hill that got up. Stone and scrap have grown into its back, and other things have grown on them. */
function alpha(c, { t, s, r, act, k, fall }) {
  const skin = pick(['#7f8b9a', '#8b8794', '#79908c', '#94887e'], r(1)), stone = pick(['#a2977f', '#988c86', '#a89a78'], r(2)), rust = pick(['#b5602f', '#a8503a', '#c07a34'], r(3)), wrap = pick(['#7a5140', '#5f6a48', '#6a5170'], r(4));
  const b = sin(t * 1.3 + s);
  let hx = -4, hy = -50, lean = 0.04 + b * 0.008, roll = sin(t * 0.5 + s) * 0.08, breath = b * 0.8, open = 0, look = 0.6 + sin(t * 0.4 + s) * 0.4, shut = blinkAt(t, s), glare = 0.22;
  let feet = [[-22, 0, 0], [22, 0, 0]], fists = [[-6 + b, -25], [58 - b, -25]], swing = null, dust = 0;
  if (act === 'walk') {
    const w = (t * 0.55 + s * 0.31) * TAU, n = step(w / TAU), f = step(w / TAU + 0.5); // on its knuckles, one side and then the other
    feet = [[n[0] * 17 - 16, -n[1] * 9, n[1] * 0.35], [f[0] * 17 + 18, -f[1] * 9, f[1] * 0.35]]; hy = -50 - abs(sin(w)) * 2.6; hx = -4 + sin(w * 2) * 1.4; lean = 0.09 + sin(w) * 0.04; roll = -sin(w) * 0.07; look = 1;
    fists = [[-2 + f[0] * 20, -25 - f[1] * 13], [56 + n[0] * 18, -25 - n[1] * 13]];
  } else if (act === 'attack') {
    // both fists all the way up, then the floor
    const q = blow(k), up = q.back; look = 1; shut = 0; glare = 0.4; open = 3 + up * 3 + q.hit * 6; lean = 0.02 - up * 0.17 + q.hit * 0.3; hy = -50 - up * 3 + q.hit * 9; hx = -4 - up * 5 + q.hit * 6; roll = -up * 0.16 + q.hit * 0.06;
    feet = [[-28, 0, 0], [28, 0, 0]]; dust = k >= 0.6 && k < 0.98 ? (k - 0.6) / 0.38 : 0;
    // [angle, how far out] from each shoulder: up in front, over the head, and down again
    const go = (rest, top, end) => (k < 0.5 ? [mix(rest[0], top[0], up), mix(rest[1], top[1], up)] : k < 0.62 ? [mix(top[0], end[0], q.hit), mix(top[1], end[1], q.hit)] : [mix(rest[0], end[0], q.hit), mix(rest[1], end[1], q.hit)]);
    swing = [go([0.26, 92], [2.86, 80], [0.6, 93]), go([0.3, 93], [2.9, 82], [0.62, 92])];
  } else if (act === 'sleep') { hy = -25; hx = -14; lean = 0.24 + b * 0.012; breath = b * 1.6; roll = 0.26; shut = 1; feet = [[24, 0, -0.1], [44, 0, -0.1]]; fists = [[4, -23], [62, -24]]; }
  const f = smooth(fall);
  if (f) {
    // the knees, then the seat, then the head: a rockfall that stays where it lands
    const sit = smooth(fall * 1.7), bow = smooth(fall * 1.6 - 0.6); hy = mix(-50, -22, sit) - sin(clamp(fall * 1.7 - 0.75) * PI) * 4; hx = mix(-4, -20, f); lean = mix(0.04, 0.62, bow) - sin(sit * PI) * 0.1; roll = mix(0, 0.2, bow); glare = 0.2 + f; shut = fall > 0.8 ? 1 : 0; open = sin(f * PI) * 6;
    feet = [[mix(-22, 20, sit), 0, 0], [mix(22, 42, sit), 0, 0]]; fists = [[mix(-6, 2, bow), -24 + sit * 2], [mix(58, 84, bow), -25 + sit * 2]]; dust = fall > 0.42 && fall < 0.95 ? (fall - 0.42) / 0.53 : 0;
  }
  const at = turned(hx, hy, lean), low = act === 'sleep' || f > 0.35;
  const leg = (i) => {
    const far = i === 1, h = at(far ? 14 : -14, -2), [ax, ay, rot] = feet[i], col = far ? darker(skin, 0.26) : skin, p = reach(h[0], h[1], ax - 2, ay - 11, 22, 23, -1), cut = along(p[0], p[1], 0.9);
    limb(c, p, [15.4, 13.4, 11.4], col, { n: 7 }); foot(c, ax - 2, ay, 11.6, far ? darker(skin, 0.3) : darker(skin, 0.1), { rot, toes: 3 });
    limb(c, [p[0], cut], [17, 16.4], far ? darker(wrap, 0.24) : wrap, { more: [tatters(cut, heading(p[0], p[1]), 16.4, s + i, low ? 0.35 : 1.7)] });
  };
  const arm = (i) => {
    const far = i === 1, h = at(far ? 33 : -30, far ? -72 : -70), w = swing && swing[i], [px, py] = w ? [h[0] + sin(w[0]) * w[1], h[1] + cos(w[0]) * w[1]] : fists[i], col = far ? darker(skin, 0.24) : skin, p = reach(h[0], h[1], px, py, 47, 47, 1);
    limb(c, p, [21, 14, 17.6], col, { n: 9 }); const e = p[2], a = heading(p[1], p[2]);
    // the wrist is bound with whatever it broke out of
    const m = along(p[1], p[2], 0.74), n = along(p[1], p[2], 0.5); limb(c, [n, m], [16.6, 18.4], far ? darker(rust, 0.3) : rust, { n: 2 });
    line(c, darker(rust, 0.5), 1.6, (g) => { for (const u of [0.54, 0.7]) { const q = turned(...along(p[1], p[2], u), -a); g.moveTo(...q(-14, 0)); g.quadraticCurveTo(...q(0, 5), ...q(14, 0)); } }, 0.8);
    fist(c, e[0] + sin(a) * 6, e[1] + cos(a) * 6, abs(a) > 0.9 ? a : a * 0.45, 20.4, col);
    if (!far) pauldron();
  };
  // scrap grown into the near shoulder, with its rivets still in
  const pauldron = () => {
    c.save(); c.translate(...at(-30, -72)); c.rotate(lean * 0.8);
    const plate = (g) => { g.moveTo(-26, 8); g.lineTo(-24, -14); g.quadraticCurveTo(-14, -28, 4, -27); g.lineTo(22, -18); g.lineTo(25, 2); g.lineTo(12, -1); g.lineTo(8, 9); g.lineTo(-6, 4); g.lineTo(-12, 13); g.closePath(); };
    shape(c, rust, plate);
    within(c, plate, (g) => { spot(g, '#e6b84a', poly([[-30, -4], [-28, -14], [28, -14], [28, -4]])); for (let i = 0; i < 7; i++) spot(g, '#3a2a30', poly([[-28 + i * 9, -4], [-24 + i * 9, -14], [-19.6 + i * 9, -14], [-23.6 + i * 9, -4]])); spot(g, darker(rust, 0.4), oval(-14, 9, 9, 4, -0.3), 0.5); spot(g, darker(rust, 0.4), oval(14, -20, 7, 3, 0.4), 0.5); });
    round(c, plate, 0, -6, 29); for (const [px, py] of [[-20.6, 4], [-16, -18], [4, -22], [18.6, -9 - 6], [20, -1], [1, 1.6]]) { spot(c, INK, oval(px, py, 2.5, 2.5)); spot(c, '#e8d8b0', oval(px - 0.5 * lit, py - 0.6, 1.4, 1.4)); }
    c.restore();
  };
  arm(1);
  leg(1); if (!low) leg(0);
  c.save(); c.translate(hx, hy); c.rotate(lean);
  // behind the shoulders: slabs, a bent plate, a pipe
  const slab = (pts, col, cut) => { shape(c, col, poly(pts)); spot(c, lighter(col, 0.3), poly([pts[0], pts[1], pts[2], cut]), 0.8); spot(c, darker(col, 0.32), poly([pts[2], pts[3], pts[4] || pts[0], cut]), 0.75); };
  const v = breath;
  limb(c, [[-34, -78], [-47, -108 - v]], [5.4, 5.4], '#8c98a0', { n: 2 }); shape(c, '#5a636c', oval(-47, -109 - v, 7, 3.6, -0.4)); spot(c, '#2a1c26', oval(-47.2, -109.2 - v, 4.4, 2, -0.4));
  slab([[-52, -44], [-67, -66 - v], [-52, -86 - v], [-34, -72], [-36, -40]], darker(stone, 0.12), [-50, -64]);
  slab([[-30, -70], [-31, -104 - v], [-13, -121 - v], [4, -104 - v], [6, -76]], stone, [-12, -98]);
  slab([[4, -76], [9, -104 - v], [24, -112 - v], [33, -96], [28, -74]], darker(stone, 0.1), [20, -96]);
  // moss, and something small that has done well up there
  merge(c, '#7d9a4a', [[-28, -103, 5], [-22, -110, 6.4], [-13, -117, 8], [-4, -111, 7], [3, -104, 5.4], [-24, -101, 4], [-9, -107, 5]].map(([px, py, q]) => oval(px, py - v, q, q)), 1.8);
  spot(c, '#a3bd62', oval(-18, -118 - v, 4.4, 2.6, -0.5), 0.8); spot(c, '#a3bd62', oval(-6, -115 - v, 3, 1.8, 0.4), 0.6);
  sprig(c, -12, -123 - v, 15, sin(t * 1.6 + s) * 0.12 + (f ? 0.5 * f : 0), pick(['#f0a53a', '#e8776a', '#f2e6c0'], r(5)));
  const u = breath * 0.6, body = (g) => { g.moveTo(-24, 6); g.bezierCurveTo(-38, -8, -58 - u, -36, -55 - u, -60); g.bezierCurveTo(-52, -84 - v, -28, -95 - v, 0, -92 - v); g.bezierCurveTo(28, -92 - v, 53, -82, 53 + u, -60); g.bezierCurveTo(53, -38, 36, -12, 26, 6); g.quadraticCurveTo(0, 14, -24, 6); g.closePath(); };
  shape(c, skin, body);
  within(c, body, (g) => {
    spot(g, lighter(skin, 0.2), (e) => { e.moveTo(4, -80); e.bezierCurveTo(20, -88, 50, -76, 52, -56); e.bezierCurveTo(48, -40, 26, -36, 14, -42); e.bezierCurveTo(6, -36, 0, -40, -2, -48); e.bezierCurveTo(-4, -62, -2, -74, 4, -80); e.closePath(); }, 0.6);
    line(g, darker(skin, 0.4), 1.8, (e) => { e.moveTo(14, -42); e.quadraticCurveTo(17, -56, 13, -68); e.moveTo(-2, -47); e.quadraticCurveTo(5, -36, 14, -41.6); e.quadraticCurveTo(30, -35, 46, -47); e.moveTo(8, -27); e.quadraticCurveTo(16, -24, 26, -27); e.moveTo(8, -15); e.quadraticCurveTo(15, -12, 23, -15); }, 0.6);
    for (const [px, py, q] of [[-44, -40, 4], [-38, -30, 2.6], [-20, -18, 3.4], [-30, -48, 2.4]]) spot(g, darker(skin, 0.26), oval(px, py, q * 1.3, q), 0.5);
    spot(g, wrap, (e) => { e.moveTo(-60, -10); e.quadraticCurveTo(0, 8, 60, -12); e.lineTo(60, 30); e.lineTo(-60, 30); e.closePath(); }); line(g, INK, 5.6, (e) => { e.moveTo(-60, -10); e.quadraticCurveTo(0, 8, 60, -12); }); line(g, '#d8bd84', 2.6, (e) => { e.moveTo(-60, -10); e.quadraticCurveTo(0, 8, 60, -12); });
  });
  round(c, body, -2, -42, 58);
  // the front skirt of the wrap, and a knot
  shape(c, wrap, (g) => { g.moveTo(-9, -1); g.lineTo(22, -2); g.lineTo(21, 15); g.lineTo(15, 11); g.lineTo(9, 19); g.lineTo(3, 12); g.lineTo(-5, 17); g.closePath(); }); shape(c, '#d8bd84', oval(8, -0.6, 4.4, 3.8), 1.6);
  // and the head, which is hardly there
  c.save(); c.translate(31, -72); c.rotate(roll - lean * 0.6);
  shape(c, darker(skin, 0.14), oval(-13, -6, 4.4, 5.4, -0.3));
  const j = open, head = (g) => { g.moveTo(-13, -7); g.bezierCurveTo(-14, -25, 14, -26, 15.4, -10); g.bezierCurveTo(19.4, -7, 22, 1, 20.4, 7 + j * 0.5); g.bezierCurveTo(18, 15 + j, 4, 17 + j, -5, 13 + j * 0.8); g.bezierCurveTo(-13, 9, -14, 0, -13, -7); g.closePath(); };
  shape(c, lighter(skin, 0.08), head); round(c, head, 2, -4, 20);
  const e = { col: '#ffc24a', skin: darker(skin, 0.1), lid: glare, tilt: 0.42, shut, look, down: 0.1, socket: 1.24, pupil: 0.42, halo: f > 0.6 ? 0 : 0.55 };
  eye(c, 2.4 + look, -4.6, 3.9, 3.9, { ...e, s: -1 }); eye(c, 12.4 + look * 0.6, -5, 3.3, 3.5, { ...e, s: 1 });
  shape(c, darker(skin, 0.12), (g) => { g.moveTo(-6, -9.4); g.quadraticCurveTo(0, -14, 7.4, -8.6); g.quadraticCurveTo(12, -13, 18, -9.4); g.quadraticCurveTo(17.4, -5.4, 12, -7); g.quadraticCurveTo(7.4, -5, 2, -7); g.quadraticCurveTo(-4, -5.6, -6, -9.4); g.closePath(); }, 1.5); // one long brow
  spot(c, darker(skin, 0.5), oval(7.4 + look, 0.8, 1.1, 0.8)); spot(c, darker(skin, 0.5), oval(10.2 + look, 0.7, 1, 0.8));
  if (open > 1) maw(c, 7.4, 6.6 + j * 0.3, 9.6, j + 2.4, { up: [[-0.3, 3, 1], [0.3, 2.6, 0.8]], line: 1.5, tongue: 1 }); else line(c, INK, 1.9, (g) => { g.moveTo(-4, 7.4); g.quadraticCurveTo(7, 4.4, 17.4, 6); });
  shape(c, '#f0e2bf', horn(-0.6, 9 + j * 0.8, 2.6, -0.1, 8.6, 0.6), 1.5); shape(c, '#f0e2bf', horn(14.6, 8.6 + j * 0.8, 2.3, 0.1, 7.4, 0.4), 1.5);
  c.restore();
  c.restore();
  if (low) leg(0);
  arm(0);
  if (dust) cloud(c, f ? 14 : 72, f ? 74 : 40, dust, s);
  if (act === 'sleep') zzz(c, 48, -122, t, s);
}
/** A fist like a boulder: four knuckles down and a thumb in front. */
function fist(c, x, y, a, R, col) {
  c.save(); c.translate(x, y); c.rotate(-a);
  const main = rrect(-R * 0.98, -R * 0.86, R * 1.96, R * 1.6, R * 0.56), parts = [main];
  for (let i = 0; i < 4; i++) parts.push(oval(-R * 0.69 + i * R * 0.46, R * 0.52, R * 0.29, R * 0.36));
  merge(c, darker(col, 0.08), parts); round(c, main, 0, 0, R * 1.1);
  for (let i = 0; i < 4; i++) spot(c, lighter(col, 0.1 - i * 0.03), oval(-R * 0.69 + i * R * 0.46, R * 0.54, R * 0.26, R * 0.32));
  line(c, darker(col, 0.5), 1.8, (g) => { for (let i = 0; i < 3; i++) { g.moveTo(-R * 0.46 + i * R * 0.46, R * 0.12); g.lineTo(-R * 0.46 + i * R * 0.46, R * 0.7); } }, 0.85);
  limb(c, [[R * 0.8, -R * 0.42], [R * 0.72, R * 0.02], [R * 0.3, R * 0.24]], [R * 0.28, R * 0.28, R * 0.24], lighter(col, 0.04), { n: 4 });
  c.restore();
}
/** Dust thrown up along the floor, all one cloud, thinning as k runs 0..1. */
function cloud(c, x, w, k, s) {
  const e = 1 - (1 - k) * (1 - k), bits = [];
  for (let i = 0; i < 9; i++) { const a = i / 8 - 0.5, q = (6 + hash(i * 3 + s) * 7) * (0.35 + w / 110) * (0.75 + e * 0.8) * (1 - k * k * 0.7); bits.push([x + a * w * 2 * (0.6 + e * 0.7), -q * 0.7 - (1 - abs(a) * 1.4) * e * 9 * hash(i + s), q]); }
  for (const [dy, m, col, al] of [[0, 1, '#b89f80', 0.8], [-1.6, 0.8, '#e6d5b4', 0.85]]) spot(c, col, (g) => { for (const [px, py, q] of bits) oval(px - (m < 1 ? q * 0.12 * lit : 0), py + dy, q * m, q * m * 0.92)(g); }, al * (1 - k));
}
/** A stem, two leaves and a flower. */
function sprig(c, x, y, h, a, col) {
  c.save(); c.translate(x, y); c.rotate(a);
  for (const [w, q] of [[4.6, INK], [2, '#6c9a48']]) line(c, q, w, (g) => { g.moveTo(0, 1); g.quadraticCurveTo(2, -h * 0.5, 0, -h); });
  for (const [px, py, rot] of [[4, -h * 0.42, -0.5], [-3.4, -h * 0.6, 0.6 + PI]]) shape(c, '#7fb050', oval(px, py, 4, 2, rot), 1.4);
  const p = []; for (let i = 0; i < 5; i++) p.push(oval(cos((i / 5) * TAU - 0.3) * 3.2, -h + sin((i / 5) * TAU - 0.3) * 3.2, 2.5, 2.5)); merge(c, col, p, 1.4); spot(c, '#7a4a2a', oval(0, -h, 1.8, 1.8)); c.restore();
}

// ------------------------------------------------------------- broodmother ---
/** The mother of all of it. Mostly legs and lantern; the rest of her holds herself like a queen. */
function broodmother(c, { t, s, r, act, k, fall }) {
  const shell = pick(['#63477c', '#70426c', '#514c82'], r(1)), rose = '#d9a3b4', gold = '#e6b860', mint = '#c4ffe4', teal = pick(['#3aa294', '#3f96a8', '#5a9f7a'], r(2)), bone = '#f3e6c4';
  const b = sin(t * 1.2 + s), b2 = sin(t * 1.2 + s - 0.9);
  let tx = 0, ty = b * 1.6, ax = 0, ay = b2 * 2, up = [[26, -96], [21, -124 + b], [42 + b2, -151 + b * 1.4]], head = 0.03 + sin(t * 0.55 + s) * 0.06, flare = 1 + b * 0.02, light = 0.8 + b * 0.05, shut = blinkAt(t, s), open = 0, look = 0.5 + sin(t * 0.4 + s) * 0.4, lid = 0.16;
  // feet: near four from the back, then far four
  const stand = [-94, -40, 56, 112, -72, -14, 80, 132], feet = stand.map((x) => [x, 0]);
  let hands = [[74 + b * 1.5, -116 - b2], [80 - b, -111 + b2]], grip = 0;
  if (act === 'idle' || act === 'sleep') { const g = (t * 0.21 + s * 0.4) % 1, i = floor(t * 0.21 + s * 0.4) % 4; if (g < 0.16 && act === 'idle') feet[i][1] = -sin((g / 0.16) * PI) * 9; } // shifts her weight, one leg at a time
  if (act === 'walk') {
    const p = t * 0.6 + s * 0.31, w = p * TAU; feet.forEach((f, i) => { const q = step(p + [0, 0.5, 0.25, 0.75, 0.5, 0, 0.75, 0.25][i]); f[0] += q[0] * 15; f[1] = -q[1] * 13; });
    ty = sin(w * 2) * 1.8; ay = sin(w * 2 - 1) * 3; ax = -sin(w) * 2; up = [[26, -96], [23 + sin(w) * 2, -124], [46 + sin(w - 0.6) * 3, -150 + sin(w * 2) * 1.4]]; head = 0.05 - sin(w) * 0.04; look = 1;
  } else if (act === 'attack') {
    // she rises over them, everything open, and comes down
    const q = blow(k), u = q.back, h = q.hit; tx = -u * 8 + h * 20; ty = -u * 9 + h * 12; ax = -u * 5 + h * 10; ay = u * 7 - h * 5; flare = 1 + u * 0.16 + h * 0.06; light = 0.8 + u * 0.3; open = 3 + u * 3 + h * 6; look = 1; lid = 0.04; shut = 0;
    up = [[26, -96], [21 - u * 7 + h * 12, -124 - u * 6 + h * 8], [42 - u * 14 + h * 34, -151 - u * 9 + h * 19]]; head = 0.03 - u * 0.16 + h * 0.2; grip = 1;
    hands = [[70 - u * 12 + h * 52, -122 - u * 58 + h * 34], [84 - u * 4 + h * 48, -122 - u * 62 + h * 20]];
    feet[3] = [112 - u * 6 + h * 34, -u * 70 - sin(h * PI) * 10]; feet[7] = [132 - u * 10 + h * 26, -u * 86 - sin(h * PI) * 10];
  } else if (act === 'sleep') { ty = 34 + b * 1.4; ay = 12 + b2 * 2.4; up = [[28, -96], [34, -120], [58, -132 + b]]; head = 0.42 + b * 0.015; shut = 1; light = 0.5 + b * 0.14; flare = 0.86; hands = [[74, -72], [84, -68]]; }
  const f = smooth(fall);
  light = clamp(light);
  if (f) {
    // the legs go one by one, then she folds down over them and the lamps go out
    const d = smooth(fall * 1.5), bow = smooth(fall * 1.5 - 0.5); ty = mix(0, 51, d); ay = mix(0, 7, smooth(fall * 1.7 - 0.5)); tx = d * 4; up = [[26, -96], [mix(21, 46, bow), mix(-124, -112, bow)], [mix(42, 86, bow), mix(-151, -92, bow)]]; head = mix(0.03, 1.02, bow) - sin(clamp(fall * 2) * PI) * 0.24; light = mix(0.85, 0.06, f); flare = mix(1.1, 0.7, bow); shut = fall > 0.75 ? 1 : 0; lid = 0.2 + f * 0.7; open = sin(f * PI) * 7;
    hands = [[mix(74, 128, bow), mix(-116, -56, bow)], [mix(80, 138, bow), mix(-111, -58, bow)]];
    feet.forEach((q, i) => { const g = smooth(fall * 1.8 - i * 0.07); q[0] = mix(q[0], q[0] * 0.86 + (i % 4 < 2 ? -14 : 26), g); q[1] = -sin(g * PI) * 12; });
  }
  const T = (x, y) => [x + tx, y + ty], leg = (i) => {
    const far = i > 3, n = i % 4, base = T([-10, 2, 20, 30][n] + (far ? 5 : 0), [-86, -80, -80, -88][n] - (far ? 5 : 0)), [px, py] = feet[i], col = far ? darker(shell, 0.34) : shell, L = far ? 1.08 : 1;
    const p = reach(base[0], base[1], px, py, 62 * L, 98 * L, n < 2 ? 1 : -1), m = along(p[1], p[2], 0.52), out = n < 2 ? -5 : 5; m[0] += out;
    shape(c, far ? darker(gold, 0.36) : gold, horn(p[1][0], p[1][1] + 2, 4.2, n < 2 ? -0.5 : 0.5, 14, n < 2 ? -3 : 3), 1.9); // a spur on the knee
    const tip = along(m, p[2], 0.34); limb(c, [tip, p[2]], [3.9, 0.9], far ? darker(bone, 0.36) : bone, { n: 3 });
    limb(c, [p[0], p[1], m, tip], [8, 6.6, 4.8, 4], col, { n: 7, tight: 0.8 });
    const g = along(p[1], m, 0.4); limb(c, [along(p[1], m, 0.34), g], [6.2, 5.9], far ? darker(gold, 0.36) : gold, { n: 1, line: 1.7 });
    for (const u of [0.35, 0.62]) { const q = along(p[0], p[1], u); line(c, darker(col, 0.4), 1.6, (e) => { const w = turned(q[0], q[1], -heading(p[0], p[1])); e.moveTo(...w(-6.4, 0)); e.quadraticCurveTo(...w(0, 3.4), ...w(6.4, 0)); }, 0.7); }
  };
  const AX = -68 + tx * 0.5 + ax, AY = -94 + ty * 0.85 + ay * 0.5;
  const sag = clamp((AY + 90) / 44); // near the floor, what hangs from her lies on it
  glow(c, AX, AY + 6, 118, '#ffb24a', 0.34 * light);
  for (const i of [4, 5, 6, 7]) leg(i);
  // ---- the lantern: a clear belly full of eggs, under a shell
  c.save(); c.translate(AX, AY); c.rotate(-0.13 + b2 * 0.012); if (f) c.scale(1 + f * 0.05, 1 - f * 0.1);
  // a string of sacs trailing from the end of her
  for (const [x, y, q, d] of [[-62, 16, 8, 0], [-72, 30, 10.6, 1], [-60, 40, 7.4, 2]].map((q) => [q[0], q[1] * (1 - sag * 0.62) - sag * 4, q[2], q[3]])) { const w = sin(t * 1.1 + d + s) * 2.4; line(c, INK, 4, (g) => { g.moveTo(-58, 4); g.quadraticCurveTo(x - 4, y - 14, x + w, y); }); line(c, rose, 1.5, (g) => { g.moveTo(-58, 4); g.quadraticCurveTo(x - 4, y - 14, x + w, y); }); egg(c, x + w, y + q, q, t, s + d * 3, light * (0.8 + 0.3 * sin(t * 1.7 - d)), 0.12 * w * 0.3); }
  const RX = 66, RY = 51, belly = (g) => { g.moveTo(RX * 0.92, 4); g.bezierCurveTo(RX * 0.9, -RY * 0.86, RX * 0.28, -RY * 1.08, -RX * 0.18, -RY); g.bezierCurveTo(-RX * 0.86, -RY * 0.9, -RX * 1.22, -RY * 0.2, -RX * 1.02, RY * 0.32); g.bezierCurveTo(-RX * 0.84, RY * 0.92, -RX * 0.2, RY * 1.1, RX * 0.24, RY * 0.94); g.bezierCurveTo(RX * 0.68, RY * 0.8, RX * 0.94, RY * 0.5, RX * 0.92, 4); g.closePath(); };
  c.beginPath(); belly(c); inked(c, 2.4);
  const g0 = c.createRadialGradient(-6, 14, 6, -4, 4, RX * 1.12); g0.addColorStop(0, tint(mixHex('#8a4a5e', '#ffe29a', light))); g0.addColorStop(0.5, tint(mixHex('#7d4462', '#f0985a', light * 0.95))); g0.addColorStop(1, tint(mixHex(shell, '#8a3f66', 0.4))); c.fillStyle = g0; c.fill();
  within(c, belly, () => {
    const spots = [[-48, 4, 11], [-30, 22, 13.4], [-8, 32, 11.6], [-26, -8, 11.4], [-5, 6, 14.6], [16, 24, 13], [36, 14, 10.6], [18, -4, 11.6], [-46, 28, 8], [2, -18, 9], [36, -10, 8]];
    spots.forEach(([x, y, q], i) => egg(c, x, y + sin(t * 1.2 + i) * 0.7, q, t, s + i, light * (0.86 + 0.3 * sin(t * 1.6 - i * 0.8)), hash(i) - 0.5, 1));
  });
  round(c, belly, 0, 0, RX, 0.9);
  line(c, '#fff4d8', 3.6, (g) => g.ellipse(0, 4, RX * 0.8, RY * 0.76, 0, lit > 0 ? PI * 0.86 : PI * 0.02, lit > 0 ? PI * 0.98 : PI * 0.12), 0.5);
  // the shell over the top of it, plate over plate, each with a gold edge
  for (let i = 0; i < 5; i++) {
    const a0 = -2.98 + i * 0.5, a1 = a0 + 0.74, up2 = [], dn = [];
    for (let j = 0; j <= 6; j++) { const a = mix(a0, a1, j / 6); up2.push([cos(a) * RX * 1.07 - 2, sin(a) * RY * 1.13]); }
    for (let j = 6; j >= 0; j--) { const u = j / 6, a = mix(a0, a1, u), q = 0.6 + (1 - u) * 0.2 - sin(u * PI) * 0.1; dn.push([cos(a) * RX * q - 2, sin(a) * RY * q]); }
    const plate = (g) => { const all = [...up2, ...dn]; g.moveTo(...all[0]); for (let j = 1; j < all.length - 1; j++) g.quadraticCurveTo(...all[j], (all[j][0] + all[j + 1][0]) / 2, (all[j][1] + all[j + 1][1]) / 2); g.lineTo(...all[all.length - 1]); g.closePath(); };
    shape(c, lighter(shell, i * 0.025), plate); round(c, plate, up2[2][0] * 0.8, up2[2][1] * 0.8, 34, 1);
    line(c, gold, 2.2, (g) => { dn.forEach(([x, y], j) => (j ? g.lineTo(x * 1.05, y * 1.07) : g.moveTo(x * 1.05, y * 1.07))); }, 0.9);
    const m = mix(a0, a1, 0.52); spot(c, teal, oval(cos(m) * RX * 0.92 - 2, sin(m) * RY * 0.95, 4.6, 3.2, m + PI / 2)); spot(c, mint, oval(cos(m) * RX * 0.92 - 2, sin(m) * RY * 0.95, 2.4, 1.6, m + PI / 2), 0.35 + light * 0.6);
  }
  c.restore();
  leg(0); leg(1);
  // ---- her front half
  const P = up.map(([x, y]) => T(x, y)), H = P[2];
  // the ruff opens behind the head like a fan
  c.save(); c.translate(H[0] - 3, H[1] - 16); c.rotate(head * 0.7); c.scale(flare, flare);
  const N = 9, A = (i) => mix(-3.72, 0.02, i / N), R0 = 48, fan = (g) => { g.moveTo(cos(A(0)) * 12, sin(A(0)) * 12); g.lineTo(cos(A(0)) * R0 * 0.8, sin(A(0)) * R0 * 0.8); for (let i = 0; i < N; i++) { const m = A(i + 0.5), e = A(i + 1), q = R0 * (0.9 + 0.12 * sin(((i + 1) / N) * PI)); g.quadraticCurveTo(cos(m) * R0 * 1.24, sin(m) * R0 * 1.24, cos(e) * q, sin(e) * q); } g.lineTo(cos(A(N)) * 12, sin(A(N)) * 12); g.closePath(); };
  c.beginPath(); fan(c); inked(c);
  const g1 = c.createRadialGradient(0, 0, 14, 0, 0, R0 * 1.1); g1.addColorStop(0, tint(darker(shell, 0.2))); g1.addColorStop(0.45, tint(mixHex(shell, '#b0527e', 0.5))); g1.addColorStop(0.78, tint(teal)); g1.addColorStop(1, tint(lighter(teal, 0.4))); c.fillStyle = g1; c.fill();
  line(c, gold, 1.8, (g) => { for (let i = 1; i < N; i++) { g.moveTo(cos(A(i)) * 16, sin(A(i)) * 16); g.lineTo(cos(A(i)) * R0 * 0.95, sin(A(i)) * R0 * 0.95); } }, 0.75);
  for (let i = 0; i < N; i++) { const m = A(i + 0.5), x = cos(m) * R0 * 0.9, y = sin(m) * R0 * 0.9, q = 0.5 + 0.5 * sin(t * 2 - i * 0.7); spot(c, darker(teal, 0.5), oval(x, y, 4.6, 6, m + PI / 2)); spot(c, mint, oval(x, y, 2.9, 4, m + PI / 2), clamp(light * 0.8 + q * 0.3) * (f ? 1 - f * 0.7 : 1)); }
  c.restore();
  const slim = (i) => {
    const far = i === 1, h = [mix(P[1][0], H[0], 0.4) + (far ? 13 : -7), mix(P[1][1], H[1], 0.4) + 6], [hx, hy] = [hands[i][0] + tx, hands[i][1] + ty], p = reach(h[0], h[1], hx, hy, 31, 34, 1), col = far ? darker(shell, 0.26) : lighter(shell, 0.06), a = heading(p[1], p[2]);
    hand(c, p[2][0] + sin(a) * 2, p[2][1] + cos(a) * 2, a, 5, far ? darker(rose, 0.26) : rose, { len: 2.4, fan: grip ? 0.6 : 0.34, claw: 0.9, thumb: 1.2, curl: grip ? 0 : 0.1 });
    limb(c, p, [6, 4.4, 3.8], col, { n: 7 }); limb(c, [along(p[1], p[2], 0.74), along(p[1], p[2], 0.82)], [5, 5], far ? darker(gold, 0.3) : gold, { n: 1, line: 1.6 });
  };
  slim(1);
  // the waist, and a banded front going up to the throat
  leg(2); leg(3);
  const mid = (g) => { const o = turned(tx + 14, ty - 84, 0); g.moveTo(...o(-26, -8)); g.bezierCurveTo(...o(-22, -27), ...o(16, -30), ...o(28, -12)); g.bezierCurveTo(...o(34, 4), ...o(18, 17), ...o(-2, 16)); g.bezierCurveTo(...o(-20, 15), ...o(-30, 4), ...o(-26, -8)); g.closePath(); };
  shape(c, shell, mid); round(c, mid, tx + 14, ty - 88, 32);
  const sp = limb(c, P, [23, 16.4, 10], shell, { n: 9, dark: 0.24 }), bent = act === 'sleep' || f > 0.3 ? 5 : 2;
  within(c, hull(sp), (g) => {
    const m = sp.map((p) => [p[0] + sin(p[3] + PI) * p[2] * 0.62, p[1] - cos(p[3] + PI) * p[2] * 0.62, p[2] * 0.72, p[3]]); spot(g, rose, hull(m));
    line(g, darker(rose, 0.42), 1.7, (e) => { for (let i = 2; i < m.length; i += bent) { const q = m[i], d = q[2]; e.moveTo(q[0] + sin(q[3]) * d * 1.1, q[1] - cos(q[3]) * d * 1.1); e.quadraticCurveTo(q[0] - cos(q[3]) * 4, q[1] - sin(q[3]) * 4, q[0] - sin(q[3]) * d * 1.3, q[1] + cos(q[3]) * d * 1.3); } }, 0.7);
  });
  across(c, hull(sp), P[1][0] - 24, P[1][0] + 28, 1);
  // a collar of beads
  c.save(); c.translate(...H); c.rotate(head * 0.5 + 0.25); for (let i = 0; i < 5; i++) { const u = i / 4 - 0.5; shape(c, gold, horn(u * 21, 3 - abs(u) * 5, 3.4, PI + u * -0.9, 11 - abs(u) * 6, 0), 1.6); } shape(c, gold, rrect(-11.6, -4, 23.2, 6, 3), 1.8); c.restore();
  // ---- the head
  c.save(); c.translate(...H); c.rotate(head); c.translate(4, 2);
  // crown: tines of old horn, each with a drop of light on it
  for (const [x, y, a, l, d] of [[-13, -33, -0.95, 21, -4], [18, -34, 0.8, 18, 4], [-8, -39, -0.48, 29, -4], [13, -40, 0.42, 26, 4], [2.6, -42, -0.03, 37, 0]]) {
    shape(c, gold, horn(x, y, 4.6, a, l, d)); round(c, horn(x, y, 4.6, a, l, d), x, y - l * 0.6, l * 0.7, 0.7); const w = turned(x, y, a)(d, -l - 1.4);
    if (light > 0.2) glow(c, w[0], w[1], 9, mint, 0.5 * light); shape(c, mixHex(teal, mint, clamp(light * 1.5)), oval(w[0], w[1], 3.3, 3.7), 1.5); spot(c, '#ffffff', oval(w[0] - 0.9 * lit, w[1] - 1.2, 1, 0.9), 0.9);
  }
  const face = (g) => { g.moveTo(3, 5 + open * 0.5); g.bezierCurveTo(-8, 4 + open * 0.3, -19, -10, -20, -23); g.bezierCurveTo(-21, -38, -8, -44, 2, -43); g.bezierCurveTo(14, -44, 24, -36, 23, -22); g.bezierCurveTo(22, -9, 13, 5 + open * 0.3, 3, 5 + open * 0.5); g.closePath(); };
  shape(c, lighter(rose, 0.2), face); round(c, face, 2, -20, 24);
  within(c, face, (g) => { // a dark hood of shell coming to a point between the eyes
    const hood = (e) => { e.moveTo(-26, -12); e.bezierCurveTo(-19, -24, -12, -31, -5, -30); e.quadraticCurveTo(2, -29, 5 + look, -19); e.quadraticCurveTo(8, -29, 14, -31); e.bezierCurveTo(20, -31, 22, -24, 28, -14); e.lineTo(30, -60); e.lineTo(-30, -60); e.closePath(); };
    line(g, INK, 3.4, hood); spot(g, shell, hood); round(g, hood, 2, -34, 26, 0.9); line(g, gold, 1.5, (e) => { e.moveTo(-26, -15); e.bezierCurveTo(-19, -27, -12, -34, -5, -33); e.quadraticCurveTo(2, -32, 5 + look, -23); e.quadraticCurveTo(8, -32, 14, -34); e.bezierCurveTo(20, -34, 22, -27, 28, -17); }, 0.9);
  });
  for (const [x, y, q] of [[-9.4, -35, 1.9], [-3.6, -36.6, 1.5], [12, -36.4, 1.5], [17, -34.4, 1.8]]) { spot(c, INK, oval(x + look, y, q + 1.1, q + 1.1)); spot(c, mint, oval(x + look, y, q, q), 0.35 + light * 0.65); } // smaller eyes, in the hood
  for (const [x, w, d] of [[-5.6, 7.4, 1], [14, 6, -1]]) {
    c.save(); c.translate(x + look * 1.2, -18.4); c.rotate(0.3 * d);
    eye(c, 0, 0, w, 6, { s: -d, col: mint, slit: 0.2, look, down: 0.1, lid, tilt: 0.1, shut, skin: darker(rose, 0.2), socket: 1.16, w: 2, halo: f > 0.6 ? 0 : 0.5 });
    if (shut < 0.75) line(c, INK, 1.9, (g) => { g.moveTo(-d * w * 1.1, -1.4); g.quadraticCurveTo(-d * w * 1.5, -4, -d * w * 1.9, -8); g.moveTo(-d * w * 0.8, -4); g.lineTo(-d * w * 1.24, -9.6); }); // lashes
    c.restore();
  }
  spot(c, darker(rose, 0.4), oval(4.4 + look, -9.4, 0.8, 1.2, 0.3)); spot(c, darker(rose, 0.4), oval(7 + look, -9.4, 0.8, 1.2, -0.3));
  if (open > 1) maw(c, 5, -2.6 + open * 0.2, 6, open, { line: 1.5 }); else line(c, '#7a2f4a', 2, (g) => { g.moveTo(0.4, -3.6); g.quadraticCurveTo(5, -1, 10, -4); });
  for (const [x, d] of [[-1.6, -1], [11.2, 1]]) shape(c, bone, horn(x, -3.4, 1.8, PI + d * 0.1, 7 + open * 0.3, d * 1.2), 1.3);
  c.restore();
  slim(0);
  if (act === 'sleep') zzz(c, 124, -146, t, s);
}
/** One egg, lit from inside. `deep` is for one seen through her side. */
function egg(c, x, y, q, t, s, hot, lean = 0, deep = 0) {
  c.save(); c.translate(x, y); c.rotate(lean);
  const body = (g) => { g.moveTo(0, -q * 1.12); g.bezierCurveTo(q * 0.8, -q * 1.1, q * 1.04, q * 0.1, q * 0.86, q * 0.42); g.bezierCurveTo(q * 0.6, q * 1.05, -q * 0.6, q * 1.05, -q * 0.86, q * 0.42); g.bezierCurveTo(-q * 1.04, q * 0.1, -q * 0.8, -q * 1.1, 0, -q * 1.12); g.closePath(); };
  if (deep) spot(c, '#a04a3e', (g) => { g.save(); g.scale(1.1, 1.1); body(g); g.restore(); }, 0.5); else { c.beginPath(); body(c); inked(c, 1.9); }
  const h = clamp(hot), g = c.createRadialGradient(0, q * 0.1, q * 0.08, 0, 0, q * 1.15); g.addColorStop(0, tint(mixHex('#b0705a', '#fff6c8', h))); g.addColorStop(0.5, tint(mixHex('#96525a', '#ffc65a', h))); g.addColorStop(1, tint(mixHex('#6e3a54', '#ef7f38', h))); c.beginPath(); body(c); c.fillStyle = g; c.fill();
  // whoever is in there, curled up; now and then it opens its eyes
  const wake = sin(t * 0.7 + s * 2.3); spot(c, '#8a3f3a', (e) => { e.moveTo(q * 0.4, -q * 0.3); e.bezierCurveTo(q * 0.4, -q * 0.76, -q * 0.44, -q * 0.7, -q * 0.46, -q * 0.05); e.bezierCurveTo(-q * 0.48, q * 0.6, q * 0.4, q * 0.72, q * 0.44, q * 0.2); e.bezierCurveTo(q * 0.4, q * 0.3, q * 0.1, q * 0.3, q * 0.1, q * 0.06); e.bezierCurveTo(q * 0.3, q * 0.1, q * 0.42, -q * 0.05, q * 0.4, -q * 0.3); e.closePath(); }, deep ? 0.42 : 0.5);
  if (wake > 0.35 && h > 0.3 && q > 8) for (const d of [-0.12, 0.2]) spot(c, '#fffbe0', oval(q * d, -q * 0.3, q * 0.1, q * 0.12 * smooth((wake - 0.35) * 5)));
  spot(c, '#ffffff', oval(-q * 0.42 * lit, -q * 0.52, q * 0.2, q * 0.12, -0.7 * lit), deep ? 0.6 : 0.85); c.restore();
}

// ------------------------------------------------------------- small life ---
const COATS = [['#e09a4a', '#f7e6c4', '#b8682e', 1], ['#4a4450', '#f4ead6', '#4a4450', 0], ['#9a968f', '#ece6da', '#6b6870', 1], ['#f1e4c8', '#fffaf0', '#d99a55', 2], ['#6e4a38', '#e6cba4', '#4a3028', 1]];
function catHead(c, x, y, a, [fur, pale2, mark, how], { t, s, shut = 0, look = 0.4, ear = 0, down = 0 }) {
  c.save(); c.translate(x, y); c.rotate(a);
  for (const [ex, d, m] of [[5.4, 0.36, 0.2], [-5.2, -0.32 + ear, 0]]) { const q = turned(ex, -4.4, d); shape(c, darker(fur, m), poly([q(-3.8, 0), q(0.4, -7.4), q(3.6, 0.4)]), 1.6); spot(c, '#e8a08c', poly([q(-1.7, -1), q(0.3, -4.8), q(1.8, -0.6)])); }
  const head = (g) => { g.moveTo(-9, -0.6); g.bezierCurveTo(-9.4, -8.8, 9.4, -8.8, 9, -0.6); g.bezierCurveTo(9.4, 4.4, 5, 6.8, 0, 6.8); g.bezierCurveTo(-5, 6.8, -9.4, 4.4, -9, -0.6); g.closePath(); };
  shape(c, fur, head, 1.6);
  within(c, head, (g) => {
    if (how === 1) line(g, mark, 1.5, (e) => { e.moveTo(-2.4 + look, -8); e.lineTo(-1.8 + look, -4.6); e.moveTo(0.4 + look, -8.4); e.lineTo(0.4 + look, -4.4); e.moveTo(3.2 + look, -8); e.lineTo(2.6 + look, -4.6); e.moveTo(-9.6, 0.4); e.lineTo(-6.6, 1); e.moveTo(9.6, 0.4); e.lineTo(7.4, 1); });
    if (how === 2) { spot(g, mark, oval(-6, -6, 5, 4.6)); spot(g, '#4a4450', oval(7, -6.6, 4.4, 3.6)); }
    spot(g, pale2, oval(1.2 + look * 1.4, 4.4, 4.6, 3.8)); if (how === 0) spot(g, pale2, poly([[look - 0.4, -3], [look + 2.6, -3], [look + 5, 6], [look - 3, 6]]));
  });
  round(c, head, 0, 0, 10, 0.8);
  const o = look * 1.7;
  for (const d of [-1, 1]) {
    const ex = d * 3.8 + o + 0.4, ey = -0.6 + down;
    if (shut > 0.6) line(c, INK, 1.2, (g) => { g.moveTo(ex - 1.8, ey); g.quadraticCurveTo(ex, ey + 1.7, ex + 1.8, ey); });
    else { spot(c, INK, oval(ex, ey, 2.5, 2.6)); spot(c, '#c9dd6a', oval(ex, ey, 1.9, 2)); spot(c, '#1b1016', oval(ex + look * 0.4, ey, 0.9, 1.6)); spot(c, '#ffffff', oval(ex - 0.6 * lit, ey - 0.8, 0.55, 0.55)); }
  }
  spot(c, '#d9695a', poly([[o - 0.6, 2.2], [o + 1.8, 2.2], [o + 0.6, 3.5]])); line(c, INK, 0.9, (g) => { g.moveTo(o + 0.6, 3.4); g.quadraticCurveTo(o - 0.4, 5, o - 1.6, 4.4); g.moveTo(o + 0.6, 3.4); g.quadraticCurveTo(o + 1.6, 5, o + 2.8, 4.4); });
  line(c, '#fff6e2', 0.6, (g) => { for (const d of [-1, 1]) for (const v of [-0.6, 1]) { g.moveTo(o + d * 4.6, 3 + v * 0.5); g.lineTo(o + d * 10.6, 2.6 + v * 1.8); } }, 0.8);
  c.restore();
}
function cat(c, { t, s, r, act }) {
  const coat = COATS[floor(r(1) * COATS.length)], [fur, pale2, mark, how] = coat, wag = sin(t * 1.5 + s) + sin(t * 3.7 + s) * 0.3, shut = blinkAt(t, s), sock = how === 0 || how === 2 ? pale2 : darker(fur, 0.05), o = { line: 1.6 };
  const stripes = (g, pts) => { if (how === 1) line(g, mark, 1.7, (e) => { for (const [x, y, x2, y2] of pts) { e.moveTo(x, y); e.quadraticCurveTo((x + x2) / 2 - 1.4, (y + y2) / 2, x2, y2); } }, 0.9); if (how === 2) { spot(g, mark, oval(pts[0][0] - 1, pts[0][1] + 3, 5, 5)); spot(g, '#4a4450', oval(pts[2][0] + 1, pts[2][1] + 2, 4, 3.4)); } };
  if (act === 'sleep') {
    const b = sin(t * 1.1 + s) * 0.4, loaf = (g) => { g.moveTo(-15, -3); g.bezierCurveTo(-16, -13 - b, -4, -15 - b, 3, -13 - b); g.bezierCurveTo(13, -11, 15, -5, 14, -2); g.quadraticCurveTo(13, 0, 8, 0); g.lineTo(-11, 0); g.quadraticCurveTo(-15, 0, -15, -3); g.closePath(); };
    shape(c, fur, loaf, 1.6); within(c, loaf, (g) => stripes(g, [[-10, -14, -9, -7], [-5, -16, -4.6, -8], [0, -16, 0, -8]])); round(c, loaf, -1, -7, 14, 0.9); catHead(c, 9.6, -7.2, 0.24, coat, { t, s, shut: 1, look: 0.3 });
    limb(c, [[-13, -3.4], [-6, -1.8], [4, -1.8], [11, -2.4]], [2.6, 2.5, 2.3, 1.8], fur, o); zzz(c, 16, -19, t, s); return;
  }
  if (act === 'walk') {
    const p = t * 1.5 + s * 0.31, w = p * TAU, y = -13 + sin(w * 2) * 0.5;
    limb(c, [[-9, y - 1], [-15, y - 5], [-17, y - 11 - wag], [-14, y - 16 - wag * 0.6]], [2.4, 2.2, 2, 1.8], fur, { ...o, n: 5 });
    const leg = (x, d, far, back) => { const q = step(p + d), h = [x, y + 2], e = [x + q[0] * 5 + (back ? -1 : 1), -1.4 - q[1] * 2.8], b = reach(h[0], h[1], e[0], e[1], 6, 6.4, back ? -1 : 1); limb(c, b, [3, 2.2, 1.8], far ? darker(fur, 0.24) : fur, o); shape(c, far ? darker(sock, 0.2) : sock, oval(e[0] + 0.9, e[1] + 0.1, 2.5, 1.6), 1.4); };
    leg(-7, 0.5, 1, 1); leg(7, 0, 1, 0);
    const body = (g) => { g.moveTo(-11, y - 1); g.bezierCurveTo(-11, y - 7, -3, y - 5.6, 3, y - 6); g.bezierCurveTo(10, y - 7, 12, y - 2, 11, y + 2); g.bezierCurveTo(9, y + 7, 2, y + 5.4, -3, y + 5); g.bezierCurveTo(-9, y + 6, -11.4, y + 4, -11, y - 1); g.closePath(); };
    shape(c, fur, body, 1.6); within(c, body, (g) => { stripes(g, [[-7, y - 8, -6, y - 1], [-2.6, y - 8, -2, y - 1], [2, y - 8, 2, y - 1]]); spot(g, pale2, oval(5, y + 6, 8, 3.4), 0.9); }); round(c, body, 0, y, 12, 0.8);
    leg(-7.6, 0, 0, 1); leg(5.4, 0.5, 0, 0); catHead(c, 13, y - 6.4 + sin(w * 2 - 0.6) * 0.5, -0.03, coat, { t, s, shut, look: 0.9 }); return;
  }
  const g0 = (t * 0.075 + s * 0.41) % 1, wash = g0 < 0.24 ? smooth(min(g0, 0.24 - g0) * 22) : 0, lick = sin(t * 6) * wash; // washes a paw now and then
  limb(c, [[-7, -3], [-15, -3], [-19, -7 - wag * 0.8], [-17.6, -13 - wag * 1.8]], [2.4, 2.4, 2.1, 1.7], fur, { ...o, n: 5 });
  limb(c, [[4, -11], [6.6, -2]], [2.4, 2], darker(fur, 0.24), o); shape(c, darker(sock, 0.2), oval(7.8, -1.4, 2.7, 1.6), 1.4);
  const body = (g) => { g.moveTo(-10, 0); g.bezierCurveTo(-13.6, -9, -7, -18, 0, -19.6); g.bezierCurveTo(6, -20.6, 8.6, -13, 7.6, -6); g.quadraticCurveTo(7, 0, 4, 0); g.closePath(); };
  shape(c, fur, body, 1.6); within(c, body, (g) => { stripes(g, [[-11, -11, -5.6, -10], [-8.4, -15, -3, -13], [-12, -7, -7, -7]]); spot(g, pale2, oval(6.4, -10, 3.6, 7.4, 0.1)); }); round(c, body, -2, -9, 12, 0.9);
  line(c, darker(fur, 0.42), 1.3, (g) => { g.moveTo(-7.4, -8.4); g.bezierCurveTo(-1, -10, 1.6, -4, -0.6, -0.8); }, 0.8);
  shape(c, sock, oval(-0.4, -1.4, 3.4, 1.7), 1.4);
  if (wash < 0.05) { limb(c, [[2, -11], [3.4, -2]], [2.5, 2.1], fur, o); shape(c, sock, oval(4.6, -1.4, 2.8, 1.7), 1.4); }
  catHead(c, 4.6, -20.8 + wash * 1.6 + lick * 0.4, sin(t * 0.5 + s) * 0.07 + wash * 0.16 + lick * 0.03, coat, { t, s, shut: max(shut, wash), look: mix(sin(t * 0.43 + s) * 0.9, 0.7, wash), ear: wag > 1.15 ? 0.16 : 0 });
  if (wash >= 0.05) { limb(c, [[2, -11], [mix(4, 9.6, wash), mix(-6, -10, wash)], [mix(3.4, 8, wash), mix(-2, -15.6 + lick, wash)]], [2.5, 2.2, 2], fur, o); shape(c, sock, oval(mix(4.6, 7.6, wash), mix(-1.4, -16.4 + lick, wash), 2.4, 2), 1.4); }
}
function rat(c, { t, s, r, act }) {
  const fur = pick(['#8d8178', '#6f625e', '#b09a80', '#5b5560'], r(1)), pink = '#e0a092', asleep = act === 'sleep', run = act === 'walk';
  const p = t * 3 + s, w = p * TAU, y = run ? -5.4 + sin(w * 2) * 0.5 : -5, sniff = run || asleep ? 0 : max(0, sin(t * 0.6 + s)) * sin(t * 14) * 0.35, rise = run || asleep ? 0 : smooth(sin(t * 0.37 + s * 2) * 2) * 1.8, br = asleep ? sin(t * 1.4 + s) * 0.3 : 0;
  const tl = asleep ? [[-9, -1.6], [-4, -0.9], [4, -0.9], [11, -1]] : [[-9, -3], [-15, -2 - sin(t * 2 + s) * 0.5], [-20, -3.4 - sin(t * 2 + s + 1) * 1.4], [-26, -2 - sin(run ? w : t * 2 + s + 2) * 1.6]];
  if (!asleep) limb(c, tl, [1.3, 1.1, 0.9, 0.5], pink, { line: 1.2, n: 5 });
  const paw = (x, d) => { const q = run ? step(p + d) : [0, 0]; shape(c, pink, oval(x + q[0] * 3, -0.9 - q[1] * 1.4, 1.9, 0.95), 1.2); };
  paw(-4.4, 0.5); paw(7, 0);
  const body = (g) => { g.moveTo(-10.4, -3); g.bezierCurveTo(-11.6, y - 6 - br, -2, y - 6.4 - br, 4, y - 4 - rise * 0.7); g.bezierCurveTo(9, y - 3.4 - rise, 13, y - 0.6 - rise, 15.6, y + 1.6 - rise + sniff); g.bezierCurveTo(15.4, y + 3.6 - rise, 9, y + 4.2, 4, -0.5); g.lineTo(-7, -0.4); g.quadraticCurveTo(-10, -0.6, -10.4, -3); g.closePath(); };
  shape(c, darker(pink, 0.12), oval(6.6, y - 4.6 - rise, 2.7, 2.8), 1.4); shape(c, fur, body, 1.4); round(c, body, -1, -5, 12, 0.9);
  spot(c, lighter(fur, 0.36), oval(4, -1.7, 7, 1.5), 0.6); line(c, darker(fur, 0.4), 1, (g) => { g.moveTo(-6.6, -6); g.quadraticCurveTo(-1, -6.6, -1.6, -1.4); }, 0.7);
  shape(c, fur, oval(3.6, y - 4.2 - rise * 0.8, 3.3, 3.4), 1.4); spot(c, pink, oval(3.8, y - 4 - rise * 0.8, 2.1, 2.2));
  if (asleep || blinkAt(t, s) > 0.6) line(c, INK, 1.1, (g) => { g.moveTo(8.4, y - 0.8 - rise); g.quadraticCurveTo(9.6, y + 0.2 - rise, 10.8, y - 0.6 - rise); }); else { spot(c, '#1b1016', oval(9.6, y - 1 - rise, 1.35, 1.45)); spot(c, '#ffffff', oval(9.6 - 0.4 * lit, y - 1.6 - rise, 0.45, 0.45)); }
  shape(c, '#e0808a', oval(15.4, y + 1.5 - rise + sniff, 1.1, 1), 1); line(c, '#fff6e2', 0.5, (g) => { for (const v of [-1, 0.2, 1.4]) { g.moveTo(12.4, y + 1.6 - rise); g.lineTo(8.8, y + 1.4 + v * 1.5 - rise + sniff); } }, 0.7);
  paw(-6.6, 0); paw(5, 0.5); if (asleep) limb(c, tl, [1.3, 1.2, 1, 0.6], pink, { line: 1.2, n: 5 }); if (asleep) zzz(c, 14, -11, t, s);
}
function hen(c, { t, s, r, act }) {
  const [fur, wing, tip] = pick([['#f3e9d2', '#dccfb2', '#c9b48e'], ['#b8653a', '#94482c', '#4a3038'], ['#574c58', '#3f3644', '#8a7a86'], ['#e3ad5c', '#c4853a', '#8a4f2c']], r(1)), o = { line: 1.5 }, asleep = act === 'sleep', walk = act === 'walk';
  const p = t * 1.7 + s * 0.31, w = p * TAU, g0 = (t * 0.23 + s * 0.4) % 1, bob = walk ? sin(w * 2) : 0;
  const peck = !walk && !asleep && g0 < 0.34 ? smooth(min(g0, 0.34 - g0) * 14) * (0.86 + 0.14 * cos(t * 22)) : 0, y = asleep ? -8.4 + sin(t * 1.1 + s) * 0.3 : -13.4 + abs(bob) * 0.4, tilt = peck * 0.42 + (walk ? bob * 0.03 : sin(t * 1.3 + s) * 0.02);
  const leg = (x, d, far) => { const q = walk ? step(p + d) : [0, 0], fx = x + q[0] * 4.4, fy = -q[1] * 3, col = far ? '#c07a30' : '#e8a040'; for (const [cw, cc] of [[3.8, INK], [1.5, col]]) line(c, cc, cw, (g) => { g.moveTo(x - 0.4, y + 6); g.lineTo(fx - 0.6 - q[1] * 1.6, (y + 6 + fy) / 2 + 1); g.lineTo(fx, fy - 0.9); g.moveTo(fx - 2, fy - 0.9); g.lineTo(fx + 3.4, fy - 0.9); }); };
  if (!asleep) { leg(2.4, 0.5, 1); leg(-1.6, 0, 0); }
  const H = asleep ? [6.4, y - 7.4] : [mix(8.6 + (walk ? bob * 1.4 : sin(t * 0.9 + s) * 0.5), 15.4, peck), mix(-21.4, -4.4, peck)], nod = peck * 1.05 + (asleep ? 0.34 : 0);
  c.save(); c.translate(0, y); c.rotate(tilt);
  for (const [a, l] of [[-0.9, 11], [-0.55, 12.6], [-0.2, 11]]) { const q = turned(-7.6, -3, a); shape(c, a === -0.55 ? tip : darker(tip, 0.12), (g) => { g.moveTo(...q(-2.4, 2)); g.quadraticCurveTo(...q(-4, -l * 0.7), ...q(-0.6, -l)); g.quadraticCurveTo(...q(3.4, -l * 0.7), ...q(2.6, 2)); g.closePath(); }, 1.5); }
  c.restore();
  const nk = turned(0, y, tilt)(5.4, -2.6), body = (g) => { const q = turned(0, y, tilt); g.moveTo(...q(-11, -5.4)); g.bezierCurveTo(...q(-6, -4.6), ...q(-2, -7), ...q(4, -7)); g.bezierCurveTo(...q(12, -6.4), ...q(12.4, 3), ...q(6, 6.4)); g.bezierCurveTo(...q(0, 9.6), ...q(-9, 7), ...q(-11, -5.4)); g.closePath(); };
  // comb and wattle go behind the neck's outline, so the head is one shape with the body
  const head = turned(H[0], H[1], nod); merge(c, '#d2493a', [oval(...head(-2, -4), 1.6, 1.9), oval(...head(0.4, -4.8), 1.8, 2.2), oval(...head(2.6, -3.8), 1.5, 1.7)], 1.5);
  merge(c, fur, [body, hull(spine([nk, along(nk, H, 0.55), H], [6.4, 4.4, 3.9], 0.8, 4))], 1.6); round(c, body, 0, y, 13, 0.95);
  spot(c, lighter(fur, 0.4), oval(...head(-1.2, -1.4), 2, 1.5), 0.6);
  shape(c, '#d2493a', oval(...head(3.4, 4), 1.5, 2.2), 1.3); shape(c, '#eda43c', (g) => { g.moveTo(...head(3.2, -1.2)); g.quadraticCurveTo(...head(6.4, -1), ...head(8.2, 1.4)); g.quadraticCurveTo(...head(5.4, 2.6), ...head(3.2, 2.2)); g.closePath(); }, 1.4);
  if (r(2) < 0.45) for (let i = 0; i < 7; i++) spot(c, tip, oval(mix(-3, 8, hash(i + s)), y + mix(-4, 5, hash(i * 3 + s)), 0.9, 0.6), 0.6);
  const wq = turned(-1.6, y, tilt + (walk ? bob * 0.04 : 0)), wg = (g) => { g.moveTo(...wq(5.4, -2.6)); g.bezierCurveTo(...wq(4.6, 4.6), ...wq(-4, 5.4), ...wq(-9.4, 0.6)); g.bezierCurveTo(...wq(-5, -0.4), ...wq(-4, -4.6), ...wq(0.6, -4.8)); g.quadraticCurveTo(...wq(4.6, -5), ...wq(5.4, -2.6)); g.closePath(); };
  shape(c, wing, wg, 1.4); line(c, darker(wing, 0.36), 1, (g) => { for (const [a, b] of [[-3.6, 2.6], [-0.6, 3.2], [2.2, 2.6]]) { g.moveTo(...wq(a - 1.6, b - 1.6)); g.quadraticCurveTo(...wq(a, b), ...wq(a + 1.6, b - 1.6)); } }, 0.7);
  const e = head(0.4, -0.8); if (asleep || blinkAt(t, s) > 0.6) line(c, INK, 1.1, (g) => { g.moveTo(...head(-1.2, -0.9)); g.quadraticCurveTo(...head(0.1, 0.3), ...head(1.4, -0.9)); }); else { spot(c, '#fff6df', oval(...e, 1.5, 1.5)); spot(c, '#1b1016', oval(e[0] + 0.2, e[1], 1, 1.1)); spot(c, '#ffffff', oval(e[0] - 0.3 * lit, e[1] - 0.4, 0.35, 0.35)); }
  if (peck > 0.8) for (const [x, d] of [[19, 0], [22, 1.6], [16.6, 0.8]]) spot(c, '#e8c878', oval(x, -0.7 - abs(sin(t * 11 + d)) * 2, 0.8, 0.6));
  if (asleep) zzz(c, 13, -20, t, s);
}

/**
 * The four dogs. Which one it is goes by the seed, so that each is the same dog
 * wherever it is seen; how big each is, and what it is called, is in pets.js.
 * ears: they hang, stand up, or cannot make up their mind.
 */
const DOG_COATS = [
  { fur: '#dc9d58', pale2: '#f8ead0', ear: '#93582f', ears: 'hang', blaze: 1, sock: 1, collar: '#3f8fae' },
  { fur: '#4d4653', pale2: '#efe6d8', ear: '#3b3541', ears: 'up', bib: 1, collar: '#d8452f' },
  { fur: '#f3e8d4', pale2: '#fffaf0', ear: '#a8643a', ears: 'half', patch: '#bd7a45', collar: '#2f9b8f' },
  { fur: '#a99d90', pale2: '#e9dfcd', ear: '#7f7469', ears: 'hang', shag: 1, bib: 1, collar: '#e0a23c' },
];
function dogHead(c, x, y, a, coat, { shut, look = 0.6, pant = 0, t = 0, s = 0 }) {
  const { fur, pale2, ear, ears, blaze, patch, shag } = coat, o = look * 2.6, nx = 5.4 + look * 5.2, flap = sin(t * 9 + s) * pant * 0.06;
  c.save(); c.translate(x, y); c.rotate(a);
  const hung = (d) => (g) => { const q = turned(d * 6.4 + o * 0.5, -5, d * -0.22 + flap * d); g.moveTo(...q(-2.6 * d, -2)); g.bezierCurveTo(...q(3.4 * d, -5), ...q(7.4 * d, 0), ...q(6 * d, 8.4)); g.bezierCurveTo(...q(5 * d, 13), ...q(0.4 * d, 12), ...q(-0.6 * d, 6)); g.closePath(); };
  const upright = (d) => (g) => { const q = turned(d * 5.4 + o * 0.4, -5.6, d * 0.2); g.moveTo(...q(-4, 1.6)); g.quadraticCurveTo(...q(-2.4, -9), ...q(d * 1.4, -11.4)); g.quadraticCurveTo(...q(4.6, -6), ...q(4, 2)); g.closePath(); };
  const tipped = (d) => (g) => { const q = turned(d * 5.4 + o * 0.4, -6, d * 0.24); g.moveTo(...q(-4, 1.6)); g.quadraticCurveTo(...q(-3, -7), ...q(0, -8)); g.quadraticCurveTo(...q(d * 9, -8), ...q(d * 8.4, 0)); g.quadraticCurveTo(...q(d * 5, -1), ...q(4, 2)); g.closePath(); };
  const earOf = (d) => (ears === 'hang' ? hung(d) : ears === 'up' || d < 0 ? upright(d) : tipped(d));
  shape(c, darker(ear, 0.16), earOf(1), 1.6);
  if (ears !== 'hang') shape(c, ear, earOf(-1), 1.6);
  const skull = oval(0, 0, 8.8, 8.4), snout = oval(nx - 1.4, 3.4, 5.8, 4.5), tuft = shag ? (shut === 1 ? [oval(-1, -8, 5.4, 3.6)] : [oval(-5, 5.4, 5, 4.6), oval(3, 7, 5, 3.8), oval(-1, -8, 5.4, 3.6)]) : []; // lying down, none under the chin
  merge(c, fur, [skull, snout, ...tuft], 1.6);
  within(c, (g) => { skull(g); snout(g); }, (g) => {
    if (patch) spot(g, patch, oval(-4 + o * 0.6, -3, 5.6, 6));
    if (blaze) spot(g, pale2, (q) => { q.moveTo(o - 0.4, -9); q.quadraticCurveTo(o + 3.4, -9, o + 3.6, -2); q.lineTo(o + 9, 10); q.lineTo(o - 5, 10); q.quadraticCurveTo(o - 0.4, 0, o - 0.4, -9); q.closePath(); });
    else spot(g, pale2, oval(nx - 0.4, 5, 6.6, 4.8), 0.92);
  });
  round(c, skull, 0, 0, 9.4, 0.7);
  if (ears === 'hang') shape(c, ear, earOf(-1), 1.6);
  if (pant > 0.05) shape(c, '#ee8a86', (g) => { g.moveTo(nx - 3.4, 6); g.quadraticCurveTo(nx - 3.6, 9 + pant * 3.4, nx - 1.4, 9 + pant * 3.4); g.quadraticCurveTo(nx + 0.6, 9 + pant * 3.4, nx + 0.4, 6); g.closePath(); }, 1.1);
  line(c, INK, 1.2, (g) => { g.moveTo(nx - 6, 5); g.quadraticCurveTo(nx - 3, 8.2, nx + 0.4, 6); g.quadraticCurveTo(nx + 2, 6.4, nx + 2.6, 4.6); });
  shape(c, '#2b1f26', oval(nx + 1.6, 0.9, 2.5, 1.9), 0.8); spot(c, '#ffffff', oval(nx + 0.9 * lit, 0.2, 0.8, 0.5), 0.85);
  for (const d of [-1, 1]) {
    const ex = o + (d < 0 ? -3.2 : 3.4), ey = -1.6;
    if (shut > 0.6) line(c, INK, 1.3, (g) => { g.moveTo(ex - 1.7, ey); g.quadraticCurveTo(ex, ey + 1.6, ex + 1.7, ey); });
    else { spot(c, '#1b1016', oval(ex, ey, 1.75, 1.95)); spot(c, '#ffffff', oval(ex - 0.6 * lit, ey - 0.8, 0.6, 0.6)); }
    if (shag) shape(c, lighter(fur, 0.16), (g) => { g.moveTo(ex - 3.2, ey - 4.6); g.quadraticCurveTo(ex, ey - 7.2, ex + 3.2, ey - 4.4); g.quadraticCurveTo(ex + 2.6, ey - 2, ex + 1, ey - 2.6); g.quadraticCurveTo(ex - 0.6, ey - 1.8, ex - 2.4, ey - 2.2); g.closePath(); }, 0.8);
  }
  c.restore();
}
/** A band round the neck between two points, with a round tag that catches the light. */
function collar(c, x0, y0, x1, y1, col) {
  line(c, INK, 4.6, (g) => { g.moveTo(x0, y0); g.lineTo(x1, y1); }); line(c, col, 2.5, (g) => { g.moveTo(x0, y0); g.lineTo(x1, y1); });
  const x = mix(x0, x1, 0.7), y = mix(y0, y1, 0.7) + 2.6; shape(c, '#f7c04a', oval(x, y, 1.6, 1.7), 0.9);
}
function dog(c, { t, s, act }) {
  const coat = DOG_COATS[abs(floor(s)) % DOG_COATS.length], { fur, pale2, bib, sock, shag, patch } = coat, foot = sock || bib ? pale2 : darker(fur, 0.05), o = { line: 1.6 };
  const mood = 0.5 + 0.5 * sin(t * 0.31 + s * 1.7), wag = sin(t * (6 + mood * 5) + s) * (0.35 + mood * 0.65), shut = blinkAt(t, s), pant = smooth(sin(t * 0.21 + s * 2.3) * 3) * (0.8 + sin(t * 9 + s) * 0.2);
  const tail = (pts, w = [2.7, 2.5, 1.9]) => limb(c, pts, shag ? w.map((r) => r * 1.35) : w, fur, { ...o, n: 5 });
  const saddle = (g, x, y) => { if (patch) { spot(g, patch, oval(x, y, 7, 6)); } };
  if (act === 'sleep') {
    const b = sin(t * 1.05 + s) * 0.45, curl = (g) => { g.moveTo(-17, -4); g.bezierCurveTo(-18, -14 - b, -6, -17 - b, 3, -15 - b); g.bezierCurveTo(13, -13, 17, -7, 16, -3); g.quadraticCurveTo(15, 0, 9, 0); g.lineTo(-12, 0); g.quadraticCurveTo(-17, 0, -17, -4); g.closePath(); };
    shape(c, fur, curl, 1.6); within(c, curl, (g) => { saddle(g, -7, -13); if (bib) spot(g, pale2, oval(9, -2, 9, 4)); }); round(c, curl, -1, -8, 16, 0.9);
    line(c, darker(fur, 0.4), 1.3, (g) => { g.moveTo(-9, -9 - b); g.bezierCurveTo(-3, -11 - b, 0, -6, -2.6, -2.4); }, 0.8);
    tail([[-15, -4], [-8, -2.2], [1, -2]]); shape(c, foot, oval(15.6, -1.9, 4.2, 2.1), 1.5);
    dogHead(c, 10.6, -7.8, 0.26, { ...coat, ears: 'hang' }, { shut: 1, look: 0.55, t, s }); zzz(c, 20, -20, t, s); return;
  }
  if (act === 'walk' || act === 'stand') {
    const go = act === 'walk', p = t * 1.75 + s * 0.31, w = p * TAU, y = -17.4 + (go ? sin(w * 2) * 0.7 : sin(t * 1.7 + s) * 0.15);
    tail([[-11, y - 3], [-17, y - 8], [-19 + wag * 1.6, y - 15 + wag * 2.6]]);
    const leg = (x, d, far, back) => { const q = go ? step(p + d) : [0, 0], h = [x, y + 3], e = [x + q[0] * 6.4 + (back ? -1.4 : 1), -1.7 - q[1] * 3.6], b = reach(h[0], h[1], e[0], e[1], 7.6, 7.4, back ? -1 : 1); limb(c, b, back ? [4.2, 2.6, 2.1] : [3.4, 2.5, 2.1], far ? darker(fur, 0.24) : fur, o); shape(c, far ? darker(foot, 0.2) : foot, oval(e[0] + 1.2, e[1] + 0.1, 3.1, 1.8), 1.5); };
    leg(-8, 0.5, 1, 1); leg(8.4, 0, 1, 0);
    const body = (g) => { g.moveTo(-13.4, y - 1); g.bezierCurveTo(-13.6, y - 8, -4, y - 7, 3, y - 7.6); g.bezierCurveTo(9, y - 10, 16, y - 9, 15.4, y - 2); g.bezierCurveTo(15, y + 7, 7, y + 8.4, 1, y + 6); g.bezierCurveTo(-5, y + 4.4, -12.6, y + 7, -13.4, y - 1); g.closePath(); };
    const wool = shag ? [-9, -3, 3, 9].map((q) => oval(q, y + 5.2, 4.2, 3.4)) : [];
    merge(c, fur, [body, ...wool], 1.6); within(c, body, (g) => { saddle(g, -4, y - 6); spot(g, pale2, oval(12, y + 5, 8, 6)); if (sock) spot(g, pale2, oval(0, y + 7, 10, 3)); }); round(c, body, 0, y, 15, 0.8);
    leg(-9, 0, 0, 1); leg(6.8, 0.5, 0, 0);
    collar(c, 7.8, y - 7.6, 16, y - 2.6, coat.collar);
    dogHead(c, 16.6, y - 12 + (go ? sin(w * 2 - 0.6) * 0.8 : 0), go ? -0.05 : sin(t * 0.6 + s) * 0.08, coat, { t, s, shut, look: 0.95, pant: go ? 0.7 + sin(t * 9) * 0.2 : pant }); return;
  }
  // sitting, and glad about it
  tail([[-8, -4], [-15.6, -4.4], [-20.4 + abs(wag) * 1.4, -9 - wag * 3.4]]);
  limb(c, [[5.4, -15], [8, -2.4]], [3, 2.5], darker(fur, 0.24), o); shape(c, darker(foot, 0.2), oval(9.6, -1.7, 3.2, 1.9), 1.5);
  const body = (g) => { g.moveTo(-11.6, 0); g.bezierCurveTo(-16.4, -10, -9, -20.6, -1, -24); g.bezierCurveTo(8, -27, 11, -18, 9, -8); g.quadraticCurveTo(8, 0, 4, 0); g.closePath(); };
  merge(c, fur, [body, ...(shag ? [oval(5.4, -13, 5, 5), oval(3.6, -8, 4.6, 4.6), oval(-11, -9, 4.4, 5)] : [])], 1.6);
  within(c, body, (g) => { saddle(g, -9, -13); spot(g, pale2, oval(7.6, -13, 4.8, 9.6, 0.12)); }); round(c, body, -2, -11, 15, 0.9);
  line(c, darker(fur, 0.42), 1.4, (g) => { g.moveTo(-9, -10.4); g.bezierCurveTo(-1, -12.4, 2, -5, -0.8, -1); }, 0.8);
  shape(c, foot, oval(-0.4, -1.8, 4.1, 2.1), 1.5);
  limb(c, [[2.4, -15], [4.4, -2.6]], [3.2, 2.6], fur, o); shape(c, foot, oval(6, -1.8, 3.4, 2), 1.5);
  collar(c, -3.4, -20.6, 8.2, -18.4, coat.collar);
  dogHead(c, 3.6, -28.4, sin(t * 0.47 + s) * 0.12 + (sin(t * 0.19 + s * 3) > 0.8 ? 0.24 : 0), coat, { t, s, shut, look: mix(0.3, 0.95, 0.5 + 0.5 * sin(t * 0.4 + s)), pant });
}

// --------------------------------------------------------------- the lot ---
const BEAST = { husk, shambler, ravager, bloater, alpha, broodmother };
// how wide, how deep; once it is down, how far it moves and how wide it gets; where it starts
const SHADOW = { husk: [17, 4.4, -18, 50], shambler: [27, 5.6, 0, 58], ravager: [46, 6, 10, 56, 4], bloater: [36, 6.4, 0, 44], alpha: [62, 9.5, 6, 84, 12], broodmother: [122, 12, 0, 150, 18] };
const GROW = { alpha: 0.9, broodmother: 0.95 };
const PACE = { husk: 0.9, shambler: 0.7, ravager: 1.15, bloater: 0.62, alpha: 0.55, broodmother: 0.55 };

/**
 * @param {CanvasRenderingContext2D} ctx  already moved to the feet
 * @param {string} kind  a key of CREATURES
 * @param {object} o {size, t, seed, action, k, flip, hurt, shadow}. `size` is how
 *   tall a person is in the same scene. `k` 0..1 is how far fallen when it is
 *   down (1 if left out), and how far through the blow when it attacks (left
 *   out, it keeps swinging by itself; it lands at 0.62).
 */
export function drawCreature(ctx, kind, o = {}) {
  if (!BEAST[kind]) return;
  const { t = 0, seed = 0, action = 'idle' } = o, r = (i) => hash(seed * 3.17 + i * 7.31), down = action === 'down';
  const act = down ? 'idle' : ['walk', 'attack', 'sleep'].includes(action) ? action : 'idle';
  const g = (o.size || 24) / 100 * (GROW[kind] || 1) * (kind === 'broodmother' ? 1 : 0.95 + r(0) * 0.1), beat = t * PACE[kind] + seed * 0.37;
  pale = clamp(o.hurt || 0) * 0.78; lit = o.flip ? -1 : 1; veil = ctx.globalAlpha;
  const m = ctx.getTransform?.(); fine = m && hypot(m.a, m.b) * g * 100 < 110 ? 0.5 : 1;
  ctx.save(); ctx.scale(o.flip ? -g : g, g);
  const [w, d, dx, dw, x0 = 0] = SHADOW[kind], f = down ? smooth(o.k ?? 1) : 0;
  if (o.shadow !== false) { ctx.fillStyle = 'rgba(24,8,26,.32)'; ctx.beginPath(); ctx.ellipse(x0 + dx * f, 0, mix(w, dw, f), d, 0, 0, TAU); ctx.fill(); }
  BEAST[kind](ctx, { t: down ? 0 : t, s: seed, r, act, k: o.k ?? beat - floor(beat), fall: down ? clamp(o.k ?? 1) : 0 });
  ctx.restore(); pale = 0; lit = 1; fine = 1;
}

const SMALL = { cat: { draw: cat, h: 32, w: 13 }, rat: { draw: rat, h: 13, w: 11 }, hen: { draw: hen, h: 29, w: 10 }, dog: { draw: dog, h: 37, w: 16 } };
/** Small life in the silo: cat, rat, hen, dog. `size` is the animal's own height. action: idle, walk or sleep, and a dog can `stand`; which of the four it is goes by its seed. */
export function drawAnimal(ctx, kind, { size = 8, t = 0, seed = 0, flip = false, action = 'idle', shadow = true } = {}) {
  const K = SMALL[kind]; if (!K) return;
  const g = size / K.h; lit = flip ? -1 : 1; veil = ctx.globalAlpha;
  ctx.save(); ctx.scale(flip ? -g : g, g);
  if (shadow) { ctx.fillStyle = 'rgba(24,8,26,.30)'; ctx.beginPath(); ctx.ellipse(0, 0, K.w, K.w * 0.2, 0, 0, TAU); ctx.fill(); }
  K.draw(ctx, { t, s: seed, r: (i) => hash(seed * 3.17 + i * 7.31), act: action });
  ctx.restore(); lit = 1;
}

/**
 * Where somebody died, until the player looks: a marker, their coat, and a
 * lantern left burning. `size` is how tall a person is in the same scene; the
 * whole thing comes up to about their waist.
 */
export function drawGrave(ctx, { size = 24, seed = 0, t = 0, shadow = true, flip = false } = {}) {
  const g = size / 100, r = (i) => hash(seed * 3.17 + i * 7.31), c = ctx, coat = pick(['#5a78a8', '#a8483f', '#4f8a72', '#c08a3a', '#7d5a86', '#8a6a4a'], r(1)), wood = '#a8784a', fl = 0.88 + sin(t * 7 + seed) * 0.05 + sin(t * 11.3 + seed * 2) * 0.05;
  lit = flip ? -1 : 1; veil = ctx.globalAlpha; c.save(); c.scale(flip ? -g : g, g);
  if (shadow) { c.fillStyle = 'rgba(24,8,26,.32)'; c.beginPath(); c.ellipse(3, 0, 40, 5, 0, 0, TAU); c.fill(); }
  c.save(); c.scale(1, 0.24); glow(c, 26, 0, 46, '#ffc866', 0.5 * fl); c.restore(); glow(c, 27, -13, 42, '#ffbe5a', 0.42 * fl);
  // the marker: one good board, a name cut in it, something of theirs tied round
  c.save(); c.translate(-15, 0); c.rotate((r(2) - 0.5) * 0.12);
  const board = (q) => { q.moveTo(-10, 0); q.lineTo(-10.6, -36); q.bezierCurveTo(-10, -47, 10, -47, 10.6, -36); q.lineTo(10, 0); q.closePath(); };
  shape(c, wood, board); within(c, board, (q) => {
    line(q, darker(wood, 0.3), 1.2, (e) => { e.moveTo(-5, 0); e.bezierCurveTo(-7, -14, -3, -26, -6, -44); e.moveTo(5.4, 0); e.bezierCurveTo(3, -8, 7, -14, 5.6, -20); }, 0.6);
    line(q, darker(wood, 0.62), 1.9, (e) => { e.moveTo(-5.4, -31); e.lineTo(5.6, -31.4); e.moveTo(-3.6, -26.4); e.lineTo(3.8, -26.6); });
    // a sun coming up over the name: up is where everybody means to go
    spot(q, darker(wood, 0.62), (e) => { e.arc(0, -35.4, 2.7, PI, TAU); e.closePath(); }); line(q, darker(wood, 0.62), 1.4, (e) => { e.moveTo(-6, -35); e.lineTo(6, -35); for (const a of [-2.75, -2.15, -PI / 2, -1, -0.4]) { e.moveTo(cos(a) * 4.7, -35.6 + sin(a) * 4.7); e.lineTo(cos(a) * 6.4, -35.6 + sin(a) * 6.4); } });
  }); across(c, board, -11, 11);
  const band = lighter(coat, 0.18), tail = sin(t * 1.3 + seed) * 0.8; for (const [x, y] of [[8, -7.6], [12.4, -9.6]]) shape(c, darker(band, 0.16), poly([[6, -19.6], [9.4, -19.4], [x + 3 + tail, -19 - y * 1.0 + 0.4], [x + 0.6 + tail, -21 - y * 1.0 + 3.4], [x - 1.6 + tail, -19 - y * 1.0]]), 1.6);
  shape(c, band, (q) => { q.moveTo(-11.8, -21); q.quadraticCurveTo(0, -17.6, 11.8, -20.6); q.lineTo(11.6, -16); q.quadraticCurveTo(0, -13, -11.6, -16.4); q.closePath(); }, 1.8); shape(c, band, oval(8, -17.8, 2.7, 2.6), 1.6); c.restore();
  for (const [x, w, h, q] of [[-28, 6, 4.6, 0], [-21, 4.4, 3.4, 0.1], [-3, 5, 3.6, 0.2]]) shape(c, darker('#a59a8a', q), (e) => { e.moveTo(x - w, 0); e.quadraticCurveTo(x - w, -h * 1.5, x, -h * 1.5); e.quadraticCurveTo(x + w, -h * 1.4, x + w, 0); e.closePath(); }, 1.7);
  // the coat, folded the way you fold one you mean to give back
  const fold = (y, w, h, col) => { const b = (q) => { q.moveTo(4 - w, y); q.bezierCurveTo(4 - w - 3, y, 4 - w - 3, y - h, 4 - w, y - h); q.lineTo(4 + w - 1, y - h); q.quadraticCurveTo(4 + w + 1.6, y - h, 4 + w + 1.4, y - h * 0.5); q.quadraticCurveTo(4 + w + 1.4, y, 4 + w - 1, y); q.closePath(); }; shape(c, col, b, 1.9); across(c, b, 4 - w - 3, 4 + w + 2); };
  fold(0, 13.8, 5, darker(coat, 0.2)); fold(-4.6, 13.4, 5, coat);
  const top = (q) => { q.moveTo(-9.6, -9.6); q.lineTo(-6, -17); q.quadraticCurveTo(-5.4, -18, -4, -18); q.lineTo(12, -18); q.quadraticCurveTo(13.4, -18, 14, -17); q.lineTo(17.8, -9.6); q.closePath(); };
  shape(c, lighter(coat, 0.1), top, 1.9); across(c, top, -10, 18);
  shape(c, darker(coat, 0.5), poly([[0, -18.6], [8, -18.6], [4.2, -13.4]]), 1.2); for (const d of [-1, 1]) shape(c, lighter(coat, 0.32), poly([[4 + d * 3.6, -20], [4 + d * 7.4, -17.4], [4 + d * 4.6, -13.2], [4 + d * 0.2, -13]]), 1.4); // the collar
  line(c, darker(coat, 0.42), 1.1, (q) => { q.moveTo(4.2, -12.6); q.lineTo(4.2, -5); }); for (const y of [-11, -7]) spot(c, '#f0d28a', oval(6, y, 1.1, 1));
  lantern(c, 27, fl);
  // and somebody has left a flower
  c.save(); c.translate(-9, -1.4); c.rotate(-1.28); c.scale(0.72, 0.72); sprig(c, 0, 9, 17, 0, pick(['#f4ead6', '#f0a53a', '#e8776a'], r(3))); c.restore();
  c.restore(); lit = 1;
}
/** One that stands on the floor and burns. `fl`: how high the flame is just now. */
function lantern(c, x, fl) {
  c.save(); c.translate(x, 0); line(c, INK, 4.6, (q) => q.arc(0, -19, 6, PI, TAU)); line(c, '#8f9aa3', 1.7, (q) => q.arc(0, -19, 6, PI, TAU));
  const glass = rrect(-6, -17, 12, 13, 4), gl = c.createRadialGradient(0, -10, 1, 0, -10, 10); gl.addColorStop(0, '#fff3c4'); gl.addColorStop(0.5, '#ffcf72'); gl.addColorStop(1, '#e2872f'); shape(c, gl, glass, 1.8);
  shape(c, '#fffbe6', (q) => { q.moveTo(0, -10 - 4.6 * fl); q.bezierCurveTo(3.6, -10, 2.6, -5.6, 0, -5.6); q.bezierCurveTo(-2.6, -5.6, -3.6, -10, 0, -10 - 4.6 * fl); q.closePath(); }, 0);
  line(c, '#ffffff', 1.4, (q) => { q.moveTo(-3.8 * lit, -13.6); q.lineTo(-3.8 * lit, -9); }, 0.8); line(c, '#6b4a3a', 1.3, (q) => { q.moveTo(-2.4 * -lit, -17); q.lineTo(-2.4 * -lit, -4); }, 0);
  shape(c, '#b5502b', rrect(-7.6, -4.6, 15.2, 4.6, 1.6), 1.8); shape(c, '#b5502b', (q) => { q.moveTo(-7, -16.4); q.lineTo(-4, -20.6); q.lineTo(4, -20.6); q.lineTo(7, -16.4); q.closePath(); }, 1.8); spot(c, '#e8905a', rrect(-5.6, -3.8, 6, 1.3, 0.6)); c.restore();
}
/** A lamp at the door of somebody who was old, and the flowers people have brought. `size` is how tall people are. */
export function drawDoorLamp(ctx, { size = 24, seed = 0, t = 0 } = {}) {
  const g = size / 62, r = (i) => hash(seed * 3.17 + i * 7.31), c = ctx, fl = 0.88 + sin(t * 7 + seed) * 0.05 + sin(t * 11.3 + seed * 2) * 0.05;
  lit = 1; veil = ctx.globalAlpha; c.save(); c.scale(g, g);
  c.save(); c.scale(1, 0.24); glow(c, 0, 0, 52, '#ffc866', 0.6 * fl); c.restore(); glow(c, 0, -14, 60, '#ffbe5a', 0.55 * fl);
  for (const [x, turn, tall, i] of [[-13, -0.5, 15, 1], [-9, -0.16, 18, 2], [12, 0.42, 16, 3]]) { c.save(); c.translate(x, 0); c.rotate(turn); sprig(c, 0, 0, tall, 0, pick(['#f4ead6', '#f0a53a', '#e8776a'], r(i))); c.restore(); }
  c.save(); c.scale(1.25, 1.25); lantern(c, 0, fl); c.restore();
  c.restore();
}
