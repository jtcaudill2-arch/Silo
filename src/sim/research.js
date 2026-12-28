/** research.js: one project at a time, three on offer, counted in days. */
import { BAL } from '../config/balance.js';
import { RESEARCH, LINES } from '../data/research.js';
import { reckon, has } from './reckon.js';

const pointsFor = (id) => RESEARCH[id].days * BAL.research.pointsPerDay;

/** The next step on each line, or null where a line is finished. */
export function offers(state) {
  return Object.entries(LINES).map(([line, { name, steps }]) => {
    const id = steps.find((s) => !has(state, s)) || null;
    const why = id && RESEARCH[id].pages > state.research.pages ? `Needs ${RESEARCH[id].pages} pages from the Scar. You have ${state.research.pages}.` : '';
    return { line, name, id, why, days: id ? daysFor(state, pointsFor(id)) : 0 };
  });
}

/** Days a project would take with the people studying now. */
export function daysFor(state, points) {
  const a = reckon(state).study;
  return Math.max(1, Math.ceil(points / (a || BAL.research.pointsPerDay)));
}

export function now(state) {
  const n = state.research.now;
  if (!n) return null;
  const all = pointsFor(n.id);
  return { ...RESEARCH[n.id], done: 1 - n.left / all, days: daysFor(state, n.left), stopped: reckon(state).study === 0 };
}

export function start(state, id) {
  const o = offers(state).find((x) => x.id === id);
  if (!o) return { ok: false, why: 'Not yet.', actions: [] };
  if (o.why) return { ok: false, why: o.why, actions: [] };
  if (state.research.now) return { ok: false, why: `Still working on ${RESEARCH[state.research.now.id].name}.`, actions: [] };
  return { ok: true, why: '', actions: [{ type: 'STUDY', id, points: pointsFor(id) }] };
}

/** A day's study. */
export function day(state) {
  const n = state.research.now;
  if (!n) return null;
  const points = reckon(state).study;
  if (n.left > points) return { actions: [{ type: 'STUDIED', points }] };
  const r = RESEARCH[n.id];
  return { actions: [{ type: 'STUDIED', points }, { type: 'FOUND_OUT', id: n.id }], news: [{ kind: 'research', tone: 'good', text: `Research finished: ${r.name}. ${r.line}` }] };
}
