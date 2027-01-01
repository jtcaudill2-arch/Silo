/**
 * canvas.js: the camera, and what is drawn in what order.
 *
 * The silo is a side-on cutaway. World measures are fixed (a bay is SLOT_W
 * wide, a storey FLOOR_H tall, and a floor two of them: decks.js) and the camera
 * scales them to the glass, so nothing further down has to think about the size
 * of the screen. Zoom 1 is whole floors, wall to wall: that is how the silo is
 * looked at. Two taps or a pinch go close, and back.
 *
 * Back to front: sky, rock, places, people, the fronts of places, the stair and
 * whoever is on it, light and dust, signs. Nothing off the glass is drawn.
 *
 * What the rest of the game uses:
 *   focusRoom(room), focusFloor(n), stepBackTo(n), frameLit(), toggleView()   move the camera
 *   plan = {type, floor, rank} or null    a place the player is thinking of, and who would like it: plan.js
 *   over = [{x, y, w, h}]              what the page lays over the glass, in css pixels: the signs keep clear of it
 *   carry, covered, rushing, blackout, lightFloor(n), reset()
 *   onTap(hit), onSign(sign), onLift(person), onDrop(id, hit, moved)
 *   onRestored(room, def)              set by the screen
 */

import { BAL } from '../config/balance.js';
import { drawSilo, drawHoneys, drawBlackout, lastOpenFloor, stairLeft } from './floors.js';
import { drawCitizens, citizensInView, stepComings } from './citizens.js';
import { joined, happened, drawMoments } from './comings.js';
import * as scene from './scene.js';
import * as art from './art.js';
import * as fx from './fx.js';
import { inSight, floorAt, yOf, middleOf, endOf } from './decks.js';
import { bindFingers } from './fingers.js';
import { finished, startDue, stepCrew, drawDone } from './works.js';
import { stepPlan, drawPlan, drawPlanMarks } from './plan.js';
import { signsInView, drawSigns, drawPressed, drawThumb, drawCarry, isClose } from './signs.js';
import { isLit, lampsOn } from './lit.js';
import { stepWalk, drawWalk, drawWalkOver } from './walk.js';
import { drawName } from './tags.js';
import { roomOn } from '../sim/reckon.js';
import { on } from '../core/events.js';

