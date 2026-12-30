/**
 * people.js: paints people quickly.
 *
 * person.js draws somebody from scratch. A phone cannot do that for two hundred
 * of them sixty times a second, so the costly parts are kept. Far off, where a
 * person is the size of a fingernail, whole figures in a short loop. Close up,
 * each head and body as a picture, with the limbs drawn live between them.
 */
import { BAL } from '../config/balance.js';
import { drawFigure, drawHead, drawTorsoOf, drawSleeper } from './person.js';

const headless = typeof document === 'undefined';
const R = BAL.render, { wholeUnder: FAR, bytes: KEEP, newAFrame: BUDGET, idleMs: IDLE } = R.people;
const kept = new Map(); // key -> {c, k, at}: one picture of each, at whatever size it was last wanted, and when; the longest unused first
let held = 0;
const drop = (key, { c }) => { held -= c.width * c.height * 4; kept.delete(key); c.width = c.height = 0; }; // its memory back at once: Safari is slow to notice
let nextId = 1;
const ids = new WeakMap();
const idOf = (o) => { let i = ids.get(o); if (!i) ids.set(o, (i = nextId++)); return i; };

let spent = 0, frame = -1, turn = 0, seen = 0;
let now = 0; // how long people have been drawn for. It stands still behind a page, or everybody would have to be made again after it
const TURNS = 3; // a third of the people each frame, so that it is not always the same ones who wait
/** So long a frame for new pictures. When that is up it is whatever there is already, so that nothing catches. */
export function newFrame(time) {
  if (time === frame) return;
  frame = time; spent = 0; turn = (turn + 1) % TURNS;
  const at = performance.now();
  now += Math.min(at - seen, BAL.time.maxFrameMs); seen = at;
  for (const [key, p] of kept) { if (p.at > now - IDLE) break; drop(key, p); } // whoever has gone out of sight, or on to something else
}

/** A picture kept by key: `box` is {ox, oy, w, h} in units, at `k` pixels to the unit. */
function picture(key, box, k, draw) {
  const had = kept.get(key);
  if (had && (Math.abs(had.k / k - 1) < 0.02 || spent >= BUDGET)) { had.at = now; kept.delete(key); kept.set(key, had); return had; }
  const from = performance.now(), c = had?.c || document.createElement('canvas');
  if (had) { held -= c.width * c.height * 4; kept.delete(key); }
  c.width = Math.ceil(box.w * k); c.height = Math.ceil(box.h * k); // which wipes it, too
  const g = c.getContext('2d'); g.scale(k, k); g.translate(box.ox, box.oy); draw(g);
  const made = { c, k, box, at: now, fresh: true };
  kept.set(key, made);
  held += c.width * c.height * 4;
  if (held > KEEP) for (const [old, p] of kept) { if (held < KEEP * 0.85) break; drop(old, p); }
  spent += performance.now() - from;
  return made;
}
function stamp(ctx, p, by = 1) {
  const from = p.fresh ? performance.now() : 0; // it is only really painted when it is first used
  ctx.drawImage(p.c, -p.box.ox * by, -p.box.oy * by, (p.c.width / p.k) * by, (p.c.height / p.k) * by);
  if (p.fresh) { p.fresh = false; spent += performance.now() - from; }
}

/** Pictures of parts are made at steps a fifth apart, so a pinch does not remake them. */
const step = (k) => 1.2 ** Math.ceil(Math.log(k) / Math.log(1.2) - 1e-6);

const HEAD = { ox: 36, oy: 58, w: 72, h: 84 }, TORSO = { ox: 30, oy: 40, w: 60, h: 78 };
/** Head and body for drawFigure, at `k` device pixels to a figure's own unit. */
function partsAt(k) {
  const s = step(k);
  return {
    head(ctx, look, outfit, e, extra) {
      const f = Math.round(e.look * 4) / 4, open = e.blink > 0.6 ? 1 : e.blink > 0.25 ? 0.5 : 0, m = Math.round((e.mouth || 0) * 3) / 3;
      const key = `h${idOf(look)}|${idOf(outfit)}|${f}|${open}|${m}|${e.wince ? 1 : 0}${e.happy ? 1 : 0}${e.angry ? 1 : 0}${e.sad ? 1 : 0}|${extra.bandage ? 1 : 0}${extra.pale ? 1 : 0}${extra.bare ? 1 : 0}`;
      stamp(ctx, picture(key, HEAD, s, (g) => drawHead(g, look, outfit, { ...e, look: f, blink: open, mouth: m }, extra)));
    },
    torso(ctx, outfit, look, face, role) {
      const f = Math.round(face * 4) / 4;
      stamp(ctx, picture(`t${idOf(look)}|${idOf(outfit)}|${f}`, TORSO, s, (g) => drawTorsoOf(g, outfit, look, f, role)));
    },
    /** Anything they carry that looks the same on everybody. */
    part(ctx, key, box, make) { stamp(ctx, picture(`p${key}`, box, s, make)); },
  };
}

