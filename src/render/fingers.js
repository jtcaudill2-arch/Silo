/**
 * fingers.js: what fingers on the glass do to the camera.
 *
 *   drag          the silo goes with it, and coasts when let go
 *   two fingers   pinch and pan
 *   a tap         onSign, or onTap once it is clear that no second one is coming
 *   two taps      close up on whatever was under them, or back out to whole floors
 *   held          on somebody: pick them up and carry them
 *   any tap       while raiders run down the stair: that is enough of it
 */
import { BAL } from '../config/balance.js';
import { personAt } from './citizens.js';
import { signAt, canCarry } from './signs.js';
import { isSteady } from './tags.js';
import { walkNow, stopWalk } from './walk.js';

const F = BAL.feel, R = BAL.render, CLICK_MS = 350; // and a click comes no later than this

/**
 * The browser's own click follows a finger by a moment, or never comes. What
 * opened under the finger in between must not hear it.
 */
export function swallowClick(ms = CLICK_MS) {
  const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
  document.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => document.removeEventListener('click', stop, { capture: true }), ms);
}

/** `cam` is the SiloRenderer. */
export function bindFingers(cam) {
  const { canvas } = cam;
  let dragging = false, lastX = 0, lastY = 0, moved = 0, downAt = 0, lastT = 0;
  let speedX = 0, speedY = 0; // world units per ms, smoothed across recent moves
  let holding = 0; // the timer that turns a finger held on somebody into picking them up
  let first = null; // a tap that may turn out to be half of two: {x, y, timer}
  let enough = null; // the finger that has seen enough of the raiders on the stair
  let caught = false; // it came down to stop a silo that was still running
  let pressed = null; // the arrow that was pressed last: {x, y, at}

  // Live fingers. Two are a pinch, and the drag waits while there is one.
  const points = new Map();
  let pinch = null; // {gap, zoom, world}: the world point the fingers hold
  const middle = () => { const [a, b] = [...points.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const gap = () => { const [a, b] = [...points.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  /** Whatever the camera was in the middle of, a finger stops it. */
  const catchIt = () => { cam.fling = cam.flingX = 0; cam.targetX = null; cam.endGlide(); };
  const forget = () => { if (first) clearTimeout(first.timer); first = null; };
  const again = (x, y) => first && Math.hypot(x - first.x, y - first.y) < F.doublePx;

  function down(e) {
    // Whoever has seen enough of it. It ends when the finger is gone again, or the card that comes next would lie under it.
    if (walkNow()) { enough = e.pointerId; canvas.setPointerCapture?.(enough); return; }
    enough = null;
    // The first finger on the glass: any other still counted here was taken away without a word.
    if (e.isPrimary) { points.clear(); pinch = null; cam.carry = null; }
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.size === 2) {
      dragging = false; clearTimeout(holding); forget();
      cam.carry = null; cam.pressed = null; catchIt();
      const at = middle();
      pinch = { gap: gap(), zoom: cam.zoom, world: cam.worldAt(at.x, at.y) };
      return;
    }
    if (points.size > 2) return;
    if (again(e.clientX, e.clientY)) clearTimeout(first.timer); // the second one has begun, however long it takes
    dragging = true; moved = 0;
    lastX = e.clientX; lastY = e.clientY;
    downAt = lastT = performance.now();
    speedX = speedY = 0;
    caught = Math.abs(cam.fling) > R.flingMinVelocity || Math.abs(cam.flingX) > R.flingMinVelocity;
    catchIt();
    canvas.setPointerCapture?.(e.pointerId);
    clearTimeout(holding);
    const at = cam.worldAt(e.clientX, e.clientY), who = cam.blackout ? null : personAt(cam.state, at.x, at.y, cam);
    if (!who || who.door || !canCarry(who)) return; // not one of ours yet
    holding = setTimeout(() => {
      if (!dragging || moved >= 6) return;
      forget(); cam.pressed = null;
      cam.carry = { id: who.id, clientX: lastX, clientY: lastY, fromX: lastX, fromY: lastY };
      cam.onLift?.(who);
    }, F.holdMs);
  }

  function move(e) {
    if (points.has(e.pointerId)) points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && points.size >= 2) {
      const at = middle();
      if (pinch.gap > 8) cam.setZoom(pinch.zoom * (gap() / pinch.gap), at.y, at.x);
      cam.hold(pinch.world, at.x, at.y); // two fingers pan as well
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    if (cam.carry) { cam.carry.clientX = lastX; cam.carry.clientY = lastY; return; }
    moved += Math.abs(dy) + Math.abs(dx);
    cam.camX = cam.clampX(cam.camX - dx / cam.scale);
    // Smoothed, so a flick can be told from a slow drag that ends while still moving.
    const t = performance.now(), ms = Math.max(1, t - lastT), a = R.flingVelocitySmoothing;
    lastT = t;
    speedX = speedX * (1 - a) + (-dx / cam.scale / ms) * a;
    speedY = speedY * (1 - a) + (-dy / cam.scale / ms) * a;
    cam.camY = cam.targetY = cam.clampCamera(cam.targetY - dy / cam.scale); // one to one, no easing
    cam.fling = 0;
  }

  function up(e) {
    if (enough === e.pointerId) { enough = null; swallowClick(F.strayMs); stopWalk(); return; }
    points.delete(e.pointerId);
    if (pinch) { // the finger still down does not become a drag, or the silo would jump
      if (points.size < 2) { pinch = null; dragging = false; cam.settleZoom(); }
      return;
    }
    if (!dragging) return;
    dragging = false; cam.upAt = performance.now();
    clearTimeout(holding);
    canvas.releasePointerCapture?.(e.pointerId);
    if (cam.carry) {
      const { id, fromX, fromY } = cam.carry;
      cam.carry = null;
      cam.onDrop?.(id, cam.hitTest(e.clientX, e.clientY), Math.hypot(e.clientX - fromX, e.clientY - fromY) > 12);
      return;
    }
    // Let go mid-flick and the silo keeps going, like anything else on a phone that scrolls.
    const coast = (v) => (performance.now() - lastT > R.flingStaleMs || Math.abs(v) < R.flingMinVelocity ? 0 : v);
    cam.fling = coast(speedY); cam.flingX = coast(speedX);
    if (moved < 6 && cam.upAt - downAt < F.tapMs && !caught) tapped(e.clientX, e.clientY);
    else forget(); // it was a drag after all, or the end of one
  }

  function tapped(x, y) {
    if (again(x, y)) { forget(); cam.pressed = null; cam.toggleView(x, y); return; }
    forget();
    const box = canvas.getBoundingClientRect(), sign = signAt(cam.signs, x - box.left, y - box.top);
    if (sign?.kind === 'raise' && !isSteady(cam, sign)) return; // it has only just come, or moved, and the thumb was after something else
    if (pressed && cam.upAt - pressed.at < F.strayMs && Math.hypot(x - pressed.x, y - pressed.y) < F.twicePx) return; // the arrow is gone already, and the floor behind it was not meant
    if (sign && cam.onSign?.(sign)) { pressed = sign.kind === 'raise' ? { x, y, at: cam.upAt } : null; return; }
    const hit = cam.hitTest(x, y);
    // The floor answers at once, and what it opens waits to see whether this is the first of two.
    if (hit) cam.pressed = { floor: hit.floor, at: cam.time };
    first = { x, y, timer: setTimeout(() => { first = null; if (hit) cam.onTap?.(hit); else cam.onAbove?.(cam.worldAt(x, y)); }, cam.blackout ? 0 : F.doubleMs) };
  }

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', (e) => {
    enough = null;
    points.delete(e.pointerId);
    dragging = false; clearTimeout(holding);
    cam.carry = null;
    if (points.size < 2) pinch = null;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    // Ctrl-wheel is the desktop pinch, and it is what a trackpad sends.
    if (e.ctrlKey) { cam.setZoom(cam.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientY, e.clientX); return; }
    if (e.deltaX) cam.camX = cam.clampX(cam.camX + e.deltaX / cam.scale);
    cam.targetY = cam.clampCamera(cam.targetY + e.deltaY / cam.scale);
  }, { passive: false });
}
