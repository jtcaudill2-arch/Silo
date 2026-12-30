/**
 * outside.js: sending squads to another silo, what they meet, and the way home.
 *
 *   weak(state, silo)         were they beaten at our Gate a few days ago, so that many of their guards are hurt
 *   wouldSend(state)          the scrap a silo sends each day once it is ours
 *   guards(state, silo)       how strong the guards at their door are today. It does not grow. Half of them, for some days after they lost at our Gate
 *   watching(state, silo)     the day until which they watch their door because of the last raid, or 0
 *   takes(state, silo)        why that silo cannot be taken yet, or ''. Its treasure comes first
 *   fits(n, squad)            is there room for this squad beside `n` people who are going already
 *   odds(state, squadIds, silo, take, push)   what forecast() in fights.js would say of that fight: {share, tone, words, why, costs, hurt, ...}
 *   send(state, squadIds, {silo, take, push}) {ok, cost, why, short, actions, days, home, note, brings}
 *                             it goes out with what it is to bring home written on it, and how hard to push.
 *                             `home`: homeAt() of that trip, also while nobody has been picked for it.
 *                             `note`: what else to know first: an empty Gate, a friend who would be one no longer
 *   loses(state, silo)        what it costs to go there, when they are a friend: the second half of that note, or ''
 *   homeAt(state, trip)       the part of the game (a clock.cycle) in which they walk in, as it looks now
 *   overBy(state)             the tick by which the fight far away has to be over, watched or not
 *   trainHome, part, day      {actions, news} or null
 *   tripAt(trip)              "at Selby"; whichSquads(state, ids)  "the Bells and the Ladders"
 *   fightNow(state)           what is being fought this moment, in a few words, or null
 *
 * One raid outside at a time. When they arrive the fight waits in `state.fight`,
 * `quiet`, for a while. Whoever wants to watch it can; else core/game.js lets it
 * go on by itself. It never opens a page. The first of all, and every try to take
 * a silo, is worth slowing the clock down for: `slow` on the news says so.
 */
import { BAL, TIME } from '../config/balance.js';
import { PLACES, PUSH, guardsFor } from '../data/enemies.js';
import { getSilo, theSilo } from '../data/silos.js';
import { squads, squadsHome, chosen, strengthOf, headcount, squadName, upper, winChance, told, forecast, against as foes } from './fights.js';
import { raidToday } from './raids.js';
import { count, named, makeGroup } from './people.js';
import { streamFor } from '../core/rng.js';
import { canCome } from './reckon.js';
import { most, answer } from './build.js';
import { brings, bringHome, has, lookedFor } from './treasure.js';
import { lineRuns, trainRuns, bedsFor, livesIn } from './guests.js';

const O = BAL.outside, DAY = TIME.cyclesPerDay;

/** They were beaten at our Gate a few days ago, and many of their guards are hurt. */
export function weak(state, id) { const { beaten } = state.silos[id]; return !!beaten && state.clock.day - beaten <= O.halfFor; }
export const guards = (state, id) => Math.round(getSilo(id).guard * (weak(state, id) ? O.half : 1));
export function watching(state, id) { const { robbed, taken } = state.silos[id], until = robbed + O.wary; return robbed && !taken && state.clock.day < until ? until : 0; }
/** The scrap a silo that is yours sends each day. */
export const wouldSend = (state) => Math.round(count(state) * O.takenGives);
export const takes = (state, id) => (most(state) < O.takeFrom ? `At ${O.takeFrom} people.` : has(state, id) ? 'What they have comes first.' : '');
const against = (state, id, take) => Math.round(guards(state, id) * (take ? O.take : 1));

/** Half of a squad has to get in among those who can fight, or it would leave the Gate for nothing. */
export const fits = (n, squad) => n + squad.who.length / 2 <= BAL.fight.most;
/** Those of these squads who would go, and of those the best, no more than can fight. Of too many it is the strongest squads: whole ones, so that the others stay at the Gate. */
export function party(state, ids, silo, from = null) {
  const { kind } = getSilo(silo), home = from || squadsHome(state), all = ids.map((id) => home.find((s) => s.id === id)).filter(Boolean), room = (list) => { let n = 0; return list.filter((s) => fits(n, s) && (n += s.who.length)); };
  if (room(all).length === all.length) return chosen(state, all, kind);
  return chosen(state, room(all.map((s) => ({ ...s, ...strengthOf(state, [s], kind) })).sort((a, b) => b.strength - a.strength || a.id - b.id)), kind);
}
export function odds(state, squadIds, silo, take = false, push = PUSH) {
  const { kind } = getSilo(silo), who = party(state, squadIds, silo).flatMap((s) => s.who), enemy = { id: guardsFor(kind), strength: against(state, silo, take) };
  return who.length ? forecast(state, { where: 'silo', from: silo, take, who, enemy }, push) : { ...told(winChance(0, enemy.strength), 'out', [foes('silo', enemy.id, silo, enemy.strength)]), hurt: [0, 0], costs: [] };
}

