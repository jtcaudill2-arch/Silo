/**
 * rivalsView.js — the countdown on the main screen: who is coming, when, and
 * about how many. It is there from the announcement until the fight is over.
 */

import { el } from './dom.js';
import { on } from '../core/events.js';
import { attackOn } from '../sim/rivals.js';
import { open as openQuestions } from '../sim/decisions.js';
import { openDecision } from './decisionView.js';

export function mountRivals(store, game, shell) {
  const wrap = document.getElementById('canvas-wrap');
  if (!wrap) return;
  const bar = el('button.rv-bar-attack', {
    type: 'button',
    onclick: () => {
      const q = openQuestions(store.state).find((d) => d.kind === 'raid_warning');
      if (q) openDecision(store, game, q.id);
      else shell.open('military');
    },
  });
  wrap.prepend(bar);

  const paint = () => {
    const a = attackOn(store.state);
    bar.hidden = !a;
    // On the stage, because the alerts hang from that and not from the canvas.
    (wrap.closest('.stage') || wrap).classList.toggle('attack-coming', !!a);
    if (!a) return;
    bar.replaceChildren(
      el('span.rv-bar-text',
        el('b', `${a.name} attacks ${a.when}`),
        el('span', `About ${a.count} people. ${a.ready ? 'The door is braced.' : 'Tap to decide.'}`)),
      el('span.rv-bar-days', a.days ? String(a.days) : 'NOW')
    );
  };
  for (const e of ['action:RIVALS_PATCH', 'action:RAID_RESOLVED', 'action:DECISION_DONE', 'day']) on(e, paint);
  // A new silo, or a save read back in, is a different state altogether.
  let shown = store.state;
  store.subscribe((state) => {
    if (state === shown) return;
    shown = state;
    paint();
  });
  paint();
}

export default { mountRivals };
