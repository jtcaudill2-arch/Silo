/**
 * canvas.js: the camera, the fingers on the glass, and what is drawn in what order.
 *
 * The silo is a side-on cutaway. World measures are fixed (a bay is SLOT_W
 * wide, a level FLOOR_H tall) and the camera scales them to the glass, so
 * nothing further down has to think about the size of the screen.
 *
 * Back to front: sky, rock, rooms, people, the fronts of rooms, the stair and
 * whoever is on it, light and dust, signs. Nothing off the glass is drawn.
 *
 * What the rest of the game uses:
 *   focusRoom(room), focusFloor(n), frameLit(), toggleView()   move the camera
 *   point(target or null), pointed     show the player one place
 *   float(roomId, text, tone)          a few words rising off a room
 *   carry, covered, blackout, lightFloor(n), reset()
 *   onTap(hit), onSign(sign), onLift(person), onDrop(id, hit, moved)
 *   onRestored(room, def), onHarvest(), onZoom(zoom)           set by the screen
 */

import { BAL } from '../config/balance.js';
import { drawSilo, drawFloorLabel, drawBerths, drawBlackout, lastOpenFloor, stairLeft } from './floors.js';
import { drawCitizens, citizensInView, personAt, stepComings } from './citizens.js';
import { joined, happened, drawMoments } from './comings.js';
import * as scene from './scene.js';
import * as fx from './fx.js';
import { signsInView, drawSigns, drawPoint, signAt, drawCarry, canCarry, isClose, crowdOn } from './signs.js';
import { isLit, lampsOn } from './lit.js';
import { getRoom } from '../data/rooms.js';
import { on } from '../core/events.js';

export const SLOT_W = BAL.render.slotWidth;
export const FLOOR_H = BAL.render.floorHeight;
export const SLOTS = BAL.silo.slotsPerFloor;
export const WORLD_W = SLOT_W * SLOTS;

export class SiloRenderer {
  constructor(canvas, store) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.store = store;
    this.dpr = 1;
    this.sharpest = 3; // dots to the point; see keepUp
    this.pace = { n: -BAL.render.slowFrameWindow, ms: 0 }; // the first while is spent loading, and says nothing
    this.w = 0;
    this.h = 0;
    this.scale = 1;
    this.fitScale = 1;
    this.zoom = 1;

    // World units down from the top of level 1.
    this.camY = 0;
    this.targetY = 0;
    this.fling = 0; // world units per ms of coast left after a flick
    this.time = 0; // real milliseconds, for lamps and signs
    this.worldTime = 0; // the silo's own, for people: they hurry when the clock does
    this.drawn = 0;

