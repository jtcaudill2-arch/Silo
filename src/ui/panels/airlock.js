/**
 * airlock.js — expeditions.
 *
 * Risk is shown as a range and never as a single percentage: the player
 * should never feel lied to by a number (spec §15). The bands are laid out as
 * a ladder so the gating is obvious — you can see the Scar from day one, and
 * you can see exactly what it will take to get there.
 */

import { BAL } from '../../config/balance.js';
import { BANDS, canLaunch, launch, riskPreview, homeCost, airlockCapacity } from '../../sim/expedition.js';
import { squadMembers, readiness } from '../../sim/military.js';
import { getItem, itemsOfKind, LOOT } from '../../data/items.js';
import { ARTIFACTS } from '../../data/research.js';
import { isComplete } from '../../sim/research.js';
import { lockReason } from '../../sim/unlocks.js';
import { KINDS, targets, canSend, send, chances, squadsToSend, strikeTarget, doseOf } from '../../sim/sorties.js';
import { attackOn, raiseWatch, bestSquad } from '../../sim/rivals.js';
import { foe, outside } from '../cityParts.js';
import { el, button, framed, row, sectionLabel, chip, toast, modal, humanise, emblem } from '../dom.js';

/** A range, or the one number when both ends are the same. */
const span = ([lo, hi]) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

/** Which squad the sortie buttons send. */
let going = null;

