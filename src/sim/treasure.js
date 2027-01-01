/**
 * treasure.js: what comes home from another silo.
 *
 *   treasureOf(silo)            what they had to begin with, as in data/treasures.js
 *   has(state, silo)            the id of what they still have that you have not, or null
 *   brings(state, silo)         what a raid that is won there brings home: {treasure: id or null, scrap, coils, guests, words}.
 *                               There is no luck in it: their page says it, and send() writes it down. And beside that
 *                               beds, noBeds, kept: as bedsFor() in guests.js; kin, cousin: whose cousin would come along, and how to say it
 *   gain(state, id)             the actions that make a treasure yours
 *   bringHome(state, trip)      a trip that was won is back: {actions, news}
 *   study(state, silo)          the Laboratory works out what a friend has: {ok, cost, why, short, actions, days}, sooner in a better one
 *   day(state)                  {actions, news}: it has been worked out, or they would not let us look any more.
 *                               A day on which the Laboratory is shut does not count
 */
import { BAL } from '../config/balance.js';
import { getSilo, theSilo } from '../data/silos.js';
import { getTreasure } from '../data/treasures.js';
import { anyRunning, byRank } from './reckon.js';
import { answer } from './build.js';
import { count, legendHere, named } from './people.js';
import { upper, low, aCoil } from './fights.js';
import { whichSquads } from './outside.js';
import { wouldCome, setOut, bedsFor, livesIn } from './guests.js';

const O = BAL.outside;
const five = (n) => Math.max(5, Math.round(n / 5) * 5);

export const treasureOf = (id) => getTreasure(getSilo(id)?.treasure);
export function has(state, id) { const t = treasureOf(id); return t && !state.won[t.id] && !(t.kind === 'page' && state.pages >= BAL.silos.toWin.pages) ? t.id : null; }

export function brings(state, id) {
  const m = state.silos[id], treasure = has(state, id), scrap = five(O.haul * count(state)) + m.holds + (legendHere(state, 'mapmaker') ? BAL.legends.map : 0), guests = wouldCome(state, id, 'raid');
  const of = guests && lookedFor(state, id);
  return {
    treasure, scrap, coils: O.coils, guests, ...bedsFor(state, guests), kin: of ? of.id : null, cousin: of ? `${of.firstName}’s cousin is one of them.` : '',
    words: [treasure && low(getTreasure(treasure).name), `${scrap} scrap`, aCoil(O.coils), guests && (guests === 1 ? '1 person' : `${guests} people`)].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1'),
  };
}
/** Whoever has asked for a cousin to be brought from there, or null: see `cousin` in data/questions.js. */
export const lookedFor = (state, id) => (state.flags.cousin?.silo === id && livesIn(state, id) && state.people[state.flags.cousin.of]) || null;

export const gain = (state, id) => (!id || state.won[id] ? [] : [{ type: 'WON', id }, ...(getTreasure(id).kind === 'set' ? [{ type: 'SETS', set: id, add: 1 }] : [])]);

/** The silos these people can tell the way to, and nobody here has heard of yet. */
function shows(state, id) {
  return getSilo(id).shows.filter((x) => !state.silos[x].met && !state.silos[x].taken);
}

export function bringHome(state, trip) {
  const them = whichSquads(state, trip.squads), m = state.silos[trip.silo], prize = trip.treasure && !state.won[trip.treasure] ? trip.treasure : null;
  const scrap = Math.max(trip.scrap || 0, trip.take ? m.holds : 0); // of a silo that is ours now nothing stays there, not even what they took while the squads were on their way
  // Of one that was only robbed they bring what was to be had when they set out. What it took from us since then stays there, for the next time.
  const actions = [], news = [], coils = trip.coils || 0;
  if (scrap || coils) actions.push({ type: 'STORES', add: { scrap, coils } });
  if (prize) actions.push(...gain(state, prize));
  actions.push({ type: 'SILO', id: trip.silo, patch: { met: true, wins: m.wins + 1, holds: trip.take ? 0 : Math.max(0, m.holds - (trip.held || 0)) } }, ...shows(state, trip.silo).map((id) => ({ type: 'SILO', id, patch: { met: true } })));
  if (trip.guests) { const go = setOut(state, 'raid', trip.silo, trip.guests, 0, trip.kin ?? null); actions.push(trip.squads.length > 1 ? { ...go, add: { ...go.add, many: true } } : go); }
  if (trip.guests && trip.kin) actions.push({ type: 'FLAG', flags: { cousin: null } });
  if (prize) actions.push({ type: 'MOOD', n: BAL.mood.home, text: 'What the squad brought home', days: BAL.mood.homeDays }, { type: 'FLAG', flags: { newAt: state.clock.day } }); // enough that is new for one day: guide.js
  const what = [prize && low(getTreasure(prize).name), scrap && `${scrap} scrap`, coils && aCoil(coils)].filter(Boolean);
  news.push({ kind: 'home', tone: 'good', who: trip.who.filter((id) => state.people[id]).slice(0, 2), treasure: prize, silo: trip.silo, won: true, guests: trip.guests || 0, scrap, coils, squads: trip.squads, text: `${upper(them)} came home with ${named(what, 3) || 'nothing'}.` });
  return { actions, news };
}

export function study(state, id) {
  const m = state.silos[id], days = byRank(state, 'laboratory'), no = (why) => ({ ...answer(state, 0, why, []), days });
  if (!anyRunning(state, 'laboratory')) return no('That takes a Laboratory with people in it.');
  if (m.stance !== 'friend' && !m.taken) return no('Only a friend would let you look.');
  if (!has(state, id)) return no('There is nothing of theirs you have not got.');
  if (state.study) return no(state.study.silo === id ? `They are at work on it. Ready on day ${state.study.ready}.` : `They are at work on something from ${theSilo(state.study.silo)}.`);
  return { ...answer(state, 0, '', [{ type: 'STUDY', study: { silo: id, ready: state.clock.day + days } }]), days };
}

export function day(state) {
  const s = state.study;
  if (!s) return null;
  const id = has(state, s.silo), m = state.silos[s.silo], stop = { type: 'STUDY', study: null };
  if (!id) return { actions: [stop] };
  if (m.stance !== 'friend' && !m.taken) return { actions: [stop], news: [{ kind: 'later', tone: 'close', who: [], silo: s.silo, text: `The Laboratory has stopped. ${getSilo(s.silo).name} is no friend of yours now, and lets nobody look.` }] };
  if (!anyRunning(state, 'laboratory')) return { actions: [{ type: 'STUDY', study: { ...s, ready: s.ready + 1 } }] };
  if (state.clock.day < s.ready) return null;
  return { actions: [stop, ...gain(state, id), { type: 'FLAG', flags: { newAt: state.clock.day } }], news: [{ kind: 'home', tone: 'good', who: [], treasure: id, silo: s.silo, studied: true, text: `The Laboratory has worked it out. ${getTreasure(id).won}` }] };
}
