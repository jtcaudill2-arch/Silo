/** behind.js: what is on the other side of the next door, in numbers and in words. */
import { getRoom } from '../data/rooms.js';
import { levelPlan, asleepOn } from '../data/levels.js';
import { findOn } from '../data/finds.js';
import { extraFrom } from './reckon.js';
import { haulWords } from './fights.js';

/** {asleep, find, beds, jobs, ready: [types already lit], dark: [types to light]} */
export function behind(state, n) {
  const { seed } = state.meta, plan = levelPlan(n, seed), crews = plan.filter((r) => getRoom(r.type).crew);
  return {
    asleep: asleepOn(n, seed), find: findOn(n, seed),
    beds: plan.filter((r) => r.type === 'residences').reduce((sum, r) => sum + r.width * (getRoom(r.type).rate + extraFrom(state, r.type)), 0),
    jobs: crews.reduce((sum, r) => sum + r.width * getRoom(r.type).crew, 0),
    ready: plan.filter((r) => !getRoom(r.type).crew && !getRoom(r.type).fixed).map((r) => r.type), dark: crews.map((r) => r.type),
  };
}

const join = (list) => (list.length < 2 ? list[0] || '' : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
/** "a Barracks and two Scrapyards" */
export function roomWords(types) {
  const n = new Map();
  for (const t of types) n.set(t, (n.get(t) || 0) + 1);
  return join([...n].map(([t, k]) => { const { name, many } = getRoom(t); return many ? name : k > 1 ? `two ${name.endsWith('y') ? `${name.slice(0, -1)}ies` : name.endsWith('s') ? name : `${name}s`}` : `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`; }));
}
/** "3 people asleep, 6 beds and 6 jobs" */
export function behindWords(state, n) {
  const b = behind(state, n);
  return join([b.asleep ? `${b.asleep} people asleep` : b.find ? haulWords(b.find) : '', `${b.beds} beds`, `${b.jobs} jobs`].filter(Boolean));
}