const SLOT_W = BAL.render.slotWidth;
export const FLOOR_H = BAL.render.floorHeight;
export const WORLD_W = BAL.render.floorWidth;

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

    // World units down from the top of floor 1.
    this.camY = 0;
    this.targetY = 0;
    this.fling = 0; // world units per ms of coast left after a flick
    this.time = 0; // real milliseconds, for lamps and signs
    this.worldTime = 0; // the silo's own, for people: they hurry when the clock does

    this.camX = WORLD_W / 2; // world x in the middle of the glass
    this.flingX = 0;
    this.targetX = null; // where the glass is sliding to, when it has been sent somewhere
    this.glide = null; // stepping back or in: {from, to, t, world, at}
    this.signs = []; // what is drawn over the world for a finger, with the box each takes
    this.pressed = null; // the floor a finger has just come down on: {floor, at}
    this.upAt = 0; // when the last one went up again: performance.now()
    this.thumb = null; // where a thumb is on the depth strip: {y, n}, css pixels down it and the floor
    this.choosing = false; // set by whatever lets the player choose a floor without a plan for it: the honey lamps of every floor are on
    this.plan = null; // set by Build: {type, floor, rank}
    this._plan = null; // and what is drawn of it: see plan.js
    this.carry = null; // somebody held under a finger: {id, clientX, clientY}
    this.blackout = null; // the opening only: a Set of the floors that have light
    this.covered = false; // a panel or a full screen is over the glass: keep time, draw nothing
    this.rushing = false; // the clock is running so fast that night and day would flicker
    this.under = false; // a sheet is up, over the lower part of the glass
    this.over = []; // the buttons of the page that lie on the glass
    this.litAt = new Map(); // room id -> {at, big}: a lamp catching
    this.wasLit = new Map(); // room id -> 0 dark, 1 lamps on and nobody in, 2 running, when last drawn
    this.due = new Map(); // floor -> what has been finished there and not been seen yet: see works.js
    this.done = new Map(); // floor -> the same, while it is being shown
    this.ranks = { rev: null, of: {} }; // how good every place was when last looked at: what goes back down is nothing to be proud of
    this._rooms = []; // the places on the glass
    this.people = []; // and everybody on it
    this.moments = []; // and what is going up over whose head
    bindFingers(this);
    this.resize();
    // The stage changes height when the order card does; window 'resize' never fires for that.
    new ResizeObserver(() => this.resize()).observe(this.canvas);
    for (const type of ['BUILT', 'ROOM', 'DUG', 'SWAP']) on(`action:${type}`, (a) => finished(this, a));
    on('action:JOIN', (a) => joined(this, a));
    on('news', (item) => happened(this, item));
    on('sheet', (name) => { this.under = !!name; });
    on('paid', (made) => {
      if (!this.covered && !this.blackout) fx.floatPaid(made, this._rooms, this);
    });
  }

  /** Forget what the last silo looked like. Called when a new one is loaded. */
  reset() {
    for (const m of [this.litAt, this.wasLit, this.due, this.done]) m.clear();
    this.moments = [];
    this.people = [];
    fx.clearFloats();
    this._rooms = [];
    this.signs = [];
    this.fling = this.flingX = 0;
    this.targetX = this.glide = this.carry = this.blackout = this.plan = this._plan = this.pressed = this.thumb = null; this.choosing = false;
    this.frameLit();
  }

  /** Notice lamps that have just come on, and give them their moment. */
  watchLight(room) {
    const now = isLit(this.state, room) ? 2 : lampsOn(this.state, room) ? 1 : 0, was = this.wasLit.get(room.id);
    if (was === now) return;
    this.wasLit.set(room.id, now);
    if (!now || was === undefined || now < was) return;
    this.litAt.set(room.id, { at: this.time, big: false });
  }

  /** The opening: this floor's lamps catch, one after another. */
  lightFloor(n) {
    this.blackout?.add(n);
    const room = roomOn(this.state, n);
    if (room && lampsOn(this.state, room)) this.litAt.set(room.id, { at: this.time, big: true });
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
    // Wall to wall, and then the least bit more, so that a storey is a whole number
    // of dots tall. The zoom multiplies this, so a rotation keeps it.
    const tall = FLOOR_H * dpr, fit = Math.max(BAL.render.leastScale, Math.min(BAL.render.mostScale, w / WORLD_W));
    this.fitScale = Math.ceil(fit * tall - 0.02) / tall;
    this.applyZoom();
    this.camY = this.targetY = this.clampCamera(this.camY);
    // Setting the size wiped the glass; paint now rather than flash black for a frame.
    if (this.ready) this.render(0, 0);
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
   * With no point, about the middle of the screen, or the nearest open floor
   * when the middle is over rock: zooming in must never end on a blank view.
   */
  setZoom(next, clientY = null, clientX = null) {
    const before = this.scale;
    const rect = this.canvas.getBoundingClientRect();
    const cx = clientX ?? rect.left + this.w / 2;
    const cy = clientY ?? rect.top + this.h / 2;
    const world = this.worldAt(cx, cy);
    if (clientY == null) {
      world.y = this.onFloor(world.y);
    }
    this.zoom = next;
    this.applyZoom();
    if (this.scale === before) return;
    this.hold(world, cx, cy);
  }

  /** The zoom at which a bay is the size of something you would tap. */
  closeZoom() {
    return Math.min(BAL.render.maxZoom, Math.max(BAL.feel.leastClose, BAL.feel.bayWidth / (SLOT_W * this.fitScale)));
  }

  get isClose() {
    return isClose(this);
  }

  /**
   * Stand close, or step back to whole floors. What is at (clientX, clientY)
   * stays there; with no point, the middle of the glass.
   */
  toggleView(clientX, clientY) {
    const at = clientX == null ? this.middle() : [clientX, clientY], world = this.worldAt(...at), to = this.zoom > 1 ? 1 : this.closeZoom();
    // Going in must never end on a blank view, so the nearest floor that is open.
    if (to > 1) { world.y = this.onFloor(world.y); world.x = Math.max(0, Math.min(WORLD_W, world.x)); }
    this.zoomTo(to, world, at);
  }

  /** The nearest height to this one that is on a floor there is. */
  onFloor(y) {
    return Math.max(FLOOR_H / 2, Math.min(endOf(this.deepest()) - FLOOR_H / 2, y));
  }

  zoomTo(to, world, at) {
    this.glide = { from: this.zoom, to, t: this.state.settings.reducedMotion ? 1 : 0, world, at };
    this.fling = this.flingX = 0;
  }

  /** Step back until floors reach from wall to wall, with the middle of floor `n` at `at` of the way down the glass. */
  stepBackTo(n, at = BAL.feel.levelAt) {
    if (this.zoom <= 1.01) { this.focusFloor(n, false, at); return; }
    const { left, top, width, height } = this.canvas.getBoundingClientRect();
    this.zoomTo(1, { x: WORLD_W / 2, y: middleOf(n) }, [left + width / 2, top + height * at]);
  }

  /** Fingers off after a pinch: nearly whole floors is whole floors. */
  settleZoom() {
    if (this.zoom > 1 && this.zoom < BAL.feel.nearlyWhole) this.zoomTo(1, this.worldAt(...this.middle()), this.middle());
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
    const k = 1 - (1 - g.t) ** 3;
    this.zoom = g.from * (g.to / g.from) ** k; // by the same share each moment, so it neither lurches nor drags
    this.applyZoom();
    this.hold(g.world, ...g.at);
    if (g.t < 1) return;
    this.glide = null;
  }

  /** The lowest floor that is open, for a camera asked about it between frames. */
  deepest() {
    return Math.max(1, lastOpenFloor(this.state));
  }

  /** How the silo is first seen: whole floors from the top, with as much sky over them as there is room for. */
  frameLit() {
    this.zoom = 1;
    this.applyZoom();
    this.camX = WORLD_W / 2;
    this.targetX = null;
    this.fling = this.flingX = 0;
    const spare = endOf(this.deepest() + 1) - this.viewWorldH(); // with one sealed floor showing at the bottom
    this.camY = this.targetY = Math.max(-scene.SKY_H, Math.min(-BAL.feel.peek, spare));
  }

  /** Bring a room into sight above any sheet, across as well as down. */
  focusRoom(room, immediate = false) {
    if (!room) return;
    this.focusFloor(room.floor, immediate);
    this.targetX = this.clampX(WORLD_W / 2);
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
   * Bring the middle of a floor to `at` of the way down the glass: high up, because
   * a sheet may cover the lower half of it. `n` can be a fraction, from a finger on
   * the gauge: so far between one floor and the next.
   */
  focusFloor(n, immediate = false, at = BAL.feel.focusAt) {
    this.endGlide();
    this.targetY = this.clampCamera(middleOf(n) - this.viewWorldH() * at, true);
    this.fling = this.flingX = 0; // or a coast still running would slide it off again
    this.targetX = null;
    if (immediate) this.camY = this.targetY;
  }

  clampX(x) {
    const half = this.w / this.scale / 2, pad = BAL.feel.rockBeside;
    if (half * 2 >= WORLD_W - 4) return WORLD_W / 2;
    return Math.max(half - pad, Math.min(WORLD_W - half + pad, x));
  }

  viewWorldH() {
    return this.h / this.scale;
  }

  /**
   * As far up as the sky, and as far down as a few floors under the last one
   * that is open. While something is over the lower part of the glass the last
   * floor can come up clear of it (`loose`), and goes back when it is gone.
   */
  clampCamera(y, loose = this.loose) {
    const last = Math.max(this.deepest(), this.state.silo.digging?.floor || 0), view = this.viewWorldH();
    const max = loose ? endOf(last) - view * BAL.feel.lastAt : Math.min(endOf(BAL.silo.totalFloors) + FLOOR_H, endOf(last + BAL.feel.below)) - view;
    return Math.max(-scene.SKY_H, Math.min(max, y));
  }
  get loose() { return this.under || !!this.plan; }

  /** Which floors are on screen right now, `from` and `to`, and which storeys, `first` and `last`: see inSight in decks.js. */
  visibleFloorRange() {
    return inSight(this.camY, this.camY + this.viewWorldH());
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
    else if (!this.loose) this.targetY = this.clampCamera(this.targetY); // back within bounds when the sheet has gone
    if (this.carry) this.scrollForCarry(dt);
    const walk = stepWalk(state, this); // raiders inside: the glass goes with them
    stepPlan(state, this, dt);
    scene.stepLight(state, dt, this.rushing);

    // Land on a whole dot, so pictures and lettering stay sharp when nothing is
    // moving. A dot, not a world unit: rounding to those threw away most of a
    // slow drag and made it lurch. `whole`: the far pictures fit dot for dot.
    const k = this.scale * this.dpr, y = (this._drawnCamY = Math.round(this.camY * k) / k), cx = (this._drawnCamX = Math.round(this.camX * k) / k);
    const grid = (this.grid = { k, x: Math.round((this.w / 2) * this.dpr) - Math.round(cx * k), y: -Math.round(y * k), whole: this.zoom === 1 });
    art.far(Math.round(WORLD_W * this.fitScale * this.dpr));
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
    ctx.fillStyle = '#1a1218';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(k, 0, 0, k, grid.x, grid.y);
    const xL = (this.xL = -grid.x / k), xR = xL + this.canvas.width / k;

    const range = this.visibleFloorRange();
    scene.drawSurface(ctx, state, this, xL);
    scene.drawRock(ctx, range, xL, xR);
    scene.drawGround(ctx, state, this);
    this.people = citizensInView(state, this);
    stepComings(state, this); // seen from the next frame on
    startDue(state, this, range);
    const rooms = (this._rooms = drawSilo(ctx, state, this, range, { flicker: this.flicker(state), people: walk ? (...a) => { drawCitizens(...a); drawWalk(...a); } : drawCitizens, onRoom: (room) => this.watchLight(room) }));
    this.wash(ctx, state, range);
    if (walk) drawWalkOver(ctx, state, this);
    // Things that glow or move over the top of it.
    scene.drawRaiders(ctx, state, this);
    fx.stepAmbient(state, rooms, dt, this);
    stepCrew(state, this, range, dt);
    drawDone(ctx, state, this, dt);
    if (this.blackout) drawBlackout(ctx, state, range, this);
    fx.drawParticles(ctx, dt);
    drawPlan(ctx, state, this, range);
    if (!this.blackout) drawHoneys(ctx, state, this, range);

    // Signs are in screen pixels: a price is one size however far back you stand.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.signs = walk ? [] : signsInView(state, this);
    if (walk) { for (let n = range.from; n <= Math.min(range.to, lastOpenFloor(state)); n++) drawName(ctx, state, this, n); ctx.restore(); return; } // nothing to press, and nothing over anybody's head
    if (this.pressed) drawPressed(ctx, this);
    if (!this.blackout) fx.drawFloats(ctx, dt, state.settings.reducedMotion, this);
    if (this.carry) drawCarry(ctx, state, this);
    else { drawSigns(ctx, state, this, this.signs); drawPlanMarks(ctx, state, this); }
    if (!this.carry && !this.blackout) drawMoments(ctx, state, this);
    if (this.thumb) drawThumb(ctx, state, this);
    ctx.restore();
  }

  /** The air of each depth, and the light of the hour, over every open floor. */
  wash(ctx, state, range) {
    const last = Math.min(range.to, lastOpenFloor(state)), over = (fill, from, to) => { ctx.fillStyle = fill; ctx.fillRect(0, yOf(from), WORLD_W, endOf(to) - yOf(from)); };
    BAL.silo.tiers.forEach((t, i) => { const from = Math.max(range.from, t.from), to = Math.min(last, t.to); if (i && from <= to) over(scene.tierTone(from), from, to); });
    const air = this.blackout ? null : scene.airNow(state);
    if (air && last >= range.from) { ctx.globalCompositeOperation = 'multiply'; over(air, range.from, last); ctx.globalCompositeOperation = 'source-over'; }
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

  /** What is under a point on the screen: {floor, roomId, worldX, worldY, onStair, door}, or null off the silo. `door`: it is whoever is waiting in the Airlock. */
  hitTest(clientX, clientY) {
    const { x: worldX, y: worldY } = this.worldAt(clientX, clientY);
    if (worldX < 0 || worldX > WORLD_W) return null;
    const n = worldY < 0 ? 0 : floorAt(worldY), floor = this.state.silo.floors[n - 1];
    if (!floor) return null;
    const left = stairLeft();
    return { floor: n, roomId: roomOn(this.state, n)?.id ?? null, worldX, worldY, onStair: !!floor.open && worldX >= left && worldX <= left + BAL.render.stairWidth, door: !!(this.state.door || this.state.group) && n === 1 && Math.abs(worldX - BAL.render.door.at) <= BAL.render.door.tap };
  }
}

/** What canvas lettering is set in, read from the stylesheet at the start. */
export const FONTS = { display: 'sans-serif', num: 'sans-serif' };

export function syncFonts() {
  const cs = getComputedStyle(document.documentElement), pick = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
  FONTS.display = pick('--font-display', FONTS.display);
  FONTS.num = pick('--font-num', FONTS.display);
}
