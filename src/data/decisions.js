/**
 * decisions.js — every question the game can put to the player.
 *
 * A kind is:
 *   eyebrow, title, text      strings, or (state, data) => string
 *   people                    (state, data) => citizens to show the faces of
 *   art                       an atlas frame name for the head of the card
 *   days                      how long it waits
 *   urgent                    true opens it at once and stops the clock;
 *                             otherwise it waits in the inbox
 *   once                      false lets several of the kind wait together
 *   options                   (state, data) => [{ id, label, detail, cost, tone, blocked }]
 *                             `cost` is charged for you; `tone` is good/bad
 *   answer                    (state, data, optionId, decision) => actions
 *   lapse                     the option taken when nobody answers
 *   stands(s, d)              false once there is nothing left to ask
 *
 * `answer` must log what happened in words, because the card is gone by then.
 */

import { ARRIVAL_DECISIONS } from './arrivals.js';
import { INCIDENT_DECISIONS } from './incidentDecisions.js';
import { RIVAL_DECISIONS } from './rivalDecisions.js';
import { PEOPLE_DECISIONS } from './peopleDecisions.js';

export const DECISIONS = {
  ...ARRIVAL_DECISIONS,
  ...INCIDENT_DECISIONS,
  ...RIVAL_DECISIONS,
  ...PEOPLE_DECISIONS,
};

export default DECISIONS;
