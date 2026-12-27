/**
 * coldOpen.js — the first minute.
 *
 * The real silo on the real canvas with the power off: three short lines and
 * one button. Then the levels come on, bottom to top, and the job is said in
 * one sentence. The words are in data/briefing.js.
 */

import { COLD_OPEN } from '../data/briefing.js';
import { el } from './dom.js';
import * as audio from '../audio/audio.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LINES_AT = [250, 2000, 4600]; // ms after which each line shows itself
const PER_FLOOR = 620;

export function runColdOpen({ store, renderer }) {
  const state = store.state;
  const still = !!state.settings.reducedMotion;
  const open = state.silo.floors.filter((f) => f.excavated).map((f) => f.n);
  renderer.blackout = new Set();
  document.body.classList.add('cold');

  return new Promise((resolve) => {
    const lines = el('div.cold-lines', COLD_OPEN.dark.map((t) => el('p', t)));
    const go = el('button.cold-go', { type: 'button' }, COLD_OPEN.button);
    const root = el('div.cold-open', { role: 'dialog', 'aria-label': 'The silo is dark' }, el('div.cold-mark', 'Silo 12'), lines, go);
    document.body.appendChild(root);

    // One line at a time, and a tap anywhere hurries it along.
    let shown = 0;
    const next = () => {
      if (shown < lines.children.length) lines.children[shown++].classList.add('in');
      if (shown === lines.children.length) go.classList.add('in');
    };
    const timers = LINES_AT.map((ms) => setTimeout(next, still ? 0 : ms));
    root.addEventListener('pointerdown', (e) => { if (!e.target.closest('.cold-go')) next(); });

    go.addEventListener('click', throwBreaker, { once: true });

    async function throwBreaker() {
      timers.forEach(clearTimeout);
      root.classList.add('thrown');
      await audio.start();
      audio.play('breaker');
      await wait(still ? 0 : 520);
      // From the plant up: the generators are on the lowest level that is open.
      for (const n of [...open].reverse()) {
        renderer.lightFloor(n);
        audio.play('restore');
        await wait(still ? 0 : PER_FLOOR);
      }
      renderer.blackout = null;
      lines.replaceChildren(el('h1', COLD_OPEN.heading), ...COLD_OPEN.lit.map((t) => el('p.in', t)));
      const begin = el('button.cold-go.in', { type: 'button', onclick: leave }, COLD_OPEN.begin);
      go.replaceWith(begin);
      root.classList.remove('thrown');
      begin.focus();
    }

    async function leave() {
      root.classList.add('gone');
      document.body.classList.remove('cold');
      await wait(still ? 0 : 400);
      root.remove();
      resolve();
    }
  });
}

export default runColdOpen;
