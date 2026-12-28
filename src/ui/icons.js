/**
 * icons.js - every small picture in the menus and on the signs.
 *
 * A set of little enamel toys on a 48 x 48 square, drawn as smooth shapes: one
 * dark outline, light from the upper left, shade at the lower right. The
 * pictures are written with the handful of tools below, so they all catch the
 * light the same way and a new one is a few lines.
 *
 *   ICONS[name]                      the inside of the SVG
 *   icon(name, {size, cls})          an SVG element
 *   drawIcon(ctx, name, x, y, size)  the same picture on a canvas
 *   hasIcon(name)
 */
import { darker, lighter } from '../render/look.js';

const INK = '#2b1a24', CREAM = '#efe2c4', PAPER = '#f8eed6';
const AMBER = '#f0a53a', GOLD = '#f7c04a', ORANGE = '#e2742f', RUST = '#b5502b', RED = '#cf4634', PINK = '#ee8a86';
const TEAL = '#2f9b8f', MINT = '#9fd3b6', BLUE = '#3f7fb8', SKY = '#8fcbe0', GREEN = '#5fa04a', LEAF = '#7cbc4e', SICK = '#b4d234';
const STEEL = '#a3b0b8', IRON = '#5f6b75', WOOD = '#a96b3b', PLUM = '#6d4a7c', GLASS = '#cfe8e4', OLIVE = '#7c8246';
const SKIN = ['#f8c9a2', '#d99a6c', '#98603c', '#74472d'];

// ------------------------------------------------------------------ paths ---
const n2 = (v) => Math.round(v * 100) / 100;
/** A box with round corners. */
const box = (x, y, w, h, r = 2) => { r = Math.min(r, w / 2, h / 2); return `M${n2(x + r)} ${y}h${n2(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${n2(h - 2 * r)}a${r} ${r} 0 0 1-${r} ${r}h${n2(2 * r - w)}a${r} ${r} 0 0 1-${r}-${r}v${n2(2 * r - h)}a${r} ${r} 0 0 1 ${r}-${r}Z`; };
/** A circle, or an oval. */
const oval = (x, y, r, q = r) => `M${n2(x - r)} ${y}a${r} ${q} 0 1 0 ${2 * r} 0a${r} ${q} 0 1 0-${2 * r} 0Z`;
/** Straight sides, corners rounded by r. Points as x, y, x, y... */
function poly(r, ...p) {
  const n = p.length / 2, at = (i) => { i = (i + n) % n; return [p[i * 2], p[i * 2 + 1]]; };
  let d = '';
  for (let i = 0; i < n; i++) {
    const [x, y] = at(i), go = ([a, b]) => { const l = Math.hypot(a - x, b - y) || 1, k = Math.min(r, l / 2) / l; return `${n2(x + (a - x) * k)} ${n2(y + (b - y) * k)}`; };
    d += `${i ? 'L' : 'M'}${go(at(i - 1))}Q${x} ${y} ${go(at(i + 1))}`;
  }
  return `${d}Z`;
}
/** n points round a centre, in and out. */
const burst = (r, x, y, out, inn, n = 5, from = -90) => poly(r, ...Array.from({ length: n * 2 }, (_, i) => { const a = (from + i * 180 / n) * Math.PI / 180, q = i % 2 ? inn : out; return [n2(x + Math.cos(a) * q), n2(y + Math.sin(a) * q)]; }).flat());
/** A toothed wheel. Give it a hole and it has one. */
function cog(x, y, out, inn, n, hole = 0) {
  const pts = [];
  for (let i = 0; i < n; i++) for (const [o, q] of [[-0.31, inn], [-0.2, out], [0.2, out], [0.31, inn]]) { const a = (i + o) / n * Math.PI * 2 - Math.PI / 2; pts.push(n2(x + Math.cos(a) * q), n2(y + Math.sin(a) * q)); }
  return poly(1.6, ...pts) + (hole ? oval(x, y, hole) : '');
}
const cross = (x, y, r, t) => poly(1.3, x - t, y - r, x + t, y - r, x + t, y - t, x + r, y - t, x + r, y + t, x + t, y + t, x + t, y + r, x - t, y + r, x - t, y + t, x - r, y + t, x - r, y - t, x - t, y - t);

// ------------------------------------------------------------------ paint ---
let name = '', ids = 0; // the picture being made, and how many ids it has used
let light = [0.62, 0.78], zoom = 1; // which way the light falls and how big things are, inside `put`
const nextId = () => `dw-${name}-${++ids}`;

/** Plain colour, no outline. */
const fill = (d, c, o = 1) => `<path d="${d}" fill="${c}"${o < 1 ? ` opacity="${o}"` : ''} fill-rule="evenodd"/>`;
/** A stroke with round ends. */
const line = (d, c = INK, w = 2, o = 1) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${n2(w)}"${o < 1 ? ` opacity="${o}"` : ''} stroke-linecap="round" stroke-linejoin="round"/>`;
/**
 * A solid piece: lit at the upper left, shaded at the lower right, inked round
 * the edge. `inside` is painted on it, under the light.
 */
function toy(d, c, inside = '', { w = 2.4, lit = 0.5, shade = 0.3, deep = 2.4 } = {}) {
  const g = nextId(), k = nextId(), [x, y] = light, s = 1 / zoom, all = 'M-60-60H108V108H-60Z';
  const rim = (far, col, o) => `<path d="${all}${d}" transform="translate(${n2(x * far * s)} ${n2(y * far * s)})" fill="${col}" opacity="${o}" fill-rule="evenodd"/>`;
  return `<linearGradient id="${g}" x1="${n2(0.5 - x / 2)}" y1="${n2(0.5 - y / 2)}" x2="${n2(0.5 + x / 2)}" y2="${n2(0.5 + y / 2)}"><stop stop-color="${lighter(c, 0.24)}"/><stop offset=".5" stop-color="${c}"/><stop offset="1" stop-color="${darker(c, 0.2)}"/></linearGradient>`
    + `<clipPath id="${k}"><path d="${d}" clip-rule="evenodd"/></clipPath><path d="${d}" fill="url(#${g})" fill-rule="evenodd"/>`
    + `<g clip-path="url(#${k})">${inside}${rim(-deep, '#2a1430', shade)}${rim(deep * 0.86, '#fff4dc', lit)}</g>${line(d, INK, w * s)}`;
}
/** A round bar along a line: handles, pipes, arms. `w` is its whole width. */
function rod(d, c, w = 6) {
  const [x, y] = light, s = 1 / zoom, t = w - 1.2 * s, on = (far) => ` transform="translate(${n2(-x * far)} ${n2(-y * far)})"`;
  return line(d, INK, w + 1.2 * s) + line(d, darker(c, 0.3), t - 1.2 * s) + `<g${on(0.13 * t)}>${line(d, c, t * 0.62)}</g><g${on(0.23 * t)}>${line(d, lighter(c, 0.5), t * 0.17, 0.9)}</g>`;
}
/** Draw something moved, turned and sized. The light stays where it was. */
function put(x, y, turn, k, make, flip = false) {
  const was = [light, zoom], a = -turn * Math.PI / 180, [u, v] = light;
  light = [(u * Math.cos(a) - v * Math.sin(a)) * (flip ? -1 : 1), u * Math.sin(a) + v * Math.cos(a)]; zoom *= k;
  const s = make();
  [light, zoom] = was;
  return `<g transform="translate(${x} ${y})${turn ? ` rotate(${turn})` : ''}${k !== 1 || flip ? ` scale(${flip ? -k : k} ${k})` : ''}">${s}</g>`;
}
/** The same about the middle of the square. */
const spin = (turn, make, k = 1) => put(24, 24, turn, k, () => `<g transform="translate(-24 -24)">${make()}</g>`);
/** A wet spot of light. */
const shine = (x, y, r = 3, q = 1.8, turn = -40, o = 0.85) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${q}" transform="rotate(${turn} ${x} ${y})" fill="#fffaf0" opacity="${o}"/>`;
const dot = (x, y, r, c = INK, o = 1) => fill(oval(x, y, r), c, o);
const rivets = (...p) => { let s = ''; for (let i = 0; i < p.length; i += 2) s += dot(p[i] + 0.4, p[i + 1] + 0.5, 1.3, INK, 0.75) + dot(p[i], p[i + 1], 1, '#fff4dc', 0.8); return s; };
/** The cross in the corner of something that is missing. */
const gone = () => put(36.5, 36.5, 45, 0.44, () => toy(cross(0, 0, 21, 7), '#dc4c3a'));
/** Light coming off a thing. */
const glow = (c) => { const g = nextId(); return `<radialGradient id="${g}"><stop stop-color="${c}" stop-opacity=".75"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient><circle cx="24" cy="24" r="24" fill="url(#${g})"/>`; };

// ------------------------------------------------- things used more than once ---
const DROP = 'M24 3.5C29.5 13 39 20.5 39 30.5a15 14.5 0 0 1-30 0C9 20.5 18.5 13 24 3.5Z';
const HEART = 'M24 43.5C10 33.5 4 26.5 4 17.5 4 10.5 9 6 14.5 6c4 0 7.5 2.2 9.5 6 2-3.8 5.5-6 9.5-6C39 6 44 10.5 44 17.5c0 9-6 16-20 26Z';
const BOLT = poly(2.2, 28.5, 3, 8.5, 27, 20.5, 27, 16, 45, 39.5, 19, 27, 19, 32, 3);
const trefoil = (x, y, r, c = INK) => [0, 120, 240].map((t) => { const p = (a, q) => `${n2(x + Math.cos((a + t - 90) * Math.PI / 180) * q)} ${n2(y + Math.sin((a + t - 90) * Math.PI / 180) * q)}`; return fill(`M${p(-31, r * 0.36)}L${p(-31, r)}A${r} ${r} 0 0 1 ${p(31, r)}L${p(31, r * 0.36)}A${n2(r * 0.36)} ${n2(r * 0.36)} 0 0 0 ${p(-31, r * 0.36)}Z`, c); }).join('') + dot(x, y, n2(r * 0.21), c);
const snow = (x, y, r, c = PAPER, w = 2.2) => [0, 60, 120].map((t) => { const a = t * Math.PI / 180, u = n2(Math.sin(a) * r), v = n2(Math.cos(a) * r); return line(`M${n2(x - u)} ${n2(y - v)}L${n2(x + u)} ${n2(y + v)}`, c, w); }).join('');

/** Head and shoulders. Middle of the face at 0, 0; about 26 wide and 34 tall. */
function who(skin, hair, shirt, style = 'crop', face = true) {
  let s = '';
  if (style === 'afro') s += toy(oval(0, -3, 12.5, 11.5), hair);
  if (style === 'bob') s += toy('M-11 8C-13-6-10-13 0-13S13-6 11 8Z', hair);
  if (style === 'bun') s += toy(oval(0, -13, 4.4), hair);
  s += toy('M-14 22.5C-14 12.5-8 9.5 0 9.5S14 12.5 14 22.5Q14 23.5 13 23.5H-13Q-14 23.5-14 22.5Z', shirt, fill('M-5 8 0 15 5 8Z', darker(skin, 0.2)));
  s += toy(oval(0, 0.5, 9.6, 10), skin);
  if (face) s += dot(-2.6, 1.6, 1.5) + dot(4.4, 1.6, 1.5) + line('M-1.6 5.8Q1 7.6 3.6 5.8', INK, 1.4);
  if (style === 'hat') s += toy('M-11.5-2C-11.5-10-6-14 0-14S11.5-10 11.5-2Q0-5-11.5-2Z', hair) + rod('M-12-2Q0-5 12-2', hair, 3.4);
  else if (style === 'bald') s += '';
  else s += toy('M-10 1C-12-8-6-12.5 0-12.5S12-8 10 1C8.5-2 8-4 6-5.5-1-3-6-4.5-7.5-5.5-8.5-3.5-9-1-10 1Z', hair);
  return s;
}
/** A chunky lens on a handle. The handle runs down to the right. */
const lens = (rim, mark = '') => rod('M31 31 41.5 41.5', WOOD, 8.4) + toy(oval(20, 20, 16) , rim) + toy(oval(20, 20, 10.6), GLASS, '', { lit: 0, shade: 0.2 }) + mark + line('M13.5 18a7.5 7.5 0 0 1 4-4.8', '#fffaf0', 2.2, 0.95);
const mitre = (dir, c) => toy(poly(3, ...(dir > 0 ? [24, 4, 43, 24, 32, 24, 32, 43, 16, 43, 16, 24, 5, 24] : [24, 44, 5, 24, 16, 24, 16, 5, 32, 5, 32, 24, 43, 24])), c);
const mast = (c) => rod('M24 17 14 44M24 17 34 44M18.5 32H29.5M16 39H32', c, 4) ;
const waves = (c) => rod('M15 23a10.5 10.5 0 0 1 0-15M33 23a10.5 10.5 0 0 0 0-15', c, 4) + rod('M8.5 28a18 18 0 0 1 0-25M39.5 28a18 18 0 0 0 0-25', c, 4);

