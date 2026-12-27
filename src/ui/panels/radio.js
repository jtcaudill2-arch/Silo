/**
 * radio.js — the world board.
 *
 * Twenty silos including yours, what you know about each, and what you can
 * say to them. The memory list is shown in full on a silo's card, because
 * "they remember" is only a real mechanic if the player can see the ledger
 * they are being judged against.
 */

import { BAL } from '../../config/balance.js';
import { siloDef, ARCHETYPES, PLAYER_SILO_ID } from '../../data/silos.js';
import {
  availableActions, evaluate, perform, refusal, waitFor, bundleValue, hasTreaty,
  conquestState, canAdvance, CONQUEST_STAGES,
} from '../../sim/diplomacy.js';
import { canLaunchRun, siegeForecast } from '../../sim/conquest.js';
import { launchConquest, canLaunch } from '../../sim/expedition.js';
import { squadMembers } from '../../sim/military.js';
import { inRange, sweepBand, playerPower, league } from '../../sim/world.js';
import { attackOn, enemies, placeOf } from '../../sim/rivals.js';
import { open as openQuestions } from '../../sim/decisions.js';
import { lockReason } from '../../sim/unlocks.js';
import { el, button, row, sectionLabel, emptyState, meter, chip, toast, modal, humanise, emblem } from '../dom.js';

let tab = 'league';

const atWar = (silo) => hasTreaty(silo, 'war', PLAYER_SILO_ID);
const allied = (silo) => hasTreaty(silo, 'alliance', PLAYER_SILO_ID);
/** Until the radio reaches somebody, this panel is what people have heard. */
const canTransmit = (s) => (s.world.radioTier || 0) > 0;

const CONTACT_LABEL = {
  none: 'no contact', radio: 'in contact', trade: 'trading',
  allied: 'allied', hostile: 'hostile', war: 'AT WAR', satellite: 'satellite',
};

export const radioPanel = {
  id: 'radio',
  title: 'World',
  nav: 'World',
  subtitle: (s) => {
    const known = Object.values(s.world.silos).filter((x) => x.known).length;
    return `${known}/19 known`;
  },

  badge(state) {
    return openQuestions(state).filter((d) => d.kind === 'call_to_arms' || d.kind === 'tithe').length;
  },

  // Second of the gated systems: Radio Range I is the cheapest root that
  // opens a panel and needs nothing from outside, which is what puts it ahead
  // of the surface. The condition and the sentence live in sim/unlocks.js.
  locked(state) {
    return lockReason(state, 'radio');
  },

  /** Where a standing order leads: that silo's card, with the offer already made up. */
  show(order, state, shell) {
    const silo = state.world.silos[order.siloId];
    tab = 'board';
    if (order.id === 'trade') {
      openOffer(state, shell, silo, availableActions(state, silo).find((a) => a.id === 'trade'), null, order.offer);
    } else if (order.id === 'conquest') openSilo(state, shell, silo, '.conquest-go');
  },

  render(state, shell) {
    const body = el('div.panel-body');
    const tabs = el(
      'div.tabs',
      tabBtn('league', 'League', shell),
      tabBtn('board', 'Silos', shell),
      tabBtn('traffic', 'Traffic', shell)
    );

    if (tab === 'league') {
      renderLeague(state, body, shell);
      return el('div', { style: { display: 'contents' } }, tabs, body);
    }

    if (tab === 'traffic') {
      renderTraffic(state, body);
      return el('div', { style: { display: 'contents' } }, tabs, body);
    }

    body.appendChild(
      el(
        'div.grid-3',
        tile('Radio range', canTransmit(state) ? `${BAL.diplomacy.radioRangeTiers[state.world.radioTier - 1] ?? 0} silos` : 'none'),
        tile('Allies', Object.values(state.world.silos).filter(allied).length, 'good'),
        tile('At war', Object.values(state.world.silos).filter(atWar).length, 'bad')
      )
    );

    const silos = Object.values(state.world.silos).sort((a, b) => a.id - b.id);
    const known = silos.filter((s) => s.known);
    const unknown = silos.filter((s) => !s.known);

    if (!canTransmit(state)) {
      body.appendChild(el('div.note.warn', 'You can hear them, but nobody hears you. Restore and crew a Radio Room to transmit.'));
    }
    body.appendChild(sectionLabel('Known'));
    if (!known.length) body.appendChild(emptyState('Nothing but static so far.'));
    for (const silo of known) body.appendChild(siloRow(state, shell, silo));

    if (unknown.length) {
      body.appendChild(sectionLabel(`Not found yet: ${unknown.length} silos`));
      body.appendChild(
        el(
          'div.note',
          'Nineteen were built alongside yours. Expeditions and better radio range find the rest.'
        )
      );
      if (canTransmit(state)) body.appendChild(
        el(
          'div.pad',
          button(`Sweep the band: ${BAL.diplomacy.sweepPower} power`, {
            class: 'wide',
            onclick: () => sweep(shell),
          })
        )
      );
    }

    return el('div', { style: { display: 'contents' } }, tabs, body);
  },
};

