/**
 * frames.js: what makes one floor of two storeys. Between them there is only a
 * thin deck; round both of them there is one frame, in the colour of the place,
 * and of brass where it is as good as it gets. From the next floor it is parted
 * by a slab of concrete, three times as thick.
 */
import { BAL } from '../config/balance.js';
import { yOf, heightOf } from './decks.js';
import { mix, withAlpha } from './colour.js';
import { shine } from './life.js';
import * as art from './art.js';

const { roomTop: TOP, floorHeight: H, floorWidth: WIDE } = BAL.render, MID = WIDE / 2;
const headless = typeof document === 'undefined';
const box = (ctx, fill, x, y, w, h) => { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); };

/** Between two floors there are six units of slab, and between two storeys only two of deck: what decks.js leaves between the pictures. */
const SLAB = 3, DECK = 1, JAMB = 3;

/** The concrete a floor hangs from, the other half of which is the ground of the floor over it. */
export function drawSlab(ctx, n) {
  const y = yOf(n), up = n > 2 ? SLAB : TOP;
  box(ctx, '#1c1319', 0, y - up, WIDE, up + SLAB);
  box(ctx, '#6d5c52', 0, y - up + 1.2, WIDE, up + SLAB - 2.6);
  box(ctx, '#927f6e', 0, y - up + 1.2, WIDE, 0.8);
}

/** The deck between the two storeys of a floor. `tone`: the colour of the place. */
export function drawDeck(ctx, n, tone, dark) {
  const y = yOf(n) + H, top = mix(tone, dark ? '#20222e' : '#4a3226', dark ? 0.7 : 0.3);
  box(ctx, mix(top, '#1a1016', 0.5), 0, y - DECK, WIDE, DECK * 2);
  box(ctx, mix(top, '#fff2d8', dark ? 0.06 : 0.25), 0, y - DECK, WIDE, 0.9);
  box(ctx, withAlpha('#160c14', 0.4), 0, y + DECK, WIDE, 1.5);
}
/** And where there is nothing on a floor yet: only the beams for it, so that one sees it will be one big place. */
export function drawBeams(ctx, n, dark) {
  const y = yOf(n) + H;
  box(ctx, dark ? '#20222e' : '#857262', 0, y - DECK - 0.6, WIDE, 1.2 + DECK * 2);
  box(ctx, dark ? '#171a24' : '#5d4c42', 0, y - DECK * 0.4, WIDE, DECK * 1.4);
  for (let x = 4; x < WIDE - 6; x += 15) { box(ctx, dark ? '#2a2d3a' : '#a5815a', x, y - 1.5, 10, 2); box(ctx, dark ? '#171a24' : '#76583c', x, y + 0.5, 10, 0.9); }
}

/** One frame round both storeys, in the colour of the place: a lintel over it, a jamb either side from top to bottom, and a sill. */
export function drawFrame(ctx, n, tone, dark = false) {
  const y = yOf(n) + (n > 1 ? SLAB : TOP), end = yOf(n) + heightOf(n) - (n > 1 ? SLAB : TOP), own = mix(tone, dark ? '#20222e' : '#3a2620', dark ? 0.75 : 0.18), edge = mix(own, '#1a1016', 0.55);
  for (const [x, lit, w] of [[0, 0.35, 1], [WIDE - JAMB, 0.15, 1]]) { box(ctx, edge, x, y, JAMB, end - y); box(ctx, own, x + 0.4, y, JAMB - 0.8, end - y); box(ctx, mix(own, '#fff2d8', lit), x + 0.4, y, w, end - y); }
  box(ctx, edge, 0, y - 1.6, WIDE, 3); box(ctx, own, 0, y - 1.6, WIDE, 2.4); box(ctx, mix(own, '#fff2d8', 0.35), 0, y - 1.6, WIDE, 0.8);
  box(ctx, edge, 0, end - 0.6, WIDE, 1.8); box(ctx, mix(own, '#1a1016', 0.25), 0, end - 0.6, WIDE, 1.1);
}

// ------------------------------------------------------------- the brass front ---

