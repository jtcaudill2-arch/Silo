/**
 * index.js: the order things happen in, and the one shape they all have.
 *
 * Every step takes the silo and gives back {actions, news}, or null. It sees
 * what the one before it changed. `news` is for the player: a list of
 *   {kind, tone, text, who: [ids], goes}
 * `goes` asks core/game.js to add where they found something to do. What is
 * said, and how soon, is up to the screen: ui/news.js.
 */
import * as daily from './daily.js';
import * as research from './research.js';
import * as raids from './raids.js';
import * as outside from './outside.js';
import * as rivals from './rivals.js';
import * as thieves from './thieves.js';
import * as questions from './questions.js';
import * as endings from './endings.js';
import { LIVES } from './lives.js';
import { lessonStep, aimStep } from './advice.js';

/** At the start of each day. */
export const DAY = [
  daily.fade, daily.hunger, daily.heal, daily.leaving,
  research.day, outside.day, thieves.day, rivals.day, raids.day, questions.day, endings.day, lessonStep,
];

/** At the end of every part of the day, after those. */
export const PART = [outside.part, raids.part, questions.part, ...LIVES, aimStep];