function tabBtn(id, label, shell) {
  return el(
    'button.tab' + (tab === id ? '.active' : ''),
    { type: 'button', onclick: () => {
      tab = id;
      shell.renderPanel(true);
      const b = document.querySelector('.panel-body');
      if (b) b.scrollTop = 0;
    } },
    label
  );
}

function siloRow(state, shell, silo) {
  const def = siloDef(silo.id);
  const reach = inRange(state, silo);
  const rep = silo.reputation;
  const repCls = rep > 25 ? 'good' : rep < -25 ? 'bad' : '';

  return el(
    'button.silo-row' + (silo.status === 'collapsed' ? '.collapsed' : '') + (atWar(silo) ? '.war' : ''),
    { type: 'button', onclick: () => openSilo(state, shell, silo) },
    el('div.silo-n.mono', String(silo.id)),
    el(
      'div.silo-main',
      el('div.silo-name', silo.name, silo.id === PLAYER_SILO_ID ? el('span.silo-you', ' (you)') : null),
      el(
        'div.silo-sub',
        silo.status === 'collapsed'
          ? 'Collapsed. Nobody is answering.'
          : `${ARCHETYPES[silo.archetype]?.name || 'Unknown'} · ${silo.mayorName || 'no known mayor'}`
      ),
      el(
        'div.silo-meta',
        chip(CONTACT_LABEL[silo.contact] || silo.contact, contactClass(silo)),
        silo.status !== 'collapsed' ? chip(silo.status) : null,
        !reach && silo.contact === 'none' ? chip('out of range', 'warn') : null,
        def?.specialty ? chip(def.specialty) : null
      )
    ),
    el(
      'div.silo-right',
      el('div.silo-rep.mono' + (repCls ? '.' + repCls : ''), rep > 0 ? `+${Math.round(rep)}` : Math.round(rep)),
      el('div.silo-rep-k', 'rep')
    )
  );
}

function contactClass(silo) {
  if (atWar(silo)) return 'bad';
  if (silo.contact === 'allied' || silo.contact === 'trade') return 'good';
  if (silo.contact === 'hostile') return 'bad';
  return '';
}

// ------------------------------------------------------------- silo card ---

