/**
 * events.js — what happens today: a crisis, an incident, or nothing much.
 *
 * Crises come round on a fixed day of the campaign, not on dice (spec §16):
 * pacing that depends on chance is not pacing. Between them, most days bring
 * one small question from the deck in data/incidents.js. All of it is asked
 * through sim/decisions.js and lapses if nobody answers.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { CRISIS_LIST, CRISES, FLAVOUR, ENDINGS, LATER } from '../data/events.js';
import { INCIDENT_LIST } from '../data/incidents.js';
import { raise, open } from './decisions.js';
import { questionsDue } from './expedition.js';

const I = BAL.incidents;

/** Crises whose time has come and which haven't fired yet. */
export function dueCrises(state) {
  return CRISIS_LIST.filter((c) => {
    if (state.flags.crises[c.id]) return false;
    if (state.clock.day < c.atDay) return false;
    if (c.requires && !c.requires(state)) return false;
    return true;
  });
}

export function simulateDay(state) {
  const actions = [...askTheRoad(state), ...deliverLater(state)];

  // At most one a day, so two never land together, and it gets the day to itself.
  const crisis = dueCrises(state)[0];
  if (crisis) return [...actions, ...fireCrisis(state, crisis)];

  const incident = rollIncident(state);
  actions.push(...(incident.length ? incident : rollFlavour(state)));
  actions.push(...checkEndings(state));
  return actions;
}

function fireCrisis(state, crisis) {
  const data = crisis.data ? crisis.data(state) : {};
  const text = typeof crisis.text === 'function' ? crisis.text(state, data) : crisis.text;
  return [
    { type: 'FLAG_SET', flags: { crises: { ...state.flags.crises, [crisis.id]: state.clock.day } } },
    { type: 'LOG', entry: { kind: 'alert', text: `${crisis.name}. ${text}` } },
    ...(crisis.onRaise ? crisis.onRaise(state) : []),
    ...raise(state, `crisis_${crisis.id}`, data),
  ];
}

/** A squad outside has come to something it wants an answer about. */
function askTheRoad(state) {
  return questionsDue(state).flatMap((q) => raise(state, 'road', q));
}

/** What earlier answers set going, on the day it arrives. */
function deliverLater(state) {
  const actions = [];
  const keep = [];
  let changed = false;
  for (const item of state.incidents?.later || []) {
    const out = item.day <= state.clock.day
      ? LATER[item.what]?.(state, item.data, streamFor(state.meta.seed, 'later', item.what, item.day)) ?? null
      : null;
    if (item.day <= state.clock.day && (out || !LATER[item.what])) {
      actions.push(...(out || []));
      changed = true;
    } else keep.push(item);
  }
  if (changed) actions.push({ type: 'LATER_SET', later: keep });
  return actions;
}

// -------------------------------------------------------------- incidents ---

/** Incidents that would fit today: [{ incident, data }]. Never one that was lately here. */
export function incidentPool(state) {
  const day = state.clock.day;
  const last = state.incidents?.last || {};
  const out = [];
  for (const incident of INCIDENT_LIST) {
    if (last[incident.id] !== undefined && day - last[incident.id] < I.repeatAfter) continue;
    const data = incident.setup(state, streamFor(state.meta.seed, 'incident-setup', incident.id, day));
    if (data) out.push({ incident, data });
  }
  return out;
}

function rollIncident(state) {
  const day = state.clock.day;
  // Anything whose time is up today is about to lapse and does not take a place.
  if (day < I.firstDay || open(state).filter((d) => d.until > day).length >= I.maxOpen) return [];
  const rng = streamFor(state.meta.seed, 'incident', day);
  if (!rng.chance(I.chancePerDay)) return [];
  const pick = rng.weighted(incidentPool(state), (x) => x.incident.weight);
  if (!pick) return [];
  const asked = raise(state, `incident_${pick.incident.id}`, pick.data);
  return asked.length ? [{ type: 'INCIDENT_SEEN', id: pick.incident.id }, ...asked] : [];
}

function rollFlavour(state) {
  const rng = streamFor(state.meta.seed, 'flavour', state.clock.day);
  if (!rng.chance(BAL.pacing.flavourChancePerDay)) return [];

  const pool = FLAVOUR.filter((e) => !e.requires || e.requires(state));
  const event = rng.weighted(pool, (e) => e.weight);
  if (!event) return [];

  return [
    { type: 'LOG', entry: { kind: event.kind || 'plain', text: event.text } },
    ...(event.effects ? event.effects(state) : []),
  ];
}

// ---------------------------------------------------------------- endings ---

export function checkEndings(state) {
  if (state.meta.ending || state.meta.gameOver) return [];
  for (const ending of ENDINGS) {
    if (!ending.check(state)) continue;
    return [
      {
        type: 'GAME_OVER',
        reason: 'ending',
        ending: ending.id,
        text: `${ending.name}. ${ending.text}`,
      },
    ];
  }
  return [];
}

/** Progress toward each ending, for the log panel. Never a spoiler. */
export function endingProgress(state) {
  const allies = Object.values(state.world.silos).filter((x) =>
    (x.treaties || []).some((t) => t.kind === 'alliance')
  ).length;
  const hasRecord = state.research.completed.includes('origin_record');

  return [
    {
      id: 'compact',
      name: 'The Compact',
      detail: `${allies}/${BAL.endings.compactAlliesRequired} alliances, the Registry's trust, and the Origin Record.`,
      progress: Math.min(1, allies / BAL.endings.compactAlliesRequired) * (hasRecord ? 1 : 0.6),
    },
    {
      id: 'dominion',
      name: 'Dominion',
      detail: `${state.world.satellites.length}/${BAL.endings.dominionSilosRequired} silos held, and the Record taken.`,
      progress:
        Math.min(1, state.world.satellites.length / BAL.endings.dominionSilosRequired) *
        (hasRecord ? 1 : 0.6),
    },
    {
      id: 'surface',
      name: 'Surface',
      detail: 'Tier-four suits, the Origin Record, and somebody standing in the Scar.',
      progress:
        ((state.research.completed.includes('env_suit_4') ? 1 : 0) +
          (hasRecord ? 1 : 0) +
          ((state.map.discovered || []).includes('scar') ? 1 : 0)) /
        3,
    },
  ];
}

export { CRISES, ENDINGS };
export default { simulateDay, dueCrises, checkEndings, endingProgress };
