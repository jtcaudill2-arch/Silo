/**
 * placing.js: what a place would mean on one level or another, said before it is
 * paid for, for those that do nothing for the Homes near them. Where a Sheriff
 * goes is the whole choice: raiders wreck what is above it and nothing below.
 *
 *   wouldGuard(state, n)       {behind, front, had}: the levels raiders would wreck that a Sheriff on level `n` keeps
 *                              them from, and those they still get to; had: the level of the one who stops them already, or null
 *   placing(state, n, type)    {text, tone, icon, floors: [levels to mark]} or null for a kind of place that has nothing to say here
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { SILOS, theSilo } from '../data/silos.js';
import { GEAR } from '../data/treasures.js';
import { isRunning, inUse } from './reckon.js';
import { named } from './people.js';
import { low, path } from './fights.js';
import { kinds } from './gear.js';
import { has } from './treasure.js';

const memo = new WeakMap();
/** Every level raiders would get to with no Sheriff anywhere, from the top: path() in fights.js knows what they leave alone. */
function open(state) {
  const had = memo.get(state);
  if (had && state.rev != null && had.rev === state.rev) return had.list;
  const list = [...path({ ...state, rev: null, silo: { ...state.silo, rooms: Object.fromEntries(Object.entries(state.silo.rooms).filter(([, r]) => r.type !== 'sheriff')) } })];
  if (state.rev != null) memo.set(state, { rev: state.rev, list });
  return list;
}

export function wouldGuard(state, n) {
  const rooms = Object.values(state.silo.rooms), had = rooms.filter((r) => r.type === 'sheriff' && isRunning(state, r)).sort((a, b) => a.floor - b.floor)[0]?.floor ?? null;
  const list = open(state).filter((k) => k !== n);
  return { behind: list.filter((k) => k > n), front: list.filter((k) => k < n), had };
}

const sheriff = (state, n) => {
  const { behind, front, had } = wouldGuard(state, n), say = (text, tone) => ({ text, tone, icon: 'shield', floors: behind }), places = (k) => (k === 1 ? 'one place' : `${k} places`);
  if (had && had < n) return say(`Raiders stop at the Sheriff on level ${had} already. This one would only keep thieves away.`, '');
  if (!behind.length) return front.length ? say('Raiders do not get that far down. Higher up it would stop them.', 'close') : say('Nothing is below it that raiders could wreck.', 'bad');
  const more = had ? behind.filter((k) => k < had).length : behind.length;
  if (had && !more) return say(`There is a Sheriff on level ${had} already, and nothing between the two that raiders could wreck.`, '');
  if (had) return say(`Raiders would stop here and not on level ${had}. That keeps ${places(more)} more safe.`, 'good');
  return say('Raiders wreck the first levels they get to. Here it would stop them.', 'good');
};
const armory = (state) => {
  const list = named(kinds(state).map((set) => low(GEAR[state.won[GEAR[set].better] ? GEAR[set].better : set].name)), 3);
  return Object.values(state.silo.rooms).some((r) => r.type === 'barracks') ? { text: `It could make ${list} for your squads.`, tone: 'good', icon: 'squad', floors: [] } : { text: 'You have no squad that could carry what it makes.', tone: 'close', icon: 'squad', floors: [] };
};
const laboratory = (state) => {
  const all = SILOS.filter((s) => state.silos[s.id].stance === 'friend' && has(state, s.id)).map((s) => theSilo(s.id));
  return all.length ? { text: `It could work out what ${named(all, 2)} ${all.length > 1 ? 'have' : 'has'}, in ${BAL.places.laboratory.share[0]} days.`, tone: 'good', icon: 'research', floors: [] } : { text: 'It works with a friend, and you have none with anything to show you yet.', tone: 'close', icon: 'research', floors: [] };
};
const station = (state) => {
  const all = SILOS.filter((s) => state.silos[s.id].stance === 'friend' || state.silos[s.id].taken).map((s) => theSilo(s.id));
  return all.length ? { text: `The train could go to ${named(all.slice(0, 2), 2).replace(' and ', ' or ')}.`, tone: 'good', icon: 'world', floors: [] } : { text: 'You have no friend yet that it could go to.', tone: 'close', icon: 'world', floors: [] };
};
const radio = (state) => {
  const reach = BAL.work.radio[0], best = Math.max(0, ...Object.values(state.silo.rooms).filter((r) => r.type === 'radio_room').map((r) => BAL.work.radio[r.rank - 1]));
  return best >= reach ? { text: 'You have one already that hears as many silos.', tone: 'close', icon: 'radio', floors: [] } : { text: `You could talk to ${named(SILOS.slice(0, reach).map((s) => theSilo(s.id)), 2).replace(/ more$/, ' other silos')}.`, tone: 'good', icon: 'radio', floors: [] };
};
const clinic = (state) => {
  const best = Object.values(state.silo.rooms).some((r) => r.type === 'clinic' && inUse(state, r)), n = Object.values(state.people).filter((p) => p.hurt > 1).length;
  return best ? { text: 'You have one already. A second one does no more, a better one does.', tone: 'close', icon: 'meds', floors: [] } : n ? { text: `${n === 1 ? 'One person who is hurt now' : `${n} people who are hurt now`} would be up sooner.`, tone: 'good', icon: 'meds', floors: [] } : null;
};
const ASKED = { sheriff, armory, laboratory, station, radio_room: radio, clinic };

export function placing(state, n, type) {
  const def = getRoom(type), had = def?.one && Object.values(state.silo.rooms).find((r) => r.type === type && r.floor !== n);
  return had ? { text: `One is enough. Yours is on level ${had.floor}.`, tone: 'close', icon: 'levels', floors: [had.floor] } : def && ASKED[type] ? ASKED[type](state, n) : null;
}
/** For the help button: how much good it would do there. */
export const guards = (state, n) => { const { behind, had } = wouldGuard(state, n); return had && had < n ? 0 : behind.length; };
