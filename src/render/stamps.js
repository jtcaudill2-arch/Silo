/**
 * stamps.js: names, figures and faces that look the same every frame. Each is
 * painted once, in css pixels, and stamped from then on: lettering is slow to
 * set and a screenful of floors has a great deal of it.
 */
import { drawIcon } from '../ui/icons.js';

const MOST = 320;
const made = new Map(); // key -> {c, w, h, whole}
const headless = typeof document === 'undefined';
let scratch = null;

export const wordsWide = (font, text) => {
  scratch ??= document.createElement('canvas').getContext('2d');
  scratch.font = font;
  return scratch.measureText(text).width;
};

/**
 * The stamp called `key`. The first time, `make()` gives [w, h, paint], and
 * `paint(ctx, icon)` draws it at 0, 0. An icon takes a moment to arrive, so it
 * is painted again until they are all there.
 */
export function stamp(key, dpr, make) {
  if (headless) return null;
  const id = `${key}|${dpr}`;
  let s = made.get(id);
  if (s?.whole) return s;
  if (!s) {
    if (made.size >= MOST) for (const k of made.keys()) { made.delete(k); if (made.size < MOST * 0.8) break; }
    const [w, h, paint] = make(), c = document.createElement('canvas');
    c.width = Math.ceil(w * dpr) + 2; c.height = Math.ceil(h * dpr) + 2; // room for the soft edge
    s = { c, w, h, paint, whole: false, dpr };
    made.set(id, s);
  }
  const g = s.c.getContext('2d');
  s.whole = true;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, s.c.width, s.c.height); g.setTransform(dpr, 0, 0, dpr, 1, 1);
  s.paint(g, (name, x, y, size) => { if (!drawIcon(g, name, x, y, size)) s.whole = false; });
  return s;
}

/** Put one down with its top left at x, y in css pixels, on whole dots so it stays sharp. `size` grows it about its middle. */
export function put(ctx, s, x, y, alpha = 1, size = 1) {
  if (!s || alpha <= 0.01) return;
  const { dpr } = s;
  ctx.globalAlpha = alpha;
  if (size === 1) ctx.drawImage(s.c, (Math.round(x * dpr) - 1) / dpr, (Math.round(y * dpr) - 1) / dpr, s.c.width / dpr, s.c.height / dpr);
  else { const w = (s.c.width / dpr) * size, h = (s.c.height / dpr) * size; ctx.drawImage(s.c, x + s.w / 2 - w / 2, y + s.h / 2 - h / 2, w, h); }
  ctx.globalAlpha = 1;
}

/** The lettering arrived after some of them were painted. */
const forgetStamps = () => made.clear();
if (!headless) document.fonts?.addEventListener?.('loadingdone', forgetStamps);