/** A crate seen square on, shut or with its lid up. */
function crate(open, wood, bands, mark) {
  const y = open ? 21 : 12, h = 44 - y, top = lighter(wood, 0.12);
  const planks = [1, 2].map((i) => fill(`M4 ${n2(y + h * i / 3)}H44v1.6H4Z`, INK, 0.4)).join('');
  const lid = open ? put(24, 8, -9, 1, () => toy(box(-19.5, -4, 39, 8, 2.6), top)) : toy(box(3, 5.5, 42, 9.5, 2.6), top);
  const full = open ? toy(poly(2, 9, 14, 39, 14, 43, 23, 5, 23), darker(wood, 0.62), fill('M4 12H44V24H4Z', '#ffcf5c', 0.55), { lit: 0 })
    + [[14.5, 17, 5], [34, 17, 5], [24, 14, 7]].map(([x, q, r]) => toy(burst(0.9, x, q, r, r * 0.46, 5), GOLD, '', { w: 1.8, lit: 0.7 })).join('') : '';
  return lid + full + toy(box(5, y, 38, h, 2.6), wood, planks) + toy(box(9, y - 1, 6, h + 1, 1), bands) + toy(box(33, y - 1, 6, h + 1, 1), bands) + (open ? '' : lid) + mark(24, open ? 33 : 29);
}
const plate = (x, y) => toy(oval(x, y, 7.6), PAPER) + toy(burst(1, x, y + 0.3, 4.6, 2.1, 5), GOLD, '', { w: 1.4 });

// ---------------------------------------------------------------- weapons ---
/** Guns lie along y = 0 facing right, about 46 long, and are turned to fill the square. */
const gun = (make, x = 21.5, y = 26.5, k = 1) => put(x, y, -36, k * 1.12, make);
const stock = (c) => toy(poly(2.6, -21, 1, -8, -3.5, -4, -3, -4, 4, -9, 5, -19, 11, -21, 10), c);

const GUN = {
  pipe_gun: () => gun(() => rod('M-6 5-9 11.5', WOOD, 6) + stock('#8a5a34') + toy(box(-5, -4.5, 31, 7, 2.6), '#8f9aa3') + toy(box(22, -5.8, 5, 9.6, 1.8), '#6f7a83') + toy(box(3, -5.6, 8, 9.2, 1.8), '#a8643c', fill('M5.5-7V6H7V-7Z', INK, 0.4)) + toy(poly(1, -7, -4, -5, -9.5, -1.5, -9, -2, -4), IRON) + line('M14 3v4', IRON, 2), 19.6, 23.8, 0.98),
  service_rifle: () => gun(() => toy(poly(1.6, 2, 2, 9.5, 2, 8.5, 12.5, 1, 12.5), '#4b555e') + toy(box(8, -4.5, 20, 5, 1.6), '#5f6b75') + toy(poly(2.6, -22, -0.5, -9, -5, 14, -5, 17, -1.5, 16, 3.5, -5, 5, -20, 11.5, -22, 10), '#9a643a') + toy(box(-6.5, -7.5, 14, 6, 1.8), '#5f6b75') + rod('M-1.5-7-3-10.5', STEEL, 3.6) + toy(poly(0.8, 23.5, -8.5, 27, -8.5, 27.5, -3.5, 22.5, -3.5), '#5f6b75', '', { w: 1.8 }), 21.4, 24.7, 0.91),
  breaching_carbine: () => gun(() => rod('M-6 4-9 11', '#3b4148', 6.4) + toy(poly(2, -20, -2, -8, -4, -7, 4, -19, 9), '#3b4148') + toy(box(10, -5, 12, 8, 2), '#3b4148') + toy(box(20, -7.4, 6, 13, 2.4), '#4b555e') + toy(box(-9, -7.5, 22, 11.5, 3), '#5a636c', fill('M-6-3.5H1v2H-6Z', INK, 0.45)) + toy(box(3.5, 0, 13, 8.5, 2.6), ORANGE, fill('M7-1h1.6V9H7ZM11-1h1.6V9H11Z', INK, 0.35)), 20.3, 25.5, 0.98),
  mag_rifle: () => gun(() => rod('M-6 4-9 11', '#4b555e', 5.6) + toy(poly(3, -21, -3, -7, -6, -6, 4, -19, 10), '#dfe4df') + rod('M18-1.5H26', '#4b555e', 5.4) + toy(box(-9, -8, 30, 12, 4), '#e8ece6', fill('M-9 1H22V5H-9Z', '#8fa3a6')) + [-3, 3, 9, 15].map((x) => toy(box(x, -6, 3.8, 8, 1.6), '#58d8cc', '', { w: 1.5 })).join('') + toy(box(24, -5, 3.5, 7, 1.4), '#58d8cc', '', { w: 1.8 }), 21.3, 24.7, 0.98),
  garrison_rifle: () => gun(() => rod('M-5 4-8 11', '#2f4668', 6) + toy(poly(2.6, -22, -2.5, -7, -6, -6, 4, -20, 10), '#36507a') + toy(box(8, -4.5, 19.5, 5.4, 1.8), '#5f6b75') + toy(poly(1.6, 3.5, 2, 10.5, 2, 11.5, 11, 4.5, 11), '#4b555e') + toy(box(-9, -7, 24, 11, 3), BLUE, fill('M-7-2.5H9v2H-7Z', PAPER, 0.8)) + rod('M-1-10H8', '#c99a3f', 6.2) + toy(box(7, -14, 5, 8, 1.8), '#e0b04c', '', { w: 1.9 }), 22, 24.2, 0.98),
  slag_autogun: () => gun(() => rod('M-7 5-10 12', '#4a3a34', 6.4) + toy(poly(2, -21, -4, -9, -6, -8, 4, -20, 7), '#4a3a34') + [-6.5, -1.5, 3.5].map((y) => toy(box(10, y - 1.9, 15, 3.8, 1.6), IRON, '', { w: 2 })).join('') + toy(box(17, -9.5, 4.5, 16, 1.6), '#4a3a34') + toy(poly(2.4, -10, -8, 4, -10, 13, -8, 13, 6, -9, 6), RUST, fill('M-2-12H3V8H-2Z', '#d2743c', 0.9) + rivets(-6, -4, 9, -5)) + toy(oval(1.5, 8.5, 7), '#c99a3f', '', { deep: 2 }) + dot(1.5, 8.5, 2.3), 21.9, 25.3, 0.96),
  rail_carbine: () => gun(() => rod('M-6 4-9 11', '#46324f', 5.8) + toy(poly(3, -21, -4, -8, -6, -7, 4, -19, 9), '#46324f') + fill(box(0, -5, 25, 7, 1), '#e9d2ff') + toy(box(-3, -9, 30, 5, 2), '#8a6cba') + toy(box(-3, 0.5, 30, 5, 2), '#7a5fa8') + line('M5-1.8H25', '#fff', 1.6) + toy(poly(2, -11, -10, 2, -10, 5, -1.8, 2, 6, -11, 6), '#5a4167') + toy(oval(-3.5, -2, 3.2), '#c79bff', '', { w: 1.8 }) + line('M10-6.5v0M16-6.5v0M22-6.5v0', '#e9d2ff', 2), 20.9, 26.7, 0.93),
};

