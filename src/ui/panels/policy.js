/**
 * policy.js — Order, policies, crime, and the investigation.
 *
 * The Sheriff produces evidence, not truth: a number that points the right way
 * more often than not. The panel never says who really did it.
 */

import { BAL } from '../../config/balance.js';
import { POLICY_LIST } from '../../data/policies.js';
import { policyCapacity, canTogglePolicy, deliverVerdict, canCharge, prisonerActions, canFeast, feast, unrestCause } from '../../sim/order.js';
import { describeCost } from '../../sim/build.js';
import { lockReason } from '../../sim/unlocks.js';
import { fullName, isDissident } from '../../sim/population.js';
import { face } from '../face.js';
import { openCitizen } from '../citizenCard.js';
import { el, button, row, sectionLabel, emptyState, meter, toast, modal } from '../dom.js';

export const policyPanel = {
  id: 'policy',
  title: 'Order',
  nav: 'Order',
  glyph: '§',
  subtitle: (s) => `${Math.round(s.order.value)}`,

  badge(state) {
    return (state.order.investigations || []).filter(
      (i) => !i.verdict && i.ready
    ).length;
  },

  /**
   * Politics arrives when there is politics. The condition and the sentence
   * live in sim/unlocks.js with the other gated panels.
   */
  locked(state) {
    return lockReason(state, 'policy');
  },

  render(state, shell) {
    const body = el('div.panel-body');
    const order = state.order.value;
    const cls = order < BAL.order.uprisingThreshold ? 'bad' : order < BAL.order.warnBelow ? 'warn' : 'good';

    body.appendChild(
      el(
        'div.order-head',
        el('div.order-value.mono' + (cls ? '.' + cls : ''), Math.round(order)),
        el(
          'div.order-main',
          el('div.order-label', 'Order'),
          meter(order, 100, cls),
          el('div.order-prose', orderProse(state))
        )
      )
    );

    if (state.order.daysBelowThreshold > 0) {
      body.appendChild(
        el(
          'div.note.bad',
          `Order has been below ${BAL.order.uprisingThreshold} for ` +
            `${state.order.daysBelowThreshold} day${state.order.daysBelowThreshold === 1 ? '' : 's'}. ` +
            `After ${BAL.order.uprisingConsecutiveDays} days people can rise up.`
        )
      );
    }

    if (order < BAL.order.warnBelow) body.appendChild(el('div.note.warn', unrestCause(state)));

    const table = canFeast(state);
    const F = BAL.order.feast;
    body.appendChild(row({
      title: 'Hold a feast',
      sub: table.ok ? `Order up ${F.order}, and everybody in a better mood. Costs ${describeCost(table.cost)}.` : table.reason,
      value: button('Hold it', {
        class: 'sm', disabled: !table.ok,
        onclick: () => {
          shell.store.dispatchAll(feast(shell.store.state));
          toast('The canteen is open all night.', 'good');
          shell.renderPanel(true);
        },
      }),
    }));

    // ---- investigations awaiting a verdict --------------------------------
    const open = (state.order.investigations || []).filter((i) => !i.verdict);
    for (const inv of open) body.appendChild(investigationCard(state, shell, inv));

    prisoners(state, shell, body);

    // ---- policies ---------------------------------------------------------
    const cap = policyCapacity(state);
    body.appendChild(sectionLabel(`Policies: ${state.order.policies.length} of ${cap} in force`));
    body.appendChild(
      el(
        'div.note',
        `You can hold ${cap} at once. Somebody better at Admin gets you another.`
      )
    );

    for (const p of POLICY_LIST) {
      const active = state.order.policies.includes(p.id);
      const check = canTogglePolicy(state, p.id);
      body.appendChild(
        el(
          'button.policy' + (active ? '.active' : '') + (check.ok ? '' : '.locked'),
          {
            type: 'button',
            disabled: !check.ok,
            onclick: () => {
              shell.store.dispatch({ type: 'POLICY_TOGGLE', id: p.id });
              toast(active ? `${p.name} rescinded.` : `${p.name} is in force.`);
              shell.renderPanel(true);
            },
          },
          el('div.policy-switch', active ? '■' : '□'),
          el(
            'div.policy-main',
            el('div.policy-name', p.name),
            el('div.policy-desc', p.desc),
            el(
              'div.policy-trade',
              el('span.policy-benefit', p.benefit),
              el('span.policy-cost', p.cost)
            ),
            !check.ok ? el('div.policy-why', check.reason) : null
          )
        )
      );
    }

    // ---- crime ------------------------------------------------------------
    body.appendChild(sectionLabel('Crime reports'));
    if (!state.order.crimes.length) {
      body.appendChild(emptyState('Nothing reported.'));
    }
    for (const c of state.order.crimes.slice(0, 10)) {
      body.appendChild(
        el(
          'div.crime',
          el('span.crime-day.mono', `D${c.day}`),
          el('span.crime-text', c.text)
        )
      );
    }

    // ---- dissidents (only with the Informant Network) ---------------------
    if (state.order.policies.includes('informants')) {
      const dissidents = state.citizenIds
        .map((id) => state.citizens[id])
        .filter((c) => c && c.status !== 'dead' && isDissident(c));
      body.appendChild(sectionLabel(`Informant reports: ${dissidents.length}`));
      if (!dissidents.length) body.appendChild(emptyState('Nobody on the list this week.'));
      for (const c of dissidents.slice(0, 20)) {
        body.appendChild(
          row({
            title: fullName(c),
            sub: `Morale ${Math.round(c.morale)}. ${c.job ? 'Has a post' : 'Has no post'}.`,
            value: Math.round(c.morale),
            class: 'bond-bad',
            onclick: () => openCitizen(shell.store, c.id, { shell }),
          })
        );
      }
      body.appendChild(el('div.note', 'They do not know that you know.'));
    }

    return body;
  },
};