/** How long each loop lasts, in seconds, for those with a beat of their own. A walk is timed by the ground it covers. */
const SECONDS = {
  work: 1.26, type: 0.7, hammer: 0.74, tend: 2.86, talk: 2.4, chat: 2.4, fight: 2.1, injured: 1.85, cheer: 1.26, held: 1.57, play: Math.PI / 4, wave: Math.PI / 4,
  sway: 1.5, eat: 2.38, dine: 2.5, strum: 1.5, drum: 0.75, sing: 2.99, dance: 1.5, yawn: 5.7, ask: 0.9, cradle: 4.5, swim: 1.61, splash: 1.11,
};
/** Pictures in a loop: more for whoever is going somewhere. */
const LOOP = 10, STILL = 6, SLOW = new Set(['idle', 'listen', 'read', 'sit', 'carry', 'haul', 'lug', 'cradle']);
/** Room round a figure, in shares of their height: behind, in front, over the head. Most need little. */
const roomFor = (back, front, up) => ({ ox: back * R.personHeight, oy: up * R.personHeight, w: (back + front) * R.personHeight, h: (up + 0.08) * R.personHeight });
const SLIM = roomFor(0.32, 0.46, 1.2), WIDE = roomFor(0.6, 0.62, 1.36);
const REACHES = new Set(['hammer', 'cheer', 'wave', 'stretch', 'hail', 'fight', 'climb', 'ask', 'dance', 'sing', 'held', 'haul', 'strum', 'yawn', 'swim', 'splash', 'flee', 'run', 'rush', 'loot', 'charge']);

/**
 * Somebody, standing at the origin.
 * @param o the same as drawFigure; `phase` 0..1 is where in its stride a walk is
 * @param k device pixels to one world unit
 */
export function paintPerson(ctx, o, k) {
  if (headless) return;
  const size = o.size || 24, x = o.extra || {};
  if (o.action === 'sleep') { paintSleeper(ctx, o, k); return; }
  if (size * k > FAR) { drawFigure(ctx, { ...o, cache: partsAt((size / 100) * k) }); return; }
  const small = o.look.stage === 'baby' || o.look.stage === 'crawler', loop = o.phase == null && SLOW.has(o.action) ? STILL : LOOP, long = SECONDS[o.action] || 4;
  const at = o.phase ?? (o.t || 0) / long + (o.seed || 0) * 0.37, n = Math.floor((((at % 1) + 1) % 1) * loop);
  const like = `f${idOf(o.look)}|${o.role}|${o.action}|${o.gun || ''}|${o.wear || ''}|${o.band || ''}|${o.holds || ''}|${o.sling ? 1 : 0}|${x.bandage ? 1 : 0}${o.shadow === false ? 1 : 0}${o.phase == null ? 1 : 0}|`;
  const u = (n + 0.5) / loop, when = (SECONDS[o.action] ? u : Math.min(u, 1 - u)) * long; // one with no beat of its own goes there and back, so the ends meet
  const box = small || o.gun || o.holds || o.wear === 'bags' || REACHES.has(o.action) ? WIDE : SLIM, W = R.personHeight; // always made at full size, whatever size it is wanted
  let p = kept.has(like + n) || (spent < BUDGET && (o.seed || 0) % TURNS === turn) ? null : nearest(like, n, loop) || (spent < BUDGET ? null : last.get(o.look));
  p ||= picture(like + n, box, k, (g) => drawFigure(g, { ...o, size: W, flip: false, phase: o.phase == null ? undefined : u, t: when, seed: 0, cache: partsAt((W / 100) * k) }));
  if (p.c.width) last.set(o.look, p); else { last.delete(o.look); return; }
  if (o.flip) { ctx.save(); ctx.scale(-1, 1); }
  stamp(ctx, p, size / W);
  if (o.flip) ctx.restore();
}
/** The last picture of each of them: look -> picture. For when there is none yet of what they are doing now. */
const last = new WeakMap();
/** The one there is that is nearest to the one wanted. */
function nearest(like, n, loop) {
  for (let d = 1; d <= loop / 2; d++) { const p = kept.get(like + ((n + d) % loop)) || kept.get(like + ((n - d + loop) % loop)); if (p) return p; }
  return null;
}

function paintSleeper(ctx, o, k) {
  const size = o.size || 24, n = Math.floor((((o.t || 0) * 0.5 + (o.seed || 0) * 0.37) % 1) * 10);
  const x = o.extra || {}, key = `s${idOf(o.look)}|${n}|${(o.seed || 0) % 5}|${o.flip ? 1 : 0}|${x.bandage ? 1 : 0}|${Math.round(size * 2)}`;
  stamp(ctx, picture(key, { ox: size * 0.65, oy: size * 0.62, w: size * 1.3, h: size * 0.72 }, size * k > FAR ? step(k) : k, (g) => drawSleeper(g, { ...o, t: (n + 0.5) / 5 - (o.seed || 0) * 0.74 })));
}
