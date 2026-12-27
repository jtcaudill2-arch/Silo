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
import { forecast, costInWords, howMany } from '../sim/battle.js';
import { cardUp, openDecision, putUp, takeDown, whenFree } from './decisionView.js';
import { lineUp } from './cityParts.js';
import { roomPicture } from './pictures.js';
import { face } from './face.js';
import { fullName } from '../sim/population.js';
import * as audio from '../audio/audio.js';

let ctx = null;

export function mountOccupied(store, game) {
  ctx = { store, game };
  on('open-level', (floor) => openOccupied(floor));
  // Squatters ask their own question the moment the door opens. Anything else gets this card.
  on('action:EXCAVATION_COMPLETE', (a) => {
    if (a.occupied && a.occupied.enemy !== 'squatters') whenFree(game, () => openOccupied(a.floor, true));
  });
  // How it went, once they are back, and anybody they found down there.
  on('action:LOG', ({ entry }) => {
    if (entry.data?.clearance) toast(entry.text, entry.kind === 'good' ? 'good' : 'bad', 5200);
  });
}

export function openOccupied(floor, byItself = false) {
  if (!ctx || cardUp()) return;
  const { store, game } = ctx;
  const occ = occupantsOf(store.state, floor);
  if (!occ) return;
  const enemy = forceOf(store.state, occ);
  const options = parties(store.state, floor);
  let pick = options[0] || null;

  audio.play('alert');
  const close = () => takeDown(game);

  // The first room on the level, dark, with whoever lives there standing in it.
  const here = store.state.silo.rooms[store.state.silo.floors[floor - 1]?.slots.find((id) => id != null)];
  const scene = el('div.lodgers', { 'aria-hidden': 'true' },
    here ? roomPicture(here.type, { w: 366, h: 150, width: Math.max(2, here.width), dark: true, cls: 'lodgers-room' }) : null,
    el('div.scene-crowd', lineUp(occ.enemy, Math.min(5, occ.count), 92)));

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
        return el('div.lodgers-face', { title: fullName(c) }, face(c, store.state, 'decision-face'), el('span', c.firstName));
      })),
      el('div.battle-verdict.' + f.tone, f.verdict),
      el('div.battle-bar', el('i.' + f.tone, { style: { width: `${Math.round(100 * f.chance)}%` } })),
      el('div.battle-losses', costInWords(f, pick.ids.length))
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
    { role: 'dialog', 'aria-modal': 'true', 'aria-label': `Level ${floor} is occupied` },
    el('div.decision-scrim', { onclick: close }),
    el(
      'div.decision-card.lodgers-card',
      scene,
      el(
        'div.decision-body',
        el('div.decision-eyebrow', `Level ${floor}`),
        el('div.decision-title', `${howMany(enemy).toLowerCase()} live${occ.count === 1 ? 's' : ''} here`),
        el('div.decision-text', enemy.def.desc),
        el('div.lodgers-cost', `Nothing here can be restored until they are gone, and it feeds crime. You would bring back about ${salvage}.`),
        crew
      ),
      el('div.decision-options', send, talk, button('Leave them for now', { class: 'ghost', onclick: close }))
    )
  );
  putUp(game, root, byItself);
  send.focus?.({ preventScroll: true });
}

export default { mountOccupied, openOccupied };
