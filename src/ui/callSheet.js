/**
 * callSheet.js — somebody is at the door.
 *
 * Two states. Waiting: a card at the foot of the cross-section with a face on
 * it, which does not stop anything and does not go away until it is answered
 * or they give up. Answering: the clock stops, the question fills the screen,
 * and there is no way to dismiss it that is not one of the answers or leaving
 * them standing there.
 */

import { pendingCall, answer } from '../sim/calls.js';
import { fullName } from '../sim/population.js';
import { portraitEl } from './portrait.js';
import { el, button } from './dom.js';
import { on } from '../core/events.js';
import * as audio from '../audio/audio.js';

export function bindCalls({ store, shell }) {
  const host = document.getElementById('door');
  if (!host) return;
  let shownKey = null;
  let open = false;

  const render = () => {
    const call = open ? null : pendingCall(store.state);
    const key = call ? `${call.id}:${store.state.calls.pending.at}:${call.shiftsLeft <= 2}` : null;
    if (key === shownKey) return;
    shownKey = key;
    host.replaceChildren();
    host.hidden = !call;
    if (!call) return;
    const face = call.face ? portraitEl(call.face, 'door-face') : null;
    host.appendChild(
      el('button.door-card' + (call.shiftsLeft <= 2 ? '.leaving' : ''), { type: 'button', onclick: () => openCall() },
        face,
        el('span.door-main',
          el('span.door-eyebrow', call.shiftsLeft <= 2 ? 'About to leave' : 'At your door'),
          el('span.door-title', call.title)),
        el('span.door-go', 'Answer'))
    );
  };

  function openCall() {
    const call = pendingCall(store.state);
    if (!call || open) return;
    open = true;
    render();
    const speed = store.state.settings.speed || 1;
    shell.setSpeed(0);
    audio.play('panel');

    const panel = el('div.call', { role: 'dialog', 'aria-modal': 'true', 'aria-label': call.title });
    const wrap = el('div.call-wrap', el('div.modal-scrim.call-scrim'), panel);
    const close = () => {
      wrap.remove();
      open = false;
      shell.setSpeed(speed);
      shell.markDirty();
      render();
    };

    const choices = el('div.call-choices', call.options.map((o) =>
      el('button.call-choice' + (o.face ? '.faced' : ''), {
        type: 'button', disabled: o.blocked,
        onclick: () => {
          const result = answer(store.state, o.i);
          if (!result) return;
          store.dispatchAll(result.actions);
          audio.play('confirm');
          showOutcome(result.text, o.label);
        },
      },
      o.face ? portraitEl(o.face, 'call-choice-face') : null,
      el('span.call-choice-main', el('span.call-choice-label', o.label), el('span.call-choice-hint', o.hint || '')))
    ));

    panel.append(
      el('div.call-head',
        call.face ? portraitEl(call.face, 'call-face') : null,
        el('div', el('div.call-eyebrow', call.face ? fullName(call.face) : 'Mayor'), el('div.call-title', call.title))),
      el('div.call-text', call.text),
      choices,
      el('button.call-later', { type: 'button', onclick: close }, 'Let them wait')
    );
    document.body.appendChild(wrap);

    function showOutcome(text, label) {
      panel.replaceChildren(
        el('div.call-eyebrow', 'You said'),
        el('div.call-title', label),
        el('div.call-text.outcome', text),
        button('Back to the silo', { class: 'primary wide', onclick: close })
      );
    }
  }

  on('call', () => { audio.play('knock'); });
  store.subscribe(render);
  render();
  return { open: openCall, render };
}

export default bindCalls;
