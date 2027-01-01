/**
 * workshop.js: the one place that makes coils. The others come from raids.
 *
 *   nextCoil(state)  {days: for one, share: 0..1 of it that is done, parts: of a day until it is ready, or null while nobody works there} or null without a Workshop
 *   night(state)     work through the night: so much scrap for one more coil, as often a day as it has levels. {ok, cost, why, short, actions}
 *   part(state)      {actions, news}: a quarter of a day of winding
 *   coilsKnown(state)  has there been a coil here, or can there be one soon? Until then nobody has to hear of them
 */
import { BAL, TIME } from '../config/balance.js';
import { isRunning, inUse, worksAs } from './reckon.js';
import { answer } from './build.js';

const W = BAL.workshop;
const theOne = (state) => Object.values(state.silo.rooms).find((r) => r.type === 'workshop' && inUse(state, r));
/** How much of a coil they get done in a part of the day. */
const each = (state, room) => 1 / (W.days[worksAs(state, room) - 1] * TIME.cyclesPerDay);

export function nextCoil(state) {
  const room = theOne(state);
  return room ? { days: W.days[worksAs(state, room) - 1], share: room.wound, parts: isRunning(state, room) ? Math.ceil((1 - room.wound) / each(state, room) - 1e-6) : null } : null;
}

export function night(state) {
  const room = theOne(state), no = (why) => answer(state, W.night, why, []);
  if (!room) return no('That takes a Workshop.');
  if (!isRunning(state, room)) return no('Nobody is at work in it.');
  const had = room.night === state.clock.day ? room.nights : 0;
  if (had >= room.rank) return no('They need to sleep. Ask again tomorrow.');
  return answer(state, W.night, '', [{ type: 'STORES', add: { coils: 1 } }, { type: 'ROOM', id: room.id, patch: { night: state.clock.day, nights: had + 1 } }]);
}

export function part(state) {
  const room = theOne(state);
  if (!room || !isRunning(state, room)) return null;
  const wound = room.wound + each(state, room), done = wound >= 1 - 1e-6;
  return {
    actions: [{ type: 'ROOM', id: room.id, patch: { wound: done ? Math.max(0, wound - 1) : wound } }, ...(done ? [{ type: 'STORES', add: { coils: 1 } }] : [])],
    news: done ? [{ kind: 'coil', tone: 'good', who: [], floor: room.floor, today: true, text: 'The Workshop has made a coil.' }] : [],
  };
}

export const coilsKnown = (state) => !!(state.stores.coils || state.met.coil || state.raids.coming || state.raids.count) || Object.values(state.silo.rooms).some((r) => r.type === 'workshop');
