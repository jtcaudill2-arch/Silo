/** life.js - what moves in a room: lamps, screens, fans, little lights, fire. Drawn over the picture, behind the people. */
import { withAlpha } from './colour.js';

const headless = typeof document === 'undefined';
const glows = new Map();
/** A soft round light, 128 across, bright in the middle. Baked once per colour. */
function halo(colour) {
  if (glows.has(colour)) return glows.get(colour);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, withAlpha(colour, 1)); r.addColorStop(0.25, withAlpha(colour, 0.55)); r.addColorStop(0.6, withAlpha(colour, 0.14)); r.addColorStop(1, withAlpha(colour, 0));
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  glows.set(colour, c); return c;
}
/** Add a pool of light. `ry` squashes it. */
export function shine(ctx, x, y, r, colour, alpha, ry = r) {
  if (headless || alpha <= 0.004) return;
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(halo(colour), x - r, y - ry, r * 2, ry * 2);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
/** A soft puff that covers rather than lights. */
export function puff(ctx, x, y, r, colour, alpha) {
  if (headless || alpha <= 0.004) return;
  ctx.globalAlpha = Math.min(1, alpha); ctx.drawImage(halo(colour), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1;
}

let blades = null;
function fanBlades() {
  if (blades) return blades;
  const c = document.createElement('canvas'); c.width = c.height = 160;
  const g = c.getContext('2d'); g.translate(80, 80);
  for (let i = 0; i < 5; i++) {
    g.save(); g.rotate((i * Math.PI * 2) / 5);
    const m = g.createLinearGradient(0, -70, 34, -40); m.addColorStop(0, '#c9d0cf'); m.addColorStop(1, '#6d767b');
    g.fillStyle = m; g.beginPath(); g.moveTo(6, -10); g.bezierCurveTo(2, -40, 0, -66, 14, -72); g.bezierCurveTo(38, -70, 44, -46, 22, -8); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(43,26,36,.55)'; g.lineWidth = 3; g.stroke(); g.restore();
  }
  const h = g.createRadialGradient(-5, -5, 2, 0, 0, 17); h.addColorStop(0, '#f0c070'); h.addColorStop(1, '#a8642c');
  g.fillStyle = h; g.beginPath(); g.arc(0, 0, 16, 0, 7); g.fill();
  return (blades = c);
}

/**
 * @param marks from the room's picture, in world units from its corner at (x, y)
 * @param t seconds, or 0 to hold still
 * @param k how bright the lamps are, 0..1 and a little over
 * @param baked the glow of the lamps is on the picture already
 */
export function drawLife(ctx, marks, x, y, t, k, seed = 0, baked = false) {
  if (headless) return;
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i], mx = x + m.x, my = y + m.y, own = i * 1.7 + seed;
    switch (m.k) {
      case 'lamp': if (!baked) shine(ctx, mx, my, 9 + (m.r || 3) * 0.9, m.c || '#ffd9a0', (0.30 + 0.05 * Math.sin(t * 2.3 + own)) * k); break;
      case 'screen': shine(ctx, mx, my, (m.r || 4) * 2.2, m.c || '#9fd3b6', (0.20 + 0.07 * Math.sin(t * 6.1 + own) + 0.05 * Math.sin(t * 17 + own * 3)) * k); break;
      case 'fan': {
        const r = (m.r || 6) * 0.94;
        ctx.save(); ctx.translate(mx, my); ctx.rotate(t * (5 + (own % 1) * 2) * Math.min(1, k)); ctx.drawImage(fanBlades(), -r, -r, r * 2, r * 2); ctx.restore(); break;
      }
      case 'blink': if (!t || Math.sin(t * 3.2 + own * 2.1) > 0) { shine(ctx, mx, my, 3.4, m.c || '#ff6a4a', 0.75 * k); ctx.fillStyle = m.c || '#ff6a4a'; ctx.beginPath(); ctx.arc(mx, my, 0.55, 0, 7); ctx.fill(); } break;
      case 'fire': {
        const f = 0.8 + 0.2 * Math.sin(t * 11 + own) + 0.12 * Math.sin(t * 23 + own), r = m.r || 4;
        shine(ctx, mx, my, r * 4.6 * f, '#ff8a3a', 0.34 * k); flames(ctx, mx, my, r, t, own); break;
      }
      case 'drip': case 'steam': case 'bubble': case 'spark': break; // let go as particles by fx.js
    }
  }
}

function flames(ctx, x, y, r, t, own) {
  ctx.globalCompositeOperation = 'lighter';
  for (const [c, w, h, sp] of [['rgba(226,84,30,.55)', 1, 1.7, 7], ['rgba(255,160,50,.6)', 0.68, 1.25, 9], ['rgba(255,232,150,.7)', 0.36, 0.8, 12]]) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - r * w, y + r * 0.7);
    for (const s of [-0.5, 0.15, 0.6]) { const tip = y + r * 0.6 - r * h * (0.75 + 0.35 * Math.sin(t * sp + own + s * 9)); ctx.quadraticCurveTo(x + r * w * (s - 0.35), tip + r * 0.5, x + r * w * s, tip); ctx.quadraticCurveTo(x + r * w * (s + 0.12), tip + r * 0.7, x + r * w * (s + 0.3), y + r * 0.35); }
    ctx.lineTo(x + r * w, y + r * 0.7); ctx.closePath(); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}
export const PARTICLE_MARKS = new Set(['drip', 'steam', 'bubble', 'spark']);
