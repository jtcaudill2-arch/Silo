/** outside.js: sending squads out, what they meet, and what they carry home. */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { MET, PLACES } from '../data/enemies.js';
import { getSilo } from '../data/silos.js';
import { RESEARCH } from '../data/research.js';
import { has, reckon } from './reckon.js';
import { squads, headcount, haulWords, squadName, upper } from './fights.js';
import { makeGroup } from './people.js';

const O = BAL.outside;

export const placeNeeds = (state, place) => { const need = O.places[place].needs; return need && !has(state, need) ? `Needs research: ${RESEARCH[need].name}.` : ''; };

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
  if (take && !has(state, 'fight_3')) return no(`Needs research: ${RESEARCH.fight_3.name}.`);
  const id = state.nextTrip, rng = streamFor(state.meta.seed, 'trip', id);
  const days = place ? O.places[place].days : O.silo.days;
  const day = state.clock.day + (state.clock.shift === 3 ? 1 : 0); // whoever is sent at night sets out in the morning
  const home = squads(state).some((s) => !squadIds.includes(s.id) && !s.away && s.who.length);
  const trip = { id, squads: list.map((s) => s.id), who, place, silo, take, left: day, fightDay: day + Math.floor((days - 1) / 2), back: day + days, fought: false, won: false };
  if (place) {
    const def = O.places[place], [enemy, story] = rng.pick(MET[place]);
    trip.enemy = enemy; trip.story = story; trip.strength = rng.int(...def.strength) + state.stats.trips * (def.eachTrip || 0);
    trip.haul = Object.fromEntries(Object.entries(def.haul).map(([k, r]) => [k, Math.round(rng.int(...r) / 5) * 5]));
    trip.pages = def.pages || 0;
    trip.joins = rng.chance(def.joins) ? 1 : 0;
  } else {
    const def = getSilo(silo), m = state.silos[silo];
    trip.enemy = 'garrison'; trip.strength = Math.round(m.strength * (take ? 1 : O.silo.robShare));
    trip.story = take ? `The door of ${def.name}. They have been told you are coming.` : `The back door of ${def.name}. Somebody left it on the latch.`;
    trip.haul = take ? {} : { [def.has]: Math.round(rng.int(...O.silo.haul) / 5) * 5 };
  }
  const angry = silo ? [{ type: 'SILO', id: silo, patch: { liking: Math.max(-100, Math.min(BAL.silos.enemy, state.silos[silo].liking + (take ? BAL.silos.take : BAL.silos.rob))), stance: 'enemy', robbed: day } }] : [];
  return { ok: true, why: '', days, note: home ? '' : 'Nobody will be guarding the door.', actions: [{ type: 'TRIP', trip }, ...angry] };
}

export const tripName = (trip) => (trip.place ? PLACES[trip.place].name : getSilo(trip.silo).name);

/** The afternoon they get there. */
export function part(state) {
  if (state.fight) return null;
  const { day, shift } = state.clock;
  const trip = state.trips.find((t) => !t.fought && (day > t.fightDay || (day === t.fightDay && shift >= 1)));
  if (!trip) return null;
  if (!trip.who.length) return [{ type: 'TRIP_SET', id: trip.id, patch: { fought: true, haul: {} } }];
  return [{ type: 'FIGHT', fight: {
    where: trip.place ? 'out' : 'silo', place: trip.place || 'silo', who: [...trip.who], trip: trip.id, story: trip.story,
    enemy: { id: trip.enemy, count: headcount(trip.enemy, trip.strength), strength: trip.strength }, from: trip.silo, take: trip.take, rob: !!trip.silo && !trip.take,
  } }];
}

/** Whoever is due home walks in with what they are carrying. */
export function morning(state) {
  const actions = [], lines = [], people = [];
  let next = state.nextPerson;
  for (const t of state.trips) {
    if (!t.fought || state.clock.day < t.back) continue;
    const them = t.squads.map((id) => state.squads[id]?.name).filter(Boolean).map(squadName).join(' and ') || 'the squad', names = upper(them);
    actions.push({ type: 'TRIP_HOME', id: t.id }, { type: 'STAT', key: 'trips' });
    if (t.won) {
      const { cap } = reckon(state), fits = Object.entries(t.haul).map(([k, n]) => [k, n, Math.max(0, Math.floor(Math.min(n, cap - state.stores[k])))]).find(([, n, f]) => f < n);
      const lost = !fits ? '' : fits[2] ? ` There was only room for ${fits[2]} ${fits[0]}.` : ` But there is no room for more ${fits[0]}.`;
      actions.push({ type: 'STORES', add: t.haul });
      if (t.pages) actions.push({ type: 'PAGES', n: t.pages });
      if (!t.take) lines.push({ icon: 'squad', tone: 'good', text: `${names} came home with ${haulWords(t.haul)}${t.pages ? ' and a page of the Record' : ''}.${lost}` });
      if (t.joins && reckon(state).freeBeds > 0) {
        const rng = streamFor(state.meta.seed, 'found', t.id), group = makeGroup({ ...state, nextPerson: next }, rng, 1);
        next += 1;
        actions.push({ type: 'JOIN', people: group, how: `Found outside by ${them}.` });
        people.push({ id: group[0].id, tone: 'good', text: `They found ${group[0].firstName} out there, and brought them back.` });
      }
    } else lines.push({ icon: 'squad', tone: 'close', text: `${names} came home with nothing.` });
  }
  return { actions, lines, people };
}
