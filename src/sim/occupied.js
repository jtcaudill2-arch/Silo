/**
 * occupied.js — levels that somebody, or something, is already living in.
 *
 * A level that opens occupied has to be cleared by a squad before anything on
 * it can be restored. The occupants are on the floor record:
 *   state.silo.floors[n - 1].occupied = { enemy, count, level, since, tries, sent } | null
 * `sent` is the party on the stairs, {ids, squad}, and lasts until the fight.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getEnemy } from '../data/encounters.js';
import { employableCitizens } from './jobs.js';
import { readySquads, squadMembers } from './military.js';
import { odds, unitPower, applyResolution } from './combat.js';
import { howMany } from './battle.js';
import { readEnvironment, fullName } from './population.js';
import { newcomers, takeIn, names } from './newcomers.js';
import { raise, open } from './decisions.js';
import { dial } from './difficulty.js';

const O = BAL.occupied;

/** Who is on this floor, or null. */
export function occupantsOf(state, floor) {
  return state.silo.floors[floor - 1]?.occupied || null;
}

/** Every occupied floor number that is open. */
export function occupiedFloors(state) {
  return state.silo.floors.filter((f) => f.excavated && f.occupied).map((f) => f.n);
}

/** Why nothing can be done on this level yet, or null. */
export function heldReason(state, floor) {
  const o = occupantsOf(state, floor);
  return o ? `Level ${floor} belongs to somebody else. Clear it first.` : null;
}

// --------------------------------------------------------------- who is in ---

/** What is behind the door of this level, or null for nobody. */
export function rollOccupants(state, floor) {
  if (floor < O.firstFloor) return null;
  const rng = streamFor(state.meta.seed, 'occupied', floor);
  const since = state.clock.day;
  if (!state.flags.metOccupants) {
    if (floor < O.sureBy && !rng.chance(O.firstChance)) return null;
    return { enemy: O.first.enemy, count: rng.int(O.first.count[0], O.first.count[1]), level: 1, since, tries: 0 };
  }
  if (!rng.chance(O.chance)) return null;
  const row = O.depths.filter((d) => floor >= d.from).at(-1);
  const enemy = rng.weighted(Object.keys(row.who), (k) => row.who[k]);
  const def = getEnemy(enemy);
  const count = Math.max(1, Math.round(rng.int(def.count[0], def.count[1]) * row.size));
  return { enemy, count, level: 1, since, tries: 0 };
}

/** The occupants as something to fight. Same shape as rollEnemyForce(). */
export function forceOf(state, occ) {
  const def = getEnemy(occ.enemy);
  return {
    id: def.id, name: def.name, def, count: occ.count, level: occ.level, modifier: null,
    power: def.power * occ.count * (BAL.mutation.levels[occ.level - 1] ?? 1) * dial(state, 'raid'),
    human: !!def.human, displayName: def.name,
  };
}

/** Said the moment the door opens. */
export function announce(state, floor) {
  const occ = occupantsOf(state, floor);
  if (!occ) return [];
  const def = getEnemy(occ.enemy);
  return [
    { type: 'FLAG_SET', flags: { metOccupants: true } },
    {
      type: 'LOG',
      entry: {
        kind: 'bad',
        text: `Level ${floor} is not empty. ${howMany({ count: occ.count, name: def.name }).toLowerCase()}. Nothing there can be restored until it is cleared.`,
        data: { floor },
      },
    },
    ...(occ.enemy === 'squatters' ? raise(state, 'squatters', { floor }, { urgent: true }) : []),
  ];
}

// ------------------------------------------------------------- who can go ---

/** The best four who are not already spoken for. */
export function scratchCrew(state) {
  return employableCitizens(state)
    .filter((c) => c.squadId == null && c.health >= O.scratchHealth)
    .sort((a, b) => unitPower(state, b) - unitPower(state, a))
    .slice(0, O.scratchSize)
    .map((c) => c.id);
}

/** Everybody who could be sent, best odds first: [{key, name, ids, ratio}]. */
export function parties(state, floor) {
  const occ = occupantsOf(state, floor);
  if (!occ) return [];
  const enemy = forceOf(state, occ);
  const rate = (ids) => odds(state, ids, enemy, { terrain: O.terrain });
  const out = readySquads(state).map((id) => {
    const ids = squadMembers(state, id).filter((c) => c.status !== 'imprisoned').map((c) => c.id);
    return { key: String(id), name: state.military.squads[id].name, ids, ratio: rate(ids) };
  });
  if (!out.length) {
    const ids = scratchCrew(state);
    if (ids.length) out.push({ key: 'scratch', name: 'A scratch crew', ids, ratio: rate(ids) });
  }
  return out.sort((a, b) => b.ratio - a.ratio);
}

