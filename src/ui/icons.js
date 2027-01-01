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

// ------------------------------------------------- things used more than once ---
const DROP = 'M24 3.5C29.5 13 39 20.5 39 30.5a15 14.5 0 0 1-30 0C9 20.5 18.5 13 24 3.5Z';
const HEART = 'M24 43.5C10 33.5 4 26.5 4 17.5 4 10.5 9 6 14.5 6c4 0 7.5 2.2 9.5 6 2-3.8 5.5-6 9.5-6C39 6 44 10.5 44 17.5c0 9-6 16-20 26Z';
const BOLT = poly(2.2, 28.5, 3, 8.5, 27, 20.5, 27, 16, 45, 39.5, 19, 27, 19, 32, 3);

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
/** A fat arrow with soft corners, tip at the top. */
const arrow = (c) => toy(poly(5, 24, 1.5, 47, 25.5, 34.5, 25.5, 34.5, 45.5, 13.5, 45.5, 13.5, 25.5, 1, 25.5), c, '', { lit: 0.62, deep: 3 }) + line('M21.5 12.5 14 20', '#fffaf0', 3, 0.8);
/** One of the doors of the Gate: round, cut in two with a bend round the wheel in the middle. */
const gate = (tone, wheel, more) => toy(oval(24, 24, 22), tone, line('M24 0V13A11 11 0 0 1 24 35V48', INK, 1.9, 0.8)) + more + toy(oval(24, 24, 7.6), darker(tone, 0.3), '', { w: 1.8 }) + line('M24 18.6V29.4M19.2 21.2 28.8 26.8M28.8 21.2 19.2 26.8', INK, 3.2) + toy(`${oval(24, 24, 6)}${oval(24, 24, 3.9)}`, wheel, '', { w: 1.3 }) + line('M24 19.2V28.8M19.8 21.6 28.2 26.4M28.2 21.6 19.8 26.4', wheel, 1.7) + dot(24, 24, 1.7, wheel);
const mast = (c) => rod('M24 17 14 44M24 17 34 44M18.5 32H29.5M16 39H32', c, 4) ;
const waves = (c) => rod('M15 23a10.5 10.5 0 0 1 0-15M33 23a10.5 10.5 0 0 0 0-15', c, 4) + rod('M8.5 28a18 18 0 0 1 0-25M39.5 28a18 18 0 0 0 0-25', c, 4);

/** A crate seen square on. */
function crate(wood, bands, mark) {
  const planks = [1, 2].map((i) => fill(`M4 ${n2(12 + 32 * i / 3)}H44v1.6H4Z`, INK, 0.4)).join('');
  return toy(box(5, 12, 38, 32, 2.6), wood, planks) + toy(box(9, 11, 6, 33, 1), bands) + toy(box(33, 11, 6, 33, 1), bands) + toy(box(3, 5.5, 42, 9.5, 2.6), lighter(wood, 0.12)) + mark(24, 29);
}
const plate = (x, y) => toy(oval(x, y, 7.6), PAPER) + toy(burst(1, x, y + 0.3, 4.6, 2.1, 5), GOLD, '', { w: 1.4 });

// ---------------------------------------------------------------- weapons ---
/** Guns lie along y = 0 facing right, about 46 long, and are turned to fill the square. */
const gun = (make, x = 21.5, y = 26.5, k = 1) => put(x, y, -36, k * 1.12, make);
const stock = (c) => toy(poly(2.6, -21, 1, -8, -3.5, -4, -3, -4, 4, -9, 5, -19, 11, -21, 10), c);

const GUN = {
  pipe_gun: () => gun(() => rod('M-6 5-9 11.5', WOOD, 6) + stock('#8a5a34') + toy(box(-5, -4.5, 31, 7, 2.6), '#8f9aa3') + toy(box(22, -5.8, 5, 9.6, 1.8), '#6f7a83') + toy(box(3, -5.6, 8, 9.2, 1.8), '#a8643c', fill('M5.5-7V6H7V-7Z', INK, 0.4)) + toy(poly(1, -7, -4, -5, -9.5, -1.5, -9, -2, -4), IRON) + line('M14 3v4', IRON, 2), 19.6, 23.8, 0.98),
  service_rifle: () => gun(() => toy(poly(1.6, 2, 2, 9.5, 2, 8.5, 12.5, 1, 12.5), '#4b555e') + toy(box(8, -4.5, 20, 5, 1.6), '#5f6b75') + toy(poly(2.6, -22, -0.5, -9, -5, 14, -5, 17, -1.5, 16, 3.5, -5, 5, -20, 11.5, -22, 10), '#9a643a') + toy(box(-7.5, -9.5, 15, 5.4, 2.4), '#d9a441') + rod('M-1.5-7-3-10.5', STEEL, 3.6) + toy(poly(0.8, 23.5, -8.5, 27, -8.5, 27.5, -3.5, 22.5, -3.5), '#5f6b75', '', { w: 1.8 }), 21.4, 24.7, 0.91),
  breaching_carbine: () => gun(() => rod('M-6 4-9 11', '#3b4148', 6.4) + toy(poly(2, -20, -2, -8, -4, -7, 4, -19, 9), '#3b4148') + toy(box(10, -5, 12, 8, 2), '#3b4148') + toy(box(20, -7.4, 6, 13, 2.4), '#4b555e') + toy(box(-9, -7.5, 22, 11.5, 3), '#5a636c', fill('M-6-3.5H1v2H-6Z', INK, 0.45)) + toy(box(3.5, 0, 13, 8.5, 2.6), ORANGE, fill('M7-1h1.6V9H7ZM11-1h1.6V9H11Z', INK, 0.35)), 20.3, 25.5, 0.98),
  mag_rifle: () => gun(() => rod('M-6 4-9 11', '#4b555e', 5.6) + toy(poly(3, -21, -3, -7, -6, -6, 4, -19, 10), '#dfe4df') + rod('M18-1.5H26', '#4b555e', 5.4) + toy(box(-9, -8, 30, 12, 4), '#e8ece6', fill('M-9 1H22V5H-9Z', '#8fa3a6')) + [-3, 3, 9, 15].map((x) => toy(box(x, -6, 3.8, 8, 1.6), '#58d8cc', '', { w: 1.5 })).join('') + toy(box(24, -5, 3.5, 7, 1.4), '#58d8cc', '', { w: 1.8 }), 21.3, 24.7, 0.98),
  garrison_rifle: () => gun(() => rod('M-5 4-8 11', '#2f4668', 6) + toy(poly(2.6, -22, -2.5, -7, -6, -6, 4, -20, 10), '#36507a') + toy(box(8, -4.5, 19.5, 5.4, 1.8), '#5f6b75') + toy(poly(1.6, 3.5, 2, 10.5, 2, 11.5, 11, 4.5, 11), '#4b555e') + toy(box(-9, -7, 24, 11, 3), BLUE, fill('M-7-2.5H9v2H-7Z', PAPER, 0.8)) + rod('M-1-10H8', '#c99a3f', 6.2) + toy(box(7, -14, 5, 8, 1.8), '#e0b04c', '', { w: 1.9 }), 22, 24.2, 0.98),
  slag_autogun: () => gun(() => rod('M-7 5-10 12', '#4a3a34', 6.4) + toy(poly(2, -21, -4, -9, -6, -8, 4, -20, 7), '#4a3a34') + [-6.5, -1.5, 3.5].map((y) => toy(box(10, y - 1.9, 15, 3.8, 1.6), IRON, '', { w: 2 })).join('') + toy(box(17, -9.5, 4.5, 16, 1.6), '#4a3a34') + toy(poly(2.4, -10, -8, 4, -10, 13, -8, 13, 6, -9, 6), RUST, fill('M-2-12H3V8H-2Z', '#d2743c', 0.9) + rivets(-6, -4, 9, -5)) + toy(oval(1.5, 8.5, 7), '#c99a3f', '', { deep: 2 }) + dot(1.5, 8.5, 2.3), 21.9, 25.3, 0.96),
  rail_carbine: () => gun(() => rod('M-6 4-9 11', '#46324f', 5.8) + toy(poly(3, -21, -4, -8, -6, -7, 4, -19, 9), '#46324f') + fill(box(0, -5, 25, 7, 1), '#e9d2ff') + toy(box(-3, -9, 30, 5, 2), '#8a6cba') + toy(box(-3, 0.5, 30, 5, 2), '#7a5fa8') + line('M5-1.8H25', '#fff', 1.6) + toy(poly(2, -11, -10, 2, -10, 5, -1.8, 2, 6, -11, 6), '#5a4167') + toy(oval(-3.5, -2, 3.2), '#c79bff', '', { w: 1.8 }) + line('M10-6.5v0M16-6.5v0M22-6.5v0', '#e9d2ff', 2), 20.9, 26.7, 0.93),
};