function openSilo(state, shell, silo, at = null) {
  const def = siloDef(silo.id);
  const body = el('div');

  if (silo.id === PLAYER_SILO_ID) {
    const mine = playerPower(state);
    body.appendChild(el('div.note', 'Yours. This is how the rest of the board reads you.'));
    body.appendChild(powerBars(mine));
    const h0 = modal({ title: silo.name, body, actions: [button('Close', { onclick: () => h0.close() })] });
    return;
  }

  body.appendChild(el('div.note', def?.hook || ''));

  if (silo.status === 'collapsed') {
    const by = state.world.silos[silo.takenBy]?.name;
    body.appendChild(el('div.note.warn', by ? `${by} took it. Nobody answers there now.` : 'Nobody answers there now.'));
  } else {
    body.appendChild(powerBars(silo.power));
    body.appendChild(sectionLabel('Disposition'));
    body.appendChild(dispositionBars(silo.disposition));
  }

  // ---- reputation and memory ---------------------------------------------
  if (silo.status !== 'collapsed') {
    body.appendChild(sectionLabel('Standing'));
    body.appendChild(
      el(
        'div.pad',
        meter(silo.reputation + 100, 200, silo.reputation > 0 ? 'good' : 'bad'),
        el('div.note', reputationProse(silo))
      )
    );
  }

  if ((silo.memory || []).length) {
    body.appendChild(sectionLabel('What they remember'));
    for (const m of [...silo.memory].reverse().slice(0, 10)) {
      body.appendChild(
        el(
          'div.memory' + (m.weight >= 0 ? '.good' : '.bad'),
          el('span.memory-day.mono', `D${m.day}`),
          el('span.memory-text', m.text),
          el('span.memory-w.mono', m.weight > 0 ? `+${m.weight.toFixed(1)}` : m.weight.toFixed(1))
        )
      );
    }
    body.appendChild(
      el('div.note', 'Memories fade but never clear. A broken deal is on this list for good.')
    );
  }

  // ---- treaties -----------------------------------------------------------
  if ((silo.treaties || []).length) {
    body.appendChild(sectionLabel('Treaties'));
    for (const t of silo.treaties) {
      body.appendChild(
        row({
          title: humanise(t.kind),
          sub: t.with === PLAYER_SILO_ID ? `Signed day ${t.since}.` : `With Silo ${t.with}.`,
        })
      );
    }
  }

  // ---- actions ------------------------------------------------------------
  if (silo.status !== 'collapsed' && silo.contact !== 'satellite') body.appendChild(needsLine(silo));
  const actions = canTransmit(state) && silo.status !== 'collapsed' ? availableActions(state, silo) : [];
  if (actions.length) body.appendChild(sectionLabel('Transmit'));
  else if (silo.status !== 'collapsed') body.appendChild(el('div.note.warn', 'You need a radio to talk to them. Restore and crew a Radio Room to transmit.'));
  if (actions.length && !inRange(state, silo) && silo.contact === 'none') {
    body.appendChild(el('div.note.warn', 'Out of radio range. Research a longer range, or find them on foot.'));
  }
  const grid = el('div.diplo-grid');
  for (const action of actions) {
    // Odds only for a plain question. What they make of goods depends on the
    // goods, and the next screen works that out as they go on the table.
    const goods = action.give || action.want;
    const verdict = goods || action.id === 'war' ? null : evaluate(state, silo, { action: action.id, give: {}, want: {} });
    const wait = refusal(state, silo, action.id);
    const days = waitFor(state, silo, action.id);
    grid.appendChild(
      el(
        'button.diplo-btn' + (action.hostile ? '.hostile' : ''),
        {
          type: 'button',
          disabled: !!wait || (!inRange(state, silo) && silo.contact === 'none'),
          title: action.desc,
          onclick: () => {
            if (goods) openOffer(state, shell, silo, action, h);
            else if (action.id === 'war') confirmWar(shell, silo, h);
            else transmit(shell, silo, action.id, {}, h);
          },
        },
        el('span.diplo-label', action.label),
        wait
          ? el('span.diplo-odds.rv-wait', days ? `in ${days} day${days === 1 ? '' : 's'}` : 'nothing to share')
          : goods
          ? el('span.diplo-odds', 'choose what to send')
          : verdict
          ? el(
              'span.diplo-odds.mono' + (verdict.accepted ? '.good' : '.bad'),
              verdict.accepted ? 'likely' : 'unlikely'
            )
          : null
      )
    );
  }
  body.appendChild(grid);

  // ---- conquest -----------------------------------------------------------
  if (silo.status !== 'collapsed' && silo.contact !== 'satellite') {
    body.appendChild(sectionLabel('Taking it'));
    const c = conquestState(state, silo.id);
    const check = canAdvance(state, silo.id);
    for (const stage of CONQUEST_STAGES) {
      const done = stageIndex(c.stage) > stageIndex(stage.id);
      const current = (c.stage || 'scout') === stage.id;
      body.appendChild(
        el(
          'div.conquest-stage' + (done ? '.done' : current ? '.current' : ''),
          el('div.conquest-name', stage.name, done ? emblem('check', 16) : null),
          el('div.conquest-desc', stage.desc),
          current && !check.ok ? el('div.conquest-why', check.reason) : null
        )
      );
    }
    // The button this panel spent six phases describing and never had. Until
    // it existed the four stages above were a status readout of a ladder with
    // no rungs: `CONQUEST_PATCH` was dispatched from nowhere in src/, so no
    // amount of playing could move a conquest off 'scout'.
    body.appendChild(conquestLaunch(state, shell, silo));
    body.appendChild(
      el(
        'div.note',
        // "contribute at 40%" reads as 40% of a silo whose economy bar shows
        // 97. It is 40% of a flat daily figure, scaled again by economy and
        // again by the holding's own order — so the honest thing to show is
        // what actually arrives.
        'Four stages, each a separate expedition on the Silo approach band. A held silo sends back ' +
          `about ${satelliteYieldEstimate(silo)} crates a day once it settles, needs a garrison squad ` +
          `standing on it, and costs ${Math.abs(BAL.conquest.satelliteOrderPerDay)} Order a day. ` +
          'Two is comfortable. Five will break you.'
      )
    );
  }

  const h = modal({
    title: `${silo.name} · Silo ${silo.id}`,
    body,
    wide: true,
    actions: [button('Close', { onclick: () => h.close() })],
  });
  if (at) body.querySelector(at)?.scrollIntoView({ block: 'center' });
}