/** Send a party down the stairs. The fight is the next thing that happens. */
export function sendParty(state, floor, key = null) {
  const occ = occupantsOf(state, floor);
  if (!occ || occ.sent) return [];
  const all = parties(state, floor);
  const party = key == null ? all[0] : all.find((p) => p.key === String(key));
  if (!party) return [];
  return [{ type: 'FLOOR_PATCH', n: floor, patch: { occupied: { ...occ, sent: { ids: party.ids, squad: party.name } } } }];
}

// --------------------------------------------------------------- the fight ---

/** The next level a squad has been sent to clear, or null. Same shape as raidFight(). */
export function nextFight(state) {
  const floor = state.silo.floors.find((f) => f.excavated && f.occupied?.sent);
  if (!floor) return null;
  const occ = floor.occupied;
  const def = getEnemy(occ.enemy);
  return {
    battleId: `clear:${floor.n}:${occ.tries || 0}`,
    kind: 'clearance',
    floor: floor.n,
    memberIds: occ.sent.ids.filter((id) => {
      const c = state.citizens[id];
      return c && c.status !== 'dead' && c.status !== 'expedition' && c.status !== 'imprisoned';
    }),
    enemy: forceOf(state, occ),
    opts: { terrain: O.terrain },
    place: 'silo',
    where: `Level ${floor.n}`,
    squad: occ.sent.squad,
    intro: def.human
      ? `Level ${floor.n}. They heard the door and they are standing up.`
      : `Level ${floor.n}. The lights are off and something in there is breathing.`,
  };
}

/** What the result does: the level is ours, or it is not. */
export function settleFight(state, fight, res) {
  const { floor } = fight;
  const occ = occupantsOf(state, floor);
  if (!occ) return [];
  const { sent, ...rest } = occ;
  const log = (kind, text) => ({ type: 'LOG', entry: { kind, text, data: { floor, clearance: true } } });
  if (!res) {
    return [
      { type: 'FLOOR_PATCH', n: floor, patch: { occupied: rest } },
      log('alert', `Nobody was left to go down to level ${floor}.`),
    ];
  }

  const actions = applyResolution(state, res, { context: 'clearance', kiaKind: 'killed clearing a level' });
  if (!res.outcome.win) {
    const left = Math.max(1, occ.count - (res.enemyKilled || 0));
    actions.push(
      { type: 'FLOOR_PATCH', n: floor, patch: { occupied: { ...rest, count: left, tries: (occ.tries || 0) + 1 } } },
      log('bad', `${sent?.squad || 'The crew'} did not take level ${floor}. ${howMany({ ...fight.enemy, count: left }).toLowerCase()} still hold${left === 1 ? 's' : ''} it.`)
    );
    return actions;
  }

  const salvage = salvageFor(floor, res.loot ?? 1);
  actions.push(
    { type: 'FLOOR_PATCH', n: floor, patch: { occupied: null } },
    { type: 'RESOURCE_DELTA', deltas: salvage },
    { type: 'STAT_BUMP', stats: { levelsCleared: 1 } },
    log('good', `Level ${floor} is ours. ${sent?.squad || 'The crew'} brought back ${list(salvage)}.`)
  );
  // Nobody is left to talk to, so stop asking about them.
  for (const d of open(state)) {
    if (d.kind === 'squatters' && d.data.floor === floor) actions.push({ type: 'DECISION_DONE', id: d.id, optionId: 'fight' });
  }
  const lost = new Set(res.casualties);
  for (const id of fight.memberIds) {
    if (!lost.has(id)) actions.push({ type: 'CITIZEN_HISTORY', id, text: `Helped take level ${floor} back.` });
  }
  const rng = streamFor(state.meta.seed, 'occupied-hider', floor);
  if (occ.enemy !== 'squatters' && readEnvironment(state).housingFree > 0 && rng.chance(O.hiderChance)) {
    const [c] = newcomers(state, `hider:${floor}`, [[19, 50]], {
      real: true, history: `Found hiding on level ${floor} when it was cleared.`,
    });
    actions.push(...takeIn([c]), log('good', `${fullName(c)} had been hiding from them in a locker on level ${floor}. They are staying.`));
  }
  return actions;
}

