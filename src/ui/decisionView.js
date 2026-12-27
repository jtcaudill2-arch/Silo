/**
 * decisionView.js — the questions, and the inbox they wait in.
 *
 * An urgent question opens by itself and stops the clock. Anything else waits
 * as a card on the cross-section, with the days it has left, until the player
 * opens it. See sim/decisions.js.
 */

import { el, button, clear, toast } from './dom.js';
import { open as openDecisions, get, describe, answer } from '../sim/decisions.js';
import { facePortrait } from '../render/portraits.js';
import { frameCanvas } from '../render/sprites.js';
import { fullName } from '../sim/population.js';
import { on } from '../core/events.js';
import * as audio from '../audio/audio.js';

let showing = null;

/** Fill #inbox, keep it current, and open urgent questions as they arrive. */
export function mountInbox(store, game) {
  const host = document.getElementById('inbox');
  if (!host) return;
  const paint = () => {
    clear(host);
    // An attack has its own bar across the top; see ui/rivalsView.js.
    for (const d of openDecisions(store.state).filter((x) => x.kind !== 'raid_warning').slice(0, 3)) {
      const q = describe(store.state, d);
      if (!q) continue;
      host.append(
        el(
          'button.inbox-card',
          { type: 'button', onclick: () => openDecision(store, game, d.id) },
          el('span.inbox-title', q.title),
          el('span.inbox-left', q.daysLeft <= 0 ? 'Last chance' : `${q.daysLeft} day${q.daysLeft === 1 ? '' : 's'} left`)
        )
      );
    }
  };
  on('action:DECISION_ADD', (a) => {
    paint();
    audio.play('radio');
    if (a.urgent) queueMicrotask(() => openNext(store, game));
  });
  on('action:DECISION_DONE', paint);
  on('day', paint);
  paint();
}

/** Urgent ones open one after another, never on top of each other or a battle. */
function openNext(store, game) {
  if (showing) return;
  if (game.battling) {
    game.battling.then(() => openNext(store, game));
    return;
  }
  const newest = openDecisions(store.state).at(-1);
  if (newest) openDecision(store, game, newest.id);
}

export function openDecision(store, game, id) {
  if (showing || !get(store.state, id)) return;
  const q = describe(store.state, get(store.state, id));
  game.loop.hold('decision', true);
  const art = q.art ? frameCanvas(q.art, 2) : null;
  const root = el('div.decision', { role: 'dialog', 'aria-modal': 'true', 'aria-label': q.title });
  showing = root;

  const close = () => {
    root.remove();
    showing = null;
    game.loop.hold('decision', false);
  };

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
              const p = facePortrait(c, 32);
              p.className = 'decision-face';
              const best = Object.entries(c.skills || {}).sort((a, b) => b[1] - a[1])[0];
              const grown = c.age >= 16;
              return el('div.decision-person', p, el('span', el('b', fullName(c)), el('br'),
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
            el('span.decision-detail', [costText(o.cost), o.blocked || o.detail].filter(Boolean).join(' · '))
          )
        ),
        button('Decide later', { class: 'ghost', onclick: close })
      )
    )
  );
  document.body.append(root);
  root.querySelector('.decision-option')?.focus?.({ preventScroll: true });
}

function costText(cost) {
  return Object.entries(cost || {}).map(([k, v]) => `${v} ${k}`).join(', ');
}

export default { mountInbox, openDecision };
