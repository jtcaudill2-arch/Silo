/**
 * canvas.js — camera, culling, draw order.
 *
 * The silo is drawn as a side-on cutaway: a dark shaft with lit interiors.
 * World coordinates are fixed (a slot is SLOT_W wide, a floor is FLOOR_H
 * tall) and the camera scales them to the viewport, so nothing downstream has
 * to think about device pixel ratio or screen size.
 *
 * Draw order is back-to-front: shaft void, floor shells, room interiors,
 * room contents, citizens, overlays. Anything outside the viewport is culled
 * before it reaches a draw call — at 144 floors that matters.
 */

import { BAL } from '../config/balance.js';
import {
  drawFloor, drawRoom, drawShaft, drawStair, drawLinks, drawFloorLabel, drawBerths, drawBlackout, lastExcavatedFloor,
} from './floors.js';
import { drawCitizens, citizenAt } from './citizens.js';
import * as scene from './scene.js';
import * as fx from './fx.js';
import { signsInView, drawSigns, signAt, drawCarry, canCarry, isClose } from './signs.js';
import { isLit } from './lit.js';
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
    this.w = 0;
    this.h = 0;
    this.scale = 1;
    this.fitScale = 1;
    this.zoom = 1;

    // Camera is expressed in world Y (pixels down from the top of floor 1).
    this.camY = 0;
    this.targetY = 0;
    this.fling = 0; // world units per ms of coast left after a flick
    // Real milliseconds, for anything that belongs to the interface, like the
    // lamp flicker. Those are affordances the player is
    // looking at, and they should not race when the clock is turned up.
    this.time = 0;
    // Silo milliseconds, for anything that belongs to the world. A citizen's
    // walk is the silo's time passing, so it runs at the silo's rate.
    this.worldTime = 0;
    this.spriteBudget = BAL.render.maxSpritesPerFrame;
    this.drawn = 0;
    this.hoverRoom = null;

    this.camX = WORLD_W / 2; // world x in the middle of the glass
    this.flingX = 0;
    this.targetX = null; // where the glass is sliding to, when it has been sent somewhere
    this.glide = null; // stepping back or in: {from, to, t, world}
    this.signs = []; // what is drawn over the world for a finger, with the box each takes
    this.advised = null; // the room the order bar is about
    this.carry = null; // somebody held under a finger: {id, clientX, clientY}
    this.blackout = null; // the opening only: a Set of the floors that have light
    this.covered = false; // a panel or a full screen is over the glass: keep time, draw nothing
    this.litAt = new Map(); // room id -> {at, big}: a lamp catching
    this.wasLit = new Map(); // room id -> was it lit when last drawn
    this.restored = new Set(); // paid for, waiting for the breaker
    this.jobs = new Map(); // room id -> the shift its work began
    this._bindPointer();
    this.resize();
    // The stage changes height when the order card does; window 'resize' never fires for that.
    new ResizeObserver(() => this.resize()).observe(this.canvas);
    on('action:ROOM_PATCH', (a) => {
      if (a.patch.found === false) this.restored.add(a.id);
      if (a.patch.buildingUntilCycle || a.patch.upgradingUntilCycle) this.jobs.set(a.id, this.state.clock.cycle);
    });
    on('action:ROOM_REFIT', (a) => {
      this.jobs.delete(a.oldId);
      if (a.oldId != null && !a.keep) this.restored.add(a.oldId);
    });
    on('action:EXCAVATION_COMPLETE', (a) => {
      if (this.state.settings.reducedMotion) return;
      scene.startOpening(a.floor, this.time);
      for (let i = 0; i < 40; i++) {
        fx.emit(WORLD_W / 2 + (i % 2 ? 1 : -1) * i * 4, a.floor * FLOOR_H - 6, (i % 7) - 3, -8 - (i % 5) * 3,
          1200 + i * 20, PALETTE.concreteLit, 2, 6);
      }
    });
    on('cycle', () => {
      if (this.covered) return;
      if (fx.floatHarvest(this.state, this._rooms || [])) this.onHarvest?.();
    });
  }

  /** Forget what the last silo looked like. Called when a new one is loaded. */
  reset() {
    for (const m of [this.litAt, this.wasLit, this.restored, this.jobs]) m.clear();
    fx.clearFloats();
    this._rooms = [];
    this.signs = [];
    this.fling = this.flingX = 0;
    this.targetX = this.glide = this.carry = this.blackout = null;
  }

  jobSince(room) {
    return this.jobs.get(room.id);
  }

  /** Notice a room that has just come on, and give it its moment. */
  watchLight(room) {
    const lit = isLit(this.state, room);
    const was = this.wasLit.get(room.id);
    if (was === lit) return;
    this.wasLit.set(room.id, lit);
    const big = lit && this.restored.delete(room.id);
    if (!lit || (was === undefined && !big)) return;
    this.litAt.set(room.id, { at: this.time, big });
    if (!big) return;
    if (!this.state.settings.reducedMotion) {
      fx.burst(room.slot * SLOT_W, (room.floor - 1) * FLOOR_H, room.width * SLOT_W, PALETTE.sodium);
    }
    this.onRestored?.(room, getRoom(room.type));
  }

  /** The opening: this floor's lamps catch, one after another. */
  lightFloor(n) {
    this.blackout?.add(n);
    const { silo } = this.state;
    for (const id of new Set(silo.floors[n - 1].slots)) {
      const room = silo.rooms[id];
      if (room && isLit(this.state, room)) this.litAt.set(id, { at: this.time, big: true });
    }
  }

  get state() {
    return this.store.state;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return; // hidden: keep what we had
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (dpr === this.dpr && w === this.w && h === this.h) return;
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.imageSmoothingEnabled = false;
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
   * How close the player is standing.
   *
   * There was no zoom at all, and on a phone the cross-section is six slots
   * wide in about 380 pixels — a citizen is twelve pixels tall and a room
   * fixture is forty. Everything the game spent its art budget on was too
   * small to look at, which is most of "it's hard to stay engaged": there was
   * nothing to lean into.
   *
   * Multiplied onto the fitted scale rather than replacing it, so 1 always
   * means "the whole silo across the screen" whatever the device, and the
   * clamp is in units a player can reason about: all the way out is the fit,
   * all the way in is three times that.
   */
  applyZoom(snap = true) {
    this.zoom = Math.max(1, Math.min(BAL.render.maxZoom, this.zoom || 1));
    // Whole device pixels per art pixel, or every sprite has rows of two
    // thicknesses. Only a pinch in progress is allowed between two sizes.
    const k = this.fitScale * this.zoom * this.dpr;
    this.scale = Math.max(1, snap ? Math.round(k) : k) / this.dpr;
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
    this.fling = this.flingX = 0;
  }

  /**
   * Zoom about a point on the glass, so what is under the fingers stays there.
   * With no point, about the middle of the screen, or the nearest dug level
   * when the middle is over rock: zooming in must never end on a blank view.
   */
  setZoom(next, clientY = null, clientX = null, snap = true) {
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
    this.applyZoom(snap);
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
    this.applyZoom(g.t >= 1);
    this.hold(g.world, ...this.middle());
    if (g.t < 1) return;
    this.glide = null;
    this.onZoom?.(this.zoom);
  }

  /** The lowest level that is open, for a camera asked about it between frames. */
  deepest() {
    return Math.max(1, lastExcavatedFloor(this.state));
  }

  /** Open standing close, on the lit levels, with a strip of sky above them. */
  frameLit() {
    this.zoom = this.closeZoom();
    this.applyZoom();
    this.camX = WORLD_W / 2;
    this.focusFloor(1, true);
    this.camY = this.targetY = this.clampCamera(Math.max(this.camY, -BAL.feel.peek));
  }

  /** Bring a room to the middle of the glass, across as well as down. */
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

  /** Centre the camera on a floor. */
  focusFloor(n, immediate = false) {
    this.endGlide();
    const target = (n - 1) * FLOOR_H - this.viewWorldH() * BAL.feel.focusAt + FLOOR_H / 2;
    this.targetY = this.clampCamera(target);
    // Any coast in progress is over: something has asked for a specific
    // floor, and a fling still decaying underneath it would slide the view
    // back off the room the player was just sent to. `n` may be fractional —
    // the depth gauge passes an exact position while a finger is on it.
    this.fling = this.flingX = 0;
    this.targetX = null;
    if (immediate) this.camY = this.targetY;
  }

  clampX(x) {
    const half = this.w / this.scale / 2;
    const pad = 24;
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

  render(dt, simDt = dt) {
    const ctx = this.ctx;
    const state = this.state;
    this.time += dt;
    this.worldTime += simDt;
    this.drawn = 0;
    if (this.covered) return;
    this.ready = true;

    // Coast from a flick, before the easing — the fling moves the *target*, so
    // a jump ordered mid-coast (an alert, the depth gauge) still wins and the
    // two never fight over camY. Reduced motion means no coast at all: it is
    // motion the player did not ask for once their finger has left the glass.
    if (this.fling && !state.settings.reducedMotion) {
      const before = this.targetY;
      this.targetY = this.clampCamera(this.targetY + this.fling * dt);
      // Decay per millisecond, so the coast is the same length whatever the
      // frame rate. Stop at the floor, and stop dead against the ends rather
      // than grinding there.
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

    // Camera easing. Killed under reduced-motion so nothing glides.
    const lerp = state.settings.reducedMotion ? 1 : BAL.render.cameraLerp;
    this.camY += (this.targetY - this.camY) * lerp;
    if (this.targetX != null) {
      this.camX += (this.targetX - this.camX) * lerp;
      if (Math.abs(this.targetX - this.camX) < 0.5) { this.camX = this.targetX; this.targetX = null; }
    }
    if (this.glide) this.stepGlide(dt);
    if (this.carry) this.scrollForCarry(dt);

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = PALETTE.concreteDeep;
    ctx.fillRect(0, 0, this.w, this.h);

    // Snap the camera to a whole *device* pixel, not a whole world unit.
    //
    // Pixel art has to land on pixel boundaries or it shimmers, which is why
    // this rounded at all. But it rounded `camY`, which is in world units, and
    // the transform then multiplies that by scale and dpr — so the smallest
    // move the screen could make was one world unit, two or three device
    // pixels depending on zoom. A finger travelling one CSS pixel moved the
    // camera by a fraction of a world unit, `Math.round` threw it away, and
    // the screen stayed still until enough movement accumulated to cross a
    // half-unit and jump. Measured mid-drag: the drawn position only ever took
    // integer values, so a slow drag advanced in visible steps of 5, 6 and 7
    // units rather than sliding.
    //
    // Dividing back out by the same factor keeps the drawn edge on a device
    // pixel — the crispness the rounding was for — while letting the camera
    // hold any position in between.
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
    drawShaft(ctx, state, range, this);

    // Floors first (shells), then the rooms sitting in them.
    for (let n = range.from; n <= range.to; n++) {
      const floor = state.silo.floors[n - 1];
      if (!floor) continue;
      drawFloor(ctx, floor, n, this);
      this.drawn++;
    }

    const seen = new Set();
    const rooms = (this._rooms = []);
    for (let n = range.from; n <= range.to; n++) {
      const floor = state.silo.floors[n - 1];
      if (!floor) continue;
      for (const id of floor.slots) {
        if (id == null || seen.has(id)) continue;
        seen.add(id);
        const room = state.silo.rooms[id];
        if (!room) continue;
        rooms.push(room);
        this.watchLight(room);
        drawRoom(ctx, room, state, this, flicker);
        this.drawn++;
        if (this.drawn > this.spriteBudget) break;
      }
    }

    // The stair over the rooms and under the people: it is a shaft the floors
    // open onto, so it occludes what it passes, and somebody climbing it has
    // to be in front of the steps rather than behind them.
    drawStair(ctx, state, range);
    drawLinks(ctx, state, range);

    // Citizens only on the floors closest to the camera centre (spec §3.5).
    drawBerths(ctx, state, range, this);
    drawCitizens(ctx, state, this);
    // Depth ambience, then things that glow or move over the top of it.
    for (let n = range.from; n <= range.to; n++) if (state.silo.floors[n - 1]?.excavated && scene.tierIndex(n) > 0) {
      ctx.fillStyle = scene.tierTone(n); ctx.fillRect(0, (n - 1) * FLOOR_H, WORLD_W, FLOOR_H);
    }
    for (let n = range.from; n <= range.to; n++) scene.drawOpening(ctx, n, this.time);
    scene.drawRaiders(ctx, state, this);
    scene.drawOccupants(ctx, state, range, this);
    fx.stepAmbient(state, rooms, dt, this);
    if (this.blackout) drawBlackout(ctx, state, range, this);
    fx.drawParticles(ctx, dt);
    if (!this.blackout) fx.drawFloats(ctx, dt, state.settings.reducedMotion);

    for (let n = range.from; n <= range.to; n++) {
      if (!this.blackout) drawFloorLabel(ctx, n, state, this);
    }
    ctx.restore();

    // Signs are in screen pixels: a price is one size however far back you stand.
    this.signs = signsInView(state, this);
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.carry) drawCarry(ctx, state, this);
    else drawSigns(ctx, state, this, this.signs);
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

  /**
   * Sodium lighting flicker. Subtle, and completely off under
   * prefers-reduced-motion — it's the main source of motion on this screen.
   */
  flicker(state) {
    if (state.settings.reducedMotion) return 1;
    const t = this.time * 0.001 * BAL.render.flickerSpeed;
    const n = Math.sin(t * 2.1) * 0.5 + Math.sin(t * 5.7) * 0.3 + Math.sin(t * 11.3) * 0.2;
    return 1 + n * BAL.render.flickerAmplitude;
  }

  /** The pinch is over: land on the nearest whole-pixel size. */
  settlePinch() {
    const k = Math.max(1, Math.round(this.scale * this.dpr));
    const rect = this.canvas.getBoundingClientRect();
    this.setZoom(k / (this.fitScale * this.dpr), rect.top + this.h / 2, rect.left + this.w / 2);
    this.onZoom?.(this.zoom);
  }

  // ---------------------------------------------------------- hit test ---

  /** Screen coords -> {floor, slot, roomId} or null. */
  hitTest(clientX, clientY) {
    const { x: worldX, y: worldY } = this.worldAt(clientX, clientY);
    if (worldX < 0 || worldX > WORLD_W) return null;
    const floorN = Math.floor(worldY / FLOOR_H) + 1;
    if (floorN < 1 || floorN > BAL.silo.totalFloors) return null;
    const slot = Math.floor(worldX / SLOT_W);
    const floor = this.state.silo.floors[floorN - 1];
    // World coords come back too: a room is not the only thing on the
    // cross-section that can be tapped, and callers that hit-test something
    // finer than a bay need the position rather than the grid cell.
    return { floor: floorN, slot, roomId: floor ? floor.slots[slot] : null, worldX, worldY };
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

    // Live pointers, so a second finger can be told from a second tap. A pinch
    // is the only two-finger gesture the cross-section has, and while one is
    // in progress the one-finger drag is suspended rather than fighting it.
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
        // Second finger down: the drag becomes a pinch, and whatever coast was
        // running stops — two fingers on the glass is not a flick.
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
      const who = this.blackout ? null : citizenAt(this.state, at.x, at.y, this);
      if (!who || !canCarry(this.state, who)) return;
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
        if (pinch.gap > 8) this.setZoom(pinch.zoom * (gapOf() / pinch.gap), mid.y, mid.x, false);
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
      // Velocity in world units per millisecond, smoothed, so a flick can be
      // told from a slow drag that happens to end while still moving.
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
        // Lifting one of two fingers ends the pinch. The remaining finger does
        // not silently become a drag: it has been still relative to the other
        // one and its `lastY` is stale, so treating it as a drag would jump the
        // camera by whatever the pinch moved.
        if (points.size < 2) this.settlePinch(), (pinch = null), (dragging = false);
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
      // Let go mid-flick and the silo keeps going, the way every scrollable
      // surface on a phone does. Without this the cross-section stopped dead
      // under the finger, which reads as the drag having been dropped.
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
      if (points.size < 2) { if (pinch) this.settlePinch(); pinch = null; }
    });
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        // Ctrl-wheel is the desktop pinch, and it is what a trackpad sends.
        if (e.ctrlKey) {
          this.setZoom(this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientY, e.clientX, false);
          clearTimeout(this._wheelSnap);
          this._wheelSnap = setTimeout(() => this.settlePinch(), 160);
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
 * Read from the stylesheet at boot rather than duplicated as literals.
 */
export const PALETTE = {
  concreteDeep: '#232729',
  concreteDeeper: '#1a1d1f',
  concrete: '#3a4042',
  concreteLit: '#5a6163',
  sodium: '#e8a33d',
  verdigris: '#4e8c7a',
  rust: '#a34b2a',
  toxin: '#8fb33a',
  bone: '#d9d2c4',
};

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
  return PALETTE;
}

export default SiloRenderer;
