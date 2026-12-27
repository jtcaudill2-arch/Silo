/**
 * occupiedView.js — the card for a level somebody else is living on.
 *
 * Who, how many, who we could send and how that would go. It opens by itself
 * when the door gives, and again whenever that level is tapped.
 */

import { el, button, toast } from './dom.js';
import { on } from '../core/events.js';
import { occupantsOf, parties, sendParty, forceOf, salvageFor } from '../sim/occupied.js';
import { raise, open as openDecisions } from '../sim/decisions.js';
import { forecast } from '../sim/battle.js';
import { openDecision } from './decisionView.js';
import { threatFrame } from '../render/battleScene.js';
import { frameCanvas } from '../render/sprites.js';
import { facePortrait } from '../render/portraits.js';
import { fullName } from '../sim/population.js';
import * as audio from '../audio/audio.js';

let ctx = null;
let showing = null;

export function mountOccupied(store, game) {
  ctx = { store, game };
  on('open-level', (floor) => openOccupied(floor));
  // Squatters ask their own question the moment the door opens. Anything else gets this card.
  on('action:EXCAVATION_COMPLETE', (a) => {
    if (a.occupied && a.occupied.enemy !== 'squatters') queueMicrotask(() => openOccupied(a.floor));
  });
  // The battle report does not know what was carried up. Say it once they are back.
  on('action:LOG', ({ entry }) => {
    if (entry.data?.clearance) toast(entry.text, entry.kind === 'good' ? 'good' : 'bad', 5200);
  });
}

export function openOccupied(floor) {
  if (!ctx || showing) return;
  const { store, game } = ctx;
  if (game.battling) {
    game.battling.then(() => openOccupied(floor));
    return;
  }
  const occ = occupantsOf(store.state, floor);
  if (!occ) return;
  const enemy = forceOf(store.state, occ);
  const options = parties(store.state, floor);
  let pick = options[0] || null;

  game.loop.hold('occupied', true);
  audio.play('alert');
  const close = () => {
    root.remove();
    showing = null;
    game.loop.hold('occupied', false);
  };

  const scene = el('div.lodgers', { 'aria-hidden': 'true' });
  const shown = Math.min(7, occ.count);
  for (let i = 0; i < shown; i++) {
    const c = frameCanvas(threatFrame(occ.enemy, i), 3);
    if (c) scene.append(c);
  }

  const crew = el('div.lodgers-crew');
  const send = button('Send them down', {
    class: 'primary',
    onclick: () => {
      store.dispatchAll(sendParty(store.state, floor, pick.key));
      audio.play('confirm');
      close();
      game.playBattles();
    },
  });
  send.disabled = !pick;

  function paint() {
    crew.replaceChildren();
    if (!pick) {
      crew.append(el('div.lodgers-none', 'Nobody is fit to go. Wait for people to heal, or for a squad to come home.'));
      return;
    }
    const f = forecast(pick.ratio, pick.ids.length, null, enemy);
    const [lo, hi] = f.losses;
    crew.append(
      options.length > 1
        ? el('div.lodgers-tabs', options.map((p) => el(
            'button.lodgers-tab' + (p === pick ? '.on' : ''),
            { type: 'button', 'aria-pressed': String(p === pick), onclick: () => { pick = p; audio.play('tap'); paint(); } },
            p.name
          )))
        : el('div.lodgers-party', pick.key === 'scratch' ? 'You have no squad ready. The best four go down with what they have.' : `${pick.name} goes down.`),
      el('div.lodgers-faces', pick.ids.slice(0, 8).map((id) => {
        const c = store.state.citizens[id];
        const p = facePortrait(c, 32);
        if (p) p.className = 'decision-face';
        return el('div.lodgers-face', { title: fullName(c) }, p, el('span', c.firstName));
      })),
      el('div.battle-verdict.' + f.tone, f.verdict),
      el('div.battle-bar', el('i.' + f.tone, { style: { width: `${Math.round(100 * (pick.ratio / (pick.ratio + 1)))}%` } })),
      el('div.battle-losses', hi === 0 ? 'Nobody should be lost.' : lo === hi ? `Expect to lose ${hi}.` : `Expect to lose ${lo} to ${hi} of ${pick.ids.length}.`)
    );
  }
  paint();

  const salvage = Object.entries(salvageFor(floor)).map(([k, v]) => `${v} ${k}`).join(', ');
  const talk = occ.enemy === 'squatters' && !occ.refused
    ? button('Talk to them', {
        onclick: () => {
          close();
          const mine = () => openDecisions(store.state).find((d) => d.kind === 'squatters' && d.data.floor === floor);
          if (!mine()) store.dispatchAll(raise(store.state, 'squatters', { floor }, { urgent: false }));
          if (mine()) openDecision(store, game, mine().id);
        },
      })
    : null;

  const root = el(
    'div.decision',
    { role: 'dialog', 'aria-modal': 'true', 'aria-label': `Floor ${floor} is occupied` },
    el('div.decision-scrim', { onclick: close }),
    el(
      'div.decision-card.lodgers-card',
      scene,
      el(
        'div.decision-body',
        el('div.decision-eyebrow', `Floor ${floor}`),
        el('div.decision-title', `${occ.count} ${enemy.name.toLowerCase()} live here`),
        el('div.decision-text', enemy.def.desc),
        el('div.lodgers-cost', `Nothing here can be restored until they are gone, and it feeds crime. Clear it for about ${salvage}.`),
        crew
      ),
      el('div.decision-options', send, talk, button('Leave them for now', { class: 'ghost', onclick: close }))
    )
  );
  showing = root;
  document.body.append(root);
  send.focus?.({ preventScroll: true });
}

export default { mountOccupied, openOccupied };
