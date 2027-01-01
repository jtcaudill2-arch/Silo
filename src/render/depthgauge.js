/**
 * depthgauge.js: the strip down the left edge, a map of the whole silo.
 *
 * Every open floor is a bar in the colour of what is on it; the sealed ones are
 * squeezed together underneath, to show how far down it goes. The floors on the
 * glass are framed. A red dot is something that wants looking at, and a gold tick
 * a place that could be a level better now. A tap goes
 * there; a thumb that moves takes the silo with it, and `cam.thumb` says where
 * it has got to, in words, beside it (signs.js).
 */

import { BAL } from '../config/balance.js';
import { withAlpha, mix } from './colour.js';
import { said, SHUT } from './said.js';
import { lastOpenFloor } from './floors.js';
import { arrowsNow } from './tags.js';
import { floorAt, yOf, heightOf } from './decks.js';

const G = BAL.render.gauge, TOTAL = BAL.silo.totalFloors, INK = '#120b10', BONE = '#efe2c4', RED = '#ff4b33', GOLD = '#ffcf54';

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
    this.map = null; // {pad, open, step, rest}: see layout
    this.page = null; // the floors, painted once for each change to the silo
    this.asked = new Map(); // floor -> until when it is marked
    this._bind();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  get state() {
    return this.store.state;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (dpr === this.dpr && w === this.w && h === this.h) return;
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.map = this.page = null;
    if (this.time) this.render(0);
  }

  /** Open floors get as much of the strip as there is, up to `most` each, and the sealed ones what is left. It glides when more are opened. */
  layout(dt = 0) {
    const open = Math.max(1, lastOpenFloor(this.state)), pad = G.pad, room = this.h - pad * 2, shut = TOTAL - open;
    const step = Math.min(G.most, (room - shut * G.least) / open), k = this.map && !this.state.settings.reducedMotion ? 1 - Math.exp(-dt / G.easeMs) : 1;
    const was = this.map || { step, open };
    const s = Math.abs(step - was.step) < 0.01 ? step : was.step + (step - was.step) * k, o = Math.abs(open - was.open) < 0.02 ? open : was.open + (open - was.open) * k;
    if (!this.map || s !== was.step || o !== was.open) this.page = null;
    return (this.map = { pad, step: s, open: o, rest: Math.max(G.least, (room - s * o) / Math.max(1, TOTAL - o)) });
  }

  /** How far down the strip the top of floor n is. n may be between two. */
  yOf(n) {
    const { pad, step, open, rest } = this.map || this.layout(), above = n - 1;
    return pad + Math.min(above, open) * step + Math.max(0, above - open) * rest;
  }

  /** The other way about, without rounding, so the silo runs smoothly under a thumb. */
  exactFloorAtY(y) {
    const { pad, step, open, rest } = this.map || this.layout(), d = y - pad, n = d <= open * step ? d / step : open + (d - open * step) / rest;
    return Math.max(1, Math.min(TOTAL + 0.99, n + 1));
  }
  floorAtY(y) { return Math.floor(this.exactFloorAtY(y)); }

  render(dt) {
    const { ctx, state } = this;
    this.time += dt;
    this.layout(dt);
    const all = said(state);
    if (this.page?.all !== all) this.page = { all, c: this.paint(all, this.page?.c) };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.page.c, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawAsked(ctx);
    this.drawWindow(ctx);
    if (this.silo._plan) this.drawPlan(ctx, this.silo._plan);
    else { this.drawRaise(ctx, state); this.drawWrong(ctx, state, all); }
  }

  /** The floors themselves. */
  paint(all, page = document.createElement('canvas')) {
    page.width = this.canvas.width; page.height = this.canvas.height;
    const g = page.getContext('2d'), x = G.side, w = this.w - G.side * 2, end = this.yOf(TOTAL + 1);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = '#1d1218'; g.fillRect(0, 0, this.w, this.h);
    const round = (fill, y, h, r, inset = 0) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x + inset, y, w - inset * 2, h, r); g.fill(); };
    round(INK, G.pad - 2, end - G.pad + 4, 5, -1.5);
    g.save(); g.beginPath(); g.roundRect(x, G.pad, w, end - G.pad, 4); g.clip();
    for (const one of all) {
      const y = this.yOf(one.n), h = this.yOf(one.n + 1) - y, gap = h > 5 ? 1 : h > 3 ? 0.6 : 0;
      if (one.shut) { g.fillStyle = one.name ? withAlpha(one.colour, 0.45) : withAlpha(SHUT, one.n % 2 ? 0.5 : 0.36); g.fillRect(x, y, w, h + 0.3); continue; }
      const tone = one.unlit ? mix(one.colour, '#140d18', 0.72) : one.colour;
      g.fillStyle = tone; g.fillRect(x, y, w, h - gap);
      if (h > 4) { g.fillStyle = 'rgba(255,248,226,.26)'; g.fillRect(x, y, w, Math.min(1.6, h * 0.2)); g.fillStyle = 'rgba(30,12,20,.26)'; g.fillRect(x, y + h - gap - Math.min(1.8, h * 0.22), w, Math.min(1.8, h * 0.22)); }
      if (one.empty && h > 5) { g.fillStyle = 'rgba(28,18,24,.62)'; g.fillRect(x + 1.2, y + 1.2, w - 2.4, h - gap - 2.4); g.fillStyle = '#ffc45e'; const c = x + w / 2, m = y + (h - gap) / 2, a = Math.min(3, h * 0.26); g.fillRect(c - a, m - 0.7, a * 2, 1.4); g.fillRect(c - 0.7, m - a, 1.4, a * 2); }
      if (one.busy) { g.fillStyle = 'rgba(26,14,20,.5)'; for (let sx = x - h; sx < x + w; sx += 7) { g.beginPath(); g.moveTo(sx, y + h); g.lineTo(sx + h, y); g.lineTo(sx + h + 3.2, y); g.lineTo(sx + 3.2, y + h); g.fill(); } }
    }
    const shade = g.createLinearGradient(x, 0, x + w, 0);
    shade.addColorStop(0, 'rgba(255,240,210,.18)'); shade.addColorStop(0.35, 'rgba(255,240,210,0)'); shade.addColorStop(1, 'rgba(20,8,20,.3)');
    g.fillStyle = shade; g.fillRect(x, G.pad, w, end - G.pad);
    g.restore();
    return page;
  }

  /** One dot for each run of floors with something wrong, so that ten dark ones are one mark and not a mess. */
  drawWrong(ctx, state, all) {
    const beat = state.settings.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 0.005), x = this.w - G.dot - 0.5;
    for (let i = 0; i < all.length; i++) {
      if (!all[i].wrong) continue;
      let j = i;
      while (all[j + 1]?.wrong) j++;
      const a = (this.yOf(i + 1) + this.yOf(i + 2)) / 2, b = (this.yOf(j + 1) + this.yOf(j + 2)) / 2;
      const pill = (fill, r) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x - r, a - r, r * 2, b - a + r * 2, r); ctx.fill(); };
      pill(withAlpha(RED, 0.16 + 0.2 * beat), G.dot + 2.4); pill(INK, G.dot + 1.2); pill(RED, G.dot); pill('#ffd2c4', G.dot * 0.36);
      i = j;
    }
  }

  /** An arrow up for each one that is on the silo: they are as often off the glass as on it. One that a bar is waiting for breathes. */
  drawRaise(ctx, state) {
    const beat = state.settings.reducedMotion ? 1 : 0.5 + 0.5 * Math.sin(this.time * 0.005), x = G.side + 6;
    for (const { floor, need } of arrowsNow(state, this.silo)) {
      const y = (this.yOf(floor) + this.yOf(floor + 1)) / 2;
      const tick = (fill, r) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.7); ctx.lineTo(x - r, y + r * 0.7); ctx.closePath(); ctx.fill(); };
      if (need) { ctx.fillStyle = withAlpha(GOLD, 0.15 + 0.3 * beat); ctx.beginPath(); ctx.arc(x, y, 8.5, 0, 7); ctx.fill(); }
      tick(INK, 7.4); tick(GOLD, 4.9);
    }
  }

  /** What is being planned, and every Homes it would change, seen from here. */
  drawPlan(ctx, { k, y, marks }) {
    const top = this.yOf(y), high = Math.max(5, this.yOf(y + 1) - top);
    ctx.globalAlpha = k;
    ctx.lineWidth = 4.6; ctx.strokeStyle = INK; ctx.beginPath(); ctx.roundRect(2, top, this.w - 4, high, 2.5); ctx.stroke();
    ctx.lineWidth = 2.2; ctx.strokeStyle = '#a9dcff'; ctx.stroke();
    for (const [n, m] of marks) {
      const at = (this.yOf(n) + this.yOf(n + 1)) / 2;
      for (const [r, fill] of [[G.dot + 1.2, INK], [G.dot, m.kind === 'heart' ? '#ff9c8c' : RED]]) { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(this.w / 2, at, r * m.v, 0, 7); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }

  /** A bracket closing on a floor the player asked to be taken to, fading as it goes. */
  drawAsked(ctx) {
    for (const [floor, until] of [...this.asked]) {
      if (until < this.time) { this.asked.delete(floor); continue; }
      const y = (this.yOf(floor) + this.yOf(floor + 1)) / 2, left = (until - this.time) / BAL.render.gaugeFocusMs, arm = 4 + 5 * left, up = this.map.step / 2 + 2;
      ctx.strokeStyle = withAlpha(BONE, 0.9 * left); ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.beginPath();
      for (const [x, d] of [[1, 1], [this.w - 1, -1]]) { ctx.moveTo(x + d * arm, y - up); ctx.lineTo(x, y - up); ctx.lineTo(x, y + up); ctx.lineTo(x + d * arm, y + up); }
      ctx.stroke();
    }
  }

  /** What is on the glass. */
  drawWindow(ctx) {
    const cam = this.silo, at = (y) => { const n = floorAt(Math.max(0, y)); return n + (Math.max(0, y) - yOf(n)) / heightOf(n); }, a = at(cam.camY), b = Math.max(a + 0.5, at(cam.camY + cam.viewWorldH()));
    const top = this.yOf(a) - 1.5, high = Math.max(12, this.yOf(Math.min(TOTAL + 1, b)) - top + 1.5);
    ctx.fillStyle = 'rgba(255,238,200,.16)'; ctx.beginPath(); ctx.roundRect(1.8, top, this.w - 3.6, high, 5); ctx.fill();
    ctx.lineWidth = 4.4; ctx.strokeStyle = 'rgba(18,11,16,.85)'; ctx.stroke();
    ctx.lineWidth = 2.2; ctx.strokeStyle = '#fff1cf'; ctx.stroke();
  }

  _bind() {
    const host = this.canvas.parentElement || this.canvas; // it reaches a little past the strip: see ui.css
    let down = null; // {y, dragging}
    const at = (e) => e.clientY - this.canvas.getBoundingClientRect().top;
    const say = (n) => host.setAttribute('aria-valuenow', String(n));
    const follow = (e) => {
      const y = at(e), exact = this.exactFloorAtY(y), n = Math.min(this.state.silo.digging?.floor || lastOpenFloor(this.state), Math.floor(exact));
      this.silo.focusFloor(exact - 0.5, true, 0.5);
      this.silo.thumb = { y, n };
      say(n);
    };
    const over = () => { down = null; this.silo.thumb = null; };
    host.addEventListener('pointerdown', (e) => { down = { y: e.clientY, dragging: false }; host.setPointerCapture?.(e.pointerId); });
    host.addEventListener('pointermove', (e) => {
      if (!down || (!down.dragging && Math.abs(e.clientY - down.y) < BAL.feel.dragAfter)) return;
      down.dragging = true;
      follow(e);
    });
    host.addEventListener('pointerup', (e) => {
      if (down && !down.dragging) { // a tap glides there, so the eye can see which way it went
        const n = this.floorAtY(at(e));
        this.silo.focusFloor(n, false, 0.5); this.asked.set(n, this.time + BAL.render.gaugeFocusMs); say(n);
      }
      over();
      host.releasePointerCapture?.(e.pointerId);
    });
    host.addEventListener('pointercancel', over);

    // From a keyboard it is a slider: arrows go a floor at a time.
    const STEPS = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5, Home: -TOTAL, End: TOTAL };
    host.addEventListener('keydown', (e) => {
      if (!STEPS[e.key]) return;
      e.preventDefault();
      const next = Math.max(1, Math.min(TOTAL, Number(host.getAttribute('aria-valuenow') || 1) + STEPS[e.key]));
      say(next);
      this.silo.focusFloor(next);
    });
  }
}
