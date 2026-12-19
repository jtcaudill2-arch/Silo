/**
 * coldOpen.js — the first minute.
 *
 * It used to be two pages of a letter. The letter is good and it is still in
 * Settings, but the silo is right there behind it, and the first thing this
 * game has to say is better done than read: the building is dark, there are
 * people in it, and you are the one standing at the switch.
 *
 * So the real silo is on the real canvas with the lights off. Three short
 * lines. One button. Then the levels come on, bottom to top, and everybody in
 * them looks up.
 */

import { BAL } from '../config/balance.js';
import { SLOT_W, FLOOR_H } from '../render/canvas.js';
import { el } from './dom.js';
import * as audio from '../audio/audio.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function coldOpenLines(state) {
  const lit = state.silo.floors.filter((f) => f.excavated).length;
  const names = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
  return [
    `${BAL.silo.totalFloors} levels. ${names[lit] || lit} of them have anybody left on them.`,
    'The breaker went at four this morning. The mayor went up the ladder to see why, and the ladder has been empty since.',
    `${state.citizenIds.length} people are standing in the dark, and one of them has just called you Mayor.`,
  ];
}

export function runColdOpen({ store, renderer }) {
  const state = store.state;
  const fx = renderer.fx;
  const reduced = !!state.settings.reducedMotion;
  const lit = state.silo.floors.filter((f) => f.excavated).map((f) => f.n);
  fx.blackout = {};
  renderer.focusFloor(Math.ceil(lit.length / 2) + 1, true);
  document.body.classList.add('cold');

  return new Promise((resolve) => {
    const lines = coldOpenLines(state);
    const body = el('div.cold-lines', lines.map((t) => el('p', t)));
    const go = el('button.cold-go', { type: 'button' }, el('span', 'Throw the breaker'));
    const root = el('div.cold-open', { role: 'dialog', 'aria-label': 'The silo is dark' },
      el('div.cold-mark', 'Silo 12'), body, go);
    document.body.appendChild(root);

    // One line at a time, and a tap anywhere hurries it along.
    let shown = 0;
    const showNext = () => {
      if (shown < lines.length) body.children[shown++].classList.add('in');
      if (shown >= lines.length) go.classList.add('in');
    };
    const timers = reduced ? [] : [250, 1900, 5200].map((ms) => setTimeout(showNext, ms));
    if (reduced) for (const _ of lines) showNext();
    root.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.cold-go')) return;
      showNext();
    });

    go.addEventListener('click', async () => {
      if (root.classList.contains('thrown')) return;
      timers.forEach(clearTimeout);
      root.classList.add('thrown');
      await audio.start();
      audio.play('breaker');
      fx.shake = reduced ? 0 : 2.4;
      await wait(reduced ? 60 : 520);
      // From the plant up: the generators are on the bottom lit level.
      for (const n of [...lit].reverse()) {
        fx.blackout[n] = 1;
        const seen = new Set();
        for (const id of state.silo.floors[n - 1].slots) {
          if (id == null || seen.has(id)) continue;
          seen.add(id);
          fx.wake(state.silo.rooms[id], SLOT_W, FLOOR_H);
        }
        audio.play('light');
        await wait(reduced ? 60 : 640);
      }
      fx.blackout = null;
      body.replaceChildren(el('p.in', 'They are all looking at you.'));
      go.remove();
      await wait(reduced ? 500 : 1700);
      root.classList.add('gone');
      document.body.classList.remove('cold');
      await wait(reduced ? 0 : 420);
      root.remove();
      resolve();
    });
  });
}

export default runColdOpen;
