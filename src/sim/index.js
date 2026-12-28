/**
 * index.js: the order things happen in.
 *
 * PART runs at the end of the morning, afternoon and evening: each step takes
 * the state and gives back actions. MORNING runs at the end of the night: each
 * gives back {actions, lines, people, warn, lesson} for the morning card, and
 * sees what the one before it changed.
 */
import * as daily from './daily.js';
import * as research from './research.js';
import * as raids from './raids.js';
import * as outside from './outside.js';
import * as rivals from './rivals.js';
import * as thieves from './thieves.js';
import * as questions from './questions.js';
import * as endings from './endings.js';
import { goalStep, lessonStep } from './advice.js';

export const PART = [outside.part, raids.part, questions.part];

export const MORNING = [
  daily.fade, daily.hunger, daily.heal, daily.years,
  research.morning, outside.morning, thieves.morning, rivals.morning, raids.morning, questions.morning,
  daily.arrivals, daily.stepIn, goalStep, endings.morning, lessonStep,
];