/** Say it to them, then say on screen what they answered and what it changed. */
function transmit(shell, silo, action, offer, ...sheets) {
  const before = silo.reputation;
  const acts = perform(shell.store.state, silo.id, action, offer);
  const why = acts.length ? null : refusal(shell.store.state, silo, action, offer);
  shell.store.dispatchAll(acts);
  const now = shell.store.state.world.silos[silo.id];
  const yes = acts.some((a) => a.type === 'SILO_PATCH' && a.patch.lastOffer?.accepted);
  const said = acts.find((a) => a.type === 'LOG')?.entry.text || why || 'Nothing was sent.';
  const moved = Math.round(now.reputation) - Math.round(before);
  toast(moved ? `${said} Standing ${moved > 0 ? '+' : ''}${moved}.` : said, yes ? 'good' : 'bad', 5200);
  for (const h of sheets) h?.close();
  shell.renderPanel(true);
}

function confirmWar(shell, silo, parent) {
  const h = modal({
    title: `Declare war on ${silo.name}?`,
    body: el('div.note', `Every pact and trade with ${silo.name} ends today, and they will come for you more often. The other silos will think less of you.`),
    actions: [
      button('Cancel', { onclick: () => h.close() }),
      button('Declare war', { class: 'danger', onclick: () => transmit(shell, silo, 'war', {}, h, parent) }),
    ],
  });
}

/** What each part of their answer is about. */
const TERMS = {
  offer: 'Your offer', reputation: 'Your standing', fear: 'Afraid of you', honesty: 'You keep your word',
  memory: 'What they remember', paranoia: 'You are arming', action: 'What you ask of them',
};

/** What to put on the table: goods they are short of are worth more to them. */
function needsLine(silo) {
  const short = (silo.needs || []).filter((k) => OFFERABLE.includes(k));
  return el('div.note', short.length ? `They need: ${short.map((k) => humanise(k).toLowerCase()).join(', ')}.` : 'They are not short of anything you can send.');
}

/**
 * Send a squad on the current stage, or say exactly why not.
 *
 * Two gates have to pass and they fail for different reasons, so both are
 * reported rather than collapsed into one "cannot": `canLaunchRun` knows
 * about the conquest ladder (charges unresearched, defences unmapped), and
 * `canLaunch` knows about going outside at all (no suits, no supplies, the
 * airlock is too small). A player told only "you cannot do this" goes looking
 * in the wrong panel.
 */