// ------------------------------------------------------- armour and suits ---
const TORSO = 'M17 9.5C11 10.5 7 12.5 5.5 18.5L8 26.5 12 25 12.8 40.5H35.2L36 25 40 26.5 42.5 18.5C41 12.5 37 10.5 31 9.5 29 13 19 13 17 9.5Z';
/** A dressmaker's dummy on its stand, with something on it. */
const dummy = (worn) => rod('M24 38V44', WOOD, 5) + toy(box(14.5, 42, 19, 4.5, 2.2), WOOD) + toy(box(20, 3, 8, 10, 3.6), '#c98b52') + toy(TORSO, '#ecd5ae') + worn;
const strap = (d, c, w = 4.4) => line(d, INK, w + 1) + line(d, c, w - 1.4);
const ARMOUR = {
  padded_vest: () => dummy(toy('M16 9.5C17 18 31 18 32 9.5L36.5 11.5C35 18 35.5 21 38 24.5L36.5 41H11.5L10 24.5C12.5 21 13 18 11.5 11.5Z', '#b99a5e', line('M6 20 30 44M14 16 40 42M22 14 44 36M42 20 18 44M34 16 8 42M26 14 4 36', '#6f5530', 1.3, 0.8)) + line('M24 17V40', INK, 2) + [22, 28, 34].map((y) => toy(box(21, y, 6, 3.2, 1.4), '#7c5a34', '', { w: 1.5 })).join('')),
  plate_harness: () => dummy(strap('M15 10 14 38M33 10 34 38M12 36H36', '#7a5a36', 5) + toy(poly(4, 14, 15, 34, 15, 35, 26, 24, 33, 13, 26), STEEL, line('M24 15V33', INK, 1.5, 0.6), { lit: 0.7 }) + rivets(17.5, 18.5, 30.5, 18.5) + toy(box(20.5, 33.5, 7, 6, 1.6), GOLD, '', { w: 1.9 })),
  composite_rig: () => dummy(toy('M16 9.5C18 16 30 16 32 9.5L36 11 35.5 40.5H12.5L12 11Z', '#33535c') + toy(poly(2.4, 14.5, 16, 33.5, 16, 32.5, 24.5, 15.5, 24.5), '#4aa79c') + toy(poly(2, 16, 26, 32, 26, 31.5, 32, 16.5, 32), '#3f9187') + toy(poly(2, 16.5, 33.5, 31.5, 33.5, 31, 39.5, 17, 39.5), '#4aa79c') + [false, true].map((f) => put(f ? 48 : 0, 0, 0, 1, () => toy(poly(3.5, 4, 14, 14, 9, 16, 16, 12, 23, 4, 23), '#4aa79c'), f)).join('') + line('M20 20H28', '#f0a53a', 2.4)),
  breacher_plate: () => dummy(toy(poly(3, 14, 7, 34, 7, 37, 17, 36, 42, 12, 42, 11, 17), '#6c7680') + toy(poly(2, 15, 24, 33, 24, 33, 31, 15, 31), GOLD, [14, 21, 28, 35].map((x) => fill(`M${x} 22h4l-5 11h-4Z`, INK)).join('')) + rivets(16.5, 20, 31.5, 20, 16.5, 37, 31.5, 37) + toy(poly(2.5, 14, 3.5, 34, 3.5, 33, 13, 28, 15.5, 20, 15.5, 15, 13), '#87929b') + [false, true].map((f) => put(f ? 48 : 0, 0, 0, 1, () => toy(poly(3.5, 1.5, 13, 10, 7.5, 16, 11, 15, 27, 2.5, 27), '#87929b', fill('M0 21H20V23H0Z', INK, 0.5)), f)).join('')),
  slag_plate: () => dummy(toy(poly(2, 12, 12, 21, 14, 36, 10, 38, 25, 35, 41, 13, 39, 10, 25), RUST, fill('M8 27 40 23V44H8Z', '#6a8f8a') + fill('M8 26.5 40 22.5v2.5L8 29Z', PAPER, 0.8)) + toy(oval(30, 17.5, 4.6), '#ffe7a6') + rivets(15.5, 16.5, 15, 35, 33, 37, 34.5, 27) + line('M17 21 22 24 20 28', INK, 1.5, 0.7) + toy(poly(2, 1, 16, 9, 6, 19, 9, 16, 19, 5, 26), '#8c4a2a', fill('M0 18 20 10v3L2 22Z', '#d2743c')) + rivets(10, 12)),
  compact_cuirass: () => dummy(toy('M15 8.5C18 15 30 15 33 8.5L40 13C38 17 37.5 20 37.5 24L34.5 41.5H13.5L10.5 24C10.5 20 10 17 8 13Z', '#4fb3a6', line('M24 14V30M13 23C17 27 22 26 24 23 26 26 31 27 35 23M18 32.5H30M18.5 37H29.5', '#1f6b66', 1.8, 0.75), { lit: 0.75 }) + strap('M15 8.5C18 15 30 15 33 8.5', GOLD, 4.4) + strap('M13.5 41H34.5', GOLD, 4.6) + toy(poly(1, 24, 14.5, 28, 19, 24, 24, 20, 19), '#ffe7a6', '', { w: 1.9 })),
};
const SHOULDERS = 'M5 44.5C4 34 9 29.5 16 28.5H32C39 29.5 44 34 43 44.5Q43 46 41.5 46H6.5Q5 46 5 44.5Z';
const SUIT = {
  suit_1: () => toy(SHOULDERS, '#c0a06a', line('M24 32V46', INK, 1.6, 0.6)) + toy('M9.5 27C7 12 13 3.5 24 3.5S41 12 38.5 27C36 33 12 33 9.5 27Z', '#cfae76', line('M24 3V12M11 13Q24 7 37 13', INK, 1.4, 0.45)) + [16, 32].map((x) => toy(oval(x, 19, 6), IRON) + toy(oval(x, 19, 3.9), '#8fd6cf', '', { w: 1.4 }) + shine(x - 1.3, 17.6, 1.5, 0.9)).join('') + rod('M24 27V35', IRON, 8.4) + toy(oval(24, 35, 6.4, 4.6), '#7f8b93') + line('M21 35H27', INK, 1.6),
  suit_2: () => toy(SHOULDERS, '#ecb53e', fill('M4 38.5H44V42H4Z', PAPER)) + toy(oval(24, 17.5, 16, 14.8), '#d3ebe6', '', { lit: 0.8 }) + toy(oval(24, 18.5, 11.8, 10.5), '#4c7684', fill('M8 24Q24 16 40 26V40H8Z', '#2f5160', 0.7), { w: 1.9, lit: 0, shade: 0.2 }) + line('M17 17.5C17.5 13.5 20 11.5 23.5 11', '#fff', 3.2) + dot(28, 11.5, 1.6, '#fff') + toy(box(9, 28.5, 30, 6.5, 3), '#5f6b75') + rivets(14, 31.5, 34, 31.5),
  suit_3: () => rod('M11 38C3 33 3 20 10 15', '#4b555e', 5) + rod('M37 38C45 33 45 20 38 15', '#4b555e', 5) + toy(SHOULDERS, ORANGE, fill('M18 28H30V47H18Z', '#b5502b')) + toy(oval(24, 16.5, 14.5, 13.5), '#e98a45') + toy(box(13, 10.5, 22, 13, 6), '#6fc7c4', '', { shade: 0.35 }) + line('M17.5 16.5 21 13', '#fff', 2.4) + toy(box(12, 27.5, 24, 6, 3), '#4b555e') + toy(oval(24, 40, 3.5), MINT, '', { w: 1.9 }),
  suit_4: () => rod('M35 9V3', IRON, 3.4) + toy(box(3.5, 22, 41, 20, 5), '#8b98a0') + toy('M6 45C5 34 10 28.5 16 28H32C38 28.5 43 34 42 45Q42 46 41 46H7Q6 46 6 45Z', '#f1ede2', fill('M5 42H43V44H5Z', RED)) + toy(box(16, 34.5, 16, 8, 2), '#5f6b75') + dot(20, 38.5, 1.7, RED) + dot(24.5, 38.5, 1.7, GOLD) + dot(29, 38.5, 1.7, LEAF) + toy(oval(24, 17, 15.5, 14), '#f1ede2') + toy(box(11.5, 9, 25, 15.5, 7), '#e79a2c', '', { lit: 0.7 }) + line('M16 16.5 21.5 12', '#fff6d8', 3) + toy(box(10, 27, 28, 5.5, 2.7), '#c8402f'),
  registry_skin: () => toy('M8 45C8 35 13 31.5 18 30.5H30C35 31.5 40 35 40 45Q40 46 39 46H9Q8 46 8 45Z', '#8d949c', line('M16 46C17 38 20 34 24 32 28 34 31 38 32 46', '#5c636c', 1.6)) + toy('M12 18C12 8 16.5 3 24 3S36 8 36 18C36 27 31.5 34 24 34S12 27 12 18Z', '#a3aab1', '', { lit: 0.7 }) + toy('M14.5 16.5C18 14 30 14 33.5 16.5 33.5 21 30 23 24 23S14.5 21 14.5 16.5Z', '#33283c', '', { w: 1.9 }) + line('M18 18Q20 17 23 17', '#c79bff', 1.9),
};

// ------------------------------------------------------------- categories ---
const FLAME = 'M24 4C27 11 38 17 38 29A14 14.5 0 0 1 10 29C10 23 13 20 15 16 17 18 18 19 18.5 21 21 16 22 10 24 4Z';

