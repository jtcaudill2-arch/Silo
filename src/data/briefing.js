/**
 * briefing.js — what a new silo opens on, and the note in Settings.
 *
 * `COLD_OPEN` is said over the dark silo (ui/coldOpen.js): who you are and what
 * the job is. The teaching is done by the guide (data/tutorial.js).
 *
 * `BRIEFING` is the last mayor's note, six short pages, reopened from Settings.
 * Everything factual in it has to be true of the simulation.
 *
 * `DIFFICULTIES` is the choice on the title screen. The numbers behind it are
 * BAL.difficulty.
 */

import { BAL } from '../config/balance.js';

export const PREDECESSOR = { name: 'Halvard Sten', title: 'Mayor of Silo 12', years: 'fourteen years' };

const SILO = {
  people: BAL.citizens.startPopulation,
  floors: BAL.silo.totalFloors,
  lit: BAL.silo.startExcavatedFloors,
};
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

export const DIFFICULTIES = [
  { id: 'calm', name: 'Calm', line: 'Small raids, slow wear and more to live on.' },
  { id: 'standard', name: 'Standard', line: 'The silo as it was meant to be run.' },
  { id: 'hard', name: 'Hard', line: 'Bigger raids, faster wear and thin stores.' },
];

export const COLD_OPEN = {
  dark: [
    `Silo 12 goes down ${SILO.floors} levels. Only ${NUMBERS[SILO.lit] || SILO.lit} still have people on them.`,
    'The power went at four this morning. The mayor climbed up to see why, and did not come back.',
    `${SILO.people} people are standing in the dark, and they have asked you.`,
  ],
  button: 'Throw the breaker',
  heading: 'You are the mayor now',
  lit: ['Relight the silo. Defend it. Take or befriend the others. Time only passes while you play.'],
  begin: 'Take the desk',
};

export const BRIEFING = [
  {
    id: 'first',
    heading: 'What kills you first',
    body: [
      'Not raiders. Arithmetic.',
      'Every room draws power. When the draw passes what the generators make, rooms go dark from the ' +
        'bottom of your priority list, and a dark water plant makes no water.',
      'Watch whether a store is rising or falling, not how full it is.',
    ],
  },
  {
    id: 'rooms',
    heading: 'You restore, you do not build',
    body: [
      'Every room this silo needs is already down there behind a sealed door. Open a level, then restore ' +
        'the rooms you have people for.',
      'A room with nobody in it draws power and makes nothing.',
      'If a level gives you the wrong rooms, refit one.',
    ],
  },
  {
    id: 'wear',
    heading: 'Everything wears out',
    body: [
      'A room at zero condition does not slow down. It stops.',
      'Repair a room while it is in the thirties. It costs far less than what stops with it.',
    ],
  },
  {
    id: 'people',
    heading: 'People',
    body: [
      'They come to the door a few at a time, and you decide who comes in. Each one is a pair of hands ' +
        'and a mouth.',
      'They make friends at work. When somebody dies, the people close to them work worse for a while.',
      'If order stays below twenty-five for three days, a rising starts.',
    ],
  },
  {
    id: 'outside',
    heading: 'Outside',
    body: [
      'There are other silos. Some will trade, some will raid you, and any of them can be taken.',
      'You need a squad before any of that matters. You need suits before anybody walks out of the door.',
      'Clean people when they come back. What they carry in stays in.',
    ],
  },
  {
    id: 'close',
    heading: 'What nobody told me',
    body: [
      'The log writes down everybody who dies here, by name, and what killed them. Read it.',
      'There is a question underneath all of this. You will find the edges of it on the radio and in the ' +
        'deep levels.',
      'Halvard Sten, Mayor of Silo 12 for fourteen years.',
    ],
  },
];

export default BRIEFING;
