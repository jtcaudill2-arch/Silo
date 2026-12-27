/**
 * events.js — what happens today: a crisis, an incident, or nothing much.
 *
 * Crises come round on a fixed day of the campaign, not on dice (spec §16):
 * pacing that depends on chance is not pacing. Between them, most days bring
 * one small question from the deck in data/incidents.js and data/callers.js.
 * All of it is asked through sim/decisions.js and lapses if nobody answers.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { CRISIS_LIST, CRISES, FLAVOUR, ENDINGS, LATER } from '../data/events.js';
import { INCIDENT_LIST } from '../data/incidents.js';
import { CALLERS, CALLER_LIST, canAsk } from '../data/callers.js';
import { raise, open } from './decisions.js';
import { questionsDue } from './expedition.js';
import { mayCome } from './rivals.js';

const I = BAL.incidents;
const DECK = [...INCIDENT_LIST, ...CALLER_LIST.filter((c) => !c.follow)];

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
    // Fallen, taken, or bound by a promise since: there is nobody left to come.
    if (item.what === 'raid' && item.day <= state.clock.day && !mayCome(state, state.world.silos[item.data.siloId])) {
      changed = true;
      continue;
    }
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
  for (const incident of DECK) {
    const seen = last[incident.id];
    if (seen !== undefined && (incident.once || day - seen < (incident.gap ?? I.repeatAfter))) continue;
    const data = incident.setup(state, streamFor(state.meta.seed, 'incident-setup', incident.id, day));
    if (data) out.push({ incident, data });
  }
  return out;
}

/** Somebody coming back about an earlier answer: they take the day's place, not an extra one. */
function followUp(state) {
  const later = (state.incidents?.later || []).find((x) =>
    x.what === 'caller' && x.day <= state.clock.day && canAsk(state, x.data.id, x.data));
  return later ? { incident: CALLERS[later.data.id], data: later.data, later } : null;
}

function rollIncident(state) {
  const day = state.clock.day;
  // Anything whose time is up today is about to lapse and does not take a place.
  if (day < I.firstDay || open(state).filter((d) => d.until > day).length >= I.maxOpen) return [];
  const rng = streamFor(state.meta.seed, 'incident', day);
  if (!rng.chance(I.chancePerDay)) return [];
  const pick = followUp(state) || rng.weighted(incidentPool(state), (x) => x.incident.weight);
  if (!pick) return [];
  const asked = raise(state, `incident_${pick.incident.id}`, pick.data);
  return asked.length ? [{ type: 'INCIDENT_SEEN', id: pick.incident.id, later: pick.later }, ...asked] : [];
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
  if (state.meta.gameOver) return [];
  // Two final pages in two minutes is one too many.
  if (state.clock.day - (state.flags.endingDay ?? -Infinity) < BAL.endings.apartDays) return [];
  for (const ending of ENDINGS) {
    if (state.meta.endings?.includes(ending.id) || !ending.check(state)) continue;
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

/** How far along each road is, and what is left to do on it. */
export function endingProgress(state) {
  const E = BAL.endings;
  const allies = Object.values(state.world.silos).filter((x) =>
    (x.treaties || []).some((t) => t.kind === 'alliance')
  ).length;
  const held = state.world.satellites.length;
  const registry = state.world.silos[E.registry];
  const trust = Math.max(0, Math.round(registry?.reputation ?? 0));
  const record = { text: 'Read the Origin Record', done: state.research.completed.includes('origin_record') };
  const road = (id, name, ...steps) => ({
    id, name, reached: !!state.meta.endings?.includes(id) || state.meta.ending === id,
    steps, progress: steps.reduce((n, s) => n + (s.done ? 1 : s.share || 0), 0) / steps.length,
  });
  return [
    road('compact', 'The Compact',
      { text: `Alliances: ${Math.min(allies, E.compactAlliesRequired)} of ${E.compactAlliesRequired}`, done: allies >= E.compactAlliesRequired, share: allies / E.compactAlliesRequired },
      registry?.status === 'collapsed' ? { text: 'The Registry has fallen, and this road with it', done: false }
        : { text: `Standing with ${registry?.name || 'the Registry'}: ${trust}, needs more than ${E.registryTrust}`, done: trust > E.registryTrust, share: Math.min(0.99, trust / E.registryTrust) },
      record),
    road('dominion', 'Dominion',
      { text: `Silos held: ${Math.min(held, E.dominionSilosRequired)} of ${E.dominionSilosRequired}`, done: held >= E.dominionSilosRequired, share: held / E.dominionSilosRequired },
      record),
    road('surface', 'Surface',
      { text: 'Research Env-Suit IV', done: state.research.completed.includes('env_suit_4') },
      { text: 'Stand in the Scar', done: (state.map.discovered || []).includes('scar') },
      record),
  ];
}

export { CRISES, ENDINGS };
export default { simulateDay, dueCrises, checkEndings, endingProgress };