function conquestLaunch(state, shell, silo) {
  const gate = canLaunchRun(state, silo.id);
  const stage = CONQUEST_STAGES.find((s) => s.id === gate.stage);
  const label = stage ? `Send a squad: ${stage.name}` : 'Send a squad';

  if (!gate.ok) return el('div.conquest-why', gate.reason);

  const squads = state.military.squadIds
    .map((id) => state.military.squads[id])
    .filter((sq) => !sq.deployed && squadMembers(state, sq.id).length >= BAL.military.squadMin);

  if (!squads.length) return el('div.conquest-why', 'No squad of ' + BAL.military.squadMin + '+ is standing by.');

  // Every standing squad fails `canLaunch` for the same reason far more often
  // than not — suits and supplies are silo-wide — so the first refusal is a
  // fair thing to show, and it is the one the player has to fix.
  const able = squads.filter((sq) => canLaunch(state, sq.id, BAL.conquest.band).ok);
  const odds = new Map(able.map((sq) => [sq, siegeForecast(state, silo.id, sq.id)]));
  // For a fight, the squad with the best chance of it.
  const ready = able.sort((a, b) => (odds.get(b)?.ratio ?? 0) - (odds.get(a)?.ratio ?? 0))[0];
  if (!ready) {
    return el('div.conquest-why', canLaunch(state, squads[0].id, BAL.conquest.band).reason);
  }

  const says = odds.get(ready);
  return el('div', says ? el(`div.offer-verdict.${says.tone}`, `About ${says.count} people to beat. ${says.verdict}${gate.stage === 'hold' ? ' That is the first fight.' : ''}`) : null, button(`${label} (${ready.name})`, {
    class: 'conquest-go',
    onclick: () => {
      // Report what happened, not what was attempted.
      //
      // `launchConquest` returns [] on the in-flight guard and on any
      // `canLaunch` failure, and this toasted regardless. The modal is a
      // one-shot DOM tree — `renderPanel` redraws the panel behind it, not
      // this — so the button and its captured squad stay on screen after the
      // first launch, and pressing it again said "Second is on its way" while
      // dispatching nothing at all.
      const acts = launchConquest(shell.store.state, ready.id, silo.id);
      if (!acts.length) {
        // Three things can refuse it — the ladder, the supplies, or a run
        // already in flight — and only the first two carry a reason.
        const now = shell.store.state;
        const why = canLaunchRun(now, silo.id).reason
          || canLaunch(now, ready.id, BAL.conquest.band).reason
          || `${ready.name} is already out.`;
        toast(why);
        shell.renderPanel(true);
        return;
      }
      shell.store.dispatchAll(acts);
      toast(`${ready.name} is on its way to ${silo.name}.`);
      shell.renderPanel(true);
    },
  }));
}

/**
 * What a holding would actually send home, per day, once its order has warmed.
 *
 * Shown rather than the efficiency percentage because the percentage is not
 * the number the player gets: it is one of three multipliers on a flat base.
 */
function satelliteYieldEstimate(silo) {
  const Q = BAL.conquest;
  const scale = ((silo?.power?.economy ?? 50) / 100) * Q.satelliteEfficiency;
  return Math.round((Q.satelliteYieldPerDay + Q.satelliteChitsPerDay) * scale);
}

function stageIndex(id) {
  const i = CONQUEST_STAGES.findIndex((s) => s.id === id);
  return i < 0 ? 0 : i;
}

function powerBars(power) {
  const wrap = el('div.power-bars');
  for (const [k, v] of Object.entries(power)) {
    wrap.appendChild(
      el(
        'div.power-bar',
        el('span.power-k', humanise(k)),
        meter(v, 100, v > 66 ? 'good' : v < 33 ? 'bad' : ''),
        el('span.power-v.mono', Math.round(v))
      )
    );
  }
  return wrap;
}

function dispositionBars(d) {
  const wrap = el('div.power-bars');
  for (const [k, v] of Object.entries(d)) {
    wrap.appendChild(
      el(
        'div.power-bar',
        el('span.power-k', humanise(k)),
        meter(v * 100, 100, k === 'honesty' ? (v > 0.7 ? 'good' : '') : v > 0.7 ? 'bad' : ''),
        el('span.power-v.mono', Math.round(v * 100))
      )
    );
  }
  return wrap;
}

