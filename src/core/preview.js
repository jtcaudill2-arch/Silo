/**
 * preview.js: what a choice would change, worked out by trying it on a copy.
 * No forecast can be wrong this way, because it is the same code.
 */
import { apply } from './reducers.js';
import { reckon, moodOf } from '../sim/reckon.js';
import { wokenOn } from '../sim/people.js';
import { squads, doorStrength } from '../sim/fights.js';
import { settle } from '../sim/spots.js';
import { SILOS } from '../data/silos.js';

/** Everything a person might look at to see whether something helped. */
export function glance(state) {
  const r = reckon(state);
  return {
    food: r.food.net, water: r.water.net, power: r.spare, scrap: r.scrap.net, medicine: r.medicine.net,
    beds: r.beds, freeBeds: r.freeBeds, room: r.cap, meals: r.meals, arms: Math.min(r.arms, squads(state).length), study: r.study, silos: Math.min(r.silos, SILOS.length), search: r.search,
    dark: r.dark.size, mood: moodOf(state).value, strength: Math.round(doorStrength(state).strength),
  };
}

function copyOf(state) {
  return structuredClone({
    rev: 0, clock: state.clock, stores: state.stores, short: state.short, silo: state.silo, people: state.people,
    research: state.research, squads: state.squads, moods: state.moods, met: state.met, stats: state.stats, trips: state.trips, families: state.families, door: state.door, silos: state.silos, raids: state.raids, flags: state.flags, lessons: state.lessons, questions: state.questions, meta: { difficulty: state.meta.difficulty, seed: state.meta.seed }, graves: [], shown: {}, nextPerson: state.nextPerson,
  });
}

/** {before, after}, with the actions run on a copy. `finish` counts building work as done. */
export function preview(state, actions, { finish = true } = {}) {
  const copy = copyOf(state);
  apply(copy, structuredClone(actions)); // somebody who joins is in the action itself, and must not go to work before they are here
  // The rest as core/game.js does it: whoever is woken is there, and nobody stands about.
  if (copy.wakeUp) { const people = wokenOn(copy, copy.wakeUp); delete copy.wakeUp; apply(copy, [{ type: 'JOIN', people }]); }
  const find = () => settle(copy, (a) => apply(copy, [a]));
  find();
  if (finish) {
    for (const r of Object.values(copy.silo.rooms)) if (r.busyUntil > copy.clock.cycle && !(state.silo.rooms[r.id]?.busyUntil > state.clock.cycle)) apply(copy, [{ type: 'WORK_DONE', id: r.id }]);
    find();
  }
  return { before: glance(state), after: glance(copy) };
}

/** Only the numbers that move: [{key, from, to}]. */
export function changes(p) {
  return Object.keys(p.before).filter((k) => Math.abs(p.before[k] - p.after[k]) > 0.01).map((key) => ({ key, from: p.before[key], to: p.after[key] }));
}
