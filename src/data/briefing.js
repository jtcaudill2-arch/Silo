/**
 * briefing.js: the words that are said outside the days: on the front door,
 * over the dark silo, and when the story ends. Everything here that can be
 * counted has to be true of the rules, so the numbers come from balance.js.
 */
import { BAL } from '../config/balance.js';
import { asleepOn } from './levels.js';
import { SILOS } from './silos.js';

const COUNTED = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen'];
COUNTED[20] = 'twenty';
const inWords = (n) => COUNTED[n] || String(n);
const start = (text) => text[0].toUpperCase() + text.slice(1);

/** What BAL.difficulty does, in one line each. */
export const DIFFICULTIES = [
  { id: 'calm', name: 'Calm', line: 'Weaker raiders, and nobody dies fighting them. More scrap at the start.' },
  { id: 'standard', name: 'Standard', line: 'The way it is meant to be.' },
  { id: 'hard', name: 'Hard', line: 'Stronger raiders. Less scrap at the start.' },
];

export const COLD_OPEN = {
  dark: [
    `This silo goes down ${BAL.silo.totalFloors} levels.`,
    `Only the top ${inWords(BAL.silo.startOpen)} still have lights.`,
    `${start(inWords(BAL.people.start))} people are waiting in the dark for you.`,
  ],
  button: 'Turn on the lights',
  heading: 'This silo is yours now.',
  lit: [`${start(inWords(BAL.people.start))} people live here. You decide what goes on every level.`, 'First they need a Farm and a Water Plant.'],
  begin: 'Start',
};

// ------------------------------------------------------------- the endings ---

/** Other silos, by what they are to you, as you would say them in a sentence. */
const which = (state, is) => SILOS.filter((s) => state.silos[s.id] && is(state.silos[s.id])).map((s) => s.name.replace(/^The /, 'the '));
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** Is anybody still asleep down there, behind an open door or a shut one? */
const sleepers = (state) => state.silo.floors.some((f) => (f.open ? f.asleep : asleepOn(f.n, state.meta.seed, 0)) > 0);

/** `text(state)` is a list of short paragraphs. */
export const ENDINGS = {
  friends: {
    title: 'The Ring',
    text: (state) => {
      const all = which(state, (s) => s.stance === 'friend'), [one = 'Selby', two = 'Quill'] = all;
      return [
        `${start(inWords(all.length))} silos talked on the radio last night, all at once. For as long as anybody can remember, each of them had been told that the others were dangerous.`,
        `Somebody in ${one} read out a recipe for soup. Somebody in ${two} wanted to know if you could see the moon from your door.`,
        'It got very late, and nobody in the Radio Room would go to bed.',
      ];
    },
  },
  taken: {
    title: 'The Fist',
    text: (state) => {
      const all = which(state, (s) => s.taken);
      return [
        `${start(inWords(all.length))} silos do what you say now: ${list(all)}. Nobody from there will ever raid you again.`,
        'Each of their doors opened the same way, with a great noise and then a long quiet.',
        `This morning a small child from ${all[0] || 'one of them'} asked your squad when they were going home. Nobody knew what to say.`,
      ];
    },
  },
  record: {
    title: 'The Origin Record',
    text: () => [
      'The three pages are a list of names, made in one room in one long night. The sky was going bad, and there were beds for only a few.',
      'Beside each name somebody wrote why: mends pumps, good with children, sings. Everybody who came down was told they had been chosen, and nobody was told about the rest.',
      'The last page has the day the doors were meant to open again. It was forty years ago, and nobody was left who knew.',
      'Last night your people stood at the open Gate and read out every name. It took until morning.',
    ],
  },
  empty: {
    title: 'The silo is empty',
    text: (state) => {
      const { water, food } = state.short, out = water ? ['water', water] : food ? ['food', food] : null;
      return [
        `Nobody is left in ${state.meta.siloName}.${out ? ` There was not enough ${out[0]} from day ${out[1]} on.` : ''}`,
        'The beds are made, and the lamp over the Gate is still on.',
        sleepers(state) ? 'Further down, behind doors you never got to, people are still asleep. They are waiting for somebody.' : null,
      ].filter(Boolean);
    },
  },
};
