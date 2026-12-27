/**
 * peopleDecisions.js — the two questions the law puts to the mayor: who did
 * it, and what happens when they have served their time.
 */

import { BAL } from '../config/balance.js';
import { fullName } from '../sim/population.js';
import { deliverVerdict, prisonerActions, canCharge } from '../sim/order.js';

const caseOf = (s, d) => (s.order.investigations || []).find((i) => i.id === d.invId);
const suspectsOf = (s, d) => {
  const inv = caseOf(s, d);
  return (inv?.suspects || [])
    .map((id) => ({ c: s.citizens[id], evidence: Math.round(inv.evidence?.[id] || 0) }))
    .filter((x) => x.c)
    .sort((a, b) => b.evidence - a.evidence);
};

export const PEOPLE_DECISIONS = {
  verdict: {
    eyebrow: 'The Sheriff',
    once: false,
    days: BAL.people.caseDays,
    title: (s, d) => {
      const victim = s.citizens[caseOf(s, d)?.victimId];
      return victim ? `Who killed ${victim.firstName}?` : 'Who did it?';
    },
    text: (s, d) => {
      const victim = s.citizens[caseOf(s, d)?.victimId];
      return `${victim ? fullName(victim) : 'Somebody'} is dead and there are three names. ` +
        'The number is how much points at each of them. It is right more often than it is wrong.';
    },
    people: (s, d) => suspectsOf(s, d).map((x) => x.c),
    options: (s, d) => [
      ...suspectsOf(s, d).map(({ c, evidence }) => {
        const check = canCharge(s, c.id);
        return {
          id: `charge:${c.id}`,
          label: `Charge ${fullName(c)}`,
          detail: `Evidence ${evidence}. ${BAL.people.sentenceDays} days in holding.`,
          blocked: check.ok ? null : check.reason,
        };
      }),
      { id: 'unsolved', label: 'Close it unsolved', detail: `Nobody pays for it. Order falls by ${-BAL.people.coldCaseOrder}.`, tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'unsolved') return deliverVerdict(s, d.invId, null, 'unsolved');
      const accused = Number(String(id).split(':')[1]);
      return deliverVerdict(s, d.invId, accused, 'imprison');
    },
    lapse: 'unsolved',
  },

  release: {
    eyebrow: 'Holding',
    once: false,
    days: 2,
    title: (s, d) => `${s.citizens[d.citizenId]?.firstName || 'Somebody'} has served it`,
    text: (s, d) => {
      const c = s.citizens[d.citizenId];
      return `${c ? fullName(c) : 'They'} has done the days you gave them. The cell door is yours to open.`;
    },
    people: (s, d) => [s.citizens[d.citizenId]].filter(Boolean),
    options: () => [
      { id: 'free', label: 'Let them out', detail: 'They can take a post again.', tone: 'good' },
      { id: 'keep', label: `Hold them ${BAL.people.holdLongerDays} more days`, detail: `Order falls by ${-BAL.people.holdLongerOrder}. They were promised a date.` },
      { id: 'exile', label: 'Put them outside', detail: 'They do not come back.', tone: 'bad' },
    ],
    answer: (s, d, id) => prisonerActions(s, d.citizenId, id),
    lapse: 'free',
  },
};

export default PEOPLE_DECISIONS;