/** What is worth carrying up, deeper being better. */
export function salvageFor(floor, mult = 1) {
  return Object.fromEntries(
    Object.entries(O.salvage)
      .map(([k, [base, per]]) => [k, Math.round((base + per * floor) * mult)])
      .filter(([, v]) => v > 0)
  );
}

const list = (r) => Object.entries(r).map(([k, v]) => `${v} ${k}`).join(', ');

// ----------------------------------------------------- squatters, talked to ---

/** The people themselves, for the card and for the roster. */
export function squattersOn(state, floor, real = false) {
  const n = occupantsOf(state, floor)?.count || 0;
  return newcomers(state, `squatter:${floor}`, Array.from({ length: n }, () => [18, 48]), {
    real, history: `Was living on level ${floor} before the lights came on.`,
  });
}

/** How likely they are to go when told, 0-1. */
export function evictChance(state, floor) {
  const best = parties(state, floor)[0]?.ratio || 0;
  return Math.max(0.05, Math.min(O.evictMax, O.evictBase + O.evictPerRatio * best));
}

/** Ask them in. The level comes with them. */
export function letJoin(state, floor) {
  const people = squattersOn(state, floor, true);
  if (!people.length) return [];
  const rng = streamFor(state.meta.seed, 'squatters-join', floor);
  const thief = rng.chance(O.joinThief) ? rng.pick(people) : null;
  if (thief) thief.history.push({ day: state.clock.day, text: 'Kept a key to the stores they should not have had.' });
  return [
    { type: 'FLOOR_PATCH', n: floor, patch: { occupied: null } },
    ...takeIn(people),
    { type: 'STAT_BUMP', stats: { levelsCleared: 1 } },
    { type: 'ORDER_DELTA', amount: O.joinOrder, reason: 'taking squatters in' },
    { type: 'LOG', entry: { kind: 'good', text: `${names(people)} came up from level ${floor} and are staying. The level is ours.`, data: { floor } } },
    ...(thief ? [{ type: 'CRIME_ADD', crime: { id: 'theft', text: `Rations are missing again, and ${fullName(thief)} from level ${floor} has not been hungry since.` } }] : []),
  ];
}

/** Tell them to go. They might not. */
export function evict(state, floor) {
  const occ = occupantsOf(state, floor);
  if (!occ) return [];
  const rng = streamFor(state.meta.seed, 'squatters-evict', floor, occ.tries || 0);
  if (rng.chance(evictChance(state, floor))) {
    return [
      { type: 'FLOOR_PATCH', n: floor, patch: { occupied: null } },
      { type: 'STAT_BUMP', stats: { levelsCleared: 1 } },
      { type: 'ORDER_DELTA', amount: O.evictOrder, reason: 'putting squatters out' },
      { type: 'LOG', entry: { kind: 'plain', text: `The squatters on level ${floor} packed and went up the stairs without a word. The level is ours.`, data: { floor } } },
    ];
  }
  return [
    { type: 'FLOOR_PATCH', n: floor, patch: { occupied: { ...occ, count: occ.count + 1, tries: (occ.tries || 0) + 1, refused: true } } },
    { type: 'LOG', entry: { kind: 'bad', text: `The squatters on level ${floor} said no and barred the door. There is one more of them than there was.`, data: { floor } } },
  ];
}

// ----------------------------------------------------------- left where it is ---

/** They do not stay on their own level. */
export function simulateDay(state) {
  const actions = [];
  for (const n of occupiedFloors(state)) {
    const occ = occupantsOf(state, n);
    const days = state.clock.day - occ.since;
    if (occ.sent || days <= 0 || days % O.theftEvery !== 0) continue;
    const def = getEnemy(occ.enemy);
    const rng = streamFor(state.meta.seed, 'occupied-theft', n, state.clock.day);
    const key = rng.pick(def.human ? ['food', 'scrap', 'meds'] : ['water', 'food']);
    const taken = Math.min(O.theftMax, Math.floor((state.resources[key] || 0) * O.theftFraction));
    if (taken < 1) continue;
    actions.push(
      { type: 'RESOURCE_DELTA', deltas: { [key]: -taken } },
      {
        type: 'LOG',
        entry: {
          kind: 'bad',
          text: def.human
            ? `${taken} ${key} gone from the stores in the night. The prints go down to level ${n}.`
            : `Something came up from level ${n} in the night and spoiled ${taken} ${key}.`,
          data: { floor: n },
        },
      }
    );
  }
  return actions;
}

export default { occupantsOf, occupiedFloors, nextFight, settleFight, simulateDay };