    this.camX = WORLD_W / 2; // world x in the middle of the glass
    this.flingX = 0;
    this.targetX = null; // where the glass is sliding to, when it has been sent somewhere
    this.glide = null; // stepping back or in: {from, to, t, world}
    this.signs = []; // what is drawn over the world for a finger, with the box each takes
    this.pointed = null; // what the card is pointing at: {room}, {door} or {floor}
    this._point = { target: null, k: 0 }; // the same, while it fades in and out
    this.carry = null; // somebody held under a finger: {id, clientX, clientY}
    this.blackout = null; // the opening only: a Set of the floors that have light
    this.covered = false; // a panel or a full screen is over the glass: keep time, draw nothing
    this.litAt = new Map(); // room id -> {at, big}: a lamp catching
    this.wasLit = new Map(); // room id -> 0 dark, 1 lamps on and nobody in, 2 running, when last drawn
    this.restored = new Set(); // paid for and not yet seen with its lamps on
    this._rooms = []; // the rooms on the glass
    this.people = []; // and everybody on it
    this.walks = new Map(); // person id -> how far in they have got: see comings.js
    this.moments = []; // and what is going up over whose head
    this._bindPointer();
    this.resize();
    // The stage changes height when the order card does; window 'resize' never fires for that.
    new ResizeObserver(() => this.resize()).observe(this.canvas);
    on('action:ROOM', (a) => { if (a.patch.lit || a.patch.wrecked === false) this.restored.add(a.id); });
    on('action:WORK_DONE', (a) => this.restored.add(a.id));
    on('action:LEVEL', (a) => {
      if (this.state.settings.reducedMotion) return;
      scene.startOpening(a.floor, this.time);
      for (let i = 0; i < 40; i++) {
        fx.emit(WORLD_W / 2 + (i % 2 ? 1 : -1) * i * 4, a.floor * FLOOR_H - 6, (i % 7) - 3, -8 - (i % 5) * 3,
          1200 + i * 20, '#cbb79a', 3 + (i % 3), 6, 'puff');
      }
    });
    on('action:JOIN', (a) => joined(this, a));
    on('news', (item) => happened(this, item));
    on('paid', (made) => {
      if (!this.covered && !this.blackout && fx.floatPaid(made, this._rooms, this)) this.onHarvest?.();
    });
  }

  /** Forget what the last silo looked like. Called when a new one is loaded. */
  reset() {
    for (const m of [this.litAt, this.wasLit, this.restored, this.walks]) m.clear();
    this.moments = [];
    this.people = [];
    fx.clearFloats();
    this._rooms = [];
    this.signs = [];
    this.fling = this.flingX = 0;
    this.targetX = this.glide = this.carry = this.blackout = this.pointed = null;
    this._point = { target: null, k: 0 };
  }

  /** Notice lamps that have just come on, and give them their moment. */
  watchLight(room) {
    const now = isLit(this.state, room) ? 2 : lampsOn(this.state, room) ? 1 : 0, was = this.wasLit.get(room.id);
    if (was === now) return;
    this.wasLit.set(room.id, now);
    const big = now > 0 && this.restored.delete(room.id);
    if (!now || now < was || (was === undefined && !big)) return;
    this.litAt.set(room.id, { at: this.time, big });
    if (!big) return;
    if (!this.state.settings.reducedMotion) fx.burst(room.slot * SLOT_W, (room.floor - 1) * FLOOR_H, room.width * SLOT_W, '#ffc766');
    this.onRestored?.(room, getRoom(room.type));
  }

  /** Point the player at a room, a door or a level, and go there. Null stops. */
  point(target) {
    this.pointed = target || null;
    if (!target) return;
    if (target.room != null) this.focusRoom(this.state.silo.rooms[target.room]);
    else {
      const n = target.door ?? target.floor, them = crowdOn(this.state.silo.floors[n - 1]);
      this.focusFloor(n);
      if (them) this.targetX = this.clampX((them.x0 + them.x1) / 2);
    }
  }

  /** A few words rising off a room. `tone` is 'good', 'bad' or 'plain'. False if it is not on the glass. */
  float(roomId, text, tone = 'good') {
    const room = this.state.silo.rooms[roomId];
    return !!room && !this.covered && fx.floatOver(room, this, text, null, tone);
  }

  /** The opening: this floor's lamps catch, one after another. */
  lightFloor(n) {
    this.blackout?.add(n);
    const { silo } = this.state;
    for (const id of new Set(silo.floors[n - 1].slots)) {
      const room = silo.rooms[id];
      if (room && lampsOn(this.state, room)) this.litAt.set(id, { at: this.time, big: true });
    }
  }

  get state() {
    return this.store.state;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return; // hidden: keep what we had
    const dpr = Math.min(window.devicePixelRatio || 1, this.sharpest);
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (dpr === this.dpr && w === this.w && h === this.h) return;
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    // Fit the six slots across, never below legible. The zoom multiplies this,
    // so a rotation keeps whatever magnification the player chose.
    this.fitScale = Math.max(0.42, Math.min(1.6, (w * 0.96) / WORLD_W));
    this.applyZoom();
    this.camY = this.clampCamera(this.camY);
    this.targetY = this.clampCamera(this.targetY);
    // Setting the size wiped the glass; paint now rather than flash black for a frame.
    if (this.ready) this.render(0, 0);
    this.onZoom?.(this.zoom);
  }

  /**
   * How close the player is standing, as a multiple of the whole silo across
   * the glass, so 1 means the same thing on every device.
   */
  applyZoom() {
    this.zoom = Math.max(1, Math.min(BAL.render.maxZoom, this.zoom || 1));
    this.scale = this.fitScale * this.zoom;
    this.camX = this.clampX(this.camX ?? WORLD_W / 2);
  }

  /** The world point under a point on the glass. */
  worldAt(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.w / 2) / this.scale + this.camX,
      y: (clientY - rect.top) / this.scale + this.camY,
    };
  }

  /** Move the camera so a world point sits under a point on the glass. */
  hold(world, clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.camX = this.clampX(world.x - (clientX - rect.left - this.w / 2) / this.scale);
    this.camY = this.targetY = this.clampCamera(world.y - (clientY - rect.top) / this.scale);
    this.targetX = null; // whatever it was sliding to, it is not going there now
    this.fling = this.flingX = 0;
  }

  /**
   * Zoom about a point on the glass, so what is under the fingers stays there.
   * With no point, about the middle of the screen, or the nearest dug level
   * when the middle is over rock: zooming in must never end on a blank view.
   */
  setZoom(next, clientY = null, clientX = null) {
    const before = this.scale;
    const rect = this.canvas.getBoundingClientRect();
    const cx = clientX ?? rect.left + this.w / 2;
    const cy = clientY ?? rect.top + this.h / 2;
    const world = this.worldAt(cx, cy);
    if (clientY == null) {
      const dug = this.deepest() * FLOOR_H - FLOOR_H / 2;
      world.y = Math.max(FLOOR_H / 2, Math.min(Math.max(FLOOR_H / 2, dug), world.y));
    }
    this.zoom = next;
    this.applyZoom();
    if (this.scale === before) return;
    this.hold(world, cx, cy);
    this.onZoom?.(this.zoom);
  }

  /** The zoom at which a bay is the size of something you would tap. */
  closeZoom() {
    return Math.max(1, Math.min(BAL.render.maxZoom, BAL.feel.bayWidth / (SLOT_W * this.fitScale)));
  }

  get isClose() {
    return isClose(this);
  }

  /** One button: stand close, or step back and see the building. */
  toggleView() {
    const world = this.worldAt(...this.middle());
    const dug = this.deepest() * FLOOR_H - FLOOR_H / 2;
    const to = this.isClose ? 1 : this.closeZoom();
    // Going in must never end on a blank view, so the nearest level that is open.
    if (to > 1) world.y = Math.max(FLOOR_H / 2, Math.min(dug, world.y));
    this.glide = { from: this.zoom, to, t: this.state.settings.reducedMotion ? 1 : 0, world };
    this.fling = this.flingX = 0;
  }

  /** The middle of the glass, in client pixels. */
  middle() {
    const rect = this.canvas.getBoundingClientRect();
    return [rect.left + this.w / 2, rect.top + this.h / 2];
  }

  /** Something else wants the camera: be where the glide was going. */
  endGlide() {
    if (this.glide) this.stepGlide(BAL.feel.zoomMs);
  }

  stepGlide(dt) {
    const g = this.glide;
    g.t = Math.min(1, g.t + dt / BAL.feel.zoomMs);
    this.zoom = g.from + (g.to - g.from) * (1 - (1 - g.t) ** 3);
    this.applyZoom();
    this.hold(g.world, ...this.middle());
    if (g.t < 1) return;
    this.glide = null;
    this.onZoom?.(this.zoom);
  }

  /** The lowest level that is open, for a camera asked about it between frames. */
  deepest() {
    return Math.max(1, lastOpenFloor(this.state));
  }

  /** Open standing close, on the lit levels, with a strip of sky above them. */
  frameLit() {
    this.zoom = this.closeZoom();
    this.applyZoom();
    this.camX = WORLD_W / 2;
    this.focusFloor(1, true);
    this.camY = this.targetY = this.clampCamera(Math.max(this.camY, -BAL.feel.peek));
  }

  /** Bring a room into sight above any sheet, across as well as down. */
  focusRoom(room, immediate = false) {
    if (!room) return;
    this.focusFloor(room.floor, immediate);
    this.targetX = this.clampX((room.slot + room.width / 2) * SLOT_W);
    if (immediate) this.camX = this.targetX;
  }

  /** World to glass, in CSS pixels, at the camera the frame was drawn with. */
  screenX(x) {
    return (x - (this._drawnCamX ?? this.camX)) * this.scale + this.w / 2;
  }

  screenY(y) {
    return (y - (this._drawnCamY ?? this.camY)) * this.scale;
  }

  /**
   * Bring a level to `at` of the way down the glass: high up, because a sheet
   * may cover the lower half of it. `n` can be a fraction, from a finger on the gauge.
   */
  focusFloor(n, immediate = false, at = BAL.feel.focusAt) {
    this.endGlide();
    this.targetY = this.clampCamera((n - 1) * FLOOR_H - this.viewWorldH() * at + FLOOR_H / 2);
    this.fling = this.flingX = 0; // or a coast still running would slide it off again
    this.targetX = null;
    if (immediate) this.camY = this.targetY;
  }

  clampX(x) {
    const half = this.w / this.scale / 2;
    const pad = 48; // far enough into the rock to have the last bay in the middle
    if (half * 2 >= WORLD_W) return WORLD_W / 2;
    return Math.max(half - pad, Math.min(WORLD_W - half + pad, x));
  }

  viewWorldH() {
    return this.h / this.scale;
  }

  clampCamera(y) {
    const maxFloor = BAL.silo.totalFloors;
    const max = maxFloor * FLOOR_H - this.viewWorldH();
    return Math.max(-scene.SKY_H, Math.min(Math.max(0, max) + FLOOR_H, y));
  }

  /** Which floors are on screen right now. */
  visibleFloorRange() {
    const top = this.camY;
    const bottom = this.camY + this.viewWorldH();
    return {
      from: Math.max(1, Math.floor(top / FLOOR_H)),
      to: Math.min(BAL.silo.totalFloors, Math.ceil(bottom / FLOOR_H) + 1),
    };
  }

  // ------------------------------------------------------------- render ---

  /** Watch how long frames take, and draw fewer dots where that helps. It gets a few goes, spaced out, in case the first was unlucky. */
  keepUp(dt) {
    const p = this.pace, { slowFrameMs, slowFrameWindow } = BAL.render;
    if (p.done || dt <= 0) return;
    if (p.n >= 0) p.ms += dt;
    if (++p.n < slowFrameWindow) return;
    const mean = p.ms / p.n;
    p.n = p.ms = 0;
    if (p.was) {
      if (mean < p.was * 0.85) p.done = true;
      else { // no better, so have the sharpness back
        this.sharpest = 3; this.resize();
        p.goes = (p.goes || 0) + 1; p.done = p.goes === 3; p.was = 0; p.n = -10 * slowFrameWindow;
      }
    } else if (mean > slowFrameMs && this.dpr > 2) {
      p.was = mean; this.sharpest = 2; this.resize();
    }
  }

  render(dt, simDt = dt) {
    const ctx = this.ctx;
    const state = this.state;
    this.time += dt;
    this.worldTime += simDt;
    this.drawn = 0;
    if (this.covered) return;
    this.ready = true;
    this.keepUp(dt);

    // Coast from a flick. It moves the target, so being sent somewhere still wins.
    if (this.fling && !state.settings.reducedMotion) {
      const before = this.targetY;
      this.targetY = this.clampCamera(this.targetY + this.fling * dt);
      this.fling *= Math.pow(BAL.render.flingDecayPerMs, dt);
      if (Math.abs(this.fling) < BAL.render.flingMinVelocity || this.targetY === before) {
        this.fling = 0;
      }
      this.camY = this.targetY;
    } else if (this.fling) {
      this.fling = 0;
    }
    if (this.flingX) {
      const x = this.clampX(this.camX + this.flingX * dt);
      this.flingX *= Math.pow(BAL.render.flingDecayPerMs, dt);
      if (x === this.camX || state.settings.reducedMotion || Math.abs(this.flingX) < BAL.render.flingMinVelocity) this.flingX = 0;
      this.camX = x;
    }

    const lerp = state.settings.reducedMotion ? 1 : BAL.render.cameraLerp;
    this.camY += (this.targetY - this.camY) * lerp;
    if (this.targetX != null) {
      this.targetX = this.clampX(this.targetX);
      this.camX += (this.targetX - this.camX) * lerp;
      if (Math.abs(this.targetX - this.camX) < 0.5) { this.camX = this.targetX; this.targetX = null; }
    }
    if (this.glide) this.stepGlide(dt);
    if (this.carry) this.scrollForCarry(dt);

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
    ctx.fillStyle = '#1a1218';
    ctx.fillRect(0, 0, this.w, this.h);

    // Land on a whole device pixel, so pictures and lettering stay sharp when
    // nothing is moving. A device pixel, not a world unit: rounding to those
    // threw away most of a slow drag and made it lurch.
    const k = this.scale * this.dpr;
    this._drawnCamY = k > 0 ? Math.round(this.camY * k) / k : this.camY;
    const cx = (this._drawnCamX = Math.round(this.camX * k) / k);
    ctx.translate(Math.round((this.w / 2) * this.dpr) / this.dpr, 0);
    ctx.scale(this.scale, this.scale);
    ctx.translate(-cx, -this._drawnCamY);
    const xL = cx - this.w / this.scale / 2, xR = cx + this.w / this.scale / 2;

    const range = this.visibleFloorRange();
    const flicker = this.flicker(state);

    scene.drawSurface(ctx, state, this, xL);
    scene.drawRock(ctx, range, xL, xR);
    scene.drawGround(ctx, state, this);
    this.xL = xL;
    this.people = citizensInView(state, this);
    stepComings(state, this, simDt); // seen from the next frame on
    const rooms = (this._rooms = drawSilo(ctx, state, this, range, { flicker, people: drawCitizens, onRoom: (room) => this.watchLight(room) }));
    drawBerths(ctx, state, range, this);
    // Depth ambience, then things that glow or move over the top of it.
    const night = this.blackout ? 0 : scene.nightNow(state) * BAL.render.fx.nightWash;
    for (let n = range.from; n <= range.to; n++) if (state.silo.floors[n - 1]?.open) {
      if (scene.tierIndex(n) > 0) { ctx.fillStyle = scene.tierTone(n); ctx.fillRect(0, (n - 1) * FLOOR_H, WORLD_W, FLOOR_H); }
      if (night > 0.004) { ctx.fillStyle = `rgba(24,28,84,${night})`; ctx.fillRect(0, (n - 1) * FLOOR_H, WORLD_W, FLOOR_H); }
    }
    for (let n = range.from; n <= range.to; n++) scene.drawOpening(ctx, n, this.time);
    scene.drawRaiders(ctx, state, this);
    scene.drawLodgers(ctx, state, range, this);
    fx.stepAmbient(state, rooms, dt, this);
    if (this.blackout) drawBlackout(ctx, state, range, this);
    fx.drawParticles(ctx, dt);

    for (let n = range.from; n <= range.to; n++) {
      if (!this.blackout) drawFloorLabel(ctx, n, state, this);
    }
    if (!this.blackout) fx.drawFloats(ctx, dt, state.settings.reducedMotion, this.scale);
    ctx.restore();

    // Signs are in screen pixels: a price is one size however far back you stand.
    this.signs = signsInView(state, this);
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.carry) drawCarry(ctx, state, this);
    else drawSigns(ctx, state, this, this.signs);
    const p = this._point, on = this.pointed && !this.carry && !this.blackout, step = state.settings.reducedMotion ? 1 : dt / BAL.feel.pointMs;
    if (this.pointed) p.target = this.pointed;
    p.k = on ? Math.min(1, p.k + step) : Math.max(0, p.k - step);
    if (p.k > 0 && p.target) drawPoint(ctx, state, this, p.target, p.k);
    if (!this.carry && !this.blackout) drawMoments(ctx, state, this);
    ctx.restore();
  }

  /** Somebody held near the edge of the glass pulls the silo along. */
  scrollForCarry(dt) {
    const rect = this.canvas.getBoundingClientRect();
    const E = BAL.feel.carryEdge;
    const push = (at, size) => (at < E ? at / E - 1 : at > size - E ? 1 - (size - at) / E : 0);
    const by = BAL.feel.carryScroll * dt;
    this.camX = this.clampX(this.camX + Math.max(-1, Math.min(1, push(this.carry.clientX - rect.left, this.w))) * by);
    this.camY = this.targetY = this.clampCamera(this.camY + Math.max(-1, Math.min(1, push(this.carry.clientY - rect.top, this.h))) * by);
  }

  /** Every lamp wavers a little. Not under reduced motion. */
  flicker(state) {
    if (state.settings.reducedMotion) return 1;
    const t = this.time * 0.001 * BAL.render.flickerSpeed;
    const n = Math.sin(t * 2.1) * 0.5 + Math.sin(t * 5.7) * 0.3 + Math.sin(t * 11.3) * 0.2;
    return 1 + n * BAL.render.flickerAmplitude;
  }

  // ---------------------------------------------------------- hit test ---

  /** What is under a point on the screen: {floor, slot, roomId, worldX, worldY, onStair, door}, or null off the silo. `door`: it is whoever is waiting in the Airlock. */
  hitTest(clientX, clientY) {
    const { x: worldX, y: worldY } = this.worldAt(clientX, clientY);
    if (worldX < 0 || worldX > WORLD_W) return null;
    const n = Math.floor(worldY / FLOOR_H) + 1, floor = this.state.silo.floors[n - 1];
    if (!floor) return null;
    const slot = Math.floor(worldX / SLOT_W), left = stairLeft();
    return { floor: n, slot, roomId: floor.slots[slot] ?? null, worldX, worldY, onStair: !!floor.open && worldX >= left && worldX <= left + BAL.render.stairWidth, door: !!this.state.door && n === 1 && Math.abs(worldX - BAL.render.door.at) <= BAL.render.door.tap };
  }

  // ----------------------------------------------------------- pointer ---

  _bindPointer() {
    let dragging = false;
    let lastY = 0;
    let lastX = 0;
    let moved = 0;
    let downAt = 0;
    let lastT = 0;
    let velocity = 0; // world units per ms, smoothed across recent moves
    let velocityX = 0;
    let holding = 0; // the timer that turns a finger held on somebody into picking them up

    // Live fingers. Two are a pinch, and the drag waits while there is one.
    const points = new Map();
    let pinch = null; // { gap, zoom, world }: the world point the fingers hold

    const midpointOf = () => {
      const [a, b] = [...points.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const gapOf = () => {
      const p = [...points.values()];
      return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    };

    const down = (e) => {
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (points.size === 2) {
        dragging = false;
        clearTimeout(holding);
        this.carry = null;
        this.fling = this.flingX = 0;
        this.targetX = null;
        this.endGlide();
        const mid = midpointOf();
        pinch = { gap: gapOf(), zoom: this.zoom, world: this.worldAt(mid.x, mid.y) };
        return;
      }
      if (points.size > 2) return;
      dragging = true;
      moved = 0;
      lastY = e.clientY;
      lastX = e.clientX;
      downAt = performance.now();
      lastT = downAt;
      velocity = velocityX = 0;
      this.fling = this.flingX = 0; // catching a coasting silo stops it, as it should
      this.targetX = null;
      this.endGlide();
      this.canvas.setPointerCapture?.(e.pointerId);
      clearTimeout(holding);
      const at = this.worldAt(e.clientX, e.clientY);
      const who = this.blackout ? null : personAt(this.state, at.x, at.y, this);
      if (!who || who.door || !canCarry(who)) return; // not one of ours yet
      holding = setTimeout(() => {
        if (!dragging || moved >= 6) return;
        this.carry = { id: who.id, clientX: lastX, clientY: lastY, fromX: lastX, fromY: lastY };
        this.onLift?.(who);
      }, BAL.feel.holdMs);
    };
    const move = (e) => {
      if (points.has(e.pointerId)) points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && points.size >= 2) {
        const mid = midpointOf();
        if (pinch.gap > 8) this.setZoom(pinch.zoom * (gapOf() / pinch.gap), mid.y, mid.x);
        this.hold(pinch.world, mid.x, mid.y); // two fingers pan as well
        return;
      }
      if (!dragging) return;
      if (this.carry) {
        this.carry.clientX = lastX = e.clientX;
        this.carry.clientY = lastY = e.clientY;
        return;
      }
      const dy = e.clientY - lastY;
      lastY = e.clientY;
      const dx = e.clientX - lastX; lastX = e.clientX;
      this.camX = this.clampX(this.camX - dx / this.scale);
      moved += Math.abs(dy) + Math.abs(dx);
      // Smoothed, so a flick can be told from a slow drag that ends while still moving.
      const t = performance.now();
      const dtMs = Math.max(1, t - lastT);
      lastT = t;
      const v = -dy / this.scale / dtMs;
      const a = BAL.render.flingVelocitySmoothing;
      velocity = velocity * (1 - a) + v * a;
      velocityX = velocityX * (1 - a) + (-dx / this.scale / dtMs) * a;
      this.targetY = this.clampCamera(this.targetY - dy / this.scale);
      this.camY = this.targetY; // dragging is 1:1, no easing
      this.fling = 0; // a new touch kills any coast in progress
    };
    const up = (e) => {
      points.delete(e.pointerId);
      if (pinch) {
        // The finger still down does not become a drag, or the silo would jump.
        if (points.size < 2) { pinch = null; dragging = false; }
        return;
      }
      if (!dragging) return;
      dragging = false;
      clearTimeout(holding);
      this.canvas.releasePointerCapture?.(e.pointerId);
      if (this.carry) {
        const { id, fromX, fromY } = this.carry;
        this.carry = null;
        this.onDrop?.(id, this.hitTest(e.clientX, e.clientY), Math.hypot(e.clientX - fromX, e.clientY - fromY) > 12);
        return;
      }
      // Let go mid-flick and the silo keeps going, like anything else on a phone that scrolls.
      const idle = performance.now() - lastT > BAL.render.flingStaleMs;
      this.fling = idle || Math.abs(velocity) < BAL.render.flingMinVelocity ? 0 : velocity;
      this.flingX = idle || Math.abs(velocityX) < BAL.render.flingMinVelocity ? 0 : velocityX;
      velocity = velocityX = 0;
      // A tap, not a drag.
      if (moved >= 6 || performance.now() - downAt >= 600) return;
      const rect = this.canvas.getBoundingClientRect();
      const sign = signAt(this.signs, e.clientX - rect.left, e.clientY - rect.top);
      if (sign && this.onSign?.(sign)) return;
      const hit = this.hitTest(e.clientX, e.clientY);
      if (hit) this.onTap?.(hit);
    };

    this.canvas.addEventListener('pointerdown', down);
    this.canvas.addEventListener('pointermove', move);
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', (e) => {
      points.delete(e.pointerId);
      dragging = false;
      clearTimeout(holding);
      this.carry = null;
      if (points.size < 2) pinch = null;
    });
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        // Ctrl-wheel is the desktop pinch, and it is what a trackpad sends.
        if (e.ctrlKey) {
          this.setZoom(this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientY, e.clientX);
          return;
        }
        if (e.deltaX) this.camX = this.clampX(this.camX + e.deltaX / this.scale);
        this.targetY = this.clampCamera(this.targetY + e.deltaY / this.scale);
      },
      { passive: false }
    );
  }
}

