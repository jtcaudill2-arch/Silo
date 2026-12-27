/**
 * tactics.js — what the player can tell a squad to do before a fight.
 *
 * A plan is a tactic, who stands in front, and what they carry in with them.
 * Every enemy has a `style`, and every tactic is good against some styles and
 * bad against others. That pairing is the whole puzzle: the squad's strength
 * decides whether a fight is winnable, the plan decides what it costs.
 *
 * What beats what is not shown until the silo has fought that enemy once —
 * until then the player has the description to go on, which always hints at it.
 */

export const STYLES = {
  scrappers: 'rabble',
  dust_runners: 'skirmish',
  slag_crews: 'armoured',
  warband: 'column',
  shamblers: 'swarm',
  rippers: 'pack',
  bloats: 'burst',
  hulks: 'brute',
  broodmother: 'brood',
  garrison: 'garrison',
  squatters: 'rabble',
  husks: 'swarm',
};

export const TACTICS = [
  {
    id: 'hold',
    name: 'Hold the choke',
    desc: 'Backs to the door, one way in. They have to come to you a few at a time.',
    good: ['swarm', 'column', 'pack'],
    bad: ['burst', 'brute'],
    power: 1, losses: 0.9, loot: 0.9,
  },
  {
    id: 'crossfire',
    name: 'Crossfire',
    desc: 'Split left and right and let them walk into the middle of it.',
    good: ['rabble', 'pack', 'garrison'],
    bad: ['swarm', 'column'],
    power: 1, losses: 1, loot: 1,
  },
  {
    id: 'distance',
    name: 'Keep your distance',
    desc: 'Give ground, keep shooting, and never let anything touch you.',
    good: ['burst', 'brood', 'swarm'],
    bad: ['skirmish', 'garrison', 'pack'],
    power: 0.95, losses: 0.85, loot: 0.8,
  },
  {
    id: 'rush',
    name: 'Rush them',
    desc: 'Close the gap before they are set. Fast, loud, and it costs people.',
    good: ['skirmish', 'rabble', 'garrison'],
    bad: ['armoured', 'burst', 'brood'],
    power: 1.1, losses: 1.25, loot: 1.25,
  },
  {
    id: 'focus',
    name: 'Focus fire',
    desc: 'Everybody on the same target until it stops moving. Then the next.',
    good: ['brute', 'brood', 'armoured'],
    bad: ['swarm', 'skirmish', 'rabble'],
    power: 1, losses: 1, loot: 1,
  },
];

export const TACTIC_BY_ID = Object.fromEntries(TACTICS.map((t) => [t.id, t]));

/** Things a squad can carry into one fight, and what the stores pay for them. */
export const CARRY = [
  {
    id: 'grenades', name: 'Grenades', cost: { ammo: 8, parts: 1 },
    desc: 'Thrown early. Worth most against a crowd.',
  },
  {
    id: 'medkits', name: 'Field medkits', cost: { meds: 5 },
    desc: 'Each one is a chance that somebody who goes down gets back up.',
  },
];

export function styleOf(enemyId) {
  if (String(enemyId).startsWith('garrison')) return 'garrison';
  return STYLES[enemyId] || 'rabble';
}

/** 1 = this tactic suits them, -1 = it plays into their hands, 0 = neither. */
export function matchup(tacticId, enemyId) {
  const t = TACTIC_BY_ID[tacticId];
  if (!t) return 0;
  const s = styleOf(enemyId);
  return t.good.includes(s) ? 1 : t.bad.includes(s) ? -1 : 0;
}
