/**
 * gear.js: what squads carry. Everything comes in sets for a whole squad: a
 * weapon, and either armor or a bag. Better armor and better bags, once won,
 * take the place of the plain ones of every squad at once.
 *
 *   gearOf(state, id)      {gun, wear, plate, bags, shown}, for the rules and for the pictures
 *                          gun: null (pipe guns) | 'rifles' | 'magnetic' | 'autoguns'; wear: null | 'armor' | 'bag', as in the state
 *                          plate, bags: whether that is the better kind; shown: null | 'armor' | 'plate' | 'bag' | 'bags', as render/person.js draws it
 *   free(state, set)       how many of a set nobody carries
 *   give(state, id, set)   to a squad: {ok, cost, why, short, actions, from}. 'pipe' puts the weapon away, null the armor or the bag
 *                          with none free it changes places with whoever has it, and `from` is that squad
 *   kinds(state)           what the Armory can make now: [set]
 *   unclaimed(state)       sets nobody carries that somebody would be better off with: [{set, n, squad: who most of all, or null while all of those are outside}]
 *   make(state, set, id)   {ok, cost, why, short, actions}. `id`: the squad it is for, or null
 *   day(state)             {actions, news}: what was ordered is ready, and whoever it was made for has it. While the Armory is shut
 *                          it waits, and while that squad is outside. When there is no Armory any more the scrap comes back
 */
import { BAL } from '../config/balance.js';
import { GEAR, SETS, getTreasure } from '../data/treasures.js';
import { anyRunning, byRank } from './reckon.js';
import { answer } from './build.js';
import { squads, squadName, gunFor, low, upper } from './fights.js';

const W = BAL.gear;

export function gearOf(state, id) {
  const q = state.squads[id], wear = q?.wear || null, plate = wear === 'armor' && !!state.won.plate, bags = wear === 'bag' && !!state.won.bags;
  return { gun: q?.gun || null, wear, plate, bags, shown: plate ? 'plate' : bags ? 'bags' : wear };
}
/** What it is called, by what is worn or carried now. */
export const gearName = (id) => GEAR[id || 'pipe'].name;

const carried = (state, set) => Object.values(state.squads).filter((q) => q.gun === set || q.wear === set).length;
export const free = (state, set) => Math.max(0, (state.sets[set] || 0) - carried(state, set));

export function give(state, id, set) {
  const q = state.squads[id], slot = set === null ? 'wear' : GEAR[set]?.slot, no = (why) => ({ ...answer(state, 0, why, []), from: null }), away = (x) => squads(state).find((s) => s.id === x)?.away;
  if (!q || !slot) return no('There is no such squad.');
  if (away(id)) return no('They are outside.');
  const thing = set === 'pipe' ? null : set;
  if (q[slot] === thing) return no(thing ? 'They have them already.' : 'They have nothing to put away.');
  const mine = { type: 'SQUAD', id, patch: { [slot]: thing } };
  if (!thing || free(state, thing)) return { ...answer(state, 0, '', [mine]), from: null };
  const from = Object.keys(state.squads).filter((x) => x !== id && state.squads[x][slot] === thing).sort((a, b) => !!away(a) - !!away(b) || a - b)[0];
  if (!from) return no('You have none of those.');
  if (away(from)) return no(`${upper(squadName(state.squads[from].name))} have them, and they are outside.`);
  return { ...answer(state, 0, '', [{ type: 'SQUAD', id: from, patch: { [slot]: q[slot] } }, mine]), from };
}

/** What a squad would gain by a set: nothing, when what they have is as good. Armor is not weighed against a bag: that is a choice, and only whoever has neither gains. */
const gain = (q, set) => (GEAR[set].slot === 'gun' ? Math.max(0, gunFor(set, null) - gunFor(q.gun, null)) : q.wear ? 0 : 1) * q.who.length;
export function unclaimed(state) {
  const all = squads(state);
  return SETS.filter((set) => free(state, set)).map((set) => {
    const list = all.filter((q) => gain(q, set)).sort((a, b) => !!a.away - !!b.away || gain(b, set) - gain(a, set));
    return { set, n: Math.min(free(state, set), list.length), squad: list[0] && !list[0].away ? list[0].id : null };
  }).filter((x) => x.n);
}

/** Armor and bags it can always make, and a weapon once it has been won. */
export const kinds = (state) => SETS.filter((set) => !getTreasure(set) || state.won[set]);
/** A better Armory wastes less. */
const priceOf = (state, set) => Math.round((W[set].price * byRank(state, 'armory')) / 5) * 5;
export function make(state, set, id = null) {
  if (!SETS.includes(set)) return answer(state, 0, 'Nobody can make that.', []);
  const cost = priceOf(state, set), no = (why) => answer(state, cost, why, []);
  if (!kinds(state).includes(set)) return no('Nobody here has ever seen one.');
  if (!anyRunning(state, 'armory')) return no('That takes an Armory with people in it.');
  if (state.making) return no(`They are making ${low(GEAR[state.making.set].name)} now.`);
  return answer(state, cost, '', [{ type: 'MAKING', order: { set, ready: state.clock.day + W.days, for: id != null && state.squads[id] ? String(id) : null, paid: cost } }]);
}

export function day(state) {
  const { making } = state;
  if (!making) return null;
  const { set } = making, slot = GEAR[set].slot, better = GEAR[set].better, name = low(GEAR[better && state.won[better] ? better : set].name), done = { type: 'MAKING', order: null }, news = (tone, text, more = {}) => [{ kind: 'gear', tone, who: [], set, text, ...more }];
  if (!Object.values(state.silo.rooms).some((r) => r.type === 'armory' || r.was?.type === 'armory')) { const back = making.paid ?? W[set].price; return { actions: [done, { type: 'STORES', add: { scrap: back } }], news: news('close', `There is no Armory any more, so the ${back} scrap for ${name} came back.`) }; }
  if (state.clock.day < making.ready || !anyRunning(state, 'armory')) return null;
  const q = making.for != null ? state.squads[making.for] : null;
  if (q && squads(state).find((s) => s.id === making.for)?.away) return null; // it is theirs, and they have it once they are home
  const made = { type: 'SETS', set, add: 1 };
  // A squad that has been given something better since it was ordered keeps that.
  if (!q || q[slot] === set || (slot === 'gun' && gunFor(q.gun, null) > gunFor(set, null))) return { actions: [made, done], news: news('good', `The Armory has made ${name} for one squad.`) };
  return { actions: [made, done, { type: 'SQUAD', id: making.for, patch: { [slot]: set } }], news: news('good', `${upper(squadName(q.name))} have ${name} now.`, { squad: making.for }) };
}
