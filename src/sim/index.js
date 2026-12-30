/**
 * index.js: the order things happen in, and the one shape they all have.
 *
 * Every step takes the silo and gives back {actions, news}, or null. It sees
 * what the one before it changed. `news` is for the player: a list of
 *   {kind, tone, text, who: [ids], floor}, and `silo`, `treasure` or `set` when it is about one
 * What is said, and how soon, is up to the screen.
 */
import * as daily from './daily.js';
import * as raids from './raids.js';
import * as outside from './outside.js';
import * as rivals from './rivals.js';
import * as gear from './gear.js';
import * as treasure from './treasure.js';
import * as guests from './guests.js';
import * as thieves from './thieves.js';
import * as questions from './questions.js';
import * as endings from './endings.js';
import { grow, births, outgrown, learn, pairUp, happyDays, legends } from './lives.js';
import { groups, walkIns } from './groups.js';
import { findHomes } from './homes.js';
import { changeJobs } from './spots.js';
import { opened } from './guide.js';
import { wantMore } from './comfort.js';

/** At the start of each day. */
export const DAY = [daily.fade, daily.hunger, daily.heal, daily.leaving, outgrown, outside.day, gear.day, treasure.day, guests.day, thieves.day, rivals.day, raids.day, questions.day, endings.day];

/**
 * At the end of every part of the day, after those. Whoever comes home by train
 * is at the Gate before raiders are, and raiders come before a squad outside
 * meets anybody: there is one fight at a time. A baby is born after the
 * others have grown, so that it is not a year old at once, and people find
 * homes and jobs once everybody who is coming has come.
 */
export const PART = [outside.trainHome, raids.part, outside.part, questions.part, grow, births, learn, pairUp, happyDays, walkIns, groups, legends, opened, wantMore, findHomes, changeJobs, daily.shortages];
