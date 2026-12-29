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

/** What says best which place it is: how far across the level that is, for a picture too narrow to show all of it. */
const FACE = {
  airlock: 97, residences: 48, hydroponics: 68, water_reclaimer: 61, generator_hall: 66, recycling: 64, barracks: 92,
  cafeteria: 72, clinic: 114, schoolhouse: 88, park: 86, market: 106, music_hall: 98, radio_room: 97, empty: 70,
};

/** A level: all of it if the box is as long and thin as a level is, and otherwise its best part, from the floor up. */
export function roomPicture(type, { w = 160, h = 110, level = 1, dark = false, cls = '' } = {}) {
  return canvas(w, h, cls, (ctx) => {
    const whole = art.roomPic(type, level, dark), p = whole || art.standIn(type, level, dark, false), { floorWidth: WIDE, roomHeight: HIGH } = BAL.render;
    if (!p) { ctx.fillStyle = '#2c2429'; ctx.fillRect(0, 0, w, h); return false; }
    const k = Math.max(w / WIDE, h / HIGH); // css pixels to a world unit
    ctx.save(); ctx.translate(Math.min(0, Math.max(w - WIDE * k, w / 2 - (FACE[type] ?? WIDE / 2) * k)), h - HIGH * k); ctx.scale(k, k);
    ctx.drawImage(p.bg, 0, 0, WIDE, HIGH);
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