// ------------------------------------------------------- armour and suits ---

/** name: the picture, as a function so that nothing is drawn twice. */
const DRAW = {
  // ---- stores ----
  power: () => toy(BOLT, '#f8bd3c', '', { lit: 0.7 }),
  food: () => rod('M24 15C24 10 25.5 7.5 28 5', '#7a5230', 4.4) + toy('M27 12C28 5.5 34 3.5 41 5 40 11.5 34.5 14.5 27 12Z', LEAF) + toy('M24 15.5C20.5 12 15 11.5 11 13.5 4.5 17 4 24.5 6 31.5 8 39 13 44.5 18 44.5 20.5 44.5 21.5 43.5 24 43.5S27.5 44.5 30 44.5C35 44.5 40 39 42 31.5 44 24.5 43.5 17 37 13.5 33 11.5 27.5 12 24 15.5Z', RED) + shine(13, 21, 4, 2.2, -60),
  water: () => toy(DROP, '#4a9bd6') + line('M14.5 30.5A9.5 9.5 0 0 0 20 38.5', '#fffaf0', 3, 0.85) + shine(20, 18, 2.8, 1.5, -58),
  scrap: () => rod('M11 34V23A10 10 0 0 1 21 13H32', '#c4662f', 14) + toy(box(1.5, 34.5, 19, 9.5, 2.6), '#d9803f') + toy(box(32, 3.5, 9.5, 19, 2.6), '#d9803f') + toy(poly(1.8, 27, 24, 38.5, 22, 46, 31, 42, 42.5, 30.5, 44.5, 23, 35.5) + oval(34.5, 33.3, 4.6), '#aebbc2', '', { lit: 0.75 }),
  // a reel with three fat turns on it and the end of the wire hanging loose: nothing like a bent pipe, even very small
  coil: () => rod('M31 30C31 40 35 44.5 45 43.5', '#e07f42', 5) + toy(box(9, 11, 28, 23, 2), '#8a3f20') + [0, 1, 2].map((i) => toy(poly(3.6, 10.5 + i * 8.6, 9.5, 19.5 + i * 8.6, 9.5, 17 + i * 8.6, 35.5, 8 + i * 8.6, 35.5), '#e07f42', '', { w: 2, lit: 0.75, deep: 2.2 })).join('') + toy(box(2, 3.5, 8.6, 38, 3.4), '#f0dcb4') + toy(box(35, 3.5, 8.6, 34, 3.4), '#f0dcb4'),
  meds: () => spin(-42, () => toy(box(2.5, 14.5, 43, 19, 9.5), PAPER, fill('M0 10H24V40H0Z', RED)) + line('M24 15V33', INK, 2) + line('M10 19.5H19', '#fffaf0', 3, 0.7), 1.1),

  // ---- people ----
  // One head each, so that a row of them is a crowd.
  person: () => put(24, 20.5, 0, 1.16, () => who(SKIN[0], '#a8622c', ORANGE)),
  person_2: () => put(24, 20.5, 0, 1.16, () => who(SKIN[2], '#3b2620', TEAL, 'afro')),
  person_3: () => put(24, 20.5, 0, 1.16, () => who(SKIN[1], '#241c22', GREEN, 'bun')),
  person_4: () => put(24, 20.5, 0, 1.16, () => who(SKIN[3], '#241c22', BLUE, 'bob')),
  raider: () => put(24, 20.5, 0, 1.16, () => who(SKIN[1], '#2f2630', '#4a3a42', 'hat', false) + toy('M-9.8 1.5H9.8Q9 11 0 12-9 11-9.8 1.5Z', RED) + dot(-3, -0.8, 1.4) + dot(4.4, -0.8, 1.4)),
  people: () => put(33, 16.5, 0, 0.92, () => who(SKIN[2], '#3b2620', TEAL, 'afro')) + put(16.5, 20.5, 0, 1.02, () => who(SKIN[0], '#a8622c', ORANGE)),
  population: () => put(11.2, 17.5, 0, 0.71, () => who(SKIN[1], '#241c22', GREEN)) + put(36.8, 17.5, 0, 0.71, () => who(SKIN[3], '#241c22', BLUE, 'bun')) + put(24, 22.5, 0, 0.98, () => who(SKIN[0], GOLD, '#d9702f', 'hat')),
  sleep: () => toy(poly(1.7, 5, 15, 28, 15, 28, 22, 16, 36.5, 28.5, 36.5, 28.5, 44, 4, 44, 4, 37.5, 16.5, 22.5, 5, 22.5), '#8b9ce6') + toy(poly(1.3, 30, 4, 45, 4, 45, 9, 37.5, 17, 45, 17, 45, 22, 29, 22, 29, 17.5, 36.5, 9.5, 30, 9.5), '#b9a4ee'),
  child: () => toy(oval(6.5, 28, 4.5), SKIN[1]) + toy(oval(41.5, 28, 4.5), SKIN[1]) + toy(oval(24, 27, 17.5, 17), SKIN[1], dot(12.5, 33, 4, '#ea7a5c', 0.6) + dot(35.5, 33, 4, '#ea7a5c', 0.6)) + toy('M7 25C7 14 14 8.5 24 8.5S41 14 41 25C37 22 35 19 33 16 26 20 17 20 13 17 12 21 10 23 7 25Z', '#5c3622') + rod('M24 10C21 4 29 1 30 6 30.5 9 26 9 26 6.5', '#5c3622', 4) + fill(oval(17.5, 28.5, 2.6, 3.6), INK) + fill(oval(30.5, 28.5, 2.6, 3.6), INK) + dot(16.7, 27, 1.1, '#fff') + dot(29.7, 27, 1.1, '#fff') + line('M18.5 36.5Q24 41 29.5 36.5', INK, 2.2),
  skull: () => toy('M24 6C11.5 6 4.5 14 4.5 23.5 4.5 29.5 7.5 33.5 12 35.5V40.5a4 4 0 0 0 4 4H32a4 4 0 0 0 4-4V35.5C40.5 33.5 43.5 29.5 43.5 23.5 43.5 14 36.5 6 24 6Z', '#f3e7cd') + fill(oval(16, 25.5, 4.7, 5.4), INK) + fill(oval(32, 25.5, 4.7, 5.4), INK) + dot(14.6, 23.5, 1.5, '#fff', 0.85) + dot(30.6, 23.5, 1.5, '#fff', 0.85) + fill('M24 31C22.5 32 22 34 23 34.5 23.6 34.7 24 34 24 34S24.4 34.7 25 34.5C26 34 25.5 32 24 31Z', INK) + line('M20 40V44M24 40V44M28 40V44', INK, 1.8) + [0, 72, 144, 216, 288].map((a) => { const t = a * Math.PI / 180; return toy(oval(n2(36 + Math.sin(t) * 5), n2(10.5 - Math.cos(t) * 5), 3.7), PINK, '', { w: 1.9 }); }).join('') + toy(oval(36, 10.5, 3), GOLD, '', { w: 1.7 }),
  heart: () => put(20.5, 21.5, -10, 0.92, () => `<g transform="translate(-24 -24)">${toy(HEART, '#ec7f86')}${shine(12, 14.5, 3.8, 2.1, -45)}</g>`) + put(37.5, 36, 12, 0.42, () => `<g transform="translate(-24 -24)">${toy(HEART, '#dc4c3a')}</g>`),
  talk: () => toy('M22 4H40a5 5 0 0 1 5 5V20a5 5 0 0 1-5 5H39L40 32 32 25H22a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5Z', TEAL) + toy('M8 15H31a5 5 0 0 1 5 5V32.5a5 5 0 0 1-5 5H18L9 45 10 37.5H8a5 5 0 0 1-5-5V20a5 5 0 0 1 5-5Z', PAPER) + dot(12, 26.5, 2.5) + dot(19.5, 26.5, 2.5) + dot(27, 26.5, 2.5),

  // ---- navigation ----
  build: () => put(21.5, 27, 42, 1, () => `<g transform="translate(-24 -24)">${toy(box(20, 14, 8, 33, 3.5), AMBER, fill('M18 36H30V48H18Z', RED)) + toy('M10 4.5H31C36 4.5 40 7 42.5 13.5 38 12 35 13.5 33 17H10A2 2 0 0 1 8 15V6.5A2 2 0 0 1 10 4.5Z', STEEL, fill('M14 2H16V20H14Z', INK, 0.45), { lit: 0.7 })}</g>`),
  levels: () => toy(box(4, 3.5, 40, 41, 5), '#6b4a3c') + [[8, '#f7c04a'], [19.7, '#58b3a6'], [31.4, '#4a3340']].map(([y, c], i) => toy(box(8, y, 32, 9, 1.8), c, i < 2 ? '' : '', { w: 1.9 })).join('') + [[14, 10.5], [27, 10.5], [18, 22.2], [31, 22.2]].map(([x, y]) => dot(x, y + 1.4, 1.7) + fill(`M${x - 2.2} ${y + 6.5}V${y + 5.5}a2.2 2.2 0 0 1 4.4 0v1Z`, INK)).join('') + line('M18 34 30 38M30 34 18 38', '#8d6a78', 1.8),
  research: () => toy('M18.5 7H29.5V17L41 36.5C43.5 41 41 45 36.5 45H11.5C7 45 4.5 41 7 36.5L18.5 17Z', '#dcefe8', fill('M0 30Q12 26 24 30T48 29V48H0Z', TEAL) + fill('M0 30Q12 26 24 30T48 29V32Q36 35 24 32.5T0 33Z', '#7fe0cd', 0.9)) + dot(18, 38, 2.6, '#bff4e6') + dot(29, 36, 3.4, '#bff4e6') + dot(25, 24, 2, TEAL) + toy(box(15.5, 3.5, 17, 6, 2.8), AMBER) + line('M21.5 13V18L17 25.5', '#fff', 2, 0.85),
  airlock: () => toy(box(3, 6, 42, 39, 6), '#6f7a83') + toy(box(8.5, 11.5, 31, 33.5, 2.5), '#ffd987', fill('M8 36H40V46H8Z', '#d98a3f') + dot(24, 25, 6, '#fff6d0'), { shade: 0 }) + [false, true].map((f) => put(f ? 48 : 0, 0, 0, 1, () => toy(box(8.5, 11.5, 9.5, 33.5, 1.6), '#c0c9cc', fill('M8 28 19 21V27L8 34ZM8 40 19 33V39L8 46Z', INK, 0.85) + fill('M8 34 19 27V33L8 40Z', AMBER)), f)).join('') + toy(box(18, 2.5, 12, 7, 3), RED),
  radio: () => rod('M33 17 41 5', STEEL, 4) + toy(oval(41, 5, 3), RED, '', { w: 2 }) + toy(box(3, 15.5, 42, 28, 6), '#d9632f') + toy(oval(15.5, 29.5, 8.7), '#4a3038', [10.5, 14, 17.5, 21].map((x) => [24.5, 28, 31.5, 35].map((y) => dot(x, y, 0.9, '#f3c98a')).join('')).join(''), { lit: 0 }) + toy(box(27, 21, 14, 8, 2), '#ffe7a6', line('M31 22V25M34 22V25M37 22V25', INK, 1.2) + line('M35.5 21V29', RED, 1.6), { w: 2 }) + toy(oval(30.5, 36, 3.2), CREAM, '', { w: 2 }) + toy(oval(38.5, 36, 3.2), CREAM, '', { w: 2 }),
  world: () => toy(oval(24, 24, 20.5), '#3f8fae', fill('M8 12C14 6 22 6 25 10S20 16 21 20 12 25 9 22 5 16 8 12ZM28 22C34 18 44 20 44 28S36 42 32 42 31 34 28 32 24 25 28 22ZM12 32C16 30 20 34 19 39S12 38 11 36Z', '#e0a552')) + line('M4.5 24Q24 31 43.5 24M24 4Q33 24 24 44', INK, 1.5, 0.35) + shine(13, 12, 4, 2.2, -40, 0.7),
  settings: () => toy(box(3.5, 4.5, 41, 39, 8), '#7f97a3') + [[13.5, 31, AMBER], [24, 16, TEAL], [34.5, 27, RED]].map(([y, x, c]) => line(`M11 ${y}H37`, INK, 5) + line(`M11 ${y}H37`, CREAM, 2) + toy(oval(x, y, 5.3), c)).join(''),

  // ---- controls ----
  // The speeds are all one color: green and red are kept for good and bad.
  play: () => toy(poly(5, 10, 3.5, 43, 24, 10, 44.5), AMBER),
  pause: () => toy(box(7, 5, 13, 38, 4), AMBER) + toy(box(28, 5, 13, 38, 4), AMBER),
  mood_happy: () => toy(oval(24, 24, 20), '#8ccf6a', dot(11, 28.5, 4.2, '#d9703a', 0.4) + dot(37, 28.5, 4.2, '#d9703a', 0.4)) + dot(17, 19, 3.1) + dot(31, 19, 3.1) + dot(16, 17.8, 1.1, '#fff') + dot(30, 17.8, 1.1, '#fff') + line('M13.5 27.5Q24 40 34.5 27.5', INK, 3.6),
  mood_fine: () => toy(oval(24, 24, 20), '#f9c74c', dot(11, 28.5, 4.2, '#d9703a', 0.4) + dot(37, 28.5, 4.2, '#d9703a', 0.4)) + dot(17, 19, 3.1) + dot(31, 19, 3.1) + dot(16, 17.8, 1.1, '#fff') + dot(30, 17.8, 1.1, '#fff') + line('M15 31Q24 34 33 31', INK, 3.6),
  mood_unhappy: () => toy(oval(24, 24, 20), '#ee8463', dot(11, 28.5, 4.2, '#d9703a', 0.4) + dot(37, 28.5, 4.2, '#d9703a', 0.4)) + dot(17, 19, 3.1) + dot(31, 19, 3.1) + dot(16, 17.8, 1.1, '#fff') + dot(30, 17.8, 1.1, '#fff') + line('M11.5 13.5 19 15.5M36.5 13.5 29 15.5', INK, 2.6) + line('M14.5 35Q24 25.5 33.5 35', INK, 3.6),
  fast: () => toy(poly(3.5, 3, 7, 25, 24, 3, 41), AMBER) + toy(poly(3.5, 22, 7, 45, 24, 22, 41), AMBER),
  faster: () => [2, 16, 30].map((x) => toy(poly(3, x, 8, x + 16, 24, x, 40), AMBER)).join(''),
  zoom_in: () => lens(TEAL, line('M20 15V25M15 20H25', INK, 3.4)),
  search: () => put(48, 0, 0, 1, () => lens(GOLD), true),
  close: () => spin(45, () => toy(cross(24, 24, 21.5, 6), '#dc4c3a')),
  back: () => toy(poly(3, 3, 24, 22, 5, 22, 16, 45, 16, 45, 32, 22, 32, 22, 43), TEAL),
  chevron: () => toy(poly(3, 12, 10.5, 19, 3.5, 39, 24, 19, 44.5, 12, 37.5, 25, 24), CREAM),
  plus: () => toy(cross(24, 24, 20, 6.5), '#6db04a'),
  check: () => toy(poly(2.6, 3, 25, 11, 17, 19, 25, 37, 6, 45, 14, 19, 41.5), '#6db04a'),
  arrow: () => arrow('#6cb83f'),
  down: () => put(24, 24, 180, 1, () => `<g transform="translate(-24 -24)">${arrow(SKY)}</g>`),
  lock: () => rod('M14.5 24V15a9.5 9.5 0 0 1 19 0V24', STEEL, 7.4) + toy(box(6.5, 20, 35, 25, 5), '#eaa93a') + dot(24, 30, 3.6) + line('M24 30V37', INK, 3.6),
  info: () => toy(oval(24, 24, 20.5), BLUE) + dot(24, 14, 3.3, PAPER) + line('M24 22.5V35', PAPER, 6),
  warning: () => toy(poly(6.5, 24, 1.5, 48, 44, 0, 44), '#f9b934') + line('M24 17V28', INK, 5.4) + dot(24, 36.5, 3.1),
  help: () => toy(box(4, 4, 40, 40, 12), PLUM) + line('M17 18.5C17 9.5 31.5 9.5 31.5 18.5 31.5 24 24 23.5 24 29', PAPER, 5.2) + dot(24, 36.5, 3.1, PAPER),
  sound: () => rod('M32 17.5a9.5 9.5 0 0 1 0 13M38 11a18 18 0 0 1 0 26', AMBER, 5) + toy(poly(2.6, 3, 16.5, 11, 16.5, 25, 5, 25, 43, 11, 31.5, 3, 31.5), '#e9dcc0', fill('M0 10H11.5V40H0Z', TEAL)),
  mute: () => toy(poly(2.6, 3, 16.5, 11, 16.5, 25, 5, 25, 43, 11, 31.5, 3, 31.5), '#a9a0a0', fill('M0 10H11.5V40H0Z', '#7b7076')) + put(37, 24, 45, 0.44, () => toy(cross(0, 0, 21, 6), '#dc4c3a')),
  save: () => toy('M8.5 4H34.5L44 13.5V39.5A4.5 4.5 0 0 1 39.5 44H8.5A4.5 4.5 0 0 1 4 39.5V8.5A4.5 4.5 0 0 1 8.5 4Z', BLUE) + toy(poly(1.5, 14, 4, 32, 4, 32, 16, 14, 16), '#cfd6d8', fill('M25 6H29V14H25Z', INK, 0.75), { w: 2 }) + toy(poly(2, 11, 24, 37, 24, 37, 44, 11, 44), PAPER, line('M16 30.5H32M16 36.5H27', '#a08a68', 2.2), { w: 2 }),

  // ---- marks over rooms ----
  no_power: () => put(-3, -1, 0, 1, () => toy(BOLT, '#9d98a8', '', { lit: 0.4 })) + gone(),
  no_crew: () => put(20.5, 18.5, 0, 1.2, () => who('#c9bfc2', '#8a8494', '#8f8796', 'crop', false)) + gone(),
  worn: () => put(-1.5, 2.5, -5, 1, () => toy(poly(2, 4, 7, 24, 7, 19, 17, 26, 24, 18, 32, 22, 42, 4, 42), '#9aa6ae', fill('M0 0H48V13H0Z', '#c98a52')) + rivets(8.5, 37)) + put(3, -1, 6, 1, () => toy(poly(2, 28, 6, 44, 6, 44, 41, 26, 41, 22, 31, 30, 23, 23, 16), '#7f8b94', fill('M0 0H48V12H0Z', '#b5703c')) + rivets(39.5, 36)) + line('M24 5 20.5 16 28 23.5 20.5 32 24 43', '#ff9d4a', 2),
  upgrade: () => toy(poly(2.8, 24, 21, 44, 38, 36, 45.5, 24, 35.5, 12, 45.5, 4, 38), '#4f9a43') + toy(poly(2.8, 24, 2.5, 44, 20, 36, 28, 24, 18, 12, 28, 4, 20), '#8fd05a'),
  refit: () => rod('M35 11.5H42.5V22.5H24V31', STEEL, 4.6) + toy(box(19, 29, 10, 17, 4), ORANGE) + toy(box(4, 4, 32, 15, 5), TEAL, fill('M4 4H12V20H4Z', '#7fd3c2', 0.5)) + toy('M7 17H15V24a3 3 0 0 1-8 0Z', TEAL, '', { w: 2 }),
  crate: () => crate('#c48a4a', '#8a5a34', plate),
  idea: () => toy('M24 3C14.5 3 8 9.5 8 18 8 23.5 10.5 27 13.5 30 16 32.5 17 34 17 37H31C31 34 32 32.5 34.5 30 37.5 27 40 23.5 40 18 40 9.5 33.5 3 24 3Z', '#ffd24f', '', { lit: 0.7 }) + line('M19 22 21.5 26V35M29 22 26.5 26V35M19 22Q24 26 29 22', '#c4661f', 2) + toy(box(16.5, 34.5, 15, 10.5, 4), STEEL, fill('M14 38H34V39.7H14ZM14 41.5H34V43H14Z', INK, 0.5)) + shine(15, 13, 4, 2.2, -50),
  sword: () => spin(45, () => toy(poly(2, 24, -5, 30, 2.5, 30, 31, 18, 31, 18, 2.5), '#c9d3d8', fill('M24-6H32V34H24Z', '#7f8d97', 0.75)) + toy(box(20.3, 32, 7.4, 13, 2.4), '#7a4a34', fill('M18 36H30V37.5H18ZM18 40H30V41.5H18Z', INK, 0.5)) + toy(box(10.5, 28, 27, 7, 3.2), GOLD) + toy(oval(24, 46.5, 4.6), GOLD)),
  shield: () => toy('M24 3C30 7 36.5 8.5 43 8.5 44 25 38.5 38 24 45.5 9.5 38 4 25 5 8.5 11.5 8.5 18 7 24 3Z', CREAM) + toy('M24 9C28.5 11.5 33 13 37.5 13.3 37.5 24.5 33.5 33.5 24 39 14.5 33.5 10.5 24.5 10.5 13.3 15 13 19.5 11.5 24 9Z', TEAL, fill('M24 0H48V48H24Z', '#1f6d68', 0.6), { w: 2, lit: 0.3 }) + toy(oval(24, 23, 5.5), GOLD, '', { w: 2 }),
  clock: () => rod('M12 40 8.5 44.5M36 40 39.5 44.5', IRON, 5) + toy('M4 14.5C3 8 8.5 3.5 14.5 4.5 17 5 18.5 7 19 8.5L6.5 18C5 17 4.3 16 4 14.5Z', GOLD) + toy('M44 14.5C45 8 39.5 3.5 33.5 4.5 31 5 29.5 7 29 8.5L41.5 18C43 17 43.7 16 44 14.5Z', GOLD) + toy(oval(24, 26, 18), RED) + toy(oval(24, 26, 12.7), PAPER, '', { w: 2, lit: 0 }) + line('M24 18.5V26L29.5 29.5', INK, 3.2) + dot(24, 26, 2.3),
  moon: () => toy('M28 4A20.5 20.5 0 1 0 44 32 17 17 0 0 1 28 4Z', '#f3dc92') + toy(burst(1, 37, 14, 6.5, 2.9, 5), '#fff1c0', '', { w: 2 }) + dot(14, 27, 2.6, '#c9a95e', 0.6) + dot(21, 36, 1.9, '#c9a95e', 0.6),
  sun: () => toy(burst(2, 24, 24, 23, 14.5, 10), ORANGE) + toy(oval(24, 24, 12), '#ffd24f') + shine(19.5, 18.5, 3.3, 1.9),
  star: () => toy(burst(3, 24, 26, 23.5, 11, 5), GOLD, '', { lit: 0.7 }),
  book: () => toy('M1.5 12Q1.5 10 3.5 10H20L24 15 28 10H44.5Q46.5 10 46.5 12V41.5Q46.5 43.5 44.5 43.5H28L24 46 20 43.5H3.5Q1.5 43.5 1.5 41.5Z', '#2f7fc0') + toy('M24 12C18 6.5 11 5 5.5 6V37.5C12 36.5 19 37.5 24 42Z', PAPER) + toy('M24 12C30 6.5 37 5 42.5 6V37.5C36 36.5 29 37.5 24 42Z', '#fffaf0') + line('M10.5 14Q15.5 14 19.5 17M10.5 21.5Q15.5 21.5 19.5 24.5M37.5 14Q32.5 14 28.5 17M37.5 21.5Q32.5 21.5 28.5 24.5', '#a98a66', 2.6),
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

  // ---- one for every room, for lists ----
  room_generator_hall: () => toy(box(7, 36, 34, 8.5, 2), IRON) + rod('M31 14V5H41', RUST, 6) + toy(box(3, 12, 36, 27, 9), ORANGE, fill('M11 10H14V42H11ZM29 10H32V42H29Z', INK, 0.55)) + toy(box(36, 17, 9, 17, 2.6), GOLD, fill('M36 21.5H46V23H36ZM36 27H46V28.5H36Z', INK, 0.6)) + put(21.5, 25.5, 0, 0.42, () => `<g transform="translate(-24 -24)">${toy(BOLT, '#ffe08a')}</g>`),
  room_water_reclaimer: () => rod('M7.5 19H22', '#7f9aa6', 11) + toy('M16 12H30C38 12 42 17 42 25V29H30V26C30 24.5 29 24 28 24H16Z', '#7f9aa6') + toy(box(28, 27, 16, 5, 2.2), '#93adb8') + rod('M23 12V6M15 5.5H31', RED, 5.4) + toy('M36 34.5C38 38 40.5 39.8 40.5 42.5a4.5 4 0 0 1-9 0C31.5 39.8 34 38 36 34.5Z', '#4a9bd6', '', { w: 2 }),
  room_hydroponics: () => rod('M24 30V15', GREEN, 4.8) + toy('M23 20C12 21 6 16 5 6 16 5 23 10 23 20Z', LEAF, line('M8 8.5 21 18', '#4f8a3c', 1.7)) + toy('M25 16C25 8 31 3 42 4 42 13 36 18.5 25 16Z', '#93cf5c', line('M39 6 27 14.5', '#4f8a3c', 1.7)) + toy(poly(3, 10, 32, 38, 32, 35, 45, 13, 45), '#c9683a') + toy(box(7, 27, 34, 8, 3), '#dd8048'),
  room_residences: () => rod('M6 5V44M42 5V44', IRON, 5) + toy(box(5, 15.5, 38, 6.5, 1.8), '#8a5a34') + toy(box(17, 9, 24.5, 9, 3.5), BLUE) + toy(box(7.5, 9.5, 10, 7.5, 3), PAPER, '', { w: 2 }) + toy(box(5, 34.5, 38, 6.5, 1.8), '#8a5a34') + toy(box(17, 28, 24.5, 9, 3.5), ORANGE) + toy(box(7.5, 28.5, 10, 7.5, 3), PAPER, '', { w: 2 }),
  room_cafeteria: () => rod('M17 15C13 11 21 9 17 4M27 15C23 11 31 9 27 4', '#e8dcc8', 4) + rod('M32 20 43 8', STEEL, 4.6) + toy(oval(23, 23, 19.5, 6), '#d9702f', dot(16, 22.5, 2.4, '#ffd873') + dot(24, 24.5, 2.4, LEAF) + dot(30, 22, 2, '#ffd873')) + toy('M3.5 23C3.5 35 11 42 18 42H28C35 42 42.5 35 42.5 23 40 29 6 29 3.5 23Z', CREAM, fill('M0 32H48V35H0Z', TEAL)) + toy(box(14.5, 40, 17, 5, 2), CREAM),
  room_park: () => toy('M2 40C8 33 16 31.5 24 31.5S40 33 46 40Q46 45 42 45H6Q2 45 2 40Z', LEAF) + rod('M22 38V22M22 29 28.5 23.5', WOOD, 5) + toy('M22 3.5C28.5 1.5 34 5.5 34 10.5 39.5 12 41 18.5 36.5 22 35 27.5 27.5 28.5 23 25.5 17.5 29 9.5 27 8.5 21 3.5 17.5 5.5 10.5 10.5 9.5 11.5 5 17 2 22 3.5Z', GREEN, shine(15, 10.5, 4, 2.4, -30, 0.4)) + rod('M39 41V36', GREEN, 2.6) + toy(burst(1.6, 39, 33.5, 4.6, 2.2, 5), PINK, '', { w: 1.7 }) + dot(39, 33.6, 1.3, '#ffe08a'),
  room_market: () => rod('M8 18V43M40 18V43', WOOD, 4.6) + toy(box(4, 29, 40, 15.5, 2.4), '#b5794a', line('M6 34.5H42M6 39.5H42', INK, 1.4, 0.35)) + toy(oval(14, 27, 4.6), RED) + toy(oval(23.6, 26.6, 5), '#f0a03c') + toy(oval(33.4, 27, 4.6), LEAF) + toy('M7.5 4.5H40.5L45.5 15.5C45.5 20.5 37.4 21 37.2 16 36.6 21.3 28.6 21.3 28 16 27.4 21.3 20.6 21.3 20 16 19.4 21.3 11.4 21.3 10.8 16 10.6 21 2.5 20.5 2.5 15.5Z', PAPER, fill('M14.5 3H19.5L20 22H10.8ZM28.5 3H33.5L37.2 22H28ZM7.5 3 0 18V22H4L10 3Z', RED, 0.95)),
  room_music_hall: () => rod('M17.5 36V10L38.5 5.5V31', IRON, 5) + toy(poly(1.6, 15.2, 6.8, 40.8, 1.4, 40.8, 12, 15.2, 17.4), PLUM, '', { lit: 0.6 }) + put(12.6, 36.6, -18, 1, () => toy(oval(0, 0, 8.2, 6.4), '#a86fd0')) + put(33.6, 31.8, -18, 1, () => toy(oval(0, 0, 8.2, 6.4), '#a86fd0')),
  pencil: () => spin(45, () => toy('M18.5 34H29.5L25.4 44.6Q24 47.5 22.6 44.6Z', '#f3d3a4', fill('M20 41.5H28V49H20Z', INK, 0.85)) + toy(box(18.5, 11, 11, 24.5, 0.8), GOLD, fill('M22 9H26V37H22Z', '#ffe08a', 0.9)) + toy(box(18.5, 7, 11, 6, 0.8), STEEL) + toy(box(18.5, 0.5, 11, 8, 3), PINK), 0.98),
  swap: () => toy(poly(2.4, 14, 3, 26, 16, 18.6, 16, 18.6, 34, 9.4, 34, 9.4, 16, 2, 16), LEAF) + toy(poly(2.4, 34, 45, 46, 32, 38.6, 32, 38.6, 14, 29.4, 14, 29.4, 32, 22, 32), AMBER),
  room_clinic: () => rod('M16 14V7H32V14', '#2c6b4c', 5.6) + toy(box(3.5, 12, 41, 32, 6), '#46a674', fill('M3 12H10V46H3ZM38 12H46V46H38Z', '#2f8258', 0.8)) + toy(cross(24, 28, 10.5, 4), PAPER, '', { w: 2 }),
  room_recycling: () => [0, 120, 240].map((t) => put(24, 26, t, 1, () => toy(poly(1.6, -13, -11.5, -7, -21.5, 4.5, -21.5, 9, -14, 13, -16, 9.5, -3.5, -2.5, -7.5, 2, -10, -0.5, -14.5, -3.5, -14.5, -7.5, -8), t === 120 ? '#4f9a43' : t ? '#6db04a' : '#93cf5c', '', { w: 2.2 }))).join(''),
  room_barracks: () => { const boot = () => toy('M4 5H21V25C24 27 33 27 35 33 36 36 36 38 36 39H4Z', '#7a4c30', fill('M3 4H23V11H3Z', '#a9713f')) + toy(box(2.5, 37.5, 35, 6.5, 2.4), '#3f3036') + line('M14 16H21M14 21H21.5M16 26H25', PAPER, 2); return put(11.8, 0.5, 0, 0.92, boot) + put(0.5, 5, 0, 0.92, boot); },
  room_schoolhouse: () => rod('M12 36 8.5 44M36 36 39.5 44', WOOD, 5) + toy(box(3, 4, 42, 34, 3), WOOD) + toy(box(7.5, 8.5, 33, 25, 1.6), '#3f7a5c', '', { w: 2, lit: 0.1 }) + line('M12.5 27 17.5 15 22.5 27M14.5 23H20.5', PAPER, 2.4) + line('M28.5 14.5V21.5M25 18H32M28 27H36', PAPER, 2.4) + toy(box(26, 35.5, 13, 4.5, 1.6), '#ee8a86', '', { w: 1.9 }),
  // ---- the six places that came last, in the colours they are painted in ----
  room_armory: () => { const long = (flip) => put(24, 25, flip ? 47 : -47, 1.02, () => toy(poly(2.4, -23, -1, -11, -4.6, -3, -3.6, -3, 3, -11, 4.4, -21, 9.6, -23.4, 8), WOOD) + toy(box(-5, -3.8, 17, 6.6, 1.8), flip ? '#8794a1' : '#6f7a83') + toy(box(10, -2.8, 14, 4.2, 1.6), '#4b555e'), flip); return long(true) + long(false) + toy(oval(24, 25.5, 6.6), '#c4443a') + toy(burst(0.8, 24, 25.8, 4.2, 1.9, 5), GOLD, '', { w: 1.1 }); },
  // a gear with a coil of copper at the heart of it
  room_workshop: () => toy(Array.from({ length: 8 }, (_, i) => { const a = (k, q) => `${n2(24 + Math.cos((i * 45 + k) * Math.PI / 180) * q)} ${n2(24 + Math.sin((i * 45 + k) * Math.PI / 180) * q)}`; return `${i ? 'L' : 'M'}${a(-15, 17)}L${a(-10, 23)}L${a(10, 23)}L${a(15, 17)}`; }).join('') + 'Z', '#2f8a62') + toy(oval(24, 24, 12.6), '#e07f42', line(`${oval(24, 24, 9.4)}${oval(24, 24, 6.2)}`, '#8a3f20', 1.5)) + toy(oval(24, 24, 3.6), '#f0dcb4', '', { w: 2 }),
  room_sheriff: () => toy(`${oval(24, 24, 21.5)}${oval(24, 24, 15.5)}`, '#e0a23c', rivets(24, 5.4, 42.6, 24, 24, 42.6, 5.4, 24)) + fill(oval(24, 24, 15), '#34508a') + [0, 1, 2, 3, 4].map((i) => { const a = (-90 + i * 72) * Math.PI / 180; return dot(n2(24 + Math.cos(a) * 17), n2(24.5 + Math.sin(a) * 17), 3.6, INK) + dot(n2(24 + Math.cos(a) * 17), n2(24.5 + Math.sin(a) * 17), 2.4, '#ffe08a'); }).join('') + toy(burst(1.4, 24, 24.5, 17, 7.4, 5), GOLD, '', { lit: 0.7 }) + dot(24, 24.5, 2.6, '#a9702c'),
  room_pool: () => toy('M1.5 33C6 28 11 28 15.5 32S25 36 29.5 32 40 28 46.5 32.5V40Q46.5 46 40 46H8Q1.5 46 1.5 40Z', '#2b9498') + put(24, 20, -10, 1, () => toy(`${oval(0, 0, 18.5, 16.5)}${oval(0, 0.6, 8, 6.6)}`, '#fbf3e0', fill('M-30-8H-7L-4 0-7 8H-30ZM30-8H7L4 0 7 8H30ZM-7-30H7V-5L0-3-7-5ZM-7 30H7V6L0 4-7 6Z', '#e2503c'))) + toy('M1.5 37.5C6 33 11 33 15.5 36.5S25 40.5 29.5 36.5 40 33 46.5 37V41Q46.5 46 40 46H8Q1.5 46 1.5 41Z', '#45b8bc', line('M8 41.5Q12 38.5 16 41.5M27 42.5Q31 39.5 35 42', '#d9f4f0', 1.8)),
  room_orchard: () => toy('M21 24H29V43H21Z', '#f3e7cd', fill('M20 24H30V31H20Z', '#8a5a34')) + toy('M25 2.5C32 0.5 38.5 4.5 39.5 10.5 45.5 13 46.5 21 41.5 25 39 30.5 31 31.5 26 28.5 20.5 32.5 11.5 31 10 25.5 4 22.5 4 14 9.5 11 10.5 4 18 0.5 25 2.5Z', '#5f9f42') + [[17, 11], [29, 9.5], [37, 17], [23.5, 19], [13.5, 21], [32, 24.5]].map(([x, y]) => toy(oval(x, y, 3.7), '#e2503c', '', { w: 1.7, lit: 0.7 })).join('') + rod('M4.5 45 13 20M12.5 45.5 20 22M7 38.5H14.5M9.2 32H16.6', '#d9a45c', 3.2) + toy(oval(37.5, 40.5, 7.5, 5), '#c48a4a') + toy(oval(34.5, 37, 3.4), '#e2503c', '', { w: 1.7 }) + toy(oval(40.5, 37, 3.4), '#f0b53a', '', { w: 1.7 }),
  room_laboratory: () => toy('M6 39.5H42Q44 39.5 44 41.5V45H4V41.5Q4 39.5 6 39.5Z', '#2f8f9a') + rod('M29.5 13.5A15 15 0 0 1 31 39', '#f3ecd8', 7.4) + toy(box(10, 30, 21, 4.8, 1.8), '#2f8f9a') + put(20.5, 17, 24, 1, () => toy(box(-3.6, 7, 7.2, 8, 1.6), '#e0a23c') + toy(box(-6, -9, 12, 17.5, 2.6), '#fbf5e4', fill('M-7-1H7V2.4H-7Z', '#2f8f9a')) + toy(box(-4, -16, 8, 8.4, 1.8), '#e0a23c')) + toy(oval(33, 21, 4.2), '#e0a23c', '', { w: 2 }) + toy(oval(17.6, 29, 4, 1.8), '#7fe0cd', '', { w: 1.6 }),
  room_station: () => rod('M10 45.5 14.5 40M38 45.5 33.5 40', '#8a6a4c', 4) + toy('M7 38.5V15Q7 3.5 18.5 3.5H29.5Q41 3.5 41 15V38.5Q41 42 37.5 42H10.5Q7 42 7 38.5Z', '#c8433a', fill('M6 25H42V31H6Z', '#fbf0d8')) + toy('M12 23V15.5Q12 10 17.5 10H22.3V23Z', '#ffdf96', '', { w: 2, shade: 0.12 }) + toy('M36 23V15.5Q36 10 30.5 10H25.7V23Z', '#ffdf96', '', { w: 2, shade: 0.12 }) + toy(oval(14.5, 34.5, 4), '#ffe9ae', '', { w: 2 }) + toy(oval(33.5, 34.5, 4), '#ffe9ae', '', { w: 2 }) + toy(box(19, 5, 10, 3.4, 1.4), GOLD, '', { w: 1.6 }) + toy(box(20.4, 33, 7.2, 5.4, 1.4), '#5a3036', '', { w: 1.6 }),

  // ---- what a squad wears and carries, as it is seen on them ----
  armor: () => toy(oval(9.5, 17, 7.6, 7), '#a2afba') + toy(oval(38.5, 17, 7.6, 7), '#a2afba') + toy('M13 8Q24 13 35 8Q39.5 9.5 39.5 16 37.5 27 39.5 38 32 44 24 44T8.5 38Q10.5 27 8.5 16 8.5 9.5 13 8Z', '#93a1ad', line('M7 32.5Q24 39.5 41 32.5M7 24.5Q24 31.5 41 24.5M7 16.5Q24 23.5 41 16.5', '#56626e', 2) + line('M8 34.6Q16 38.6 24 38.8M8 26.6Q16 30.4 24 30.8', '#cdd7dd', 1.7) + fill('M13.5 17 24 24.5 34.5 17V23L24 30.5 13.5 23Z', '#f0b93c')) + toy('M12.5 7Q24 13.5 35.5 7 36.5 4 33 3.4 24 7.5 15 3.4 11.5 4 12.5 7Z', '#7f8d9a'),
  plate: () => toy('M11 34H37L40 43Q24 48 8 43Z', '#e3a33c', fill('M6 38H42V40.6H6Z', '#6d4149')) + toy('M13 6Q24 10 35 6 40 9 39.5 17 39 29 35 35.5 24 39.5 13 35.5Q9 29 8.5 17 8 9 13 6Z', '#6d4149') + toy('M16 9.5Q24 12 32 9.5L33.5 23 24 33 14.5 23Z', '#e3a33c', fill('M16.5 14.5 24 20.5 31.5 14.5V20L24 26 16.5 20Z', '#d8452f'), { w: 1.8 }) + [false, true].map((f) => put(f ? 38.6 : 9.4, 15.5, 0, 1, () => toy('M-8.6 7C-9.6-3-4.6-9 1.6-9 6.6-9 8.6-5 8 1Q0 3.4-8.6 7Z', '#ecb04a', line('M-8 3.6Q0-0.4 8-1.8', '#a86f26', 1.4)), f)).join(''),
  bag: () => rod('M10.5 23C10 3 38 3 37.5 23', '#d8a25e', 5) + toy('M4 39.5Q2 21 13.5 18.5H34.5Q46 21 44 39.5 43.6 43.5 39.5 43.5H8.5Q4.4 43.5 4 39.5Z', '#b8663a', fill('M2 38H46V46H2Z', '#8a4a2c', 0.7)) + toy(oval(24, 30.5, 9.4), PAPER, '', { w: 2, shade: 0.12 }) + fill(cross(24, 30.5, 6.4, 2.4), '#3d9a68'),
  bags: () => rod('M17.5 10V6.5Q17.5 4 20 4H28Q30.5 4 30.5 6.5V10', '#8a5433', 4.6) + toy(box(4, 9.5, 40, 35, 5), '#2f9a8e', fill('M3 9H45V15.5H3ZM3 38.5H45V46H3Z', '#e3a33c')) + line('M4.5 16H43.5M4.5 38H43.5', INK, 1.7) + toy(box(9, 12, 6, 6.5, 1.4), '#f3c65e', '', { w: 1.6 }) + toy(box(33, 12, 6, 6.5, 1.4), '#f3c65e', '', { w: 1.6 }) + toy(oval(24, 27.5, 9.6), PAPER, '', { w: 2, shade: 0.12 }) + fill(cross(24, 27.5, 6.6, 2.5), '#3d9a68'),
  dogs: () => { const ear = (f) => put(f ? 40 : 8, 15, 0, 1, () => toy('M7-9C-2-11-8-6-7.6 4-7.4 13-3 18 1.4 15.6 6 13 8 2 8-4Z', '#8a5230'), f); return toy('M24 5.5C35 5.5 40 13 40 22.5 40 29 37 32 36 36 34.5 42 30 45 24 45S13.5 42 12 36C11 32 8 29 8 22.5 8 13 13 5.5 24 5.5Z', '#d99a55', fill('M24 2C27.5 8 27 18 30.5 25 35 33 34 47 24 47S13 33 17.5 25C21 18 20.5 8 24 2Z', '#f8ead0')) + ear(false) + ear(true) + dot(16.8, 21.5, 2.7) + dot(31.2, 21.5, 2.7) + dot(16, 20.6, 0.9, '#fff') + dot(30.4, 20.6, 0.9, '#fff') + toy('M19.6 38C20 44.5 28 44.5 28.4 38Z', '#ee8a86', '', { w: 1.8 }) + line('M24 32V36M16.6 35.5Q20.5 39.6 24 36.4 27.5 39.6 31.4 35.5', INK, 2) + toy(oval(24, 29.4, 4.6, 3.5), '#3b2a30', '', { w: 1.6 }) + shine(22.6, 28.2, 1.4, 0.8, -20); },
  page: () => spin(6, () => toy(poly(1.6, 7, 3, 32, 3, 41, 12, 41, 28, 38, 31, 41.5, 35, 41, 45, 7, 45), '#f6e6bd', line('M12.5 21H35M12.5 27.5H33M12.5 34H26', '#8a6a4c', 2.4)) + toy(poly(1, 32, 3, 41, 12, 32, 12), '#d9bf88', '', { w: 2 }) + toy(burst(1, 17.5, 11.5, 5.4, 2.4, 5), GOLD, '', { w: 1.5 }) + toy(oval(33, 37.5, 6), '#c8433a') + dot(33, 37.5, 2.4, '#8a2a28')),

  // ---- beside the door ----
  turret: () => rod('M24 32 10.5 45M24 32 37.5 45M24 32V45', '#8a7a5a', 4.6) + toy(box(26, 12.5, 21, 5.6, 2), IRON) + toy(box(26, 20.5, 21, 5.6, 2), IRON) + toy(box(42, 11, 4.6, 8.6, 1.4), '#e0a23c', '', { w: 1.8 }) + toy(box(42, 19, 4.6, 8.6, 1.4), '#e0a23c', '', { w: 1.8 }) + toy('M5 25C5 12 12 5.5 20.5 5.5S35 12 35 25Q35 31.5 28 31.5H12Q5 31.5 5 25Z', TEAL, fill('M4 25H36V28.4H4Z', '#e0a23c')) + toy(oval(20, 16.5, 5.4), '#3a2c38', dot(20, 16.5, 3, '#e2503c'), { w: 2 }) + dot(18.8, 15.3, 1, '#ffe0c8'),
  trap: () => rod('M12 30Q19 32 12 34T12 38M36 30Q43 32 36 34T36 38', STEEL, 3.4) + toy(poly(3, 1.5, 45.5, 6, 37.5, 42, 37.5, 46.5, 45.5), '#5f6b75') + toy(poly(3, 2, 28.5, 10, 14, 38, 14, 46, 28.5), '#3a2f33', [-2, 10, 22, 34].map((x) => fill(`M${x + 6} 12H${x + 12}L${x + 8} 31H${x + 0}Z`, '#f3b63c')).join('')) + toy(poly(2, 2, 28, 46, 28, 46, 33, 2, 33), '#8f9aa3') + rod('M24 14V8', IRON, 4) + toy(oval(24, 6.8, 5), '#e2503c', '', { w: 2, lit: 0.75 }),
  bags_sand: () => { const sack = (x, y, c, turn) => put(x, y, turn, 1, () => toy('M-10.5-3.5Q-14-8.5-9.4-8 0-10 9.4-8 14-8.5 10.5-3.5 12.6 0 10.5 3.5 14 8 9.4 7.4 0 9-9.4 7.4-14 8-10.5 3.5-12.6 0-10.5-3.5Z', c, line('M-7-7.5-8.6-3M-7 7-8.6 3', darker(c, 0.35), 1.5) + fill(oval(0, 0, 4.2, 2.6), darker(c, 0.2), 0.45))); return put(24, 24, 0, 1, () => `<g transform="translate(-24 -27)">${sack(12.6, 36.5, '#cfa873', 0) + sack(35.6, 36.5, '#c69c66', 0) + sack(24, 20.5, '#dcb986', -3)}</g>`); },
  watch: () => rod('M12.5 45 17.5 21M35.5 45 30.5 21M14 38 33 29M34 38 15 29', WOOD, 4) + toy(box(7, 25, 34, 6, 1.8), '#c48a4a') + toy(box(9.5, 14.5, 29, 11, 1.6), TEAL, fill('M8 18.6H40V20.4H8Z', INK, 0.4)) + rod('M13 15V9M35 15V9', WOOD, 3.6) + toy('M3.5 11.5 21 2.5Q24 1 27 2.5L44.5 11.5Q44 14 41 13.4H7Q4 14 3.5 11.5Z', '#c8433a') + toy(oval(24, 14.8, 4.2), '#ffd873', '', { w: 2, lit: 0.8 }),
  // round, in two halves, as they stand in the wall
  door_1: () => gate('#e2683a', '#f4d8b0', put(12, 17, -10, 1, () => toy(box(-4.6, -3.6, 9.2, 7.2, 0.8), '#b0a89a', '', { w: 1.5 })) + put(36, 14, 6, 1, () => toy(box(-4, -4.6, 8, 9.2, 0.8), '#4f9a78', '', { w: 1.5 })) + put(12.6, 33, 4, 1, () => toy(box(-4.8, -3, 9.6, 6, 0.8), GOLD, '', { w: 1.5 })) + put(34, 35.6, -14, 1, () => toy(box(-4.4, -3, 8.8, 6, 0.8), '#9a4a30', '', { w: 1.5 }))),
  door_2: () => gate('#d5cdbd', '#dc4c3a', [[9.5, 12], [26.4, 12], [9.5, 31], [26.4, 31]].map(([x, y]) => toy(box(x, y, 12.2, 5.6, 1.4), GOLD, '', { w: 1.5 })).join('') + rivets(12.4, 14.8, 35.8, 14.8, 12.4, 33.8, 35.8, 33.8)),
  door_3: () => gate('#3a8a4c', '#e3a33c', Array.from({ length: 14 }, (_, i) => { const a = (i + 0.5) / 14 * Math.PI * 2, x = n2(24 + Math.cos(a) * 18.4), y = n2(24 + Math.sin(a) * 18.4); return dot(x, y, 2.3) + dot(x, y, 1.5, '#ffd06a'); }).join('') + [11, 37].map((x) => toy(`${oval(x, 24, 4.6)}${oval(x, 24, 2)}`, '#e3a33c', '', { w: 1.4 })).join('') + line('M14.6 12.6A15 15 0 0 1 21 9.6M27 9.6A15 15 0 0 1 33.4 12.6M14.6 35.4A15 15 0 0 0 21 38.4M27 38.4A15 15 0 0 0 33.4 35.4', '#7cc584', 2.2)),
  door_4: () => gate('#3f3640', '#e3a33c', [14, 19, 24, 29, 34].map((x) => dot(x, 10.6, 2.6) + dot(x, 10.6, 1.9, '#ffc48a')).join('') + [[3.4, 15], [31.6, 15], [3.4, 27.6], [31.6, 27.6]].map(([x, y]) => toy(box(x, y, 13, 5.8, 1.8), '#b9c2c6', fill(`M${x + 4.6} ${y - 1}h3.6v8h-3.6Z`, '#e3a33c'), { w: 1.5 })).join('')),

  // ---- how they come: many of them, or a few tough ones ----
  many: () => [[9.6, 17, 0.62, '#4a3a42', 1], [38.4, 17, 0.62, '#5b5140', 2], [24, 25.5, 0.74, '#6b4a3a', 0]].map(([x, y, k, c, i]) => put(x, y, 0, k, () => who(SKIN[i], '#3a3038', c, 'crop', false) + dot(-2.8, -0.4, 1.7) + dot(4.4, -0.4, 1.7) + toy('M-9.8 2.4Q0 0 9.8 2.4 9 11.6 0 12.6-9 11.6-9.8 2.4Z', '#e2742f'))).join(''),
  tough: () => toy('M3 46C2 31 9 26.5 24 26.5S46 31 45 46Z', '#4f5665', fill('M15 26H33L31 38 24 43 17 38Z', '#a3aeb8') + fill('M17.5 32 24 36.5 30.5 32V36L24 40.5 17.5 36Z', '#e2503c')) + toy('M1.5 39C-0.5 28 6 22.5 13 23.5 18.5 24.5 18 31.5 14.5 34Q8.5 35 1.5 39Z', '#bcc7ce') + toy('M46.5 39C48.5 28 42 22.5 35 23.5 29.5 24.5 30 31.5 33.5 34Q39.5 35 46.5 39Z', '#bcc7ce') + toy('M11 23C8.5 8 14 2 24 2S39.5 8 37 23Q36.5 29.5 24 29.5T11 23Z', '#66707d') + toy(box(13.5, 13.4, 21, 7.6, 3.4), '#2a222c', dot(19.6, 17.2, 2, '#ffb24a') + dot(28.4, 17.2, 2, '#ffb24a'), { w: 1.8 }) + toy('M21.8 11.5Q21.4 1.4 24 1.2T26.2 11.5Z', '#bcc7ce', '', { w: 1.6 }),
  room_radio_room: () => waves(AMBER) + mast(STEEL) + toy(oval(24, 15.5, 4.6), RED),
};
for (const [id, make] of Object.entries(GUN)) DRAW[`gear_${id}`] = make;
/** Other names for the same thing. */
const ALSO = {
  room_airlock: 'airlock', bed: 'room_residences', up: 'arrow',
  // what is brought home and the place it makes are one thing
  pool: 'room_pool', orchard: 'room_orchard', laboratory: 'room_laboratory', station: 'room_station',
  pipe: 'gear_pipe_gun', rifles: 'gear_service_rifle', magnetic: 'gear_mag_rifle', autoguns: 'gear_slag_autogun',
  skill_farming: 'room_hydroponics', skill_mechanics: 'wrench', skill_medicine: 'room_clinic', skill_science: 'research', skill_combat: 'sword',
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
