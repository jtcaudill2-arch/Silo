/**
 * tutorial.js — the guided first session: the machinery. Steps live in
 * data/tutorial.js.
 *
 *   1. It never intercepts a tap. The overlay is `pointer-events: none` except
 *      Skip, so every step is completed on the real control.
 *   2. It advances on evidence, never on a timer.
 *   3. It re-anchors every frame. Panels rebuild and the cross-section scrolls,
 *      so the ring is recomputed from the target's live rect.
 *   4. It never covers what it is talking about. The chrome in `KEEP_CLEAR` is
 *      a floor the card sits under, not space it may borrow.
 *   5. It owns the clock while it is up. The silo stands still while the player
 *      reads, and runs fast through the one wait there is, so nobody's first
 *      minutes are spent watching a bar.
 */

import { el } from './dom.js';
import { TUTORIAL } from '../data/tutorial.js';
import { SLOT_W, FLOOR_H } from '../render/canvas.js';
import { citizensInView } from '../render/citizens.js';
import { canCarry } from '../render/signs.js';

/** Persisted step index meaning "finished or skipped; never again". */
export const TUTORIAL_DONE = -1;

/** Predicates and target lookups are cheap but not free; 10Hz is plenty. */
const EVAL_MS = 96;
/** How fast the silo runs through a wait the guide has sent the player into. */
const FAST = 12;
/** A press that travels further than this was a drag, not a tap. */
const TAP_SLOP = 12;
/** Attempts to scroll a step's control into view, per step. See `resolve`. */
const SCROLL_TRIES = 4;

const GAP = 10; // between the spotlight and the card
const EDGE = 8; // between the card and the edge of the screen
const BOTTOM_SAFE = 114; // the navbar and the dock over it, plus air: the card never sits on either

/** Chrome the card is never allowed to sit on, unless it is the target. */
const KEEP_CLEAR = ['#topbar', '#resource-strip', '#directive', '#goal-chip'];

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/**
 * Start the guided session, or don't.
 *
 * @param {object} opts
 * @param {object} opts.store   the game store
 * @param {object} opts.shell   the UI shell (placement state, panels)
 * @param {object} [opts.loop]  the clock, held while the guide is up
 * @param {object} [opts.renderer]  for steps that point at the cross-section
 * @param {object[]} [opts.steps]
 * @param {boolean} [opts.alreadySeen]  true when this save had already read the
 *        handover before this build existed. A silo on day 200 does not get
 *        ambushed with a spotlight.
 * @param {function} [opts.onPersist]  called when the guide ends, to flush the
 *        save. The step index goes into state on every step and rides out on
 *        the ordinary autosave; ending is the one transition that cannot wait
 *        for it, because a player who skips and closes the tab inside the
 *        thirty-second interval would be shown the whole thing again.
 * @param {boolean} [opts.persist]  false for a run that is not *the* first
 *        session — the one-card alert coach, which is armed in memory for the
 *        session the guide was finished in and writes no flag of its own.
 * @param {function} [opts.onEnd]  called with true when the last step was
 *        completed, false when the player skipped out of it.
 * @param {string} [opts.label]  the eyebrow on every card.
 * @returns {{stop: function}|null}
 */
