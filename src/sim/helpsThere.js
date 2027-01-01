/**
 * helpsThere.js: what would help most at the door of another silo. The same
 * steps as at the Gate (helps.js), but for the door and what stands beside it,
 * which nobody can carry there.
 *
 *   allOf(state, silo, take)          how it would go if everybody at home went: as odds() in outside.js says it, or null with nobody at home
 *   whatHelpsThere(state, silo, take)  at most three, the best first, and none while the bar is one of the two good ones:
 *                                     {what, text, cost, coils, act, share, tone, words, short}, as in helps.js
 */
import { BAL } from '../config/balance.js';
import { guardsFor, kindOf } from '../data/enemies.js';
import { getSilo } from '../data/silos.js';
import { squadsHome, strengthOf, told, winChance } from './fights.js';
import { guards, odds, party } from './outside.js';
import { reckon } from './reckon.js';
import { steps, odds as even, MOST, FREE, ENOUGH } from './helps.js';

const HERE = ['spot', 'door', 'mend']; // what stays at the Gate. And a Barracks that is being built already is not asked for again

export function allOf(state, id, take) { const home = squadsHome(state).map((q) => q.id); return home.length ? odds(state, home, id, take) : null; }

export function whatHelpsThere(state, id, take = false) {
  const now = allOf(state, id, take);
  if (!now || now.tone === 'good') return [];
  const enemy = guardsFor(getSilo(id).kind), kind = kindOf(enemy), them = Math.round(guards(state, id) * (take ? BAL.outside.take : 1)), scrap = Math.max(1, reckon(state).scrap), best = new Map();
  const tried = steps(state, { enemy }, squadsHome(state)).filter((x) => !HERE.includes(x.act.kind) && !x.act.ordered).map((x) => {
    const h = told(winChance(strengthOf(x.then, party(x.then, x.from.map((q) => q.id), id, x.from), kind).strength, them), 'out', []), waits = Math.max(0, x.all - state.stores.scrap);
    return { x, h, value: (even(h.share) - even(now.share)) / (FREE + (x.all + waits) / scrap) };
  });
  for (const y of tried.filter((t) => t.h.share - now.share >= ENOUGH).sort((a, b) => b.value - a.value)) if (!best.has(y.x.act.kind)) best.set(y.x.act.kind, y); // of each kind of step the best one
  return [...best.values()].slice(0, MOST).map(({ x, h }) => ({ what: x.what, text: x.act.kind === 'barracks' && x.act.floor == null ? x.text.replace('One more squad at the Gate.', 'One more squad to send.') : x.text, cost: x.cost, coils: x.coils, act: x.act, share: h.share, tone: h.tone, words: h.words, short: x.cost > state.stores.scrap }));
}