/**
 * The palette, mirrored from CSS so canvas and DOM can never drift apart.
 * Read from the stylesheet at the start.
 */
export const PALETTE = {
  concreteDeep: '#2a1f26',
  concreteDeeper: '#1d1218',
  concrete: '#4a3b40',
  concreteLit: '#8a7a74',
  sodium: '#f0a53a',
  verdigris: '#5fb0a0',
  rust: '#d1583a',
  toxin: '#a6cf4a',
  bone: '#f3e6c8',
};
/** What canvas lettering is set in, from the same stylesheet. */
export const FONTS = { display: 'sans-serif', num: 'sans-serif', text: 'sans-serif' };

export function syncPaletteFromCSS() {
  if (typeof getComputedStyle !== 'function') return PALETTE;
  const cs = getComputedStyle(document.documentElement);
  const pick = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
  PALETTE.concreteDeep = pick('--concrete-deep', PALETTE.concreteDeep);
  PALETTE.concrete = pick('--concrete', PALETTE.concrete);
  PALETTE.concreteLit = pick('--concrete-lit', PALETTE.concreteLit);
  PALETTE.sodium = pick('--sodium', PALETTE.sodium);
  PALETTE.verdigris = pick('--verdigris', PALETTE.verdigris);
  PALETTE.rust = pick('--rust', PALETTE.rust);
  PALETTE.toxin = pick('--toxin', PALETTE.toxin);
  PALETTE.bone = pick('--bone', PALETTE.bone);
  FONTS.display = pick('--font-display', FONTS.display);
  FONTS.num = pick('--font-num', FONTS.display);
  FONTS.text = pick('--font-text', FONTS.text);
  return PALETTE;
}

export default SiloRenderer;