export const airlockPanel = {
  id: 'airlock',
  title: 'Surface',
  nav: 'Surface',
  subtitle: (s) => (s.expeditions.active.length ? `${s.expeditions.active.length} out` : `${targets(s).length} sorties`),

  badge(state) {
    return state.pendingDecon ? 1 : 0;
  },

  // Third of the gated systems, and the hinge of the early game: the research
  // tree turns artifact-gated shortly after it. The condition and the
  // sentence live in sim/unlocks.js with the rest of the order.
  locked(state) {
    return lockReason(state, 'airlock');
  },

  /** Where a standing order leads: the sheet for that trip, or the card for that target. */
  show(order, state, shell) {
    if (order.target != null) {
      going = order.squadId;
      return `[data-target="${order.target}"]`;
    }
    const band = BANDS.find((b) => b.key === order.band);
    if (band && order.squadId != null) openLaunch(state, shell, band, order.squadId);
    return band ? `[data-band="${band.key}"]` : null;
  },

  render(state, shell) {
    const body = el('div.panel-body');

    // The sky, at the top of the one screen that is about going out into it.
    // This panel is a list of destinations and their doses; the reason anybody
    // walks into that is not conveyed by a table.
    body.appendChild(el('div.sky-banner', framed('sky', 'fill', () => outside(366, 138)),
      el('div.sky-caption', 'The surface, from the outer door')));
    // What can be done today comes before what takes a week.
    body.appendChild(sortieSection(state, shell));

    const cap = airlockCapacity(state);
    const suitTier = bestSuit(state);

    body.appendChild(
      el(
        'div.grid-3',
        tile('Decon capacity', cap, cap ? '' : 'bad'),
        tile('Best suit', suitTier ? `T${suitTier}` : 'none', suitTier ? '' : 'bad'),
        tile('Filters', Math.round(state.resources.filters), state.resources.filters < 20 ? 'bad' : '')
      )
    );

    // ---- decontamination waiting -----------------------------------------
    if (state.pendingDecon) {
      body.appendChild(deconSection(state, shell));
    }

    // ---- what's out there now --------------------------------------------
    if (state.expeditions.active.length) {
      body.appendChild(sectionLabel('Outside'));
      for (const exp of state.expeditions.active) {
        const sq = state.military.squads[exp.squadId];
        const daysLeft = Math.max(0, exp.returnDay - state.clock.day);
        body.appendChild(
          row({
            title: sq?.name || `Expedition ${exp.id}`,
            sub:
              `${humanise(exp.band)} · ${exp.roster.length} out · ` +
              (daysLeft > 0 ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} until they are due` : 'due back now'),
            value: `${daysLeft}`,
          })
        );
      }
    }

    // ---- the ladder -------------------------------------------------------
    body.appendChild(sectionLabel('Expeditions'));
    for (const band of BANDS) {
      body.appendChild(bandRow(state, shell, band, suitTier));
    }

    // ---- history ----------------------------------------------------------
    if (state.expeditions.history.length) {
      body.appendChild(sectionLabel('Previous runs'));
      for (const exp of state.expeditions.history.slice(0, 8)) {
        const sq = state.military.squads[exp.squadId];
        body.appendChild(
          row({
            title: `${sq?.name || 'Squad'}, ${humanise(exp.band)}`,
            sub:
              exp.casualties.length === 0
                ? `All ${exp.survivors.length} came back.`
                : `${exp.casualties.length} lost, ${exp.survivors.length} home.`,
            value: `Day ${exp.returnDay}`,
            class: exp.casualties.length ? 'bond-bad' : '',
            onclick: () => showJournal(exp, sq),
          })
        );
      }
    }

    return body;
  },
};

// --------------------------------------------------------------- sorties ---

function sortieSection(state, shell) {
  const wrap = el('div.rv-sorties');
  const can = canSend(state);
  const attack = attackOn(state);
  const list = targets(state);
  const squads = squadsToSend(state);
  if (!squads.includes(going)) going = bestSquad(state, squads);

  wrap.appendChild(sectionLabel('Sorties: home the same day'));
  if (can.ok) {
    const sq = state.military.squads[going];
    wrap.appendChild(
      el(
        'div.rv-going',
        el('span', `${sq.name} goes, ${squadMembers(state, going).length} people. Basic suits are enough.`),
        squads.length > 1
          ? button('Change', {
              class: 'sm',
              onclick: () => { going = squads[(squads.indexOf(going) + 1) % squads.length]; shell.renderPanel(true); },
            })
          : null
      )
    );
  } else {
    wrap.appendChild(
      el(
        'div.rv-going.warn',
        el('span', can.reason),
        can.need === 'squad'
          ? button('Form a squad', {
              class: 'primary',
              onclick: () => {
                const acts = raiseWatch(shell.store.state);
                if (!acts.length) { toast('Nobody free to stand a watch.'); return; }
                shell.store.dispatchAll(acts);
                toast('Four people are your watch now.');
                shell.renderPanel(true);
              },
            })
          : can.need === 'airlock'
          ? button('Build', { class: 'primary', onclick: () => shell.open('build') })
          : null
      )
    );
  }

  if (attack && !attack.struck && !state.world.pendingRaid) {
    wrap.appendChild(targetCard(state, shell, strikeTarget(state, attack), can.ok));
  }
  for (const t of list) wrap.appendChild(targetCard(state, shell, t, can.ok));
  if (!list.length) wrap.appendChild(el('div.note', 'Nothing worth hitting today. New targets turn up every few days.'));
  return wrap;
}

function targetCard(state, shell, t, ready) {
  const silo = state.world.silos[t.siloId];
  const kind = KINDS[t.kind];
  const luck = going ? chances(state, t, going) : null;
  const days = t.until - state.clock.day;
  const loot = Object.entries(t.loot || {}).map(([k, v]) => `${v} ${k}`);
  if (t.gear) loot.push(`${t.gear} gun${t.gear > 1 ? 's' : ''}`);

  return el(
    'div.rv-target' + (t.strike ? '.strike' : ''),
    { dataset: { target: t.id } },
    el('div.rv-art', targetArt(kind.art)),
    el(
      'div.rv-t-main',
      el('div.rv-t-name', t.strike ? `Strike first: ${silo.name}` : `${kind.name}, ${silo.name}`),
      el('div.rv-t-sub', `${t.count} ${kind.who}${t.strike ? '' : `, ${days} day${days === 1 ? '' : 's'} left`}`),
      luck ? el('div.rv-t-odds.' + luck.tone, luck.verdict) : null,
      luck ? el('div.rv-t-sub', `Costs each of them ${doseOf(state, t, going).join(' to ')} rad.`) : null,
      t.kind === 'aid' || t.strike ? null
        : el('div.rv-t-sub', `Costs you ${-BAL.sorties.reputation[t.kind]} standing with ${silo.name}.`),
      el('div.rv-t-loot', loot.join(' · '))
    ),
    button('Send', {
      class: 'primary rv-send',
      disabled: !ready,
      onclick: () => {
        const acts = send(shell.store.state, t, going);
        if (!acts.length) { toast(canSend(shell.store.state, going).reason || 'They cannot go.'); return; }
        shell.store.dispatchAll(acts);
        shell.close();
        shell.game.playBattles();
      },
    })
  );
}

/** Who or what is there: people, or the goods they are guarding. */
const targetArt = (art) => (art.startsWith('threat_')
  ? framed(art, '', () => foe(art.slice(7), 60))
  : emblem(art === 'prop_crate' ? 'crate' : 'shield', 42));

/** How far out the best suit in the silo goes, on somebody or on the rack. */
function bestSuit(state) {
  return Math.max(0, ...Object.values(state.military.gear).map((g) => getItem(g.item)).filter((i) => i?.kind === 'suit').map((i) => i.stats.band));
}

/** What to do about not having the suits for a band. */
function suitWanted(state, tier) {
  const suit = itemsOfKind('suit').find((i) => !i.loot && i.stats.band === tier);
  const known = !suit.unlock || isComplete(state, suit.unlock);
  return `Needs the ${suit.name}. ${known ? 'Make them in the Armory tab under Squads.' : 'Research it first.'}`;
}

function bandRow(state, shell, band, suitTier) {
  const locked = suitTier < band.suitTier;
  const squads = state.military.squadIds
    .map((id) => state.military.squads[id])
    .filter((sq) => !sq.deployed && squadMembers(state, sq.id).length >= BAL.military.squadMin);

  return el(
    'button.band-row' + (locked ? '.locked' : ''),
    {
      type: 'button',
      dataset: { band: band.key },
      disabled: locked || !squads.length,
      onclick: () => openLaunch(state, shell, band),
    },
    el(
      'div.band-main',
      el('div.band-name', band.name),
      el(
        'div.band-meta',
        chip(`${band.travelDays} day${band.travelDays === 1 ? '' : 's'}`),
        chip(`suit T${band.suitTier}`, locked ? 'bad' : 'good'),
        chip(`${band.radPerHour} rad/hr`, 'rad'),
        LOOT[band.rewardTier]?.artifacts[state.expeditions.lead] ? chip(`${ARTIFACTS[state.expeditions.lead].name} is here`, 'good') : chip(`reward tier ${band.rewardTier}`)
      ),
      locked
        ? el('div.band-why', suitWanted(state, band.suitTier))
        : !squads.length
        ? el('div.band-why', `No squad of ${BAL.military.squadMin}+ is standing by.`)
        : null
    ),
    !locked && squads.length ? el('div.row-chevron', emblem('chevron', 16)) : locked ? emblem('lock', 22) : null
  );
}

function openLaunch(state, shell, band, squadId = null) {
  const squads = state.military.squadIds
    .map((id) => state.military.squads[id])
    .filter((sq) => !sq.deployed && squadMembers(state, sq.id).length >= BAL.military.squadMin);

  const body = el('div');
  let selected = squadId ?? squads[0]?.id;

  const render = () => {
    body.replaceChildren();
    body.appendChild(el('div.note', bandProse(band)));

    body.appendChild(sectionLabel('Squad'));
    for (const sq of squads) {
      const members = squadMembers(state, sq.id);
      body.appendChild(
        row({
          title: sq.name,
          sub: `${members.length} strong · readiness ${Math.round(readiness(state, sq.id) * 100)}%`,
          value: el('span.radio-mark' + (selected === sq.id ? '.on' : '')),
          onclick: () => {
            selected = sq.id;
            render();
          },
        })
      );
    }

    if (!selected) return;
    const check = canLaunch(state, selected, band.key);
    const preview = riskPreview(state, selected, band.key);

    if (preview) {
      body.appendChild(sectionLabel('Assessment'));
      body.appendChild(
        el(
          'div.risk',
          el('div.risk-verdict', preview.verdict),
          el(
            'div.risk-bar',
            el('span.risk-k', 'Strength vs the ground'),
            el(
              'div.risk-range',
              el('span.risk-lo.mono', preview.ratioRange[0].toFixed(1) + '×'),
              el('div.risk-track', el('i', {
                style: {
                  left: pct(preview.ratioRange[0]) + '%',
                  width: Math.max(4, pct(preview.ratioRange[1]) - pct(preview.ratioRange[0])) + '%',
                },
              }), el('span.risk-even', { style: { left: pct(1) + '%' } })),
              el('span.risk-hi.mono', preview.ratioRange[1].toFixed(1) + '×')
            )
          ),
          el(
            'div.risk-lines',
            el('div', `Expect ${preview.encounters} encounter${preview.encounters === 1 ? '' : 's'} on the way.`),
            el('div', `Dose on return: about ${span(preview.radRange)} out of ${BAL.citizens.radiation.max}.`),
            el('div', `About ${span(preview.radAfterDecon)} each after decontamination. They can go again under ${BAL.directives.doseLimit}.`),
            el(
              'div',
              `Supplies: ${Object.entries(preview.supplies).map(([k, v]) => `${v} ${k}`).join(', ')}.`
            )
          )
        )
      );
      body.appendChild(
        el(
          'div.note',
          'That is a range, not a promise. The wasteland does not read forecasts.'
        )
      );
    }

    // What it costs at home. The forecast above is entirely about the ground;
    // this is the half the player was never shown, and it is the half they are
    // actually deciding. A post is held for the whole trip, so a room losing
    // its last worker is dark until the squad walks back in.
    const cost = homeCost(state, selected);
    if (cost.posts) {
      const days = band.travelDays;
      body.appendChild(sectionLabel('What the silo gives up'));
      body.appendChild(
        el(
          cost.stopping.length ? 'div.note.warn' : 'div.note',
          cost.stopping.length
            ? `${cost.posts} post${cost.posts === 1 ? '' : 's'} go with them, and ` +
              `${cost.stopping.length === 1 ? 'one room stops' : `${cost.stopping.length} rooms stop`} ` +
              `for the ${days} day${days === 1 ? '' : 's'} they are out: ` +
              cost.stopping.map((r) => `${r.name} (level ${r.floor})`).join(', ') +
              '. Their seats are held, so nobody else can take them.'
            : `${cost.posts} post${cost.posts === 1 ? '' : 's'} go with them and every room they ` +
              `leave keeps working. Their seats are held for the ${days} day${days === 1 ? '' : 's'} they are out.`
        )
      );
    }

    // An empty door is found out about too late to call them back.
    const due = attackOn(state);
    const others = state.military.squadIds.some((id) => id !== selected && !state.military.squads[id].deployed && squadMembers(state, id).length >= BAL.military.squadMin);
    if (!others && (state.world.pendingRaid || (due && due.days <= band.travelDays))) {
      body.appendChild(el('div.note.warn', `${due ? `${due.name} attacks ${due.when}` : 'Raiders are on their way'}, and there is no other squad to meet them at the door.`));
    }

    if (!check.ok) body.appendChild(el('div.note.warn', check.reason));

    go.disabled = !check.ok;
  };

  const go = button('Send them', {
    class: 'primary',
    onclick: () => {
      shell.store.dispatchAll(launch(shell.store.state, selected, band.key));
      h.close();
      toast('The airlock is cycling.');
      shell.renderPanel(true);
    },
  });
  render();
  const h = modal({
    title: band.name,
    body,
    actions: [button('Cancel', { onclick: () => h.close() }), go],
  });
}

function pct(ratio) {
  // 0x .. 3x mapped across the track, so 1.0 (an even fight) sits at a third.
  return Math.max(0, Math.min(100, (ratio / 3) * 100));
}

function bandProse(band) {
  switch (band.key) {
    case 'near': return 'The ruins within a day of the door. Picked over twice already, but safe enough to learn on.';
    case 'mid': return 'Far enough that nobody has stripped it. Raiders work this ground and so do the packs.';
    case 'deep': return 'Days out. This is where the artefacts are, and where suits stop being optional.';
    case 'approach': return 'Close enough to another silo to be seen from their cameras. They will notice.';
    case 'scar': return 'Whatever happened, it happened here. Twelve days out and back, if the seals hold.';
    default: return '';
  }
}

function deconSection(state, shell) {
  const d = state.pendingDecon;
  const cost = BAL.expedition.decon.filtersPerMember * d.members.length;
  const short = state.resources.filters < cost;

  return el(
    'div.decon',
    el('div.decon-title', 'Decontamination pending'),
    el(
      'div.decon-sub',
      `${d.members.length} came back carrying a dose of ${Math.round(d.radiation)}. ` +
        `Decon takes ${BAL.expedition.decon.shiftsPerMember} shift each and ${cost} filters.`
    ),
    short ? el('div.note.warn', `Only ${Math.round(state.resources.filters)} filters left. You do not have enough.`) : null,
    el(
      'div.decon-actions',
      button('Run decontamination', {
        class: 'primary',
        disabled: short,
        onclick: () => {
          shell.store.dispatch({ type: 'DECON', members: d.members });
          toast('Decontamination complete.');
          shell.renderPanel(true);
        },
      }),
      button('Skip it', {
        class: 'danger',
        title: 'The dose goes into the silo instead. Everybody takes a share.',
        onclick: () => confirmSkip(shell, d),
      })
    )
  );
}

function confirmSkip(shell, d) {
  const h = modal({
    title: 'Skip decontamination?',
    body: el(
      'div',
      el(
        'div.note',
        `The squad walks straight in carrying a dose of ${Math.round(d.radiation)}. ` +
          'About a third of it spreads through the silo: thin, but it lands on everybody, ' +
          'including the children.'
      ),
      el('div.note.warn', `Order will fall by ${Math.abs(BAL.expedition.decon.skipOrderPenalty)}. People notice this sort of thing.`)
    ),
    actions: [
      button('Cancel', { onclick: () => h.close() }),
      button('Skip it', {
        class: 'danger',
        onclick: () => {
          shell.store.dispatch({ type: 'DECON', skip: true, radiation: d.radiation, members: d.members });
          h.close();
          toast('They walked straight in.', 'rad');
          shell.renderPanel(true);
        },
      }),
    ],
  });
}

function showJournal(exp, sq) {
  const body = el('div');
  body.appendChild(
    el(
      'div.note',
      `${sq?.name || 'The squad'}, ${humanise(exp.band)}, days ${exp.launchDay} to ${exp.returnDay}.`
    )
  );
  for (const line of exp.journal || []) {
    if (!line) continue;
    const isHeader = /^—/.test(line);
    body.appendChild(el(isHeader ? 'div.journal-day' : 'div.journal-line', line));
  }
  const h = modal({
    title: 'Expedition log',
    body,
    wide: true,
    actions: [button('Close', { onclick: () => h.close() })],
  });
}

function tile(k, v, cls = '') {
  return el('div.stat-tile', el('div.k', k), el('div.v' + (cls ? '.' + cls : ''), String(v)));
}

export default airlockPanel;
