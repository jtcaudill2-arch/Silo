/** outside.js: sending squads out, what they meet, and what they carry home. */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { MET, PLACES } from '../data/enemies.js';
import { theSilo } from '../data/silos.js';
import { canCome } from './reckon.js';
import { squads, headcount, haulWords, haulOf, squadName, upper } from './fights.js';
import { makeGroup, count, named } from './people.js';
import { most } from './build.js';

const O = BAL.outside;

/** Why nobody goes there yet, or ''. */
export const placeNeeds = (state, place) => (most(state) < O.places[place].from ? `At ${O.places[place].from} people.` : '');
const five = (n) => Math.max(5, Math.round(n / 5) * 5);
/** The scrap a trip brings home, [least, most], and how strong what is met there will be. */
export const promises = (state, place) => { const d = O.places[place], n = count(state); return { haul: d.haul.map((x) => five(x * n)), strength: d.strength.map((x) => Math.round(Math.max(O.least, x * n))) }; };

/**
 * Send squads somewhere: a place outside, or a silo to `rob` or `take`.
 * {ok, why, note, actions, days}
 */
export function send(state, squadIds, { place = null, silo = null, take = false } = {}) {
  const list = squads(state).filter((s) => squadIds.includes(s.id));
  const no = (why) => ({ ok: false, why, note: '', actions: [], days: 0 });
  if (!list.length || !list.some((s) => s.who.length)) return no('Pick a squad.');
  if (list.some((s) => s.away)) return no('They are already out.');
  const who = list.flatMap((s) => s.who.filter((id) => !state.people[id].hurt));
  if (!who.length) return no('Everybody in it is hurt.');
  if (place && placeNeeds(state, place)) return no(placeNeeds(state, place));
  if (silo && state.silos[silo].taken) return no('They are yours.');
  if (take && most(state) < O.silo.takeFrom) return no(`At ${O.silo.takeFrom} people.`);
  const id = state.nextTrip, rng = streamFor(state.meta.seed, 'trip', id);
  const days = place ? O.places[place].days : O.silo.days;
  const day = state.clock.day + (state.clock.shift === 3 ? 1 : 0); // whoever is sent at night sets out in the morning
  const home = squads(state).some((s) => !squadIds.includes(s.id) && !s.away && s.who.length);
  const trip = { id, squads: list.map((s) => s.id), who, place, silo, take, left: day, fightDay: day + Math.floor((days - 1) / 2), back: day + days, fought: false, won: false };
  if (place) {
    const def = O.places[place], [enemy, story] = rng.pick(MET[place]);
    const p = promises(state, place);
    trip.enemy = enemy; trip.story = story; trip.strength = rng.int(...p.strength);
    trip.haul = { scrap: five(rng.int(...p.haul)) };
    trip.pages = def.pages || 0;
    trip.joins = rng.chance(def.joins) ? rng.int(...O.joins) : 0;
  } else {
    const name = theSilo(silo);
    trip.enemy = 'garrison'; trip.strength = Math.round(guardsOf(state, silo) * (take ? 1 : O.silo.robShare));
    trip.story = take ? `The door of ${name}. They have been told you are coming.` : `The back door of ${name}. Somebody left it on the latch.`;
    trip.haul = take ? {} : { scrap: five(rng.float(...O.silo.haul) * count(state)) };
  }
  const angry = silo ? [{ type: 'SILO', id: silo, patch: { liking: Math.max(-100, Math.min(BAL.silos.enemy, state.silos[silo].liking + (take ? BAL.silos.take : BAL.silos.rob))), stance: 'enemy', robbed: day } }] : [];
  return { ok: true, why: '', days, note: home ? '' : 'Nobody will be guarding the Gate.', actions: [{ type: 'TRIP', trip }, ...angry] };
}

/** How strong the people at the door of another silo are now. They grow as this one does. */
export const guardsOf = (state, id) => Math.round(state.silos[id].strength + Math.max(0, count(state) - 60) * BAL.silos.grow);

/** "in the Waste", "at Selby" */
export const tripAt = (trip) => (trip.place ? `in the ${PLACES[trip.place].name.replace(/^The /, '').replace(/^Near/, 'near')}` : `at ${theSilo(trip.silo)}`);

/** The afternoon they get there. */
export function part(state) {
  if (state.fight) return null;
  const { day, shift } = state.clock;
  const trip = state.trips.find((t) => !t.fought && (day > t.fightDay || (day === t.fightDay && shift >= 1)));
  if (!trip) return null;
  if (!trip.who.length) return { actions: [{ type: 'TRIP_SET', id: trip.id, patch: { fought: true, haul: {} } }] };
  return { actions: [{ type: 'FIGHT', fight: {
    where: trip.place ? 'out' : 'silo', place: trip.place || 'silo', who: [...trip.who], trip: trip.id, story: trip.story,
    enemy: { id: trip.enemy, count: headcount(trip.enemy, trip.strength), strength: trip.strength }, from: trip.silo, take: trip.take, rob: !!trip.silo && !trip.take,
  } }] };
}

/** Whoever is due home walks in with what they are carrying. */
export function day(state) {
  const actions = [], news = [];
  let next = state.nextPerson, beds = canCome(state);
  for (const t of state.trips) {
    const who = t.who.filter((id) => state.people[id]).slice(0, 2);
    if (!t.fought || state.clock.day < t.back) continue;
    const them = named(t.squads.map((id) => state.squads[id]?.name).filter(Boolean).map(squadName), 9) || 'the squad', names = upper(them);
    actions.push({ type: 'TRIP_HOME', id: t.id }, { type: 'STAT', key: 'trips' });
    if (t.won) {
      const haul = haulOf(state, t);
      actions.push({ type: 'STORES', add: haul });
      if (t.pages) actions.push({ type: 'PAGES', n: t.pages });
      if (!t.take) news.push({ kind: 'home', tone: 'good', who, text: `${names} came home with ${haulWords(haul)}${t.pages ? ' and a page of the Record' : ''}.` });
      const joins = Math.min(t.joins, beds);
      if (joins > 0) {
        beds -= joins;
        const rng = streamFor(state.meta.seed, 'found', t.id), group = makeGroup({ ...state, nextPerson: next }, rng, joins);
        next += group.length;
        actions.push({ type: 'JOIN', people: group, how: `Found outside by ${them}.` });
        news.push({ kind: 'visitor', tone: 'good', who: group.map((p) => p.id), text: `They found ${group.length === 1 ? group[0].firstName : `${group.length} people`} out there, and brought them back.` });
      }
    } else news.push({ kind: 'home', tone: 'close', who, text: `${names} came home with nothing.` });
  }
  return { actions, news };
}
