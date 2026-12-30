/**
 * where.js: what a kind of place gives, and what it does for the levels around
 * it, in a few words. Build and the page of a level say it the same way.
 */
import { BAL } from '../config/balance.js';
import { getRoom, aRoom } from '../data/rooms.js';
import { reckon, roomOn, isBusy, bedsAt, jobsAt, fullMakes, isNear, reachOf, niceOf } from '../sim/reckon.js';
import { wouldWork, findsHands } from '../sim/hands.js';
import { comfortAt, everywhere } from '../sim/comfort.js';
import { wouldReach } from '../sim/build.js';
import { placing } from '../sim/placing.js';
import { isChild } from '../sim/people.js';
import { many, people, names } from './words.js';

/** "6 people at work feed about 24." One line of what a kind of place does, with its one number when it has one: about, because some are better at it. */
export function gives(state, type, rank = 1) {
  const { line } = getRoom(type), n = Math.round(fullMakes(state, type, rank)), crew = `${jobsAt(type, rank)} people at work`;
  return { hydroponics: `${crew} feed about ${n}.`, orchard: `${crew} feed about ${n}. Homes near it are nicer.`, water_reclaimer: `${crew} give water to about ${n}.`, generator_hall: `${crew} light about ${n} levels. Noisy.`, recycling: `${crew} make about ${n} scrap a day. Noisy.`, residences: `${bedsAt(type, rank)} beds. ${line.replace('Beds. ', '')}` }[type] || line;
}

/** The kinds of place in a list of reasons, and what they do to it: {good: ['Park'], bad: ['Generator']}. */
const about = (state, why) => { const of = (list) => [...new Set(list.map((x) => getRoom(state.silo.rooms[x.room].type).name))]; const near = why.filter((x) => x.room); return { good: of(near.filter((x) => x.n > 0)), bad: of(near.filter((x) => x.n < 0)) }; };
export const FACES = { Lovely: 'mood_happy', Plain: 'mood_fine', Rough: 'mood_unhappy', Happy: 'mood_happy', Fine: 'mood_fine', Unhappy: 'mood_unhappy' };

/** What is being built, or will be as soon as its level is open. */
const onTheWay = (state) => [...Object.values(state.silo.rooms).filter((x) => isBusy(state, x)), ...Object.entries(state.silo.digging?.plans || {}).map(([n, p]) => ({ floor: Number(n), type: p.to, rank: 1 }))];
/** Of those, what will be felt at home on level `n`: the nice ones that reach it, and what will be loud next to it: [{type, n: how much}]. */
function soonNear(state, n) {
  const has = reckon(state).reaching(n), out = {};
  for (const x of onTheWay(state)) {
    const far = Math.abs(x.floor - n), { type } = x, by = !far ? 0 : isNear(type) && far <= reachOf(x) ? niceOf(type, x.rank, x.grand) - (has[type] ? niceOf(type, has[type].rank, has[type].grand) : 0) : getRoom(type).noisy && far <= BAL.reach.noise ? BAL.comfort.noise : 0;
    if (by < 0 || by > (out[type]?.n || 0)) out[type] = { type, n: by };
  }
  return Object.values(out).filter((x) => x.n);
}

/**
 * The one thing about a kind of place that depends on the level it is put on:
 * {text, icon, tone}, or null when it is the same anywhere.
 */
export function where(state, n, type) {
  if (type === 'residences') {
    const c = comfortAt(state, n), { good, bad } = about(state, c.why), soon = soonNear(state, n), what = names(soon.map((x) => getRoom(x.type).name)), are = soon.length > 1 ? 'are' : 'is';
    const then = soon.length ? comfortAt(state, n, 1, [...everywhere(state), ...soon]).word : c.word; // and what it will be with those
    if (then !== c.word) return { text: `${then} to live in once the ${what} near it ${are} ready.`, icon: FACES[then], tone: { Lovely: 'good', Rough: 'bad' }[then] || '' };
    const worst = c.word === 'Rough' && c.why.filter((x) => x.n < 0).at(-1);
    const near = good.length ? `the ${names(good)} near` : '', loud = bad.length ? `noise from the ${names(bad)}` : '';
    const why = near && loud ? `, with ${near} and ${loud}` : near ? `, with ${near}` : loud ? `, with ${loud}` : worst ? `. ${worst.text}` : soon.length ? '' : '. Nothing is near it yet';
    return { text: `${c.word} to live in${why}.${soon.length ? ` The ${what} near it ${are} being built.` : ''}`, icon: FACES[c.word], tone: { Lovely: 'good', Rough: 'bad' }[c.word] || '' };
  }
  const w = wouldReach(state, n, type);
  if (isNear(type)) {
    if (w.near) return { text: `${people(w.near)} would live near it${type === 'schoolhouse' ? kids(state, w.homes) : ''}.`, icon: 'population', tone: 'good' };
    const far = reachOf({ type }), around = reckon(state).homes.filter((h) => h.floor !== n && Math.abs(h.floor - n) <= far);
    return { text: w.homes.length ? 'Nobody lives in the Homes near it yet.' : around.length ? `The Homes near it have ${aRoom(type)} already.` : onTheWay(state).some((x) => x.type === 'residences' && x.floor !== n && Math.abs(x.floor - n) <= far) ? 'The Homes near it are being built.' : `No Homes within ${far} levels of it.`, icon: 'population', tone: '' };
  }
  if (getRoom(type).noisy) {
    const rough = madeRough(state, n), hear = w.hear ? `${people(w.hear)} would hear it at home.` : '';
    if (rough.length) return { text: `${hear} ${roughOn(rough)}`.trim(), icon: 'sound', tone: 'bad' };
    return hear ? { text: hear, icon: 'sound', tone: 'bad' } : { text: 'Nobody would hear it at home.', icon: 'mute', tone: 'good' };
  }
  return placing(state, n, type);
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
  return findsHands(state, type, n) ? '' : wouldWork(state, type, n) ? 'Too few are free to work there yet.' : NOBODY_FREE;
}
export const NOBODY_FREE = 'Nobody is free to work there yet.';
const kids = (state, floors) => { const n = floors.reduce((k, f) => k + (reckon(state).living.get(roomOn(state, f).id) || []).filter(isChild).length, 0); return n ? `, ${many(n, 'child', 'children')} among them` : ''; };
