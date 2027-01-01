/**
 * words.js: how numbers are said. Every screen uses these, so a number reads
 * the same wherever it turns up.
 */
import { getRoom, TALENTS } from '../data/rooms.js';

export const signed = (n) => { n = Math.round(n); return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0'; };
/** 12500 -> "12.5k". Up to 9999 it is said to the last one, so that anybody can tell what they can pay for. */
export const short = (n) => (n < 1e4 ? String(Math.floor(n)) : `${(Math.floor(n / 100) / 10).toFixed(1).replace('.0', '')}k`);
/** +12500 -> "+12.5k", for where there is not much room. */
export const shortSigned = (n) => (Math.abs(n) < 1e4 ? signed(n) : `${n < 0 ? '−' : '+'}${short(Math.abs(n))}`);
export const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
export const people = (n) => many(n, 'person', 'people');
const COUNTED = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** A small number as a word. */
export const count = (n) => COUNTED[n] || String(n);
export const names = (list) => (list.length < 2 ? list[0] || '' : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

/** What each number in core/preview.js is called: [name, unit after it]. */
const KEYS = {
  beds: ['Beds', ''], food: ['Food', ' people'], water: ['Water', ' people'], power: ['Power', ''], jobs: ['Jobs', ''],
  scrap: ['Scrap', ' a day'], safety: ['Safety at the Gate', ''], mood: ['Mood', ''],
};
/** The picture for each, in icons.js. */
export const PICS = {
  homes: 'bed', beds: 'bed', food: 'food', water: 'water', power: 'power', work: 'room_recycling', jobs: 'room_recycling', scrap: 'scrap', safety: 'shield', mood: 'heart', door: 'door',
};
export const label = (key) => KEYS[key]?.[0] || key;

/** One number that moves: {key, name, from, to, unit, up, bad}. `from` and `to` are ready to print. How safe the Gate is has no number: `word` is all there is to say. */
export const move = ({ key, from, to }) => ({ key, name: label(key), from: String(Math.round(from)), to: String(Math.round(to)), unit: KEYS[key]?.[1] || '', up: to > from, bad: to < from, word: key === 'safety' ? (to > from ? 'Safer at the Gate' : 'Less safe at the Gate') : '' });

/** The numbers worth saying about a change, the one it is for first, at most `n`. */
export function worthSaying(changes, first = null, n = 2) {
  const drop = new Set(['mood', 'jobs']);
  return changes.filter((c) => c.key === first || (!drop.has(c.key) && Math.round(c.from) !== Math.round(c.to)))
    .sort((a, b) => (b.key === first) - (a.key === first)).slice(0, n);
}
/** The number a kind of place is for. */
export const mainNumber = (type) => ({ residences: 'beds', barracks: 'safety', airlock: 'safety' })[type] || getRoom(type).makes || null;

/** "+4 food": what somebody would do in a place. */
export const wouldDo = (type, n) => { const { makes } = getRoom(type); n = Math.round(n); return makes === 'food' ? `feeds ${n}` : makes === 'water' ? `water for ${n}` : makes === 'power' ? `makes ${n} power` : makes === 'scrap' && n ? `+${n} scrap` : ''; };

export const goodAt = (p) => TALENTS[p.talent].good;
export const TIMES = ['Morning', 'Afternoon', 'Evening', 'Night'];
