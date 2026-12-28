/**
 * depthgauge.js: the whole silo down the left edge.
 *
 * One bar a level: open ones bright as far as their rooms are lit, sealed ones
 * dim, a mark at the next door, and a frame round what is on the glass, which
 * can be dragged. Quiet unless somebody raises a flag at a level.
 */

import { BAL } from '../config/balance.js';
import { PALETTE } from './canvas.js';
import { withAlpha } from './colour.js';
import { lampsOn, kept } from './lit.js';
import { nextLevel } from '../sim/build.js';

const BAR_H = BAL.render.depthGaugeBarHeight;

/** The share of each open level that has its lamps on, and which door is next. */
const reading = kept((state) => ({
  next: nextLevel(state),
  lit: state.silo.floors.map((floor) => floor.open && floor.slots.filter((id) => id != null && lampsOn(state, state.silo.rooms[id])).length / BAL.silo.slotsPerFloor),
}));

export class DepthGauge {
  constructor(canvas, store, siloRenderer) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.store = store;
    this.silo = siloRenderer;
    this.dpr = 1;
    this.w = 0;
    this.h = 0;
    this.time = 0;
    this.alerts = new Map(); // floor -> {kind, until}
    this._bind();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  get state() {
    return this.store.state;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (dpr === this.dpr && w === this.w && h === this.h) return;
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    if (this.time) this.render(0);
  }

  /**
   * Mark a level for a while. Kinds: 'alert', 'warn', 'good', and 'focus',
   * a short bracket for a place the player asked to be taken to.
   */
  flag(floor, kind = 'alert', ms) {
    const life = ms ?? (kind === 'focus' ? BAL.render.gaugeFocusMs : BAL.render.gaugeFlagMs);
    this.alerts.set(floor, { kind, until: this.time + life, life });
  }

  /** Pixel geometry: the rail always shows the whole shaft, scaled to fit. */
  layout() {
    const total = BAL.silo.totalFloors;
    const pad = 6;
    const usable = this.h - pad * 2;
    const step = Math.max(2, Math.min(BAR_H + 1, usable / total));
    return { pad, step, total, barH: Math.max(1.5, step - 1) };
  }

  floorAtY(y) {
    const { pad, step, total } = this.layout();
    return Math.max(1, Math.min(total, Math.floor((y - pad) / step) + 1));
  }

  /** The same without the rounding, so the silo runs smoothly under a finger dragging. */
  exactFloorAtY(y) {
    const { pad, step, total } = this.layout();
    return Math.max(1, Math.min(total, (y - pad) / step + 1));
  }

