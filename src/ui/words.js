/**
 * words.js: how numbers are said. Every screen uses these, so a number reads
 * the same wherever it turns up.
 */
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
  arms: ['Squads with better guns', 'arms'], study: ['Research', 'study'], silos: ['Silos in reach', 'silos'], search: ['Sheriff', 'search'], mood: ['Mood', 'mood'],
  strength: ['Squad strength', 'strength'], dark: ['Rooms gone dark', 'power'],
};
/** The picture for each, in icons.js. */
export const PICS = {
  food: 'food', water: 'water', power: 'power', scrap: 'scrap', medicine: 'meds', beds: 'bed', freeBeds: 'bed', room: 'crate', stores: 'crate', meals: 'room_cafeteria',
  arms: 'gear_service_rifle', study: 'research', silos: 'radio', search: 'room_sheriffs_office', mood: 'heart', strength: 'squad', door: 'door',
};
export const label = (key) => KEYS[key]?.[0] || SUPPLIES[key]?.name || key;

/** One number that moves: {key, name, from, to, unit, up}. `from` and `to` are ready to print. */
export function move({ key, from, to }) {
  const rate = !!KEYS[key]?.[2], say = rate ? signed : (n) => String(Math.round(n));
  if (key === 'dark') return { key, name: label(key), from: say(from), to: say(to), unit: '', up: to < from, bad: to > from }; // the one where less is better
  return { key, name: label(key), from: say(from), to: say(to), unit: rate ? ' a day' : '', up: to > from, bad: to < from && Math.round(to) < 0 };
}
/** "The Farm is lit", "The Homes are lit". */
export const theIs = (def) => `The ${def.name} ${def.many ? 'are' : 'is'}`;
export const moveText = (c) => { const m = move(c); return `${m.name} ${m.from} → ${m.to}${m.unit}`; };

/** The numbers worth saying about a change, the room's own first, at most `n`. */
export function worthSaying(changes, first = null, n = 2) {
  const drop = new Set(['mood', 'study', 'search']);
  const list = changes.filter((c) => c.key === first || (!drop.has(c.key) && !(c.key === 'beds' && changes.some((x) => x.key === 'freeBeds')) && Math.round(c.from) !== Math.round(c.to)));
  return list.sort((a, b) => (b.key === first) - (a.key === first) || (b.key === 'dark') - (a.key === 'dark') || (a.key === 'power') - (b.key === 'power')).slice(0, n);
}

/** "18 a day": what somebody, or a whole room, does. */
export function does(type, n, { short = false } = {}) {
  const def = getRoom(type); n = Math.round(n);
  if (def.makes === 'power') return short ? `+${n} power` : `${n} power`;
  if (def.makes) return short ? `+${n} ${SUPPLIES[def.makes].name.toLowerCase()}` : `${n} a day`;
  return {
    beds: many(n, 'bed'), room: `holds ${n} more`, meals: `cooks for ${n}`, strength: `strength ${n}`, arms: `arms ${many(n, 'squad')}`,
    study: `${n} points a day`, silos: `reaches ${many(n, 'silo')}`, search: `searches ${n}`, door: '',
  }[def.does] ?? '';
}

export const goodAt = (p) => TALENTS[p.talent].good;
export const TIMES = ['Morning', 'Afternoon', 'Evening', 'Night'];
export const daysText = (n) => (n === Infinity ? '' : n < 1 ? 'less than a day' : many(Math.floor(n), 'day'));

/** When something that finishes at `until` (in parts of a day) will be ready. */
export function whenText(clock, until) {
  const shift = ((until % 4) + 4) % 4, days = Math.floor(until / 4) + 1 - clock.day;
  if (days <= 0) return ['this morning', 'this afternoon', 'this evening', 'tonight'][shift];
  if (days === 1) return ['tomorrow morning', 'tomorrow afternoon', 'tomorrow evening', 'tomorrow night'][shift];
  return `in ${days} days`;
}
