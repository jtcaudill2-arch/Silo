/**
 * decisionView.js — the questions, and the inbox they wait in.
 *
 * An urgent question opens by itself and stops the clock. Anything else waits
 * as a card on the cross-section, with the days it has left, until the player
 * opens it. See sim/decisions.js.
 */

import { BAL } from '../config/balance.js';
import { el, button, clear, toast } from './dom.js';
import { open as openDecisions, get, describe, answer } from '../sim/decisions.js';
import { face } from './face.js';
import { frameCanvas } from '../render/sprites.js';
import { fullName } from '../sim/population.js';
import { describeCost } from '../sim/build.js';
import { on } from '../core/events.js';
import * as audio from '../audio/audio.js';

// A question, or a level somebody else is living on: a card that takes the
// screen and stops the clock. One is up at a time and the rest wait their turn,
// so the clock runs again when the last of them has gone.
let showing = null;
const waiting = [];

/** Open a card by itself, as soon as nothing else has the screen. */
export function whenFree(game, open) {
  waiting.push(open);
  game.loop.hold('card', true);
  queueMicrotask(() => next(game)); // once the shift that raised it has finished
}

function next(game) {
  if (showing) return;
  if (game.battling) {
    const again = () => next(game);
    game.battling.then(again, again);
    return;
  }
  while (!showing && waiting.length) {
    try {
      waiting.shift()();
    } catch (err) {
      console.error('[card] would not open:', err); // and must not hold up the clock or the next one
    }
  }
  game.loop.hold('card', !!showing);
}

export const cardUp = () => !!showing;

/** Keep the screen for something that is not a card, until the function returned is called. */
export function claim(game) {
  showing = { remove() {} };
  game.loop.hold('card', true);
  return () => takeDown(game);
}

export function putUp(game, root, byItself) {
  showing = root;
  game.loop.hold('card', true);
  document.body.append(root);
  if (byItself) settle(root);
}

export function takeDown(game) {
  showing?.remove();
  showing = null;
  // After whatever the answer sets off, which can be a battle.
  queueMicrotask(() => next(game));
}

/** A card nobody asked for opens under a thumb already on its way down. That tap is not an answer. */
function settle(root) {
  const stop = (e) => {
    e.stopPropagation();
    e.preventDefault();
  };
  root.classList.add('settling');
  root.addEventListener('click', stop, true);
  setTimeout(() => {
    root.classList.remove('settling');
    root.removeEventListener('click', stop, true);
  }, BAL.legibility.cardSettleMs);
}

/** Fill #inbox, keep it current, and open urgent questions as they arrive. */
export function mountInbox(store, game) {
  const host = document.getElementById('inbox');
  if (!host) return;
  const paint = () => {
    clear(host);
    // An attack has its own bar across the top; see ui/rivalsView.js.
    const asked = openDecisions(store.state).filter((x) => x.kind !== 'raid_warning').slice(0, 3)
      .map((d) => ({ id: d.id, ...describe(store.state, d) })).filter((q) => q.title);
    const card = (q, title, more = '') => el(
      `button.inbox-card${more}`,
      // Whoever was asking may have died since this was drawn.
      { type: 'button', onclick: () => (get(store.state, q.id) ? openDecision(store, game, q.id) : paint()) },
      el('span.inbox-title', title),
      el('span.inbox-left', q.daysLeft <= 0 ? 'Last chance' : `${q.daysLeft} day${q.daysLeft === 1 ? '' : 's'} left`)
    );
    host.append(...asked.map((q) => card(q, q.title)));
    // Down among the rooms they fold into one, and it opens the soonest.
    const first = asked.slice().sort((x, y) => x.daysLeft - y.daysLeft)[0];
    if (asked.length > 1) host.append(card(first, `${asked.length} choices`, '.inbox-all'));
  };
  on('action:DECISION_ADD', (a) => {
    paint();
    audio.play('radio');
    const { id } = openDecisions(store.state).at(-1);
    if (a.urgent) whenFree(game, () => openDecision(store, game, id, true));
  });
  on('action:DECISION_DONE', paint);
  on('day', paint);
  paint();
}

export function openDecision(store, game, id, byItself = false) {
  if (showing || !get(store.state, id)) return;
  const q = describe(store.state, get(store.state, id));
  const art = q.art ? frameCanvas(q.art, 2) : null;
  const root = el('div.decision', { role: 'dialog', 'aria-modal': 'true', 'aria-label': q.title });
  const close = () => takeDown(game);

  root.append(
    el('div.decision-scrim', { onclick: close }),
    el(
      'div.decision-card',
      art ? el('div.decision-art', art) : null,
      el(
        'div.decision-body',
        el('div.decision-eyebrow', q.eyebrow),
        el('div.decision-title', q.title),
        el('div.decision-text', q.text),
        q.people.length
          ? el('div.decision-people', q.people.map((c) => {
              const best = Object.entries(c.skills || {}).sort((a, b) => b[1] - a[1])[0];
              const grown = c.age >= 16;
              return el('div.decision-person', face(c, store.state, 'decision-face'), el('span', el('b', fullName(c)), el('br'),
                `${Math.floor(c.age)}${grown && best ? ` · ${best[0]} ${Math.round(best[1])}` : ''}${c.radiation > 20 ? ` · ${Math.round(c.radiation)} rad` : ''}`));
            }))
          : null
      ),
      el(
        'div.decision-options',
        q.options.map((o) =>
          el(
            'button.decision-option' + (o.tone ? '.' + o.tone : ''),
            {
              type: 'button', disabled: !!o.blocked,
              onclick: () => {
                const actions = answer(store.state, id, o.id);
                store.dispatchAll(actions);
                // Say what came of it, where the thumb already is.
                const said = actions.map((a) => a.entry || a.crime).filter((x) => x?.text).at(-1);
                if (said) toast(said.text, { good: 'good', plain: '', rad: 'rad', expedition: '' }[said.kind] ?? 'bad', 5200);
                audio.play('confirm');
                close();
                game.playBattles(); // an answer can start a fight
              },
            },
            el('span.decision-label', o.label),
            el('span.decision-detail', [describeCost(o.cost), o.blocked || o.detail].filter(Boolean).join(' · '))
          )
        ),
        button('Decide later', { class: 'ghost', onclick: close })
      )
    )
  );
  putUp(game, root, byItself);
  root.querySelector('.decision-option')?.focus?.({ preventScroll: true });
}

export default { mountInbox, openDecision };
