/**
 * arrivals.js — people at the door.
 *
 * The silo cannot breed its way to a workforce: a child is sixteen years off a
 * post. People are earned here instead, a few at a time, with their faces and
 * their flaws showing and a choice about who comes in.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { makeCitizen, fullName, readEnvironment } from '../sim/population.js';

const A = () => BAL.arrivals;

export const PARTIES = [
  { id: 'pair', weight: 10, ages: [[22, 48], [22, 48]], title: 'Two at the door', text: 'Two people, one pack between them. They have been walking for nine days and they say they can work.' },
  { id: 'family', weight: 8, ages: [[26, 44], [26, 44], [3, 13]], title: 'A family at the door', text: 'Two adults and a child asleep on somebody\'s shoulder. They are not asking for much. They are asking for a door that shuts.' },
  { id: 'crew', weight: 6, ages: [[20, 50], [20, 50], [20, 50], [20, 50]], title: 'A crew at the door', text: 'Four of them, tools and all, from a silo that ran out of water. They would rather work than be thanked.', skill: 'mechanics' },
  { id: 'loner', weight: 8, ages: [[19, 55]], title: 'One at the door', text: 'One person, sitting with their back to the outer door as if they had all day.', bonus: 1 },
  { id: 'old_hand', weight: 4, ages: [[56, 68]], title: 'An old hand at the door', text: 'Older than anybody you have, and still standing up straight. Says they kept a reactor lit for thirty years.', skill: 'engineering', bonus: 2 },
  // Nobody walks this far on a rumour. These come when they are called.
  { id: 'caravan', weight: 0, ages: [[24, 48], [24, 48], [18, 34], [20, 45], [6, 14]], title: 'A caravan at the door', text: 'Five people and a handcart. They heard you on the radio, and they left the same night.' },
];

/** The same people every time it is asked, so the faces on the card are the people who come in. */
export function partyOf(state, data, { real = false } = {}) {
  const party = PARTIES.find((p) => p.id === data.party) || PARTIES[0];
  return party.ages.map((range, i) => {
    const rng = streamFor(state.meta.seed, 'arrival', data.n, i);
    const c = makeCitizen(rng, {
      ...(real ? {} : { id: 0 }), // a preview must not use up an id
      age: rng.float(range[0], range[1]),
      origin: 'arrival',
      statBonus: party.bonus || 0,
      health: rng.int(55, 90),
      radiation: rng.int(0, data.dirty ? 45 : 12),
      morale: rng.int(45, 65),
      traitChance: 0.6,
    });
    if (party.skill && c.age >= BAL.citizens.workingAgeMin) {
      c.skills[party.skill] = Math.min(100, (c.skills[party.skill] || 0) + rng.int(20, 40));
    }
    if (real) c.history.push({ day: state.clock.day, text: 'Came to the airlock and was let in.' });
    return c;
  });
}

const names = (people) => {
  const all = people.map(fullName);
  return all.length < 2 ? all[0] : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
};

export const ARRIVAL_DECISIONS = {
  arrivals: {
    eyebrow: 'At the airlock',
    days: 2,
    title: (s, d) => PARTIES.find((p) => p.id === d.party)?.title || 'Somebody at the door',
    text: (s, d) => {
      const party = PARTIES.find((p) => p.id === d.party);
      const free = readEnvironment(s).housingFree;
      const beds = free >= party.ages.length
        ? `There are beds for ${free} more.`
        : free > 0 ? `There are only ${free} beds left.` : 'There are no beds left. They would sleep on the stairs.';
      return `${party.text} ${d.dirty ? 'The dosimeter does not like them. ' : ''}${beds}`;
    },
    people: (s, d) => partyOf(s, d),
    options: (s, d) => {
      const ages = PARTIES.find((p) => p.id === d.party).ages;
      const n = ages.length;
      const hands = ages.filter(([lo]) => lo >= BAL.citizens.workingAgeMin).length;
      return [
        { id: 'admit', label: 'Let them in', detail: `${n} more to feed, ${hands} of them able to work.`, tone: 'good' },
        ...(d.dirty ? [{ id: 'clean', label: 'Treat them first', detail: 'Slower, and nobody brings the dust inside.', cost: { meds: A().cleanMeds }, tone: 'good' }] : []),
        { id: 'refuse', label: 'Turn them away', detail: 'People will hear about it.', tone: 'bad' },
      ];
    },
    answer: (s, d, id) => {
      if (id === 'refuse') {
        return [
          { type: 'ORDER_DELTA', amount: A().refuseOrder, reason: 'turning people away at the door' },
          { type: 'LOG', entry: { kind: 'plain', text: `${names(partyOf(s, d))} asked to come in and were turned away.` } },
        ];
      }
      const people = partyOf(s, d, { real: true });
      if (id === 'clean') for (const c of people) c.radiation = 0;
      return [
        ...people.map((citizen) => ({ type: 'CITIZEN_ADD', citizen, arrived: true })),
        { type: 'ORDER_DELTA', amount: A().admitOrder, reason: 'taking people in' },
        { type: 'LOG', entry: { kind: 'plain', text: `${names(people)} came in from outside and stayed.` } },
      ];
    },
    lapse: 'refuse',
  },
};
