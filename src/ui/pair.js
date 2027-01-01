/**
 * pair.js: two numbers as a picture. A row of people, and under each of them an
 * apple or a drop of water, or the lack of one; and the same for power.
 */
import { el, emblem } from './kit.js';
import { people } from './words.js';

const HEADS = ['person', 'person_2', 'person_3', 'person_4'];
/** What stands under what, for each need: [who it is for, how to say how many, and how to say how much there is]. What there is has the icon of the need. */
const PAIR = {
  food: [HEADS, people, (n) => `Food for ${n}`], water: [HEADS, people, (n) => `Water for ${n}`],
  power: [['levels'], (n) => `Your places need ${n}`, (n) => `${n} power`],
};
const STEPS = [1, 2, 3, 4, 5, 8, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200], ACROSS = 14, SLIVER = 0.08;

/**
 * Two rows on one scale, one above the other. A place with nothing in it, below
 * somebody, is red: they go without. One with nobody above it is to spare.
 */
export function pair(id, have, want) {
  const [who, whom, say] = PAIR[id], most = Math.max(have, want, 1), k = STEPS.find((x) => most / x <= ACROSS) || Math.ceil(most / ACROSS), cells = Math.max(1, Math.ceil(most / k - SLIVER)), full = (count, i) => Math.min(1, count / k - i);
  const row = (count, icons, lack) => el('div.pair-row', { style: { gridTemplateColumns: `repeat(${cells}, minmax(0, 32px))` } }, Array.from({ length: cells }, (_, i) => { const part = full(count, i); return part > SLIVER ? el(`i${part < 0.6 ? '.part' : ''}`, emblem(icons[i % icons.length], 40)) : el(`i.${lack}`); }));
  return el(`div.pair-up${have < want ? '.lack' : ''}`, { role: 'img', 'aria-label': `${whom(want)}. ${say(have)}.` }, el('span.pair-name', whom(want)), row(want, who, 'spare'), row(have, [id], 'gone'), el('span.pair-name', say(have)));
}
