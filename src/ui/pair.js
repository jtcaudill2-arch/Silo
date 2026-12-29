/**
 * pair.js: two numbers as a picture. A row of people, and under each of them a
 * bed, an apple or a drop of water, or the lack of one.
 */
import { el, emblem } from './kit.js';
import { many, people } from './words.js';

const HEADS = ['person', 'person_2', 'person_3', 'person_4'];
/** What stands under what, for each need: [who it is for, how to say how many, what there is, how to say how much]. */
const PAIR = {
  homes: [HEADS, (n) => people(n), 'bed', (n) => many(n, 'bed')], food: [HEADS, (n) => people(n), 'food', (n) => `Food for ${n}`], water: [HEADS, (n) => people(n), 'water', (n) => `Water for ${n}`],
  power: [['levels'], (n) => `${many(n, 'level')} that need it`, 'power', (n) => `Power for ${n}`], work: [HEADS, (n) => many(n, 'worker'), 'wrench', (n) => many(n, 'job')],
  safety: [['raider'], (n) => `Raiders, ${n} strong`, 'shield', (n) => (n ? `Your squads, ${n} strong` : 'Nobody at the Gate')],
};
const STEPS = [1, 2, 3, 4, 5, 8, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200], ACROSS = 14, SLIVER = 0.08;

/**
 * Two rows on one scale, one above the other. A place with nothing in it, below
 * somebody, is red: they go without. One with nobody above it is to spare.
 * `word`: said before what there is: "8 free beds".
 */
export function pair(id, have, want, word = '') {
  const [who, whom, thing, say] = PAIR[id], called = (n) => { const t = n ? say(n) : say(n).replace('0 ', 'No '); return word ? t.replace(' ', ` ${word} `) : t; }, most = Math.max(have, want, 1), k = STEPS.find((x) => most / x <= ACROSS) || Math.ceil(most / ACROSS), cells = Math.max(1, Math.ceil(most / k - SLIVER)), full = (count, i) => Math.min(1, count / k - i);
  const row = (count, icons, lack) => el('div.pair-row', { style: { gridTemplateColumns: `repeat(${cells}, minmax(0, 32px))` } }, Array.from({ length: cells }, (_, i) => { const part = full(count, i); return part > SLIVER ? el(`i${part < 0.6 ? '.part' : ''}`, emblem(icons[i % icons.length], 40)) : el(`i.${lack}`); }));
  return el(`div.pair-up${have < want ? '.lack' : ''}`, { role: 'img', 'aria-label': `${whom(want)}. ${called(have)}.` }, el('span.pair-name', whom(want)), row(want, who, 'spare'), row(have, [thing], 'gone'), el('span.pair-name', called(have)));
}
