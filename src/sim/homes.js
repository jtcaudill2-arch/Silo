/**
 * homes.js: where people live. Nobody is told: a household takes the nicest
 * home that has room for it, and moves when there is somewhere clearly better.
 * Nobody new goes into Rough homes. So a level beside a Park fills up, and one
 * beside a Generator empties.
 */
import { BAL } from '../config/balance.js';
import { reckon, bedsIn } from './reckon.js';
import { comforts } from './comfort.js';
import { theRoom } from '../data/rooms.js';
import { theFamily } from '../data/names.js';
import { everybody, isChild, partnerOf, childrenOf, apart } from './people.js';

const M = BAL.moving;

/** Everybody who lives together: a couple, or one person, with the children they look after. A child on its own is a household too. */
export function households(state) {
  const seen = new Set(), out = [], people = everybody(state);
  const take = (p, list) => { if (p && !seen.has(p.id)) { seen.add(p.id); list.push(p); } };
  for (const p of people) {
    if (seen.has(p.id) || isChild(p)) continue;
    const list = [];
    take(p, list); take(partnerOf(state, p), list);
    for (const a of [...list]) for (const c of childrenOf(state, a)) if (isChild(c)) take(c, list);
    out.push(list);
  }
  for (const p of people) if (!seen.has(p.id)) out.push([p]);
  return out;
}

/** "The Lunds", "Gerda and Patrick", "Milly, Alma and the children", or somebody's name. */
export function called(who, alone = who[0].firstName) {
  const [a, b] = who, one = who.every((p) => p.lastName === a.lastName);
  return !b ? alone : one ? theFamily(a.lastName) : who.length === 2 ? apart(who).join(' and ') : `${a.firstName}${isChild(b) ? '' : `, ${apart([a, b])[1]}`} and the children`;
}

/**
 * {actions, news}: whoever has no bed finds one, and, unless `only` those, a few
 * households move somewhere better. One of them, each morning, says why.
 */
export function findHomes(state, { only = false } = {}) {
  const r = reckon(state), c = comforts(state), actions = [], news = [];
  if (!r.homes.length || (only && !r.homeless.length)) return null;
  const room = new Map(r.homes.map((h) => [h.id, bedsIn(h) - r.living.get(h.id).length])), value = (h) => c.homes.get(h.id).value;
  /** The nicest home with room for so many. Rough ones only when there is no bed to leave. */
  const best = (need, from = null, rough = false) => r.homes.filter((h) => h.id !== from && room.get(h.id) >= need && (rough || !r.rough.has(h.id))).sort((a, b) => value(b) - value(a) || a.floor - b.floor)[0] || null;
  const go = (who, h) => {
    for (const p of who) { if (room.has(p.home)) room.set(p.home, room.get(p.home) + 1); actions.push({ type: 'HOME', who: p.id, floor: h.floor }); }
    room.set(h.id, room.get(h.id) - who.length);
  };
  const all = r.homeless.length || !only ? households(state) : [], out = all.filter((who) => who.some((p) => !room.has(p.home)));
  for (const who of out.sort((a, b) => b.length - a.length)) {
    // Beside the family if there is a bed there, or all of them somewhere together, or else each where there is one.
    const lost = who.filter((p) => !room.has(p.home)), kin = who.find((p) => room.has(p.home)), beside = kin && r.homes.find((h) => h.id === kin.home);
    if (beside && room.get(beside.id) >= lost.length) { go(lost, beside); continue; }
    // Right after a choice nobody leaves a bed they have: the player may still take it back. They come together within the day.
    const them = only ? lost : who, to = best(them.length) || best(them.length, null, true);
    if (to) { go(them, to); continue; }
    for (const p of lost) { const one = best(1) || best(1, null, true); if (one) go([p], one); }
  }
  if (only) return actions.length ? { actions } : null;

  // The keenest first: families who live apart, and then out of Rough homes, one a day.
  const [least, share] = M.homes, keen = [], morning = state.clock.shift === 0;
  for (const who of all) {
    if (out.includes(who)) continue;
    const at = state.silo.rooms[who[0].home], split = who.some((p) => p.home !== at.id), leaves = r.rough.has(at.id), to = best(who.length, at.id), more = to ? value(to) - value(at) : 0;
    if (to && (split || (leaves ? morning && more > 0 : more >= M.better))) keen.push({ who, to, more, first: split ? 2 : leaves ? 1 : 0 });
  }
  keen.sort((a, b) => b.first - a.first || b.more - a.more || a.who[0].id - b.who[0].id);
  let n = least + Math.floor(all.length * share), rough = M.rough, told = false;
  for (const k of keen) {
    if (n <= 0) break;
    if (k.first === 1 && rough <= 0) continue;
    // Somebody else may have had the bed they wanted: then the next best, if that is still worth it.
    const at = state.silo.rooms[k.who[0].home], to = room.get(k.to.id) >= k.who.length ? k.to : best(k.who.length, at.id), more = to ? value(to) - value(at) : 0;
    if (!to || (k.first === 1 && more <= 0) || (!k.first && more < M.better)) continue;
    go(k.who, to); n--;
    if (k.first === 1) rough--;
    if (told || k.first === 2 || !morning) continue;
    const nice = r.around(to.floor, to.rank).filter((x) => x.room && x.n > 0).sort((a, b) => b.n - a.n)[0], why = nice ? ` It is near ${theRoom(state.silo.rooms[nice.room])}.` : k.first ? ' It is quieter there.' : '';
    told = true;
    news.push({ kind: 'moved', tone: 'good', who: k.who.map((p) => p.id), floor: to.floor, text: `${called(k.who)} moved to ${to.name && `${to.name}, `}level ${to.floor}.${why}` });
  }
  return actions.length ? { actions, news } : null;
}
