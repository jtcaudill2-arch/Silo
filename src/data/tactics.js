/**
 * tactics.js — what the player can tell a squad to do before a fight.
 *
 * A plan is a tactic, who stands in front, and what they carry in with them.
 * Every enemy has a `style`, and every tactic is good against some styles and
 * bad against others. That pairing is the whole puzzle: the squad's strength
 * decides whether a fight is winnable, the plan decides what it costs.
 *
 * Each tactic says what it is best and worst against, and each enemy's
 * description says what they are like. Which of them suits this enemy is marked
 * only once the silo has fought that kind before.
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
    // Neither good nor bad against anybody: what to do when you do not know them.
    id: 'hold',
    name: 'Hold the line',
    desc: 'Safe against anybody. Fewer of ours go down.',
    good: [],
    bad: [],
    losses: 0.9, loot: 0.9,
  },
  {
    id: 'crossfire',
    name: 'Crossfire',
    desc: 'Best when they come in a bunch: gangs, packs, columns. Bad against slow crowds.',
    good: ['rabble', 'pack', 'column'],
    bad: ['swarm'],
    losses: 1, loot: 1,
  },
  {
    id: 'distance',
    name: 'Keep your distance',
    desc: 'Best against anything slow, or that bursts. Bad against anything fast or dug in.',
    good: ['burst', 'brood', 'swarm'],
    bad: ['skirmish', 'garrison', 'pack'],
    losses: 0.85, loot: 0.8,
  },
  {
    id: 'rush',
    name: 'Rush them',
    desc: 'Best against people who are ragged, quick or dug in. Bad against armour and big things. More of ours go down, more to bring home.',
    good: ['skirmish', 'rabble', 'garrison'],
    bad: ['armoured', 'column', 'burst', 'brute', 'brood'],
    losses: 1.25, loot: 1.25,
  },
  {
    id: 'focus',
    name: 'Focus fire',
    desc: 'Best against armour, vehicles and anything big. Bad against a crowd or anybody quick.',
    good: ['brute', 'brood', 'armoured', 'column'],
    bad: ['swarm', 'skirmish', 'rabble'],
    losses: 1, loot: 1,
  },
];

export const TACTIC_BY_ID = Object.fromEntries(TACTICS.map((t) => [t.id, t]));

/** Things a squad can carry into one fight, and what the stores pay for them. */
export const CARRY = [
  {
    id: 'grenades', name: 'Grenades', cost: { ammo: 8, parts: 1 },
    desc: 'Each one makes us stronger, most of all against a crowd.',
  },
  {
    id: 'medkits', name: 'Field medkits', cost: { meds: 5 },
    desc: 'Each one may save somebody who would have died.',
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
