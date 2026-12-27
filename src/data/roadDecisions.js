/**
 * roadDecisions.js — what a squad outside asks the silo.
 *
 * The words and the consequences are on the encounter in data/encounters.js.
 * Answering only writes the choice on the run; sim/expedition.js does the rest
 * when it resolves. Left alone, the squad does what it would have done anyway.
 */

import { ENCOUNTERS } from './encounters.js';
import { getBand } from '../sim/expedition.js';

const encounter = (d) => ENCOUNTERS.find((e) => e.id === d.enc);
const run = (s, d) => s.expeditions.active.find((e) => e.id === d.exp);
const squad = (s, d) => s.military.squads[run(s, d)?.squadId]?.name || 'The squad';

export const ROAD_DECISIONS = {
  road: {
    once: false,
    urgent: true,
    days: 1,
    eyebrow: (s, d) => `${squad(s, d)} on the radio · ${getBand(run(s, d)?.band).name}`,
    title: (s, d) => encounter(d)?.title || 'On the road',
    text: (s, d) => encounter(d)?.text || '',
    art: 'skyline',
    options: (s, d) => [
      ...(encounter(d)?.choices || []).map(({ id, label, detail, tone, cost }) => {
        const bill = Object.entries(cost || {}).map(([k, v]) => `${v} ${k}`).join(', ');
        const short = Object.entries(cost || {}).find(([k, v]) => (s.resources[k] || 0) < v);
        // Paid when the run comes home, so it is written out here rather than charged now.
        return { id, label, tone, detail: bill ? `${bill}. ${detail}` : detail, blocked: short ? `You have ${Math.floor(s.resources[short[0]] || 0)} ${short[0]}.` : null };
      }),
      { id: 'squad', label: 'Leave it to them', detail: 'They will do what they think you would want.' },
    ],
    answer: (s, d, id) => {
      const choice = encounter(d)?.choices.find((c) => c.id === id);
      return [
        { type: 'EXPEDITION_CHOICE', id: d.exp, day: d.day, choice: id },
        ...(choice ? [{ type: 'LOG', entry: { kind: 'expedition', text: `${squad(s, d)} asked. The answer was: ${choice.label.toLowerCase()}.` } }] : []),
      ];
    },
    lapse: 'squad',
  },
};
