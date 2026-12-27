/**
 * decisions.js — things that wait for the player to answer.
 *
 * One queue and one shape for everything in the game that asks a question:
 * people at the door, a rival's demand, a crisis with more than one way out.
 * What each kind says and does lives in data/decisions.js; this file only
 * raises them, prices them, answers them and lets them lapse.
 *
 * Nothing here waits for ever. A decision nobody makes is made by the clock:
 * when its days run out the `lapse` option is taken, which is also what happens
 * in every headless run.
 */

import { DECISIONS } from '../data/decisions.js';

/** Actions that put a question in the queue. `data` must be plain JSON. */
export function raise(state, kind, data = {}, opts = {}) {
  const def = DECISIONS[kind];
  if (!def) return [];
  if (def.once !== false && open(state).some((d) => d.kind === kind)) return []; // one of each at a time
  const days = opts.days ?? def.days ?? 2;
  return [
    {
      type: 'DECISION_ADD',
      decision: { kind, day: state.clock.day, until: state.clock.day + days, data },
      urgent: opts.urgent ?? !!def.urgent,
    },
  ];
}

/** Everything waiting. A question whose people or place have gone is not. */
export function open(state) {
  return (state.decisions?.open || []).filter((d) => DECISIONS[d.kind]?.stands?.(state, d.data) ?? true);
}

export function get(state, id) {
  return open(state).find((d) => d.id === id) || null;
}

/** Everything the screen needs to ask the question, with each option priced. */
export function describe(state, decision) {
  const def = DECISIONS[decision.kind];
  if (!def) return null;
  const call = (f) => (typeof f === 'function' ? f(state, decision.data) : f);
  const options = (call(def.options) || []).map((o) => {
    const short = Object.entries(o.cost || {}).find(([k, v]) => (state.resources[k] || 0) < v);
    return { ...o, blocked: o.blocked || (short ? `You have ${Math.floor(state.resources[short[0]] || 0)} ${short[0]}.` : null) };
  });
  return {
    id: decision.id,
    kind: decision.kind,
    eyebrow: call(def.eyebrow) || 'Your decision',
    title: call(def.title),
    text: call(def.text),
    people: call(def.people) || [],
    art: call(def.art) || null,
    daysLeft: Math.max(0, decision.until - state.clock.day),
    options,
  };
}

/** The actions an answer takes, including paying for it and closing it. */
export function answer(state, id, optionId) {
  const decision = get(state, id);
  if (!decision) return [];
  const def = DECISIONS[decision.kind];
  const option = describe(state, decision)?.options.find((o) => o.id === optionId);
  if (!def || !option || option.blocked) return [];
  const actions = [];
  const deltas = Object.fromEntries(Object.entries(option.cost || {}).map(([k, v]) => [k, -v]));
  if (Object.keys(deltas).length) actions.push({ type: 'RESOURCE_DELTA', deltas });
  actions.push(...(def.answer(state, decision.data, optionId, decision) || []));
  actions.push({ type: 'DECISION_DONE', id, optionId });
  return actions;
}

/** Take the default way out of anything whose time has run out. */
export function simulateDay(state) {
  const actions = [];
  const standing = open(state);
  for (const d of state.decisions?.open || []) {
    const def = DECISIONS[d.kind];
    if (standing.includes(d) && state.clock.day < d.until) continue;
    if (!def || !standing.includes(d)) {
      actions.push({ type: 'DECISION_DONE', id: d.id, optionId: null });
      continue;
    }
    const taken = answer(state, d.id, typeof def.lapse === 'function' ? def.lapse(state, d.data) : def.lapse);
    actions.push(...(taken.length ? taken : [{ type: 'DECISION_DONE', id: d.id, optionId: null }]));
  }
  return actions;
}

export default { raise, open, get, describe, answer, simulateDay };