/** Without a train on the morning of `back`. With one in the evening, but not before they have fought: whoever was sent in the afternoon is back at night. */
export function homeAt(state, trip) {
  const { cycle } = state.clock, raid = state.raids.coming;
  if (trip.back !== trip.fightDay) return Math.max(trip.back - 1, Math.floor(cycle / DAY) + 1) * DAY; // only ever in a morning: once that of `back` is over it is the next one
  let at = cycle; // when they fight
  if (!trip.fought && !(state.fight && state.fight.trip === trip.id)) { at = Math.max((trip.fightDay - 1) * DAY + 1, cycle + 1); if (raid && at === (raid.day - 1) * DAY + 2) at++; } // raiders at the Gate come first
  return Math.max((trip.back - 1) * DAY + 2, at + 1);
}

export function send(state, squadIds, { silo, take = false, push = PUSH } = {}) {
  const m = state.silos[silo], all = squads(state).filter((s) => squadIds.includes(s.id)), promise = !m ? null : take ? taking(state, silo) : brings(state, silo);
  const day = state.clock.day + (state.clock.shift === 3 ? 1 : 0), days = trainRuns(state) ? 0 : O.days, when = { left: day, fightDay: day + Math.floor(days / 2), back: day + days, fought: false }; // whoever is sent at night sets out in the morning
  const out = (why, actions = [], note = '') => ({ ...answer(state, 0, why, actions), days, home: homeAt(state, when), note, brings: promise });
  if (!m) return out('Nobody knows the way there.');
  if (m.taken) return out('They are yours.');
  if (state.trips.length) return out('Somebody is out there already.');
  if (watching(state, silo)) return out(`They are watching their door until day ${watching(state, silo)}.`);
  if (take && takes(state, silo)) return out(takes(state, silo));
  if (!all.length || !all.some((s) => s.who.length)) return out('Pick a squad.');
  if (all.some((s) => s.away)) return out('They are already out.');
  const going = party(state, squadIds, silo), who = going.flatMap((s) => s.who), home = squadsHome(state).some((s) => !going.some((q) => q.id === s.id));
  if (!who.length) return out('Everybody in it is hurt.');
  const trip = { id: state.nextTrip, squads: going.map((s) => s.id), who, silo, take, push, ...when, won: false,
    strength: against(state, silo, take), enemy: guardsFor(getSilo(silo).kind), treasure: promise.treasure, guests: promise.guests, scrap: promise.scrap, held: state.silos[silo].holds, ...(promise.kin == null ? {} : { kin: promise.kin }) };
  const liking = Math.max(-100, Math.min(BAL.silos.enemy, m.liking + (take ? BAL.silos.take : BAL.silos.rob)));
  return out('', [{ type: 'TRIP', trip }, { type: 'SILO', id: silo, patch: { liking, stance: 'enemy', robbed: day, met: true } }], [home ? '' : 'Nobody will be guarding the Gate.', loses(state, silo)].filter(Boolean).join(' '));
}
/** What taking one brings home: what they still have, the scrap of ours they hold, and nobody but a cousin somebody has asked for. */
function taking(state, silo) {
  const of = lookedFor(state, silo), guests = of ? 1 : 0;
  return { treasure: has(state, silo), scrap: state.silos[silo].holds, guests, words: '', ...bedsFor(state, guests), kin: of ? of.id : null, cousin: of ? `${of.firstName}’s cousin would come home with them.` : '' };
}
/** What it costs to rob a friend, or '': said before anybody goes. */
export function loses(state, id) {
  if (state.silos[id].stance !== 'friend') return '';
  return `${upper(named([`${theSilo(id)} will not be your friend any more`, lineRuns(state, id) && 'the train will stop', state.study?.silo === id && 'the Laboratory will get no further'].filter(Boolean), 3))}.`;
}

/** "in the Waste", "at Selby" */
export const tripAt = (trip) => (trip.silo ? `at ${theSilo(trip.silo)}` : `in the ${PLACES[trip.place].name.replace(/^The /, '').replace(/^Near/, 'near')}`);
/** Which squads, by their ids: "the Bells and the Ladders". More than two are only "your squads": their names would fill the screen. */
export const whichSquads = (state, ids) => (ids.length > 2 ? 'your squads' : named(ids.map((id) => state.squads[id]?.name).filter(Boolean).map(squadName)) || 'your squad');
const theyAre = (state, trip) => upper(whichSquads(state, trip.squads));
const areThere = (state, trip) => `${theyAre(state, trip)} are ${tripAt(trip)}`;
/** Where there is a fight on this very moment, for whoever opens the game: at the Gate or far away, or null. */
export function fightNow(state) {
  const { fight } = state, trip = fight && state.trips.find((t) => t.id === fight.trip);
  return fight?.where === 'door' ? 'Raiders are at the Gate' : trip ? areThere(state, trip) : null;
}

