/**
 * where.js: what a kind of place gives, and what it does for the levels around
 * it, in a few words. Build and the page of a level say it the same way.
 */
import { BAL } from '../config/balance.js';
import { getRoom, aRoom } from '../data/rooms.js';
import { reckon, roomOn, bedsAt, jobsAt, fullMakes, isNear, toOpen } from '../sim/reckon.js';
import { wouldWork } from '../sim/hands.js';
import { comfortAt } from '../sim/comfort.js';
import { wouldReach } from '../sim/build.js';
import { isChild } from '../sim/people.js';
import { many, people, names } from './words.js';

/** "6 people at work feed about 24." One line of what a kind of place does, with its one number when it has one: about, because some are better at it. */
export function gives(state, type, rank = 1) {
  const { line } = getRoom(type), n = Math.round(fullMakes(state, type, rank)), crew = `${jobsAt(type, rank)} people at work`;
  return { hydroponics: `${crew} feed about ${n}.`, water_reclaimer: `${crew} give water to about ${n}.`, generator_hall: `${crew} light about ${n} levels. Noisy.`, recycling: `${crew} make about ${n} scrap a day. Noisy.`, residences: `${bedsAt(type, rank)} beds. ${line.replace('Beds. ', '')}` }[type] || line;
}

/** The kinds of place in a list of reasons, and what they do to it: {good: ['Park'], bad: ['Generator']}. */
const about = (state, why) => { const of = (list) => [...new Set(list.map((x) => getRoom(state.silo.rooms[x.room].type).name))]; const near = why.filter((x) => x.room); return { good: of(near.filter((x) => x.n > 0)), bad: of(near.filter((x) => x.n < 0)) }; };
export const FACES = { Lovely: 'mood_happy', Plain: 'mood_fine', Rough: 'mood_unhappy', Happy: 'mood_happy', Fine: 'mood_fine', Unhappy: 'mood_unhappy' };

/**
 * The one thing about a kind of place that depends on the level it is put on:
 * {text, icon, tone}, or null when it is the same anywhere.
 */
export function where(state, n, type) {
  if (type === 'residences') {
    const c = comfortAt(state, n), { good, bad } = about(state, c.why);
    const worst = c.word === 'Rough' && c.why.filter((x) => x.n < 0).at(-1);
    const near = good.length ? `the ${names(good)} near` : '', loud = bad.length ? `noise from the ${names(bad)}` : '';
    const why = near && loud ? `, with ${near} and ${loud}` : near ? `, with ${near}` : loud ? `, with ${loud}` : worst ? `. ${worst.text}` : '. Nothing is near it yet';
    return { text: `${c.word} to live in${why}.`, icon: FACES[c.word], tone: { Lovely: 'good', Rough: 'bad' }[c.word] || '' };
  }
  const w = wouldReach(state, n, type);
  if (isNear(type)) {
    if (w.near) return { text: `${people(w.near)} would live near it${type === 'schoolhouse' ? kids(state, w.homes) : ''}.`, icon: 'population', tone: 'good' };
    const around = reckon(state).homes.filter((h) => h.floor !== n && Math.abs(h.floor - n) <= BAL.reach.near);
    return { text: w.homes.length ? 'Nobody lives in the Homes near it yet.' : around.length ? `The Homes near it have ${aRoom(type)} already.` : `No Homes within ${BAL.reach.near} levels of it.`, icon: 'population', tone: '' };
  }
  if (getRoom(type).noisy) {
    const rough = madeRough(state, n), hear = w.hear ? `${people(w.hear)} would hear it at home.` : '';
    if (rough.length) return { text: `${hear} ${roughOn(rough)}`.trim(), icon: 'sound', tone: 'bad' };
    return hear ? { text: hear, icon: 'sound', tone: 'bad' } : { text: 'Nobody would hear it at home.', icon: 'mute', tone: 'good' };
  }
  return null;
}
/** Homes next to level `n`, there already or being built, that would be too loud to move into with something noisy on it. */
function madeRough(state, n) {
  const start = BAL.comfort.start, sum = (h, but) => reckon(state).around(h.floor, h.rank).reduce((k, x) => (x.room === but ? k : k + x.n), start);
  return Object.values(state.silo.rooms).filter((h) => h.type === 'residences' && h.floor !== n && Math.abs(h.floor - n) <= BAL.reach.noise && sum(h) >= BAL.comfort.rough && sum(h, String(n)) + BAL.comfort.noise < BAL.comfort.rough).map((h) => h.floor);
}
/** "The Homes on level 5 would be Rough." Said the same way before building and before swapping. */
export const roughOn = (floors) => `The Homes on ${floors.length > 1 ? 'levels' : 'level'} ${names(floors.map(String))} would be Rough.`;

/** Said when a place would stand empty, or shut, for want of people: '' when some would go there by themselves. */
export function noWorkers(state, n, type) {
  const k = wouldWork(state, type, n);
  if (k == null || k >= (getRoom(type).jobs === 'few' ? toOpen(type) : 1)) return '';
  return k ? 'Too few are free to work there yet.' : 'Nobody is free to work there yet.';
}
const kids = (state, floors) => { const n = floors.reduce((k, f) => k + (reckon(state).living.get(roomOn(state, f).id) || []).filter(isChild).length, 0); return n ? `, ${many(n, 'child', 'children')} among them` : ''; };