/** name: the picture, as a function so that nothing is drawn twice. */
const DRAW = {
  // ---- stores ----
  power: () => toy(BOLT, '#f8bd3c', '', { lit: 0.7 }),
  food: () => rod('M24 15C24 10 25.5 7.5 28 5', '#7a5230', 4.4) + toy('M27 12C28 5.5 34 3.5 41 5 40 11.5 34.5 14.5 27 12Z', LEAF) + toy('M24 15.5C20.5 12 15 11.5 11 13.5 4.5 17 4 24.5 6 31.5 8 39 13 44.5 18 44.5 20.5 44.5 21.5 43.5 24 43.5S27.5 44.5 30 44.5C35 44.5 40 39 42 31.5 44 24.5 43.5 17 37 13.5 33 11.5 27.5 12 24 15.5Z', RED) + shine(13, 21, 4, 2.2, -60),
  water: () => toy(DROP, '#4a9bd6') + line('M14.5 30.5A9.5 9.5 0 0 0 20 38.5', '#fffaf0', 3, 0.85) + shine(20, 18, 2.8, 1.5, -58),
  scrap: () => rod('M11 34V23A10 10 0 0 1 21 13H32', '#c4662f', 14) + toy(box(1.5, 34.5, 19, 9.5, 2.6), '#d9803f') + toy(box(32, 3.5, 9.5, 19, 2.6), '#d9803f') + toy(poly(1.8, 27, 24, 38.5, 22, 46, 31, 42, 42.5, 30.5, 44.5, 23, 35.5) + oval(34.5, 33.3, 4.6), '#aebbc2', '', { lit: 0.75 }),
  parts: () => toy(cog(20.5, 27.5, 18, 13.5, 8, 5.5), '#d8a23c') + toy(cog(37, 11.5, 9.5, 6.7, 7, 2.6), STEEL),
  alloy: () => { const bar = () => toy(poly(1.8, 1.5, 21, 6.5, 5, 11, 1.5, 27, 1.5, 34, 14, 31, 21), '#79b4b8', fill('M6.5 5 11 1.5H27L23.5 5Z', '#d9f0ee') + fill('M23.5 5 27 0 36 14 31 22Z', '#3f7d86')) + line('M6.5 5H23.5L31 21M23.5 5 27 1.5', INK, 1.5, 0.75); return put(12, 4, 0, 0.92, bar) + put(2, 21, 0, 1.06, bar) + put(23, 25.5, 0, 0.66, bar) + fill(burst(0.4, 39, 9, 5.5, 1.5, 4), '#fffaf0'); },
  meds: () => spin(-42, () => toy(box(2.5, 14.5, 43, 19, 9.5), PAPER, fill('M0 10H24V40H0Z', RED)) + line('M24 15V33', INK, 2) + line('M10 19.5H19', '#fffaf0', 3, 0.7), 1.1),
  ammo: () => { const shell = () => toy('M5 15C5 8 8 3.5 11.5 0.5 15 3.5 18 8 18 15Z', '#c8703c') + toy(box(4.5, 14, 14, 22, 1.8), '#eab04a') + toy(box(2.8, 34, 17.4, 6, 2), '#cf9234'); return put(-0.5, 11.5, 0, 0.8, shell) + put(30, 11.5, 0, 0.8, shell) + put(12.5, 3.5, 0, 1.02, shell); },
  chits: () => { const t = 'M3 14.5a2.5 2.5 0 0 1 2.5-2.5H42.5A2.5 2.5 0 0 1 45 14.5V19.5a4.5 4.5 0 0 0 0 9V33.5a2.5 2.5 0 0 1-2.5 2.5H5.5A2.5 2.5 0 0 1 3 33.5V28.5a4.5 4.5 0 0 0 0-9Z'; return put(22, 20, 12, 0.92, () => `<g transform="translate(-24 -24)">${toy(t, TEAL)}</g>`) + put(24.5, 27, -13, 0.94, () => `<g transform="translate(-24 -24)">${toy(t, '#f6cf74', line('M32.5 13V35', INK, 1.9, 0.55).replace('stroke-linecap', 'stroke-dasharray="2.6 4" stroke-linecap')) + toy(burst(1.4, 18, 24.5, 8.5, 4, 5), ORANGE, '', { w: 1.9 })}</g>`); },
  filters: () => toy(box(5, 32, 38, 12.5, 6), ORANGE) + toy(box(8.5, 11, 31, 27, 2), PAPER, [13, 18, 23, 28, 33].map((x) => fill(`M${x} 8h2.2V40h-2.2Z`, '#a88f66')).join('')) + toy(oval(24, 12, 19, 8.5), ORANGE) + toy(oval(24, 11.5, 9, 3.7), '#4a2a26', '', { lit: 0 }),
  fuel: () => rod('M12 13V6.5H27V13', '#9f3527', 5) + rod('M35 16 42 8.5', STEEL, 6.4) + toy(poly(4.5, 6, 12, 32, 12, 41, 21, 41, 45, 6, 45), '#d4502f', line('M13.5 22 33 38M33 22 13.5 38', INK, 6, 0.32) + line('M13 21.5 32.5 37.5M32.5 21.5 13 37.5', '#f59a6e', 3.2)),
  coolant: () => rod('M19 6H29', RED, 6) + toy(box(20, 6, 8, 9, 1.6), STEEL) + toy('M10.5 23C10.5 15 16 11.5 24 11.5S37.5 15 37.5 23V41a4 4 0 0 1-4 4H14.5a4 4 0 0 1-4-4Z', '#55b9d4', fill('M8 38H40V42H8Z', '#2c6f93')) + snow(24, 27.5, 8.5, PAPER, 3),
  ore: () => toy(poly(3.5, 3, 38, 5, 24, 15, 11, 30, 9, 42, 20, 45.5, 34, 38, 44, 12, 44), '#84727a', fill('M5 24 15 11 30 9 25 22 14 30Z', '#b6a5a6', 0.75) + fill('M25 22 42 20 45 34 38 44 28 36Z', '#4d3e48', 0.55)) + toy(poly(1, 11, 35, 12, 27, 17, 23.5, 21, 29, 19, 37), '#5fd6c8', '', { w: 2, lit: 0.7 }) + toy(poly(1, 23, 26, 26, 14.5, 31.5, 12, 35, 20, 32, 30), '#5fd6c8', '', { w: 2, lit: 0.7 }) + toy(poly(1, 28, 41, 29, 34, 34, 32, 37, 37, 34, 42), GOLD, '', { w: 2 }),

  // ---- people ----
  people: () => put(33, 16.5, 0, 0.92, () => who(SKIN[2], '#3b2620', TEAL, 'afro')) + put(16.5, 20.5, 0, 1.02, () => who(SKIN[0], '#a8622c', ORANGE)),
  population: () => put(11.2, 17.5, 0, 0.71, () => who(SKIN[1], '#241c22', GREEN)) + put(36.8, 17.5, 0, 0.71, () => who(SKIN[3], '#241c22', BLUE, 'bun')) + put(24, 22.5, 0, 0.98, () => who(SKIN[0], GOLD, '#d9702f', 'hat')),
  morale: () => toy(oval(24, 24, 20), '#f9c74c', dot(11, 28, 4.5, '#f08a3c', 0.6) + dot(37, 28, 4.5, '#f08a3c', 0.6)) + fill(oval(17, 18.5, 2.9, 4), INK) + fill(oval(31, 18.5, 2.9, 4), INK) + dot(16, 17, 1.2, '#fff') + dot(30, 17, 1.2, '#fff') + toy('M13.5 27H34.5C34 34.5 30 38 24 38S14 34.5 13.5 27Z', '#7a2430', fill(oval(24, 38, 6.5, 4), '#ee7a6a'), { w: 2.2, lit: 0, shade: 0 }),
  order: () => toy(box(3, 37.5, 27, 8, 3), '#8a5a34') + rod('M22 22 42 40', WOOD, 6.6) + put(18, 17.5, -48, 1, () => toy(box(-10, -8, 20, 16, 2), WOOD) + toy(box(-14, -10, 6.5, 20, 2.4), '#e0a93e') + toy(box(7.5, -10, 6.5, 20, 2.4), '#e0a93e')),
  air: () => rod('M4 16.5H27a6 6 0 1 0-6-6', '#bfe6ec', 6.8) + rod('M4 26H37a6.5 6.5 0 1 1-6.5 6.5', '#bfe6ec', 6.8) + rod('M9 35H18a4.5 4.5 0 1 1-4.5 4.5', '#bfe6ec', 6.2),
  health: () => toy(HEART, '#dc4c3a') + toy(cross(24, 23, 9.5, 3.5), PAPER, '', { w: 2 }) + shine(11, 14.5, 3.3, 1.9, -50),
  radiation: () => toy(oval(24, 24, 20.5), SICK, '', { lit: 0.6 }) + trefoil(24, 24.5, 15),
  sleep: () => toy(poly(1.7, 5, 15, 28, 15, 28, 22, 16, 36.5, 28.5, 36.5, 28.5, 44, 4, 44, 4, 37.5, 16.5, 22.5, 5, 22.5), '#8b9ce6') + toy(poly(1.3, 30, 4, 45, 4, 45, 9, 37.5, 17, 45, 17, 45, 22, 29, 22, 29, 17.5, 36.5, 9.5, 30, 9.5), '#b9a4ee'),
  child: () => toy(oval(6.5, 28, 4.5), SKIN[1]) + toy(oval(41.5, 28, 4.5), SKIN[1]) + toy(oval(24, 27, 17.5, 17), SKIN[1], dot(12.5, 33, 4, '#ea7a5c', 0.6) + dot(35.5, 33, 4, '#ea7a5c', 0.6)) + toy('M7 25C7 14 14 8.5 24 8.5S41 14 41 25C37 22 35 19 33 16 26 20 17 20 13 17 12 21 10 23 7 25Z', '#5c3622') + rod('M24 10C21 4 29 1 30 6 30.5 9 26 9 26 6.5', '#5c3622', 4) + fill(oval(17.5, 28.5, 2.6, 3.6), INK) + fill(oval(30.5, 28.5, 2.6, 3.6), INK) + dot(16.7, 27, 1.1, '#fff') + dot(29.7, 27, 1.1, '#fff') + line('M18.5 36.5Q24 41 29.5 36.5', INK, 2.2),
  skull: () => toy('M24 6C11.5 6 4.5 14 4.5 23.5 4.5 29.5 7.5 33.5 12 35.5V40.5a4 4 0 0 0 4 4H32a4 4 0 0 0 4-4V35.5C40.5 33.5 43.5 29.5 43.5 23.5 43.5 14 36.5 6 24 6Z', '#f3e7cd') + fill(oval(16, 25.5, 4.7, 5.4), INK) + fill(oval(32, 25.5, 4.7, 5.4), INK) + dot(14.6, 23.5, 1.5, '#fff', 0.85) + dot(30.6, 23.5, 1.5, '#fff', 0.85) + fill('M24 31C22.5 32 22 34 23 34.5 23.6 34.7 24 34 24 34S24.4 34.7 25 34.5C26 34 25.5 32 24 31Z', INK) + line('M20 40V44M24 40V44M28 40V44', INK, 1.8) + [0, 72, 144, 216, 288].map((a) => { const t = a * Math.PI / 180; return toy(oval(n2(36 + Math.sin(t) * 5), n2(10.5 - Math.cos(t) * 5), 3.7), PINK, '', { w: 1.9 }); }).join('') + toy(oval(36, 10.5, 3), GOLD, '', { w: 1.7 }),
  heart: () => put(20.5, 21.5, -10, 0.92, () => `<g transform="translate(-24 -24)">${toy(HEART, '#ec7f86')}${shine(12, 14.5, 3.8, 2.1, -45)}</g>`) + put(37.5, 36, 12, 0.42, () => `<g transform="translate(-24 -24)">${toy(HEART, '#dc4c3a')}</g>`),
  talk: () => toy('M22 4H40a5 5 0 0 1 5 5V20a5 5 0 0 1-5 5H39L40 32 32 25H22a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5Z', TEAL) + toy('M8 15H31a5 5 0 0 1 5 5V32.5a5 5 0 0 1-5 5H18L9 45 10 37.5H8a5 5 0 0 1-5-5V20a5 5 0 0 1 5-5Z', PAPER) + dot(12, 26.5, 2.5) + dot(19.5, 26.5, 2.5) + dot(27, 26.5, 2.5),

  // ---- navigation ----
  build: () => put(21.5, 27, 42, 1, () => `<g transform="translate(-24 -24)">${toy(box(20, 14, 8, 33, 3.5), AMBER, fill('M18 36H30V48H18Z', RED)) + toy('M10 4.5H31C36 4.5 40 7 42.5 13.5 38 12 35 13.5 33 17H10A2 2 0 0 1 8 15V6.5A2 2 0 0 1 10 4.5Z', STEEL, fill('M14 2H16V20H14Z', INK, 0.45), { lit: 0.7 })}</g>`),
  levels: () => toy(box(4, 3.5, 40, 41, 5), '#6b4a3c') + [[8, '#f7c04a'], [19.7, '#58b3a6'], [31.4, '#4a3340']].map(([y, c], i) => toy(box(8, y, 32, 9, 1.8), c, i < 2 ? '' : '', { w: 1.9 })).join('') + [[14, 10.5], [27, 10.5], [18, 22.2], [31, 22.2]].map(([x, y]) => dot(x, y + 1.4, 1.7) + fill(`M${x - 2.2} ${y + 6.5}V${y + 5.5}a2.2 2.2 0 0 1 4.4 0v1Z`, INK)).join('') + line('M18 34 30 38M30 34 18 38', '#8d6a78', 1.8),
  research: () => toy('M18.5 7H29.5V17L41 36.5C43.5 41 41 45 36.5 45H11.5C7 45 4.5 41 7 36.5L18.5 17Z', '#dcefe8', fill('M0 30Q12 26 24 30T48 29V48H0Z', TEAL) + fill('M0 30Q12 26 24 30T48 29V32Q36 35 24 32.5T0 33Z', '#7fe0cd', 0.9)) + dot(18, 38, 2.6, '#bff4e6') + dot(29, 36, 3.4, '#bff4e6') + dot(25, 24, 2, TEAL) + toy(box(15.5, 3.5, 17, 6, 2.8), AMBER) + line('M21.5 13V18L17 25.5', '#fff', 2, 0.85),
  military: () => rod('M8 31 9.5 40M40 31 38.5 40', '#7a5a36', 5) + toy('M4 32C3 14 11.5 4.5 24 4.5S45 14 44 32Z', OLIVE, line('M9 26C9 16 14 10 21 8.5', '#c5c98a', 2.4, 0.7)) + toy('M3 30Q24 23.5 45 30 47.5 32.5 46 36.5 24 30.5 2 36.5 .5 32.5 3 30Z', '#5f6536') + toy(burst(1.4, 24, 17.5, 8, 3.7, 5), GOLD, '', { w: 2 }),
  airlock: () => toy(box(3, 6, 42, 39, 6), '#6f7a83') + toy(box(8.5, 11.5, 31, 33.5, 2.5), '#ffd987', fill('M8 36H40V46H8Z', '#d98a3f') + dot(24, 25, 6, '#fff6d0'), { shade: 0 }) + [false, true].map((f) => put(f ? 48 : 0, 0, 0, 1, () => toy(box(8.5, 11.5, 9.5, 33.5, 1.6), '#c0c9cc', fill('M8 28 19 21V27L8 34ZM8 40 19 33V39L8 46Z', INK, 0.85) + fill('M8 34 19 27V33L8 40Z', AMBER)), f)).join('') + toy(box(18, 2.5, 12, 7, 3), RED),
  radio: () => rod('M33 17 41 5', STEEL, 4) + toy(oval(41, 5, 3), RED, '', { w: 2 }) + toy(box(3, 15.5, 42, 28, 6), '#d9632f') + toy(oval(15.5, 29.5, 8.7), '#4a3038', [10.5, 14, 17.5, 21].map((x) => [24.5, 28, 31.5, 35].map((y) => dot(x, y, 0.9, '#f3c98a')).join('')).join(''), { lit: 0 }) + toy(box(27, 21, 14, 8, 2), '#ffe7a6', line('M31 22V25M34 22V25M37 22V25', INK, 1.2) + line('M35.5 21V29', RED, 1.6), { w: 2 }) + toy(oval(30.5, 36, 3.2), CREAM, '', { w: 2 }) + toy(oval(38.5, 36, 3.2), CREAM, '', { w: 2 }),
  world: () => toy(oval(24, 24, 20.5), '#3f8fae', fill('M8 12C14 6 22 6 25 10S20 16 21 20 12 25 9 22 5 16 8 12ZM28 22C34 18 44 20 44 28S36 42 32 42 31 34 28 32 24 25 28 22ZM12 32C16 30 20 34 19 39S12 38 11 36Z', '#e0a552')) + line('M4.5 24Q24 31 43.5 24M24 4Q33 24 24 44', INK, 1.5, 0.35) + shine(13, 12, 4, 2.2, -40, 0.7),
  policy: () => toy(box(10, 7, 28, 33, 1), PAPER, line('M16 16.5H32M16 22.5H32M16 28.5H25', '#a08a68', 2.4)) + toy(box(5, 3.5, 38, 8, 4), '#ead3a0') + toy(box(5, 36.5, 32, 8, 4), '#ead3a0') + toy(poly(1, 29, 33, 34, 31, 33.5, 46, 30, 43.5, 26.5, 45), RED, '', { w: 2 }) + toy(poly(1, 40, 33, 35, 31, 35.5, 46, 39, 43.5, 42.5, 45), RED, '', { w: 2 }) + toy(cog(34.5, 31, 8, 6.6, 9), '#dc4c3a', '', { w: 2 }) + dot(34.5, 31, 2.6, '#8f2a22', 0.7),
  resources: () => toy('M26 8C26 4.5 45.5 4.5 45.5 8V39C45.5 43 26 43 26 39Z', '#3f9b8f', fill('M24 14H47V16.5H24ZM24 28H47V30.5H24Z', INK, 0.5)) + toy(oval(35.7, 8, 9.7, 3.6), '#7fcabb') + toy(box(2.5, 17.5, 29, 28, 2.6), '#d49a55') + toy(box(7, 22, 20, 19, 1.2), '#9a6236', fill('M13 20H14.5V44H13ZM20 20H21.5V44H20Z', INK, 0.45), { w: 2, lit: 0 }) + toy(poly(0.4, 7, 41, 7, 35.5, 21.5, 22, 27, 22, 27, 27.5, 12.5, 41), '#d49a55', '', { w: 2 }),
  log: () => toy(box(8, 6, 34, 39, 4), PAPER, fill('M34 5H37V46H34ZM39 5H40V46H39Z', '#c3aa80')) + toy(box(6, 3.5, 31, 38.5, 4), '#a8443a', fill('M4 2H12V44H4Z', '#7c2c30')) + toy(box(16, 10, 16, 11, 2), PAPER, '', { w: 2 }) + line('M19.5 14H28.5M19.5 17.5H25', INK, 1.7) + toy(poly(0.8, 23, 38, 30, 38, 30, 47, 26.5, 44, 23, 47), GOLD, '', { w: 2 }),
  settings: () => toy(box(3.5, 4.5, 41, 39, 8), '#7f97a3') + [[13.5, 31, AMBER], [24, 16, TEAL], [34.5, 27, RED]].map(([y, x, c]) => line(`M11 ${y}H37`, INK, 5) + line(`M11 ${y}H37`, CREAM, 2) + toy(oval(x, y, 5.3), c)).join(''),
  goals: () => rod('M13 9H6.5C6 18 10 23 15.5 23.5M35 9H41.5C42 18 38 23 32.5 23.5', '#e0a33a', 5) + rod('M24 28V37', '#e0a33a', 7) + toy(box(12.5, 37, 23, 8, 2.6), '#7a4a34') + toy('M11.5 4H36.5V17C36.5 26 31.5 31 24 31S11.5 26 11.5 17Z', GOLD, '', { lit: 0.7 }) + toy(burst(1, 24, 16, 6.5, 3, 5), PAPER, '', { w: 1.9 }),
  rivals: () => { const silo = (c, flag) => rod('M10 8V1.5', STEEL, 3.4) + toy(poly(0.8, 10.5, 0, 19, 3, 10.5, 6), flag, '', { w: 2 }) + toy('M1 43V16.5a9.5 9.5 0 0 1 19 0V43Q20 45 18 45H3Q1 45 1 43Z', c, fill('M0 19H21V21H0Z', INK, 0.4)) + [[24.5, 1], [33.5, 0]].map(([y, on]) => toy(box(5, y, 11, 5.6, 1.6), on ? '#ffd873' : '#4a3340', '', { w: 1.9 })).join(''); return put(1.5, 6, 0, 0.88, () => silo(BLUE, SKY)) + put(24.5, 1, 0, 1, () => silo(RED, GOLD)); },
  map: () => toy(poly(1.8, 3, 12, 17, 6, 31, 12, 45, 6, 45, 37, 31, 43, 17, 37, 3, 43), '#ecd9a6', fill('M17 0H31V48H17Z', '#c9ad74') + fill('M3 34C10 28 14 36 20 32S30 24 34 28 42 30 46 26V48H3Z', '#8fb56a', 0.8) + line('M17 0V48M31 0V48', INK, 1.4, 0.55)) + line('M9 24C14 20 20 27 26 23', RED, 2.6).replace('stroke-linecap', 'stroke-dasharray="3.5 4.5" stroke-linecap') + toy('M35 30C30 24 27.5 20.5 27.5 16.5a7.5 7.5 0 0 1 15 0C42.5 20.5 40 24 35 30Z', RED) + dot(35, 16.5, 2.9, PAPER),

  // ---- controls ----
  play: () => toy(poly(5, 10, 3.5, 43, 24, 10, 44.5), '#74b94f'),
  pause: () => toy(box(7, 5, 13, 38, 4), AMBER) + toy(box(28, 5, 13, 38, 4), AMBER),
  fast: () => toy(poly(3.5, 3, 7, 25, 24, 3, 41), ORANGE) + toy(poly(3.5, 22, 7, 45, 24, 22, 41), ORANGE),
  faster: () => [2, 16, 30].map((x) => toy(poly(3, x, 8, x + 16, 24, x, 40), RED)).join(''),
  zoom_in: () => lens(TEAL, line('M20 15V25M15 20H25', INK, 3.4)),
  zoom_out: () => lens(ORANGE, line('M15 20H25', INK, 3.4)),
  search: () => put(48, 0, 0, 1, () => lens(GOLD), true),
  close: () => spin(45, () => toy(cross(24, 24, 21.5, 6), '#dc4c3a')),
  back: () => toy(poly(3, 3, 24, 22, 5, 22, 16, 45, 16, 45, 32, 22, 32, 22, 43), TEAL),
  chevron: () => toy(poly(3, 12, 10.5, 19, 3.5, 39, 24, 19, 44.5, 12, 37.5, 25, 24), CREAM),
  plus: () => toy(cross(24, 24, 20, 6.5), '#6db04a'),
  minus: () => toy(box(4, 17, 40, 14, 4), ORANGE),
  check: () => toy(poly(2.6, 3, 25, 11, 17, 19, 25, 37, 6, 45, 14, 19, 41.5), '#6db04a'),
  up: () => mitre(1, AMBER),
  down: () => mitre(-1, SKY),
  lock: () => rod('M14.5 24V15a9.5 9.5 0 0 1 19 0V24', STEEL, 7.4) + toy(box(6.5, 20, 35, 25, 5), '#eaa93a') + dot(24, 30, 3.6) + line('M24 30V37', INK, 3.6),
  unlock: () => rod('M14.5 24V14a9.5 9.5 0 0 1 18.5-3', STEEL, 7.4) + toy(box(6.5, 20, 35, 25, 5), '#69b98f') + dot(24, 30, 3.6) + line('M24 30V37', INK, 3.6),
  info: () => toy(oval(24, 24, 20.5), BLUE) + dot(24, 14, 3.3, PAPER) + line('M24 22.5V35', PAPER, 6),
  warning: () => toy(poly(6.5, 24, 1.5, 48, 44, 0, 44), '#f9b934') + line('M24 17V28', INK, 5.4) + dot(24, 36.5, 3.1),
  help: () => toy(box(4, 4, 40, 40, 12), PLUM) + line('M17 18.5C17 9.5 31.5 9.5 31.5 18.5 31.5 24 24 23.5 24 29', PAPER, 5.2) + dot(24, 36.5, 3.1, PAPER),
  sound: () => rod('M32 17.5a9.5 9.5 0 0 1 0 13M38 11a18 18 0 0 1 0 26', AMBER, 5) + toy(poly(2.6, 3, 16.5, 11, 16.5, 25, 5, 25, 43, 11, 31.5, 3, 31.5), '#e9dcc0', fill('M0 10H11.5V40H0Z', TEAL)),
  mute: () => toy(poly(2.6, 3, 16.5, 11, 16.5, 25, 5, 25, 43, 11, 31.5, 3, 31.5), '#a9a0a0', fill('M0 10H11.5V40H0Z', '#7b7076')) + put(37, 24, 45, 0.44, () => toy(cross(0, 0, 21, 6), '#dc4c3a')),
  trash: () => rod('M18 9V4.5H30V9', IRON, 4.6) + toy(poly(3, 8, 14, 40, 14, 36.5, 45, 11.5, 45), '#93a2ab', fill('M16.5 20H19L20 39H17.5ZM29 20H31.5L30.5 39H28ZM22.8 20H25.2V39H22.8Z', INK, 0.55)) + toy(box(4, 8, 40, 7.5, 3), '#b4c0c6'),
  save: () => toy('M8.5 4H34.5L44 13.5V39.5A4.5 4.5 0 0 1 39.5 44H8.5A4.5 4.5 0 0 1 4 39.5V8.5A4.5 4.5 0 0 1 8.5 4Z', BLUE) + toy(poly(1.5, 14, 4, 32, 4, 32, 16, 14, 16), '#cfd6d8', fill('M25 6H29V14H25Z', INK, 0.75), { w: 2 }) + toy(poly(2, 11, 24, 37, 24, 37, 44, 11, 44), PAPER, line('M16 30.5H32M16 36.5H27', '#a08a68', 2.2), { w: 2 }),

  // ---- marks over rooms ----
  no_power: () => put(-3, -1, 0, 1, () => toy(BOLT, '#9d98a8', '', { lit: 0.4 })) + gone(),
  no_crew: () => put(20.5, 18.5, 0, 1.2, () => who('#c9bfc2', '#8a8494', '#8f8796', 'crop', false)) + gone(),
  worn: () => put(-1.5, 2.5, -5, 1, () => toy(poly(2, 4, 7, 24, 7, 19, 17, 26, 24, 18, 32, 22, 42, 4, 42), '#9aa6ae', fill('M0 0H48V13H0Z', '#c98a52')) + rivets(8.5, 37)) + put(3, -1, 6, 1, () => toy(poly(2, 28, 6, 44, 6, 44, 41, 26, 41, 22, 31, 30, 23, 23, 16), '#7f8b94', fill('M0 0H48V12H0Z', '#b5703c')) + rivets(39.5, 36)) + line('M24 5 20.5 16 28 23.5 20.5 32 24 43', '#ff9d4a', 2),
  contaminated: () => toy('M24 2.5 45.5 24C46 25 45.5 26 45 26.5L41 30V37a3 3 0 0 1-6 0V36L31 40V43a3 3 0 0 1-6 0V44.5H23L15 38V41a3 3 0 0 1-6 0V32L2.5 25.5C2 24.5 2 24 2.5 23.5Z', SICK, '', { lit: 0.6 }) + trefoil(24, 23.5, 12.5),
  upgrade: () => toy(poly(2.8, 24, 21, 44, 38, 36, 45.5, 24, 35.5, 12, 45.5, 4, 38), '#4f9a43') + toy(poly(2.8, 24, 2.5, 44, 20, 36, 28, 24, 18, 12, 28, 4, 20), '#8fd05a'),
  refit: () => rod('M35 11.5H42.5V22.5H24V31', STEEL, 4.6) + toy(box(19, 29, 10, 17, 4), ORANGE) + toy(box(4, 4, 32, 15, 5), TEAL, fill('M4 4H12V20H4Z', '#7fd3c2', 0.5)) + toy('M7 17H15V24a3 3 0 0 1-8 0Z', TEAL, '', { w: 2 }),
  link_good: () => spin(-38, () => rod(box(-1, 16.5, 27, 15, 7.5), '#74b94f', 7.6) + rod(box(22, 16.5, 27, 15, 7.5), GOLD, 7.6) + rod('M14 31.5H18.5A7.5 7.5 0 0 0 26 24V22.5', '#74b94f', 7.6), 0.91),
  link_bad: () => spin(-38, () => rod('M15 16.5H8A7.5 7.5 0 0 0 8 31.5H12', '#e4553f', 7.6) + rod('M36 16.5H40A7.5 7.5 0 0 1 40 31.5H33', '#a9a0a0', 7.6), 0.97) + line('M17.5 10.5 19.5 16M26.5 9 25 14.5M30.5 37.5 28.5 32M21.5 39 23 33.5', INK, 5) + line('M17.5 10.5 19.5 16M26.5 9 25 14.5M30.5 37.5 28.5 32M21.5 39 23 33.5', GOLD, 2.2),
  crate: () => crate(false, '#c48a4a', '#8a5a34', plate),
  crate_open: () => crate(true, '#c48a4a', '#8a5a34', plate),
  idea: () => toy('M24 3C14.5 3 8 9.5 8 18 8 23.5 10.5 27 13.5 30 16 32.5 17 34 17 37H31C31 34 32 32.5 34.5 30 37.5 27 40 23.5 40 18 40 9.5 33.5 3 24 3Z', '#ffd24f', '', { lit: 0.7 }) + line('M19 22 21.5 26V35M29 22 26.5 26V35M19 22Q24 26 29 22', '#c4661f', 2) + toy(box(16.5, 34.5, 15, 10.5, 4), STEEL, fill('M14 38H34V39.7H14ZM14 41.5H34V43H14Z', INK, 0.5)) + shine(15, 13, 4, 2.2, -50),
  handshake: () => put(1.9, 1.5, 0, 0.92, () => toy(poly(3, 38, 9, 48, 13, 48, 36, 37, 36), ORANGE) + toy(poly(3, 10, 9, 0, 13, 0, 36, 11, 36), TEAL) + toy(poly(5, 20, 13, 40, 11, 41, 32, 30, 36, 20, 34, 13, 25), SKIN[2]) + [[13.5, 30.5, 18, 35.5], [19, 33, 23.5, 38.5], [24.5, 34.5, 29, 38.5]].map(([a, b, c, d]) => rod(`M${a} ${b} ${c} ${d}`, SKIN[0], 7)).join('') + toy(poly(4.5, 8, 12, 20, 11, 30, 14, 39, 26, 36, 33, 30.5, 32, 23, 23, 18, 26, 14, 24, 17, 33, 8, 32), SKIN[0])),
  sword: () => spin(45, () => toy(poly(2, 24, -5, 30, 2.5, 30, 31, 18, 31, 18, 2.5), '#c9d3d8', fill('M24-6H32V34H24Z', '#7f8d97', 0.75)) + toy(box(20.3, 32, 7.4, 13, 2.4), '#7a4a34', fill('M18 36H30V37.5H18ZM18 40H30V41.5H18Z', INK, 0.5)) + toy(box(10.5, 28, 27, 7, 3.2), GOLD) + toy(oval(24, 46.5, 4.6), GOLD)),
  shield: () => toy('M24 3C30 7 36.5 8.5 43 8.5 44 25 38.5 38 24 45.5 9.5 38 4 25 5 8.5 11.5 8.5 18 7 24 3Z', CREAM) + toy('M24 9C28.5 11.5 33 13 37.5 13.3 37.5 24.5 33.5 33.5 24 39 14.5 33.5 10.5 24.5 10.5 13.3 15 13 19.5 11.5 24 9Z', TEAL, fill('M24 0H48V48H24Z', '#1f6d68', 0.6), { w: 2, lit: 0.3 }) + toy(oval(24, 23, 5.5), GOLD, '', { w: 2 }),
  target: () => toy(oval(22, 26, 19), RED) + toy(oval(22, 26, 12.6), PAPER, '', { w: 1.9 }) + toy(oval(22, 26, 6.4), RED, '', { w: 1.9 }) + rod('M22 26 37 11', WOOD, 4.4) + toy(poly(1.2, 35, 13, 35.5, 6.5, 41.5, 1.5, 42, 6, 46.5, 6.5, 41.5, 12.5), GOLD, '', { w: 2 }),
  clock: () => rod('M12 40 8.5 44.5M36 40 39.5 44.5', IRON, 5) + toy('M4 14.5C3 8 8.5 3.5 14.5 4.5 17 5 18.5 7 19 8.5L6.5 18C5 17 4.3 16 4 14.5Z', GOLD) + toy('M44 14.5C45 8 39.5 3.5 33.5 4.5 31 5 29.5 7 29 8.5L41.5 18C43 17 43.7 16 44 14.5Z', GOLD) + toy(oval(24, 26, 18), RED) + toy(oval(24, 26, 12.7), PAPER, '', { w: 2, lit: 0 }) + line('M24 18.5V26L29.5 29.5', INK, 3.2) + dot(24, 26, 2.3),
  moon: () => toy('M28 4A20.5 20.5 0 1 0 44 32 17 17 0 0 1 28 4Z', '#f3dc92') + toy(burst(1, 37, 14, 6.5, 2.9, 5), '#fff1c0', '', { w: 2 }) + dot(14, 27, 2.6, '#c9a95e', 0.6) + dot(21, 36, 1.9, '#c9a95e', 0.6),
  sun: () => toy(burst(2, 24, 24, 23, 14.5, 10), ORANGE) + toy(oval(24, 24, 12), '#ffd24f') + shine(19.5, 18.5, 3.3, 1.9),
  star: () => toy(burst(3, 24, 26, 23.5, 11, 5), GOLD, '', { lit: 0.7 }),
  crown: () => toy('M7 38L4 15.5Q3.8 13 6 14.2L15.5 21 22.3 8.6Q24 6 25.7 8.6L32.5 21 42 14.2Q44.2 13 44 15.5L41 38Q41 40.5 38.5 40.5H9.5Q7 40.5 7 38Z', GOLD, fill('M7 32H41V35H7Z', INK, 0.3)) + toy(oval(24, 27, 3.6), RED, '', { w: 1.9 }),
  flag: () => rod('M10 7V44', '#cdb890', 5.2) + toy('M12 8C20 3 27 14 43 7.5Q44 7.2 43.5 8.5L39 17.5 43.5 27Q44 28.3 42.5 28.5C28 33 21 23.5 12 28.5Z', RED) + toy(oval(10, 5.5, 4), GOLD),

  // ---- a few more the menus have room for ----
  dig: () => spin(45, () => toy(box(20.3, 8, 7.4, 39, 3), WOOD) + toy('M24 2.5C35 2.5 43 8 47 17.5 41 15 35 14.5 28.5 14.5H19.5C13 14.5 7 15 1 17.5 5 8 13 2.5 24 2.5Z', STEEL, '', { lit: 0.7 }) + toy(box(18, 2, 12, 14, 2.4), IRON)),
  wait: () => toy('M12 6H36C36 16 28 20 27 24 28 28 36 32 36 42H12C12 32 20 28 21 24 20 20 12 16 12 6Z', '#dcefe8', fill('M14 14H34C32 19 27 21 26 24V34C30 35 33 38 34 43H14C15 38 18 35 23 34V24C21 21 16 19 14 14Z', '#eeb04c')) + toy(box(7, 2.5, 34, 7.5, 3), '#8a5a34') + toy(box(7, 38.5, 34, 7.5, 3), '#8a5a34'),
  wound: () => spin(-40, () => toy(box(1, 14, 46, 20, 9), '#e8b98a') + toy(box(15.5, 14, 17, 20, 2), '#f6dcb6', '', { w: 1.9 }) + [[20.5, 20], [27.5, 20], [20.5, 28], [27.5, 28], [24, 24], [7, 24], [41, 24]].map(([x, y]) => dot(x, y, 1.5, '#a86a48')).join('')),
  siren: () => rod('M5 20 9.5 22M43 20 38.5 22M10 8 13 12M38 8 35 12M24 3V7.5', GOLD, 4.2) + toy('M11 35V25a13 13 0 0 1 26 0V35Z', '#e4553f', '', { lit: 0.7 }) + toy(oval(24, 28, 4.5, 6), '#ffd873', '', { w: 1.9 }) + toy(box(6, 33.5, 36, 10.5, 3.5), IRON),
  door: () => toy(box(3, 3.5, 42, 41.5, 4), '#5f6b75') + toy(box(8, 8.5, 32, 36.5, 1.6), '#a9b4ba', [15.5, 22, 28.5].map((y) => fill(`M7 ${y}H41v1.9H7Z`, INK, 0.45)).join('') + fill('M7 35.5H41V46H7Z', GOLD) + [6, 16, 26, 36].map((x) => fill(`M${x} 46 ${x + 6} 35.5h5l-6 10.5Z`, INK)).join('')) + toy(oval(24, 22, 7), RED) + rod('M20.5 22H27.5', PAPER, 4.4),
  wrench: () => spin(45, () => toy('M20 20.5C15.5 18 13.5 14 13.5 10 13.5 6 16 3 19 1.5V11L24 13.5 29 11V1.5C32 3 34.5 6 34.5 10 34.5 14 32.5 18 28 20.5V42.5a4 4 0 0 1-8 0Z', STEEL, '', { lit: 0.7 }) + dot(24, 42, 1.8)),
  gift: () => toy(box(6, 19, 36, 26, 3), TEAL) + toy(box(3.5, 13, 41, 10, 3), '#45b3a5') + toy(box(20, 13, 8, 32, 1), GOLD) + toy('M23.5 13C15 14 9 11.5 10 6.5S21 4 23.5 13Z', GOLD) + toy('M24.5 13C33 14 39 11.5 38 6.5S27 4 24.5 13Z', GOLD),
  squad: () => [[11.5, 19, 0.71], [36.5, 19, 0.71], [24, 23, 0.98]].map(([x, y, k], i) => put(x, y, 0, k, () => who(SKIN[(i * 2 + 1) % 4], OLIVE, i < 2 ? '#5f6536' : OLIVE, 'hat'))).join(''),
  grenade: () => rod('M29 9C38 7 41 14 38 22', STEEL, 5) + toy(box(17, 4.5, 12, 11, 2.6), IRON) + toy(oval(32.5, 8, 4.5), GOLD, dot(32.5, 8, 1.9), { w: 2 }) + toy('M22 13C32 13 38.5 20 38.5 29S32 45.5 22.5 45.5 6.5 38 6.5 29 12 13 22 13Z', '#6f8a4a', line('M7 24H40M6 34H40M16 12V47M28.5 12V47', INK, 2, 0.45)),

  // ---- room categories: the frame's shape says as much as the picture ----
  cat_life: () => toy(FLAME, GREEN) + toy('M24 38C15 36 14 27 16 22 23 23 26 28 24 38ZM24 38C24 31 27 26.5 33.5 26 34 32 31 37 24 38Z', '#cdeea0', '', { w: 1.9 }),
  cat_civic: () => toy(poly(3, 24, 2, 46, 21, 41, 26, 41, 45, 7, 45, 7, 26, 2, 21), AMBER) + toy('M24 39.5C17 34.5 13.5 31 13.5 26.5 13.5 23 16 21 18.5 21 21 21 23 22.5 24 24.5 25 22.5 27 21 29.5 21 32 21 34.5 23 34.5 26.5 34.5 31 31 34.5 24 39.5Z', PAPER, '', { w: 2 }),
  cat_production: () => toy(poly(4, 13, 3.5, 35, 3.5, 46, 24, 35, 44.5, 13, 44.5, 2, 24), '#c9622e') + spin(42, () => toy(box(21.5, 18, 5, 21, 2), CREAM, '', { w: 2 }) + toy(box(12.5, 10, 23, 10.5, 2.6), CREAM, '', { w: 2 })),
  cat_security: () => toy('M24 3C30 7 36.5 8.5 43 8.5 44 25 38.5 38 24 45.5 9.5 38 4 25 5 8.5 11.5 8.5 18 7 24 3Z', '#3f6fa6') + toy(burst(1.8, 24, 24, 12.5, 5.8, 5), GOLD, '', { w: 2 }),
  cat_science: () => toy(oval(24, 24, 20.5), TEAL) + [0, 60, 120].map((t) => `<g transform="rotate(${t} 24 24)">${line(oval(24, 24, 15.5, 6), INK, 4.4)}</g>`).join('') + [0, 60, 120].map((t) => `<g transform="rotate(${t} 24 24)">${line(oval(24, 24, 15.5, 6), PAPER, 2)}</g>`).join('') + toy(oval(24, 24, 4.3), GOLD, '', { w: 2 }),
  cat_surface: () => toy('M3 40C3 20 11 7 24 7S45 20 45 40Q45 43.5 41.5 43.5H6.5Q3 43.5 3 40Z', '#e88a3a', dot(24, 24, 8.5, '#ffe08a') + fill('M0 34 8 34 8 28H13V32H19V24H24V34H30V29H36V33H48V48H0Z', '#7a3f34')),
  cat_storage: () => toy(box(3.5, 3.5, 41, 41, 6), '#8f5f78') + toy(poly(1.5, 24, 9, 39, 16.5, 39, 32, 24, 40, 9, 32, 9, 16.5), '#d9994e', fill('M24 24 40 16V33L24 41Z', '#9a5f34') + fill('M24 8 41 16.5 24 25 7 16.5Z', '#f3c27a')) + line('M10 17 24 24 38 17M24 24V39', INK, 1.9) + fill('M15.5 13.3 30.5 20.8V26L34 24.2V19L19 11.5Z', PAPER, 0.9),

  // ---- one for every room, for lists ----
  room_generator_hall: () => toy(box(7, 36, 34, 8.5, 2), IRON) + rod('M31 14V5H41', RUST, 6) + toy(box(3, 12, 36, 27, 9), ORANGE, fill('M11 10H14V42H11ZM29 10H32V42H29Z', INK, 0.55)) + toy(box(36, 17, 9, 17, 2.6), GOLD, fill('M36 21.5H46V23H36ZM36 27H46V28.5H36Z', INK, 0.6)) + put(21.5, 25.5, 0, 0.42, () => `<g transform="translate(-24 -24)">${toy(BOLT, '#ffe08a')}</g>`),
  room_reactor: () => [17, 24, 31].map((x, i) => rod(`M${x} 13V${i === 1 ? 3.5 : 6}`, [RED, GOLD, RED][i], 5)).join('') + toy('M7 38V24C7 15 13 10 24 10S41 15 41 24V38Z', '#d8dcd6') + toy(oval(24, 25.5, 10.5), '#54e0cf', dot(24, 25.5, 7.5, '#a6f5e6') + dot(24, 25.5, 4, '#f4fffb'), { lit: 0, shade: 0.15 }) + toy(box(3.5, 35.5, 41, 9.5, 3), IRON) + [11, 19.7, 28.4, 37].map((x) => dot(x, 40.3, 1.8, GOLD)).join(''),
  room_water_reclaimer: () => rod('M7.5 19H22', '#7f9aa6', 11) + toy('M16 12H30C38 12 42 17 42 25V29H30V26C30 24.5 29 24 28 24H16Z', '#7f9aa6') + toy(box(28, 27, 16, 5, 2.2), '#93adb8') + rod('M23 12V6M15 5.5H31', RED, 5.4) + toy('M36 34.5C38 38 40.5 39.8 40.5 42.5a4.5 4 0 0 1-9 0C31.5 39.8 34 38 36 34.5Z', '#4a9bd6', '', { w: 2 }),
  room_hydroponics: () => rod('M24 30V15', GREEN, 4.8) + toy('M23 20C12 21 6 16 5 6 16 5 23 10 23 20Z', LEAF, line('M8 8.5 21 18', '#4f8a3c', 1.7)) + toy('M25 16C25 8 31 3 42 4 42 13 36 18.5 25 16Z', '#93cf5c', line('M39 6 27 14.5', '#4f8a3c', 1.7)) + toy(poly(3, 10, 32, 38, 32, 35, 45, 13, 45), '#c9683a') + toy(box(7, 27, 34, 8, 3), '#dd8048'),
  room_protein_vats: () => toy(box(8, 9, 32, 34, 9), '#dcefe8', fill('M0 21Q12 17 24 21T48 20V48H0Z', '#ee8f86') + fill('M0 21Q12 17 24 21T48 20V23Q36 26 24 23.5T0 24Z', '#ffc4b4')) + dot(17, 31, 3.2, '#ffc9bb') + dot(29, 35, 2.4, '#ffc9bb') + dot(30, 27, 2, '#ffc9bb') + toy(box(5.5, 39, 37, 6.5, 2.6), IRON) + toy(box(7, 5, 34, 7.5, 3), IRON) + toy(box(19, 1.5, 10, 5.5, 2), GOLD) + line('M13 17V34', '#fff', 2.6, 0.75),
  room_air_filtration: () => toy(box(3.5, 3.5, 41, 41, 7), '#8fa3a6') + toy(oval(24, 24, 16.5), '#3a2c33', '', { lit: 0 }) + [0, 90, 180, 270].map((t) => put(24, 24, t, 1, () => toy('M0 0C-1-8 2-14 8-14.5 13-11 11-4 0 0Z', '#bfe6ec', '', { w: 2 }))).join('') + toy(oval(24, 24, 4.2), AMBER, '', { w: 2 }) + rivets(8, 8, 40, 8, 8, 40, 40, 40),
  room_residences: () => rod('M6 5V44M42 5V44', IRON, 5) + toy(box(5, 15.5, 38, 6.5, 1.8), '#8a5a34') + toy(box(17, 9, 24.5, 9, 3.5), BLUE) + toy(box(7.5, 9.5, 10, 7.5, 3), PAPER, '', { w: 2 }) + toy(box(5, 34.5, 38, 6.5, 1.8), '#8a5a34') + toy(box(17, 28, 24.5, 9, 3.5), ORANGE) + toy(box(7.5, 28.5, 10, 7.5, 3), PAPER, '', { w: 2 }),
  room_cafeteria: () => rod('M17 15C13 11 21 9 17 4M27 15C23 11 31 9 27 4', '#e8dcc8', 4) + rod('M32 20 43 8', STEEL, 4.6) + toy(oval(23, 23, 19.5, 6), '#d9702f', dot(16, 22.5, 2.4, '#ffd873') + dot(24, 24.5, 2.4, LEAF) + dot(30, 22, 2, '#ffd873')) + toy('M3.5 23C3.5 35 11 42 18 42H28C35 42 42.5 35 42.5 23 40 29 6 29 3.5 23Z', CREAM, fill('M0 32H48V35H0Z', TEAL)) + toy(box(14.5, 40, 17, 5, 2), CREAM),
  room_clinic: () => rod('M16 14V7H32V14', '#2c6b4c', 5.6) + toy(box(3.5, 12, 41, 32, 6), '#46a674', fill('M3 12H10V46H3ZM38 12H46V46H38Z', '#2f8258', 0.8)) + toy(cross(24, 28, 10.5, 4), PAPER, '', { w: 2 }),
  room_chem_lab: () => [[8, '#8f6bc0', 15], [20.5, '#e2742f', 11], [33, '#5fb865', 18]].map(([x, c, y]) => toy(`M${x - 1.5} 6H${x + 8}V38a4.75 4.75 0 0 1-9.5 0Z`, '#dcefe8', fill(`M${x - 4} ${y}H${x + 11}V48H${x - 4}Z`, c) + fill(`M${x - 4} ${y}H${x + 11}V${y + 2}H${x - 4}Z`, '#fff', 0.45)) + toy(box(x - 3.3, 3, 13, 5, 2), CREAM, '', { w: 2 })).join('') + toy(box(2.5, 26.5, 43, 7, 2.2), WOOD) + toy(box(2.5, 39.5, 43, 6, 2.2), WOOD),
  room_workshop: () => spin(-45, () => toy(poly(1.2, 21.5, -4, 26.5, -4, 26.5, 24, 21.5, 24), STEEL) + toy(box(18.5, 22, 11, 26, 4.5), RED, fill('M22 20H23.7V50H22ZM25.7 20H27.4V50H25.7Z', INK, 0.35))) + spin(45, () => toy('M20 17.5C15 15 13 11 13 7 13 2.5 16 -0.5 19 -2V7.5L24 10 29 7.5V-2C32-0.5 35 2.5 35 7 35 11 33 15 28 17.5V45a4 4 0 0 1-8 0Z', '#b9c4ca', '', { lit: 0.7 }) + dot(24, 44, 1.8)),
  room_recycling: () => [0, 120, 240].map((t) => put(24, 26, t, 1, () => toy(poly(1.6, -13, -11.5, -7, -21.5, 4.5, -21.5, 9, -14, 13, -16, 9.5, -3.5, -2.5, -7.5, 2, -10, -0.5, -14.5, -3.5, -14.5, -7.5, -8), t === 120 ? '#4f9a43' : t ? '#6db04a' : '#93cf5c', '', { w: 2.2 }))).join(''),
  room_foundry: () => rod('M4 10H11M37 10H44', IRON, 6) + toy(poly(4, 8, 6, 40, 6, 35, 30, 13, 30), '#6a5560', fill('M6 14H42V17H6Z', INK, 0.4)) + toy(oval(24, 7.5, 16, 4.6), '#ffb23c', fill(oval(24, 8, 10, 2.2), '#fff0a8')) + toy('M20 27C20 24 28 24 28 27V38H33.5C36 38 36 41 33.5 41H14.5C12 41 12 38 14.5 38H20Z', '#ff8a2c', fill('M23 25H25.5V40H23Z', '#ffe08a')) + toy(box(5, 39.5, 38, 6, 2), IRON),
  room_munitions: () => [11, 20, 29].map((x) => toy(`M${x} 18V12C${x} 7 ${x + 2.5} 4 ${x + 4} 2.5 ${x + 5.5} 4 ${x + 8} 7 ${x + 8} 12V18Z`, '#eab04a', fill(`M${x - 2} 0H${x + 10}V10.5H${x - 2}Z`, '#c8703c'))).join('') + toy(box(4, 17, 40, 27.5, 3), '#6f7a45', fill('M3 24H45V26H3Z', INK, 0.5)) + toy(box(14, 28.5, 20, 10, 2), '#e8d9a8', '', { w: 2 }) + line('M18 33.5H30', INK, 2.2) + toy(box(20, 15, 8, 10, 2), STEEL, '', { w: 2 }),
  room_armory: () => toy(box(3, 9, 42, 6, 2.4), WOOD) + [[10, STEEL], [24, '#e0a04e'], [38, BLUE]].map(([x, c], i) => { const y = i === 1 ? 0 : 3; return toy(box(x - 2.2, 1.5 + y, 4.4, 16, 1.4), IRON, '', { w: 2 }) + toy(poly(1.2, x + 1, 23 + y, x + 6.5, 24 + y, x + 6.5, 30 + y, x + 1, 29 + y), '#4b555e', '', { w: 2 }) + toy(poly(2, x - 3.8, 13 + y, x + 3.8, 13 + y, x + 3.8, 29, x + 5.2, 42, x - 5.2, 42, x - 3.8, 29), c, fill(`M${x - 7} 29H${x + 7}V44H${x - 7}Z`, '#8a5a34')); }).join('') + toy(box(2.5, 39, 43, 6, 2.4), WOOD),
  room_barracks: () => { const boot = () => toy('M4 5H21V25C24 27 33 27 35 33 36 36 36 38 36 39H4Z', '#7a4c30', fill('M3 4H23V11H3Z', '#a9713f')) + toy(box(2.5, 37.5, 35, 6.5, 2.4), '#3f3036') + line('M14 16H21M14 21H21.5M16 26H25', PAPER, 2); return put(11.8, 0.5, 0, 0.92, boot) + put(0.5, 5, 0, 0.92, boot); },
  room_training_yard: () => rod('M24 36V44', WOOD, 7) + toy(box(10, 40.6, 28, 5, 2.2), '#8a5a34') + rod('M5 20.5H43', WOOD, 8) + toy(poly(4, 11.5, 15, 36.5, 15, 35, 39, 13, 39), '#e0b970', line('M12 34 19 39M36 34 29 39', '#8a6230', 1.8)) + toy(oval(24, 27, 8.5), PAPER, '', { w: 2 }) + dot(24, 27, 4.2, RED) + toy(oval(24, 9.5, 8.5, 8), '#e0b970') + line('M19.5 7.5 22 10M22 7.5 19.5 10M26 7.5 28.5 10M28.5 7.5 26 10', INK, 1.7),
  room_sheriffs_office: () => toy(burst(1.5, 24, 25.5, 20.5, 9.5, 5), '#eeb23c', '', { lit: 0.6 }) + [0, 1, 2, 3, 4].map((i) => { const a = (-90 + i * 72) * Math.PI / 180; return toy(oval(n2(24 + Math.cos(a) * 19.5), n2(25.5 + Math.sin(a) * 19.5), 3.9), GOLD); }).join('') + toy(oval(24, 25.5, 5.6), CREAM, '', { w: 2 }),
  room_holding_cells: () => toy(box(3.5, 3.5, 41, 41, 4), '#6f7a83') + toy(box(8.5, 8.5, 31, 31, 1.6), '#33262e', '', { lit: 0 }) + rod('M15 8V40M24 8V40M33 8V40', STEEL, 5) + rod('M8 16H40', STEEL, 5) + toy(box(26.5, 21, 14, 13, 2.8), GOLD) + dot(33.5, 26.3, 2.2) + line('M33.5 26V30.5', INK, 2.2),
  room_laboratory: () => toy(box(7, 38.5, 34, 6.5, 2.6), '#4f6f86') + rod('M27 14C42 16 43 35 27 38.5', '#4f6f86', 7) + toy(box(9, 30.5, 21, 4.8, 2), STEEL) + put(22, 17.6, 28, 1, () => toy(box(-6, -12, 12, 23, 3), '#e9e4d6') + toy(box(-4, -17, 8, 7, 2), IRON) + toy(box(-3.5, 10, 7, 6.5, 1.6), GOLD, '', { w: 2 })),
  room_archive: () => toy(box(7, 3, 34, 42, 3), '#6f8a86') + toy(box(11, 7, 26, 10, 1.8), '#8faaa4', '', { w: 2 }) + toy(box(11, 33, 26, 9, 1.8), '#8faaa4', '', { w: 2 }) + toy(poly(1.2, 11, 24, 16, 15, 34, 15, 37, 24), PAPER, fill('M20 13H26V26H20Z', '#e8a05a'), { w: 2 }) + toy(box(4, 21.5, 40, 11, 2.4), '#a6c0b8') + [12, 27, 37.5].map((y) => line(`M20.5 ${y}H27.5`, INK, 3)).join(''),
  room_schoolhouse: () => rod('M12 36 8.5 44M36 36 39.5 44', WOOD, 5) + toy(box(3, 4, 42, 34, 3), WOOD) + toy(box(7.5, 8.5, 33, 25, 1.6), '#3f7a5c', '', { w: 2, lit: 0.1 }) + line('M12.5 27 17.5 15 22.5 27M14.5 23H20.5', PAPER, 2.4) + line('M28.5 14.5V21.5M25 18H32M28 27H36', PAPER, 2.4) + toy(box(26, 35.5, 13, 4.5, 1.6), '#ee8a86', '', { w: 1.9 }),
  room_radio_room: () => waves(AMBER) + mast(STEEL) + toy(oval(24, 15.5, 4.6), RED),
  room_suit_bay: () => rod('M19 34V41M29 34V41', '#ecb53e', 8) + toy(box(12.5, 39.5, 10, 6, 2.4), IRON) + toy(box(25.5, 39.5, 10, 6, 2.4), IRON) + rod('M15 25 8.5 33M33 25 39.5 33', '#ecb53e', 7.4) + toy(oval(8, 34, 4), IRON) + toy(oval(40, 34, 4), IRON) + toy(box(14, 20.5, 20, 17.5, 5), '#ecb53e', fill('M12 31H36V34H12Z', PAPER)) + toy(oval(24, 12.5, 11, 10.3), '#cfe8e4') + toy(oval(24, 13, 7.6, 7), '#4c7684', '', { w: 1.8, lit: 0 }) + line('M20 12Q20.5 9 23.5 8.5', '#fff', 2.2) + toy(box(14.5, 20, 19, 4.5, 2.2), IRON),
  room_storage_depot: () => rod('M6 4V44.5M42 4V44.5', IRON, 5) + toy(box(20, 3.5, 14, 12, 2), '#c48a4a') + toy(box(9.5, 7.5, 9, 8, 1.8), TEAL, '', { w: 2 }) + toy(box(4, 15, 40, 5, 1.8), STEEL) + toy(oval(16, 26.5, 5.5), GOLD) + toy(box(25, 23, 13, 10, 2), RED) + toy(box(10, 24, 12, 9, 2), '#c48a4a') + toy(box(4, 32, 40, 5, 1.8), STEEL),
  room_deep_mine: () => toy(poly(2.5, 7, 20, 13, 8, 21, 11, 27, 4, 36, 9, 41, 20), '#84727a', fill('M9 18 14 7 22 12 18 20Z', '#b6a5a6', 0.8)) + toy(poly(1, 24, 16, 28, 8, 34, 15), '#5fd6c8', '', { w: 2 }) + toy(poly(3, 3, 17, 45, 17, 39, 37, 9, 37), '#a85a34', fill('M0 23H48V25H0Z', INK, 0.45) + fill('M14 15H18L20 40H16ZM30 15H34L32 40H28Z', '#7c3f2a')) + [14, 34].map((x) => toy(oval(x, 39.5, 6), IRON) + dot(x, 39.5, 2, PAPER)).join(''),
  room_heat_exchange: () => toy(box(5, 3.5, 38, 41, 5), '#54626e') + rod('M5 12.5H33A5.5 5.5 0 0 1 33 23.5', '#e4553f', 7) + rod('M33 23.5H15A5.75 5.75 0 0 0 15 35H43', '#4fb6d8', 7) + rod('M33.5 23.5H25', '#b083a8', 7),
  room_maintenance_bay: () => put(34.5, 14.5, 20, 0.58, () => `<g transform="translate(-24 -24)">${toy('M20 20.5C15.5 18 13.5 14 13.5 10 13.5 6 16 3 19 1.5V11L24 13.5 29 11V1.5C32 3 34.5 6 34.5 10 34.5 14 32.5 18 28 20.5V42.5H20Z', STEEL)}</g>`) + rod('M12 22V13H25V22', IRON, 5) + toy(box(3, 20, 42, 25, 4), '#d4502f', fill('M2 28.5H46V30.5H2Z', INK, 0.55)) + toy(box(18.5, 24.5, 11, 9.5, 2), GOLD, '', { w: 2 }),

  // ---- for the study of metals ----
  branch_metallurgy: () => rod('M28 13 42 3', WOOD, 5) + toy(poly(1.6, 21, 5, 28, 1, 35, 11, 28, 16), STEEL) + toy('M3 19H42C42 26 37 28 31 28.5V34L37 39V44.5H11V39L17 34V29C9 28.5 4 25 3 19Z', '#6f7a83', '', { lit: 0.7 }) + toy(box(13, 14.5, 15, 5.5, 1.6), '#ff8a2c', '', { w: 2 }),

  // ---- finds from outside ----
  find_intact_servo: () => rod('M24 24 41 9', STEEL, 8) + toy(oval(41, 9, 5), GOLD) + toy(box(3, 18, 30, 26, 6), '#5f8aa0', fill('M3 34H34V37H3Z', INK, 0.4)) + toy(cog(18, 27, 10.5, 8, 8), GOLD, '', { w: 2 }) + dot(18, 27, 2.7),
  find_sealed_canister: () => spin(18, () => toy(box(12, 6, 24, 37, 6), '#7f9a5a', fill('M10 18H38V31H10Z', CREAM)) + line('M18 24.5H30', INK, 2.4) + toy(box(10, 3, 28, 7.5, 3), IRON) + toy(box(10, 38.5, 28, 7, 3), IRON), 0.94),
  find_alloy_ingot: () => toy(poly(2.4, 2.5, 41, 10, 19, 17, 12, 36, 12, 45.5, 32, 41, 41), '#c06ad0', fill('M10 19 17 12H36L31 19Z', '#f6d8ff') + fill('M31 19 36 11 47 32 41 43Z', '#7a3f8c')) + line('M10 19H31L41 41M31 19 36 12', INK, 1.7, 0.75) + fill(burst(0.4, 39, 9, 8, 2, 4), '#fffaf0'),
  find_optics_array: () => rod('M23 28 11 45M23 28 35 45M23 28V45', WOOD, 4.6) + put(22, 18, -18, 0.92, () => toy(box(-10, -8, 24, 16, 3), GOLD) + toy(box(-19, -5.5, 11, 11, 2), '#c98a30') + toy(box(12, -10.5, 8, 21, 3), IRON) + toy(oval(20, 0, 3.4, 8.5), SKY, '', { w: 2 })),
  find_reactor_core: () => glow('#54e0cf') + spin(24, () => toy(box(15, 9, 18, 30, 4), '#54e0cf', fill(box(20, 6, 6, 36, 3), '#eafff8'), { lit: 0 }) + toy(box(12, 4.5, 24, 8.5, 3), IRON) + toy(box(12, 35, 24, 8.5, 3), IRON)),
  find_medical_press: () => rod('M12 8V38M36 8V38', STEEL, 5) + toy(box(5, 36, 38, 9, 3), '#6fa8a0') + toy(box(6, 4, 36, 9, 3), '#6fa8a0') + rod('M24 12V20', IRON, 7) + toy(box(14, 18, 20, 7.5, 2.4), PAPER) + toy(box(15.5, 29, 17, 8, 4), RED, fill('M24 28H34V38H24Z', PAPER)),
  find_suit_weave: () => toy(poly(3, 5, 15, 33, 4, 44, 33, 15, 44), '#8d949c', [0, 1, 2, 3].map((i) => line(`M${3 + i * 2.5} ${22 + i * 7}L${36 + i * 2.5} ${10 + i * 7}`, '#ffd873', 1.9) + line(`M${10 + i * 8} ${10 - i * 3}L${20 + i * 8} ${46 - i * 3}`, '#5c636c', 1.9)).join('')) + toy(poly(2, 30, 26, 44, 33, 28, 39), '#c9ced2'),
  find_compact_seal: () => toy(box(6, 4, 30, 38, 3), PAPER, line('M12 12H30M12 18H30M12 24H22', '#a08a68', 2.4)) + toy(poly(1, 26, 34, 32, 34, 30, 47, 26, 44, 22, 46), BLUE, '', { w: 2 }) + toy(poly(1, 40, 34, 34, 34, 36, 47, 40, 44, 44, 46), BLUE, '', { w: 2 }) + toy(cog(33, 30, 11, 9.4, 12), GOLD) + toy(burst(1, 33, 30.3, 6, 2.8, 5), CREAM, '', { w: 1.7 }),
  find_origin_shard: () => glow('#c79bff') + toy(poly(1.6, 26, 2, 38, 17, 30, 45, 15, 37, 11, 15), '#8a6cd0', fill('M26 2 22 20 11 15Z', '#d9c2ff') + fill('M26 2 38 17 22 20Z', '#b394ee') + fill('M22 20 38 17 30 45Z', '#5f45a0', 0.8)) + line('M26 2 22 20 30 45M22 20 11 15M22 20 38 17', INK, 1.3, 0.55),
};
for (const [id, make] of Object.entries({ ...GUN, ...ARMOUR, ...SUIT })) DRAW[`gear_${id}`] = make;
for (const [kind, wood, bands, mark] of [
  ['common', '#c48a4a', '#8a5a34', (x, y) => [-4, 4].map((q) => line(`M${x + q} ${y + 6}V${y - 4}M${x + q - 2.6} ${y - 2}L${x + q} ${y - 5} ${x + q + 2.6} ${y - 2}`, INK, 2.2)).join('')],
  ['good', '#4f9a92', '#c9d3d6', (x, y) => toy(poly(1.6, x, y - 9, x + 9, y, x, y + 9, x - 9, y), PAPER) + toy(oval(x, y, 3.2), TEAL, '', { w: 1.8 })],
  ['rare', '#7a4f96', '#f0b53f', (x, y) => toy(burst(1.8, x, y + 0.6, 11, 5.2, 5), GOLD)],
]) { DRAW[`crate_${kind}`] = () => crate(false, wood, bands, mark); DRAW[`crate_${kind}_open`] = () => crate(true, wood, bands, mark); }
/** Other names for the same thing. */
const ALSO = {
  room_airlock: 'airlock', medkit: 'room_clinic', bed: 'room_residences', surface: 'cat_surface',
  skill_farming: 'room_hydroponics', skill_mechanics: 'wrench', skill_medicine: 'room_clinic', skill_science: 'research', skill_combat: 'sword', skill_engineering: 'build', skill_admin: 'policy',
  branch_sustenance: 'room_hydroponics', branch_infrastructure: 'levels', branch_medicine: 'room_clinic', branch_surface: 'gear_suit_3', branch_governance: 'room_radio_room',
};