/** With a train they are home again in the evening. That comes before raiders are at the Gate, so that they stand there when those come. */
export function trainHome(state) {
  const { day, shift } = state.clock, back = state.trips.filter((t) => t.fought && t.back === t.fightDay && (day > t.back || shift >= 2));
  return back.length ? comeHome(state, back) : null;
}
/** Nobody has to look, but it waits no longer than this: until they would be on the way in, or raiders are at the Gate. */
export function overBy(state) {
  const { cycle, day } = state.clock, trip = state.trips.find((t) => t.id === state.fight?.trip), evening = (day - 1) * DAY + 2;
  return Math.min(trip ? homeAt(state, trip) : cycle + 1, raidToday(state) ? Math.max(evening, cycle + 1) : Infinity) * TIME.ticksPerCycle;
}

/** The afternoon they get there. */
export function part(state) {
  const { day, shift, tick } = state.clock;
  const trip = !state.fight && state.trips.find((t) => !t.fought && (day > t.fightDay || (day === t.fightDay && shift >= 1)));
  if (!trip) return null;
  if (!trip.who.length) return { actions: [{ type: 'TRIP_SET', id: trip.id, patch: { fought: true, treasure: null, guests: 0, scrap: 0 } }] };
  const story = trip.story || (trip.take ? `The door of ${theSilo(trip.silo)}. They have been told you are coming.` : `The back door of ${theSilo(trip.silo)}. Somebody left it on the latch.`), who = trip.who.filter((id) => state.people[id]), first = !state.flags.far;
  return {
    actions: [...(first ? [{ type: 'FLAG', flags: { far: day } }] : []), { type: 'FIGHT', fight: {
      where: trip.silo ? 'silo' : 'out', place: trip.place || 'silo', who, trip: trip.id, story, enemy: { id: trip.enemy, count: headcount(trip.enemy, trip.strength, trip.silo ? Math.floor(livesIn(state, trip.silo) / 2) : Infinity), strength: trip.strength },
      from: trip.silo, take: trip.take, push: trip.push, quiet: true, until: tick + BAL.fight.waits,
    } }],
    news: [{ kind: 'far', tone: '', who: who.slice(0, 1), slow: first || !!trip.take, text: `${areThere(state, trip)}.` }],
  };
}

/** Whoever is due home walks in with what they are carrying. */
export function day(state) {
  const back = state.trips.filter((t) => t.fought && state.clock.day >= t.back);
  return back.length ? comeHome(state, back) : null;
}
function comeHome(state, list) {
  const actions = [], news = [];
  let met = 0;
  for (const t of list) {
    actions.push({ type: 'TRIP_HOME', id: t.id }, { type: 'STAT', key: 'trips' });
    if (t.won) {
      const home = bringHome(state, t); actions.push(...home.actions, ...(t.pages ? [{ type: 'PAGES', n: t.pages }] : []));
      news.push(...(t.take && !t.treasure ? home.news.map((n) => ({ ...n, text: `${theyAre(state, t)} are home${n.scrap ? ` with ${n.scrap} scrap` : ''}. ${getSilo(t.silo).name} is yours.` })) : home.news)); // a whole silo is not 'nothing'
      if (t.joins) met += found(state, t, actions, news, met);
    }
    else news.push({ kind: 'home', tone: 'close', who: t.who.filter((id) => state.people[id]).slice(0, 2), silo: t.silo || null, won: false, guests: 0, scrap: 0, squads: t.squads, text: `${theyAre(state, t)} came home${t.silo ? ` from ${theSilo(t.silo)}` : ''} with nothing.` });
  }
  return { actions, news };
}
/** Whoever a squad met in the ruins, on a trip from before: as many as there are beds for. */
function found(state, t, actions, news, met) {
  const n = Math.min(t.joins, canCome(state) - met);
  if (n <= 0) return 0;
  const group = makeGroup({ ...state, nextPerson: state.nextPerson + met }, streamFor(state.meta.seed, 'found', t.id), n);
  actions.push({ type: 'JOIN', people: group, how: 'Found outside by a squad.' });
  news.push({ kind: 'visitor', tone: 'good', who: group.map((p) => p.id), text: `They found ${n === 1 ? group[0].firstName : `${n} people`} out there, and brought them back.` });
  return n;
}
