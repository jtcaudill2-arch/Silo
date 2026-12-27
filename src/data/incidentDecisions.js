/**
 * incidentDecisions.js — crises, incidents, people at the door, squatters and
 * choices on the road, as kinds of decision. See data/decisions.js for the shape.
 *
 * The words are in data/events.js, data/incidents.js, data/callers.js and
 * data/encounters.js; this turns them into questions. Import it only through
 * data/decisions.js.
 */

import { BAL } from '../config/balance.js';
import { CRISES } from './events.js';
import { INCIDENTS } from './incidents.js';
import { CALLERS, canAsk } from './callers.js';
import { dice, log } from './outcomes.js';
import { occupantsOf, squattersOn, letJoin, evict, evictChance, sendParty, parties, forceOf } from '../sim/occupied.js';
import { readEnvironment } from '../sim/population.js';
import { forecast } from '../sim/battle.js';
import { ROAD_DECISIONS } from './roadDecisions.js';

const crises = Object.fromEntries(Object.values(CRISES).map((c) => [
  `crisis_${c.id}`,
  {
    eyebrow: 'It cannot wait',
    title: c.name,
    text: c.text,
    art: c.art,
    days: BAL.incidents.crisisDays,
    urgent: true,
    options: c.options,
    answer: (s, d, id, decision) => c.answer(s, d, id, dice(s, c.id, id, decision)),
    lapse: c.lapse,
  },
]));

const incidents = Object.fromEntries(Object.entries({ ...INCIDENTS, ...CALLERS }).map(([id, x]) => [
  `incident_${id}`,
  {
    eyebrow: x.where,
    title: x.title,
    text: x.text,
    people: x.people,
    art: x.art,
    days: BAL.incidents.days,
    options: x.options,
    answer: (s, d, option, decision) => x.answer(s, d, option, dice(s, id, option, decision)),
    lapse: x.lapse,
    stands: CALLERS[id] && ((s, d) => canAsk(s, id, d)),
  },
]));

const NUMBERS = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

const squatters = {
  eyebrow: (s, d) => `Level ${d.floor}`,
  once: false,
  days: 3,
  title: 'Somebody already lives here',
  text: (s, d) => {
    const n = occupantsOf(s, d.floor)?.count;
    if (!n) return 'The level is empty now. Whoever was here has gone.';
    if (n === 1) return 'One person is left on the level, sitting by a small fire, watching the door.';
    return `The door gives, and there is a fire going. ${NUMBERS[n] || n} people, thin, with your tins stacked against the wall. ` +
      'They are not going to run. "We were quiet," one of them says.';
  },
  people: (s, d) => squattersOn(s, d.floor),
  options: (s, d) => {
    const occ = occupantsOf(s, d.floor);
    if (!occ) return [{ id: 'leave', label: 'Good', detail: '' }];
    const beds = Math.max(0, readEnvironment(s).housingFree);
    const best = parties(s, d.floor)[0];
    const f = best && forecast(best.ratio, best.ids.length, null, forceOf(s, occ));
    return [
      { id: 'join', label: 'Let them stay', detail: `${occ.count} more to feed, all of them able to work. ${beds} spare beds. One of them may keep stealing.`, tone: 'good' },
      { id: 'evict', label: 'Tell them to go', detail: `Risky. About ${Math.round(evictChance(s, d.floor) * 10)} in 10 that they do. If not, they dig in.` },
      { id: 'fight', label: 'Send people down', detail: best ? `${best.name}, ${best.ids.length} strong. ${f.verdict}` : '', blocked: best ? null : 'Nobody is fit to go.', tone: 'bad' },
      { id: 'leave', label: 'Leave them be', detail: 'The level stays theirs, and things go missing.' },
    ];
  },
  answer: (s, d, id) => {
    if (id === 'join') return letJoin(s, d.floor);
    if (id === 'evict') return evict(s, d.floor);
    if (id === 'fight') return sendParty(s, d.floor);
    return occupantsOf(s, d.floor) ? [log('plain', `The squatters on level ${d.floor} were left alone. Their fire is still going.`, d.floor)] : [];
  },
  lapse: 'leave',
};

export const INCIDENT_DECISIONS = { squatters, ...crises, ...incidents, ...ROAD_DECISIONS };
