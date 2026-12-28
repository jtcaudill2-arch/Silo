/**
 * daily.js: what the night does to people. Who went hungry, who is better and
 * who has had enough. Every step answers {actions, news}: sim/index.js.
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { reckon, moodOf } from './reckon.js';
import { everybody, count, hurtPeople, isChild, nameOf, legendHere } from './people.js';

const P = BAL.people;
const dice = (state, what) => streamFor(state.meta.seed, what, state.clock.day);

/** With nothing to eat or drink for long enough, somebody dies each morning. Children and legends never do. */
export function hunger(state) {
  const actions = [], news = [], safe = (p) => isChild(p) || p.legend;
  for (const [key, from, cause] of [['water', P.thirstyDeathFrom, 'Died of thirst'], ['food', P.hungryDeathFrom, 'Starved']]) {
    const since = state.short[key];
    if (!since || state.clock.day - since < from) continue;
    const who = dice(state, `short-${key}`).pick(everybody(state).filter((p) => !safe(p) && !actions.some((a) => a.who === p.id)));
    if (!who) continue;
    actions.push({ type: 'DIE', who: who.id, cause });
    news.push({ kind: 'died', tone: 'bad', text: `${nameOf(who)} ${key === 'food' ? 'starved' : 'died of thirst'}.` });
  }
  return { actions, news };
}

/** Hurt people get one medicine each, as far as it goes. The rest mend by themselves, much more slowly, unless the Surgeon is here. */
export function heal(state) {
  const hurt = hurtPeople(state), actions = [], news = [];
  // The day's medicine has been taken out of the stores already; with none left, nobody gets better.
  let doses = state.stores.medicine > 0 ? hurt.length : Math.floor(reckon(state).medicine.made);
  const surgeon = legendHere(state, 'surgeon'), alone = surgeon || state.clock.day % P.healsAlone === 0;
  for (const p of hurt) {
    if (doses-- <= 0 && !alone) continue;
    actions.push({ type: 'HEAL', who: p.id });
    if (p.hurt <= 1 || surgeon) news.push({ kind: 'well', tone: 'good', who: [p.id], text: `${p.firstName} is well again.` });
  }
  return { actions, news };
}

/** An unhappy silo loses somebody every morning. */
export function leaving(state) {
  if (moodOf(state).word !== 'Unhappy' || count(state) < P.leavesFrom) return null;
  const goes = dice(state, 'leaves').pick(everybody(state).filter((p) => !p.out && !p.home && !p.legend && !isChild(p)));
  return goes ? { actions: [{ type: 'LEAVE', who: goes.id }], news: [{ kind: 'left', tone: 'bad', text: `${nameOf(goes)} packed a bag and left. People are unhappy here.` }] } : null;
}

export const fade = () => ({ actions: [{ type: 'MOODS_FADE' }] });
