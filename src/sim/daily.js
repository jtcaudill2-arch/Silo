/**
 * daily.js: what the night does to people. Who went without, who is better and
 * who has had enough. Every step answers {actions, news}: sim/index.js. On news of
 * people who leave `n` is how many they are.
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { isShort, goShort, bedDays, reckon } from './reckon.js';
import { moodOf } from './comfort.js';
import { households, called } from './homes.js';
import { everybody, count, childrenOf, hurtPeople, isChild, nameOf } from './people.js';

const P = BAL.people, EVENING = 2;
const dice = (state, what) => streamFor(state.meta.seed, what, state.clock.day);
const patience = (state) => (BAL.difficulty[state.meta.difficulty] || BAL.difficulty.standard).short;
const KINDS = [['water', 'Died of thirst', 'thirsty'], ['food', 'Starved', 'hungry']];
/** Whoever might pack a bag: a whole family, or somebody on their own, but never without somebody who is outside, and never one of the twelve. */
const packing = (state, rng) => rng.shuffle(households(state).filter((who) => who.every((p) => !p.out && !p.legend) && !who.every(isChild)));
/** Whoever might die of it: somebody grown up, at home, with no child to leave behind if there is anybody like that. */
function weakest(state, rng) {
  const list = everybody(state).filter((p) => !p.out && !p.legend && !isChild(p));
  return rng.pick(list.filter((p) => !childrenOf(state, p).some(isChild))) || rng.pick(list) || null;
}

/** Is there enough food and water for the people here? The day it began to be too little is kept, and forgotten as soon as there is. Every part of the day. */
export function shortages(state) {
  if (state.clock.day < 2) return null; // the first day is for building the Farm
  const actions = [], news = [];
  for (const key of ['food', 'water']) {
    const short = isShort(state, key);
    if (short && !state.short[key]) {
      actions.push({ type: 'SHORT', key, since: state.clock.day });
      const x = reckon(state)[key];
      news.push({ kind: 'short', tone: 'bad', who: [], need: key, text: `There is ${key} for ${Math.floor(x.made)} people, and ${x.used} live here.` });
    } else if (!short && state.short[key]) actions.push({ type: 'SHORT', key, since: 0 });
  }
  return { actions, news };
}

/** Too little for some days and families leave, as many people as go without; for longer, and somebody dies each morning. Never children, and never one of the twelve. */
export function hunger(state) {
  const actions = [], news = [], gone = new Set(), days = (key) => (state.short[key] ? (state.clock.day - state.short[key]) / patience(state) : 0);
  for (const [key, cause, word] of KINDS) {
    const d = days(key), rng = dice(state, `short-${key}`);
    if (d < P.leaveFrom || !goShort(state, key)) continue;
    const who = d >= P.dieFrom ? weakest(state, rng) : null;
    if (who && !gone.has(who.id)) {
      gone.add(who.id);
      actions.push({ type: 'DIE', who: who.id, cause });
      news.push({ kind: 'died', tone: 'bad', who: [], text: `${nameOf(who)} ${key === 'food' ? 'starved' : 'died of thirst'}.` });
    }
    const most = Math.max(1, Math.min(goShort(state, key), Math.round(count(state) * P.leaveShare))), go = [];
    for (const family of packing(state, rng)) if (go.flat().length < most && !family.some((p) => gone.has(p.id))) go.push(family);
    for (const p of go.flat()) { gone.add(p.id); actions.push({ type: 'LEAVE', who: p.id }); }
    if (go.length) news.push({ kind: 'left', tone: 'bad', who: [], n: go.flat().length, text: go.length === 1 ? `${called(go[0], nameOf(go[0][0]))} ${go[0].length === 1 ? 'was' : 'were'} ${word}, and left.` : `${go.flat().length} people were ${word}, and left.` });
  }
  return { actions, news };
}

/** Hurt people are up after a few days in bed, and nobody stays longer than somebody hurt today would. */
export function heal(state) {
  const actions = [], news = [], days = bedDays(state);
  for (const p of hurtPeople(state)) {
    const by = Math.max(1, p.hurt - days + 1);
    actions.push({ type: 'HEAL', who: p.id, by });
    if (p.hurt <= by) news.push(well(p));
  }
  return { actions, news };
}
const well = (p) => ({ kind: 'well', tone: 'good', who: [p.id], text: `${p.firstName} is well again.` });
/** Half a day ends in the evening, in time for raiders. */
export function upToday(state) {
  const list = state.clock.shift === EVENING ? hurtPeople(state).filter((p) => p.hurt < 1) : [];
  return list.length ? { actions: list.map((p) => ({ type: 'HEAL', who: p.id })), news: list.map(well) } : null;
}

/** An unhappy silo loses somebody every morning. While there is not enough to eat or drink, `hunger` says who goes. */
export function leaving(state) {
  if (moodOf(state).word !== 'Unhappy' || count(state) < P.leavesFrom || goShort(state, 'food') || goShort(state, 'water')) return null;
  const who = packing(state, dice(state, 'leaves'))[0];
  return who ? { actions: who.map((p) => ({ type: 'LEAVE', who: p.id })), news: [{ kind: 'left', tone: 'bad', who: [], n: who.length, text: `${called(who, nameOf(who[0]))} packed ${who.length === 1 ? 'a bag' : 'their bags'} and left. People are unhappy here.` }] } : null;
}

export const fade = () => ({ actions: [{ type: 'MOODS_FADE' }] });