function reputationProse(silo) {
  const r = silo.reputation;
  if (r > 60) return 'They would take your call at any hour.';
  if (r > 25) return 'Warm. They think Silo 12 is worth knowing.';
  if (r > -10) return 'Neutral. You are a frequency to them, not a friend.';
  if (r > -50) return 'Cold. They have reasons, and they are on the list below.';
  return 'They would like to see Silo 12 stop transmitting.';
}

// ----------------------------------------------------------------- offers ---

const OFFERABLE = ['food', 'water', 'scrap', 'parts', 'alloy', 'meds', 'ammo', 'fuel', 'filters', 'chits'];

function openOffer(state, shell, silo, action, parent, offer = {}) {
  const give = { ...offer.give };
  const want = { ...offer.want };

  const body = el('div');
  const render = () => {
    body.replaceChildren();
    body.appendChild(el('div.note', action.desc));
    body.appendChild(needsLine(silo));
    const said = el('div.offer-said');
    body.appendChild(said);

    if (action.give) {
      body.appendChild(sectionLabel('You send'));
      for (const k of OFFERABLE) {
        const have = Math.floor(state.resources[k] || 0);
        if (have <= 0) continue;
        body.appendChild(stepper(k, give, have, render));
      }
    }
    if (action.want) {
      body.appendChild(sectionLabel('You ask for'));
      for (const k of OFFERABLE) {
        body.appendChild(stepper(k, want, 400, render));
      }
    }

    const empty = action.give && bundleValue(give) <= 0;
    const verdict = evaluate(state, silo, { action: action.id, give, want });
    const no = empty ? null : refusal(state, silo, action.id, { give, want });
    if (no) said.appendChild(el('div.note.warn', no));
    if (empty) said.appendChild(el('div.note', 'Choose what to send, and you will see what they think of it.'));
    else if (!no) said.appendChild(
      el(
        'div.offer-verdict' + (verdict.accepted ? '.good' : '.bad'),
        el('div.offer-headline', !verdict.accepted ? 'They would refuse this.'
          : action.want && verdict.score > verdict.threshold * 2 ? 'They would take this, and could give you more for it.' : 'They would take this.'),
        el(
          'div.offer-terms',
          ...Object.entries(verdict.terms)
            .filter(([, v]) => Math.abs(v) > 0.5)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) =>
              el('span.offer-term' + (v > 0 ? '.up' : '.down'), `${TERMS[k] || humanise(k)} ${v > 0 ? '+' : ''}${Math.round(v)}`)
            )
        ),
        el('div.offer-score.mono', `${Math.round(verdict.score)} in all, and they want ${verdict.threshold}`)
      )
    );

    go.disabled = !!no || empty;
  };

  const go = button('Transmit', { class: 'primary', onclick: () => transmit(shell, silo, action.id, { give, want }, h, parent) });
  render();
  const h = modal({ title: `${action.label}: ${silo.name}`, body, actions: [button('Cancel', { onclick: () => h.close() }), go] });
}

function stepper(key, bundle, max, onChange) {
  const value = bundle[key] || 0;
  const step = max > 200 ? 25 : max > 60 ? 10 : 5;
  return el(
    'div.stepper',
    el('span.stepper-k', humanise(key)),
    button('−', {
      class: 'sm',
      disabled: value <= 0,
      onclick: () => {
        bundle[key] = Math.max(0, value - step);
        if (!bundle[key]) delete bundle[key];
        onChange();
      },
    }),
    el('span.stepper-v.mono', String(value)),
    button('+', {
      class: 'sm',
      disabled: value + step > max,
      onclick: () => {
        bundle[key] = value + step;
        onChange();
      },
    }),
    el('span.stepper-max.mono', `/${Math.floor(max)}`)
  );
}

// -------------------------------------------------------------- traffic ---

