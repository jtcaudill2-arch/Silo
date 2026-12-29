/** thieves.js: people who hide on levels nobody uses, and strangers who live behind a door. */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { MET } from '../data/enemies.js';
import { reckon, canCome, emptyLevels } from './reckon.js';
import { squadsHome, headcount } from './fights.js';
import { makeGroup } from './people.js';

const T = BAL.thieves, L = BAL.lodgers;
/** Levels that have stood empty long enough for somebody to hide there. */
export const quiet = (state) => emptyLevels(state).filter((n) => state.clock.day - state.silo.floors[n - 1].opened >= T.empty);

export function day(state) {
  const { day } = state.clock, actions = [], news = [], rng = streamFor(state.meta.seed, 'thief', day);
  const hiding = state.silo.floors.filter((f) => f.thief);
  for (const f of hiding) {
    const leaving = day - f.thiefSince >= T.staysFor;
    if (leaving) actions.push({ type: 'FLOOR', floor: f.n, patch: { thief: null } });
    const n = Math.min(Math.floor(state.stores.scrap), Math.round(reckon(state).people * T.takes));
    if (n) { actions.push({ type: 'STORES', add: { scrap: -n } }); news.push({ kind: 'thief', tone: 'bad', who: [], floor: f.n, text: `${n} scrap went missing in the night. ${leaving ? `Whoever hid on level ${f.n} has gone.` : `Somebody is hiding on level ${f.n}.`}` }); }
  }
  if (hiding.length || day < T.from || day - (state.flags.thiefAt || 0) < T.gap || state.raids.coming) return { actions, news };
  const list = quiet(state);
  if (list.length && rng.chance(1 - (1 - T.chance) ** list.length)) actions.push({ type: 'FLOOR', floor: rng.pick(list), patch: { thief: rng.int(1, 0xffffff), thiefSince: day } }, { type: 'FLAG', flags: { thiefAt: day } });
  return { actions, news };
}

/** Tapped where they hide: caught. */
export function catchThief(state, n) {
  const f = state.silo.floors[n - 1];
  return f?.thief ? { ok: true, cost: 0, why: '', actions: [{ type: 'FLOOR', floor: n, patch: { thief: null } }, { type: 'STAT', key: 'thieves' }] } : { ok: false, cost: 0, why: 'Nobody is there.', actions: [] };
}

/** Who is already living behind the door of level `n`: {id, story, strength, count} or null. */
export function lodgersOn(state, n) {
  if (n < L.fromLevel || state.clock.day < L.fromDay) return null;
  const rng = streamFor(state.meta.seed, 'lodgers', n);
  if (!rng.chance(L.chance)) return null;
  const [id, story] = rng.pick(MET.level), strength = Math.round(L.strength[0] + n * L.strength[1]);
  return { id, story, strength, count: headcount(id, strength) };
}

/** Fight for the level with everybody who is home. */
export function clear(state, n) {
  const l = state.silo.floors[n - 1]?.lodgers, who = squadsHome(state).flatMap((s) => s.who).filter((id) => !state.people[id].hurt);
  if (!l || state.fight) return { ok: false, cost: 0, why: 'There is nobody there.', actions: [] };
  if (!who.length) return { ok: false, cost: 0, why: 'You have no squad at home.', actions: [] };
  return { ok: true, cost: 0, why: '', actions: [{ type: 'FIGHT', fight: { where: 'level', place: 'level', floor: n, who, story: l.story, enemy: { id: l.id, count: l.count, strength: l.strength } } }] };
}

/** Squatters are only people. They will come up if there are beds. */
export function invite(state, n) {
  const l = state.silo.floors[n - 1]?.lodgers, count = Math.min(L.count[1], l?.count || 0);
  if (l?.id !== 'squatters') return { ok: false, cost: 0, why: 'They are not the sort you can talk to.', actions: [], count };
  if (canCome(state) < count) return { ok: false, cost: 0, why: reckon(state).freeBeds < count ? `You need ${count} free beds.` : 'The silo is full.', actions: [], count };
  const people = makeGroup(state, streamFor(state.meta.seed, 'squatters', n), count);
  return { ok: true, cost: 0, why: '', count, actions: [{ type: 'FLOOR', floor: n, patch: { lodgers: null } }, { type: 'JOIN', people, how: `Was living on level ${n} when you opened it.` }] };
}