function orderProse(state) {
  const v = state.order.value;
  if (v > 75) return 'People do as they are asked.';
  if (v > 55) return 'Steady. There is grumbling, and no more than that.';
  if (v > 40) return 'Strained. People are arguing on the stairs.';
  if (v > BAL.order.uprisingThreshold) return 'People are angry and they are organising.';
  return 'Close to an uprising.';
}

// -------------------------------------------------------- investigations ---

function investigationCard(state, shell, inv) {
  const ready = !!inv.ready;
  const left = Math.max(1, inv.resolvesDay - state.clock.day);
  const victim = state.citizens[inv.victimId];
  const suspects = inv.suspects
    .map((id) => ({ c: state.citizens[id], evidence: inv.evidence[id] || 0 }))
    .filter((x) => x.c)
    .sort((a, b) => b.evidence - a.evidence);
  const maxEvidence = Math.max(1, ...suspects.map((s) => s.evidence));

  return el(
    'div.investigation',
    el('div.inv-title', `The death of ${victim ? fullName(victim) : 'a resident'}`),
    el(
      'div.inv-sub',
      ready
        ? 'The Sheriff has finished. The number is how much points at each of them.'
        : `The Sheriff is still working. ${left} day${left === 1 ? '' : 's'} to go.`
    ),
    ...suspects.map((s) => {
      const check = canCharge(state, s.c.id);
      return el(
        'div.suspect',
        face(s.c, state, 'portrait-sm'),
        el(
          'div.suspect-main',
          el('div.suspect-name', fullName(s.c)),
          meter(s.evidence, maxEvidence, s.evidence > maxEvidence * 0.7 ? 'bad' : ''),
          ready && !check.ok ? el('div.row-sub', check.reason) : null
        ),
        el('div.suspect-ev.mono', Math.round(s.evidence)),
        ready
          ? button('Charge', {
              class: 'sm',
              disabled: !check.ok,
              onclick: () => openVerdict(shell, inv, s, s.evidence === maxEvidence),
            })
          : null
      );
    }),
    ready
      ? el(
          'div.inv-foot',
          el('div.note', 'Evidence is not proof. It is right more often than it is wrong.'),
          button('Close the case unsolved', {
            class: 'ghost wide',
            onclick: () => {
              shell.store.dispatchAll(deliverVerdict(shell.store.state, inv.id, null, 'unsolved'));
              toast('The case is closed.');
              shell.renderPanel(true);
            },
          })
        )
      : null
  );
}

function openVerdict(shell, inv, { c: accused, evidence }, strongest) {
  const name = fullName(accused);
  const pass = (sentence, said, tone) => () => {
    shell.store.dispatchAll(deliverVerdict(shell.store.state, inv.id, accused.id, sentence));
    h.close();
    toast(said, tone);
    shell.renderPanel(true);
  };
  const h = modal({
    title: `Verdict on ${name}`,
    body: el(
      'div.note',
      `Evidence ${Math.round(evidence)}${strongest ? ', the most against anybody' : ', and there is more against somebody else'}. ` +
        'You will not be told if you were right.'
    ),
    actions: [
      button('Cancel', { onclick: () => h.close() }),
      button(`${BAL.people.sentenceDays} days in holding`, {
        onclick: pass('imprison', `${name} is in holding for ${BAL.people.sentenceDays} days.`),
      }),
      button('Execute', { class: 'danger', onclick: pass('execute', `${name} is dead.`, 'bad') }),
    ],
  });
}

// ------------------------------------------------------------- prisoners ---

function prisoners(state, shell, body) {
  const held = state.citizenIds.map((id) => state.citizens[id]).filter((c) => c?.status === 'imprisoned');
  if (!held.length) return;
  body.appendChild(sectionLabel(`In holding: ${held.length}`));
  for (const c of held) {
    const left = Math.max(0, (c.releaseDay ?? 0) - state.clock.day);
    body.appendChild(
      el(
        'div.suspect',
        face(c, state, 'portrait-sm'),
        el(
          'div.suspect-main',
          el('div.suspect-name', fullName(c)),
          el('div.row-sub', left ? `${left} more day${left === 1 ? '' : 's'}` : 'Has served it')
        ),
        button('Let out', {
          class: 'sm',
          onclick: () => {
            shell.store.dispatchAll(prisonerActions(shell.store.state, c.id, 'free'));
            shell.renderPanel(true);
          },
        })
      )
    );
  }
}

export default policyPanel;
