/**
 * pictures.js - the silo's own pictures, for the menus.
 *
 * Each returns a canvas sized for the screen it is on. A picture that has not
 * arrived yet draws itself in when it does. All are decorative: whatever they
 * show is also said in words beside them.
 */
import { BAL } from '../config/balance.js';
import * as art from '../render/art.js';
import { drawFigure } from '../render/person.js';
import { drawCreature, CREATURES } from '../render/creatures.js';
import { lookOf } from '../render/look.js';

const dpr = () => Math.min(3, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);

/**
 * A canvas `w` x `h` CSS pixels. `draw(ctx, w, h)` says false until it has the
 * pictures it wants, and is called again as they arrive. Until then the canvas
 * is marked `data-part`, and once it has left the page it stops asking.
 */
export function canvas(w, h, cls, draw) {
  const c = document.createElement('canvas'), k = dpr();
  c.width = Math.round(w * k); c.height = Math.round(h * k); c.style.width = `${w}px`; c.style.height = `${h}px`;
  c.className = cls || ''; c.setAttribute('aria-hidden', 'true');
  const ctx = c.getContext('2d');
  const go = () => {
    if (!ctx) return true; // no page to draw on
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, w, h); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    return draw(ctx, w, h) !== false;
  };
  if (!go()) {
    let hung = false;
    c.dataset.part = '1';
    const off = art.onArt(() => {
      hung ||= c.isConnected;
      if (hung && !c.isConnected) { off(); return; }
      if (go()) { off(); delete c.dataset.part; }
    });
  }
  return c;
}

/** Draw `img` to cover the box, keeping its shape. */
function cover(ctx, img, w, h, fx = 0.5, fy = 0.5) {
  const k = Math.max(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k;
  ctx.drawImage(img, (w - dw) * fx, (h - dh) * fy, dw, dh);
}

/** The inside of a room. `crew` is a list of {look, role} to stand at its posts. */
export function roomPicture(type, { w = 160, h = 110, width = 1, level = 1, dark = false, cls = '', crew = [] } = {}) {
  return canvas(w, h, cls, (ctx) => {
    const whole = art.roomPic(type, width, level, dark), p = whole || art.standIn(type, width, level, dark, false);
    if (!p) { ctx.fillStyle = '#2c2429'; ctx.fillRect(0, 0, w, h); return false; }
    // With a crew in it, crop from the left, where the posts start, and always from the floor up.
    const fx = crew.length ? 0 : 0.5, high = BAL.render.roomHeight, wide = (p.bg.width / p.bg.height) * high;
    cover(ctx, p.bg, w, h, fx, 1);
    const k = Math.max(w / wide, h / high); // css pixels to a world unit
    ctx.save(); ctx.translate((w - wide * k) * fx, h - high * k); ctx.scale(k, k);
    p.marks.filter((m) => m.k === 'post').slice(0, crew.length).forEach((m, i) => {
      ctx.save(); ctx.translate(m.x, m.y); drawFigure(ctx, { ...crew[i], action: m.a, flip: !!m.f, t: 1 + i, seed: i, size: 24 * m.s }); ctx.restore();
    });
    if (p.fg) ctx.drawImage(p.fg, ...p.at);
    ctx.restore();
    return !!whole;
  });
}

/** One enemy: a creature, or a person dressed as whoever they fight for. */
export function threatPicture(kind, { size = 64, seed = 1, flip = false, cls = '' } = {}) {
  return canvas(size, size, cls, (ctx) => {
    ctx.translate(size / 2, size * 0.94);
    if (CREATURES[kind]) { const { w, h } = CREATURES[kind]; drawCreature(ctx, kind, { size: (size * 0.86) / Math.max(w, h, 1), seed, t: seed, flip }); }
    else drawFigure(ctx, { look: lookOf({ portraitSeed: seed * 7919, age: 32, gender: seed % 2 ? 'f' : 'm' }), role: kind, action: 'idle', t: seed, seed, size: size * 0.86, flip });
  });
}