  render(dt) {
    const ctx = this.ctx;
    const state = this.state;
    this.time += dt;
    const { pad, step, total, barH } = this.layout();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const round = (fill, x, y, w, h, r) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
    ctx.fillStyle = PALETTE.concreteDeeper;
    ctx.fillRect(0, 0, this.w, this.h);

    const left = 4, barW = this.w - 8, column = step * total;
    // The shaft: a slot in the plate, rounded at both ends, with the rock showing through it.
    round('#120b10', left - 1.5, pad - 2, barW + 3, column + 3, 5);
    ctx.save(); ctx.beginPath(); ctx.roundRect(left, pad - 0.5, barW, column, 4); ctx.clip();
    const { lit, next } = reading(state);
    for (let n = 1; n <= total; n++) {
      const y = pad + (n - 1) * step;
      if (lit[n - 1] === false) { ctx.fillStyle = withAlpha(PALETTE.concrete, n % 2 ? 0.34 : 0.26); ctx.fillRect(left, y, barW, step); continue; }
      ctx.fillStyle = '#7d655a';
      ctx.fillRect(left, y, barW, barH);
      if (lit[n - 1] > 0) { ctx.fillStyle = PALETTE.sodium; ctx.fillRect(left, y, Math.max(2, barW * lit[n - 1]), barH); }
    }
    const shade = ctx.createLinearGradient(left, 0, left + barW, 0);
    shade.addColorStop(0, 'rgba(255,240,210,.16)'); shade.addColorStop(0.3, 'rgba(255,240,210,0)'); shade.addColorStop(1, 'rgba(20,8,20,.35)');
    ctx.fillStyle = shade; ctx.fillRect(left, pad, barW, column);
    ctx.restore();

    // The next door: a small arrow coming in from each side.
    if (next) {
      const y = pad + (next - 0.5) * step;
      ctx.fillStyle = '#ffd9a0'; ctx.beginPath();
      for (const [x, d] of [[0, 1], [this.w, -1]]) { ctx.moveTo(x, y - 3.4); ctx.lineTo(x + d * 5, y); ctx.lineTo(x, y + 3.4); ctx.closePath(); }
      ctx.fill();
    }

    // Where one depth tier gives way to the next.
    ctx.fillStyle = withAlpha(PALETTE.bone, 0.3);
    for (const tier of BAL.silo.tiers) if (tier.from !== 1) ctx.fillRect(2, pad + (tier.from - 1) * step - 0.5, this.w - 4, 1);

    // ---- alerts -------------------------------------------------------------
    for (const [floor, a] of [...this.alerts]) {
      if (a.until < this.time) { this.alerts.delete(floor); continue; }
      const y = pad + (floor - 0.5) * step;
      if (a.kind === 'focus') {
        // A bracket closing on it, fading as it goes.
        const gone = Math.max(0, 1 - (a.until - this.time) / (a.life || 1)), arm = 4 + 5 * (1 - gone), up = step / 2 + 2;
        ctx.strokeStyle = withAlpha(PALETTE.bone, 0.9 * (1 - gone)); ctx.lineWidth = 1.5; ctx.lineCap = 'round';
        ctx.beginPath();
        for (const [x, d] of [[1, 1], [this.w - 1, -1]]) { ctx.moveTo(x + d * arm, y - up); ctx.lineTo(x, y - up); ctx.lineTo(x, y + up); ctx.lineTo(x + d * arm, y + up); }
        ctx.stroke();
        continue;
      }
      const pulse = state.settings.reducedMotion ? 1 : 0.55 + 0.45 * Math.sin(this.time * 0.006);
      round(withAlpha(alertColour(a.kind), pulse), 1, y - 2.5, this.w - 2, 5, 2.5);
      // An arrowhead as well, for anybody who cannot tell the colours apart.
      ctx.fillStyle = alertColour(a.kind); ctx.beginPath(); ctx.moveTo(this.w, y - 5); ctx.lineTo(this.w - 6, y); ctx.lineTo(this.w, y + 5); ctx.fill();
    }

    // ---- what is on the glass -------------------------------------------------
    const range = this.silo.visibleFloorRange();
    const top = pad + (range.from - 1) * step - 1, height = Math.max(10, (range.to - range.from + 1) * step);
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(18,11,16,.7)'; ctx.beginPath(); ctx.roundRect(1.8, top, this.w - 3.6, height, 4.5); ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = '#ffd27a'; ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,150,.13)'; ctx.fill();
  }

  _bind() {
    let dragging = false;
    // On the host, which reaches a thumb's width past the rail (see styles.css).
    const host = this.canvas.parentElement || this.canvas;
    // A finger still down moves the camera at once; a tap glides, so the eye can see which way it went.
    const jump = (e, live) => {
      const rect = this.canvas.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const exact = this.exactFloorAtY(y);
      this.silo.focusFloor(live ? exact : this.floorAtY(y), live, BAL.feel.levelAt);
      host.setAttribute('aria-valuenow', String(Math.round(exact)));
    };
    // A thumb meant for the edge of a room lands here too, so a tap does nothing:
    // the strip has to be dragged before the silo moves.
    let from = 0;
    host.addEventListener('pointerdown', (e) => {
      from = e.clientY;
      host.setPointerCapture?.(e.pointerId);
    });
    host.addEventListener('pointermove', (e) => {
      if (!(e.buttons || e.pointerType === 'touch')) return;
      if (!dragging && Math.abs(e.clientY - from) < BAL.feel.dragAfter) return;
      dragging = true;
      jump(e, true);
    });
    host.addEventListener('pointerup', (e) => {
      dragging = false;
      host.releasePointerCapture?.(e.pointerId);
    });
    host.addEventListener('pointercancel', () => (dragging = false));

    // Keyboard: the gauge is a slider, so arrows move a floor at a time.
    host.addEventListener('keydown', (e) => {
      const cur = Number(host.getAttribute('aria-valuenow') || 1);
      let next = cur;
      if (e.key === 'ArrowDown') next = cur + 1;
      else if (e.key === 'ArrowUp') next = cur - 1;
      else if (e.key === 'PageDown') next = cur + 10;
      else if (e.key === 'PageUp') next = cur - 10;
      else if (e.key === 'Home') next = 1;
      else if (e.key === 'End') next = BAL.silo.totalFloors;
      else return;
      e.preventDefault();
      next = Math.max(1, Math.min(BAL.silo.totalFloors, next));
      host.setAttribute('aria-valuenow', String(next));
      this.silo.focusFloor(next);
    });
  }
}

function alertColour(kind) {
  switch (kind) {
    case 'warn':
      return PALETTE.rust;
    case 'good':
      return PALETTE.verdigris;
    default:
      return PALETTE.sodium;
  }
}

export default DepthGauge;
