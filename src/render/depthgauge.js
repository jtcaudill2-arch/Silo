/**
 * depthgauge.js - the whole silo down the left edge.
 *
 * One bar a floor: open floors lit as far as their rooms are, rock dark, and a
 * bright frame round what is on the glass, which can be dragged. Alerts pulse
 * at their floor.
 *
 * It is navigation, minimap and alarm panel in one object. Everything else in
 * the UI stays quiet so this can be loud.
 */

import { BAL } from '../config/balance.js';
import { PALETTE } from './canvas.js';
import { withAlpha } from './colour.js';
import { isLit } from './lit.js';

const BAR_H = BAL.render.depthGaugeBarHeight;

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
   * Flash a tick at a floor. Kinds: warn, rad, good, alert, focus.
   *
   * `focus` is the one the player asked for rather than one the silo raised:
   * it fires when a tap on a line of text — an alert, a log entry, a standing
   * order, a room in the resource breakdown — sends the camera somewhere. The
   * cross-section eases toward the floor over several frames, and without a
   * mark on the rail there is nothing to tell you where in a hundred and
   * forty-four floors you have just been sent. It is drawn as a bracket rather than a wash, and
   * it is deliberately short: it is a pointer, not a warning.
   */
  flag(floor, kind = 'alert', ms) {
    const life = ms ?? (kind === 'focus' ? BAL.legibility.gaugeFocusMs : 9000);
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

  /**
   * The same thing without the snap, for dragging.
   *
   * The gauge is 144 floors in about 590 pixels — four pixels a floor — so
   * rounding to a whole floor while the finger is still down means the silo
   * lurches a floor at a time under a gesture that is moving smoothly. The
   * integer is right for a tap, for the arrow keys and for the aria value; it
   * is wrong for the thing following your thumb.
   */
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
    for (let n = 1; n <= total; n++) {
      const floor = state.silo.floors[n - 1], y = pad + (n - 1) * step;
      if (!floor || !floor.excavated) { ctx.fillStyle = withAlpha(PALETTE.concrete, n % 2 ? 0.34 : 0.26); ctx.fillRect(left, y, barW, step); continue; }
      const { filled, running } = floorOccupancy(state, floor);
      ctx.fillStyle = filled === 0 ? PALETTE.concrete : '#6a5650';
      ctx.fillRect(left, y, barW, barH);
      // Rooms with the lights on, out of the whole width of the level.
      if (running > 0) { ctx.fillStyle = PALETTE.sodium; ctx.fillRect(left, y, Math.max(2, barW * (running / BAL.silo.slotsPerFloor)), barH); }
    }
    const shade = ctx.createLinearGradient(left, 0, left + barW, 0);
    shade.addColorStop(0, 'rgba(255,240,210,.16)'); shade.addColorStop(0.3, 'rgba(255,240,210,0)'); shade.addColorStop(1, 'rgba(20,8,20,.35)');
    ctx.fillStyle = shade; ctx.fillRect(left, pad, barW, column);
    ctx.restore();

    // Where one depth tier gives way to the next.
    ctx.fillStyle = withAlpha(PALETTE.bone, 0.3);
    for (const tier of BAL.silo.tiers) if (tier.from !== 1) ctx.fillRect(2, pad + (tier.from - 1) * step - 0.5, this.w - 4, 1);

    // ---- alerts -------------------------------------------------------------
    for (const [floor, a] of [...this.alerts]) {
      if (a.until < this.time) { this.alerts.delete(floor); continue; }
      const y = pad + (floor - 0.5) * step;
      if (a.kind === 'focus') {
        // A bracket closing on the floor you were just sent to, fading as it
        // goes. Never a wash: a wash reads as an alarm, and this is a pointer.
        const gone = Math.max(0, 1 - (a.until - this.time) / (a.life || 1)), arm = 4 + 5 * (1 - gone), up = step / 2 + 2;
        ctx.strokeStyle = withAlpha(PALETTE.bone, 0.9 * (1 - gone)); ctx.lineWidth = 1.5; ctx.lineCap = 'round';
        ctx.beginPath();
        for (const [x, d] of [[1, 1], [this.w - 1, -1]]) { ctx.moveTo(x + d * arm, y - up); ctx.lineTo(x, y - up); ctx.lineTo(x, y + up); ctx.lineTo(x + d * arm, y + up); }
        ctx.stroke();
        continue;
      }
      const pulse = state.settings.reducedMotion ? 1 : 0.55 + 0.45 * Math.sin(this.time * 0.006);
      round(withAlpha(alertColour(a.kind), pulse), 1, y - 2.5, this.w - 2, 5, 2.5);
      // An arrowhead on the edge, so the alert survives a colourblind read.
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
    /**
     * `live` is a finger still on the glass: the camera goes exactly where the
     * gauge says, immediately and unrounded. A tap is the other case — there
     * the eased glide is the point, because the eye needs to see which way it
     * travelled to keep its bearings over a hundred and forty-four floors.
     */
    const jump = (e, live) => {
      const rect = this.canvas.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const exact = this.exactFloorAtY(y);
      this.silo.focusFloor(live ? exact : this.floorAtY(y), live);
      host.setAttribute('aria-valuenow', String(Math.round(exact)));
    };
    host.addEventListener('pointerdown', (e) => {
      dragging = true;
      host.setPointerCapture?.(e.pointerId);
      jump(e, true);
    });
    host.addEventListener('pointermove', (e) => dragging && jump(e, true));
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

function floorOccupancy(state, floor) {
  let filled = 0;
  let running = 0;
  const counted = new Set();
  for (const id of floor.slots) {
    if (id == null) continue;
    filled++;
    if (counted.has(id)) continue;
    counted.add(id);
    const room = state.silo.rooms[id];
    if (room && isLit(state, room)) running += room.width;
  }
  return { filled, running };
}

function alertColour(kind) {
  switch (kind) {
    case 'warn':
      return PALETTE.rust;
    case 'rad':
      return PALETTE.toxin;
    case 'good':
      return PALETTE.verdigris;
    default:
      return PALETTE.sodium;
  }
}

export default DepthGauge;