export function startTutorial({
  store,
  shell,
  loop,
  renderer,
  steps = TUTORIAL,
  alreadySeen = false,
  onPersist,
  persist = true,
  onEnd,
  label = 'First shift',
} = {}) {
  const root = document.getElementById('tutorial-root');
  if (!root || !store || !shell || !steps.length) return null;

  const saved = persist ? store.state.flags?.tutorialStep : null;
  if (persist) {
    if (saved === TUTORIAL_DONE) return null;
    // Nothing at all for a save that has already had its tutorial. The step
    // index is normally stamped by the migration; this is the belt for it.
    if (saved == null && alreadySeen) return null;
  }

  let index = Number.isInteger(saved) ? clamp(saved, 0, steps.length - 1) : 0;
  let alive = true;
  let raf = 0;
  let lastEval = 0;
  let mark = null;
  let current = null; // the resolved target: an element, or a rect on the canvas
  let fast = null; // is the clock being run through a wait
  let tapped = false;
  let scrollTries = 0;
  let press = null; // { x, y } of a pointerdown inside the target
  let lastCopy = '';
  let held = null; // who `personRect` is pointing at
  let measured = null; // cached card size; re-taken when the copy or screen changes

  // ---- furniture ---------------------------------------------------------
  const pulse = el('i.tut-pulse');
  const spot = el('div.tut-spot.off', { 'aria-hidden': 'true' }, pulse);
  const caret = el('i.tut-caret');
  const eyebrow = el('div.tut-eyebrow');
  const copy = el('div.tut-copy');
  const dots = el(
    'div.tut-dots',
    steps.map(() => el('i'))
  );
  const skip = el(
    'button.tut-skip',
    // Pressing "Done" on the last step is finishing, not walking out of it.
    { type: 'button', onclick: () => finish(index === steps.length - 1) },
    'Skip'
  );
  // `unplaced` until the geometry has run. The card is `position: absolute`
  // with `top: 0; left: 0` in the stylesheet, so between going into the
  // document and its first `place()` it sits in the top-left corner — over the
  // clock, the counters and the speed control, with a live Skip button on it.
  // `test/mobile.mjs` catches that as two top-bar controls a finger cannot
  // reliably hit; in the hand it is a thumb going for 2x speed and quitting
  // the tutorial instead. Nothing else on this layer takes a tap, so hiding
  // the card until it knows where it goes is the whole fix.
  const card = el(
    'div.tut-card.unplaced',
    { role: 'status', 'aria-live': 'polite' },
    caret,
    eyebrow,
    copy,
    el('div.tut-foot', dots, skip)
  );
  root.replaceChildren(spot, card);
  root.hidden = false;

  // ---- completion by touch -----------------------------------------------
  // Capturing, because a control that stops propagation is still a control the
  // player pressed. Press-and-release rather than press alone: the click that
  // opens a panel lands a moment after pointerup, and a step that advanced on
  // pointerdown would judge the next one before that had happened.
  const onDown = (e) => {
    press = null;
    if (!steps[index]?.tap) return;
    if (inTarget(e.target)) press = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e) => {
    const start = press;
    press = null;
    if (!start || !inTarget(e.target)) return;
    // A drag across the cross-section is how you look at floor forty. It is
    // not a tap and must not read as one.
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP) return;
    tapped = true;
  };
  const onCancel = () => {
    press = null;
  };
  const onResize = () => {
    measured = null;
  };
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('pointerup', onUp, true);
  document.addEventListener('pointercancel', onCancel, true);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);

  enter(index, true);
  raf = requestAnimationFrame(tick);

  return { stop: () => finish(false), get index() { return index; } };

  // ---- the loop ----------------------------------------------------------

  function tick(t) {
    if (!alive) return;
    raf = requestAnimationFrame(tick);
    // A report, a dialog or the ending owns the screen while it is up. Nothing
    // that happens behind one is an answer to the step in front of the player.
    if (blocked()) {
      lastEval = t;
      drive(false); // and never fast behind something being read
      anchor();
      return;
    }

    if (t - lastEval >= EVAL_MS) {
      lastEval = t;
      // A step change resolves a different target, so re-run once it has moved
      // rather than spending a frame pointing at the last step's control.
      for (let i = 0; i < 3 && alive && evaluate(); i++);
    }
    if (alive) anchor();
  }

  /**
   * @returns {boolean} true when the step changed and wants re-evaluating.
   *
   * Wrapped, because everything inside is content: a step's predicates and
   * copy are written against a game that keeps changing shape, and a throw in
   * one of them would fire sixty times a second behind a guide the player
   * cannot see failing. A broken step reports itself once and gets out of the
   * way; the silo is not held up by its own tutorial.
   */
  function evaluate() {
    try {
      return evaluateStep();
    } catch (err) {
      console.warn('[tutorial] step "%s" failed; ending the guide.', steps[index]?.id, err);
      finish();
      return false;
    }
  }

  function context() {
    return { state: store.state, store, shell, mark, el: null, roomRect, signRect, personRect };
  }

  /** Where a room is on the screen right now. */
  function roomRect(room) {
    if (!renderer || !room) return null;
    const c = renderer.canvas.getBoundingClientRect();
    const left = c.left + renderer.w / 2 + (room.slot * SLOT_W - renderer.camX) * renderer.scale;
    const top = c.top + ((room.floor - 1) * FLOOR_H - renderer.camY) * renderer.scale;
    const width = room.width * SLOT_W * renderer.scale;
    const height = FLOOR_H * renderer.scale;
    return { left, top, width, height, right: left + width, bottom: top + height };
  }

  /** Where a sign on the cross-section is, or null while it is off the glass. */
  function signRect(kind, roomId) {
    const s = renderer?.signs.find((x) => x.kind === kind && x.box && (roomId == null || x.roomId === roomId));
    return s ? onGlass(s.box.x, s.box.y, s.box.w, s.box.h) : null;
  }

  /** Somebody who can be picked up, and the same one until they walk off. */
  function personRect() {
    if (!renderer) return null;
    const seen = citizensInView(store.state, renderer).filter((p) => canCarry(store.state, p.c))
      .map((p) => ({ id: p.c.id, x: renderer.screenX(p.x), y: renderer.screenY(p.y - 7) }))
      .filter((p) => p.x > 30 && p.x < renderer.w - 30 && p.y > 120 && p.y < renderer.h - 60);
    const p = seen.find((q) => q.id === held) || seen[0];
    held = p?.id;
    return p ? onGlass(p.x - 22, p.y - 24, 44, 48) : null;
  }

  function onGlass(x, y, width, height) {
    const c = renderer.canvas.getBoundingClientRect();
    const left = c.left + x, top = c.top + y;
    return { left, top, width, height, right: left + width, bottom: top + height };
  }

  /** Hold the clock while the player reads; run it through a wait. */
  function drive(on) {
    if (!loop || on === fast) return;
    fast = on;
    spot.classList.toggle('waiting', on);
    loop.hold('guide', !on);
    loop.setSpeed(on ? FAST : store.state.settings.speed ?? 1);
  }

  function evaluateStep() {
    const step = steps[index];
    if (!step) return false;
    const ctx = context();
    step.each?.(ctx);
    current = resolve(step.target, ctx);
    ctx.el = current;
    const close = wayOut(step);
    drive(!close && !!step.fast?.(ctx));

    if (tapped) {
      tapped = false;
      return advance();
    }
    if (step.done?.(ctx)) return advance();
    if (close) {
      current = close;
      return paint({ copy: 'Close this first, then carry on.' }, ctx);
    }
    return paint(step, ctx);
  }

  /** A panel or a room's card over the thing being pointed at: the way out of it. */
  function wayOut(step) {
    if (!persist) return null;
    if (!step?.overModal && document.querySelector('.modal-scrim')) return modalClose();
    return visibleRect(current) ? null : document.querySelector('#panel-host:not([hidden]) .panel-close');
  }

  function modalClose() {
    return [...document.querySelectorAll('.modal-foot .btn')].find((b) => b.textContent === 'Close') || null;
  }

  /** Write the step's sentence, if it has changed. */
  function paint(step, ctx) {
    const text = typeof step.copy === 'function' ? step.copy(ctx) : step.copy;
    if (text !== lastCopy) {
      lastCopy = text;
      copy.textContent = text;
      measured = null;
    }
    return false;
  }

  /** Something else owns the screen, and the step in front of it does not mind. */
  function blocked() {
    if (document.querySelector('.decision, .battle, .report-wrap, .goal-board')) return true;
    if (steps[index]?.overModal || !document.querySelector('.modal-scrim')) return false;
    return !(persist && modalClose());
  }

  function anchor() {
    // A dialog, a report or the ending owns the screen while it is up, and the
    // player has to deal with it before anything here means anything. Every one
    // of them lays a scrim over the game, so one query catches the lot.
    if (blocked()) {
      if (!root.hidden) root.hidden = true;
      return;
    }
    if (root.hidden) root.hidden = false;
    // The cross-section scrolls under a ring that is only a rectangle.
    if (current && !current.nodeType) current = wayOut(steps[index]) || resolve(steps[index]?.target, context());

    if (!measured) measured = { w: card.offsetWidth, h: card.offsetHeight };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = visibleRect(current);
    // A tip is about one thing. While that is not on the screen, neither is it.
    root.style.visibility = !persist && (!rect || document.querySelector('#panel-host:not([hidden])')) ? 'hidden' : '';
    // The top of the screen the card is allowed to use. Everything above it is
    // the chrome the guide is talking about, and one line of it is the standing
    // order the whole game hangs on.
    const ceiling = cardCeiling(current);
    const floorY = Math.max(ceiling, vh - BOTTOM_SAFE - measured.h);

    if (!rect) {
      // The control is gone or something is over it. Keep the instruction and
      // the way out on screen — a guide you cannot skip because its own target
      // is buried is a guide that has trapped you.
      spot.classList.add('off');
      caret.className = 'tut-caret off';
      place((vw - measured.w) / 2, floorY);
      return;
    }

    spot.classList.remove('off');
    setBox(spot, rect.left - 3, rect.top - 3, rect.width + 6, rect.height + 6);

    // The card never sits on the button that closes a sheet: over one, it goes to the top.
    const prefer = steps[index]?.prefer === 'above' || document.querySelector('.modal') ? 'above' : 'below';
    const roomAbove = rect.top - ceiling - GAP;
    const roomBelow = vh - BOTTOM_SAFE - rect.bottom - GAP;
    let top;
    let side;
    if (prefer === 'above' ? roomAbove >= measured.h : roomBelow >= measured.h) {
      side = prefer;
    } else if (prefer === 'above' ? roomBelow >= measured.h : roomAbove >= measured.h) {
      side = prefer === 'above' ? 'below' : 'above';
    } else {
      side = 'inside';
    }
    if (side === 'above') top = rect.top - GAP - measured.h;
    else if (side === 'below') top = rect.bottom + GAP;
    // Nothing fits beside a target that is most of the screen — the silo, the
    // cross-section — so the card sits on the edge of it the step asked for,
    // which is the edge with nothing to point at on it. `ceiling` is what
    // stops that landing on the chrome instead: on a 390×844 phone the stage
    // starts directly under the standing order, so "above the stage" and "on
    // top of the order" are the same pixels.
    else top = prefer === 'above' ? rect.top + GAP : rect.bottom - GAP - measured.h;

    top = clamp(top, ceiling, floorY);
    const left = clamp(
      rect.left + rect.width / 2 - measured.w / 2,
      EDGE,
      Math.max(EDGE, vw - EDGE - measured.w)
    );
    place(left, top);

    if (side === 'inside') {
      caret.className = 'tut-caret off';
    } else {
      caret.className = 'tut-caret ' + (side === 'above' ? 'down' : 'up');
      caret.style.left = clamp(rect.left + rect.width / 2 - left, 14, measured.w - 14) + 'px';
    }
  }

  // ---- steps -------------------------------------------------------------

  function enter(n, initial = false) {
    index = n;
    tapped = false;
    press = null;
    current = null;
    scrollTries = 0;
    lastCopy = '';
    measured = null;
    const step = steps[index];
    mark = step?.mark ? step.mark(context()) : null;
    // "1 of 1" is not a position, it is an apology. A single-card run — the
    // alert coach — says what it is and shows no dots.
    eyebrow.textContent =
      steps.length > 1 ? `${label} · ${index + 1} of ${steps.length}` : label;
    dots.hidden = steps.length < 2;
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === index));
    skip.textContent = index === steps.length - 1 ? 'Done' : 'Skip';
    // Written to state on every step, so a reload in the middle resumes in the
    // middle. Not flushed to disk here: forcing a write on every step means
    // the silo is saved at moments nothing else would have saved it, and the
    // autosave a few seconds later is what a mid-tutorial reload actually
    // wants — the last state the player was in, not the last one the guide
    // happened to notice.
    if (persist && (!initial || store.state.flags.tutorialStep !== index)) {
      store.dispatch({ type: 'FLAG_SET', flags: { tutorialStep: index } });
    }
    step?.enter?.(context());
  }

  function advance() {
    if (index + 1 >= steps.length) {
      finish(true);
      return false;
    }
    enter(index + 1);
    return true;
  }

  function finish(completed = false) {
    if (!alive) return;
    alive = false;
    cancelAnimationFrame(raf);
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('pointerup', onUp, true);
    document.removeEventListener('pointercancel', onCancel, true);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('orientationchange', onResize);
    root.replaceChildren();
    root.hidden = true;
    root.style.visibility = '';
    if (loop) {
      loop.hold('guide', false);
      loop.setSpeed(store.state.settings.speed ?? 1);
    }
    if (persist) {
      store.dispatch({ type: 'FLAG_SET', flags: { tutorialStep: TUTORIAL_DONE } });
      onPersist?.();
    }
    onEnd?.(completed);
  }

  // ---- geometry ----------------------------------------------------------

  function place(left, top) {
    setBox(card, left, top, null, null);
    // Placed, so it may be seen. See `.tut-card.unplaced`.
    card.classList.remove('unplaced');
  }

  /**
   * The highest the card may sit: under everything in `KEEP_CLEAR` that is
   * currently on screen.
   *
   * Measured live rather than assumed, because all three of those elements
   * come and go — the standing order hides when there is nothing to order, the
   * shift report only exists once something has changed — and a constant would
   * be wrong on the frame either of them appeared.
   *
   * A step is allowed under its own target: the target is what the player is
   * being sent to, and the geometry above always puts the card on the far side
   * of it in any case.
   */
  function cardCeiling(target) {
    let top = EDGE;
    for (const sel of KEEP_CLEAR) {
      const node = document.querySelector(sel);
      if (!node || node.hidden || !node.getClientRects().length) continue;
      if (target?.nodeType && (node === target || node.contains(target) || target.contains(node))) continue;
      top = Math.max(top, node.getBoundingClientRect().bottom + GAP);
    }
    return top;
  }

  /**
   * The target's rect, or null when there is nothing to point at.
   *
   * "Nothing to point at" includes being covered: a panel is absolutely
   * positioned over the cross-section, so the element is still there, still
   * measurable, and completely invisible. Asking the document what is actually
   * at that point is the only answer that survives that.
   */
  function visibleRect(node) {
    if (!node || (node.nodeType && !node.isConnected)) return null;
    const r = node.nodeType ? node.getBoundingClientRect() : node;
    if (r.width < 1 || r.height < 1) return null;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) {
      return null;
    }
    const x = clamp(r.left + r.width / 2, 1, window.innerWidth - 1);
    const y = clamp(r.top + r.height / 2, 1, window.innerHeight - 1);
    const hit = document.elementsFromPoint(x, y).find((n) => n !== spot);
    if (!hit || !(node.nodeType ? node.contains(hit) : hit === renderer.canvas)) return null;
    return r;
  }

  function resolve(target, ctx) {
    try {
      const node = typeof target === 'function' ? target(ctx) : document.querySelector(target);
      // Bring it into view if it isn't. Measured with `visibleRect` rather than
      // against the viewport, because the catalogue row this most often points
      // at is clipped by the panel's own scroller long before it leaves the
      // screen — by the viewport's reckoning it was visible the whole time.
      //
      // A handful of attempts on entering the step, and then it stops. A guide
      // that kept scrolling the list back would be taking the panel off the
      // player every time they looked at something else in it.
      if (node?.nodeType && scrollTries < SCROLL_TRIES && !visibleRect(node)) {
        scrollTries++;
        node.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
      return node || null;
    } catch (err) {
      console.warn('[tutorial] could not resolve a target:', err);
      return null;
    }
  }

  /**
   * Is this node the step's target, or inside it?
   *
   * Asked of the selector as well as of the resolved element, because panels
   * rebuild themselves twice a second and replace every node in them — the
   * element resolved a moment ago can be detached by the time the finger lands
   * on the one that took its place. Same control, same lesson.
   */
  function inTarget(node) {
    if (!node) return false;
    if (current?.isConnected && current.contains(node)) return true;
    const target = steps[index]?.target;
    return typeof target === 'string' && !!node.closest?.(target);
  }

}

/** Write geometry only when it has actually moved: this runs every frame. */
function setBox(node, x, y, w, h) {
  const last = node.__box || (node.__box = {});
  if (last.x !== x) node.style.left = (last.x = x) + 'px';
  if (last.y !== y) node.style.top = (last.y = y) + 'px';
  if (w != null && last.w !== w) node.style.width = (last.w = w) + 'px';
  if (h != null && last.h !== h) node.style.height = (last.h = h) + 'px';
}

export default startTutorial;