/** Where there is anything on it, in world units: from left to right, and from top to bottom. The rest is clear, and as big as the floor, so that is not drawn. */
const RAILS = [[0, 178], [206, WIDE]].flatMap(([a, b]) => [[0, 12], [41, 56], [86, H * 2]].map(([c, d]) => [a, b, c, d])), POSTS = [[0, 13], [171, 178], [206, 213], [WIDE - 13, WIDE]].flatMap(([a, b]) => [[12, 41], [56, 86]].map(([c, d]) => [a, b, c, d]));
/** Which of them goes up when, from 0: the rail along the top, that at the foot, the one between the storeys, and then the posts, those beside the stair first. */
const TURN = [...RAILS.map((_, i) => [0, 2, 1][i % 3]), ...POSTS.map(([a], i) => (a > 13 && a < WIDE - 13 ? 3.6 : 4.6) - (i % 2 ? 0.6 : 0))], LAST = 6;
/** How much of piece i there is at `k` of the way. Rails go outwards from the stair, and posts up from the ground. */
const upAt = (i, k) => { const u = Math.max(0, Math.min(1, k * LAST - TURN[i])); return 1 - (1 - u) ** 2; };
/** Where the ends of those on their way are just now. */
export const frontAt = (k) => [...RAILS, ...POSTS].flatMap(([a, b, c, d], i) => { const u = upAt(i, k), rail = i < RAILS.length; return u > 0 && u < 1 ? [rail ? [a < MID - 30 ? b - (b - a) * u : a + (b - a) * u, (c + d) / 2] : [(a + b) / 2, d - (d - c) * u]] : []; });
/** Round a floor that is as good as it gets. `k`: how much of it is there, bar by bar, while it goes up. False until its picture has come. */
export function drawBrass(ctx, cam, n, dark, k = 1) {
  const name = dark ? 'brass_dark' : 'brass', p = (cam.grid?.whole && art.fitted(name, WIDE, H * 2, cam.grid.k)) || art.pic(name), y = yOf(n);
  if (!p) return false;
  // Each piece begins and ends on a whole dot, or there would be a line of light between two of them.
  const m = ctx.getTransform(), q = p.width / WIDE, atX = (x) => (Math.round(x * m.a + m.e) - m.e) / m.a, atY = (v) => (Math.round((y + v) * m.d + m.f) - m.f) / m.d - y;
  for (const [i, [a, b, c, d]] of [...RAILS, ...POSTS].entries()) {
    const u = k < 1 ? upAt(i, k) : 1, rail = i < RAILS.length, left = rail && a < MID - 30, right = rail && !left;
    if (!u) continue;
    const x0 = Math.max(0, atX(left ? b - (b - a) * u : a)), x1 = Math.min(WIDE, atX(right ? a + (b - a) * u : b)), y0 = Math.max(0, atY(rail ? c : d - (d - c) * u)), y1 = Math.min(H * 2, atY(d));
    if (x1 <= x0 || y1 <= y0) continue;
    ctx.drawImage(p, x0 * q, y0 * q, (x1 - x0) * q, (y1 - y0) * q, x0, y + y0, x1 - x0, y1 - y0);
    const since = k * LAST - TURN[i]; // new, and it shines for a moment
    if (k < 1 && since < 2) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,214,120,${0.55 * (1 - since / 2)})`; ctx.fillRect(x0, y + y0 + (rail ? 2 : 0), x1 - x0, y1 - y0 - (rail ? 4 : 0)); ctx.globalCompositeOperation = 'source-over'; }
  }
  if (k < 1) for (const [x, v] of frontAt(k)) { shine(ctx, x, y + v, 22, '#ffe6a0', 0.9); shine(ctx, x, y + v, 8, '#fffdf0', 1); }
  return true;
}

// -------------------------------------------------------------- the honey lamps ---
/** One over another on a post against the left-hand wall: how far from it, how high the lowest is over the ground, and from one to the next. */
const HONEY = { x: 6.6, low: 8.5, apart: 9.6, most: 7 };
let posts = [];
/** So many of them on their post, in a picture of its own: there may be dozens of them on the glass. */
function postOf(many) {
  if (posts[many]) return posts[many];
  const k = 8, high = many * HONEY.apart + 3, c = (posts[many] = document.createElement('canvas')), g = c.getContext('2d');
  c.width = 10 * k; c.height = high * k; g.scale(k, k);
  const round = (fill, x, y, w, h, r) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  round('#22120f', 0.4, 0, 9.2, high, 3.4); round('#5b3722', 1.3, 0.9, 7.4, high - 1.8, 2.7); round('#3a2118', 2, 1.6, 6, high - 3.2, 2.2);
  for (let i = 0; i < many; i++) {
    const y = high - 1.5 - HONEY.apart * (i + 0.5), glass = g.createRadialGradient(4.3, y - 1.3, 0.3, 5, y, 3.6);
    glass.addColorStop(0, '#fffbe0'); glass.addColorStop(0.35, '#ffe17a'); glass.addColorStop(0.75, '#ffb52e'); glass.addColorStop(1, '#e07f18');
    g.fillStyle = glass; g.beginPath(); g.arc(5, y, 3.3, 0, 7); g.fill();
    g.fillStyle = '#c9924a'; g.fillRect(3.4, y - 4.3, 3.2, 1.3);
  }
  return c;
}
/** One for each different nice place that reaches floor `n`: `many` of them. `k`: how far they have come on, `t` in seconds, 0 for still. */
export function drawHoney(ctx, n, many, k = 1, t = 0) {
  many = Math.min(many, HONEY.most);
  if (headless || k <= 0 || !many) return;
  const end = yOf(n) + heightOf(n) - SLAB - 1.5, high = many * HONEY.apart + 3, beat = t ? 0.9 + 0.1 * Math.sin(t * 1.7 + n) : 1;
  ctx.globalAlpha = k; ctx.drawImage(postOf(many), HONEY.x - 5, end - high, 10, high); ctx.globalAlpha = 1;
  for (let i = 0; i < many; i++) shine(ctx, HONEY.x, end - 1.5 - HONEY.apart * (i + 0.5), 13, '#ffae38', 0.6 * k * beat);
}
