/**
 * where.js: what a kind of place gives, and what it does for the floors around
 * it, in a few words, for Build.
 */
import { getRoom, aRoom } from '../data/rooms.js';
import { reckon, roomOn, isBusy, bedsAt, fullMakes, isNear, reachOf } from '../sim/reckon.js';
import { wouldWork, findsHands } from '../sim/hands.js';
import { comfortAt } from '../sim/comfort.js';
import { wouldReach } from '../sim/build.js';
import { homesLine } from '../sim/homes.js';
import { placing } from '../sim/placing.js';
import { isChild } from '../sim/people.js';
import { many, people } from './words.js';

/** "Feeds about 36 people." One line of what a kind of place does, with its one number when it has one: about, because some are better at it. */
export function gives(state, type) {
  const { line } = getRoom(type), n = Math.round(fullMakes(state, type));
  return { hydroponics: `Feeds about ${n} people.`, orchard: `Feeds about ${n} people. Homes near it grow.`, water_reclaimer: `Water for about ${n} people.`, generator_hall: `About ${n} power. Noisy to live next to.`, recycling: `About ${n} scrap a day. Noisy to live next to.`, residences: `${bedsAt(type)} beds, and more when nice places are near.` }[type] || line.replace(/Homes near it are nicer/, 'Homes near it grow');
}

export const FACES = { Happy: 'mood_happy', Fine: 'mood_fine', Unhappy: 'mood_unhappy' };

/** What is being built, or will be as soon as its floor is open. */
const onTheWay = (state) => [...Object.values(state.silo.rooms).filter((x) => isBusy(state, x)), ...[state.silo.digging].filter(Boolean).map((d) => ({ floor: d.floor, type: d.to, rank: 1 }))];

/**
 * The one thing about a kind of place that depends on the floor it is put on:
 * {text, icon, tone}, or null when it is the same anywhere.
 */
export function where(state, n, type) {
  if (type === 'residences') {
    const c = comfortAt(state, n);
    return { text: homesLine(state, n), icon: FACES[c.word], tone: { Happy: 'good', Unhappy: 'bad' }[c.word] || '' };
  }
  const w = wouldReach(state, n, type);
  if (isNear(type)) {
    if (w.near) return { text: `${people(w.near)} would live near it${type === 'schoolhouse' ? kids(state, w.homes) : ''}.`, icon: 'population', tone: 'good' };
    const far = reachOf(type), around = reckon(state).homes.filter((h) => h.floor !== n && Math.abs(h.floor - n) <= far);
    return { text: w.homes.length ? 'Nobody lives in the Homes near it yet.' : around.length ? `The Homes near it have ${aRoom(type)} already.` : onTheWay(state).some((x) => x.type === 'residences' && x.floor !== n && Math.abs(x.floor - n) <= far) ? 'The Homes near it are being built.' : 'No Homes are near enough to it.', icon: 'population', tone: '' };
  }
  if (getRoom(type).noisy) {
    const hear = w.hear ? `${people(w.hear)} would hear it at home.` : '';
    return hear ? { text: hear, icon: 'sound', tone: 'bad' } : { text: 'Nobody would hear it at home.', icon: 'mute', tone: 'good' };
  }
  return placing(state, n, type);
}
/** Said when a place would stand empty, or shut, for want of people: '' when some would go there by themselves. */
export function noWorkers(state, n, type) {
  return findsHands(state, type, n) ? '' : wouldWork(state, type, n) ? 'Too few are free to work there yet.' : NOBODY_FREE;
}
const NOBODY_FREE = 'Nobody is free to work there yet.';
const kids = (state, floors) => { const n = floors.reduce((k, f) => k + (reckon(state).living.get(roomOn(state, f).id) || []).filter(isChild).length, 0); return n ? `, ${many(n, 'child', 'children')} among them` : ''; };