// -------------------------------------------------------------------- use ---
function paint(id) {
  name = id; ids = 0;
  return DRAW[id]();
}
/** name: the inside of a 48 x 48 SVG. Drawn the first time it is asked for. */
export const ICONS = {};
for (const [id, from] of [...Object.keys(DRAW).map((k) => [k, k]), ...Object.entries(ALSO)]) {
  Object.defineProperty(ICONS, id, { enumerable: true, configurable: true, get() { const value = paint(from); Object.defineProperty(ICONS, id, { enumerable: true, value }); return value; } });
}
/** What an unknown name gets. */
const DOT = `<circle cx="24" cy="24" r="13" fill="#b9a99a" stroke="${INK}" stroke-width="2.4"/>`;

export const hasIcon = (id) => Object.hasOwn(ICONS, id);
const inside = (id) => (hasIcon(id) ? ICONS[id] : DOT);

let made = 0;
/** An SVG element. Purely decorative: whatever it means is also said in words beside it. */
export function icon(id, { size = 24, cls = '' } = {}) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 48 48'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false'); s.setAttribute('class', `icon ${cls}`.trim());
  const own = `-${++made}`; // each copy keeps its own shading, whatever happens to the others
  s.innerHTML = inside(id).replace(/(id="|url\(#)(dw-[a-z0-9_-]+)/g, `$1$2${own}`);
  return s;
}

const shots = new Map(); // name:pixels -> canvas, or null while it is decoded
const latest = new Map(); // name -> the last one decoded at any size, to stand in for the next
const KEEP = 400;
/** Paint one on a canvas, top left at x, y. False until there is something to paint. */
export function drawIcon(ctx, id, x, y, size) {
  const m = ctx.getTransform?.(), want = Math.max(2, size * (m ? Math.hypot(m.a, m.b) : 1)), step = want <= 72 ? 2 : 8;
  const px = Math.ceil(want / step - 0.01) * step; // a zoom passes through a few sizes, not hundreds
  const own = hasIcon(id) ? id : '', key = `${own}:${px}`, hit = shots.get(key);
  if (hit === undefined && typeof Image !== 'undefined' && typeof document !== 'undefined') {
    if (shots.size >= KEEP) shots.clear();
    shots.set(key, null);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = px;
      c.getContext('2d').drawImage(img, 0, 0, px, px);
      shots.set(key, c); latest.set(own, c);
    };
    img.onerror = () => shots.delete(key);
    img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${px}" height="${px}">${inside(id)}</svg>`)}`;
  }
  const c = hit || latest.get(own);
  if (c) ctx.drawImage(c, x, y, size, size);
  return !!c;
}

export default { ICONS, icon, drawIcon, hasIcon };
