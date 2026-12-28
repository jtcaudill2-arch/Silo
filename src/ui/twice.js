/**
 * twice.js: a double tap presses one thing. What the first tap opened comes up
 * under the finger, and the second must not press whatever that turns out to
 * be. Tapping the same thing again is always let through.
 */
import { BAL } from '../config/balance.js';

let last = null; // {t, x, y, on}: the last press that counted
let now = null; // the one going on
let soon = false; // and whether it came too soon to be meant

/** Drawn again since, it is still the same button. */
const same = (a, b) => a === b || (!!a.id && a.id === b.id) || (!!a.dataset?.act && a.dataset.act === b.dataset?.act);
const pressed = (e) => e.target.closest?.('button, a, input, label, [role=button]') || e.target;

export function mountTwice(doc = document) {
  doc.addEventListener('pointerdown', (e) => {
    now = { x: e.clientX, y: e.clientY, on: pressed(e) };
    soon = !!last && e.timeStamp - last.t < BAL.feel.twiceMs && !same(now.on, last.on) && Math.hypot(now.x - last.x, now.y - last.y) < BAL.feel.twicePx;
  }, true);
  doc.addEventListener('pointerup', (e) => { if (now && !soon) last = { ...now, t: e.timeStamp }; }, true);
  doc.addEventListener('click', (e) => {
    if (!soon || !e.detail) return; // a key, or a click with no finger behind it
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
}

/** For the picture, which has fingers of its own. */
export const tooSoon = () => soon;
