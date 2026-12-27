/**
 * people.js - paints people quickly.
 *
 * person.js draws somebody from scratch. A phone cannot do that for a hundred of
 * them sixty times a second, so the costly parts are kept: close up, each head
 * and body as a picture with the limbs drawn live between them; far off, where a
 * person is the size of a fingernail, whole figures in a short loop.
 */
import { drawFigure, drawHead, drawTorsoOf, drawSleeper } from './person.js';

const headless = typeof document === 'undefined';
const FAR = 58; // device pixels tall, under which whole figures are kept
const KEEP = 44e6; // bytes of pictures held
const kept = new Map();
let held = 0;
let nextId = 1;
const ids = new WeakMap();
const idOf = (o) => { let i = ids.get(o); if (!i) ids.set(o, (i = nextId++)); return i; };

/** Pictures are made at steps a fifth apart, so a pinch does not remake them. */
const step = (k) => 1.2 ** Math.ceil(Math.log(k) / Math.log(1.2) - 1e-6);

/** A picture kept by key, `w` x `h` units around (ox, oy), at `k` pixels to the unit. */
function picture(key, w, h, ox, oy, k, draw) {
  let c = kept.get(key);
  if (c) { kept.delete(key); kept.set(key, c); return c; }
  c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
  const g = c.getContext('2d'); g.scale(k, k); g.translate(ox, oy); draw(g);
  kept.set(key, c);
  held += c.width * c.height * 4;
  if (held > KEEP) for (const [old, o] of kept) { if (held < KEEP * 0.8) break; held -= o.width * o.height * 4; kept.delete(old); o.width = o.height = 0; }
  return c;
}

/** Head and body for drawFigure, at `k` device pixels to a figure's own unit. */
function partsAt(k) {
  const s = step(k);
  return {
    head(ctx, look, outfit, e, extra) {
      const f = Math.round(e.look * 4) / 4, open = e.blink > 0.6 ? 1 : e.blink > 0.25 ? 0.5 : 0, m = Math.round((e.mouth || 0) * 3) / 3;
      const key = `h${idOf(look)}|${idOf(outfit)}|${f}|${open}|${m}|${e.wince ? 1 : 0}${e.happy ? 1 : 0}${e.angry ? 1 : 0}${e.sad ? 1 : 0}|${extra.sick ? 1 : 0}${extra.bandage ? 1 : 0}${extra.scar ? 1 : 0}${extra.pale ? 1 : 0}${extra.bare ? 1 : 0}|${s.toFixed(3)}`;
      const c = picture(key, 72, 84, 36, 58, s, (g) => drawHead(g, look, outfit, { ...e, look: f, blink: open, mouth: m }, extra));
      ctx.drawImage(c, -36, -58, c.width / s, c.height / s);
    },
    torso(ctx, outfit, look, face, role) {
      const f = Math.round(face * 4) / 4;
      const c = picture(`t${idOf(look)}|${idOf(outfit)}|${f}|${s.toFixed(3)}`, 60, 78, 30, 40, s, (g) => drawTorsoOf(g, outfit, look, f, role));
      ctx.drawImage(c, -30, -40, c.width / s, c.height / s);
    },
  };
}

const LOOP = 10; // pictures in a far-off loop
/** How long each loop lasts, in seconds. A walk is timed by the ground it covers. */
const SECONDS = { work: 1.26, type: 0.7, hammer: 0.74, tend: 2.86, talk: 2.4, fight: 2.1, injured: 1.85, cheer: 1.26, held: 1.57 };

/**
 * Somebody, standing at the origin.
 * @param o the same as drawFigure; `phase` 0..1 is where in its stride a walk is
 * @param k device pixels to one world unit
 */
export function paintPerson(ctx, o, k) {
  if (headless) return;
  const size = o.size || 24;
  if (o.action === 'sleep') { paintSleeper(ctx, o, k); return; }
  if (size * k > FAR) { drawFigure(ctx, { ...o, cache: partsAt((size / 100) * k) }); return; }
  const long = SECONDS[o.action] || 4;
  const at = o.phase ?? (o.t || 0) / long + (o.seed || 0) * 0.37, n = Math.floor((((at % 1) + 1) % 1) * LOOP), s = step(k);
  const x = o.extra || {}, held = o.action === 'fight' || o.action === 'charge' ? o.gun || '' : '';
  const key = `f${idOf(o.look)}|${o.role}|${o.action}|${n}|${held}|${o.kick ? 1 : 0}|${x.sick ? 1 : 0}${x.bandage ? 1 : 0}${x.scar ? 1 : 0}${o.shadow === false ? 1 : 0}${o.phase == null ? 1 : 0}|${Math.round(size * 2)}|${s.toFixed(3)}`;
  const u = (n + 0.5) / LOOP, when = (SECONDS[o.action] ? u : Math.min(u, 1 - u)) * long; // one with no beat of its own goes there and back, so the ends meet
  const w = size * 1.5, h = size * 1.55, up = size * 1.36;
  const c = picture(key, w, h, w / 2, up, s, (g) => drawFigure(g, { ...o, flip: false, phase: o.phase == null ? undefined : u, t: when, seed: 0 }));
  if (o.flip) { ctx.save(); ctx.scale(-1, 1); }
  ctx.drawImage(c, -w / 2, -up, c.width / s, c.height / s);
  if (o.flip) ctx.restore();
}

function paintSleeper(ctx, o, k) {
  const size = o.size || 24, s = step(k), n = Math.floor((((o.t || 0) * 0.5 + (o.seed || 0) * 0.37) % 1) * 16);
  const x = o.extra || {}, key = `s${idOf(o.look)}|${n}|${(o.seed || 0) % 5}|${o.flip ? 1 : 0}|${x.sick ? 1 : 0}${x.bandage ? 1 : 0}${x.scar ? 1 : 0}|${Math.round(size * 2)}|${s.toFixed(3)}`;
  const w = size * 1.5, h = size * 0.75, up = size * 0.62;
  const c = picture(key, w, h, w / 2, up, s, (g) => drawSleeper(g, { ...o, t: (n + 0.5) / 8 - (o.seed || 0) * 0.74 }));
  ctx.drawImage(c, -w / 2, -up, c.width / s, c.height / s);
}
