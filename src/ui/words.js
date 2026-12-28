/**
 * words.js: how numbers are said. Every screen uses these, so a number reads
 * the same wherever it turns up.
 */
import { BAL } from '../config/balance.js';
import { getRoom, SUPPLIES, TALENTS } from '../data/rooms.js';

export const signed = (n) => { n = Math.round(n); return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0'; };
export const whole = (n) => String(Math.floor(n));
export const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
export const people = (n) => many(n, 'person', 'people');
export const aA = (name) => `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`;
export const names = (list) => (list.length < 2 ? list[0] || '' : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

/** What each number in core/preview.js is called, and whether it is a rate. */
const KEYS = {
  food: ['Food', 'food', 1], water: ['Water', 'water', 1], scrap: ['Scrap', 'scrap', 1], medicine: ['Medicine', 'medicine', 1],
  power: ['Power to spare', 'power'], beds: ['Beds', 'beds'], freeBeds: ['Free beds', 'beds'], room: ['Stores hold', 'stores'], meals: ['Hot meals', 'meals'],
  arms: ['Squads with better guns', 'arms'], study: ['Points of research', 'study'], silos: ['Silos in reach', 'silos'], search: ['Finding a thief', 'search'], mood: ['Mood', 'mood'],
  strength: ['Strength at the door', 'strength'], dark: ['Rooms gone dark', 'power'],
};
/** The picture for each, in icons.js. */
export const PICS = {
  food: 'food', water: 'water', power: 'power', scrap: 'scrap', medicine: 'meds', beds: 'bed', freeBeds: 'bed', room: 'crate', stores: 'crate', meals: 'room_cafeteria',
  arms: 'gear_service_rifle', study: 'research', silos: 'radio', search: 'room_sheriffs_office', mood: 'heart', strength: 'squad', door: 'door',
};
export const label = (key) => KEYS[key]?.[0] || SUPPLIES[key]?.name || key;

const plain = (n) => String(Math.round(n)).replace('-', '−');
/** What a Sheriff's number means: how long a thief stays hidden. */
const findsIn = (n) => (n >= 1 ? many(Math.ceil(BAL.thieves.searchFor / n), 'day') : 'never');

/** One number that moves: {key, name, from, to, unit, up}. `from` and `to` are ready to print. */
export function move({ key, from, to }) {
  const rate = !!KEYS[key]?.[2], say = key === 'search' ? findsIn : rate ? signed : plain;
  if (key === 'dark') return { key, name: label(key), from: say(from), to: say(to), unit: '', up: to < from, bad: to > from }; // the one where less is better
  return { key, name: label(key), from: say(from), to: say(to), unit: rate ? ' a day' : '', up: to > from, bad: to < from && Math.round(to) < 0 };
}
/** "The Farm is lit", "The Homes are lit". */
export const theIs = (def) => `The ${def.name} ${def.many ? 'are' : 'is'}`;

/** The numbers worth saying about a change, the room's own first, at most `n`. */
export function worthSaying(changes, first = null, n = 2) {
  const drop = new Set(['mood', 'study', 'search']);
  const list = changes.filter((c) => c.key === first || (!drop.has(c.key) && !(c.key === 'beds' && changes.some((x) => x.key === 'freeBeds')) && Math.round(c.from) !== Math.round(c.to)));
  return list.sort((a, b) => (b.key === first) - (a.key === first) || (b.key === 'dark') - (a.key === 'dark') || (a.key === 'power') - (b.key === 'power')).slice(0, n);
}

/** "18 a day": what a whole room does, or in few words, "+18 food": what somebody would do in it. */
export function does(type, n, { short = false } = {}) {
  const def = getRoom(type); n = Math.round(n);
  if (def.makes) { const what = SUPPLIES[def.makes].name.toLowerCase(); return short ? `+${n} ${what}` : def.makes === 'power' ? `${n} power` : `${n} ${what} a day`; }
  if (short) return { beds: many(n, 'bed'), room: `holds ${n} more`, meals: `+${n} meals`, strength: `+${n} strength`, arms: `arms ${n}`, study: `+${n} research`, silos: `+${many(n, 'silo')}`, search: `+${n} searching`, door: '' }[def.does] ?? '';
  return {
    beds: many(n, 'bed'), room: `holds ${n} more`, meals: `${n} hot meals a day`, strength: `strength ${n}`, arms: `arms ${many(n, 'squad')}`,
    study: `${n} points a day`, silos: `reaches ${many(n, 'silo')}`, search: `finds one in ${findsIn(n)}`, door: '',
  }[def.does] ?? '';
}

export const goodAt = (p) => TALENTS[p.talent].good;
export const TIMES = ['Morning', 'Afternoon', 'Evening', 'Night'];