function renderTraffic(state, body) {
  const t = state.world.transmissions || [];
  if (!t.length) {
    body.appendChild(emptyState('The band is quiet. Or you are not listening hard enough.'));
    return;
  }
  for (const msg of t) {
    const silo = state.world.silos[msg.siloId];
    body.appendChild(
      el(
        'div.transmission' + (msg.kind ? '.' + msg.kind : ''),
        el('div.transmission-head', el('span.transmission-from', silo?.name || 'Unknown'), el('span.transmission-day.mono', `D${msg.day}`)),
        el('div.transmission-text', msg.text)
      )
    );
  }
}

// --------------------------------------------------------------- league ---

const SCORES = [
  ['military', 'Arms', 'Squads and what they carry'],
  ['economy', 'Wealth', 'Working rooms and full stores'],
  ['population', 'People', 'Residents'],
  ['science', 'Science', 'Finished research'],
];

/** Every silo by strength, with this one in its place. */
function renderLeague(state, body, shell) {
  const rows = league(state);
  const me = rows.find((r) => r.me);
  const next = rows.find((r) => r.rank === me.rank - 1);
  const place = placeOf(state);
  const power = playerPower(state);
  const nameOf = (r) => (r.known ? r.name : `Silo ${r.id}`);

  body.appendChild(
    el(
      'div.rv-place',
      el('div.rv-rank', place.text),
      el('div.rv-next', next
        ? `${nameOf(next)} is next, ${Math.max(1, next.strength - me.strength)} ahead.`
        : 'Nobody is ahead of you.'),
      el('div.rv-scores', SCORES.map(([k, label, how]) =>
        el('div.rv-score', { title: how },
          el('span.rv-score-k', label), meter(power[k], 100, 'good'), el('span.rv-score-v.mono', String(Math.round(power[k]))))))
    )
  );

  const attack = attackOn(state);
  const foes = new Map(enemies(state).map((e) => [e.silo.id, e.why]));
  const list = el('div.rv-league', { role: 'list' });
  for (const r of rows) {
    const silo = state.world.silos[r.id];
    const tag = r.me ? null
      : r.fallen ? chip('fallen')
      : attack?.siloId === r.id ? chip(`attacks ${attack.when}`, 'bad')
      : r.held ? chip('yours', 'good')
      : atWar(silo) ? chip('at war', 'bad')
      : allied(silo) ? chip('ally', 'good')
      : foes.has(r.id) ? chip(foes.get(r.id), 'warn')
      : null;
    const open = r.known && !r.me;
    list.appendChild(
      el(
        (open ? 'button' : 'div') + '.rv-row' + (r.me ? '.me' : '') + (r.fallen ? '.fallen' : '') + (r.known ? '' : '.unknown'),
        open ? { type: 'button', onclick: () => openSilo(state, shell, silo) } : {},
        el('span.rv-n.mono', r.rank ?? ''),
        el('span.rv-main', el('span.rv-name', r.me ? 'Silo 12 (you)' : nameOf(r)), tag),
        r.fallen ? null : el('span.rv-bar', meter(r.strength, 100, r.me ? 'good' : '')),
        // What you have not found, you only hear about.
        r.fallen ? null : el('span.rv-v.mono', r.known ? String(r.strength) : '?')
      )
    );
  }
  body.appendChild(list);
  body.appendChild(el('div.note', 'Strength is arms, wealth, people and science together. The strongest silos attack in the greatest numbers.'));
}

function sweep(shell) {
  const { state } = shell.store;
  const acts = sweepBand(state);
  if (!acts.length) {
    toast('Nothing in range that you have not already found.');
    return;
  }
  const found = acts.filter((a) => a.type === 'SILO_DISCOVER').map((a) => state.world.silos[a.siloId].name);
  shell.store.dispatchAll(acts);
  toast(`${found[found.length - 1]} is on the board.`);
  shell.renderPanel(true);
}

function tile(k, v, cls = '') {
  return el('div.stat-tile', el('div.k', k), el('div.v' + (cls ? '.' + cls : ''), String(v)));
}

export default radioPanel;
