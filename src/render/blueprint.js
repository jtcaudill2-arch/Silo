/**
 * blueprint.js: a place as it looks on paper, before it is there: pale lines on
 * blue. Traced once from its picture, wherever one colour meets another.
 */
import * as art from './art.js';

const KEEP = 12, headless = typeof document === 'undefined';
const made = new Map(); // place and finish -> {c, from}, the last used last
const PAPER = [36, 88, 150], LINE = [220, 240, 255];

/** A picture to lay over a storey, or null until there is one. `chalk`: only the lines, for a place that is there already. */
export function blueprint(type, rank = 1, chalk = false) {
  if (headless) return null;
  const p = art.roomPic(type, rank, false, true) || art.standIn(type, rank, false, true);
  if (!p) return null;
  const key = `${type}:${art.finish(rank, type)}:${chalk}`, had = made.get(key);
  if (had?.from === p.bg) return had.c;
  const c = trace(p, chalk);
  made.delete(key); made.set(key, { c, from: p.bg });
  if (made.size > KEEP) made.delete(made.keys().next().value);
  return c;
}

function trace(p, chalk) {
  const w = p.bg.width, h = p.bg.height, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(p.bg, 0, 0);
  if (p.fg) { const k = w / 384; g.drawImage(p.fg, p.at[0] * k, p.at[1] * k, p.at[2] * k, p.at[3] * k); }
  const page = g.getImageData(0, 0, w, h), d = page.data, light = new Float32Array(w * h);
  for (let i = 0; i < light.length; i++) light[i] = d[i * 4] * 0.35 + d[i * 4 + 1] * 0.5 + d[i * 4 + 2] * 0.3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, l = x ? i - 1 : i, r = x < w - 1 ? i + 1 : i, u = y ? i - w : i, b = y < h - 1 ? i + w : i;
    const edge = Math.min(1, Math.max(0, (Math.abs(light[r] - light[l]) + Math.abs(light[b] - light[u]) - 14) / 66)), o = i * 4;
    for (let q = 0; q < 3; q++) d[o + q] = PAPER[q] + (LINE[q] - PAPER[q]) * edge;
    d[o + 3] = chalk ? 255 * edge : 118 + 137 * edge;
  }
  g.putImageData(page, 0, 0);
  return c;
}
